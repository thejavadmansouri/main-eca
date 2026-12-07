-- ستون‌های زمانی MachineServicePlan — در برخی نصب‌ها با db push بدون این ستون ساخته شده
ALTER TABLE "MachineServicePlan" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "MachineServicePlan" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL;
