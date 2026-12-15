-- DropIndex
DROP INDEX "WoodOrderDraft_isAutoSave_updatedAt_idx";

-- AlterTable
ALTER TABLE "WoodOrderDraft" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "editingAt" TIMESTAMP(3),
ADD COLUMN     "editingById" TEXT,
ADD COLUMN     "estimatedTotal" DOUBLE PRECISION,
ADD COLUMN     "handoverNote" TEXT,
ADD COLUMN     "hasCustomerInfo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hasPricingInfo" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "hasSpecsInfo" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "WoodOrderDraft_isAutoSave_deletedAt_updatedAt_idx" ON "WoodOrderDraft"("isAutoSave", "deletedAt", "updatedAt");

-- AddForeignKey
ALTER TABLE "WoodOrderDraft" ADD CONSTRAINT "WoodOrderDraft_editingById_fkey" FOREIGN KEY ("editingById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
