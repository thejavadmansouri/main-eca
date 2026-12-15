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

const TEST_DB_NAME = 'warehouse_os_stab4_test';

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

describe('Stabilization Stage 4 Addendum — Real PostgreSQL Idempotency Proof for HR Workflows (STAB-36)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalDbUrl: string | undefined;
  let originalLicenseId: string | undefined;
  let adminUrl: string;

  let workerUser: any;
  let workerEmp: any;
  let workerJwt: string;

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
        forbidNonWhitelisted: false,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();

    // متوقف‌کردن cronjobهای پس‌زمینه تا پروسه Jest تمیز بسته شود
    const scheduler = app.get(SchedulerRegistry);
    for (const [name, job] of scheduler.getCronJobs()) {
      job.stop();
      scheduler.deleteCronJob(name);
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    workerUser = await prisma.user.create({
      data: {
        username: 'stab4_worker',
        password: 'not-used-jwt-signed',
        fullName: 'علی کارگر',
        role: Role.STAFF,
        isActive: true,
        activeSessionId: 'sid-stab4-worker',
      },
    });
    const managerUser = await prisma.user.create({
      data: {
        username: 'stab4_manager',
        password: 'not-used-jwt-signed',
        fullName: 'مدیر کارگاه',
        role: Role.MANAGER,
        isActive: true,
        activeSessionId: 'sid-stab4-mgr',
      },
    });

    workerEmp = await prisma.employee.create({
      data: {
        firstName: 'علی',
        lastName: 'کارگر',
        nationalId: '0011223344',
        mobile: '09124000001',
        jobTitle: 'اپراتور برش',
        personnelCode: 'STAB4-101',
        userId: workerUser.id,
        supervisorUserId: managerUser.id,
        isActive: true,
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_LEAVE_STAB4',
        name: 'قالب مرخصی تثبیت ۴',
        category: 'HR_LEAVE',
        isActive: true,
        steps: {
          create: [
            {
              stepOrder: 1,
              title: 'تأیید سرپرست',
              approverKind: 'SUPERVISOR',
            },
          ],
        },
      },
    });

    await prisma.workflowTemplate.create({
      data: {
        code: 'HR_ADVANCE_STAB4',
        name: 'قالب مساعده تثبیت ۴',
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

    workerJwt = jwtService.sign({
      sub: workerUser.id,
      username: workerUser.username,
      role: workerUser.role,
      sid: workerUser.activeSessionId,
    });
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
    }
  });

  it('STAB-36 real PostgreSQL: retrying POST /hr/advances/workflow with same idempotencyKey creates exactly 1 SalaryAdvance and 1 AdminRequest', async () => {
    const idempotencyKey = 'and_adv_retry_pg_001';
    const payload = {
      employeeId: workerEmp.id,
      amount: 50_000_000, // ۵ میلیون تومان معادل ۵۰ میلیون ریال
      periodYear: 1405,
      periodMonth: 1,
      paymentMethod: 'CARD',
      reason: 'کمک هزینه مسکن',
      idempotencyKey,
    };

    const first = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send(payload)
      .expect(201);

    expect(first.body.deduplicated).toBe(false);
    expect(first.body.advance?.id).toBeTruthy();
    expect(first.body.advance?.amount).toBe(50_000_000);
    expect(first.body.advance?.status).toBe('PENDING');
    expect(first.body.adminRequest?.id).toBeTruthy();

    // شبیه‌سازی ارسال مجدد از اندروید پس از قطع شبکه قبل از دریافت پاسخ اول (با همان idempotencyKey)
    const retry = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send(payload)
      .expect(201);

    expect(retry.body.deduplicated).toBe(true);
    expect(retry.body.advance?.id).toBe(first.body.advance.id);
    expect(retry.body.adminRequest?.id).toBe(first.body.adminRequest.id);

    // راستی‌آزمایی مستقیم روی جداول PostgreSQL واقعی: دقیقاً یک رکورد مساعده و یک درخواست کارتابل
    const advanceCount = await prisma.salaryAdvance.count({
      where: { employeeId: workerEmp.id },
    });
    const adminReqCount = await prisma.adminRequest.count({
      where: { idempotencyKey },
    });
    expect(advanceCount).toBe(1);
    expect(adminReqCount).toBe(1);
  });

  it('STAB-36 real PostgreSQL: retrying POST /hr/leaves/workflow with same idempotencyKey creates exactly 1 EmployeeLeave and 1 AdminRequest', async () => {
    const idempotencyKey = 'and_lv_retry_pg_001';
    const payload = {
      employeeId: workerEmp.id,
      leaveType: 'HOURLY',
      startDate: '2026-03-21T00:00:00.000Z',
      endDate: '2026-03-21T00:00:00.000Z',
      hours: 2,
      reason: 'مراجعه بانکی',
      idempotencyKey,
    };

    const first = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send(payload)
      .expect(201);

    expect(first.body.deduplicated).toBe(false);
    expect(first.body.leave?.id).toBeTruthy();
    expect(first.body.leave?.status).toBe('PENDING');
    expect(first.body.adminRequest?.id).toBeTruthy();

    // شبیه‌سازی ارسال مجدد پس از قطع شبکه قبل از دریافت پاسخ
    const retry = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${workerJwt}`)
      .send(payload)
      .expect(201);

    expect(retry.body.deduplicated).toBe(true);
    expect(retry.body.leave?.id).toBe(first.body.leave.id);
    expect(retry.body.adminRequest?.id).toBe(first.body.adminRequest.id);

    // راستی‌آزمایی مستقیم روی جداول PostgreSQL واقعی: دقیقاً یک رکورد مرخصی و یک درخواست کارتابل
    const leaveCount = await prisma.employeeLeave.count({
      where: { employeeId: workerEmp.id },
    });
    const adminReqCount = await prisma.adminRequest.count({
      where: { idempotencyKey },
    });
    expect(leaveCount).toBe(1);
    expect(adminReqCount).toBe(1);
  });
});
