-- نرخ‌های قانونی حقوق و دستمزد به‌تفکیک سال شمسی.
-- جدول تازه است؛ داده‌ی موجود دست‌نخورده می‌ماند و در نبودِ رکورد، API از
-- پیش‌فرض‌های کد استفاده می‌کند.

-- CreateTable
CREATE TABLE "PayrollSetting" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "minimumDailyWage" DOUBLE PRECISION NOT NULL,
    "taxExemptionMonthly" DOUBLE PRECISION NOT NULL,
    "taxBrackets" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollSetting_year_key" ON "PayrollSetting"("year");
