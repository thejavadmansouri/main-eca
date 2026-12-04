/* eslint-disable no-console */
/**
 * Backfill سند افتتاحیهٔ حساب‌های خزانه.
 *
 * برای هر حساب که مانده دارد ولی سند افتتاحیه ندارد، اختلاف «ماندهٔ حساب» با
 * «جمع خطوط سندِ متصل به همان حساب» به‌عنوان ماندهٔ افتتاحیه ثبت می‌شود. اجرای
 * دوباره سند تکراری نمی‌سازد.
 *
 *   node scripts/backfill-treasury-opening.cjs
 */
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const ledgerAccountOf = (type) => (type === 'BANK' ? 'BANK' : 'CASH');

async function main() {
  const accounts = await prisma.treasuryAccount.findMany();
  let created = 0;
  let skipped = 0;

  for (const account of accounts) {
    const existing = await prisma.voucher.findFirst({
      where: { sourceType: 'TREASURY_OPENING', sourceId: account.id },
      select: { id: true },
    });
    if (existing) {
      skipped += 1;
      continue;
    }

    const lines = await prisma.voucherLine.findMany({
      where: { treasuryAccountId: account.id },
      select: { amount: true },
    });
    const net = lines.reduce((s, l) => s + l.amount, 0);
    const opening = Math.round(account.balance - net);
    if (opening === 0) {
      skipped += 1;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      const voucher = await tx.voucher.create({
        data: {
          sourceType: 'TREASURY_OPENING',
          sourceId: account.id,
          idempotencyKey: `treasury-opening:${account.id}`,
          note: `موجودی افتتاحیهٔ ${account.name} (backfill)`,
        },
        select: { id: true },
      });
      await tx.voucherLine.createMany({
        data: [
          {
            voucherId: voucher.id,
            account: ledgerAccountOf(account.type),
            amount: opening,
            treasuryAccountId: account.id,
            note: 'موجودی افتتاحیه',
          },
          {
            voucherId: voucher.id,
            account: 'OPENING_BALANCE',
            amount: -opening,
            note: 'طرفِ سند افتتاحیه',
          },
        ],
      });
    });

    created += 1;
    console.log(`✓ ${account.name} — ${opening}`);
  }

  console.log(`\ncreated=${created} skipped=${skipped} total=${accounts.length}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
