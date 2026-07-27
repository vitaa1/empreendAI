// Em modo ESM o jest não injeta o global `jest` — importar de @jest/globals
// é obrigatório para usar jest.fn().
import { jest } from '@jest/globals';
import { BrasilApiClient } from './brasil-api.client.js';

type FetchFn = typeof globalThis.fetch;

const createFetchMock = () => jest.fn<FetchFn>();

function okResponse(body: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => body,
  } as Response;
}

function errorResponse(status: number): Response {
  return { ok: false, status } as Response;
}

const cepBody = {
  cep: '01310100',
  state: 'SP',
  city: 'São Paulo',
  neighborhood: 'Bela Vista',
  street: 'Avenida Paulista',
};

const cnpjBody = {
  cnpj: '19131243000197',
  razao_social: 'OPEN KNOWLEDGE BRASIL',
  nome_fantasia: 'REDE PELO CONHECIMENTO LIVRE',
  descricao_situacao_cadastral: 'ATIVA',
  descricao_identificador_matriz_filial: 'MATRIZ',
  cnae_fiscal_descricao: 'Atividades de organizações associativas',
  municipio: 'SAO PAULO',
  uf: 'SP',
};

describe('BrasilApiClient', () => {
  let fetchMock: ReturnType<typeof createFetchMock>;
  let client: BrasilApiClient;

  beforeEach(() => {
    fetchMock = createFetchMock();
    client = new BrasilApiClient(fetchMock);
  });

  describe('lookupCep', () => {
    it('consulta o endpoint v2 e devolve o endereço mapeado', async () => {
      fetchMock.mockResolvedValue(okResponse(cepBody));

      const result = await client.lookupCep('01310100');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://brasilapi.com.br/api/cep/v2/01310100',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(result).toEqual({
        cep: '01310100',
        estado: 'SP',
        cidade: 'São Paulo',
        bairro: 'Bela Vista',
        rua: 'Avenida Paulista',
      });
    });

    it('normaliza separadores comuns antes de validar ("01310-100")', async () => {
      fetchMock.mockResolvedValue(okResponse(cepBody));

      await client.lookupCep('01310-100');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://brasilapi.com.br/api/cep/v2/01310100',
        expect.anything(),
      );
    });

    it.each(['abc', '1234567', '123456789', '01310-10a', '../etc/passwd'])(
      'rejeita entrada inválida (%s) antes de qualquer fetch',
      async (entrada) => {
        await expect(client.lookupCep(entrada)).rejects.toThrow('CEP inválido');
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('devolve null quando a API responde 404 (CEP inexistente)', async () => {
      fetchMock.mockResolvedValue(errorResponse(404));

      await expect(client.lookupCep('99999999')).resolves.toBeNull();
    });

    it('lança erro de indisponibilidade em status inesperado', async () => {
      fetchMock.mockResolvedValue(errorResponse(500));

      await expect(client.lookupCep('01310100')).rejects.toThrow(
        'BrasilAPI indisponível',
      );
    });

    it('lança erro de indisponibilidade quando a API responde 200 com corpo não-JSON', async () => {
      fetchMock.mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError('Unexpected token < in JSON');
        },
      } as unknown as Response);

      await expect(client.lookupCep('01310100')).rejects.toThrow(
        'BrasilAPI indisponível',
      );
    });

    it('lança erro de indisponibilidade quando o fetch rejeita (timeout/rede)', async () => {
      fetchMock.mockRejectedValue(new Error('The operation was aborted'));

      await expect(client.lookupCep('01310100')).rejects.toThrow(
        'BrasilAPI indisponível',
      );
    });
  });

  describe('lookupCnpj', () => {
    it('consulta o endpoint v1 e devolve os dados mapeados', async () => {
      fetchMock.mockResolvedValue(okResponse(cnpjBody));

      const result = await client.lookupCnpj('19131243000197');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://brasilapi.com.br/api/cnpj/v1/19131243000197',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
      expect(result).toEqual({
        cnpj: '19131243000197',
        razaoSocial: 'OPEN KNOWLEDGE BRASIL',
        nomeFantasia: 'REDE PELO CONHECIMENTO LIVRE',
        situacaoCadastral: 'ATIVA',
        matrizOuFilial: 'MATRIZ',
        atividadePrincipal: 'Atividades de organizações associativas',
        municipio: 'SAO PAULO',
        uf: 'SP',
      });
    });

    it('normaliza a máscara padrão ("19.131.243/0001-97")', async () => {
      fetchMock.mockResolvedValue(okResponse(cnpjBody));

      await client.lookupCnpj('19.131.243/0001-97');

      expect(fetchMock).toHaveBeenCalledWith(
        'https://brasilapi.com.br/api/cnpj/v1/19131243000197',
        expect.anything(),
      );
    });

    it.each(['abc', '1913124300019', '191312430001970', 'https://x.com'])(
      'rejeita entrada inválida (%s) antes de qualquer fetch',
      async (entrada) => {
        await expect(client.lookupCnpj(entrada)).rejects.toThrow(
          'CNPJ inválido',
        );
        expect(fetchMock).not.toHaveBeenCalled();
      },
    );

    it('devolve null quando a API responde 404 (CNPJ inexistente)', async () => {
      fetchMock.mockResolvedValue(errorResponse(404));

      await expect(client.lookupCnpj('19131243000197')).resolves.toBeNull();
    });

    it('lança erro de indisponibilidade em status inesperado', async () => {
      fetchMock.mockResolvedValue(errorResponse(429));

      await expect(client.lookupCnpj('19131243000197')).rejects.toThrow(
        'BrasilAPI indisponível',
      );
    });
  });
});
