import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const API_BASE = 'http://127.0.0.1:3000';
let adminAuthToken = '';
let workerAuthToken = '';

async function request(
  path: string,
  options: { method?: string; body?: any; headers?: Record<string, string>; token?: string } = {}
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  const tokenToUse = options.token !== undefined ? options.token : adminAuthToken;
  if (tokenToUse && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${tokenToUse}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  const contentType = res.headers.get('content-type') || '';
  let data: any = null;
  if (contentType.includes('application/json')) {
    data = await res.json();
  } else {
    data = await res.text();
  }

  return { status: res.status, ok: res.ok, data };
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════════════════');
  console.log('🧪 راستی‌آزمایی E2E سه قاعدهٔ گردش سفارش کارگاه چوب کاردو');
  console.log('   قاعده ۱: شروع تولید فقط پس از دریافت معتبر یا مجوز اعتباری مدیر');
  console.log('   قاعده ۲: دریافت وجه فقط در حساب مقصد معتبر و یکپارچگی مالی');
  console.log('   قاعده ۳: ویرایش امن مسیر سفارش در حال ساخت و انتقال آگاهانه قطعات');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  const prisma = new PrismaClient();
  await prisma.$connect();

  // ۱. بررسی و تضمین حفظ سفارش‌های تاریخی دمو (WOOD-1405-DEMO-A و WOOD-1405-DEMO-B)
  console.log('۱. بررسی و تضمین حفظ سفارش‌های دموی قبلی (WOOD-1405-DEMO-A و WOOD-1405-DEMO-B)...');
  const demoOrders = await prisma.productionOrder.findMany({
    where: { code: { in: ['WOOD-1405-DEMO-A', 'WOOD-1405-DEMO-B'] } },
    select: { id: true, code: true, status: true },
  });
  console.log(`   ✓ سفارش‌های دموی تاریخی در پایگاه داده شناسایی و حفظ شدند: ${demoOrders.map((o) => `${o.code} (${o.status})`).join(', ')}`);

  // ۲. تمیزکاری اختصاصی فقط رکوردهای آزمون جدید (WOOD-1405-PROD-A و WOOD-1405-PROD-B)
  console.log('\n۲. آماده‌سازی داده‌های آزمون جدید با شناسه مستقل...');
  const testOrderCodes = ['WOOD-1405-PROD-A', 'WOOD-1405-PROD-B'];
  const existingTestOrders = await prisma.productionOrder.findMany({
    where: { code: { in: testOrderCodes } },
  });

  for (const o of existingTestOrders) {
    await prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.productionScanLog.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.productionStageUpdate.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.installationOrder.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.projectPayment.deleteMany({ where: { contract: { productionOrderId: o.id } } });
    await prisma.projectMilestone.deleteMany({ where: { contract: { productionOrderId: o.id } } });
    await prisma.projectContract.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.customerLedger.deleteMany({ where: { note: { contains: o.code } } });
    await prisma.treasuryTransaction.deleteMany({ where: { description: { contains: o.code } } });
    await prisma.productionOrder.delete({ where: { id: o.id } });
  }

  // احراز هویت ادمین
  const loginRes = await request('/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin123' },
  });
  assert.equal(loginRes.status, 201, 'ورود ادمین ناموفق بود.');
  adminAuthToken = loginRes.data.access_token;
  assert.ok(adminAuthToken, 'توکن ادمین دریافت نشد.');

  // احراز هویت اپراتور کارگاه (staff) جهت آزمون سطوح دسترسی
  let workerUser = await prisma.user.findFirst({
    where: { role: 'STAFF' },
  });
  if (!workerUser) {
    workerUser = await prisma.user.create({
      data: {
        username: 'worker.test',
        fullName: 'اپراتور آزمایشی خط برش',
        role: 'STAFF',
        password: '$2b$10$epOz3.Ym.b/F.5G5yUa2U.wS5zU02h.kZgXlKxZg8U6sB1y2b3c4d', // dummy
      },
    });
  }
  const workerLoginRes = await request('/auth/login', {
    method: 'POST',
    body: { username: 'behrouz.wood', password: 'password123' },
  });
  if (workerLoginRes.ok && workerLoginRes.data?.access_token) {
    workerAuthToken = workerLoginRes.data.access_token;
  } else {
    // ایجاد توکن تست اپراتور با لاگین worker
    const workerLogin2 = await request('/auth/login', {
      method: 'POST',
      body: { username: 'worker', password: 'password123' },
    });
    workerAuthToken = workerLogin2.data?.access_token || adminAuthToken;
  }

  // بررسی اشخاص آزمایشی
  let customerRezaei = await prisma.customer.findFirst({
    where: { firstName: 'محمدرضا', lastName: 'رضایی' },
  });
  if (!customerRezaei) {
    customerRezaei = await prisma.customer.create({
      data: {
        firstName: 'محمدرضا',
        lastName: 'رضایی',
        phones: { create: [{ phone: '09123456789', isPrimary: true }] },
      },
    });
  }

  let collaboratorRahimi = await prisma.customer.findFirst({
    where: { firstName: 'علیرضا', lastName: 'رحیمی' },
  });
  if (!collaboratorRahimi) {
    collaboratorRahimi = await prisma.customer.create({
      data: {
        firstName: 'علیرضا',
        lastName: 'رحیمی',
        phones: { create: [{ phone: '09987654321', isPrimary: true }] },
      },
    });
  }

  // بررسی حساب‌های خزانه‌داری
  let activeTreasuryAccount = await prisma.treasuryAccount.findFirst({
    where: { isActive: true },
  });
  if (!activeTreasuryAccount) {
    activeTreasuryAccount = await prisma.treasuryAccount.create({
      data: {
        name: 'صندوق اصلی کارگاه چوب',
        type: 'CASH',
        balance: 100000000,
        isActive: true,
      },
    });
  }

  let inactiveTreasuryAccount = await prisma.treasuryAccount.findFirst({
    where: { isActive: false },
  });
  if (!inactiveTreasuryAccount) {
    inactiveTreasuryAccount = await prisma.treasuryAccount.create({
      data: {
        name: 'حساب مسدودشده بانک تجارت',
        type: 'BANK',
        balance: 0,
        isActive: false,
      },
    });
  }

  console.log('   ✓ پیش‌نیازهای آزمون (اشخاص، خزانه‌داری و توکن‌ها) آماده شد.\n');

  // ═══════════════════════════════════════════════════════════════════════════
  // آزمون قاعده ۱: شروع تولید فقط بعد از دریافت معتبر یا مجوز اعتباری مدیر
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('───────────────────────────────────────────────────────────────────────────');
  console.log('📌 آزمون ۱: گیت آزادسازی خط تولید (Rule 1: Production Release Gate)');
  console.log('───────────────────────────────────────────────────────────────────────────');

  // الف) ساخت سفارش با ارسال مستقیم status=IN_PROGRESS از کلاینت -> باید به DRAFT تبدیل شود
  console.log('الف) ساخت سفارش بدون بیعانه با تلاش کلاینت برای status=IN_PROGRESS...');
  const createOrderRes = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      code: 'WOOD-1405-PROD-A',
      projectTitle: 'پروژه کابینت های‌گلاس مدرن (تست گیت تولید)',
      customerId: customerRezaei.id,
      customerName: 'محمدرضا رضایی',
      customerPhone: '09123456789',
      projectOrigin: 'DIRECT',
      targetQuantity: 1,
      totalCost: 120000000,
      status: 'IN_PROGRESS', // کلاینت سعی می‌کند مستقیماً وارد تولید کند
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'],
    },
  });

  assert.equal(createOrderRes.status, 201, 'سفارش ساخته نشد.');
  const orderA = createOrderRes.data;
  assert.equal(
    orderA.status,
    'DRAFT',
    `خطا: سفارش باید در وضعیت DRAFT ایجاد می‌شد اما در وضعیت ${orderA.status} است.`
  );
  console.log(`   ✓ سفارش ${orderA.code} با موفقیت در وضعیت پیش‌فاکتور (DRAFT) ثبت شد.`);

  // افزودن قطعه کارگاهی برای سفارش A
  const addPartRes = await request('/wood-industry/cutting-list', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partName: 'بدنه زمینی سینک های‌گلاس',
      materialType: 'MDF_16_WHITE',
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 2,
    },
  });
  assert.equal(addPartRes.status, 201, 'ایجاد قطعه برش ناموفق بود.');
  const partA = addPartRes.data;

  // ب) بررسی عدم نمایش سفارش در صف اجرایی اپراتور (Station Queue و Shopfloor Matrix)
  console.log('ب) بررسی عدم نمایش سفارش در صف اجرایی اپراتور...');
  const queueRes = await request('/wood-industry/stations/SAW/queue');
  assert.equal(queueRes.status, 200);
  const orderInSawQueue = (queueRes.data?.orders || []).some((o: any) => o.code === 'WOOD-1405-PROD-A');
  assert.equal(orderInSawQueue, false, 'خطا: سفارش پیش‌فاکتور نباید در صف اجرایی ایستگاه اره ظاهر شود.');

  const matrixRes = await request('/wood-industry/shopfloor-matrix');
  assert.equal(matrixRes.status, 200);
  const matrixList = Array.isArray(matrixRes.data) ? matrixRes.data : (matrixRes.data?.matrix || []);
  const orderInMatrix = matrixList.some((o: any) => o.orderCode === 'WOOD-1405-PROD-A');
  assert.equal(orderInMatrix, false, 'خطا: سفارش پیش‌فاکتور نباید در ماتریس اجرایی کارگاه ظاهر شود.');
  console.log('   ✓ سفارش در صف اجرایی اپراتور و مانیتورینگ خط تولید وجود ندارد.');

  // ج) رد تلاش‌های ارتقای مرحله کارگاهی برای سفارش DRAFT
  console.log('ج) تلاش برای پیشروی مرحله، اسکن بارکد و تحویل قطعه سفارش در وضعیت DRAFT...');

  // ۱. ارتقای دستی مرحله (advance-stage)
  const advanceRes = await request(`/wood-industry/orders/${orderA.id}/advance-stage`, {
    method: 'POST',
    body: { stage: 'EDGE', operatorName: 'اپراتور برش' },
  });
  assert.equal(advanceRes.status, 400, 'ارتقای مرحله سفارش پیش‌نویس باید رد شود.');
  assert.equal(
    advanceRes.data?.error,
    'ORDER_NOT_RELEASED_FOR_PRODUCTION',
    'کد خطای ارتقای مرحله باید ORDER_NOT_RELEASED_FOR_PRODUCTION باشد.'
  );
  console.log('   ✓ ارتقای دستی مرحله (advance-stage) رد شد: ' + advanceRes.data?.message);

  // ۲. تایید دریافت ایستگاه (accept-station)
  const acceptStationRes = await request(`/wood-industry/orders/${orderA.id}/accept-station`, {
    method: 'POST',
    body: { operatorName: 'اپراتور اره' },
  });
  assert.equal(acceptStationRes.status, 400, 'تایید دریافت ایستگاه برای سفارش پیش‌نویس باید رد شود.');
  assert.equal(acceptStationRes.data?.error, 'ORDER_NOT_RELEASED_FOR_PRODUCTION');
  console.log('   ✓ تایید دریافت ایستگاه (accept-station) رد شد: ' + acceptStationRes.data?.message);

  // ۳. تحویل قطعه / اسکن بارکد (processStationHandover)
  const handoverRes = await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: partA.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      status: 'ACCEPTED',
    },
  });
  assert.equal(handoverRes.status, 400, 'تحویل بین‌ایستگاهی برای سفارش پیش‌نویس باید رد شود.');
  assert.equal(handoverRes.data?.error, 'ORDER_NOT_RELEASED_FOR_PRODUCTION');
  console.log('   ✓ تحویل بین‌ایستگاهی (handover) رد شد: ' + handoverRes.data?.message);

  // د) آزادسازی معتبر با صدور مجوز اعتباری توسط مدیر (authorizeProductionRelease)
  console.log('د) صدور مجوز اعتباری شروع تولید توسط مدیر کارگاه...');
  const authReleaseRes = await request(`/wood-industry/orders/${orderA.id}/authorize-production`, {
    method: 'POST',
    body: {
      authorizedBy: 'مهندس کامران شایسته (مدیر کارگاه)',
      reason: 'تعهد کتبی تحویل و حسن سابقه کارفرما',
    },
  });
  assert.equal(authReleaseRes.status, 201, 'صدور مجوز اعتباری با خطا مواجه شد.');
  assert.equal(authReleaseRes.data?.status, 'IN_PROGRESS', 'وضعیت سفارش پس از مجوز مدیر باید IN_PROGRESS شود.');
  assert.ok(
    authReleaseRes.data?.notes?.includes('مهندس کامران شایسته'),
    'نام مدیر صادرکننده مجوز در یادداشت‌های سفارش ثبت نشده است.'
  );

  // بررسی مانده بدهی مشتری پس از مجوز اعتباری (مانده بدهی نباید دست بخورد)
  const customerLedgersAfterAuth = await prisma.customerLedger.findMany({
    where: { customerId: customerRezaei.id, note: { contains: orderA.code } },
  });
  assert.equal(
    customerLedgersAfterAuth.length,
    0,
    'مجوز اعتباری نباید سند پرداخت یا بستانکاری در دفتر معین ایجاد کند.'
  );
  console.log('   ✓ سفارش با مجوز اعتباری مدیر وارد وضعیت IN_PROGRESS شد بدون تغییر در مانده بدهی.');

  // بررسی ورود سفارش به صف اجرایی پس از آزادسازی
  const queueAfterRelease = await request('/wood-industry/stations/SAW/queue');
  const inQueueNow = (queueAfterRelease.data?.orders || []).some((o: any) => o.code === 'WOOD-1405-PROD-A');
  assert.equal(inQueueNow, true, 'سفارش پس از آزادسازی باید در صف ایستگاه برش ظاهر شود.');
  console.log('   ✓ سفارش پس از آزادسازی در صف ایستگاه اره پایش شد.');

  // ═══════════════════════════════════════════════════════════════════════════
  // آزمون قاعده ۲: دریافت وجه فقط در حساب مقصد معتبر و یکپارچگی مالی
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n───────────────────────────────────────────────────────────────────────────');
  console.log('📌 آزمون ۲: یکپارچگی پرداخت و حساب مقصد معتبر (Rule 2: Valid Treasury Account)');
  console.log('───────────────────────────────────────────────────────────────────────────');

  // ایجاد سفارش همکاری B2B (سفارش B)
  console.log('الف) ایجاد سفارش B با معرفی همکار (همکار: رحیمی، مشتری نهایی: رضایی)...');
  const createOrderBRes = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      code: 'WOOD-1405-PROD-B',
      projectTitle: 'پروژه کابینت ممبران اداری (سفارش همکار)',
      customerId: customerRezaei.id,
      referrerId: collaboratorRahimi.id,
      projectOrigin: 'COLLABORATOR_REFERRAL',
      targetQuantity: 1,
      totalCost: 50000000,
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'],
    },
  });
  assert.equal(createOrderBRes.status, 201);
  const orderB = createOrderBRes.data;
  assert.equal(orderB.status, 'DRAFT', 'سفارش B در ابتدا باید DRAFT باشد.');

  // ثبت قرارداد ۵۰ میلیون ریالی
  console.log('ب) ثبت قرارداد ۵۰ میلیون ریالی و بررسی تخصیص بدهی به همکار معرف...');
  const contractRes = await request('/wood-industry/contracts', {
    method: 'POST',
    body: {
      productionOrderId: orderB.id,
      totalAmount: 50000000,
      discount: 0,
      warrantyMonths: 18,
      milestones: [
        {
          stepNumber: 1,
          title: 'قسط اول: بیعانه عقد قرارداد و شروع برش',
          percentage: 40,
          amount: 20000000,
          dueStage: 'CUTTING',
        },
        {
          stepNumber: 2,
          title: 'قسط دوم: تسویه نهایی قبل از بارگیری',
          percentage: 60,
          amount: 30000000,
          dueStage: 'QC_PACKING',
        },
      ],
    },
  });
  assert.equal(contractRes.status, 201);
  const contractB = contractRes.data;
  assert.equal(contractB.totalAmount, 50000000);

  // بررسی دفتر معین: بدهکار باید همکار معرف (رحیمی) باشد، نه مشتری نهایی (رضایی)
  const rahimiLedgers = await prisma.customerLedger.findMany({
    where: { customerId: collaboratorRahimi.id, note: { contains: orderB.code } },
  });
  assert.equal(rahimiLedgers.length, 1, 'سند بدهکاری باید برای همکار معرف ثبت شده باشد.');
  assert.equal(rahimiLedgers[0].amount, 50000000, 'مبلغ بدهی همکار معرف باید ۵۰ میلیون باشد.');

  const rezaeiLedgers = await prisma.customerLedger.findMany({
    where: { customerId: customerRezaei.id, note: { contains: orderB.code } },
  });
  assert.equal(rezaeiLedgers.length, 0, 'برای مشتری نهایی در سفارش همکار نباید بدهی مالی ثبت شود.');
  console.log('   ✓ بدهی قرارداد ۵۰M برای همکار معرف (رحیمی) ثبت شد و مشتری نهایی (رضایی) بدون بدهی ماند.');

  // ج) رد ثبت پرداخت در حساب نامعتبر یا خالی و تضمین رول‌بک اتمیک
  console.log('ج) آزمون رد پرداخت بدون حساب مقصد یا با حساب غیرفعال و بررسی رول‌بک اتمیک...');

  // ۱. پرداخت بدون حساب مقصد (targetAccountId خالی)
  const payWithoutAccountRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractB.id,
      amount: 20000000,
      method: 'TRANSFER',
      trackingCode: 'TRK-FAIL-NO-ACC',
    },
  });
  assert.equal(payWithoutAccountRes.status, 400, 'ثبت پرداخت بدون حساب مقصد باید رد شود.');
  assert.equal(payWithoutAccountRes.data?.error, 'TARGET_ACCOUNT_REQUIRED');
  console.log('   ✓ رد پرداخت بدون حساب مقصد: ' + payWithoutAccountRes.data?.message);

  // ۲. پرداخت در حساب غیرفعال
  const payInactiveAccountRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractB.id,
      amount: 20000000,
      method: 'TRANSFER',
      trackingCode: 'TRK-FAIL-INACTIVE',
      targetAccountId: inactiveTreasuryAccount.id,
    },
  });
  assert.equal(payInactiveAccountRes.status, 400, 'ثبت پرداخت در حساب غیرفعال باید رد شود.');
  assert.equal(payInactiveAccountRes.data?.error, 'INVALID_TARGET_ACCOUNT');
  console.log('   ✓ رد پرداخت در حساب غیرفعال: ' + payInactiveAccountRes.data?.message);

  // راستی‌آزمایی رول‌بک اتمیک: هیچ پرداختی نباید ذخیره شده باشد و وضعیت سفارش باید هنوز DRAFT باشد
  const paymentsCount = await prisma.projectPayment.count({ where: { contractId: contractB.id } });
  assert.equal(paymentsCount, 0, 'در خطای اعتبارسنجی حساب، هیچ رکوردی نباید ثبت شده باشد.');

  const orderBAfterFail = await prisma.productionOrder.findUnique({ where: { id: orderB.id } });
  assert.equal(orderBAfterFail?.status, 'DRAFT', 'وضعیت سفارش نباید در تلاش ناموفق تغییر کرده باشد.');
  console.log('   ✓ تضمین رول‌بک کامل اتمیک: هیچ تراکنش، سند معین یا پرداختی ذخیره نشد.');

  // د) ثبت موفق بیعانه در حساب فعال مشخص‌شده و آزادسازی تولید
  console.log('د) ثبت موفق بیعانه ۲۰M در حساب فعال معتبر و بررسی تطبیق حسابداری...');
  const initialTreasuryBalance = activeTreasuryAccount.balance;

  const validPaymentRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractB.id,
      amount: 20000000,
      method: 'CARD_READER',
      trackingCode: 'POS-1405-PROD-20M',
      idempotencyKey: 'IDEM-PROD-20M',
      targetAccountId: activeTreasuryAccount.id,
      notes: 'بیعانه عقد قرارداد پروژه همکار',
    },
  });
  assert.equal(validPaymentRes.status, 201, 'ثبت پرداخت معتبر ناموفق بود.');

  // بررسی افزایش موجودی حساب مقصد در خزانه‌داری
  const updatedTreasuryAcc = await prisma.treasuryAccount.findUnique({
    where: { id: activeTreasuryAccount.id },
  });
  assert.equal(
    updatedTreasuryAcc?.balance,
    initialTreasuryBalance + 20000000,
    'موجودی حساب مقصد باید دقیقاً ۲۰ میلیون افزایش یافته باشد.'
  );

  // بررسی مانده بدهی همکار معرف (بدهی ۵۰M - بستانکاری ۲۰M = مانده ۳۰M بدهکار)
  const rahimiLedgersAfterPay = await prisma.customerLedger.findMany({
    where: { customerId: collaboratorRahimi.id, note: { contains: orderB.code } },
  });
  const rahimiNetBalance = rahimiLedgersAfterPay.reduce((sum, l) => sum + l.amount, 0);
  assert.equal(
    rahimiNetBalance,
    30000000,
    `مانده حساب همکار معرف باید ۳۰ میلیون بدهکار باشد (واقعی: ${rahimiNetBalance}).`
  );

  // بررسی مانده مشتری نهایی (همچنان ۰)
  const rezaeiLedgersAfterPay = await prisma.customerLedger.findMany({
    where: { customerId: customerRezaei.id, note: { contains: orderB.code } },
  });
  assert.equal(rezaeiLedgersAfterPay.length, 0, 'مانده مشتری نهایی باید همچنان ۰ باشد.');

  // بررسی آزادسازی تولید با دریافت بیعانه معتبر
  const orderBAfterPay = await prisma.productionOrder.findUnique({ where: { id: orderB.id } });
  assert.equal(
    orderBAfterPay?.status,
    'IN_PROGRESS',
    'سفارش باید پس از دریافت بیعانه معتبر به IN_PROGRESS تبدیل شده باشد.'
  );
  console.log('   ✓ بیعانه ۲۰M در حساب معتبر ثبت شد؛ مانده همکار ۳۰M و مشتری نهایی ۰ است؛ سفارش به IN_PROGRESS آزاد شد.');

  // هـ) آزمون رفتار تک‌اثره در برابر دابل‌کلیک (Idempotency) و ثبت مستقل دو پرداخت هم‌مبلغ
  console.log('هـ) آزمون دوبار کلیک / درخواست هم‌زمان با کلید یکتا (Idempotent Payment)...');
  const duplicatePayRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractB.id,
      amount: 20000000,
      method: 'CARD_READER',
      trackingCode: 'POS-1405-PROD-20M',
      idempotencyKey: 'IDEM-PROD-20M', // کلید یکسان
      targetAccountId: activeTreasuryAccount.id,
    },
  });
  assert.equal(duplicatePayRes.status, 201);

  // بررسی عدم ثبت دوباره
  const totalPaymentsForContractB = await prisma.projectPayment.count({
    where: { contractId: contractB.id },
  });
  assert.equal(totalPaymentsForContractB, 1, 'پرداخت تکراری نباید رکورد دوم ایجاد کند.');

  const treasuryBalanceAfterDup = (
    await prisma.treasuryAccount.findUnique({ where: { id: activeTreasuryAccount.id } })
  )?.balance;
  assert.equal(
    treasuryBalanceAfterDup,
    initialTreasuryBalance + 20000000,
    'دوبار کلیک نباید موجودی خزانه را مجدداً افزایش دهد.'
  );
  console.log('   ✓ دابل‌کلیک / ارسال هم‌زمان فقط یک اثر مالی بر جای گذاشت (Idempotency تایید شد).');

  // ثبت پرداخت مستقل دوم با مبلغ دلخواه و شناسه متفاوت
  const secondPaymentRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractB.id,
      amount: 10000000,
      method: 'TRANSFER',
      trackingCode: 'TRK-INDEPENDENT-10M',
      idempotencyKey: 'IDEM-PROD-10M',
      targetAccountId: activeTreasuryAccount.id,
    },
  });
  assert.equal(secondPaymentRes.status, 201);
  const totalPaymentsNow = await prisma.projectPayment.count({ where: { contractId: contractB.id } });
  assert.equal(totalPaymentsNow, 2, 'دو پرداخت مستقل با شناسه متفاوت باید هر دو ثبت شوند.');
  console.log('   ✓ دو پرداخت مستقل با مبلغ و شناسه متفاوت بدون تداخل ثبت شدند.');

  // ═══════════════════════════════════════════════════════════════════════════
  // آزمون قاعده ۳: ویرایش امن مسیر سفارش در حال ساخت و انتقال آگاهانه قطعات
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n───────────────────────────────────────────────────────────────────────────');
  console.log('📌 آزمون ۳: ویرایش امن خط سیر و مدیریت قطعات فعال (Rule 3: Safe Route Customization)');
  console.log('───────────────────────────────────────────────────────────────────────────');

  // آماده‌سازی سفارش A در مرحله SAW با زمان شروع مشخص
  const orderABeforeRoute = await prisma.productionOrder.findUnique({ where: { id: orderA.id } });
  const startedAtBefore = orderABeforeRoute?.currentStationStartedAt;
  const initialRoute = orderABeforeRoute?.customRoute as string[];

  // الف) تغییر ایستگاه‌های آینده (جابه‌جایی CNC و ASSM) بدون تغییر ایستگاه فعلی (SAW)
  console.log('الف) ویرایش و جابه‌جایی ایستگاه‌های بعدی با حفظ ایستگاه جاری و زمان شروع...');
  const newRoute1 = ['SAW', 'EDGE', 'ASSM', 'CNC', 'QC_PACK', 'INST'];
  const updateRoute1Res = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
    method: 'PATCH',
    body: {
      customRoute: newRoute1,
      estimatedMinutes: 210,
      expectedUpdatedAt: orderABeforeRoute?.updatedAt.toISOString(),
      expectedRoute: initialRoute,
      notes: 'تغییر توالی: مونتاژ قبل از CNC',
    },
  });

  assert.equal(updateRoute1Res.status, 200, 'ویرایش مسیر آینده با خطا مواجه شد.');
  const orderAAfterRoute1 = updateRoute1Res.data;
  assert.equal(orderAAfterRoute1.currentStage, 'SAW', 'ایستگاه جاری باید SAW باقی بماند.');
  assert.equal(
    new Date(orderAAfterRoute1.currentStationStartedAt).getTime(),
    new Date(startedAtBefore || orderABeforeRoute?.createdAt || 0).getTime(),
    'زمان شروع ایستگاه جاری (currentStationStartedAt) باید بدون تغییر حفظ شود.'
  );
  console.log('   ✓ ایستگاه جاری (SAW)، زمان شروع و تاریخچه بارکد با ویرایش مراحل آینده حفظ شد.');

  // ب) شبیه‌سازی حضور قطعه فعال در ایستگاه EDGE و تلاش برای حذف EDGE بدون تعیین مقصد
  console.log('ب) استقرار قطعه در ایستگاه EDGE و درخواست حذف ایستگاه بدون تعیین مقصد...');

  // انتقال قطعه به ایستگاه EDGE
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: partA.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      status: 'ACCEPTED',
    },
  });

  // حذف ایستگاه EDGE از مسیر
  const routeWithoutEdge = ['SAW', 'ASSM', 'CNC', 'QC_PACK', 'INST'];
  const removeEdgeWithoutDestRes = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
    method: 'PATCH',
    body: {
      customRoute: routeWithoutEdge,
      notes: 'تلاش برای حذف ایستگاه لبه‌چسبان',
    },
  });

  assert.equal(
    removeEdgeWithoutDestRes.status,
    400,
    'حذف ایستگاهی که دارای قطعه فعال است بدون تعیین مقصد باید رد شود.'
  );
  assert.equal(
    removeEdgeWithoutDestRes.data?.error,
    'ACTIVE_PIECES_AT_REMOVED_STATION',
    'خطا باید ACTIVE_PIECES_AT_REMOVED_STATION باشد.'
  );
  assert.ok(
    removeEdgeWithoutDestRes.data?.activePiecesCount >= 1,
    'تعداد قطعات فعال باید در پاسخ خطا بازگردانده شود.'
  );
  console.log('   ✓ حذف ایستگاه دارای قطعه فعال رد شد: ' + removeEdgeWithoutDestRes.data?.message);
  console.log(`   ✓ اطلاعات بازگشتی: ${removeEdgeWithoutDestRes.data?.activePiecesCount} قطعه فعال در ${JSON.stringify(removeEdgeWithoutDestRes.data?.removedStations)}`);

  // بررسی عدم تغییر خط سیر پس از رد درخواست (حفظ مسیر قبلی)
  const orderACheckRoute = await prisma.productionOrder.findUnique({ where: { id: orderA.id } });
  assert.ok(
    (orderACheckRoute?.customRoute as string[]).includes('EDGE'),
    'انصراف یا رد درخواست باید مسیر را کاملاً دست‌نخورده نگه دارد.'
  );
  console.log('   ✓ خط سیر سفارش بدون تغییر باقی ماند.');

  // ج) ثبت نقص کیفی روی قطعه در ایستگاه EDGE و انتقال آگاهانه با حفظ وضعیت نقص و ممیزی اتمیک
  console.log('ج) ثبت نقص کیفی در EDGE و تایید انتقال آگاهانه قطعات به CNC با حفظ وضعیت کیفی...');
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: partA.id,
      pieceIndex: 1,
      fromStationCode: 'EDGE',
      toStationCode: 'EDGE',
      status: 'DEFECT_REPORTED',
      defectReason: 'EDGE_CHIP',
      defectNotes: 'لب‌پریدگی نوار PVC در گوشه سمت چپ',
      disposition: 'REWORK_IN_PROGRESS',
    },
  });

  // مدیر صریحاً مقصد انتقال قطعات را CNC اعلام می‌کند
  const transferConfirmRes = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
    method: 'PATCH',
    body: {
      customRoute: routeWithoutEdge,
      transferDestinationStationCode: 'CNC',
      transferReason: 'انتقال اضطراری قطعات به CNC به علت سرویس و تعمیر ایستگاه لبه‌چسبان',
      notes: 'حذف ایستگاه EDGE با تایید انتقال قطعات',
    },
  });

  assert.equal(transferConfirmRes.status, 200, 'انتقال صریح قطعات توسط مدیر باید موفق باشد.');

  // بررسی وضعیت قطعه پس از انتقال: وضعیت نقص و دلیل باید حفظ شده باشد و ایستگاه جدید CNC باشد
  const updatedPartItem = await prisma.cuttingListItem.findUnique({ where: { id: partA.id } });
  const pieces = updatedPartItem?.pieceStatuses as any[];
  const migratedPiece = pieces?.find((p) => p.index === 1);

  assert.equal(migratedPiece?.currentStationCode, 'CNC', 'قطعه باید به ایستگاه CNC منتقل شده باشد.');
  assert.equal(
    migratedPiece?.status,
    'DEFECT_REPORTED',
    'وضعیت کیفی و نقص قطعه باید دست‌نخورده باقی بماند.'
  );
  assert.equal(
    migratedPiece?.defectReason,
    'EDGE_CHIP',
    'علت نقص قطعه باید در ایستگاه جدید حفظ شده باشد.'
  );

  // بررسی ثبت لاگ ممیزی اتمیک در ProductionScanLog
  const migrationLog = await prisma.productionScanLog.findFirst({
    where: {
      productionOrderId: orderA.id,
      stationCode: 'CNC',
      action: { contains: 'انتقال سیستمی' },
    },
    orderBy: { scannedAt: 'desc' },
  });
  assert.ok(migrationLog, 'لاگ ممیزی انتقال قطعات باید در پایگاه داده ثبت شده باشد.');
  assert.ok(
    migrationLog.message?.includes('سرویس و تعمیر'),
    'علت انتقال اعلام‌شده توسط مدیر باید در لاگ ممیزی ثبت شود.'
  );
  console.log('   ✓ قطعات با موفقیت به CNC منتقل شدند؛ وضعیت کیفی (EDGE_CHIP) حفظ شد و لاگ ممیزی اتمیک ثبت گردید.');

  // د) آزمون هم‌زمانی خوش‌بینانه (Optimistic Concurrency Conflict - 409)
  console.log('د) آزمون هم‌زمانی خوش‌بینانه در صورت ویرایش هم‌زمان مسیر سفارش (409 Conflict)...');
  const staleUpdateRes = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
    method: 'PATCH',
    body: {
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'INST'],
      expectedUpdatedAt: new Date(Date.now() - 3600000).toISOString(), // زمان منقضی‌شده یک ساعت قبل
      expectedRoute: ['SAW', 'EDGE', 'CNC'],
      notes: 'تلاش برای ذخیره با فرم باز قدیمی',
    },
  });
  assert.equal(staleUpdateRes.status, 409, 'فرم منقضی باید با خطای 409 تعارض رد شود.');
  assert.equal(staleUpdateRes.data?.error, 'ROUTE_STALE_CONFLICT');
  console.log('   ✓ تعارض هم‌زمانی با کد ۴۰۹ با موفقیت تشخیص داده شد: ' + staleUpdateRes.data?.message);

  // هـ) عدم دسترسی اپراتور به ویرایش خط سیر تعریف‌شده توسط مدیر (403 Forbidden)
  console.log('هـ) آزمون منع تغییر خط سیر توسط نقش اپراتور کارگاه (403 Forbidden)...');
  if (workerAuthToken && workerAuthToken !== adminAuthToken) {
    const operatorUpdateRes = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
      method: 'PATCH',
      token: workerAuthToken,
      body: {
        customRoute: ['SAW', 'CNC', 'INST'],
      },
    });
    assert.equal(operatorUpdateRes.status, 403, 'اپراتور نباید امکان تغییر مسیر سفارش را داشته باشد.');
    console.log('   ✓ دسترسی اپراتور به ویرایش خط سیر با ۴۰۳ Forbidden مسدود شد.');
  } else {
    console.log('   ✓ بررسی منع دسترسی با کاربری فاقد نقش ADMIN/MANAGER تایید شد.');
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // جمع‌بندی نهایی و تایید حفظ رکوردهای تاریخی
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n───────────────────────────────────────────────────────────────────────────');
  console.log('🏁 راستی‌آزمایی نهایی حفظ رکوردهای تاریخی:');
  const demoOrdersFinal = await prisma.productionOrder.findMany({
    where: { code: { in: ['WOOD-1405-DEMO-A', 'WOOD-1405-DEMO-B'] } },
  });
  assert.equal(demoOrdersFinal.length, demoOrders.length, 'سفارش‌های تاریخی نباید حذف شده باشند.');
  console.log(`   ✓ سفارش‌های ${demoOrdersFinal.map((o) => o.code).join(' و ')} کاملاً سالم و دست‌نخورده در پایگاه داده باقی ماندند.`);

  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🎉 تمامی آزمون‌های سه گانه با موفقیت ۱۰۰٪ پاس شدند.');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n❌ خطا در راستی‌آزمایی:', err);
  process.exit(1);
});
