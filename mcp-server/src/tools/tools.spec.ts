// Testa as tools pelo protocolo MCP de verdade: client e server conectados
// por transporte in-memory no mesmo processo (handshake + tools/list +
// tools/call reais), com o BrasilApiClient substituído por um fake — zero
// rede, tanto MCP quanto BrasilAPI.
import { jest } from '@jest/globals';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type {
  BrasilApiClient,
  CepResult,
  CnpjResult,
} from '../brasil-api.client.js';
import { createServer } from '../server.js';

interface ToolCallResult {
  content: { type: string; text: string }[];
  isError?: boolean;
}

function createFakeBrasilApi() {
  return {
    lookupCep: jest.fn<(cep: string) => Promise<CepResult | null>>(),
    lookupCnpj: jest.fn<(cnpj: string) => Promise<CnpjResult | null>>(),
  };
}

describe('tools do servidor MCP', () => {
  let fakeBrasilApi: ReturnType<typeof createFakeBrasilApi>;
  let client: Client;
  let closeAll: () => Promise<void>;
  let errorLogSpy: ReturnType<typeof jest.spyOn>;

  beforeEach(async () => {
    errorLogSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    fakeBrasilApi = createFakeBrasilApi();
    const server = createServer(fakeBrasilApi as unknown as BrasilApiClient);
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test-client', version: '0.0.0' });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    closeAll = async () => {
      await client.close();
      await server.close();
    };
  });

  afterEach(async () => {
    await closeAll();
    jest.restoreAllMocks();
  });

  it('lista consulta_cep e consulta_cnpj no catálogo', async () => {
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    expect(names).toEqual(['consulta_cep', 'consulta_cnpj']);
  });

  describe('consulta_cep', () => {
    it('devolve o endereço como JSON quando o CEP existe', async () => {
      fakeBrasilApi.lookupCep.mockResolvedValue({
        cep: '01310100',
        estado: 'SP',
        cidade: 'São Paulo',
        bairro: 'Bela Vista',
        rua: 'Avenida Paulista',
      });

      const result = (await client.callTool({
        name: 'consulta_cep',
        arguments: { cep: '01310-100' },
      })) as ToolCallResult;

      expect(fakeBrasilApi.lookupCep).toHaveBeenCalledWith('01310-100');
      expect(result.isError).toBeFalsy();
      expect(JSON.parse(result.content[0].text)).toEqual({
        encontrado: true,
        endereco: {
          cep: '01310100',
          estado: 'SP',
          cidade: 'São Paulo',
          bairro: 'Bela Vista',
          rua: 'Avenida Paulista',
        },
      });
    });

    it('devolve encontrado:false (sem isError) quando o CEP não existe', async () => {
      fakeBrasilApi.lookupCep.mockResolvedValue(null);

      const result = (await client.callTool({
        name: 'consulta_cep',
        arguments: { cep: '99999-999' },
      })) as ToolCallResult;

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(result.content[0].text)).toEqual({
        encontrado: false,
        motivo: 'CEP não encontrado',
      });
    });

    it('devolve isError com a mensagem amigável quando o cliente lança', async () => {
      fakeBrasilApi.lookupCep.mockRejectedValue(
        new Error('CEP inválido: informe 8 dígitos (ex.: 01310-100)'),
      );

      const result = (await client.callTool({
        name: 'consulta_cep',
        arguments: { cep: 'abc' },
      })) as ToolCallResult;

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('CEP inválido');
      // A falha deixa rastro server-side (linha JSON) — sem isso, um erro
      // real seria invisível em docker logs.
      expect(errorLogSpy).toHaveBeenCalledWith(
        expect.stringContaining('consulta_cep'),
      );
    });
  });

  describe('consulta_cnpj', () => {
    it('devolve os dados da empresa como JSON quando o CNPJ existe', async () => {
      fakeBrasilApi.lookupCnpj.mockResolvedValue({
        cnpj: '19131243000197',
        razaoSocial: 'OPEN KNOWLEDGE BRASIL',
        nomeFantasia: 'REDE PELO CONHECIMENTO LIVRE',
        situacaoCadastral: 'ATIVA',
        matrizOuFilial: 'MATRIZ',
        atividadePrincipal: 'Atividades de organizações associativas',
        municipio: 'SAO PAULO',
        uf: 'SP',
      });

      const result = (await client.callTool({
        name: 'consulta_cnpj',
        arguments: { cnpj: '19.131.243/0001-97' },
      })) as ToolCallResult;

      expect(fakeBrasilApi.lookupCnpj).toHaveBeenCalledWith(
        '19.131.243/0001-97',
      );
      expect(result.isError).toBeFalsy();
      const payload = JSON.parse(result.content[0].text) as {
        encontrado: boolean;
        empresa: { razaoSocial: string };
      };
      expect(payload.encontrado).toBe(true);
      expect(payload.empresa.razaoSocial).toBe('OPEN KNOWLEDGE BRASIL');
    });

    it('devolve encontrado:false quando o CNPJ não existe', async () => {
      fakeBrasilApi.lookupCnpj.mockResolvedValue(null);

      const result = (await client.callTool({
        name: 'consulta_cnpj',
        arguments: { cnpj: '00.000.000/0000-00' },
      })) as ToolCallResult;

      expect(result.isError).toBeFalsy();
      expect(JSON.parse(result.content[0].text)).toEqual({
        encontrado: false,
        motivo: 'CNPJ não encontrado',
      });
    });

    it('devolve isError quando a BrasilAPI está indisponível', async () => {
      fakeBrasilApi.lookupCnpj.mockRejectedValue(
        new Error('BrasilAPI indisponível no momento'),
      );

      const result = (await client.callTool({
        name: 'consulta_cnpj',
        arguments: { cnpj: '19131243000197' },
      })) as ToolCallResult;

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('indisponível');
    });
  });
});
