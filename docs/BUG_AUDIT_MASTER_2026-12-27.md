# Kardo (`main-eca`) — Master Bug, UI & UX Audit List

- **Date:** `2026-12-27`
- **Commit audited:** `33d1a01` (`main`)
- **Mode:** Strictly read-only audit (no source files modified during audit)
- **Live server tested:** `http://localhost:3001` (Web Lite, Next.js 16.2.10) & `http://localhost:3000` (API Lite, NestJS v0.5.0, PostgreSQL 18.7)
- **Related rules:** Read `AGENTS.md`, `ARCHITECTURE.md`, and `AI_HANDOVER.md` before fixing any item (especially **Rule 1**: only `InventoryOperationService` may mutate stock; **Rule 5**: soft-delete / no destructive wipes).

## How Other Agents Should Use This List
1. Pick one batch (recommended order: **Critical → High → Medium → Low**).
2. Check **Cross-Ref** tags before editing — a few bugs were independently found by both backend/frontend and UX/UI auditors.
3. Verify each fix with targeted tests (`typecheck`, Jest/Vitest, and live browser check for UI/UX items).
4. Mark completed items `- [x]` and record the commit/verification note inline.

## Summary Totals (220 Audit Entries)

| Prefix | Scope | Critical | High | Medium | Low | Total |
|---|---|---:|---:|---:|---:|---:|
| `BE-` | Workshop Backend (`wood-industry`, `manufacturing`, `shift-checklists`) | 5 | 10 | 11 | 5 | **31** |
| `FE-` | Workshop Frontend & API Contracts (`admin/*`, `worker/*`, `StationTabletView`) | 1 | 5 | 9 | 1 | **16** |
| `TST-` | Unit Test Suite (`jest` API, no DB; `wood-engine` 279/279, `studio-agent-core` 12/12, `kardo-studio-mcp` 1/1 pass) | 0 | 0 | 0 | 1 | **1** |
| `ADJ-` | Adjacent Modules (`labels`, `client-portal`, `work-tasks`, `print-jobs`, `inbound-receipts`, `design-library`, `realtime`, `admin/print`, `wood-engine`) | 1 | 6 | 10 | 6 | **23** |
| `UI-` | Workshop UI Visual, RTL, Responsive, Theme & Design System | 3 | 6 | 5 | 4 | **18** |
| `UX-` | Workshop UX Flow, Usability, Tablet Ergonomics & Navigation | 3 | 8 | 9 | 4 | **24** |
| `BRW-` | Live Browser Visual Inspection (`/login`, `/portal/login`, `/admin`, `/worker`) | 0 | 2 | 2 | 1 | **5** |
| `MSR-` | Design Measurement & Geometry Math (`wood-engine`, `vacuum`/`veneer`/`nesting`/`cnc-import`) | 2 | 7 | 12 | 2 | **23** |
| `STBK-` | Studio Backend, AI Agent, MCP & Public Draft/Designer Links | 4 | 7 | 6 | 1 | **18** |
| `STUI-` | Design Studio UI/UX (`door-facade-studio`, `TestBlumStep2`, `QuickEntryGrid`, `modern-order-wizard`, `estimator`, `kardo-ai`) | 3 | 16 | 15 | 4 | **38** |
| `TB3D-` | `test blum` 3D Designer, Export & Kardo Bridge (`/designer`) | 2 | 7 | 8 | 6 | **23** |
| **Total** | | **24** | **74** | **87** | **35** | **220** |

---

## A. Workshop Backend (`BE-01` – `BE-31`)

### Critical
- [ ] **`BE-01`** Direct inventory mutation bypassing `InventoryOperationService` (Rule 1) — `apps/api/src/wood-industry/wood-industry.service.ts:5427-5457` (`procureOrderShortages`)
  - Calls `tx.inventory.upsert` + `tx.inventoryLog.create` directly; no `idempotencyKey`; `Math.max(1, Math.ceil(Number(item.quantity)))` (line `5387`) yields `NaN` on bad input; case-sensitive exact product lookup (lines `5396-5413`) can create duplicate SKUs.
  - **Impact:** Double-click doubles stock; skips `inLockOrder`, `zeroOutNegatives`, and active-location checks.
  - **Fix:** Route through `inventoryOp.execute({ type: 'IN', ... }, tx)`, validate finite positive integer + active location, add `idempotencyKey`, normalize product lookup.

- [ ] **`BE-02`** Irreversible partial data loss & Rule 5 violation in `deleteOrCancelOrder(hardDelete=true)` — `apps/api/src/wood-industry/wood-industry.controller.ts:633-640`, `wood-industry.service.ts:5912-5936` *(Cross-Ref: `UX-02`)*
  - 8 sequential deletes with **no `$transaction`**; `InventoryLog.finishedOrder` (`schema.prisma:641-642`) is `onDelete: Restrict`, so delete fails after wiping 7 child tables (`cuttingListItem`, `productionMaterialIssue`, `productionOrderOperation`, `productionStageUpdate`, `stationHandoverLog`, `productionScanLog`, `workshopSheetReceipt`). Inherits `STAFF` access.
  - **Impact:** Any `STAFF` user can permanently destroy order history/receipts while leaving the order row and corrupted stock state.
  - **Fix:** Restrict to `ADMIN`/`MANAGER`, switch to soft cancel (`CANCELLED`), wrap any cleanup in `$transaction`.

- [ ] **`BE-03`** `recordProjectPayment` double-payment race, cross-contract IDOR & missing RBAC — `apps/api/src/wood-industry/wood-industry.controller.ts:820-826`, `wood-industry.service.ts:7313-7468` *(Cross-Ref: `FE-09`)*
  - Idempotency check (`notes: { contains: '[idempotency:...]' }`, lines `7347-7366`) runs **outside** `$transaction` with no lock or unique constraint; `projectMilestone.findUnique` (line `7405`) omits `ms.contractId === dto.contractId`; `newPaid = ms.paidAmount + paymentAmount` (line `7407`) is non-atomic; line `7443` uses `currentUser?.id` instead of `currentUser?.userId ?? currentUser?.id`; no `@Roles(ADMIN, MANAGER)`.
  - **Fix:** Add `@Roles(ADMIN, MANAGER)`, `@unique idempotencyKey` on `ProjectPayment`, `FOR UPDATE` lock on `ProjectContract`, verify milestone belongs to contract, use atomic `{ increment }`, fix `userId`.

- [ ] **`BE-04`** Irreversible partial data loss in `deleteBom` — `apps/api/src/manufacturing/manufacturing.service.ts:241-255`
  - No `$transaction`; deletes `bomItem` and `bomOperation` before `billOfMaterials.delete`, which fails on `ProductionOrder.bom` (`onDelete: Restrict`, `schema.prisma:3424`).
  - **Impact:** Permanently wipes active/historical product BOM recipes while leaving the header row.
  - **Fix:** Soft-deactivate (`isActive: false`) per Rule 5, or validate references and wrap inside `$transaction`.

- [ ] **`BE-05`** Broad RBAC exposure on `WoodIndustryController` (class-level `@Roles(ADMIN, MANAGER, STAFF)`) — `apps/api/src/wood-industry/wood-industry.controller.ts:155`
  - Endpoints lacking method-level `@Roles(ADMIN, MANAGER)`: `DELETE orders/:id` (`633`), `POST orders/:id/close` (`612`), `reopen` (`620`), `pause` (`625`), `quote` (`481`), `confirm` (`489`), `mark-lost` (`497`), `GET contracts` (`805`), `GET orders/:id/contract` (`810`), `POST contracts` (`815`), `POST contracts/payments` (`820`), `DELETE tools/:id` (`1104`), `DELETE tools/maintenance/:maintenanceId` (`1188`), `DELETE machines/:id` (`1255`), `DELETE machines/service-plans/:planId` (`1298`), `POST machines/reminders/run` (`1214`), `GET collaborations/report` (`1764`).
  - **Fix:** Add explicit `@Roles(Role.ADMIN, Role.MANAGER)` (or finer permissions) on all destructive, financial, lifecycle, and cross-operator reporting routes.

### High
- [ ] **`BE-06`** `SheetReceiptsService` multiplies `issuedQuantity` across duplicate material rows — `apps/api/src/wood-industry/sheet-receipts.service.ts:165-174`
  - Uses `updateMany` incrementing every `ProductionMaterialIssue` sharing `materialId` instead of distributing sequentially; omits `unitCost`, `totalCost`, `totalMaterialCost`, and `order.warehouseId` check; uses identical `note` for `OUT` and `RETURN`.
  - **Fix:** Distribute sequentially like `manufacturing.service.ts:406-412`, track costs, validate `order.warehouseId`.

- [ ] **`BE-07`** `WorkshopPackingService.finish` packs unreplaced `SCRAPPED` pieces & breaks on float `targetQuantity` — `apps/api/src/wood-industry/workshop-packing.service.ts:63-79,112-113,142-143`, `wood-industry.controller.ts:609`
  - Line `72` omits `'SCRAPPED'` from `pending`, allowing unremade scrap to be overwritten to `ACCEPTED`; passes float `targetQuantity` (`schema.prisma:3350`) to integer-only `InventoryOperationService`; crashes on empty `customRoute`; controller ignores `req.kioskOperator`.
  - **Fix:** Block unreplaced `SCRAPPED`, validate integer `targetQuantity > 0`, fallback to `DEFAULT_PIECE_ORDER_ROUTE`, resolve `kioskOperator`.

