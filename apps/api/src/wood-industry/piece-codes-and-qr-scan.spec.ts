import { IntakeStage } from '@prisma/client';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { orderCodePrefix } from './order-code';

type Row = Record<string, any>;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v));
}

function matchesItem(item: Row, where: any): boolean {
  if (!where) return true;
  if (where.id && item.id !== where.id) return false;
  if (where.barcode && item.barcode !== where.barcode) return false;
  if (where.productionOrderId && item.productionOrderId !== where.productionOrderId) {
    return false;
  }
  if (where.pieceBarcodes?.has) {
    if (!Array.isArray(item.pieceBarcodes) || !item.pieceBarcodes.includes(where.pieceBarcodes.has)) {
      return false;
    }
  }
  if (where.pieceStartSeq?.lte !== undefined) {
    if (typeof item.pieceStartSeq !== 'number' || item.pieceStartSeq > where.pieceStartSeq.lte) {
      return false;
    }
  }
  if (where.pieceEndSeq?.gte !== undefined) {
    if (typeof item.pieceEndSeq !== 'number' || item.pieceEndSeq < where.pieceEndSeq.gte) {
      return false;
    }
  }
  if (where.productionOrder?.code) {
    if (item._order?.code !== where.productionOrder.code) return false;
  }
  if (Array.isArray(where.OR) && !where.OR.some((c: any) => matchesItem(item, c))) {
    return false;
  }
  return true;
}

