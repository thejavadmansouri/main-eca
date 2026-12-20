import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JwtStrategy } from '../auth/jwt.strategy';
import { RolesGuard } from '../auth/roles.guard';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { PostingService } from '../vouchers/posting.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { SheetReceiptsService } from './sheet-receipts.service';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPackingService } from './workshop-packing.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopVeneerService } from './workshop-veneer.service';

const TEST_JWT_SECRET = 'kardo-test-jwt-secret-key-at-least-32-chars-0504f07';

describe('05.04-F07 ShopFloorScan Identity & STAB-28 Guard (Prisma persistence mocked; real PostgreSQL DB NOT tested)', () => {
  let app: INestApplication;
  let jwtService: JwtService;
  let woodService: WoodIndustryService;
  let originalJwtSecret: string | undefined;

  let usersMap: Map<string, any>;
  let employeesMap: Map<string, any>;
  let cuttingPartsMap: Map<string, any>;
  let profilesMap: Map<string, any>;
  let offcutsMap: Map<string, any>;
  let ordersMap: Map<string, any>;
  let scanLogs: any[];

  let prismaMock: any;

  function signUserJwt(user: {
    id: string;
    username: string;
    role: Role;
    activeSessionId: string;
  }) {
    return jwtService.sign({
      sub: user.id,
      username: user.username,
      role: user.role,
      sid: user.activeSessionId,
    });
  }

  function signKioskJwt(
    params: {
      employeeId: string;
      linkedUserId?: string | null;
      stationUserId: string;
      personnelCode?: string;
      fullName?: string;
    },
    expiresIn: string | number = '1h',
  ) {
    return jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: params.employeeId,
        linkedUserId: params.linkedUserId ?? null,
        stationUserId: params.stationUserId,
        personnelCode: params.personnelCode ?? '',
        fullName: params.fullName ?? '',
      },
      { expiresIn: expiresIn as any },
    );
  }

  function resetSeedData() {
    usersMap = new Map<string, any>();
    employeesMap = new Map<string, any>();
    cuttingPartsMap = new Map<string, any>();
    profilesMap = new Map<string, any>();
    offcutsMap = new Map<string, any>();
    ordersMap = new Map<string, any>();
    scanLogs = [];

    usersMap.set('u-station-a', {
      id: 'u-station-a',
      username: 'station_saw_a',
      fullName: 'تبلت ایستگاه برش الف',
      role: Role.STAFF,
      canManageSite: false,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-a',
      avatarAssetId: null,
    });
    usersMap.set('u-station-b', {
      id: 'u-station-b',
      username: 'station_saw_b',
      fullName: 'تبلت ایستگاه برش ب',
      role: Role.STAFF,
      canManageSite: false,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-b',
      avatarAssetId: null,
    });
    usersMap.set('u-user-only-username', {
      id: 'u-user-only-username',
      username: 'ali_username_only',
      fullName: '',
      role: Role.STAFF,
      canManageSite: false,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-uonly',
      avatarAssetId: null,
    });
    usersMap.set('u-nameless', {
      id: 'u-nameless',
      username: '   ',
      fullName: '  ',
      role: Role.STAFF,
      canManageSite: false,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-nameless',
      avatarAssetId: null,
    });
    usersMap.set('u-op-a', {
      id: 'u-op-a',
      username: 'reza_op',
      fullName: 'رضا احمدی',
      role: Role.STAFF,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-opa',
    });
    usersMap.set('u-op-b', {
      id: 'u-op-b',
      username: 'mohsen_op',
      fullName: 'محسن کریمی',
      role: Role.STAFF,
      permissions: [],
      isActive: true,
      activeSessionId: 'sid-opb',
    });

    employeesMap.set('emp-a', {
      id: 'emp-a',
      personnelCode: '1001',
      firstName: 'رضا',
      lastName: 'احمدی',
      isActive: true,
      userId: 'u-op-a',
      user: usersMap.get('u-op-a'),
    });
    employeesMap.set('emp-b', {
      id: 'emp-b',
      personnelCode: '1002',
      firstName: 'محسن',
      lastName: 'کریمی',
      isActive: true,
      userId: 'u-op-b',
      user: usersMap.get('u-op-b'),
    });
    employeesMap.set('emp-unlinked', {
      id: 'emp-unlinked',
      personnelCode: '1003',
      firstName: 'سعید',
      lastName: 'مرادی',
      isActive: true,
      userId: null,
      user: null,
    });
    employeesMap.set('emp-code-only', {
      id: 'emp-code-only',
      personnelCode: 'OP-402',
      firstName: '',
      lastName: '',
      isActive: true,
      userId: null,
      user: null,
    });
    employeesMap.set('emp-empty-both', {
      id: 'emp-empty-both',
      personnelCode: '   ',
      firstName: '',
      lastName: '',
      isActive: true,
      userId: null,
      user: null,
    });

    const activeOrder = {
      id: 'ord-1',
      code: '59C01K',
      status: 'IN_PROGRESS',
      isPaused: false,
      lastPieceNumber: 2,
      customRoute: ['SAW', 'EDGE', 'QC_PACK'],
    };
    const draftOrder = {
      id: 'ord-draft',
      code: '59C02D',
      status: 'DRAFT',
      isPaused: false,
      lastPieceNumber: 1,
      customRoute: ['SAW', 'QC_PACK'],
    };
    const pausedOrder = {
      id: 'ord-paused',
      code: '59C03P',
      status: 'IN_PROGRESS',
      isPaused: true,
      lastPieceNumber: 1,
      customRoute: ['SAW', 'QC_PACK'],
    };
    ordersMap.set(activeOrder.id, activeOrder);
    ordersMap.set(draftOrder.id, draftOrder);
    ordersMap.set(pausedOrder.id, pausedOrder);

    cuttingPartsMap.set('part-1', {
      id: 'part-1',
      productionOrderId: 'ord-1',
      partName: 'دیواره چپ',
      materialType: 'MDF سفید ۱۶ میل',
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 1,
      barcode: '59C01K-R01',
      pieceBarcodes: ['59C01K-001'],
      pieceStartSeq: 1,
      pieceEndSeq: 1,
      pieceStatuses: [{ index: 1, pieceBarcode: '59C01K-001', status: 'PENDING', completedStations: [] }],
      status: 'PENDING',
      isCut: false,
      isEdged: false,
      isCncDone: false,
      isAssembled: false,
      currentStationCode: null,
      completedStations: [],
      productionOrder: activeOrder,
    });
    cuttingPartsMap.set('part-draft', {
      id: 'part-draft',
      productionOrderId: 'ord-draft',
      partName: 'قطعه پیش‌نویس',
      materialType: 'MDF',
      lengthMm: 500,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 1,
      barcode: '59C02D-R01',
      status: 'PENDING',
      productionOrder: draftOrder,
    });
    cuttingPartsMap.set('part-paused', {
      id: 'part-paused',
      productionOrderId: 'ord-paused',
      partName: 'قطعه متوقف',
      materialType: 'MDF',
      lengthMm: 500,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 1,
      barcode: '59C03P-R01',
      status: 'PENDING',
      productionOrder: pausedOrder,
    });

    profilesMap.set('prof-1', {
      id: 'prof-1',
      productionOrderId: 'ord-1',
      barcode: 'PRF-59C01K-01',
      title: 'پروفیل آلومینیوم فریم',
      status: 'PENDING',
    });
    profilesMap.set('prof-paused', {
      id: 'prof-paused',
      productionOrderId: 'ord-paused',
      barcode: 'PRF-PAUSED-01',
      title: 'پروفیل متوقف',
      status: 'PENDING',
    });

    offcutsMap.set('off-1', {
      id: 'off-1',
      barcode: 'OFF-59C01K-01',
      materialType: 'MDF سفید ۱۶ میل',
      lengthMm: 900,
      widthMm: 320,
      sourceOrderId: 'ord-1',
      consumedInOrderId: null,
      sourceOrder: { id: 'ord-1', code: '59C01K' },
    });
  }

  beforeAll(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = TEST_JWT_SECRET;
    resetSeedData();

    prismaMock = {
      user: {
        findUnique: jest.fn(async ({ where }: any) => usersMap.get(where?.id) ?? null),
      },
      employee: {
        findUnique: jest.fn(async ({ where }: any) => employeesMap.get(where?.id) ?? null),
      },
      cuttingListItem: {
        findUnique: jest.fn(async ({ where }: any) => {
          for (const p of cuttingPartsMap.values()) {
            if (where?.id && p.id === where.id) return p;
            if (where?.barcode && p.barcode === where.barcode) return p;
          }
          return null;
        }),
        findFirst: jest.fn(async ({ where }: any) => {
          for (const p of cuttingPartsMap.values()) {
            if (where?.pieceBarcodes?.has && Array.isArray(p.pieceBarcodes)) {
              if (p.pieceBarcodes.includes(where.pieceBarcodes.has)) return p;
            }
            if (Array.isArray(where?.OR)) {
              for (const cond of where.OR) {
                if ((cond.id && p.id === cond.id) || (cond.barcode && p.barcode === cond.barcode)) {
                  return p;
                }
              }
            }
          }
          return null;
        }),
        findMany: jest.fn(async ({ where }: any) => {
          return Array.from(cuttingPartsMap.values()).filter(
            (p) => !where?.productionOrderId || p.productionOrderId === where.productionOrderId,
          );
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const existing = cuttingPartsMap.get(where.id);
          const updated = { ...existing, ...data };
          cuttingPartsMap.set(where.id, updated);
          return updated;
        }),
      },
      woodOrderProfile: {
        findUnique: jest.fn(async ({ where }: any) => {
          for (const pr of profilesMap.values()) {
            if (where?.barcode && pr.barcode === where.barcode) return pr;
          }
          return null;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const existing = profilesMap.get(where.id);
          const updated = { ...existing, ...data };
          profilesMap.set(where.id, updated);
          return updated;
        }),
      },
      woodOffcut: {
        findUnique: jest.fn(async ({ where }: any) => {
          for (const off of offcutsMap.values()) {
            if (where?.barcode && off.barcode === where.barcode) return off;
          }
          return null;
        }),
      },
      productionOrder: {
        findUnique: jest.fn(async ({ where }: any) => ordersMap.get(where?.id) ?? null),
        findFirst: jest.fn(async ({ where }: any) => {
          for (const ord of ordersMap.values()) {
            if (where?.code && ord.code === where.code) return ord;
          }
          return null;
        }),
      },
      productionScanLog: {
        create: jest.fn(async ({ data }: any) => {
          const entry = { id: `scan-${scanLogs.length + 1}`, ...data };
          scanLogs.push(entry);
          return entry;
        }),
      },
    };

    const moduleRef = await Test.createTestingModule({
      imports: [
        PassportModule,
        JwtModule.register({ secret: TEST_JWT_SECRET }),
      ],
      controllers: [WoodIndustryController],
      providers: [
        JwtStrategy,
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: RolesGuard },
        { provide: PrismaService, useValue: prismaMock },
        WoodIndustryService,
        { provide: PostingService, useValue: {} },
        { provide: InventoryOperationService, useValue: {} },
        { provide: EventsGateway, useValue: { broadcast: jest.fn(), sendToUsers: jest.fn() } },
        { provide: SheetReceiptsService, useValue: {} },
        { provide: WorkshopSheetDeliveriesService, useValue: {} },
        { provide: WorkshopPackingService, useValue: {} },
        { provide: WorkshopTrackingService, useValue: {} },
        { provide: MaintenanceReminderService, useValue: {} },
        { provide: WorkshopCollaborationService, useValue: {} },
        { provide: WorkshopPaintService, useValue: {} },
        { provide: WorkshopVeneerService, useValue: {} },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    jwtService = moduleRef.get(JwtService);
    woodService = moduleRef.get(WoodIndustryService);
  });

  afterAll(async () => {
    if (app) await app.close();
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
  });

  beforeEach(() => {
    resetSeedData();
    jest.clearAllMocks();
  });

  it('05.04-F07 T06: without X-Operator-Token, records authenticated req.user fullName or username fallback', async () => {
    const tokenFull = signUserJwt(usersMap.get('u-station-a'));
    const res1 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${tokenFull}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });
    expect(res1.status).toBe(201);
    expect(scanLogs[0].operatorName).toBe('تبلت ایستگاه برش الف');

    const tokenUsernameOnly = signUserJwt(usersMap.get('u-user-only-username'));
    const res2 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${tokenUsernameOnly}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور کارگاه' });
    expect(res2.status).toBe(201);
    expect(scanLogs[1].operatorName).toBe('ali_username_only');
  });

  it('05.04-F07 T07: valid X-Operator-Token overrides station user identity regardless of client operatorName', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));
    const kioskJwt = signKioskJwt({
      employeeId: 'emp-a',
      linkedUserId: 'u-op-a',
      stationUserId: 'u-station-a',
      personnelCode: '1001',
      fullName: 'رضا احمدی',
    });

    const res = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', kioskJwt)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });

    expect(res.status).toBe(201);
    expect(scanLogs).toHaveLength(1);
    expect(scanLogs[0].operatorName).toBe('رضا احمدی');
  });

  it('05.04-F07 T08: rejects X-Operator-Token bound to a different stationUserId with 401 INVALID_OPERATOR_TOKEN', async () => {
    const stationBJwt = signUserJwt(usersMap.get('u-station-b'));
    const kioskJwtForStationA = signKioskJwt({
      employeeId: 'emp-a',
      linkedUserId: 'u-op-a',
      stationUserId: 'u-station-a',
      personnelCode: '1001',
      fullName: 'رضا احمدی',
    });

    const res = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationBJwt}`)
      .set('X-Operator-Token', kioskJwtForStationA)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe('INVALID_OPERATOR_TOKEN');
    expect(prismaMock.productionScanLog.create).not.toHaveBeenCalled();
  });

  it('05.04-F07 T09: handles kiosk operator without linkedUserId, empty name with personnelCode, and empty both -> 400 without station fallback', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));

    // 1. بدون linkedUserId با نام کامل
    const unlinkedJwt = signKioskJwt({
      employeeId: 'emp-unlinked',
      linkedUserId: null,
      stationUserId: 'u-station-a',
      personnelCode: '1003',
      fullName: 'سعید مرادی',
    });
    const res1 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', unlinkedJwt)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور کارگاه' });
    expect(res1.status).toBe(201);
    expect(scanLogs[0].operatorName).toBe('سعید مرادی');

    // 2. نام خالی با personnelCode معتبر -> کد پرسنلی ثبت شود، نه نام ایستگاه و نه مقدار کلاینت
    const codeOnlyJwt = signKioskJwt({
      employeeId: 'emp-code-only',
      linkedUserId: null,
      stationUserId: 'u-station-a',
      personnelCode: 'OP-402',
      fullName: '',
    });
    const res2 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', codeOnlyJwt)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });
    expect(res2.status).toBe(201);
    expect(scanLogs[1].operatorName).toBe('OP-402');

    // 3. نام و کد پرسنلی هر دو خالی -> 400 OPERATOR_IDENTITY_REQUIRED بدون fallback به ایستگاه
    const emptyBothJwt = signKioskJwt({
      employeeId: 'emp-empty-both',
      linkedUserId: null,
      stationUserId: 'u-station-a',
      personnelCode: '   ',
      fullName: '',
    });
    const res3 = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', emptyBothJwt)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(res3.status).toBe(400);
    expect(res3.body.error).toBe('OPERATOR_IDENTITY_REQUIRED');
    expect(scanLogs).toHaveLength(2);
  });

  it('05.04-F07 T10: rejects expired X-Operator-Token (401 INVALID_OPERATOR_TOKEN) and missing token with X-Kiosk-Operator-Required: 1 (401 OPERATOR_TOKEN_EXPIRED)', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));
    const expiredKioskJwt = signKioskJwt(
      {
        employeeId: 'emp-a',
        linkedUserId: 'u-op-a',
        stationUserId: 'u-station-a',
        personnelCode: '1001',
        fullName: 'رضا احمدی',
      },
      -10,
    );

    const resExpired = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', expiredKioskJwt)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });

    expect(resExpired.status).toBe(401);
    expect(resExpired.body.error).toBe('INVALID_OPERATOR_TOKEN');

    const resMissingRequired = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Kiosk-Operator-Required', '1')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });

    expect(resMissingRequired.status).toBe(401);
    expect(resMissingRequired.body.error).toBe('OPERATOR_TOKEN_EXPIRED');
    expect(prismaMock.productionScanLog.create).not.toHaveBeenCalled();
  });

  it('05.04-F07 T11: sequential scans switching from operator A to operator B record A then B', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));
    const kioskA = signKioskJwt({
      employeeId: 'emp-a',
      linkedUserId: 'u-op-a',
      stationUserId: 'u-station-a',
      personnelCode: '1001',
      fullName: 'رضا احمدی',
    });
    const kioskB = signKioskJwt({
      employeeId: 'emp-b',
      linkedUserId: 'u-op-b',
      stationUserId: 'u-station-a',
      personnelCode: '1002',
      fullName: 'محسن کریمی',
    });

    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', kioskA)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' })
      .expect(201);

    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', kioskB)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' })
      .expect(201);

    expect(scanLogs).toHaveLength(2);
    expect(scanLogs[0].operatorName).toBe('رضا احمدی');
    expect(scanLogs[1].operatorName).toBe('محسن کریمی');
  });

  it.each(['', '   ', 'اپراتور خط ۱', 'اپراتور کارگاه', 'نام جعلی کلاینت'])(
    '05.04-F07 T12: ignores spoofed/empty client operatorName (%p) and records authenticated identity',
    async (spoofedName) => {
      const stationJwt = signUserJwt(usersMap.get('u-station-a'));
      const kioskJwt = signKioskJwt({
        employeeId: 'emp-a',
        linkedUserId: 'u-op-a',
        stationUserId: 'u-station-a',
        personnelCode: '1001',
        fullName: 'رضا احمدی',
      });

      const res = await request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${stationJwt}`)
        .set('X-Operator-Token', kioskJwt)
        .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: spoofedName });

      expect(res.status).toBe(201);
      expect(scanLogs).toHaveLength(1);
      expect(scanLogs[0].operatorName).toBe('رضا احمدی');
    },
  );

  it('05.04-F07 T13: missing valid operator identity returns 400 OPERATOR_IDENTITY_REQUIRED with zero scanLog & zero state change', async () => {
    const namelessJwt = signUserJwt(usersMap.get('u-nameless'));

    const res = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${namelessJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });

    expect(res.status).toBe(400);
    expect(res.body.error).toBe('OPERATOR_IDENTITY_REQUIRED');
    expect(prismaMock.productionScanLog.create).not.toHaveBeenCalled();
    expect(prismaMock.cuttingListItem.update).not.toHaveBeenCalled();
    expect(cuttingPartsMap.get('part-1').isCut).toBe(false);

    // بررسی محافظ مستقیم سرویس
    await expect(
      woodService.processShopFloorScan({
        barcode: '59C01K-R01',
        stationCode: 'SAW',
        operatorName: '   ',
      }),
    ).rejects.toMatchObject({
      response: { error: 'OPERATOR_IDENTITY_REQUIRED' },
    });
    expect(prismaMock.productionScanLog.create).not.toHaveBeenCalled();
  });

  it.each([
    { branch: 'CUTTING_PART', barcode: '59C01K-R01', expectedStatus: 201, expectedSuccess: true },
    { branch: 'PROFILE_GLASS', barcode: 'PRF-59C01K-01', expectedStatus: 201, expectedSuccess: true },
    { branch: 'OFFCUT', barcode: 'OFF-59C01K-01', expectedStatus: 201, expectedSuccess: true },
    { branch: 'PRODUCTION_ORDER', barcode: '59C01K', expectedStatus: 201, expectedSuccess: true },
    { branch: 'UNKNOWN_BARCODE', barcode: 'UNKNOWN-99999', expectedStatus: 404, expectedSuccess: false },
  ])(
    '05.04-F07 T14: records authenticated operatorName in ProductionScanLog for branch $branch',
    async ({ barcode, expectedStatus, expectedSuccess }) => {
      const stationJwt = signUserJwt(usersMap.get('u-station-a'));
      const kioskJwt = signKioskJwt({
        employeeId: 'emp-b',
        linkedUserId: 'u-op-b',
        stationUserId: 'u-station-a',
        personnelCode: '1002',
        fullName: 'محسن کریمی',
      });

      const res = await request(app.getHttpServer())
        .post('/wood-industry/scan')
        .set('Authorization', `Bearer ${stationJwt}`)
        .set('X-Operator-Token', kioskJwt)
        .send({ barcode, stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });

      expect(res.status).toBe(expectedStatus);
      expect(scanLogs).toHaveLength(1);
      expect(scanLogs[0].operatorName).toBe('محسن کریمی');
      expect(scanLogs[0].isSuccess).toBe(expectedSuccess);
    },
  );

  it('05.04-F07 T15: preserves valid, unknown (404), DRAFT (400 ORDER_NOT_RELEASED_FOR_PRODUCTION), and isPaused (400) behavior', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));

    const draftRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C02D-R01', stationCode: 'SAW' });
    expect(draftRes.status).toBe(400);
    expect(draftRes.body.error).toBe('ORDER_NOT_RELEASED_FOR_PRODUCTION');

    const pausedRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C03P-R01', stationCode: 'SAW' });
    expect(pausedRes.status).toBe(400);

    const unknownRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: 'NO-SUCH-CODE', stationCode: 'SAW' });
    expect(unknownRes.status).toBe(404);

    const validRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(validRes.status).toBe(201);
    expect(validRes.body.isSuccess).toBe(true);
  });

  it('05.04-F07 T16: returns structured non-logout error codes (OPERATOR_TOKEN_EXPIRED, INVALID_OPERATOR_TOKEN, OPERATOR_IDENTITY_REQUIRED)', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));

    const missingKiosk = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Kiosk-Operator-Required', 'true')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(missingKiosk.status).toBe(401);
    expect(missingKiosk.body.error).toBe('OPERATOR_TOKEN_EXPIRED');

    const badKiosk = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', 'not-a-jwt')
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(badKiosk.status).toBe(401);
    expect(badKiosk.body.error).toBe('INVALID_OPERATOR_TOKEN');

    const namelessJwt = signUserJwt(usersMap.get('u-nameless'));
    const noIdentity = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${namelessJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(noIdentity.status).toBe(400);
    expect(noIdentity.body.error).toBe('OPERATOR_IDENTITY_REQUIRED');
  });

  it('05.04-F07 T17: ValidationPipe accepts both legacy payload (with operatorName) and new payload (without operatorName) while preserving response shape and rejecting unknown fields', async () => {
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));

    const legacyRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', operatorName: 'اپراتور خط ۱' });
    expect(legacyRes.status).toBe(201);
    expect(legacyRes.body).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      orderCode: '59C01K',
      totalOrderPieces: 2,
    });
    expect(legacyRes.body.part?.id).toBe('part-1');

    const newRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' });
    expect(newRes.status).toBe(201);
    expect(newRes.body).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      orderCode: '59C01K',
    });

    const extraFieldRes = await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW', unknownHack: 'x' });
    expect(extraFieldRes.status).toBe(400);
  });

  it('05.04-F07 T18: API recorded operatorName matches web KioskOperatorSwitchBar display precedence rule', async () => {
    // 1. اپراتور کیوسک با کد پرسنلی (نام خالی) -> OP-402
    const stationJwt = signUserJwt(usersMap.get('u-station-a'));
    const kioskCodeOnly = signKioskJwt({
      employeeId: 'emp-code-only',
      linkedUserId: null,
      stationUserId: 'u-station-a',
      personnelCode: 'OP-402',
      fullName: '',
    });
    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${stationJwt}`)
      .set('X-Operator-Token', kioskCodeOnly)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' })
      .expect(201);
    expect(scanLogs[0].operatorName).toBe('OP-402');

    // 2. کاربر احرازشده با username (نام خالی) -> ali_username_only
    const userOnlyJwt = signUserJwt(usersMap.get('u-user-only-username'));
    await request(app.getHttpServer())
      .post('/wood-industry/scan')
      .set('Authorization', `Bearer ${userOnlyJwt}`)
      .send({ barcode: '59C01K-R01', stationCode: 'SAW' })
      .expect(201);
    expect(scanLogs[1].operatorName).toBe('ali_username_only');
  });
});
