# Kardo Door & Facade Studio v2 — Schema Migration & Rollback Guide

**Milestone**: M2-Part 1 (`apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261215213000_kardo_studio_v2/migration.sql`)  
**Safety Boundary**: All migration testing was executed strictly against an isolated local PostgreSQL database (`warehouse_os_test`). The shared `warehouse_os` database (`127.0.0.1:5432/warehouse_os`), `C:\WarehouseOS`, and live customer data were **never** modified.

---

## 1. Summary of Additive Schema Changes (`apps/api/prisma/schema.prisma`)

All changes are strictly additive and backward-compatible:

### 1.1 New Model: `WoodMaterialProfile`
Engineering metadata linked optionally 1:1 to `Product` (`Product` remains the sole authoritative source for pricing via `ProductPrice` and stock via `Inventory`).
- `id`: `String @id @default(uuid())`
- `code`: `String @unique`
- `nameFa`: `String`
- `productId`: `String? @unique` (FK -> `Product.id`, `onDelete: SetNull`; opposite on `Product`: `woodMaterialProfile WoodMaterialProfile?`)
- `mappingStatus`: `String @default("EXPERIMENTAL")` (`MAPPED | EXPERIMENTAL | NEEDS_MAPPING`)
- `materialKind`: `String` (`MDF | PARTICLEBOARD | PLYWOOD | HDF | SOLID_WOOD | PVC_FOAM | GLASS | METAL_PROFILE | OTHER`)
- `nominalThicknessMm`: `Float`
- `actualThicknessMm`: `Float?`
- `allowedSheetSizes`: `Json`
- `hasGrain`: `Boolean @default(false)`
- `defaultGrain`: `String @default("NONE")`
- `allowRotation`: `Boolean @default(true)`
- `veneerType`: `String?`
- `colorCode`: `String?`
- `bendable`: `Boolean @default(false)`
- `minBendRadiusMm`: `Float?`
- `curveMethodLimits`: `Json?`
- `isExperimental`: `Boolean @default(true)`
- `isActive`: `Boolean @default(true)`
- `createdAt`, `updatedAt`
- Indexes: `@@index([materialKind, isActive])`, `@@index([mappingStatus])`

### 1.2 New Model: `WorkshopEngineeringSettings`
Versioned workshop standards, machine bed limits, saw kerf, CNC tool specs, and calibration governance.
- `id`: `String @id @default(uuid())`
- `version`: `Int @unique`
- `isActive`: `Boolean @default(false)`
- `isExperimental`: `Boolean @default(true)`
- `calibrationStatus`: `String @default("DEFAULT")` (`DEFAULT | WORKSHOP_VERIFIED | MATERIAL_VERIFIED`)
- `calibratedAt`: `DateTime?`
- `calibratedById`: `String?` (FK -> `User.id`, `onDelete: SetNull`; opposite on `User`: `workshopSettingsCalibrated WorkshopEngineeringSettings[] @relation("UserWorkshopSettingsCalibratedBy")`)
- `calibrationNote`: `String?`
- `settingsJson`: `Json`
- `updatedById`: `String?`
- `createdAt`, `updatedAt`
- Index: `@@index([isActive, version])`

### 1.3 Additive Columns on `WoodOrderDraft`
- `isFreeEntry`: `Boolean @default(false)`
- `customerId`: `String?` (FK -> `Customer.id`, `onDelete: SetNull`; opposite on `Customer`: `woodOrderDrafts WoodOrderDraft[]`)
- `revision`: `Int @default(1)`
- `convertedOrderId`: `String?` (FK -> `ProductionOrder.id`, `onDelete: SetNull`; opposite on `ProductionOrder`: `convertedFromDrafts WoodOrderDraft[] @relation("WoodOrderDraftConvertedOrder")`)
- `convertedAt`: `DateTime?`
- Indexes: `@@index([isFreeEntry, createdById, deletedAt])`, `@@index([customerId])`

### 1.4 Additive Columns on `StudioTemplate`
- `templateType`: `String?` (non-destructively backfilled from `category` for existing rows)
- `displayCategory`: `String?`
- `folderName`: `String?`
- `tags`: `String[] @default([])`
- `isExperimental`: `Boolean @default(false)`
- Index: `@@index([displayCategory, isActive])`

### 1.5 Additive Column on `ProductionOrder`
- `sourceDraftId`: `String? @unique` (optional trace link back to originating `WoodOrderDraft`)

---

## 2. Forward Migration (`20261215213000_kardo_studio_v2`)

File: `apps/api/prisma/migrations/20261215213000_kardo_studio_v2/migration.sql`

Uses idempotent PostgreSQL DDL (`CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE [UNIQUE] INDEX IF NOT EXISTS`, guarded `DO $$ ... END $$` foreign key creation) plus a non-destructive backfill:

```sql
UPDATE "StudioTemplate"
  SET "templateType" = "category"
  WHERE "templateType" IS NULL;
```

---

## 3. Isolated Test DB (`warehouse_os_test`) Setup & Verification

Because historical early tables in `warehouse_os` (e.g., `ProductionOrder`) were originally initialized via `prisma db push` before migration files started, `warehouse_os_test` was provisioned by cloning **schema-only DDL** + `_prisma_migrations` metadata (zero business/customer data) from local `warehouse_os`, then running Prisma CLI commands strictly against `DATABASE_URL="postgresql://postgres:<redacted>@127.0.0.1:5432/warehouse_os_test?schema=public"`.

