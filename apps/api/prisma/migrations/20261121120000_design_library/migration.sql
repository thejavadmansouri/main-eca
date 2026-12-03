-- کتابخانهٔ طراحی و ساخت کاردو
-- ۱) نسخهٔ ثابت شناسنامهٔ طراحی روی هر ردیف برش
ALTER TABLE "CuttingListItem" ADD COLUMN IF NOT EXISTS "designSnapshot" JSONB;

-- ۲) الگوهای ذخیره‌شدهٔ کارگاه روی سرور
CREATE TABLE IF NOT EXISTS "DesignTemplate" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "baseCode" TEXT,
    "nameFa" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "style" TEXT NOT NULL,
    "version" TEXT NOT NULL DEFAULT '1.0.0',
    "category" TEXT NOT NULL DEFAULT 'کارگاه',
    "description" TEXT,
    "productTypes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "params" JSONB NOT NULL,
    "defaults" JSONB NOT NULL,
    "spec" JSONB,
    "sourceKind" TEXT NOT NULL DEFAULT 'WORKSHOP_ORIGINAL',
    "sourceLabel" TEXT,
    "sourceUrl" TEXT,
    "license" TEXT NOT NULL DEFAULT 'الگوی کارگاه',
    "attribution" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DesignTemplate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "DesignTemplate_code_key" ON "DesignTemplate"("code");
CREATE INDEX IF NOT EXISTS "DesignTemplate_family_idx" ON "DesignTemplate"("family");
CREATE INDEX IF NOT EXISTS "DesignTemplate_style_idx" ON "DesignTemplate"("style");
CREATE INDEX IF NOT EXISTS "DesignTemplate_isActive_idx" ON "DesignTemplate"("isActive");
