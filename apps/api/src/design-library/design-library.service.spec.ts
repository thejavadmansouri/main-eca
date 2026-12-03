import { NotFoundException } from '@nestjs/common';
import { DesignLibraryService } from './design-library.service';

function serviceWith(prisma: any) {
  return new DesignLibraryService(prisma);
}

describe('DesignLibraryService', () => {
  it('الگوی کارگاه را با baseCode و نسخه ذخیره/به‌روزرسانی می‌کند', async () => {
    const upsert = jest.fn().mockImplementation(({ create }) => Promise.resolve({ id: 't1', ...create }));
    const service = serviceWith({ designTemplate: { upsert } });

    const saved = await service.save(
      {
        code: 'WS-001',
        baseCode: 'KD-DOOR-SHAKER',
        nameFa: 'شیکر کارگاه',
        family: 'DOOR',
        style: 'SHAKER',
        version: '1.0.0',
        params: { width: 900, grooveCount: 3 },
        defaults: { width: 900, grooveCount: 3 },
        spec: { templateCode: 'KD-DOOR-SHAKER' },
        license: 'الگوی کارگاه',
      },
      { userId: 'u1', fullName: 'مدیر کارگاه' },
    );

    expect(upsert).toHaveBeenCalledTimes(1);
    const args = upsert.mock.calls[0][0];
    expect(args.where).toEqual({ code: 'WS-001' });
    expect(args.create.baseCode).toBe('KD-DOOR-SHAKER');
    expect(args.create.createdByName).toBe('مدیر کارگاه');
    expect(args.update.isActive).toBe(true);
    expect(saved.nameFa).toBe('شیکر کارگاه');
  });

  it('فهرست را با فیلتر خانواده و جست‌وجو می‌خواند', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const service = serviceWith({ designTemplate: { findMany } });
    await service.list({ family: 'CABINET', q: 'شیکر' });
    const args = findMany.mock.calls[0][0];
    expect(args.where.isActive).toBe(true);
    expect(args.where.family).toBe('CABINET');
    expect(args.where.OR).toHaveLength(2);
  });

  it('الگوی غیرفعال را پیدا نمی‌کند', async () => {
    const service = serviceWith({
      designTemplate: {
        findUnique: jest.fn().mockResolvedValue({ id: 'x', code: 'OLD', isActive: false }),
      },
    });
    await expect(service.getByCode('OLD')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('آرشیو، الگو را غیرفعال می‌کند و حذف فیزیکی نمی‌کند', async () => {
    const update = jest.fn().mockResolvedValue({ id: 'x', isActive: false });
    const service = serviceWith({
      designTemplate: {
        findUnique: jest.fn().mockResolvedValue({ id: 'x', isActive: true }),
        update,
      },
    });
    await service.archive('x');
    expect(update).toHaveBeenCalledWith({ where: { id: 'x' }, data: { isActive: false } });
  });
});
