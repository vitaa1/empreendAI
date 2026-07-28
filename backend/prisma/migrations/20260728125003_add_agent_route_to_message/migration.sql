-- CreateEnum
CREATE TYPE "AgentRoute" AS ENUM ('FINANCE', 'SALES', 'ANALYST', 'GENERAL');

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "route" "AgentRoute";

-- ATENÇÃO: o `prisma migrate dev` gerou aqui, junto com o que está acima, um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão.
-- O índice HNSW é criado por SQL manual em 20260726174140_add_knowledge_chunk
-- e não tem como ser declarado no schema.prisma, então o Prisma o enxerga como
-- índice "sobrando" e vai propor apagá-lo em TODA migration futura. Toda
-- migration gerada daqui pra frente precisa ser lida antes de ser aplicada,
-- com essa linha de DROP removida.
