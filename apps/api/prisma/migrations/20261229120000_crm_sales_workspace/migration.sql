-- AlterTable
ALTER TABLE "CrmLead" ADD COLUMN     "campaignId" TEXT,
ADD COLUMN     "salesFields" JSONB,
ADD COLUMN     "salesStepId" TEXT,
ADD COLUMN     "stageSince" TIMESTAMP(3);
-- Existing deals have no reliable historical entry timestamp.
ALTER TABLE "CrmLead" ALTER COLUMN "stageSince" SET DEFAULT CURRENT_TIMESTAMP;

-- CreateTable
CREATE TABLE "CrmSalesTransition" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "enteredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmSalesTransition_pkey" PRIMARY KEY ("id")
);

-- CRM, appointment and workshop writers all use the same lifecycle clock.
CREATE FUNCTION crm_stage_clock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.stage IS DISTINCT FROM OLD.stage AND NEW."salesStepId" IS NOT DISTINCT FROM OLD."salesStepId" THEN
    NEW."salesStepId" := NULL;
  END IF;
  IF NEW.stage IS DISTINCT FROM OLD.stage OR NEW."salesStepId" IS DISTINCT FROM OLD."salesStepId" THEN
    NEW."stageSince" := timezone('UTC', clock_timestamp());
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_stage_clock BEFORE UPDATE OF stage, "salesStepId" ON "CrmLead"
FOR EACH ROW EXECUTE FUNCTION crm_stage_clock();

CREATE FUNCTION crm_record_stage() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.stage IS DISTINCT FROM OLD.stage THEN
    INSERT INTO "CrmSalesTransition"(id,"leadId",stage,"enteredAt")
    VALUES(gen_random_uuid()::text,NEW.id,NEW.stage,NEW."stageSince");
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER crm_record_stage AFTER INSERT OR UPDATE OF stage ON "CrmLead"
FOR EACH ROW EXECUTE FUNCTION crm_record_stage();

-- CreateTable
CREATE TABLE "CrmSalesTask" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "priority" TEXT NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "duration" INTEGER NOT NULL,
    "repeatDays" INTEGER NOT NULL DEFAULT 0,
    "remindMinutes" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMP(3),
    "result" TEXT,
    "origin" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrmSalesTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesPipeline" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "CrmSalesPipeline_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesStep" (
    "id" TEXT NOT NULL,
    "pipelineId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "color" TEXT NOT NULL,
    "probability" INTEGER NOT NULL,
    "maxDays" INTEGER NOT NULL,
    "requiredField" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmSalesStep_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesContact" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,

    CONSTRAINT "CrmSalesContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesGoal" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "team" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "calls" INTEGER NOT NULL,
    "deals" INTEGER NOT NULL,
    "commission" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "CrmSalesGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesRule" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "delayHours" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "ownerId" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmSalesRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSalesCampaign" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "cost" DOUBLE PRECISION NOT NULL,
    "field" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmSalesCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CrmSalesTransition_leadId_enteredAt_idx" ON "CrmSalesTransition"("leadId", "enteredAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesTask_origin_key" ON "CrmSalesTask"("origin");

-- CreateIndex
CREATE INDEX "CrmSalesTask_ownerId_doneAt_dueAt_idx" ON "CrmSalesTask"("ownerId", "doneAt", "dueAt");

-- CreateIndex
CREATE INDEX "CrmSalesTask_leadId_idx" ON "CrmSalesTask"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesPipeline_name_key" ON "CrmSalesPipeline"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesStep_pipelineId_name_key" ON "CrmSalesStep"("pipelineId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesContact_leadId_phone_key" ON "CrmSalesContact"("leadId", "phone");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesGoal_period_ownerId_key" ON "CrmSalesGoal"("period", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmSalesCampaign_name_key" ON "CrmSalesCampaign"("name");

-- CreateIndex
CREATE INDEX "CrmLead_salesStepId_idx" ON "CrmLead"("salesStepId");

-- CreateIndex
CREATE INDEX "CrmLead_campaignId_idx" ON "CrmLead"("campaignId");

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_salesStepId_fkey" FOREIGN KEY ("salesStepId") REFERENCES "CrmSalesStep"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "CrmSalesCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesTransition" ADD CONSTRAINT "CrmSalesTransition_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesTask" ADD CONSTRAINT "CrmSalesTask_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesTask" ADD CONSTRAINT "CrmSalesTask_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesStep" ADD CONSTRAINT "CrmSalesStep_pipelineId_fkey" FOREIGN KEY ("pipelineId") REFERENCES "CrmSalesPipeline"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesContact" ADD CONSTRAINT "CrmSalesContact_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmSalesGoal" ADD CONSTRAINT "CrmSalesGoal_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

