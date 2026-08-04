-- Meta de faturamento por mês. Antes desta tabela, a Meta existia apenas na
-- transcrição da conversa — estado de negócio guardado pelo LLM, que sumia ao
-- abrir uma conversa nova. Ver CONTEXT.md, termo "Meta".

-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "businessId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "targetRevenue" DECIMAL(10,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- Uma Meta por mês, garantido no banco. É esta constraint que permite gravar
-- com upsert atômico em vez de SELECT + INSERT/UPDATE, e o índice que ela cria
-- atende também a leitura, sempre feita pelas duas colunas juntas.
CREATE UNIQUE INDEX "Goal_businessId_month_key" ON "Goal"("businessId", "month");

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_businessId_fkey" FOREIGN KEY ("businessId") REFERENCES "Business"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ATENÇÃO: o `prisma migrate dev` gerou aqui também um
-- `DROP INDEX "KnowledgeChunk_embedding_hnsw_idx"` — removido à mão, pelo mesmo
-- motivo descrito em 20260728125003_add_agent_route_to_message.
