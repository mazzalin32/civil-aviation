-- Live chat sync: the browser asks "what changed in this thread since…" instead of holding a
-- server-sent-events connection open (which can't work across several serverless instances).

-- AlterTable: department messages get an updatedAt, like case messages already have.
ALTER TABLE "GroupMessage" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "MatterMessage_matterId_updatedAt_idx" ON "MatterMessage"("matterId", "updatedAt");

-- CreateIndex
CREATE INDEX "GroupMessage_organizationId_updatedAt_idx" ON "GroupMessage"("organizationId", "updatedAt");
