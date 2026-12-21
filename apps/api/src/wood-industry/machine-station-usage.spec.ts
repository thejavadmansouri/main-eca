import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { WoodIndustryService } from './wood-industry.service';
import {
  computePieceAreaSqM,
  computePieceStationMeters,
  computeUsageDeltaForUnit,
  doesMachineMatchStation,
  resolveBaseStationCode,
  resolveEffectiveMetersPerHour,
} from './machine-usage-calculator';

describe('machine-usage-calculator (pure helpers)', () => {
  it('computes SAW meters from rectangle perimeter and prefers snapshot cutLengthMm', () => {
    expect(computePieceStationMeters('SAW', { lengthMm: 800, widthMm: 600 })).toBe(2.8);
    expect(
      computePieceStationMeters('SAW', {
        lengthMm: 800,
        widthMm: 600,
        designSnapshot: { cutLengthMm: 4500 },
      }),
    ).toBe(4.5);
    expect(computePieceStationMeters('SAW', { lengthMm: 0, widthMm: 0 })).toBe(0);
  });

  it('computes EDGE meters for 2 sides, 4 sides, unbanded, and polygonEdgeSpecs', () => {
    expect(
      computePieceStationMeters('EDGE', {
        lengthMm: 1000,
        widthMm: 500,
        edgeL1: 'PVC 2mm',
        edgeW1: 'PVC 1mm',
      }),
    ).toBe(1.5);
    expect(
      computePieceStationMeters('EDGE', {
        lengthMm: 1000,
        widthMm: 500,
        edgeL1: 'PVC 2mm',
        edgeL2: 'PVC 2mm',
        edgeW1: 'PVC 2mm',
        edgeW2: 'PVC 2mm',
      }),
    ).toBe(3);
    expect(
      computePieceStationMeters('EDGE', {
        lengthMm: 1000,
        widthMm: 500,
        edgeL1: 'بدون نوار',
        edgeL2: '0mm',
        edgeW1: '',
        edgeW2: null,
      }),
    ).toBe(0);
    expect(
      computePieceStationMeters('EDGE', {
        lengthMm: 1000,
        widthMm: 500,
        designSnapshot: {
          polygonEdgeSpecs: [
            { edgeBandMm: 2, lengthMm: 750 },
            { edgeBandMm: 0, lengthMm: 600 },
            { edgeBandThicknessMm: 1, lengthMm: 450 },
          ],
        },
      }),
    ).toBe(1.2);
  });

  it('computes CNC, VENEER_PRESS, and MITER meters accurately', () => {
    expect(
      computePieceStationMeters('CNC', {
        lengthMm: 700,
        widthMm: 500,
        designSnapshot: { totalToolpathLengthMm: 6200 },
      }),
    ).toBe(6.2);
    expect(computePieceStationMeters('CNC', { lengthMm: 700, widthMm: 500 })).toBe(2.4);
    expect(computePieceStationMeters('VENEER_PRESS', { lengthMm: 2400, widthMm: 600 })).toBe(2.4);
    expect(
      computePieceStationMeters('MITER', {
        lengthMm: 800,
        widthMm: 400,
        designSnapshot: {
          polygonEdgeSpecs: [
            { miterAngle: 45, lengthMm: 800 },
            { miterAngle: 90, lengthMm: 400 },
          ],
        },
      }),
    ).toBe(0.8);
  });

  it('converts meters to usage delta for METERS and HOURS units', () => {
    expect(computeUsageDeltaForUnit(2.8, 'METERS', 120)).toBe(2.8);
    expect(computeUsageDeltaForUnit(2.8, 'HOURS', 100)).toBe(0.028);
    expect(computeUsageDeltaForUnit(0, 'HOURS', 100)).toBe(0);
    expect(computePieceAreaSqM({ lengthMm: 800, widthMm: 500 })).toBe(0.4);
    expect(resolveBaseStationCode('MCH-SAW-1', 'SAW')).toBe('SAW');
    expect(resolveEffectiveMetersPerHour('SAW', null)).toEqual({
      metersPerHour: 120,
      isDefault: true,
    });
    expect(resolveEffectiveMetersPerHour('SAW', 95)).toEqual({
      metersPerHour: 95,
      isDefault: false,
    });
  });

  it('matches only ACTIVE machines connected to a station', () => {
    expect(
      doesMachineMatchStation(
        { id: 'm1', code: 'SAW-1', status: 'ACTIVE', stationCode: 'SAW' },
        'CUTTING',
      ),
    ).toBe(true);
    expect(
      doesMachineMatchStation(
        { id: 'm2', code: 'SAW-2', status: 'DOWN', stationCode: 'SAW' },
        'SAW',
      ),
    ).toBe(false);
    expect(
      doesMachineMatchStation(
        { id: 'm3', code: 'SAW-3', status: 'ACTIVE', stationCode: 'CNC', workstationId: 'ws-saw' },
        'SAW',
        'ws-saw',
      ),
    ).toBe(true);
  });
});

