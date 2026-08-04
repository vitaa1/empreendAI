-- Renomeia Revenue para OtherRevenue. O nome antigo mentia: o model nunca
-- significou "receita", e sim "receita que NÃO veio de venda" — o conceito
-- guarda-chuva é o Faturamento (Venda + OtherRevenue). Ver CONTEXT.md.
--
-- ESCRITO À MÃO. O `prisma migrate dev` gerou para este mesmo schema um
-- `DROP TABLE "Revenue"` + `CREATE TABLE "OtherRevenue"`, com o aviso "all the
-- data it contains will be lost". Rename de model é indistinguível, para o
-- Prisma, de apagar um model e criar outro. Como o docker-compose.prod.yml
-- roda `migrate deploy` automaticamente antes do backend subir, aquela versão
-- não ficaria contida no ambiente de desenvolvimento: apagaria as receitas em
-- produção. Substituído por RENAME puro, que preserva os dados.
--
-- Renomear a tabela no Postgres NÃO renomeia índices nem constraints, por isso
-- cada um aparece abaixo explicitamente — sem eles, o banco ficaria com objetos
-- chamados "Revenue_*" numa tabela "OtherRevenue", e a próxima migration
-- gerada tentaria "corrigir" a divergência.

-- RenameTable
ALTER TABLE "Revenue" RENAME TO "OtherRevenue";

-- RenameConstraint (renomear a PK renomeia junto o índice que a sustenta)
ALTER TABLE "OtherRevenue" RENAME CONSTRAINT "Revenue_pkey" TO "OtherRevenue_pkey";
ALTER TABLE "OtherRevenue" RENAME CONSTRAINT "Revenue_businessId_fkey" TO "OtherRevenue_businessId_fkey";

-- RenameIndex
ALTER INDEX "Revenue_businessId_idx" RENAME TO "OtherRevenue_businessId_idx";
ALTER INDEX "Revenue_businessId_createdAt_idx" RENAME TO "OtherRevenue_businessId_createdAt_idx";

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo mesmo
-- motivo descrito em 20260728125003_add_agent_route_to_message.
