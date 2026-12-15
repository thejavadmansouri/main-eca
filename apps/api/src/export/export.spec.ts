import { BadRequestException, ParseUUIDPipe, StreamableFile } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as XLSX from 'xlsx';

import { PrismaService } from '../prisma/prisma.service';
import { ExportController } from './export.controller';
import { ExportService, KARDEX_EXPORT_LIMIT } from './export.service';

describe('ExportService & ExportController (#54)', () => {
  let service: ExportService;
  let controller: ExportController;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      inventory: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
      product: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      inventoryLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ExportController],
      providers: [
        ExportService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get(ExportService);
    controller = module.get(ExportController);
  });

  it('sanitizes forbidden Excel chars and slices sheet name <= 31 chars in kardexXlsx', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findUnique.mockResolvedValueOnce({
      name: 'لنت ترمز جلو:مدل جدید [تست/چپ*راست\\پراید] بسیار طولانی برای اکسل',
      sku: 'SKU-1',
    });

    const buf = await service.kardexXlsx(productId);
    const wb = XLSX.read(buf, { type: 'buffer' });

    expect(wb.SheetNames).toHaveLength(1);
    expect(wb.SheetNames[0].length).toBeLessThanOrEqual(31);
    expect(wb.SheetNames[0]).not.toMatch(/[:\\/?*\[\]]/);
  });

  it('handles unknown valid UUID without crashing on sheet name length', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findUnique.mockResolvedValueOnce(null);

    const buf = await service.kardexXlsx(productId);
    const wb = XLSX.read(buf, { type: 'buffer' });

    expect(wb.SheetNames[0].length).toBeLessThanOrEqual(31);
  });

  it('controller kardex uses ParseUUIDPipe and returns StreamableFile for valid UUID', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findUnique.mockResolvedValueOnce({ name: 'کالا', sku: 'S1' });

    const pipe = new ParseUUIDPipe();
    await expect(
      pipe.transform(undefined as unknown as string, {
        type: 'query',
        data: 'productId',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      pipe.transform('../bad', { type: 'query', data: 'productId' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const res: any = { setHeader: jest.fn() };
    const out = await controller.kardex(productId, res);
    expect(out).toBeInstanceOf(StreamableFile);
  });

  it('inventoryXlsx کالاهای فاقد رکورد موجودی را با موجودی ۰ در خروجی می‌آورد (باگ ۳۱)', async () => {
    prisma.inventory.groupBy.mockResolvedValueOnce([
      { productId: 'p-1', _sum: { quantity: 12 } },
    ]);
    prisma.product.findMany.mockResolvedValueOnce([
      { id: 'p-1', sku: 'S-1', name: 'ورق موجود', unit: 'ورق', minStock: 5, category: null, brand: null },
      { id: 'p-zero', sku: 'S-2', name: 'کالای بدون رکورد موجودی', unit: 'عدد', minStock: 3, category: null, brand: null },
    ]);

    const buf = await service.inventoryXlsx();
    const wb = XLSX.read(buf, { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]]);

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { isActive: true, deletedAt: null },
      }),
    );
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ 'کد کالا': 'S-2', 'موجودی': 0 });
  });

  it('kardexXlsx تا ۵۰٬۰۰۰ ردیف را پشتیبانی کرده و در صورت برش داخل اکسل و هدر هشدار ثبت می‌کند (باگ ۳۱)', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findUnique.mockResolvedValue({ name: 'ام‌دی‌اف', sku: 'MDF-1' });
    const overLimitLogs = Array.from({ length: KARDEX_EXPORT_LIMIT + 1 }, (_, idx) => ({
      createdAt: new Date('2026-06-01T10:00:00Z'),
      action: 'SALE',
      quantity: 1,
      note: `log-${idx}`,
      location: { name: 'A1' },
      user: { fullName: 'کاربر' },
    }));
    prisma.inventoryLog.findMany.mockResolvedValueOnce(overLimitLogs);

    const res: any = { setHeader: jest.fn() };
    const out = await controller.kardex(productId, res);
    expect(out).toBeInstanceOf(StreamableFile);
    expect(prisma.inventoryLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: KARDEX_EXPORT_LIMIT + 1 }),
    );
    expect(res.setHeader).toHaveBeenCalledWith('X-Export-Truncated', 'true');
    expect(res.setHeader).toHaveBeenCalledWith('X-Export-Limit', String(KARDEX_EXPORT_LIMIT));

    const wb = XLSX.read(out.getStream() ? await new Promise<Buffer>((resolve) => {
      const chunks: Buffer[] = [];
      out.getStream().on('data', (c: Buffer) => chunks.push(c));
      out.getStream().on('end', () => resolve(Buffer.concat(chunks)));
    }) : Buffer.alloc(0), { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]]);
    expect(rows[0]['عملیات']).toBe('TRUNCATED');
    expect(rows[0]['توضیح']).toContain('۵۰٬۰۰۰');
  });
});