- [ ] **`BE-08`** SSRF in `WorkshopPaintService.readNetworkScale` — `apps/api/src/wood-industry/workshop-paint.service.ts:165-218`
  - `FORBIDDEN_INTERNAL_PORTS` only blocks `3000/3001/5432/6379`; any `STAFF` user can POST arbitrary `http/https/tcp` host/port (including loopback / `169.254.169.254`).
  - **Fix:** Restrict to admin-configured allowlist of scale IPs/ports; restrict endpoint config to `ADMIN`/`MANAGER`.

- [ ] **`BE-09`** `WorkshopPaintService`: silent 1000× unit error, lot race, tx gaps & truncated search — `apps/api/src/wood-industry/workshop-paint.service.ts:351-408,470-497,549-556,663-674`
  - `.catch(() => null)` on `tx.product.findUnique` turns DB errors into 1000× gram→kg over-deduction; unlocked `InventoryLot` updates; `requestId` check outside `$transaction`; no order status guard (`CANCELLED`/`COMPLETED`/`isPaused`); `batchNumber` 9k collision window without retry; `take: 100` before JS `q` filter.
  - **Fix:** Remove `.catch(() => null)`, lock/atomically decrement lots, check `requestId` inside tx, guard order status, retry/sequence `batchNumber`, push `q` filter into Prisma `where`.

- [ ] **`BE-10`** Order lifecycle bypass in `closeOrder` & `reopenOrder` — `apps/api/src/wood-industry/wood-industry.service.ts:5823-5873`
  - Neither checks source status (`reopenOrder` allows `DRAFT`/`CANCELLED` → `IN_PROGRESS`; `closeOrder` allows `DRAFT`/`CANCELLED` → `COMPLETED`), bypassing quote/deposit/DFM/CNC gates.
  - **Fix:** Enforce `reopenOrder` only from `COMPLETED` and `closeOrder` only from `IN_PROGRESS` via conditional `updateMany`.

- [ ] **`BE-11`** Duplicate remake spawning & stale `completedStations` in assembly defect flows — `apps/api/src/wood-industry/wood-industry.service.ts:14663-14736,14829-14848`
  - `processPreAssemblyScrapRemake` doesn't guard `status === 'SCRAPPED'` or `supersededByRemake === true` (retry spawns duplicate remake); `processPostAssemblyDefect` (`REPAIR_ASSEMBLY`) forgets `stripCompletedStationsFromTarget`.
  - **Fix:** Reject already-scrapped/superseded pieces + idempotency key; call `stripCompletedStationsFromTarget`.

- [ ] **`BE-12`** `ShiftChecklistsService.submitChecklist` missing target auth & reverts `COMPLETED` runs — `apps/api/src/shift-checklists/shift-checklists.service.ts:982-1128`
  - Never checks `templateMatchesActor(template, actor, deviceType)`; `upsert.update` unconditionally overwrites already-`COMPLETED` runs back to `PENDING`/`IN_PROGRESS`.
  - **Fix:** Enforce `templateMatchesActor` (`ForbiddenException`) and lock finalized runs for non-admins.

- [ ] **`BE-13`** `WorkshopTrackingService` auth bypass & concurrent sessions for unlinked kiosk operators — `apps/api/src/wood-industry/workshop-tracking.service.ts:191,207-234,275-282`
  - When `actorId(user)` is `null`, `finishWorkSession` skips the ownership guard and can close any operator's active timer; `startWorkSession` skips lock/dedup when `operatorUserId` is null; supplying `partId` bypasses `CANCELLED`/`COMPLETED` order check.
  - **Fix:** Deny closing another user's session even when `actorId` is null; track kiosk sessions by `employeeId`; unconditionally reject terminal orders.

- [ ] **`BE-14`** `ManufacturingService.startOrder` silently no-ops `PLANNED` orders with `trackingToken`/`customRoute` — `apps/api/src/manufacturing/manufacturing.service.ts:344-346`, `wood-industry.service.ts:7870`
  - Delegates `PLANNED` orders to `authorizeProductionRelease`, which returns unchanged if `order.status !== 'DRAFT'`.
  - **Fix:** Only delegate when `order.status === 'DRAFT'`.

- [ ] **`BE-15`** `PATCH /manufacturing/boms/:id` uses `@Body() dto: any` (skips validation & drops `operations`) — `apps/api/src/manufacturing/manufacturing.controller.ts:67`, `manufacturing.service.ts:185-239`
  - Bypasses `ValidationPipe`, silently ignores `dto.operations`, unhandled `code` P2002 (500).
  - **Fix:** Create `UpdateBomDto`, handle `dto.operations` in tx, map uniqueness conflict to `409`.

### Medium
- [ ] **`BE-16`** `ManufacturingService.issueMaterials` corrupts `unitCost` & omits `userId` — `apps/api/src/manufacturing/manufacturing.service.ts:404-412`, `manufacturing.controller.ts:102` (use weighted average `unitCost`; pass `req.user?.userId`).
- [ ] **`BE-17`** Missing `@Min`/`@IsPositive` bounds, missing `productId === bom.productId` check & `count()+1..3` order code collision — `apps/api/src/manufacturing/dto/create-bom.dto.ts`, `create-production-order.dto.ts`, `manufacturing.service.ts:259-339`.
- [ ] **`BE-18`** `UpdateOperationProgressDto` uses `@IsString()` instead of `@IsIn(['PENDING','IN_PROGRESS','DONE'])` & keeps stale `finishedAt` — `apps/api/src/manufacturing/dto/create-production-order.dto.ts:41-43`, `manufacturing.service.ts:442`.
- [ ] **`BE-19`** `DefectDossierService.reviewOrReviseDefect` allows evidence bypass via `hasEvidence: true` & contradictory `CONFIRMED`+`DISMISSED` — `apps/api/src/wood-industry/defect-dossier.service.ts:664-712`.
- [ ] **`BE-20`** `processShopFloorScan` does not reject `CANCELLED`/`COMPLETED` orders — `apps/api/src/wood-industry/wood-industry.service.ts:2198-2230`.
- [ ] **`BE-21`** `authorizeProductionRelease` swallows corrupted `engineSnapshot` errors in empty `catch` — `apps/api/src/wood-industry/wood-industry.service.ts:7907-7911`.
- [ ] **`BE-22`** `WorkshopCollaborationService`: `updateShares` lacks `status: 'ACTIVE'` & duplicate `userId` checks; invalid date 500 in `getCollaborationReport`; non-atomic `finishCollaborator`; missing station alias lookup — `apps/api/src/wood-industry/workshop-collaboration.service.ts:563-595,613-647,663-668`.
- [ ] **`BE-23`** `WorkshopVeneerService.consumeVeneer`: `requestId` outside tx, missing order-status guard, silent `remainingLeaves` clamp to `0`, 4-digit barcode without retry — `apps/api/src/wood-industry/workshop-veneer.service.ts:178-182,983-1038,1119-1144`.
- [ ] **`BE-24`** Inline unvalidated `@Body()` types in `WoodIndustryController` (`515-530,540-555,599-661`) & `operatorName` spoofing in `processStationBatchReview` (`546-551`).
- [ ] **`BE-25`** Routing edge cases: raw `Error` (500) in `assertTrimPrecedesQcPack`; `isTargetStrictlyBeforeActive` returns `true` for unknown/machine stations (`MCH-*`); canonical fallback despite `preserveExplicitOrder`; `getNextPieceStation` returns `undefined` — `apps/api/src/wood-industry/piece-routing.ts:657-663,998-1006,1056-1058`, `station-registry.ts:391-425`.
- [ ] **`BE-26`** `recordMachineUsage` lost-update race (`machine.currentUsage + dto.addedHoursOrMeters` instead of `{ increment }`) — `apps/api/src/wood-industry/wood-industry.service.ts:11012-11015`.

### Low
- [ ] **`BE-27`** `MaintenanceReminderService`: dedup solely by `title`, doesn't exclude `RETIRED`, `intervalAmount <= 0` loops daily, counts notifications when `managers` empty — `apps/api/src/wood-industry/maintenance-reminder.service.ts:50-56,78-94,141-148,167`.
- [ ] **`BE-28`** `ShiftChecklistsService`: `safeWorkDate` accepts invalid dates like `2026-99-99`; submit item count includes deactivated items — `apps/api/src/shift-checklists/shift-checklists.service.ts:128-132,759-767,1124-1125`.
- [ ] **`BE-29`** Redundant `decodeURIComponent` throws `URIError` (500) on `%` in barcodes — `wood-industry.controller.ts:1077,1228`, `workshop-veneer.service.ts:217`.
- [ ] **`BE-30`** `order-intake.ts`: extreme `validityDays` produces `Invalid Date`; negative `salePrice` resets silently; negative `depositRequired` stored verbatim — `apps/api/src/wood-industry/order-intake.ts:23-29,119-127`.
- [ ] **`BE-31`** Unvalidated query params (`wood-industry.controller.ts:682,775,902-939,1137`; unused `OffcutSuggestionQueryDto`), lexicographic `nextDossierNumber` sort, out-of-range `pieceIndex` fallback — `defect-dossier.service.ts:252-260,474-480`.

---

## B. Workshop Frontend & API Contracts (`FE-01` – `FE-16`)

