-- Regime de caixa (docs/adr/0001): Despesa passa a significar "dinheiro que
-- saiu", e o Lucro conta apenas despesa paga. O default da coluna acompanha o
-- do service para que quem insere por fora (seed, scripts, testes) caia na
-- mesma regra — antes, service e banco divergiam.

-- AlterTable
ALTER TABLE "Expense" ALTER COLUMN "paid" SET DEFAULT true;

-- Backfill. As linhas existentes com paid = false nasceram do default antigo,
-- que significava "não especificado" — não de alguém declarar que não pagou.
-- Sem isto, uma despesa registrada como "gastei 50 no gás" sairia do Lucro em
-- silêncio, e o resultado de meses já fechados mudaria sem nada ter sido pago
-- a menos. Marca-se como paga para preservar o significado original.
-- Conta a Pagar registrada deliberadamente antes desta migration é indistinta
-- do default antigo no banco e também será marcada como paga: aceito, por ser
-- o erro menos danoso dos dois.
UPDATE "Expense" SET "paid" = true WHERE "paid" = false;

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo mesmo
-- motivo descrito em 20260728125003_add_agent_route_to_message.
