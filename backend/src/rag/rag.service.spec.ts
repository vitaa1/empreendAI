import { PrismaService } from '../prisma/prisma.service';
import { EmbeddingsProvider } from './embeddings/embeddings-provider.interface';
import { RagService } from './rag.service';

describe('RagService', () => {
  function buildService(queryRawResult: unknown[]) {
    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue(queryRawResult),
    } as unknown as PrismaService;
    const embeddings = {
      embedQuery: jest.fn().mockResolvedValue([0.1, 0.2, 0.3]),
      embedDocuments: jest.fn(),
    } as unknown as EmbeddingsProvider;

    return { service: new RagService(prisma, embeddings), prisma, embeddings };
  }

  it('embeda a pergunta e mapeia as linhas retornadas para trecho/titulo/fonte', async () => {
    const { service, embeddings } = buildService([
      {
        chunk: 'texto do chunk',
        title: 'MEI e o DAS',
        source: 'Portal do Empreendedor',
        dist: 0.2,
      },
    ]);

    const result = await service.search('business-1', 'quanto pago de DAS?');

    expect(embeddings.embedQuery).toHaveBeenCalledWith('quanto pago de DAS?');
    expect(result).toEqual([
      {
        trecho: 'texto do chunk',
        titulo: 'MEI e o DAS',
        fonte: 'Portal do Empreendedor',
      },
    ]);
  });

  it('retorna array vazio (não lança) quando nada fica abaixo do threshold', async () => {
    const { service } = buildService([]);

    const result = await service.search(
      'business-1',
      'qual a capital da Mongólia?',
    );

    expect(result).toEqual([]);
  });

  it('passa o threshold e o limite k como parâmetros da query, não interpolados na string', async () => {
    const { service, prisma } = buildService([]);

    await service.search('business-1', 'pergunta qualquer');

    const call = (prisma.$queryRaw as jest.Mock).mock.calls[0];
    const values = call.slice(1);
    expect(values).toEqual(
      expect.arrayContaining([
        expect.stringContaining('0.1'), // vetor serializado do embedQuery mockado
        0.35,
        4,
      ]),
    );
  });

  it('não filtra por businessId na query (base de conhecimento é global por design)', async () => {
    const { service, prisma } = buildService([]);

    await service.search('business-1', 'pergunta');
    const firstCallValues = (prisma.$queryRaw as jest.Mock).mock.calls[0].slice(
      1,
    );

    await service.search('business-2', 'pergunta');
    const secondCallValues = (
      prisma.$queryRaw as jest.Mock
    ).mock.calls[1].slice(1);

    expect(firstCallValues).toEqual(secondCallValues);
  });
});