describe('WoodIndustryService — station-driven machine & tool auto-accrual', () => {
  let service: WoodIndustryService;

  let machines: any[];
  let tools: any[];
  let machineEvents: any[];
  let toolEvents: any[];
  let orders: any[];
  let parts: any[];
  let handoverLogs: any[];
  let scanLogs: any[];
  let seq: number;

  const nextId = (prefix: string) => `${prefix}-${++seq}`;

  const mockPrisma: any = {
    $transaction: jest.fn((cb: any) => (typeof cb === 'function' ? cb(mockPrisma) : Promise.all(cb))),
    $queryRaw: jest.fn((strings: TemplateStringsArray, ...values: any[]) => {
      const sql = strings.join(' ');
      if (sql.includes('"ProductionOrder"')) {
        const order = orders.find((o) => o.id === values[0]);
        return Promise.resolve(order ? [{ ...order }] : []);
      }
      if (sql.includes('"CuttingListItem"')) {
        const part = parts.find((p) => p.id === values[0]);
        return Promise.resolve(part ? [{ ...part }] : []);
      }
      return Promise.resolve([]);
    }),
    workstation: {
      findUnique: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    productionOrder: {
      findUnique: jest.fn(({ where }: any) => {
        const o = orders.find((x) => x.id === where.id);
        if (!o) return Promise.resolve(null);
        return Promise.resolve({
          ...o,
          cuttingListItems: parts.filter((p) => p.productionOrderId === o.id),
        });
      }),
      findMany: jest.fn(({ where }: any = {}) =>
        Promise.resolve(
          orders
            .filter((o) => {
              if (where?.status?.in && !where.status.in.includes(o.status)) return false;
              if (where?.isPaused !== undefined && Boolean(o.isPaused) !== where.isPaused) return false;
              return true;
            })
            .map((o) => ({
              ...o,
              cuttingListItems: parts.filter((p) => p.productionOrderId === o.id),
            })),
        ),
      ),
      update: jest.fn(({ where, data }: any) => {
        const o = orders.find((x) => x.id === where.id);
        if (o) Object.assign(o, data);
        return Promise.resolve(o);
      }),
    },
    cuttingListItem: {
      findUnique: jest.fn(({ where }: any) => {
        const p = parts.find((x) => x.id === where.id);
        return Promise.resolve(p ? { ...p } : null);
      }),
      findMany: jest.fn(({ where }: any = {}) =>
        Promise.resolve(
          parts.filter((p) => !where?.productionOrderId || p.productionOrderId === where.productionOrderId),
        ),
      ),
      update: jest.fn(({ where, data }: any) => {
        const p = parts.find((x) => x.id === where.id);
        if (p) Object.assign(p, data);
        return Promise.resolve({ ...p });
      }),
    },
    stationHandoverLog: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(({ data }: any) => {
        const row = { id: nextId('hl'), createdAt: new Date(), ...data };
        handoverLogs.push(row);
        return Promise.resolve(row);
      }),
    },
    productionScanLog: {
      create: jest.fn(({ data }: any) => {
        const row = { id: nextId('sl'), scannedAt: new Date(), ...data };
        scanLogs.push(row);
        return Promise.resolve(row);
      }),
    },
    staffNotification: {
      create: jest.fn().mockResolvedValue({ id: 'n1' }),
      createMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    machine: {
      findMany: jest.fn(({ where }: any = {}) =>
        Promise.resolve(
          machines
            .filter((m) => {
              if (where?.status && typeof where.status === 'string' && m.status !== where.status) return false;
              if (where?.stationCode && m.stationCode !== where.stationCode) return false;
              return true;
            })
            .map((m) => ({ ...m, servicePlans: [], tools: tools.filter((t) => t.machineId === m.id), assets: [] })),
        ),
      ),
      findUnique: jest.fn(({ where }: any) => {
        const m = machines.find((x) => x.id === where.id);
        if (!m) return Promise.resolve(null);
        return Promise.resolve({
          ...m,
          servicePlans: [],
          serviceRuns: [],
          tools: tools.filter((t) => t.machineId === m.id),
          assets: [],
          events: machineEvents.filter((e) => e.machineId === m.id),
        });
      }),
      update: jest.fn(({ where, data }: any) => {
        const m = machines.find((x) => x.id === where.id);
        if (m && data.currentUsage?.increment !== undefined) {
          m.currentUsage += data.currentUsage.increment;
        }
        return Promise.resolve({ ...m });
      }),
    },
    machineServiceRun: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    machineEvent: {
      findFirst: jest.fn(({ where }: any) =>
        Promise.resolve(
          machineEvents.find((e) => e.machineId === where.machineId && e.sourceKey === where.sourceKey) ?? null,
        ),
      ),
      create: jest.fn(({ data }: any) => {
        const row = { id: nextId('me'), createdAt: new Date(), ...data };
        machineEvents.push(row);
        return Promise.resolve(row);
      }),
      groupBy: jest.fn(({ where }: any) => {
        const map = new Map<string, number>();
        for (const e of machineEvents) {
          if (where?.machineId?.in && !where.machineId.in.includes(e.machineId)) continue;
          if (where?.type && e.type !== where.type) continue;
          if (where?.sourceKey?.not === null && !e.sourceKey) continue;
          map.set(e.machineId, (map.get(e.machineId) ?? 0) + (e.amount ?? 0));
        }
        return Promise.resolve(Array.from(map.entries()).map(([machineId, sum]) => ({ machineId, _sum: { amount: sum } })));
      }),
    },
    workshopTool: {
      findMany: jest.fn(({ where }: any = {}) =>
        Promise.resolve(
          tools.filter((t) => {
            if (where?.machineId && t.machineId !== where.machineId) return false;
            if (where?.status?.in && !where.status.in.includes(t.status)) return false;
            return true;
          }),
        ),
      ),
      update: jest.fn(({ where, data }: any) => {
        const t = tools.find((x) => x.id === where.id);
        if (t) {
          if (data.currentUsage?.increment !== undefined) t.currentUsage += data.currentUsage.increment;
          if (data.status !== undefined) t.status = data.status;
        }
        return Promise.resolve({ ...t });
      }),
    },
    toolEvent: {
      findFirst: jest.fn(({ where }: any) =>
        Promise.resolve(
          toolEvents.find((e) => e.toolId === where.toolId && e.sourceKey === where.sourceKey) ?? null,
        ),
      ),
      create: jest.fn(({ data }: any) => {
        const row = { id: nextId('te'), createdAt: new Date(), ...data };
        toolEvents.push(row);
        return Promise.resolve(row);
      }),
    },
  };

  beforeEach(async () => {
    seq = 0;
    machines = [];
    tools = [];
    machineEvents = [];
    toolEvents = [];
    handoverLogs = [];
    scanLogs = [];
    orders = [
      {
        id: 'ord-1',
        code: 'WD-1405-001',
        status: 'IN_PROGRESS',
        isPaused: false,
        customRoute: ['SAW', 'EDGE', 'QC_PACK'],
        currentStage: 'SAW',
        progressPercent: 0,
        lastPieceNumber: 1,
      },
    ];
    parts = [
      {
        id: 'part-1',
        productionOrderId: 'ord-1',
        partName: 'دیواره چپ',
        materialType: 'MDF سفید',
        lengthMm: 800,
        widthMm: 600,
        thicknessMm: 16,
        quantity: 1,
        barcode: 'WD-1405-001-01',
        currentStationCode: 'SAW',
        completedStations: [],
        status: 'PENDING',
        edgeL1: 'PVC 2mm',
        edgeL2: 'بدون نوار',
        edgeW1: 'PVC 2mm',
        edgeW2: 'بدون نوار',
        pieceStatuses: [
          {
            index: 1,
            pieceBarcode: 'WD-1405-001-P01',
            currentStationCode: 'SAW',
            status: 'PENDING',
            completedStations: [],
          },
        ],
      },
    ];

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WoodIndustryService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
      ],
    }).compile();

    service = module.get(WoodIndustryService);
    jest.clearAllMocks();
  });

  it('accrues METERS on SAW machine and mounted tool, triggering NEEDS_SHARPENING when threshold reached', async () => {
    machines.push({
      id: 'mch-saw-1',
      code: 'SAW-01',
      name: 'پانل‌بر ۱',
      status: 'ACTIVE',
      stationCode: 'SAW',
      workstationId: null,
      currentUsage: 10,
      usageUnit: 'METERS',
      metersPerHour: 100,
      workstation: null,
    });
    tools.push({
      id: 'tool-bld-1',
      code: 'BLD-01',
      name: 'تیغ اره اصلی',
      machineId: 'mch-saw-1',
      status: 'ACTIVE',
      unit: 'METERS',
      currentUsage: 1498,
      maxThreshold: 1500,
    });

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      { userId: 'u1', fullName: 'مدیر کارگاه', role: 'MANAGER' },
    );

    // 2 * (800 + 600) / 1000 = 2.8 meters
    expect(machines[0].currentUsage).toBeCloseTo(12.8, 3);
    expect(machineEvents).toHaveLength(1);
    expect(machineEvents[0].sourceKey).toMatch(/^AUTO:HANDOVER:/);
    expect(tools[0].currentUsage).toBeCloseTo(1500.8, 3);
    expect(tools[0].status).toBe('NEEDS_SHARPENING');
    expect(toolEvents).toHaveLength(1);
  });

  it('converts meters to HOURS using custom metersPerHour and prevents double-counting if SAW already completed', async () => {
    machines.push({
      id: 'mch-saw-h',
      code: 'SAW-H1',
      name: 'پانل‌بر ساعتی',
      status: 'ACTIVE',
      stationCode: 'SAW',
      workstationId: null,
      currentUsage: 5,
      usageUnit: 'HOURS',
      metersPerHour: 100,
      workstation: null,
    });

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      { userId: 'u1', fullName: 'مدیر کارگاه', role: 'MANAGER' },
    );
    expect(machines[0].currentUsage).toBeCloseTo(5.028, 4);

    // Simulate piece returning with SAW already in completedStations (duplicate handover)
    parts[0].pieceStatuses[0].currentStationCode = 'SAW';
    parts[0].pieceStatuses[0].status = 'PENDING';
    parts[0].pieceStatuses[0].completedStations = ['SAW'];

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      { userId: 'u1', fullName: 'مدیر کارگاه', role: 'MANAGER' },
    );
    // No second accrual
    expect(machines[0].currentUsage).toBeCloseTo(5.028, 4);
    expect(machineEvents).toHaveLength(1);
  });

  it('splits meters 50/50 across two ACTIVE SAW machines (ignoring DOWN) and supports explicit machineId', async () => {
    machines.push(
      {
        id: 'saw-1',
        code: 'SAW-1',
        name: 'پانل‌بر ۱',
        status: 'ACTIVE',
        stationCode: 'SAW',
        currentUsage: 0,
        usageUnit: 'METERS',
        metersPerHour: 120,
        workstation: null,
      },
      {
        id: 'saw-2',
        code: 'SAW-2',
        name: 'پانل‌بر ۲',
        status: 'ACTIVE',
        stationCode: 'SAW',
        currentUsage: 0,
        usageUnit: 'METERS',
        metersPerHour: 120,
        workstation: null,
      },
      {
        id: 'saw-down',
        code: 'SAW-3',
        name: 'پانل‌بر خراب',
        status: 'DOWN',
        stationCode: 'SAW',
        currentUsage: 0,
        usageUnit: 'METERS',
        metersPerHour: 120,
        workstation: null,
      },
    );

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
      },
      { userId: 'u1', fullName: 'مدیر', role: 'MANAGER' },
    );

    expect(machines[0].currentUsage).toBeCloseTo(1.4, 3);
    expect(machines[1].currentUsage).toBeCloseTo(1.4, 3);
    expect(machines[2].currentUsage).toBe(0);

    // Explicit machineId attributes 100% to saw-2
    parts[0].pieceStatuses[0].currentStationCode = 'SAW';
    parts[0].pieceStatuses[0].status = 'REWORK';
    parts[0].pieceStatuses[0].completedStations = [];

    await service.processStationHandover(
      {
        productionOrderId: 'ord-1',
        partId: 'part-1',
        pieceIndex: 1,
        fromStationCode: 'SAW',
        toStationCode: 'EDGE',
        status: 'ACCEPTED',
        disposition: 'REWORK_ACCEPTED',
        machineId: 'saw-2',
      },
      { userId: 'u1', fullName: 'مدیر', role: 'MANAGER' },
    );

    expect(machines[0].currentUsage).toBeCloseTo(1.4, 3);
    expect(machines[1].currentUsage).toBeCloseTo(4.2, 3);
  });

  it('exposes accurate live stationWorkload on getMachine and getMachines', async () => {
    machines.push({
      id: 'saw-1',
      code: 'SAW-1',
      name: 'پانل‌بر ۱',
      status: 'ACTIVE',
      stationCode: 'SAW',
      currentUsage: 10.5,
      usageUnit: 'HOURS',
      metersPerHour: 100,
      workstation: null,
    });
    machineEvents.push(
      { id: 'ev-auto', machineId: 'saw-1', type: 'USAGE', amount: 2.5, sourceKey: 'AUTO:HANDOVER:x' },
      { id: 'ev-manual', machineId: 'saw-1', type: 'USAGE', amount: 8, sourceKey: null },
    );

    const detail = await service.getMachine('saw-1');
    expect(detail.stationWorkload).toMatchObject({
      stationCode: 'SAW',
      effectiveMetersPerHour: 100,
      isDefaultRate: false,
      activeMachinesInStation: 1,
      sharePercent: 100,
      queuedOrdersCount: 1,
      queuedPiecesCount: 1,
      queuedMeters: 2.8,
      queuedAreaSqM: 0.48,
      estimatedHours: 0.03,
      autoAccruedUsage: 2.5,
      manualUsage: 8,
    });

    const list = await service.getMachines();
    expect(list[0].stationWorkload?.queuedMeters).toBe(2.8);
    expect(list[0].stationWorkload?.autoAccruedUsage).toBe(2.5);
  });
});
