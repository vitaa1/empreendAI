-- Integridade referencial do tenant no Reversal. O businessId já era gravado
-- correto pelo service (reverseItem só o usa depois de achar o item sob aquele
-- negócio), mas todo outro model multi-tenant declara a FK — sem ela, um script
-- de manutenção ou seed poderia gravar um estorno órfão sem o banco reclamar.

-- AddForeignKey
ALTER TABLE "Reversal" ADD CONSTRAINT "Reversal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cinto e suspensório para o invariante que sustenta o cálculo de faturamento:
-- a soma de estornos de um mês nunca pode passar a de vendas dele. Hoje isso é
-- garantido pela guarda atômica em SalesService.reverseItem; o CHECK segura o
-- caso de aparecer um segundo caminho de escrita no futuro.
ALTER TABLE "SaleItem" ADD CONSTRAINT "SaleItem_reversedQuantity_check"
  CHECK ("reversedQuantity" >= 0 AND "reversedQuantity" <= "quantity");

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo mesmo
-- motivo descrito em 20260728125003_add_agent_route_to_message.
