import { RagService } from '../../rag/rag.service';
import { createBuscarConhecimentoTool } from './buscar-conhecimento.tool';

describe('createBuscarConhecimentoTool', () => {
  it('chama o RagService com o businessId do config e a pergunta, devolvendo encontrado:true', async () => {
    const ragService = {
      search: jest.fn().mockResolvedValue([
        {
          trecho: 'O DAS é composto por INSS + ICMS/ISS.',
          titulo: 'MEI e o DAS',
          fonte: 'Portal do Empreendedor',
        },
      ]),
    } as unknown as RagService;

    const tool = createBuscarConhecimentoTool(ragService);

    const result = await tool.invoke(
      { pergunta: 'quanto pago de DAS?' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(ragService.search).toHaveBeenCalledWith(
      'biz-1',
      'quanto pago de DAS?',
    );
    expect(result).toEqual({
      encontrado: true,
      resultados: [
        {
          trecho: 'O DAS é composto por INSS + ICMS/ISS.',
          titulo: 'MEI e o DAS',
          fonte: 'Portal do Empreendedor',
        },
      ],
    });
  });

  it('devolve encontrado:false (sem lançar) quando a busca não retorna nada acima do threshold', async () => {
    const ragService = {
      search: jest.fn().mockResolvedValue([]),
    } as unknown as RagService;

    const tool = createBuscarConhecimentoTool(ragService);

    const result = await tool.invoke(
      { pergunta: 'qual a capital da Mongólia?' },
      { configurable: { businessId: 'biz-1' } },
    );

    expect(result).toEqual({ encontrado: false });
  });

  it('lança erro quando businessId não está presente no config', async () => {
    const ragService = { search: jest.fn() } as unknown as RagService;
    const tool = createBuscarConhecimentoTool(ragService);

    await expect(
      tool.invoke({ pergunta: 'o que é fluxo de caixa?' }, {}),
    ).rejects.toThrow('businessId ausente');
    expect(ragService.search).not.toHaveBeenCalled();
  });

  it('rejeita pergunta vazia', async () => {
    const ragService = { search: jest.fn() } as unknown as RagService;
    const tool = createBuscarConhecimentoTool(ragService);

    await expect(
      tool.invoke({ pergunta: '' }, { configurable: { businessId: 'biz-1' } }),
    ).rejects.toThrow();
    expect(ragService.search).not.toHaveBeenCalled();
  });

  it('rejeita pergunta acima de 500 caracteres sem gerar embedding', async () => {
    // Cada chamada vira uma requisição de embedding paga — texto colado
    // gigante deve ser barrado na fronteira da tool, antes do RagService.
    const ragService = { search: jest.fn() } as unknown as RagService;
    const tool = createBuscarConhecimentoTool(ragService);

    await expect(
      tool.invoke(
        { pergunta: 'a'.repeat(501) },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow();
    expect(ragService.search).not.toHaveBeenCalled();
  });

  it('genericiza erro que não seja uma HttpException curada', async () => {
    const ragService = {
      search: jest.fn().mockRejectedValue(new Error('conexão perdida')),
    } as unknown as RagService;

    const tool = createBuscarConhecimentoTool(ragService);

    await expect(
      tool.invoke(
        { pergunta: 'o que é fluxo de caixa?' },
        { configurable: { businessId: 'biz-1' } },
      ),
    ).rejects.toThrow('Não foi possível completar a ação.');
  });
});
