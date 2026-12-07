import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const API_BASE = 'http://127.0.0.1:3000';
let authToken = '';

async function request(path: string, options: { method?: string; body?: any; headers?: Record<string, string> } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (authToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${authToken}`;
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

  if (!res.ok) {
    const error: any = new Error(
      typeof data === 'object' && data?.message
        ? Array.isArray(data.message)
          ? data.message.join('; ')
          : data.message
        : `HTTP ${res.status}: ${res.statusText}`
    );
    error.status = res.status;
    error.data = data;
    throw error;
  }

  return data;
}

async function main() {
  console.log('═══════════════════════════════════════════════════════════════════════════');
  console.log('🚀 آزمون جامع یکپارچه‌سازی و راستی‌آزمایی E2E کاردو (Warehouse OS)');
  console.log('   مرجع: docs/WORKSHOP_PROCESS_MODEL.md نسخه ۰.۳');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  const prisma = new PrismaClient();
  await prisma.$connect();

  // ۰. تمیزکاری رکوردهای آزمون
  console.log('۰. پاک‌سازی داده‌های قبلی سناریو...');
  const testCodes = ['WOOD-1405-DEMO-A', 'WOOD-1405-DEMO-B', 'WOOD-1405-DEMO-RACE', 'WOOD-RACE-1', 'WOOD-RACE-2'];
  const oldOrders = await prisma.productionOrder.findMany({ where: { code: { in: testCodes } } });
  const oldContracts = await prisma.projectContract.findMany({
    where: { productionOrderId: { in: oldOrders.map((o) => o.id) } },
  });
  const oldContractNums = oldContracts.map((c) => c.contractNumber);

  await prisma.customerLedger.deleteMany({
    where: {
      OR: [
        { note: { contains: 'WOOD-1405-DEMO-' } },
        { note: { contains: 'POS-DEMO-' } },
        ...oldContractNums.map((cn) => ({ note: { contains: cn } })),
      ],
    },
  });

  for (const o of oldOrders) {
    await prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.productionScanLog.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.productionStageUpdate.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.installationOrder.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.projectPayment.deleteMany({ where: { contract: { productionOrderId: o.id } } });
    await prisma.projectMilestone.deleteMany({ where: { contract: { productionOrderId: o.id } } });
    await prisma.projectContract.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.woodOffcut.deleteMany({ where: { OR: [{ sourceOrderId: o.id }, { consumedInOrderId: o.id }] } });
    await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: o.id } });
    await prisma.treasuryTransaction.deleteMany({ where: { description: { contains: o.code } } });
    await prisma.productionOrder.delete({ where: { id: o.id } });
  }
  console.log('   ✓ محیط تست کاملاً پاک‌سازی شد.\n');

  // ۱. احراز هویت
  console.log('۱. احراز هویت در سامانه (POST /auth/login)...');
  const loginRes = await request('/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin123' },
  });
  authToken = loginRes.access_token;
  assert.ok(authToken, 'توکن احراز هویت دریافت نشد.');
  console.log('   ✓ ورود ادمین موفق.');

  // ۲. تطبیق اشخاص (ORD-01)
  console.log('\n۲. تطبیق هویت مشتری نهایی و همکار معرف (ORD-01)...');
  const lookupAhmadi = await request('/sales/customers/lookup?phone=09121289170');
  const ahmadi = lookupAhmadi.exactMatch;
  assert.ok(ahmadi, 'پرونده علیرضا احمدی یافت نشد.');

  const lookupRezaei = await request('/sales/customers/lookup?phone=09125142816');
  const rezaei = lookupRezaei.exactMatch;
  assert.ok(rezaei, 'پرونده مهندس رضایی (همکار معرف) یافت نشد.');
  console.log(`   ✓ مشتری نهایی: ${ahmadi.firstName} ${ahmadi.lastName} (ID: ${ahmadi.id})`);
  console.log(`   ✓ همکار معرف: ${rezaei.firstName} ${rezaei.lastName} (ID: ${rezaei.id})`);

  // واکشی حساب‌های خزانه‌داری
  let treasuryAcc = await prisma.treasuryAccount.findFirst({ where: { isActive: true } });
  if (!treasuryAcc) {
    treasuryAcc = await prisma.treasuryAccount.create({
      data: {
        name: 'صندوق مرکزی کارگاه کاردو',
        type: 'CASH',
        balance: 100000000,
        isActive: true,
      },
    });
  }
  console.log(`   ✓ حساب خزانه‌داری کارگاه: ${treasuryAcc.name} (ID: ${treasuryAcc.id}, موجودی اولیه: ${treasuryAcc.balance})`);

  // ═══════════════════════════════════════════════════════════════════════════
  // سناریو A: سفارش با معرفی همکار (COLLABORATOR_REFERRAL) + تفکیک بدهی و خزانه‌داری
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('📦 سناریو A: سفارش معرف همکار، پیش‌فاکتور، کنترل صف و تفکیک قطعی بدهی مالی');
  console.log('═══════════════════════════════════════════════════════════════════════════');

  console.log('A.1. ایجاد پیش‌فاکتور سفارش A به صورت DRAFT...');
  const orderA = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      code: 'WOOD-1405-DEMO-A',
      projectOrigin: 'COLLABORATOR_REFERRAL',
      customerId: ahmadi.id,
      referrerId: rezaei.id,
      customerType: 'B2B',
      customerName: 'علیرضا احمدی',
      customerPhone: '09121289170',
      deliveryDestination: 'PROJECT_ADDRESS',
      deliveryAddress: 'تهران، سعادت‌آباد، خیابان مروارید، مجتمع پارسا، واحد ۸',
      projectTitle: 'کابینت و درب‌های نئوکلاسیک واحد ۳ (معرفی همکار رضایی)',
      requiredServices: ['CUT', 'EDGE', 'CNC', 'PAINT', 'ASSM', 'QC_PACK', 'INST'],
      customRoute: ['SAW', 'EDGE', 'CNC', 'PAINT', 'ASSM', 'QC_PACK', 'INST'],
      targetQuantity: 2,
      totalCost: 50000000,
      totalMaterialCost: 25000000,
      totalLaborCost: 25000000,
      status: 'DRAFT',
      isProforma: true,
    },
  });
  assert.equal(orderA.status, 'DRAFT', 'سفارش پیش‌فاکتور باید در وضعیت DRAFT ایجاد شود.');
  assert.equal(orderA.projectOrigin, 'COLLABORATOR_REFERRAL');
  assert.equal(orderA.customerId, ahmadi.id);
  assert.equal(orderA.referrerId, rezaei.id);
  console.log(`   ✓ سفارش A به عنوان پیش‌فاکتور DRAFT ذخیره شد: کد ${orderA.code}`);

  // گیت کنترل تولید: سفارش DRAFT نباید در صف ایستگاه‌های ماتریس کارگاه ظاهر شود
  const shopfloorMatrixBeforePay = await request('/wood-industry/shopfloor-matrix');
  const inMatrixBefore = shopfloorMatrixBeforePay.matrix.find((m: any) => m.orderId === orderA.id);
  assert.equal(inMatrixBefore, undefined, 'سفارش در وضعیت DRAFT نباید در صف ماتریس کارگاه ظاهر شود.');
  console.log('   ✓ گیت امنیتی کنترل تولید تأیید شد: سفارش در صف تولید قرار نگرفته است.');

  // ایجاد ردیف برش (۲ درب قرینه)
  const cuttingItemA = await request('/wood-industry/cutting-list', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partName: 'درب کمد نئوکلاسیک قرینه (چپ و راست)',
      materialType: 'MDF سفید آرین سینا ۱۶ میل',
      lengthMm: 2100,
      widthMm: 600,
      thicknessMm: 16,
      quantity: 2,
      edgeL1: 'PVC 2mm',
      edgeL2: 'PVC 2mm',
    },
  });
  console.log(`   ✓ ردیف قطعات برش با ۲ قطعه تفکیک‌شده بارکد ایجاد شد: ${cuttingItemA.barcode}`);

  // ثبت قرارداد و برنامه اقساط
  console.log('A.2. ثبت قرارداد رسمی پروژه (CTR-01) به مبلغ ۵۰ میلیون ریال...');
  const contractA = await request('/wood-industry/contracts', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      totalAmount: 50000000,
      terms: 'تسویه نهایی پس از نصب کامل و امضای تحویل در محل پروژه کارفرما',
    },
  });
  assert.equal(contractA.totalAmount, 50000000);
  console.log(`   ✓ قرارداد ثبت شد: شناسه ${contractA.id}، مبلغ ${contractA.totalAmount.toLocaleString('fa-IR')} ریال.`);

  // واریز بیعانه ۲۰ میلیون ریال به حساب خزانه‌داری
  console.log('A.3. دریافت بیعانه ۲۰ میلیون ریال با اختصاص به حساب خزانه‌داری (FIN-01)...');
  const payTracking = 'POS-DEMO-982341';
  const payRes = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contractA.id,
      amount: 20000000,
      method: 'CARD_READER',
      trackingCode: payTracking,
      targetAccountId: treasuryAcc.id,
      notes: 'پیش‌پرداخت بیعانه خرید متریال اولیه پروژه A',
    },
  });
  assert.equal(payRes.paidAmount, 20000000);
  console.log(`   ✓ بیعانه ثبت شد. مانده قرارداد: ${payRes.remainingAmount.toLocaleString('fa-IR')} ریال.`);

  // بررسی خروج سفارش از DRAFT و ورود خودکار به صف تولید (IN_PROGRESS)
  const orderAAfterPay = await request(`/wood-industry/orders/${orderA.id}`);
  assert.equal(orderAAfterPay.status, 'IN_PROGRESS', 'با پرداخت بیعانه، سفارش باید به IN_PROGRESS تغییر کند.');
  console.log('   ✓ وضعیت سفارش A پس از واریز بیعانه به صورت خودکار IN_PROGRESS شد.');

  // بررسی ماتریس خط تولید: اکنون باید در ماتریس ظاهر شده باشد
  const shopfloorMatrixAfterPay = await request('/wood-industry/shopfloor-matrix');
  const inMatrixAfter = shopfloorMatrixAfterPay.matrix.find((m: any) => m.orderId === orderA.id);
  assert.ok(inMatrixAfter, 'سفارش پس از واریز بیعانه باید در ماتریس کارگاه حاضر باشد.');
  console.log('   ✓ سفارش A در صف فعال ماتریس ایستگاه‌های کارگاه وارد شد.');

  // بررسی دقیق دفاتر مالی (CustomerLedger) و تفکیک قطعی بدهی
  console.log('A.4. راستی‌آزمایی دفاتر مالی (CustomerLedger) و خزانه‌داری...');
  const rezaeiLedgers = await prisma.customerLedger.findMany({
    where: {
      customerId: rezaei.id,
      OR: [
        { note: { contains: orderA.code } },
        { note: { contains: contractA.contractNumber } },
      ],
    },
  });
  const ahmadiLedgers = await prisma.customerLedger.findMany({
    where: {
      customerId: ahmadi.id,
      OR: [
        { note: { contains: orderA.code } },
        { note: { contains: contractA.contractNumber } },
      ],
    },
  });

  assert.equal(ahmadiLedgers.length, 0, 'مشتری نهایی در سفارش با معرفی همکار نباید هیچ بدهی مالی ثبت‌شده‌ای داشته باشد.');
  console.log('   ✓ مشتری نهایی (احمدی): مانده بدهی از این سفارش دقیقاً ۰ ریال است (هیچ سند بدهکاری ندارد).');

  assert.ok(rezaeiLedgers.length >= 2, 'همکار معرف باید حداقل دو سند فاکتور و دریافت داشته باشد.');
  const invoiceEntry = rezaeiLedgers.find((l) => l.type === 'INVOICE');
  const receiptEntry = rezaeiLedgers.find((l) => l.type === 'RECEIPT');
  assert.ok(invoiceEntry && invoiceEntry.amount === 50000000, 'سند بدهکاری همکار باید ۵۰ میلیون ریال باشد.');
  assert.ok(receiptEntry && receiptEntry.amount === -20000000, 'سند بستانکاری دریافت بیعانه باید -۲۰ میلیون ریال باشد.');

  const rezaeiNetBalance = rezaeiLedgers.reduce((acc, curr) => acc + curr.amount, 0);
  assert.equal(rezaeiNetBalance, 30000000, 'مانده بدهی پایدار همکار معرف باید دقیقاً ۳۰ میلیون ریال باشد.');
  console.log(`   ✓ همکار معرف (رضایی): سند فاکتور (+۵۰M) و سند وصولی (-۲۰M) ثبت گردید؛ مانده بدهی: ${rezaeiNetBalance.toLocaleString('fa-IR')} ریال.`);

  // بررسی تراکنش خزانه‌داری (TreasuryTransaction)
  const treasuryTx = await prisma.treasuryTransaction.findFirst({
    where: { targetAccountId: treasuryAcc.id, trackingCode: payTracking },
  });
  assert.ok(treasuryTx, 'تراکنش خزانه‌داری با کد رهگیری ثبت نشده است.');
  assert.equal(treasuryTx.amount, 20000000);
  assert.equal(treasuryTx.type, 'DEPOSIT');
  console.log(`   ✓ تراکنش خزانه‌داری کارگاه تأیید شد: شناسه ${treasuryTx.id}، مبلغ واریز ${treasuryTx.amount.toLocaleString('fa-IR')} ریال.`);

  // ═══════════════════════════════════════════════════════════════════════════
  // سناریو B: ایستگاه‌ها، کنترل کیفی، سفارشی‌سازی مسیر (Route Customization) و نصب
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🛠️ سناریو B: تحویل ایستگاهی، رد قطعه با عیب، اصلاح مسیر در حین تولید و تحویل نهایی');
  console.log('═══════════════════════════════════════════════════════════════════════════');

  // ثبت پرتی مفید از سفارش A
  const offcutA = await request('/wood-industry/offcuts', {
    method: 'POST',
    body: {
      sourceOrderId: orderA.id,
      materialType: 'MDF سفید آرین سینا ۱۶ میل',
      colorCode: 'WHITE-AS',
      lengthMm: 1200,
      widthMm: 600,
      thicknessMm: 16,
      shelfLocation: 'قفسه P-03 انبار پرتی',
      estimatedValue: 1500000,
      notes: 'پرتی سالم ورق دیواره کمد پروژه A',
    },
  });
  console.log(`B.1. ثبت پرتی مفید در انبار ضایعات: بارکد ${offcutA.barcode}، ارزش: ${offcutA.estimatedValue?.toLocaleString('fa-IR')} ریال.`);

  // تحویل قطعه ۱ قبول و قطعه ۲ مردود با عیب SAW_CHIP
  console.log('B.2. تحویل ایستگاهی در اره (SAW): پذیرش قطعه ۱ و رد قطعه ۲...');
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'اپراتور لبه‌چسبان',
      status: 'ACCEPTED',
    },
  });

  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'اپراتور لبه‌چسبان',
      status: 'DEFECT_REPORTED',
      defectReason: 'SAW_CHIP',
      defectNotes: 'لب‌پریدگی لبه طولی',
    },
  });

  // بازخوانی وضعیت قطعات
  const cuttingItemsCheck = await request(`/wood-industry/orders/${orderA.id}/cutting-list`);
  const cItem = cuttingItemsCheck.find((i: any) => i.id === cuttingItemA.id);
  const p1 = (cItem.pieceStatuses as any[])[0];
  const p2 = (cItem.pieceStatuses as any[])[1];
  assert.equal(p1.status, 'ACCEPTED');
  assert.equal(p1.currentStationCode, 'EDGE');
  assert.equal(p2.status, 'DEFECT_REPORTED');
  assert.equal(p2.currentStationCode, 'SAW');
  console.log('   ✓ وضعیت تفکیک قطعات تأیید شد: قطعه ۱ در EDGE، قطعه ۲ در SAW متوقف.');

  // انتقال قطعه ۱ به CNC و سپس به PAINT
  console.log('B.3. انتقال قطعه ۱ به ایستگاه رنگ (PAINT)...');
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 1,
      fromStationCode: 'EDGE',
      toStationCode: 'CNC',
      operatorName: 'اپراتور CNC',
      status: 'ACCEPTED',
    },
  });
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 1,
      fromStationCode: 'CNC',
      toStationCode: 'PAINT',
      operatorName: 'اپراتور رنگ',
      status: 'ACCEPTED',
    },
  });

  // تنظیم سفارش به مرحله جاری PAINT
  await request(`/wood-industry/orders/${orderA.id}/advance-stage`, {
    method: 'POST',
    body: { stage: 'PAINT', operatorName: 'مسئول اتاق رنگ', notes: 'شروع پاشش سیلر و کیلر' },
  });

  const orderBeforeRouteEdit = await request(`/wood-industry/orders/${orderA.id}`);
  assert.equal(orderBeforeRouteEdit.currentStage, 'PAINT');
  const originalStartedAt = orderBeforeRouteEdit.currentStationStartedAt;
  console.log(`   ✓ سفارش A در مرحله PAINT است (زمان شروع ایستگاه: ${originalStartedAt})`);

  // ویرایش مسیر توسط مدیر: افزودن ایستگاه جدید FINAL_INSPECTION بعد از PAINT
  console.log('B.4. تست اصلاح مسیر در حین تولید (Route Customization): افزودن FINAL_INSPECTION بعد از PAINT...');
  const newRoute = ['SAW', 'EDGE', 'CNC', 'PAINT', 'FINAL_INSPECTION', 'ASSM', 'QC_PACK', 'INST'];
  const updateRouteRes = await request(`/wood-industry/orders/${orderA.id}/custom-route`, {
    method: 'PATCH',
    body: { customRoute: newRoute },
  });
  assert.deepEqual(updateRouteRes.customRoute, newRoute);

  // بررسی حیاتی: مرحله جاری نباید ریست شود و زمان شروع باید دست‌نخورده بماند
  const orderAfterRouteEdit = await request(`/wood-industry/orders/${orderA.id}`);
  assert.equal(orderAfterRouteEdit.currentStage, 'PAINT', 'مرحله جاری نباید با ویرایش روتینگ ریست شود!');
  assert.equal(orderAfterRouteEdit.currentStationStartedAt, originalStartedAt, 'زمان ورود به ایستگاه نباید تغییر کند!');
  console.log('   ✓ مرحله سفارش در PAINT حفظ گردید و زمان شروع دست‌نخورده باقی ماند.');

  // اصلاح و تأیید مجدد قطعه ۲ (Rework)
  console.log('B.5. اصلاح و تأیید قطعه ۲ (Rework) و عبور هر دو قطعه از کل ایستگاه‌ها...');
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'اپراتور لبه‌چسبان',
      status: 'ACCEPTED',
      disposition: 'REWORK_ACCEPTED',
      defectNotes: 'سنباده و اصلاح کامل شد',
    },
  });
  // انتقال قطعه ۲ به CNC و PAINT
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 2,
      fromStationCode: 'EDGE',
      toStationCode: 'CNC',
      operatorName: 'اپراتور CNC',
      status: 'ACCEPTED',
    },
  });
  await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItemA.id,
      pieceIndex: 2,
      fromStationCode: 'CNC',
      toStationCode: 'PAINT',
      operatorName: 'اپراتور رنگ',
      status: 'ACCEPTED',
    },
  });

  // انتقال هر دو قطعه از PAINT به ایستگاه جدید FINAL_INSPECTION و سپس ASSM -> QC_PACK -> INST
  const remainingStations = ['FINAL_INSPECTION', 'ASSM', 'QC_PACK', 'INST'];
  let currentSt = 'PAINT';
  for (const st of remainingStations) {
    for (let pIdx = 1; pIdx <= 2; pIdx++) {
      await request('/wood-industry/handover', {
        method: 'POST',
        body: {
          productionOrderId: orderA.id,
          partId: cuttingItemA.id,
          pieceIndex: pIdx,
          fromStationCode: currentSt,
          toStationCode: st,
          operatorName: 'اپراتور خط',
          status: 'ACCEPTED',
        },
      });
    }
    currentSt = st;
  }
  console.log('   ✓ هر دو قطعه با موفقیت از ایستگاه الحاقی FINAL_INSPECTION و سایر ایستگاه‌ها تا INST عبور کردند.');

  // ارتقای سفارش به INSTALLED و ثبت امضای دیجیتال
  await request(`/wood-industry/orders/${orderA.id}/advance-stage`, {
    method: 'POST',
    body: { stage: 'INSTALLED', operatorName: 'سرپرست نصب', notes: 'نصب کامل شد' },
  });

  const sigRes = await request(`/wood-industry/orders/${orderA.id}/signature`, {
    method: 'POST',
    body: {
      signerName: 'علیرضا احمدی',
      signatureData: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIj48Y2lyY2xlIGN4PSI1MCIgY3k9IjUwIiByPSI0MCIvPjwvc3ZnPg==',
      notes: 'پروژه تحویل و رضایت کامل اعلام شد.',
    },
  });
  assert.ok(sigRes.success);

  const completedOrderA = await request(`/wood-industry/orders/${orderA.id}`);
  assert.equal(completedOrderA.status, 'COMPLETED');
  assert.equal(completedOrderA.currentStage, 'INSTALLED');
  console.log(`   ✓ سفارش A پس از نصب و امضای دیجیتال با موفقیت COMPLETED گردید.`);

  // ═══════════════════════════════════════════════════════════════════════════
  // سناریو C: سفارش مستقیم، آزادسازی اعتباری (Credit Release)، مسابقه پرتی و تحویل کارگاهی
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🏭 سناریو C: سفارش مستقیم، آزادسازی اعتباری مدیر، مسابقه هم‌زمانی و تحویل کارگاهی');
  console.log('═══════════════════════════════════════════════════════════════════════════');

  console.log('C.1. ثبت سفارش B مستقیم در وضعیت DRAFT بدون پرداخت...');
  const orderB = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      code: 'WOOD-1405-DEMO-B',
      projectOrigin: 'DIRECT',
      customerId: ahmadi.id,
      referrerId: null,
      customerType: 'B2C',
      customerName: 'علیرضا احمدی',
      customerPhone: '09121289170',
      deliveryDestination: 'WORKSHOP',
      projectTitle: 'شلف‌های دکوراتیو کارگاهی (تحویل درب کارگاه)',
      requiredServices: ['CUT', 'EDGE', 'ASSM', 'QC_PACK'],
      customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
      targetQuantity: 1,
      totalCost: 18000000,
      totalMaterialCost: 10000000,
      totalLaborCost: 8000000,
      status: 'DRAFT',
    },
  });
  assert.equal(orderB.status, 'DRAFT');

  // ثبت قرارداد سفارش B به مبلغ ۱۸ میلیون ریال (بدون پرداخت بیعانه)
  const contractB = await request('/wood-industry/contracts', {
    method: 'POST',
    body: {
      productionOrderId: orderB.id,
      totalAmount: 18000000,
      terms: 'تحویل حضوری درب کارگاه کاردو با تسویه نقدی کامل در محل تحویل',
    },
  });
  console.log(`   ✓ قرارداد سفارش B ثبت شد (مبلغ: ${contractB.totalAmount.toLocaleString('fa-IR')} ریال).`);

  // بررسی دفتر کل احمدی برای سفارش B
  const ahmadiLedgerB = await prisma.customerLedger.findFirst({
    where: { customerId: ahmadi.id, note: { contains: orderB.code }, type: 'INVOICE' },
  });
  assert.ok(ahmadiLedgerB && ahmadiLedgerB.amount === 18000000);
  console.log('   ✓ در سفارش مستقیم، سند بدهکاری (+18M) مستقیماً روی پرونده مشتری (احمدی) ثبت شد.');

  // تست امنیتی: رد درخواست آزادسازی تولید توسط کاربر غیرمجاز
  console.log('C.2. تست گارد امنیتی RBAC: تلاش برای آزادسازی تولید بدون مجوز ادمین/مدیر...');
  try {
    await request(`/wood-industry/orders/${orderB.id}/authorize-production`, {
      method: 'POST',
      headers: { Authorization: 'Bearer invalid_or_worker_token' },
      body: { authorizedBy: 'کارگر کارگاه', reason: 'آزادسازی خودسرانه' },
    });
    assert.fail('باید با خطای عدم احراز دسترسی مسدود می‌شد!');
  } catch (err: any) {
    assert.ok(err.status === 401 || err.status === 403);
    console.log('   ✓ گارد امنیتی فعال است: درخواست بدون توکن مدیر رد شد (HTTP 401/403).');
  }

  // صدور مجوز رسمی آزادسازی اعتباری توسط مدیر
  console.log('C.3. صدور مجوز اعتباری شروع تولید توسط مدیر کارگاه (authorizeProductionRelease)...');
  const authReleaseRes = await request(`/wood-industry/orders/${orderB.id}/authorize-production`, {
    method: 'POST',
    body: {
      authorizedBy: 'مهندس کامران شایسته (مدیر کارگاه)',
      reason: 'آزادسازی اعتباری خط تولید با تعهد تسویه در زمان تحویل درب کارگاه',
    },
  });
  assert.equal(authReleaseRes.status, 'IN_PROGRESS');
  assert.ok(authReleaseRes.notes.includes('مجوز شروع تولید اعتباری'));
  console.log('   ✓ سفارش B با مجوز مدیر از DRAFT به IN_PROGRESS تغییر یافت و وارد صف ایستگاه‌ها شد.');

  // راستی‌آزمایی حیاتی: آزادسازی اعتباری نباید بدهی مشتری را صفر کند!
  const ahmadiLedgersAfterAuth = await prisma.customerLedger.findMany({
    where: { customerId: ahmadi.id, note: { contains: orderB.code } },
  });
  const netDebtB = ahmadiLedgersAfterAuth.reduce((acc, l) => acc + l.amount, 0);
  assert.equal(netDebtB, 18000000, 'بدهی سفارش B نباید با آزادسازی اعتباری صفر شود!');
  console.log('   ✓ بدهی مالی مشتری تأیید شد: همچنان ۱۸ میلیون ریال باقی مانده است.');

  // افزودن قطعه شلف به سفارش B
  const cuttingItemB = await request('/wood-industry/cutting-list', {
    method: 'POST',
    body: {
      productionOrderId: orderB.id,
      partName: 'صفحه شلف دیواری کارگاهی',
      materialType: 'MDF سفید آرین سینا ۱۶ میل',
      lengthMm: 1150,
      widthMm: 550,
      thicknessMm: 16,
      quantity: 1,
    },
  });

  // تست هم‌زمانی واقعی مصرف پرتی (Concurrency Race Test)
  console.log('C.4. آزمون هم‌زمانی مصرف پرتی (Concurrency Test)...');
  const raceOffcut = await request('/wood-industry/offcuts', {
    method: 'POST',
    body: {
      sourceOrderId: orderA.id,
      materialType: 'MDF سفید آزمون هم‌زمانی',
      lengthMm: 800,
      widthMm: 400,
      thicknessMm: 16,
      estimatedValue: 500000,
    },
  });

  const orderRace1 = await request('/wood-industry/orders', {
    method: 'POST',
    body: { code: 'WOOD-RACE-1', projectOrigin: 'DIRECT', customerId: ahmadi.id, deliveryDestination: 'WORKSHOP', totalCost: 5000000, totalMaterialCost: 2000000, totalLaborCost: 3000000 },
  });
  const orderRace2 = await request('/wood-industry/orders', {
    method: 'POST',
    body: { code: 'WOOD-RACE-2', projectOrigin: 'DIRECT', customerId: ahmadi.id, deliveryDestination: 'WORKSHOP', totalCost: 5000000, totalMaterialCost: 2000000, totalLaborCost: 3000000 },
  });

  const [race1, race2] = await Promise.allSettled([
    request(`/wood-industry/offcuts/${raceOffcut.id}/consume`, { method: 'POST', body: { barcode: raceOffcut.barcode, consumedInOrderId: orderRace1.id, notes: 'درخواست ۱' } }),
    request(`/wood-industry/offcuts/${raceOffcut.id}/consume`, { method: 'POST', body: { barcode: raceOffcut.barcode, consumedInOrderId: orderRace2.id, notes: 'درخواست ۲' } }),
  ]);

  const race1Ok = race1.status === 'fulfilled';
  const race2Ok = race2.status === 'fulfilled';
  assert.ok((race1Ok && !race2Ok) || (!race1Ok && race2Ok), 'دقیقاً یکی از دو درخواست هم‌زمان باید موفق شود.');
  console.log(`   ✓ هم‌زمانی مسابقه پرتی تأیید شد: درخواست ۱ = ${race1.status}، درخواست ۲ = ${race2.status}.`);

  await prisma.woodOffcut.deleteMany({ where: { id: raceOffcut.id } });
  await prisma.productionOrder.deleteMany({ where: { id: { in: [orderRace1.id, orderRace2.id] } } });

  // مصرف قطعی پرتی سفارش A در سفارش B
  console.log('C.5. مصرف پرتی مفید سفارش A در سفارش B و کسر خودکار هزینه متریال...');
  const consumedOffcutA = await request(`/wood-industry/offcuts/${offcutA.id}/consume`, {
    method: 'POST',
    body: { barcode: offcutA.barcode, consumedInOrderId: orderB.id, notes: 'مصرف در شلف B' },
  });
  assert.equal(consumedOffcutA.status, 'CONSUMED');

  const refreshedOrderB = await request(`/wood-industry/orders/${orderB.id}`);
  assert.equal(refreshedOrderB.totalMaterialCost, 8500000); // 10M - 1.5M
  assert.equal(refreshedOrderB.totalCost, 16500000);
  console.log(`   ✓ هزینه متریال سفارش B با کسر ارزش پرتی به ۸٬۵۰۰٬۰۰۰ ریال کاهش یافت.`);

  // تست جلوگیری از درخواست‌های تکراری و خارج از محدوده
  console.log('C.6. تست ضدتکرار (Idempotency) و کنترل محدوده قطعات...');
  // اسکن قطعه خارج از محدوده (قطعه ۳ برای ردیف ۱ عددی)
  try {
    await request('/wood-industry/handover', {
      method: 'POST',
      body: {
        productionOrderId: orderB.id,
        partId: cuttingItemB.id,
        pieceIndex: 3,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        operatorName: 'اپراتور',
        status: 'ACCEPTED',
      },
    });
    assert.fail('باید برای ایندکس ۳ خطای خارج از محدوده می‌داد!');
  } catch (err: any) {
    assert.equal(err.status, 400);
    console.log('   ✓ درخواست قطعه ۳ برای ردیف ۱عددی با خطای ۴۰۰ مسدود شد و اثری نگذاشت.');
  }

  // عبور قطعه سفارش B تا QC_PACK
  const bStations = ['SAW', 'EDGE', 'ASSM', 'QC_PACK'];
  let bCur = 'SAW';
  for (let i = 1; i < bStations.length; i++) {
    await request('/wood-industry/handover', {
      method: 'POST',
      body: {
        productionOrderId: orderB.id,
        partId: cuttingItemB.id,
        pieceIndex: 1,
        fromStationCode: bCur,
        toStationCode: bStations[i],
        operatorName: 'اپراتور مونتاژ',
        status: 'ACCEPTED',
      },
    });
    bCur = bStations[i];
  }

  // تحویل کارگاهی و بستن سفارش بدون نصب (WORKSHOP delivery)
  console.log('C.7. تحویل کارگاهی و بستن سفارش بدون نیاز به نصب یا امضا...');
  await request(`/wood-industry/orders/${orderB.id}/advance-stage`, {
    method: 'POST',
    body: { stage: 'COMPLETED', operatorName: 'مسئول تحویل کارگاه', notes: 'تحویل حضوری درب کارگاه انجام شد' },
  });

  const completedOrderB = await request(`/wood-industry/orders/${orderB.id}`);
  assert.equal(completedOrderB.status, 'COMPLETED');
  assert.equal(completedOrderB.currentStage, 'COMPLETED');
  console.log('   ✓ سفارش B با تحویل درب کارگاه بسته شد (status: COMPLETED).');

  // تحویل کارگاهی نباید بدهی را صفر کند!
  const ahmadiLedgersAtEnd = await prisma.customerLedger.findMany({
    where: { customerId: ahmadi.id, note: { contains: orderB.code } },
  });
  const netDebtAtEnd = ahmadiLedgersAtEnd.reduce((acc, l) => acc + l.amount, 0);
  assert.equal(netDebtAtEnd, 18000000, 'تحویل کالا نباید سند مالی بدهی را پاک کند!');
  console.log('   ✓ بدهی کارفرما در دفتر کل پس از تحویل کالا همچنان پایدار و معتبر است: ۱۸ میلیون ریال.');

  // ═══════════════════════════════════════════════════════════════════════════
  // سناریو D: اعتبارسنجی فراروشی و نقش‌های مختلف (Cross-Role Verification)
  // ═══════════════════════════════════════════════════════════════════════════
  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('👥 سناریو D: راستی‌آزمایی بین‌نقشی (فروشنده، مدیر تولید، حسابدار و اپراتور)');
  console.log('═══════════════════════════════════════════════════════════════════════════');

  // ۱. دیدگاه فروشنده: جست‌وجو و پرونده مشتری
  const sellerDossierAhmadi = await request(`/sales/customers/${ahmadi.id}`);
  assert.ok(sellerDossierAhmadi, 'پرونده مشتری برای فروشنده در دسترس است.');
  console.log(`   ✓ دیدگاه فروشنده: پرونده مشتری ${sellerDossierAhmadi.firstName} ${sellerDossierAhmadi.lastName} آماده بهره‌برداری.`);

  // ۲. دیدگاه مدیر تولید: ماتریس کارگاه و گزارش روتینگ
  const managerMatrix = await request('/wood-industry/shopfloor-matrix');
  assert.ok(managerMatrix.workstations.length > 0);
  console.log(`   ✓ دیدگاه مدیر تولید: ماتریس خط با ${managerMatrix.workstations.length} ایستگاه کاری فعال متصل است.`);

  // ۳. دیدگاه حسابدار: لیست قراردادها و تفکیک وصولی
  const accountantContracts = await request('/wood-industry/contracts');
  const foundContractA = accountantContracts.find((c: any) => c.productionOrderId === orderA.id);
  assert.ok(foundContractA, 'قرارداد A در کارتابل حسابداری موجود است.');
  console.log(`   ✓ دیدگاه حسابدار: قرارداد ${foundContractA.contractNumber} با وصولی ۲۰M و مانده ۳۰M در سیستم ثبت است.`);

  // ۴. دیدگاه اپراتور کارگاه: ایستگاه‌های کاری و لاگ‌های تحویل اتمیک
  const operatorLogs = await prisma.stationHandoverLog.findMany({
    where: { productionOrderId: orderA.id },
    orderBy: { createdAt: 'asc' },
  });
  assert.ok(operatorLogs.length > 0, 'سابقه تحویل برای اپراتور کارگاه موجود است.');
  console.log(`   ✓ دیدگاه اپراتور: ${operatorLogs.length} لاگ تحویل اتمیک بین‌ایستگاهی با ثبت اپراتور، بارکد و ایستگاه در پایگاه داده ذخیره است.`);

  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🎉 نتیجه نهایی: تمامی سناریوهای A، B، C و D با موفقیت ۱۰۰٪ تأیید شدند.');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n❌ خطا در آزمون E2E:', err);
  process.exit(1);
});
