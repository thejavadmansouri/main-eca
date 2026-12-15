import './load-env';
import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';

import { PrismaService } from './prisma/prisma.service';
import { AppExceptionFilter } from './common/filters/app-exception.filter';
import { AuthService } from './auth/auth.service';

const PG_BIN_DIR = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const PSQL_BIN = existsSync(`${PG_BIN_DIR}\\psql.exe`) ? `${PG_BIN_DIR}\\psql.exe` : 'psql';
const PG_DUMP_BIN = existsSync(`${PG_BIN_DIR}\\pg_dump.exe`)
  ? `${PG_BIN_DIR}\\pg_dump.exe`
  : 'pg_dump';

const TEST_DB_NAME = 'warehouse_os_stab3_test';

function parseBaseDbUrl() {
  const raw = process.env.DATABASE_URL;
  if (!raw) {
    throw new Error('DATABASE_URL برای تست یکپارچه PostgreSQL تنظیم نشده است.');
  }
  const u = new URL(raw);
  const adminUrl = `${u.protocol}//${u.username}${u.password ? `:${u.password}` : ''}@${u.hostname}:${u.port || '5432'}/postgres`;
  const origCleanUrl = `${u.protocol}//${u.username}${u.password ? `:${u.password}` : ''}@${u.hostname}:${u.port || '5432'}${u.pathname}`;
  const testCleanUrl = `${u.protocol}//${u.username}${u.password ? `:${u.password}` : ''}@${u.hostname}:${u.port || '5432'}/${TEST_DB_NAME}`;
  const testPrismaUrl = `${testCleanUrl}?schema=public`;
  return { adminUrl, origCleanUrl, testCleanUrl, testPrismaUrl };
}

jest.setTimeout(90_000);

