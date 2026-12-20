import { ValidationPipe, INestApplication } from '@nestjs/common';
import { WsAdapter } from '@nestjs/platform-ws';
import { Test } from '@nestjs/testing';
import { PrismaClient, Role } from '@prisma/client';
import * as argon2 from 'argon2';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import request from 'supertest';

const API_ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(API_ROOT, '.env');
const MATURITY_TEST_DB = 'warehouse_os_maturity_e2e';
const FORBIDDEN_DB_NAMES = new Set([
  'warehouse_os',
  'warehouse_os_qa',
  'postgres',
  'template0',
  'template1',
]);

function readEnvDatabaseUrl(): string {
  if (!fs.existsSync(ENV_PATH)) {
    throw new Error(`Missing ${ENV_PATH}`);
  }
  const raw = fs.readFileSync(ENV_PATH, 'utf8');
  const match = raw.match(/^DATABASE_URL\s*=\s*"?([^"\n\r]+)"?/m);
  if (!match) {
    throw new Error('DATABASE_URL not found in apps/api/.env');
  }
  return match[1].trim();
}

function resolveIsolatedTestDb(): {
  testUrl: string;
  adminUrl: string;
  dbName: string;
} {
  const envUrl = new URL(readEnvDatabaseUrl());
  const targetUrl = new URL(envUrl.toString());
  targetUrl.pathname = `/${MATURITY_TEST_DB}`;

  const dbName = targetUrl.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (!dbName || FORBIDDEN_DB_NAMES.has(dbName.toLowerCase())) {
    throw new Error(`REFUSING TO RUN against forbidden DB "${dbName}"`);
  }
  const envDbName = envUrl.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
  if (dbName.toLowerCase() === envDbName.toLowerCase()) {
    throw new Error(`REFUSING TO RUN against active DB "${envDbName}"`);
  }

  const adminUrl = new URL(targetUrl.toString());
  adminUrl.pathname = '/postgres';
  adminUrl.searchParams.delete('schema');

  return {
    testUrl: targetUrl.toString(),
    adminUrl: adminUrl.toString(),
    dbName,
  };
}

const ISOLATED = resolveIsolatedTestDb();
process.env.DATABASE_URL = ISOLATED.testUrl;
process.env.NODE_ENV = 'test';
process.env.SMS_PROVIDER = 'console';
process.env.JWT_SECRET =
  process.env.JWT_SECRET || 'e2e-maturity-secret-do-not-use-in-prod-12345';
delete process.env.KAVENEGAR_API_KEY;
delete process.env.KARDO_LICENSE_COMPANY_ID;

import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/filters/app-exception.filter';
import { PrismaService } from '../src/prisma/prisma.service';

jest.setTimeout(180_000);

