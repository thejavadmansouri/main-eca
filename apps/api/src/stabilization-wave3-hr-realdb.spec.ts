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

describe('Wave 3 Domain 06 — Real PostgreSQL Tests on kardo_iso_w3_t06 (06.05-F03, F05, F06, F07)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalLicenseId: string | undefined;

  let workerUser: any;
  let selfPayUser: any;
  let managerUser: any;
  let treasuryUser: any;
  let workerEmp: any;
  let selfPayEmp: any;

  let workerJwt: string;
  let selfPayJwt: string;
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

    // پاکسازی داده‌های قبلی در kardo_iso_w3_t06 پیش از اجرای آزمون‌های Wave 3
    await prisma.salaryAdvance.deleteMany({});
    await prisma.employeeLeave.deleteMany({});
    await prisma.adminRequestHistory.deleteMany({});
    await prisma.adminRequestStep.deleteMany({});
    await prisma.adminRequest.deleteMany({});
    await prisma.workflowStepTemplate.deleteMany({});
    await prisma.workflowTemplate.deleteMany({});
    await prisma.employee.deleteMany({});
    await prisma.user.deleteMany({});

    workerUser = await prisma.user.create({
      data: {
        username: 'w3_worker',
        password: 'hash-not-used',
        fullName: 'علی کارگر',
        role: Role.STAFF,
        isActive: true,
        activeSessionId: 'sid-w3-worker',
      },
    });
    selfPayUser = await prisma.user.create({
      data: {
        username: 'w3_self_treasury',
        password: 'hash-not-used',
        fullName: 'متقاضی دارای مجوز خزانه',
        role: Role.MANAGER,
        permissions: ['hr:manage', 'treasury:payroll_pay'],
        isActive: true,
        activeSessionId: 'sid-w3-selfpay',
      },
    });
    managerUser = await prisma.user.create({
      data: {
        username: 'w3_manager',
        password: 'hash-not-used',
        fullName: 'مدیر تأییدکننده',
        role: Role.MANAGER,
        permissions: ['office:manage', 'hr:manage'],
        isActive: true,
        activeSessionId: 'sid-w3-mgr',
      },
    });
    treasuryUser = await prisma.user.create({
      data: {
        username: 'w3_treasury',
        password: 'hash-not-used',
        fullName: 'خزانه‌دار مستقل',
        role: Role.MANAGER,
        permissions: ['treasury:payroll_pay'],
        isActive: true,
        activeSessionId: 'sid-w3-treasury',
      },
    });

    workerEmp = await prisma.employee.create({
      data: {
        firstName: 'علی',
        lastName: 'کارگر',
        nationalId: '0099887701',
        mobile: '09125551001',
        jobTitle: 'اپراتور برش',
        personnelCode: 'W3-101',
        userId: workerUser.id,
        supervisorUserId: managerUser.id,
        isActive: true,
      },
    });
    selfPayEmp = await prisma.employee.create({
      data: {
        firstName: 'حسن',
        lastName: 'خزانه‌دار متقاضی',
        nationalId: '0099887702',
        mobile: '09125551002',
        jobTitle: 'سرپرست مالی',
        personnelCode: 'W3-102',
        userId: selfPayUser.id,
        supervisorUserId: managerUser.id,
        isActive: true,
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_ADVANCE_W3',
        name: 'قالب مساعده موج ۳',
        category: 'HR_ADVANCE',
        isActive: true,
        steps: {
          create: [
            {
              stepOrder: 1,
              title: 'تأیید سرپرست',
              approverKind: 'ROLE',
              approverRole: 'MANAGER',
            },
            {
              stepOrder: 2,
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
    selfPayJwt = sign(selfPayUser);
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

  it('06.05-F03: legacy POST /hr/advances is retired/blocked (410/400) and creates zero un-workflowed SalaryAdvance rows', async () => {
    const beforeCount = await prisma.salaryAdvance.count();
    const res = await request(app.getHttpServer())
      .post('/hr/advances')
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({
        employeeId: workerEmp.id,
        amount: 20_000_000,
        periodYear: 1405,
        periodMonth: 9,
        reason: 'تلاش مسیر قدیمی بدون کارتابل',
      });

    expect([400, 403, 410]).toContain(res.status);
    expect(await prisma.salaryAdvance.count()).toBe(beforeCount);
  });

  it('06.05-F05: blocks self-payout (advance.employee.userId === actor.userId -> 403) in markAdvancePaid and legacy updateSalaryAdvanceStatus', async () => {
    const submitRes = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${selfPayJwt}`)
      .send({
        amount: 15_000_000,
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: 'CARD',
        reason: 'مساعده تست خودپرداختی',
        idempotencyKey: 'f05-self-payout-1',
      });
    expect(submitRes.status).toBe(201);
    const advId = submitRes.body.advance.id;

    // مرحله ۱ و ۲ توسط مدیر تأیید می‌شود (نه متقاضی)
    const step1 = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(step1.status);
    const step2 = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(step2.status);
    expect(step2.body.finalized).toBe(true);

    // متقاضی با داشتن treasury:payroll_pay نباید بتواند مساعده خودش را پرداخت ثبت کند -> 403
    const selfPayAttempt = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/pay`)
      .set('Authorization', `Bearer ${selfPayJwt}`)
      .send({ trackingCode: 'SELF-PAY-BLOCK' });
    expect(selfPayAttempt.status).toBe(403);

    const afterSelfPay = await prisma.salaryAdvance.findUnique({ where: { id: advId } });
    expect(afterSelfPay?.status).toBe('APPROVED');
    expect(afterSelfPay?.paidById).toBeNull();

    // همچنین در مسیر قدیمی PATCH /hr/advances/:id/status برای رکورد مستقل (adminRequestId = null) -> 403
    const unlinkedSelfAdv = await prisma.salaryAdvance.create({
      data: {
        employeeId: selfPayEmp.id,
        amount: 10_000_000,
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: 'TRANSFER',
        status: 'APPROVED',
        approvedById: managerUser.id,
        approvedAt: new Date(),
      },
    });
    const legacySelfPay = await request(app.getHttpServer())
      .patch(`/hr/advances/${unlinkedSelfAdv.id}/status`)
      .set('Authorization', `Bearer ${selfPayJwt}`)
      .send({ status: 'PAID' });
    expect(legacySelfPay.status).toBe(403);

    const afterLegacy = await prisma.salaryAdvance.findUnique({ where: { id: unlinkedSelfAdv.id } });
    expect(afterLegacy?.status).toBe('APPROVED');
    expect(afterLegacy?.paidById).toBeNull();

    // خزانه‌دار غیرمتقاضی می‌تواند پرداخت را ثبت کند -> 201
    const validPay = await request(app.getHttpServer())
      .post(`/hr/advances/${advId}/pay`)
      .set('Authorization', `Bearer ${treasuryJwt}`)
      .send({ trackingCode: 'TRS-F05-OK' });
    expect(validPay.status).toBe(201);
    expect(validPay.body.status).toBe('PAID');
    expect(validPay.body.paidById).toBe(treasuryUser.id);
  });

  it('06.05-F06: RETURN -> resubmitRequest -> APPROVE atomically syncs SalaryAdvance amount/period/method with AdminRequest.formData and rejects invalid DTO fields', async () => {
    const submitRes = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 50_000_000,
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: 'CARD',
        reason: 'نیاز اولیه ۵۰ میلیون',
        idempotencyKey: 'f06-resubmit-sync-1',
      });
    expect(submitRes.status).toBe(201);
    const advId = submitRes.body.advance.id;
    const reqId = submitRes.body.adminRequest.id;

    // بازگشت درخواست برای اصلاح مبلغ و ماه
    const returnRes = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'RETURN', comment: 'مبلغ را به ۳۰ میلیون و ماه ۱۰ اصلاح کنید' });
    expect([200, 201]).toContain(returnRes.status);
    expect(returnRes.body.status).toBe('RETURNED');

    // ورودی نامعتبر در resubmitRequest باید 400 بدهد و هیچ تغییری در DB ایجاد نکند
    const badResubmit = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/resubmit`)
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        formData: { amount: -100, periodYear: 1405, periodMonth: 13 },
      });
    expect(badResubmit.status).toBe(400);

    const advBeforeValid = await prisma.salaryAdvance.findUnique({ where: { id: advId } });
    expect(advBeforeValid?.amount).toBe(50_000_000);

    // تزریق خطا روی SalaryAdvance هنگام resubmitRequest باید هر دو جدول را رول‌بک کند
    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_advance_resubmit_sync() RETURNS trigger AS $$
      BEGIN
        IF NEW."amount" = 25000000 THEN
          RAISE EXCEPTION 'INJECTED_RESUBMIT_ADVANCE_SYNC_FAIL';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER trg_fail_advance_resubmit_sync
        BEFORE UPDATE ON "SalaryAdvance"
        FOR EACH ROW
        EXECUTE FUNCTION fail_advance_resubmit_sync();
    `);
    try {
      const injectedFailRes = await request(app.getHttpServer())
        .post(`/office/requests/${reqId}/resubmit`)
        .set('Authorization', `Bearer ${workerJwt}`)
        .send({
          formData: { amount: 25_000_000, periodYear: 1405, periodMonth: 10 },
        });
      expect(injectedFailRes.status).toBeGreaterThanOrEqual(500);
      const reqStillReturned = await prisma.adminRequest.findUnique({ where: { id: reqId } });
      expect(reqStillReturned?.status).toBe('RETURNED');
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS trg_fail_advance_resubmit_sync ON "SalaryAdvance";`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_advance_resubmit_sync();`);
    }

    // ارسال مجدد معتبر با رشته عددی (مشابه ورودی فرم وب)
    const validResubmit = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/resubmit`)
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        description: 'مبلغ به ۳۰ میلیون اصلاح شد',
        formData: {
          amount: '30000000',
          periodYear: 1405,
          periodMonth: 10,
          paymentMethod: 'TRANSFER',
        },
        comment: 'اصلاح انجام شد',
      });
    expect([200, 201]).toContain(validResubmit.status);
    expect(validResubmit.body.status).toBe('PENDING');

    // تأیید هر دو مرحله تا نهایی شدن
    const app1 = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(app1.status);
    const app2 = await request(app.getHttpServer())
      .post(`/office/requests/${reqId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    expect([200, 201]).toContain(app2.status);
    expect(app2.body.status).toBe('APPROVED');

    const finalReq: any = await prisma.adminRequest.findUnique({ where: { id: reqId } });
    const finalAdv = await prisma.salaryAdvance.findUnique({ where: { id: advId } });
    expect(finalReq?.formData?.amount).toBe(30_000_000);
    expect(finalAdv?.amount).toBe(30_000_000);
    expect(finalReq?.formData?.amount).toBe(finalAdv?.amount);
    expect(finalAdv?.periodYear).toBe(1405);
    expect(finalAdv?.periodMonth).toBe(10);
    expect(finalAdv?.paymentMethod).toBe('TRANSFER');
    expect(finalAdv?.reason).toBe('مبلغ به ۳۰ میلیون اصلاح شد');
    expect(finalAdv?.status).toBe('APPROVED');
  });

  it('06.05-F07: blocks APPROVED -> REJECTED and blocks PATCH /hr/advances/:id/status on workflow-linked (adminRequestId != null) advances', async () => {
    // ۱) مساعده متصل به کارتابل (adminRequestId != null)
    const submitRes = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send({
        amount: 12_000_000,
        periodYear: 1405,
        periodMonth: 9,
        idempotencyKey: 'f07-linked-adv-1',
      });
    expect(submitRes.status).toBe(201);
    const linkedAdvId = submitRes.body.advance.id;
    const linkedReqId = submitRes.body.adminRequest.id;

    // مسدودیت PATCH /hr/advances/:id/status روی رکورد متصل به کارتابل حتی در وضعیت PENDING -> 400/409 بدون تغییر
    const legacyApproveLinked = await request(app.getHttpServer())
      .patch(`/hr/advances/${linkedAdvId}/status`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ status: 'APPROVED' });
    expect([400, 409]).toContain(legacyApproveLinked.status);

    const linkedAdvStillPending = await prisma.salaryAdvance.findUnique({ where: { id: linkedAdvId } });
    const linkedReqStillPending = await prisma.adminRequest.findUnique({ where: { id: linkedReqId } });
    expect(linkedAdvStillPending?.status).toBe('PENDING');
    expect(linkedReqStillPending?.status).toBe('PENDING');

    // تأیید کامل از مسیر کارتابل
    await request(app.getHttpServer())
      .post(`/hr/advances/${linkedAdvId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });
    await request(app.getHttpServer())
      .post(`/hr/advances/${linkedAdvId}/decide`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ action: 'APPROVE' });

    // مسدودیت APPROVED -> REJECTED روی رکورد متصل -> 400/409 بدون تغییر
    const linkedRejectAfterApprove = await request(app.getHttpServer())
      .patch(`/hr/advances/${linkedAdvId}/status`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ status: 'REJECTED' });
    expect([400, 409]).toContain(linkedRejectAfterApprove.status);

    const linkedAdvAfterRejectAttempt = await prisma.salaryAdvance.findUnique({ where: { id: linkedAdvId } });
    const linkedReqAfterRejectAttempt = await prisma.adminRequest.findUnique({ where: { id: linkedReqId } });
    expect(linkedAdvAfterRejectAttempt?.status).toBe('APPROVED');
    expect(linkedReqAfterRejectAttempt?.status).toBe('APPROVED');

    // ۲) مساعده مستقل (adminRequestId = null) در وضعیت APPROVED: باز هم APPROVED -> REJECTED باید 400/409 بدهد
    const unlinkedApproved = await prisma.salaryAdvance.create({
      data: {
        employeeId: workerEmp.id,
        amount: 8_000_000,
        periodYear: 1405,
        periodMonth: 9,
        paymentMethod: 'CARD',
        status: 'APPROVED',
        approvedById: managerUser.id,
        approvedAt: new Date(),
      },
    });
    const unlinkedRejectAfterApprove = await request(app.getHttpServer())
      .patch(`/hr/advances/${unlinkedApproved.id}/status`)
      .set('Authorization', `Bearer ${managerJwt}`)
      .send({ status: 'REJECTED' });
    expect([400, 409]).toContain(unlinkedRejectAfterApprove.status);

    const unlinkedAfter = await prisma.salaryAdvance.findUnique({ where: { id: unlinkedApproved.id } });
    expect(unlinkedAfter?.status).toBe('APPROVED');
  });
});
