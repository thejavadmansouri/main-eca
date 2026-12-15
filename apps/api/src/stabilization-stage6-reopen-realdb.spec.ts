import './load-env';
import { execFileSync } from 'child_process';
import { existsSync } from 'fs';
import { randomUUID } from 'crypto';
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

const TEST_DB_NAME = 'warehouse_os_stab6_reopen_test';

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

jest.setTimeout(120_000);

describe('Stage 6 Reopen — Real PostgreSQL + Real AppModule + Real JWT (STAB-18 & STAB-67)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let originalDbUrl: string | undefined;
  let originalLicenseId: string | undefined;
  let adminUrl: string;

  let adminUser: any;
  let mgr1User: any;
  let mgr2User: any;
  let staffOwner: any;
  let staffDelegate: any;
  let staffOther: any;
  let secretaryUser: any;
  let staffReporter: any;
  let staffPlain: any;
  let salesReporter: any;
  let salesPlain: any;

  let deptA: any;
  let deptB: any;

  let adminToken: string;
  let mgr1Token: string;
  let mgr2Token: string;
  let delegateToken: string;
  let staffOtherToken: string;
  let secretaryToken: string;
  let staffReporterToken: string;
  let staffPlainToken: string;
  let salesReporterToken: string;
  let salesPlainToken: string;

  const expectedCounts = {
    totalRequests: 1050,
    mgr1VisibleRequests: 930, // 800 NORMAL + 80 delegated? wait computed from seeded IDs below
    confidentialIdsForMgr2Only: new Set<string>(),
    delegatedConfidentialIds: new Set<string>(),
    normalIds: new Set<string>(),
    step2PendingIdsForMgr2: new Set<string>(),
    totalCorrespondences: 1020,
    corrConfidentialForMgr2Only: new Set<string>(),
    corrReferredToDelegate: new Set<string>(),
    corrNormalIds: new Set<string>(),
  };

  function signUserToken(u: { id: string; username: string; role: string; activeSessionId: string }) {
    return jwtService.sign({
      sub: u.id,
      username: u.username,
      role: u.role,
      sid: u.activeSessionId,
    });
  }

  async function fetchAllPages(
    token: string,
    basePath: string,
    extraQuery: Record<string, string> = {},
    limit = 50,
  ) {
    const allItems: any[] = [];
    const pageTotals: number[] = [];
    let offset = 0;
    let firstTotal: number | null = null;

    for (let guard = 0; guard < 50; guard++) {
      const qs = new URLSearchParams({
        limit: String(limit),
        offset: String(offset),
        ...extraQuery,
      });
      const res = await request(app.getHttpServer())
        .get(`${basePath}?${qs.toString()}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);

      const { items, total } = res.body;
      expect(typeof total).toBe('number');
      pageTotals.push(total);
      if (firstTotal === null) firstTotal = total;
      expect(total).toBe(firstTotal);

      if (!Array.isArray(items) || items.length === 0) break;
      allItems.push(...items);
      offset += items.length;
      if (offset >= total) break;
    }

    return { items: allItems, total: firstTotal ?? 0, pageTotals };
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

    try {
      const sched = app.get(SchedulerRegistry);
      for (const name of sched.getCronJobs().keys()) sched.getCronJob(name).stop();
      for (const name of sched.getIntervals()) clearInterval(sched.getInterval(name));
    } catch {
      /* optional */
    }

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    const createUser = async (
      username: string,
      role: Role,
      permissions: string[],
      fullName: string,
    ) =>
      prisma.user.create({
        data: {
          username,
          password: 'hash-not-used',
          fullName,
          role,
          permissions,
          isActive: true,
          activeSessionId: `sid-${username}`,
        },
      });

    adminUser = await createUser('stab6_admin', Role.ADMIN, ['*'], 'مدیر کل');
    mgr1User = await createUser('stab6_mgr1', Role.MANAGER, ['office:manage'], 'مدیر اول');
    mgr2User = await createUser('stab6_mgr2', Role.MANAGER, ['office:manage'], 'مدیر دوم');
    staffOwner = await createUser('stab6_owner', Role.STAFF, [], 'درخواست‌دهنده');
    staffDelegate = await createUser('stab6_delegate', Role.STAFF, [], 'جانشین تأیید');
    staffOther = await createUser('stab6_other', Role.STAFF, [], 'کارمند دیگر');
    secretaryUser = await createUser('stab6_sec', Role.STAFF, ['correspondence:register'], 'دبیر دبیرخانه');
    staffReporter = await createUser('stab6_staff_rep', Role.STAFF, ['reports:view'], 'کارمند گزارش‌بین');
    staffPlain = await createUser('stab6_staff_plain', Role.STAFF, [], 'کارمند عادی');
    salesReporter = await createUser('stab6_sales_rep', Role.SALES, ['reports:view'], 'فروشنده گزارش‌بین');
    salesPlain = await createUser('stab6_sales_plain', Role.SALES, [], 'فروشنده عادی');

    deptA = await prisma.department.create({
      data: { code: 'DEPT-A', name: 'واحد الف', managerUserId: mgr1User.id },
    });
    deptB = await prisma.department.create({
      data: { code: 'DEPT-B', name: 'واحد ب', managerUserId: mgr2User.id },
    });

    adminToken = signUserToken(adminUser);
    mgr1Token = signUserToken(mgr1User);
    mgr2Token = signUserToken(mgr2User);
    delegateToken = signUserToken(staffDelegate);
    staffOtherToken = signUserToken(staffOther);
    secretaryToken = signUserToken(secretaryUser);
    staffReporterToken = signUserToken(staffReporter);
    staffPlainToken = signUserToken(staffPlain);
    salesReporterToken = signUserToken(salesReporter);
    salesPlainToken = signUserToken(salesPlain);

    // Seed 1,050 AdminRequest + steps در PostgreSQL واقعی
    const baseMs = new Date('2026-06-01T12:00:00.000Z').getTime();
    const requestRows: any[] = [];
    const stepRows: any[] = [];

    for (let i = 0; i < 1050; i++) {
      const id = randomUUID();
      const ts = new Date(baseMs - i * 1000);
      const requestNumber = `REQ-1405-${String(i + 1).padStart(4, '0')}`;

      if (i < 800) {
        // ۸۰۰ درخواست عادی (مرحله ۱ PENDING برای mgr1، مرحله ۲ WAITING برای mgr2)
        expectedCounts.normalIds.add(id);
        requestRows.push({
          id,
          requestNumber,
          category: 'GENERAL',
          title: `درخواست عادی ${i + 1}`,
          confidentiality: 'NORMAL',
          priority: 'NORMAL',
          status: 'PENDING',
          currentStepOrder: 1,
          version: 1,
          requesterUserId: staffOwner.id,
          departmentId: deptA.id,
          submittedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        stepRows.push(
          {
            id: randomUUID(),
            requestId: id,
            stepOrder: 1,
            title: 'تأیید مدیر ۱',
            approverKind: 'USER',
            approverUserId: mgr1User.id,
            status: 'PENDING',
          },
          {
            id: randomUUID(),
            requestId: id,
            stepOrder: 2,
            title: 'تأیید مدیر ۲',
            approverKind: 'USER',
            approverUserId: mgr2User.id,
            status: 'WAITING',
          },
        );
      } else if (i < 920) {
        // ۱۲۰ درخواست محرمانه صرفاً برای mgr2 (نباید به mgr1 یا staffOther نشت کند)
        expectedCounts.confidentialIdsForMgr2Only.add(id);
        requestRows.push({
          id,
          requestNumber,
          category: 'GENERAL',
          title: `درخواست محرمانه ویژه مدیر ۲ (${i + 1})`,
          confidentiality: 'CONFIDENTIAL',
          priority: 'HIGH',
          status: 'PENDING',
          currentStepOrder: 1,
          version: 1,
          requesterUserId: staffOwner.id,
          departmentId: deptB.id,
          submittedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        stepRows.push({
          id: randomUUID(),
          requestId: id,
          stepOrder: 1,
          title: 'تأیید محرمانه مدیر ۲',
          approverKind: 'USER',
          approverUserId: mgr2User.id,
          status: 'PENDING',
        });
      } else if (i < 1000) {
        // ۸۰ درخواست محرمانه تفویض‌شده به staffDelegate (اصلی mgr2، تفویض staffDelegate)
        expectedCounts.delegatedConfidentialIds.add(id);
        requestRows.push({
          id,
          requestNumber,
          category: 'GENERAL',
          title: `درخواست محرمانه تفویض‌شده ${i + 1}`,
          confidentiality: 'CONFIDENTIAL',
          priority: 'NORMAL',
          status: 'IN_REVIEW',
          currentStepOrder: 1,
          version: 2,
          requesterUserId: staffOwner.id,
          departmentId: deptB.id,
          submittedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        stepRows.push({
          id: randomUUID(),
          requestId: id,
          stepOrder: 1,
          title: 'تأیید تفویض‌شده',
          approverKind: 'USER',
          approverUserId: mgr2User.id,
          delegatedToUserId: staffDelegate.id,
          status: 'PENDING',
        });
      } else {
        // ۵۰ درخواست عادی متعلق به staffOther در مرحله ۲ PENDING برای mgr2
        expectedCounts.normalIds.add(id);
        expectedCounts.step2PendingIdsForMgr2.add(id);
        requestRows.push({
          id,
          requestNumber,
          category: 'GENERAL',
          title: `درخواست مرحله دوم ${i + 1}`,
          confidentiality: 'NORMAL',
          priority: 'NORMAL',
          status: 'IN_REVIEW',
          currentStepOrder: 2,
          version: 2,
          requesterUserId: staffOther.id,
          departmentId: deptB.id,
          submittedAt: ts,
          createdAt: ts,
          updatedAt: ts,
        });
        stepRows.push(
          {
            id: randomUUID(),
            requestId: id,
            stepOrder: 1,
            title: 'تأیید مرحله اول',
            approverKind: 'USER',
            approverUserId: mgr1User.id,
            status: 'APPROVED',
            decidedById: mgr1User.id,
            decidedAt: ts,
          },
          {
            id: randomUUID(),
            requestId: id,
            stepOrder: 2,
            title: 'تأیید مرحله دوم مدیر ۲',
            approverKind: 'USER',
            approverUserId: mgr2User.id,
            status: 'PENDING',
          },
        );
      }
    }

    await prisma.adminRequest.createMany({ data: requestRows });
    await prisma.adminRequestStep.createMany({ data: stepRows });

    // Seed 1,020 Correspondence در PostgreSQL واقعی
    const corrRows: any[] = [];
    const referralRows: any[] = [];
    for (let i = 0; i < 1020; i++) {
      const id = randomUUID();
      const ts = new Date(baseMs - i * 1000);
      const registryNumber = `SEC-1405-${String(i + 1).padStart(4, '0')}`;

      if (i < 820) {
        expectedCounts.corrNormalIds.add(id);
        corrRows.push({
          id,
          registryNumber,
          direction: 'INTERNAL',
          subject: `نامه عادی ${i + 1}`,
          body: 'متن نامه رسمی',
          confidentiality: 'NORMAL',
          priority: 'NORMAL',
          status: 'REGISTERED',
          createdById: secretaryUser.id,
          departmentId: deptA.id,
          createdAt: ts,
          updatedAt: ts,
        });
      } else if (i < 940) {
        expectedCounts.corrConfidentialForMgr2Only.add(id);
        corrRows.push({
          id,
          registryNumber,
          direction: 'INCOMING',
          subject: `نامه محرمانه مدیر ۲ (${i + 1})`,
          body: 'متن محرمانه',
          confidentiality: 'CONFIDENTIAL',
          priority: 'HIGH',
          status: 'IN_PROGRESS',
          createdById: mgr2User.id,
          senderUserId: mgr2User.id,
          departmentId: deptB.id,
          createdAt: ts,
          updatedAt: ts,
        });
      } else {
        expectedCounts.corrReferredToDelegate.add(id);
        corrRows.push({
          id,
          registryNumber,
          direction: 'INTERNAL',
          subject: `نامه محرمانه ارجاعی ${i + 1}`,
          body: 'متن محرمانه ارجاعی',
          confidentiality: 'CONFIDENTIAL',
          priority: 'NORMAL',
          status: 'IN_PROGRESS',
          createdById: staffOwner.id,
          departmentId: deptB.id,
          createdAt: ts,
          updatedAt: ts,
        });
        referralRows.push({
          id: randomUUID(),
          correspondenceId: id,
          fromUserId: staffOwner.id,
          toUserId: staffDelegate.id,
          instruction: 'بررسی شود',
          status: 'OPEN',
        });
      }
    }

    await prisma.correspondence.createMany({ data: corrRows });
    await prisma.correspondenceReferral.createMany({ data: referralRows });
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

  it('STAB-18 Requests: paginates all 1,050 real PostgreSQL records without 200 cap, duplicates, missing rows, or confidentiality leaks', async () => {
    // ۱. مدیر سیستم: تمام ۱۰۵۰ رکورد در ۲۱ صفحه ۵۰تایی بدون تکرار یا جاافتادگی
    const adminPageAll = await fetchAllPages(adminToken, '/office/requests', {}, 50);
    expect(adminPageAll.total).toBe(1050);
    expect(adminPageAll.items).toHaveLength(1050);
    const adminIds = new Set(adminPageAll.items.map((r) => r.id));
    expect(adminIds.size).toBe(1050);

    // ۲. مدیر اول (office:manage): ۸۵۰ درخواست عادی را می‌بیند؛ ۲۰۰ محرمانهٔ نامرتبط به او نشت نمی‌کند
    const mgr1All = await fetchAllPages(mgr1Token, '/office/requests', {}, 50);
    expect(mgr1All.total).toBe(850);
    expect(mgr1All.items).toHaveLength(850);
    const mgr1Ids = new Set(mgr1All.items.map((r) => r.id));
    expect(mgr1Ids.size).toBe(850);
    for (const r of mgr1All.items) {
      expect(r.confidentiality).toBe('NORMAL');
      expect(expectedCounts.confidentialIdsForMgr2Only.has(r.id)).toBe(false);
      expect(expectedCounts.delegatedConfidentialIds.has(r.id)).toBe(false);
    }

    // ۳. کارتابل تأییدهای مدیر ۱ (scope=approvals): دقیقاً ۸۰۰ مورد در جریان (با عبور کامل از مرز ۲۰۰)
    const mgr1Approvals = await fetchAllPages(
      mgr1Token,
      '/office/requests',
      { scope: 'approvals' },
      50,
    );
    expect(mgr1Approvals.total).toBe(800);
    expect(mgr1Approvals.items).toHaveLength(800);
    expect(new Set(mgr1Approvals.items.map((r) => r.id)).size).toBe(800);

    // ۴. جانشین (staffDelegate): صرفاً ۸۰ درخواست محرمانهٔ تفویض‌شده به خودش را می‌بیند
    const delegateAll = await fetchAllPages(delegateToken, '/office/requests', {}, 50);
    expect(delegateAll.total).toBe(80);
    expect(delegateAll.items).toHaveLength(80);
    for (const r of delegateAll.items) {
      expect(expectedCounts.delegatedConfidentialIds.has(r.id)).toBe(true);
    }

    // ۵. کارمند دیگر (staffOther): صرفاً ۵۰ درخواست خودش را می‌بیند، هیچ درخواست دیگری نشت نمی‌کند
    const otherAll = await fetchAllPages(staffOtherToken, '/office/requests', {}, 50);
    expect(otherAll.total).toBe(50);
    expect(otherAll.items).toHaveLength(50);
    for (const r of otherAll.items) {
      expect(expectedCounts.step2PendingIdsForMgr2.has(r.id)).toBe(true);
    }

    // ۶. کارتابل تأییدهای مدیر ۲ (scope=approvals): ۱۲۰ محرمانهٔ خودش + ۸۰ تفویض‌شده (approverUserId=mgr2) + ۵۰ مرحلهٔ دوم = ۲۵۰ مورد
    //    نباید ۸۰۰ مرحلهٔ WAITING اول را شامل شود
    const mgr2Approvals = await fetchAllPages(
      mgr2Token,
      '/office/requests',
      { scope: 'approvals' },
      50,
    );
    expect(mgr2Approvals.total).toBe(250);
    expect(mgr2Approvals.items).toHaveLength(250);
    for (const r of mgr2Approvals.items) {
      const expected =
        expectedCounts.confidentialIdsForMgr2Only.has(r.id) ||
        expectedCounts.delegatedConfidentialIds.has(r.id) ||
        expectedCounts.step2PendingIdsForMgr2.has(r.id);
      expect(expected).toBe(true);
    }
  });

  it('STAB-18 Correspondences: paginates all 1,020 real PostgreSQL records accurately per role and confidentiality', async () => {
    // ۱. مدیر سیستم: تمام ۱۰۲۰ مکاتبه بدون سقف ۲۰۰
    const adminCorr = await fetchAllPages(adminToken, '/office/correspondence', {}, 50);
    expect(adminCorr.total).toBe(1020);
    expect(adminCorr.items).toHaveLength(1020);
    expect(new Set(adminCorr.items.map((c) => c.id)).size).toBe(1020);

    // ۲. مدیر اول: ۸۲۰ مکاتبهٔ عادی (هیچ محرمانهٔ نامرتبطی نباید دیده شود)
    const mgr1Corr = await fetchAllPages(mgr1Token, '/office/correspondence', {}, 50);
    expect(mgr1Corr.total).toBe(820);
    expect(mgr1Corr.items).toHaveLength(820);
    for (const c of mgr1Corr.items) {
      expect(c.confidentiality).toBe('NORMAL');
    }

    // ۳. دبیر دبیرخانه (correspondence:register بدون office:manage): ۸۲۰ مکاتبهٔ عادی، بدون نشت محرمانه
    const secCorr = await fetchAllPages(secretaryToken, '/office/correspondence', {}, 50);
    expect(secCorr.total).toBe(820);
    expect(secCorr.items).toHaveLength(820);
    for (const c of secCorr.items) {
      expect(c.confidentiality).toBe('NORMAL');
    }

    // ۴. کارمند ارجاع‌گرفته: دقیقاً ۸۰ مکاتبهٔ محرمانهٔ ارجاع‌شده به خودش
    const delCorr = await fetchAllPages(delegateToken, '/office/correspondence', {}, 50);
    expect(delCorr.total).toBe(80);
    expect(delCorr.items).toHaveLength(80);
    for (const c of delCorr.items) {
      expect(expectedCounts.corrReferredToDelegate.has(c.id)).toBe(true);
    }
  });

  it('STAB-67 API: STAFF and SALES with reports:view access unified-operational-report cleanly while financial /reports/* stay 403', async () => {
    const server = app.getHttpServer();

    // STAFF با مجوز reports:view -> 200 در گزارش یکپارچه، 403 در تمام گزارش‌های مالی
    const staffUnified = await request(server)
      .get('/dashboard/unified-operational-report')
      .set('Authorization', `Bearer ${staffReporterToken}`)
      .expect(200);
    expect(staffUnified.body.workforceAvailability).toEqual({ availability: 'UNAUTHORIZED' });

    for (const finPath of [
      '/reports/periodic-sales',
      '/reports/periodic-profit',
      '/reports/debtors',
      '/reports/cheques',
    ]) {
      await request(server)
        .get(finPath)
        .set('Authorization', `Bearer ${staffReporterToken}`)
        .expect(403);
    }

    // SALES با مجوز reports:view -> 200 در گزارش یکپارچه، 403 در گزارش‌های مالی
    await request(server)
      .get('/dashboard/unified-operational-report')
      .set('Authorization', `Bearer ${salesReporterToken}`)
      .expect(200);

    for (const finPath of [
      '/reports/periodic-sales',
      '/reports/periodic-profit',
      '/reports/debtors',
      '/reports/cheques',
    ]) {
      await request(server)
        .get(finPath)
        .set('Authorization', `Bearer ${salesReporterToken}`)
        .expect(403);
    }

    // STAFF و SALES بدون مجوز -> 403 حتی در گزارش یکپارچه
    await request(server)
      .get('/dashboard/unified-operational-report')
      .set('Authorization', `Bearer ${staffPlainToken}`)
      .expect(403);

    await request(server)
      .get('/dashboard/unified-operational-report')
      .set('Authorization', `Bearer ${salesPlainToken}`)
      .expect(403);
  });
});