describe('Operational Maturity Full Lifecycle (Isolated PostgreSQL)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminToken = '';
  let staffToken = '';
  let salesToken = '';

  let adminUserId = '';
  let staffUserId = '';
  let staffEmployeeId = '';
  let departmentId = '';
  let warehouseId = '';
  let locationId = '';
  let cashAccountId = '';
  let supplierId = '';
  let customerId = '';
  let productId = '';

  beforeAll(async () => {
    const adminClient = new PrismaClient({
      datasources: { db: { url: ISOLATED.adminUrl } },
    });
    await adminClient.$connect();
    try {
      await adminClient.$executeRawUnsafe(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${ISOLATED.dbName}' AND pid <> pg_backend_pid()`,
      );
      await adminClient.$executeRawUnsafe(
        `DROP DATABASE IF EXISTS "${ISOLATED.dbName}"`,
      );
      await adminClient.$executeRawUnsafe(
        `CREATE DATABASE "${ISOLATED.dbName}"`,
      );
    } finally {
      await adminClient.$disconnect();
    }

    const prismaCli = require.resolve('prisma/build/index.js');
    execFileSync(
      process.execPath,
      [prismaCli, 'db', 'push', '--skip-generate', '--accept-data-loss'],
      {
        cwd: API_ROOT,
        env: { ...process.env, DATABASE_URL: ISOLATED.testUrl },
        stdio: 'pipe',
      },
    );

    const seqClient = new PrismaClient({
      datasources: { db: { url: ISOLATED.testUrl } },
    });
    await seqClient.$connect();
    try {
      await seqClient.$executeRawUnsafe(
        'CREATE SEQUENCE IF NOT EXISTS workshop_piece_code_seq;',
      );
      await seqClient.$executeRawUnsafe(
        'CREATE SEQUENCE IF NOT EXISTS "treasury_transaction_seq";',
      );
      await seqClient.$executeRawUnsafe(
        'CREATE SEQUENCE IF NOT EXISTS "CustomerPayout_number_seq";',
      );
      await seqClient.$executeRawUnsafe(
        'CREATE SEQUENCE IF NOT EXISTS "project_contract_seq";',
      );
    } finally {
      await seqClient.$disconnect();
    }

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

    prisma = moduleRef.get(PrismaService);

    const adminHash = await argon2.hash('AdminPass123!');
    const staffHash = await argon2.hash('StaffPass123!');
    const salesHash = await argon2.hash('SalesPass123!');

    const adminUser = await prisma.user.create({
      data: {
        username: 'e2e_admin',
        password: adminHash,
        fullName: 'مدیر آزمایشی بلوغ',
        role: Role.ADMIN,
        canManageSite: true,
        isActive: true,
      },
    });
    adminUserId = adminUser.id;

    const dept = await prisma.department.create({
      data: {
        name: 'کارگاه تولید آزمایشی',
        code: 'E2E-PROD',
        managerUserId: adminUser.id,
        managerName: adminUser.fullName,
      },
    });
    departmentId = dept.id;

    const staffUser = await prisma.user.create({
      data: {
        username: 'e2e_staff',
        password: staffHash,
        fullName: 'اپراتور کارگاه آزمایشی',
        role: Role.STAFF,
        permissions: ['workshop:supervisor'],
        isActive: true,
      },
    });
    staffUserId = staffUser.id;

    const staffEmployee = await prisma.employee.create({
      data: {
        personnelCode: 'E2E-101',
        firstName: 'رضا',
        lastName: 'محمدی',
        nationalId: '0011223344',
        mobile: '09120000101',
        jobTitle: 'اپراتور برش و مونتاژ',
        departmentId: dept.id,
        userId: staffUser.id,
        supervisorUserId: adminUser.id,
        isActive: true,
      },
    });
    staffEmployeeId = staffEmployee.id;

    await prisma.user.create({
      data: {
        username: 'e2e_sales',
        password: salesHash,
        fullName: 'فروشنده بدون گزارش سود',
        role: Role.SALES,
        permissions: [],
        isActive: true,
      },
    });

    const login = async (username: string, password: string) => {
      const res = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ username, password });
      expect([200, 201]).toContain(res.status);
      expect(res.body.access_token).toBeTruthy();
      return res.body.access_token as string;
    };

    adminToken = await login('e2e_admin', 'AdminPass123!');
    staffToken = await login('e2e_staff', 'StaffPass123!');
    salesToken = await login('e2e_sales', 'SalesPass123!');
  });

  afterAll(async () => {
    await app?.close();
  });

  it('1. creates warehouse, location, supplier, customer, product, and no-expiry lot', async () => {
    const whRes = await request(app.getHttpServer())
      .post('/warehouses')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'انبار مرکزی E2E', code: 'E2E-WH' });
    expect([200, 201]).toContain(whRes.status);
    warehouseId = whRes.body.id;

    const locType = await prisma.locationType.create({
      data: { warehouseId, name: 'قفسه', depth: 1 },
    });
    const locRes = await request(app.getHttpServer())
      .post('/locations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'قفسه A1',
        typeId: locType.id,
        warehouseId,
        code: 'E2E-A1',
        barcode: 'LOC-E2E-A1',
      });
    expect([200, 201]).toContain(locRes.status);
    locationId = locRes.body.id;

    const supRes = await request(app.getHttpServer())
      .post('/suppliers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'تأمین‌کننده چوب آمل', phone: '09111112233' });
    expect([200, 201]).toContain(supRes.status);
    supplierId = supRes.body.id;

    const custRes = await request(app.getHttpServer())
      .post('/sales/customers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ firstName: 'مشتری', lastName: 'آزمایشی' });
    expect([200, 201]).toContain(custRes.status);
    customerId = custRes.body.id;

    const prodRes = await request(app.getHttpServer())
      .post('/products')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'ورق ام‌دی‌اف ۱۸ میل سفید',
        sku: 'E2E-MDF-18',
        unit: 'ورق',
      });
    expect([200, 201]).toContain(prodRes.status);
    productId = prodRes.body.id;

    // Lot without expiry date must appear when includeNoExpiry=1
    const lotRes = await request(app.getHttpServer())
      .post('/inventory-lots')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        productId,
        lotNumber: 'LOT-E2E-NOEXP',
        quantity: 10,
        warehouseId,
        locationId,
      });
    expect([200, 201]).toContain(lotRes.status);

    const lotsWithoutToggle = await request(app.getHttpServer())
      .get('/inventory-lots/expiring?days=365')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(lotsWithoutToggle.status).toBe(200);
    expect(
      (lotsWithoutToggle.body as any[]).some((l) => l.lotNumber === 'LOT-E2E-NOEXP'),
    ).toBe(false);

    const lotsWithToggle = await request(app.getHttpServer())
      .get('/inventory-lots/expiring?days=3650&includeNoExpiry=1')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(lotsWithToggle.status).toBe(200);
    expect(
      (lotsWithToggle.body as any[]).some((l) => l.lotNumber === 'LOT-E2E-NOEXP'),
    ).toBe(true);
  });

  it('2. settles CASH purchase from treasury, updates stock & supplier stats', async () => {
    const accRes = await request(app.getHttpServer())
      .post('/treasury/accounts')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'صندوق اصلی E2E',
        type: 'CASH_DESK',
        balance: 100_000_000,
      });
    expect([200, 201]).toContain(accRes.status);
    cashAccountId = accRes.body.id;

    const purRes = await request(app.getHttpServer())
      .post('/purchases')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: 'e2e-pur-1',
        warehouseId,
        supplierId,
        payMethod: 'CASH',
        treasuryAccountId: cashAccountId,
        confirmPriceWarnings: true,
        lines: [
          {
            productId,
            locationId,
            quantity: 10,
            unitPrice: 2_000_000,
          },
        ],
      });
    expect([200, 201]).toContain(purRes.status);

    const accAfter = await prisma.treasuryAccount.findUniqueOrThrow({
      where: { id: cashAccountId },
    });
    expect(Number(accAfter.balance)).toBe(80_000_000);

    const supOne = await request(app.getHttpServer())
      .get(`/suppliers/${supplierId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(supOne.status).toBe(200);
    expect(supOne.body.purchaseCount).toBe(1);
    expect(Number(supOne.body.purchaseTotal)).toBe(20_000_000);
  });

  it('3. creates sales invoice, partial return, and passes GL trial balance & reconciliation with 0 discrepancy', async () => {
    const invRes = await request(app.getHttpServer())
      .post('/sales/invoices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: 'e2e-inv-1',
        warehouseId,
        customerId,
        lines: [
          {
            productId,
            locationId,
            quantity: 4,
            unitPrice: 3_500_000,
          },
        ],
        payments: [
          { method: 'CASH', amount: 10_000_000, treasuryAccountId: cashAccountId },
          { method: 'CREDIT', amount: 4_000_000 },
        ],
      });
    expect([200, 201]).toContain(invRes.status);
    const invoiceId = invRes.body.id as string;
    const saleLogId = invRes.body.lines[0].id as string;

    const retRes = await request(app.getHttpServer())
      .post('/sales/returns')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        idempotencyKey: 'e2e-ret-1',
        invoiceId,
        refundMethod: 'CREDIT',
        reason: 'تغییر تعداد سفارش مشتری',
        lines: [{ saleLogId, quantity: 1, restock: true }],
      });
    expect([200, 201]).toContain(retRes.status);

    const tbRes = await request(app.getHttpServer())
      .get('/vouchers/trial-balance')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(tbRes.status).toBe(200);
    const totalDebit = tbRes.body.totals?.debit ?? tbRes.body.totalDebit ?? 0;
    const totalCredit = tbRes.body.totals?.credit ?? tbRes.body.totalCredit ?? 0;
    expect(Math.abs(Number(totalDebit) - Number(totalCredit))).toBeLessThan(1);

    const recRes = await request(app.getHttpServer())
      .get('/vouchers/reconcile')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.journal?.unbalanced ?? 0).toBe(0);
    expect(recRes.body.ok).toBe(true);
  });

  it('4. records wood-industry DefectDossier, confirms attribution/cost, and reflects in Quality KPIs', async () => {
    const bom = await prisma.billOfMaterials.create({
      data: {
        code: 'E2E-BOM-1',
        name: 'کابینت زمینی استاندارد',
        productId,
        quantity: 1,
      },
    });
    const order = await prisma.productionOrder.create({
      data: {
        code: 'MO-E2E-1',
        bomId: bom.id,
        productId,
        targetQuantity: 5,
        status: 'IN_PROGRESS',
        customerName: 'مشتری آزمایشی',
        projectTitle: 'پروژه آشپزخانه E2E',
      },
    });

    const defRes = await request(app.getHttpServer())
      .post('/wood-industry/defects')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        productionOrderId: order.id,
        pieceIndex: 1,
        discoveryStationCode: 'ASSEMBLY',
        originStationCode: 'CUTTING',
        symptomCode: 'SAW_CHIP',
        severity: 'MEDIUM',
        description: 'لب‌پریدگی لبه ورق هنگام برش اولیه',
      });
    expect([200, 201]).toContain(defRes.status);
    const defectId = defRes.body.id as string;

    const revRes = await request(app.getHttpServer())
      .patch(`/wood-industry/defects/${defectId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'CONFIRMED',
        rootCause: 'WORKMANSHIP',
        attributionStatus: 'CONFIRMED',
        responsibleUserId: staffUserId,
        disposition: 'REWORK',
        hasEvidence: true,
        evidenceSummary: 'تطبیق با عکس قطعه در ایستگاه مونتاژ',
        materialScrapCost: 500_000,
        reworkLaborCost: 250_000,
        overheadCost: 50_000,
        expectedVersion: 1,
      });
    expect(revRes.status).toBe(200);

    const kpiRes = await request(app.getHttpServer())
      .get('/wood-industry/quality-kpis')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(kpiRes.status).toBe(200);
    expect(kpiRes.body.confirmedDefectCost).toBeGreaterThanOrEqual(800_000);
    const rateMetric = kpiRes.body.metrics?.confirmedDefectRate;
    expect(rateMetric).toBeDefined();
    expect(rateMetric.denominator).toBeGreaterThanOrEqual(rateMetric.numerator);
    expect(Number.isFinite(rateMetric.rate)).toBe(true);
    expect(rateMetric.rate).toBeLessThanOrEqual(100);
  });

  it('5. enforces HR advance approval vs treasury pay separation (STAB-37)', async () => {
    const leaveRes = await request(app.getHttpServer())
      .post('/hr/leaves/workflow')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        leaveType: 'DAILY',
        startDate: '2026-06-15T08:00:00.000Z',
        endDate: '2026-06-15T16:00:00.000Z',
        reason: 'مرخصی روزانه آزمایشی',
        idempotencyKey: 'e2e-leave-1',
      });
    expect([200, 201]).toContain(leaveRes.status);

    const advRes = await request(app.getHttpServer())
      .post('/hr/advances/workflow')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        amount: 5_000_000,
        periodYear: 1405,
        periodMonth: 3,
        reason: 'مساعده میان‌دوره E2E',
        idempotencyKey: 'e2e-adv-1',
      });
    expect([200, 201]).toContain(advRes.status);
    const advanceId = advRes.body.advance?.id ?? advRes.body.id;
    expect(advanceId).toBeTruthy();

    const decideRes = await request(app.getHttpServer())
      .post(`/hr/advances/${advanceId}/decide`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ action: 'APPROVE', comment: 'موافقت مدیر در E2E' });
    expect([200, 201]).toContain(decideRes.status);

    const afterApprove = await prisma.salaryAdvance.findUniqueOrThrow({
      where: { id: advanceId },
    });
    expect(afterApprove.status).toBe('APPROVED');

    // Paid summary must NOT count APPROVED advances before treasury payout
    const sumBeforePay = await request(app.getHttpServer())
      .get(`/hr/employees/${staffEmployeeId}/summary`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sumBeforePay.status).toBe(200);
    expect(sumBeforePay.body.advances.data.approvedUnpaidTotal).toBe(5_000_000);
    expect(sumBeforePay.body.advances.data.totalReceived).toBe(0);

    const payRes = await request(app.getHttpServer())
      .post(`/hr/advances/${advanceId}/pay`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        paidDate: '2026-06-15T10:00:00.000Z',
        trackingCode: 'TRX-E2E-001',
        paymentMethod: 'TRANSFER',
      });
    expect([200, 201]).toContain(payRes.status);

    const sumAfterPay = await request(app.getHttpServer())
      .get(`/hr/employees/${staffEmployeeId}/summary`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(sumAfterPay.status).toBe(200);
    expect(sumAfterPay.body.advances.data.totalReceived).toBe(5_000_000);
    expect(sumAfterPay.body.advances.data.paidOpenTotal).toBe(5_000_000);
  });

  it('6. verifies self-service password change, SALES report boundary, and manager reports consistency', async () => {
    const wrongPassRes = await request(app.getHttpServer())
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        currentPassword: 'WrongPassword!',
        newPassword: 'StaffNewPass456!',
      });
    expect(wrongPassRes.status).toBe(400);

    const okPassRes = await request(app.getHttpServer())
      .patch('/users/me/password')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        currentPassword: 'StaffPass123!',
        newPassword: 'StaffNewPass456!',
      });
    expect(okPassRes.status).toBe(200);

    const reloginRes = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ username: 'e2e_staff', password: 'StaffNewPass456!' });
    expect([200, 201]).toContain(reloginRes.status);
    expect(reloginRes.body.access_token).toBeTruthy();

    const forbiddenSalesRes = await request(app.getHttpServer())
      .get('/reports/periodic-profit')
      .set('Authorization', `Bearer ${salesToken}`);
    expect(forbiddenSalesRes.status).toBe(403);

    const adminDashRes = await request(app.getHttpServer())
      .get('/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminDashRes.status).toBe(200);

    const mgrOverviewRes = await request(app.getHttpServer())
      .get('/dashboard/manager-overview')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(mgrOverviewRes.status).toBe(200);

    const unifiedRes = await request(app.getHttpServer())
      .get('/dashboard/unified-operational-report')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(unifiedRes.status).toBe(200);

    const profitRes = await request(app.getHttpServer())
      .get('/reports/periodic-profit')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(profitRes.status).toBe(200);
    expect(profitRes.body.summary).toBeDefined();
  });
});