### Critical
- [ ] **`FE-01`** Deterministic `requestId` in `StationTabletView` silently drops rework handovers & shows false green success toast — `apps/web/src/components/wood/station-tablet/StationTabletView.tsx:494-504,1570-1574,1618,1822-1826,1843` ↔ `wood-industry.service.ts:13105-13129,13307-13309`
  - Key lacks nonce/UUID; re-sending `A → B` after rework return matches one of the last 25 `StationHandoverLog` rows and no-ops silently while UI reports success.
  - **Fix:** Generate a fresh batch UUID per transfer attempt (reuse only while retrying that exact in-flight batch).

### High
- [ ] **`FE-02`** Machine PM checklist coerces empty selection `[]` to `undefined`, marking **all** steps done — `apps/web/src/app/admin/machines/[id]/page.tsx:465` ↔ `wood-industry.service.ts:11214`.
- [ ] **`FE-03`** Role gating mismatch: `SALES` sees `/worker/inbound`, `/worker/installations`, `/worker/production`, then hits silent `403` masked as empty list — `apps/web/src/app/worker/layout.tsx:11`, `worker/page.tsx:320-391`, `worker/inbound/page.tsx:115-123`, `worker/installations/page.tsx:147-156` ↔ `inbound-receipts.controller.ts:23`, `wood-industry.controller.ts:155`.
- [ ] **`FE-04`** Shop-floor barcode scanner lacks double-submit guard (`inFlightRef`/`requestId`), keeps input enabled, and clears barcode on offline/error — `apps/web/src/app/admin/shop-floor/page.tsx:260,274,287,292-329,594-602,974-981` *(Cross-Ref: `UX-07`)*.
- [ ] **`FE-05`** Paint mixing unit conversion omits liters (`l`/`liter`/`litre`/`لیتر`), showing `5 لیتر` as `5g` — `apps/web/src/app/admin/wood-industry/_components/paint-mixing-tab.tsx:282-285` ↔ `workshop-paint.service.ts:560-576`.
- [ ] **`FE-06`** Stored/reflected XSS via raw `w.document.write(...)` in QR sticker printing — `apps/web/src/app/admin/machines/[id]/page.tsx:511-525`, `apps/web/src/app/admin/wood-industry/tools/[id]/page.tsx:250-269`.

### Medium
- [ ] **`FE-07`** `worker/installations/page.tsx:61-100,232-233,484-543`: omits `PARTIALLY_DELIVERED`/`CANCELLED` from `STATUS_CONFIG`, leaves `CANCELLED` in `ACTIVE` tab, no action button for `LOADED` *(Cross-Ref: `UX-11`)*.
- [ ] **`FE-08`** Cosmetic-only QC / delivery checklists on `worker/inbound:96-98,555-587,630-637` & `worker/installations:133-135,584-612,650-658` *(Cross-Ref: `UX-01`)*.
- [ ] **`FE-09`** `contract-dialog.tsx:122,264-266,443,937`: divide-by-zero (`NaN٪`/`Infinity٪`) when `discount === totalAmount`, hardcoded `"مهندس کامران شایسته (مدیر کارگاه)"`, per-click `idempotencyKey`, allows `discount > totalAmount` *(Cross-Ref: `UX-03`, `BE-03`)*.
- [ ] **`FE-10`** Per-click `requestId` defeats retry idempotency in `veneer-rolls-tab.tsx:209` & `paint-mixing-tab.tsx:652`.
- [ ] **`FE-11`** `StationTabletView.tsx:1593-1596`: SAW batch transfer exits early mid-loop without summary toast after earlier pieces already moved.
- [ ] **`FE-12`** Silent error swallowing: missing `onError` in `workshop-tools-tab.tsx:116-155` & `wood-industry/page.tsx:1221-1269`; ignored `isError` in `manufacturing/page.tsx:963,1059`, `machines/report/page.tsx:62,163`, `shopfloor-matrix-tab.tsx:63-72,400` *(Cross-Ref: `UX-05`, `UX-06`)*.
- [ ] **`FE-13`** Hardcoded conflicting `ریال`/`تومان` labels paired with dynamic `money()`/`formatPrice()` *(Cross-Ref: `UI-03`)*.
- [ ] **`FE-14`** Spare part name disappears and reverts to `"قطعه"` in machine service modal — `apps/web/src/app/admin/machines/[id]/page.tsx:1478-1501`.
- [ ] **`FE-15`** `worker/scan/page.tsx:130-143,176-188,234-264`: accepts location without `barcode` then fails in `handleVoice`/`handleConfirmProduct`; lacks synchronous ref guards against double speech/tap.

### Low / Medium (Bundled Verified Contract & Cache Bugs)
- [ ] **`FE-16`** Assorted verified contract/validation/cache issues:
  - `apps/web/src/lib/api.ts:3376`: `locationId?: string` optional vs backend required `@IsString() locationId!: string` (`create-production-order.dto.ts:32`).
  - `machines/[id]/page.tsx:1683-1687` & `tools/[id]/page.tsx:1130-1133`: `|| undefined` prevents setting price to `0` or clearing notes.
  - `machines/[id]/page.tsx:956,964`: missing `disabled={isPending}` on delete/toggle PM plan buttons.
  - `manufacturing/page.tsx:1749`: passes `orders={[]}` to `ParametricBomDialog`.
  - Missing query invalidations: `["wood-workstations"]` (`shop-floor/page.tsx:240-243`), `["maintenance-report"]` (`machines/page.tsx:103-107`, `[id]/page.tsx:429-434`), `["wood-workstations"]`/`["manufacturing-workstations"]` (`machines/new/page.tsx:97-102`).
  - `paint-mixing-tab.tsx:645`: allows `surfaceAreaSqM <= 0`, `coatsCount <= 0`, or empty `colorCode`.

---

## C. Unit Tests (`TST-01`)
- [ ] **`TST-01`** (Low — Test Isolation) `apps/api/src/wood-industry/cnc-approval.spec.ts:1046` fails when `JWT_SECRET` is unset in test env (`43/44` suites, `461/462` tests pass otherwise). Stub/set `process.env.JWT_SECRET` in test setup with restore in `afterEach`.

---

## D. Adjacent Modules Round 2 (`ADJ-01` – `ADJ-23`)

### Critical
- [ ] **`ADJ-01`** SSRF via unvalidated TCP printer host/port + incomplete RBAC (`printerPort`/`printerName` unrestricted for `STAFF`) — `apps/api/src/labels/printer-transport.service.ts:165-189`, `labels.controller.ts:320-375,406`.

