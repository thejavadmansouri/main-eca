/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/require-await */
import { Role } from '@prisma/client';
import { QuickIntentRouterService } from './quick-intent-router.service';

describe('QuickIntentRouterService', () => {
  const adminActor = { userId: 'u-admin', role: Role.ADMIN };
  const managerActor = { userId: 'u-mgr', role: Role.MANAGER };
  const salesActor = { userId: 'u-sales', role: Role.SALES };
  const staffActor = { userId: 'u-staff', role: Role.STAFF };

  function buildRouter(overrides: Record<string, any> = {}) {
    const prisma: any = {
      shopSettings: {
        findUnique: jest.fn(async () => ({ storedUnit: 'RIAL' })),
      },
      productionOrder: {
        findMany: jest.fn(async () => [
          {
            code: 'ORD-104',
            status: 'IN_PROGRESS',
            intakeStage: 'CONFIRMED',
            targetQuantity: 10,
            completedQuantity: 4,
            dueDate: new Date('2026-12-20T10:00:00Z'),
            customer: { firstName: 'علی', lastName: 'رضایی' },
            product: { name: 'درب کابینت' },
          },
        ]),
      },
      appointment: {
        findMany: jest.fn(async () => [
          {
            id: 'app-1',
            title: 'بازدید پروژه ونک',
            startTime: new Date('2026-12-17T10:30:00Z'), // 14:00 Tehran (+03:30)
            endTime: new Date('2026-12-17T11:30:00Z'),
            address: 'ونک',
            customer: { firstName: 'رضا', lastName: 'کریمی' },
          },
        ]),
      },
      product: {
        findMany: jest.fn(async () => [
          {
            id: 'p1',
            name: 'ورق MDF سفید مات',
            sku: 'MDF-W18',
            unit: 'برگ',
            inventories: [{ quantity: 14 }, { quantity: 6 }],
          },
        ]),
      },
      customer: {
        findMany: jest.fn(async () => [
          { id: 'c1', firstName: 'حسن', lastName: 'محمدی' },
        ]),
      },
      customerLedger: {
        aggregate: jest.fn(async () => ({ _sum: { amount: 1_000_000 } })),
      },
      cheque: {
        findMany: jest.fn(async () => [
          {
            number: 'CHQ-778',
            amount: 5_000_000,
            dueDate: new Date('2026-12-19T08:00:00Z'),
            status: 'IN_HAND',
            holderName: null,
            counterpartyCustomer: { firstName: 'محسن', lastName: 'نوری' },
          },
        ]),
      },
      productShortage: {
        findMany: jest.fn(async () => [
          {
            productName: 'لولا آرام‌بند',
            quantity: 25,
            customer: { firstName: 'سعید', lastName: 'پناهی' },
          },
        ]),
      },
      workTask: {
        findMany: jest.fn(async () => [
          {
            id: 'wt-1',
            kind: 'PICK',
            priority: 'URGENT',
            status: 'PENDING',
            note: 'ارسال سفارش فوری',
            createdAt: new Date(),
          },
        ]),
      },
      aiUsageLog: {
        aggregate: jest.fn(async () => ({
          _sum: { costToman: 320, totalTokens: 1850 },
          _count: { _all: 3 },
        })),
      },
      woodOrderDraft: {
        findUnique: jest.fn(async () => ({
          title: 'درب آشپزخانه ونک',
          revision: 2,
        })),
      },
      ...overrides,
    };

    return { router: new QuickIntentRouterService(prisma), prisma };
  }

  it('1. handles help intent', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'راهنما',
      actor: adminActor,
    });
    expect(res?.intent).toBe('help');
    expect(res?.reply).toContain('سوالات آماده');
  });

  it('2. handles order_status by customer name', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'سفارش آقای رضایی به کجا رسیده؟',
      actor: adminActor,
    });
    expect(res?.intent).toBe('order_status');
    expect(res?.reply).toContain('ORD-104');
  });

  it('3. handles order_status by code', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'وضعیت سفارش ORD-104 چطوره؟',
      actor: adminActor,
    });
    expect(res?.intent).toBe('order_status');
    expect(res?.reply).toContain('ORD-104');
  });

  it('4. handles overdue orders', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'سفارش‌های عقب‌افتاده کدام‌ها هستند؟',
      actor: adminActor,
    });
    expect(res?.intent).toBe('orders_overdue');
    expect(res?.reply).toContain('عقب‌افتاده');
  });

  it('5. handles orders due today and tomorrow', async () => {
    const { router } = buildRouter();
    const resToday = await router.tryHandle({
      message: 'سفارش‌های تحویل امروز',
      actor: adminActor,
    });
    expect(resToday?.intent).toBe('orders_due');

    const resTomorrow = await router.tryHandle({
      message: 'تحویل‌های فردا چیا هستند؟',
      actor: adminActor,
    });
    expect(resTomorrow?.intent).toBe('orders_due');
  });

  it('6. handles appointments at a given hour (both conflict and free)', async () => {
    const { router } = buildRouter();
    const conflict = await router.tryHandle({
      message: 'آیا امروز ساعت ۱۴ قرار دارم؟',
      actor: adminActor,
    });
    expect(conflict?.intent).toBe('appointments');
    expect(conflict?.reply).toContain('بازدید پروژه ونک');

    const free = await router.tryHandle({
      message: 'امروز ساعت ۱۹ قرار دارم؟',
      actor: adminActor,
    });
    expect(free?.intent).toBe('appointments');
    expect(free?.reply).toContain('قراری ثبت نشده');
  });

  it('7. handles inventory stock query', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'موجودی ورق MDF سفید چقدره؟',
      actor: staffActor,
    });
    expect(res?.intent).toBe('inventory_stock');
    expect(res?.reply).toContain('ورق MDF سفید مات');
    expect(res?.reply).toContain('۲۰');
  });

  it('8. handles shortages query', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'کسری‌های انبار چیا هستند؟',
      actor: staffActor,
    });
    expect(res?.intent).toBe('shortages');
    expect(res?.reply).toContain('لولا آرام‌بند');
  });

  it('9. handles my_tasks query', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'کارهای من چیا هستند؟',
      actor: staffActor,
    });
    expect(res?.intent).toBe('my_tasks');
    expect(res?.reply).toContain('برداشت انبار');
  });

  it('10. converts customer_balance from RIAL to Toman and blocks STAFF', async () => {
    const { router, prisma } = buildRouter();
    const allowed = await router.tryHandle({
      message: 'مانده حساب آقای محمدی چقدره؟',
      actor: salesActor,
    });
    expect(allowed?.intent).toBe('customer_balance');
    // 1,000,000 Rial -> 100,000 Toman (Persian numerals)
    expect(allowed?.reply).toContain('۱۰۰٬۰۰۰ تومان');

    const denied = await router.tryHandle({
      message: 'مانده حساب آقای محمدی چقدره؟',
      actor: staffActor,
    });
    expect(denied?.intent).toBe('customer_balance');
    expect(denied?.reply).toContain('دسترسی');
    expect(prisma.customerLedger.aggregate).toHaveBeenCalledTimes(1);
  });

  it('11. allows cheques_due for MANAGER and blocks SALES', async () => {
    const { router } = buildRouter();
    const mgr = await router.tryHandle({
      message: 'چک‌های این هفته را نشان بده',
      actor: managerActor,
    });
    expect(mgr?.intent).toBe('cheques_due');
    expect(mgr?.reply).toContain('۵۰۰٬۰۰۰ تومان');

    const sales = await router.tryHandle({
      message: 'چک‌های سررسید را نشان بده',
      actor: salesActor,
    });
    expect(sales?.intent).toBe('cheques_due');
    expect(sales?.reply).toContain('فقط برای مدیر');
  });

  it('12. handles draft_ai_cost in Toman', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'هزینه هوش مصنوعی این طراحی چقدر شده؟',
      actor: adminActor,
      draftId: 'draft-1',
    });
    expect(res?.intent).toBe('draft_ai_cost');
    expect(res?.reply).toContain('۳۲۰ تومان');
  });

  it('13. returns null for design requests so LLM studio tools handle them', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'یه درب ۴۰ در ۷۰ هایگلاس بساز',
      actor: adminActor,
    });
    expect(res).toBeNull();
  });

  it('14. returns null for [PROJECT_BRIEF] messages', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: '[PROJECT_BRIEF]\nمشتری: رضا\nسفارش ۴ درب کابینت',
      actor: adminActor,
    });
    expect(res).toBeNull();
  });

  it('15. returns null for general order question when in design mode', async () => {
    const { router } = buildRouter();
    const res = await router.tryHandle({
      message: 'سفارش آقای رضایی به کجا رسیده؟',
      actor: adminActor,
      mode: 'design',
    });
    expect(res).toBeNull();
  });

  it('16. does not match word مهندس as "من" filter or چکار as "چک"', async () => {
    const { router, prisma } = buildRouter();
    await router.tryHandle({
      message: 'قرار مهندس رضایی امروز ساعت ۱۴ چیه؟',
      actor: adminActor,
    });
    const appCallArg = prisma.appointment.findMany.mock.calls[0]?.[0];
    expect(appCallArg?.where?.responsibleUserId).toBeUndefined();

    const chRes = await router.tryHandle({
      message: 'امروز چکار باید بکنم؟',
      actor: managerActor,
    });
    expect(chRes).toBeNull();
  });

  it('17. recognizes complex voice island/coffee-bar prompts as design prompts and never hijacks them', async () => {
    const { router } = buildRouter();
    const voicePrompt =
      'برای آقای رضایی یک جزیره کپسولی ۲۸۰ سانتی با سینک و دیواره آبشاری و ستون فلووت بساز';
    expect(router.isDesignOrProjectPrompt(voicePrompt)).toBe(true);
    const res = await router.tryHandle({
      message: voicePrompt,
      actor: adminActor,
      mode: 'general',
    });
    expect(res).toBeNull();
  });
});
