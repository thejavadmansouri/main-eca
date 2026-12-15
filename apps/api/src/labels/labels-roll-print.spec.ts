import * as zlib from 'zlib';
import { LabelsController } from './labels.controller';
import { LabelsService } from './labels.service';
import { TsplService } from './tspl.service';
import { InventoryService } from '../inventory/inventory.service';
import { BarcodeService } from '../barcode/barcode.service';

function extractPdfContentText(pdf: Buffer): string {
  const raw = pdf.toString('latin1');
  const streams: string[] = [];
  const re = /<< \/Filter \/FlateDecode \/Length \d+ >>\nstream\n([\s\S]*?)\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    try {
      streams.push(zlib.inflateSync(Buffer.from(m[1]!, 'latin1')).toString('latin1'));
    } catch {
      // ignore non-content streams
    }
  }
  return streams.join('\n');
}

describe('Labels & Barcode consistency (#43 & #48 API)', () => {
  it('POST /labels/roll-print returns genuine application/pdf Buffer and respects mediaWidthMm (#48)', async () => {
    const prisma: any = {
      labelSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'singleton',
          columns: 3,
          widthMm: 34,
          heightMm: 25,
          gapMm: 2,
          mediaWidthMm: 80,
          showName: true,
          showBarcodeText: true,
          cropMarks: true,
          footerText: null,
        }),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'p1',
            name: 'لنت جلو پراید',
            sku: '100042',
            internalBarcode: 'INT-UUID-1',
          },
          {
            id: 'p2',
            name: 'فیلتر هوا',
            sku: 'TMP-NON-NUMERIC',
            internalBarcode: 'INT-UUID-2',
          },
        ]),
      },
    };

    const service = new LabelsService(prisma, new TsplService(), {} as any, {} as any);
    const controller = new LabelsController(service, {} as any);

    const headers: Record<string, string> = {};
    let sentBody: any;
    const res: any = {
      set: jest.fn((h: Record<string, string>) => Object.assign(headers, h)),
      send: jest.fn((b: any) => {
        sentBody = b;
      }),
    };

    // 1. Respects saved.mediaWidthMm (80mm -> 226.77pt) when dto.mediaWidthMm is omitted
    await controller.printRollPdf(
      {
        items: [
          { productId: 'p1', quantity: 1 },
          { productId: 'p2', quantity: 1 },
        ],
      },
      res,
    );

    expect(headers['Content-Type']).toBe('application/pdf');
    expect(Buffer.isBuffer(sentBody)).toBe(true);
    const pdfText1 = sentBody.toString('latin1');
    expect(pdfText1.startsWith('%PDF-')).toBe(true);
    expect(pdfText1).toContain('/MediaBox [0 0 226.772'); // 80mm * 72 / 25.4
    const pageContent1 = extractPdfContentText(sentBody);
    // #43: numeric sku stays 100042, non-numeric falls back to internalBarcode
    expect(pageContent1).toContain('(100042) Tj');
    expect(pageContent1).toContain('(INT-UUID-2) Tj');

    // 2. Respects explicit dto.mediaWidthMm (e.g. 68mm -> 192.756pt)
    await controller.printRollPdf(
      {
        items: [{ productId: 'p1', quantity: 1 }],
        mediaWidthMm: 68,
      },
      res,
    );
    const pdfText2 = sentBody.toString('latin1');
    expect(pdfText2).toContain('/MediaBox [0 0 192.756');
  });

  it('InventoryService & BarcodeService scan/lookup match barcodes, internalBarcode, and sku with deletedAt: null (#43)', async () => {
    const prisma: any = {
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p1',
          name: 'Test',
          sku: '100042',
          internalBarcode: 'INT-1',
          partNumber: null,
          brand: null,
          vehicleModel: null,
          category: null,
          barcodes: [],
          assets: [],
          inventories: [],
        }),
      },
      location: {
        findUnique: jest.fn().mockResolvedValue({ id: 'loc-1', warehouseId: 'wh-1' }),
      },
      inventory: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const op: any = { execute: jest.fn().mockResolvedValue({ ok: true }) };
    const inv = new InventoryService(prisma, op, {} as any);
    const bar = new BarcodeService(prisma, op);

    await inv.scanBarcode({ barcode: '100042', locationBarcode: 'LOC-1', quantity: 1 });
    expect(prisma.product.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          OR: [
            { barcodes: { some: { barcode: '100042' } } },
            { internalBarcode: '100042' },
            { sku: '100042' },
          ],
        },
      }),
    );

    await inv.scanOut({ barcode: 'INT-1', locationId: 'loc-1', quantity: 1 });
    expect(prisma.product.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          OR: [
            { barcodes: { some: { barcode: 'INT-1' } } },
            { internalBarcode: 'INT-1' },
            { sku: 'INT-1' },
          ],
        },
      }),
    );

    await bar.lookup('100042');
    expect(prisma.product.findFirst).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: {
          deletedAt: null,
          OR: [
            { barcodes: { some: { barcode: '100042' } } },
            { internalBarcode: '100042' },
            { sku: '100042' },
          ],
        },
      }),
    );
  });
});
