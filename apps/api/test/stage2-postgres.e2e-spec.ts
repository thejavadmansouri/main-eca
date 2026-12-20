import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  compileStudioDraftToOrderPlan,
  duplicateStudioRow,
  initialWorkshopStandards,
  readOrderSnapshot,
  roundToCutPrecisionMm,
  type StudioDraft,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';

const API_ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(API_ROOT, '.env');
const STAGE2_DEFAULT_TEST_DB = 'warehouse_os_stage2_test';
const FORBIDDEN_DB_NAMES = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function readEnvDatabaseUrl(): string | null {
  if (!fs.existsSync(ENV_PATH)) return null;
  const raw = fs.readFileSync(ENV_PATH, 'utf8');
  const match = raw.match(/^DATABASE_URL\s*=\s*"?([^"\n\r]+)"?/m);
  return match ? match[1].trim() : null;
}

function resolveAndValidateIsolatedDatabaseUrl(): {
  testUrl: string;
  adminUrl: string;
  dbName: string;
} {
  const envUrlRaw = readEnvDatabaseUrl();
  const envUrl = envUrlRaw ? new URL(envUrlRaw) : null;

  let targetUrl: URL;
  if (process.env.DATABASE_URL_TEST && process.env.DATABASE_URL_TEST.trim()) {
    targetUrl = new URL(process.env.DATABASE_URL_TEST.trim());
  } else if (envUrl) {
    targetUrl = new URL(envUrl.toString());
    targetUrl.pathname = `/${STAGE2_DEFAULT_TEST_DB}`;
  } else {
    throw new Error(
      'ABORTING: Neither DATABASE_URL_TEST nor apps/api/.env DATABASE_URL is available.',
    );
  }

  const dbName = targetUrl.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  const targetSchema = targetUrl.searchParams.get('schema') || 'public';

  if (!dbName || FORBIDDEN_DB_NAMES.has(dbName.toLowerCase())) {
    throw new Error(
      `REFUSING TO RUN: target test DB "${dbName}" is forbidden (never touch warehouse_os or warehouse_os_qa).`,
    );
  }
  if (!/(stage2|test)/i.test(dbName)) {
    throw new Error(
      `REFUSING TO RUN: isolated test DB name "${dbName}" must contain "stage2" or "test".`,
    );
  }

  if (envUrl) {
    const envDbName = envUrl.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    const envSchema = envUrl.searchParams.get('schema') || 'public';
    if (
      targetUrl.toString() === envUrl.toString() ||
      (targetUrl.hostname === envUrl.hostname &&
        targetUrl.port === envUrl.port &&
        dbName === envDbName &&
        targetSchema === envSchema)
    ) {
      throw new Error(
        `REFUSING TO RUN: target test URL matches apps/api/.env DATABASE_URL (${dbName}?schema=${targetSchema}).`,
      );
    }
  }

  const adminUrl = new URL(targetUrl.toString());
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');

  return {
    testUrl: targetUrl.toString(),
    adminUrl: adminUrl.toString(),
    dbName,
  };
}

const ISOLATED_DB = resolveAndValidateIsolatedDatabaseUrl();
// Set isolated env BEFORE loading/instantiating PrismaService
process.env.DATABASE_URL = ISOLATED_DB.testUrl;
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
delete process.env.KAVENEGAR_API_KEY;

import { PrismaService } from '../src/prisma/prisma.service';
import { WoodIndustryService } from '../src/wood-industry/wood-industry.service';

jest.setTimeout(120_000);