function createInMemoryWorkshopPrisma() {
  const orders = new Map<string, Row>();
  const items = new Map<string, Row>();
  const offcuts = new Map<string, Row>();
  const profiles = new Map<string, Row>();
  const printLogs: Row[] = [];
  const scanLogs: Row[] = [];
  const customers = new Map<string, Row>([
    ['cust-1', { id: 'cust-1', firstName: 'آقای', lastName: 'رضایی', phones: [] }],
  ]);
  const workstations = [
    { id: 'ws-saw', code: 'SAW', name: 'برش', isActive: true, assignedUserId: null },
    { id: 'ws-edge', code: 'EDGE', name: 'لبه', isActive: true, assignedUserId: null },
    { id: 'ws-cnc', code: 'CNC', name: 'CNC', isActive: true, assignedUserId: null },
    { id: 'ws-assm', code: 'ASSM', name: 'مونتاژ', isActive: true, assignedUserId: null },
  ];
  let legacySeq = 600;
  let idCounter = 0;
  const nextId = (prefix: string) => `${prefix}-${++idCounter}`;

  const attachOrderToItem = (row: Row, include?: any) => {
    const out = clone(row);
    delete out._order;
    if (include?.productionOrder) {
      const ord = orders.get(row.productionOrderId);
      out.productionOrder = ord ? clone(ord) : null;
    }
    return out;
  };

  const prisma: any = {
    orders,
    items,
    offcuts,
    profiles,
    printLogs,
    scanLogs,
    $transaction: async (fn: (tx: any) => Promise<any>) => fn(prisma),
    $executeRaw: async () => 1,
    $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('nextval')) {
        const count = Number(values[0]) || 1;
        return Array.from({ length: count }, () => ({ code: String(legacySeq++) }));
      }
      if (sql.includes('UPDATE "ProductionOrder"') && sql.includes('"lastPieceNumber"')) {
        const add = Number(values[0]);
        const orderId = String(values[1]);
        const order = orders.get(orderId);
        if (!order) return [];
        order.lastPieceNumber = (order.lastPieceNumber || 0) + add;
        return [{ lastPieceNumber: order.lastPieceNumber }];
      }
      if (sql.includes('SELECT id FROM "ProductionOrder"')) {
        const orderId = String(values[0]);
        return orders.has(orderId) ? [{ id: orderId }] : [];
      }
      if (sql.includes('SELECT id FROM "CuttingListItem"')) {
        const partId = String(values[0]);
        return items.has(partId) ? [{ id: partId }] : [];
      }
      return [];
    },
    customer: {
      findUnique: async ({ where }: any) => {
        const c = customers.get(where.id);
        return c ? clone(c) : null;
      },
    },
    product: {
      findFirst: async () => null,
      create: async ({ data }: any) => ({ id: nextId('prod'), ...data }),
    },
    billOfMaterials: {
      findUnique: async () => null,
      findFirst: async () => null,
      create: async ({ data }: any) => ({ id: nextId('bom'), ...data }),
    },
    warehouse: {
      findFirst: async () => null,
    },
    workstation: {
      findUnique: async ({ where }: any) =>
        workstations.find((w) => w.code === where.code) ?? null,
      findFirst: async ({ where }: any) =>
        workstations.find((w) =>
          Array.isArray(where?.code?.in) ? where.code.in.includes(w.code) : w.code === where?.code,
        ) ?? null,
      findMany: async () => clone(workstations),
    },
    staffNotification: {
      create: async () => ({}),
      createMany: async () => ({}),
    },
    productionOrder: {
      findMany: async ({ where, include }: any = {}) => {
        let list = Array.from(orders.values());
        if (where?.code?.startsWith) {
          list = list.filter((o) => String(o.code).startsWith(where.code.startsWith));
        }
        if (where?.status?.in) {
          list = list.filter((o) => where.status.in.includes(o.status));
        }
        return list.map((o) => {
          const copy = clone(o);
          if (include?.cuttingListItems) {
            copy.cuttingListItems = Array.from(items.values())
              .filter((it) => it.productionOrderId === o.id)
              .map((it) => attachOrderToItem(it, {}));
          }
          return copy;
        });
      },
      findUnique: async ({ where, include }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        const copy = clone(o);
        if (include?.cuttingListItems) {
          copy.cuttingListItems = Array.from(items.values())
            .filter((it) => it.productionOrderId === o.id)
            .map((it) => attachOrderToItem(it, {}));
        }
        if (include?.scanLogs) copy.scanLogs = [];
        if (include?.stageUpdates) copy.stageUpdates = [];
        if (include?.installationOrders) copy.installationOrders = [];
        if (include?.contract) copy.contract = null;
        return copy;
      },
      findFirst: async ({ where }: any) => {
        const found = Array.from(orders.values()).find((o) => !where?.code || o.code === where.code);
        return found ? clone(found) : null;
      },
      create: async ({ data }: any) => {
        const { cuttingListItems, ...rest } = data;
        const order: Row = {
          id: nextId('ord'),
          lastPieceNumber: 0,
          customRoute: [],
          createdAt: new Date(),
          ...clone(rest),
        };
        orders.set(order.id, order);
        if (Array.isArray(cuttingListItems?.create)) {
          for (const row of cuttingListItems.create) {
            const item: Row = {
              id: nextId('part'),
              productionOrderId: order.id,
              printCount: 1,
              completedStations: [],
              createdAt: new Date(),
              ...clone(row),
            };
            items.set(item.id, item);
          }
        }
        return clone(order);
      },
      update: async ({ where, data, include }: any) => {
        const order = orders.get(where.id);
        if (!order) throw new Error('order not found');
        const { cuttingListItems, ...rest } = data;
        Object.assign(order, clone(rest));
        if (Array.isArray(cuttingListItems?.create)) {
          for (const row of cuttingListItems.create) {
            const item: Row = {
              id: nextId('part'),
              productionOrderId: order.id,
              printCount: 1,
              completedStations: [],
              createdAt: new Date(),
              ...clone(row),
            };
            items.set(item.id, item);
          }
        }
        const copy = clone(order);
        if (include?.cuttingListItems) {
          copy.cuttingListItems = Array.from(items.values())
            .filter((it) => it.productionOrderId === order.id)
            .map((it) => attachOrderToItem(it, {}));
        }
        return copy;
      },
    },
    cuttingListItem: {
      create: async ({ data }: any) => {
        for (const existing of items.values()) {
          if (existing.barcode === data.barcode) {
            throw new Error(`Unique constraint failed on barcode: ${data.barcode}`);
          }
        }
        const item: Row = {
          id: nextId('part'),
          printCount: 1,
          completedStations: [],
          createdAt: new Date(),
          ...clone(data),
        };
        items.set(item.id, item);
        return attachOrderToItem(item, {});
      },
      findUnique: async ({ where, include }: any) => {
        const found = Array.from(items.values()).find((it) =>
          where.id ? it.id === where.id : it.barcode === where.barcode,
        );
        return found ? attachOrderToItem(found, include) : null;
      },
      findUniqueOrThrow: async (args: any) => {
        const found = await prisma.cuttingListItem.findUnique(args);
        if (!found) throw new Error('not found');
        return found;
      },
      findFirst: async ({ where, include }: any) => {
        const found = Array.from(items.values())
          .map((it) => ({ ...it, _order: orders.get(it.productionOrderId) }))
          .find((it) => matchesItem(it, where));
        return found ? attachOrderToItem(found, include) : null;
      },
      findMany: async ({ where, include }: any = {}) => {
        const rows = Array.from(items.values()).filter((it) => matchesItem(it, where));
        return rows.map((r) => attachOrderToItem(r, include));
      },
      update: async ({ where, data }: any) => {
        const item = items.get(where.id);
        if (!item) throw new Error('part not found');
        const next = clone(data);
        if (next.printCount?.increment) {
          item.printCount = (item.printCount || 1) + next.printCount.increment;
          delete next.printCount;
        }
        Object.assign(item, next);
        return attachOrderToItem(item, {});
      },
      count: async ({ where }: any = {}) =>
        Array.from(items.values()).filter((it) => matchesItem(it, where)).length,
    },
    woodOrderProfile: {
      findMany: async ({ where }: any = {}) =>
        Array.from(profiles.values())
          .filter((p) => !where?.productionOrderId || p.productionOrderId === where.productionOrderId)
          .map(clone),
      findUnique: async ({ where }: any) => {
        const p = Array.from(profiles.values()).find((row) => row.barcode === where.barcode);
        return p ? clone(p) : null;
      },
      count: async ({ where }: any = {}) =>
        Array.from(profiles.values()).filter((p) => {
          if (where?.productionOrderId && p.productionOrderId !== where.productionOrderId) return false;
          if (where?.itemType === 'GLASS') return p.itemType === 'GLASS';
          if (where?.itemType?.not === 'GLASS') return p.itemType !== 'GLASS';
          return true;
        }).length,
      create: async ({ data }: any) => {
        const row = { id: nextId('prf'), createdAt: new Date(), ...clone(data) };
        profiles.set(row.id, row);
        return clone(row);
      },
      update: async ({ where, data }: any) => {
        const row = profiles.get(where.id);
        if (!row) throw new Error('profile not found');
        Object.assign(row, clone(data));
        return clone(row);
      },
    },
    woodOffcut: {
      findMany: async ({ where }: any = {}) =>
        Array.from(offcuts.values())
          .filter((o) => !where?.sourceOrderId || o.sourceOrderId === where.sourceOrderId)
          .map(clone),
      findUnique: async ({ where, include }: any) => {
        const found = Array.from(offcuts.values()).find((o) =>
          where.id ? o.id === where.id : o.barcode === where.barcode,
        );
        if (!found) return null;
        const copy = clone(found);
        if (include?.sourceOrder && found.sourceOrderId) {
          copy.sourceOrder = clone(orders.get(found.sourceOrderId) || null);
        }
        return copy;
      },
      findUniqueOrThrow: async (args: any) => {
        const res = await prisma.woodOffcut.findUnique(args);
        if (!res) throw new Error('offcut not found');
        return res;
      },
      count: async ({ where }: any = {}) =>
        Array.from(offcuts.values()).filter(
          (o) => !where?.sourceOrderId || o.sourceOrderId === where.sourceOrderId,
        ).length,
      create: async ({ data }: any) => {
        const row = { id: nextId('ofc'), createdAt: new Date(), updatedAt: new Date(), ...clone(data) };
        offcuts.set(row.id, row);
        return clone(row);
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const o of offcuts.values()) {
          if (where.id && o.id !== where.id) continue;
          if (where.barcode && o.barcode !== where.barcode) continue;
          if (Array.isArray(where.OR)) {
            const ok = where.OR.some(
              (c: any) =>
                c.status === o.status &&
                (!c.reservedForOrderId || c.reservedForOrderId === o.reservedForOrderId),
            );
            if (!ok) continue;
          }
          Object.assign(o, clone(data));
          count++;
        }
        return { count };
      },
    },
    partBarcodePrintLog: {
      findUnique: async ({ where }: any) => {
        const found = printLogs.find((l) => l.requestId === where.requestId);
        return found ? clone(found) : null;
      },
      findMany: async ({ where }: any) =>
        printLogs.filter((l) => !where?.partId || l.partId === where.partId).map(clone),
      count: async ({ where }: any) =>
        printLogs.filter(
          (l) =>
            (!where?.partId || l.partId === where.partId) &&
            (where?.pieceIndex == null || l.pieceIndex === where.pieceIndex),
        ).length,
      create: async ({ data }: any) => {
        const row = { id: nextId('plog'), printedAt: new Date(), ...clone(data) };
        printLogs.push(row);
        return clone(row);
      },
    },
    productionScanLog: {
      create: async ({ data }: any) => {
        const row = { id: nextId('slog'), scannedAt: new Date(), ...clone(data) };
        scanLogs.push(row);
        return clone(row);
      },
      findMany: async () => clone(scanLogs),
    },
  };
  return prisma;
}

