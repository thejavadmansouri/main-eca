import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const API_BASE = 'http://127.0.0.1:3000';

let authToken = '';

async function request(path: string, options: { method?: string; body?: any } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (authToken) {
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
  console.log('🚀 اجرای سراسری جریان کاری تحویل اول روی API توسعه (Live HTTP API)');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  // ۰. پاک‌سازی رکوردهای تست‌های قبلی تا اجرا از صفر و تمیز باشد
  console.log('۰. پاک‌سازی رکوردهای سفارش‌های دمو از دوره‌های قبل...');
  const prisma = new PrismaClient();
  await prisma.$connect();
  const codes = ['WOOD-1405-DEMO-A', 'WOOD-1405-DEMO-B', 'WOOD-1405-DEMO-RACE'];
  const oldOrders = await prisma.productionOrder.findMany({ where: { code: { in: codes } } });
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
    await prisma.productionOrder.delete({ where: { id: o.id } });
    console.log(`   - رکورد قبلی ${o.code} پاک شد.`);
  }

  // ۱. ورود مدیر و دریافت توکن
  console.log('\n۱. احراز هویت در سامانه (POST /auth/login)...');
  const loginRes = await request('/auth/login', {
    method: 'POST',
    body: {
      username: 'admin',
      password: 'admin123',
    },
  });
  authToken = loginRes.access_token;
  assert.ok(authToken, 'توکن ورود دریافت نشد.');
  console.log('   ✓ ورود موفق؛ توکن Bearer معتبر است.');

  // ۲. تطبیق اشخاص (ORD-01)
  console.log('\n۲. بررسی و تطبیق پرونده اشخاص (GET /sales/customers/lookup)...');
  const lookupAhmadi = await request('/sales/customers/lookup?phone=09121289170');
  const ahmadi = lookupAhmadi.exactMatch;
  assert.ok(ahmadi, 'پرونده احمدی یافت نشد.');
  console.log(`   ✓ مشتری نهایی: ${ahmadi.firstName} ${ahmadi.lastName} (ID: ${ahmadi.id})`);

  const lookupRezaei = await request('/sales/customers/lookup?phone=09125142816');
  const rezaei = lookupRezaei.exactMatch;
  assert.ok(rezaei, 'پرونده رضایی یافت نشد.');
  console.log(`   ✓ همکار معرف: ${rezaei.firstName} ${rezaei.lastName} (ID: ${rezaei.id})`);

  // ۳. ثبت سفارش A (معرفی همکار، دارای نصب، تحویل در آدرس پروژه)
  console.log('\n۳. ثبت سفارش A از فرم فروشنده (POST /wood-industry/orders)...');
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
      projectTitle: 'کابینت مدرن آشپزخانه واحد ۳ (معرفی همکار رضایی)',
      requiredServices: ['CUT', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'],
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'],
      targetQuantity: 2,
      totalCost: 50000000,
      totalMaterialCost: 25000000,
      totalLaborCost: 25000000,
    },
  });
  assert.equal(orderA.customerId, ahmadi.id);
  assert.equal(orderA.referrerId, rezaei.id);
  assert.equal(orderA.projectOrigin, 'COLLABORATOR_REFERRAL');
  console.log(`   ✓ سفارش A ثبت شد: کد ${orderA.code} (ID: ${orderA.id})`);

  // ۴. افزودن ردیف برش به سفارش A (۲ قطعه قرینه)
  console.log('\n۴. ثبت ردیف برش در لیست برش (POST /wood-industry/cutting-list)...');
  const cuttingItem = await request('/wood-industry/cutting-list', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partName: 'دیواره کمد قرینه (چپ و راست)',
      materialType: 'MDF سفید آرین سینا ۱۶ میل',
      lengthMm: 2100,
      widthMm: 600,
      thicknessMm: 16,
      quantity: 2,
      edgeL1: 'PVC 2mm',
      edgeL2: 'PVC 2mm',
    },
  });
  console.log(`   ✓ ردیف قطعات با بارکد ${cuttingItem.barcode} و تیراژ ${cuttingItem.quantity} عدد ایجاد شد (ID: ${cuttingItem.id}).`);

  // ۵. ایجاد قرارداد و دریافت بیعانه (CTR-01 & FIN-01)
  console.log('\n۵. عقد قرارداد و دریافت بیعانه (POST /wood-industry/contracts & payments)...');
  const contract = await request('/wood-industry/contracts', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      totalAmount: 50000000,
      terms: 'تسویه نهایی پس از نصب و امضای رضایت‌سنجی کارفرما در محل پروژه',
    },
  });
  console.log(`   ✓ قرارداد ثبت شد: مبلغ ${contract.totalAmount.toLocaleString('fa-IR')} ریال (ID: ${contract.id})`);

  const updatedContract = await request('/wood-industry/contracts/payments', {
    method: 'POST',
    body: {
      contractId: contract.id,
      amount: 20000000,
      method: 'CARD_READER',
      trackingCode: 'POS-DEMO-982341',
      notes: 'پیش‌پرداخت بیعانه خرید متریال اولیه',
    },
  });
  console.log(`   ✓ بیعانه ثبت شد: پرداختی کل ${updatedContract.paidAmount.toLocaleString('fa-IR')} ریال، کد پیگیری: POS-DEMO-982341`);

  // تطبیق مانده حساب قرارداد A
  const contractDataA = updatedContract;
  const contractBalance = contractDataA.remainingAmount ?? (contractDataA.totalAmount - contractDataA.paidAmount);
  assert.equal(contractBalance, 30000000, 'مانده قرارداد باید ۳۰ میلیون ریال باشد.');
  console.log(`   ✓ مانده‌حساب کارفرما تأیید شد: ${contractBalance.toLocaleString('fa-IR')} ریال بدهی پایدار.`);

  // ۶. ثبت قطعه پرتی حاصل از سفارش A
  console.log('\n۶. ثبت قطعه پرتی مفید با بارکد در انبار (POST /wood-industry/offcuts)...');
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
      notes: 'پرتی سالم حاصل از برش ورق کمد پروژه A',
    },
  });
  console.log(`   ✓ قطعه پرتی ایجاد شد: بارکد ${offcutA.barcode}، ابعاد ${offcutA.lengthMm}×${offcutA.widthMm}، ارزش ${offcutA.estimatedValue?.toLocaleString('fa-IR')} ریال (ID: ${offcutA.id})`);

  // ۷. تحویل ایستگاهی در نقش اپراتور (MFG-06): پذیرش قطعه ۱ و رد قطعه ۲ با نقص لب‌پریدگی اره
  console.log('\n۷. اجرای تحویل ایستگاهی اپراتور: تفکیک قطعات هم‌ردیف (POST /wood-industry/handover)...');
  const handoverP1 = await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItem.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز کریمی (اپراتور لبه‌چسبان)',
      status: 'ACCEPTED',
    },
  });
  console.log(`   ✓ قطعه شماره ۱: پذیرفته شد و به ایستگاه EDGE منتقل گردید (${handoverP1.message})`);

  const handoverP2 = await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItem.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز کریمی (اپراتور لبه‌چسبان)',
      status: 'DEFECT_REPORTED',
      defectReason: 'SAW_CHIP',
      defectNotes: 'لب‌پریدگی لبه طولی در برش اره؛ نیازمند اصلاح و سنباده',
    },
  });
  console.log(`   ✓ قطعه شماره ۲: رد شد و نقص SAW_CHIP ثبت گردید (${handoverP2.message})`);

  // بازخوانی و راستی‌آزمایی وضعیت تفکیک‌شده قطعات
  const cuttingItemsAfterDefect = await request(`/wood-industry/orders/${orderA.id}/cutting-list`);
  const cuttingItemA = cuttingItemsAfterDefect.find((i: any) => i.id === cuttingItem.id);
  const pStatuses = cuttingItemA.pieceStatuses as any[];
  assert.equal(pStatuses[0].status, 'ACCEPTED');
  assert.equal(pStatuses[0].currentStationCode, 'EDGE');
  assert.equal(pStatuses[1].status, 'DEFECT_REPORTED');
  assert.equal(pStatuses[1].currentStationCode, 'SAW');
  assert.equal(pStatuses[1].defectReason, 'SAW_CHIP');
  console.log('   ✓ وضعیت بازخوانی‌شده پس از عیب: قطعه ۱ = ACCEPTED در EDGE، قطعه ۲ = DEFECT_REPORTED در SAW.');

  // ۸. تست گارد کیفی: رد تلاش برای بستن زودهنگام و اخذ امضای دیجیتال
  console.log('\n۸. بررسی گارد امنیتی: تلاش برای ثبت زودهنگام امضای دیجیتال در حین وجود قطعه معیوب...');
  try {
    await request(`/wood-industry/orders/${orderA.id}/signature`, {
      method: 'POST',
      body: {
        signerName: 'علیرضا احمدی',
        signatureData: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIj48Y2lyY2xlIGN4PSI1MCIgY3k9IjUwIiByPSI0MCIvPjwvc3ZnPg==',
        notes: 'تلاش غیرمجاز برای تحویل',
      },
    });
    assert.fail('باید با خطای UNRESOLVED_DEFECTS_EXIST مسدود می‌شد اما موفق شد!');
  } catch (err: any) {
    assert.equal(err.status, 400);
    const errData = err.data;
    assert.ok(
      errData?.error === 'UNRESOLVED_DEFECTS_EXIST' || JSON.stringify(errData).includes('UNRESOLVED_DEFECTS_EXIST'),
      'خطای برگشتی باید UNRESOLVED_DEFECTS_EXIST باشد.'
    );
    console.log('   ✓ گارد فعال است: درخواست امضای دیجیتال با کد ۴۰۰ و پیام عدم امکان تحویل قطعه معیوب مسدود گردید.');
  }

  // ۹. بازسازی (Rework) و تأیید مجدد قطعه ۲
  console.log('\n۹. بازسازی و اصلاح قطعه ۲ (Rework) و تأیید در گیت (POST /wood-industry/handover)...');
  const reworkP2 = await request('/wood-industry/handover', {
    method: 'POST',
    body: {
      productionOrderId: orderA.id,
      partId: cuttingItem.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز کریمی (اپراتور لبه‌چسبان)',
      status: 'ACCEPTED',
      disposition: 'REWORK_ACCEPTED',
      defectNotes: 'قطعه مجدداً سمباده‌کاری و اصلاح شد و تایید گردید',
    },
  });
  console.log(`   ✓ قطعه شماره ۲ پس از اصلاح پذیرفته شد (${reworkP2.message})`);

  // ۱۰. عبور قطعات از تمام ایستگاه‌های باقی‌مانده تا نصب
  console.log('\n۱۰. انتقال قطعات در ایستگاه‌های بعدی: CNC -> ASSM -> QC_PACK -> INST...');
  const nextStations = ['CNC', 'ASSM', 'QC_PACK', 'INST'];
  let currentStation = 'EDGE';
  for (const st of nextStations) {
    await request('/wood-industry/handover', {
      method: 'POST',
      body: {
        productionOrderId: orderA.id,
        partId: cuttingItem.id,
        pieceIndex: 1,
        fromStationCode: currentStation,
        toStationCode: st,
        operatorName: 'اپراتور خط',
        status: 'ACCEPTED',
      },
    });
    await request('/wood-industry/handover', {
      method: 'POST',
      body: {
        productionOrderId: orderA.id,
        partId: cuttingItem.id,
        pieceIndex: 2,
        fromStationCode: currentStation,
        toStationCode: st,
        operatorName: 'اپراتور خط',
        status: 'ACCEPTED',
      },
    });
    currentStation = st;
  }
  console.log('   ✓ هر دو قطعه با موفقیت از کلیه ایستگاه‌ها عبور کرده و به ایستگاه نهایی INST رسیدند.');

  // ارتقای سفارش به مرحله INSTALLED
  await request(`/wood-industry/orders/${orderA.id}/advance-stage`, {
    method: 'POST',
    body: {
      stage: 'INSTALLED',
      operatorName: 'تیم اعزام و نصب کاردو',
      notes: 'نصب کابینت‌ها در محل پروژه کارفرما تکمیل شد',
    },
  });

  // ۱۱. اخذ امضای دیجیتال نهایی کارفرما (INS-04)
  console.log('\n۱۱. ثبت امضای دیجیتال کارفرما در محل پروژه (POST /wood-industry/orders/:id/signature)...');
  const signatureRes = await request(`/wood-industry/orders/${orderA.id}/signature`, {
    method: 'POST',
    body: {
      signerName: 'علیرضا احمدی',
      signatureData: 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMDAiIGhlaWdodD0iMTAwIj48Y2lyY2xlIGN4PSI1MCIgY3k9IjUwIiByPSI0MCIvPjwvc3ZnPg==',
      notes: 'پروژه به صورت کامل در محل نصب و تحویل کارفرما گردید.',
    },
  });
  console.log(`   ✓ امضای دیجیتال با موفقیت ثبت شد (${signatureRes.message}).`);

  // بررسی وضعیت نهایی سفارش A
  const completedOrderA = await request(`/wood-industry/orders/${orderA.id}`);
  assert.equal(completedOrderA.status, 'COMPLETED');
  assert.equal(completedOrderA.currentStage, 'INSTALLED');
  assert.ok(completedOrderA.customerSignatureData);
  console.log(`   ✓ سفارش A به صورت رسمی COMPLETED شد (پیشرفت: ${completedOrderA.progressPercent}٪).`);

  // ۱۲. ایجاد سفارش B (مستقیم، تحویل کارگاهی بدون نصب)
  console.log('\n۱۲. ثبت سفارش B از فرم فروشنده: مستقیم، تحویل کارگاه (POST /wood-industry/orders)...');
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
      projectTitle: 'شلف‌های ام‌دی‌اف کارگاهی (تحویل درب کارگاه بدون نصب)',
      requiredServices: ['CUT', 'EDGE', 'ASSM', 'QC_PACK'],
      customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
      targetQuantity: 1,
      totalCost: 18000000,
      totalMaterialCost: 10000000,
      totalLaborCost: 8000000,
    },
  });
  assert.equal(orderB.projectOrigin, 'DIRECT');
  assert.equal(orderB.referrerId, null);
  console.log(`   ✓ سفارش B ثبت شد: کد ${orderB.code} (ID: ${orderB.id}) بدون معرف.`);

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
  console.log(`   ✓ قطعه سفارش B ثبت شد با بارکد ${cuttingItemB.barcode}.`);

  // ۱۳. آزمون هم‌زمانی واقعی مصرف پرتی (Requirement 3: Concurrency Race Test)
  console.log('\n۱۳. آزمون هم‌زمانی واقعی: دو درخواست هم‌زمان برای مصرف یک تکه پرتی...');
  // ایجاد قطعه پرتی ویژه آزمون هم‌زمانی و دو سفارش آزمایشی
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
    body: {
      code: 'WOOD-RACE-1',
      projectOrigin: 'DIRECT',
      customerId: ahmadi.id,
      deliveryDestination: 'WORKSHOP',
      totalCost: 5000000,
      totalMaterialCost: 2000000,
      totalLaborCost: 3000000,
    },
  });

  const orderRace2 = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      code: 'WOOD-RACE-2',
      projectOrigin: 'DIRECT',
      customerId: ahmadi.id,
      deliveryDestination: 'WORKSHOP',
      totalCost: 5000000,
      totalMaterialCost: 2000000,
      totalLaborCost: 3000000,
    },
  });

  const [race1, race2] = await Promise.allSettled([
    request(`/wood-industry/offcuts/${raceOffcut.id}/consume`, {
      method: 'POST',
      body: {
        barcode: raceOffcut.barcode,
        consumedInOrderId: orderRace1.id,
        notes: 'درخواست ۱ هم‌زمان برای مصرف پرتی',
      },
    }),
    request(`/wood-industry/offcuts/${raceOffcut.id}/consume`, {
      method: 'POST',
      body: {
        barcode: raceOffcut.barcode,
        consumedInOrderId: orderRace2.id,
        notes: 'درخواست ۲ هم‌زمان برای مصرف پرتی',
      },
    }),
  ]);

  const race1Succeeded = race1.status === 'fulfilled';
  const race2Succeeded = race2.status === 'fulfilled';
  assert.ok(
    (race1Succeeded && !race2Succeeded) || (!race1Succeeded && race2Succeeded),
    'دقیقاً یکی از دو درخواست باید برنده و دیگری با خطای مصرف قبلی مردود شود!'
  );
  console.log(`   ✓ نتیجه آزمون هم‌زمانی: درخواست ۱ = ${race1.status}، درخواست ۲ = ${race2.status}`);
  const winnerOrder = race1Succeeded ? orderRace1 : orderRace2;
  const loserReason = race1Succeeded ? (race2 as PromiseRejectedResult).reason : (race1 as PromiseRejectedResult).reason;
  console.log(`   ✓ برنده: سفارش ${winnerOrder.code} پرتی را تصاحب کرد.`);
  console.log(`   ✓ بازنده: با خطای ۴۰۰ مسدود شد: "${loserReason.message}"`);

  // تمیزکاری رکوردهای موقت مسابقه
  await prisma.woodOffcut.deleteMany({ where: { id: raceOffcut.id } });
  await prisma.productionOrder.deleteMany({ where: { id: { in: [orderRace1.id, orderRace2.id] } } });

  // اکنون مصرف قطعی پرتی سفارش A در سفارش B
  console.log('\n   - مصرف پرتی مفید سفارش A (بارکد ' + offcutA.barcode + ') در سفارش B...');
  const consumedOffcutA = await request(`/wood-industry/offcuts/${offcutA.id}/consume`, {
    method: 'POST',
    body: {
      barcode: offcutA.barcode,
      consumedInOrderId: orderB.id,
      notes: 'مصرف پرتی ورق دیواره کمد پروژه A در ساخت شلف B',
    },
  });
  assert.equal(consumedOffcutA.status, 'CONSUMED');
  assert.equal(consumedOffcutA.consumedInOrderId, orderB.id);
  console.log(`   ✓ پرتی ${offcutA.barcode} با موفقیت در سفارش B مصرف شد.`);

  // تطبیق مالی سفارش B: متریال ۱۰ میلیون - ۱٫۵ میلیون پرتی = ۸٫۵ میلیون ریال
  const refreshedOrderB = await request(`/wood-industry/orders/${orderB.id}`);
  assert.equal(refreshedOrderB.totalMaterialCost, 8500000);
  assert.equal(refreshedOrderB.totalCost, 16500000);
  console.log(`   ✓ بهای متریال سفارش B با کسر ارزش پرتی تطبیق یافت: ${refreshedOrderB.totalMaterialCost.toLocaleString('fa-IR')} ریال (مبلغ کل: ${refreshedOrderB.totalCost.toLocaleString('fa-IR')} ریال).`);

  // ۱۴. تحویل کارگاهی سفارش B بدون نصب و بستن سفارش
  console.log('\n۱۴. انتقال قطعات سفارش B در خط تولید تا بسته‌بندی کارگاهی...');
  const bStations = ['SAW', 'EDGE', 'ASSM', 'QC_PACK'];
  let bCurrent = 'SAW';
  for (let i = 1; i < bStations.length; i++) {
    const next = bStations[i];
    await request('/wood-industry/handover', {
      method: 'POST',
      body: {
        productionOrderId: orderB.id,
        partId: cuttingItemB.id,
        pieceIndex: 1,
        fromStationCode: bCurrent,
        toStationCode: next,
        operatorName: 'اپراتور مونتاژ کارگاه',
        status: 'ACCEPTED',
      },
    });
    bCurrent = next;
  }
  console.log('   ✓ قطعه سفارش B به QC_PACK رسید.');

  // ارتقای سفارش به COMPLETED تحویل کارگاهی (بدون نیاز به نصب و امضای محل پروژه)
  await request(`/wood-industry/orders/${orderB.id}/advance-stage`, {
    method: 'POST',
    body: {
      stage: 'COMPLETED',
      operatorName: 'مسئول تحویل کارگاه کاردو',
      notes: 'تحویل حضوری درب کارگاه به مشتری انجام و تسویه شد.',
    },
  });

  const completedOrderB = await request(`/wood-industry/orders/${orderB.id}`);
  assert.equal(completedOrderB.status, 'COMPLETED');
  assert.equal(completedOrderB.currentStage, 'COMPLETED');
  console.log(`   ✓ سفارش B تحویل درب کارگاه شد و با وضعیت COMPLETED بسته گردید.`);

  // ۱۵. راستی‌آزمایی CRM ۳۶۰ درجه
  console.log('\n۱۵. راستی‌آزمایی پرونده ۳۶۰ درجه اشخاص در CRM...');
  const allOrders = await request('/wood-industry/orders');
  const directAhmadi = allOrders.filter((o: any) => o.customerId === ahmadi.id);
  console.log(`   ✓ پرونده احمدی: دارای ${directAhmadi.length} سفارش شخصی در کارگاه.`);

  const referredRezaei = allOrders.filter((o: any) => o.referrerId === rezaei.id);
  console.log(`   ✓ پرونده رضایی: دارای ${referredRezaei.length} پروژه معرفی‌شده به عنوان همکار.`);

  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🎉 کلیه مراحل با موفقیت و ثبات کامل در دیتابیس پایدار توسعه ذخیره گردید.');
  console.log(`📌 سفارش A برای بازبینی مدیر: کد ${orderA.code} (شناسه: ${orderA.id})`);
  console.log(`📌 سفارش B برای بازبینی مدیر: کد ${orderB.code} (شناسه: ${orderB.id})`);
  console.log(`📌 بارکد ردیف برش A: ${cuttingItem.barcode} (۲ قطعه تفکیک‌شده)`);
  console.log(`📌 بارکد ردیف برش B: ${cuttingItemB.barcode} (۱ قطعه شلف)`);
  console.log(`📌 بارکد پرتی سفارش A: ${offcutA.barcode} (ارزش: ۱٫۵ میلیون ریال)`);
  console.log('═══════════════════════════════════════════════════════════════════════════');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('\n❌ خطا در اجرای سناریو:', err);
  process.exit(1);
});
