const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function wipeAll() {
  console.log('══════════════════════════════════════════════════════════════════');
  console.log('🧹 آغاز پاک‌سازی کامل تمام داده‌های پایه و تستی سامانه کاردو');
  console.log('══════════════════════════════════════════════════════════════════\n');

  // ۱. سفارشات کارگاه چوب، قطعات، ایستگاه‌ها و فرمول‌های ساخت
  console.log('۱. پاک‌سازی کارگاه چوب، سفارشات، قطعات، ضایعات و ایستگاه‌ها...');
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
  await prisma.workshopSheetReceipt.deleteMany({});
  await prisma.productionMaterialIssue.deleteMany({});
  await prisma.productionOrderOperation.deleteMany({});
  await prisma.qualityCheck.deleteMany({});
  await prisma.productionOrder.deleteMany({});
  await prisma.bomOperation.deleteMany({});
  await prisma.bomItem.deleteMany({});
  await prisma.billOfMaterials.deleteMany({});
  await prisma.workstation.deleteMany({});
  console.log('   ✓ کارگاه چوب کاملاً تخلیه شد.');

  // ۲. خط فروش CRM، باشگاه مشتریان و تیکت‌ها
  console.log('۲. پاک‌سازی سرنخ‌های CRM، فعالیت‌ها و باشگاه مشتریان...');
  await prisma.crmLeadActivity.deleteMany({});
  await prisma.crmLead.deleteMany({});
  await prisma.customerTicketMessage.deleteMany({});
  await prisma.customerTicket.deleteMany({});
  await prisma.customerWalletTransaction.deleteMany({});
  await prisma.customerLoyaltyTier.deleteMany({});
  await prisma.customerClubSettings.deleteMany({});
  console.log('   ✓ ماژول CRM و باشگاه مشتریان کاملاً تخلیه شد.');

  // ۳. فروش، فاکتورها، چک‌ها، اسناد مالی و خزانه‌داری
  console.log('۳. پاک‌سازی فاکتورهای فروش، دریافت/پرداخت، چک‌ها و خزانه‌داری...');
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
  await prisma.saleReturnLine.deleteMany({});
  await prisma.saleReturn.deleteMany({});
  await prisma.saleCorrectionLine.deleteMany({});
  await prisma.saleCorrection.deleteMany({});
  await prisma.saleInvoice.deleteMany({});
  await prisma.quotationLine.deleteMany({});
  await prisma.quotation.deleteMany({});
  await prisma.blankQuotationLine.deleteMany({});
  await prisma.blankQuotation.deleteMany({});
  await prisma.treasuryTransaction.deleteMany({});
  await prisma.treasuryAccount.deleteMany({});
  await prisma.voucherLine.deleteMany({});
  await prisma.voucher.deleteMany({});
  await prisma.repairItem.deleteMany({});
  await prisma.repairOrder.deleteMany({});
  console.log('   ✓ بخش‌های مالی، فاکتورها، چک‌ها و حساب‌ها کاملاً تخلیه شدند.');

  // ۴. سفارشات آنلاین، فروشگاه و اطلاعات مشتریان
  console.log('۴. پاک‌سازی اطلاعات مشتریان، اشخاص و کاربران سایت...');
  await prisma.onlineOrderEvent.deleteMany({});
  await prisma.onlineOrderLine.deleteMany({});
  await prisma.onlineOrder.deleteMany({});
  await prisma.productReview.deleteMany({});
  await prisma.favorite.deleteMany({});
  await prisma.stockNotify.deleteMany({});
  await prisma.coupon.deleteMany({});
  await prisma.banner.deleteMany({});
  await prisma.siteAddress.deleteMany({});
  await prisma.siteCustomer.deleteMany({});
  await prisma.customerOtp.deleteMany({});
  await prisma.customerAddress.deleteMany({});
  await prisma.customerPhone.deleteMany({});
  await prisma.customer.deleteMany({});
  await prisma.customerCategory.deleteMany({});
  console.log('   ✓ پرونده کلیه اشخاص و مشتریان پاک‌سازی شد.');

  // ۵. تدارکات، کسری‌ها و خریدهای تأمین‌کنندگان
  console.log('۵. پاک‌سازی کسری‌ها، فاکتورهای خرید و تأمین‌کنندگان...');
  await prisma.productShortage.deleteMany({});
  await prisma.purchaseInvoice.deleteMany({});
  await prisma.supplier.deleteMany({});
  console.log('   ✓ بخش تدارکات و تأمین‌کنندگان تخلیه شد.');

  // ۶. انبار، کاردکس، کاتالوگ کالا و دسته‌بندی‌ها
  console.log('۶. پاک‌سازی کاتالوگ کالاها، دسته‌ها، برندها و کاردکس انبار...');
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
  await prisma.productCreationRequest.deleteMany({});
  await prisma.productImageCandidate.deleteMany({});
  await prisma.imageSearchJob.deleteMany({});
  await prisma.imagePublishLog.deleteMany({});
  await prisma.productPrice.deleteMany({});
  await prisma.productBarcode.deleteMany({});
  await prisma.productVehicle.deleteMany({});
  await prisma.asset.deleteMany({});
  await prisma.partCatalog.deleteMany({});
  await prisma.product.deleteMany({});
  await prisma.category.deleteMany({});
  await prisma.brand.deleteMany({});
  await prisma.vehicleModel.deleteMany({});
  await prisma.driver.deleteMany({});
  console.log('   ✓ کاتالوگ کالاها، برندها و موجودی انبار کاملاً پاک شد.');

  // ۷. منابع انسانی (HR)، حقوق، دستمزد و پرسنل
  console.log('۷. پاک‌سازی پرسنل، پرونده‌های اداری، احکام و فیش‌های حقوقی...');
  await prisma.salaryAdvance.deleteMany({});
  await prisma.employeeLeave.deleteMany({});
  await prisma.payrollSlip.deleteMany({});
  await prisma.payrollPeriod.deleteMany({});
  await prisma.employeeContract.deleteMany({});
  await prisma.employee.deleteMany({});
  await prisma.department.deleteMany({});
  console.log('   ✓ ماژول منابع انسانی تخلیه شد.');

  // ۸. لاگ‌ها، پیام‌ها و ارتباطات داخلی
  console.log('۸. پاک‌سازی پیام‌های داخلی، اعلان‌ها و لاگ‌های وب‌هوک...');
  await prisma.internalMessage.deleteMany({});
  await prisma.staffNotification.deleteMany({});
  await prisma.auditLog.deleteMany({});
  await prisma.printJobItem.deleteMany({});
  await prisma.printJob.deleteMany({});
  await prisma.voiceRecord.deleteMany({});
  await prisma.voiceSession.deleteMany({});
  await prisma.importRow.deleteMany({});
  await prisma.importJob.deleteMany({});
  await prisma.webhookLog.deleteMany({});
  await prisma.backupRun.deleteMany({});
  await prisma.smsMessage.deleteMany({});
  console.log('   ✓ لاگ‌ها و پیام‌ها پاک‌سازی شدند.');

  // ۹. کاربران تستی (حفظ انحصاری کاربر مدیر کل)
  console.log('۹. پاک‌سازی کاربران تستی...');
  const deletedUsers = await prisma.user.deleteMany({
    where: { username: { not: 'admin' } }
  });
  console.log(`   ✓ ${deletedUsers.count} کاربر تستی حذف شدند (فقط کاربر admin حفظ گردید).`);

  const admin = await prisma.user.findUnique({ where: { username: 'admin' } });
  if (admin) {
    await prisma.user.update({
      where: { id: admin.id },
      data: {
        fullName: 'مدیر کل سیستم',
        role: 'ADMIN',
        isActive: true,
      }
    });
    console.log(`   ✓ وضعیت اکانت مدیر کل (admin) تایید و حفظ شد.`);
  }

  // بررسی جداول پر پس از پاک‌سازی
  console.log('\n══════════════════════════════════════════════════════════════════');
  console.log('📊 بررسی وضعیت نهایی پایگاه داده پس از تخلیه کامل:');
  console.log('══════════════════════════════════════════════════════════════════');

  const schema = require('fs').readFileSync('apps/api/prisma/schema.prisma', 'utf8');
  const models = [...schema.matchAll(/model\s+(\w+)\s+\{/g)].map(m => m[1]);

  const remaining = [];
  for (const m of models) {
    const prop = m.charAt(0).toLowerCase() + m.slice(1);
    if (prisma[prop] && typeof prisma[prop].count === 'function') {
      try {
        const count = await prisma[prop].count();
        if (count > 0) {
          remaining.push({ model: m, count });
        }
      } catch (err) {}
    }
  }

  console.table(remaining);
  console.log('\n🎉 کلیه داده‌های پایه و تستی با موفقیت حذف شدند و سیستم کاملاً خالی شد.');
}

wipeAll()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
