import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as crypto from 'crypto';
import * as dns from 'dns/promises';
import { PrismaService } from '../prisma/prisma.service';
import { IntegrationsService } from './integrations.service';

jest.mock('dns/promises', () => ({
  lookup: jest.fn(),
}));

describe('IntegrationsService', () => {
  let service: IntegrationsService;
  const originalFetch = global.fetch;
  let fetchMock: jest.Mock;

  const mockIntegration = {
    id: 'int-woo-1',
    type: 'WOOCOMMERCE',
    name: 'فروشگاه آنلاین کاردو',
    apiUrl: 'https://shop.kardo.ir',
    apiKey: 'ck_test123',
    apiSecret: 'cs_test456',
    syncInventory: true,
    syncPrices: true,
    autoCreateInvoice: true,
    isActive: true,
    status: 'CONNECTED',
  };

  const mockWebhook = {
    id: 'wh-1',
    name: 'سامانه حسابداری طرف سوم',
    targetUrl: 'https://api.external.com/webhook',
    secret: 'super-secret-key-1234',
    events: ['invoice.created', 'payment.received'],
    isActive: true,
  };

  const mockPrisma = {
    integrationConfig: {
      findMany: jest.fn().mockResolvedValue([mockIntegration]),
      findFirst: jest.fn().mockResolvedValue(null),
      findUnique: jest.fn().mockResolvedValue(mockIntegration),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'int-new', ...args.data })),
      update: jest.fn().mockImplementation((args) => Promise.resolve({ ...mockIntegration, ...args.data })),
    },
    webhookEndpoint: {
      findMany: jest.fn().mockResolvedValue([mockWebhook]),
      findUnique: jest.fn().mockResolvedValue(mockWebhook),
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'wh-new', ...args.data })),
    },
    webhookLog: {
      create: jest.fn().mockImplementation((args) => Promise.resolve({ id: 'log-1', ...args.data })),
      findMany: jest.fn().mockResolvedValue([]),
    },
    product: {
      findMany: jest.fn().mockResolvedValue([{ id: 'p1', sku: 'SKU-1', name: 'کابینت', prices: [{ salePrice: 5000000 }], inventories: [{ quantity: 4 }] }]),
      count: jest.fn().mockResolvedValue(6),
    },
    category: {
      count: jest.fn().mockResolvedValue(3),
    },
    saleInvoice: {
      findMany: jest.fn().mockResolvedValue([
        { subtotal: 15000000, discount: 0, financeCharge: 0, total: 15000000, profit: 4500000, customerId: 'c1', createdAt: new Date('2026-10-25T00:00:00Z') },
        { subtotal: 5000000, discount: 0, financeCharge: 0, total: 5000000, profit: 1500000, customerId: 'c1', createdAt: new Date('2026-11-01T00:00:00Z') },
      ]),
      groupBy: jest.fn().mockResolvedValue([{ customerId: 'c1', _count: { _all: 2 } }]),
    },
    saleReturn: {
      aggregate: jest.fn().mockResolvedValue({ _sum: { refundAmount: 0 } }),
    },
    $queryRaw: jest.fn().mockResolvedValue([{ totalValue: 28000000 }]),
    productionOrder: {
      count: jest.fn().mockResolvedValue(2),
    },
    repairOrder: {
      count: jest.fn().mockResolvedValue(2),
      aggregate: jest.fn().mockResolvedValue({ _sum: { totalAmount: 12000000 } }),
    },
    payrollPeriod: {
      findMany: jest.fn().mockResolvedValue([
        { year: 1405, month: 8, totalGrossPay: 300000000 },
      ]),
      aggregate: jest.fn().mockResolvedValue({ _sum: { totalGrossPay: 300000000 } }),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IntegrationsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<IntegrationsService>(IntegrationsService);
    jest.clearAllMocks();

    (dns.lookup as jest.Mock).mockResolvedValue([
      { address: '93.184.216.34', family: 4 },
    ]);

    fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: jest.fn().mockResolvedValue('{"received":true}'),
    });
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('تنظیمات ووکامرس و وب‌هوک‌ها را با ماسک‌کردن کلیدهای محرمانه برمی‌گرداند (#86)', async () => {
    mockPrisma.integrationConfig.findMany.mockResolvedValue([mockIntegration]);
    mockPrisma.webhookEndpoint.findMany.mockResolvedValue([mockWebhook]);

    const list = await service.getIntegrations();
    expect(list).toHaveLength(1);
    expect(list[0].type).toBe('WOOCOMMERCE');
    expect(list[0].apiSecret).toBe('••••••••');
    expect(list[0].apiSecret).not.toBe('cs_test456');
    expect(list[0].hasApiSecret).toBe(true);

    const webhooks = await service.getWebhooks();
    expect(webhooks).toHaveLength(1);
    expect(webhooks[0].secret).toBe('••••••••');
    expect(webhooks[0].secret).not.toBe('super-secret-key-1234');
    expect(webhooks[0].hasSecret).toBe(true);
  });

  it('هنگام ویرایش اتصال با مقدار ماسک‌شده، apiSecret قبلی را حفظ می‌کند (#86)', async () => {
    mockPrisma.integrationConfig.findFirst.mockResolvedValue(mockIntegration);

    const saved = await service.saveIntegration({
      type: 'WOOCOMMERCE',
      name: 'فروشگاه جدید',
      apiUrl: 'https://shop.kardo.ir',
      apiKey: 'ck_test123',
      apiSecret: '••••••••',
    } as never);

    expect(mockPrisma.integrationConfig.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ apiSecret: 'cs_test456' }),
      }),
    );
    expect(saved.apiSecret).toBe('••••••••');
  });

  it('آدرس‌های محلی و IP خصوصی را برای جلوگیری از SSRF رد می‌کند (#86)', async () => {
    await expect(
      service.saveIntegration({
        type: 'WOOCOMMERCE',
        name: 'Local',
        apiUrl: 'http://127.0.0.1:8080',
        apiKey: 'k',
        apiSecret: 's',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'Metadata SSRF',
        targetUrl: 'http://169.254.169.254/latest/meta-data',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'Localhost SSRF',
        targetUrl: 'http://localhost:3000/internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'Trailing-dot localhost SSRF',
        targetUrl: 'http://localhost./internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'Trailing-dot subdomain localhost SSRF',
        targetUrl: 'http://foo.localhost./internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'IPv4-compatible IPv6 SSRF',
        targetUrl: 'http://[::127.0.0.1]/internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'IPv4-translated IPv6 SSRF',
        targetUrl: 'http://[::ffff:0:127.0.0.1]/internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createWebhook({
        name: 'NAT64 embedded private IPv4 SSRF',
        targetUrl: 'http://[64:ff9b::127.0.0.1]/internal',
      } as never),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(mockPrisma.integrationConfig.create).not.toHaveBeenCalled();
    expect(mockPrisma.webhookEndpoint.create).not.toHaveBeenCalled();
  });

  it('در صورت خطا یا پاسخ خالی DNS به صورت fail-closed از ارسال جلوگیری می‌کند', async () => {
    mockPrisma.webhookEndpoint.findMany.mockResolvedValue([mockWebhook]);
    (dns.lookup as jest.Mock).mockRejectedValueOnce(new Error('ENOTFOUND'));

    const failedLookupResult = await service.dispatchWebhook('invoice.created', { ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(failedLookupResult).toHaveLength(1);
    expect(failedLookupResult[0].statusCode).toBe(400);
    expect(failedLookupResult[0].isSuccess).toBe(false);

    (dns.lookup as jest.Mock).mockResolvedValueOnce([]);
    await expect(service.syncWooCommerce('int-woo-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();

    (dns.lookup as jest.Mock).mockResolvedValueOnce([
      { address: '::ffff:0:127.0.0.1', family: 6 },
    ]);
    await expect(service.syncWooCommerce('int-woo-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('رویداد وب‌هوک را با fetch واقعی، امضای HMAC-SHA256 و redirect error ارسال می‌کند (#86)', async () => {
    mockPrisma.webhookEndpoint.findMany.mockResolvedValue([mockWebhook]);

    const result = await service.dispatchWebhook('invoice.created', {
      invoiceId: 'inv-1001',
      totalAmount: 45000000,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.external.com/webhook');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');

    const headers = init.headers as Record<string, string>;
    expect(headers['X-Kardo-Event']).toBe('invoice.created');
    const expectedSig = crypto
      .createHmac('sha256', mockWebhook.secret)
      .update(String(init.body))
      .digest('hex');
    expect(headers['X-Kardo-Signature']).toBe(expectedSig);

    expect(result).toHaveLength(1);
    expect(result[0].statusCode).toBe(200);
    expect(result[0].isSuccess).toBe(true);
    expect(mockPrisma.webhookLog.create).toHaveBeenCalled();
  });

  it('اگر DNS دامنه به IP خصوصی حل شود، از ارسال وب‌هوک جلوگیری و خطای ۴۰۰ ثبت می‌کند (#86)', async () => {
    mockPrisma.webhookEndpoint.findMany.mockResolvedValue([mockWebhook]);
    (dns.lookup as jest.Mock).mockResolvedValue([
      { address: '10.0.0.15', family: 4 },
    ]);

    const result = await service.dispatchWebhook('invoice.created', { ok: true });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0].statusCode).toBe(400);
    expect(result[0].isSuccess).toBe(false);
  });

  it('triggerWebhookTest فقط به endpointId درخواست‌شده ارسال می‌کند و به بقیه broadcast نمی‌کند (#86)', async () => {
    mockPrisma.webhookEndpoint.findUnique.mockResolvedValue(mockWebhook);

    const res = await service.triggerWebhookTest({
      endpointId: 'wh-1',
      event: 'invoice.created',
      payload: { test: true },
    });

    expect(mockPrisma.webhookEndpoint.findUnique).toHaveBeenCalledWith({
      where: { id: 'wh-1' },
    });
    expect(mockPrisma.webhookEndpoint.findMany).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res).toHaveLength(1);
    expect(res[0].endpointId).toBe('wh-1');

    mockPrisma.webhookEndpoint.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.triggerWebhookTest({ endpointId: 'missing', event: 'invoice.created' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('syncWooCommerce درخواست واقعی HTTP به ووکامرس می‌زند و وضعیت اتصال را به‌روز می‌کند (#86)', async () => {
    mockPrisma.integrationConfig.findUnique.mockResolvedValue(mockIntegration);

    const res = await service.syncWooCommerce('int-woo-1');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://shop.kardo.ir/wp-json/wc/v3/products/batch');
    expect(init.method).toBe('POST');
    expect(init.redirect).toBe('error');
    expect(res.status).toBe('SUCCESS');
    expect(mockPrisma.integrationConfig.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'int-woo-1' },
        data: expect.objectContaining({ status: 'CONNECTED', lastError: null }),
      }),
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 502,
      text: jest.fn().mockResolvedValue('Bad Gateway'),
    });
    await expect(service.syncWooCommerce('int-woo-1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(mockPrisma.integrationConfig.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'int-woo-1' },
        data: expect.objectContaining({ status: 'ERROR' }),
      }),
    );
  });

  it('شاخص‌های BI را از داده‌های واقعی بدون اعداد ثابت محاسبه می‌کند و حقوق هفتگی و تعمیرگاه را درست می‌سنجد (باگ‌های ۲۵، ۲۶ و ۲۷)', async () => {
    const bi = await service.getBiExecutiveMetrics();
    expect(bi.totalRevenue).toBe(20000000);
    expect(bi.grossProfit).toBe(6000000);
    expect(bi.grossProfitMargin).toBe(30); // واقعی ۶م از ۲۰م، نه ۳۸٪ ثابت
    expect(bi.customerRetentionRate).toBe(100); // هر ۱ مشتری ۲ فاکتور دارد، نه ۸۴.۵٪ ثابت
    expect(bi.inventoryTurnoverRatio).toBe(0.5); // ۱۴م بهای تمام‌شده ÷ ۲۸م ارزش انبار، نه ۴.۸ ثابت
    expect(bi.payrollExpense).toBe(300000000);

    // بدون داده، شاخص‌های وابسته باید null برگردانند نه اعداد ثابت تقلبی
    mockPrisma.saleInvoice.findMany.mockResolvedValueOnce([]);
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ totalValue: 0 }]);
    mockPrisma.productionOrder.count.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    const emptyBi = await service.getBiExecutiveMetrics();
    expect(emptyBi.grossProfitMargin).toBeNull();
    expect(emptyBi.inventoryTurnoverRatio).toBeNull();
    expect(emptyBi.customerRetentionRate).toBeNull();
    expect(emptyBi.productionFulfillmentRate).toBeNull();

    // بازه ۷ روزه داخل آبان ۱۴۰۵: حقوق ۳۰۰ میلیونی ۳۰ روزه باید به ۷۰ میلیون (۷ روز) تسهیم شود
    // و تعمیرگاه باید لغوشده‌ها را کنار بگذارد
    mockPrisma.repairOrder.aggregate
      .mockResolvedValueOnce({ _sum: { totalAmount: 9000000 } }) // DELIVERED
      .mockResolvedValueOnce({ _sum: { totalAmount: 4000000 } }); // IN_PROGRESS/READY
    const weekly = await service.getBiExecutiveMetrics({
      startDate: '2026-10-23T00:00:00.000Z',
      endDate: '2026-10-30T00:00:00.000Z',
    });
    expect(weekly.payrollMeta).toMatchObject({
      registeredExpense: 300000000,
      periodExpense: 70000000,
      isProrated: true,
      calculatedDays: 7,
      hasData: true,
    });
    expect(weekly.repairRevenue).toBe(9000000);
    expect(weekly.repairEstimatedRevenue).toBe(4000000);
    expect(mockPrisma.repairOrder.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { not: 'CANCELLED' } }),
      }),
    );
  });

  it('07.09-F08: aligns BI sales/profit with periodic-profit (financeCharge & saleReturn), Jalali Tehran (+03:30) bounds, and WarehouseAccessService scopes', async () => {
    // 1. Invoice with financeCharge + discount + saleReturn -> matches periodic-profit formulas
    mockPrisma.saleInvoice.findMany.mockResolvedValueOnce([
      {
        subtotal: 10_000_000,
        discount: 1_000_000,
        financeCharge: 2_000_000,
        total: 11_000_000,
        profit: 3_000_000,
        customerId: 'c1',
        createdAt: new Date('2026-10-23T10:00:00.000Z'),
      },
    ]);
    mockPrisma.saleReturn.aggregate.mockResolvedValueOnce({
      _sum: { refundAmount: 1_500_000 },
    });
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ totalValue: 20_000_000 }]);

    // Exact 7-day Tehran boundary of Aban 1..7 1405 (2026-10-22T20:30Z -> 2026-10-29T20:29:59.999Z)
    const tehranWeek = await service.getBiExecutiveMetrics({
      startDate: '2026-10-22T20:30:00.000Z',
      endDate: '2026-10-29T20:29:59.999Z',
    });

    expect(tehranWeek.grossRevenue).toBe(11_000_000);
    expect(tehranWeek.returnsAmount).toBe(1_500_000);
    expect(tehranWeek.totalRevenue).toBe(9_500_000);
    expect((tehranWeek as any).goodsRevenue).toBe(7_500_000);
    expect((tehranWeek as any).financeCharge).toBe(2_000_000);
    expect(tehranWeek.grossProfit).toBe(3_000_000);
    expect((tehranWeek as any).totalProfit).toBe(5_000_000);
    expect(tehranWeek.grossProfitMargin).toBe(33.33);
    expect(tehranWeek.payrollMeta).toMatchObject({
      calculatedDays: 7,
      periodExpense: 70_000_000,
      isProrated: true,
    });

    // 2. WarehouseAccessService filtering for inventoryValue & turnover across single, multi, zero, and unrestricted scopes
    const warehouseAccess = { resolveAllowedWarehouseIds: jest.fn() };
    const scopedService = new IntegrationsService(mockPrisma as any, warehouseAccess as any);

    // Single warehouse
    warehouseAccess.resolveAllowedWarehouseIds.mockResolvedValueOnce(['wh-1']);
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ totalValue: 10_000_000 }]);
    const singleWh = await scopedService.getBiExecutiveMetrics({}, { userId: 'u1', role: 'MANAGER' });
    const singleSql = mockPrisma.$queryRaw.mock.calls.at(-1)?.[0].join('?') ?? '';
    expect(singleSql).toContain('Location');
    expect(singleSql).toContain('warehouseId');
    expect((singleWh as any).inventoryValue).toBe(10_000_000);

    // Multi warehouse
    warehouseAccess.resolveAllowedWarehouseIds.mockResolvedValueOnce(['wh-1', 'wh-2']);
    mockPrisma.$queryRaw.mockResolvedValueOnce([{ totalValue: 25_000_000 }]);
    const multiWh = await scopedService.getBiExecutiveMetrics({}, { userId: 'u2', role: 'MANAGER' });
    expect((multiWh as any).inventoryValue).toBe(25_000_000);

    // Zero warehouse ([]) -> skips $queryRaw, inventoryValue = 0, inventoryTurnoverRatio = null
    const rawCountBeforeZero = mockPrisma.$queryRaw.mock.calls.length;
    warehouseAccess.resolveAllowedWarehouseIds.mockResolvedValueOnce([]);
    const zeroWh = await scopedService.getBiExecutiveMetrics({}, { userId: 'u3', role: 'MANAGER' });
    expect(mockPrisma.$queryRaw.mock.calls.length).toBe(rawCountBeforeZero);
    expect((zeroWh as any).inventoryValue).toBe(0);
    expect(zeroWh.inventoryTurnoverRatio).toBeNull();
  });
});
