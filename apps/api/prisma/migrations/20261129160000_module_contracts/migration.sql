CREATE TABLE "ModuleContract" (
  "id" TEXT PRIMARY KEY, "companyId" TEXT NOT NULL REFERENCES "Company"("id") ON UPDATE CASCADE,
  "period" TEXT NOT NULL, "lines" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ModuleContract_companyId_createdAt_idx" ON "ModuleContract"("companyId","createdAt");
