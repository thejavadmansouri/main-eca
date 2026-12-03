ALTER TABLE "ModuleContract" ADD COLUMN "startsOn" TEXT, ADD COLUMN "endsOn" TEXT,
ADD CONSTRAINT "contract_activation_range" CHECK ("endsOn" IS NULL OR ("startsOn" IS NOT NULL AND "endsOn" >= "startsOn"));
