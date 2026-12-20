import './load-env';
import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';

import { PrismaService } from './prisma/prisma.service';
import { AppExceptionFilter } from './common/filters/app-exception.filter';

const PG_BIN_DIR = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const PSQL_BIN = existsSync(`${PG_BIN_DIR}\\psql.exe`) ? `${PG_BIN_DIR}\\psql.exe` : 'psql';
const PG_DUMP_BIN = existsSync(`${PG_BIN_DIR}\\pg_dump.exe`)
  ? `${PG_BIN_DIR}\\pg_dump.exe`
  : 'pg_dump';

const TEST_DB_NAME = 'warehouse_os_stab2_test';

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

describe('Stabilization Stage 2 — Real AppModule + Real JWT + Real PostgreSQL (STAB-13..STAB-25)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalDbUrl: string | undefined;
  let originalLicenseId: string | undefined;
  let adminUrl: string;

  // شناسه‌ها و توکن‌های کاربران واقعی ساخته‌شده در PostgreSQL آزمایشی
  let workerUser: any;
  let workerEmp: any;
  let mgr1User: any;
  let mgr1Emp: any;
  let mgr2User: any;
  let hrOnlyUser: any;
  let treasuryUser: any;
  let inactiveUser: any;
  let dept: any;
  let prodOrder: any;

  let workerToken: string;
  let mgr1Token: string;
  let mgr2Token: string;
  let hrOnlyToken: string;
  let treasuryToken: string;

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

    // ساخت دیتابیس موقت ایزوله و کلون صرفاً اسکیما (بدون کوچک‌ترین تغییر روی دیتابیس اصلی)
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

    // بارگذاری AppModule واقعی پس از تنظیم DATABASE_URL روی دیتابیس آزمایشی
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { AppModule } = require('./app.module');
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

    // متوقف‌کردن کرون‌ها/اینتروال‌های زمان‌بندی‌شده تا Jest تمیز خارج شود
    try {
      const sched = app.get(SchedulerRegistry);
      for (const name of sched.getCronJobs().keys()) {
        sched.getCronJob(name).stop();
      }
      for (const name of sched.getIntervals()) {
        clearInterval(sched.getInterval(name));
      }
    } catch {
      /* اختیاری */
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    // Seed واقعی در دیتابیس موقت
    mgr1User = await prisma.user.create({
      data: {
        username: 'stab2_mgr1',
        password: 'hash-not-used',
        fullName: 'مدیر یک',
        role: Role.MANAGER,
        permissions: ['hr:view', 'hr:approve', 'hr:manage', 'office:manage', 'workshop:supervisor'],
        isActive: true,
        activeSessionId: 'sid-mgr1',
      },
    });
    mgr2User = await prisma.user.create({
      data: {
        username: 'stab2_mgr2',
        password: 'hash-not-used',
        fullName: 'مدیر دو',
        role: Role.MANAGER,
        permissions: ['hr:view', 'hr:approve', 'hr:manage', 'office:manage', 'workshop:supervisor'],
        isActive: true,
        activeSessionId: 'sid-mgr2',
      },
    });
    hrOnlyUser = await prisma.user.create({
      data: {
        username: 'stab2_hr_only',
        password: 'hash-not-used',
        fullName: 'مسئول کارگزینی بدون خزانه',
        role: Role.STAFF,
        permissions: ['hr:view', 'hr:approve', 'hr:manage'],
        isActive: true,
        activeSessionId: 'sid-hr-only',
      },
    });
    treasuryUser = await prisma.user.create({
      data: {
        username: 'stab2_treasury',
        password: 'hash-not-used',
        fullName: 'مسئول پرداخت خزانه',
        role: Role.STAFF,
        permissions: ['treasury:payroll_pay'],
        isActive: true,
        activeSessionId: 'sid-treasury',
      },
    });
    workerUser = await prisma.user.create({
      data: {
        username: 'stab2_worker',
        password: 'hash-not-used',
        fullName: 'اپراتور کارگاه',
        role: Role.STAFF,
        permissions: [],
        isActive: true,
        activeSessionId: 'sid-worker',
      },
    });
    inactiveUser = await prisma.user.create({
      data: {
        username: 'stab2_inactive',
        password: 'hash-not-used',
        fullName: 'کاربر غیرفعال',
        role: Role.STAFF,
        permissions: [],
        isActive: false,
        activeSessionId: null,
      },
    });

    dept = await prisma.department.create({
      data: {
        code: 'WOOD',
        name: 'واحد تولید چوب',
        managerUserId: mgr1User.id,
      },
    });

    workerEmp = await prisma.employee.create({
      data: {
        personnelCode: 'EMP-9001',
        nationalId: '0011223344',
        mobile: '09120000001',
        jobTitle: 'اپراتور برش',
        firstName: 'اپراتور',
        lastName: 'کارگاه',
        departmentId: dept.id,
        userId: workerUser.id,
        isActive: true,
      },
    });
    mgr1Emp = await prisma.employee.create({
      data: {
        personnelCode: 'EMP-9002',
        nationalId: '0011223355',
        mobile: '09120000002',
        jobTitle: 'مدیر تولید',
        firstName: 'مدیر',
        lastName: 'یک',
        departmentId: dept.id,
        userId: mgr1User.id,
        isActive: true,
      },
    });

    const seedProduct = await prisma.product.create({
      data: {
        name: 'کابینت تست تثبیت ۲',
        sku: 'SKU-STAB2-01',
      },
    });
    const seedBom = await prisma.billOfMaterials.create({
      data: {
        code: 'BOM-STAB2-01',
        name: 'فرمول ساخت تست تثبیت ۲',
        productId: seedProduct.id,
      },
    });
    prodOrder = await prisma.productionOrder.create({
      data: {
        code: 'WO-STAB2-01',
        bomId: seedBom.id,
        productId: seedProduct.id,
        targetQuantity: 1,
        projectTitle: 'سفارش تست تثبیت ۲',
        status: 'IN_PROGRESS',
      },
    });

    workerToken = signUserToken(workerUser);
    mgr1Token = signUserToken(mgr1User);
    mgr2Token = signUserToken(mgr2User);
    hrOnlyToken = signUserToken(hrOnlyUser);
    treasuryToken = signUserToken(treasuryUser);
  });

  afterAll(async () => {
    try {
      if (app) await app.close();
    } catch {
      /* ignore */
    }
    if (originalDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDbUrl;
    if (originalLicenseId === undefined) delete process.env.KARDO_LICENSE_COMPANY_ID;
    else process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;

    if (adminUrl) {
      try {
        execFileSync(
          PSQL_BIN,
          [
            adminUrl,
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
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-13 & STAB-17: همگام‌سازی اتمیک کارتابل <-> مرخصی و مساعده + Rollback + همزمانی ۲ مدیر
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-13: تأیید مرخصی از کارتابل (/office/requests/:id/decide) و لغو مساعده (/cancel) باید اتمیک روی EmployeeLeave و SalaryAdvance اعمال شوند', async () => {
    // ۱. ثبت مرخصی با workflow توسط کارگر (JWT واقعی)
    const submitLeave = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        leaveType: 'DAILY',
        startDate: '2026-12-20T00:00:00.000Z',
        endDate: '2026-12-20T00:00:00.000Z',
        reason: 'تست STAB-13',
        idempotencyKey: 'stab13-leave-1',
      });
    expect(submitLeave.status).toBe(201);
    const leaveId = submitLeave.body.leave.id;
    const reqId = submitLeave.body.adminRequest.id;
    expect(reqId).toBeTruthy();

    // ۲. مدیر مستقیماً از کارتابل (/office/requests/:id/decide) تأیید می‌کند
    const kartablApprove = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ action: 'APPROVE', expectedVersion: 1 });
    expect(kartablApprove.status).toBe(201);

    // ۳. در PostgreSQL واقعی باید EmployeeLeave هم APPROVED شده باشد (بدون ماندن در PENDING!)
    const dbLeave = await prisma.employeeLeave.findUnique({ where: { id: leaveId } });
    expect(dbLeave?.status).toBe('APPROVED');
    expect(dbLeave?.approvedById).toBe(mgr1User.id);

    // ۴. ثبت مساعده و لغو آن از کارتابل (/office/requests/:id/cancel)
    const submitAdv = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        amount: 5_000_000,
        periodYear: 1405,
        periodMonth: 9,
        reason: 'تست لغو کارتابل',
        idempotencyKey: 'stab13-adv-1',
      });
    expect(submitAdv.status).toBe(201);
    const advId = submitAdv.body.advance.id;
    const advReqId = submitAdv.body.adminRequest.id;

    const cancelRes = await request(app.getHttpServer())
      .post(`/office/requests/${advReqId}/cancel`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({ reason: 'انصراف کارمند' });
    expect(cancelRes.status).toBe(201);

    const dbAdv = await prisma.salaryAdvance.findUnique({ where: { id: advId } });
    expect(dbAdv?.status).toBe('REJECTED');
  });

  it('STAB-17: شکست مرحله همگام‌سازی مرخصی (تداخل همزمان) باعث Rollback کامل AdminRequest و AdminRequestStep می‌شود + همزمانی ۲ مدیر فقط یک برنده دارد', async () => {
    // الف) Rollback کامل تراکنش وقتی هنگام تأیید از کارتابل تداخل مرخصی رخ دهد
    const lvRes = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        leaveType: 'DAILY',
        startDate: '2026-12-25T00:00:00.000Z',
        endDate: '2026-12-25T00:00:00.000Z',
        reason: 'تست رول‌بک تراکنش',
        idempotencyKey: 'stab17-rollback-1',
      });
    expect(lvRes.status).toBe(201);
    const rbLeaveId = lvRes.body.leave.id;
    const rbReqId = lvRes.body.adminRequest.id;

    // درج یک مرخصی APPROVED متداخل روی همان روز برای شکست در همگام‌سازی HR داخل تراکنش
    const conflictLeave = await prisma.employeeLeave.create({
      data: {
        employeeId: workerEmp.id,
        leaveType: 'DAILY',
        startDate: new Date('2026-12-25T00:00:00.000Z'),
        endDate: new Date('2026-12-25T00:00:00.000Z'),
        days: 1,
        hours: 0,
        status: 'APPROVED',
      },
    });

    const failApprove = await request(app.getHttpServer())
      .post(`/office/requests/${rbReqId}/decide`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ action: 'APPROVE', expectedVersion: 1 });
    expect(failApprove.status).toBe(400);

    // در PostgreSQL واقعی باید AdminRequest و Step کاملاً رول‌بک شده و PENDING مانده باشند!
    const rbReqAfter = await prisma.adminRequest.findUnique({
      where: { id: rbReqId },
      include: { steps: true },
    });
    const rbLeaveAfter = await prisma.employeeLeave.findUnique({ where: { id: rbLeaveId } });
    expect(rbReqAfter?.status).toBe('PENDING');
    expect(rbReqAfter?.version).toBe(1);
    expect(rbReqAfter?.steps[0]?.status).toBe('PENDING');
    expect(rbLeaveAfter?.status).toBe('PENDING');

    await prisma.employeeLeave.delete({ where: { id: conflictLeave.id } });

    // ب) تصمیم هم‌زمان ۲ مدیر (یکی از کارتابل، یکی از HR) روی یک درخواست واقعی با مرحله ROLE:MANAGER
    const raceAdv = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        amount: 4_000_000,
        periodYear: 1405,
        periodMonth: 10,
        reason: 'تست همزمانی دو مدیر',
        idempotencyKey: 'stab17-race-1',
      });
    expect(raceAdv.status).toBe(201);
    const raceAdvId = raceAdv.body.advance.id;
    const raceReqId = raceAdv.body.adminRequest.id;
    // بازکردن مرحله برای هر دو مدیر (ROLE=MANAGER بدون approverUserId ثابت)
    await prisma.adminRequestStep.updateMany({
      where: { requestId: raceReqId },
      data: { approverUserId: null, approverRole: 'MANAGER' },
    });

    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post(`/office/requests/${raceReqId}/decide`)
        .set('Authorization', `Bearer ${mgr1Token}`)
        .send({ action: 'APPROVE', expectedVersion: 1 }),
      request(app.getHttpServer())
        .post(`/hr/advances/${raceAdvId}/decide`)
        .set('Authorization', `Bearer ${mgr2Token}`)
        .send({ action: 'APPROVE', expectedVersion: 1 }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const raceReqFinal = await prisma.adminRequest.findUnique({ where: { id: raceReqId } });
    const raceAdvFinal = await prisma.salaryAdvance.findUnique({ where: { id: raceAdvId } });
    expect(raceReqFinal?.status).toBe('APPROVED');
    expect(raceReqFinal?.version).toBe(2);
    expect(raceAdvFinal?.status).toBe('APPROVED');
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-14: بستن دورزدن مجوز، خودتأییدی، پرش PENDING->PAID و همگام‌سازی در مسیرهای قدیمی HR
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-14: مسیرهای قدیمی HR خودتأییدی و پرش PENDING->PAID را رد می‌کنند، پرداخت را به مجوز خزانه محدود می‌کنند و AdminRequest متصل را همگام می‌کنند', async () => {
    // ۱. خودتأییدی در مسیر قدیمی PATCH /hr/leaves/:id/status -> باید ۴۰۳ بدهد
    const mgrLeave = await prisma.employeeLeave.create({
      data: {
        employeeId: mgr1Emp.id,
        leaveType: 'DAILY',
        startDate: new Date('2026-12-28T00:00:00.000Z'),
        endDate: new Date('2026-12-28T00:00:00.000Z'),
        days: 1,
        hours: 0,
        status: 'PENDING',
      },
    });
    const selfLegacyLeave = await request(app.getHttpServer())
      .patch(`/hr/leaves/${mgrLeave.id}/status`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ status: 'APPROVED' });
    expect(selfLegacyLeave.status).toBe(403);

    // ۲. مساعده متصل به کارتابل: جلوگیری از پرش PENDING->PAID در مسیر قدیمی
    const advWorkflow = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        amount: 6_000_000,
        periodYear: 1405,
        periodMonth: 11,
        reason: 'تست تفکیک تایید و پرداخت',
        idempotencyKey: 'stab14-adv-1',
      });
    expect(advWorkflow.status).toBe(201);
    const advId = advWorkflow.body.advance.id;
    const advReqId = advWorkflow.body.adminRequest.id;

    const jumpToPaid = await request(app.getHttpServer())
      .patch(`/hr/advances/${advId}/status`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ status: 'PAID' });
    expect(jumpToPaid.status).toBe(400);

    // ۳. مسیر قدیمی PATCH /hr/advances/:id/status برای مساعده متصل به کارتابل مسدود است (06.05-F07)
    // و تأیید باید از مسیر گردش کار POST /hr/advances/:id/decide انجام شود
    const blockedLegacyOnLinked = await request(app.getHttpServer())
      .patch(`/hr/advances/${advId}/status`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ status: 'APPROVED' });
    expect(blockedLegacyOnLinked.status).toBe(400);

    const approveWorkflow = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/decide`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(approveWorkflow.status);

    const linkedReqAfter = await prisma.adminRequest.findUnique({ where: { id: advReqId } });
    expect(linkedReqAfter?.status).toBe('APPROVED');

    // ۴. تفکیک مجوز پرداخت خزانه: کاربر صرفاً hr:manage (بدون treasury:payroll_pay) نباید بتواند PAID ثبت کند!
    const hrOnlyPayNew = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/pay`)
      .set('Authorization', `Bearer ${hrOnlyToken}`)
      .send({ trackingCode: 'NO-TREASURY' });
    expect(hrOnlyPayNew.status).toBe(403);

    const unlinkedApprovedAdv = await prisma.salaryAdvance.create({
      data: {
        employeeId: workerEmp.id,
        amount: 4_000_000,
        periodYear: 1405,
        periodMonth: 11,
        paymentMethod: 'TRANSFER',
        status: 'APPROVED',
        approvedById: mgr1User.id,
        approvedAt: new Date(),
      },
    });
    const hrOnlyPayLegacy = await request(app.getHttpServer())
      .patch(`/hr/advances/${unlinkedApprovedAdv.id}/status`)
      .set('Authorization', `Bearer ${hrOnlyToken}`)
      .send({ status: 'PAID' });
    expect(hrOnlyPayLegacy.status).toBe(403);

    // ۵. کاربر دارای treasury:payroll_pay می‌تواند PAID ثبت کند (۲۰۰/۲۰۱)
    const treasuryPay = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/pay`)
      .set('Authorization', `Bearer ${treasuryToken}`)
      .send({ trackingCode: 'TRS-1405-01', paymentMethod: 'TRANSFER' });
    expect(treasuryPay.status).toBe(201);
    expect(treasuryPay.body.status).toBe('PAID');
    expect(treasuryPay.body.paidById).toBe(treasuryUser.id);
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-18: پیش‌فیلتر DB در listRequests، listCorrespondences و getKartabl (حجم بالا)
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-18: با وجود بیش از ۲۱۰ رکورد غیرمرتبط در دیتابیس، درخواست و نامه و کارتابل قدیمی‌تر کاربر نباید حذف خاموش شوند', async () => {
    const oldTime = new Date('2025-01-01T00:00:00.000Z');
    const targetReq = await prisma.adminRequest.create({
      data: {
        requestNumber: 'REQ-OLD-0001',
        category: 'GENERAL',
        title: 'درخواست قدیمی کارگر',
        confidentiality: 'NORMAL',
        priority: 'NORMAL',
        status: 'PENDING',
        currentStepOrder: 1,
        version: 1,
        requesterUserId: workerUser.id,
        createdAt: oldTime,
        updatedAt: oldTime,
        steps: {
          create: {
            stepOrder: 1,
            title: 'تأیید سرپرست',
            status: 'PENDING',
            approverKind: 'USER',
            approverUserId: mgr2User.id,
          },
        },
      },
    });

    const targetLetter = await prisma.correspondence.create({
      data: {
        registryNumber: 'SEC-OLD-0001',
        direction: 'INTERNAL',
        subject: 'نامه قدیمی کارگر',
        body: 'متن نامه قدیمی',
        confidentiality: 'CONFIDENTIAL',
        priority: 'NORMAL',
        status: 'REGISTERED',
        createdById: workerUser.id,
        senderUserId: workerUser.id,
        createdAt: oldTime,
        updatedAt: oldTime,
      },
    });

    // ساخت ۲۱۰ درخواست و ۲۱۰ مکاتبه جدیدتر مربوط به mgr1 تا از سقف take:200 قبلی عبور کند
    const bulkReqs = Array.from({ length: 210 }, (_, i) => ({
      requestNumber: `REQ-BULK-${String(i + 1).padStart(4, '0')}`,
      category: 'GENERAL',
      title: `درخواست انبوه ${i + 1}`,
      confidentiality: 'CONFIDENTIAL',
      priority: 'NORMAL',
      status: 'PENDING',
      currentStepOrder: 1,
      version: 1,
      requesterUserId: mgr1User.id,
    }));
    await prisma.adminRequest.createMany({ data: bulkReqs });

    const createdBulkReqs = await prisma.adminRequest.findMany({
      where: { requestNumber: { startsWith: 'REQ-BULK-' } },
      select: { id: true },
    });
    await prisma.adminRequestStep.createMany({
      data: createdBulkReqs.map((r) => ({
        requestId: r.id,
        stepOrder: 1,
        title: 'مرحله مدیر ۱',
        status: 'PENDING',
        approverKind: 'USER',
        approverUserId: mgr1User.id,
      })),
    });

    const bulkLetters = Array.from({ length: 210 }, (_, i) => ({
      registryNumber: `SEC-BULK-${String(i + 1).padStart(4, '0')}`,
      direction: 'INTERNAL',
      subject: `نامه انبوه ${i + 1}`,
      body: 'متن',
      confidentiality: 'CONFIDENTIAL',
      priority: 'NORMAL',
      status: 'REGISTERED',
      createdById: mgr1User.id,
      senderUserId: mgr1User.id,
    }));
    await prisma.correspondence.createMany({ data: bulkLetters });

    // بررسی دیده شدن درخواست قدیمی کارگر
    const reqList = await request(app.getHttpServer())
      .get('/office/requests?scope=all&limit=30')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(reqList.status).toBe(200);
    expect(reqList.body.items.some((r: any) => r.id === targetReq.id)).toBe(true);

    // بررسی دیده شدن نامه قدیمی کارگر
    const letterList = await request(app.getHttpServer())
      .get('/office/correspondence?limit=30')
      .set('Authorization', `Bearer ${workerToken}`);
    expect(letterList.status).toBe(200);
    expect(letterList.body.items.some((l: any) => l.id === targetLetter.id)).toBe(true);

    // بررسی دیده شدن مرحله قدیمی منتسب به mgr2 در کارتابل با وجود ۲۱۰ مرحله جدیدتر برای mgr1
    const kartablMgr2 = await request(app.getHttpServer())
      .get('/office/kartabl')
      .set('Authorization', `Bearer ${mgr2Token}`);
    expect(kartablMgr2.status).toBe(200);
    expect(
      kartablMgr2.body.pendingApprovals.some((a: any) => a.request.id === targetReq.id),
    ).toBe(true);
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-19 & STAB-20: شماره‌گذاری هم‌زمان و ثبت تکراری idempotent در PostgreSQL واقعی
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-19 & STAB-20: ۵ درخواست و ۵ مکاتبه هم‌زمان بدون P2002 شماره یکتا می‌گیرند و ۳ ارسال هم‌زمان با یک idempotencyKey فقط ۱ رکورد می‌سازند', async () => {
    const reqBatch = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app.getHttpServer())
          .post('/office/requests')
          .set('Authorization', `Bearer ${workerToken}`)
          .send({
            category: 'GENERAL',
            title: `درخواست هم‌زمان ${i + 1}`,
          }),
      ),
    );
    for (const r of reqBatch) expect(r.status).toBe(201);
    const uniqueReqNums = new Set(reqBatch.map((r) => r.body.requestNumber));
    expect(uniqueReqNums.size).toBe(5);

    const corrBatch = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app.getHttpServer())
          .post('/office/correspondence')
          .set('Authorization', `Bearer ${workerToken}`)
          .send({
            direction: 'INTERNAL',
            subject: `نامه هم‌زمان ${i + 1}`,
            body: 'متن تست هم‌زمانی دبیرخانه',
          }),
      ),
    );
    for (const c of corrBatch) expect(c.status).toBe(201);
    const uniqueRegNums = new Set(corrBatch.map((c) => c.body.registryNumber));
    expect(uniqueRegNums.size).toBe(5);
  });

  it('STAB-20: ۳ ارسال هم‌زمان با یک idempotencyKey بدون خطا فقط ۱ رکورد AdminRequest می‌سازند', async () => {
    const dupKey = 'stab20-concurrent-idem-key';
    const dupBatch = await Promise.all(
      Array.from({ length: 3 }, () =>
        request(app.getHttpServer())
          .post('/office/requests')
          .set('Authorization', `Bearer ${workerToken}`)
          .send({
            category: 'GENERAL',
            title: 'درخواست یکتا با کلید تکراری',
            idempotencyKey: dupKey,
          }),
      ),
    );
    for (const r of dupBatch) expect(r.status).toBe(201);
    const distinctIds = new Set(dupBatch.map((r) => r.body.id));
    expect(distinctIds.size).toBe(1);

    const dbCount = await prisma.adminRequest.count({ where: { idempotencyKey: dupKey } });
    expect(dbCount).toBe(1);
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-21 & STAB-22: اعتبارسنجی linkedRequestId و فعال‌بودن کاربران ارجاع مکاتبات
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-21 & STAB-22: اتصال نامه به درخواست ناموجود/محرمانه غیرمجاز و ارجاع به کاربر غیرفعال یا ناموجود باید رد شود', async () => {
    // درخواست محرمانه متعلق به mgr1 (کارگر حق مشاهده ندارد)
    const secretReq = await prisma.adminRequest.create({
      data: {
        requestNumber: 'REQ-SECRET-9999',
        category: 'GENERAL',
        title: 'درخواست کاملاً محرمانه مدیر',
        confidentiality: 'CONFIDENTIAL',
        priority: 'NORMAL',
        status: 'PENDING',
        currentStepOrder: 1,
        version: 1,
        requesterUserId: mgr1User.id,
      },
    });

    // STAB-21a: linkedRequestId ناموجود -> 404
    const missingLink = await request(app.getHttpServer())
      .post('/office/correspondence')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        direction: 'INTERNAL',
        subject: 'نامه با لینک ناموجود',
        body: 'متن',
        linkedRequestId: '00000000-0000-4000-8000-000000000099',
      });
    expect(missingLink.status).toBe(404);

    // STAB-21b: linkedRequestId محرمانه غیرمجاز -> 403
    const forbiddenLink = await request(app.getHttpServer())
      .post('/office/correspondence')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        direction: 'INTERNAL',
        subject: 'نامه با لینک محرمانه',
        body: 'متن',
        linkedRequestId: secretReq.id,
      });
    expect(forbiddenLink.status).toBe(403);
  });

  it('STAB-22: ارجاع مکاتبه به کاربر غیرفعال یا ناموجود باید ۴۰۰ برگرداند', async () => {
    const inactiveInit = await request(app.getHttpServer())
      .post('/office/correspondence')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        direction: 'INTERNAL',
        subject: 'نامه به کاربر غیرفعال',
        body: 'متن',
        initialReferToUserIds: [inactiveUser.id],
      });
    expect(inactiveInit.status).toBe(400);

    const validLetter = await request(app.getHttpServer())
      .post('/office/correspondence')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        direction: 'INTERNAL',
        subject: 'نامه معتبر',
        body: 'متن',
      });
    expect(validLetter.status).toBe(201);

    const badReferral = await request(app.getHttpServer())
      .post(`/office/correspondence/${validLetter.body.id}/refer`)
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        toUserIds: ['00000000-0000-4000-8000-000000000088'],
        instruction: 'بررسی شود',
      });
    expect(badReferral.status).toBe(400);
  });

  // ════════════════════════════════════════════════════════════════════════
  // STAB-23, STAB-24 & STAB-25: پرونده خرابی کارگاه + خلاصه HR + همزمانی شماره‌گذاری
  // ════════════════════════════════════════════════════════════════════════
  it('STAB-25: ۵ گزارش خرابی هم‌زمان بدون P2002 پنج شماره پرونده یکتا می‌گیرند', async () => {
    const defectBatch = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        request(app.getHttpServer())
          .post('/wood-industry/defects')
          .set('Authorization', `Bearer ${workerToken}`)
          .send({
            productionOrderId: prodOrder.id,
            discoveryStationCode: 'ASSEMBLY',
            originStationCode: 'CUTTING',
            symptomCode: 'DIMENSION_ERROR',
            description: `ایراد هم‌زمان شماره ${i + 1}`,
          }),
      ),
    );
    for (const d of defectBatch) expect(d.status).toBe(201);
    const uniqueDossierNums = new Set(defectBatch.map((d) => d.body.dossierNumber));
    expect(uniqueDossierNums.size).toBe(5);
  });

  it('STAB-23 & STAB-24: رد CONFIRMED بدون responsibleUserId و پاکسازی/عدم شمارش DISMISSED در خلاصه HR', async () => {
    const createdDef = await request(app.getHttpServer())
      .post('/wood-industry/defects')
      .set('Authorization', `Bearer ${workerToken}`)
      .send({
        productionOrderId: prodOrder.id,
        discoveryStationCode: 'ASSEMBLY',
        originStationCode: 'CUTTING',
        symptomCode: 'DIMENSION_ERROR',
        description: 'ایراد جهت تست STAB-23 و STAB-24',
      });
    expect(createdDef.status).toBe(201);
    const dossierId = createdDef.body.id;

    // STAB-24: ارسال attributionStatus=CONFIRMED بدون responsibleUserId و روی علت MACHINE -> باید ۴۰۰ بدهد
    const badConfirm = await request(app.getHttpServer())
      .patch(`/wood-industry/defects/${dossierId}/review`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({
        status: 'CONFIRMED',
        rootCause: 'MACHINE',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: null,
        hasEvidence: false,
        expectedVersion: 1,
      });
    expect(badConfirm.status).toBe(400);

    // تأیید معتبر با مدرک روی workerUser
    const validConfirm = await request(app.getHttpServer())
      .patch(`/wood-industry/defects/${dossierId}/review`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({
        status: 'CONFIRMED',
        rootCause: 'WORKMANSHIP',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: workerUser.id,
        evidenceSummary: 'بررسی سرپرست با عکس',
        hasEvidence: true,
        reworkMinutes: 45,
        expectedVersion: 1,
      });
    expect(validConfirm.status).toBe(200);

    // STAB-23: اصلاح وضعیت به DISMISSED باید انتساب فردی را پاک کند و در خلاصه HR هم صفر شود
    const dismissedRes = await request(app.getHttpServer())
      .patch(`/wood-industry/defects/${dossierId}/review`)
      .set('Authorization', `Bearer ${mgr1Token}`)
      .send({
        status: 'DISMISSED',
        rootCause: 'UNKNOWN',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: workerUser.id,
        disposition: 'DISMISSED',
        evidenceSummary: 'گزارش اشتباه بود',
        hasEvidence: true,
        expectedVersion: 2,
      });
    // یا 400 رد شود یا با پاکسازی کامل به NO_INDIVIDUAL_FAULT و responsibleUserId=null ذخیره شود؛
    // اما اصلاح استاندارد به DISMISSED + NO_INDIVIDUAL_FAULT یا حتی رکورد DISMISSED در DB نباید در خلاصه HR شمرده شود:
    if (dismissedRes.status === 200) {
      expect(dismissedRes.body.responsibleUserId).toBeNull();
      expect(dismissedRes.body.attributionStatus).toBe('NO_INDIVIDUAL_FAULT');
    } else {
      // اگر CONFIRMED روی DISMISSED رد شد، با NO_INDIVIDUAL_FAULT ردپرونده را ثبت کنیم
      expect(dismissedRes.status).toBe(400);
      const cleanDismiss = await request(app.getHttpServer())
        .patch(`/wood-industry/defects/${dossierId}/review`)
        .set('Authorization', `Bearer ${mgr1Token}`)
        .send({
          status: 'DISMISSED',
          rootCause: 'UNKNOWN',
          attributionStatus: 'NO_INDIVIDUAL_FAULT',
          responsibleUserId: null,
          disposition: 'DISMISSED',
          evidenceSummary: 'گزارش اشتباه بود',
          expectedVersion: 2,
        });
      expect(cleanDismiss.status).toBe(200);
    }

    // حتی اگر یک رکورد قدیمی DISMISSED با responsibleUserId در دیتابیس باشد، خلاصه HR نباید آن را بشمارد!
    await prisma.defectDossier.update({
      where: { id: dossierId },
      data: {
        status: 'DISMISSED',
        disposition: 'DISMISSED',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: workerUser.id,
        hasEvidence: true,
      },
    });

    const summaryRes = await request(app.getHttpServer())
      .get(`/hr/employees/${workerEmp.id}/summary`)
      .set('Authorization', `Bearer ${mgr1Token}`);
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.body.workloadAndQuality.data.confirmedDefectsCount).toBe(0);
  });
});
