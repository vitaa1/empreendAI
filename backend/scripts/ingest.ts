// Script standalone (não passa pelo bootstrap do Nest) — mesmo padrão de
// prisma/seed.ts. Roda via `npm run ingest`, lê backend/knowledge/*.md e
// popula KnowledgeChunk. Idempotente por documento: apaga e reinsere todos
// os chunks daquele docSlug a cada execução (evita chunk órfão se um
// documento encolher entre execuções).
import 'dotenv/config';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { PrismaClient } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { GeminiEmbeddingsProvider } from '../src/rag/embeddings/gemini-embeddings.provider';
import { extractTitle, splitMarkdown } from '../src/rag/markdown-splitter';

const KNOWLEDGE_DIR = path.join(__dirname, '..', 'knowledge');

interface SourceMetadata {
  source: string;
  sourceUrl: string;
}

const prisma = new PrismaClient();
const embeddingsProvider = new GeminiEmbeddingsProvider(new ConfigService());

async function ingestDocument(
  docSlug: string,
  markdown: string,
  metadata: SourceMetadata,
): Promise<number> {
  const title = extractTitle(markdown);
  const chunks = splitMarkdown(markdown);
  // Documento sem nenhuma seção com conteúdo é sempre um bug do corpus
  // (título sem "##" nenhum, ou seções vazias) — nunca um caso válido.
  // Sem essa checagem, o script apagaria os chunks antigos desse docSlug
  // e não inseriria nada no lugar, silenciosamente.
  if (chunks.length === 0) {
    throw new Error(`"${docSlug}" gerou 0 chunks — documento sem conteúdo?`);
  }
  const embeddings = await embeddingsProvider.embedDocuments(
    chunks.map((c) => c.chunk),
  );

  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`DELETE FROM "KnowledgeChunk" WHERE "docSlug" = ${docSlug}`;

    for (let i = 0; i < chunks.length; i++) {
      // embedding vai como string ("[0.1,0.2,...]") + cast ::vector — o
      // Prisma serializa number[] como array do Postgres, não como
      // vector, e o cast direto sobre um array falha.
      const embeddingLiteral = JSON.stringify(embeddings[i]);
      await tx.$executeRaw`
        INSERT INTO "KnowledgeChunk"
          ("id", "docSlug", "title", "source", "sourceUrl", "chunk", "chunkIndex", "embedding", "createdAt")
        VALUES
          (${randomUUID()}, ${docSlug}, ${title}, ${metadata.source}, ${metadata.sourceUrl}, ${chunks[i].chunk}, ${i}, ${embeddingLiteral}::vector, now())
      `;
    }
  });

  return chunks.length;
}

async function main(): Promise<void> {
  const sourcesPath = path.join(KNOWLEDGE_DIR, 'sources.json');
  const sources = JSON.parse(fs.readFileSync(sourcesPath, 'utf-8')) as Record<
    string,
    SourceMetadata
  >;

  const files = fs
    .readdirSync(KNOWLEDGE_DIR)
    .filter((file) => file.endsWith('.md'));

  for (const file of files) {
    const docSlug = file.replace(/\.md$/, '');
    const metadata = sources[docSlug];
    if (!metadata) {
      throw new Error(
        `Sem metadados de fonte para "${docSlug}" em knowledge/sources.json`,
      );
    }

    const markdown = fs.readFileSync(path.join(KNOWLEDGE_DIR, file), 'utf-8');
    const chunkCount = await ingestDocument(docSlug, markdown, metadata);
    console.log(`${docSlug}: ${chunkCount} chunks`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
