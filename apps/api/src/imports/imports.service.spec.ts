import { ConflictException } from '@nestjs/common';
import { ImportRowStatus } from '@prisma/client';
import * as XLSX from 'xlsx';
import { ImportsService } from './imports.service';

describe('ImportsService (Bug 10 — Persian digits, thousand separators, barcode leading zeros, invalid row handling)', () => {
  const makeBuffer = (rows: Record<string, any>[]) => {
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  };

  const makeService = () => {
    const createdRows: any[] = [];
    const createdProducts: any[] = [];
    let jobStatus = 'PENDING';
    const prisma: any = {
      brand: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: any) => ({ id: `b-${data.name}`, ...data })),
      },
      partCatalog: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: any) => ({ id: `c-${data.name}`, ...data })),
      },
      vehicleModel: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(async ({ data }: any) => ({ id: `v-${data.name}`, ...data })),
      },
      importJob: {
        create: jest.fn(async ({ data }: any) => ({ id: 'job-1', status: jobStatus, ...data })),
        update: jest.fn(async ({ data }: any) => {
          if (data.status) jobStatus = data.status;
          return { id: 'job-1', status: jobStatus, ...data };
        }),
        findUnique: jest.fn(async () => ({
          id: 'job-1',
          status: jobStatus,
          rows: createdRows.map((r, i) => ({ id: `row-${i + 1}`, ...r })),
        })),
      },
      importRow: {
        createMany: jest.fn(async ({ data }: any) => {
          createdRows.push(...data);
          return { count: data.length };
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      productBarcode: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      product: {
        create: jest.fn(async ({ data }: any) => {
          createdProducts.push(data);
          return { id: `p-${createdProducts.length}`, ...data };
        }),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    return {
      prisma,
      createdRows,
      createdProducts,
      service: new ImportsService(prisma),
    };
  };

  it('parses comma-separated, Persian/Arabic digit prices & quantities and preserves leading zeros in barcodes', async () => {
    const { service, createdRows } = makeService();
    const buffer = makeBuffer([
      {
        productName: 'ورق ام‌دی‌اف',
        purchasePrice: '1,200,000',
        salePrice: '۱۲۰۰۰۰۰',
        wholesalePrice: '۱٬۲۵۰',
        quantity: '1,250',
        factoryBarcode: '00123456',
      },
      {
        productName: 'لولا آرام‌بند',
        purchasePrice: '1,250',
        salePrice: '٢٬۵٠٠٬٠٠٠',
        wholesalePrice: '',
        quantity: '۴۵',
        factoryBarcode: '۰۰۹۸۷۶۵',
      },
    ]);

    const res = await service.parseAndPreview({
      originalname: 'test.xlsx',
      buffer,
    } as any);

    expect(res.totalRows).toBe(2);
    expect(res.failedRowsCount).toBe(0);

    expect(createdRows[0].jobId).toBe('job-1');
    expect(createdRows[0]).not.toHaveProperty('importJobId');
    expect(createdRows[0]).not.toHaveProperty('quantity');
    expect(createdRows[0].rawData).toEqual({ quantity: 1_250 });
    expect(createdRows[0].purchasePrice).toBe(1_200_000);
    expect(createdRows[0].salePrice).toBe(1_200_000);
    expect(createdRows[0].wholesalePrice).toBe(1_250);
    expect(createdRows[0].factoryBarcode).toBe('00123456');

    expect(createdRows[1].purchasePrice).toBe(1_250);
    expect(createdRows[1].salePrice).toBe(2_500_000);
    expect(createdRows[1].wholesalePrice).toBe(0);
    expect(createdRows[1].rawData).toEqual({ quantity: 45 });
    expect(createdRows[1].factoryBarcode).toBe('0098765');
  });

  it('marks invalid price/quantity rows as FAILED with row errors and skips them in confirmImport', async () => {
    const { service, prisma, createdRows, createdProducts } = makeService();
    const buffer = makeBuffer([
      {
        productName: 'کالای سالم',
        purchasePrice: '100,000',
        salePrice: '150,000',
        quantity: '5',
      },
      {
        productName: 'کالای خراب',
        purchasePrice: '۱۲۰ تومان',
        salePrice: '-500',
        wholesalePrice: '12,5',
        quantity: 'abc',
      },
    ]);

    const preview = await service.parseAndPreview({
      originalname: 'bad.xlsx',
      buffer,
    } as any);

    expect(preview.failedRowsCount).toBe(1);
    expect(preview.preview[1].status).toBe(ImportRowStatus.FAILED);
    expect(preview.preview[1].errors).toHaveLength(4);
    expect(createdRows[1].status).toBe(ImportRowStatus.FAILED);
    expect(createdRows[1].error).toContain('قیمت عمده نامعتبر');

    const confirmRes = await service.confirmImport(preview.importId, {
      createMissingEntities: true,
    });
    expect(confirmRes.createdProducts).toBe(1);
    expect(confirmRes.skippedFailedRows).toBe(1);
    expect(createdProducts).toHaveLength(1);
    expect(createdProducts[0].name).toBe('کالای سالم');
    expect(prisma.importJob.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { id: 'job-1' },
        data: expect.objectContaining({
          status: 'COMPLETED',
          successRows: 1,
          failedRows: 1,
        }),
      }),
    );

    // تایید مجدد همان فایل باید مسدود شود تا کالای تکراری ساخته نشود
    await expect(
      service.confirmImport(preview.importId, { createMissingEntities: true }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
