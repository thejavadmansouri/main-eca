import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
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
  process.env.JWT_SECRET || 'kardo-f07-postgres-e2e-secret-at-least-32-chars';

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(120_000);

describe('05.04-F07 Real PostgreSQL ShopFloorScan Integration E2E (isolated DB)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const runSuffix = Date.now().toString(36);
  const stationUserId = `f07-pg-station-${runSuffix}`;
  const otherStationUserId = `f07-pg-other-station-${runSuffix}`;
  const personalUserId = `f07-pg-personal-${runSuffix}`;
  const usernameOnlyUserId = `f07-pg-useronly-${runSuffix}`;
  const linkedOpUserId = `f07-pg-linked-op-${runSuffix}`;

  const empLinkedId = `f07-pg-emp-linked-${runSuffix}`;
  const empUnlinkedId = `f07-pg-emp-unlinked-${runSuffix}`;
  const empCodeOnlyId = `f07-pg-emp-codeonly-${runSuffix}`;

  const productId = `f07-pg-prod-${runSuffix}`;
  const bomId = `f07-pg-bom-${runSuffix}`;
  const orderId = `f07-pg-ord-${runSuffix}`;
  const partId = `f07-pg-part-${runSuffix}`;
  const profileId = `f07-pg-prof-${runSuffix}`;
  const offcutId = `f07-pg-offcut-${runSuffix}`;

  const orderCode = `F07PG-${runSuffix}`;
  const pieceBarcode = `F07PG-${runSuffix}-P1`;
  const profileBarcode = `PROF-F07-${runSuffix}`;
  const offcutBarcode = `OFC-F07-${runSuffix}`;
  const unknownBarcode = `UNK-F07-${runSuffix}`;

  let stationToken: string;
  let personalToken: string;
  let usernameOnlyToken: string;
  let kioskLinkedToken: string;
  let kioskUnlinkedToken: string;
  let kioskCodeOnlyToken: string;
  let kioskExpiredToken: string;
  let kioskWrongStationToken: string;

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

    const pwdHash = await argon2.hash('KardoTest#123');
    const pinHash = await argon2.hash('1234');

    await prisma.user.createMany({
      data: [
        {
          id: stationUserId,
          username: `station_saw_${runSuffix}`,
          password: pwdHash,
          fullName: 'تبلت ایستگاه برش الف',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-st-${runSuffix}`,
        },
        {
          id: otherStationUserId,
          username: `station_cnc_${runSuffix}`,
          password: pwdHash,
          fullName: 'تبلت ایستگاه ب',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-other-${runSuffix}`,
        },
        {
          id: personalUserId,
          username: `personal_sara_${runSuffix}`,
          password: pwdHash,
          fullName: 'سارا محمدی',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-pers-${runSuffix}`,
        },
        {
          id: usernameOnlyUserId,
          username: `ali_no_fullname_${runSuffix}`,
          password: pwdHash,
          fullName: '   ',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-uonly-${runSuffix}`,
        },
        {
          id: linkedOpUserId,
          username: `reza_op_${runSuffix}`,
          password: pwdHash,
          fullName: 'رضا احمدی',
          role: Role.STAFF,
          isActive: true,
          activeSessionId: `sid-op-${runSuffix}`,
        },
      ],
    });

    await prisma.employee.createMany({
      data: [
        {
          id: empLinkedId,
          personnelCode: `F07P-1-${runSuffix}`,
          firstName: 'رضا',
          lastName: 'احمدی',
          nationalId: `991${String(Date.now()).slice(-7)}1`,
          mobile: `0999111${String(Date.now()).slice(-4)}`,
          jobTitle: 'اپراتور برش',
          isActive: true,
          userId: linkedOpUserId,
          kioskPinHash: pinHash,
        },
        {
          id: empUnlinkedId,
          personnelCode: `F07P-2-${runSuffix}`,
          firstName: 'سعید',
          lastName: 'مرادی',
          nationalId: `992${String(Date.now()).slice(-7)}2`,
          mobile: `0999222${String(Date.now()).slice(-4)}`,
          jobTitle: 'اپراتور مونتاژ',
          isActive: true,
          userId: null,
          kioskPinHash: pinHash,
        },
        {
          id: empCodeOnlyId,
          personnelCode: `OP-CODE-${runSuffix}`,
          firstName: '',
          lastName: '',
          nationalId: `993${String(Date.now()).slice(-7)}3`,
          mobile: `0999333${String(Date.now()).slice(-4)}`,
          jobTitle: 'اپراتور',
          isActive: true,
          userId: null,
          kioskPinHash: pinHash,
        },
      ],
    });

    await prisma.product.create({
      data: {
        id: productId,
        name: `کابینت تست F07 ${runSuffix}`,
        sku: `SKU-F07-${runSuffix}`,
      },
    });
    await prisma.billOfMaterials.create({
      data: {
        id: bomId,
        code: `BOM-F07-${runSuffix}`,
        name: `بوم تست F07 ${runSuffix}`,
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
        lastPieceNumber: 1,
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
      },
    });
    await prisma.cuttingListItem.create({
      data: {
        id: partId,
        productionOrderId: orderId,
        partName: 'دیواره راست F07',
        materialType: 'MDF سفید ۱۶ میل',
        lengthMm: 720,
        widthMm: 500,
        thicknessMm: 16,
        quantity: 1,
        barcode: pieceBarcode,
        pieceStartSeq: 1,
        pieceEndSeq: 1,
        pieceBarcodes: [pieceBarcode],
        pieceStatuses: [
          {
            index: 1,
            pieceBarcode,
            status: 'PENDING',
            completedStations: [],
          },
        ],
        status: 'PENDING',
      },
    });
    await prisma.woodOrderProfile.create({
      data: {
        id: profileId,
        productionOrderId: orderId,
        itemType: 'PROFILE',
        title: 'پروفیل آلومینیوم تست',
        dimensions: '2400mm',
        barcode: profileBarcode,
        status: 'ORDERED',
      },
    });
    await prisma.woodOffcut.create({
      data: {
        id: offcutId,
        barcode: offcutBarcode,
        materialType: 'MDF تست',
        lengthMm: 400,
        widthMm: 300,
        areaSqM: 0.12,
        sourceOrderId: orderId,
        status: 'AVAILABLE',
      },
    });

    stationToken = jwtService.sign({
      sub: stationUserId,
      username: `station_saw_${runSuffix}`,
      role: Role.STAFF,
      sid: `sid-st-${runSuffix}`,
    });
    personalToken = jwtService.sign({
      sub: personalUserId,
      username: `personal_sara_${runSuffix}`,
      role: Role.STAFF,
      sid: `sid-pers-${runSuffix}`,
    });
    usernameOnlyToken = jwtService.sign({
      sub: usernameOnlyUserId,
      username: `ali_no_fullname_${runSuffix}`,
      role: Role.STAFF,
      sid: `sid-uonly-${runSuffix}`,
    });

    kioskLinkedToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empLinkedId,
        linkedUserId: linkedOpUserId,
        stationUserId,
        personnelCode: `F07P-1-${runSuffix}`,
        fullName: 'رضا احمدی',
      },
      { expiresIn: '1h' },
    );
    kioskUnlinkedToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empUnlinkedId,
        linkedUserId: null,
        stationUserId,
        personnelCode: `F07P-2-${runSuffix}`,
        fullName: 'سعید مرادی',
      },
      { expiresIn: '1h' },
    );
    kioskCodeOnlyToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empCodeOnlyId,
        linkedUserId: null,
        stationUserId,
        personnelCode: `OP-CODE-${runSuffix}`,
        fullName: '',
      },
      { expiresIn: '1h' },
    );
    kioskExpiredToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empLinkedId,
        linkedUserId: linkedOpUserId,
        stationUserId,
        personnelCode: `F07P-1-${runSuffix}`,
        fullName: 'رضا احمدی',
      },
      { expiresIn: -60 },
    );
    kioskWrongStationToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: empLinkedId,
        linkedUserId: linkedOpUserId,
        stationUserId: otherStationUserId,
        personnelCode: `F07P-1-${runSuffix}`,
        fullName: 'رضا احمدی',
      },
      { expiresIn: '1h' },
    );
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.productionScanLog.deleteMany({
        where: {
          barcode: {
            in: [pieceBarcode, profileBarcode, offcutBarcode, orderCode, unknownBarcode],
          },
        },
      });
      await prisma.woodOffcut.deleteMany({ where: { id: offcutId } });
      await prisma.woodOrderProfile.deleteMany({ where: { id: profileId } });
      await prisma.cuttingListItem.deleteMany({ where: { id: partId } });
      await prisma.productionOrder.deleteMany({ where: { id: orderId } });
      await prisma.billOfMaterials.deleteMany({ where: { id: bomId } });
      await prisma.product.deleteMany({ where: { id: productId } });
      await prisma.employee.deleteMany({
        where: { id: { in: [empLinkedId, empUnlinkedId, empCodeOnlyId] } },
      });
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [
              stationUserId,
              otherStationUserId,
              personalUserId,
              usernameOnlyUserId,
              linkedOpUserId,
            ],
          },
        },
      });
    }
    if (app) {
      await app.close();
    }
  });

  it('persists all 5 ProductionScanLog branches to real PostgreSQL with server-resolved identity (never client fake strings or wrong user)', async () => {
    // 1. CUTTING_PART with kiosk linked operator + spoofed client operatorName="اپراتور خط ۱"
    const res1 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Operator-Token', kioskLinkedToken)
      .set('X-Kiosk-Operator-Required', '1')
      .send({
        barcode: pieceBarcode,
        stationCode: 'SAW',
        operatorName: 'اپراتور خط ۱',
      })
      .expect(201);
    expect(res1.body.type).toBe('CUTTING_PART');

    // 2. PROFILE_GLASS with kiosk unlinked operator (linkedUserId = null) + empty client name
    const res2 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Operator-Token', kioskUnlinkedToken)
      .set('X-Kiosk-Operator-Required', '1')
      .send({
        barcode: profileBarcode,
        stationCode: 'SAW',
        operatorName: 'اپراتور کارگاه',
      })
      .expect(201);
    expect(res2.body.type).toBe('PROFILE_GLASS');

    // 3. OFFCUT with personal user (fullName)
    const res3 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${personalToken}`)
      .send({
        barcode: offcutBarcode,
        stationCode: 'SAW',
      })
      .expect(201);
    expect(res3.body.type).toBe('OFFCUT');

    // 4. PRODUCTION_ORDER header with username-only user (fullName blank -> fallback to username)
    const res4 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${usernameOnlyToken}`)
      .send({
        barcode: orderCode,
        stationCode: 'SAW',
        operatorName: 'نام جعلی کلاینت',
      })
      .expect(201);
    expect(res4.body.type).toBe('PRODUCTION_ORDER');

    // 5. Unknown barcode (404) with code-only unlinked kiosk operator -> logs personnelCode + isSuccess=false
    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Operator-Token', kioskCodeOnlyToken)
      .set('X-Kiosk-Operator-Required', '1')
      .send({
        barcode: unknownBarcode,
        stationCode: 'SAW',
      })
      .expect(404);

    // Read directly from real PostgreSQL & verify exact persisted rows
    const rows = await prisma.productionScanLog.findMany({
      where: {
        barcode: {
          in: [pieceBarcode, profileBarcode, offcutBarcode, orderCode, unknownBarcode],
        },
      },
      orderBy: { scannedAt: 'asc' },
    });
    expect(rows).toHaveLength(5);

    const byBarcode = new Map(rows.map((r) => [r.barcode, r]));
    expect(byBarcode.get(pieceBarcode)?.operatorName).toBe('رضا احمدی');
    expect(byBarcode.get(pieceBarcode)?.isSuccess).toBe(true);
    expect(byBarcode.get(profileBarcode)?.operatorName).toBe('سعید مرادی');
    expect(byBarcode.get(profileBarcode)?.isSuccess).toBe(true);
    expect(byBarcode.get(offcutBarcode)?.operatorName).toBe('سارا محمدی');
    expect(byBarcode.get(offcutBarcode)?.isSuccess).toBe(true);
    expect(byBarcode.get(orderCode)?.operatorName).toBe(`ali_no_fullname_${runSuffix}`);
    expect(byBarcode.get(orderCode)?.isSuccess).toBe(true);
    expect(byBarcode.get(unknownBarcode)?.operatorName).toBe(`OP-CODE-${runSuffix}`);
    expect(byBarcode.get(unknownBarcode)?.isSuccess).toBe(false);

    for (const row of rows) {
      expect(row.operatorName).not.toBe('اپراتور خط ۱');
      expect(row.operatorName).not.toBe('اپراتور کارگاه');
      expect(row.operatorName).not.toBe('تبلت ایستگاه برش الف');
      expect(row.operatorName).not.toBe('نام جعلی کلاینت');
    }

    // Verify GET /wood-industry/scans/recent returns real DB readback
    const recentRes = await request(app.getHttpServer())
      .get('/wood-industry/scans/recent?limit=10')
      .set('Authorization', `Bearer ${stationToken}`)
      .expect(200);
    const matched = recentRes.body.filter((r: any) =>
      [pieceBarcode, profileBarcode, offcutBarcode, orderCode, unknownBarcode].includes(
        r.barcode,
      ),
    );
    expect(matched).toHaveLength(5);
  });

  it('rejects expired, missing-required, and wrong-station kiosk tokens with 401 and writes 0 PostgreSQL rows', async () => {
    const beforeCount = await prisma.productionScanLog.count({
      where: { barcode: { in: [pieceBarcode, orderCode] } },
    });

    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Operator-Token', kioskExpiredToken)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: pieceBarcode, stationCode: 'EDGE' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: orderCode, stationCode: 'EDGE' })
      .expect(401);

    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationToken}`)
      .set('X-Operator-Token', kioskWrongStationToken)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: pieceBarcode, stationCode: 'EDGE' })
      .expect(401);

    const afterCount = await prisma.productionScanLog.count({
      where: { barcode: { in: [pieceBarcode, orderCode] } },
    });
    expect(afterCount).toBe(beforeCount);
  });
});