### High
- [ ] **`ADJ-02`** Stored/reflected HTML XSS + CSS injection / `NaN` layout in label HTML renderer — `apps/api/src/labels/label-template.ts:81-128,332,523-560,687,777,814,958`, `labels.controller.ts:131-311`.
- [ ] **`ADJ-03`** Client Portal OTP brute-force (5 digits, no attempt limit/lockout), non-constant-time `!==`, non-atomic clear — `apps/api/src/client-portal/client-portal.service.ts:77,108-140`.
- [ ] **`ADJ-04`** No revocation check on 30-day Client Portal JWTs (deactivating `portalCanLogin` doesn't revoke tokens) — `apps/api/src/client-portal/client-portal.controller.ts:32-46`, `client-portal.service.ts:181-189`.
- [ ] **`ADJ-05`** Unauthenticated CPU/memory DoS + negative pricing in `@Public() estimateCuttingOrder` (`for (let i = 0; i < qty; i++)` unbounded) — `apps/api/src/client-portal/client-portal.service.ts:450-547`.
- [ ] **`ADJ-06`** TSPL command injection (`escapeTspl` preserves `\r`/`\n`, unvalidated size fields) — `apps/api/src/labels/tspl.service.ts:131-140,178-179,211,236-237,537-538,572,608-609,781-783`.
- [ ] **`ADJ-07`** Missing DTO validation & mass assignment (`{ ...dto }`) on `LabelsController` / `LabelsService.updateSettings` — `apps/api/src/labels/labels.controller.ts:52-420`, `labels.service.ts:884-917`.

### Medium
- [ ] **`ADJ-08`** IDOR on `createClientTicket` (`orderId` ownership not checked) — `apps/api/src/client-portal/client-portal.service.ts:598-648`.
- [ ] **`ADJ-09`** Horizontal RBAC bypass & inline unvalidated `@Body()` in `WorkTasksController` (`SALES` can `cancel`/`complete`/`reassign`/`updatePriority` other users' tasks) — `apps/api/src/work-tasks/work-tasks.controller.ts:13-131`, `work-tasks.service.ts:473-705,872-884`.
- [ ] **`ADJ-10`** TOCTOU races in `WorkTasksService.complete()`, `update()`, `remove()` — `apps/api/src/work-tasks/work-tasks.service.ts:528-643,712-823,836-856`.
- [ ] **`ADJ-11`** `WorkTasksService` `PUTAWAY`/sync bugs: empty `clientMutationId` matches `null === undefined`, missing `deletedAt: null`, skips `TRANSFER` silently when `locationId: null`, mutates terminal tasks — `work-tasks.service.ts:356-365,391-394,421-435,453-461,599-613,663-705`.
- [ ] **`ADJ-12`** `PrintJobsService`: non-atomic job claim, reprints `PRINTED` items on retry, unsanitized file paths, marks `COMPLETED` even when all items fail — `apps/api/src/print-jobs/print-jobs.service.ts:113-171,189-272`.
- [ ] **`ADJ-13`** `inbound-receipts`: `verify` open to `STAFF`, trusts client `dto.verifiedBy`, lexicographical `receiptNumber` sort breaks after `9999` — `apps/api/src/inbound-receipts/inbound-receipts.controller.ts:22-48`, `inbound-receipts.service.ts:63-67,415-424`.
- [ ] **`ADJ-14`** `client-portal`: OTP user enumeration, no cooldown, `contains: slice(-10)` phone collision, sheet area mismatch (`3.416` vs `3.0` m²), offcut ignores material/thickness — `client-portal.service.ts:54,66-105,526,550`, `portal/page.tsx:855`.
- [ ] **`ADJ-15`** Statement print crashes on invalid `?from=`/`?to=` (`RangeError`), TZ skew in `endOfDay()`, mixes filtered totals with all-time `totalDue`/`overdue` — `apps/web/src/app/admin/print/statement/[id]/page.tsx:39-43,88-89,199-207,246-247,373-415`.
- [ ] **`ADJ-16`** Pending-order Excel exports raw Rials under `تومان` header (10× error) & `PendingOrderSheet` falls back to internal `order.totalCost` as customer `finalTotal` — `apps/web/src/app/admin/print/pending-order/[id]/page.tsx:93-151`, `_components/pending-order-sheet.tsx:170`.
- [ ] **`ADJ-17`** `wood-units-sheet.tsx:408-415`: sheet count matched by substring `.includes()` ignoring `thicknessMm`/`materialId`.

### Low
- [ ] **`ADJ-18`** `printer-transport.service.ts:165-189,199,293-307`: port `RangeError`, `lp` option injection if `printerName` starts with `-`, unbounded `.bin` archive, log injection.
- [ ] **`ADJ-19`** `labels.service.ts:232-255`: sends empty payload when all `productIds` are invalid/deleted.
- [ ] **`ADJ-20`** `design-library`: accepts non-http(s) `sourceUrl`, `upsert` overwrites `createdBy*` and reactivates archived templates, unbounded DTO objects — `design-library.service.ts:52,58-65`, `dto/design-library.dto.ts:51-68`.
- [ ] **`ADJ-21`** `client-portal`: `photos` DTO lacks URL/size checks; login UI says "6-digit" while backend generates 5; duplicate empty state during loading/error — `dto/client-portal.dto.ts:132-148`, `portal/login/page.tsx:155,187`, `portal/page.tsx:1059,1146`.
- [ ] **`ADJ-22`** `wood-engine` `packPartsOntoSheets`: missing positivity guards for `widthMm`, `heightMm`, `quantity`, `marginMm`, `kerfMm` — `packages/wood-engine/src/manufacturing/sheet-packing.ts:78-131`.
- [ ] **`ADJ-23`** Realtime WebSockets: JWT `exp` checked only at handshake; `?token=` query string can leak to proxy logs — `apps/api/src/realtime/events.gateway.ts:53-123`, `work-tasks.gateway.ts:56-120`.

---

## E. UI Visual & Design System (`UI-01` – `UI-18`)

### Critical
- [ ] **`UI-01`** Native `<select>` invisible text in dark mode (`bg-white` without `text-*`/`dark:bg-*`) — `apps/web/src/app/admin/wood-industry/page.tsx:3426-3434,3645-3655`.
- [ ] **`UI-02`** Unreadable dark-mode status badges/cards (no `dark:` overrides) — `worker/advances/page.tsx:63-67,257,269,320-321,349-350,377`, `worker/leaves/page.tsx:58-64,415,442,448,657`, `worker/page.tsx:260-261,291-292`, `worker/inbound/page.tsx:64-79,397`, `worker/installations/page.tsx:74,80,98,474,538`, `lib/format.ts:56-64` (`ACTION_BADGE_CLASS`).
- [ ] **`UI-03`** Currency unit contradiction (`ریال` vs `تومان` vs `money()`) *(Cross-Ref: `FE-13`)* — `manufacturing/page.tsx:845-846,1094,1527,1539`, `offcuts-tab.tsx:140-143`, `defect-dossier-panel.tsx:454,1127,2002-2045`, `modern-order-wizard.tsx:6414`, `smart-material-estimator-dialog.tsx:477,483`, `tools/[id]/page.tsx:1080,1173`, `order-route-customizer-dialog.tsx:446`, `veneer-rolls-tab.tsx:913`, `workstations-management-dialog.tsx:1026`, `machines/new/page.tsx:166`, `machines/[id]/page.tsx:1445,1529,1721`.

### High
- [ ] **`UI-04`** Unwrapped `<table>` containers clipping columns on mobile/tablet — `customer-dossier-dialog.tsx:339-340,422-423`, `smart-material-estimator-dialog.tsx:705-706`, `parametric-bom-dialog.tsx:345-346`, `contract-dialog.tsx:629-630`, `smart-paste-dialog.tsx:148-149`.
- [ ] **`UI-05`** Non-responsive `grid-cols-4` inside dialogs/panels — `contract-dialog.tsx:502` (+ missing `dark:` lines `508-513`), `order-official-invoice-dialog.tsx:471`.
- [ ] **`UI-06`** Undefined Tailwind class `text-2xs` (18 occurrences, falls back to 15px body text) — `apps/web/src/app/admin/manufacturing/page.tsx:837,857,869,877,905,918,929,985,1004,1093,1448,1459,1472,1513,1527,1539,1551,1554`.
- [ ] **`UI-07`** Hardcoded `bg-white` pills inside dark-mode scan result banner — `apps/web/src/app/admin/shop-floor/page.tsx:1043-1056`.
- [ ] **`UI-08`** Icon-only delete button missing `aria-label`/`title` & `size-7` (28px) — `apps/web/src/app/worker/inbound/page.tsx:799-809`.
- [ ] **`UI-09`** Sub-36px interactive tap targets — `manufacturing/page.tsx:905,918,929` (`h-6`), `worker/leaves/page.tsx:665` (`h-6`), `worker/inbound/page.tsx:803` (`size-7`), `WorkshopFloorMap.tsx:972,984` (`size-7`), `admin-sidebar.tsx:287,1034,1059,1099` (`size-5`/`size-7`), `admin-topbar.tsx:117,185`, `readability-toggle.tsx:48`, `machines/[id]/page.tsx:657,865`, `tools/[id]/page.tsx:619`.

### Medium
- [ ] **`UI-10`** 275 physical RTL utilities (`ml-`/`mr-`/`pl-`/`pr-`/`left-`/`right-`/`text-left`/`text-right`) instead of logical utilities (`components/ui/table.tsx:95,108`, `company-messenger-bell.tsx:160`, `KardoAiStudioModal.tsx:371,654`, `StationHistoryPanel.tsx:339-355`, `StationIncomingReviewModal.tsx:464-533`, `StationTabletView.tsx:2359,2364`, `worker/installations/page.tsx:308-313,406`, `worker/leaves/page.tsx:667`, `contract-sheet.tsx:82-184`, `door-facade-studio/**`).
- [ ] **`UI-11`** Brand token drift (`#007aff`/`#0066d6` hardcoded instead of `--kardo-brand-turquoise: #38B2AC`) — `components/production/ui.tsx`, `admin-sidebar.tsx:81,132,150,171`, `worker/page.tsx:142-498` (`#6e6e73` lacks `dark:`), `KardoAiStudioModal.tsx:195-207`.
- [ ] **`UI-12`** Print sheet contrast & raw enum leak — `apps/web/src/app/admin/print/_components/contract-sheet.tsx:85,109,124,161,186` (`text-primary` ~2.6:1 on paper, raw `m.dueStage`, missing `dir="ltr"` on `contractNumber`).
- [ ] **`UI-13`** 1,432 occurrences of `text-[7..10px]` micro-text (`cabinet-door-step2.tsx:700`, `cabinet-3d-exploded-viewer.tsx:420,426`, `ral-color-section.tsx:161`, `admin-sidebar.tsx:129,1074`, `admin-topbar.tsx:327`, `company-messenger-bell.tsx:174-212`, `WorkshopFloorMap.tsx:976`).
- [ ] **`UI-14`** Neutral badges using `text-gray-600`/`text-slate-600` without `dark:` — `tools/[id]/page.tsx:513`, `machines/[id]/page.tsx:565`, `machines/page.tsx:321`, `station-tools-strip.tsx:269`, `manufacturing/page.tsx:156`, `wood-industry/page.tsx:2999`.

### Low
- [ ] **`UI-15`** `KardoAiStudioModal.tsx:190`: `h-[92vh]` (use `dvh`) & `bg-[#f5f5f7] dark:bg-[#000000]` diverges from `--background`.
- [ ] **`UI-16`** `ArrowRight rotate-180` instead of semantic `ArrowLeft` — `worker/page.tsx:521`, `StationTabletView.tsx:2542,2903`.
- [ ] **`UI-17`** Cramped fixed `grid-cols-12` rows on mobile dialogs — `wood-industry/page.tsx:3676`, `machines/[id]/page.tsx:1318`, `worker/inbound/page.tsx:759`.
- [ ] **`UI-18`** Move `direction: ltr; unicode-bidi: isolate;` for `.nums-en, code, [data-bidi="ltr"]` from `kardo-design-preview.css:212-218` into `app/globals.css`.

---

## F. UX Flow & Usability (`UX-01` – `UX-24`)

### Critical
- [ ] **`UX-01`** QC/delivery checklists silently discarded & default to all-checked *(Cross-Ref: `FE-08`)* — `worker/inbound/page.tsx:96-98,558-587,631-637`, `worker/installations/page.tsx:133-136,584-623,648-658`.
- [ ] **`UX-02`** Permanent `hardDelete` order action lacks typed order-code confirmation / second step *(Cross-Ref: `BE-02`)* — `wood-industry/page.tsx:4088-4165`.
- [ ] **`UX-03`** Hardcoded manager name `"مهندس کامران شایسته (مدیر کارگاه)"` in credit release authorization *(Cross-Ref: `FE-09`)* — `contract-dialog.tsx:122`.

### High
- [ ] **`UX-04`** Destructive / meter-resetting / irreversible actions lack confirmation dialogs — `tools/[id]/page.tsx:729,816,869,879,894`, `machines/[id]/page.tsx:926,964`, `machines/page.tsx:355`, `workshop-tools-tab.tsx:384,395,406`, `wood-industry/page.tsx:2193,2217`, `manufacturing/page.tsx:906`, `worker/installations/page.tsx:485-517`.
- [ ] **`UX-05`** 4 silent-failure mutations missing `onError` *(Cross-Ref: `FE-12`)* — `workshop-tools-tab.tsx:116-155`.
- [ ] **`UX-06`** Missing `isError` handling shows misleading empty states *(Cross-Ref: `FE-12`)* — `worker/inbound/page.tsx:114-123,371`, `worker/installations/page.tsx:147-156,379`, `manufacturing/page.tsx:963-965,1059-1061`.
- [ ] **`UX-07`** Barcode/text input wiped on error/offline (premature clear) with no Retry button *(Cross-Ref: `FE-04`)* — `shop-floor/page.tsx:260,274,287`, `worker/scan/page.tsx:172,299`, `worker/count/page.tsx:130,207`.
- [ ] **`UX-08`** `StationTabletView.tsx:1711` fallback barcode scan skips offline precondition & kiosk session binding, and logs cross-order scans without confirm.
- [ ] **`UX-09`** Severe navigation overload & duplicated hubs — 10 flat items in `nav.ts:316-383`, 15-item `"ابزارهای بیشتر"` menu in `wood-industry/page.tsx:1594-1722` (duplicate `"استودیو طراحی"`), 9 actions buried per card (`2113-2247`), duplicated order/BOM/workstation flows across `wood-industry`, `manufacturing`, and `machines`. *(File sizes: `wood-industry/page.tsx` 4,168 lines / 24 dialogs; `StationTabletView.tsx` 3,839 lines.)*
- [ ] **`UX-10`** Blank screen instead of Empty State in `workshop-tools-tab.tsx:256-416`.
- [ ] **`UX-11`** Dead-end states: `LOADED` installation has no action button (`worker/installations/page.tsx:76-81,485-542`, *Cross-Ref: `FE-07`*); `/worker/count:614-621` has no manual search fallback when voice fails.

### Medium
- [ ] **`UX-12`** Diverging dual UIs in `shop-floor/page.tsx:121,409-822 vs 824-1190` (default mode puts scanner below 15+ cards, lacks `dir="ltr"`, shows raw English `log.action`, tiny `size-8` header buttons).
- [ ] **`UX-13`** Barcode gun auto-focus limited to `pointer: fine` (`shop-floor/page.tsx:163`), no physical keyboard handling in PIN dialog (`KioskOperatorSwitchBar.tsx:385-424`), ambiguous fallback station account label (`165-171`), expired-PIN banner lacks CTA (`shop-floor/page.tsx:942-950`).
- [ ] **`UX-14`** Legacy car-parts copy & English jargon in wood workshop — `"پنج تا لاستیک پراید"` & typo `"موجی فعلی قفسه"` (`worker/scan/page.tsx:563,607,799`), `"سه تا لاستیک سالم"` (`worker/count/page.tsx:493,537`), `Offcut Intake`/`mm`/`m²` (`offcuts-tab.tsx:313-492`), `PM`/`Presets`/`Oil Spec`/`Custodian` (`machines/`), `WIP`/`QC` (`manufacturing/page.tsx:807-808`).
- [ ] **`UX-15`** Modals close silently on accidental backdrop click with unsaved changes — `worker/inbound:656`, `worker/installations:670`, `offcuts-tab:297`, `StationTabletView:3688`, `manufacturing:1260,1427`, `wood-industry:3968,4024,4088`.
- [ ] **`UX-16`** Disabled submit buttons without inline validation hint — `worker/inbound:837-843`, `worker/installations:759`, `manufacturing:1386-1390`.
- [ ] **`UX-17`** Dangerous pre-filled defaults & missing dimension validation in offcuts modal — `offcuts-tab.tsx:62-69`.
- [ ] **`UX-18`** Missing search/sort in `machines/page.tsx:215-235` & `manufacturing/page.tsx:797-812`; cramped 4-tab row on mobile `worker/inbound/page.tsx:290-361`.
- [ ] **`UX-19`** Micro-typography & sub-44px targets on QR-linked asset/tool/manufacturing screens — `tools/[id]:575-814`, `machines/[id]:619-1365`, `workshop-tools-tab:291-404`, `manufacturing:905-1107`.
- [ ] **`UX-20`** Empty-state CTA bypasses `openFreshNewOrderWizard()` — `wood-industry/page.tsx:1973` (vs `1745`).

### Low
- [ ] **`UX-21`** Duplicate `"بازگشت"` / cancel buttons inside modals — `worker/inbound:548,626,675,833`, `worker/installations:574,646,689,755`, `offcuts-tab:308-518`.
- [ ] **`UX-22`** Hard reload (`window.location.href`) after delete instead of `router.push` — `tools/[id]:317`, `machines/[id]:337`.
- [ ] **`UX-23`** Mixed native `<select>` vs Radix `<Select>` — `worker/inbound:725`, `offcuts-tab:377`, `workshop-tools-tab:220,232`, `StationTabletView:3716,3734`.
- [ ] **`UX-24`** `worker/scan:209,218-221,775-803` drops `locationName` in result step & auto-searches only first word.

---

## G. Live Browser Inspection (`BRW-01` – `BRW-05`)

- [ ] **`BRW-01`** (High) `/portal/login` phone input icon overlaps leading `۰` of placeholder/input on desktop & mobile (`px-4` needs `pl-10`/`pl-11` for `dir="ltr"` input).
- [ ] **`BRW-02`** (High) `/portal/login` (`ورود با رمز ثابت` tab) lacks show/hide password toggle & lock icon risks overlapping input text.
- [ ] **`BRW-03`** (Medium) `/login` English copyright (`© 2026 KARDO WAREHOUSE OS — ALL RIGHTS RESERVED`) inherits RTL bidi reordering (`...ALL RIGHTS ۲۰۲۶ ©` / `RESERVED` orphaned on line 2 at `390px`).
- [ ] **`BRW-04`** (Medium) `/login` password visibility toggle is `24×24px` (below 44px touch target) and has `tabindex="-1"` (unreachable by keyboard).
- [ ] **`BRW-05`** (Low) Polish items: `/portal/login` `<title>` duplicates admin login title; no `autofocus` on primary input on `/login` or `/portal/login`; forward arrow on `دریافت کد تأیید` points `→` instead of `←`; `/portal/login` tab switcher is `32px` tall; `/login` mobile footer orphans word `سیستم`.

---

## Verified Clean Areas (False Positives Excluded)
- `WorkshopSheetDeliveriesService.deliver`, `WoodIndustryService.consumeOffcut`, `ManufacturingService.recordQualityCheck` / `completeOrder`.
- Global `JwtAuthGuard`, `RolesGuard`, `LicensedModuleGuard`, `ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true })`.
- No hardcoded `localhost` API URLs breaking LAN access (`lib/api.ts`, `lib/use-live-events.ts` resolve dynamically).
- `unit-isometric-svg.ts` escapes SVG text (`escXml`); `getClientTickets` excludes internal messages; `cut-dimensions.ts:157-158` matches explicit tests.
- Live `/login`, `/portal/login`, `/admin`, `/worker`: `Vazirmatn` font & RTL loaded cleanly, zero horizontal overflow at `390×844`, zero console/hydration/network errors, zero flash of protected content on `/admin` and `/worker`.

---

## H. Design Measurement & Geometry Math (`MSR-01` – `MSR-23`)

### Critical
- [ ] **`MSR-01`** Typo in `segmentsProperlyIntersect` (`b2.yMm - a1.yMm` instead of `b1.yMm`) misses crossing polygons — `packages/wood-engine/src/geometry/column/column-plates.ts:218-230`. Self-intersecting/bow-tie bulkhead or cap contours can pass straight to CNC.
- [ ] **`MSR-02`** Y-axis origin mismatch silently disables collision detection between face features (`BOTTOM-LEFT` Y-up) and grooves/elements (`TOP-LEFT` Y-down) — `packages/wood-engine/src/geometry/surface/face-features.ts:756-789`, `surface-solver.ts:271-283`. Real CNC collisions go undetected; valid bottom holes get falsely blocked.

### High
- [ ] **`MSR-03`** Grain-lock violation via `||` instead of `&&` in vacuum/veneer roll packing — `apps/web/src/components/wood/test-blum/vacuum-roll-layout.ts:124`, `apps/api/src/wood-industry/workshop-veneer.service.ts:607-610`.
- [ ] **`MSR-04`** `INSET` and `HALF_OVERLAY` cabinet door width subtracts `2×T`/`T` **per door** instead of dividing by `doorCount` — `packages/wood-engine/src/geometry/cabinet-box.ts:305-311` (2-door `INSET` 600mm cabinet cuts doors **36mm too narrow**).
- [ ] **`MSR-05`** `GROOVED` back panel double-adds `2 * backGrooveDepthMm` on top of pre-adjusted deductions — `packages/wood-engine/src/geometry/cabinet-box.ts:278-286` (`backW` **18mm too wide**, `backH` **2mm taller than cabinet**).
- [ ] **`MSR-06`** `vacuum-roll-layout.ts` skips `maxBedLengthMm` check and double-counts inter-bed `partGapMm` in `groupRollLengthMm` — `apps/web/src/components/wood/test-blum/vacuum-roll-layout.ts:131-136,214-254` (same pattern in `workshop-veneer.service.ts:618-623,793`).
- [ ] **`MSR-07`** `blank-planner.ts` sums `finishedWidthMm` instead of `rawCutWidthMm` for `MONOLITHIC_BLANK` — `packages/wood-engine/src/manufacturing/blank-planner.ts:151-156` (**36mm short** for two mitered staves).
- [ ] **`MSR-08`** `SOLID_MACHINED` and `SOLID_LAMINATED` clamp negative radii to `0.5mm` instead of returning `BLOCKED` — `packages/wood-engine/src/manufacturing/layer-development.ts:245,490-491,529,550`.
- [ ] **`MSR-09`** `nesting-engine.ts` lets `allowRotation: true` override `grain: 'VERTICAL'` and silently clamps negative sheet usable size to `10mm` — `apps/web/src/components/wood/test-blum/nesting-engine.ts:163-164,1074-1099`.

### Medium
- [ ] **`MSR-10`** `cabinet-box.ts` swaps `L1`/`L2` vs `W1`/`W2` edge-bands on `side-panels`, `wall-fitting`, and `door-frame-rails` — `packages/wood-engine/src/geometry/cabinet-box.ts:165-181,345-358,466-479` (152mm short edge-band per side panel = 304mm/cabinet).
- [ ] **`MSR-11`** `cabinet-box.ts:527,548-550` mixes linear `mm/1000` directly into sq.m sheet-area overhead factor (underestimates trim loss).
- [ ] **`MSR-12`** `cabinet-box.ts:93-95,137-144` ignores `RESPECT_PART` grain policy on non-facade parts and propagates `NaN`.
- [ ] **`MSR-13`** `dfm.ts:165-295` silently passes `NaN` depths/radii/clearances and skips hinge-groove check when `thicknessMm === undefined` (inconsistent default `minRemainingWebMm`: `2` vs `4`).
- [ ] **`MSR-14`** `sheet-packing.ts:78-89,117-131` accepts non-positive part dims and negative `marginMm`/`kerfMm` *(Cross-Ref: `ADJ-22`)*.
- [ ] **`MSR-15`** `layer-development.ts`: `SOLID_LAMINATED` 20mm outputs 18mm (`524-525`); `Kerf 16+3` misses `straightStartMm + trimAllowanceStartMm` offset (`450-453`); `SEGMENTED_FACETED` reports arc length `628.32mm` instead of polygon perimeter `800mm` (`657-659`).
- [ ] **`MSR-16`** `doubling.ts`: `EDGE_STRIP` corner overlap in `BUTT` mode (`216-249`), interior `toolDepthMm` checked against edge thickness (`287`), clamps strip to `10mm` (`471`), inverted `W1/W2/L1/L2` convention (`366-371`).
- [ ] **`MSR-17`** `machining-operations.ts:301-307` (`solveFlutedOp`) skips bounds check when only `lineCount` or only `pitchMm` is set.
- [ ] **`MSR-18`** `workshop-cnc-importer.ts`: asymmetric `Math.max(0, minX - margin)` clamp shrinks width (`746-749`); ignores DXF group `42` bulge (`1034-1041`); swaps `width`/`height` while keeping unrotated geometry & hardcoding `grain: "VERTICAL"` (`1154-1214,1592-1708`).
- [ ] **`MSR-19`** `joint-solver.ts:91-94` defaults coplanar `angleDeg: 0` `MITER` joint to `45°` bevel.
- [ ] **`MSR-20`** `surface-elements.ts:375-378` clamps overflowing `STEMWARE_RACK` rails onto the exact same X position with no out-of-bounds error.
- [ ] **`MSR-21`** `trim-solver.ts`: missing liner bounds check on `CROWN`/`PLINTH`/`UNDER_LIGHT_STRIP` (`805`); `FRONT_RETURN` uses wrong thickness (`930`); hardcoded `18mm` door thickness (`491`); `EXPLICIT_SEGMENTS` drops rounding remainder (`230-231`).

### Low
- [ ] **`MSR-22`** `polygon-column.ts:708` (`CUSTOM_POLYGON`) omits `bulkheadThicknessMm` arg; `curve-arch.ts:474-483` omits `ribThickness / 2` inset.
- [ ] **`MSR-23`** `workshop-veneer.service.ts:447,574` silently clamps `usableWidthMm` to `40` and `quantity` to `200`.

---

## I. Studio Backend, AI Agent & MCP (`STBK-01` – `STBK-18`)

### Critical
- [ ] **`STBK-01`** Stored AI API key exfiltration & SSRF via `POST /studio-agent/settings/test` and `settings/models` (`MANAGER` can send stored decrypted key to attacker-supplied `baseUrl`) — `apps/api/src/studio-agent/ai-settings.service.ts:253-267,386-639`, `studio-agent.controller.ts:97-107`.
- [ ] **`STBK-02`** Unauthenticated Telegram webhook forgery (empty `TELEGRAM_WEBHOOK_SECRET` bypass), non-constant-time check, no `@Throttle`, and TOCTOU on 6-digit `/link` code — `apps/api/src/studio-agent/channels/telegram.adapter.ts:24-45,63-138`, `studio-agent.controller.ts:274-282`.
- [ ] **`STBK-03`** Cross-user draft IDOR, `CLIENT_APPROVED` lock bypass & company-wide AI spend leak in `StudioToolsService` / `QuickIntentRouterService` / `GET /studio-agent/usage/draft/:draftId` — `apps/api/src/studio-agent/studio-tools.service.ts:673-726,1065-1178,1197-1244,1458-1533`, `studio-agent.controller.ts:130-134`, `quick-intent-router.service.ts:226-238,398-447`.
- [ ] **`STBK-04`** Public designer-order IDOR / customer PII dump via substring `contains` match on 9k-space code (no `@Throttle`, same `contains` used in `promote`) — `apps/api/src/wood-industry/wood-industry.service.ts:19297-19457`, `wood-industry.controller.ts:573-592`.

### High
- [ ] **`STBK-05`** Public draft approval token bugs: `respondPublicApproval` allows overwriting `CLIENT_APPROVED` drafts; `getPublicApprovalByToken` bypasses expiry outside `PENDING_APPROVAL`; tokens never revoked on reopen or edit — `apps/api/src/studio-agent/studio-tools.service.ts:354-361,1246-1377,1420-1452`.
- [ ] **`STBK-06`** Host header injection sends live `studio:write` ephemeral MCP token to attacker host in webhook mode (token not revoked in `finally`, no timeout/SSRF check) — `studio-agent.controller.ts:177-188`, `agent-runner.service.ts:354-385`, `providers/webhook.provider.ts:26-48`.
- [ ] **`STBK-07`** Hardcoded fallback encryption key `'dev-kardo-ai-secret-fallback-do-not-use-in-prod'` — `apps/api/src/studio-agent/ai-secret.ts:6-12`.
- [ ] **`STBK-08`** `studio_list_materials` and `buildDraftPromptSnapshot` expect array while `listWoodMaterials()` returns `{ items, total }` — always returns empty materials — `studio-tools.service.ts:500-507,1588-1590`.
- [ ] **`STBK-09`** `summarizeCompiledDraft` drops all `COMPOSITE_PROJECT` area/materials (`totalAreaSqm: 0`) and hardcodes `18mm` for `PARAMETRIC_ASSEMBLY` — `packages/studio-agent-core/src/summarize.ts:170-209`.
- [ ] **`STBK-10`** Silent wipe of existing draft rows if `extractStudioDraftFromRow` returns `null`, and caller `expectedRevision` ignored — `studio-tools.service.ts:764-821,942-999`, `tool-schemas.ts:324,584`.
- [ ] **`STBK-11`** Public designer order: unvalidated nested `units`/`parts`, trusts client `salePrice`/`depositRequired` on promote, double currency conversion (10× risk), non-transactional duplicate order race & CRM stage update — `wood-industry.service.ts:19297-19687`, `dto/wood-industry.dto.ts:2434-2484`.

### Medium
- [ ] **`STBK-12`** Non-deterministic prefix matching in `AiUsageService.computeCost` (e.g. `gpt-4o` vs `gpt-4o-mini`) — `apps/api/src/studio-agent/ai-usage.service.ts:54-64`.
- [ ] **`STBK-13`** `saveSettings` resets `usdToTomanRate` to `100000`, disables budget on omitted/`0`, retains old provider API key across provider switch — `ai-settings.service.ts:284-308,345-359`.
- [ ] **`STBK-14`** OpenAI Whisper transcription always logs `$0` cost & drops log on bad `draftId` — `studio-voice.service.ts:263-285,298`.
- [ ] **`STBK-15`** `DesignPhotoAnalyzerService` bypasses DB AI settings/budget/usage log, puts Gemini API key in URL query string, interpolates `dto.hint` raw — `apps/api/src/wood-industry/design-photo-analyzer.service.ts:813-814,844,906`.
- [ ] **`STBK-16`** `studio-agent-core` dimension/data-loss bugs: `composeFinishString` drops `colorRal`; `applyDoorPatch` omits `thicknessMm`/`hasHingeCup` (risks cut-through); silent `changeSummaryFa` lie; dropped `customerLink`; `CURVE_ARCH` silent `500/90` fallback; `FLAT_PANEL` ignores `designCode`; **`STAVE_6` min clamps sum to `640mm` for default `450mm` (+42%!)**; `topStyle` skips material resolver; unbounded `xMm`/`yMm` — `door-draft-builder.ts:353-377,555-646`, `parametric-builder.ts:375-512,1186-1525`, `tool-schemas.ts:404-441`.
- [ ] **`STBK-17`** `listOrderDrafts` omits `scopeFilter` on `manualDrafts`; TOCTOU on `approvalStatus` lock in `updateOrderDraft`/`updateOrderDraftMeta` — `wood-industry.service.ts:20621-20630,20733-20749,20850-20859`.

### Low
- [ ] **`STBK-18`** Minor studio-agent issues: Telegram creates new session per message; malformed tool-call JSON silently becomes `{}`; missing `fetch` timeouts; `history.slice()` can split `toolCalls`/responses; unhandled FK on bad `context.draftId`; `parseOptionalDate` swallows invalid dates; unvalidated 500KB `signature`; inconsistent `usdToTomanRate` max (`10M` vs `100M`); appointment conflict check hour-only; follow-up draft updates outside tx; legacy `unitRows` drops per-unit `thicknessMm`.

---

## J. Design Studio UI/UX (`STUI-01` – `STUI-38`)

### Critical
- [ ] **`STUI-01`** Fake submit action in Smart Material Estimator: «تایید، رزرو پرتی و صدور دستور برش» fires green success toast with **zero API call** — `apps/web/src/components/wood/smart-material-estimator-dialog.tsx:1028-1040`.
- [ ] **`STUI-02`** Stale closure & bypassed price guard in `explodeParametricUnit` (`optimizeMutation.mutate()` reads old `parts` state) — `smart-material-estimator-dialog.tsx:352-355,366-379`.
- [ ] **`STUI-03`** Pressing `Escape` in `StudioNumberInput` **commits** (or clears!) edited value via stale `handleBlur` closure — `apps/web/src/components/wood/door-facade-studio/StudioNumberInput.tsx:316-330`.

### High
- [ ] **`STUI-04`** Silent grain (`WIDTHWISE` → `LENGTHWISE`) & edge-banding metadata loss (flattened to `"PVC"`) + dropped `designSnapshot` on measurement edit round-trip — `apps/web/src/app/admin/wood-industry/_components/order-stage-measurement-dialog.tsx:42-49,61-64,83-89`.
- [ ] **`STUI-05`** Ignored `cuttingQuery.isError` & submit enabled while loading (can wipe order's cutting list) — `order-stage-measurement-dialog.tsx:117-121,258-281,293-306`.
- [ ] **`STUI-06`** Missing `sideMarginMm` input in `VacuumMembraneWorkspace` (validated and cited in error text, omitted from `numericKeys`) — `apps/web/src/components/wood/test-blum/VacuumMembraneWorkspace.tsx:15-28,33,36-37,341`.
- [ ] **`STUI-07`** Failed remote autosave still marks draft clean inside `catch` in Studio Preview — `apps/web/src/app/admin/wood-industry/studio-preview/page.tsx:399-420,642-643,767`.
- [ ] **`STUI-08`** `StudioDocumentTabBar` always opens an empty `COFFEE_BAR` when selecting any other saved project or built-in sample — `StudioDocumentTabBar.tsx:375-392`.
- [ ] **`STUI-09`** Hardcoded `ریال` & Rial/Toman mismatch (`creditLimitTomans` paired with `unitLabel()`) — `modern-order-wizard.tsx:5102-5108,6414`, `smart-material-estimator-dialog.tsx:477,483` *(Cross-Ref: `UI-03`)*.
- [ ] **`STUI-10`** `enterRate()` fails on Persian digits & thousands commas (returns `0`) — `modern-order-wizard.tsx:1011-1018`.
- [ ] **`STUI-11`** `Cabinet3DExplodedViewer` hardcodes `"وضعیت: برش و CNC تاییدشده"`, hardcodes `part-7/8/9`, renders zero-thickness 2D planes — `cabinet-3d-exploded-viewer.tsx:348-351,372-401,523-526`.
- [ ] **`STUI-12`** Missing `onError` on `optimizeMutation` & unrendered query errors in Smart Material Estimator — `smart-material-estimator-dialog.tsx:366-379`.
- [ ] **`STUI-13`** Smart Material Estimator parametric bugs: negative cut lengths allowed, `unitUnitsCount` has no input UI, misleading label, missing back panels/drawer boxes, appends onto 2 dummy parts — `smart-material-estimator-dialog.tsx:87-110,126-183,253-288,352,614-650`.
- [ ] **`STUI-14`** Mixed units (`m`/`mm`/`cm`) & editing while on **`FACADE`** tab flips product type to **`DOOR`** — `TestBlumStep2Container.tsx:2613-2781`.
- [ ] **`STUI-15`** `QuickEntryGrid` `Ctrl+D` inserts below on row 0, but **overwrites** row `> 0` with no undo — `QuickEntryGrid.tsx:1238-1285`.
- [ ] **`STUI-16`** Switching `itemKind` silently wipes user-chosen material, thickness & PVC — `QuickEntryGrid.tsx:1047-1061`.
- [ ] **`STUI-17`** Switching template in `CabinetDoorStep2` silently wipes RAL/hardware/model specs & auto-saves in 450ms — `cabinet-door-step2.tsx:677-690`.
- [ ] **`STUI-18`** `SawOptimizerToolbar` `compareSheetSizes` omits `exclusionZones` — `SawOptimizerToolbar.tsx:230-245`.
- [ ] **`STUI-19`** `TabbedSheetsView` marks offcut permanently saved before API promise resolves — `TabbedSheetsView.tsx:142-149`.

### Medium
- [ ] **`STUI-20`** Non-existent CSS classes `dir-rtl` / `dir-ltr` — `order-stage-measurement-dialog.tsx:186`, `modern-order-wizard.tsx:4464,7447`, `smart-material-estimator-dialog.tsx:433`, `TabbedSheetsView.tsx:217,804`.
- [ ] **`STUI-21`** `StudioNumberInput` rejects pasted `"1,200"` & silently clamps out-of-range values on blur — `StudioNumberInput.tsx:12-17,279-280`.
- [ ] **`STUI-22`** Persian-digit bug in `QuickEntryGrid` badge counter (`Number(...)` instead of `parseGridNumber`) — `QuickEntryGrid.tsx:2093-2094`.
- [ ] **`STUI-23`** `type="number"`/`valueAsNumber` `NaN` flashes & missing `overflow-x-auto` — `VeneerPressWorkspace.tsx:64-78`, `VacuumMembraneWorkspace.tsx:213,300-311`, `smart-material-estimator-dialog.tsx:705-706`.
- [ ] **`STUI-24`** Mid-keystroke clamping & `0` fallback in `ShapeStudioWorkspace` — `ShapeStudioWorkspace.tsx:646,676,1013`.
- [ ] **`STUI-25`** Cramped 3-column grid at `1024px`–`1280px` in `ShapeStudioWorkspace` (`456px` canvas!) — `ShapeStudioWorkspace.tsx:507,717`.
- [ ] **`STUI-26`** `KardoAiStudioModal`: silent catches, missing `dark:hover:`, `thicknessMm` blindly from `sheets[0]?.parts[0]`, static SVG blueprint, ephemeral `cutPartsStatus` — `KardoAiStudioModal.tsx:82,107-111,176-184,380,407,434-481`.
- [ ] **`STUI-27`** Raw `type="number"` without `min="0"`/clamping in wizard pricing & hardcoded `"۲۸۰ × ۱۲۲"` sheet size — `modern-order-wizard.tsx:6119,6154-6446`, `smart-material-estimator-dialog.tsx:891`.
- [ ] **`STUI-28`** Raw English enums `(READY_DESIGN)`, `(COLLABORATOR_DIMENSIONS)` in `order-stage-measurement-dialog.tsx:222,240`.
- [ ] **`STUI-29`** Missing dirty-form confirmation / undo on close/delete/reset — `order-stage-measurement-dialog.tsx:185`, `StudioDocumentTabBar.tsx:274-285`, `QuickEntryGrid.tsx:1214-1223`, `cabinet-door-step2.tsx:1253`, `KardoAiStudioModal.tsx:212-228`.
- [ ] **`STUI-30`** `SawOptimizerToolbar`: lacks `faToEn`, cramped `w-16` inputs truncate 4-digit mm, tiny unlabeled `×`, cramped `sm:grid-cols-6`, clearing DXF writes `0` — `SawOptimizerToolbar.tsx:158-164,581,639-655,757-777`.
- [ ] **`STUI-31`** `Cabinet3DExplodedViewer` drag stuck on mouse leave & missing `touch-none` — `cabinet-3d-exploded-viewer.tsx:309-315`.
- [ ] **`STUI-32`** Fullscreen `DoorFacadeStudio` (`z-50`) collides with `FloatingStudioAgent` (`z-50`) — `DoorFacadeStudio.tsx:880`, `FloatingStudioAgent.tsx:590`.
- [ ] **`STUI-33`** Missing keyboard & touch resize on Inspector/Outliner handles — `DoorFacadeStudio.tsx:1825-1865`.
- [ ] **`STUI-34`** Inaccessible `<div onClick>` part cards in `TabbedSheetsView.tsx:774-787`.

### Low
- [ ] **`STUI-35`** Systemic micro-text (`<11px`, 1,000+ hits in `door-facade-studio/`) & `16–28px` tap targets across `DoorFacadeStudio`, `StudioDocumentTabBar`, `cabinet-door-step2`, `ral-color-section` (`sr-only` focus trap), `cabinet-3d-exploded-viewer`, `QuickEntryGrid` *(Cross-Ref: `UI-13`)*.
- [ ] **`STUI-36`** Hardcoded dark-only CAD palette in `door-facade-studio` (intentional CAD shell; note host-shell consistency).
- [ ] **`STUI-37`** Physical RTL classes in `VacuumMembraneWorkspace:272`, `TabbedSheetsView:733,765`, `KardoAiStudioModal:654`, `cabinet-3d-exploded-viewer:426,437` *(Cross-Ref: `UI-10`)*.
- [ ] **`STUI-38`** Smart Material Estimator: clickable disabled CTA when `!res` (`1013-1027`), delete button lacks `aria-label` (`826`).

---

## K. `test blum` 3D Designer, Export & Kardo Bridge (`TB3D-01` – `TB3D-23`)

### Critical
- [ ] **`TB3D-01`** `KardoBridgePanel.executeIssue()` generates fresh `requestId` per click, loops sequentially with no partial-failure tracking, sets `result` only after offcuts → **retry double-deducts sheets** — `test blum/src/components/KardoBridgePanel.jsx:218,238-254`.
- [ ] **`TB3D-02`** `exportNestingGcode.js` emits `G41` directly after ramp with no lead-in and only cancels `G40` on final pass — leaves cutter compensation active across rapid moves (controller alarm/gouge!) — `test blum/src/utils/exportNestingGcode.js:276-289,301,320-325`.

### High
- [ ] **`TB3D-03`** `kardoWizardBridge.js` allows any port on localhost/same hostname, falls back to `postMessage(..., '*')`, and `destroy()` never calls `clearInMemoryBridgeAuth()` — `test blum/src/utils/kardoWizardBridge.js:308-331,1666-1674,1764-1769`, `TopNavbar.jsx:111-118`, `App.jsx:517-524`.
- [ ] **`TB3D-04`** `kardoApi.js` always writes/clears `localStorage` even in embedded mode; `promoteDesignerOrderToKardo` bypasses `runtimeAuthProvider`; `getShopSettings()` swallows errors & defaults to `RIAL` (**10× price risk on TOMAN shops!**) — `test blum/src/io/kardoApi.js:100-102,189-200,238-250`, `kardoApiBridge.js:684`.
- [ ] **`TB3D-05`** `pricingEngine.js` uses `||` defaults overriding explicit `0%` waste/overhead/profit/install/advance; dumps unknown materials into `white_16`; fallback `SHEET_AREA = 2.977` (2440×1220) diverges from `3660×1830` — `test blum/src/utils/pricingEngine.js:233-238,267-273,330,384-408`.
- [ ] **`TB3D-06`** `exportDxf.js`: Y-flip mismatch between outer contour and cutouts/CNC/patterns; gable DXF ignores `topPriority`/`bottomPriority` (16–32mm drift) & hardcodes `grooveX=16, width=4` — `test blum/src/utils/exportDxf.js:86-167,214,233-235`.
- [ ] **`TB3D-07`** `exportNestingDxf.js`: Y-flip/rotation mismatch; negative-radius arch `ARC` when `r <= 0`; drills System 32 shelf holes into drawer sides via `.includes('دیواره')`; `sheet.trim || 10` overrides `0` — `test blum/src/utils/exportNestingDxf.js:164-174,211,344,362-430,445,499`.
- [ ] **`TB3D-08`** `NumericInput.jsx`: pressing `Escape` triggers `handleBlur` with stale `draft` and **commits** cancelled edit (same root cause as `STUI-03`!) — `test blum/src/components/NumericInput.jsx:87-101`.
- [ ] **`TB3D-09`** Three.js GPU/VRAM leaks (missing `.dispose()` on `ExtrudeGeometry`/`BufferGeometry`) + `Door3D` unmemoized `useDoorStore()` — `test blum/src/components/Door3D.jsx:50,108-238`, `FurnitureUnits3D.jsx:838-881`.

### Medium
- [ ] **`TB3D-10`** `cutlistCalculator.js`: drawer bottom fiber labeled 16/6mm hardcodes `16`; unclamped narrow-cab dims; `backPanelH` ignores `stretchers`; omits PVC waste/overhang; `totalArea` omits `back_panel` — `test blum/src/utils/cutlistCalculator.js:263,492-565,588-606`.
- [ ] **`TB3D-11`** `kardoMapper.js` collapses all Persian hardware labels to SKU `KAI-HW-`; skips items without `.parts`; `2440×1220` vs `3660×1830` mismatch; `kardoStock.js:104` expands `qty` objects into `localStorage` uncapped.
- [ ] **`TB3D-12`** `kardoApiBridge.js`: inconsistent `<= 0` filtering and rounding vs CNC snapshots; mutates saved API URL before request succeeds; regenerates `clientRequestId` per call — `kardoApiBridge.js:144,200-208,274,291,318-319,431,485,526`.
- [ ] **`TB3D-13`** `exportNestingGcode.js:219-229,440,448`: groove toolpath ignores `part.rotated` & `cnc.grooveOps`; always returns `true` dropping `Promise<boolean>` from `saveTextFile`.
- [ ] **`TB3D-14`** CSV exporters (`exportCsv.js`, `exportNestingCsv.js`): no formula-injection guard, `alert()`, null crashes, ignores array-format `edges`, rounds sub-mm, misses rotation swap.
- [ ] **`TB3D-15`** `Cabinet3D.jsx` unguarded `boxGeometry` dims, drawers slide backward when `drawerCount >= 7`, `hasPartition` ignores `topConstruction`; `Model3DViewer.jsx` lacks `webglcontextlost`/ErrorBoundary & propagates `NaN`.
- [ ] **`TB3D-16`** `KardoSheetStockPanel.jsx` calls async load inside `setWarehouseId` updater & mixes `id`/`rowId`; `KardoBridgePanel.jsx:93` caps stock at 200 with no over-issue warning.
- [ ] **`TB3D-17`** `OrderListPanel.jsx:152,192` deletes entire order list on 1 click with no confirm & global `hasSyncedToErp`; `useDoorStore.js:635-643` swallows `QuotaExceededError`.

### Low
- [ ] **`TB3D-18`** `DxfBlueprintViewer.jsx:129,167,179`: hardcoded pan scale, passive `onWheel` `preventDefault()`, unguarded `entities`.
- [ ] **`TB3D-19`** `CncSuggestionsPanel.jsx:23,32`: silently truncates at 400 parts / 8 clusters.
- [ ] **`TB3D-20`** `NestingExportModal.jsx:56,73,94-96`: unsynced `activeTab`, omits `shopCurrency` (always `TOMAN`), fake success toast when save cancelled.
- [ ] **`TB3D-21`** `OffcutInventoryPanel.jsx:46,82-84,268`: `totalM2` counts inactive offcuts, silent reject `<50mm`, duplicate `+`.
- [ ] **`TB3D-22`** `pricingEngine.js:485` string-vs-number `realProfitPercentage`; `numericInput.js:22-30` accepts `'12.3.4'`/`'50-'`; float drift on arrow step; non-unique `key={h.code}` in `KardoSyncModal.jsx:454`.
- [ ] **`TB3D-23`** `ClassicJoinery3D.jsx:169-176` missing left/right patina strips; `CurvedIsland3D.jsx:100-107` non-uniform slat spacing.

---

### Additional Verified Clean Checks (Design Round)
- `packages/wood-engine`: **279/279 tests pass** · `studio-agent-core`: **12/12 pass** · `kardo-studio-mcp`: **1/1 pass**.
- `cut-dimensions.ts` integer micrometer math, `shape-library.ts` / `shape-boolean-solver.ts` DXF bulge signs, `curve-arch.ts` `CHORD_SAGITTA`, `fillet-solver.ts` `effChamfer`, `sheet-dxf-exporter.ts`, `veneer-compat.ts`, `kardoApiBridge.js` edge-band mapping, `nestingPrintReport.js` HTML escaping, `KitchenPlan2D.jsx` cleanups, and `woodTexture.js` texture caching verified clean.
