-- CreateTable
CREATE TABLE "WoodOrderDraft" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "currentStep" INTEGER NOT NULL DEFAULT 1,
    "customerName" TEXT,
    "customerPhone" TEXT,
    "projectTitle" TEXT,
    "productType" TEXT,
    "partsCount" INTEGER NOT NULL DEFAULT 0,
    "isAutoSave" BOOLEAN NOT NULL DEFAULT false,
    "scopeKey" TEXT NOT NULL DEFAULT 'new',
    "payload" JSONB NOT NULL,
    "createdById" TEXT NOT NULL,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WoodOrderDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WoodOrderDraft_createdById_isAutoSave_scopeKey_idx" ON "WoodOrderDraft"("createdById", "isAutoSave", "scopeKey");

-- CreateIndex
CREATE INDEX "WoodOrderDraft_isAutoSave_updatedAt_idx" ON "WoodOrderDraft"("isAutoSave", "updatedAt");

-- AddForeignKey
ALTER TABLE "WoodOrderDraft" ADD CONSTRAINT "WoodOrderDraft_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WoodOrderDraft" ADD CONSTRAINT "WoodOrderDraft_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
