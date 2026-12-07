import { BadRequestException } from '@nestjs/common';
import { LabelsService } from './labels.service';
import { TsplService } from './tspl.service';

describe('Workshop direct network label printing', () => {
  const tspl = new TsplService();

  it('builds a multi-line Persian TSPL payload with BITMAP and native BARCODE 128', async () => {
    const buf = await tspl.buildWorkshopRichLabel(
      {
        title: 'بچ رنگ: PNT-2612-1001',
        subtitle: 'MO-1405-01 • طوسی مات RAL 7035',
        metaLine: 'وزن: ۱۷۵۰ گرم • خشک‌کن: ۲۴۰ دقیقه',
        barcode: 'PNT-2612-1001',
      },
      { widthMm: 60, heightMm: 40, gapMm: 2 },
      2,
    );

    const ascii = buf.toString('latin1');
    expect(ascii).toContain('SIZE 60 mm,40 mm');
    expect(ascii).toContain('GAP 2 mm,0 mm');
    expect(ascii.match(/BITMAP /g)?.length).toBe(3);
    expect(ascii).toContain('BARCODE ');
    expect(ascii).toContain('"128"');
    expect(ascii).toContain('"PNT-2612-1001"');
    expect(ascii).toContain('PRINT 2,1');
  });

  it('routes PAINT_BATCH direct print to overridden network printerHost:printerPort', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const prisma: any = {
      paintMixingBatch: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pb-1',
          batchNumber: 'PNT-2612-7788',
          colorCode: 'سفید پلی‌اورتان',
          baseWeightGrams: 1000,
          hardenerWeightGrams: 500,
          thinnerWeightGrams: 250,
          actualWeightGrams: 1755,
          curingMinutes: 240,
          operatorName: 'استاد مرادی',
          productionOrder: { code: 'MO-501', customerName: 'احمدی' },
        }),
      },
      labelSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'singleton',
          mediaWidthMm: 104,
          widthMm: 34,
          heightMm: 25,
          gapMm: 2,
          printerHost: null,
          printerPort: 9100,
          printerName: null,
        }),
      },
    };

    const service = new LabelsService(prisma, tspl, { send } as any, {} as any);
    const res = await service.printWorkshopLabelDirect({
      kind: 'PAINT_BATCH',
      paintBatchId: 'pb-1',
      printerHost: '192.168.1.210',
      printerPort: 9100,
    });

    expect(res.printed).toBe(true);
    expect(res.target).toBe('192.168.1.210:9100');
    expect(res.label.barcode).toBe('PNT-2612-7788');
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual({
      name: null,
      host: '192.168.1.210',
      port: 9100,
    });
  });

  it('returns base64 TSPL without calling transport when renderOnly is true', async () => {
    const send = jest.fn();
    const service = new LabelsService({} as any, tspl, { send } as any, {} as any);

    const res = await service.printWorkshopLabelDirect({
      kind: 'TEST',
      renderOnly: true,
    });

    expect(res.printed).toBe(false);
    expect(res.renderOnly).toBe(true);
    expect(Buffer.from(res.tsplBase64, 'base64').toString('latin1')).toContain('KARDO-PRN-OK');
    expect(send).not.toHaveBeenCalled();
  });

  it('throws PRINTER_NOT_CONFIGURED when neither override nor settings specify a printer', async () => {
    const prisma: any = {
      labelSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'singleton',
          mediaWidthMm: 104,
          widthMm: 34,
          heightMm: 25,
          gapMm: 2,
          printerHost: null,
          printerName: null,
        }),
      },
    };
    const service = new LabelsService(prisma, tspl, { send: jest.fn() } as any, {} as any);

    await expect(service.printWorkshopLabelDirect({ kind: 'TEST' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
