import { WoodIndustryService } from './wood-industry.service';

type Row = Record<string, any>;

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function matches(part: Row, where: any): boolean {
  if (!where) return true;
  if (where.id && part.id !== where.id) return false;
  if (where.barcode && part.barcode !== where.barcode) return false;
  if (
    where.productionOrderId &&
    part.productionOrderId !== where.productionOrderId
  )
    return false;
  if (
    Array.isArray(where.OR) &&
    !where.OR.some((clause: any) => matches(part, clause))
  )
    return false;
  return true;
}

function createWorkshopStore() {
  const orders = new Map<string, Row>();
  const parts = new Map<string, Row>();
  const workstations = new Map<string, Row>();
  const scanLogs: Row[] = [];
  const codes = ['600', '20'];
  let partSequence = 0;

  const attachOrder = (part: Row, include: any) => {
    const copy = clone(part);
    if (include?.productionOrder) {
      copy.productionOrder = orders.has(part.productionOrderId)
        ? clone(orders.get(part.productionOrderId)!)
        : null;
    }
    return copy;
  };

  const store = {
    seedOrder(order: Row) {
      orders.set(order.id, clone(order));
    },
    seedWorkstation(code: string, name: string) {
      workstations.set(code, { id: code, code, name, isActive: true });
    },
    patchPart(id: string, data: Row) {
      const part = parts.get(id);
      if (part) parts.set(id, { ...part, ...clone(data) });
    },
    getPart(id: string) {
      return parts.get(id);
    },
    getScanLogs() {
      return scanLogs;
    },
    $queryRaw: async () => {
      const next = codes.shift();
      return next ? [{ code: next }] : [];
    },
    cuttingListItem: {
      findUnique: async ({ where, include }: any) => {
        const part = Array.from(parts.values()).find((row) =>
          matches(row, where),
        );
        return part ? attachOrder(part, include) : null;
      },
      findFirst: async ({ where, include }: any) => {
        const part = Array.from(parts.values()).find((row) =>
          matches(row, where),
        );
        return part ? attachOrder(part, include) : null;
      },
      findMany: async ({ where, orderBy }: any = {}) => {
        const rows = Array.from(parts.values()).filter((row) =>
          matches(row, where),
        );
        return clone(orderBy ? rows : rows);
      },
      create: async ({ data }: any) => {
        const part = { id: `part-${++partSequence}`, ...clone(data) };
        parts.set(part.id, part);
        return attachOrder(part, {});
      },
      update: async ({ where, data }: any) => {
        const part = parts.get(where.id);
        if (!part) throw new Error('part not found');
        const updated = { ...part, ...clone(data) };
        parts.set(updated.id, updated);
        return attachOrder(updated, {});
      },
    },
    productionOrder: {
      findUnique: async ({ where, include }: any) => {
        const order = orders.get(where.id);
        if (!order) return null;
        const copy = clone(order);
        if (include?.cuttingListItems) {
          copy.cuttingListItems = Array.from(parts.values())
            .filter((part) => part.productionOrderId === order.id)
            .map((part) => clone(part));
        }
        return copy;
      },
      findFirst: async ({ where }: any) => {
        const order = Array.from(orders.values()).find((row) => {
          if (where?.code && row.code !== where.code) return false;
          return true;
        });
        return order ? clone(order) : null;
      },
      findMany: async ({ where, include }: any) => {
        return Array.from(orders.values())
          .filter(
            (order) =>
              !where?.status?.in || where.status.in.includes(order.status),
          )
          .map((order) => {
            const copy = clone(order);
            if (include?.cuttingListItems) {
              copy.cuttingListItems = Array.from(parts.values())
                .filter((part) => part.productionOrderId === order.id)
                .map((part) => clone(part));
            }
            return copy;
          });
      },
      update: async ({ where, data }: any) => {
        const order = orders.get(where.id);
        if (!order) throw new Error('order not found');
        const updated = { ...order, ...clone(data) };
        orders.set(updated.id, updated);
        return clone(updated);
      },
    },
    woodOrderProfile: {
      findUnique: async () => null,
    },
    productionScanLog: {
      create: async ({ data }: any) => {
        const log = {
          id: `log-${scanLogs.length + 1}`,
          scannedAt: new Date(),
          ...clone(data),
        };
        scanLogs.push(log);
        return log;
      },
      findMany: async () => clone(scanLogs),
      count: async ({ where }: any = {}) =>
        scanLogs.filter(
          (log) =>
            !where?.productionOrderId ||
            log.productionOrderId === where.productionOrderId,
        ).length,
    },
    workstation: {
      findUnique: async ({ where }: any) => {
        const station = workstations.get(where.code);
        return station ? clone(station) : null;
      },
      findMany: async () =>
        Array.from(workstations.values()).map((station) => clone(station)),
    },
  };

  return store;
}

