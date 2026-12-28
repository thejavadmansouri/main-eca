-- Catch-up migration for ERP core modules (HR, Payroll, Treasury, Production/Workshop, WoodOffcut, CRM, Projects, Repair, Multi-branch)
-- that were previously applied directly to the local database between 20261013 and 20261119.
-- Written idempotently so existing installations can apply it safely without data loss.

-- 1. Enums
DO $$ BEGIN
  CREATE TYPE "CustomFieldType" AS ENUM ('TEXT', 'NUMBER', 'BOOLEAN', 'SELECT', 'DATE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
  CREATE TYPE "ProductionOrderStatus" AS ENUM ('DRAFT', 'PLANNED', 'IN_PROGRESS', 'QUALITY_CHECK', 'COMPLETED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
  CREATE TYPE "WorkstationStatus" AS ENUM ('IDLE', 'ACTIVE', 'MAINTENANCE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
  CREATE TYPE "ProjectContractStatus" AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'SUSPENDED', 'TERMINATED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;
DO $$ BEGIN
  CREATE TYPE "MilestoneStatus" AS ENUM ('PENDING', 'DUE', 'PAID', 'OVERDUE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 2. Missing Tables
CREATE TABLE IF NOT EXISTS "Company" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "nationalId" TEXT,
    "economicCode" TEXT,
    "registrationNo" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "postalCode" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'TOMAN',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Branch" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "FiscalYear" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FiscalYear_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomField" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "type" "CustomFieldType" NOT NULL DEFAULT 'TEXT',
    "options" TEXT[],
    "isRequired" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomField_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomFieldValue" (
    "id" TEXT NOT NULL,
    "customFieldId" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomFieldValue_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SmsConfig" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'kavenegar',
    "apiKey" TEXT NOT NULL DEFAULT '',
    "sender" TEXT NOT NULL DEFAULT '',
    "otpTemplate" TEXT NOT NULL DEFAULT '',
    "dailyCap" INTEGER NOT NULL DEFAULT 200,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SmsConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BillOfMaterials" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'عدد',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "version" INTEGER NOT NULL DEFAULT 1,
    "routingNote" TEXT,
    "estimatedLaborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "estimatedOverheadCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BillOfMaterials_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BomItem" (
    "id" TEXT NOT NULL,
    "bomId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'عدد',
    "scrapPercentage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "note" TEXT,

    CONSTRAINT "BomItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Workstation" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "hourlyRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "capacityMinutesPerDay" DOUBLE PRECISION NOT NULL DEFAULT 480,
    "status" "WorkstationStatus" NOT NULL DEFAULT 'IDLE',
    "location" TEXT,
    "assignedUserId" TEXT,
    "assignedUserName" TEXT,
    "color" TEXT DEFAULT '#3b82f6',
    "icon" TEXT DEFAULT 'Scissors',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "requiresInspection" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workstation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "BomOperation" (
    "id" TEXT NOT NULL,
    "bomId" TEXT NOT NULL,
    "workstationId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "durationMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "instructions" TEXT,

    CONSTRAINT "BomOperation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionOrder" (
    "id" TEXT NOT NULL,
    "orderNumber" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "bomId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "targetQuantity" DOUBLE PRECISION NOT NULL,
    "completedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scrapQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" "ProductionOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" INTEGER NOT NULL DEFAULT 1,
    "startDate" TIMESTAMP(3),
    "dueDate" TIMESTAMP(3),
    "actualEndDate" TIMESTAMP(3),
    "warehouseId" TEXT,
    "targetWarehouseId" TEXT,
    "companyId" TEXT,
    "branchId" TEXT,
    "notes" TEXT,
    "hardwareScope" TEXT NOT NULL DEFAULT 'WORKSHOP',
    "customerType" TEXT DEFAULT 'B2C',
    "customerName" TEXT,
    "customerPhone" TEXT,
    "endClientName" TEXT,
    "projectTitle" TEXT,
    "assignedInstaller" TEXT,
    "installerPhone" TEXT,
    "currentStage" TEXT DEFAULT 'CUTTING',
    "progressPercent" INTEGER NOT NULL DEFAULT 0,
    "trackingToken" TEXT,
    "estimatedCompletionDate" TIMESTAMP(3),
    "customerSignatureData" TEXT,
    "customerSignedAt" TIMESTAMP(3),
    "customRoute" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "estimatedMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "actualMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "currentStationStartedAt" TIMESTAMP(3),
    "isDelayed" BOOLEAN NOT NULL DEFAULT false,
    "isPaused" BOOLEAN NOT NULL DEFAULT false,
    "pausedAt" TIMESTAMP(3),
    "pauseReason" TEXT,
    "delayMinutes" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalMaterialCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalLaborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalOverheadCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductionOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionMaterialIssue" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "materialId" TEXT NOT NULL,
    "plannedQuantity" DOUBLE PRECISION NOT NULL,
    "issuedQuantity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isReturned" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "ProductionMaterialIssue_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionOrderOperation" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "workstationId" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "operatorName" TEXT,
    "actualMinutes" DOUBLE PRECISION,

    CONSTRAINT "ProductionOrderOperation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "QualityCheck" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "inspectorName" TEXT NOT NULL,
    "passed" BOOLEAN NOT NULL,
    "checklist" JSONB,
    "defects" TEXT,
    "inspectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QualityCheck_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Department" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "managerName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Employee" (
    "id" TEXT NOT NULL,
    "personnelCode" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "nationalId" TEXT NOT NULL,
    "birthCertificate" TEXT,
    "fatherName" TEXT,
    "birthDate" TEXT,
    "mobile" TEXT NOT NULL,
    "emergencyPhone" TEXT,
    "bloodType" TEXT,
    "gender" TEXT DEFAULT 'MALE',
    "militaryStatus" TEXT,
    "address" TEXT,
    "insuranceNumber" TEXT,
    "bankAccount" TEXT,
    "iban" TEXT,
    "maritalStatus" TEXT NOT NULL DEFAULT 'SINGLE',
    "childrenCount" INTEGER NOT NULL DEFAULT 0,
    "hireDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "terminationDate" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "jobTitle" TEXT NOT NULL,
    "departmentId" TEXT,
    "userId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmployeeContract" (
    "id" TEXT NOT NULL,
    "contractNumber" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "contractType" TEXT NOT NULL DEFAULT 'FIXED_TERM',
    "decreeType" TEXT NOT NULL DEFAULT 'INITIAL',
    "decreeTitle" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "issueDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "baseDailySalary" DOUBLE PRECISION NOT NULL,
    "baseMonthlySalary" DOUBLE PRECISION NOT NULL,
    "housingAllowance" DOUBLE PRECISION NOT NULL DEFAULT 9000000,
    "groceryAllowance" DOUBLE PRECISION NOT NULL DEFAULT 14000000,
    "childAllowancePerChild" DOUBLE PRECISION NOT NULL DEFAULT 7166184,
    "maritalAllowance" DOUBLE PRECISION NOT NULL DEFAULT 5000000,
    "seniorityAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "responsibilityAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "specialAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "educationDegree" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeContract_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PayrollPeriod" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "totalGrossPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalNetPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalWorkerInsurance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalEmployerInsurance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalIncomeTax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "slipsCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPeriod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PayrollSlip" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "workingDays" INTEGER NOT NULL DEFAULT 30,
    "overtimeHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "delayHours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "leaveDays" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "absenceDays" INTEGER NOT NULL DEFAULT 0,
    "baseSalaryEarned" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "housingAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "groceryAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "childAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maritalAllowance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "overtimePay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bonusAndPerks" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalGrossSalary" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "workerInsurance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "employerInsurance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "incomeTax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "loanDeductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherDeductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalDeductions" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "netPayable" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalEmployerCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "paidAt" TIMESTAMP(3),
    "paymentReference" TEXT,
    "voucherId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollSlip_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "EmployeeLeave" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "leaveType" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "hours" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "days" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "reason" TEXT,
    "medicalCertUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "managerNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeLeave_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "SalaryAdvance" (
    "id" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "requestDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paidDate" TIMESTAMP(3),
    "periodYear" INTEGER NOT NULL,
    "periodMonth" INTEGER NOT NULL,
    "reason" TEXT,
    "paymentMethod" TEXT NOT NULL DEFAULT 'TRANSFER',
    "trackingCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "payrollSlipId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalaryAdvance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RepairOrder" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "technicianId" TEXT,
    "deviceType" TEXT NOT NULL,
    "brandAndModel" TEXT NOT NULL,
    "serialNumber" TEXT,
    "accessories" TEXT,
    "customerProblem" TEXT NOT NULL,
    "technicalReport" TEXT,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "isUnderWarranty" BOOLEAN NOT NULL DEFAULT false,
    "warrantyExpireDate" TIMESTAMP(3),
    "laborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "partsCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "depositPaid" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balanceDue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "estimatedReadyAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepairOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "RepairItem" (
    "id" TEXT NOT NULL,
    "repairOrderId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "hasOldPart" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "IntegrationConfig" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "apiUrl" TEXT NOT NULL,
    "apiKey" TEXT,
    "apiSecret" TEXT,
    "syncInventory" BOOLEAN NOT NULL DEFAULT true,
    "syncPrices" BOOLEAN NOT NULL DEFAULT true,
    "autoCreateInvoice" BOOLEAN NOT NULL DEFAULT true,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastSyncAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IntegrationConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WebhookEndpoint" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "targetUrl" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "events" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WebhookLog" (
    "id" TEXT NOT NULL,
    "endpointId" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "statusCode" INTEGER,
    "responseBody" TEXT,
    "durationMs" INTEGER,
    "isSuccess" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CuttingListItem" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "partName" TEXT NOT NULL,
    "materialType" TEXT NOT NULL,
    "lengthMm" DOUBLE PRECISION NOT NULL,
    "widthMm" DOUBLE PRECISION NOT NULL,
    "thicknessMm" DOUBLE PRECISION NOT NULL DEFAULT 16,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "grainDirection" TEXT NOT NULL DEFAULT 'NONE',
    "edgeL1" TEXT,
    "edgeL2" TEXT,
    "edgeW1" TEXT,
    "edgeW2" TEXT,
    "barcode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "isCut" BOOLEAN NOT NULL DEFAULT false,
    "isEdged" BOOLEAN NOT NULL DEFAULT false,
    "isCncDone" BOOLEAN NOT NULL DEFAULT false,
    "isAssembled" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "currentStationCode" TEXT DEFAULT 'SAW',
    "completedStations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "printCount" INTEGER NOT NULL DEFAULT 1,
    "lastPrintedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reprintReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CuttingListItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoodOrderProfile" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "itemType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dimensions" TEXT NOT NULL,
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unit" TEXT NOT NULL DEFAULT 'شاخه',
    "supplierName" TEXT,
    "barcode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "labelPrintedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WoodOrderProfile_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionScanLog" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT,
    "workstationId" TEXT,
    "barcode" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isSuccess" BOOLEAN NOT NULL DEFAULT true,
    "message" TEXT,

    CONSTRAINT "ProductionScanLog_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstallationOrder" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "productionOrderId" TEXT,
    "customerId" TEXT,
    "projectAddress" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "driverName" TEXT,
    "installerLead" TEXT,
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "actualCompletedDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "completionNotes" TEXT,
    "customerSignature" BOOLEAN NOT NULL DEFAULT false,
    "customerSignatureData" TEXT,
    "customerSignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InstallationOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InboundReceipt" (
    "id" TEXT NOT NULL,
    "receiptNumber" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "driverName" TEXT,
    "truckPlate" TEXT,
    "waybillNumber" TEXT,
    "warehouseId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "verifiedBy" TEXT,
    "verifiedAt" TIMESTAMP(3),
    "notes" TEXT,
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "itemsJson" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "InboundReceipt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TreasuryAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'BANK',
    "accountNumber" TEXT,
    "iban" TEXT,
    "bankName" TEXT,
    "branchName" TEXT,
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "posTerminalId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TreasuryAccount_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TreasuryTransaction" (
    "id" TEXT NOT NULL,
    "transactionNumber" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "sourceAccountId" TEXT,
    "targetAccountId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "trackingCode" TEXT,
    "transactionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "description" TEXT NOT NULL,
    "voucherId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TreasuryTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProjectContract" (
    "id" TEXT NOT NULL,
    "contractNumber" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "totalAmount" DOUBLE PRECISION NOT NULL,
    "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "terms" TEXT,
    "warrantyMonths" INTEGER NOT NULL DEFAULT 12,
    "status" "ProjectContractStatus" NOT NULL DEFAULT 'ACTIVE',
    "signedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectContract_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProjectMilestone" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "stepNumber" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "percentage" DOUBLE PRECISION NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "dueStage" TEXT,
    "status" "MilestoneStatus" NOT NULL DEFAULT 'PENDING',
    "paidAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "dueDate" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "notes" TEXT,

    CONSTRAINT "ProjectMilestone_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProjectPayment" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "amount" DOUBLE PRECISION NOT NULL,
    "method" TEXT NOT NULL DEFAULT 'TRANSFER',
    "trackingCode" TEXT,
    "chequeNumber" TEXT,
    "chequeDueDate" TIMESTAMP(3),
    "chequeBank" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectPayment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StaffNotification" (
    "id" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "senderId" TEXT,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'INFO',
    "linkUrl" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffNotification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InternalMessage" (
    "id" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "recipientId" TEXT,
    "channelId" TEXT DEFAULT 'general',
    "content" TEXT NOT NULL,
    "attachments" JSONB,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InternalMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Driver" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "mobile" TEXT NOT NULL,
    "nationalId" TEXT,
    "licenseNumber" TEXT,
    "plateNumber" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Driver_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProductionStageUpdate" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "stationCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "photos" TEXT[],
    "operatorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductionStageUpdate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProjectPost" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "installerName" TEXT,
    "category" TEXT NOT NULL DEFAULT 'CABINET',
    "photos" TEXT[],
    "likesCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectPost_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "ProjectPostComment" (
    "id" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "role" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectPostComment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WoodOffcut" (
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "materialType" TEXT NOT NULL,
    "colorCode" TEXT,
    "lengthMm" DOUBLE PRECISION NOT NULL,
    "widthMm" DOUBLE PRECISION NOT NULL,
    "thicknessMm" DOUBLE PRECISION,
    "areaSqM" DOUBLE PRECISION NOT NULL,
    "estimatedValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "shelfLocation" TEXT,
    "sourceOrderId" TEXT,
    "consumedInOrderId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WoodOffcut_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaintMixingBatch" (
    "id" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "coatingType" TEXT NOT NULL,
    "colorCode" TEXT NOT NULL,
    "surfaceAreaSqM" DOUBLE PRECISION NOT NULL,
    "coatsCount" INTEGER NOT NULL DEFAULT 2,
    "baseWeightGrams" DOUBLE PRECISION NOT NULL,
    "hardenerWeightGrams" DOUBLE PRECISION NOT NULL,
    "thinnerWeightGrams" DOUBLE PRECISION NOT NULL,
    "actualWeightGrams" DOUBLE PRECISION,
    "curingMinutes" INTEGER NOT NULL DEFAULT 180,
    "operatorName" TEXT,
    "status" TEXT NOT NULL DEFAULT 'MIXED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaintMixingBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "WorkshopTool" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "toolType" TEXT NOT NULL,
    "machineName" TEXT,
    "currentUsage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "maxThreshold" DOUBLE PRECISION NOT NULL DEFAULT 1500,
    "sharpeningCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastSharpenedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkshopTool_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomerLoyaltyTier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#cd7f32',
    "minSpend" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "minAreaSqM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pointsMultiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "sortOrder" INTEGER NOT NULL DEFAULT 1,
    "perks" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerLoyaltyTier_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomerClubSettings" (
    "id" TEXT NOT NULL DEFAULT 'singleton',
    "scoringBasis" TEXT NOT NULL DEFAULT 'COMBINED',
    "pointsPerRial" DOUBLE PRECISION NOT NULL DEFAULT 0.0001,
    "pointsPerSheet" INTEGER NOT NULL DEFAULT 5,
    "pointToRialRate" DOUBLE PRECISION NOT NULL DEFAULT 1000,
    "maxDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 30,
    "onTimePaymentBonus" INTEGER NOT NULL DEFAULT 20,
    "referralPoints" INTEGER NOT NULL DEFAULT 50,
    "isClubActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerClubSettings_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomerWalletTransaction" (
    "id" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "amountRials" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "orderId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerWalletTransaction_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomerTicket" (
    "id" TEXT NOT NULL,
    "ticketNumber" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "orderId" TEXT,
    "subject" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "assignedUserId" TEXT,
    "warrantyCovered" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CustomerTicket_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CustomerTicketMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "senderType" TEXT NOT NULL,
    "senderName" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CustomerTicketMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CrmLead" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "customerId" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "stage" TEXT NOT NULL DEFAULT 'LEAD',
    "estimatedValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "probability" INTEGER NOT NULL DEFAULT 50,
    "nextFollowUp" TIMESTAMP(3),
    "assignedUserId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmLead_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "CrmLeadActivity" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "activityType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "operatorName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmLeadActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "StationHandoverLog" (
    "id" TEXT NOT NULL,
    "productionOrderId" TEXT NOT NULL,
    "partId" TEXT,
    "fromStationCode" TEXT NOT NULL,
    "toStationCode" TEXT NOT NULL,
    "fromStationId" TEXT,
    "toStationId" TEXT,
    "operatorName" TEXT NOT NULL,
    "operatorUserId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACCEPTED',
    "defectReason" TEXT,
    "defectNotes" TEXT,
    "photoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StationHandoverLog_pkey" PRIMARY KEY ("id")
);

-- 3. Missing Columns on Existing Tables
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "amount" DOUBLE PRECISION;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "bounceReason" TEXT;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "bouncedAt" TIMESTAMP(3);
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "chequeType" TEXT NOT NULL DEFAULT 'RECEIVABLE';
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "drawerNationalId" TEXT;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "endorsedAt" TIMESTAMP(3);
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "endorsedTo" TEXT;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "sayadId" TEXT;
ALTER TABLE "Cheque" ADD COLUMN IF NOT EXISTS "targetAccountId" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "loyaltyPoints" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "loyaltyTierId" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "portalCanLogin" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "portalOtpCode" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "portalOtpExpiresAt" TIMESTAMP(3);
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "portalPassword" TEXT;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "totalAreaPurchased" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "Customer" ADD COLUMN IF NOT EXISTS "totalPvcPurchased" DOUBLE PRECISION NOT NULL DEFAULT 0;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- 4. Indexes
CREATE UNIQUE INDEX IF NOT EXISTS "Company_code_key" ON "Company"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "Branch_code_key" ON "Branch"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "FiscalYear_companyId_title_key" ON "FiscalYear"("companyId", "title");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomField_entityType_name_key" ON "CustomField"("entityType", "name");
CREATE INDEX IF NOT EXISTS "CustomFieldValue_entityId_idx" ON "CustomFieldValue"("entityId");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomFieldValue_customFieldId_entityId_key" ON "CustomFieldValue"("customFieldId", "entityId");
CREATE UNIQUE INDEX IF NOT EXISTS "BillOfMaterials_code_key" ON "BillOfMaterials"("code");
CREATE INDEX IF NOT EXISTS "BillOfMaterials_productId_idx" ON "BillOfMaterials"("productId");
CREATE INDEX IF NOT EXISTS "BillOfMaterials_isActive_idx" ON "BillOfMaterials"("isActive");
CREATE INDEX IF NOT EXISTS "BomItem_bomId_idx" ON "BomItem"("bomId");
CREATE INDEX IF NOT EXISTS "BomItem_materialId_idx" ON "BomItem"("materialId");
CREATE UNIQUE INDEX IF NOT EXISTS "Workstation_code_key" ON "Workstation"("code");
CREATE INDEX IF NOT EXISTS "Workstation_status_idx" ON "Workstation"("status");
CREATE INDEX IF NOT EXISTS "Workstation_isActive_idx" ON "Workstation"("isActive");
CREATE INDEX IF NOT EXISTS "Workstation_sortOrder_idx" ON "Workstation"("sortOrder");
CREATE INDEX IF NOT EXISTS "BomOperation_bomId_idx" ON "BomOperation"("bomId");
CREATE INDEX IF NOT EXISTS "BomOperation_workstationId_idx" ON "BomOperation"("workstationId");
CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrder_code_key" ON "ProductionOrder"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "ProductionOrder_trackingToken_key" ON "ProductionOrder"("trackingToken");
CREATE INDEX IF NOT EXISTS "ProductionOrder_status_idx" ON "ProductionOrder"("status");
CREATE INDEX IF NOT EXISTS "ProductionOrder_productId_idx" ON "ProductionOrder"("productId");
CREATE INDEX IF NOT EXISTS "ProductionOrder_bomId_idx" ON "ProductionOrder"("bomId");
CREATE INDEX IF NOT EXISTS "ProductionOrder_companyId_idx" ON "ProductionOrder"("companyId");
CREATE INDEX IF NOT EXISTS "ProductionOrder_createdAt_idx" ON "ProductionOrder"("createdAt");
CREATE INDEX IF NOT EXISTS "ProductionMaterialIssue_productionOrderId_idx" ON "ProductionMaterialIssue"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProductionMaterialIssue_materialId_idx" ON "ProductionMaterialIssue"("materialId");
CREATE INDEX IF NOT EXISTS "ProductionOrderOperation_productionOrderId_idx" ON "ProductionOrderOperation"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProductionOrderOperation_workstationId_idx" ON "ProductionOrderOperation"("workstationId");
CREATE INDEX IF NOT EXISTS "QualityCheck_productionOrderId_idx" ON "QualityCheck"("productionOrderId");
CREATE UNIQUE INDEX IF NOT EXISTS "Department_name_key" ON "Department"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "Department_code_key" ON "Department"("code");
CREATE INDEX IF NOT EXISTS "Department_code_idx" ON "Department"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "Employee_personnelCode_key" ON "Employee"("personnelCode");
CREATE UNIQUE INDEX IF NOT EXISTS "Employee_nationalId_key" ON "Employee"("nationalId");
CREATE UNIQUE INDEX IF NOT EXISTS "Employee_userId_key" ON "Employee"("userId");
CREATE INDEX IF NOT EXISTS "Employee_personnelCode_idx" ON "Employee"("personnelCode");
CREATE INDEX IF NOT EXISTS "Employee_nationalId_idx" ON "Employee"("nationalId");
CREATE INDEX IF NOT EXISTS "Employee_departmentId_idx" ON "Employee"("departmentId");
CREATE INDEX IF NOT EXISTS "Employee_isActive_idx" ON "Employee"("isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeContract_contractNumber_key" ON "EmployeeContract"("contractNumber");
CREATE INDEX IF NOT EXISTS "EmployeeContract_employeeId_idx" ON "EmployeeContract"("employeeId");
CREATE INDEX IF NOT EXISTS "EmployeeContract_isActive_idx" ON "EmployeeContract"("isActive");
CREATE INDEX IF NOT EXISTS "PayrollPeriod_year_month_idx" ON "PayrollPeriod"("year", "month");
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollPeriod_year_month_key" ON "PayrollPeriod"("year", "month");
CREATE INDEX IF NOT EXISTS "PayrollSlip_periodId_idx" ON "PayrollSlip"("periodId");
CREATE INDEX IF NOT EXISTS "PayrollSlip_employeeId_idx" ON "PayrollSlip"("employeeId");
CREATE INDEX IF NOT EXISTS "PayrollSlip_status_idx" ON "PayrollSlip"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "PayrollSlip_periodId_employeeId_key" ON "PayrollSlip"("periodId", "employeeId");
CREATE INDEX IF NOT EXISTS "EmployeeLeave_employeeId_idx" ON "EmployeeLeave"("employeeId");
CREATE INDEX IF NOT EXISTS "EmployeeLeave_status_idx" ON "EmployeeLeave"("status");
CREATE INDEX IF NOT EXISTS "EmployeeLeave_startDate_idx" ON "EmployeeLeave"("startDate");
CREATE INDEX IF NOT EXISTS "SalaryAdvance_employeeId_idx" ON "SalaryAdvance"("employeeId");
CREATE INDEX IF NOT EXISTS "SalaryAdvance_periodYear_periodMonth_idx" ON "SalaryAdvance"("periodYear", "periodMonth");
CREATE INDEX IF NOT EXISTS "SalaryAdvance_status_idx" ON "SalaryAdvance"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "RepairOrder_orderNumber_key" ON "RepairOrder"("orderNumber");
CREATE INDEX IF NOT EXISTS "RepairOrder_orderNumber_idx" ON "RepairOrder"("orderNumber");
CREATE INDEX IF NOT EXISTS "RepairOrder_customerId_idx" ON "RepairOrder"("customerId");
CREATE INDEX IF NOT EXISTS "RepairOrder_technicianId_idx" ON "RepairOrder"("technicianId");
CREATE INDEX IF NOT EXISTS "RepairOrder_status_idx" ON "RepairOrder"("status");
CREATE INDEX IF NOT EXISTS "RepairOrder_receivedAt_idx" ON "RepairOrder"("receivedAt");
CREATE INDEX IF NOT EXISTS "RepairItem_repairOrderId_idx" ON "RepairItem"("repairOrderId");
CREATE INDEX IF NOT EXISTS "RepairItem_productId_idx" ON "RepairItem"("productId");
CREATE INDEX IF NOT EXISTS "IntegrationConfig_type_idx" ON "IntegrationConfig"("type");
CREATE INDEX IF NOT EXISTS "IntegrationConfig_isActive_idx" ON "IntegrationConfig"("isActive");
CREATE INDEX IF NOT EXISTS "WebhookEndpoint_isActive_idx" ON "WebhookEndpoint"("isActive");
CREATE INDEX IF NOT EXISTS "WebhookLog_endpointId_idx" ON "WebhookLog"("endpointId");
CREATE INDEX IF NOT EXISTS "WebhookLog_event_idx" ON "WebhookLog"("event");
CREATE INDEX IF NOT EXISTS "WebhookLog_createdAt_idx" ON "WebhookLog"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "CuttingListItem_barcode_key" ON "CuttingListItem"("barcode");
CREATE INDEX IF NOT EXISTS "CuttingListItem_productionOrderId_idx" ON "CuttingListItem"("productionOrderId");
CREATE INDEX IF NOT EXISTS "CuttingListItem_barcode_idx" ON "CuttingListItem"("barcode");
CREATE INDEX IF NOT EXISTS "CuttingListItem_status_idx" ON "CuttingListItem"("status");
CREATE INDEX IF NOT EXISTS "CuttingListItem_currentStationCode_idx" ON "CuttingListItem"("currentStationCode");
CREATE UNIQUE INDEX IF NOT EXISTS "WoodOrderProfile_barcode_key" ON "WoodOrderProfile"("barcode");
CREATE INDEX IF NOT EXISTS "WoodOrderProfile_productionOrderId_idx" ON "WoodOrderProfile"("productionOrderId");
CREATE INDEX IF NOT EXISTS "WoodOrderProfile_barcode_idx" ON "WoodOrderProfile"("barcode");
CREATE INDEX IF NOT EXISTS "ProductionScanLog_productionOrderId_idx" ON "ProductionScanLog"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProductionScanLog_workstationId_idx" ON "ProductionScanLog"("workstationId");
CREATE INDEX IF NOT EXISTS "ProductionScanLog_barcode_idx" ON "ProductionScanLog"("barcode");
CREATE INDEX IF NOT EXISTS "ProductionScanLog_scannedAt_idx" ON "ProductionScanLog"("scannedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "InstallationOrder_orderNumber_key" ON "InstallationOrder"("orderNumber");
CREATE INDEX IF NOT EXISTS "InstallationOrder_orderNumber_idx" ON "InstallationOrder"("orderNumber");
CREATE INDEX IF NOT EXISTS "InstallationOrder_status_idx" ON "InstallationOrder"("status");
CREATE INDEX IF NOT EXISTS "InstallationOrder_scheduledDate_idx" ON "InstallationOrder"("scheduledDate");
CREATE UNIQUE INDEX IF NOT EXISTS "InboundReceipt_receiptNumber_key" ON "InboundReceipt"("receiptNumber");
CREATE INDEX IF NOT EXISTS "InboundReceipt_receiptNumber_idx" ON "InboundReceipt"("receiptNumber");
CREATE INDEX IF NOT EXISTS "InboundReceipt_status_idx" ON "InboundReceipt"("status");
CREATE INDEX IF NOT EXISTS "TreasuryAccount_type_idx" ON "TreasuryAccount"("type");
CREATE INDEX IF NOT EXISTS "TreasuryAccount_isActive_idx" ON "TreasuryAccount"("isActive");
CREATE UNIQUE INDEX IF NOT EXISTS "TreasuryTransaction_transactionNumber_key" ON "TreasuryTransaction"("transactionNumber");
CREATE INDEX IF NOT EXISTS "TreasuryTransaction_sourceAccountId_idx" ON "TreasuryTransaction"("sourceAccountId");
CREATE INDEX IF NOT EXISTS "TreasuryTransaction_targetAccountId_idx" ON "TreasuryTransaction"("targetAccountId");
CREATE INDEX IF NOT EXISTS "TreasuryTransaction_transactionDate_idx" ON "TreasuryTransaction"("transactionDate");
CREATE UNIQUE INDEX IF NOT EXISTS "ProjectContract_contractNumber_key" ON "ProjectContract"("contractNumber");
CREATE UNIQUE INDEX IF NOT EXISTS "ProjectContract_productionOrderId_key" ON "ProjectContract"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProjectContract_productionOrderId_idx" ON "ProjectContract"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProjectContract_status_idx" ON "ProjectContract"("status");
CREATE INDEX IF NOT EXISTS "ProjectMilestone_contractId_idx" ON "ProjectMilestone"("contractId");
CREATE INDEX IF NOT EXISTS "ProjectMilestone_status_idx" ON "ProjectMilestone"("status");
CREATE INDEX IF NOT EXISTS "ProjectPayment_contractId_idx" ON "ProjectPayment"("contractId");
CREATE INDEX IF NOT EXISTS "StaffNotification_recipientId_isRead_idx" ON "StaffNotification"("recipientId", "isRead");
CREATE INDEX IF NOT EXISTS "StaffNotification_createdAt_idx" ON "StaffNotification"("createdAt");
CREATE INDEX IF NOT EXISTS "InternalMessage_senderId_recipientId_idx" ON "InternalMessage"("senderId", "recipientId");
CREATE INDEX IF NOT EXISTS "InternalMessage_channelId_createdAt_idx" ON "InternalMessage"("channelId", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "Driver_code_key" ON "Driver"("code");
CREATE INDEX IF NOT EXISTS "Driver_plateNumber_idx" ON "Driver"("plateNumber");
CREATE INDEX IF NOT EXISTS "Driver_mobile_idx" ON "Driver"("mobile");
CREATE INDEX IF NOT EXISTS "Driver_isActive_idx" ON "Driver"("isActive");
CREATE INDEX IF NOT EXISTS "ProductionStageUpdate_productionOrderId_idx" ON "ProductionStageUpdate"("productionOrderId");
CREATE INDEX IF NOT EXISTS "ProductionStageUpdate_stationCode_idx" ON "ProductionStageUpdate"("stationCode");
CREATE INDEX IF NOT EXISTS "ProductionStageUpdate_createdAt_idx" ON "ProductionStageUpdate"("createdAt");
CREATE INDEX IF NOT EXISTS "ProjectPost_category_idx" ON "ProjectPost"("category");
CREATE INDEX IF NOT EXISTS "ProjectPost_createdAt_idx" ON "ProjectPost"("createdAt");
CREATE INDEX IF NOT EXISTS "ProjectPostComment_postId_idx" ON "ProjectPostComment"("postId");
CREATE UNIQUE INDEX IF NOT EXISTS "WoodOffcut_barcode_key" ON "WoodOffcut"("barcode");
CREATE INDEX IF NOT EXISTS "WoodOffcut_barcode_idx" ON "WoodOffcut"("barcode");
CREATE INDEX IF NOT EXISTS "WoodOffcut_status_idx" ON "WoodOffcut"("status");
CREATE INDEX IF NOT EXISTS "WoodOffcut_materialType_idx" ON "WoodOffcut"("materialType");
CREATE UNIQUE INDEX IF NOT EXISTS "PaintMixingBatch_batchNumber_key" ON "PaintMixingBatch"("batchNumber");
CREATE INDEX IF NOT EXISTS "PaintMixingBatch_batchNumber_idx" ON "PaintMixingBatch"("batchNumber");
CREATE INDEX IF NOT EXISTS "PaintMixingBatch_productionOrderId_idx" ON "PaintMixingBatch"("productionOrderId");
CREATE INDEX IF NOT EXISTS "PaintMixingBatch_status_idx" ON "PaintMixingBatch"("status");
CREATE UNIQUE INDEX IF NOT EXISTS "WorkshopTool_code_key" ON "WorkshopTool"("code");
CREATE INDEX IF NOT EXISTS "WorkshopTool_code_idx" ON "WorkshopTool"("code");
CREATE INDEX IF NOT EXISTS "WorkshopTool_status_idx" ON "WorkshopTool"("status");
CREATE INDEX IF NOT EXISTS "WorkshopTool_toolType_idx" ON "WorkshopTool"("toolType");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerLoyaltyTier_name_key" ON "CustomerLoyaltyTier"("name");
CREATE INDEX IF NOT EXISTS "CustomerLoyaltyTier_sortOrder_idx" ON "CustomerLoyaltyTier"("sortOrder");
CREATE INDEX IF NOT EXISTS "CustomerLoyaltyTier_isActive_idx" ON "CustomerLoyaltyTier"("isActive");
CREATE INDEX IF NOT EXISTS "CustomerWalletTransaction_customerId_idx" ON "CustomerWalletTransaction"("customerId");
CREATE INDEX IF NOT EXISTS "CustomerWalletTransaction_type_idx" ON "CustomerWalletTransaction"("type");
CREATE INDEX IF NOT EXISTS "CustomerWalletTransaction_createdAt_idx" ON "CustomerWalletTransaction"("createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerTicket_ticketNumber_key" ON "CustomerTicket"("ticketNumber");
CREATE INDEX IF NOT EXISTS "CustomerTicket_customerId_idx" ON "CustomerTicket"("customerId");
CREATE INDEX IF NOT EXISTS "CustomerTicket_status_idx" ON "CustomerTicket"("status");
CREATE INDEX IF NOT EXISTS "CustomerTicket_priority_idx" ON "CustomerTicket"("priority");
CREATE INDEX IF NOT EXISTS "CustomerTicketMessage_ticketId_idx" ON "CustomerTicketMessage"("ticketId");
CREATE INDEX IF NOT EXISTS "CrmLead_stage_idx" ON "CrmLead"("stage");
CREATE INDEX IF NOT EXISTS "CrmLead_customerId_idx" ON "CrmLead"("customerId");
CREATE INDEX IF NOT EXISTS "CrmLead_assignedUserId_idx" ON "CrmLead"("assignedUserId");
CREATE INDEX IF NOT EXISTS "CrmLead_nextFollowUp_idx" ON "CrmLead"("nextFollowUp");
CREATE INDEX IF NOT EXISTS "CrmLeadActivity_leadId_idx" ON "CrmLeadActivity"("leadId");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_productionOrderId_idx" ON "StationHandoverLog"("productionOrderId");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_partId_idx" ON "StationHandoverLog"("partId");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_fromStationCode_idx" ON "StationHandoverLog"("fromStationCode");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_toStationCode_idx" ON "StationHandoverLog"("toStationCode");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_status_idx" ON "StationHandoverLog"("status");
CREATE INDEX IF NOT EXISTS "StationHandoverLog_createdAt_idx" ON "StationHandoverLog"("createdAt");
CREATE INDEX IF NOT EXISTS "Cheque_sayadId_idx" ON "Cheque"("sayadId");
CREATE INDEX IF NOT EXISTS "Cheque_chequeType_idx" ON "Cheque"("chequeType");
CREATE UNIQUE INDEX IF NOT EXISTS "CustomerCategory_name_key" ON "CustomerCategory"("name");

-- 5. Foreign Keys
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Branch_companyId_fkey') THEN
    ALTER TABLE "Branch" ADD CONSTRAINT "Branch_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FiscalYear_companyId_fkey') THEN
    ALTER TABLE "FiscalYear" ADD CONSTRAINT "FiscalYear_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CustomFieldValue_customFieldId_fkey') THEN
    ALTER TABLE "CustomFieldValue" ADD CONSTRAINT "CustomFieldValue_customFieldId_fkey" FOREIGN KEY ("customFieldId") REFERENCES "CustomField"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Customer_loyaltyTierId_fkey') THEN
    ALTER TABLE "Customer" ADD CONSTRAINT "Customer_loyaltyTierId_fkey" FOREIGN KEY ("loyaltyTierId") REFERENCES "CustomerLoyaltyTier"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Cheque_targetAccountId_fkey') THEN
    ALTER TABLE "Cheque" ADD CONSTRAINT "Cheque_targetAccountId_fkey" FOREIGN KEY ("targetAccountId") REFERENCES "TreasuryAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BillOfMaterials_productId_fkey') THEN
    ALTER TABLE "BillOfMaterials" ADD CONSTRAINT "BillOfMaterials_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BomItem_bomId_fkey') THEN
    ALTER TABLE "BomItem" ADD CONSTRAINT "BomItem_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BillOfMaterials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BomItem_materialId_fkey') THEN
    ALTER TABLE "BomItem" ADD CONSTRAINT "BomItem_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Workstation_assignedUserId_fkey') THEN
    ALTER TABLE "Workstation" ADD CONSTRAINT "Workstation_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BomOperation_bomId_fkey') THEN
    ALTER TABLE "BomOperation" ADD CONSTRAINT "BomOperation_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BillOfMaterials"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'BomOperation_workstationId_fkey') THEN
    ALTER TABLE "BomOperation" ADD CONSTRAINT "BomOperation_workstationId_fkey" FOREIGN KEY ("workstationId") REFERENCES "Workstation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_bomId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_bomId_fkey" FOREIGN KEY ("bomId") REFERENCES "BillOfMaterials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_productId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_warehouseId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_targetWarehouseId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_targetWarehouseId_fkey" FOREIGN KEY ("targetWarehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_companyId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrder_branchId_fkey') THEN
    ALTER TABLE "ProductionOrder" ADD CONSTRAINT "ProductionOrder_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionMaterialIssue_productionOrderId_fkey') THEN
    ALTER TABLE "ProductionMaterialIssue" ADD CONSTRAINT "ProductionMaterialIssue_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionMaterialIssue_materialId_fkey') THEN
    ALTER TABLE "ProductionMaterialIssue" ADD CONSTRAINT "ProductionMaterialIssue_materialId_fkey" FOREIGN KEY ("materialId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrderOperation_productionOrderId_fkey') THEN
    ALTER TABLE "ProductionOrderOperation" ADD CONSTRAINT "ProductionOrderOperation_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionOrderOperation_workstationId_fkey') THEN
    ALTER TABLE "ProductionOrderOperation" ADD CONSTRAINT "ProductionOrderOperation_workstationId_fkey" FOREIGN KEY ("workstationId") REFERENCES "Workstation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'QualityCheck_productionOrderId_fkey') THEN
    ALTER TABLE "QualityCheck" ADD CONSTRAINT "QualityCheck_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Employee_departmentId_fkey') THEN
    ALTER TABLE "Employee" ADD CONSTRAINT "Employee_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Employee_userId_fkey') THEN
    ALTER TABLE "Employee" ADD CONSTRAINT "Employee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeContract_employeeId_fkey') THEN
    ALTER TABLE "EmployeeContract" ADD CONSTRAINT "EmployeeContract_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PayrollSlip_periodId_fkey') THEN
    ALTER TABLE "PayrollSlip" ADD CONSTRAINT "PayrollSlip_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "PayrollPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PayrollSlip_employeeId_fkey') THEN
    ALTER TABLE "PayrollSlip" ADD CONSTRAINT "PayrollSlip_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeLeave_employeeId_fkey') THEN
    ALTER TABLE "EmployeeLeave" ADD CONSTRAINT "EmployeeLeave_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'EmployeeLeave_approvedById_fkey') THEN
    ALTER TABLE "EmployeeLeave" ADD CONSTRAINT "EmployeeLeave_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SalaryAdvance_employeeId_fkey') THEN
    ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SalaryAdvance_approvedById_fkey') THEN
    ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'SalaryAdvance_payrollSlipId_fkey') THEN
    ALTER TABLE "SalaryAdvance" ADD CONSTRAINT "SalaryAdvance_payrollSlipId_fkey" FOREIGN KEY ("payrollSlipId") REFERENCES "PayrollSlip"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RepairOrder_customerId_fkey') THEN
    ALTER TABLE "RepairOrder" ADD CONSTRAINT "RepairOrder_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RepairOrder_technicianId_fkey') THEN
    ALTER TABLE "RepairOrder" ADD CONSTRAINT "RepairOrder_technicianId_fkey" FOREIGN KEY ("technicianId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RepairItem_repairOrderId_fkey') THEN
    ALTER TABLE "RepairItem" ADD CONSTRAINT "RepairItem_repairOrderId_fkey" FOREIGN KEY ("repairOrderId") REFERENCES "RepairOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'RepairItem_productId_fkey') THEN
    ALTER TABLE "RepairItem" ADD CONSTRAINT "RepairItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WebhookLog_endpointId_fkey') THEN
    ALTER TABLE "WebhookLog" ADD CONSTRAINT "WebhookLog_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "WebhookEndpoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CuttingListItem_productionOrderId_fkey') THEN
    ALTER TABLE "CuttingListItem" ADD CONSTRAINT "CuttingListItem_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionScanLog_productionOrderId_fkey') THEN
    ALTER TABLE "ProductionScanLog" ADD CONSTRAINT "ProductionScanLog_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionScanLog_workstationId_fkey') THEN
    ALTER TABLE "ProductionScanLog" ADD CONSTRAINT "ProductionScanLog_workstationId_fkey" FOREIGN KEY ("workstationId") REFERENCES "Workstation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InstallationOrder_productionOrderId_fkey') THEN
    ALTER TABLE "InstallationOrder" ADD CONSTRAINT "InstallationOrder_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InboundReceipt_warehouseId_fkey') THEN
    ALTER TABLE "InboundReceipt" ADD CONSTRAINT "InboundReceipt_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TreasuryTransaction_sourceAccountId_fkey') THEN
    ALTER TABLE "TreasuryTransaction" ADD CONSTRAINT "TreasuryTransaction_sourceAccountId_fkey" FOREIGN KEY ("sourceAccountId") REFERENCES "TreasuryAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TreasuryTransaction_targetAccountId_fkey') THEN
    ALTER TABLE "TreasuryTransaction" ADD CONSTRAINT "TreasuryTransaction_targetAccountId_fkey" FOREIGN KEY ("targetAccountId") REFERENCES "TreasuryAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectContract_productionOrderId_fkey') THEN
    ALTER TABLE "ProjectContract" ADD CONSTRAINT "ProjectContract_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectMilestone_contractId_fkey') THEN
    ALTER TABLE "ProjectMilestone" ADD CONSTRAINT "ProjectMilestone_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ProjectContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectPayment_contractId_fkey') THEN
    ALTER TABLE "ProjectPayment" ADD CONSTRAINT "ProjectPayment_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "ProjectContract"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectPayment_milestoneId_fkey') THEN
    ALTER TABLE "ProjectPayment" ADD CONSTRAINT "ProjectPayment_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ProjectMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffNotification_recipientId_fkey') THEN
    ALTER TABLE "StaffNotification" ADD CONSTRAINT "StaffNotification_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StaffNotification_senderId_fkey') THEN
    ALTER TABLE "StaffNotification" ADD CONSTRAINT "StaffNotification_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InternalMessage_senderId_fkey') THEN
    ALTER TABLE "InternalMessage" ADD CONSTRAINT "InternalMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'InternalMessage_recipientId_fkey') THEN
    ALTER TABLE "InternalMessage" ADD CONSTRAINT "InternalMessage_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProductionStageUpdate_productionOrderId_fkey') THEN
    ALTER TABLE "ProductionStageUpdate" ADD CONSTRAINT "ProductionStageUpdate_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectPost_productionOrderId_fkey') THEN
    ALTER TABLE "ProjectPost" ADD CONSTRAINT "ProjectPost_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ProjectPostComment_postId_fkey') THEN
    ALTER TABLE "ProjectPostComment" ADD CONSTRAINT "ProjectPostComment_postId_fkey" FOREIGN KEY ("postId") REFERENCES "ProjectPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodOffcut_sourceOrderId_fkey') THEN
    ALTER TABLE "WoodOffcut" ADD CONSTRAINT "WoodOffcut_sourceOrderId_fkey" FOREIGN KEY ("sourceOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WoodOffcut_consumedInOrderId_fkey') THEN
    ALTER TABLE "WoodOffcut" ADD CONSTRAINT "WoodOffcut_consumedInOrderId_fkey" FOREIGN KEY ("consumedInOrderId") REFERENCES "ProductionOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'PaintMixingBatch_productionOrderId_fkey') THEN
    ALTER TABLE "PaintMixingBatch" ADD CONSTRAINT "PaintMixingBatch_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CustomerWalletTransaction_customerId_fkey') THEN
    ALTER TABLE "CustomerWalletTransaction" ADD CONSTRAINT "CustomerWalletTransaction_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CustomerTicket_customerId_fkey') THEN
    ALTER TABLE "CustomerTicket" ADD CONSTRAINT "CustomerTicket_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CustomerTicket_assignedUserId_fkey') THEN
    ALTER TABLE "CustomerTicket" ADD CONSTRAINT "CustomerTicket_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CustomerTicketMessage_ticketId_fkey') THEN
    ALTER TABLE "CustomerTicketMessage" ADD CONSTRAINT "CustomerTicketMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "CustomerTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CrmLead_customerId_fkey') THEN
    ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CrmLead_assignedUserId_fkey') THEN
    ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_assignedUserId_fkey" FOREIGN KEY ("assignedUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CrmLeadActivity_leadId_fkey') THEN
    ALTER TABLE "CrmLeadActivity" ADD CONSTRAINT "CrmLeadActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationHandoverLog_productionOrderId_fkey') THEN
    ALTER TABLE "StationHandoverLog" ADD CONSTRAINT "StationHandoverLog_productionOrderId_fkey" FOREIGN KEY ("productionOrderId") REFERENCES "ProductionOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationHandoverLog_partId_fkey') THEN
    ALTER TABLE "StationHandoverLog" ADD CONSTRAINT "StationHandoverLog_partId_fkey" FOREIGN KEY ("partId") REFERENCES "CuttingListItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationHandoverLog_fromStationId_fkey') THEN
    ALTER TABLE "StationHandoverLog" ADD CONSTRAINT "StationHandoverLog_fromStationId_fkey" FOREIGN KEY ("fromStationId") REFERENCES "Workstation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StationHandoverLog_toStationId_fkey') THEN
    ALTER TABLE "StationHandoverLog" ADD CONSTRAINT "StationHandoverLog_toStationId_fkey" FOREIGN KEY ("toStationId") REFERENCES "Workstation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
