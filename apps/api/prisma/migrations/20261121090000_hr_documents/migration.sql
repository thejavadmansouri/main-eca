-- CreateTable
CREATE TABLE "EmployeeDocument" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "chequeNumber" TEXT,
    "chequeAmount" DOUBLE PRECISION,
    "chequeCurrency" TEXT DEFAULT 'RIAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeDocumentPage" (
    "id" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "pageNumber" INTEGER NOT NULL,
    "side" TEXT DEFAULT 'SINGLE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeDocumentPage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HrOnboardingRequest" (
    "id" TEXT NOT NULL,
    "clientRequestId" TEXT NOT NULL,
    "employeeId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HrOnboardingRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmployeeDocument_employeeId_idx" ON "EmployeeDocument"("employeeId");

-- CreateIndex
CREATE INDEX "EmployeeDocument_type_idx" ON "EmployeeDocument"("type");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeDocumentPage_assetId_key" ON "EmployeeDocumentPage"("assetId");

-- CreateIndex
CREATE INDEX "EmployeeDocumentPage_documentId_idx" ON "EmployeeDocumentPage"("documentId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeDocumentPage_documentId_pageNumber_key" ON "EmployeeDocumentPage"("documentId", "pageNumber");

-- CreateIndex
CREATE UNIQUE INDEX "HrOnboardingRequest_clientRequestId_key" ON "HrOnboardingRequest"("clientRequestId");

-- CreateIndex
CREATE INDEX "HrOnboardingRequest_employeeId_idx" ON "HrOnboardingRequest"("employeeId");

-- AddForeignKey
ALTER TABLE "EmployeeDocument" ADD CONSTRAINT "EmployeeDocument_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocumentPage" ADD CONSTRAINT "EmployeeDocumentPage_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "EmployeeDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeDocumentPage" ADD CONSTRAINT "EmployeeDocumentPage_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HrOnboardingRequest" ADD CONSTRAINT "HrOnboardingRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE SET NULL ON UPDATE CASCADE;


