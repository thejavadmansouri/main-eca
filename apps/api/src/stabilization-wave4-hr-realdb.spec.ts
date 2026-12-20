import './load-env';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { JwtService } from '@nestjs/jwt';
import { SchedulerRegistry } from '@nestjs/schedule';
import { Test } from '@nestjs/testing';
import { Role } from '@prisma/client';
import request from 'supertest';

import { PrismaService } from './prisma/prisma.service';
import { AppExceptionFilter } from './common/filters/app-exception.filter';

jest.setTimeout(120_000);

describe('Wave 4 Domain 06 — Real PostgreSQL Tests on kardo_iso_w4_t06 (06.05-F08, F11)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalLicenseId: string | undefined;

  let workerUser: any;
  let managerUser: any;
  let treasuryUser: any;
  let workerEmp: any;

  let workerJwt: string;
  let managerJwt: string;
  let treasuryJwt: string;

  beforeAll(async () => {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL برای تست یکپارچه PostgreSQL تنظیم نشده است.');
    }
    originalLicenseId = process.env.KARDO_LICENSE_COMPANY_ID;
    delete process.env.KARDO_LICENSE_COMPANY_ID;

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
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    try {
      const scheduler = app.get(SchedulerRegistry);
      for (const [name, job] of scheduler.getCronJobs()) {
        job.stop();
        scheduler.deleteCronJob(name);
      }
    } catch {
      /* optional */
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    await prisma.auditLog.deleteMany({});
    await prisma.salaryAdvance.deleteMany({});
    await prisma.payrollSlip.deleteMany({});
    await prisma.payrollPeriod.deleteMany({});
    await prisma.employeeLeave.deleteMany({});
    await prisma.employeeContract.deleteMany({});
    await prisma.adminRequestHistory.deleteMany({});
    await prisma.adminRequestStep.deleteMany({});
    await prisma.adminRequest.deleteMany({});
    await prisma.workflowStepTemplate.deleteMany({});
    await prisma.workflowTemplate.deleteMany({});
    await prisma.employee.deleteMany({});
    await prisma.user.deleteMany({});

    workerUser = await prisma.user.create({
      data: {
        username: 'w4_worker',
        password: 'hash-not-used',
        fullName: 'رضا کارگر',
        role: Role.STAFF,
        isActive: true,
        activeSessionId: 'sid-w4-worker',
      },
    });
    managerUser = await prisma.user.create({
      data: {
        username: 'w4_manager',
        password: 'hash-not-used',
        fullName: 'مدیر کارگزینی',
        role: Role.MANAGER,
        permissions: ['office:manage', 'hr:manage'],
        isActive: true,
        activeSessionId: 'sid-w4-mgr',
      },
    });
    treasuryUser = await prisma.user.create({
      data: {
        username: 'w4_treasury',
        password: 'hash-not-used',
        fullName: 'مسئول پرداخت خزانه',
        role: Role.MANAGER,
        permissions: ['hr:view', 'treasury:payroll_pay'],
        isActive: true,
        activeSessionId: 'sid-w4-treasury',
      },
    });

    workerEmp = await prisma.employee.create({
      data: {
        firstName: 'رضا',
        lastName: 'کارگر',
        nationalId: '0099887711',
        mobile: '09125551011',
        jobTitle: 'اپراتور CNC',
        personnelCode: 'W4-101',
        userId: workerUser.id,
        supervisorUserId: managerUser.id,
        isActive: true,
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_ADVANCE_W4',
        name: 'قالب مساعده موج ۴',
        category: 'HR_ADVANCE',
        isActive: true,
        steps: {
          create: [
            {
              stepOrder: 1,
              title: 'تأیید مدیر',
              approverKind: 'ROLE',
              approverRole: 'MANAGER',
            },
          ],
        },
      },
    });

    const sign = (u: any) =>
      jwtService.sign({
        sub: u.id,
        username: u.username,
        role: u.role,
        sid: u.activeSessionId,
      });

    workerJwt = sign(workerUser);
    managerJwt = sign(managerUser);
    treasuryJwt = sign(treasuryUser);
  });

  afterAll(async () => {
    if (originalLicenseId !== undefined) {
      process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;
    }
    if (app) {
      await app.close();
    }
  });

  it('06.05-F08a: blocks advance creation & payout (400/409) when employee PayrollSlip is PAID or PayrollPeriod is FINALIZED/PAID', async () => {
    const period8 = await prisma.payrollPeriod.create({
      data: {
        year: 1405,
        month: 8,
        title: 'حقوق آبان ۱۴۰۵',
        status: 'CALCULATED',
      },
    });

    // مساعده‌ای که قبل از پرداخت فیش تأیید شده ولی هنوز پرداخت نشده
    const preApproved = await prisma.salaryAdvance.create({
      data: {
        employeeId: workerEmp.id,
        amount: 10_000_000,
        periodYear: 1405,
        periodMonth: 8,
        paymentMethod: 'CARD',
        status: 'APPROVED',
        approvedById: managerUser.id,
        approvedAt: new Date(),
      },
    });

    // فیش ماه ۸ کارمند پرداخت (PAID) می‌شود
    await prisma.payrollSlip.create({
      data: {
        periodId: period8.id,
        employeeId: workerEmp.id,
        status: 'PAID',
        paidAt: new Date(),
      },
    });

    // ۱. ثبت مساعده جدید برای ماه ۸ (که فیش PAID دارد) باید مسدود شود (400/409)
    const beforeCount = await prisma.salaryAdvance.count();
    const createBlocked = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 15_000_000,
        periodYear: 1405,
        periodMonth: 8,
        paymentMethod: 'CARD',
        idempotencyKey: 'f08-locked-slip-create',
      });
    expect([400, 409]).toContain(createBlocked.status);
    expect(await prisma.salaryAdvance.count()).toBe(beforeCount);

    // ۲. پرداخت مساعده تأییدشده قبلی روی ماه ۸ (که فیش PAID دارد) باید مسدود شود (400/409)
    const payBlocked = await request(app.getHttpServer())
      .post(`/hr/advances/${preApproved.id}/pay`)
      .set('Authorization', `Bearer ${treasuryJwt}`)
      .send({ trackingCode: 'SHOULD-BLOCK-PAID-SLIP' });
    expect([400, 409]).toContain(payBlocked.status);

    const stillApproved = await prisma.salaryAdvance.findUnique({
      where: { id: preApproved.id },
    });
    expect(stillApproved?.status).toBe('APPROVED');
    expect(stillApproved?.paidById).toBeNull();

    // ۳. مسیر قدیمی PATCH /hr/advances/:id/status -> PAID نیز باید مسدود شود
    const legacyPayBlocked = await request(app.getHttpServer())
      .patch(`/hr/advances/${preApproved.id}/status`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ status: 'PAID' });
    expect([400, 403, 409]).toContain(legacyPayBlocked.status);

    // ۴. دوره ماه ۷ با وضعیت FINALIZED بدون نیاز به فیش PAID نیز باید ثبت و پرداخت را مسدود کند
    await prisma.payrollPeriod.create({
      data: {
        year: 1405,
        month: 7,
        title: 'حقوق مهر ۱۴۰۵',
        status: 'FINALIZED',
      },
    });
    const preApprovedM7 = await prisma.salaryAdvance.create({
      data: {
        employeeId: workerEmp.id,
        amount: 5_000_000,
        periodYear: 1405,
        periodMonth: 7,
        paymentMethod: 'TRANSFER',
        status: 'APPROVED',
        approvedById: managerUser.id,
        approvedAt: new Date(),
      },
    });

    const createFinalizedBlocked = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 5_000_000,
        periodYear: 1405,
        periodMonth: 7,
        paymentMethod: 'CARD',
        idempotencyKey: 'f08-finalized-period-create',
      });
    expect([400, 409]).toContain(createFinalizedBlocked.status);

    const payFinalizedBlocked = await request(app.getHttpServer())
      .post(`/hr/advances/${preApprovedM7.id}/pay`)
      .set('Authorization', `Bearer ${treasuryJwt}`)
      .send({ trackingCode: 'SHOULD-BLOCK-FINALIZED' });
    expect([400, 409]).toContain(payFinalizedBlocked.status);

    // ۵. ماه ۹ (دوره باز) همچنان مجاز است
    const openCreate = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 20_000_000,
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: 'CARD',
        idempotencyKey: 'f08-open-m9',
      });
    expect(openCreate.status).toBe(201);
  });

  it('06.05-F08b: GET /hr/advances supports page/limit pagination with max cap, returns paidBy info, and preserves array compatibility when omitted', async () => {
    const createdIds: string[] = [];
    for (let i = 1; i <= 5; i++) {
      const row = await prisma.salaryAdvance.create({
        data: {
          employeeId: workerEmp.id,
          amount: i * 1_000_000,
          periodYear: 1405,
          periodMonth: 10,
          paymentMethod: 'TRANSFER',
          status: i === 1 ? 'PAID' : 'PENDING',
          paidById: i === 1 ? treasuryUser.id : null,
          paidDate: i === 1 ? new Date() : null,
          trackingCode: i === 1 ? 'TRS-PAG-1' : null,
        },
      });
      createdIds.push(row.id);
    }

    // صفحه ۱ با limit=2
    const page1 = await request(app.getHttpServer())
      .get('/hr/advances?periodYear=1405&periodMonth=10&page=1&limit=2')
      .set('Authorization', `Bearer ${managerJwt}`);
    expect(page1.status).toBe(200);
    expect(Array.isArray(page1.body.items)).toBe(true);
    expect(page1.body.items).toHaveLength(2);
    expect(page1.body.total).toBe(5);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(2);
    expect(page1.body.totalPages).toBe(3);

    // صفحه ۳ (آخرین آیتم شامل paidBy)
    const page3 = await request(app.getHttpServer())
      .get('/hr/advances?periodYear=1405&periodMonth=10&page=3&limit=2')
      .set('Authorization', `Bearer ${managerJwt}`);
    expect(page3.status).toBe(200);
    expect(page3.body.items).toHaveLength(1);
    expect(page3.body.items[0].paidBy).toEqual({
      id: treasuryUser.id,
      fullName: 'مسئول پرداخت خزانه',
    });

    // سقف limit (max cap) روی مقادیر بسیار بزرگ
    const capped = await request(app.getHttpServer())
      .get('/hr/advances?periodYear=1405&periodMonth=10&page=1&limit=99999')
      .set('Authorization', `Bearer ${managerJwt}`);
    expect(capped.status).toBe(200);
    expect(capped.body.limit).toBeLessThanOrEqual(200);

    // سازگاری عقب‌رو بدون page/limit -> آرایه مستقیم با paidBy
    const legacyList = await request(app.getHttpServer())
      .get('/hr/advances?periodYear=1405&periodMonth=10')
      .set('Authorization', `Bearer ${managerJwt}`);
    expect(legacyList.status).toBe(200);
    expect(Array.isArray(legacyList.body)).toBe(true);
    expect(legacyList.body).toHaveLength(5);
    const paidItem = legacyList.body.find((x: any) => x.status === 'PAID');
    expect(paidItem?.paidBy).toEqual({
      id: treasuryUser.id,
      fullName: 'مسئول پرداخت خزانه',
    });
  });

  it('06.05-F08c: rejects fractional Rial amount at app layer', async () => {
    const res = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 5000000.75,
        periodYear: 1405,
        periodMonth: 11,
        paymentMethod: 'CARD',
        idempotencyKey: 'f08-fractional-rial',
      });
    expect(res.status).toBe(400);
  });

  it('06.05-F11: supports idempotencyKey on POST /hr/advances/:id/pay and handles concurrent Promise.all payouts and submissions safely', async () => {
    // ۱. رقابت ۵گانه Promise.all روی submitAdvanceWithWorkflow با کلید یکسان (همراه با گارد فیش)
    const submitCalls = Array.from({ length: 5 }, () =>
      request(app.getHttpServer())
        .post('/hr/advances/workflow')
        .set('Authorization', `Bearer ${workerJwt}`)
        .send({
          amount: 25_000_000,
          periodYear: 1405,
          periodMonth: 11,
          paymentMethod: 'TRANSFER',
          reason: 'رقابت هم‌زمان ثبت مساعده موج ۴',
          idempotencyKey: 'f11-parallel-submit-1',
        }),
    );
    const submitResults = await Promise.all(submitCalls);
    for (const r of submitResults) {
      expect([200, 201]).toContain(r.status);
    }
    const createdAdvances = await prisma.salaryAdvance.findMany({
      where: { employeeId: workerEmp.id, periodYear: 1405, periodMonth: 11 },
    });
    expect(createdAdvances).toHaveLength(1);
    const advA = createdAdvances[0];
    expect(advA.adminRequestId).toBeTruthy();

    // تأیید مساعده A
    const decA = await request(app.getHttpServer())
      .post(`/hr/advances/${advA.id}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(decA.status);
    expect(decA.body.finalized).toBe(true);

    // ۲. رقابت ۵گانه Promise.all روی markAdvancePaid با یک idempotencyKey مشترک -> فقط یک بار PAID، بدون ۵۰۰، بازپخش امن
    const idempotentPayCalls = Array.from({ length: 5 }, () =>
      request(app.getHttpServer())
        .post(`/hr/advances/${advA.id}/pay`)
        .set('Authorization', `Bearer ${treasuryJwt}`)
        .send({
          trackingCode: 'TRS-F11-IDEM',
          idempotencyKey: 'pay-idem-parallel-1',
        }),
    );
    const idempotentPayRes = await Promise.all(idempotentPayCalls);
    for (const r of idempotentPayRes) {
      expect([200, 201]).toContain(r.status);
      expect(r.body.status).toBe('PAID');
      expect(r.body.paidById).toBe(treasuryUser.id);
    }
    expect(idempotentPayRes.filter((r) => r.body.deduplicated === true)).toHaveLength(4);

    // بازتلاش بعدی با کلید متفاوت یا بدون کلید باید 409 بدهد
    const diffKeyRes = await request(app.getHttpServer())
      .post(`/hr/advances/${advA.id}/pay`)
      .set('Authorization', `Bearer ${treasuryJwt}`)
      .send({ trackingCode: 'TRS-DIFF', idempotencyKey: 'pay-idem-other' });
    expect(diffKeyRes.status).toBe(409);

    const noKeyRes = await request(app.getHttpServer())
      .post(`/hr/advances/${advA.id}/pay`)
      .set('Authorization', `Bearer ${treasuryJwt}`)
      .send({ trackingCode: 'TRS-NO-KEY' });
    expect(noKeyRes.status).toBe(409);

    const auditCountA = await prisma.auditLog.count({
      where: { entity: 'SalaryAdvance', entityId: advA.id, action: 'HR_ADVANCE_PAID' },
    });
    expect(auditCountA).toBe(1);

    // ۳. رقابت ۵گانه Promise.all روی markAdvancePaid بدون idempotencyKey -> دقیقاً ۱ موفقیت و ۴ تعارض 409
    const advB = await prisma.salaryAdvance.create({
      data: {
        employeeId: workerEmp.id,
        amount: 12_000_000,
        periodYear: 1405,
        periodMonth: 11,
        paymentMethod: 'CARD',
        status: 'APPROVED',
        approvedById: managerUser.id,
        approvedAt: new Date(),
      },
    });

    const racePayCalls = Array.from({ length: 5 }, (_, idx) =>
      request(app.getHttpServer())
        .post(`/hr/advances/${advB.id}/pay`)
        .set('Authorization', `Bearer ${treasuryJwt}`)
        .send({ trackingCode: `TRS-RACE-${idx}` }),
    );
    const raceResults = await Promise.all(racePayCalls);
    const okCount = raceResults.filter((r) => [200, 201].includes(r.status)).length;
    const conflictCount = raceResults.filter((r) => r.status === 409).length;
    expect(okCount).toBe(1);
    expect(conflictCount).toBe(4);

    const auditCountB = await prisma.auditLog.count({
      where: { entity: 'SalaryAdvance', entityId: advB.id, action: 'HR_ADVANCE_PAID' },
    });
    expect(auditCountB).toBe(1);
  });
});
