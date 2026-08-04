-- Estorno de venda: declaração de que uma Venda registrou mais do que de fato
-- aconteceu. Ver docs/adr/0002-estorno-parcial-retroativo.md e CONTEXT.md.

-- SaleItem.reversedQuantity é contador, não derivado: permite a guarda atômica
-- do estorno via UPDATE condicional, mesmo padrão da baixa de estoque.
-- AlterTable
ALTER TABLE "SaleItem" ADD COLUMN     "reversedQuantity" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Reversal" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "attributedAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Reversal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Reversal_businessId_attributedAt_idx" ON "Reversal"("businessId", "attributedAt");

-- CreateIndex
CREATE INDEX "Reversal_saleItemId_idx" ON "Reversal"("saleItemId");

-- AddForeignKey
ALTER TABLE "Reversal" ADD CONSTRAINT "Reversal_saleItemId_fkey" FOREIGN KEY ("saleItemId") REFERENCES "SaleItem"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo mesmo
-- motivo descrito em 20260728125003_add_agent_route_to_message.
