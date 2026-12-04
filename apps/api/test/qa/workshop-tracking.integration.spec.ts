import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/prisma/prisma.service';
import { WorkshopTrackingService } from '../../src/wood-industry/workshop-tracking.service';
import {
  workshopManagementReport,
  workshopOrderDrilldown,
} from '../../src/wood-industry/workshop-management-report';
import { CrmService } from '../../src/crm/crm.service';

const DB_NAME = new URL(process.env.DATABASE_URL as string).pathname;
if (!DB_NAME.endsWith('_workshop_qa')) {
  throw new Error(
    'REFUSING: workshop integration test requires a *_workshop_qa database',
  );
}

let db: PrismaService;
let tracking: WorkshopTrackingService;
let crm: CrmService;
let staff: { id: string; fullName: string; username: string; role: string };
let order: { id: string; code: string };
let part: { id: string; barcode: string };
let customerId: string;
let receiptId: string;
let start: Date;
let end: Date;

const uniq = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

async function truncateAll() {
  const rows = await db.$queryRawUnsafe<Array<{ tablename: string }>>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'",
  );
  if (!rows.length) return;
  const list = rows.map((row) => `"${row.tablename}"`).join(', ');
  await db.$executeRawUnsafe(
    `TRUNCATE TABLE ${list} RESTART IDENTITY CASCADE`,
  );
}

beforeAll(async () => {
  db = new PrismaService();
  await db.$connect();
  await truncateAll();
  tracking = new WorkshopTrackingService(db);
  crm = new CrmService(db);

  const tag = uniq('WS');
  const warehouse = await db.warehouse.create({
    data: { code: tag, name: 'QA workshop' },
  });
  const type = await db.locationType.create({
    data: { warehouseId: warehouse.id, name: 'Shelf', depth: 1 },
  });
  const location = await db.location.create({
    data: {
      code: tag,
      name: 'A',
      barcode: tag,
      path: 'A',
      depth: 1,
      typeId: type.id,
      warehouseId: warehouse.id,
    },
  });
  const product = await db.product.create({
    data: { sku: tag, name: 'MDF QA' },
  });
  const bom = await db.billOfMaterials.create({
    data: { code: tag, name: 'MDF', productId: product.id },
  });
  const createdOrder = await db.productionOrder.create({
    data: {
      code: tag,
      bomId: bom.id,
      productId: product.id,
      warehouseId: warehouse.id,
      targetQuantity: 2,
      status: 'IN_PROGRESS',
      customerType: 'B2C',
      customerName: 'مشتری آزمون',
      projectTitle: 'پروژه آزمون گزارش',
      customRoute: ['SAW', 'QC_PACK'],
    },
  });
  order = { id: createdOrder.id, code: createdOrder.code };

  const createdPart = await db.cuttingListItem.create({
    data: {
      productionOrderId: order.id,
      partName: 'پنل آزمون',
      materialType: 'MDF QA',
      lengthMm: 600,
      widthMm: 400,
      thicknessMm: 16,
      quantity: 2,
      barcode: `${tag}-P`,
      currentStationCode: 'SAW',
    },
  });
  part = { id: createdPart.id, barcode: createdPart.barcode };

  const customer = await db.customer.create({
    data: { firstName: 'QA', lastName: 'Customer' },
  });
  customerId = customer.id;

  staff = await db.user.create({
    data: {
      username: tag,
      fullName: 'اپراتور آزمون',
      password: 'unused',
      role: 'STAFF',
    },
    select: { id: true, fullName: true, username: true, role: true },
  });

  const now = new Date();
  start = new Date(now.getTime() - 60 * 60 * 1000);
  end = new Date(now.getTime() + 60 * 60 * 1000);

  const receipt = await db.inventoryLog.create({
    data: {
      productId: product.id,
      locationId: location.id,
      quantity: 2,
      action: 'IN',
      source: 'MANUAL',
      userId: staff.id,
      finishedOrderId: order.id,
      createdAt: now,
    },
  });
  receiptId = receipt.id;

  await db.crmLead.create({
    data: {
      title: `QA-LEAD-UNIQUE ${tag}`,
      customerId,
      contactName: 'QA Lead',
      contactPhone: '09120000000',
      stage: 'LEAD',
      estimatedValue: 1000,
      probability: 40,
      createdAt: now,
    },
  });
  await db.crmLead.create({
    data: {
      title: `QA-OUT-OF-RANGE ${tag}`,
      contactName: 'Old Lead',
      contactPhone: '09121111111',
      stage: 'WON',
      createdAt: new Date(now.getTime() - 10 * 86400000),
    },
  });
});

