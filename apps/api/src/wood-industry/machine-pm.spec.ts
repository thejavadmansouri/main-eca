import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import { EventsGateway } from '../realtime/events.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { SmsSender } from '../sms/sms-sender';
import { WoodIndustryService } from './wood-industry.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';

describe('Machine PM Service & Reminders', () => {
  let service: WoodIndustryService;
  let reminders: MaintenanceReminderService;

  const mockMachine = {
    id: 'mch-1',
    code: 'CNC-01',
    name: 'سی‌ان‌سی روتر ۱',
    stationCode: 'CNC',
    workstationId: 'ws-mch-1',
    hasOwnWorkstation: true,
    status: 'ACTIVE',
    currentUsage: 185,
    usageUnit: 'HOURS',
    workstation: {
      id: 'ws-mch-1',
      code: 'MCH-CNC-01',
      name: 'سی‌ان‌سی روتر ۱ (CNC-01)',
      status: 'IDLE',
      capacityMinutesPerDay: 480,
      hourlyRate: 0,
      assignedUserName: null,
      isDedicatedMachineStation: true,
      isActive: true,
    },
    servicePlans: [
      {
        id: 'plan-oil',
        machineId: 'mch-1',
        title: 'تعویض روغن و گریس ریل‌ها',
        kind: 'LUBRICATION',
        intervalType: 'USAGE',
        intervalAmount: 200,
        lastDoneUsage: 0,
        lastDoneAt: null,
        oilSpec: 'روغن هیدرولیک ISO VG 46 + گریس لیتیومی EP2',
        partsToReplace: [{ name: 'فیلتر روغن اسپیندل', partCode: 'FLT-46', quantity: 1 }],
        checklist: [{ text: 'تخلیه روغن قبلی' }, { text: 'پرکردن مخزن با روغن تازه' }],
        responsibleId: 'emp-1',
        responsible: { id: 'emp-1', firstName: 'رضا', lastName: 'کریمی', mobile: '09120000000' },
        active: true,
        createdAt: new Date('2026-10-01T00:00:00Z'),
      },
      {
        id: 'plan-parts',
        machineId: 'mch-1',
        title: 'تعویض پیچ و بلبرینگ کالسکه محور X',
        kind: 'PARTS',
        intervalType: 'USAGE',
        intervalAmount: 150,
        lastDoneUsage: 0,
        lastDoneAt: null,
        oilSpec: null,
        partsToReplace: [
          { name: 'پیچ آلن M6', partCode: 'SCR-M6', quantity: 8 },
          { name: 'بلبرینگ خطی HG20', partCode: 'BRG-HG20', quantity: 2 },
        ],
        checklist: [{ text: 'بازکردن کاور' }, { text: 'تعویض پیچ‌ها و گشتاورسنجی' }],
        responsibleId: null,
        responsible: null,
        active: true,
        createdAt: new Date('2026-10-01T00:00:00Z'),
      },
    ],
    serviceRuns: [],
    tools: [],
    assets: [],
    events: [],
  };

  const mockPrisma: any = {
    $transaction: jest.fn((cb: any) =>
      typeof cb === 'function' ? cb(mockPrisma) : Promise.all(cb),
    ),
    machine: {
      findUnique: jest.fn().mockResolvedValue(mockMachine),
      findMany: jest.fn().mockResolvedValue([mockMachine]),
    },
    machineServicePlan: {
      create: jest.fn().mockImplementation((args) =>
        Promise.resolve({ id: 'plan-new', ...args.data }),
      ),
      findUnique: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve(mockMachine.servicePlans.find((p) => p.id === where.id) ?? null),
      ),
      update: jest.fn().mockImplementation((args) =>
        Promise.resolve({ id: args.where.id, ...args.data }),
      ),
    },
    machineServiceRun: {
      create: jest.fn().mockImplementation((args) =>
        Promise.resolve({ id: 'run-1', doneAt: new Date(), ...args.data }),
      ),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    machineEvent: {
      create: jest.fn().mockResolvedValue({ id: 'ev-1' }),
    },
    user: {
      findMany: jest.fn().mockResolvedValue([{ id: 'usr-mgr-1' }]),
    },
    staffNotification: {
      findFirst: jest.fn().mockResolvedValue(null),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    toolMaintenance: {
      findMany: jest.fn().mockResolvedValue([]),
    },
  };

  const mockSms = {
    sendText: jest.fn().mockResolvedValue({ ok: true }),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WoodIndustryService,
        MaintenanceReminderService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: PostingService, useValue: { post: jest.fn() } },
        { provide: EventsGateway, useValue: { broadcast: jest.fn() } },
        { provide: InventoryOperationService, useValue: { execute: jest.fn() } },
        { provide: SmsSender, useValue: mockSms },
      ],
    }).compile();

    service = module.get(WoodIndustryService);
    reminders = module.get(MaintenanceReminderService);
    jest.clearAllMocks();
  });

  it('persists oilSpec and partsToReplace on PM plan creation and update', async () => {
    await service.createMachineServicePlan('mch-1', {
      title: 'سرویس روغن اسپیندل',
      kind: 'LUBRICATION',
      intervalType: 'USAGE',
      intervalAmount: 250,
      oilSpec: 'ISO VG 68',
      partsToReplace: [{ name: 'اورینگ درپوش', partCode: 'OR-12', quantity: 2 }],
      checklist: ['بازدید نشتی', 'تعویض روغن'],
    });

    expect(mockPrisma.machineServicePlan.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        oilSpec: 'ISO VG 68',
        partsToReplace: [{ name: 'اورینگ درپوش', partCode: 'OR-12', quantity: 2 }],
      }),
    });

    await service.updateMachineServicePlan('plan-oil', {
      oilSpec: 'ISO VG 32',
      partsToReplace: [{ name: 'پیچ تخلیه', quantity: 1 }],
    });

    expect(mockPrisma.machineServicePlan.update).toHaveBeenCalledWith({
      where: { id: 'plan-oil' },
      data: expect.objectContaining({
        oilSpec: 'ISO VG 32',
        partsToReplace: [{ name: 'پیچ تخلیه', quantity: 1 }],
      }),
    });
  });

  it('computes OVERDUE and DUE_SOON statuses accurately in getMachine and getMachines', async () => {
    const details = await service.getMachine('mch-1');
    const oilPlan = details.servicePlans.find((p: any) => p.id === 'plan-oil');
    const partsPlan = details.servicePlans.find((p: any) => p.id === 'plan-parts');

    // 185 / 200 = 93% -> DUE_SOON
    expect(oilPlan?.due).toBe(false);
    expect(oilPlan?.dueStatus).toBe('DUE_SOON');

    // 185 / 150 >= 100% -> OVERDUE
    expect(partsPlan?.due).toBe(true);
    expect(partsPlan?.dueStatus).toBe('OVERDUE');

    expect(details.dueServiceCount).toBe(1);
    expect(details.dueSoonCount).toBe(1);
    expect(details.overdueCount).toBe(1);

    const list = await service.getMachines();
    expect(list[0].dueServiceCount).toBe(1);
    expect(list[0].dueSoonCount).toBe(1);
  });

  it('logs one-click PM completion and resets plan usage counter', async () => {
    const run = await service.completeMachineService('plan-parts', 'mch-1', {});

    expect(run).toBeDefined();
    expect(mockPrisma.machineServiceRun.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          machineId: 'mch-1',
          planId: 'plan-parts',
          kind: 'PARTS',
        }),
      }),
    );
    expect(mockPrisma.machineServicePlan.update).toHaveBeenCalledWith({
      where: { id: 'plan-parts' },
      data: expect.objectContaining({
        lastDoneUsage: 185,
      }),
    });
  });

  it('sends automated maintenance reminders including oilSpec and partsToReplace and deduplicates within 24h', async () => {
    mockPrisma.machineServicePlan.findMany = jest.fn().mockResolvedValue([
      {
        ...mockMachine.servicePlans[0],
        intervalAmount: 150, // overdue at 185
        machine: {
          id: 'mch-1',
          code: 'CNC-01',
          name: 'سی‌ان‌سی روتر ۱',
          stationCode: 'CNC',
          currentUsage: 185,
        },
        responsible: {
          id: 'emp-1',
          firstName: 'رضا',
          lastName: 'کریمی',
          mobile: '09120000000',
          user: { id: 'usr-tech-1' },
        },
      },
    ]);

    const res = await reminders.runReminderCycle();
    expect(res.machineReminders).toBe(1);
    expect(res.smsSent).toBe(1);
    expect(mockPrisma.staffNotification.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          recipientId: 'usr-mgr-1',
          message: expect.stringContaining('ISO VG 46'),
        }),
        expect.objectContaining({
          recipientId: 'usr-tech-1',
          message: expect.stringContaining('فیلتر روغن اسپیندل'),
        }),
      ]),
    });

    // Duplicate check within 24h
    mockPrisma.staffNotification.findFirst.mockResolvedValueOnce({ id: 'notif-existing' });
    const second = await reminders.runReminderCycle();
    expect(second.machineReminders).toBe(0);
  });

  it('computes DAYS-based PM overdue status accurately when lastDoneAt exceeds intervalAmount days', async () => {
    const oldDate = new Date(Date.now() - 40 * 86_400_000);
    mockPrisma.machine.findUnique.mockResolvedValueOnce({
      ...mockMachine,
      servicePlans: [
        {
          id: 'plan-days-overdue',
          machineId: 'mch-1',
          title: 'کالیبراسیون دوره‌ای ۳۰ روزه',
          kind: 'CALIBRATION',
          intervalType: 'DAYS',
          intervalAmount: 30,
          lastDoneUsage: null,
          lastDoneAt: oldDate,
          oilSpec: null,
          partsToReplace: null,
          checklist: [],
          responsibleId: null,
          responsible: null,
          active: true,
          createdAt: oldDate,
        },
      ],
    });

    const details = await service.getMachine('mch-1');
    expect(details.servicePlans[0].due).toBe(true);
    expect(details.servicePlans[0].dueStatus).toBe('OVERDUE');
    expect(details.overdueCount).toBe(1);
  });
});
