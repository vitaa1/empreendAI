import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { GeminiEmbeddingsProvider } from './gemini-embeddings.provider';

function l2Norm(vector: number[]): number {
  return Math.sqrt(vector.reduce((sum, v) => sum + v * v, 0));
}

function fakeEmbeddingsResponse(count: number) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      // valores não normalizados de propósito (norma != 1), pra provar que
      // o provider renormaliza — é exatamente o que a API real devolve com
      // outputDimensionality != 3072 (nativo).
      embeddings: Array.from({ length: count }, () => ({
        values: [3, 4, 0], // norma 5
      })),
    }),
  };
}

describe('GeminiEmbeddingsProvider', () => {
  const buildProvider = async (config: Record<string, string>) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        GeminiEmbeddingsProvider,
        {
          provide: ConfigService,
          useValue: {
            getOrThrow: (key: string) => {
              if (!(key in config)) {
                throw new Error(`Missing config: ${key}`);
              }
              return config[key];
            },
            get: (key: string) => config[key],
          },
        },
      ],
    }).compile();

    return moduleRef.get(GeminiEmbeddingsProvider);
  };

  let fetchMock: jest.Mock;

  beforeEach(() => {
    fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it('não lança erro na construção quando GEMINI_API_KEY não está configurado', async () => {
    // Mesma razão do GeminiLlmProvider: este provider é um provider comum
    // do módulo, instanciado sempre pelo Nest — resolver a key no
    // construtor quebraria a AppModule inteira em qualquer ambiente sem
    // GEMINI_API_KEY (CI).
    await expect(buildProvider({})).resolves.toBeInstanceOf(
      GeminiEmbeddingsProvider,
    );
  });

  it('embedDocuments retorna vetores renormalizados (norma L2 == 1) usando taskType RETRIEVAL_DOCUMENT', async () => {
    fetchMock.mockResolvedValue(fakeEmbeddingsResponse(2));
    const provider = await buildProvider({ GEMINI_API_KEY: 'fake-key' });

    const result = await provider.embedDocuments(['doc um', 'doc dois']);

    expect(result).toHaveLength(2);
    result.forEach((vector) => expect(l2Norm(vector)).toBeCloseTo(1, 5));

    const [, options] = fetchMock.mock.calls[0];
    const body = JSON.parse(options.body as string) as {
      requests: { taskType: string; outputDimensionality: number }[];
    };
    expect(body.requests).toHaveLength(2);
    body.requests.forEach((req) => {
      expect(req.taskType).toBe('RETRIEVAL_DOCUMENT');
      expect(req.outputDimensionality).toBe(768);
    });
  });

  it('embedQuery retorna um único vetor usando taskType RETRIEVAL_QUERY', async () => {
    fetchMock.mockResolvedValue(fakeEmbeddingsResponse(1));
    const provider = await buildProvider({ GEMINI_API_KEY: 'fake-key' });

    const result = await provider.embedQuery('pergunta do usuário');

    expect(result).toHaveLength(3);
    expect(l2Norm(result)).toBeCloseTo(1, 5);

    const [, options] = fetchMock.mock.calls[0];
    const body = JSON.parse(options.body as string) as {
      requests: { taskType: string }[];
    };
    expect(body.requests).toHaveLength(1);
    expect(body.requests[0].taskType).toBe('RETRIEVAL_QUERY');
  });

  it('lança erro quando GEMINI_API_KEY não está configurado e o método é chamado', async () => {
    const provider = await buildProvider({});

    await expect(provider.embedQuery('pergunta')).rejects.toThrow(
      'Missing config',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lança erro quando a API responde com status de erro', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'Quota exceeded',
    });
    const provider = await buildProvider({ GEMINI_API_KEY: 'fake-key' });

    await expect(provider.embedQuery('pergunta')).rejects.toThrow(/429/);
  });

  it('fatia mais de 50 textos em lotes de 50', async () => {
    fetchMock
      .mockResolvedValueOnce(fakeEmbeddingsResponse(50))
      .mockResolvedValueOnce(fakeEmbeddingsResponse(10));
    const provider = await buildProvider({ GEMINI_API_KEY: 'fake-key' });

    const textos = Array.from({ length: 60 }, (_, i) => `doc ${i}`);
    const result = await provider.embedDocuments(textos);

    expect(result).toHaveLength(60);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