### Commands Executed
1. `npx prisma validate` -> `The schema at prisma\schema.prisma is valid 🚀` (exit `0`)
2. `npx prisma migrate deploy` (against `warehouse_os_test`) -> Applied `20261215213000_kardo_studio_v2` cleanly (exit `0`)
3. `npx prisma migrate status` (against `warehouse_os_test`) -> `Database schema is up to date!` (exit `0`)
4. `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma` -> Zero differences for `WoodMaterialProfile`, `WorkshopEngineeringSettings`, `WoodOrderDraft`, `StudioTemplate`, and `ProductionOrder`
5. `npx prisma generate` -> `✔ Generated Prisma Client (v6.19.3)` (exit `0`)

### Functional & Isolation Checks
- Pre-v2 synthetic rows (`User`, `Customer`, `Product`, `BillOfMaterials`, `ProductionOrder`, `WoodOrderDraft`, `StudioTemplate` with `category = 'DOOR_STYLE'`) were inserted prior to running the migration; after `prisma migrate deploy`, `StudioTemplate.templateType` was backfilled to `'DOOR_STYLE'`, `WoodOrderDraft.isFreeEntry = false`, `WoodOrderDraft.revision = 1`, and `ProductionOrder.sourceDraftId = NULL`.
- Inserted both mapped (`productId` linked) and experimental (`productId = NULL`) `WoodMaterialProfile` rows and versioned `WorkshopEngineeringSettings` rows without constraint errors.
- Confirmed `warehouse_os` (main database) remained untouched (`_prisma_migrations` count remained `137`; `to_regclass('"WoodMaterialProfile"')` and `to_regclass('"WorkshopEngineeringSettings"')` both returned `NULL`).

---

## 4. Verified SQL Rollback Script

The following rollback script drops **only** the new additive tables, columns, indexes, and foreign keys introduced by `20261215213000_kardo_studio_v2` while preserving all existing rows in `ProductionOrder`, `WoodOrderDraft`, `StudioTemplate`, `Product`, `Customer`, and `User`.

```sql
-- Rollback for 20261215213000_kardo_studio_v2
-- Preserves all existing ProductionOrder, WoodOrderDraft, StudioTemplate, Product, Customer, and User rows.

BEGIN;

-- 1. Remove ProductionOrder additive index and column
DROP INDEX IF EXISTS "ProductionOrder_sourceDraftId_key";
ALTER TABLE "ProductionOrder"
  DROP COLUMN IF EXISTS "sourceDraftId";

-- 2. Remove StudioTemplate additive index and columns
DROP INDEX IF EXISTS "StudioTemplate_displayCategory_isActive_idx";
ALTER TABLE "StudioTemplate"
  DROP COLUMN IF EXISTS "isExperimental",
  DROP COLUMN IF EXISTS "tags",
  DROP COLUMN IF EXISTS "folderName",
  DROP COLUMN IF EXISTS "displayCategory",
  DROP COLUMN IF EXISTS "templateType";

-- 3. Remove WoodOrderDraft additive foreign keys, indexes, and columns
ALTER TABLE "WoodOrderDraft"
  DROP CONSTRAINT IF EXISTS "WoodOrderDraft_convertedOrderId_fkey",
  DROP CONSTRAINT IF EXISTS "WoodOrderDraft_customerId_fkey";
DROP INDEX IF EXISTS "WoodOrderDraft_customerId_idx";
DROP INDEX IF EXISTS "WoodOrderDraft_isFreeEntry_createdById_deletedAt_idx";
ALTER TABLE "WoodOrderDraft"
  DROP COLUMN IF EXISTS "convertedAt",
  DROP COLUMN IF EXISTS "convertedOrderId",
  DROP COLUMN IF EXISTS "revision",
  DROP COLUMN IF EXISTS "customerId",
  DROP COLUMN IF EXISTS "isFreeEntry";

-- 4. Drop additive tables
DROP TABLE IF EXISTS "WorkshopEngineeringSettings";
DROP TABLE IF EXISTS "WoodMaterialProfile";

-- 5. Remove migration record if rolling back a Prisma migrate-tracked database
DELETE FROM "_prisma_migrations"
  WHERE "migration_name" = '20261215213000_kardo_studio_v2';

COMMIT;
```

### Rollback & Re-Apply Verification Output (`warehouse_os_test`)
1. Executed rollback SQL against `warehouse_os_test` containing pre-existing rows:
   - `User=1, Customer=1, Product=1, ProductionOrder=1, WoodOrderDraft=1, StudioTemplate=1` — **all pre-existing rows remained 100% intact**.
   - `to_regclass('"WoodMaterialProfile"')` = `NULL`, `to_regclass('"WorkshopEngineeringSettings"')` = `NULL`.
2. Re-executed `npx prisma migrate deploy` against `warehouse_os_test`:
   - Re-applied `20261215213000_kardo_studio_v2` cleanly with `Database schema is up to date!`, and re-backfilled `StudioTemplate.templateType = 'DOOR_STYLE'` on existing rows.
