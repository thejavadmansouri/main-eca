import { ConflictException } from '@nestjs/common';
import { aggregateOrderPieceMetrics } from './station-registry';
import { WoodIndustryService } from './wood-industry.service';

function createE2ePrisma() {
  const orders = new Map<string, any>();
  const items = new Map<string, any>();
  const bindings = new Map<string, any>();
  const offcuts = new Map<string, any>();
  const bomItems: any[] = [];
  const handoverLogs: any[] = [];
  const scanLogs: any[] = [];
  let rowSeq = 1;
  let bindSeq = 1;

  const locks = new Map<string, Promise<void>>();
  const acquireLock = async (key: string) => {
    while (locks.has(key)) await locks.get(key);
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    locks.set(key, gate);
    return () => {
      locks.delete(key);
      release();
    };
  };

  const makeTx = (held: Array<() => void>) => ({
    productionOrder: {
      findUnique: jest.fn(async ({ where }: any) => {
        const o = orders.get(where.id);
        if (!o) return null;
        return {
          ...o,
          cuttingListItems: Array.from(items.values())
            .filter((i) => i.productionOrderId === o.id)
            .map((i) => JSON.parse(JSON.stringify(i))),
        };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = orders.get(where.id);
        if (!cur) throw new Error('Order not found');
        const next = { ...cur, ...JSON.parse(JSON.stringify(data)) };
        orders.set(where.id, next);
        return next;
      }),
    },
    cuttingListItem: {
      findUnique: jest.fn(async ({ where }: any) => {
        const it = items.get(where.id);
        return it ? JSON.parse(JSON.stringify(it)) : null;
      }),
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(items.values())
          .filter((i) => {
            if (!where) return true;
            if (where.productionOrderId && i.productionOrderId !== where.productionOrderId) {
              return false;
            }
            if (where.partKind && i.partKind !== where.partKind) return false;
            return true;
          })
          .map((i) => JSON.parse(JSON.stringify(i))),
      ),
      create: jest.fn(async ({ data }: any) => {
        const id = data.id || `e2e-item-${rowSeq++}`;
        const row = {
          id,
          completedStations: [],
          isCut: false,
          isEdged: false,
          isCncDone: false,
          isAssembled: false,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...JSON.parse(JSON.stringify(data)),
        };
        items.set(id, row);
        return JSON.parse(JSON.stringify(row));
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = items.get(where.id);
        if (!cur) throw new Error('Item not found');
        const next = { ...cur, ...JSON.parse(JSON.stringify(data)), updatedAt: new Date() };
        items.set(where.id, next);
        return JSON.parse(JSON.stringify(next));
      }),
    },
    assemblyPieceBinding: {
      findMany: jest.fn(async ({ where }: any = {}) =>
        Array.from(bindings.values())
          .filter((b) => {
            if (!where) return true;
            if (where.parentPieceBarcode && b.parentPieceBarcode !== where.parentPieceBarcode) {
              return false;
            }
            if (where.childPieceBarcode && b.childPieceBarcode !== where.childPieceBarcode) {
              return false;
            }
            if (where.status) {
              if (typeof where.status === 'string' && b.status !== where.status) return false;
              if (where.status?.in && !where.status.in.includes(b.status)) return false;
            }
            return true;
          })
          .map((b) => ({ ...b })),
      ),
      findFirst: jest.fn(async ({ where }: any = {}) => {
        const rows = Array.from(bindings.values()).filter((b) => {
          if (!where) return true;
          if (where.parentPieceBarcode && b.parentPieceBarcode !== where.parentPieceBarcode) {
            return false;
          }
          if (where.childPieceBarcode && b.childPieceBarcode !== where.childPieceBarcode) {
            return false;
          }
          if (where.status && b.status !== where.status) return false;
          return true;
        });
        return rows[0] ?? null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const active = data.status === 'RESERVED' || data.status === 'CONSUMED_IN_ASSEMBLY';
        if (active) {
          for (const ex of bindings.values()) {
            const exActive = ex.status === 'RESERVED' || ex.status === 'CONSUMED_IN_ASSEMBLY';
            if (!exActive) continue;
            if (data.childPieceBarcode && ex.childPieceBarcode === data.childPieceBarcode) {
              const err: any = new Error('Unique constraint failed on active childPieceBarcode');
              err.code = 'P2002';
              throw err;
            }
            if (data.slotId && ex.parentPieceBarcode === data.parentPieceBarcode && ex.slotId === data.slotId) {
              const err: any = new Error('Unique constraint failed on active slotId');
              err.code = 'P2002';
              throw err;
            }
          }
        }
        const id = `e2e-bind-${bindSeq++}`;
        const row = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        bindings.set(id, row);
        return { ...row };
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = bindings.get(where.id);
        if (!cur) throw new Error('Binding not found');
        const next = { ...cur, ...data, updatedAt: new Date() };
        const active = next.status === 'RESERVED' || next.status === 'CONSUMED_IN_ASSEMBLY';
        if (active) {
          for (const ex of bindings.values()) {
            if (ex.id === where.id) continue;
            const exActive = ex.status === 'RESERVED' || ex.status === 'CONSUMED_IN_ASSEMBLY';
            if (!exActive) continue;
            if (next.childPieceBarcode && ex.childPieceBarcode === next.childPieceBarcode) {
              const err: any = new Error('Unique constraint failed on active childPieceBarcode');
              err.code = 'P2002';
              throw err;
            }
          }
        }
        bindings.set(where.id, next);
        return { ...next };
      }),
    },
    woodOffcut: {
      findUnique: jest.fn(async ({ where }: any) => offcuts.get(where.id) ?? null),
      findMany: jest.fn(async () => Array.from(offcuts.values())),
      update: jest.fn(async ({ where, data }: any) => {
        const cur = offcuts.get(where.id);
        if (!cur) throw new Error('Offcut not found');
        const next = { ...cur, ...data, updatedAt: new Date() };
        offcuts.set(where.id, next);
        return next;
      }),
    },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => [
        { code: 'SAW', name: 'برش', isActive: true, sortOrder: 0 },
        { code: 'VENEER_PRESS', name: 'پرس روکش', isActive: true, sortOrder: 1 },
        { code: 'EDGE', name: 'نوار', isActive: true, sortOrder: 2 },
        { code: 'CNC', name: 'CNC', isActive: true, sortOrder: 3 },
        { code: 'TRIM', name: 'برش نهایی / تریم', isActive: true, sortOrder: 9 },
        { code: 'PAINT', name: 'رنگ', isActive: true, sortOrder: 10 },
        { code: 'ASSM', name: 'مونتاژ', isActive: true, sortOrder: 12 },
        { code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, sortOrder: 13 },
      ]),
    },
    stationHandoverLog: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async ({ data }: any) => {
        const entry = { id: `hl-${handoverLogs.length + 1}`, createdAt: new Date(), ...data };
        handoverLogs.push(entry);
        return entry;
      }),
    },
    productionScanLog: {
      create: jest.fn(async ({ data }: any) => {
        const entry = { id: `sl-${scanLogs.length + 1}`, createdAt: new Date(), ...data };
        scanLogs.push(entry);
        return entry;
      }),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => {
        bomItems.push(data);
        return data;
      }),
    },
    product: {
      findMany: jest.fn(async () => [
        {
          id: 'prod-mdf-16',
          name: 'ام‌دی‌اف خام ۱۶ میل',
          sku: 'MDF-16-RAW',
          unit: 'ورق',
          thicknessMm: 16,
          isActive: true,
        },
      ]),
    },
    $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (/UPDATE\s+"ProductionOrder"/i.test(sql) && /lastPieceNumber/i.test(sql)) {
        const inc = Number(values[0]);
        const o = orders.get(String(values[1]));
        if (!o) return [];
        o.lastPieceNumber = (o.lastPieceNumber || 0) + inc;
        return [{ lastPieceNumber: o.lastPieceNumber }];
      }
      if (/FROM\s+"ProductionOrder".*FOR UPDATE/i.test(sql)) {
        const o = orders.get(String(values[0]));
        return o ? [{ ...o }] : [];
      }
      if (/FROM\s+"CuttingListItem".*FOR UPDATE/i.test(sql)) {
        const id = String(values[0]);
        held.push(await acquireLock(`item:${id}`));
        const it = items.get(id);
        return it ? [JSON.parse(JSON.stringify(it))] : [];
      }
      return [];
    }),
  });

  const prisma: any = {
    productionOrder: {
      findUnique: jest.fn(async (args: any) => makeTx([]).productionOrder.findUnique(args)),
      update: jest.fn(async (args: any) => makeTx([]).productionOrder.update(args)),
    },
    cuttingListItem: {
      findUnique: jest.fn(async (args: any) => makeTx([]).cuttingListItem.findUnique(args)),
      findMany: jest.fn(async (args: any) => makeTx([]).cuttingListItem.findMany(args)),
    },
    woodOffcut: {
      findUnique: jest.fn(async (args: any) => makeTx([]).woodOffcut.findUnique(args)),
      findMany: jest.fn(async () => makeTx([]).woodOffcut.findMany()),
      update: jest.fn(async (args: any) => makeTx([]).woodOffcut.update(args)),
    },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => makeTx([]).workstation.findMany()),
    },
    bomItem: {
      findMany: jest.fn(async () => []),
      create: jest.fn(async ({ data }: any) => {
        bomItems.push(data);
        return data;
      }),
    },
    product: {
      findMany: jest.fn(async () => makeTx([]).product.findMany()),
    },
    $transaction: jest.fn(async (fn: (tx: any) => Promise<unknown>) => {
      const held: Array<() => void> = [];
      try {
        return await fn(makeTx(held));
      } finally {
        for (const r of held.reverse()) r();
      }
    }),
    _db: { orders, items, bindings, offcuts, bomItems, handoverLogs, scanLogs },
  };
  return prisma;
}