afterAll(async () => {
  await db.$disconnect();
});

describe('manager receipt-based workshop report + CRM tab', () => {
  it('starts from the finished-goods receipt, not from order status', async () => {
    const report = await workshopManagementReport(
      db,
      start.toISOString(),
      end.toISOString(),
    );
    expect(report.orders).toHaveLength(1);
    expect(report.orders[0].id).toBe(order.id);
    expect(report.orders[0].receipt).toBe(receiptId);
    expect(report.orders[0].quantity).toBe(2);
    expect(report.orders[0].pieces).toBe(2);
    expect(report.leads.map((lead) => lead.title)).toContain(
      `QA-LEAD-UNIQUE ${staff.username}`,
    );
    expect(report.leads.map((lead) => lead.title)).not.toContain(
      `QA-OUT-OF-RANGE ${staff.username}`,
    );
  });

  it('searches CRM leads and accepts the web client ticket field', async () => {
    const found = await crm.getLeads({ search: 'UNIQUE' });
    expect(found).toHaveLength(1);
    expect(found[0].title).toContain('QA-LEAD-UNIQUE');

    const byPhone = await crm.getLeads({ search: '09120000000' });
    expect(byPhone).toHaveLength(1);

    const ticket = await crm.createTicket(
      {
        customerId,
        subject: 'خرابی آزمایشی',
        priority: 'NORMAL',
        message: 'شرح اولیه از کلاینت وب',
      },
      'کارشناس آزمون',
    );
    expect(ticket.messages).toHaveLength(1);
    expect(ticket.messages[0].message).toBe('شرح اولیه از کلاینت وب');
  });
});

