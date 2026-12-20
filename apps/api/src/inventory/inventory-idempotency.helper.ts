import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';

export const INVENTORY_IDEMPOTENCY_ENTITY = 'InventoryOperationIdempotency';
export const INVENTORY_IDEMPOTENCY_ACTION = 'INVENTORY_OP_IDEMPOTENCY';
const MAX_IDEMPOTENCY_KEY_LENGTH = 200;

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => a.localeCompare(b));
    const out: Record<string, unknown> = {};
    for (const [k, v] of entries) {
      out[k] = canonicalize(v);
    }
    return out;
  }
  return value;
}

export function resolveIdempotencyKey(
  bodyKey?: unknown,
  headerKey?: unknown,
): string | null {
  const hasBody = bodyKey !== undefined && bodyKey !== null;
  const hasHeader = headerKey !== undefined && headerKey !== null;

  if (hasBody && typeof bodyKey !== 'string') {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'کلید یکتای عملیات باید رشته معتبر باشد',
    });
  }
  if (hasHeader && typeof headerKey !== 'string') {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'کلید یکتای هدر عملیات باید رشته معتبر باشد',
    });
  }

  const trimmedBody = hasBody ? (bodyKey as string).trim() : '';
  const trimmedHeader = hasHeader ? (headerKey as string).trim() : '';

  if (hasBody && trimmedBody === '') {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'کلید یکتای عملیات نمی‌تواند خالی باشد',
    });
  }
  if (hasHeader && trimmedHeader === '') {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'کلید یکتای هدر عملیات نمی‌تواند خالی باشد',
    });
  }

  if (trimmedBody && trimmedHeader && trimmedBody !== trimmedHeader) {
    throw new BadRequestException({
      error: 'IDEMPOTENCY_KEY_MISMATCH',
      message: 'کلید یکتای هدر و بدنه درخواست با هم مطابقت ندارند',
    });
  }

  const resolved = trimmedBody || trimmedHeader || null;
  if (resolved && resolved.length > MAX_IDEMPOTENCY_KEY_LENGTH) {
    throw new BadRequestException({
      error: 'INVALID_IDEMPOTENCY_KEY',
      message: 'طول کلید یکتای عملیات بیش از حد مجاز است',
    });
  }
  return resolved;
}

export function computeIdempotencyPayloadHash(
  operation: string,
  payload: Record<string, unknown>,
): string {
  const canonical = canonicalize({ operation, payload });
  return createHash('sha256')
    .update(JSON.stringify(canonical))
    .digest('hex');
}

export async function executeWithInventoryIdempotency<T>(
  prisma: PrismaService,
  opts: {
    idempotencyKey: string;
    operation: string;
    payloadHash: string;
    userId?: string | null;
  },
  work: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<{ result: T; replayed: boolean }> {
  return prisma.$transaction(async (tx) => {
    if ('$executeRaw' in tx && typeof tx.$executeRaw === 'function') {
      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(
          hashtext(${INVENTORY_IDEMPOTENCY_ENTITY}),
          hashtext(${opts.idempotencyKey})
        )
      `;
    }

    const existing = await tx.auditLog.findFirst({
      where: {
        entity: INVENTORY_IDEMPOTENCY_ENTITY,
        action: INVENTORY_IDEMPOTENCY_ACTION,
        entityId: opts.idempotencyKey,
      },
      select: { id: true, newData: true },
    });

    if (existing) {
      const stored = (existing.newData ?? {}) as {
        payloadHash?: string;
        result?: T;
      };
      if (stored.payloadHash !== opts.payloadHash) {
        throw new ConflictException({
          error: 'IDEMPOTENCY_KEY_CONFLICT',
          idempotencyKey: opts.idempotencyKey,
          message:
            'این کلید یکتا قبلاً برای درخواست دیگری با مقادیر متفاوت استفاده شده است',
        });
      }
      return {
        result: stored.result as T,
        replayed: true,
      };
    }

    const result = await work(tx);

    await tx.auditLog.create({
      data: {
        userId: opts.userId ?? null,
        action: INVENTORY_IDEMPOTENCY_ACTION,
        entity: INVENTORY_IDEMPOTENCY_ENTITY,
        entityId: opts.idempotencyKey,
        newData: {
          operation: opts.operation,
          payloadHash: opts.payloadHash,
          result: JSON.parse(JSON.stringify(result)),
        } as Prisma.InputJsonValue,
      },
    });

    return {
      result,
      replayed: false,
    };
  });
}