function makeCalibratedStandards(
  overrides: Partial<WorkshopStandards> = {},
): WorkshopStandards {
  const base = initialWorkshopStandards();
  const verified = { status: 'WORKSHOP_VERIFIED' as const };
  return {
    ...base,
    sheetLimits: {
      sheet_5mm_2400: {
        widthMm: 2400,
        heightMm: 1220,
        thicknessMm: 5,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_5mm'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_3mm_2750: {
        widthMm: 2750,
        heightMm: 1220,
        thicknessMm: 3,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['fiber_3mm'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sheet_std_16mm: {
        widthMm: 2800,
        heightMm: 2070,
        thicknessMm: 16,
        bendable: true,
        bendDirection: 'BOTH',
        allowedGrain: 'ANY',
        materialIds: ['raw_mdf_16', 'sub_mdf_16', 'white_16', 'oak_18'],
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.sheetLimits,
    },
    cncBedLimits: {
      cnc_main: {
        widthMm: 3000,
        heightMm: 2100,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.cncBedLimits,
    },
    materialLimits: {
      fiber_5mm: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      fiber_3mm: {
        minRadiusMm: 120,
        thicknessToleranceMm: 0.2,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      raw_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      sub_mdf_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      white_16: {
        minRadiusMm: 150,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0,
        veneerMm: 0,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      oak_18: {
        minRadiusMm: 200,
        thicknessToleranceMm: 0.3,
        adhesiveMm: 0.5,
        veneerMm: 0.6,
        bendable: true,
        verificationStatus: 'WORKSHOP_VERIFIED',
      },
      ...overrides.materialLimits,
    },
    calibration: {
      standards: {
        cncBedLimits: verified,
        sheetLimits: verified,
        materialLimits: verified,
        slotClearanceMm: verified,
        kerfRemainingSkinMm: verified,
        adhesiveMm: verified,
        veneerMm: verified,
        minRadiusMm: verified,
        thicknessToleranceMm: verified,
        standardStudWidthMm: verified,
        minEdgeBearingMm: verified,
      },
    },
    ...overrides,
  };
}

function buildSixRowDraft(
  standards = makeCalibratedStandards(),
): StudioDraft {
  return {
    draftVersion: 2,
    workshopStandards: standards,
    projectDefaults: {
      materialId: 'raw_mdf_16',
      materialType: 'ام‌دی‌اف خام ۱۶ میل',
      substructureMaterialId: 'sub_mdf_16',
      substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
      thicknessMm: 16,
      bindingMode: 'STRICT_SLOT_BINDING',
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 2 },
    },
    rows: [
      {
        studioRowId: 'Row-001',
        rowOrder: 0,
        label: 'درب کابینت',
        quantity: 2,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DOOR',
          partName: 'درب کابینت',
          widthMm: 496.5,
          heightMm: 798.4,
          thicknessMm: 18,
          materialId: 'white_16',
          materialType: 'ام‌دی‌اف سفید ۱۶ میل',
          edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 1, W2: 1 } },
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          canvas: {
            faceId: 'door-face-1',
            margins: { top: 40, bottom: 40, left: 40, right: 40 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: false,
            split: 'VERTICAL',
            dividerMm: 10,
            zones: [
              {
                id: 'z-top',
                profile: 'FLUTED',
                depthMm: 3,
                size: { unit: 'MM', value: 220, lockMode: 'FIXED_MM' },
              },
              {
                id: 'z-bot',
                profile: 'FLAT',
                size: { unit: 'FLEX', weight: 1 },
              },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-002',
        rowOrder: 1,
        label: 'نمای کشو',
        quantity: 3,
        kind: 'FLAT_PANEL',
        spec: {
          productCategory: 'DRAWER',
          partName: 'نمای کشو',
          widthMm: 598,
          heightMm: 178,
          thicknessMm: 16,
          materialId: 'white_16',
          materialType: 'ام‌دی‌اف سفید ۱۶ میل',
          grainDirection: 'LENGTHWISE',
          edgeBandsMm: { state: 'VALUE', value: { L1: 1, L2: 1 } },
          pressOversizePerSideMm: { state: 'EXPLICIT_ZERO' },
          cncTrimOversizePerSideMm: { state: 'DISABLED' },
        },
      },
      {
        studioRowId: 'Row-003',
        rowOrder: 2,
        label: 'ستون هشت‌ضلعی',
        quantity: 1,
        kind: 'COLUMN',
        spec: {
          materialId: 'white_16',
          materialType: 'ام‌دی‌اف سفید ۱۶ میل',
          substructureMaterialId: 'sub_mdf_16',
          substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
          columnSpec: {
            kind: 'REGULAR',
            sideCount: 8,
            diameterMm: 600,
            diameterType: 'INSCRIBED',
            heightMm: 1800,
            thicknessMm: 16,
            hiddenFaces: ['face-4'],
          },
        },
      },
      {
        studioRowId: 'Row-004',
        rowOrder: 3,
        label: 'ستون ترکیبی ۱۳ قطعه‌ای',
        quantity: 2,
        kind: 'COLUMN',
        spec: {
          materialId: 'white_16',
          materialType: 'ام‌دی‌اف سفید ۱۶ میل',
          substructureMaterialId: 'sub_mdf_16',
          substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
          columnSpec: {
            kind: 'COMPOSITE_STRIPS',
            mode: 'CUSTOMER_CUTLIST',
            strips: [
              { id: 'front', widthMm: 900, heightMm: 750, quantity: 1, thicknessMm: 18 },
              { id: 'side', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18 },
              { id: 'inner', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 18, faceRole: 'HIDDEN_WALL' },
              { id: 'return', widthMm: 84, heightMm: 750, quantity: 4, thicknessMm: 18 },
            ],
          },
        },
      },
      {
        studioRowId: 'Row-005',
        rowOrder: 4,
        label: 'قوس مقعر ۵+۳',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          materialId: 'fiber_5mm',
          materialType: 'فیبر ۵ میل',
          substructureMaterialId: 'sub_mdf_16',
          substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
          layerMaterialIds: { 0: 'fiber_5mm', 1: 'fiber_3mm' },
          layerMaterialTypes: { 0: 'فیبر ۵ میل', 1: 'فیبر ۳ میل' },
          layerSheetIds: { 0: 'sheet_5mm_2400', 1: 'sheet_3mm_2750' },
          trimAllowanceStartMm: { state: 'VALUE', value: 10 },
          trimAllowanceEndMm: { state: 'VALUE', value: 10 },
          seamJointAllowancePerSideMm: { state: 'VALUE', value: 5 },
          curveArchSpec: {
            kind: 'CONCAVE_ARCH',
            heightMm: 900,
            studSpacingMm: 220,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 900,
              curveStartMm: 50,
              curveEndMm: 600,
              totalPanelLengthMm: 650,
              sweepDeg: 180,
              skin: { method: '5+3' },
            },
          },
        },
      },
      {
        studioRowId: 'Row-006',
        rowOrder: 5,
        label: 'قوس دولبه + لته‌بندی',
        quantity: 1,
        kind: 'CURVE_ARCH',
        spec: {
          materialId: 'fiber_5mm',
          materialType: 'فیبر ۵ میل',
          substructureMaterialId: 'sub_mdf_16',
          substructureMaterialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
          layerMaterialIds: { 0: 'fiber_5mm', 1: 'fiber_3mm' },
          layerMaterialTypes: { 0: 'فیبر ۵ میل', 1: 'فیبر ۳ میل' },
          layerSheetIds: { 0: 'sheet_5mm_2400', 1: 'sheet_3mm_2750' },
          arcOverrides: {
            1: {
              materialId: 'oak_18',
              materialType: 'بلوط ۱۸ میل',
              layerMaterialIds: { 0: 'oak_18' },
              layerMaterialTypes: { 0: 'بلوط ۱۸ میل' },
              layerSheetIds: { 0: 'sheet_std_16mm' },
            },
          },
          curveArchSpec: {
            kind: 'DOUBLE_EDGE',
            heightMm: 1000,
            studSpacingMm: 200,
            seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
            arc: {
              finishedRadiusMm: 420,
              curveStartMm: 0,
              curveEndMm: 600,
              sweepDeg: 90,
              skin: { method: '5+3' },
            },
            secondArc: {
              finishedRadiusMm: 360,
              curveStartMm: 0,
              curveEndMm: 520,
              sweepDeg: 90,
              skin: {
                method: 'SEGMENTED_FACETED',
                segmentCount: 5,
                segmentThicknessMm: 18,
                miterTrimAllowanceMm: 2,
                startEndBevelDeg: 4,
                endEndBevelDeg: 6,
                grainDirection: 'LENGTHWISE',
              },
            },
          },
        },
      },
    ],
  };
}

async function ensureIsolatedDatabaseAndMigrate() {
  const admin = new PrismaClient({
    datasources: { db: { url: ISOLATED_DB.adminUrl } },
  });
  try {
    const exists = await admin.$queryRawUnsafe<Array<{ '?column?': number }>>(
      `SELECT 1 FROM pg_database WHERE datname = '${ISOLATED_DB.dbName.replace(/'/g, "''")}'`,
    );
    if (!exists.length) {
      await admin.$executeRawUnsafe(
        `CREATE DATABASE "${ISOLATED_DB.dbName.replace(/"/g, '')}"`,
      );
    }
  } finally {
    await admin.$disconnect();
  }

  const prePushDb = new PrismaClient({
    datasources: { db: { url: ISOLATED_DB.testUrl } },
  });
  try {
    await prePushDb.$executeRawUnsafe(
      'DROP INDEX IF EXISTS "ProductionOrderRevision_productionOrderId_idempotencyKey_key";',
    );
  } finally {
    await prePushDb.$disconnect();
  }

  const prismaCli = require.resolve('prisma/build/index.js');
  execFileSync(
    process.execPath,
    [prismaCli, 'db', 'push', '--skip-generate', '--accept-data-loss'],
    {
      cwd: API_ROOT,
      stdio: 'pipe',
      env: {
        ...process.env,
        DATABASE_URL: ISOLATED_DB.testUrl,
      },
    },
  );

  // Apply workshop_piece_code_seq (20261129090000_short_workshop_codes) + exact Stage 2.0 migration SQL
  const stage2MigrationSql = fs.readFileSync(
    path.join(
      API_ROOT,
      'prisma',
      'migrations',
      '20261213000000_stage2_revisions_idempotency',
      'migration.sql',
    ),
    'utf8',
  );
  const testDb = new PrismaClient({
    datasources: { db: { url: ISOLATED_DB.testUrl } },
  });
  try {
    await testDb.$executeRawUnsafe(
      'CREATE SEQUENCE IF NOT EXISTS workshop_piece_code_seq;',
    );
    await testDb.$executeRawUnsafe(
      'DROP INDEX IF EXISTS "ProductionOrderRevision_productionOrderId_idempotencyKey_key";',
    );
    const statements = stage2MigrationSql
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join('\n')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await testDb.$executeRawUnsafe(stmt);
    }
  } finally {
    await testDb.$disconnect();
  }
}

async function truncatePublicTables(prisma: PrismaService) {
  const tables = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (!tables.length) return;
  const quoted = tables.map((t) => `"${t.tablename}"`).join(', ');
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`);
}

describe('Stage 2.0 Real Isolated PostgreSQL Integration & Parity (S1–S8, D1–D11)', () => {
  let prisma: PrismaService;
  let service: WoodIndustryService;
  let orderCounter = 1;

  beforeAll(async () => {
    await ensureIsolatedDatabaseAndMigrate();
    prisma = new PrismaService();
    await prisma.$connect();

    const [{ current_database }] = await prisma.$queryRawUnsafe<
      Array<{ current_database: string }>
    >('SELECT current_database()');
    if (current_database !== ISOLATED_DB.dbName) {
      throw new Error(
        `REFUSING: connected to "${current_database}" instead of "${ISOLATED_DB.dbName}"`,
      );
    }

    await truncatePublicTables(prisma);

    const eventsStub: any = { broadcast: jest.fn() };
    const postingStub: any = {};
    const inventoryOpStub: any = {};
    service = new WoodIndustryService(prisma, postingStub, eventsStub, inventoryOpStub);
  });

  afterAll(async () => {
    if (prisma) {
      await truncatePublicTables(prisma);
      await prisma.$disconnect();
    }
  });

  async function seedProductionOrder(codeOverride?: string) {
    const idx = orderCounter++;
    const tag = `S2PG-${idx}-${Date.now().toString(36)}`;
    const code = codeOverride ?? `69S${String(200 + idx).padStart(3, '0')}`;

    const warehouse = await prisma.warehouse.create({
      data: { code: `WH-${tag}`, name: `Stage2 Test Warehouse ${idx}` },
    });
    const product = await prisma.product.create({
      data: { sku: `SKU-${tag}`, name: `Stage2 Product ${idx}` },
    });
    const bom = await prisma.billOfMaterials.create({
      data: { code: `BOM-${tag}`, name: `Stage2 BOM ${idx}`, productId: product.id },
    });
    const order = await prisma.productionOrder.create({
      data: {
        code,
        bomId: bom.id,
        productId: product.id,
        warehouseId: warehouse.id,
        targetQuantity: 1,
        status: 'DRAFT',
        intakeStage: 'CONFIRMED',
      },
    });
    return { warehouse, product, bom, order };
  }

  it('persists full 6-row combined order atomically with 1-to-1 parity across CanonicalOrderPlan, PostgreSQL CuttingListItems/barcodes, ProductionOrderRevision/Snapshot v3, and Nesting-eligible pieces', async () => {
    const { order } = await seedProductionOrder();
    const draft = buildSixRowDraft();
    const inMemoryPlan = compileStudioDraftToOrderPlan(draft, { orderId: order.id });
    expect(inMemoryPlan.dfm.status).toBe('OK');

    const res: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: draft as any, idempotencyKey: 'six-row-init', expectedRevision: 0 },
      { userId: 'mgr-pg-1', role: 'MANAGER' },
    );
    expect(res.revisionNumber).toBe(1);

    // Inspect real PostgreSQL persisted state
    const dbOrder = await prisma.productionOrder.findUniqueOrThrow({ where: { id: order.id } });
    const dbItems = await prisma.cuttingListItem.findMany({
      where: { productionOrderId: order.id },
      orderBy: { barcode: 'asc' },
    });
    const dbBindings = await prisma.assemblyPieceBinding.findMany({
      where: { productionOrderId: order.id },
    });
    const dbRevisions = await (prisma as any).productionOrderRevision.findMany({
      where: { productionOrderId: order.id },
      orderBy: { revisionNumber: 'asc' },
    });

    expect(dbOrder.currentRevisionNumber).toBe(1);
    expect(dbOrder.activeRevisionId).toBe(dbRevisions[0].id);
    expect(dbRevisions).toHaveLength(1);
    expect(dbItems).toHaveLength(inMemoryPlan.bomItems.length);
    expect(dbBindings).toHaveLength(inMemoryPlan.assemblyBindings.length);

    // Total allocated piece barcodes match logicalPieces count
    const totalLogicalPieces = inMemoryPlan.logicalPieces.length;
    expect(dbOrder.lastPieceNumber).toBe(totalLogicalPieces);
    const allPieceBarcodes = dbItems.flatMap((it) => it.pieceBarcodes);
    expect(allPieceBarcodes).toHaveLength(totalLogicalPieces);
    expect(new Set(allPieceBarcodes).size).toBe(totalLogicalPieces);

    // 1-to-1 parity per partIdKey between CanonicalOrderPlan, DB CuttingListItem, and Snapshot v3
    const snapRead = readOrderSnapshot(dbRevisions[0].engineSnapshot);
    expect(snapRead.kind).toBe('APPROVED');
    if (snapRead.kind === 'APPROVED') {
      const snapV3 = snapRead.snapshot;
      expect(snapRead.schemaVersion).toBe(3);
      expect(snapV3.schemaVersion).toBe(3);
      expect(snapV3.approvedPartsSnapshot).toHaveLength(inMemoryPlan.bomItems.length);
      expect(snapV3.approvedPartsSnapshot.every((p) => Boolean(p.route?.stations.length))).toBe(true);

      const dbByPartId = new Map(dbItems.map((it) => [it.partIdKey!, it]));
      for (const bom of inMemoryPlan.bomItems) {
        const cli = dbByPartId.get(bom.partId);
        expect(cli).toBeDefined();
        expect(cli!.studioRowId).toBe(bom.studioRowId);
        expect(cli!.widthMm).toBe(bom.cutDims.widthMm);
        expect(cli!.lengthMm).toBe(bom.cutDims.heightMm);
        expect(cli!.quantity).toBe(bom.quantity);
        expect(cli!.partKind).toBe(bom.partKind);
        expect(cli!.materialRole).toBe(bom.materialRole);
        expect(cli!.sheetNestable).toBe(bom.sheetNestable);
        expect(cli!.materialCostExempt).toBe(bom.materialCostExempt);
      }

      // SUB_ASSEMBLY exists in DB & Snapshot v3, and is strictly excluded from Nesting-eligible pieces
      const dbSubs = dbItems.filter((i) => i.partKind === 'SUB_ASSEMBLY');
      const snapSubs = snapV3.approvedPartsSnapshot.filter((p) => p.kind === 'SUB_ASSEMBLY');
      expect(dbSubs.map((s) => s.studioRowId).sort()).toEqual([
        'Row-003',
        'Row-004',
        'Row-005',
        'Row-006',
      ]);
      expect(snapSubs).toHaveLength(4);
      expect(dbSubs.every((s) => s.sheetNestable === false && s.materialCostExempt === true)).toBe(true);

      const dbNestable = dbItems.filter(
        (i) => i.partKind !== 'SUB_ASSEMBLY' && i.sheetNestable && !i.materialCostExempt,
      );
      expect(dbNestable).toHaveLength(inMemoryPlan.nestingParts.length);
      expect(
        dbNestable.reduce((s, i) => s + i.quantity, 0),
      ).toBe(inMemoryPlan.nestingParts.reduce((s, p) => s + p.quantity, 0));

      // DOUBLE_EDGE Row-006 Arc 1 SEGMENTED_FACETED staves persisted with staveMeta & SAW/CNC/MITER/ASSM
      const arc1Staves = dbItems.filter((i) => String(i.partIdKey).includes('arc1-stave-'));
      expect(arc1Staves).toHaveLength(5);
      expect((arc1Staves[0]!.designSnapshot as any).staveMeta).toMatchObject({
        staveIndex: 0,
        leftBevelDeg: 4,
        rightBevelDeg: 9,
      });
      expect((arc1Staves[0]!.pieceStatuses as any)[0].customWorkflowSteps).toEqual([
        'SAW',
        'CNC',
        'MITER',
        'ASSM',
      ]);
      const row6Curve = snapV3.manufacturingSnapshot.curveDevelopments.find(
        (cd) => cd.partId === `${order.id}/Row-006/subassembly`,
      );
      expect(row6Curve?.arcs).toHaveLength(2);
    }
  });

  it('enforces real PostgreSQL concurrency: parallel identical idempotencyKey executes once; mismatched payloadHash & stale expectedRevision throw 409 Conflict', async () => {
    const { order } = await seedProductionOrder();
    const standards = makeCalibratedStandards();
    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: { materialId: 'white_16', thicknessMm: 16 },
      rows: [
        {
          studioRowId: 'Row-Conc-1',
          quantity: 2,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700 },
        },
      ],
    };

    // Concurrent identical requests with same idempotencyKey
    const [rA, rB, rC]: any[] = await Promise.all([
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: draft as any, idempotencyKey: 'pg-conc-1', expectedRevision: 0 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: draft as any, idempotencyKey: 'pg-conc-1', expectedRevision: 0 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: draft as any, idempotencyKey: 'pg-conc-1', expectedRevision: 0 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
    ]);

    expect(rA.revisionNumber).toBe(1);
    expect(rB.revisionNumber).toBe(1);
    expect(rC.revisionNumber).toBe(1);
    expect(rB.items.map((i: any) => i.barcode)).toEqual(rA.items.map((i: any) => i.barcode));
    expect(rC.items.map((i: any) => i.pieceBarcodes)).toEqual(
      rA.items.map((i: any) => i.pieceBarcodes),
    );

    const revCount = await (prisma as any).productionOrderRevision.count({
      where: { productionOrderId: order.id },
    });
    expect(revCount).toBe(1);

    // Same idempotencyKey with different payloadHash -> 409 Conflict
    const mutatedDraft: StudioDraft = {
      ...draft,
      rows: [{ ...draft.rows[0]!, quantity: 4 }],
    };
    await expect(
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: mutatedDraft as any, idempotencyKey: 'pg-conc-1', expectedRevision: 1 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Concurrent conflicting edits against expectedRevision = 1 -> 1 succeeds, 1 throws 409 Conflict
    const editA: StudioDraft = {
      ...draft,
      rows: [{ ...draft.rows[0]!, spec: { productCategory: 'DOOR', widthMm: 520, heightMm: 700 } }],
    };
    const editB: StudioDraft = {
      ...draft,
      rows: [{ ...draft.rows[0]!, spec: { productCategory: 'DOOR', widthMm: 540, heightMm: 700 } }],
    };
    const settled = await Promise.allSettled([
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: editA as any, idempotencyKey: 'pg-race-a', expectedRevision: 1 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: editB as any, idempotencyKey: 'pg-race-b', expectedRevision: 1 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
    ]);
    const fulfilled = settled.filter((s) => s.status === 'fulfilled');
    const rejected = settled.filter((s) => s.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toBeInstanceOf(ConflictException);

    const dbOrder = await prisma.productionOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(dbOrder.currentRevisionNumber).toBe(2);
  });

  it('rolls back atomically in PostgreSQL when row 6 is BLOCKED (SEAM_PLACEMENT_INFEASIBLE or non-positive cut dim) with zero leaked items/revisions/barcodes', async () => {
    const { order: ordSeam } = await seedProductionOrder();
    const baseDraft = buildSixRowDraft();
    // Make Row-005/Row-006 seam placement infeasible by shrinking sheet_5mm_2400 to 100mm (< minStagger/stud span)
    const infeasibleStandards = makeCalibratedStandards({
      sheetLimits: {
        ...makeCalibratedStandards().sheetLimits,
        sheet_5mm_2400: {
          widthMm: 100,
          heightMm: 1220,
          thicknessMm: 5,
          bendable: true,
          bendDirection: 'BOTH',
          allowedGrain: 'ANY',
          materialIds: ['fiber_5mm'],
          verificationStatus: 'WORKSHOP_VERIFIED',
        },
      },
    });
    const blockedSeamDraft: StudioDraft = {
      ...baseDraft,
      workshopStandards: infeasibleStandards,
    };

    await expect(
      service.compileAndSyncStudioOrder(
        ordSeam.id,
        { studioDraft: blockedSeamDraft as any, expectedRevision: 0 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(await prisma.cuttingListItem.count({ where: { productionOrderId: ordSeam.id } })).toBe(0);
    expect(await prisma.assemblyPieceBinding.count({ where: { productionOrderId: ordSeam.id } })).toBe(0);
    expect(await (prisma as any).productionOrderRevision.count({ where: { productionOrderId: ordSeam.id } })).toBe(0);
    const dbSeamOrder = await prisma.productionOrder.findUniqueOrThrow({ where: { id: ordSeam.id } });
    expect(dbSeamOrder.lastPieceNumber).toBe(0);
    expect(dbSeamOrder.currentRevisionNumber).toBe(0);

    // Non-positive cut dim on 6th row -> BLOCKED atomic rollback
    const { order: ordNeg } = await seedProductionOrder();
    const blockedNegDraft: StudioDraft = {
      ...baseDraft,
      rows: [
        ...baseDraft.rows.slice(0, 5),
        {
          studioRowId: 'Row-006-BAD',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: -15, heightMm: 700 },
        },
      ],
    };

    await expect(
      service.compileAndSyncStudioOrder(
        ordNeg.id,
        { studioDraft: blockedNegDraft as any, expectedRevision: 0 },
        { userId: 'u-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(await prisma.cuttingListItem.count({ where: { productionOrderId: ordNeg.id } })).toBe(0);
    expect(await (prisma as any).productionOrderRevision.count({ where: { productionOrderId: ordNeg.id } })).toBe(0);
    const dbNegOrder = await prisma.productionOrder.findUniqueOrThrow({ where: { id: ordNeg.id } });
    expect(dbNegOrder.lastPieceNumber).toBe(0);
  });

  it('enforces WARNING acknowledgment policy, RBAC, and authorizeProductionRelease guards against PostgreSQL', async () => {
    const { order } = await seedProductionOrder();
    const warnDraft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: initialWorkshopStandards(), // DEFAULT -> WARNING
      projectDefaults: { materialId: 'raw_mdf_16', thicknessMm: 16 },
      rows: [
        {
          studioRowId: 'Row-Warn-1',
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700 },
        },
      ],
    };

    await expect(
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: warnDraft as any, expectedRevision: 0, allowExperimentalMaterials: true },
        { userId: 'mgr-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.compileAndSyncStudioOrder(
        order.id,
        {
          studioDraft: warnDraft as any,
          expectedRevision: 0,
          acknowledgeDfmWarnings: true,
          allowExperimentalMaterials: true,
        },
        { userId: 'staff-1', role: 'STAFF' },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const acked: any = await service.compileAndSyncStudioOrder(
      order.id,
      {
        studioDraft: warnDraft as any,
        expectedRevision: 0,
        acknowledgeDfmWarnings: true,
        warningAcknowledgmentNote: 'Workshop calibration verified verbally',
        allowExperimentalMaterials: true,
      },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    expect(acked.revisionNumber).toBe(1);

    const rev = await (prisma as any).productionOrderRevision.findUniqueOrThrow({
      where: {
        productionOrderId_revisionNumber: { productionOrderId: order.id, revisionNumber: 1 },
      },
    });
    expect(rev.dfmStatus).toBe('WARNING');
    expect(rev.warningAcknowledged).toBe(true);
    expect(rev.warningAcknowledgedBy).toBe('mgr-1');
    expect(rev.warningAcknowledgmentNote).toBe('Workshop calibration verified verbally');
    expect(rev.acknowledgedWarningCodes.length).toBeGreaterThan(0);

    // authorizeProductionRelease rejects unacknowledged WARNING orders
    await expect(
      service.authorizeProductionRelease(
        order.id,
        { authorizedBy: 'mgr-1' },
        { userId: 'mgr-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserves immutable ProductionOrderRevision history (1 -> 2 -> 3) and appends new revision on updateOffcutMeasurement', async () => {
    const { order } = await seedProductionOrder();
    const standards = makeCalibratedStandards();

    const offcut = await prisma.woodOffcut.create({
      data: {
        barcode: `OFC-S2-${Date.now().toString(36)}`,
        materialType: 'زیرساخت ام‌دی‌اف ۱۶ میل',
        lengthMm: 2000,
        widthMm: 1000,
        thicknessMm: 16,
        nominalThicknessMm: 16,
        measuredThicknessMm: 16,
        measurementStatus: 'CALIPER_VERIFIED',
        areaSqM: 2,
        status: 'RESERVED',
        reservedForOrderId: order.id,
      },
    });

    const draftRev1: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: {
        materialId: 'white_16',
        substructureMaterialId: 'sub_mdf_16',
      },
      rows: [
        {
          studioRowId: 'Row-Col',
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            columnSpec: {
              kind: 'REGULAR',
              sideCount: 6,
              diameterMm: 500,
              diameterType: 'INSCRIBED',
              heightMm: 1000,
              thicknessMm: 16,
            },
            slotCouplings: [
              {
                jointId: 'joint-pg-1',
                allocatedMaterialId: 'sub_mdf_16',
                allocatedOffcutId: offcut.id,
                slotClearanceMm: 0.5,
                thickness: {
                  measurementStatus: 'CALIPER_VERIFIED',
                  nominalThicknessMm: 16,
                  measuredThicknessMm: 16,
                },
              },
            ],
          },
        },
      ],
    };

    const r1: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: draftRev1 as any, expectedRevision: 0, acknowledgeDfmWarnings: true },
      { userId: 'admin-1', role: 'ADMIN' },
    );
    expect(r1.revisionNumber).toBe(1);

    const draftRev2: StudioDraft = {
      ...draftRev1,
      rows: [
        {
          ...draftRev1.rows[0]!,
          spec: {
            ...draftRev1.rows[0]!.spec,
            columnSpec: {
              kind: 'REGULAR',
              sideCount: 6,
              diameterMm: 540,
              diameterType: 'INSCRIBED',
              heightMm: 1000,
              thicknessMm: 16,
            },
          },
        },
      ],
    };
    const r2: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: draftRev2 as any, expectedRevision: 1, acknowledgeDfmWarnings: true },
      { userId: 'admin-1', role: 'ADMIN' },
    );
    expect(r2.revisionNumber).toBe(2);

    const beforeRevs = await (prisma as any).productionOrderRevision.findMany({
      where: { productionOrderId: order.id },
      orderBy: { revisionNumber: 'asc' },
    });
    const rev1SnapBefore = JSON.stringify(beforeRevs[0].engineSnapshot);
    const rev2SnapBefore = JSON.stringify(beforeRevs[1].engineSnapshot);

    const meas = await service.updateOffcutMeasurement(
      offcut.id,
      { measurementStatus: 'CALIPER_VERIFIED', measuredThicknessMm: 17.2 },
      { userId: 'tech-1', username: 'tech1' },
    );
    expect(meas.revalidation.invalidatedJointIds).toContain('joint-pg-1');

    const hist = await service.listOrderRevisions(order.id);
    expect(hist.currentRevisionNumber).toBe(3);
    expect(hist.revisions).toHaveLength(3);
    expect(hist.revisions.map((r: any) => r.revisionNumber)).toEqual([1, 2, 3]);
    expect(hist.revisions[2].reason).toBe('OFFCUT_REVALIDATION');
    expect(hist.revisions[2].previousRevisionId).toBe(hist.revisions[1].id);
    expect(hist.activeRevisionId).toBe(hist.revisions[2].id);

    // Revisions 1 & 2 immutable snapshots in PostgreSQL were NEVER mutated
    expect(JSON.stringify(hist.revisions[0].engineSnapshot)).toBe(rev1SnapBefore);
    expect(JSON.stringify(hist.revisions[1].engineSnapshot)).toBe(rev2SnapBefore);
    expect(
      (hist.revisions[2].engineSnapshot as any).manufacturingSnapshot.slotCouplings[0].state,
    ).toBe('REVALIDATION_REQUIRED');
  });

  it('supports reorder, duplicate, single-row edit, delete cascade, ROW_IN_PRODUCTION 409 guard, and 0.1mm precision (959.76->959.8) in PostgreSQL', async () => {
    const { order } = await seedProductionOrder();
    const standards = makeCalibratedStandards();

    const draft: StudioDraft = {
      draftVersion: 2,
      workshopStandards: standards,
      projectDefaults: { materialId: 'white_16', thicknessMm: 16 },
      rows: [
        {
          studioRowId: 'Row-Keep',
          rowOrder: 0,
          quantity: 1,
          kind: 'FLAT_PANEL',
          spec: { productCategory: 'DOOR', widthMm: 500, heightMm: 700 },
        },
        {
          studioRowId: 'Row-Mutate',
          rowOrder: 1,
          quantity: 1,
          kind: 'COLUMN',
          spec: {
            columnSpec: {
              kind: 'REGULAR',
              sideCount: 4,
              diameterMm: 400,
              diameterType: 'INSCRIBED',
              heightMm: 1000,
              thicknessMm: 16,
            },
          },
        },
      ],
    };

    const r1: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: draft as any, expectedRevision: 0 },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    const keep1 = r1.items.find((i: any) => i.studioRowId === 'Row-Keep');

    // Reorder -> preserves studioRowId, partIdKey, id, barcode, pieceBarcodes
    const reordered: StudioDraft = {
      ...draft,
      rows: [
        { ...draft.rows[1]!, rowOrder: 0 },
        { ...draft.rows[0]!, rowOrder: 1 },
      ],
    };
    const r2: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: reordered as any, expectedRevision: 1 },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    expect(r2.createdItemsCount).toBe(0);
    const keep2 = r2.items.find((i: any) => i.studioRowId === 'Row-Keep');
    expect(keep2.id).toBe(keep1.id);
    expect(keep2.barcode).toBe(keep1.barcode);
    expect(keep2.pieceBarcodes).toEqual(keep1.pieceBarcodes);

    // Duplicate Row-Keep -> creates fresh independent studioRowId & barcode
    const duped = duplicateStudioRow(reordered, 'Row-Keep', 'Row-Keep-Copy');
    const r3: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: duped as any, expectedRevision: 2 },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    const keepCopy = r3.items.find((i: any) => i.studioRowId === 'Row-Keep-Copy');
    expect(keepCopy).toBeDefined();
    expect(keepCopy.id).not.toBe(keep1.id);
    expect(keepCopy.barcode).not.toBe(keep1.barcode);

    // Edit ONLY Row-Keep-Copy -> Row-Keep and Row-Mutate stay intact
    const edited: StudioDraft = {
      ...duped,
      rows: duped.rows.map((r) =>
        r.studioRowId === 'Row-Keep-Copy'
          ? { ...r, spec: { ...r.spec, widthMm: 550 } }
          : r,
      ),
    };
    const r4: any = await service.compileAndSyncStudioOrder(
      order.id,
      { studioDraft: edited as any, expectedRevision: 3 },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    const keep4 = r4.items.find((i: any) => i.studioRowId === 'Row-Keep');
    const copy4 = r4.items.find((i: any) => i.studioRowId === 'Row-Keep-Copy');
    expect(keep4.id).toBe(keep1.id);
    expect(copy4.widthMm).toBe(570); // 550 + 2 * pressOversizePerSideMm (10)

    // Delete Row-Mutate -> cascades CuttingListItem & AssemblyPieceBinding deletion cleanly
    const mutateBindingsBefore = await prisma.assemblyPieceBinding.count({
      where: { productionOrderId: order.id },
    });
    expect(mutateBindingsBefore).toBeGreaterThan(0);

    const delRes: any = await service.deleteStudioRow(
      order.id,
      'Row-Mutate',
      { expectedRevision: 4 },
      { userId: 'mgr-1', role: 'MANAGER' },
    );
    expect(delRes.revisionNumber).toBe(5);
    expect(
      await prisma.cuttingListItem.count({
        where: { productionOrderId: order.id, studioRowId: 'Row-Mutate' },
      }),
    ).toBe(0);
    expect(
      await prisma.assemblyPieceBinding.count({ where: { productionOrderId: order.id } }),
    ).toBe(0);

    // ROW_IN_PRODUCTION 409 Conflict when Row-Keep has started production
    await prisma.cuttingListItem.update({
      where: { id: keep1.id },
      data: { status: 'CUT', completedStations: ['SAW'] },
    });
    await expect(
      service.deleteStudioRow(
        order.id,
        'Row-Keep',
        { expectedRevision: 5 },
        { userId: 'mgr-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Editing Row-Keep while in production also throws 409 Conflict
    const editInProd: StudioDraft = {
      ...edited,
      rows: edited.rows
        .filter((r) => r.studioRowId !== 'Row-Mutate')
        .map((r) =>
          r.studioRowId === 'Row-Keep'
            ? { ...r, spec: { ...r.spec, widthMm: 610 } }
            : r,
        ),
    };
    await expect(
      service.compileAndSyncStudioOrder(
        order.id,
        { studioDraft: editInProd as any, expectedRevision: 5 },
        { userId: 'mgr-1', role: 'MANAGER' },
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    // Verify 0.1mm precision (959.76 -> 959.8) persisted via expandPhase1Spec
    const { order: ordPrec } = await seedProductionOrder();
    const precRes: any = await service.expandPhase1Spec(ordPrec.id, {
      studioRowId: 'Row-Prec',
      materialId: 'fiber_5mm',
      layerMaterialIds: { '0': 'fiber_5mm', '1': 'fiber_3mm' },
      workshopStandards: standards as any,
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 800,
        studSpacingMm: 220,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: 300,
          curveStartMm: 0,
          curveEndMm: 500,
          sweepDeg: 180,
          skin: { method: '5+3' },
        },
      },
    });
    const l1Db = await prisma.cuttingListItem.findFirstOrThrow({
      where: { productionOrderId: ordPrec.id, partIdKey: { contains: 'layer-1' } },
    });
    expect(precRes.createdItems.length).toBeGreaterThan(0);
    expect(l1Db.widthMm).toBe(roundToCutPrecisionMm(959.76));
    expect(l1Db.widthMm).toBe(959.8);
  });
});
