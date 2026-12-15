import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { WoodIndustryService } from './wood-industry.service';

describe('Independent Workstations per Individual Production Machine', () => {
  let service: WoodIndustryService;

  const createdWorkstations: any[] = [];
  const machinesStore: any[] = [];

  const mockPrisma: any = {
    $transaction: jest.fn((ops: any) => (Array.isArray(ops) ? Promise.all(ops) : ops(mockPrisma))),
    machine: {
      findUnique: jest.fn(({ where }: any) =>
        Promise.resolve(
          machinesStore.find((m) => (where.id ? m.id === where.id : m.code === where.code)) ?? null,
        ),
      ),
      findMany: jest.fn(({ where }: any = {}) =>
        Promise.resolve(
          machinesStore.filter((m) => {
            if (where?.hasOwnWorkstation !== undefined && m.hasOwnWorkstation !== where.hasOwnWorkstation)
              return false;
            if (where?.workstationId === null && m.workstationId !== null) return false;
            if (where?.status?.not && m.status === where.status.not) return false;
            return true;
          }),
        ),
      ),
      create: jest.fn(({ data }: any) => {
        const m = {
          id: `mch-${machinesStore.length + 1}`,
          ...data,
          servicePlans: [],
          serviceRuns: [],
          tools: [],
          assets: [],
          events: [],
        };
        machinesStore.push(m);
        return Promise.resolve(m);
      }),
      update: jest.fn(({ where, data }: any) => {
        const m = machinesStore.find((x) => x.id === where.id);
        if (!m) return Promise.resolve(null);
        Object.assign(m, data);
        return Promise.resolve({ ...m });
      }),
      delete: jest.fn(({ where }: any) => {
        const idx = machinesStore.findIndex((x) => x.id === where.id);
        if (idx >= 0) machinesStore.splice(idx, 1);
        return Promise.resolve({ id: where.id });
      }),
    },
    workstation: {
      findUnique: jest.fn(({ where }: any) =>
        Promise.resolve(
          createdWorkstations.find((w) => (where.id ? w.id === where.id : w.code === where.code)) ?? null,
        ),
      ),
      aggregate: jest.fn(() =>
        Promise.resolve({
          _max: {
            sortOrder: createdWorkstations.reduce((acc, w) => Math.max(acc, w.sortOrder ?? 0), 0),
          },
        }),
      ),
      create: jest.fn(({ data }: any) => {
        const ws = { id: `ws-${createdWorkstations.length + 1}`, ...data };
        createdWorkstations.push(ws);
        return Promise.resolve(ws);
      }),
      update: jest.fn(({ where, data }: any) => {
        const ws = createdWorkstations.find((w) => w.id === where.id);
        if (ws) Object.assign(ws, data);
        return Promise.resolve(ws);
      }),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    machineServiceRun: {
      groupBy: jest.fn().mockResolvedValue([]),
    },
    machineEvent: {
      create: jest.fn().mockResolvedValue({ id: 'ev-1' }),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    workshopTool: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
    asset: {
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
    },
  };

  beforeEach(async () => {
    createdWorkstations.length = 0;
    machinesStore.length = 0;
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

  it('auto-provisions independent workstations for each individual production machine (e.g. 2 CNC machines)', async () => {
    const cnc1 = await service.createMachine({
      code: 'CNC-1',
      name: 'سی‌ان‌سی نستینگ ۱',
      stationCode: 'CNC',
    });
    const cnc2 = await service.createMachine({
      code: 'CNC-2',
      name: 'سی‌ان‌سی نستینگ ۲',
      stationCode: 'CNC',
    });

    expect(cnc1.hasOwnWorkstation).toBe(true);
    expect(cnc2.hasOwnWorkstation).toBe(true);
    expect(cnc1.workstationId).toBeTruthy();
    expect(cnc2.workstationId).toBeTruthy();
    expect(cnc1.workstationId).not.toBe(cnc2.workstationId);

    expect(createdWorkstations).toHaveLength(2);
    expect(createdWorkstations[0]).toMatchObject({
      code: 'MCH-CNC-1',
      isDedicatedMachineStation: true,
      isActive: true,
    });
    expect(createdWorkstations[1]).toMatchObject({
      code: 'MCH-CNC-2',
      isDedicatedMachineStation: true,
      isActive: true,
    });
  });

  it('respects hasOwnWorkstation=false and toggles dedicated workstation on/off', async () => {
    const m = await service.createMachine({
      code: 'EDGE-1',
      name: 'لبه‌چسبان ۱',
      stationCode: 'EDGE',
      hasOwnWorkstation: false,
    });

    expect(m.hasOwnWorkstation).toBe(false);
    expect(m.workstationId).toBeNull();
    expect(createdWorkstations).toHaveLength(0);

    // Enable dedicated workstation
    const enabled = await service.toggleMachineWorkstation(m.id, true);
    expect(enabled.hasOwnWorkstation).toBe(true);
    expect(enabled.workstationId).toBeTruthy();
    expect(createdWorkstations).toHaveLength(1);
    expect(createdWorkstations[0].isActive).toBe(true);

    // Disable dedicated workstation (deactivates station safely)
    const disabled = await service.toggleMachineWorkstation(m.id, false);
    expect(disabled.hasOwnWorkstation).toBe(false);
    expect(createdWorkstations[0].isActive).toBe(false);
  });

  it('re-enables hasOwnWorkstation on toggle true -> false -> true and survives updateMachine', async () => {
    const cnc = await service.createMachine({
      code: 'CNC-TOGGLE',
      name: 'سی‌ان‌سی تست چرخه',
      stationCode: 'CNC',
    });
    expect(cnc.hasOwnWorkstation).toBe(true);
    expect(createdWorkstations[0].isActive).toBe(true);

    const disabled = await service.toggleMachineWorkstation(cnc.id, false);
    expect(disabled.hasOwnWorkstation).toBe(false);
    expect(createdWorkstations[0].isActive).toBe(false);

    const reenabled = await service.toggleMachineWorkstation(cnc.id, true);
    expect(reenabled.hasOwnWorkstation).toBe(true);
    expect(machinesStore[0].hasOwnWorkstation).toBe(true);
    expect(createdWorkstations[0].isActive).toBe(true);

    const afterUpdate = await service.updateMachine(cnc.id, { name: 'سی‌ان‌سی به‌روزشده' });
    expect(afterUpdate.hasOwnWorkstation).toBe(true);
    expect(createdWorkstations[0].isActive).toBe(true);
    expect(createdWorkstations[0].name).toContain('سی‌ان‌سی به‌روزشده');
  });

  it('backfills independent workstations for existing production machines without a workstation', async () => {
    machinesStore.push(
      {
        id: 'legacy-1',
        code: 'SAW-1',
        name: 'پانل‌بر ۱',
        stationCode: 'SAW',
        location: 'سالن ۱',
        status: 'ACTIVE',
        hasOwnWorkstation: true,
        workstationId: null,
      },
      {
        id: 'legacy-2',
        code: 'SAW-2',
        name: 'پانل‌بر ۲',
        stationCode: 'SAW',
        location: 'سالن ۱',
        status: 'ACTIVE',
        hasOwnWorkstation: true,
        workstationId: null,
      },
    );

    const result = await service.backfillDedicatedMachineWorkstations();
    expect(result.syncedCount).toBe(2);
    expect(result.provisioned.map((p) => p.workstationCode)).toEqual(['MCH-SAW-1', 'MCH-SAW-2']);
    expect(machinesStore[0].workstationId).toBeTruthy();
    expect(machinesStore[1].workstationId).toBeTruthy();
    expect(machinesStore[0].workstationId).not.toBe(machinesStore[1].workstationId);
  });
});
