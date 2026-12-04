/* eslint-disable no-console */
/**
 * Backfill سند درآمد قرارداد پروژه برای قراردادهای تاریخی.
 *
 * قراردادهایی که قبل از افزودن سند `PROJECT_CONTRACT` ساخته شده‌اند، در دفتر
 * مشتری بدهی دارند ولی سند دفتر روزنامه ندارند. این اسکریپت برای هر قرارداد
 * بدون سند، یک سند «مشتری بدهکار / فروش بستانکار» به اندازهٔ بدهیِ ثبت‌شده
 * می‌سازد و `ledgerVersion` را ۱ می‌کند. اجرای دوباره سند تکراری نمی‌سازد.
 *
 *   node scripts/backfill-project-contract-vouchers.cjs
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const contracts = await prisma.projectContract.findMany({
    include: {
      productionOrder: {
        select: {
          code: true,
          customerId: true,
          referrerId: true,
          projectOrigin: true,
        },
      },
    },
  });

  let created = 0;
  let skipped = 0;

  for (const contract of contracts) {
    const order = contract.productionOrder;
    const debtorId =
      order?.projectOrigin === 'COLLABORATOR_REFERRAL' && order.referrerId
        ? order.referrerId
        : order?.customerId;

    const existingVoucher = await prisma.voucher.findFirst({
      where: { sourceType: 'PROJECT_CONTRACT', sourceId: contract.id },
      select: { id: true },
    });
    if (existingVoucher) {
      skipped += 1;
      continue;
    }
    if (!debtorId || !order?.code) {
      skipped += 1;
      continue;
    }

    const ledger = await prisma.customerLedger.findFirst({
      where: {
        customerId: debtorId,
        type: 'INVOICE',
        note: { contains: order.code },
      },
      select: { id: true, amount: true },
    });

    const payable = Math.max(
      0,
      Math.round(contract.totalAmount - contract.discount + contract.tax),
    );
    const amount = Math.round(ledger?.amount ?? payable);
    if (amount <= 0) {
      skipped += 1;
      continue;
    }

    try {
      await prisma.$transaction(async (tx) => {
        const voucher = await tx.voucher.create({
          data: {
            sourceType: 'PROJECT_CONTRACT',
            sourceId: contract.id,
            idempotencyKey: `project-contract:${contract.id}:v1`,
            note: `سند قرارداد پروژه ${contract.contractNumber} (backfill)`,
          },
          select: { id: true },
        });
        await tx.voucherLine.createMany({
          data: [
            {
              voucherId: voucher.id,
              account: 'CUSTOMERS',
              amount,
              customerId: debtorId,
              note: `بدهی قرارداد ${contract.contractNumber}`,
            },
            {
              voucherId: voucher.id,
              account: 'SALES',
              amount: -amount,
              note: `درآمد قرارداد ${contract.contractNumber}`,
            },
          ],
        });
        await tx.projectContract.update({
          where: { id: contract.id },
          data: { ledgerVersion: 1 },
        });
      });
      created += 1;
      console.log(`✓ ${contract.contractNumber} — ${amount}`);
    } catch (e) {
      console.error(`✗ ${contract.contractNumber}:`, e.message);
    }
  }

  console.log(`\ncreated=${created} skipped=${skipped} total=${contracts.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
