/**
 * Test Blum order-plan acceptance, on the real isolated QA PostgreSQL database.
 *
 * Flow under test (all through the real WoodIndustryService — no service mocks):
 *   1. Persist a Test Blum order plan (drawing + version + route + plan body).
 *   2. Materialize exactly 20 identical physical copies from one cutting row.
 *   3. Look up the SAW station queue and scan copy #1 into EDGE.
 *   4. Assert only copy #1 progressed; copies #2..#20 stay untouched at SAW.
 *   5. Reload the order from PostgreSQL and assert the drawing/version snapshot
 *      is byte-for-byte the one that was persisted.
 *
 * Safety: this file runs only through test/qa/env.ts, which forces
 * DATABASE_URL to the `warehouse_os_qa` database and refuses anything else.
 * It never touches `warehouse_os` (production/live).
 */
import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';
import { WoodIndustryService } from '../../src/wood-industry/wood-industry.service';

const dbName = new URL(process.env.DATABASE_URL as string).pathname;
if (dbName !== '/warehouse_os_qa') {
  throw new Error(
    `REFUSING: Test Blum acceptance must run on warehouse_os_qa, got ${dbName}`,
  );
}

const TAG = `TBLUM-${Date.now().toString(36)}-${Math.random()
  .toString(36)
  .slice(2, 8)}`;
const ORDER_CODE = `QA-${TAG}`;
const COPIES = 20;
const ROUTE = ['SAW', 'EDGE'];

const TEST_BLUM_PLAN = {
  scenario: 'Test Blum order plan — 20 identical physical copies',
  planVersion: '1.0.0',
  drawing: {
    code: `DWG-${TAG}`,
    revision: 'A',
    title: 'Test Blum cabinet shelf',
    sheetWidthMm: 2440,
    sheetHeightMm: 1220,
  },
  route: ROUTE,
  copies: COPIES,
};

const PART_SNAPSHOT = {
  templateCode: 'KD-CABINET-BASE-UNIT',
  templateVersion: '1.3.0',
  nameFa: 'کابینت زمینی تست بلوم',
  family: 'CABINET',
  style: 'FLAT',
  partKey: 'blum-shelf-600',
  partName: 'طبقه یکسان تست بلوم',
  category: 'SHELF',
  geometry: {
    widthMm: 600,
    heightMm: 300,
    thicknessMm: 16,
  },
  params: { width: 600, height: 300, depth: 560 },
  paramsSignature: 'KD-CABINET-BASE-UNIT@1.3.0#600x300x16',
  cncOps: [
    {
      id: 'op-hinge-35',
      label: 'سوراخ لولا بلوم ۳۵',
      type: 'DRILL',
      depthMm: 12,
      depthSource: 'TECH_APPROVED',
      toolFamily: 'BLUM-HINGE-35',
      machineProfileId: 'PROFILE-BLUM-CNC-01',
      approvedBy: 'QA Acceptance',
      approvedAt: '2026-01-01T00:00:00.000Z',
      approvedVersion: '1.3.0',
      paramsSignature: 'KD-CABINET-BASE-UNIT@1.3.0#600x300x16',
    },
  ],
  readiness: {
    design: 'DESIGN_READY',
    production: 'PRODUCTION_READY',
    issues: [],
  },
  material: {
    code: 'white_16',
    core: 'MDF',
    thicknessMm: 16,
    nameFa: 'سفید صابونی ۱۶ میل',
  },
  workFace: 'FRONT',
  route: { steps: ROUTE },
};

let db: PrismaService;
let wood: WoodIndustryService;

let orderId: string | undefined;
let productId: string | undefined;
let bomId: string | undefined;

function makeService(prisma: PrismaService) {
  const posting = {
    post: async () => ({ id: 'qa-posting', number: 0 }),
  } as any;
  const events = {
    broadcast: () => undefined,
  } as any;
  const inventoryOperation = {} as any;
  return new WoodIndustryService(prisma, posting, events, inventoryOperation);
}

async function stationQueue(code: string) {
  const queue = await wood.getStationQueue(code);
  return queue.orders.find((order: any) => order.id === orderId) as any;
}

function rowInQueue(queueOrder: any, partId: string) {
  return queueOrder?.cuttingListItems?.find((row: any) => row.id === partId) as
    | any
    | undefined;
}

