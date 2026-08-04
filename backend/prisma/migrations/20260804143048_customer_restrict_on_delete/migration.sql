-- Cliente com Venda registrada não pode mais ser removido: antes, o SET NULL
-- apagava o vínculo de toda venda do cliente em silêncio, mutando lançamento
-- histórico. Alinha com a política que Produto já tinha. Ver CONTEXT.md
-- (termos Cliente e Venda).

-- DropForeignKey
ALTER TABLE "Sale" DROP CONSTRAINT "Sale_customerId_fkey";

-- AddForeignKey
ALTER TABLE "Sale" ADD CONSTRAINT "Sale_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo
-- mesmo motivo descrito em 20260728125003_add_agent_route_to_message: o índice
-- HNSW nasce de SQL manual e não é declarável no schema.prisma, então o Prisma
-- o enxerga como sobrando e propõe apagá-lo em TODA migration futura.
