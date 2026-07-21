-- CreateIndex
CREATE INDEX "Expense_businessId_createdAt_idx" ON "Expense"("businessId", "createdAt");

-- CreateIndex
CREATE INDEX "Revenue_businessId_createdAt_idx" ON "Revenue"("businessId", "createdAt");
