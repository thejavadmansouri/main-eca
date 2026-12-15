import { BadRequestException, ConflictException } from '@nestjs/common';
import { LabelsService } from './labels.service';
import { TsplService } from './tspl.service';

interface ParsedTsplBitmap {
  x: number;
  y: number;
  widthBytes: number;
  height: number;
  mode: number;
  data: Buffer;
}

/**
 * استخراج دقیق دستورهای BITMAP از بافر باینری TSPL بدون اشتباه‌گرفتن بایت‌های خام با متن دستورها.
 */
function parseTsplCommands(buf: Buffer): {
  textLines: string[];
  bitmaps: ParsedTsplBitmap[];
} {
  const textLines: string[] = [];
  const bitmaps: ParsedTsplBitmap[] = [];
  let offset = 0;
  while (offset < buf.length) {
    const bmpPrefix = 'BITMAP ';
    if (buf.subarray(offset, offset + bmpPrefix.length).toString('latin1') === bmpPrefix) {
      let commaCount = 0;
      let headerEnd = offset;
      while (headerEnd < buf.length && commaCount < 5) {
        if (buf[headerEnd] === 0x2c) commaCount++;
        headerEnd++;
      }
      const header = buf.subarray(offset, headerEnd).toString('latin1');
      const m = header.match(/^BITMAP (\d+),(\d+),(\d+),(\d+),(\d+),$/);
      if (m) {
        const x = Number(m[1]);
        const y = Number(m[2]);
        const widthBytes = Number(m[3]);
        const height = Number(m[4]);
        const mode = Number(m[5]);
        const byteLen = widthBytes * height;
        const data = buf.subarray(headerEnd, headerEnd + byteLen);
        bitmaps.push({ x, y, widthBytes, height, mode, data });
        textLines.push(header);
        offset = headerEnd + byteLen;
        if (buf[offset] === 0x0d) offset++;
        if (buf[offset] === 0x0a) offset++;
        continue;
      }
    }
    const nlIdx = buf.indexOf(0x0a, offset);
    if (nlIdx === -1) {
      textLines.push(buf.subarray(offset).toString('latin1').trim());
      break;
    }
    textLines.push(buf.subarray(offset, nlIdx).toString('latin1').trim());
    offset = nlIdx + 1;
  }
  return { textLines, bitmaps };
}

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

  it('builds 50x50 mm QR-only TSPL payload without BARCODE 128 for PART_PIECE', async () => {
    const buf = await tspl.buildWorkshopRichLabel(
      {
        title: 'درب راست (7/200)',
        barcode: '59C01K-007',
        qrOnly: true,
        pieceSeq: 7,
        totalOrderPieces: 200,
        partName: 'درب راست',
        installMetaLine: 'یونیت دیواری ۸۰ · لنگه راست · بالای سینک',
        dimensionsLine: '720×400×16 mm ↕',
        materialLine: 'ام‌دی‌اف سفید صابونی',
        edgesLine: 'L1:2mm  L2:2mm  W1:1mm  W2:—',
        routeLine: 'SAW›EDGE›CNC›ASSM',
        customerProjectLine: 'آقای رضایی · پروژه نیاوران',
      },
      { widthMm: 50, heightMm: 50, gapMm: 2 },
      1,
    );

    const parsed = parseTsplCommands(buf);
    const cmds = parsed.textLines.join('\n');
    expect(cmds).toContain('SIZE 50 mm,50 mm');
    expect(cmds).toContain('GAP 2 mm,0 mm');
    expect(cmds).toContain('BITMAP ');
    expect(cmds).not.toContain('BARCODE ');
    expect(cmds).not.toContain('"128"');
    expect(cmds).toContain('PRINT 1,1');

    // Because routeLine contains CNC, QR is 12 mm (96x96 dots -> widthBytes=12, height=96) and CNC drawing bitmap is included
    expect(parsed.bitmaps.some((b) => b.widthBytes === 12 && b.height === 96)).toBe(true);
    expect(parsed.bitmaps.some((b) => b.widthBytes === 26 && b.height === 192)).toBe(true);
  });

  it('builds normal (non-CNC) 50x50 PART_PIECE TSPL with 15mm (120 dots) QR, NO CNC drawing bitmap, and NO BARCODE 128', async () => {
    const buf = await tspl.buildWorkshopRichLabel(
      {
        title: 'بدنه کناری چپ (7/200)',
        barcode: '59C01K-007',
        qrOnly: true,
        pieceSeq: 7,
        totalOrderPieces: 200,
        partName: 'بدنه کناری چپ',
        installMetaLine: 'یونیت زمینی ۶۰ · ردیف پایین',
        dimensionsLine: '720×560×16 mm ↕',
        materialLine: 'MDF سفید ۱۶',
        edgesLine: 'L1:PVC  L2:PVC  W1:—  W2:—',
        routeLine: 'SAW›EDGE›ASSM›QC_PACK',
        customerProjectLine: 'حسینی · آشپزخانه ولنجک',
      },
      { widthMm: 50, heightMm: 50, gapMm: 2 },
      1,
    );

    const parsed = parseTsplCommands(buf);
    const cmds = parsed.textLines.join('\n');
    expect(cmds).toContain('SIZE 50 mm,50 mm');
    expect(cmds).not.toContain('BARCODE ');
    expect(cmds).not.toContain('"128"');
    // 15 mm QR = 120x120 dots -> widthBytes=15, height=120
    expect(parsed.bitmaps.some((b) => b.widthBytes === 15 && b.height === 120)).toBe(true);
    // Must NOT include 12mm QR or CNC drawing bitmap
    expect(parsed.bitmaps.some((b) => b.widthBytes === 12 && b.height === 96)).toBe(false);
    expect(parsed.bitmaps.some((b) => b.widthBytes === 26 && b.height === 192)).toBe(false);
  });

  it('renders CNC drawing BITMAP, spec text, and 12mm QR in printWorkshopLabelDirect regardless of next station (e.g. SAW)', async () => {
    const send = jest.fn();
    const vGrooveSnapshot = {
      templateCode: 'KD-DOOR-GROOVE-V',
      templateVersion: '1.0.0',
      style: 'GROOVE_V',
      params: { width: 396, height: 716, grooveCount: 5, grooveMargin: 45, grooveProfile: 'V' },
      geometry: {
        widthMm: 396,
        heightMm: 716,
        primitives: [
          { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 396, h: 716 },
          { id: 'g1', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 45, y1: 45, x2: 45, y2: 671 },
          { id: 'g2', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 121.5, y1: 45, x2: 121.5, y2: 671 },
          { id: 'g3', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 198, y1: 45, x2: 198, y2: 671 },
          { id: 'g4', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 274.5, y1: 45, x2: 274.5, y2: 671 },
          { id: 'g5', kind: 'line', layer: 'GROOVE', role: 'groove', x1: 351, y1: 45, x2: 351, y2: 671 },
        ],
      },
      cncOps: [
        {
          id: 'cnc-leaf',
          partKey: 'leaf',
          face: 'FRONT',
          type: 'GROOVE',
          label: 'شیار روی لنگه',
          geometryIds: ['g1', 'g2', 'g3', 'g4', 'g5'],
          depthMm: 6,
          depthSource: 'TECH_APPROVED',
          toolFamily: 'V_BIT',
        },
      ],
      route: {
        steps: [
          { stationCode: 'SAW', kind: 'CUT', required: true },
          // Parametric engine.ts marks CNC step required: false; must still be preserved!
          { stationCode: 'CNC', kind: 'CNC', required: false },
          { stationCode: 'PAINT', kind: 'FINISH', required: true },
          { stationCode: 'QC_PACK', kind: 'PACK', required: true },
        ],
      },
    };

    const prisma: any = {
      cuttingListItem: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'part-cnc-1',
          partName: 'درب شیاردار عمودی',
          materialType: 'MDF خام ۱۸',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 18,
          quantity: 1,
          grainDirection: 'NONE',
          currentStationCode: 'SAW', // Next station is SAW (not CNC!), must still render CNC layout
          edgeL1: 'بدون نوار',
          edgeL2: 'بدون نوار',
          edgeW1: 'بدون نوار',
          edgeW2: 'بدون نوار',
          barcode: '59C01K-R05',
          pieceBarcodes: ['59C01K-142'],
          pieceStatuses: [{ index: 1, orderPieceSeq: 142, pieceBarcode: '59C01K-142' }],
          designSnapshot: vGrooveSnapshot,
          productionOrder: {
            id: 'ord-1',
            code: '59C01K',
            customerName: 'حسینی',
            projectTitle: 'ولنجک',
            customRoute: ['SAW', 'QC_PACK'],
            lastPieceNumber: 200,
            cuttingListItems: [{ quantity: 200 }],
          },
        }),
      },
    };

    const service = new LabelsService(prisma, tspl, { send } as any, {} as any);
    const res = await service.printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-cnc-1',
      pieceIndex: 1,
      renderOnly: true,
    });

    expect((res.label as any).isCnc).toBe(true);
    expect((res.label as any).cncSpecLine).toBe('شیار V ×۵ · لبه ۴۵ · گام ۷۶٫۵ · عمق ۶');
    expect((res.label as any).routeLine).toBe('SAW›CNC›PAINT›QC_PACK');

    const rawTspl = Buffer.from(res.tsplBase64, 'base64');
    const parsed = parseTsplCommands(rawTspl);
    const cmds = parsed.textLines.join('\n');
    expect(cmds).toContain('SIZE 50 mm,50 mm');
    expect(cmds).not.toContain('BARCODE ');
    expect(cmds).not.toContain('"128"');

    // QR at 12 mm (96 dots) + CNC drawing BITMAP (26 widthBytes x 192 height) + spec text bitmap
    expect(parsed.bitmaps.some((b) => b.widthBytes === 12 && b.height === 96)).toBe(true);
    const drawingBmp = parsed.bitmaps.find((b) => b.widthBytes === 26 && b.height === 192);
    expect(drawingBmp).toBeDefined();
    expect(drawingBmp!.data.some((byte) => byte < 0xff)).toBe(true);

    // Spec bitmap sits immediately below drawing (y = 50 + 192 + 4 = 246, height = 26)
    const specBmp = parsed.bitmaps.find((b) => b.y === 246 && b.height === 26);
    expect(specBmp).toBeDefined();
    expect(specBmp!.data.some((byte) => byte < 0xff)).toBe(true);
  });

  it('triggers CNC 50x50 layout from non-empty designSnapshot.cncOps even without CNC in route, and keeps normal layout when neither exists', async () => {
    const send = jest.fn();
    const baseItem = {
      id: 'part-ops-only',
      partName: 'نمای شیکر',
      materialType: 'MDF خام ۱۸',
      lengthMm: 716,
      widthMm: 400,
      thicknessMm: 18,
      quantity: 1,
      grainDirection: 'NONE',
      currentStationCode: 'ASSM',
      edgeL1: 'PVC 2mm',
      edgeL2: 'PVC 2mm',
      edgeW1: 'PVC 2mm',
      edgeW2: 'PVC 2mm',
      barcode: '59C01K-R06',
      pieceBarcodes: ['59C01K-143'],
      pieceStatuses: [{ index: 1, orderPieceSeq: 143, pieceBarcode: '59C01K-143' }],
      productionOrder: {
        id: 'ord-1',
        code: '59C01K',
        customerName: 'حسینی',
        projectTitle: 'ولنجک',
        customRoute: ['SAW', 'EDGE', 'ASSM', 'QC_PACK'],
        lastPieceNumber: 200,
        cuttingListItems: [{ quantity: 200 }],
      },
    };

    const prismaCncOps: any = {
      cuttingListItem: {
        findUnique: jest.fn().mockResolvedValue({
          ...baseItem,
          designSnapshot: {
            style: 'SHAKER_CNC',
            geometry: {
              widthMm: 400,
              heightMm: 716,
              primitives: [
                { id: 'out', kind: 'rect', layer: 'OUTLINE', role: 'cut', x: 0, y: 0, w: 400, h: 716 },
                { id: 'pkt', kind: 'rect', layer: 'POCKET', role: 'pocket', x: 65, y: 65, w: 270, h: 586 },
              ],
            },
            cncOps: [
              {
                id: 'cnc-shaker-pocket',
                type: 'POCKET',
                label: 'پاکت‌تراشی قاب یک‌تکه CNC',
                depthMm: 5,
                depthSource: 'TECH_APPROVED',
                toolFamily: 'END_MILL',
              },
            ],
            route: {
              steps: [
                { stationCode: 'SAW', required: true },
                { stationCode: 'ASSM', required: true },
              ],
            },
          },
        }),
      },
    };

    const cncRes = await new LabelsService(prismaCncOps, tspl, { send } as any, {} as any).printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-ops-only',
      pieceIndex: 1,
      renderOnly: true,
    });
    expect((cncRes.label as any).isCnc).toBe(true);
    expect((cncRes.label as any).cncSpecLine).toBe('قاب ۶۵ · عمق ۵');
    const cncParsed = parseTsplCommands(Buffer.from(cncRes.tsplBase64, 'base64'));
    expect(cncParsed.bitmaps.some((b) => b.widthBytes === 12 && b.height === 96)).toBe(true);
    expect(cncParsed.bitmaps.some((b) => b.widthBytes === 26 && b.height === 192)).toBe(true);
    expect(cncParsed.textLines.join('\n')).not.toContain('BARCODE ');

    const prismaNormal: any = {
      cuttingListItem: {
        findUnique: jest.fn().mockResolvedValue({
          ...baseItem,
          id: 'part-normal-1',
          partName: 'بدنه ساده',
          designSnapshot: null,
        }),
      },
    };

    const normRes = await new LabelsService(prismaNormal, tspl, { send } as any, {} as any).printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-normal-1',
      pieceIndex: 1,
      renderOnly: true,
    });
    expect((normRes.label as any).isCnc).toBe(false);
    const normParsed = parseTsplCommands(Buffer.from(normRes.tsplBase64, 'base64'));
    expect(normParsed.bitmaps.some((b) => b.widthBytes === 15 && b.height === 120)).toBe(true);
    expect(normParsed.bitmaps.some((b) => b.widthBytes === 12 && b.height === 96)).toBe(false);
    expect(normParsed.bitmaps.some((b) => b.widthBytes === 26 && b.height === 192)).toBe(false);
    expect(normParsed.textLines.join('\n')).not.toContain('BARCODE ');
    expect(normParsed.textLines.join('\n')).not.toContain('"128"');
  });

  it('prints PART_PIECE using pieceStatuses.pieceBarcode, handles requestId idempotency, ISSUE/REPRINT and increments printCount', async () => {
    const send = jest.fn().mockResolvedValue(undefined);
    const logs: any[] = [];
    const partState: any = {
      id: 'part-r2',
      partName: 'درب کابینت راست',
      materialType: 'ام‌دی‌اف سفید صابونی ۱۶ میل',
      lengthMm: 720,
      widthMm: 400,
      thicknessMm: 16,
      quantity: 5,
      grainDirection: 'LENGTHWISE',
      edgeL1: 'PVC 2mm',
      edgeL2: 'PVC 2mm',
      edgeW1: 'PVC 1mm',
      edgeW2: 'بدون نوار',
      barcode: '59C01K-R02',
      pieceStartSeq: 11,
      pieceEndSeq: 15,
      pieceBarcodes: ['59C01K-011', '59C01K-012', '59C01K-013', '59C01K-014', '59C01K-015'],
      pieceStatuses: [
        { index: 1, orderPieceSeq: 11, pieceBarcode: '59C01K-011' },
        { index: 2, orderPieceSeq: 12, pieceBarcode: '59C01K-012' },
      ],
      designSnapshot: {
        installMeta: {
          unitName: 'یونیت دیواری ۸۰',
          leafSide: 'RIGHT',
          installPosition: 'بالای سینک',
        },
        route: {
          steps: [
            { stationCode: 'SAW', required: true },
            { stationCode: 'EDGE', required: true },
            { stationCode: 'CNC', required: true },
            { stationCode: 'ASSM', required: true },
          ],
        },
      },
      printCount: 1,
      productionOrder: {
        id: 'ord-1',
        code: '59C01K',
        customerName: 'آقای رضایی',
        projectTitle: 'پروژه نیاوران',
        customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM'],
        lastPieceNumber: 200,
        cuttingListItems: [{ quantity: 200 }],
      },
    };

    const prisma: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'part-r2' }]),
      $transaction: jest.fn((fn: any) => fn(prisma)),
      cuttingListItem: {
        findUnique: jest.fn().mockImplementation(async () => ({ ...partState })),
        update: jest.fn().mockImplementation(async ({ data }: any) => {
          if (data.printCount?.increment) {
            partState.printCount += data.printCount.increment;
          }
          if (data.lastPrintedAt) partState.lastPrintedAt = data.lastPrintedAt;
          if (data.reprintReason) partState.reprintReason = data.reprintReason;
          return { ...partState };
        }),
      },
      partBarcodePrintLog: {
        findUnique: jest.fn().mockImplementation(async ({ where }: any) =>
          logs.find((l) => l.requestId === where.requestId) || null,
        ),
        count: jest.fn().mockImplementation(async ({ where }: any) =>
          logs.filter((l) => l.partId === where.partId && l.pieceIndex === where.pieceIndex).length,
        ),
        create: jest.fn().mockImplementation(async ({ data }: any) => {
          const entry = { id: `log-${logs.length + 1}`, ...data };
          logs.push(entry);
          return entry;
        }),
      },
      labelSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'singleton',
          mediaWidthMm: 104,
          widthMm: 34,
          heightMm: 25,
          gapMm: 2,
          printerHost: '192.168.1.220',
          printerPort: 9100,
          printerName: null,
        }),
      },
    };

    const service = new LabelsService(prisma, tspl, { send } as any, {} as any);

    // First print -> ISSUE, printCount remains 1
    const first = await service.printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-r2',
      pieceIndex: 2,
      requestId: 'req-issue-1',
    });
    expect(first.printed).toBe(true);
    expect(first.action).toBe('ISSUE');
    expect(first.printCount).toBe(1);
    expect(first.label.barcode).toBe('59C01K-012');
    expect((first.label as any).pieceSeq).toBe(12);
    expect((first.label as any).totalOrderPieces).toBe(200);
    expect((first.label as any).installMetaLine).toBe('یونیت دیواری ۸۰ · لنگه راست · بالای سینک');
    expect((first.label as any).routeLine).toBe('SAW›EDGE›CNC›ASSM');
    const firstAscii = Buffer.from(first.tsplBase64, 'base64').toString('latin1');
    expect(firstAscii).toContain('SIZE 50 mm,50 mm');
    expect(firstAscii).not.toContain('BARCODE ');
    expect(firstAscii).not.toContain('"128"');

    // Replay same requestId -> idempotent, no duplicate transport send or log
    const replay = await service.printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-r2',
      pieceIndex: 2,
      requestId: 'req-issue-1',
    });
    expect(replay.idempotent).toBe(true);
    expect(replay.action).toBe('ISSUE');
    expect(send).toHaveBeenCalledTimes(1);
    expect(logs).toHaveLength(1);

    // Reusing same requestId for another pieceIndex -> ConflictException
    await expect(
      service.printWorkshopLabelDirect({
        kind: 'PART_PIECE',
        partId: 'part-r2',
        pieceIndex: 1,
        requestId: 'req-issue-1',
      }),
    ).rejects.toBeInstanceOf(ConflictException);

    // Second print with new requestId -> REPRINT, increments CuttingListItem.printCount to 2
    const reprint = await service.printWorkshopLabelDirect({
      kind: 'PART_PIECE',
      partId: 'part-r2',
      pieceIndex: 2,
      requestId: 'req-reprint-2',
    });
    expect(reprint.action).toBe('REPRINT');
    expect(reprint.printCount).toBe(2);
    expect(partState.printCount).toBe(2);
    expect(logs).toHaveLength(2);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('supports custom meters-only subtitle on VENEER_ROLL and prints weight + colorCode on PAINT_BATCH', async () => {
    const prisma: any = {
      veneerStockItem: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'roll-1',
          barcode: 'VNR-2612-1001',
          name: 'ممبران سفید',
          colorCode: 'SM-101',
          widthMm: 1400,
          remainingLengthMm: 46600,
          stockKind: 'PVC_MEMBRANE_ROLL',
          shelfLocation: 'R-02',
        }),
      },
      paintMixingBatch: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'pb-1',
          batchNumber: 'PNT-2612-5555',
          colorCode: 'RAL 7035',
          baseWeightGrams: 1000,
          hardenerWeightGrams: 500,
          thinnerWeightGrams: 250,
          actualWeightGrams: 1760,
          curingMinutes: 240,
          operatorName: 'مرادی',
          productionOrder: { code: '59C01K' },
        }),
      },
    };
    const service = new LabelsService(prisma, tspl, { send: jest.fn() } as any, {} as any);

    const veneerRes = await service.printWorkshopLabelDirect({
      kind: 'VENEER_ROLL',
      veneerRollId: 'roll-1',
      subtitle: 'عرض 1400mm • مصرف: 3.4م • مانده: 46.6 متر',
      renderOnly: true,
    });
    expect(veneerRes.label.subtitle).toBe('عرض 1400mm • مصرف: 3.4م • مانده: 46.6 متر');
    expect(veneerRes.label.subtitle).not.toMatch(/گرم|وزن|kg/i);

    const paintRes = await service.printWorkshopLabelDirect({
      kind: 'PAINT_BATCH',
      paintBatchId: 'pb-1',
      renderOnly: true,
    });
    expect(paintRes.label.subtitle).toContain('RAL 7035');
    expect(paintRes.label.subtitle).toContain('1760g');
    expect(paintRes.label.metaLine).toContain('1760');
  });
});