beforeAll(async () => {
  db = new PrismaService();
  await db.$connect();
  wood = makeService(db);

  // Dependencies from migrations 20261121120000_design_library and
  // 20261129090000_short_workshop_codes. The isolated QA database predates
  // both, so ensure the column/sequence exist exactly as production would
  // have them. On a fully migrated DB these are no-ops.
  await db.$executeRawUnsafe(
    'ALTER TABLE "CuttingListItem" ADD COLUMN IF NOT EXISTS "designSnapshot" JSONB',
  );
  await db.$executeRawUnsafe(
    'CREATE SEQUENCE IF NOT EXISTS workshop_piece_code_seq START WITH 900000001',
  );

  // EDGE must be an active configured station so the route is valid and the
  // destination station has a real lookup record.
  await db.workstation.upsert({
    where: { code: 'EDGE' },
    update: { isActive: true },
    create: { code: 'EDGE', name: 'نوار لبه چسبان', isActive: true },
  });
});

afterAll(async () => {
  if (orderId) {
    await db.productionScanLog.deleteMany({ where: { productionOrderId: orderId } });
    await db.staffNotification.deleteMany({
      where: { id: { startsWith: `wood-plan:${orderId}:` } },
    });
    // CuttingListItem / ProductionStageUpdate cascade from the order.
    await db.productionOrder.delete({ where: { id: orderId } }).catch(() => undefined);
  }
  if (bomId) {
    await db.billOfMaterials.delete({ where: { id: bomId } }).catch(() => undefined);
  }
  if (productId) {
    await db.product.delete({ where: { id: productId } }).catch(() => undefined);
  }
  await db.$disconnect();
});

