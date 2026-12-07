import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { PrismaClient, Prisma } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { WoodIndustryService } from '../../src/wood-industry/wood-industry.service';
import { InventoryOperationService } from '../../src/inventory-operation/inventory-operation.service';
import { CustomersService } from '../../src/sales/customers.service';
import { LedgerService } from '../../src/sales/ledger.service';
import { CustomerCategoriesService } from '../../src/sales/customer-categories.service';

async function runOrd01Acceptance() {
  console.log('--- Starting Stage ORD-01 End-to-End Acceptance Verification ---');

  const prisma = new PrismaClient();
  await prisma.$connect();

  const ledgerService = new LedgerService(prisma as any);
  const categoriesService = new CustomerCategoriesService(prisma as any);
  const customersService = new CustomersService(prisma as any, ledgerService, categoriesService);
  const fakeEvents = { broadcast: () => undefined } as any;
  const stockService = new InventoryOperationService(prisma as any, fakeEvents);
  const woodService = new WoodIndustryService(prisma as any, { post: async () => ({ id: "check", number: 0 }) } as any, fakeEvents, stockService);

  const runTag = `qa_${Date.now().toString().slice(-6)}`;
  const cleanCustomerIds: string[] = [];
  const cleanOrderIds: string[] = [];
  const cleanProductIds: string[] = [];
  const cleanBomIds: string[] = [];

  try {
    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۱ (سناریوی اصلی):
    // «رضایی، پروژهٔ اول احمدی را معرفی می‌کند. احمدی بعداً برای پروژهٔ دوم مستقیم مراجعه می‌کند.»
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 1] Running Main Scenario: Rezaei refers Ahmadi (Project 1), Ahmadi comes directly (Project 2)...');

    const rezaeiPhone = `0912${Math.floor(1000000 + Math.random() * 9000000)}`;
    const ahmadiPhone = `0912${Math.floor(1000000 + Math.random() * 9000000)}`;

    // ثبت پرونده همکار معرف (رضایی)
    const rezaei = await customersService.create({
      firstName: 'علی',
      lastName: `رضایی_${runTag}`,
      phones: [{ phone: rezaeiPhone, isPrimary: true, label: 'موبایل' }],
    });
    cleanCustomerIds.push(rezaei.id);
    console.log(`✓ Collaborator Rezaei registered: id=${rezaei.id}, phone=${rezaeiPhone}`);

    // ثبت پرونده مشتری نهایی (احمدی)
    const ahmadi = await customersService.create({
      firstName: 'مسعود',
      lastName: `احمدی_${runTag}`,
      phones: [{ phone: ahmadiPhone, isPrimary: true, label: 'موبایل' }],
    });
    cleanCustomerIds.push(ahmadi.id);
    console.log(`✓ Customer Ahmadi registered: id=${ahmadi.id}, phone=${ahmadiPhone}`);

    // پروژه اول: معرفی همکار (رضایی معرف احمدی است)
    const order1 = await woodService.createWoodProductionOrder({
      code: `WOOD-${runTag}-01`,
      projectOrigin: 'COLLABORATOR_REFERRAL',
      customerId: ahmadi.id,
      referrerId: rezaei.id,
      customerName: 'مسعود احمدی',
      customerPhone: ahmadiPhone,
      projectTitle: `پروژه اول احمدی (کابینت آشپزخانه - معرفی رضایی)`,
    });
    cleanOrderIds.push(order1.id);
    if (order1.productId) cleanProductIds.push(order1.productId);
    if (order1.bomId) cleanBomIds.push(order1.bomId);
    console.log(`✓ Project 1 created: code=${order1.code}, customerId=${order1.customerId}, referrerId=${order1.referrerId}`);

    // پروژه دوم: مراجعه مستقیم احمدی
    const order2 = await woodService.createWoodProductionOrder({
      code: `WOOD-${runTag}-02`,
      projectOrigin: 'DIRECT',
      customerId: ahmadi.id,
      customerName: 'مسعود احمدی',
      customerPhone: ahmadiPhone,
      projectTitle: `پروژه دوم احمدی (کمد دیواری اتاق خواب - مراجعه مستقیم)`,
    });
    cleanOrderIds.push(order2.id);
    if (order2.productId) cleanProductIds.push(order2.productId);
    if (order2.bomId) cleanBomIds.push(order2.bomId);
    console.log(`✓ Project 2 created: code=${order2.code}, customerId=${order2.customerId}, referrerId=${order2.referrerId}`);

    // بارگذاری مجدد پرونده احمدی
    const ahmadiDossier = await customersService.findOne(ahmadi.id);
    console.log(`✓ Ahmadi profile reloaded: total own projects=${ahmadiDossier.productionOrders?.length}, total referred=${ahmadiDossier.referredOrders?.length}`);

    // بررسی پرونده احمدی: باید دقیقاً ۲ پروژه خودش داشته باشد و ۰ پروژه معرفی‌کرده
    assert.equal(ahmadiDossier.productionOrders?.length, 2, 'احمدی باید دارای ۲ پروژه باشد');
    assert.equal(ahmadiDossier.referredOrders?.length, 0, 'احمدی نباید پروژه‌ای معرفی کرده باشد');

    const p1InAhmadi = ahmadiDossier.productionOrders.find((p) => p.id === order1.id);
    const p2InAhmadi = ahmadiDossier.productionOrders.find((p) => p.id === order2.id);
    assert.ok(p1InAhmadi, 'پروژه اول در پرونده احمدی موجود باشد');
    assert.ok(p2InAhmadi, 'پروژه دوم در پرونده احمدی موجود باشد');
    assert.equal(p1InAhmadi.referrerId, rezaei.id, 'معرف پروژه اول باید رضایی باشد');
    assert.equal(p1InAhmadi.referrer?.id, rezaei.id, 'شیء معرف در پروژه اول باید رضایی باشد');
    assert.equal(p2InAhmadi.referrerId, null, 'پروژه دوم نباید دارای معرف باشد');

    // بارگذاری مجدد پرونده رضایی
    const rezaeiDossier = await customersService.findOne(rezaei.id);
    console.log(`✓ Rezaei profile reloaded: total own projects=${rezaeiDossier.productionOrders?.length}, total referred=${rezaeiDossier.referredOrders?.length}`);

    // بررسی پرونده رضایی: ۰ پروژه خودش، دقیقاً ۱ پروژه معرفی‌کرده (پروژه اول احمدی)
    assert.equal(rezaeiDossier.productionOrders?.length, 0, 'رضایی نباید پروژه مستقیمی به عنوان کارفرما داشته باشد');
    assert.equal(rezaeiDossier.referredOrders?.length, 1, 'فقط پروژه اول احمدی باید در سوابق معرفی رضایی دیده شود');
    assert.equal(rezaeiDossier.referredOrders[0].id, order1.id, 'پروژه معرفی‌شده باید پروژه اول احمدی باشد');
    assert.equal(rezaeiDossier.referredOrders[0].customer?.id, ahmadi.id, 'مشتری پروژه معرفی‌شده باید احمدی باشد');

    console.log('--> Main Scenario passed with 100% assertion match!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۲: شماره تکراری با دو قالب و نرمال‌سازی
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 2] Testing Phone Formats & Normalization (+98, Persian digits, lookup)...');

    // تبدیل شماره احمدی به ارقام فارسی
    const ahmadiPhoneFa = ahmadiPhone.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    const ahmadiPhoneIntl = `+98${ahmadiPhone.slice(1)}`;

    const lookupFa = await customersService.lookupIdentity(ahmadiPhoneFa);
    assert.ok(lookupFa.exactMatch, 'استعلام با ارقام فارسی باید شخص را پیدا کند');
    assert.equal(lookupFa.exactMatch?.id, ahmadi.id, 'شناسه باید با احمدی مطابقت کند');

    const lookupIntl = await customersService.lookupIdentity(ahmadiPhoneIntl);
    assert.ok(lookupIntl.exactMatch, 'استعلام با فرمت +98 باید شخص را پیدا کند');
    assert.equal(lookupIntl.exactMatch?.id, ahmadi.id, 'شناسه باید با احمدی مطابقت کند');

    const searchRes = await customersService.search(ahmadiPhoneFa);
    const foundInSearch = searchRes.data.some((c) => c.id === ahmadi.id);
    assert.ok(foundInSearch, 'جستجو با ارقام فارسی باید احمدی را در نتایج بیاورد');

    console.log('--> Phone normalization passed for both Persian digits and international format!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۳: دو فرد هم‌نام با شماره‌های متفاوت جدا می‌مانند
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 3] Testing Two Individuals with Same Name Kept Separate...');

    const ahmadi2Phone = `0912${Math.floor(1000000 + Math.random() * 9000000)}`;
    const lookupSim = await customersService.lookupIdentity(ahmadi2Phone, `مسعود احمدی_${runTag}`);
    assert.equal(lookupSim.exactMatch, null, 'شماره جدید نباید تطبیق قطعی داشته باشد');
    assert.ok(lookupSim.similarCustomers.length > 0, 'باید تشابه نام را به عنوان هشدار برگرداند');

    // ایجاد شخص دوم با همان نام ولی شماره جدید
    const ahmadi2 = await customersService.create({
      firstName: 'مسعود',
      lastName: `احمدی_${runTag}`,
      phones: [{ phone: ahmadi2Phone, isPrimary: true, label: 'موبایل' }],
    });
    cleanCustomerIds.push(ahmadi2.id);

    assert.notEqual(ahmadi.id, ahmadi2.id, 'دو پرونده هم‌نام باید شناسه‌های متمایز داشته باشند');
    const cust1InDb = await prisma.customer.findUnique({ where: { id: ahmadi.id } });
    const cust2InDb = await prisma.customer.findUnique({ where: { id: ahmadi2.id } });
    assert.ok(cust1InDb && cust2InDb, 'هر دو پرونده باید مستقل در دیتابیس حضور داشته باشند');

    console.log('--> Two people with identical names successfully kept separate without auto-merge!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۴: تغییر از «معرفی همکار» به «مستقیم» معرف را پاک می‌کند
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 4] Testing Origin Switch (DIRECT with residual referrerId in payload)...');

    const directOrderWithResidualReferrer = await woodService.createWoodProductionOrder({
      code: `WOOD-${runTag}-04`,
      projectOrigin: 'DIRECT',
      customerId: ahmadi.id,
      referrerId: rezaei.id, // residual referrer from earlier UI state
      customerName: 'مسعود احمدی',
      projectTitle: 'سفارش مستقیم با معرف باقیمانده',
    });
    cleanOrderIds.push(directOrderWithResidualReferrer.id);
    if (directOrderWithResidualReferrer.productId) cleanProductIds.push(directOrderWithResidualReferrer.productId);
    if (directOrderWithResidualReferrer.bomId) cleanBomIds.push(directOrderWithResidualReferrer.bomId);

    assert.equal(directOrderWithResidualReferrer.referrerId, null, 'در سفارش مستقیم معرف باید null باشد');
    assert.equal(directOrderWithResidualReferrer.projectOrigin, 'DIRECT');

    // بررسی رکورد ذخیره‌شده در دیتابیس
    const reloadedDirectOrder = await prisma.productionOrder.findUnique({
      where: { id: directOrderWithResidualReferrer.id },
    });
    assert.equal(reloadedDirectOrder?.referrerId, null, 'در دیتابیس نیز referrerId باید خالی باشد');

    console.log('--> Switch from referral to direct correctly cleared referrerId in both response and DB!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۵: اعتبارسنجی API در رد درخواست‌های ناسازگار با پیام فارسی
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 5] Testing Backend API Validations...');

    // الف) سفارش معرفی همکار بدون معرف
    let errNoReferrer: any = null;
    try {
      await woodService.createWoodProductionOrder({
        code: `WOOD-${runTag}-05A`,
        projectOrigin: 'COLLABORATOR_REFERRAL',
        customerId: ahmadi.id,
        referrerId: '',
        projectTitle: 'خطا بدون معرف',
      });
    } catch (e) {
      errNoReferrer = e;
    }
    assert.ok(errNoReferrer instanceof BadRequestException, 'سفارش معرفی بدون معرف باید خطای BadRequest دهد');

    // ب) همکار معرف همان مشتری نهایی باشد
    let errSamePerson: any = null;
    try {
      await woodService.createWoodProductionOrder({
        code: `WOOD-${runTag}-05B`,
        projectOrigin: 'COLLABORATOR_REFERRAL',
        customerId: ahmadi.id,
        referrerId: ahmadi.id, // same person
        projectTitle: 'خطا معرف و مشتری یکسان',
      });
    } catch (e: any) {
      errSamePerson = e;
    }
    assert.ok(errSamePerson instanceof BadRequestException, 'یکسان بودن معرف و مشتری باید خطا دهد');
    assert.ok(
      errSamePerson.message.includes('نمی‌توانند یک شخص باشند'),
      'پیام خطای فارسی باید مناسب باشد',
    );

    // ج) معرف نامعتبر/ناموجود در دیتابیس
    let errNotFoundReferrer: any = null;
    try {
      await woodService.createWoodProductionOrder({
        code: `WOOD-${runTag}-05C`,
        projectOrigin: 'COLLABORATOR_REFERRAL',
        customerId: ahmadi.id,
        referrerId: randomUUID(),
        projectTitle: 'خطا معرف ناموجود',
      });
    } catch (e: any) {
      errNotFoundReferrer = e;
    }
    assert.ok(errNotFoundReferrer instanceof BadRequestException, 'معرف ناموجود باید خطا دهد');

    console.log('--> API validations for referral requirements passed!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۶: سازگاری با سفارش‌های قدیمی و تاریخی (Backward Compatibility)
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 6] Testing Legacy Orders Backward Compatibility...');

    const legacyProduct = await prisma.product.create({
      data: {
        sku: `LEGACY-${runTag}`,
        name: 'محصول قدیمی',
      },
    });
    cleanProductIds.push(legacyProduct.id);

    const legacyBom = await prisma.billOfMaterials.create({
      data: {
        code: `BOM-LEGACY-${runTag}`,
        name: 'BOM قدیمی',
        productId: legacyProduct.id,
      },
    });
    cleanBomIds.push(legacyBom.id);

    const legacyOrder = await prisma.productionOrder.create({
      data: {
        code: `WOOD-${runTag}-LEGACY`,
        customerName: 'کارفرمای تاریخی سال ۱۴۰۳',
        customerPhone: '09120000000',
        customerId: null,
        referrerId: null,
        projectOrigin: null,
        projectTitle: 'سفارش قدیمی قبل از مهاجرت',
        status: 'IN_PROGRESS',
        productId: legacyProduct.id,
        bomId: legacyBom.id,
        targetQuantity: 1,
      },
    });
    cleanOrderIds.push(legacyOrder.id);

    const fetchedLegacy = await woodService.getOrderById(legacyOrder.id);
    assert.equal(fetchedLegacy.customerId, null, 'سفارش قدیمی customerId ندارد');
    assert.equal(fetchedLegacy.referrerId, null, 'سفارش قدیمی referrerId ندارد');
    assert.equal(fetchedLegacy.customerName, 'کارفرمای تاریخی سال ۱۴۰۳');

    const matrixReport = await woodService.getComprehensiveProductionMatrix();
    const legacyInMatrix = matrixReport.find((m) => m.id === legacyOrder.id);
    assert.ok(legacyInMatrix, 'سفارش قدیمی باید در ماتریس جامع تولید بدون خطا نمایش داده شود');
    assert.equal(legacyInMatrix.customer, null);
    assert.equal(legacyInMatrix.referrer, null);

    console.log('--> Legacy orders read cleanly without guessing referrers or breaking!');

    // ═════════════════════════════════════════════════════════════════════════
    // سناریوی ۷: ثبت هم‌زمان یک شماره و مدیریت برخورد یکتایی (PHONE_ALREADY_USED)
    // ═════════════════════════════════════════════════════════════════════════
    console.log('\n[Scenario 7] Testing Concurrent/Duplicate Phone Registration Collision Handling...');

    let phoneCollisionErr: any = null;
    try {
      await customersService.create({
        firstName: 'مسعود ۲',
        lastName: `احمدی تکراری_${runTag}`,
        phones: [{ phone: ahmadiPhone, isPrimary: true, label: 'موبایل' }],
      });
    } catch (e: any) {
      phoneCollisionErr = e;
    }

    assert.ok(phoneCollisionErr, 'ثبت شماره تکراری باید خطا بدهد');
    const errResp = phoneCollisionErr.getResponse();
    assert.equal(errResp.error, 'PHONE_ALREADY_USED', 'خطا باید با کد مشخص PHONE_ALREADY_USED باشد');
    assert.equal(errResp.customerId, ahmadi.id, 'باید شناسه پرونده ایجادشده را برگرداند تا فروشنده بتواند آن را انتخاب کند');
    console.log(`✓ Concurrent duplicate collision successfully handled: returned customerId=${errResp.customerId}, customerName=${errResp.customerName}`);

    console.log('--> Duplicate phone collision handling passed!');

    console.log('\n=======================================================');
    console.log('🎉 ALL 7 ACCEPTANCE SCENARIOS PASSED WITH 100% SUCCESS!');
    console.log('=======================================================\n');
  } finally {
    // پاک‌سازی تمام داده‌های تست در محیط آزمایشی
    console.log('Cleaning up test fixtures...');
    try {
      if (cleanOrderIds.length > 0) {
        await prisma.productionOrder.deleteMany({ where: { id: { in: cleanOrderIds } } });
      }
      if (cleanBomIds.length > 0) {
        await prisma.productionOrder.deleteMany({ where: { bomId: { in: cleanBomIds } } });
        await prisma.bomItem.deleteMany({ where: { bomId: { in: cleanBomIds } } });
        await prisma.billOfMaterials.deleteMany({ where: { id: { in: cleanBomIds } } });
      }
      if (cleanProductIds.length > 0) {
        await prisma.productionOrder.deleteMany({ where: { productId: { in: cleanProductIds } } });
        await prisma.bomItem.deleteMany({ where: { materialId: { in: cleanProductIds } } });
        await prisma.billOfMaterials.deleteMany({ where: { productId: { in: cleanProductIds } } });
        await prisma.product.deleteMany({ where: { id: { in: cleanProductIds } } });
      }
      if (cleanCustomerIds.length > 0) {
        await prisma.productionOrder.deleteMany({
          where: {
            OR: [
              { customerId: { in: cleanCustomerIds } },
              { referrerId: { in: cleanCustomerIds } },
            ],
          },
        });
        await prisma.customerPhone.deleteMany({ where: { customerId: { in: cleanCustomerIds } } });
        await prisma.customer.deleteMany({ where: { id: { in: cleanCustomerIds } } });
      }
      console.log('✓ Cleanup completed.');
    } catch (cleanErr) {
      console.error('Warning during cleanup:', cleanErr);
    }
    await prisma.$disconnect();
  }
}

runOrd01Acceptance()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Acceptance test failed with error:', err);
    process.exit(1);
  });