describe('600 physical piece tracking acceptance regression', () => {
  const ORDER_ID = 'order-600';
  let prisma: ReturnType<typeof createWorkshopStore>;
  let service: WoodIndustryService;
  let row600: Row;
  let row20: Row;

  beforeEach(async () => {
    prisma = createWorkshopStore();
    prisma.seedOrder({
      id: ORDER_ID,
      code: 'WOOD-PHYSICAL-600',
      status: 'IN_PROGRESS',
      customRoute: [
        'SAW',
        'EDGE',
        'CNC',
        'SANDING',
        'PAINT',
        'ASSM',
        'QC_PACK',
      ],
      currentStage: 'SAW',
      progressPercent: 0,
      priority: 1,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      currentStationStartedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    ['SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT', 'ASSM', 'QC_PACK'].forEach(
      (code) => prisma.seedWorkstation(code, code),
    );

    service = new WoodIndustryService(prisma as any, { post: jest.fn() } as any, { broadcast: jest.fn() } as any, { execute: jest.fn() } as any);
    row600 = await service.addCuttingItem({
      productionOrderId: ORDER_ID,
      partName: 'قید یکسان ۶۰۰ عددی',
      materialType: 'ام‌دی‌اف ۱۶ میل',
      lengthMm: 300,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 600,
    });
    row20 = await service.addCuttingItem({
      productionOrderId: ORDER_ID,
      partName: 'قید یکسان ۲۰ عددی',
      materialType: 'ام‌دی‌اف ۱۶ میل',
      lengthMm: 300,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 20,
    });
  });

  it('tracks all 600 physical pieces independently through the real scan service', async () => {
    const stored600 = prisma.getPart(row600.id)!;
    expect(stored600.pieceStatuses).toHaveLength(600);
    expect(stored600.pieceStatuses[0]).toMatchObject({
      index: 1,
      pieceBarcode: `${row600.barcode}-1`,
      currentStationCode: 'SAW',
    });
    expect(stored600.pieceStatuses[599]).toMatchObject({
      index: 600,
      pieceBarcode: `${row600.barcode}-600`,
      currentStationCode: 'SAW',
    });

    const initialSawQueue = await service.getStationQueue('SAW');
    const initialRow = initialSawQueue.orders
      .flatMap((order) => order.cuttingListItems)
      .find((part) => part.id === row600.id);
    expect(initialRow?.quantity).toBe(600);

    const scan = await service.processShopFloorScan({
      barcode: `${row600.barcode}-600`,
      stationCode: 'EDGE',
      operatorName: 'اپراتور لبه‌چسبان',
    });

    expect(scan.isSuccess).toBe(true);
    expect(scan.type).toBe('CUTTING_PART');
    expect(scan.pieceIndex).toBe(600);
    expect(scan.pieceBarcode).toBe(`${row600.barcode}-600`);

    const after = prisma.getPart(row600.id)!.pieceStatuses as Row[];
    expect(after).toHaveLength(600);
    expect(after.find((piece) => piece.index === 600)).toMatchObject({
      currentStationCode: 'EDGE',
      status: 'EDGED',
    });
    expect(after.find((piece) => piece.index === 1)).toMatchObject({
      currentStationCode: 'SAW',
      status: 'PENDING',
    });
    expect(
      after.filter((piece) => piece.currentStationCode === 'EDGE'),
    ).toHaveLength(1);
    expect(
      after.filter((piece) => piece.currentStationCode === 'SAW'),
    ).toHaveLength(599);

    const sawQueue = await service.getStationQueue('SAW');
    const edgeQueue = await service.getStationQueue('EDGE');
    expect(
      sawQueue.orders
        .flatMap((order) => order.cuttingListItems)
        .find((part) => part.id === row600.id)?.quantity,
    ).toBe(599);
    expect(
      edgeQueue.orders
        .flatMap((order) => order.cuttingListItems)
        .find((part) => part.id === row600.id)?.quantity,
    ).toBe(1);

    expect(prisma.getScanLogs()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productionOrderId: ORDER_ID,
          barcode: `${row600.barcode}-600`,
          stationCode: 'EDGE',
          isSuccess: true,
        }),
      ]),
    );
  });

  it('resolves legacy workshop barcodes without changing the physical piece identity', async () => {
    const legacyPiece = await service.processShopFloorScan({
      barcode: `CUT-00${row600.barcode}-599`,
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });

    expect(legacyPiece.isSuccess).toBe(true);
    expect(legacyPiece.part?.id).toBe(row600.id);
    expect(legacyPiece.pieceIndex).toBe(599);
    expect(legacyPiece.pieceBarcode).toBe(`${row600.barcode}-599`);

    const pieces = prisma.getPart(row600.id)!.pieceStatuses as Row[];
    expect(pieces.find((piece) => piece.index === 599)).toMatchObject({
      currentStationCode: 'CNC',
      status: 'CNC_DONE',
    });
    expect(pieces.find((piece) => piece.index === 1)).toMatchObject({
      currentStationCode: 'SAW',
    });

    const legacyRow = await service.processShopFloorScan({
      barcode: `CUT-00${row600.barcode}`,
      stationCode: 'SAW',
      operatorName: 'اپراتور برش',
    });
    expect(legacyRow.isSuccess).toBe(true);
    expect(legacyRow.part?.id).toBe(row600.id);
    expect(legacyRow.pieceIndex).toBeUndefined();
  });

  it('returns exactly one of 20 identical pieces to sanding without touching the other 19', async () => {
    const painted = Array.from({ length: 20 }, (_, index) => ({
      index: index + 1,
      pieceBarcode: `${row20.barcode}-${index + 1}`,
      currentStationCode: 'PAINT',
      status: 'ACCEPTED',
      completedStations: ['SAW', 'EDGE', 'CNC', 'SANDING', 'PAINT'],
      defectReason: null,
      defectNotes: null,
      disposition: 'ACCEPTED',
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    }));
    prisma.patchPart(row20.id, {
      currentStationCode: 'PAINT',
      pieceStatuses: painted,
    });

    const returned = await service.processShopFloorScan({
      barcode: `${row20.barcode}-7`,
      stationCode: 'SANDING',
      operatorName: 'اپراتور سنباده',
    });

    expect(returned.isSuccess).toBe(true);
    expect(returned.pieceIndex).toBe(7);

    const pieces = prisma.getPart(row20.id)!.pieceStatuses as Row[];
    expect(pieces).toHaveLength(20);
    expect(
      pieces.filter((piece) => piece.currentStationCode === 'SANDING'),
    ).toEqual([
      expect.objectContaining({
        index: 7,
        status: 'REWORK',
        disposition: 'REWORK_IN_PROGRESS',
      }),
    ]);
    expect(
      pieces.filter((piece) => piece.currentStationCode === 'PAINT'),
    ).toHaveLength(19);

    const sandingQueue = await service.getStationQueue('SANDING');
    const sandingRow = sandingQueue.orders
      .flatMap((order) => order.cuttingListItems)
      .find((part) => part.id === row20.id);
    expect(sandingRow?.quantity).toBe(1);
    expect(sandingRow?.pieceStatuses).toEqual([
      expect.objectContaining({ index: 7 }),
    ]);

    const paintQueue = await service.getStationQueue('PAINT');
    const paintRow = paintQueue.orders
      .flatMap((order) => order.cuttingListItems)
      .find((part) => part.id === row20.id);
    expect(paintRow?.quantity).toBe(19);
  });
});
