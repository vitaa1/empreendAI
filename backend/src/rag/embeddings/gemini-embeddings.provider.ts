import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmbeddingsProvider } from './embeddings-provider.interface';

const DEFAULT_MODEL = 'gemini-embedding-001';
// O modelo nativo devolve 3072 dims — o pgvector rejeita índice HNSW em
// colunas vector com mais de 2000 dimensões (confirmado empiricamente),
// então truncamos via outputDimensionality. A API não devolve o vetor já
// normalizado quando truncado (norma medida ~0.59), por isso a
// renormalização L2 abaixo é obrigatória, não defensiva.
const OUTPUT_DIMENSIONALITY = 768;
// Tamanho de lote conservador para o endpoint batchEmbedContents.
const BATCH_SIZE = 50;
const REQUEST_TIMEOUT_MS = 15_000;

type TaskType = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';

interface BatchEmbedContentsResponse {
  embeddings: { values: number[] }[];
}

function l2Normalize(vector: number[]): number[] {
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  if (norm === 0) return vector;
  return vector.map((value) => value / norm);
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

@Injectable()
export class GeminiEmbeddingsProvider implements EmbeddingsProvider {
  private readonly logger = new Logger(GeminiEmbeddingsProvider.name);

  constructor(private readonly configService: ConfigService) {}

  embedDocuments(texts: string[]): Promise<number[][]> {
    return this.embedAll(texts, 'RETRIEVAL_DOCUMENT');
  }

  async embedQuery(text: string): Promise<number[]> {
    const [embedding] = await this.embedAll([text], 'RETRIEVAL_QUERY');
    return embedding;
  }

  private async embedAll(
    texts: string[],
    taskType: TaskType,
  ): Promise<number[][]> {
    const results: number[][] = [];
    for (const batch of chunk(texts, BATCH_SIZE)) {
      results.push(...(await this.embedBatch(batch, taskType)));
    }
    return results;
  }

  // API key resolvida aqui (lazy), nunca no construtor: este provider é um
  // provider comum do módulo (não só uma dependência interna de uma
  // factory), então o Nest sempre o instancia — inclusive em testes que
  // nunca chegam a chamar embedDocuments/embedQuery. Resolver a key no
  // construtor quebraria a AppModule inteira em qualquer ambiente sem
  // GEMINI_API_KEY (CI), mesmo padrão de gemini-llm.provider.ts.
  private async embedBatch(
    texts: string[],
    taskType: TaskType,
  ): Promise<number[][]> {
    const apiKey = this.configService.getOrThrow<string>('GEMINI_API_KEY');
    const model =
      this.configService.get<string>('GEMINI_EMBEDDING_MODEL') ?? DEFAULT_MODEL;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:batchEmbedContents?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requests: texts.map((text) => ({
            model: `models/${model}`,
            content: { parts: [{ text }] },
            taskType,
            outputDimensionality: OUTPUT_DIMENSIONALITY,
          })),
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );

    if (!response.ok) {
      // O corpo costuma trazer a causa real (quota excedida, modelo
      // inválido, etc.) — logar aqui é o que teria poupado tempo de debug
      // de rate limit durante o desenvolvimento desta feature. A key
      // (só na URL) nunca aparece no corpo da resposta, então é seguro
      // logar por inteiro.
      const errorBody = await response.text();
      this.logger.error(
        `Falha ao gerar embeddings (HTTP ${response.status}): ${errorBody}`,
      );
      throw new Error(`Falha ao gerar embeddings (HTTP ${response.status})`);
    }

    const body = (await response.json()) as BatchEmbedContentsResponse;
    return body.embeddings.map((embedding) => l2Normalize(embedding.values));
  }
}
