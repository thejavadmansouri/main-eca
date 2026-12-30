import { BadRequestException } from '@nestjs/common';
import {
  IsInt,
  IsString,
  Min,
  Max,
  MaxLength,
  IsIn,
  IsDateString,
} from 'class-validator';
import type { Prisma, FixedAccount } from '@prisma/client';

export class RegisterAssetDto {
  @IsString() @MaxLength(140) name!: string;
  @IsIn(['EQUIPMENT', 'HAND_TOOL', 'POWER_TOOL', 'OFFICE', 'IT', 'VEHICLE'])
  category!: string;
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER) cost!: number;
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) residual!: number;
  @IsInt() @Min(1) @Max(1200) usefulMonths!: number;
  @IsDateString({ strict: true }) startedAt!: string;
}

export class AssetActionDto {
  @IsIn(['DEPRECIATE', 'SCRAP']) action!: string;
  @IsInt() @Min(0) @Max(1200) postedMonths!: number;
}

type Line = { account: FixedAccount; amount: number };

async function record(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  event: string,
  note: string,
  lines: Line[],
) {
  if (lines.reduce((sum, l) => sum + l.amount, 0) !== 0)
    throw new BadRequestException('سند تراز نیست.');
  await tx.voucher.create({
    data: {
      sourceId: id,
      sourceType: 'MANUAL',
      userId,
      note,
      idempotencyKey: 'fixed-asset:' + id + ':' + event,
      lines: { create: lines.filter((l) => l.amount !== 0) },
    },
  });
}

export async function registerAsset(
  tx: Prisma.TransactionClient,
  userId: string,
  dto: RegisterAssetDto,
) {
  const startedAt = new Date(dto.startedAt);
  if (
    !dto.name.trim() ||
    dto.cost - dto.residual < dto.usefulMonths ||
    startedAt > new Date()
  ) {
    throw new BadRequestException(
      'نام، تاریخ شروع و حداقل یک ریال استهلاک ماهانه الزامی است.',
    );
  }
  const asset = await tx.fixedAsset.create({
    data: { ...dto, name: dto.name.trim(), startedAt },
  });
  await record(
    tx,
    userId,
    asset.id,
    'opening',
    'افتتاحیه اموال ' + asset.number,
    [
      { account: 'FIXED_ASSETS', amount: asset.cost },
      { account: 'OPENING_BALANCE', amount: -asset.cost },
    ],
  );
  return asset;
}

export function accrued(
  cost: number,
  residual: number,
  months: number,
  life: number,
) {
  return Number(
    (BigInt(cost - residual) * BigInt(months) + BigInt(Math.floor(life / 2))) /
      BigInt(life),
  );
}

export async function postAsset(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
  dto: AssetActionDto,
) {
  await tx.$queryRaw`SELECT "id" FROM "FixedAsset" WHERE "id" = ${id} FOR UPDATE`;
  const a = await tx.fixedAsset.findUnique({ where: { id } });
  if (!a || a.disposedAt || a.postedMonths !== dto.postedMonths)
    throw new BadRequestException('وضعیت دارایی تغییر کرده است.');
  const now = new Date();
  if (dto.action === 'SCRAP') {
    await record(tx, userId, id, 'scrap', 'اسقاط اموال ' + a.number, [
      { account: 'FIXED_ASSETS', amount: -a.cost },
      { account: 'ACCUMULATED_DEPRECIATION', amount: a.accumulated },
      { account: 'OPERATING_EXPENSE', amount: a.cost - a.accumulated },
    ]);
    return tx.fixedAsset.update({ where: { id }, data: { disposedAt: now } });
  }
  const months = a.postedMonths + 1;
  const start = a.startedAt;
  const due = new Date(
    Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + months, 1),
  );
  const lastDay = new Date(
    Date.UTC(due.getUTCFullYear(), due.getUTCMonth() + 1, 0),
  ).getUTCDate();
  due.setUTCDate(Math.min(lastDay, start.getUTCDate()));
  if (months > a.usefulMonths || due > now)
    throw new BadRequestException('قسط استهلاک سررسید نشده است.');
  const accumulated = accrued(a.cost, a.residual, months, a.usefulMonths);
  const amount = accumulated - a.accumulated;
  await record(
    tx,
    userId,
    id,
    'month-' + months,
    'استهلاک اموال ' + a.number + ' ماه ' + months,
    [
      { account: 'OPERATING_EXPENSE', amount },
      { account: 'ACCUMULATED_DEPRECIATION', amount: -amount },
    ],
  );
  return tx.fixedAsset.update({
    where: { id },
    data: { postedMonths: months, accumulated },
  });
}
