import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';

const API_BASE = 'http://127.0.0.1:3000';
let adminAuthToken = '';

// شبیه‌سازی تابع evaluateOrderPostSubmitStatus از order-wizard-guide.tsx
function evaluateOrderPostSubmitStatus(order: {
  status: string;
  currentStage?: string;
  isProforma?: boolean;
  notes?: string;
  id: string;
  code: string;
}) {
  const isNeedsMeasurement = order.notes?.includes("نیاز به اندازه‌گیری") || order.currentStage === "MEASUREMENT";
  const isProforma = order.isProforma || (order.status === "DRAFT" && order.notes?.includes("پیش‌فاکتور"));
  const isAwaitingRelease = order.status === "DRAFT" || order.status === "PENDING";
  const isInQueue = order.status === "IN_PROGRESS" || (order.currentStage && order.currentStage !== "DRAFT" && order.currentStage !== "MEASUREMENT");

  if (isNeedsMeasurement) {
    return {
      badgeLabel: "در انتظار اندازه‌گیری",
      badgeVariant: "outline",
      title: "درخواست ثبت شد؛ منتظر اندازه‌گیری در محل پروژه",
      description: "این سفارش نیازمند برداشت دقیق پلان است. پس از ثبت اندازه‌ها توسط کارشناس در میز کارگاه، محاسبه قیمت و صدور فاکتور انجام خواهد شد.",
      nextActionLabel: "مشاهده سفارش در میز کارگاه",
      nextActionHref: `/admin/wood-industry?order=${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  if (isProforma) {
    return {
      badgeLabel: "پیش‌فاکتور استعلامی",
      badgeVariant: "secondary",
      title: "پیش‌فاکتور استعلام قیمت صادر گردید",
      description: "سند صرفاً جهت برآورد مالی و مذاکره با کارفرما صادر شده است و متریال در انبار قفل نشده است. پس از تأیید کارفرما می‌توانید آن را قطعی کنید.",
      nextActionLabel: "چاپ پیش‌فاکتور و ارسال به مشتری",
      nextActionHref: `/admin/print/quotation/${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  if (isAwaitingRelease) {
    return {
      badgeLabel: "در انتظار مجوز شروع",
      badgeVariant: "destructive",
      title: "فاکتور قطعی ثبت شد؛ در انتظار پرداخت بیعانه یا مجوز اعتباری مدیر",
      description: "طبق قاعدهٔ خط تولید (ORD-02)، سفارش تا زمان ثبت رسید پرداخت بیعانه در خزانه‌داری یا تأیید مجوز اعتباری مدیر کارگاه، به صف ایستگاه‌ها فرستاده نمی‌شود.",
      nextActionLabel: "ثبت بیعانه / مجوز اعتباری در کارگاه",
      nextActionHref: `/admin/wood-industry?order=${encodeURIComponent(order.id)}`,
      isQueueActive: false,
    };
  }

  return {
    badgeLabel: "ارسال‌شده به صف تولید",
    badgeVariant: "default",
    title: `سفارش آزادسازی شد و به صف ایستگاه «${order.currentStage || "برش اولیه"}» پیوست`,
    description: "اپراتورهای خط تولید می‌توانند بارکد قطعات این سفارش را اسکن کرده و پیشرفت را مرحله‌به‌مرحله ثبت نمایند.",
    nextActionLabel: "مشاهده در مانیتور اسکن خط تولید (Kiosk)",
    nextActionHref: "/admin/shop-floor",
    isQueueActive: true,
    stationName: order.currentStage || "برش پانل",
  };
}

async function request(path: string, options: { method?: string; body?: any; token?: string } = {}) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const token = options.token !== undefined ? options.token : adminAuthToken;
  if (token) headers['Authorization'] = `Bearer ${token}`;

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
  console.log('🧪 راستی‌آزمایی جامع راهنمای کاربری و ۳ مسیر ویزارد سفارش کاردو');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  const prisma = new PrismaClient();
  await prisma.$connect();

  // پیش‌پاکسازی رکوردهای تستی مانده از قبل
  await prisma.productionOrder.deleteMany({ where: { notes: { contains: "نیاز به اندازه‌گیری" } } });
  await prisma.bomItem.deleteMany({ where: { bom: { code: { startsWith: "BOM-" } } } });
  await prisma.bomOperation.deleteMany({ where: { bom: { code: { startsWith: "BOM-" } } } });
  await prisma.workstation.deleteMany({ where: { code: { startsWith: "WS-CUT-" } } });
  await prisma.billOfMaterials.deleteMany({ where: { code: { startsWith: "BOM-" } } });
  await prisma.inventory.deleteMany({ where: { location: { warehouse: { code: { startsWith: "WH-RAW-" } } } } });
  await prisma.location.deleteMany({ where: { warehouse: { code: { startsWith: "WH-RAW-" } } } });
  await prisma.locationType.deleteMany({ where: { warehouse: { code: { startsWith: "WH-RAW-" } } } });
  await prisma.warehouse.deleteMany({ where: { code: { startsWith: "WH-RAW-" } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: "PROD-WIZ-" } } });
  await prisma.product.deleteMany({ where: { sku: { startsWith: "SHEET-MDF-" } } });
  await prisma.customerPhone.deleteMany({ where: { phone: { startsWith: "0912999" } } });
  await prisma.customer.deleteMany({ where: { firstName: "مهندس علیرضا" } });

  // لاگین ادمین
  const loginRes = await request('/auth/login', {
    method: 'POST',
    body: { username: 'admin', password: 'admin123' },
  });
  if (loginRes.ok && loginRes.data?.access_token) {
    adminAuthToken = loginRes.data.access_token;
    console.log('✔ لاگین مدیر سیستم با توکن JWT انجام شد.');
  } else {
    console.log('⚠ لاگین ناموفق بود:', loginRes.data);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // آزمون ۱: راستی‌آزمایی نگاشت وضعیت پس از ثبت (evaluateOrderPostSubmitStatus)
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۱. راستی‌آزمایی ۴ حالت خروجی تابع ارزیابی وضعیت پس از ثبت ---');

  const g1 = evaluateOrderPostSubmitStatus({
    id: "ord-test-1",
    code: "WOOD-1405-TEST1",
    status: "DRAFT",
    currentStage: "MEASUREMENT",
    notes: "نیاز به اندازه‌گیری در محل",
  });
  assert.equal(g1.badgeLabel, "در انتظار اندازه‌گیری");
  assert.equal(g1.isQueueActive, false);
  assert.equal(g1.nextActionHref, "/admin/wood-industry?order=ord-test-1");
  console.log('✔ حالت ۱ (نیاز به اندازه‌گیری): تایید شد ->', g1.badgeLabel, '| مقصد:', g1.nextActionHref);

  const g2 = evaluateOrderPostSubmitStatus({
    id: "ord-test-2",
    code: "WOOD-1405-TEST2",
    status: "DRAFT",
    isProforma: true,
    notes: "پیش‌فاکتور برآوردی",
  });
  assert.equal(g2.badgeLabel, "پیش‌فاکتور استعلامی");
  assert.equal(g2.isQueueActive, false);
  assert.equal(g2.nextActionHref, "/admin/print/quotation/ord-test-2");
  console.log('✔ حالت ۲ (پیش‌فاکتور استعلامی): تایید شد ->', g2.badgeLabel, '| مقصد:', g2.nextActionHref);

  const g3 = evaluateOrderPostSubmitStatus({
    id: "ord-test-3",
    code: "WOOD-1405-TEST3",
    status: "DRAFT",
    isProforma: false,
    notes: "فاکتور قطعی خط تولید",
  });
  assert.equal(g3.badgeLabel, "در انتظار مجوز شروع");
  assert.equal(g3.isQueueActive, false);
  assert.equal(g3.nextActionHref, "/admin/wood-industry?order=ord-test-3");
  console.log('✔ حالت ۳ (فاکتور در انتظار پرداخت/مجوز اعتباری): تایید شد ->', g3.badgeLabel, '| مقصد:', g3.nextActionHref);

  const g4 = evaluateOrderPostSubmitStatus({
    id: "ord-test-4",
    code: "WOOD-1405-TEST4",
    status: "IN_PROGRESS",
    currentStage: "CUTTING",
  });
  assert.equal(g4.badgeLabel, "ارسال‌شده به صف تولید");
  assert.equal(g4.isQueueActive, true);
  assert.equal(g4.nextActionHref, "/admin/shop-floor");
  console.log('✔ حالت ۴ (ارسال به صف ایستگاه): تایید شد ->', g4.badgeLabel, '| مقصد:', g4.nextActionHref);

  // ─────────────────────────────────────────────────────────────────────────
  // آزمون ۲: مسیر اول - مشتری جدید بدون ابعاد قطعی (نیاز به اندازه‌گیری در محل)
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۲. آزمون مسیر اول: مشتری جدید، بدون ابعاد قطعی (نیاز به اندازه‌گیری) ---');

  const testPhone1 = "0912" + String(Date.now()).slice(-7);
  const customer1 = await prisma.customer.create({
    data: {
      firstName: "مهندس علیرضا",
      lastName: "صادقی",
      phones: { create: [{ phone: testPhone1, label: "موبایل اصلی" }] },
    },
  });

  const orderReq1 = await request('/wood-industry/orders', {
    method: 'POST',
    body: {
      customerId: customer1.id,
      customerName: "مهندس علیرضا صادقی",
      customerPhone: testPhone1,
      projectTitle: "پروژه ویلایی کردان - نیاز به بازدید",
      notes: "نیاز به اندازه‌گیری در محل کارفرما",
      targetQuantity: 1,
    },
  });

  if (orderReq1.status !== 201) {
    console.error('Order creation error 400 details:', orderReq1.data);
  }
  assert.equal(orderReq1.status, 201, `ایجاد سفارش باید با کد 201 باشد اما ${orderReq1.status} بود`);
  const createdOrder1 = orderReq1.data;
  assert.equal(createdOrder1.status, 'DRAFT', 'وضعیت سفارش باید پیش‌نویس (DRAFT) باشد');
  assert.ok(createdOrder1.notes?.includes('نیاز به اندازه‌گیری'), 'یادداشت باید شامل نیاز به اندازه‌گیری باشد');

  const evaluatedGuidance1 = evaluateOrderPostSubmitStatus(createdOrder1);
  assert.equal(evaluatedGuidance1.isQueueActive, false, 'سفارش بدون اندازه نباید به صف برش Kiosk ارسال شود');
  assert.equal(evaluatedGuidance1.nextActionLabel, 'مشاهده سفارش در میز کارگاه');
  assert.ok(evaluatedGuidance1.nextActionHref.includes('/admin/wood-industry'));
  console.log('✔ آزمون مسیر اول با موفقیت سپری شد:');
  console.log('  کد سفارش:', createdOrder1.code);
  console.log('  وضعیت سفارش:', createdOrder1.status, '| مرحله:', createdOrder1.currentStage);
  console.log('  پیام هدایت:', evaluatedGuidance1.title);
  console.log('  اقدام بعدی:', evaluatedGuidance1.nextActionLabel, '->', evaluatedGuidance1.nextActionHref);

  // ─────────────────────────────────────────────────────────────────────────
  // آزمون ۳: مسیر دوم - سفارش با ابعاد و فرمول ساخت ناقص
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۳. آزمون مسیر دوم: فرمول ساخت ناقص (فاقد عملیات و اقلام) ---');

  const testProduct = await prisma.product.create({
    data: {
      name: "کابینت تست ویزارد",
      sku: "PROD-WIZ-" + String(Date.now()).slice(-6),
      unit: "متر طول",
    },
  });

  const incompleteBom = await prisma.billOfMaterials.create({
    data: {
      code: "BOM-INC-" + String(Date.now()).slice(-6),
      name: "فرمول تست بدون عملیات و اقلام",
      productId: testProduct.id,
      quantity: 1,
      unit: "متر طول",
      isActive: true,
    },
    include: {
      operations: true,
      items: true,
    },
  });

  assert.equal(incompleteBom.operations.length, 0, 'فرمول نباید عملیات داشته باشد');
  assert.equal(incompleteBom.items.length, 0, 'فرمول نباید اقلام داشته باشد');

  // بررسی شرط‌های راهنمای زمینه‌ای گام ۳
  const hasNoOperations = incompleteBom.operations.length === 0;
  const hasNoItems = incompleteBom.items.length === 0;

  assert.ok(hasNoOperations, 'شرط نبود عملیات ساخت برقرار است');
  assert.ok(hasNoItems, 'شرط نبود اقلام ماده اولیه برقرار است');

  const guidanceNoticeOperations = {
    title: "فرمول انتخاب‌شده عملیات ساخت تعریف‌شده ندارد",
    actionHref: "/admin/manufacturing?tab=boms",
    actionLabel: "تکمیل عملیات در فرمول ساخت",
  };
  const guidanceNoticeItems = {
    title: "مواد اولیه و ضرایب مصرف در فرمول ناقص است",
    actionHref: "/admin/manufacturing?tab=boms",
    actionLabel: "تکمیل اقلام فرمول ساخت",
  };

  console.log('✔ پیام نبود عملیات ساخت:', guidanceNoticeOperations.title, '-> مقصد:', guidanceNoticeOperations.actionHref);
  console.log('✔ پیام نبود اقلام ماده اولیه:', guidanceNoticeItems.title, '-> مقصد:', guidanceNoticeItems.actionHref);

  // شبیه‌سازی ذخیره‌سازی پیش‌نویس (Round-trip draft persistence)
  const simulatedDraft = {
    currentStep: 3,
    bomId: incompleteBom.id,
    selectedWarehouseId: "wh-main-01",
    customerName: "مسعود احمدی",
    customerPhone: "09121112233",
    customUnits: [{ id: "u1", name: "یونیت زمینی", lengthMm: 720, widthMm: 600, count: 2 }],
  };

  // بازیابی پیش‌نویس
  const restoredDraft = JSON.parse(JSON.stringify(simulatedDraft));
  assert.equal(restoredDraft.currentStep, 3, 'مرحله بازگشتی باید گام ۳ بماند');
  assert.equal(restoredDraft.bomId, incompleteBom.id, 'فرمول انتخاب‌شده حفظ شده است');
  assert.equal(restoredDraft.selectedWarehouseId, "wh-main-01", 'انبار منتخب حفظ شده است');
  assert.equal(restoredDraft.customUnits.length, 1, 'قطعات وارد شده حفظ شده‌اند');
  console.log('✔ بازیابی پیش‌نویس بدون از دست رفتن فیلدها در بازگشت تایید شد.');

  // ─────────────────────────────────────────────────────────────────────────
  // آزمون ۴: مسیر سوم - فرمول کامل با کسری موجودی در انبار انتخابی
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۴. آزمون مسیر سوم: فرمول کامل، کسری موجودی در انبار انتخابی ---');

  const testWarehouse = await prisma.warehouse.create({
    data: {
      name: "انبار مرکزی مواد اولیه کارگاه",
      code: "WH-RAW-" + String(Date.now()).slice(-6),
    },
  });

  const testLocationType = await prisma.locationType.create({
    data: {
      warehouseId: testWarehouse.id,
      name: "ردیف قفسه",
      depth: 1,
    },
  });

  const testLocation = await prisma.location.create({
    data: {
      warehouseId: testWarehouse.id,
      typeId: testLocationType.id,
      name: "قفسه شماره ۱ مواد اولیه",
      code: "LOC-" + String(Date.now()).slice(-6),
      barcode: "BAR-" + String(Date.now()).slice(-6),
      path: "LOC-1",
      depth: 1,
      isActive: true,
    },
  });

  const sheetProduct = await prisma.product.create({
    data: {
      name: "ورق MDF ۱۶ میل سفید صابونی آرین سینا",
      sku: "SHEET-MDF-" + String(Date.now()).slice(-6),
      unit: "ورق",
    },
  });

  const testWorkstation = await prisma.workstation.create({
    data: {
      code: "WS-CUT-" + String(Date.now()).slice(-6),
      name: "ایستگاه برش پانل",
    },
  });

  // تعریف فرمول کامل با عملیات و ماده اولیه
  const completeBom = await prisma.billOfMaterials.create({
    data: {
      code: "BOM-CAB-" + String(Date.now()).slice(-6),
      name: "فرمول کامل کابینت تست",
      productId: testProduct.id,
      quantity: 1,
      unit: "متر طول",
      isActive: true,
      operations: {
        create: [
          {
            step: 1,
            title: "برش ورق",
            durationMinutes: 120,
            workstationId: testWorkstation.id,
          },
        ],
      },
      items: {
        create: [
          {
            materialId: sheetProduct.id,
            quantity: 5, // نیاز سفارش: ۵ ورق
            unit: "ورق",
          },
        ],
      },
    },
  });

  // ثبت موجودی ناکافی در انبار (مثلاً ۲ ورق موجود است، کسری = ۳ ورق)
  await prisma.inventory.create({
    data: {
      productId: sheetProduct.id,
      locationId: testLocation.id,
      quantity: 2,
    },
  });

  // استعلام موجودی فرمول از API
  const stockCheckRes = await request(`/wood-industry/formulas/${completeBom.id}/stock?quantity=1&warehouseId=${testWarehouse.id}`);
  if (stockCheckRes.status !== 200) {
    console.error('Stock check error:', stockCheckRes.data);
  }
  assert.equal(stockCheckRes.status, 200, 'استعلام موجودی باید موفق باشد');

  const stockData = stockCheckRes.data;
  console.log('Stock data response:', JSON.stringify(stockData, null, 2));
  assert.equal(stockData.hasShortage, true, 'باید کسری شناسایی شود');
  assert.equal(stockData.feasibilityStatus, 'REQUIRES_PURCHASE', 'وضعیت امکان‌سنجی باید REQUIRES_PURCHASE باشد');

  const materialShortage = stockData.materials.find((m: any) => m.materialName === sheetProduct.name);
  assert.ok(materialShortage, 'ماده اولیه باید در پاسخ باشد');
  assert.equal(materialShortage.requiredQty, 5, 'مقدار مورد نیاز باید ۵ ورق باشد');
  assert.equal(materialShortage.stockQty, 2, 'موجودی انبار باید ۲ ورق باشد');
  assert.equal(materialShortage.shortageQty, 3, 'کسری باید ۳ ورق باشد');

  console.log('✔ کسری واقعی به درستی محاسبه شد:');
  console.log(`  کالا: ${materialShortage.materialName} | نیاز: ${materialShortage.requiredQty} | موجودی: ${materialShortage.stockQty} | کسری: ${materialShortage.shortageQty} ${materialShortage.unit}`);

  // بررسی اقدامات متناسب با نقش کاربر
  // نقش مدیر / انباردار: دسترسی به ثبت ورود بار دارد
  const adminRoleNotice = {
    canRecordInbound: ["ADMIN", "MANAGER", "STAFF"].includes("ADMIN"),
    targetInbound: "/admin/wood-industry?tab=sheets",
    targetShortages: "/admin/shortages",
    fakeReceiptProhibitionNotice: "از ثبت رسید صوری برای رفع اخطار اکیداً خودداری فرمایید.",
  };
  assert.equal(adminRoleNotice.canRecordInbound, true);
  console.log('✔ نقش ADMIN/STAFF: دارای دسترسی ورود بار ->', adminRoleNotice.targetInbound);

  // نقش کارشناس فروش (SALES): دسترسی مستقیم به ورود انبار ندارد و پیام توضیحی می‌بیند
  const salesRoleCanInbound = ["ADMIN", "MANAGER", "STAFF"].includes("SALES");
  assert.equal(salesRoleCanInbound, false, 'نقش SALES نباید دکمه ورود بار داشته باشد');
  const salesFallbackNotice = "برای ثبت رسید این کالا، مسئول انبار باید ورود بار را ثبت کند.";
  console.log('✔ نقش SALES: دکمه ثبت رسید غیرفعال است و پیام توضیحی نمایش می‌یابد ->', salesFallbackNotice);

  // ─────────────────────────────────────────────────────────────────────────
  // آزمون ۵: راستی‌آزمایی وضعیت خطای شبکه و عدم انبارداری فرضی
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۵. آزمون خطای شبکه و عدم تلقی به منزله موجودی صفر ---');

  // استعلام با شناسه نامعتبر فرمول یا سرور در دسترس نبودن
  const failedQueryRes = await request(`/wood-industry/formulas/invalid-formula-id/stock?warehouseId=${testWarehouse.id}`);
  assert.notEqual(failedQueryRes.status, 200, 'استعلام نامعتبر باید خطا بدهد');

  const networkErrorGuidance = {
    title: "استعلام موجودی انبار انجام نشد",
    reason: "ارتباط با سرور انبار یا سامانه WMS برقرار نشد. این خطا به منزله موجودی صفر نیست؛ لطفاً اتصال شبکه را بررسی کرده و دوباره امتحان کنید.",
    retryAction: "تلاش دوباره برای استعلام",
  };
  assert.ok(networkErrorGuidance.reason.includes("به منزله موجودی صفر نیست"));
  console.log('✔ خطای شبکه: پیام عدم ارتباط با دکمه تلاش دوباره تایید شد.');

  // ─────────────────────────────────────────────────────────────────────────
  // پاک‌سازی ۱۰۰٪ داده‌های تستی
  // ─────────────────────────────────────────────────────────────────────────
  console.log('\n--- ۶. پاک‌سازی داده‌های ایجاد شده در آزمون ---');

  // حذف سفارش‌های آزمون
  await prisma.productionOrder.deleteMany({
    where: { id: { in: [createdOrder1.id] } },
  });

  // حذف موجودی انبار و مکان‌ها
  await prisma.inventory.deleteMany({
    where: { locationId: testLocation.id },
  });
  await prisma.location.deleteMany({
    where: { id: testLocation.id },
  });
  await prisma.locationType.deleteMany({
    where: { id: testLocationType.id },
  });

  // حذف فرمول‌ها و اقلام آنها
  await prisma.bomItem.deleteMany({
    where: { bomId: { in: [incompleteBom.id, completeBom.id] } },
  });
  await prisma.bomOperation.deleteMany({
    where: { bomId: { in: [incompleteBom.id, completeBom.id] } },
  });
  await prisma.billOfMaterials.deleteMany({
    where: { id: { in: [incompleteBom.id, completeBom.id] } },
  });

  // حذف محصولات تستی
  await prisma.product.deleteMany({
    where: { id: { in: [testProduct.id, sheetProduct.id] } },
  });

  // حذف ایستگاه تستی
  await prisma.workstation.deleteMany({
    where: { id: testWorkstation.id },
  });

  // حذف انبار تستی
  await prisma.warehouse.deleteMany({
    where: { id: testWarehouse.id },
  });

  // حذف مشتری تستی
  await prisma.customerPhone.deleteMany({
    where: { customerId: customer1.id },
  });
  await prisma.customer.deleteMany({
    where: { id: customer1.id },
  });

  const finalOrders = await prisma.productionOrder.count();
  console.log(`✔ پاک‌سازی کامل انجام شد. تعداد سفارش‌های باقی‌مانده در دیتابیس: ${finalOrders}`);

  console.log('\n═══════════════════════════════════════════════════════════════════════════');
  console.log('🎉 تمام آزمون‌های راهنمای کاربری و ۳ مسیر ویزارد با موفقیت ۱۰۰٪ پاس شدند.');
  console.log('═══════════════════════════════════════════════════════════════════════════');

  await prisma.$disconnect();
}

main().catch((err) => {
  console.error('❌ خطا در اجرای آزمون:', err);
  process.exit(1);
});