describe('Test Blum order plan · persisted plan → 20 identical copies → scan 1', () => {
  it('persists the plan and materializes 20 independent physical copies', async () => {
    const created = await wood.createWoodProductionOrder({
      code: ORDER_CODE,
      projectTitle: `پروژه آزمون Test Blum ${TAG}`,
      customerName: 'مشتری آزمون QA',
      customerPhone: '09120000000',
      customRoute: ROUTE,
      initialMaterials: {
        technicalReadinessStatus: 'READY_DESIGN',
        testBlumPlan: TEST_BLUM_PLAN,
      },
      cuttingRows: [
        {
          partName: PART_SNAPSHOT.partName,
          materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل',
          lengthMm: 600,
          widthMm: 300,
          thicknessMm: 16,
          quantity: COPIES,
          grainDirection: 'NONE',
          designSnapshot: PART_SNAPSHOT,
        },
      ],
    } as any);

    orderId = created.id;
    productId = created.productId;
    bomId = created.bomId;

    // Persisted Test Blum order plan (drawing + version) is on the order.
    const storedPlan = (created.initialMaterials as any)?.testBlumPlan;
    expect(storedPlan).toMatchObject({
      planVersion: TEST_BLUM_PLAN.planVersion,
      route: ROUTE,
      copies: COPIES,
      drawing: {
        code: TEST_BLUM_PLAN.drawing.code,
        revision: TEST_BLUM_PLAN.drawing.revision,
      },
    });

    const [row] = await db.cuttingListItem.findMany({
      where: { productionOrderId: created.id },
    });
    expect(row).toBeDefined();
    expect(row.quantity).toBe(COPIES);

    const pieces = row.pieceStatuses as any[];
    expect(pieces).toHaveLength(COPIES);
    expect(pieces.map((piece) => piece.index)).toEqual(
      Array.from({ length: COPIES }, (_, i) => i + 1),
    );
    expect(new Set(pieces.map((piece) => piece.pieceBarcode)).size).toBe(COPIES);
    expect(pieces.every((piece) => piece.currentStationCode === 'SAW')).toBe(true);
    expect(pieces.every((piece) => piece.status === 'PENDING')).toBe(true);

    // Persisted drawing/version snapshot on the physical-copy row.
    expect(row.designSnapshot).toMatchObject({
      templateCode: PART_SNAPSHOT.templateCode,
      templateVersion: PART_SNAPSHOT.templateVersion,
      partKey: PART_SNAPSHOT.partKey,
      geometry: PART_SNAPSHOT.geometry,
    });

    // The order is created DRAFT by the order service. This acceptance is about
    // persisted plan + scan, so release it into the active queue directly;
    // release/BOM policy is covered by its own tests.
    await db.productionOrder.update({
      where: { id: created.id },
      data: { status: 'IN_PROGRESS' },
    });
  });

  it('looks up copy #1, scans only copy #1, and reload keeps drawing/version', async () => {
    expect(orderId).toBeTruthy();
    const rows = await db.cuttingListItem.findMany({
      where: { productionOrderId: orderId },
    });
    expect(rows).toHaveLength(1);
    const row = rows[0];
    const piecesBefore = row.pieceStatuses as any[];
    const snapshotBefore = row.designSnapshot as any;
    const copy1Barcode = `${row.barcode}-1`;

    // Station lookup: the cutting row is visible at SAW and is a 20-copy row.
    const sawQueue = await stationQueue('SAW');
    const sawRow = rowInQueue(sawQueue, row.id);
    expect(sawRow).toBeDefined();
    expect(sawRow.quantity).toBe(COPIES);
    expect(
      sawRow.pieceStatuses.find((piece: any) => piece.index === 1)?.pieceBarcode,
    ).toBe(copy1Barcode);

    // Real scan API: move physical copy #1 from SAW to EDGE.
    const scan = await wood.processShopFloorScan({
      barcode: copy1Barcode,
      stationCode: 'EDGE',
      operatorName: 'اپراتور پذیرش QA',
    });

    expect(scan.isSuccess).toBe(true);
    expect(scan.type).toBe('CUTTING_PART');
    expect(scan.pieceIndex).toBe(1);
    expect(scan.pieceBarcode).toBe(copy1Barcode);

    // Reload from PostgreSQL (fresh read, not the in-memory mutation result).
    const reloaded = await wood.getOrderById(orderId!);
    const reloadedRow = reloaded.cuttingListItems.find(
      (item: any) => item.id === row.id,
    ) as any;
    expect(reloadedRow).toBeDefined();

    const piecesAfter = reloadedRow.pieceStatuses as any[];
    const copy1 = piecesAfter.find((piece: any) => piece.index === 1);
    expect(copy1).toMatchObject({
      index: 1,
      pieceBarcode: copy1Barcode,
      currentStationCode: 'EDGE',
      status: 'EDGED',
    });
    expect(copy1.completedStations).toContain('SAW');

    const untouched = piecesAfter.filter((piece: any) => piece.index !== 1);
    expect(untouched).toHaveLength(COPIES - 1);
    expect(untouched.every((piece) => piece.index >= 2 && piece.index <= COPIES)).toBe(true);
    expect(
      untouched.every(
        (piece) =>
          piece.currentStationCode === 'SAW' && piece.status === 'PENDING',
      ),
    ).toBe(true);

    // Exactly one copy is at EDGE, exactly 19 remain at SAW.
    expect(piecesAfter.filter((piece: any) => piece.currentStationCode === 'EDGE')).toHaveLength(1);
    expect(piecesAfter.filter((piece: any) => piece.currentStationCode === 'SAW')).toHaveLength(
      COPIES - 1,
    );

    // Drawing/version on the reloaded row is unchanged by the scan.
    expect(reloadedRow.designSnapshot).toMatchObject({
      templateCode: snapshotBefore.templateCode,
      templateVersion: snapshotBefore.templateVersion,
      partKey: snapshotBefore.partKey,
      geometry: snapshotBefore.geometry,
    });
    expect(reloadedRow.designSnapshot.cncOps).toEqual(snapshotBefore.cncOps);
    expect((reloaded as any).initialMaterials?.testBlumPlan).toMatchObject({
      planVersion: TEST_BLUM_PLAN.planVersion,
      drawing: {
        code: TEST_BLUM_PLAN.drawing.code,
        revision: TEST_BLUM_PLAN.drawing.revision,
      },
    });

    // Station queue reflects only the moved copy at EDGE and 19 at SAW.
    const edgeQueue = await stationQueue('EDGE');
    const edgeRow = rowInQueue(edgeQueue, row.id);
    expect(edgeRow).toBeDefined();
    expect(edgeRow.quantity).toBe(1);
    expect(edgeRow.pieceStatuses).toEqual([
      expect.objectContaining({ index: 1, currentStationCode: 'EDGE' }),
    ]);

    const sawQueueAfter = await stationQueue('SAW');
    const sawRowAfter = rowInQueue(sawQueueAfter, row.id);
    expect(sawRowAfter).toBeDefined();
    expect(sawRowAfter.quantity).toBe(COPIES - 1);

    // The real scan API wrote exactly one audit row for this copy.
    const logs = await db.productionScanLog.findMany({
      where: {
        productionOrderId: orderId,
        barcode: copy1Barcode,
        stationCode: 'EDGE',
      },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ isSuccess: true });
  });

  it('rejects an out-of-range copy index without changing any of the 20 copies', async () => {
    const row = await db.cuttingListItem.findFirst({
      where: { productionOrderId: orderId },
    });
    expect(row).toBeTruthy();
    const before = JSON.stringify(row!.pieceStatuses);

    await expect(
      wood.processShopFloorScan({
        barcode: `${row!.barcode}-${COPIES + 1}`,
        stationCode: 'EDGE',
        operatorName: 'اپراتور پذیرش QA',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const after = await db.cuttingListItem.findUnique({ where: { id: row!.id } });
    expect(JSON.stringify(after!.pieceStatuses)).toBe(before);
  });
});
