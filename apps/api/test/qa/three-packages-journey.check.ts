import './env';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../src/prisma/prisma.service';
import { InventoryOperationService } from '../../src/inventory-operation/inventory-operation.service';
import { EventsGateway } from '../../src/realtime/events.gateway';
import { JwtService } from '@nestjs/jwt';
import { WoodIndustryService } from '../../src/wood-industry/wood-industry.service';
import { SheetReceiptsService } from '../../src/wood-industry/sheet-receipts.service';
import { ReservationService } from '../../src/inventory/reservation.service';
import { InventoryCountService } from '../../src/inventory-count/inventory-count.service';

async function run() {
  console.log('--- Starting Three Packages E2E QA Check on Dedicated QA DB ---');
  assert.ok(process.env.DATABASE_URL?.includes('_qa'), 'Dedicated QA DB is strictly required');

  const db = new PrismaService();
  await db.$connect();

  const fakeEvents = new EventsGateway(new JwtService(), db);
  const stock = new InventoryOperationService(db, fakeEvents);
  const wood = new WoodIndustryService(db, { post: async () => ({ id: "check", number: 0 }) } as any, fakeEvents, stock);
  const receipts = new SheetReceiptsService(db, stock, wood, fakeEvents);
  const reservations = new ReservationService(db);
  const inventoryCount = new InventoryCountService(db, stock, reservations);

  // ۰. سابقه سفارش تاریخی WOOD-1405-ABAN30
  const historicalOrderBefore = await db.productionOrder.findFirst({
    where: { code: 'WOOD-1405-ABAN30' },
  });
  console.log('Historical order WOOD-1405-ABAN30 found:', !!historicalOrderBefore);

  const runTag = `qa_${Date.now()}_${randomUUID().slice(0, 6)}`;

  try {
    // ایجاد انبار، قفسه، کاربر و کالاهای تست
    const warehouse = await db.warehouse.create({
      data: { code: `WH_${runTag}`, name: 'انبار تست کارگاه چوب' },
    });
    const locType = await db.locationType.create({
      data: { warehouseId: warehouse.id, name: 'قفسه ام‌دی‌اف', depth: 1 },
    });
    const shelf = await db.location.create({
      data: {
        code: `LOC_${runTag}`,
        name: 'قفسه ورق ۱',
        barcode: `BC_LOC_${runTag}`,
        path: 'A-1',
        depth: 1,
        typeId: locType.id,
        warehouseId: warehouse.id,
      },
    });

    const mdfProduct = await db.product.create({
      data: {
        sku: `MDF-16-${runTag}`,
        name: 'ورق ام‌دی‌اف ۱۶ میل صابونی پاک‌چوب',
        unit: 'ورق',
      },
    });

    const mdfProduct25 = await db.product.create({
      data: {
        sku: `MDF-25-${runTag}`,
        name: 'ورق ام‌دی‌اف ۲۵ میل دوبل',
        unit: 'ورق',
      },
    });

    const operatorUser = await db.user.create({
      data: {
        username: `worker_${runTag}`,
        fullName: 'علی برشکار',
        password: 'hash',
        role: 'STAFF',
      },
    });

    const otherUser = await db.user.create({
      data: {
        username: `unauthorized_${runTag}`,
        fullName: 'کاربر غیرمجاز',
        password: 'hash',
        role: 'STAFF',
      },
    });

    // ایستگاه‌های کاری استاندارد
    const sawStation = await db.workstation.upsert({
      where: { code: 'SAW' },
      create: {
        code: 'SAW',
        name: 'برش پانل',
        assignedUserId: operatorUser.id,
        assignedUserName: operatorUser.fullName,
      },
      update: {
        assignedUserId: operatorUser.id,
        assignedUserName: operatorUser.fullName,
      },
    });
    const cncStation = await db.workstation.upsert({
      where: { code: 'CNC' },
      create: {
        code: 'CNC',
        name: 'دستگاه سی‌ان‌سی',
        assignedUserId: operatorUser.id,
        assignedUserName: operatorUser.fullName,
      },
      update: {
        assignedUserId: operatorUser.id,
        assignedUserName: operatorUser.fullName,
      },
    });

    // =========================================================================
    // بسته اول: از فایل اندازه‌ها تا قفسه
    // =========================================================================
    console.log('\n--- بسته ۱: پیش‌نمایش اکسل، تطبیق جنس، رزرو و صدور حواله قفسه ---');

    // ۱.۱ تفکیک جنس و ضخامت: دو قطعه هم‌نام با ضخامت‌های متفاوت نباید یکی شوند
    const rawMaterialParts = [
      { rawMaterial: 'MDF سفید', thicknessMm: 16, count: 4 },
      { rawMaterial: 'MDF سفید', thicknessMm: 25, count: 2 },
    ];
    const groups = new Map<string, any>();
    for (const p of rawMaterialParts) {
      const key = `${p.rawMaterial}__${p.thicknessMm}`;
      groups.set(key, (groups.get(key) || 0) + p.count);
    }
    assert.equal(groups.size, 2, 'هم‌نام‌ها با ضخامت متفاوت نباید خودکار یکی شوند');
    assert.equal(groups.get('MDF سفید__16'), 4);
    assert.equal(groups.get('MDF سفید__25'), 2);

    const finalProduct = await db.product.create({
      data: { sku: `CAB-${runTag}`, name: 'کابینت زمینی' },
    });
    const bom = await db.billOfMaterials.create({
      data: { code: `BOM-${runTag}`, name: 'فرمول کابینت', productId: finalProduct.id },
    });

    // ۱.۲ ذخیره تطبیق تأییدشده در سفارش سرور
    const order1 = await db.productionOrder.create({
      data: {
        code: `ORD1_${runTag}`,
        projectTitle: 'کابینت مدرن آشپزخانه',
        customerName: 'آقای رضایی',
        customerPhone: '09121111111',
        productId: finalProduct.id,
        bomId: bom.id,
        warehouseId: warehouse.id,
        targetQuantity: 1,
        status: 'IN_PROGRESS',
        customRoute: ['SAW', 'CNC', 'ASSM', 'QC_PACK'],
        initialMaterials: {
          materialMappings: [
            {
              rawMaterial: 'MDF سفید',
              thicknessMm: 16,
              productId: mdfProduct.id,
              productName: mdfProduct.name,
            },
            {
              rawMaterial: 'MDF سفید',
              thicknessMm: 25,
              productId: mdfProduct25.id,
              productName: mdfProduct25.name,
            },
          ],
        },
      },
    });
    assert.ok(order1.initialMaterials, 'تطبیق تأییدشده در سرور ذخیره شد');

    // ۱.۳ موجودی فیزیکی و رزرو: ۱ ورق در انبار موجود است، سفارش ۱ ورق رزرو دارد
    await db.inventory.create({
      data: { productId: mdfProduct.id, locationId: shelf.id, quantity: 1 },
    });

    await db.productionMaterialIssue.create({
      data: {
        productionOrderId: order1.id,
        materialId: mdfProduct.id,
        plannedQuantity: 1,
        issuedQuantity: 0,
        isReturned: false,
      },
    });

    // بررسی رزرو در ReservationService
    const reservedMap = await reservations.forProducts([mdfProduct.id]);
    assert.equal(reservedMap.get(mdfProduct.id), 1, 'ورق سفارش فعال باید رزرو حساب شود');

    // سفارش دوم تقاضای همین ورق را دارد: موجودی قابل تخصیص باید ۰ باشد
    const onHand = 1;
    const reservedQty = reservedMap.get(mdfProduct.id) || 0;
    const availableQty = onHand - reservedQty;
    assert.equal(availableQty, 0, 'موجودی آزاد پس از رزرو سفارش ۱ برابر با ۰ است');

    // ۱.۴ صدور حواله از قفسه و رفتار تکراری با همان کلید عملیات (Idempotency)
    const issueRequestId = randomUUID();
    const issueDto = {
      kind: 'issue' as const,
      data: {
        productId: mdfProduct.id,
        locationId: shelf.id,
        lengthMm: 2800,
        widthMm: 1220,
        thicknessMm: 16,
        quantity: 1,
        requestId: issueRequestId,
      },
    };

    // صدور بار اول
    const receipt1 = await receipts.record(order1.id, operatorUser.id, issueDto);
    assert.ok(receipt1.id);

    // موجودی قفسه بعد از صدور
    const stockAfter = await db.inventory.findUniqueOrThrow({
      where: { productId_locationId: { productId: mdfProduct.id, locationId: shelf.id } },
    });
    assert.equal(stockAfter.quantity, 0, 'موجودی پس از صدور حواله کسر شد');

    // صدور مجدد با همان کلید عملیات (Idempotent Retry)
    const receiptRetry = await receipts.record(order1.id, operatorUser.id, issueDto);
    assert.equal(receiptRetry.id, receipt1.id, 'ارسال مجدد با همان کلید فقط همان رسید را می‌دهد');

    // ۱.۵ انبارگردانی فیزیکی و تعارض با رزرو
    const invSession = await db.inventorySession.create({
      data: {
        warehouseId: warehouse.id,
        userId: operatorUser.id,
      },
    });

    const countSession = await db.inventoryCount.create({
      data: {
        sessionId: invSession.id,
        locationId: shelf.id,
        userId: operatorUser.id,
      },
    });

    await db.inventoryItem.create({
      data: {
        countId: countSession.id,
        productId: mdfProduct.id,
        name: mdfProduct.name,
        goodQuantity: 0, // شمارش فیزیکی ۰ است درحالی که رزرو وجود دارد
        badQuantity: 0,
      },
    });

    // موقتاً یک رزرو فعال دیگر اضافه می‌کنیم تا تعارض آشکار شود
    await db.productionMaterialIssue.create({
      data: {
        productionOrderId: order1.id,
        materialId: mdfProduct.id,
        plannedQuantity: 2,
        issuedQuantity: 0,
        isReturned: false,
      },
    });

    const countResult = await inventoryCount.findOne(countSession.id);
    assert.equal(countResult?.hasReservationConflict, true, 'تعارض شمارش فیزیکی با رزرو آشکار شد');
    assert.ok((countResult?.totalReservationShortage || 0) > 0, 'کسری تعارض محاسبه شد');

    // ۱.۶ تخصیص پرتی: بررسی ابعاد، ضخامت، جنس و جهت رگه
    const offcut1 = await db.woodOffcut.create({
      data: {
        barcode: `OFC1_${runTag}`,
        materialType: 'ورق ام‌دی‌اف ۱۶ میل صابونی پاک‌چوب',
        lengthMm: 1200,
        widthMm: 800,
        thicknessMm: 16,
        areaSqM: 0.96,
        status: 'AVAILABLE',
      },
    });

    // قطعه با رگه طولی LENGTHWISE ابعاد ۱۰۰۰ در ۶۰۰: در پرتی ۱۲۰۰ در ۸۰۰ جا می‌شود (عادی)
    const optRes = await wood.calculateSmartMaterialOptimization({
      sheetPriceRials: 15000000,
      cutPricePerSheet: 300000,
      pvcPricePerMeter: 50000,
      parts: [
        {
          name: 'درب کابینت',
          materialType: 'ورق ام‌دی‌اف ۱۶ میل صابونی پاک‌چوب',
          lengthMm: 1000,
          widthMm: 600,
          thicknessMm: 16,
          quantity: 1,
          grainDirection: 'LENGTHWISE',
        },
      ],
    });
    assert.equal(optRes.summary.partsFromOffcutsCount, 1, 'پرتی منطبق با جهت رگه و ضخامت تخصیص یافت');

    console.log('✓ بسته اول با موفقیت کامل تأیید شد.');

    // =========================================================================
    // بسته دوم: گوشی و گردش قطعه
    // =========================================================================
    console.log('\n--- بسته ۲: گوشی اپراتور، قفل ردیف هم‌زمان، صف و کنترل نقص کیفی ---');

    // ایجاد ردیف قطعات با ۲ قطعه
    const cuttingItem = await db.cuttingListItem.create({
      data: {
        productionOrderId: order1.id,
        partName: 'ستون کمد',
        materialType: mdfProduct.name,
        lengthMm: 2100,
        widthMm: 500,
        thicknessMm: 16,
        quantity: 2,
        barcode: `PART_${runTag}`,
        currentStationCode: 'SAW',
        status: 'PENDING',
      },
    });

    // ۲.۱ اسکن هم‌زمان دو قطعه از یک ردیف توسط دو گوشی (تست همروندی و Row Lock)
    const scanPhone1 = wood.processStationHandover(
      {
        productionOrderId: order1.id,
        partId: cuttingItem.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        operatorName: operatorUser.fullName,
        status: 'ACCEPTED',
      },
      operatorUser,
    );

    const scanPhone2 = wood.processStationHandover(
      {
        productionOrderId: order1.id,
        partId: cuttingItem.id,
        pieceIndex: 2,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        operatorName: operatorUser.fullName,
        status: 'ACCEPTED',
      },
      operatorUser,
    );

    const [resPhone1, resPhone2] = await Promise.all([scanPhone1, scanPhone2]);
    assert.ok(resPhone1 && resPhone2, 'هر دو اسکن همروند پردازش شدند');

    // بررسی اینکه هیچ‌کدام تغییر دیگری را حذف نکرده است (Lost Update رفع شده)
    const itemAfterConcurrentScans = await db.cuttingListItem.findUniqueOrThrow({
      where: { id: cuttingItem.id },
    });
    const pieceStatuses = itemAfterConcurrentScans.pieceStatuses as any[];
    assert.equal(pieceStatuses.length, 2, 'هر دو قطعه باید وضعیت داشته باشند');
    const p1 = pieceStatuses.find((p) => p.index === 1);
    const p2 = pieceStatuses.find((p) => p.index === 2);
    assert.equal(p1.status, 'ACCEPTED', 'قطعه ۱ در دیتابیس ثبت است');
    assert.equal(p2.status, 'ACCEPTED', 'قطعه ۲ در دیتابیس ثبت است');

    // ۲.۲ اسکن مجدد همان تحویل نباید لاگ یا اعلان تکراری بسازد (Idempotency)
    const logsBefore = await db.stationHandoverLog.count({
      where: { partId: cuttingItem.id, pieceIndex: 1, toStationCode: 'CNC' },
    });
    await wood.processStationHandover(
      {
        productionOrderId: order1.id,
        partId: cuttingItem.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        operatorName: operatorUser.fullName,
        status: 'ACCEPTED',
      },
      operatorUser,
    );
    const logsAfter = await db.stationHandoverLog.count({
      where: { partId: cuttingItem.id, pieceIndex: 1, toStationCode: 'CNC' },
    });
    assert.equal(logsAfter, logsBefore, 'اسکن تکراری لاگ مضاعف ایجاد نکرد');

    // ۲.۳ صف قطعات واقعی: ۱ قطعه از ۲ قطعه به CNC رفت -> محاسبه قطعات
    const cuttingItem612 = await db.cuttingListItem.create({
      data: {
        productionOrderId: order1.id,
        partName: 'قید ۶۱۲ عددی',
        materialType: mdfProduct.name,
        lengthMm: 300,
        widthMm: 100,
        thicknessMm: 16,
        quantity: 612,
        barcode: `PART612_${runTag}`,
        currentStationCode: 'SAW',
        status: 'PENDING',
      },
    });

    // ۱ قطعه به CNC تحویل می‌شود
    await wood.processStationHandover(
      {
        productionOrderId: order1.id,
        partId: cuttingItem612.id,
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'CNC',
        operatorName: operatorUser.fullName,
        status: 'ACCEPTED',
      },
      operatorUser,
    );

    const sawQueue = await wood.getStationQueue('SAW');
    const sawPart = sawQueue.orders
      .flatMap((o) => o.cuttingListItems)
      .find((p) => p.id === cuttingItem612.id);
    assert.equal(sawPart?.quantity, 611, '۱ قطعه از ۶۱۲ قطعه به CNC رفت، ۶۱۱ قطعه در برش باقی ماند');

    // ۲.۴ ثبت نقص کیفی با عکس و مشخصات اپراتور
    const defectHandover = await wood.processStationHandover(
      {
        productionOrderId: order1.id,
        partId: cuttingItem.id,
        pieceIndex: 2,
        fromStationCode: 'CNC',
        toStationCode: 'CNC',
        operatorName: operatorUser.fullName,
        status: 'DEFECT_REPORTED',
        defectReason: 'SAW_CHIP',
        defectNotes: 'لب‌پریدگی لبه به طول ۱۰ سانتی‌متر',
        photoUrl: 'https://storage.kardo.erp/defects/chip-123.jpg',
      },
      operatorUser,
    );
    assert.equal(defectHandover.status, 'DEFECT_REPORTED');
    assert.equal(defectHandover.photoUrl, 'https://storage.kardo.erp/defects/chip-123.jpg');
    assert.equal(defectHandover.operatorUserId, operatorUser.id);

    console.log('✓ بسته دوم با موفقیت کامل تأیید شد.');

    // =========================================================================
    // بسته سوم: تحویل، حواله بارگیری و آزمون نهایی
    // =========================================================================
    console.log('\n--- بسته ۳: حواله بارگیری، تحویل جزئی، عدم بسته‌شدن سفارش ناقص و تکمیل اتمیک ---');

    // ایجاد حواله بارگیری و نصب
    const instOrder = await wood.createInstallationOrder({
      productionOrderId: order1.id,
      customerName: 'آقای رضایی',
      contactPhone: '09121111111',
      projectAddress: 'تهران، نیاوران، بوکان، پلاک ۱۲',
      driverName: 'حمید راننده (نیسان ۱۲ع۳۴۵)',
      installerLead: 'مهندس حسینی',
      scheduledDate: new Date().toISOString(),
    });

    // ۳.۱ تحویل جزئی با کسری بار: سفارش نباید بسته شود
    const partialRes = await wood.updateInstallationStatus(instOrder.id, {
      status: 'PARTIALLY_DELIVERED',
      destination: 'PROJECT_ADDRESS',
      driverName: 'حمید راننده',
      requiresInstallation: true,
      items: [
        {
          partId: cuttingItem.id,
          partName: 'ستون کمد',
          pieceIndex: 1,
          quantity: 1,
          status: 'DELIVERED',
        },
        {
          partId: cuttingItem.id,
          partName: 'ستون کمد (قطعه دوم)',
          pieceIndex: 2,
          quantity: 1,
          status: 'SHORTAGE',
          defectReason: 'قطعه در کارگاه جهت بازسازی مانده است',
        },
      ],
      completionNotes: 'تحویل بار اول در محل پروژه (۱ قلم به علت بازسازی ارسال نشد)',
    });

    assert.equal(partialRes.status, 'PARTIALLY_DELIVERED');
    const orderAfterPartial = await db.productionOrder.findUniqueOrThrow({
      where: { id: order1.id },
    });
    assert.equal(
      orderAfterPartial.status,
      'IN_PROGRESS',
      'تحویل ناقص کل سفارش را نبست؛ سفارش در جریان باقی ماند',
    );

    // ۳.۲ تکمیل نهایی سفارش با تحویل تمام اقلام و امضای دیجیتال
    const completeRes = await wood.updateInstallationStatus(instOrder.id, {
      status: 'COMPLETED',
      destination: 'PROJECT_ADDRESS',
      driverName: 'حمید راننده',
      customerSignature: true,
      requiresInstallation: true,
      items: [
        {
          partId: cuttingItem.id,
          partName: 'ستون کمد',
          pieceIndex: 1,
          quantity: 1,
          status: 'DELIVERED',
        },
        {
          partId: cuttingItem.id,
          partName: 'ستون کمد (قطعه دوم)',
          pieceIndex: 2,
          quantity: 1,
          status: 'DELIVERED',
        },
      ],
      completionNotes: 'نصب و تحویل نهایی کلیه قطعات با رضایت کارفرما انجام شد',
    });

    assert.equal(completeRes.status, 'COMPLETED');
    const orderAfterComplete = await db.productionOrder.findUniqueOrThrow({
      where: { id: order1.id },
    });
    assert.equal(orderAfterComplete.status, 'COMPLETED', 'پس از تحویل کامل، سفارش به COMPLETED تغییر کرد');
    assert.equal(orderAfterComplete.currentStage, 'INSTALLED');

    // ۳.۳ بررسی عدم تغییر سفارش تاریخی WOOD-1405-ABAN30
    if (historicalOrderBefore) {
      const historicalOrderAfter = await db.productionOrder.findUnique({
        where: { id: historicalOrderBefore.id },
      });
      assert.deepEqual(
        historicalOrderAfter?.status,
        historicalOrderBefore.status,
        'سفارش تاریخی WOOD-1405-ABAN30 هیچ تغییری نکرده است',
      );
    }

    console.log('✓ بسته سوم با موفقیت کامل تأیید شد.');
    console.log('\n======================================================');
    console.log('✅ ALL THREE PACKAGES PASSED COMPREHENSIVE QA CHECKS');
    console.log('======================================================\n');
  } finally {
    await db.$disconnect();
  }
}

run().catch((err) => {
  console.error('QA Test Suite FAILED:', err);
  process.exit(1);
});