describe('piece label issue and reprint tracking', () => {
  it('tracks each physical piece, replays safely and records reprints', async () => {
    const firstRequest = randomUUID();
    const first = await tracking.issuePieceLabel(
      part.id,
      { requestId: firstRequest, pieceIndex: 1 },
      staff,
    );
    expect(first.action).toBe('ISSUE');
    expect(first.piecePrintCount).toBe(1);
    expect(first.printData.barcode).toBe(`${part.barcode}-1`);

    const replay = await tracking.issuePieceLabel(
      part.id,
      { requestId: firstRequest, pieceIndex: 1 },
      staff,
    );
    expect(replay.piecePrintCount).toBe(1);
    expect(
      await db.partBarcodePrintLog.count({ where: { partId: part.id } }),
    ).toBe(1);

    await expect(
      tracking.issuePieceLabel(
        part.id,
        { requestId: firstRequest, pieceIndex: 2 },
        staff,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    const second = await tracking.issuePieceLabel(
      part.id,
      { requestId: randomUUID(), pieceIndex: 2 },
      staff,
    );
    expect(second.action).toBe('ISSUE');
    expect(second.piecePrintCount).toBe(1);

    const reprint = await tracking.issuePieceLabel(
      part.id,
      {
        requestId: randomUUID(),
        pieceIndex: 1,
        action: 'REPRINT',
        reason: 'DAMAGED_LABEL',
      },
      staff,
    );
    expect(reprint.action).toBe('REPRINT');
    expect(reprint.piecePrintCount).toBe(2);
    expect(reprint.rowPrintCount).toBe(3);

    await expect(
      tracking.issuePieceLabel(
        part.id,
        { requestId: randomUUID(), pieceIndex: 3 },
        staff,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    const labels = await tracking.partLabels(part.id);
    expect(labels.pieces).toHaveLength(2);
    expect(labels.pieces[0].totalCount).toBe(2);
    expect(labels.pieces[1].totalCount).toBe(1);
    expect(labels.logs).toHaveLength(3);
  });

  it('summarizes label history in the manager report and drilldown', async () => {
    const report = await workshopManagementReport(
      db,
      start.toISOString(),
      end.toISOString(),
    );
    const row = report.orders[0];
    expect(row.labelIssueCount).toBe(2);
    expect(row.labelReprintCount).toBe(1);
    expect(row.labelPieceCount).toBe(2);
    expect(row.labelCount).toBe(3);
    expect(row.rowPrintCount).toBeGreaterThanOrEqual(2);

    const detail = await workshopOrderDrilldown(db, order.id);
    expect(detail.totals.labelIssueCount).toBe(2);
    expect(detail.totals.labelReprintCount).toBe(1);
    expect(detail.labels).toHaveLength(3);
  });
});

describe('persistent operator work sessions', () => {
  let firstSessionId = '';
  let firstRequest = '';

  it('persists a start, replays it safely and closes the previous station', async () => {
    firstRequest = randomUUID();
    const first = await tracking.startWorkSession(
      {
        requestId: firstRequest,
        productionOrderId: order.id,
        stationCode: 'SAW',
      },
      staff,
    );
    firstSessionId = first.id;
    expect(first.status).toBe('ACTIVE');

    const replay = await tracking.startWorkSession(
      {
        requestId: firstRequest,
        productionOrderId: order.id,
        stationCode: 'SAW',
      },
      staff,
    );
    expect(replay.id).toBe(firstSessionId);

    await db.operatorWorkSession.update({
      where: { id: firstSessionId },
      data: { startedAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    const second = await tracking.startWorkSession(
      {
        requestId: randomUUID(),
        productionOrderId: order.id,
        stationCode: 'QC_PACK',
      },
      staff,
    );
    expect(second.stationCode).toBe('QC_PACK');
    const closed = await db.operatorWorkSession.findUniqueOrThrow({
      where: { id: firstSessionId },
    });
    expect(closed.status).toBe('CLOSED');
    expect(closed.durationMinutes).toBeGreaterThanOrEqual(9.5);

    await db.operatorWorkSession.update({
      where: { id: second.id },
      data: { startedAt: new Date(Date.now() - 5 * 60 * 1000) },
    });
    const finished = await tracking.finishWorkSession(second.id, staff);
    expect(finished.status).toBe('CLOSED');
    expect(finished.durationMinutes).toBeGreaterThanOrEqual(4.5);

    const again = await tracking.finishWorkSession(second.id, staff);
    expect(again.endedAt).toEqual(finished.endedAt);
    expect(again.durationMinutes).toEqual(finished.durationMinutes);

    const stored = await db.productionOrder.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(stored.actualMinutes).toBeGreaterThanOrEqual(14);
    expect(await tracking.activeWorkSessions(staff)).toHaveLength(0);
  });

  it('feeds the report and drilldown with tracked minutes', async () => {
    const report = await workshopManagementReport(
      db,
      start.toISOString(),
      end.toISOString(),
    );
    const row = report.orders[0];
    expect(row.workSessionCount).toBe(2);
    expect(row.minutes).toBeGreaterThanOrEqual(14);

    const detail = await workshopOrderDrilldown(db, order.id);
    expect(detail.totals.workSessionCount).toBe(2);
    expect(detail.totals.workMinutes).toBeGreaterThanOrEqual(14);
    expect(detail.sessions.every((row) => row.status === 'CLOSED')).toBe(true);
    expect(detail.sessions[0].id).toBe(firstSessionId);
  });
});
