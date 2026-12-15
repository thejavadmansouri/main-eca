import { BadRequestException, ConflictException } from '@nestjs/common';
import { aggregateOrderPieceMetrics } from './station-registry';
import { WoodIndustryService } from './wood-industry.service';

interface MockOrder {
  id: string;
  code: string;
  bomId: string;
  status: string;
  currentStage: string | null;
  progressPercent: number;
  actualMinutes: number;
  isPaused: boolean;
  customRoute: string[];
  lastPieceNumber: number;
  initialMaterials?: unknown;
}

function createInMemoryAssemblyPrisma() {
  const orders = new Map<string, MockOrder>();
  const items = new Map<string, any>();
  const bindings = new Map<string, any>();
  const handoverLogs: any[] = [];
  const scanLogs: any[] = [];
  const bomItems: any[] = [];
  let rowSeq = 10;
  let bindingSeq = 1;

  // شبیه‌سازی قفل ترتیبی ردیف در سطح تراکنش همزمان
  const locks = new Map<string, Promise<void>>();
  const acquireLock = async (key: string) => {
    while (locks.has(key)) {
      await locks.get(key);
    }
    let release!: () => void;
    const gate = new Promise<void>((res) => {
      release = res;
    });
    locks.set(key, gate);
    return () => {
      locks.delete(key);
      release();
    };
  };

  const db: any = {
    orders,
    items,
    bindings,
    handoverLogs,
    scanLogs,
    bomItems,
  };

  const makeTx = (heldLocks: Array<() => void>) => {
    const tx: any = {
      productionOrder: {
        findUnique: jest.fn(async ({ where }: any) => {
          const order = orders.get(where.id);
          if (!order) return null;
          return {
            ...order,
            cuttingListItems: Array.from(items.values()).filter(
              (i) => i.productionOrderId === order.id,
            ),
          };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = orders.get(where.id);
          if (!cur) throw new Error('Order not found');
          const next = { ...cur, ...data };
          orders.set(where.id, next);
          return next;
        }),
      },
      cuttingListItem: {
        findUnique: jest.fn(async ({ where }: any) => {
          const it = items.get(where.id);
          return it ? JSON.parse(JSON.stringify(it)) : null;
        }),
        findMany: jest.fn(async ({ where }: any = {}) => {
          return Array.from(items.values())
            .filter((it) => {
              if (!where) return true;
              if (where.productionOrderId && it.productionOrderId !== where.productionOrderId) {
                return false;
              }
              if (where.partKind && it.partKind !== where.partKind) return false;
              return true;
            })
            .map((it) => JSON.parse(JSON.stringify(it)));
        }),
        create: jest.fn(async ({ data }: any) => {
          const id = data.id || `item-${++rowSeq}`;
          const row = {
            id,
            createdAt: new Date(),
            updatedAt: new Date(),
            completedStations: [],
            isCut: false,
            isEdged: false,
            isCncDone: false,
            isAssembled: false,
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
        findMany: jest.fn(async ({ where }: any = {}) => {
          return Array.from(bindings.values())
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
            .map((b) => ({ ...b }));
        }),
        findFirst: jest.fn(async ({ where }: any = {}) => {
          const list = await tx.assemblyPieceBinding.findMany({ where });
          return list[0] ?? null;
        }),
        create: jest.fn(async ({ data }: any) => {
          const isActive =
            data.status === 'RESERVED' || data.status === 'CONSUMED_IN_ASSEMBLY';
          if (isActive) {
            for (const existing of bindings.values()) {
              const exActive =
                existing.status === 'RESERVED' || existing.status === 'CONSUMED_IN_ASSEMBLY';
              if (!exActive) continue;
              if (
                data.childPieceBarcode &&
                existing.childPieceBarcode === data.childPieceBarcode
              ) {
                const err: any = new Error('Unique constraint failed on active childPieceBarcode');
                err.code = 'P2002';
                throw err;
              }
              if (
                data.slotId &&
                existing.parentPieceBarcode === data.parentPieceBarcode &&
                existing.slotId === data.slotId
              ) {
                const err: any = new Error('Unique constraint failed on active slotId');
                err.code = 'P2002';
                throw err;
              }
            }
          }
          const id = `bind-${bindingSeq++}`;
          const row = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
          bindings.set(id, row);
          return { ...row };
        }),
        update: jest.fn(async ({ where, data }: any) => {
          const cur = bindings.get(where.id);
          if (!cur) throw new Error('Binding not found');
          const next = { ...cur, ...data, updatedAt: new Date() };
          const isActive =
            next.status === 'RESERVED' || next.status === 'CONSUMED_IN_ASSEMBLY';
          if (isActive) {
            for (const existing of bindings.values()) {
              if (existing.id === where.id) continue;
              const exActive =
                existing.status === 'RESERVED' || existing.status === 'CONSUMED_IN_ASSEMBLY';
              if (!exActive) continue;
              if (
                next.childPieceBarcode &&
                existing.childPieceBarcode === next.childPieceBarcode
              ) {
                const err: any = new Error('Unique constraint failed on active childPieceBarcode');
                err.code = 'P2002';
                throw err;
              }
              if (
                next.slotId &&
                existing.parentPieceBarcode === next.parentPieceBarcode &&
                existing.slotId === next.slotId
              ) {
                const err: any = new Error('Unique constraint failed on active slotId');
                err.code = 'P2002';
                throw err;
              }
            }
          }
          bindings.set(where.id, next);
          return { ...next };
        }),
      },
      workstation: {
        findFirst: jest.fn(async () => null),
        findMany: jest.fn(async () => [
          { code: 'SAW', name: 'برش', isActive: true, sortOrder: 0 },
          { code: 'CNC', name: 'CNC', isActive: true, sortOrder: 3 },
          { code: 'ASSM', name: 'مونتاژ', isActive: true, sortOrder: 12 },
          { code: 'VENEER_PRESS', name: 'پرس روکش', isActive: true, sortOrder: 1 },
          { code: 'TRIM', name: 'برش نهایی / تریم', isActive: true, sortOrder: 9 },
          { code: 'PAINT', name: 'رنگ', isActive: true, sortOrder: 10 },
          { code: 'QC_PACK', name: 'بسته‌بندی', isActive: true, sortOrder: 13 },
        ]),
      },
      woodOffcut: {
        findMany: jest.fn(async () => []),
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
        if (/workshop_piece_code_seq/i.test(sql)) {
          return [{ code: `PC-${++rowSeq}` }];
        }
        if (/UPDATE\s+"ProductionOrder"/i.test(sql) && /lastPieceNumber/i.test(sql)) {
          const inc = Number(values[0]);
          const orderId = String(values[1]);
          const o = orders.get(orderId);
          if (!o) return [];
          o.lastPieceNumber += inc;
          return [{ lastPieceNumber: o.lastPieceNumber }];
        }
        if (/FROM\s+"ProductionOrder".*FOR UPDATE/i.test(sql)) {
          const o = orders.get(String(values[0]));
          return o ? [{ ...o }] : [];
        }
        if (/FROM\s+"CuttingListItem".*FOR UPDATE/i.test(sql)) {
          const id = String(values[0]);
          heldLocks.push(await acquireLock(`item:${id}`));
          const it = items.get(id);
          return it ? [JSON.parse(JSON.stringify(it))] : [];
        }
        return [];
      }),
    };
    return tx;
  };

  const prisma: any = {
    productionOrder: {
      findUnique: jest.fn(async (args: any) => makeTx([]).productionOrder.findUnique(args)),
      update: jest.fn(async (args: any) => makeTx([]).productionOrder.update(args)),
    },
    cuttingListItem: {
      findUnique: jest.fn(async (args: any) => makeTx([]).cuttingListItem.findUnique(args)),
      findMany: jest.fn(async (args: any) => makeTx([]).cuttingListItem.findMany(args)),
      create: jest.fn(async (args: any) => makeTx([]).cuttingListItem.create(args)),
      update: jest.fn(async (args: any) => makeTx([]).cuttingListItem.update(args)),
    },
    workstation: {
      findFirst: jest.fn(async () => null),
      findMany: jest.fn(async () => makeTx([]).workstation.findMany()),
    },
    woodOffcut: {
      findMany: jest.fn(async () => []),
    },
    assemblyPieceBinding: {
      findMany: jest.fn(async (args: any) => makeTx([]).assemblyPieceBinding.findMany(args)),
      findFirst: jest.fn(async (args: any) => makeTx([]).assemblyPieceBinding.findFirst(args)),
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
      const heldLocks: Array<() => void> = [];
      try {
        const tx = makeTx(heldLocks);
        return await fn(tx);
      } finally {
        for (const release of heldLocks.reverse()) release();
      }
    }),
    _db: db,
  };

  return prisma;
}

describe('1B.3 Physical-piece SUB_ASSEMBLY lifecycle, concurrency & post-assembly defects', () => {
  let prisma: ReturnType<typeof createInMemoryAssemblyPrisma>;
  let service: WoodIndustryService;

  beforeEach(() => {
    prisma = createInMemoryAssemblyPrisma();
    service = new WoodIndustryService(prisma as any, {} as any, {} as any, {} as any);

    prisma._db.orders.set('ord-sub-1', {
      id: 'ord-sub-1',
      code: '59C001',
      bomId: 'bom-sub-1',
      status: 'IN_PROGRESS',
      currentStage: 'SAW',
      progressPercent: 0,
      actualMinutes: 0,
      isPaused: false,
      customRoute: ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      lastPieceNumber: 10,
    });
  });

  function seedStrictAssemblyFixture() {
    // 2 فرزند فیزیکی + 1 زیرمجموعه با STRICT_SLOT_BINDING
    prisma._db.items.set('child-1', {
      id: 'child-1',
      productionOrderId: 'ord-sub-1',
      partName: 'کلاف چپ',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 2000,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 1,
      partKind: 'COMPONENT',
      sheetNestable: true,
      materialCostExempt: false,
      barcode: '59C001-R1',
      pieceBarcodes: ['59C001-001'],
      currentStationCode: 'ASSM',
      status: 'PENDING',
      completedStations: ['SAW'],
      pieceStatuses: [
        {
          index: 1,
          pieceBarcode: '59C001-001',
          currentStationCode: 'ASSM',
          status: 'PENDING',
          completedStations: ['SAW'],
          customWorkflowSteps: ['SAW', 'ASSM'],
        },
      ],
    });

    prisma._db.items.set('child-2', {
      id: 'child-2',
      productionOrderId: 'ord-sub-1',
      partName: 'مغزی CNC',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 1800,
      widthMm: 600,
      thicknessMm: 16,
      quantity: 1,
      partKind: 'COMPONENT',
      sheetNestable: true,
      materialCostExempt: false,
      barcode: '59C001-R2',
      pieceBarcodes: ['59C001-002'],
      currentStationCode: 'ASSM',
      status: 'PENDING',
      completedStations: ['CNC'],
      pieceStatuses: [
        {
          index: 1,
          pieceBarcode: '59C001-002',
          currentStationCode: 'ASSM',
          status: 'PENDING',
          requiresCnc: true,
          completedStations: ['CNC'],
          customWorkflowSteps: ['CNC', 'ASSM'],
        },
      ],
    });

    prisma._db.items.set('asm-1', {
      id: 'asm-1',
      productionOrderId: 'ord-sub-1',
      partName: 'بدنه درب تمام‌چوب مونتاژشده',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 2100,
      widthMm: 900,
      thicknessMm: 16,
      quantity: 1,
      partKind: 'SUB_ASSEMBLY',
      sheetNestable: false,
      materialCostExempt: true,
      barcode: '59C001-R3',
      pieceBarcodes: ['59C001-003'],
      currentStationCode: 'ASSM',
      status: 'WAITING_COMPONENTS',
      completedStations: [],
      designSnapshot: {
        assemblySpec: {
          bindingMode: 'STRICT_SLOT_BINDING',
          slots: [
            { slotId: 'SLOT_FRAME_L', expectedChildBarcode: '59C001-001' },
            { slotId: 'SLOT_CORE', expectedChildBarcode: '59C001-002' },
          ],
        },
      },
      pieceStatuses: [
        {
          index: 1,
          pieceBarcode: '59C001-003',
          currentStationCode: 'ASSM',
          status: 'WAITING_COMPONENTS',
          completedStations: [],
          customWorkflowSteps: ['ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
          preserveExplicitOrder: true,
        },
      ],
    });

    prisma._db.bindings.set('bind-init-1', {
      id: 'bind-init-1',
      productionOrderId: 'ord-sub-1',
      parentItemId: 'asm-1',
      parentPieceIndex: 1,
      parentPieceBarcode: '59C001-003',
      childItemId: 'child-1',
      childPieceIndex: 1,
      childPieceBarcode: '59C001-001',
      bindingMode: 'STRICT_SLOT_BINDING',
      slotId: 'SLOT_FRAME_L',
      status: 'RESERVED',
    });
    prisma._db.bindings.set('bind-init-2', {
      id: 'bind-init-2',
      productionOrderId: 'ord-sub-1',
      parentItemId: 'asm-1',
      parentPieceIndex: 1,
      parentPieceBarcode: '59C001-003',
      childItemId: 'child-2',
      childPieceIndex: 1,
      childPieceBarcode: '59C001-002',
      bindingMode: 'STRICT_SLOT_BINDING',
      slotId: 'SLOT_CORE',
      status: 'RESERVED',
    });
  }

  it('supports STRICT_SLOT_BINDING, blocks premature departure from ASSM, transitions WAITING_COMPONENTS -> ASSEMBLED, and retains permanent parentAssemblyBarcode on children', async () => {
    seedStrictAssemblyFixture();

    // ۱) قبل از تکمیل هر دو قطعه، خروج زیرمجموعه از ASSM مسدود است
    await expect(
      service.processStationHandover({
        productionOrderId: 'ord-sub-1',
        partId: 'asm-1',
        pieceIndex: 1,
        fromStationCode: 'ASSM',
        toStationCode: 'VENEER_PRESS',
        status: 'ACCEPTED',
      }),
    ).rejects.toMatchObject({ response: { error: 'ASSEMBLY_WAITING_COMPONENTS' } });

    // ۲) اسکن اولین فرزند -> والد همچنان WAITING_COMPONENTS می‌ماند
    const firstBind = await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: '59C001-001',
      slotId: 'SLOT_FRAME_L',
    });
    expect(firstBind.parentStatus).toBe('WAITING_COMPONENTS');
    expect(firstBind.childStatus).toBe('CONSUMED_IN_ASSEMBLY');
    expect(firstBind.parentAssemblyBarcode).toBe('59C001-003');

    // ۳) اسکن تکراری Idempotent روی همان (والد، فرزند) بدون خطا برمی‌گردد
    const idem = await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: '59C001-001',
      slotId: 'SLOT_FRAME_L',
    });
    expect(idem.idempotent).toBe(true);

    // ۴) اسکن دومین فرزند -> والد ASSEMBLED شده و می‌تواند به VENEER_PRESS برود
    const secondBind = await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: '59C001-002',
      slotId: 'SLOT_CORE',
    });
    expect(secondBind.parentStatus).toBe('ASSEMBLED');
    expect(secondBind.assemblyReady).toBe(true);

    const child2Updated = prisma._db.items.get('child-2');
    expect(child2Updated.pieceStatuses[0].status).toBe('CONSUMED_IN_ASSEMBLY');
    expect(child2Updated.pieceStatuses[0].parentAssemblyBarcode).toBe('59C001-003');

    const handoverOut = await service.processStationHandover({
      productionOrderId: 'ord-sub-1',
      partId: 'asm-1',
      pieceIndex: 1,
      fromStationCode: 'ASSM',
      toStationCode: 'VENEER_PRESS',
      status: 'ACCEPTED',
    });
    expect(handoverOut.toStationCode).toBe('VENEER_PRESS');
    expect(prisma._db.items.get('asm-1').pieceStatuses[0].currentStationCode).toBe('VENEER_PRESS');
  });

  it('supports DYNAMIC_POOL_BINDING and rejects concurrent scans racing for the same physical piece with ConflictException', async () => {
    prisma._db.items.set('pool-child', {
      id: 'pool-child',
      productionOrderId: 'ord-sub-1',
      partName: 'ستون استاندارد',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 2000,
      widthMm: 100,
      thicknessMm: 16,
      quantity: 1,
      partKind: 'COMPONENT',
      barcode: '59C001-R1',
      pieceBarcodes: ['59C001-001'],
      currentStationCode: 'ASSM',
      status: 'PENDING',
      pieceStatuses: [
        {
          index: 1,
          pieceBarcode: '59C001-001',
          currentStationCode: 'ASSM',
          status: 'PENDING',
          completedStations: ['SAW'],
        },
      ],
    });

    for (const [id, barcode] of [
      ['asm-a', '59C001-010'],
      ['asm-b', '59C001-011'],
    ] as const) {
      prisma._db.items.set(id, {
        id,
        productionOrderId: 'ord-sub-1',
        partName: 'لنگه درب',
        materialType: 'MDF خام ۱۶ میل',
        lengthMm: 2100,
        widthMm: 900,
        thicknessMm: 16,
        quantity: 1,
        partKind: 'SUB_ASSEMBLY',
        sheetNestable: false,
        materialCostExempt: true,
        barcode: `${id}-row`,
        pieceBarcodes: [barcode],
        currentStationCode: 'ASSM',
        status: 'WAITING_COMPONENTS',
        designSnapshot: {
          assemblySpec: {
            bindingMode: 'DYNAMIC_POOL_BINDING',
            requiredChildrenCount: 1,
            allowedPartNames: ['ستون استاندارد'],
          },
        },
        pieceStatuses: [
          {
            index: 1,
            pieceBarcode: barcode,
            currentStationCode: 'ASSM',
            status: 'WAITING_COMPONENTS',
            completedStations: [],
            customWorkflowSteps: ['ASSM', 'VENEER_PRESS', 'QC_PACK'],
          },
        ],
      });
    }

    // اجرای همزمان دو اپراتور روی یک قطعه فیزیکی واحد
    const [r1, r2] = await Promise.allSettled([
      service.bindChildPieceToAssembly({
        productionOrderId: 'ord-sub-1',
        parentPieceBarcode: '59C001-010',
        childPieceBarcode: '59C001-001',
        bindingMode: 'DYNAMIC_POOL_BINDING',
      }),
      service.bindChildPieceToAssembly({
        productionOrderId: 'ord-sub-1',
        parentPieceBarcode: '59C001-011',
        childPieceBarcode: '59C001-001',
        bindingMode: 'DYNAMIC_POOL_BINDING',
      }),
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(rejected[0].reason.response?.error).toBe('PIECE_ALREADY_BOUND_TO_ASSEMBLY');
  });

  it('handles pre-assembly SCRAP_REMAKE by routing replacement to CNC (pieceRoute[0]), preserving old barcode history, and not double-counting piecesTotal', async () => {
    seedStrictAssemblyFixture();

    const remake = await service.processPreAssemblyScrapRemake({
      productionOrderId: 'ord-sub-1',
      partId: 'child-2',
      pieceIndex: 1,
      defectReason: 'CNC_ERROR',
      defectNotes: 'شکستگی شیار',
    });

    // مسیر child-2 از CNC شروع می‌شود (نه SAW!)
    expect(remake.replacementInitialStation).toBe('CNC');
    expect(remake.replacementItem.quantity).toBe(1);
    expect(remake.replacementItem.replacesPieceBarcode).toBe('59C001-002');
    expect(remake.replacementPieceBarcode).not.toBe('59C001-002');

    // بارکد آسیب‌دیده با وضعیت SCRAPPED و پرچم supersededByRemake حفظ می‌شود
    const oldChild = prisma._db.items.get('child-2');
    expect(oldChild.pieceStatuses[0].pieceBarcode).toBe('59C001-002');
    expect(oldChild.pieceStatuses[0].status).toBe('SCRAPPED');
    expect(oldChild.pieceStatuses[0].supersededByRemake).toBe(true);

    // شماره ۱ از ۱ برای replacementItem مجاز است و در processStationHandover خطای INVALID_PIECE_INDEX نمی‌دهد
    const moveReplaced = await service.processStationHandover({
      productionOrderId: 'ord-sub-1',
      partId: remake.replacementItem.id,
      pieceIndex: 1,
      fromStationCode: 'CNC',
      toStationCode: 'ASSM',
      status: 'ACCEPTED',
    });
    expect(moveReplaced.toStationCode).toBe('ASSM');

    // جمع کل قطعات در metrics نباید قطعه جایگزین‌شده را دوباره بشمارد (child-1 + replacement + asm-1 = 3)
    const allItems = Array.from(prisma._db.items.values()) as any[];
    const metrics = aggregateOrderPieceMetrics(
      allItems,
      ['SAW', 'CNC', 'ASSM', 'VENEER_PRESS', 'TRIM', 'PAINT', 'QC_PACK'],
      'ASSM',
      'IN_PROGRESS',
    );
    expect(metrics.piecesTotal).toBe(3);
  });

  it('handles all 3 post-assembly defect dispositions: REPAIR_ASSEMBLY, REPLACE_CHILD_PIECE, and SCRAP_REMAKE_ASSEMBLY', async () => {
    seedStrictAssemblyFixture();
    await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: '59C001-001',
      slotId: 'SLOT_FRAME_L',
    });
    await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: '59C001-002',
      slotId: 'SLOT_CORE',
    });
    await service.processStationHandover({
      productionOrderId: 'ord-sub-1',
      partId: 'asm-1',
      pieceIndex: 1,
      fromStationCode: 'ASSM',
      toStationCode: 'VENEER_PRESS',
      status: 'ACCEPTED',
    });

    // ۱) REPAIR_ASSEMBLY: بدون جدا کردن فرزندان، به ایستگاه هدف برای تعمیر برمی‌گردد
    const repairRes = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-sub-1',
      assemblyItemId: 'asm-1',
      assemblyPieceIndex: 1,
      disposition: 'REPAIR_ASSEMBLY',
      targetStationCode: 'VENEER_PRESS',
      defectReason: 'VENEER_BUBBLE',
    });
    expect(repairRes.disposition).toBe('REPAIR_ASSEMBLY');
    expect(repairRes.keptBindingsCount).toBe(2);
    expect(prisma._db.items.get('asm-1').pieceStatuses[0].status).toBe('REWORK');

    // ۲) REPLACE_CHILD_PIECE: والد به WAITING_COMPONENTS برمی‌گردد، اسلات آزاد/جایگزین می‌شود، و فرزند جدید از CNC می‌آید
    const replaceRes = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-sub-1',
      assemblyItemId: 'asm-1',
      assemblyPieceIndex: 1,
      disposition: 'REPLACE_CHILD_PIECE',
      childPieceBarcode: '59C001-002',
      defectReason: 'CORE_DAMAGE',
    });
    expect(replaceRes.disposition).toBe('REPLACE_CHILD_PIECE');
    expect(replaceRes.assemblyStatus).toBe('WAITING_COMPONENTS');
    expect(replaceRes.replacementInitialStation).toBe('CNC');
    expect(replaceRes.replacementChildItem.replacesPieceBarcode).toBe('59C001-002');
    expect(prisma._db.items.get('asm-1').pieceStatuses[0].currentStationCode).toBe('ASSM');

    // اسکن قطعه جایگزین در ASSM دوباره والد را ASSEMBLED می‌کند (بدون خطای P2002!)
    const rebind = await service.bindChildPieceToAssembly({
      productionOrderId: 'ord-sub-1',
      parentPieceBarcode: '59C001-003',
      childPieceBarcode: replaceRes.replacementChildBarcode!,
      slotId: 'SLOT_CORE',
    });
    expect(rebind.parentStatus).toBe('ASSEMBLED');
    expect(rebind.assemblyReady).toBe(true);

    // ۳) SCRAP_REMAKE_ASSEMBLY: کل زیرمجموعه و فرزندانش اسقاط و نمونه تازه تولید می‌شوند
    const scrapAll = await service.processPostAssemblyDefect({
      productionOrderId: 'ord-sub-1',
      assemblyItemId: 'asm-1',
      assemblyPieceIndex: 1,
      disposition: 'SCRAP_REMAKE_ASSEMBLY',
      defectReason: 'TOTAL_DAMAGE',
    });
    expect(scrapAll.disposition).toBe('SCRAP_REMAKE_ASSEMBLY');
    expect(prisma._db.items.get('asm-1').pieceStatuses[0].status).toBe('SCRAPPED');
    expect(scrapAll.replacementAssemblyItem.partKind).toBe('SUB_ASSEMBLY');
    expect(scrapAll.replacementAssemblyItem.replacesPieceBarcode).toBe('59C001-003');
    expect(scrapAll.replacementChildren).toHaveLength(2);
  });

  it('excludes SUB_ASSEMBLY / materialCostExempt rows from BOM material requirements and smart material estimator (no double billing)', async () => {
    seedStrictAssemblyFixture();

    await service.syncAutoBomItemsFromOrder(prisma, {
      id: 'ord-sub-1',
      bomId: 'bom-sub-1',
      status: 'IN_PROGRESS',
    });
    // child-1 (0.2m2) + child-2 (1.08m2) = 1.28m2؛ asm-1 (1.89m2) نباید اضافه شود!
    expect(prisma._db.bomItems).toHaveLength(1);
    const bomQty = prisma._db.bomItems[0].quantity;
    expect(bomQty).toBeLessThan(2);

    const estimate = await service.calculateSmartMaterialOptimization({
      sheetPriceRials: 12_000_000,
      cutPricePerSheet: 500_000,
      pvcPricePerMeter: 45_000,
      parts: [
        {
          id: 'c1',
          name: 'کلاف چپ',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 1000,
          widthMm: 500,
          thicknessMm: 16,
          quantity: 1,
          partKind: 'COMPONENT',
        },
        {
          id: 'asm',
          name: 'درب کامل مونتاژ',
          materialType: 'MDF خام ۱۶ میل',
          lengthMm: 2000,
          widthMm: 1000,
          thicknessMm: 16,
          quantity: 1,
          partKind: 'SUB_ASSEMBLY',
          sheetNestable: false,
          materialCostExempt: true,
        },
      ],
    });
    // فقط مساحت 0.5 مترمربع قطعه فرزند باید حساب شود نه 2.5 مترمربع!
    expect(estimate.summary.totalNetAreaSqM).toBeCloseTo(0.5, 3);
    expect(estimate.summary.totalPiecesCount).toBe(1);
  });

  it('excludes SUB_ASSEMBLY / materialCostExempt rows from getOrderShortageProcurement (strict Prisma select) and getOrderCosting', async () => {
    // جایگزینی پیاده‌سازی findUnique با اعمال دقیق select مثل Prisma واقعی
    const rawOrder = prisma._db.orders.get('ord-sub-1');
    const compItem = {
      id: 'c-cost-1',
      productionOrderId: 'ord-sub-1',
      partName: 'ستون برشی',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 2000,
      widthMm: 500, // 1.0 m2
      thicknessMm: 16,
      quantity: 1,
      edgeL1: 'PVC',
      edgeL2: null,
      edgeW1: null,
      edgeW2: null,
      partKind: 'COMPONENT',
      sheetNestable: true,
      materialCostExempt: false,
    };
    const subItem = {
      id: 'sub-cost-1',
      productionOrderId: 'ord-sub-1',
      partName: 'ستون مونتاژشده',
      materialType: 'MDF خام ۱۶ میل',
      lengthMm: 2000,
      widthMm: 1000, // 2.0 m2 — نباید حساب شود!
      thicknessMm: 16,
      quantity: 1,
      edgeL1: 'PVC',
      edgeL2: 'PVC',
      edgeW1: 'PVC',
      edgeW2: 'PVC',
      partKind: 'SUB_ASSEMBLY',
      sheetNestable: false,
      materialCostExempt: true,
    };
    prisma._db.items.set(compItem.id, compItem);
    prisma._db.items.set(subItem.id, subItem);

    const projectSelect = (row: Record<string, any>, select: Record<string, boolean>) => {
      const out: Record<string, any> = {};
      for (const [k, enabled] of Object.entries(select)) {
        if (enabled) out[k] = row[k];
      }
      return out;
    };

    prisma.productionOrder.findUnique.mockImplementation(async ({ where, include }: any) => {
      if (where.id !== rawOrder.id) return null;
      const items = [compItem, subItem].map((it) =>
        include?.cuttingListItems?.select ? projectSelect(it, include.cuttingListItems.select) : { ...it },
      );
      return {
        ...rawOrder,
        cuttingListItems: items,
        bom: include?.bom ? { id: rawOrder.bomId, code: 'BOM-1', quantity: 1, items: [] } : undefined,
        contract: include?.contract ? null : undefined,
        consumedOffcuts: include?.consumedOffcuts ? [] : undefined,
        paintBatches: include?.paintBatches ? [] : undefined,
        veneerConsumptions: include?.veneerConsumptions ? [] : undefined,
      };
    });
    prisma.inventory = { findMany: jest.fn(async () => []) };

    const procurement = await service.getOrderShortageProcurement('ord-sub-1');
    // اگر select شامل partKind/sheetNestable/materialCostExempt باشد، فقط ۱ م۲ (= ۱ ورق) محاسبه می‌شود؛ بدون آن ۳ م۲ (= ۲ ورق) می‌شد
    expect(procurement.items).toHaveLength(1);
    expect(procurement.items[0].requiredQty).toBe(1);

    const costing = await service.getOrderCosting('ord-sub-1');
    expect(costing.partsCount).toBe(1);
    expect(costing.totalAreaSqM).toBe(1);
    expect(costing.totalEdgeMeters).toBe(2);
  });
});