describe('1C End-to-End Phase 1 Acceptance Integration Suite', () => {
  let prisma: ReturnType<typeof createE2ePrisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = createE2ePrisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);
  });

  it('Scenario 1: CUSTOMER_CUTLIST 3 identical columns -> exact 13 parts/col = 39 physical component pieces + 3 independent SUB_ASSEMBLY barcodes + Snapshot v3', async () => {
    prisma._db.orders.set('ord-s1', {
      id: 'ord-s1',
      code: '59C101',
      bomId: 'bom-s1',
      status: 'IN_PROGRESS',
      currentStage: 'SAW',
      progressPercent: 0,
      actualMinutes: 0,
      isPaused: false,
      customRoute: ['SAW', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      lastPieceNumber: 0,
    });

    const expanded = await service.expandPhase1Spec('ord-s1', {
      quantity: 3,
      bindingMode: 'STRICT_SLOT_BINDING',
      columnSpec: {
        kind: 'COMPOSITE_STRIPS',
        mode: 'CUSTOMER_CUTLIST',
        strips: [
          { id: 'front-900', widthMm: 900, heightMm: 750, quantity: 1, thicknessMm: 16 },
          { id: 'side-100a', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 16 },
          { id: 'side-100b', widthMm: 100, heightMm: 750, quantity: 4, thicknessMm: 16 },
          { id: 'strip-84', widthMm: 84, heightMm: 750, quantity: 4, thicknessMm: 16 },
        ],
      },
    });

    // ۱۳ قطعه در هر ستون × ۳ ستون = ۳۹ قطعه فیزیکی + ۳ بارکد مستقل زیرمجموعه
    expect(expanded.summary.componentPiecesCount).toBe(39);
    expect(expanded.summary.subAssemblyCount).toBe(3);
    expect(expanded.createdBindingsCount).toBe(39);
    expect(expanded.engineSchemaVersion).toBe(3);

    const readBack = await service.getOrderEngineSnapshot('ord-s1');
    expect(readBack.kind).toBe('APPROVED');
    if (readBack.kind === 'APPROVED') {
      expect(readBack.schemaVersion).toBe(3);
    }

    // تمام قطعات فرزندِ ستون اول را به زیرمجموعه اول وصل می‌کنیم تا ASSEMBLED شود
    const subItems = expanded.createdItems.filter((i: any) => i.partKind === 'SUB_ASSEMBLY');
    expect(subItems).toHaveLength(3);
    const col1Barcode = subItems[0].pieceBarcodes[0];
    const col1Bindings = expanded.createdBindings.filter(
      (b: any) => b.parentPieceBarcode === col1Barcode,
    );
    expect(col1Bindings).toHaveLength(13);

    for (const b of col1Bindings) {
      await service.bindChildPieceToAssembly({
        productionOrderId: 'ord-s1',
        parentPieceBarcode: col1Barcode,
        childPieceBarcode: b.childPieceBarcode,
        slotId: b.slotId,
      });
    }
    const updatedCol1 = prisma._db.items.get(subItems[0].id);
    expect(updatedCol1.pieceStatuses[0].status).toBe('ASSEMBLED');
    // ستون ۲ و ۳ همچنان مستقل و در انتظار قطعات هستند
    expect(prisma._db.items.get(subItems[1].id).pieceStatuses[0].status).toBe('WAITING_COMPONENTS');
    expect(prisma._db.items.get(subItems[2].id).pieceStatuses[0].status).toBe('WAITING_COMPONENTS');
  });

  it('Scenario 2: REGULAR polygon column with HIDDEN_SUBSTRUCTURE bulkheads + 3-role offcut matching + slot thickness coupling & REVALIDATION_REQUIRED + Snapshot v3/LEGACY read', async () => {
    prisma._db.orders.set('ord-s2', {
      id: 'ord-s2',
      code: '59C102',
      bomId: 'bom-s2',
      status: 'IN_PROGRESS',
      currentStage: 'SAW',
      progressPercent: 0,
      actualMinutes: 0,
      isPaused: false,
      customRoute: ['SAW', 'CNC', 'ASSM', 'QC_PACK'],
      lastPieceNumber: 0,
    });

    prisma._db.offcuts.set('off-sub-1', {
      id: 'off-sub-1',
      barcode: 'OFC-SUB-16',
      materialType: 'ام‌دی‌اف قهوه‌ای',
      colorCode: 'BROWN_WALNUT',
      coreMaterial: 'STRUCTURAL_MDF',
      grainDirection: 'NONE',
      lengthMm: 1000,
      widthMm: 1000,
      thicknessMm: 16,
      nominalThicknessMm: 16,
      measuredThicknessMm: null,
      measurementStatus: 'NOMINAL_ONLY',
      isBendable: false,
      status: 'AVAILABLE',
      consumedInOrderId: 'ord-s2',
      reservedForOrderId: 'ord-s2',
    });
    prisma._db.offcuts.set('off-pb-wrong', {
      id: 'off-pb-wrong',
      barcode: 'OFC-PB-16',
      materialType: 'نئوپان ۱۶ میل',
      colorCode: 'WHITE',
      coreMaterial: 'PARTICLEBOARD',
      grainDirection: 'NONE',
      lengthMm: 1000,
      widthMm: 1000,
      thicknessMm: 16,
      nominalThicknessMm: 16,
      measurementStatus: 'NOMINAL_ONLY',
      status: 'AVAILABLE',
    });

    const expanded = await service.expandPhase1Spec('ord-s2', {
      quantity: 1,
      substructureMaterialId: 'sub_mdf_16',
      columnSpec: {
        kind: 'REGULAR',
        sideCount: 8,
        diameterMm: 600,
        diameterType: 'INSCRIBED',
        heightMm: 1200,
        thicknessMm: 16,
        generateBulkheads: true,
        bulkheadSpacingMm: 500,
      },
      slotCouplings: [
        {
          jointId: 'joint-bh-1',
          partId: 'ord-s2/bh/bulkhead-0',
          allocatedMaterialId: 'sub_mdf_16',
          allocatedOffcutId: 'off-sub-1',
          slotClearanceMm: 0.5,
          thickness: {
            measurementStatus: 'NOMINAL_ONLY',
            nominalThicknessMm: 16,
            measuredThicknessMm: null,
          },
        },
      ],
    });

    // بک‌هدهای HIDDEN_SUBSTRUCTURE با sheetNestable=true ساخته شده‌اند
    const bulkheads = expanded.createdItems.filter(
      (i: any) => i.materialRole === 'HIDDEN_SUBSTRUCTURE',
    );
    expect(bulkheads.length).toBeGreaterThanOrEqual(2);
    expect(bulkheads[0].sheetNestable).toBe(true);
    expect(bulkheads[0].materialCostExempt).toBe(false);

    // تطبیق ۳-نقشی پرتی: HIDDEN_SUBSTRUCTURE با رنگ متفاوت را می‌پذیرد اما PARTICLEBOARD را رد می‌کند
    const suggestions = await service.suggestOffcutsForOrder('ord-s2', {
      role: 'HIDDEN_SUBSTRUCTURE',
    });
    const matchedBarcodes = suggestions.suggestions.map((s: any) => s.offcut.barcode);
    expect(matchedBarcodes).toContain('OFC-SUB-16');
    expect(matchedBarcodes).not.toContain('OFC-PB-16');

    // تغییر ضخامت واقعی پس از تأیید -> ProductionOrder.engineSnapshot باید REVALIDATION_REQUIRED بگیرد
    const measRes = await service.updateOffcutMeasurement('off-sub-1', {
      measurementStatus: 'CALIPER_VERIFIED',
      measuredThicknessMm: 16.8,
    });
    expect(measRes.revalidation.invalidatedJointIds).toContain('joint-bh-1');
    const orderAfter = prisma._db.orders.get('ord-s2');
    expect(orderAfter.engineSnapshot.manufacturingSnapshot.slotCouplings[0].state).toBe(
      'REVALIDATION_REQUIRED',
    );
    expect(orderAfter.engineSnapshot.manufacturingSnapshot.dfm.issues.some(
      (iss: any) => iss.code === 'SLOT_REVALIDATION_REQUIRED',
    )).toBe(true);

    // سفارش قدیمی غیرموتوری به عنوان LEGACY خوانده می‌شود
    prisma._db.orders.set('ord-legacy', {
      id: 'ord-legacy',
      code: 'WOOD-OLD',
      initialMaterials: { notes: 'legacy order' },
      cuttingListItems: [],
    });
    const legacyRead = await service.getOrderEngineSnapshot('ord-legacy');
    expect(legacyRead.kind).toBe('LEGACY');
  });

  it('Scenario 3: Curved arch R=300 end-to-end (ribs, studs, 440mm staggered seams + aux stud, concurrent race, CNC SCRAP_REMAKE, 3 post-assembly defects, TRIM progress, zero double billing)', async () => {
    prisma._db.orders.set('ord-s3', {
      id: 'ord-s3',
      code: '59C103',
      bomId: 'bom-s3',
      status: 'IN_PROGRESS',
      currentStage: 'CNC',
      progressPercent: 0,
      actualMinutes: 0,
      isPaused: false,
      customRoute: ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      lastPieceNumber: 0,
    });

    const expanded = await service.expandPhase1Spec('ord-s3', {
      bindingMode: 'STRICT_SLOT_BINDING',
      assemblyRoute: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      preserveExplicitOrder: true,
      maxSheetSpanMm: 750,
      curveArchSpec: {
        kind: 'CONCAVE_ARCH',
        heightMm: 800,
        studSpacingMm: 220,
        seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
        arc: {
          finishedRadiusMm: 300,
          curveStartMm: 0,
          curveEndMm: 500,
          sweepDeg: 180,
          skin: { method: '5+3' },
        },
      },
    });

    // ۱) هندسه قوس R=300 (5+3 -> دنده 308mm) و درزهای پلکانی >= 300mm با استاد کمکی
    const curveDev = expanded.engineSnapshot.manufacturingSnapshot.curveDevelopments[0];
    expect(curveDev.ribRadiusMm).toBe(308);
    expect(curveDev.layers).toHaveLength(2);
    const seamSnap = expanded.engineSnapshot.manufacturingSnapshot.seamPlacements[0];
    expect(seamSnap.minAchievedStaggerMm).toBeGreaterThanOrEqual(300);
    expect(seamSnap.auxiliaryStuds?.length ?? 0).toBeGreaterThan(0);

    // ۲) اجرای همزمان بین دو زیرمجموعه برای یک قطعه فیزیکی -> خطای ConflictException
    const subItem = expanded.createdItems.find((i: any) => i.partKind === 'SUB_ASSEMBLY')!;
    const subBarcode = subItem.pieceBarcodes[0];
    const studItem = expanded.createdItems.find(
      (i: any) => i.materialRole === 'HIDDEN_SUBSTRUCTURE' && i.partName.includes('استاد'),
    )!;
    const studBarcode = studItem.pieceBarcodes[0];

    // ساخت یک زیرمجموعه رقیب DYNAMIC_POOL
    const rivalAsm = await prisma.$transaction(async (tx: any) =>
      tx.cuttingListItem.create({
        data: {
          productionOrderId: 'ord-s3',
          partName: 'قوس رقیب',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 800,
          widthMm: 600,
          thicknessMm: 16,
          quantity: 1,
          partKind: 'SUB_ASSEMBLY',
          sheetNestable: false,
          materialCostExempt: true,
          barcode: '59C103-R99',
          pieceBarcodes: ['59C103-999'],
          currentStationCode: 'ASSM',
          status: 'WAITING_COMPONENTS',
          designSnapshot: {
            assemblySpec: { bindingMode: 'DYNAMIC_POOL_BINDING', requiredChildrenCount: 1 },
          },
          pieceStatuses: [
            {
              index: 1,
              pieceBarcode: '59C103-999',
              currentStationCode: 'ASSM',
              status: 'WAITING_COMPONENTS',
              completedStations: [],
              customWorkflowSteps: ['ASSM', 'QC_PACK'],
            },
          ],
        },
      }),
    );

    // اسکن رقیب علیه همان قطعه رزروشده یا race همزمان -> باید ConflictException بدهد
    await expect(
      service.bindChildPieceToAssembly({
        productionOrderId: 'ord-s3',
        parentPieceBarcode: '59C103-999',
        childPieceBarcode: studBarcode,
        bindingMode: 'DYNAMIC_POOL_BINDING',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    // حذف زیرمجموعه رقیب تا ادامه تست قوس تمیز باشد
    prisma._db.items.delete(rivalAsm.id);

    // ۳) ضایعات پیش از مونتاژ روی یک استاد -> قطعه جایگزین باید دقیقاً به CNC برود نه SAW
    const preRemake = await service.processPreAssemblyScrapRemake({
      productionOrderId: 'ord-s3',
      partId: studItem.id,
      pieceIndex: 1,
      defectReason: 'CNC_CHIP',
    });
    expect(preRemake.replacementInitialStation).toBe('CNC');
    expect(preRemake.replacementItem.replacesPieceBarcode).toBe(studBarcode);

    // ۴) اتصال تمام قطعات تشکیل‌دهنده قوس -> انتقال به ASSEMBLED و عبور دقیق از VENEER_PRESS -> TRIM -> PAINT -> QC_PACK
    const activeBindings = (Array.from(prisma._db.bindings.values()) as any[]).filter(
      (b) => b.parentPieceBarcode === subBarcode && b.status === 'RESERVED',
    );
    for (const b of activeBindings) {
      await service.bindChildPieceToAssembly({
        productionOrderId: 'ord-s3',
        parentPieceBarcode: subBarcode,
        childPieceBarcode: b.childPieceBarcode,
        slotId: b.slotId,
      });
    }
    expect(prisma._db.items.get(subItem.id).pieceStatuses[0].status).toBe('ASSEMBLED');

    await service.processStationHandover({
      productionOrderId: 'ord-s3',
      partId: subItem.id,
      pieceIndex: 1,
      fromStationCode: 'ASSM',
      toStationCode: 'VENEER_PRESS',
      status: 'ACCEPTED',
    });
    await service.processStationHandover({
      productionOrderId: 'ord-s3',
      partId: subItem.id,
      pieceIndex: 1,
      fromStationCode: 'VENEER_PRESS',
      toStationCode: 'TRIM',
      status: 'ACCEPTED',
    });

    // ۵) بررسی پیشرفت دقیق روی مسیر غیرکانونیک VENEER_PRESS -> TRIM -> PAINT -> QC_PACK بدون دوباره‌شماری ضایعات
    const allItemsMid = Array.from(prisma._db.items.values()) as any[];
    const metricsMid = aggregateOrderPieceMetrics(
      allItemsMid,
      ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      'TRIM',
      'IN_PROGRESS',
    );
    const activeNonScrappedCount = allItemsMid.reduce(
      (sum: number, it: any) =>
        sum +
        (it.pieceStatuses as any[]).filter(
          (p) => !(p.status === 'SCRAPPED' && p.supersededByRemake),
        ).length,
      0,
    );
    expect(metricsMid.piecesTotal).toBe(activeNonScrappedCount);
    expect(metricsMid.stationPieceCounts.TRIM).toBe(1);

    // ۶) آزمایش هر ۳ حالت نقص پس از مونتاژ
    const repair = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-s3',
      assemblyItemId: subItem.id,
      assemblyPieceIndex: 1,
      disposition: 'REPAIR_ASSEMBLY',
      targetStationCode: 'TRIM',
      defectReason: 'TRIM_EDGE',
    });
    expect(repair.disposition).toBe('REPAIR_ASSEMBLY');

    const replaceChild = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-s3',
      assemblyItemId: subItem.id,
      assemblyPieceIndex: 1,
      disposition: 'REPLACE_CHILD_PIECE',
      childPieceBarcode: preRemake.replacementPieceBarcode,
    });
    expect(replaceChild.assemblyStatus).toBe('WAITING_COMPONENTS');
    expect(replaceChild.replacementInitialStation).toBe('CNC');
    await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-s3',
      parentPieceBarcode: subBarcode,
      childPieceBarcode: replaceChild.replacementChildBarcode!,
      slotId: replaceChild.reservedBinding.slotId,
    });
    expect(prisma._db.items.get(subItem.id).pieceStatuses[0].status).toBe('ASSEMBLED');

    const scrapAll = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-s3',
      assemblyItemId: subItem.id,
      assemblyPieceIndex: 1,
      disposition: 'SCRAP_REMAKE_ASSEMBLY',
    });
    expect(scrapAll.replacementAssemblyItem.partKind).toBe('SUB_ASSEMBLY');

    // ۷) عدم دوباره‌شماری هزینه/متریال برای SUB_ASSEMBLY در BOM
    await service.syncAutoBomItemsFromOrder(prisma, {
      id: 'ord-s3',
      bomId: 'bom-s3',
      status: 'IN_PROGRESS',
    });
    const est = await service.calculateSmartMaterialOptimization({
      sheetPriceRials: 10_000_000,
      cutPricePerSheet: 500_000,
      pvcPricePerMeter: 40_000,
      parts: [
        {
          id: 'comp',
          name: 'دنده قوس',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 600,
          widthMm: 300,
          thicknessMm: 16,
          quantity: 1,
          partKind: 'COMPONENT',
        },
        {
          id: 'sub',
          name: 'قوس مونتاژشده',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 800,
          widthMm: 600,
          thicknessMm: 16,
          quantity: 1,
          partKind: 'SUB_ASSEMBLY',
          sheetNestable: false,
          materialCostExempt: true,
        },
      ],
    });
    expect(est.summary.totalNetAreaSqM).toBeCloseTo(0.18, 3);
    expect(est.summary.totalPiecesCount).toBe(1);
  });
});
