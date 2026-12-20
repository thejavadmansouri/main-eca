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
import { HrSummaryService } from './hr/hr-summary.service';
import { OfficeAutomationService } from './office-automation/office-automation.service';

const PG_BIN_DIR = 'C:\\Program Files\\PostgreSQL\\17\\bin';
const PSQL_BIN = existsSync(`${PG_BIN_DIR}\\psql.exe`) ? `${PG_BIN_DIR}\\psql.exe` : 'psql';
const PG_DUMP_BIN = existsSync(`${PG_BIN_DIR}\\pg_dump.exe`)
  ? `${PG_BIN_DIR}\\pg_dump.exe`
  : 'pg_dump';

const TEST_DB_NAME = 'warehouse_os_wave2_hr_test';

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

function currentJalaliYear(): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US-u-ca-persian', { year: 'numeric' }).formatToParts(
      new Date(),
    );
    const y = Number(parts.find((p) => p.type === 'year')?.value);
    if (Number.isFinite(y) && y > 1300) return y;
  } catch {
    // fallback
  }
  return 1405;
}

jest.setTimeout(120_000);

describe('Wave 2 Domain 06 — Real PostgreSQL Atomicity, Concurrency & Sequence Tests (06.05-F02, S6-HR, S6-NUM)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let hrSummary: HrSummaryService;
  let officeService: OfficeAutomationService;
  let originalDbUrl: string | undefined;
  let originalLicenseId: string | undefined;
  let adminUrl: string;

  let workerUser: any;
  let otherUser: any;
  let managerUser: any;
  let workerEmp: any;
  let workerJwt: string;
  let otherJwt: string;
  let managerJwt: string;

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
    hrSummary = app.get(HrSummaryService);
    officeService = app.get(OfficeAutomationService);

    workerUser = await prisma.user.create({
      data: {
        username: 'w2_worker',
        password: 'hash-not-used',
        fullName: 'علی کارگر',
        role: Role.STAFF,
        isActive: true,
        activeSessionId: 'sid-w2-worker',
      },
    });
    otherUser = await prisma.user.create({
      data: {
        username: 'w2_other',
        password: 'hash-not-used',
        fullName: 'رضا همکار',
        role: Role.STAFF,
        isActive: true,
        activeSessionId: 'sid-w2-other',
      },
    });
    managerUser = await prisma.user.create({
      data: {
        username: 'w2_manager',
        password: 'hash-not-used',
        fullName: 'مدیر کارگاه',
        role: Role.MANAGER,
        permissions: ['office:manage', 'hr:manage'],
        isActive: true,
        activeSessionId: 'sid-w2-mgr',
      },
    });

    workerEmp = await prisma.employee.create({
      data: {
        firstName: 'علی',
        lastName: 'کارگر',
        nationalId: '0099887766',
        mobile: '09125550001',
        jobTitle: 'اپراتور برش',
        personnelCode: 'W2-101',
        userId: workerUser.id,
        supervisorUserId: managerUser.id,
        isActive: true,
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_LEAVE_W2',
        name: 'قالب مرخصی موج ۲',
        category: 'HR_LEAVE',
        isActive: true,
        steps: {
          create: [{ stepOrder: 1, title: 'تأیید سرپرست', approverKind: 'SUPERVISOR' }],
        },
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_ADVANCE_W2',
        name: 'قالب مساعده موج ۲',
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
    otherJwt = sign(otherUser);
    managerJwt = sign(managerUser);
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
    if (originalDbUrl !== undefined) {
      process.env.DATABASE_URL = originalDbUrl;
    }
    if (originalLicenseId !== undefined) {
      process.env.KARDO_LICENSE_COMPANY_ID = originalLicenseId;
    }
    if (adminUrl) {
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
    }
  });

  it('06.05-F02a: fault injection on salaryAdvance.update after AdminRequest creation rolls back BOTH tables atomically', async () => {
    const advCountBefore = await prisma.salaryAdvance.count();
    const reqCountBefore = await prisma.adminRequest.count();

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_advance_link_update() RETURNS trigger AS $$
      BEGIN
        IF NEW."adminRequestId" IS NOT NULL THEN
          RAISE EXCEPTION 'INJECTED_ADVANCE_UPDATE_FAILURE';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER trg_fail_advance_link_update
        BEFORE UPDATE ON "SalaryAdvance"
        FOR EACH ROW
        EXECUTE FUNCTION fail_advance_link_update();
    `);

    try {
      const res = await request(app.getHttpServer())
        .post('/hr/advances/workflow')
        .set('Authorization', `Bearer ${workerJwt}`)
        .send({
          amount: 50_000_000,
          periodYear: 1405,
          periodMonth: 9,
          paymentMethod: 'CARD',
          idempotencyKey: 'f02-rollback-key-1',
        });
      expect(res.status).toBeGreaterThanOrEqual(500);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS trg_fail_advance_link_update ON "SalaryAdvance";`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_advance_link_update();`);
    }

    expect(await prisma.salaryAdvance.count()).toBe(advCountBefore);
    expect(await prisma.adminRequest.count()).toBe(reqCountBefore);
  });

  it('06.05-F02b: 5-way Promise.all on POST /hr/advances/workflow with same idempotencyKey creates exactly 1 SalaryAdvance + 1 AdminRequest with intact bidirectional link', async () => {
    const key = 'f02-concurrent-adv-key-1';
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .post('/hr/advances/workflow')
          .set('Authorization', `Bearer ${workerJwt}`)
          .send({
            amount: 50_000_000,
            periodYear: 1405,
            periodMonth: 9,
            paymentMethod: 'CARD',
            reason: 'تست هم‌زمانی مساعده',
            idempotencyKey: key,
          }),
      ),
    );

    for (const res of responses) {
      expect([200, 201]).toContain(res.status);
      expect(res.body.advance).toBeTruthy();
      expect(res.body.adminRequest).toBeTruthy();
      expect(res.body.advance.id).toBe(res.body.adminRequest.sourceId);
      expect(res.body.advance.adminRequestId).toBe(res.body.adminRequest.id);
    }

    const advIds = new Set(responses.map((r) => r.body.advance.id));
    const reqIds = new Set(responses.map((r) => r.body.adminRequest.id));
    expect(advIds.size).toBe(1);
    expect(reqIds.size).toBe(1);

    const dbReqs = await prisma.adminRequest.findMany({ where: { idempotencyKey: key } });
    expect(dbReqs).toHaveLength(1);
    const dbAdv = await prisma.salaryAdvance.findUnique({ where: { id: dbReqs[0].sourceId! } });
    expect(dbAdv).not.toBeNull();
    expect(dbAdv!.adminRequestId).toBe(dbReqs[0].id);
  });

  it('S6-HR: rollback + 5-way Promise.all on POST /hr/leaves/workflow with same idempotencyKey + 409 for different user', async () => {
    const lvCountBefore = await prisma.employeeLeave.count();
    const reqCountBefore = await prisma.adminRequest.count();

    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION fail_leave_link_update() RETURNS trigger AS $$
      BEGIN
        IF NEW."adminRequestId" IS NOT NULL THEN
          RAISE EXCEPTION 'INJECTED_LEAVE_UPDATE_FAILURE';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TRIGGER trg_fail_leave_link_update
        BEFORE UPDATE ON "EmployeeLeave"
        FOR EACH ROW
        EXECUTE FUNCTION fail_leave_link_update();
    `);

    try {
      const failRes = await request(app.getHttpServer())
        .post('/hr/leaves/workflow')
        .set('Authorization', `Bearer ${workerJwt}`)
        .send({
          leaveType: 'DAILY',
          startDate: '2026-12-20T00:00:00.000Z',
          endDate: '2026-12-20T00:00:00.000Z',
          idempotencyKey: 's6hr-rollback-key-1',
        });
      expect(failRes.status).toBeGreaterThanOrEqual(500);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS trg_fail_leave_link_update ON "EmployeeLeave";`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS fail_leave_link_update();`);
    }

    expect(await prisma.employeeLeave.count()).toBe(lvCountBefore);
    expect(await prisma.adminRequest.count()).toBe(reqCountBefore);

    const key = 's6hr-concurrent-leave-key-1';
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        request(app.getHttpServer())
          .post('/hr/leaves/workflow')
          .set('Authorization', `Bearer ${workerJwt}`)
          .send({
            leaveType: 'DAILY',
            startDate: '2026-12-21T00:00:00.000Z',
            endDate: '2026-12-21T00:00:00.000Z',
            reason: 'تست هم‌زمانی مرخصی',
            idempotencyKey: key,
          }),
      ),
    );

    for (const res of responses) {
      expect([200, 201]).toContain(res.status);
      expect(res.body.leave).toBeTruthy();
      expect(res.body.adminRequest).toBeTruthy();
      expect(res.body.leave.id).toBe(res.body.adminRequest.sourceId);
      expect(res.body.leave.adminRequestId).toBe(res.body.adminRequest.id);
    }

    const lvIds = new Set(responses.map((r) => r.body.leave.id));
    expect(lvIds.size).toBe(1);

    const otherRes = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${otherJwt}`)
      .send({
        leaveType: 'DAILY',
        startDate: '2026-12-21T00:00:00.000Z',
        endDate: '2026-12-21T00:00:00.000Z',
        idempotencyKey: key,
      });
    expect(otherRes.status).toBe(409);
  });

  it('S6-NUM: requestNumber and registryNumber use numeric sequence across 9998 -> 9999 -> 10000 and concurrent creations', async () => {
    const year = currentJalaliYear();
    const reqPrefix = `REQ-${year}-`;
    const secPrefix = `SEC-${year}-`;

    await prisma.adminRequest.createMany({
      data: [
        {
          requestNumber: `${reqPrefix}9998`,
          category: 'GENERAL',
          title: 'Seed 9998',
          requesterUserId: workerUser.id,
          status: 'PENDING',
        },
        {
          requestNumber: `${reqPrefix}9999`,
          category: 'GENERAL',
          title: 'Seed 9999',
          requesterUserId: workerUser.id,
          status: 'PENDING',
        },
      ],
    });

    const req10000 = await officeService.createRequest(
      { userId: workerUser.id, role: 'STAFF', permissions: [] },
      { title: 'درخواست ۱۰۰۰۰', category: 'GENERAL' },
    );
    expect(req10000.requestNumber).toBe(`${reqPrefix}10000`);

    // مهم: در باگ مرتب‌سازی متنی، پس از وجود ۱۰۰۰۰، همچنان ۹۹۹۹ > ۱۰۰۰۰ برمی‌گردد!
    // و ثبت موازیِ بعدی با تداخل یا شکست مواجه می‌شود.
    const reqConcurrent = await Promise.all(
      Array.from({ length: 15 }, (_, idx) =>
        request(app.getHttpServer())
          .post('/office/requests')
          .set('Authorization', `Bearer ${workerJwt}`)
          .send({ title: `درخواست موازی ${idx}` }),
      ),
    );
    const reqNums = reqConcurrent.map((r) => {
      expect([200, 201]).toContain(r.status);
      return r.body.requestNumber;
    });
    expect(new Set(reqNums).size).toBe(15);
    for (let i = 1; i <= 15; i++) {
      expect(reqNums).toContain(`${reqPrefix}${10000 + i}`);
    }

    await prisma.correspondence.createMany({
      data: [
        {
          registryNumber: `${secPrefix}9998`,
          direction: 'INTERNAL',
          subject: 'نامه ۹۹۹۸',
          body: 'متن',
          createdById: managerUser.id,
        },
        {
          registryNumber: `${secPrefix}9999`,
          direction: 'INTERNAL',
          subject: 'نامه ۹۹۹۹',
          body: 'متن',
          createdById: managerUser.id,
        },
      ],
    });

    const sec10000 = await officeService.createCorrespondence(
      { userId: managerUser.id, role: 'MANAGER', permissions: ['office:manage'] },
      { subject: 'نامه ۱۰۰۰۰', body: 'متن ۱۰۰۰۰' },
    );
    expect(sec10000.registryNumber).toBe(`${secPrefix}10000`);

    const secConcurrent = await Promise.all(
      Array.from({ length: 15 }, (_, idx) =>
        request(app.getHttpServer())
          .post('/office/correspondence')
          .set('Authorization', `Bearer ${managerJwt}`)
          .send({ subject: `نامه موازی ${idx}`, body: 'متن' }),
      ),
    );
    const secNums = secConcurrent.map((r) => {
      expect([200, 201]).toContain(r.status);
      return r.body.registryNumber;
    });
    expect(new Set(secNums).size).toBe(15);
    for (let i = 1; i <= 15; i++) {
      expect(secNums).toContain(`${secPrefix}${10000 + i}`);
    }
  });
});
