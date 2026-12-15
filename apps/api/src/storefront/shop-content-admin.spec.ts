import { ConflictException } from '@nestjs/common';
import { ShopContentKind, ShopContentStatus } from '@prisma/client';
import { ShopContentAdminService } from './shop-content-admin.service';

describe('ShopContentAdminService CMS', () => {
  function makeDeps() {
    const store = new Map<string, any>();
    const prisma: any = {
      shopContent: {
        findMany: jest.fn(async () => [...store.values()]),
        groupBy: jest.fn(async () => []),
        findUnique: jest.fn(async ({ where }: any) => {
          if (where.id) return store.get(where.id) ?? null;
          if (where.slug) {
            return (
              [...store.values()].find((item) => item.slug === where.slug) ??
              null
            );
          }
          return null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const row = {
            id: `cnt-${store.size + 1}`,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          store.set(row.id, row);
          return row;
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const prev = store.get(where.id);
          const next = { ...prev, ...data, updatedAt: new Date() };
          store.set(where.id, next);
          return next;
        }),
        delete: jest.fn(async ({ where }: any) => {
          store.delete(where.id);
          return { ok: true };
        }),
      },
    };
    const images: any = {
      process: jest.fn(async () => ({
        sha256: 'abcdef1234567890',
        mainBuffer: Buffer.from('jpg'),
        thumbBuffer: Buffer.from('thumb'),
      })),
    };

    return { svc: new ShopContentAdminService(prisma, images), store };
  }

  it('normalizes Persian/Latin slugs, creates articles/pages, and prevents duplicate slugs', async () => {
    const { svc } = makeDeps();

    const created = await svc.create({
      kind: ShopContentKind.ARTICLE,
      title: 'راهنمای خرید ورق هایگلاس ۲۰۲۶',
      body: 'متن کامل راهنمای خرید ورق هایگلاس برای کابینت مدرن.',
      status: ShopContentStatus.DRAFT,
    });

    expect(created.slug).toBe('راهنمای-خرید-ورق-هایگلاس-۲۰۲۶');
    expect(created.publishedAt).toBeNull();

    // تغییر به PUBLISHED باید publishedAt را پر کند
    const published = await svc.update(created.id, {
      status: ShopContentStatus.PUBLISHED,
    });
    expect(published.status).toBe(ShopContentStatus.PUBLISHED);
    expect(published.publishedAt).toBeInstanceOf(Date);

    // نامک تکراری باید ConflictException بدهد
    await expect(
      svc.create({
        title: 'مطلب تکراری',
        slug: created.slug,
        body: 'یک متن دیگر با همان نامک قبلی.',
      }),
    ).rejects.toThrow(ConflictException);
  });
});
