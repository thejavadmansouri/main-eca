-- Fix Bug 8: Enforce unique emergency auto-save draft slot per (createdById, scopeKey)
-- while allowing multiple manual (isAutoSave = false) drafts per user.

-- 1. Purge any soft-deleted emergency autosave drafts so they can never be resurrected
DELETE FROM "WoodOrderDraft"
WHERE "isAutoSave" = true
  AND "deletedAt" IS NOT NULL;

-- 2. Deduplicate any concurrent emergency autosave rows created prior to unique constraint, keeping newest
DELETE FROM "WoodOrderDraft" a
USING "WoodOrderDraft" b
WHERE a."isAutoSave" = true
  AND b."isAutoSave" = true
  AND a."createdById" = b."createdById"
  AND a."scopeKey" = b."scopeKey"
  AND (
    a."updatedAt" < b."updatedAt"
    OR (a."updatedAt" = b."updatedAt" AND a."id" < b."id")
  );

-- 3. Enforce single active autosave slot per user + scopeKey at the database level
CREATE UNIQUE INDEX IF NOT EXISTS "WoodOrderDraft_autoSave_createdById_scopeKey_key"
  ON "WoodOrderDraft" ("createdById", "scopeKey")
  WHERE "isAutoSave" = true;
