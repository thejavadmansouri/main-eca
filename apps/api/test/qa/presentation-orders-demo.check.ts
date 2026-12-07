import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { WoodIndustryService } from '../../src/wood-industry/wood-industry.service';
import { InventoryOperationService } from '../../src/inventory-operation/inventory-operation.service';
import { CustomersService } from '../../src/sales/customers.service';
import { LedgerService } from '../../src/sales/ledger.service';
import { CustomerCategoriesService } from '../../src/sales/customer-categories.service';

/**
 * سناریوی جامع راستی‌آزمایی تحویل اول (ارائه ۲۰ نوامبر ۲۰۲۶):
 * جریان واقعی سفارش A (معرفی رضایی، نصب، ۲ قطعه، رد قطعه ۲ با لب‌پریدگی اره، ری‌ورک، امضا و مالی)
 * و سفارش B (مستقیم احمدی، تحویل کارگاه، مصرف پرتی سفارش A با تضمین Idempotency)
 */
async function runPresentationOrdersDemo() {
  console.log('═══════════════════════════════════════════════════════════════════════════');
  console.log('🚀 اجرای سناریوی جامع پذیرش سفارشات ارائه (Order A & Order B E2E Demo)');
  console.log('═══════════════════════════════════════════════════════════════════════════\n');

  const prisma = new PrismaClient();
  await prisma.$connect();

  const ledgerService = new LedgerService(prisma as any);
  const categoriesService = new CustomerCategoriesService(prisma as any);
  const customersService = new CustomersService(prisma as any, ledgerService, categoriesService);
  const fakeEvents = { broadcast: () => undefined } as any;
  const stockService = new InventoryOperationService(prisma as any, fakeEvents);
  const woodService = new WoodIndustryService(prisma as any, { post: async () => ({ id: "check", number: 0 }) } as any, fakeEvents, stockService);

  const runTag = `demo_${Date.now().toString().slice(-6)}`;
  const cleanCustomerIds: string[] = [];
  const cleanOrderIds: string[] = [];
  const cleanProductIds: string[] = [];
  const cleanBomIds: string[] = [];
  const cleanOffcutIds: string[] = [];

  try {
    // ─────────────────────────────────────────────────────────────────────────
    // گام ۱: ثبت و تطبیق هویت اشخاص (مرحله ORD-01)
    // رضایی (همکار معرف) و احمدی (مشتری نهایی)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('[گام ۱: ORD-01] شناسایی و ایجاد پرونده اشخاص در سامانه...');
    const rezaeiPhone = `0912${Math.floor(1000000 + Math.random() * 9000000)}`;
    const ahmadiPhone = `0912${Math.floor(1000000 + Math.random() * 9000000)}`;

    const rezaei = await customersService.create({
      firstName: 'مرتضی',
      lastName: `رضایی_${runTag}`,
      note: 'طراحی و دکوراسیون رضایی',
      phones: [{ phone: rezaeiPhone, isPrimary: true, label: 'موبایل همکار' }],
    });
    cleanCustomerIds.push(rezaei.id);
    console.log(`  ✓ پرونده همکار معرف ثبت شد: ${rezaei.firstName} ${rezaei.lastName} (${rezaeiPhone}) [ID: ${rezaei.id}]`);

    const ahmadi = await customersService.create({
      firstName: 'علیرضا',
      lastName: `احمدی_${runTag}`,
      address: 'تهران، سعادت‌آباد، خیابان مروارید، مجتمع پارسا، واحد ۸',
      phones: [{ phone: ahmadiPhone, isPrimary: true, label: 'موبایل مشتری' }],
    });
    cleanCustomerIds.push(ahmadi.id);
    console.log(`  ✓ پرونده مشتری نهایی ثبت شد: ${ahmadi.firstName} ${ahmadi.lastName} (${ahmadiPhone}) [ID: ${ahmadi.id}]`);

    // ─────────────────────────────────────────────────────────────────────────
    // گام ۲: سفارش A (معرفی همکار، دارای نصب، ردیف برش ۲ قطعه)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[گام ۲: ORD-01 & ORD-02] ثبت سفارش A با معرفی رضایی و مقصد تحویل در محل پروژه...');
    const orderACode = `WOOD-DEMO-A-${runTag}`;
    const orderA = await woodService.createWoodProductionOrder({
      code: orderACode,
      projectOrigin: 'COLLABORATOR_REFERRAL',
      customerId: ahmadi.id,
      referrerId: rezaei.id,
      customerName: `${ahmadi.firstName} ${ahmadi.lastName}`,
      customerPhone: ahmadiPhone,
      projectTitle: 'کابینت نئوکلاسیک سعادت‌آباد (سفارش A)',
      deliveryDestination: 'PROJECT_ADDRESS',
      deliveryAddress: 'تهران، سعادت‌آباد، خیابان مروارید، مجتمع پارسا، واحد ۸',
      requiredServices: ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK', 'INST'],
      assignedInstaller: 'استاد مجید نصاب',
      installerPhone: '09123334455',
      totalCost: 50000000,
      totalMaterialCost: 28000000,
      totalLaborCost: 15000000,
    });
    cleanOrderIds.push(orderA.id);
    if (orderA.productId) cleanProductIds.push(orderA.productId);
    if (orderA.bomId) cleanBomIds.push(orderA.bomId);

    assert.equal(orderA.customerId, ahmadi.id, 'شناسه مشتری نهایی سفارش A باید منطبق بر احمدی باشد.');
    assert.equal(orderA.referrerId, rezaei.id, 'شناسه معرف سفارش A باید منطبق بر رضایی باشد.');
    assert.equal(orderA.deliveryDestination, 'PROJECT_ADDRESS');
    assert.ok(orderA.deliveryAddress?.includes('سعادت‌آباد'));
    assert.ok(orderA.requiredServices.includes('INST'), 'سفارش A باید شامل خدمت نصب باشد.');
    console.log(`  ✓ سفارش A صادر شد: کد ${orderA.code} | مشتری: ${orderA.customerName} | معرف: رضایی | مقصد: ${orderA.deliveryDestination}`);

    // افزودن ردیف قطعات با تعداد = ۲ (دیواره کمد چپ و راست)
    const cuttingRowA = await woodService.addCuttingItem({
      productionOrderId: orderA.id,
      partName: 'دیواره کمد ایستاده (چپ و راست)',
      materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل پاک‌چوب',
      lengthMm: 2100,
      widthMm: 600,
      thicknessMm: 16,
      quantity: 2,
      grainDirection: 'LENGTHWISE',
      edgeL1: 'PVC 2mm سفید',
      edgeL2: 'PVC 2mm سفید',
      edgeW1: 'PVC 2mm سفید',
      edgeW2: 'PVC 2mm سفید',
      notes: 'دیواره قرینه واحد با بادخور دقیق',
    });
    console.log(`  ✓ ردیف برش با تعداد ۲ قطعه افزوده شد: بارکد ردیف ${cuttingRowA.barcode} (تعداد: ${cuttingRowA.quantity})`);

    // توافق و قرارداد مالی سفارش A: ۵۰ میلیون ریال کل، ۲۰ میلیون ریال بیعانه (Down Payment < Contract Amount)
    console.log('\n[گام ۳: قرارداد و توافق مالی سفارش A]');
    const contractA = await woodService.createOrUpdateProjectContract({
      productionOrderId: orderA.id,
      totalAmount: 50000000,
      milestones: [
        {
          stepNumber: 1,
          title: 'پیش‌پرداخت عقد قرارداد و ورود به خط تولید',
          percentage: 40,
          amount: 20000000,
          dueStage: 'CUTTING',
        },
        {
          stepNumber: 2,
          title: 'تسویه نهایی پس از نصب کامل و تحویل',
          percentage: 60,
          amount: 30000000,
          dueStage: 'INSTALLED',
        },
      ],
    });
    assert.ok(contractA, 'قرارداد باید با موفقیت تنظیم شده باشد');
    console.log(`  ✓ قرارداد شماره ${contractA.contractNumber} تنظیم شد (مبلغ کل: ۵۰,۰۰۰,۰۰۰ ریال)`);

    // ثبت بیعانه مرحله ۱
    const paymentA = await woodService.recordProjectPayment({
      contractId: contractA.id,
      amount: 20000000,
      method: 'CARD_READER',
      trackingCode: `POS-${Date.now().toString().slice(-6)}`,
      milestoneId: contractA.milestones[0].id,
      notes: 'واریز بیعانه ۴۰ درصدی اولیه توسط کارفرما احمدی',
    });
    assert.ok(paymentA, 'رسید پرداخت بیعانه باید با موفقیت صادر شده باشد');
    assert.equal(paymentA.paidAmount, 20000000, 'مبلغ پرداخت‌شده باید ۲۰ میلیون ریال باشد.');
    assert.equal(paymentA.totalAmount - paymentA.paidAmount, 30000000, 'مانده قرارداد باید ۳۰ میلیون ریال باشد.');
    console.log(`  ✓ بیعانه ثبت شد: دریافتی ۲۰,۰۰۰,۰۰۰ ریال | مانده بدهی کارفرما: ۳۰,۰۰۰,۰۰۰ ریال`);

    // خروج ورق از انبار و ثبت پرتی مفید حاصل از سفارش A
    console.log('\n[گام ۴: خروج ورق و ثبت پرتی مفید سفارش A]');
    const offcutA = await woodService.createOffcut({
      sourceOrderId: orderA.id,
      materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل پاک‌چوب',
      colorCode: 'سفید صابونی',
      lengthMm: 1200,
      widthMm: 600,
      thicknessMm: 16,
      estimatedValue: 1500000,
      shelfLocation: 'انبار پرتی - پالت P3 ردیف ۲',
      notes: 'تکه مفید باقی‌مانده از برش دیواره‌های سفارش A',
    });
    cleanOffcutIds.push(offcutA.id);
    assert.equal(offcutA.status, 'AVAILABLE');
    assert.equal(offcutA.sourceOrderId, orderA.id);
    console.log(`  ✓ قطعه پرتی با بارکد اختصاصی ${offcutA.barcode} ثبت شد (ارزش: ۱,۵۰۰,۰۰۰ ریال | منبع: ${orderACode})`);

    // ─────────────────────────────────────────────────────────────────────────
    // گام ۵: کنترل کیفیت و تحویل بین‌ایستگاهی (SAW -> EDGE)
    // اعتبارسنجی پیش‌شرط‌ها، رد قطعه ۳ ناموجود، تایید قطعه ۱ و رد قطعه ۲
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[گام ۵: کنترل کیفیت بین ایستگاه برش و لبه‌چسبان]');

    // ۵.۱. آزمون عدم امکان ثبت قطعه متعلق به سفارش دیگر
    console.log('  -> آزمون رد تحویل قطعه متعلق به سفارش دیگر...');
    let wrongOrderBlocked = false;
    try {
      await woodService.processStationHandover({
        productionOrderId: randomUUID(),
        partId: cuttingRowA.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      });
    } catch (err: any) {
      if (err instanceof BadRequestException || err.status === 400 || err.status === 404) {
        wrongOrderBlocked = true;
      }
    }
    assert.ok(wrongOrderBlocked, 'باید تحویل قطعه با شناسه سفارش نامعتبر رد شود.');
    console.log('  ✓ تحویل قطعه با سفارش نامعتبر به درستی مسدود شد.');

    // ۵.۲. آزمون درخواست قطعه ۳ برای ردیف ۲ عددی (عدم ایجاد هرگونه تغییر در دیتابیس)
    console.log('  -> آزمون درخواست قطعه ۳ برای ردیف ۲ عددی (تضمین عدم ایجاد تغییر)...');
    const handoverLogsCountBefore = await prisma.stationHandoverLog.count({ where: { productionOrderId: orderA.id } });
    const scanLogsCountBefore = await prisma.productionScanLog.count({ where: { productionOrderId: orderA.id } });
    let invalidIndexBlocked = false;
    try {
      await woodService.processStationHandover({
        productionOrderId: orderA.id,
        partId: cuttingRowA.id,
        pieceIndex: 3, // ردیف فقط ۲ قطعه دارد
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      });
    } catch (err: any) {
      if (err instanceof BadRequestException && (err.getResponse() as any)?.error === 'INVALID_PIECE_INDEX') {
        invalidIndexBlocked = true;
      }
    }
    assert.ok(invalidIndexBlocked, 'درخواست برای قطعه ۳ باید با خطای INVALID_PIECE_INDEX رد شود.');
    const handoverLogsCountAfter = await prisma.stationHandoverLog.count({ where: { productionOrderId: orderA.id } });
    const scanLogsCountAfter = await prisma.productionScanLog.count({ where: { productionOrderId: orderA.id } });
    assert.equal(handoverLogsCountAfter, handoverLogsCountBefore, 'تعداد لاگ‌های هنداور نباید تغییری کرده باشد.');
    assert.equal(scanLogsCountAfter, scanLogsCountBefore, 'تعداد لاگ‌های اسکن نباید تغییری کرده باشد.');
    console.log('  ✓ درخواست قطعهٔ سوم برای ردیف دوعددی هیچ رکوردی در دیتابیس ایجاد نکرد.');

    // ۵.۳. آزمون رد مقصد نامعتبر در مسیر سفارش
    console.log('  -> آزمون رد مقصد نامعتبر خارج از مسیر سفارش...');
    let invalidDestBlocked = false;
    try {
      await woodService.processStationHandover({
        productionOrderId: orderA.id,
        partId: cuttingRowA.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'UNKNOWN_STATION',
        status: 'ACCEPTED',
      });
    } catch (err: any) {
      if (err instanceof BadRequestException && (err.getResponse() as any)?.error === 'INVALID_DESTINATION_STATION') {
        invalidDestBlocked = true;
      }
    }
    assert.ok(invalidDestBlocked, 'ایستگاه مقصد خارج از مسیر باید مسدود شود.');
    console.log('  ✓ ارسال به مقصد نامعتبر مسدود شد.');

    // ۵.۴. ثبت تحویل قطعه ۱: تایید سلامت کیفی (ACCEPTED)
    console.log('  -> ثبت تحویل قطعه ۱: تایید سلامت کیفی (ACCEPTED)...');
    await woodService.processStationHandover({
      productionOrderId: orderA.id,
      partId: cuttingRowA.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز تقوی (اپراتور برشکاری)',
      status: 'ACCEPTED',
    });

    // ۵.۵. آزمون اسکن تکراری قطعه ۱ (تضمین یک‌بار اثربخشی - Idempotency)
    console.log('  -> آزمون اسکن تکراری تحویل قطعه ۱...');
    const scanLogsBeforeRepeat = await prisma.productionScanLog.count({ where: { productionOrderId: orderA.id } });
    const repeatLog = await woodService.processStationHandover({
      productionOrderId: orderA.id,
      partId: cuttingRowA.id,
      pieceIndex: 1,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز تقوی (اپراتور برشکاری)',
      status: 'ACCEPTED',
    });
    assert.ok(repeatLog, 'پاسخ اسکن تکراری باید با موفقیت برگردد.');
    const scanLogsAfterRepeat = await prisma.productionScanLog.count({ where: { productionOrderId: orderA.id } });
    assert.equal(scanLogsAfterRepeat, scanLogsBeforeRepeat, 'اسکن تکراری نباید لاگ جدید اضافه کند.');
    console.log('  ✓ اسکن تکراری قطعه ۱ بدون ثبت لاگ مضاعف تایید شد (تک‌اثربخشی اثبات گردید).');

    // ۵.۶. ثبت تحویل قطعه ۲: رد کیفی به دلیل لب‌پریدگی اره (DEFECT_REPORTED / SAW_CHIP)
    console.log('  -> ثبت تحویل قطعه ۲: رد کیفی به دلیل لب‌پریدگی اره (DEFECT_REPORTED / SAW_CHIP)...');
    await woodService.processStationHandover({
      productionOrderId: orderA.id,
      partId: cuttingRowA.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز تقوی (اپراتور برشکاری)',
      status: 'DEFECT_REPORTED',
      defectReason: 'SAW_CHIP',
      defectNotes: 'لب‌پریدگی لبه طولی در ضلع غربی پانل به علت کندی دندانه تیغ اره',
    });

    // بازخوانی از دیتابیس (Reload / Query DB)
    const reloadedItem = await prisma.cuttingListItem.findUnique({
      where: { id: cuttingRowA.id },
    });
    const reloadedOrderA = await prisma.productionOrder.findUnique({
      where: { id: orderA.id },
    });

    assert.ok(Array.isArray(reloadedItem?.pieceStatuses), 'آرایه وضعیت هر قطعه باید ذخیره شده باشد.');
    const pieceStatuses = reloadedItem!.pieceStatuses as any[];
    const p1 = pieceStatuses.find((p) => p.index === 1);
    const p2 = pieceStatuses.find((p) => p.index === 2);

    assert.equal(p1?.status, 'ACCEPTED', 'قطعه ۱ باید در وضعیت ACCEPTED باشد.');
    assert.equal(p1?.currentStationCode, 'EDGE', 'قطعه ۱ باید تحویل ایستگاه EDGE شده باشد.');
    assert.equal(p2?.status, 'DEFECT_REPORTED', 'قطعه ۲ باید در وضعیت DEFECT_REPORTED باشد.');
    assert.equal(p2?.currentStationCode, 'SAW', 'قطعه ۲ باید در ایستگاه SAW متوقف شده باشد.');
    assert.equal(p2?.defectReason, 'SAW_CHIP', 'علت خرابی قطعه ۲ باید SAW_CHIP باشد.');
    assert.equal(reloadedItem?.status, 'DEFECT_REPORTED', 'وضعیت کلی ردیف به دلیل قطعه معیوب باید DEFECT_REPORTED باشد.');
    assert.equal(reloadedOrderA?.isDelayed, true, 'سفارش باید دارای پرچم تاخیر/نقص (isDelayed=true) باشد.');
    console.log('  ✓ پس از بازخوانی دیتابیس، تفکیک دقیق وضعیت قطعات اثبات شد:');
    console.log(`    - قطعه ۱: ${p1?.status} در ایستگاه ${p1?.currentStationCode}`);
    console.log(`    - قطعه ۲: ${p2?.status} (علت: ${p2?.defectReason}) در ایستگاه ${p2?.currentStationCode}`);

    // گارد محافظ: عدم امکان تکمیل سفارش یا اخذ امضای تحویل در صورت وجود قطعه معیوب
    console.log('\n[گام ۶: آزمون گارد محافظت کیفی کارگاه]');
    let signatureBlocked = false;
    try {
      await woodService.saveCustomerSignature(orderA.id, {
        signatureData: 'data:image/png;base64,sample_signature_data',
        signerName: 'علیرضا احمدی',
      });
    } catch (err: any) {
      if (err instanceof BadRequestException && (err.getResponse() as any)?.error === 'UNRESOLVED_DEFECTS_EXIST') {
        signatureBlocked = true;
      }
    }
    assert.ok(signatureBlocked, 'سامانه باید از ثبت امضای تحویل سفارش دارای قطعه معیوب ممانعت به عمل آورد.');
    console.log('  ✓ گارد کیفی با موفقیت مانع تحویل نهایی و اخذ امضای مشتری شد (UNRESOLVED_DEFECTS_EXIST).');

    // رفع نقص و بازسازی قطعه ۲ (Rework Accepted)
    console.log('\n[گام ۷: رفع عیب و پذیرش بازسازی قطعه ۲ (Rework)]');
    await woodService.processStationHandover({
      productionOrderId: orderA.id,
      partId: cuttingRowA.id,
      pieceIndex: 2,
      fromStationCode: 'SAW',
      toStationCode: 'EDGE',
      operatorName: 'بهروز تقوی (اپراتور برشکاری)',
      status: 'ACCEPTED',
      disposition: 'REWORK_ACCEPTED',
      defectNotes: 'تعویض تیغ اره و برش مجدد با کیفیت استاندارد',
    });

    const itemAfterRework = await prisma.cuttingListItem.findUnique({
      where: { id: cuttingRowA.id },
    });
    const p2AfterRework = (itemAfterRework!.pieceStatuses as any[]).find((p) => p.index === 2);
    assert.equal(p2AfterRework?.status, 'ACCEPTED');
    assert.equal(p2AfterRework?.currentStationCode, 'EDGE');
    assert.equal(itemAfterRework?.status, 'ACCEPTED');
    console.log('  ✓ قطعه ۲ پس از بازسازی با موفقیت تایید و تحویل لبه‌چسبان شد.');

    // عبور سفارش از مراحل تا نصب و امضای دیجیتال
    console.log('\n[گام ۸: اتمام ساخت، نصب در محل و امضای دیجیتال کارفرما]');
    await woodService.advanceOrderStage(orderA.id, { stage: 'INSTALLED', operatorName: 'استاد مجید نصاب' });

    const finalSignature = await woodService.saveCustomerSignature(orderA.id, {
      signatureData: 'data:image/png;base64,valid_canvas_signed_by_ahmadi',
      signerName: 'علیرضا احمدی',
      notes: 'کابینت با کیفیت عالی در محل نصب و تحویل گردید.',
    });
    assert.ok(finalSignature.success);

    const completedOrderA = await prisma.productionOrder.findUnique({ where: { id: orderA.id } });
    assert.equal(completedOrderA?.status, 'COMPLETED');
    assert.equal(completedOrderA?.currentStage, 'INSTALLED');
    assert.ok(completedOrderA?.customerSignatureData);

    // بررسی ثبات مانده‌حساب مالی پس از تحویل
    const finalContractA = await woodService.getProjectContract(orderA.id);
    assert.equal(finalContractA?.paidAmount, 20000000);
    assert.equal(finalContractA?.totalAmount, 50000000);
    const balanceA = finalContractA!.totalAmount - finalContractA!.paidAmount;
    assert.equal(balanceA, 30000000, 'مانده حساب نهایی باید دقیقا ۳۰ میلیون ریال باقی بماند.');
    console.log(`  ✓ امضای دیجیتال ثبت و سفارش تحویل قطعی شد. وضعیت مانده‌حساب: ۳۰,۰۰۰,۰۰۰ ریال بستانکاری کارگاه.`);

    // ─────────────────────────────────────────────────────────────────────────
    // گام ۹: سفارش B (پروژه مستقیم احمدی، تحویل کارگاه، مصرف پرتی سفارش A)
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[گام ۹: سفارش B - تغییر منشأ به مستقیم، تحویل کارگاه و مصرف پرتی A]');
    const orderBCode = `WOOD-DEMO-B-${runTag}`;
    const orderB = await woodService.createWoodProductionOrder({
      code: orderBCode,
      projectOrigin: 'DIRECT', // بازگشت به مستقیم
      customerId: ahmadi.id,
      referrerId: undefined, // خالی بودن معرف
      customerName: `${ahmadi.firstName} ${ahmadi.lastName}`,
      customerPhone: ahmadiPhone,
      projectTitle: 'شلف و دکور کارگاهی احمدی (سفارش B)',
      deliveryDestination: 'WORKSHOP', // تحویل در کارگاه
      deliveryAddress: undefined,
      requiredServices: ['SAW', 'EDGE', 'QC_PACK'], // بدون نصب
      totalCost: 18000000,
      totalMaterialCost: 10000000,
      totalLaborCost: 5000000,
    });
    cleanOrderIds.push(orderB.id);
    if (orderB.productId) cleanProductIds.push(orderB.productId);
    if (orderB.bomId) cleanBomIds.push(orderB.bomId);

    assert.equal(orderB.customerId, ahmadi.id);
    assert.equal(orderB.referrerId, null, 'در سفارش مستقیم شناسه معرف باید قطعا null باشد.');
    assert.equal(orderB.projectOrigin, 'DIRECT');
    assert.equal(orderB.deliveryDestination, 'WORKSHOP');
    assert.equal(orderB.deliveryAddress, null);
    console.log(`  ✓ سفارش B با منشأ مستقیم صادر شد (معرف: null | مقصد: تحویل کارگاه | بدون نصب)`);

    // تخصیص و مصرف پرتی سفارش A در سفارش B
    console.log('\n[گام ۱۰: مصرف پرتی سفارش A در سفارش B و آزمون عدم مصرف مجدد]');
    const initialMaterialCostB = orderB.totalMaterialCost;
    const consumedOffcut = await woodService.consumeOffcut(offcutA.id, {
      barcode: offcutA.barcode,
      consumedInOrderId: orderB.id,
      notes: 'مصرف قطعه پرتی سفید در شلف‌های سفارش B',
    });
    assert.equal(consumedOffcut.status, 'CONSUMED');
    assert.equal(consumedOffcut.consumedInOrderId, orderB.id);

    const orderBAfterOffcut = await prisma.productionOrder.findUnique({ where: { id: orderB.id } });
    assert.equal(
      orderBAfterOffcut?.totalMaterialCost,
      initialMaterialCostB - offcutA.estimatedValue,
      'ارزش پرتی باید از هزینه متریال سفارش B کسر شده باشد.'
    );
    console.log(`  ✓ قطعه پرتی ${offcutA.barcode} در سفارش B مصرف شد (هزینه متریال از ${initialMaterialCostB} به ${orderBAfterOffcut?.totalMaterialCost} ریال کاهش یافت).`);

    // آزمون اسکن تکراری / درخواست مجدد (تضمین Idempotency)
    console.log('  -> آزمون اسکن تکراری پرتی برای همان سفارش...');
    const repeatConsumed = await woodService.consumeOffcut(offcutA.id, {
      barcode: offcutA.barcode,
      consumedInOrderId: orderB.id,
    });
    assert.equal(repeatConsumed.id, offcutA.id);
    const orderBAfterRepeat = await prisma.productionOrder.findUnique({ where: { id: orderB.id } });
    assert.equal(
      orderBAfterRepeat?.totalMaterialCost,
      orderBAfterOffcut?.totalMaterialCost,
      'اسکن تکراری نباید هزینه را دوباره کسر کند (تضمین Idempotency).'
    );
    console.log('  ✓ اسکن مجدد بدون خطا و بدون کسر مضاعف هزینه با موفقیت انجام شد (Idempotency تایید گردید).');

    // آزمون عدم امکان مصرف پرتی مصرف‌شده توسط یک سفارش سوم
    let doubleConsumeBlocked = false;
    try {
      await woodService.consumeOffcut(offcutA.id, {
        barcode: offcutA.barcode,
        consumedInOrderId: 'another-order-id',
      });
    } catch {
      doubleConsumeBlocked = true;
    }
    assert.ok(doubleConsumeBlocked, 'سامانه باید مانع مصرف قطعه مصرف‌شده توسط سفارش دیگر شود.');
    console.log('  ✓ سیستم مصرف قطعه توسط سفارش دیگر را مسدود نمود.');

    // ۱۰.۲. آزمون درخواست‌های واقعاً هم‌زمان (Concurrent Race Condition Test)
    console.log('  -> آزمون رقابت دو درخواست واقعاً هم‌زمان از دو سفارش برای مصرف یک قطعه پرتی...');
    const offcutRace = await woodService.createOffcut({
      materialType: 'ام‌دی‌اف گردویی ۱۶ میل',
      lengthMm: 1000,
      widthMm: 500,
      estimatedValue: 1200000,
      shelfLocation: 'انبار پرتی - پالت تست هم‌زمانی',
    });
    cleanOffcutIds.push(offcutRace.id);

    const orderRace1 = await woodService.createWoodProductionOrder({
      code: `WOOD-RACE1-${runTag}`,
      customerName: 'سفارش مسابقه ۱',
      totalMaterialCost: 20000000,
    });
    cleanOrderIds.push(orderRace1.id);
    if (orderRace1.productId) cleanProductIds.push(orderRace1.productId);
    if (orderRace1.bomId) cleanBomIds.push(orderRace1.bomId);

    const orderRace2 = await woodService.createWoodProductionOrder({
      code: `WOOD-RACE2-${runTag}`,
      customerName: 'سفارش مسابقه ۲',
      totalMaterialCost: 20000000,
    });
    cleanOrderIds.push(orderRace2.id);
    if (orderRace2.productId) cleanProductIds.push(orderRace2.productId);
    if (orderRace2.bomId) cleanBomIds.push(orderRace2.bomId);

    // ارسال واقعاً همزمان دو درخواست مصرف برای همان تکه
    const [raceRes1, raceRes2] = await Promise.allSettled([
      woodService.consumeOffcut(offcutRace.id, { barcode: offcutRace.barcode, consumedInOrderId: orderRace1.id }),
      woodService.consumeOffcut(offcutRace.id, { barcode: offcutRace.barcode, consumedInOrderId: orderRace2.id }),
    ]);

    const fulfilledCount = [raceRes1, raceRes2].filter((r) => r.status === 'fulfilled').length;
    const rejectedCount = [raceRes1, raceRes2].filter((r) => r.status === 'rejected').length;

    assert.equal(fulfilledCount, 1, 'دقیقاً یکی از دو درخواست هم‌زمان باید موفق شود.');
    assert.equal(rejectedCount, 1, 'دقیقاً یکی از دو درخواست هم‌زمان باید با خطا رد شود.');

    const orderRace1Db = await prisma.productionOrder.findUnique({ where: { id: orderRace1.id } });
    const orderRace2Db = await prisma.productionOrder.findUnique({ where: { id: orderRace2.id } });

    if (raceRes1.status === 'fulfilled') {
      assert.equal(orderRace1Db?.totalMaterialCost, 20000000 - 1200000, 'هزینه سفارش ۱ باید کسر شده باشد.');
      assert.equal(orderRace2Db?.totalMaterialCost, 20000000, 'هزینه سفارش بازنده نباید تغییری کرده باشد.');
      console.log('  ✓ در رقابت هم‌زمانی، سفارش ۱ برنده شد و هزینه فقط برای سفارش ۱ کسر گردید.');
    } else {
      assert.equal(orderRace2Db?.totalMaterialCost, 20000000 - 1200000, 'هزینه سفارش ۲ باید کسر شده باشد.');
      assert.equal(orderRace1Db?.totalMaterialCost, 20000000, 'هزینه سفارش بازنده نباید تغییری کرده باشد.');
      console.log('  ✓ در رقابت هم‌زمانی، سفارش ۲ برنده شد و هزینه فقط برای سفارش ۲ کسر گردید.');
    }

    // تحویل سفارش B در کارگاه بدون نیاز به نصب
    await woodService.advanceOrderStage(orderB.id, { stage: 'COMPLETED', operatorName: 'مسئول انبار و تحویل کارگاه' });
    const completedOrderB = await prisma.productionOrder.findUnique({ where: { id: orderB.id } });
    assert.equal(completedOrderB?.status, 'COMPLETED');
    console.log('  ✓ سفارش B در درب کارگاه تحویل و بدون اعزام نصاب مختومه شد.');

    // ─────────────────────────────────────────────────────────────────────────
    // گام ۱۱: بررسی پرونده ۳۶۰ درجه اشخاص و تاریخچه بارکد پرتی
    // ─────────────────────────────────────────────────────────────────────────
    console.log('\n[گام ۱۱: راستی‌آزمایی پرونده احمدی، رضایی و ردگیری بارکد]');

    // پرونده احمدی: باید ۲ پروژه شخصی و ۰ معرفی داشته باشد
    const ahmadiProjects = await prisma.productionOrder.findMany({
      where: { customerId: ahmadi.id },
      select: { id: true, code: true, projectOrigin: true, referrerId: true },
    });
    const ahmadiReferred = await prisma.productionOrder.findMany({
      where: { referrerId: ahmadi.id },
    });
    assert.equal(ahmadiProjects.length, 2, 'احمدی باید دارای ۲ پروژه اختصاصی باشد.');
    assert.equal(ahmadiReferred.length, 0, 'احمدی نباید پروژه معرفی‌شده داشته باشد.');
    console.log(`  ✓ پرونده احمدی تایید شد: ${ahmadiProjects.length} پروژه شخصی (سفارش A و سفارش B) و ۰ پروژه معرف`);

    // پرونده رضایی: باید ۱ پروژه معرفی‌شده (سفارش A) و ۰ پروژه شخصی داشته باشد
    const rezaeiProjects = await prisma.productionOrder.findMany({
      where: { customerId: rezaei.id },
    });
    const rezaeiReferred = await prisma.productionOrder.findMany({
      where: { referrerId: rezaei.id },
      select: { id: true, code: true },
    });
    assert.equal(rezaeiProjects.length, 0, 'رضایی نباید پروژه اختصاصی داشته باشد.');
    assert.equal(rezaeiReferred.length, 1, 'رضایی باید دقیقا ۱ پروژه معرفی‌شده داشته باشد.');
    assert.equal(rezaeiReferred[0].code, orderACode, 'پروژه معرفی‌شده رضایی باید سفارش A باشد.');
    console.log(`  ✓ پرونده رضایی تایید شد: ۱ پروژه معرفی‌شده (${rezaeiReferred[0].code}) و ۰ پروژه اختصاصی`);

    // تاریخچه بارکد قطعه پرتی
    const offcutHistory = await prisma.woodOffcut.findUnique({
      where: { id: offcutA.id },
      include: {
        sourceOrder: { select: { code: true, customerName: true } },
        consumedOrder: { select: { code: true, customerName: true } },
      },
    });
    assert.equal(offcutHistory?.sourceOrder?.code, orderACode);
    assert.equal(offcutHistory?.consumedOrder?.code, orderBCode);
    console.log(`  ✓ تاریخچه بارکد پرتی تایید شد: بارکد ${offcutHistory?.barcode}`);
    console.log(`    - مبدا تولید: سفارش A (${offcutHistory?.sourceOrder?.code})`);
    console.log(`    - مقصد مصرف: سفارش B (${offcutHistory?.consumedOrder?.code})`);

    console.log('\n===========================================================================');
    console.log('🎉 تمامی مراحل و الزامات تحویل اول با موفقیت ۱۰۰٪ و بدون خطا سپری شدند!');
    console.log('===========================================================================');
  } finally {
    console.log('\nپاک‌سازی فیکسچرهای تست پذیرش از دیتابیس توسعه...');
    for (const offcutId of cleanOffcutIds) {
      await prisma.woodOffcut.deleteMany({ where: { id: offcutId } });
    }
    for (const orderId of cleanOrderIds) {
      await prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: orderId } });
      await prisma.productionScanLog.deleteMany({ where: { productionOrderId: orderId } });
      await prisma.cuttingListItem.deleteMany({ where: { productionOrderId: orderId } });
      await prisma.projectPayment.deleteMany({ where: { contract: { productionOrderId: orderId } } });
      await prisma.projectMilestone.deleteMany({ where: { contract: { productionOrderId: orderId } } });
      await prisma.projectContract.deleteMany({ where: { productionOrderId: orderId } });
      await prisma.productionOrder.deleteMany({ where: { id: orderId } });
    }
    for (const bomId of cleanBomIds) {
      await prisma.bomItem.deleteMany({ where: { bomId } });
      await prisma.billOfMaterials.deleteMany({ where: { id: bomId } });
    }
    for (const pId of cleanProductIds) {
      await prisma.bomItem.deleteMany({ where: { materialId: pId } });
      await prisma.product.deleteMany({ where: { id: pId } });
    }
    for (const custId of cleanCustomerIds) {
      await prisma.customerPhone.deleteMany({ where: { customerId: custId } });
      await prisma.customer.deleteMany({ where: { id: custId } });
    }
    await prisma.$disconnect();
    console.log('✓ پاک‌سازی با موفقیت انجام شد.');
  }
}

runPresentationOrdersDemo().catch((err) => {
  console.error('\n❌ تست پذیرش ارائه با خطا مواجه شد:', err);
  process.exit(1);
});
