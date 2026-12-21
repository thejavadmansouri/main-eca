import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  Role,
  ShiftChecklistRunStatus,
  ShiftChecklistTargetMode,
  ShiftChecklistTrigger,
} from '@prisma/client';
import { ShiftChecklistsService } from './shift-checklists.service';

describe('ShiftChecklistsService', () => {
  const makeMocks = () => {
    const prisma: any = {
      employee: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      workstation: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      department: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      shiftChecklistTemplate: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      shiftChecklistTemplateItem: {
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      shiftChecklistTemplateAssignee: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      shiftChecklistRun: {
        findMany: jest.fn().mockResolvedValue([]),
        groupBy: jest.fn().mockResolvedValue([]),
        upsert: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      shiftChecklistRunItem: {
        upsert: jest.fn(),
      },
      $transaction: jest.fn((cb: any) => cb(prisma)),
    };
    const events: any = {
      broadcast: jest.fn(),
    };
    return {
      prisma,
      events,
      service: new ShiftChecklistsService(prisma, events),
    };
  };

  describe('templateMatchesActor', () => {
    const baseActor = {
      actorKey: 'emp:e1',
      userId: 'u1',
      employeeId: 'e1',
      stationUserId: null,
      actorName: 'علی رضایی',
      role: Role.STAFF,
      departmentId: 'dep-cut',
      departmentName: 'برش',
      jobTitle: 'اپراتور برش',
      stationCode: 'SAW',
      assignedStationCodes: ['CNC'],
      isKioskOperator: false,
    };

    const baseTemplate = {
      isActive: true,
      deletedAt: null,
      targetMode: ShiftChecklistTargetMode.CUSTOM,
      targetRoles: [] as Role[],
      targetStationCodes: [] as string[],
      targetDepartmentIds: [] as string[],
      targetJobTitles: [] as string[],
      showOnMobile: true,
      showOnStationTablet: true,
      assignees: [] as Array<{ userId: string | null; employeeId: string | null }>,
    };

    it('matches ALL mode when device is enabled', () => {
      const { service } = makeMocks();
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetMode: ShiftChecklistTargetMode.ALL },
          baseActor,
          'MOBILE',
        ),
      ).toBe(true);
      expect(
        service.templateMatchesActor(
          {
            ...baseTemplate,
            targetMode: ShiftChecklistTargetMode.ALL,
            showOnStationTablet: false,
          },
          baseActor,
          'STATION_TABLET',
        ),
      ).toBe(false);
    });

    it('matches CUSTOM mode by role, station, department, jobTitle, or specific assignee', () => {
      const { service } = makeMocks();
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetRoles: [Role.STAFF] },
          baseActor,
          'MOBILE',
        ),
      ).toBe(true);
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetRoles: [Role.SALES] },
          baseActor,
          'MOBILE',
        ),
      ).toBe(false);
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetStationCodes: ['SAW'] },
          baseActor,
          'STATION_TABLET',
        ),
      ).toBe(true);
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetStationCodes: ['PAINT'] },
          baseActor,
          'STATION_TABLET',
        ),
      ).toBe(false);
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetDepartmentIds: ['dep-cut'] },
          baseActor,
          'MOBILE',
        ),
      ).toBe(true);
      expect(
        service.templateMatchesActor(
          { ...baseTemplate, targetJobTitles: ['اپراتور برش'] },
          baseActor,
          'MOBILE',
        ),
      ).toBe(true);
      expect(
        service.templateMatchesActor(
          {
            ...baseTemplate,
            assignees: [{ userId: null, employeeId: 'e1' }],
          },
          baseActor,
          'MOBILE',
        ),
      ).toBe(true);
    });
  });

  describe('resolveActor (shared kiosk isolation)', () => {
    it('uses kioskOperator employeeId instead of station account userId', async () => {
      const { prisma, service } = makeMocks();
      prisma.employee.findUnique.mockResolvedValue({
        id: 'emp-kiosk-2',
        firstName: 'رضا',
        lastName: 'کریمی',
        jobTitle: 'اپراتور CNC',
        departmentId: 'dep-1',
        userId: null,
        department: { name: 'تولید' },
      });

      const actor = await service.resolveActor(
        {
          user: { userId: 'station-user-1', role: Role.STAFF, fullName: 'تبلت برش' },
          kioskOperator: {
            employeeId: 'emp-kiosk-2',
            linkedUserId: null,
            stationUserId: 'station-user-1',
            fullName: 'رضا کریمی',
          },
        },
        'cnc',
      );

      expect(actor.actorKey).toBe('emp:emp-kiosk-2');
      expect(actor.isKioskOperator).toBe(true);
      expect(actor.stationUserId).toBe('station-user-1');
      expect(actor.stationCode).toBe('CNC');
      expect(actor.actorName).toBe('رضا کریمی');
    });
  });

  describe('submitChecklist', () => {
    const sampleTemplate = {
      id: 'tpl-1',
      title: 'چک‌لیست اول صبح',
      trigger: ShiftChecklistTrigger.SHIFT_START,
      isActive: true,
      deletedAt: null,
      items: [
        {
          id: 'item-1',
          title: 'بررسی تیغه دستگاه',
          description: null,
          isRequired: true,
          requiresNote: false,
          sortOrder: 0,
        },
        {
          id: 'item-2',
          title: 'گزارش فشار باد',
          description: null,
          isRequired: false,
          requiresNote: true,
          sortOrder: 1,
        },
      ],
      assignees: [],
    };

    it('throws BadRequestException when finalizing with unchecked required item', async () => {
      const { prisma, service } = makeMocks();
      prisma.shiftChecklistTemplate.findFirst.mockResolvedValue(sampleTemplate);
      prisma.employee.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        fullName: 'کارگر تست',
        username: 'worker1',
        role: Role.STAFF,
      });

      await expect(
        service.submitChecklist(
          'tpl-1',
          {
            finalize: true,
            items: [{ templateItemId: 'item-1', checked: false }],
          },
          { user: { userId: 'u1', role: Role.STAFF } },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws BadRequestException when finalizing checked item that requires a note', async () => {
      const { prisma, service } = makeMocks();
      prisma.shiftChecklistTemplate.findFirst.mockResolvedValue(sampleTemplate);
      prisma.employee.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        fullName: 'کارگر تست',
        username: 'worker1',
        role: Role.STAFF,
      });

      await expect(
        service.submitChecklist(
          'tpl-1',
          {
            finalize: true,
            items: [
              { templateItemId: 'item-1', checked: true },
              { templateItemId: 'item-2', checked: true, note: '   ' },
            ],
          },
          { user: { userId: 'u1', role: Role.STAFF } },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('saves draft IN_PROGRESS without requiring all items', async () => {
      const { prisma, events, service } = makeMocks();
      prisma.shiftChecklistTemplate.findFirst.mockResolvedValue(sampleTemplate);
      prisma.employee.findFirst.mockResolvedValue(null);
      prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        fullName: 'کارگر تست',
        username: 'worker1',
        role: Role.STAFF,
      });
      prisma.shiftChecklistRun.upsert.mockResolvedValue({ id: 'run-1' });
      prisma.shiftChecklistRun.findUniqueOrThrow.mockResolvedValue({
        id: 'run-1',
        workDate: '2026-12-21',
        status: ShiftChecklistRunStatus.IN_PROGRESS,
        note: null,
        completedAt: null,
        items: [
          {
            id: 'ri-1',
            templateItemId: 'item-1',
            titleSnapshot: 'بررسی تیغه دستگاه',
            isRequired: true,
            checked: false,
            note: null,
            checkedAt: null,
            sortOrder: 0,
          },
          {
            id: 'ri-2',
            templateItemId: 'item-2',
            titleSnapshot: 'گزارش فشار باد',
            isRequired: false,
            checked: true,
            note: '۶ بار',
            checkedAt: new Date(),
            sortOrder: 1,
          },
        ],
      });

      const res = await service.submitChecklist(
        'tpl-1',
        {
          finalize: false,
          deviceType: 'STATION_TABLET',
          stationCode: 'SAW',
          items: [
            { templateItemId: 'item-1', checked: false },
            { templateItemId: 'item-2', checked: true, note: '۶ بار' },
          ],
        },
        { user: { userId: 'u1', role: Role.STAFF } },
      );

      expect(res.status).toBe(ShiftChecklistRunStatus.IN_PROGRESS);
      expect(res.checkedCount).toBe(1);
      expect(prisma.shiftChecklistRun.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            status: ShiftChecklistRunStatus.IN_PROGRESS,
            actorKey: 'user:u1',
            deviceType: 'STATION_TABLET',
            stationCode: 'SAW',
          }),
        }),
      );
      expect(events.broadcast).toHaveBeenCalledWith({
        type: 'shift-checklist.changed',
        templateId: 'tpl-1',
        runId: 'run-1',
      });
    });
  });

  describe('softDeleteTemplate', () => {
    it('sets deletedAt and isActive=false instead of hard deleting', async () => {
      const { prisma, events, service } = makeMocks();
      prisma.shiftChecklistTemplate.findFirst.mockResolvedValue({ id: 'tpl-1' });
      prisma.shiftChecklistTemplate.update.mockResolvedValue({ id: 'tpl-1' });

      const result = await service.softDeleteTemplate('tpl-1');
      expect(result).toEqual({ ok: true, id: 'tpl-1' });
      expect(prisma.shiftChecklistTemplate.update).toHaveBeenCalledWith({
        where: { id: 'tpl-1' },
        data: { deletedAt: expect.any(Date), isActive: false },
      });
      expect(events.broadcast).toHaveBeenCalledWith({
        type: 'shift-checklist.changed',
        templateId: 'tpl-1',
        runId: null,
      });
    });

    it('throws NotFoundException when template does not exist', async () => {
      const { prisma, service } = makeMocks();
      prisma.shiftChecklistTemplate.findFirst.mockResolvedValue(null);
      await expect(service.softDeleteTemplate('missing')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});
