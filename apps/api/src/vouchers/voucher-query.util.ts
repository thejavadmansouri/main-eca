import { BadRequestException } from '@nestjs/common';
import { VoucherSourceType } from '@prisma/client';

import { startOfTehranDay } from '../common/tehran-day';

const DAY_MS = 24 * 60 * 60 * 1000;
const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})?$/;

const VALID_SOURCE_TYPES = new Set<string>(Object.values(VoucherSourceType));

export function endOfTehranDay(at: Date = new Date()): Date {
  return new Date(startOfTehranDay(at).getTime() + DAY_MS - 1);
}

function assertValidCalendarParts(y: number, m: number, d: number): void {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) {
    throw new BadRequestException('تاریخ نامعتبر است.');
  }
  const check = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new BadRequestException('تاریخ نامعتبر است.');
  }
}

export function parseVoucherDateParam(
  raw: string | undefined,
  bound: 'from' | 'to',
): Date | null {
  if (raw === undefined || raw === '') return null;
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new BadRequestException('تاریخ نامعتبر است.');
  }

  const dateOnly = DATE_ONLY_RE.exec(trimmed);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    assertValidCalendarParts(y, m, d);
    const noonUtc = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    return bound === 'from' ? startOfTehranDay(noonUtc) : endOfTehranDay(noonUtc);
  }

  const iso = ISO_DATETIME_RE.exec(trimmed);
  if (!iso) {
    throw new BadRequestException('قالب تاریخ معتبر نیست.');
  }
  const y = Number(iso[1]);
  const m = Number(iso[2]);
  const d = Number(iso[3]);
  const hh = Number(iso[4]);
  const mm = Number(iso[5]);
  const ss = iso[6] ? Number(iso[6]) : 0;
  assertValidCalendarParts(y, m, d);
  if (hh > 23 || mm > 59 || ss > 59) {
    throw new BadRequestException('ساعت تاریخ معتبر نیست.');
  }

  const normalized = iso[8] ? trimmed : `${trimmed}+03:30`;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('تاریخ نامعتبر است.');
  }
  return parsed;
}

export function parseVoucherDateRange(
  from?: string,
  to?: string,
): { fromDate: Date | null; toDate: Date | null } {
  const fromDate = parseVoucherDateParam(from, 'from');
  const toDate = parseVoucherDateParam(to, 'to');
  if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
    throw new BadRequestException(
      'بازهٔ تاریخ نامعتبر است: تاریخ شروع نمی‌تواند از تاریخ پایان بزرگ‌تر باشد.',
    );
  }
  return { fromDate, toDate };
}

export function parseVoucherSourceType(
  raw?: string,
): VoucherSourceType | undefined {
  if (raw === undefined || raw === '') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || !VALID_SOURCE_TYPES.has(trimmed)) {
    throw new BadRequestException('نوع سند مالی معتبر نیست.');
  }
  return trimmed as VoucherSourceType;
}

export function parsePaginationParams(
  page?: number | string,
  limit?: number | string,
): { page: number; limit: number; skip: number } | null {
  const hasPage = page !== undefined && page !== '';
  const hasLimit = limit !== undefined && limit !== '';
  if (!hasPage && !hasLimit) return null;

  const p = hasPage ? Number(page) : 1;
  const l = hasLimit ? Number(limit) : 50;
  if (!Number.isInteger(p) || p < 1) {
    throw new BadRequestException('شمارهٔ صفحه باید عدد صحیح مثبت باشد.');
  }
  if (!Number.isInteger(l) || l < 1 || l > 500) {
    throw new BadRequestException('اندازهٔ صفحه باید عدد صحیح بین ۱ تا ۵۰۰ باشد.');
  }
  return { page: p, limit: l, skip: (p - 1) * l };
}