describe('Stabilization Stage 3 — Real AppModule + Real JWT + Real PostgreSQL (STAB-26, STAB-28, STAB-31)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalDbUrl: string | undefined;
  let originalLicenseId: string | undefined;
  let adminUrl: string;

  let stationStaffUser: any;
  let stationOtherUser: any;
  let stationManagerUser: any;
  let stationSalesUser: any;
  let stationAdminUser: any;
  let op1User: any;
  let op1Emp: any;
  let op2User: any;
  let op2Emp: any;
  let mgrOpUser: any;
  let mgrOpEmp: any;
  let salesOpUser: any;
  let salesOpEmp: any;
  let adminOpUser: any;
  let adminOpEmp: any;
  let rebindOrigUser: any;
  let rebindTargetUser: any;
  let rebindEmp: any;
  let inactiveOpUser: any;
  let inactiveOpEmp: any;
  let noUserEmp: any;
  let prodOrder: any;

  let stationStaffJwt: string;
  let stationOtherJwt: string;
  let stationManagerJwt: string;
  let stationSalesJwt: string;
  let stationAdminJwt: string;

  function signUserToken(u: { id: string; username: string; role: string; activeSessionId: string }) {
    return jwtService.sign({
      sub: u.id,
      username: u.username,
      role: u.role,
      sid: u.activeSessionId,
    });
  }

  beforeAll(async () => {
    originalDbUrl = process.env.DATABASE_URL;
    originalLicenseId = process.env.KARDO_LICENSE_COMPANY_ID;
    delete process.env.KARDO_LICENSE_COMPANY_ID;

    const urls = parseBaseDbUrl();
    adminUrl = urls.adminUrl;

    execFileSync(
      PSQL_BIN,
      [
        adminUrl,
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        `DROP DATABASE IF EXISTS "${TEST_DB_NAME}";`,
        '-c',
        `CREATE DATABASE "${TEST_DB_NAME}";`,
      ],
      { stdio: 'pipe' },
    );
    const schemaSql = execFileSync(
      PG_DUMP_BIN,
      ['--schema-only', '--no-owner', '--no-privileges', urls.origCleanUrl],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    execFileSync(PSQL_BIN, [urls.testCleanUrl, '-v', 'ON_ERROR_STOP=1'], {
      input: schemaSql,
      stdio: ['pipe', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024 * 1024,
    });

    process.env.DATABASE_URL = urls.testPrismaUrl;

    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { AppModule } = require('./app.module');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useWebSocketAdapter(new WsAdapter(app));
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    try {
      const scheduler = app.get(SchedulerRegistry);
      for (const name of scheduler.getCronJobs().keys()) {
        scheduler.getCronJob(name).stop();
      }
      for (const name of scheduler.getIntervals()) {
        clearInterval(scheduler.getInterval(name));
      }
    } catch {
      /* ignore */
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    const passwordHash = await argon2.hash('TestPass123!');
    const pinHash1 = await argon2.hash('2468');
    const pinHash2 = await argon2.hash('1357');
    const pinHashMgr = await argon2.hash('5555');
    const pinHashInactive = await argon2.hash('7777');
    const pinHashNoUser = await argon2.hash('8888');

    stationStaffUser = await prisma.user.create({
      data: {
        username: 'stab3_station_cnc',
        password: passwordHash,
        fullName: 'تبلت ایستگاه CNC',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-station-cnc',
      },
    });
    stationOtherUser = await prisma.user.create({
      data: {
        username: 'stab3_station_paint',
        password: passwordHash,
        fullName: 'تبلت ایستگاه رنگ',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-station-paint',
      },
    });
    stationManagerUser = await prisma.user.create({
      data: {
        username: 'stab3_station_mgr',
        password: passwordHash,
        fullName: 'تبلت مدیر کارگاه',
        role: Role.MANAGER,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-station-mgr',
      },
    });
    stationSalesUser = await prisma.user.create({
      data: {
        username: 'stab3_station_sales',
        password: passwordHash,
        fullName: 'تبلت فروش',
        role: Role.SALES,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-station-sales',
      },
    });
    stationAdminUser = await prisma.user.create({
      data: {
        username: 'stab3_station_admin',
        password: passwordHash,
        fullName: 'تبلت مدیرکل',
        role: Role.ADMIN,
        permissions: ['*'],
        isActive: true,
        activeSessionId: 'sid-station-admin',
      },
    });

    op1User = await prisma.user.create({
      data: {
        username: 'stab3_op_ali',
        password: passwordHash,
        fullName: 'علی برشکار',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-op-ali',
      },
    });
    op2User = await prisma.user.create({
      data: {
        username: 'stab3_op_reza',
        password: passwordHash,
        fullName: 'رضا مونتاژکار',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-op-reza',
      },
    });
    mgrOpUser = await prisma.user.create({
      data: {
        username: 'stab3_op_manager',
        password: passwordHash,
        fullName: 'سرپرست محمدی',
        role: Role.MANAGER,
        permissions: ['*'],
        isActive: true,
        activeSessionId: 'sid-op-mgr',
      },
    });
    inactiveOpUser = await prisma.user.create({
      data: {
        username: 'stab3_op_inactive',
        password: passwordHash,
        fullName: 'اپراتور موقت',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-op-inactive',
      },
    });
    salesOpUser = await prisma.user.create({
      data: {
        username: 'stab3_op_sales',
        password: passwordHash,
        fullName: 'کارشناس فروش',
        role: Role.SALES,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-op-sales',
      },
    });
    adminOpUser = await prisma.user.create({
      data: {
        username: 'stab3_op_admin',
        password: passwordHash,
        fullName: 'مدیر کل کاردو',
        role: Role.ADMIN,
        permissions: ['*'],
        isActive: true,
        activeSessionId: 'sid-op-admin',
      },
    });
    rebindOrigUser = await prisma.user.create({
      data: {
        username: 'stab3_rebind_orig',
        password: passwordHash,
        fullName: 'کاربر اولیه قبل از تغییر',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-rebind-orig',
      },
    });
    rebindTargetUser = await prisma.user.create({
      data: {
        username: 'stab3_rebind_target',
        password: passwordHash,
        fullName: 'کاربر جدید متصل‌شده',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-rebind-target',
      },
    });

    const dept = await prisma.department.create({
      data: { code: 'STAB3-PROD', name: 'کارگاه تولید مرحله ۳' },
    });

    op1Emp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-101',
        firstName: 'علی',
        lastName: 'برشکار',
        nationalId: '0031111111',
        mobile: '09123000001',
        jobTitle: 'اپراتور CNC',
        departmentId: dept.id,
        userId: op1User.id,
        isActive: true,
        kioskPinHash: pinHash1,
      },
    });
    op2Emp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-102',
        firstName: 'رضا',
        lastName: 'مونتاژکار',
        nationalId: '0032222222',
        mobile: '09123000002',
        jobTitle: 'اپراتور مونتاژ',
        departmentId: dept.id,
        userId: op2User.id,
        isActive: true,
        kioskPinHash: pinHash2,
      },
    });
    mgrOpEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-103',
        firstName: 'سرپرست',
        lastName: 'محمدی',
        nationalId: '0033333333',
        mobile: '09123000003',
        jobTitle: 'مدیر کارگاه',
        departmentId: dept.id,
        userId: mgrOpUser.id,
        isActive: true,
        kioskPinHash: pinHashMgr,
      },
    });
    inactiveOpEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-104',
        firstName: 'اپراتور',
        lastName: 'موقت',
        nationalId: '0034444444',
        mobile: '09123000004',
        jobTitle: 'اپراتور برش',
        departmentId: dept.id,
        userId: inactiveOpUser.id,
        isActive: true,
        kioskPinHash: pinHashInactive,
      },
    });
    noUserEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-105',
        firstName: 'حسین',
        lastName: 'بدون‌حساب',
        nationalId: '0035555555',
        mobile: '09123000005',
        jobTitle: 'کمک‌اپراتور',
        departmentId: dept.id,
        userId: null,
        isActive: true,
        kioskPinHash: pinHashNoUser,
      },
    });
    salesOpEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-106',
        firstName: 'سارا',
        lastName: 'فروشنده',
        nationalId: '0036666666',
        mobile: '09123000006',
        jobTitle: 'کارشناس فروش',
        departmentId: dept.id,
        userId: salesOpUser.id,
        isActive: true,
        kioskPinHash: await argon2.hash('3333'),
      },
    });
    adminOpEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-107',
        firstName: 'جواد',
        lastName: 'مدیرکل',
        nationalId: '0037777777',
        mobile: '09123000007',
        jobTitle: 'مدیر کل',
        departmentId: dept.id,
        userId: adminOpUser.id,
        isActive: true,
        kioskPinHash: await argon2.hash('4444'),
      },
    });
    rebindEmp = await prisma.employee.create({
      data: {
        personnelCode: 'STAB3-108',
        firstName: 'مهرداد',
        lastName: 'تغییرحساب',
        nationalId: '0038888888',
        mobile: '09123000008',
        jobTitle: 'اپراتور CNC',
        departmentId: dept.id,
        userId: rebindOrigUser.id,
        isActive: true,
        kioskPinHash: await argon2.hash('6666'),
      },
    });

    const prodProduct = await prisma.product.create({
      data: {
        sku: 'STAB3-PROD-1',
        name: 'کابینت تست مرحله ۳',
      },
    });
    const prodBom = await prisma.billOfMaterials.create({
      data: {
        code: 'STAB3-BOM-1',
        name: 'BOM تست مرحله ۳',
        productId: prodProduct.id,
      },
    });
    prodOrder = await prisma.productionOrder.create({
      data: {
        code: 'WO-STAB3-001',
        bomId: prodBom.id,
        productId: prodProduct.id,
        targetQuantity: 1,
        customerName: 'مشتری تست مرحله ۳',
        projectTitle: 'پروژه کیوسک',
        status: 'IN_PROGRESS',
      },
    });

    stationStaffJwt = signUserToken(stationStaffUser);
    stationOtherJwt = signUserToken(stationOtherUser);
    stationManagerJwt = signUserToken(stationManagerUser);
    stationSalesJwt = signUserToken(stationSalesUser);
    stationAdminJwt = signUserToken(stationAdminUser);
  });

  afterAll(async () => {
    try {
      if (app) await app.close();
    } finally {
      if (originalDbUrl !== undefined) {
        process.env.DATABASE_URL = originalDbUrl;
      }
      if (originalLicenseId !== undefined) {
        process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;
      } else {
        delete process.env.KARDO_LICENSE_COMPANY_ID;
      }
      if (adminUrl) {
        try {
          execFileSync(
            PSQL_BIN,
            [
              adminUrl,
              '-v',
              'ON_ERROR_STOP=1',
              '-c',
              `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${TEST_DB_NAME}' AND pid <> pg_backend_pid();`,
              '-c',
              `DROP DATABASE IF EXISTS "${TEST_DB_NAME}";`,
            ],
            { stdio: 'pipe' },
          );
        } catch {
          /* ignore */
        }
      }
    }
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-26 + STAB-31: پین اشتباه نباید ۴۰۱ بدهد + ارقام فارسی پذیرفته شوند
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-26 & STAB-31: wrong kiosk PIN returns 403 INVALID_KIOSK_PIN (never 401 logout), and Persian digits verify cleanly', async () => {
    const wrongRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: op1Emp.id, pin: '9999' });

    expect(wrongRes.status).toBe(403);
    expect(wrongRes.body?.error).toBe('INVALID_KIOSK_PIN');

    // ارقام فارسی (STAB-31)
    const persianOkRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: op1Emp.id, pin: '۲۴۶۸' });

    expect(persianOkRes.status).toBe(201);
    expect(persianOkRes.body?.operatorToken).toBeTruthy();
    expect(persianOkRes.body?.operator?.employeeId).toBe(op1Emp.id);
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-28 (a): ثبت خرابی، حافظه ایستگاه و تحویل شیفت با X-Operator-Token معتبر
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28: valid X-Operator-Token attributes defect, station memory, and shift handover/ack to the actual verified operators', async () => {
    const op1Res = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: op1Emp.id, pin: '2468' });
    expect(op1Res.status).toBe(201);
    const op1Token: string = op1Res.body.operatorToken;

    const op2Res = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: op2Emp.id, pin: '1357' });
    expect(op2Res.status).toBe(201);
    const op2Token: string = op2Res.body.operatorToken;

    // ۱. ثبت خرابی با توکن اپراتور اول (علی) روی تبلت مشترک ایستگاه CNC
    const defectRes = await request(app.getHttpServer())
      .post('/wood-industry/defects')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', op1Token)
      .send({
        productionOrderId: prodOrder.id,
        discoveryStationCode: 'ASSEMBLY',
        originStationCode: 'CUTTING',
        symptomCode: 'DIMENSION_ERROR',
        severity: 'MEDIUM',
        description: 'خطای ابعاد برش روی تبلت مشترک',
      });
    expect(defectRes.status).toBe(201);
    expect(defectRes.body?.reporterUserId).toBe(op1User.id);
    expect(defectRes.body?.reporterUserId).not.toBe(stationStaffUser.id);

    // ۲. ثبت یادداشت حافظه ایستگاه با توکن اپراتور اول
    const memRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', op1Token)
      .send({
        stationCode: 'CUTTING',
        entryType: 'MACHINE_TIP',
        title: 'نکته کالیبراسیون تیغه',
        content: 'پیش از برش ورق ۱۶ میل، گونیا بررسی شود.',
      });
    expect(memRes.status).toBe(201);
    expect(memRes.body?.authorUserId).toBe(op1User.id);

    // ۳. ثبت تحویل شیفت توسط اپراتور ۱ (علی) و تأیید آن توسط اپراتور ۲ (رضا) روی همان تبلت مشترک
    const handoverRes = await request(app.getHttpServer())
      .post('/wood-industry/shift-handovers')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', op1Token)
      .send({
        stationCode: 'CUTTING',
        shiftDate: '2026-12-15',
        shiftCode: 'MORNING',
        wipSummary: 'تحویل ۳ ورق نیمه‌تمام به شیفت عصر',
      });
    expect(handoverRes.status).toBe(201);
    expect(handoverRes.body?.outgoingUserId).toBe(op1User.id);

    const ackRes = await request(app.getHttpServer())
      .patch(`/wood-industry/shift-handovers/${handoverRes.body.id}/acknowledge`)
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', op2Token);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body?.acknowledgedById).toBe(op2User.id);
    expect(ackRes.body?.status).toBe('ACKNOWLEDGED');
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-28 (b): رد توکن جعلی، منقضی، ایستگاه دیگر و کارمند غیرفعال
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28: rejects forged, expired, cross-station, and deactivated-employee X-Operator-Token with 401 INVALID_OPERATOR_TOKEN', async () => {
    // توکن جعلی
    const forgedRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', 'forged.invalid.jwt')
      .send({
        stationCode: 'CUTTING',
        entryType: 'MACHINE_TIP',
        title: 'تست جعلی',
        content: 'نباید ثبت شود',
      });
    expect(forgedRes.status).toBe(401);
    expect(forgedRes.body?.error).toBe('INVALID_OPERATOR_TOKEN');

    // توکن منقضی
    const expiredToken = jwtService.sign(
      {
        typ: 'kiosk_operator',
        sub: op1Emp.id,
        linkedUserId: op1User.id,
        stationUserId: stationStaffUser.id,
        personnelCode: op1Emp.personnelCode,
        fullName: 'علی برشکار',
      },
      { expiresIn: -10 },
    );
    const expiredRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', expiredToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'MACHINE_TIP',
        title: 'تست منقضی',
        content: 'نباید ثبت شود',
      });
    expect(expiredRes.status).toBe(401);
    expect(expiredRes.body?.error).toBe('INVALID_OPERATOR_TOKEN');

    // توکن صادرشده برای ایستگاه CNC روی ایستگاه رنگ (cross-station replay)
    const op1Res = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: op1Emp.id, pin: '2468' });
    const crossStationRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationOtherJwt}`)
      .set('X-Operator-Token', op1Res.body.operatorToken)
      .send({
        stationCode: 'PAINT',
        entryType: 'MACHINE_TIP',
        title: 'تست ایستگاه دیگر',
        content: 'نباید ثبت شود',
      });
    expect(crossStationRes.status).toBe(401);
    expect(crossStationRes.body?.error).toBe('INVALID_OPERATOR_TOKEN');

    // اپراتوری که پس از دریافت توکن، پرونده‌اش غیرفعال شده است
    const tempOpRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: inactiveOpEmp.id, pin: '7777' });
    expect(tempOpRes.status).toBe(201);

    await prisma.employee.update({
      where: { id: inactiveOpEmp.id },
      data: { isActive: false },
    });

    const deactivatedRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', tempOpRes.body.operatorToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'MACHINE_TIP',
        title: 'تست اپراتور غیرفعال',
        content: 'نباید ثبت شود',
      });
    expect(deactivatedRes.status).toBe(401);
    expect(deactivatedRes.body?.error).toBe('INVALID_OPERATOR_TOKEN');
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-28 (c): منع ارتقای مجوز (Privilege Escalation) و ایزوله‌سازی غیرکارگاهی
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28: prevents privilege escalation in both directions, keeps non-workshop routes bound to Bearer user, and allows PIN switch with stale token', async () => {
    // ۱. مدیر روی تبلت STAFF پین بزند → نباید به کنترل‌سنتر مدیریتی دسترسی بگیرد (403)
    const mgrOnStaffRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .send({ employeeId: mgrOpEmp.id, pin: '5555' });
    expect(mgrOnStaffRes.status).toBe(201);

    const escalatedRes = await request(app.getHttpServer())
      .get('/wood-industry/control-center')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', mgrOnStaffRes.body.operatorToken);
    expect(escalatedRes.status).toBe(403);

    // ۲. اپراتور STAFF روی تبلت MANAGER پین بزند → نباید عملیات مدیریتی را به‌نام مدیر انجام دهد (403)
    const staffOnMgrRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationManagerJwt}`)
      .send({ employeeId: op1Emp.id, pin: '2468' });
    expect(staffOnMgrRes.status).toBe(201);

    const downgradedRes = await request(app.getHttpServer())
      .get('/wood-industry/control-center')
      .set('Authorization', `Bearer ${stationManagerJwt}`)
      .set('X-Operator-Token', staffOnMgrRes.body.operatorToken);
    expect(downgradedRes.status).toBe(403);

    // ۳. مسیر غیرکارگاهی (/auth/me) همچنان هویت Bearer ایستگاه را برمی‌گرداند و نباید جایگزین شود
    const meRes = await request(app.getHttpServer())
      .get('/auth/me')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', mgrOnStaffRes.body.operatorToken);
    expect(meRes.status).toBe(200);
    expect(meRes.body?.userId).toBe(stationStaffUser.id);

    // ۴. هدر X-Operator-Token منقضی/نامعتبر نباید مانع تعویض پین روی /auth/kiosk/verify-pin شود
    const switchWithStaleRes = await request(app.getHttpServer())
      .post('/auth/kiosk/verify-pin')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', 'expired.or.stale.token')
      .send({ employeeId: noUserEmp.id, pin: '8888' });
    expect(switchWithStaleRes.status).toBe(201);

    // ۵. کارمند بدون User متصل (userId = null): باید با FK ایستگاه بدون خطای 500 ثبت شود
    const noUserMemRes = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', switchWithStaleRes.body.operatorToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'یادداشت اپراتور بدون حساب',
        content: 'باید بدون خطای FK ثبت شود.',
      });
    expect(noUserMemRes.status).toBe(201);
    expect(noUserMemRes.body?.authorUserId).toBe(stationStaffUser.id);
  });

  // ════════════════════════════════════════════════════════════════════════
  // تکمیلی STAB-28 (مورد ۱ و ۲): تفکیک واقعی STAFF و SALES در HTTP/PostgreSQL
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28 Addendum: SALES operator on STAFF station is denied (403) on workshop-only routes but allowed on shared routes', async () => {
    const authService = app.get(AuthService);
    const salesOnStaffPin = await authService.verifyKioskPin(
      stationStaffUser.id,
      salesOpEmp.id,
      '3333',
    );

    // مسیر اختصاصی کارگاه (@Roles(ADMIN, MANAGER, STAFF)): SALES روی تبلت STAFF باید ۴۰۳ بگیرد
    const deniedWorkshop = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', salesOnStaffPin.operatorToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'نباید توسط SALES ثبت شود',
        content: 'فروشنده مجوز ثبت یادداشت ایستگاه کارگاه ندارد.',
      });
    expect(deniedWorkshop.status).toBe(403);

    // مسیر مشترک (@Roles(ADMIN, MANAGER, STAFF, SALES)): هر دو نقش مجازند -> ۲۰۰
    const allowedShared = await request(app.getHttpServer())
      .get('/wood-industry/order-drafts')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', salesOnStaffPin.operatorToken);
    expect(allowedShared.status).toBe(200);

    // ادمین روی تبلت STAFF نباید به کنترل‌سنتر مدیریتی برسد (403)، اما ادمین روی تبلت ADMIN مجاز است (200)
    const adminOnStaffPin = await authService.verifyKioskPin(
      stationStaffUser.id,
      adminOpEmp.id,
      '4444',
    );
    const adminOnStaffDenied = await request(app.getHttpServer())
      .get('/wood-industry/control-center')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', adminOnStaffPin.operatorToken);
    expect(adminOnStaffDenied.status).toBe(403);

    const adminOnAdminPin = await authService.verifyKioskPin(
      stationAdminUser.id,
      adminOpEmp.id,
      '4444',
    );
    const adminOnAdminAllowed = await request(app.getHttpServer())
      .get('/wood-industry/control-center')
      .set('Authorization', `Bearer ${stationAdminJwt}`)
      .set('X-Operator-Token', adminOnAdminPin.operatorToken);
    expect(adminOnAdminAllowed.status).toBe(200);

    // تبلت SALES نمی‌تواند به مسیر کارگاهی دسترسی داشته باشد
    const salesStationDenied = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationSalesJwt}`)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'تست تبلت فروش',
        content: 'نباید مجاز باشد',
      });
    expect(salesStationDenied.status).toBe(403);
  });

  // ════════════════════════════════════════════════════════════════════════
  // تکمیلی STAB-28 (مورد ۳): انقضای توکن در میانهٔ شیفت (عدم بازگشت خاموش به ایستگاه)
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28 Addendum: workshop mutations with X-Kiosk-Operator-Required and missing/expired token are rejected with 401 OPERATOR_TOKEN_EXPIRED', async () => {
    const blockedWrite = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Kiosk-Operator-Required', '1')
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'ثبت پس از انقضای توکن',
        content: 'نباید بی‌صدا به نام ایستگاه ثبت شود.',
      });
    expect(blockedWrite.status).toBe(401);
    expect(blockedWrite.body?.error).toBe('OPERATOR_TOKEN_EXPIRED');

    // مسیرهای خواندنی/احراز پین همچنان باز می‌مانند تا اپراتور دوباره پین بزند
    const opsList = await request(app.getHttpServer())
      .get('/auth/kiosk/operators')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Kiosk-Operator-Required', '1');
    expect(opsList.status).toBe(200);
  });

  // ════════════════════════════════════════════════════════════════════════
  // تکمیلی STAB-28 (مورد ۴): تغییر حساب کاربری متصل به کارمند وسط شیفت
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-28 Addendum: rebinding or unlinking Employee.userId mid-shift immediately invalidates previous X-Operator-Token', async () => {
    const authService = app.get(AuthService);
    // ۱. صدور توکن در حالت اتصال به rebindOrigUser (بدون برخورد به محدودیت ۱۰ درخواست/دقیقه IP لوکال)
    const pinRes = await authService.verifyKioskPin(
      stationStaffUser.id,
      rebindEmp.id,
      '6666',
    );
    const oldToken: string = pinRes.operatorToken;

    // ۲. تغییر اتصال حساب کارمند وسط شیفت به rebindTargetUser
    await prisma.employee.update({
      where: { id: rebindEmp.id },
      data: { userId: rebindTargetUser.id },
    });

    const afterRebind = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', oldToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'ثبت با توکن قبل از تغییر حساب',
        content: 'نباید به نام حساب جدید ثبت شود.',
      });
    expect(afterRebind.status).toBe(401);
    expect(afterRebind.body?.error).toBe('INVALID_OPERATOR_TOKEN');

    // ۳. تأیید مجدد پین با حساب جدید → باید موفق شود و به نام حساب جدید ثبت شود
    const freshPinRes = await authService.verifyKioskPin(
      stationStaffUser.id,
      rebindEmp.id,
      '6666',
    );
    const freshToken: string = freshPinRes.operatorToken;

    const afterReverify = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', freshToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'ثبت پس از تأیید مجدد پین',
        content: 'باید به نام حساب جدید ثبت شود.',
      });
    expect(afterReverify.status).toBe(201);
    expect(afterReverify.body?.authorUserId).toBe(rebindTargetUser.id);

    // ۴. قطع اتصال حساب کارمند (userId -> null) → توکن قبلی مجدداً باید باطل شود
    await prisma.employee.update({
      where: { id: rebindEmp.id },
      data: { userId: null },
    });
    const afterUnlink = await request(app.getHttpServer())
      .post('/wood-industry/station-memory')
      .set('Authorization', `Bearer ${stationStaffJwt}`)
      .set('X-Operator-Token', freshToken)
      .send({
        stationCode: 'CUTTING',
        entryType: 'EXPERIENCE',
        title: 'ثبت پس از قطع اتصال حساب',
        content: 'باید ۴۰۱ بگیرد.',
      });
    expect(afterUnlink.status).toBe(401);
    expect(afterUnlink.body?.error).toBe('INVALID_OPERATOR_TOKEN');
  });
});
