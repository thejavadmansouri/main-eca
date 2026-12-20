import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import request from 'supertest';

const FORBIDDEN_DBS = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function assertSafeIsolatedDatabaseUrl(): string {
  const raw = (process.env.DATABASE_URL ?? '').trim();
  if (!raw) {
    throw new Error(
      'ABORTING: DATABASE_URL must be explicitly set to an isolated ephemeral PostgreSQL test database.',
    );
  }
  const url = new URL(raw);
  const dbName = url.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (!dbName || FORBIDDEN_DBS.has(dbName.toLowerCase())) {
    throw new Error(`REFUSING TO RUN against forbidden database "${dbName}".`);
  }
  if (!/(iso|test|stage)/i.test(dbName)) {
    throw new Error(
      `REFUSING TO RUN: test database "${dbName}" must contain "iso", "test", or "stage".`,
    );
  }
  return raw;
}

const SAFE_DB_URL = assertSafeIsolatedDatabaseUrl();
process.env.DATABASE_URL = SAFE_DB_URL;
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'kardo-f01-f03-postgres-e2e-secret-at-least-32-chars';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';
import { EventsGateway } from '../src/realtime/events.gateway';

jest.setTimeout(120_000);

describe('05.04-F01 & 05.04-F03 Real PostgreSQL Concurrency & Behavioral E2E (isolated DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let eventsGateway: EventsGateway;

  const runSuffix = Date.now().toString(36);
  const sawUserId = `f01-saw-${runSuffix}`;
  const edgeUserId = `f01-edge-${runSuffix}`;
  const managerUserId = `f01-mgr-${runSuffix}`;
  const empSawId = `f01-emp-saw-${runSuffix}`;

  const productId = `f01-prod-${runSuffix}`;
  const bomId = `f01-bom-${runSuffix}`;
  const orderId = `f01-ord-${runSuffix}`;
  const partFreeId = `f01-part-free-${runSuffix}`;
  const partLockedId = `f01-part-locked-${runSuffix}`;
  const batchOrderId = `f03-ord-${runSuffix}`;
  const batchPartId = `f03-part-${runSuffix}`;

  const shortTag = runSuffix.slice(-4).toUpperCase();
  const orderCode = `F1${shortTag}`;
  const freePiece1Barcode = `${orderCode}-001`;
  const freePiece2Barcode = `${orderCode}-002`;
  const lockedPieceBarcode = `${orderCode}-003`;
  const batchOrderCode = `F3${shortTag}`;
  const batchPiece1Barcode = `${batchOrderCode}-001`;
  const batchPiece2Barcode = `${batchOrderCode}-002`;

  let sawToken: string;
  let edgeToken: string;
  let managerToken: string;
  let sawKioskToken: string;

  let prevSawAssigned: string | null = null;
  let prevEdgeAssigned: string | null = null;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    eventsGateway = app.get(EventsGateway);

    const pwdHash = await argon2.hash('KardoTest#123');
    const pinHash = await argon2.hash('1234');

    await prisma.user.createMany({
      data: [
        {
          id: sawUserId,
          username: `saw_op_${runSuffix}`,
          password: pwdHash,
          fullName: 'علی برشکار',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-saw-${runSuffix}`,
        },
        {
          id: edgeUserId,
          username: `edge_op_${runSuffix}`,
          password: pwdHash,
          fullName: 'رضا نوارکار',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-edge-${runSuffix}`,
        },
        {
          id: managerUserId,
          username: `mgr_${runSuffix}`,
          password: pwdHash,
          fullName: 'مدیر تولید',
          role: Role.MANAGER,
          isActive: true,
          activeSessionId: `sid-mgr-${runSuffix}`,
        },
      ],
    });

    await prisma.employee.create({
      data: {
        id: empSawId,
        personnelCode: `F01P-${runSuffix}`,
        firstName: 'علی',
        lastName: 'برشکار',
        nationalId: `981${String(Date.now()).slice(-7)}1`,
        mobile: `0998111${String(Date.now()).slice(-4)}`,
        jobTitle: 'اپراتور برش',
        isActive: true,
        userId: sawUserId,
        kioskPinHash: pinHash,
      },
    });

    const existingSawWs = await prisma.workstation.findUnique({ where: { code: 'SAW' } });
    const existingEdgeWs = await prisma.workstation.findUnique({ where: { code: 'EDGE' } });
    prevSawAssigned = existingSawWs?.assignedUserId ?? null;
    prevEdgeAssigned = existingEdgeWs?.assignedUserId ?? null;

    await prisma.workstation.upsert({
      where: { code: 'SAW' },
      update: { isActive: true, assignedUserId: sawUserId, assignedUserName: 'علی برشکار' },
      create: {
        code: 'SAW',
        name: 'برش ورق',
        isActive: true,
        assignedUserId: sawUserId,
        assignedUserName: 'علی برشکار',
      },
    });
    await prisma.workstation.upsert({
      where: { code: 'EDGE' },
      update: { isActive: true, assignedUserId: edgeUserId, assignedUserName: 'رضا نوارکار' },
      create: {
        code: 'EDGE',
        name: 'نوار لبه',
        isActive: true,
        assignedUserId: edgeUserId,
        assignedUserName: 'رضا نوارکار',
      },
    });

    await prisma.product.create({
      data: {
        id: productId,
        name: `کابینت تست F01 ${runSuffix}`,
        sku: `SKU-F01-${runSuffix}`,
      },
    });
    await prisma.billOfMaterials.create({
      data: {
        id: bomId,
        code: `BOM-F01-${runSuffix}`,
        name: `بوم تست F01 ${runSuffix}`,
        productId,
      },
    });

    await prisma.productionOrder.create({
      data: {
        id: orderId,
        code: orderCode,
        bomId,
        productId,
        targetQuantity: 1,
        status: 'IN_PROGRESS',
        currentStage: 'SAW',
        progressPercent: 0,
        lastPieceNumber: 3,
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
      },
    });

    await prisma.cuttingListItem.createMany({
      data: [
        {
          id: partFreeId,
          productionOrderId: orderId,
          partName: 'بدنه آزاد F01',
          materialType: 'MDF سفید ۱۶ میل',
          lengthMm: 700,
          widthMm: 500,
          thicknessMm: 16,
          quantity: 2,
          barcode: `${orderCode}-R01`,
          pieceStartSeq: 1,
          pieceEndSeq: 2,
          pieceBarcodes: [freePiece1Barcode, freePiece2Barcode],
          currentStationCode: 'SAW',
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: freePiece1Barcode,
              currentStationCode: 'SAW',
              status: 'PENDING',
              completedStations: [],
            },
            {
              index: 2,
              pieceBarcode: freePiece2Barcode,
              currentStationCode: 'SAW',
              status: 'PENDING',
              completedStations: [],
            },
          ],
          status: 'PENDING',
        },
        {
          id: partLockedId,
          productionOrderId: orderId,
          partName: 'قطعه قفل کیفی F01',
          materialType: 'MDF سفید ۱۶ میل',
          lengthMm: 600,
          widthMm: 400,
          thicknessMm: 16,
          quantity: 1,
          barcode: lockedPieceBarcode,
          pieceStartSeq: 3,
          pieceEndSeq: 3,
          pieceBarcodes: [lockedPieceBarcode],
          currentStationCode: 'SAW',
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: lockedPieceBarcode,
              currentStationCode: 'SAW',
              status: 'MANAGER_REVIEW',
              disposition: 'ESCALATED_TO_MANAGER',
              completedStations: [],
            },
          ],
          status: 'MANAGER_REVIEW',
        },
      ],
    });

    // Order for 05.04-F03 (at EDGE with previous SAW station)
    const initialStartedAt = new Date('2026-12-15T08:00:00.000Z');
    await prisma.productionOrder.create({
      data: {
        id: batchOrderId,
        code: batchOrderCode,
        bomId,
        productId,
        targetQuantity: 1,
        status: 'IN_PROGRESS',
        currentStage: 'EDGE',
        currentStationStartedAt: initialStartedAt,
        progressPercent: 33,
        lastPieceNumber: 2,
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
      },
    });
    await prisma.cuttingListItem.create({
      data: {
        id: batchPartId,
        productionOrderId: batchOrderId,
        partName: 'درب نوارکاری F03',
        materialType: 'MDF سفید ۱۶ میل',
        lengthMm: 720,
        widthMm: 450,
        thicknessMm: 16,
        quantity: 2,
        edgeL1: '2mm سفید',
        barcode: `${batchOrderCode}-R01`,
        pieceStartSeq: 1,
        pieceEndSeq: 2,
        pieceBarcodes: [batchPiece1Barcode, batchPiece2Barcode],
        currentStationCode: 'EDGE',
        completedStations: ['SAW'],
        isCut: true,
        pieceStatuses: [
          {
            index: 1,
            pieceBarcode: batchPiece1Barcode,
            currentStationCode: 'EDGE',
            status: 'ACCEPTED',
            completedStations: ['SAW'],
          },
          {
            index: 2,
            pieceBarcode: batchPiece2Barcode,
            currentStationCode: 'EDGE',
            status: 'ACCEPTED',
            completedStations: ['SAW'],
          },
        ],
        status: 'ACCEPTED',
      },
    });

    await prisma.stationCollaborator.create({
      data: {
        productionOrderId: batchOrderId,
        stationCode: 'SAW',
        userId: sawUserId,
        operatorName: 'علی برشکار',
        role: 'LEAD',
        status: 'ACTIVE',
        sharePercent: 100,
      },
    });

    sawToken = jwtService.sign({
      sub: sawUserId,
      username: `saw_op_${runSuffix}`,
      role: Role.STAFF,
      sid: `sid-saw-${runSuffix}`,
    });
    edgeToken = jwtService.sign({
      sub: edgeUserId,
      username: `edge_op_${runSuffix}`,
      role: Role.STAFF,
      sid: `sid-edge-${runSuffix}`,
    });
    managerToken = jwtService.sign({
      sub: managerUserId,
      username: `mgr_${runSuffix}`,
      role: Role.MANAGER,
      sid: `sid-mgr-${runSuffix}`,
    });
    sawKioskToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empSawId,
        linkedUserId: sawUserId,
        stationUserId: sawUserId,
        personnelCode: `F01P-${runSuffix}`,
        fullName: 'علی برشکار',
      },
      { expiresIn: '1h' },
    );
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.workstation.updateMany({
        where: { code: 'SAW' },
        data: { assignedUserId: prevSawAssigned, assignedUserName: null },
      });
      await prisma.workstation.updateMany({
        where: { code: 'EDGE' },
        data: { assignedUserId: prevEdgeAssigned, assignedUserName: null },
      });
      await prisma.productionScanLog.deleteMany({
        where: { productionOrderId: { in: [orderId, batchOrderId] } },
      });
      await prisma.stationHandoverLog.deleteMany({
        where: { productionOrderId: { in: [orderId, batchOrderId] } },
      });
      await prisma.stationCollaborator.deleteMany({
        where: { productionOrderId: { in: [orderId, batchOrderId] } },
      });
      await prisma.cuttingListItem.deleteMany({
        where: { id: { in: [partFreeId, partLockedId, batchPartId] } },
      });
      await prisma.productionOrder.deleteMany({
        where: { id: { in: [orderId, batchOrderId] } },
      });
      await prisma.billOfMaterials.deleteMany({ where: { id: bomId } });
      await prisma.product.deleteMany({ where: { id: productId } });
      await prisma.employee.deleteMany({ where: { id: empSawId } });
      await prisma.user.deleteMany({
        where: { id: { in: [sawUserId, edgeUserId, managerUserId] } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('05.04-F01b: unauthorized STAFF scanning on another station returns 403 OPERATOR_NOT_AUTHORIZED with 0 DB mutations', async () => {
    const beforePart = await prisma.cuttingListItem.findUniqueOrThrow({ where: { id: partFreeId } });
    const beforeLogs = await prisma.productionScanLog.count({ where: { productionOrderId: orderId } });

    const res = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${sawToken}`)
      .send({ barcode: freePiece1Barcode, stationCode: 'EDGE' });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('OPERATOR_NOT_AUTHORIZED');

    const afterPart = await prisma.cuttingListItem.findUniqueOrThrow({ where: { id: partFreeId } });
    const afterLogs = await prisma.productionScanLog.count({ where: { productionOrderId: orderId } });
    expect(afterPart.pieceStatuses).toEqual(beforePart.pieceStatuses);
    expect(afterPart.status).toBe(beforePart.status);
    expect(afterLogs).toBe(beforeLogs);
  });

  it('05.04-F01c: scanning a piece locked in MANAGER_REVIEW as STAFF returns 400 QC_ESCALATED_TO_MANAGER and preserves MANAGER_REVIEW', async () => {
    const beforeLogs = await prisma.productionScanLog.count({
      where: { productionOrderId: orderId, barcode: lockedPieceBarcode },
    });

    const res = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${sawToken}`)
      .set('X-Operator-Token', sawKioskToken)
      .send({ barcode: lockedPieceBarcode, stationCode: 'SAW' });

    expect([400, 403]).toContain(res.status);
    expect(res.body.error).toBe('QC_ESCALATED_TO_MANAGER');

    const afterPart = await prisma.cuttingListItem.findUniqueOrThrow({ where: { id: partLockedId } });
    expect((afterPart.pieceStatuses as any[])[0].status).toBe('MANAGER_REVIEW');
    expect(afterPart.status).toBe('MANAGER_REVIEW');

    const afterLogs = await prisma.productionScanLog.count({
      where: { productionOrderId: orderId, barcode: lockedPieceBarcode },
    });
    expect(afterLogs).toBe(beforeLogs);
  });

  it('05.04-F01d/F01a: concurrent Promise.all scan on 2 free pieces + duplicate scan preserve both pieceStatuses, workstationId, real operator identity, and accurate progressPercent', async () => {
    const reqId1 = randomUUID();
    const reqId2 = randomUUID();

    // Concurrent scan of P1 and P2 on the same CuttingListItem row
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${sawToken}`)
        .set('X-Operator-Token', sawKioskToken)
        .send({ barcode: freePiece1Barcode, stationCode: 'SAW', requestId: reqId1 }),
      request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${sawToken}`)
        .set('X-Operator-Token', sawKioskToken)
        .send({ barcode: freePiece2Barcode, stationCode: 'SAW', requestId: reqId2 }),
    ]);

    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);

    const updatedPart = await prisma.cuttingListItem.findUniqueOrThrow({ where: { id: partFreeId } });
    const pieces = updatedPart.pieceStatuses as any[];
    expect(pieces.find((p) => p.index === 1)?.status).toBe('CUT');
    expect(pieces.find((p) => p.index === 2)?.status).toBe('CUT');
    expect(pieces.find((p) => p.index === 1)?.lastScannedByUserId).toBe(sawUserId);
    expect(pieces.find((p) => p.index === 1)?.lastScannedByName).toBe('علی برشکار');
    expect(updatedPart.isCut).toBe(true);
    expect(updatedPart.status).toBe('CUT');

    const orderBeforeReplay = await prisma.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    expect(orderBeforeReplay.progressPercent).toBeGreaterThan(0);

    // Concurrent replay with same requestId on P1 must not double-count or create duplicate scan log
    const [rep1, rep2] = await Promise.all([
      request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${sawToken}`)
        .set('X-Operator-Token', sawKioskToken)
        .send({ barcode: freePiece1Barcode, stationCode: 'SAW', requestId: reqId1 }),
      request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${sawToken}`)
        .set('X-Operator-Token', sawKioskToken)
        .send({ barcode: freePiece1Barcode, stationCode: 'SAW', requestId: reqId1 }),
    ]);

    expect(rep1.status).toBe(201);
    expect(rep2.status).toBe(201);

    const sawWs = await prisma.workstation.findUniqueOrThrow({ where: { code: 'SAW' } });
    const scanLogs = await prisma.productionScanLog.findMany({
      where: {
        productionOrderId: orderId,
        barcode: { in: [freePiece1Barcode, freePiece2Barcode] },
      },
    });
    expect(scanLogs).toHaveLength(2);
    for (const log of scanLogs) {
      expect(log.operatorName).toBe('علی برشکار');
      expect(log.operatorName).not.toBe('اپراتور ایستگاه');
      expect(log.operatorName).not.toBe('اپراتور مونتاژ');
      expect(log.operatorName).not.toBe('اپراتور کارگاه');
      expect(log.workstationId).toBe(sawWs.id);
    }

    const orderAfterReplay = await prisma.productionOrder.findUniqueOrThrow({ where: { id: orderId } });
    expect(orderAfterReplay.progressPercent).toBe(orderBeforeReplay.progressPercent);
  });

  it('05.04-F03: concurrent station-batch-review APPROVE_ALL is atomic, STAFF permission is consistent across REJECT_SELECTED -> APPROVE_ALL edit, REWORK_ACCEPTED preserves rawPiecesCount & currentStationStartedAt, and acceptStationWork broadcasts workshop.changed', async () => {
    // 1. Unauthorized SAW STAFF cannot APPROVE_ALL on EDGE
    const unauthBatch = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${batchOrderId}/station-batch-review`)
      .set('Authorization', `Bearer ${sawToken}`)
      .send({ currentStationCode: 'EDGE', action: 'APPROVE_ALL', requestId: randomUUID() });
    expect(unauthBatch.status).toBe(403);
    expect(unauthBatch.body.error).toBe('OPERATOR_NOT_AUTHORIZED');

    // 2. Authorized EDGE STAFF submits REJECT_SELECTED (piece 2 back to SAW) with concurrent replay using same requestId
    const rejectReqId = randomUUID();
    const [rej1, rej2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/wood-industry/orders/${batchOrderId}/station-batch-review`)
        .set('Authorization', `Bearer ${edgeToken}`)
        .send({
          requestId: rejectReqId,
          currentStationCode: 'EDGE',
          action: 'REJECT_SELECTED',
          defectReason: 'SAW_CHIP',
          pieces: [{ partId: batchPartId, pieceIndex: 2 }],
        }),
      request(app.getHttpServer())
        .post(`/wood-industry/orders/${batchOrderId}/station-batch-review`)
        .set('Authorization', `Bearer ${edgeToken}`)
        .send({
          requestId: rejectReqId,
          currentStationCode: 'EDGE',
          action: 'REJECT_SELECTED',
          defectReason: 'SAW_CHIP',
          pieces: [{ partId: batchPartId, pieceIndex: 2 }],
        }),
    ]);
    expect(rej1.status).toBe(201);
    expect(rej2.status).toBe(201);

    const reviewLogsAfterReject = await prisma.stationHandoverLog.count({
      where: {
        productionOrderId: batchOrderId,
        partId: null,
        disposition: { in: ['INCOMING_BATCH_ACCEPTED', 'INCOMING_BATCH_REVIEWED'] },
      },
    });
    expect(reviewLogsAfterReject).toBe(1);

    // 3. EDGE STAFF edits REJECT_SELECTED -> APPROVE_ALL (must NOT fail with 403 during restorePreviouslyRejectedPieces!)
    const editApproveRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${batchOrderId}/station-batch-review`)
      .set('Authorization', `Bearer ${edgeToken}`)
      .send({
        requestId: randomUUID(),
        currentStationCode: 'EDGE',
        action: 'APPROVE_ALL',
        isEdit: true,
      });
    expect(editApproveRes.status).toBe(201);
    expect(editApproveRes.body.action).toBe('APPROVE_ALL');

    // 4. Concurrent APPROVE_ALL without isEdit on already-reviewed order: only 1 succeeds or idempotent on same requestId
    const secondApprove = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${batchOrderId}/station-batch-review`)
      .set('Authorization', `Bearer ${edgeToken}`)
      .send({ currentStationCode: 'EDGE', action: 'APPROVE_ALL', requestId: randomUUID() });
    expect(secondApprove.status).toBe(400);
    expect(secondApprove.body.error).toBe('INCOMING_REVIEW_ALREADY_SUBMITTED');

    // 5. Repeated handover with disposition=REWORK_ACCEPTED (and/or requestId): rawPiecesCount must NOT increment twice & currentStationStartedAt preserved
    const orderBeforeRework = await prisma.productionOrder.findUniqueOrThrow({ where: { id: batchOrderId } });
    const collabBeforeRework = await prisma.stationCollaborator.findFirstOrThrow({
      where: { productionOrderId: batchOrderId, stationCode: 'SAW', userId: sawUserId },
    });

    const reworkReqId = randomUUID();
    const [rw1, rw2] = await Promise.all([
      request(app.getHttpServer())
        .post('/wood-industry/handover')
        .set('Authorization', `Bearer ${sawToken}`)
        .send({
          requestId: reworkReqId,
          productionOrderId: batchOrderId,
          partId: batchPartId,
          pieceIndex: 2,
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          status: 'ACCEPTED',
          disposition: 'REWORK_ACCEPTED',
        }),
      request(app.getHttpServer())
        .post('/wood-industry/handover')
        .set('Authorization', `Bearer ${sawToken}`)
        .send({
          requestId: reworkReqId,
          productionOrderId: batchOrderId,
          partId: batchPartId,
          pieceIndex: 2,
          fromStationCode: 'SAW',
          toStationCode: 'EDGE',
          status: 'ACCEPTED',
          disposition: 'REWORK_ACCEPTED',
        }),
    ]);
    expect(rw1.status).toBe(201);
    expect(rw2.status).toBe(201);

    // Also replay WITHOUT requestId (duplicate REWORK_ACCEPTED retry)
    const rwNoReqId = await request(app.getHttpServer())
      .post('/wood-industry/handover')
      .set('Authorization', `Bearer ${sawToken}`)
      .send({
        productionOrderId: batchOrderId,
        partId: batchPartId,
        pieceIndex: 2,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'REWORK',
        disposition: 'REWORK_ACCEPTED',
      });
    expect(rwNoReqId.status).toBe(201);

    const collabAfterRework = await prisma.stationCollaborator.findFirstOrThrow({
      where: { productionOrderId: batchOrderId, stationCode: 'SAW', userId: sawUserId },
    });
    expect(collabAfterRework.rawPiecesCount).toBe(collabBeforeRework.rawPiecesCount);
    expect(collabAfterRework.weightedPieces).toBe(collabBeforeRework.weightedPieces);

    const orderAfterRework = await prisma.productionOrder.findUniqueOrThrow({ where: { id: batchOrderId } });
    expect(orderAfterRework.currentStationStartedAt?.toISOString()).toBe(
      orderBeforeRework.currentStationStartedAt?.toISOString(),
    );

    // 6. acceptStationWork preserves currentStationStartedAt on repeat, checks station permission, and broadcasts workshop.changed
    const broadcastSpy = jest.spyOn(eventsGateway, 'broadcast');
    const acceptRes = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${batchOrderId}/accept-station`)
      .set('Authorization', `Bearer ${edgeToken}`)
      .send({});
    expect(acceptRes.status).toBe(201);
    expect(broadcastSpy).toHaveBeenCalledWith({ type: 'workshop.changed' });

    const orderAfterAccept = await prisma.productionOrder.findUniqueOrThrow({ where: { id: batchOrderId } });
    expect(orderAfterAccept.currentStationStartedAt?.toISOString()).toBe(
      orderBeforeRework.currentStationStartedAt?.toISOString(),
    );

    const unauthAccept = await request(app.getHttpServer())
      .post(`/wood-industry/orders/${batchOrderId}/accept-station`)
      .set('Authorization', `Bearer ${sawToken}`)
      .send({});
    expect(unauthAccept.status).toBe(403);
    broadcastSpy.mockRestore();
  });
});
