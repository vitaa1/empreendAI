-- CreateTable
CREATE TABLE "KnowledgeChunk" (
    "id" TEXT NOT NULL,
    "docSlug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "chunk" TEXT NOT NULL,
    "chunkIndex" INTEGER NOT NULL,
    "embedding" vector(768) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KnowledgeChunk_docSlug_idx" ON "KnowledgeChunk"("docSlug");

-- CreateIndex (HNSW, criado manualmente — o Prisma não tem sintaxe para
-- declarar índices HNSW no schema.prisma, então este índice nunca aparece
-- no `schema.prisma` e precisa ser recriado à mão em qualquer migration
-- futura que recrie esta tabela. Com o corpus atual (~50 chunks) o
-- planner do Postgres prefere seq scan a este índice — ele existe para o
-- caminho de crescimento do corpus, não porque seja necessário hoje.)
CREATE INDEX "KnowledgeChunk_embedding_hnsw_idx" ON "KnowledgeChunk"
  USING hnsw ("embedding" vector_cosine_ops);
