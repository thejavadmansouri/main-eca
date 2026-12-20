import {
  BadRequestException,
  NotFoundException,
  ParseUUIDPipe,
  StreamableFile,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as XLSX from 'xlsx';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from '../inventory/inventory.service';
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
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: 0 } }),
      },
      product: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      asset: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      inventoryLog: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 0n }])
        .mockResolvedValueOnce([
          { totalIn: 0n, totalOut: 0n, saleCount: 0n, saleValue: 0n },
        ]),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ExportController],
      providers: [
        ExportService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: InventoryService,
          useFactory: (p: PrismaService) =>
            new InventoryService(p, undefined as any, undefined as any),
          inject: [PrismaService],
        },
      ],
    }).compile();

    service = module.get(ExportService);
    controller = module.get(ExportController);
  });

  it('sanitizes forbidden Excel chars and slices sheet name <= 31 chars in kardexXlsx', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findFirst.mockResolvedValueOnce({
      id: productId,
      name: 'لنت ترمز جلو:مدل جدید [تست/چپ*راست\\پراید] بسیار طولانی برای اکسل',
      sku: 'SKU-1',
      unit: 'عدد',
    });

    const buf = await service.kardexXlsx(productId);
    const wb = XLSX.read(buf, { type: 'buffer' });

    expect(wb.SheetNames).toHaveLength(1);
    expect(wb.SheetNames[0].length).toBeLessThanOrEqual(31);
    expect(wb.SheetNames[0]).not.toMatch(/[:\\/?*\[\]]/);
  });

  it('rejects unknown valid UUID with NotFoundException', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findFirst.mockResolvedValueOnce(null);

    await expect(service.kardexXlsx(productId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('controller kardex uses ParseUUIDPipe and returns StreamableFile for valid UUID', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findFirst.mockResolvedValueOnce({
      id: productId,
      name: 'کالا',
      sku: 'S1',
      unit: 'عدد',
    });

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
    const out = await controller.kardex(
      productId,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      res,
    );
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
    prisma.product.findFirst.mockResolvedValueOnce({
      id: productId,
      name: 'ام‌دی‌اف',
      sku: 'MDF-1',
      unit: 'ورق',
    });
    const rows50k = Array.from({ length: KARDEX_EXPORT_LIMIT }, (_, idx) => ({
      id: `log-${idx}`,
      createdAt: new Date('2026-06-01T10:00:00Z'),
      action: 'SALE',
      note: `log-${idx}`,
      unitPrice: 100000,
      locationName: 'A1',
      saleNumber: idx + 1,
      purchaseNumber: null,
      returnNumber: null,
      docId: `doc-${idx}`,
      signed: -1,
      balance: BigInt(KARDEX_EXPORT_LIMIT - idx),
    }));
    prisma.$queryRaw = jest
      .fn()
      .mockResolvedValueOnce(rows50k)
      .mockResolvedValueOnce([{ count: BigInt(KARDEX_EXPORT_LIMIT + 1) }])
      .mockResolvedValueOnce([
        { totalIn: 0n, totalOut: BigInt(KARDEX_EXPORT_LIMIT + 1), saleCount: BigInt(KARDEX_EXPORT_LIMIT + 1), saleValue: 0n },
      ]);

    const res: any = { setHeader: jest.fn() };
    const out = await controller.kardex(
      productId,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      res,
    );
    expect(out).toBeInstanceOf(StreamableFile);
    expect(res.setHeader).toHaveBeenCalledWith('X-Export-Truncated', 'true');
    expect(res.setHeader).toHaveBeenCalledWith('X-Export-Limit', String(KARDEX_EXPORT_LIMIT));

    const wb = XLSX.read(out.getStream() ? await new Promise<Buffer>((resolve) => {
      const chunks: Buffer[] = [];
      out.getStream().on('data', (c: Buffer) => chunks.push(c));
      out.getStream().on('end', () => resolve(Buffer.concat(chunks)));
    }) : Buffer.alloc(0), { type: 'buffer' });
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[wb.SheetNames[0]]);
    expect(rows[0]['نوع حرکت']).toBe('TRUNCATED');
    expect(rows[0]['توضیح']).toContain('۵۰٬۰۰۰');
  });

  it('03.05-F02: enforces WarehouseAccessService on inventoryXlsx and kardexXlsx', async () => {
    const access: any = {
      assertWarehouseAccess: jest.fn().mockRejectedValueOnce(new Error('WAREHOUSE_ACCESS_DENIED')),
      resolveAllowedWarehouseIds: jest.fn().mockResolvedValue(['wh-a']),
    };
    const scopedService = new ExportService(prisma, access);

    await expect(
      scopedService.inventoryXlsx('wh-b', { userId: 'u1', role: 'MANAGER' }),
    ).rejects.toThrow('WAREHOUSE_ACCESS_DENIED');

    prisma.inventory.groupBy.mockResolvedValueOnce([]);
    prisma.product.findMany.mockResolvedValueOnce([]);
    await scopedService.inventoryXlsx(undefined, { userId: 'u1', role: 'MANAGER' });
    expect(prisma.inventory.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { location: { warehouseId: { in: ['wh-a'] } } },
      }),
    );

    prisma.product.findFirst.mockResolvedValueOnce({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'کالا',
      sku: 'S1',
      unit: 'عدد',
    });
    await scopedService.kardexXlsx('11111111-1111-4111-8111-111111111111', {
      userId: 'u1',
      role: 'MANAGER',
    });
    expect(access.resolveAllowedWarehouseIds).toHaveBeenCalledWith({
      userId: 'u1',
      role: 'MANAGER',
    });
    expect(prisma.inventory.aggregate).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          productId: '11111111-1111-4111-8111-111111111111',
          location: { warehouseId: { in: ['wh-a'] } },
        },
      }),
    );
  });

  it('03.05-F08: inventoryXlsx enforces quantity <= minStock (when minStock > 0) and preserves leading-zero SKUs', async () => {
    prisma.inventory.groupBy.mockResolvedValueOnce([
      { productId: 'p-eq', _sum: { quantity: 5 } },
      { productId: 'p-zero-min', _sum: { quantity: 0 } },
    ]);
    prisma.product.findMany.mockResolvedValueOnce([
      { id: 'p-eq', sku: '00512', name: 'کالای مرزی', unit: 'عدد', minStock: 5, category: null, brand: null },
      { id: 'p-zero-min', sku: '00513', name: 'کالای بدون حد', unit: 'عدد', minStock: 0, category: null, brand: null },
    ]);

    const buf = await service.inventoryXlsx();
    const wb = XLSX.read(buf, { type: 'buffer' });
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws);

    expect(ws['A2']?.t).toBe('s');
    expect(ws['A2']?.v).toBe('00512');
    expect(rows[0]['وضعیت']).toBe('زیر حداقل ⚠');
    expect(rows[1]['وضعیت']).toBe('تأمین‌شده');
  });

  it('03.05-F08: kardex.xlsx uses Persian Kardex columns with running balance and RFC5987 Content-Disposition for Persian/space SKUs', async () => {
    const productId = '11111111-1111-4111-8111-111111111111';
    prisma.product.findFirst.mockResolvedValueOnce({
      id: productId,
      name: 'لنت ترمز',
      sku: 'فیلتر هوا ۰۱',
      unit: 'عدد',
    });
    const res: any = { setHeader: jest.fn() };
    await controller.kardex(
      productId,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      res,
    );

    const dispositionCall = res.setHeader.mock.calls.find(
      (c: any[]) => c[0] === 'Content-Disposition',
    );
    expect(dispositionCall?.[1]).toContain("filename*=UTF-8''");
    expect(dispositionCall?.[1]).toContain(encodeURIComponent('kardex-فیلتر هوا ۰۱.xlsx'));
  });
});
