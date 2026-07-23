import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { GeminiLlmProvider } from './gemini-llm.provider';

describe('GeminiLlmProvider', () => {
  const buildProvider = async (config: Record<string, string>) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        GeminiLlmProvider,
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

    return moduleRef.get(GeminiLlmProvider);
  };

  it('retorna uma instância de ChatGoogleGenerativeAI configurada com o modelo do env', async () => {
    const provider = await buildProvider({
      GEMINI_API_KEY: 'fake-key',
      GEMINI_MODEL: 'gemini-2.5-pro',
    });

    const model = provider.getModel();

    expect(model).toBeInstanceOf(ChatGoogleGenerativeAI);
    expect(model.model).toBe('gemini-2.5-pro');
  });

  it('usa um modelo default quando GEMINI_MODEL não é informado', async () => {
    const provider = await buildProvider({ GEMINI_API_KEY: 'fake-key' });

    const model = provider.getModel();

    expect(model.model).toBe('gemini-flash-latest');
  });

  it('lança erro quando GEMINI_API_KEY não está configurado', async () => {
    await expect(buildProvider({})).rejects.toThrow('Missing config');
  });
});
