import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../../src/prisma/prisma.service';
import {
  EMBEDDINGS_PROVIDER,
  EmbeddingsProvider,
} from '../../../src/rag/embeddings/embeddings-provider.interface';
import { RagService } from '../../../src/rag/rag.service';
import { createTestApp } from '../support/app-factory';

const DOC_SLUG = 'e2e-rag-fixture';

// Vetores sintéticos "one-hot" (768 dims, um 1 e o resto 0) — já
// L2-normalizados (norma 1), sem precisar de embedding real. A distância
// cosseno entre dois one-hot em posições diferentes é sempre 1
// (ortogonais); entre o mesmo vetor, sempre 0. Isso torna o threshold
// (0.35) e o LIMIT (4) do RagService testáveis com precisão exata contra
// o Postgres real, sem depender da API do Gemini.
function oneHot(index: number): number[] {
  const vector = new Array(768).fill(0);
  vector[index] = 1;
  return vector;
}

const NEAR_EMBEDDING = oneHot(0); // distância 0 da query fake — sempre dentro do threshold
const FAR_EMBEDDING = oneHot(1); // distância 1 da query fake — sempre fora do threshold

function buildFakeEmbeddingsProvider(): EmbeddingsProvider {
  return {
    embedQuery: async () => NEAR_EMBEDDING,
    embedDocuments: async () => [],
  };
}

describe('RAG search (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let ragService: RagService;

  async function insertChunk(
    title: string,
    embedding: number[],
  ): Promise<void> {
    const literal = JSON.stringify(embedding);
    await prisma.$executeRaw`
      INSERT INTO "KnowledgeChunk"
        ("id", "docSlug", "title", "source", "sourceUrl", "chunk", "chunkIndex", "embedding", "createdAt")
      VALUES
        (${randomUUID()}, ${DOC_SLUG}, ${title}, 'Fonte Teste', 'https://example.com', ${`Conteúdo de "${title}"`}, 0, ${literal}::vector, now())
    `;
  }

  beforeAll(async () => {
    ({ app, prisma } = await createTestApp((builder) =>
      builder
        .overrideProvider(EMBEDDINGS_PROVIDER)
        .useValue(buildFakeEmbeddingsProvider()),
    ));
    ragService = app.get(RagService);
  });

  afterAll(async () => {
    await prisma.$executeRaw`DELETE FROM "KnowledgeChunk" WHERE "docSlug" = ${DOC_SLUG}`;
    await app.close();
  });

  afterEach(async () => {
    await prisma.$executeRaw`DELETE FROM "KnowledgeChunk" WHERE "docSlug" = ${DOC_SLUG}`;
  });

  // Guarda de processo, não de comportamento: o índice HNSW é criado por SQL
  // manual (o Prisma não sabe declarar HNSW no schema.prisma), então ele
  // aparece como índice "sobrando" para o Prisma, que propõe um DROP dele em
  // TODA migration gerada daqui pra frente. Isso já aconteceu de verdade na
  // Fase 4 e passou despercebido até alguém olhar o SQL. Sem este teste, uma
  // migration futura com o DROP esquecido dentro entra na main sem nada ficar
  // vermelho — a busca continuaria correta (só que em seq scan), e a perda de
  // desempenho só apareceria com o corpus grande, longe do commit que causou.
  it('mantém o índice HNSW da coluna embedding (migration não pode dropá-lo)', async () => {
    const [index] = await prisma.$queryRaw<{ indexdef: string }[]>`
      SELECT indexdef FROM pg_indexes
      WHERE tablename = 'KnowledgeChunk'
        AND indexname = 'KnowledgeChunk_embedding_hnsw_idx'
    `;

    expect(index).toBeDefined();
    expect(index.indexdef).toContain('hnsw');
    expect(index.indexdef).toContain('vector_cosine_ops');
  });

  it('retorna chunks dentro do threshold e exclui os que estão fora', async () => {
    await insertChunk('Fixture Perto', NEAR_EMBEDDING);
    await insertChunk('Fixture Longe', FAR_EMBEDDING);

    const resultados = await ragService.search('business-qualquer', 'pergunta');

    expect(resultados.map((r) => r.titulo)).toContain('Fixture Perto');
    expect(resultados.map((r) => r.titulo)).not.toContain('Fixture Longe');
  });

  it('respeita o limite de 4 resultados mesmo com mais linhas dentro do threshold', async () => {
    for (let i = 0; i < 6; i++) {
      await insertChunk(`Fixture Perto ${i}`, NEAR_EMBEDDING);
    }

    const resultados = await ragService.search('business-qualquer', 'pergunta');

    expect(resultados).toHaveLength(4);
  });

  it('devolve o mesmo resultado para negócios diferentes (base de conhecimento é global, não por tenant)', async () => {
    await insertChunk('Fixture Compartilhada', NEAR_EMBEDDING);

    const resultadosA = await ragService.search('business-a', 'pergunta');
    const resultadosB = await ragService.search('business-b', 'pergunta');

    expect(resultadosA).toEqual(resultadosB);
  });
});