describe('Per-order continuous piece codes, QR/row/legacy scans, and accessory prefixes', () => {
  let prisma: ReturnType<typeof createInMemoryWorkshopPrisma>;
  let service: WoodIndustryService;
  let tracking: WorkshopTrackingService;

  beforeEach(() => {
    prisma = createInMemoryWorkshopPrisma();
    service = new WoodIndustryService(
      prisma,
      { post: jest.fn() } as any,
      { broadcast: jest.fn() } as any,
      { execute: jest.fn() } as any,
    );
    tracking = new WorkshopTrackingService(prisma);
  });

  it('allocates continuous piece codes across rows (10+5 -> 001..010, 011..015) and continues when rows are added later', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      productType: 'CABINET',
      projectTitle: 'پروژه نیاوران',
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'بدنه',
          materialType: 'MDF سفید',
          lengthMm: 720,
          widthMm: 560,
          thicknessMm: 16,
          quantity: 10,
          grainDirection: 'LENGTHWISE',
          edgeL1: 'PVC 2mm',
        },
        {
          partName: 'درب',
          materialType: 'هایگلاس',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 16,
          quantity: 5,
          edgeL1: 'PVC 2mm',
          edgeL2: 'PVC 2mm',
          edgeW1: 'PVC 2mm',
          edgeW2: 'PVC 2mm',
        },
      ],
    });

    const prefix = orderCodePrefix();
    expect(order.code).toBe(`${prefix}C001`);
    expect(order.lastPieceNumber).toBe(15);

    const rows = await service.getCuttingList(order.id);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      barcode: `${order.code}-R01`,
      pieceStartSeq: 1,
      pieceEndSeq: 10,
      totalOrderPieces: 15,
    });
    expect(rows[0].pieceBarcodes).toHaveLength(10);
    expect(rows[0].pieceBarcodes[0]).toBe(`${order.code}-001`);
    expect(rows[0].pieceBarcodes[9]).toBe(`${order.code}-010`);

    expect(rows[1]).toMatchObject({
      barcode: `${order.code}-R02`,
      pieceStartSeq: 11,
      pieceEndSeq: 15,
      totalOrderPieces: 15,
    });
    expect(rows[1].pieceBarcodes).toEqual([
      `${order.code}-011`,
      `${order.code}-012`,
      `${order.code}-013`,
      `${order.code}-014`,
      `${order.code}-015`,
    ]);

    // Later addCuttingItem continues from 016 and -R03 without collisions
    const added = await service.addCuttingItem({
      productionOrderId: order.id,
      partName: 'طبقه اضافی',
      materialType: 'MDF سفید',
      lengthMm: 500,
      widthMm: 400,
      thicknessMm: 16,
      quantity: 3,
    });
    expect(added.barcode).toBe(`${order.code}-R03`);
    expect(added.pieceStartSeq).toBe(16);
    expect(added.pieceEndSeq).toBe(18);
    expect(added.pieceBarcodes).toEqual([
      `${order.code}-016`,
      `${order.code}-017`,
      `${order.code}-018`,
    ]);
    expect(prisma.orders.get(order.id)!.lastPieceNumber).toBe(18);
  });

  it('continues numbering via recordMeasurement and applyParametricBomToOrder on new-format orders', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      productType: 'DOOR',
      initialMaterials: { technicalReadinessStatus: 'NEEDS_MEASUREMENT' },
    });
    expect(order.intakeStage).toBe(IntakeStage.AWAITING_MEASUREMENT);

    const measured = await service.recordMeasurement(order.id, {
      technicalReadinessStatus: 'READY_DESIGN',
      cuttingRows: [
        { partName: 'لنگه درب', materialType: 'MDF', lengthMm: 2000, widthMm: 800, thicknessMm: 16, quantity: 4 },
      ],
    });
    expect(measured.lastPieceNumber).toBe(4);
    expect((measured as any).cuttingListItems[0]).toMatchObject({
      barcode: `${order.code}-R01`,
      pieceStartSeq: 1,
      pieceEndSeq: 4,
    });

    await service.applyParametricBomToOrder(order.id, {
      unitType: 'BASE_CABINET',
      widthMm: 800,
      heightMm: 720,
      depthMm: 550,
      quantity: 1,
      shelfCount: 1,
      doorCount: 2,
      drawerCount: 0,
    });
    const listAfterBom = await service.getCuttingList(order.id);
    expect(listAfterBom.length).toBeGreaterThan(1);
    expect(listAfterBom[1].barcode).toBe(`${order.code}-R02`);
    expect(listAfterBom[1].pieceStartSeq).toBe(5);
  });

  it('handles a 500-piece order and widens seamlessly past 1000 pieces', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      productType: 'CABINET',
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        { partName: 'قفسه بزرگ', materialType: 'MDF', lengthMm: 600, widthMm: 300, thicknessMm: 16, quantity: 300 },
        { partName: 'بدنه', materialType: 'MDF', lengthMm: 720, widthMm: 550, thicknessMm: 16, quantity: 200 },
      ],
    });

    expect(order.lastPieceNumber).toBe(500);
    const list = await service.getCuttingList(order.id);
    expect(list[0].pieceBarcodes[0]).toBe(`${order.code}-001`);
    expect(list[0].pieceBarcodes[299]).toBe(`${order.code}-300`);
    expect(list[1].pieceBarcodes[0]).toBe(`${order.code}-301`);
    expect(list[1].pieceBarcodes[199]).toBe(`${order.code}-500`);

    // Add 505 more pieces to verify 1000+ auto-widening
    const extra = await service.addCuttingItem({
      productionOrderId: order.id,
      partName: 'قطعه اضافی',
      materialType: 'MDF',
      lengthMm: 400,
      widthMm: 200,
      thicknessMm: 16,
      quantity: 505,
    });
    expect(extra.pieceStartSeq).toBe(501);
    expect(extra.pieceEndSeq).toBe(1005);
    expect(extra.pieceBarcodes[498]).toBe(`${order.code}-999`);
    expect(extra.pieceBarcodes[499]).toBe(`${order.code}-1000`);
    expect(extra.pieceBarcodes[504]).toBe(`${order.code}-1005`);
  });

  it('resolves 59C01K-007, row code -R01, JSON legacy QR, and legacy 600-7 in processShopFloorScan with single source of truth', async () => {
    // Seed a released new-format order 59C01K with 2 rows (10 + 5 = 15 pieces, or total 200)
    prisma.orders.set('ord-new', {
      id: 'ord-new',
      code: '59C01K',
      status: 'IN_PROGRESS',
      lastPieceNumber: 0,
      customerName: 'مشتری نیاوران',
      projectTitle: 'پروژه آشپزخانه',
      customRoute: ['SAW', 'EDGE', 'CNC', 'ASSM'],
      createdAt: new Date(),
    });
    const r1 = await service.addCuttingItem({
      productionOrderId: 'ord-new',
      partName: 'بدنه',
      materialType: 'MDF',
      lengthMm: 720,
      widthMm: 560,
      thicknessMm: 16,
      quantity: 10,
    });
    const r2 = await service.addCuttingItem({
      productionOrderId: 'ord-new',
      partName: 'درب',
      materialType: 'هایگلاس',
      lengthMm: 716,
      widthMm: 396,
      thicknessMm: 16,
      quantity: 5,
    });

    // 1. Direct scan of 59C01K-007 -> pieceIndex 7 of row 1, orderPieceSeq 7, totalOrderPieces 15
    const scan7 = await service.processShopFloorScan({
      barcode: '59C01K-007',
      stationCode: 'EDGE',
      operatorName: 'اپراتور لبه',
    });
    expect(scan7).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      pieceIndex: 7,
      pieceBarcode: '59C01K-007',
      orderPieceSeq: 7,
      totalOrderPieces: 15,
      orderCode: '59C01K',
    });
    expect(scan7.part.id).toBe(r1.id);

    // 2. Direct scan of 59C01K-012 -> pieceIndex 2 of row 2, orderPieceSeq 12
    const scan12 = await service.processShopFloorScan({
      barcode: '59C01K-012',
      stationCode: 'CNC',
      operatorName: 'اپراتور CNC',
    });
    expect(scan12).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      pieceIndex: 2,
      pieceBarcode: '59C01K-012',
      orderPieceSeq: 12,
      totalOrderPieces: 15,
    });
    expect(scan12.part.id).toBe(r2.id);

    // 3. Scan row code 59C01K-R01 (and lowercase)
    const scanRow = await service.processShopFloorScan({
      barcode: '59c01k-r01',
      stationCode: 'SAW',
      operatorName: 'اپراتور برش',
    });
    expect(scanRow).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      totalOrderPieces: 15,
    });
    expect(scanRow.pieceIndex).toBeUndefined();
    expect(scanRow.part.id).toBe(r1.id);

    // 4. Seed legacy order WOOD-1405-0001 with barcode '600' and 10 pieces
    prisma.orders.set('ord-legacy', {
      id: 'ord-legacy',
      code: 'WOOD-1405-0001',
      status: 'IN_PROGRESS',
      lastPieceNumber: 0,
      customRoute: ['SAW', 'EDGE'],
      createdAt: new Date(),
    });
    const legacyPart = await service.addCuttingItem({
      productionOrderId: 'ord-legacy',
      partName: 'قطعه قدیمی',
      materialType: 'MDF',
      lengthMm: 500,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 10,
    });
    expect(legacyPart.barcode).toBe('600');

    // 5. Legacy JSON 5x5 QR scan {"code":"600-7", ...}
    const scanLegacyJson = await service.processShopFloorScan({
      barcode: '{"code":"600-7","order":"WOOD-1405-0001","part":"قطعه قدیمی","dims":"500x300","next":"EDGE"}',
      stationCode: 'EDGE',
      operatorName: 'اپراتور لبه',
    });
    expect(scanLegacyJson).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      pieceIndex: 7,
      pieceBarcode: '600-7',
    });
    expect(scanLegacyJson.part.id).toBe(legacyPart.id);

    // 6. Legacy raw 600-7 scan
    const scanLegacyRaw = await service.processShopFloorScan({
      barcode: '600-7',
      stationCode: 'SAW',
      operatorName: 'اپراتور برش',
    });
    expect(scanLegacyRaw).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      pieceIndex: 7,
      pieceBarcode: '600-7',
    });

    // 7. JSON QR containing new code 59C01K-007
    const scanNewJson = await service.processShopFloorScan({
      barcode: '{"code":"59C01K-007"}',
      stationCode: 'ASSM',
      operatorName: 'اپراتور مونتاژ',
    });
    expect(scanNewJson).toMatchObject({
      pieceIndex: 7,
      pieceBarcode: '59C01K-007',
      orderPieceSeq: 7,
    });

    // 7b. Range fallback when pieceBarcodes is empty on a row with pieceStartSeq..pieceEndSeq
    prisma.items.set('part-range-only', {
      id: 'part-range-only',
      productionOrderId: 'ord-new',
      partName: 'قطعه رنج',
      materialType: 'MDF',
      lengthMm: 400,
      widthMm: 300,
      thicknessMm: 16,
      quantity: 3,
      barcode: '59C01K-R09',
      pieceStartSeq: 90,
      pieceEndSeq: 92,
      pieceBarcodes: [],
      pieceStatuses: [],
      completedStations: [],
      printCount: 1,
      createdAt: new Date(),
    });
    const scanRange = await service.processShopFloorScan({
      barcode: '59C01K-091',
      stationCode: 'EDGE',
      operatorName: 'اپراتور لبه',
    });
    expect(scanRange).toMatchObject({
      type: 'CUTTING_PART',
      isSuccess: true,
      pieceIndex: 2,
      orderPieceSeq: 91,
    });
    expect(scanRange.part.id).toBe('part-range-only');

    // 8. Single source of truth on reprintPartBarcode & WorkshopTrackingService.issuePieceLabel
    const reprinted = await service.reprintPartBarcode(r2.id, { pieceIndex: 2 });
    expect(reprinted.printData.barcode).toBe('59C01K-012');
    expect(reprinted.printData.orderPieceSeq).toBe(12);
    expect(reprinted.printData.totalOrderPieces).toBe(15);

    const issued = await tracking.issuePieceLabel(
      r2.id,
      {
        requestId: '11111111-1111-4111-8111-111111111111',
        pieceIndex: 2,
      },
      { userId: 'op-label-1', fullName: 'اپراتور لیبل' },
    );
    expect(issued.printData.barcode).toBe('59C01K-012');
    expect(issued.printData.orderPieceSeq).toBe(12);
    expect(issued.printData.totalOrderPieces).toBe(15);

    const labelsInfo = await tracking.partLabels(r2.id);
    expect(labelsInfo.pieces[1]).toMatchObject({
      pieceIndex: 2,
      orderPieceSeq: 12,
      barcode: '59C01K-012',
    });
  });

  it('uses order prefix for offcut (-F01), glass (-G01), profile (-P01) on new-format orders, preserves OFC-/GLS-/PRF- otherwise, and accepts them on scan/consume', async () => {
    prisma.orders.set('ord-new', {
      id: 'ord-new',
      code: '59C01K',
      status: 'IN_PROGRESS',
      lastPieceNumber: 0,
      totalMaterialCost: 5_000_000,
      totalCost: 8_000_000,
      customRoute: ['SAW', 'ASSM'],
      createdAt: new Date(),
    });
    prisma.orders.set('ord-legacy', {
      id: 'ord-legacy',
      code: 'WOOD-1405-0001',
      status: 'IN_PROGRESS',
      lastPieceNumber: 0,
      customRoute: ['SAW'],
      createdAt: new Date(),
    });

    const f1 = await service.createOffcut({
      materialType: 'MDF سفید',
      lengthMm: 900,
      widthMm: 500,
      thicknessMm: 16,
      sourceOrderId: 'ord-new',
    });
    const f2 = await service.createOffcut({
      materialType: 'MDF سفید',
      lengthMm: 800,
      widthMm: 450,
      thicknessMm: 16,
      sourceOrderId: 'ord-new',
    });
    const legacyOfc = await service.createOffcut({
      materialType: 'MDF سفید',
      lengthMm: 800,
      widthMm: 450,
      thicknessMm: 16,
      sourceOrderId: 'ord-legacy',
    });
    const standaloneOfc = await service.createOffcut({
      materialType: 'MDF سفید',
      lengthMm: 800,
      widthMm: 450,
      thicknessMm: 16,
    });

    expect(f1.barcode).toBe('59C01K-F01');
    expect(f2.barcode).toBe('59C01K-F02');
    expect(legacyOfc.barcode).toMatch(/^OFC-/);
    expect(standaloneOfc.barcode).toMatch(/^OFC-/);

    const g1 = await service.addWoodProfile({
      productionOrderId: 'ord-new',
      itemType: 'GLASS',
      title: 'شیشه سکوریت',
      dimensions: '500x700',
    });
    const p1 = await service.addWoodProfile({
      productionOrderId: 'ord-new',
      itemType: 'PROFILE',
      title: 'پروفیل آلومینیوم',
      dimensions: '2400mm',
    });
    const legacyProfile = await service.addWoodProfile({
      productionOrderId: 'ord-legacy',
      itemType: 'PROFILE',
      title: 'پروفیل قدیمی',
      dimensions: '2000mm',
    });

    expect(g1.barcode).toBe('59C01K-G01');
    expect(p1.barcode).toBe('59C01K-P01');
    expect(legacyProfile.barcode).toMatch(/^PRF-/);

    // Scan offcut, glass, profile in processShopFloorScan
    const scanOffcut = await service.processShopFloorScan({
      barcode: '59C01K-F01',
      stationCode: 'SAW',
      operatorName: 'اپراتور برش',
    });
    expect(scanOffcut).toMatchObject({ type: 'OFFCUT', isSuccess: true, orderCode: '59C01K' });

    const scanGlass = await service.processShopFloorScan({
      barcode: '59c01k-g01',
      stationCode: 'ASSM',
      operatorName: 'اپراتور مونتاژ',
    });
    expect(scanGlass).toMatchObject({ type: 'PROFILE_GLASS', isSuccess: true });

    // Consume offcut with new-format barcode (case-insensitive)
    const consumed = await service.consumeOffcut(f1.id, {
      barcode: '59c01k-f01',
      consumedInOrderId: 'ord-new',
    });
    expect(consumed.status).toBe('CONSUMED');
    expect(consumed.barcode).toBe('59C01K-F01');
  });

  it('includes complete order & item metadata in getOrderById, getCuttingList, and getStationQueue', async () => {
    const order = await service.createWoodProductionOrder({
      customerId: 'cust-1',
      productType: 'CABINET',
      customerName: 'آقای رضایی',
      projectTitle: 'کابینت نیاوران',
      customRoute: ['SAW', 'EDGE'],
      initialMaterials: { technicalReadinessStatus: 'READY_DESIGN' },
      cuttingRows: [
        {
          partName: 'درب راست',
          materialType: 'هایگلاس سفید',
          lengthMm: 716,
          widthMm: 396,
          thicknessMm: 16,
          quantity: 3,
          grainDirection: 'LENGTHWISE',
          edgeL1: 'PVC 2mm',
          edgeL2: 'PVC 2mm',
          edgeW1: 'PVC 1mm',
          edgeW2: 'بدون نوار',
          designSnapshot: {
            templateCode: 'KD-DOOR-PLAIN',
            templateVersion: '1.0.0',
            partKey: 'door',
            geometry: { widthMm: 396, heightMm: 716 },
            cncOps: [],
            installMeta: { unitName: 'یونیت ۱', leafSide: 'RIGHT', installPosition: 'بالای سینک' },
          },
        },
      ],
    });
    await prisma.productionOrder.update({
      where: { id: order.id },
      data: { status: 'IN_PROGRESS' },
    });

    const detail = await service.getOrderById(order.id);
    expect(detail).toMatchObject({
      code: order.code,
      customerName: 'آقای رضایی',
      projectTitle: 'کابینت نیاوران',
      lastPieceNumber: 3,
      totalOrderPieces: 3,
    });
    expect(detail.cuttingListItems[0]).toMatchObject({
      barcode: `${order.code}-R01`,
      pieceBarcodes: [`${order.code}-001`, `${order.code}-002`, `${order.code}-003`],
      grainDirection: 'LENGTHWISE',
      thicknessMm: 16,
      materialType: 'هایگلاس سفید',
      edgeL1: 'PVC 2mm',
      edgeL2: 'PVC 2mm',
      edgeW1: 'PVC 1mm',
      edgeW2: 'بدون نوار',
    });
    expect((detail.cuttingListItems[0].pieceStatuses as any[])[0].pieceBarcode).toBe(`${order.code}-001`);
    expect((detail.cuttingListItems[0].designSnapshot as any).installMeta.unitName).toBe('یونیت ۱');

    const cuttingList = await service.getCuttingList(order.id);
    expect(cuttingList).toHaveLength(1);
    expect(cuttingList[0]).toMatchObject({
      totalOrderPieces: 3,
      productionOrder: {
        code: order.code,
        customerName: 'آقای رضایی',
        projectTitle: 'کابینت نیاوران',
        lastPieceNumber: 3,
      },
    });

    const queue = await service.getStationQueue('SAW');
    expect(queue.orders).toHaveLength(1);
    expect(queue.orders[0]).toMatchObject({
      code: order.code,
      customerName: 'آقای رضایی',
      projectTitle: 'کابینت نیاوران',
      totalOrderPieces: 3,
    });
    expect(queue.orders[0].cuttingListItems[0].pieceBarcodes).toHaveLength(3);
  });
});
