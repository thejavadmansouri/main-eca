const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function purgeAndReinitialize() {
  console.log('🧹 شروع پاک‌سازی جامع و ریشه‌ای تمامی داده‌های تستی...');

  // گام ۱: حذف تمام رکوردهای وابسته به سفارشات و کارگاه چوب
  console.log('1️⃣ حذف سفارشات تولید، قطعات، برش، بارکدها و قراردادها...');
  await prisma.projectPostComment.deleteMany({});
  await prisma.projectPost.deleteMany({});
  await prisma.projectPayment.deleteMany({});
  await prisma.projectMilestone.deleteMany({});
  await prisma.projectContract.deleteMany({});
  await prisma.installationOrder.deleteMany({});
  await prisma.stationHandoverLog.deleteMany({});
  await prisma.partBarcodePrintLog.deleteMany({});
  await prisma.productionScanLog.deleteMany({});
  await prisma.productionStageUpdate.deleteMany({});
  await prisma.woodOrderProfile.deleteMany({});
  await prisma.cuttingListItem.deleteMany({});
  await prisma.woodOffcut.deleteMany({});
  await prisma.paintMixingBatch.deleteMany({});
  await prisma.workshopTool.deleteMany({});
  await prisma.inboundReceipt.deleteMany({});
  await prisma.productionMaterialIssue.deleteMany({});
  await prisma.productionOrderOperation.deleteMany({});
  await prisma.qualityCheck.deleteMany({});
  await prisma.productionOrder.deleteMany({});

  // گام ۲: حذف فروش، فاکتورها، پیش‌فاکتورها، مالی و چک‌ها
  console.log('2️⃣ حذف فاکتورهای فروش، دریافت/پرداخت، چک‌ها و اسناد معین...');
  await prisma.paymentReversal.deleteMany({});
  await prisma.paymentAttempt.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.cheque.deleteMany({});
  await prisma.receiptAllocation.deleteMany({});
  await prisma.receiptPayment.deleteMany({});
  await prisma.receipt.deleteMany({});
  await prisma.openAccount.deleteMany({});
  await prisma.customerPayout.deleteMany({});
  await prisma.customerLedger.deleteMany({});
  await prisma.customerWalletTransaction.deleteMany({});
  await prisma.saleReturnLine.deleteMany({});
  await prisma.saleReturn.deleteMany({});
  await prisma.saleCorrectionLine.deleteMany({});
  await prisma.saleCorrection.deleteMany({});
  await prisma.saleInvoice.deleteMany({});
  await prisma.quotationLine.deleteMany({});
  await prisma.quotation.deleteMany({});
  await prisma.blankQuotationLine.deleteMany({});
  await prisma.blankQuotation.deleteMany({});
  await prisma.onlineOrderEvent.deleteMany({});
  await prisma.onlineOrderLine.deleteMany({});
  await prisma.onlineOrder.deleteMany({});
  await prisma.repairItem.deleteMany({});
  await prisma.repairOrder.deleteMany({});
  await prisma.voucherLine.deleteMany({});
  await prisma.voucher.deleteMany({});
  await prisma.treasuryTransaction.deleteMany({});
  await prisma.treasuryAccount.deleteMany({});

  // گام ۳: حذف مشتریان، سرنخ‌های CRM و پیام‌ها
  console.log('3️⃣ حذف مشتریان تستی، لیدها و سوابق تماس...');
  await prisma.crmLeadActivity.deleteMany({});
  await prisma.crmLead.deleteMany({});
  await prisma.customerTicketMessage.deleteMany({});
  await prisma.customerTicket.deleteMany({});
  await prisma.customerAddress.deleteMany({});
  await prisma.customerOtp.deleteMany({});
  await prisma.customerPhone.deleteMany({});
  await prisma.customer.deleteMany({});
  await prisma.siteAddress.deleteMany({});
  await prisma.siteCustomer.deleteMany({});
  await prisma.productReview.deleteMany({});
  await prisma.favorite.deleteMany({});
  await prisma.smsMessage.deleteMany({});

  // گام ۴: حذف تأمین‌کنندگان و خریدها
  console.log('4️⃣ حذف تأمین‌کنندگان و فاکتورهای خرید تستی...');
  await prisma.purchaseInvoice.deleteMany({});
  await prisma.productShortage.deleteMany({});
  await prisma.supplier.deleteMany({});

  // گام ۵: حذف انبارها، موجودی‌ها، لاگ‌ها و موقعیت‌ها
  console.log('5️⃣ حذف کاردکس و تمام انبارهای تستی...');
  await prisma.pickTask.deleteMany({});
  await prisma.workTaskAssignee.deleteMany({});
  await prisma.workTaskItem.deleteMany({});
  await prisma.workTask.deleteMany({});
  await prisma.pendingOperation.deleteMany({});
  await prisma.itemBarcode.deleteMany({});
  await prisma.inventoryItem.deleteMany({});
  await prisma.inventorySessionLocation.deleteMany({});
  await prisma.inventoryCount.deleteMany({});
  await prisma.inventorySession.deleteMany({});
  await prisma.inventoryLog.deleteMany({});
  await prisma.inventory.deleteMany({});

  // حذف موقعیت‌ها با رعایت درخت سلسله‌مراتب
  const locations = await prisma.location.findMany({ select: { id: true, path: true } });
  const byDepth = [...locations].sort(
    (a, b) => (b.path?.split('>').length ?? 0) - (a.path?.split('>').length ?? 0)
  );
  for (const l of byDepth) {
    await prisma.location.delete({ where: { id: l.id } });
  }
  await prisma.locationType.deleteMany({});
  await prisma.warehouse.deleteMany({});

  // گام ۶: حذف پرسنل، کارکنان، رانندگان و کاربران تستی (حفظ فقط کاربر ادمین)
  console.log('6️⃣ حذف پرسنل و کاربران تستی (حفظ مدیر کل سیستم)...');
  await prisma.salaryAdvance.deleteMany({});
  await prisma.employeeLeave.deleteMany({});
  await prisma.payrollSlip.deleteMany({});
  await prisma.payrollPeriod.deleteMany({});
  await prisma.employeeContract.deleteMany({});
  await prisma.employee.deleteMany({});
  await prisma.department.deleteMany({});
  await prisma.driver.deleteMany({});
  await prisma.internalMessage.deleteMany({});
  await prisma.staffNotification.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.printJobItem.deleteMany({});
  await prisma.printJob.deleteMany({});

  // حذف کاربران تستی به جز admin
  const deletedUsers = await prisma.user.deleteMany({
    where: { username: { not: 'admin' } }
  });
  console.log(`✅ ${deletedUsers.count} کاربر تستی با موفقیت حذف شدند.`);

  // گام ۷: بازسازی ساختار تمیز و استاندارد پایه
  console.log('7️⃣ مقداردهی ساختار تمیز، استاندارد و پایه‌ای سامانه...');

  // ۱. ایجاد انبار مرکزی تمیز
  const centralWarehouse = await prisma.warehouse.create({
    data: {
      name: 'انبار مرکزی کاردو',
      code: 'WH-MAIN',
      isActive: true,
    }
  });
  console.log(`✅ انبار مرکزی کاردو ایجاد شد: ${centralWarehouse.name} (${centralWarehouse.code})`);

  // ۲. ایجاد دسته‌بندی‌های پایه مشتریان
  await prisma.customerCategory.deleteMany({});
  await prisma.customerCategory.createMany({
    data: [
      { name: 'مشتریان عادی', color: '#3b82f6', sortOrder: 1, isActive: true },
      { name: 'مشتریان عمده و همکاران', color: '#0284c7', sortOrder: 2, isActive: true },
      { name: 'معماران و سازندگان VIP', color: '#8b5cf6', sortOrder: 3, isActive: true },
    ]
  });
  console.log('✅ ۳ دسته‌بندی استاندارد مشتریان (عادی، عمده، معماران VIP) ایجاد شدند.');

  // ۳. اطمینان از صحت اکانت ادمین
  const adminUser = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (adminUser) {
    await prisma.user.update({
      where: { id: adminUser.id },
      data: {
        fullName: 'مدیر کل سیستم',
        role: 'ADMIN',
        canManageSite: true,
        isActive: true,
      }
    });
    console.log(`✅ حساب مدیر اصلی فعال و تایید شد: admin (شناسه: ${adminUser.id})`);
  }

  console.log('\n--- آمار نهایی پس از پاک‌سازی ---');
  const afterCounts = {
    customers: await prisma.customer.count(),
    productionOrders: await prisma.productionOrder.count(),
    saleInvoices: await prisma.saleInvoice.count(),
    suppliers: await prisma.supplier.count(),
    warehouses: await prisma.warehouse.count(),
    inventory: await prisma.inventory.count(),
    users: await prisma.user.count(),
  };
  console.table(afterCounts);
  console.log('🎉 تمام داده‌های تستی با موفقیت پاک‌سازی شدند و سامانه به صورت کاملاً تمیز و بی‌نقص آماده است!');
}

purgeAndReinitialize()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
