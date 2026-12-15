import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';

import { ROLES_KEY } from '../auth/roles.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { WorkTasksController } from './work-tasks.controller';
import { WorkTasksService } from './work-tasks.service';
import { WorkTasksGateway } from './work-tasks.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

function makeTask(over: Record<string, unknown> = {}) {
  return {
    id: 't1',
    status: 'PENDING',
    kind: 'PICK',
    warehouseId: 'w1',
    invoiceId: null,
    quotationId: null,
    assignedToId: null,
    requestedById: null,
    note: null,
    cancelReason: null,
    createdAt: new Date('2026-08-15T08:00:00Z'),
    updatedAt: new Date('2026-08-15T08:00:00Z'),
    items: [],
    invoice: null,
    quotation: null,
    requestedBy: null,
    assignedTo: null,
    _count: { items: 0 },
    ...over,
  };
}

function makeItem(over: Record<string, unknown> = {}) {
  return {
    id: 'i1',
    taskId: 't1',
    status: 'PENDING',
    productId: 'p1',
    locationId: null,
    quantity: 1,
    doneById: null,
    doneAt: null,
    clientMutationId: null,
    product: null,
    location: null,
    doneBy: null,
    ...over,
  };
}

describe('WorkTasksService', () => {
  let service: WorkTasksService;
  // مدل‌ها جدا از $transaction تعریف شده‌اند، نه برای تزئین.
  // قبلاً callback تراکنش خود prisma را صدا می‌زد که یعنی شی داخل
  // initializer خودش به خودش ارجاع می‌داد؛ TypeScript نمی‌تواند
  // تایپ را حل کند و با TS7022/TS7024 رد می‌کند.
  const models = {
    workTask: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
    workTaskAssignee: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    workTaskItem: {
      findUnique: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      groupBy: jest.fn(),
    },
    location: { findFirst: jest.fn() },
  };
  const prisma = {
    ...models,
    // تیک و انتقال در یک تراکنش‌اند؛ بدل با همان mockها اجرا می‌شود،
    // پس tx.workTaskItem همان jest.fn() است که تست رویش assert می‌کند.
    $transaction: jest.fn((fn: (tx: typeof models) => unknown) => fn(models)),
  };
  const operation = { execute: jest.fn() };
  const gateway = { emitCreated: jest.fn(), emitCancelled: jest.fn() };
  const events = { broadcast: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WorkTasksService,
        { provide: PrismaService, useValue: prisma },
        { provide: WorkTasksGateway, useValue: gateway },
        { provide: EventsGateway, useValue: events },
        { provide: InventoryOperationService, useValue: operation },
      ],
    }).compile();
    service = module.get<WorkTasksService>(WorkTasksService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    const input = {
      warehouseId: 'w1',
      lines: [
        { productId: 'p1', locationId: 'l1', quantity: 2 },
        { productId: 'p2', quantity: 1 },
      ],
      assignedToId: 'worker1',
      idempotencyKey: 'k-1',
    };

    it('rejects empty lines', async () => {
      await expect(
        service.create({ warehouseId: 'w1', lines: [] }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a zero/negative quantity', async () => {
      await expect(
        service.create({
          warehouseId: 'w1',
          lines: [{ productId: 'p1', quantity: 0 }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('reuses the existing task on a repeated idempotency key (no duplicate)', async () => {
      const existing = makeTask({ id: 't-existing' });
      prisma.workTask.findUnique.mockResolvedValueOnce({ id: 't-existing' });
      prisma.workTask.findUnique.mockResolvedValueOnce(existing); // findOne

      const result = await service.create(input, 'seller1');

      expect(result.id).toBe('t-existing');
      expect(prisma.workTask.create).not.toHaveBeenCalled();
    });

    it('creates the task with items and pushes to the worker', async () => {
      prisma.workTask.findUnique.mockResolvedValueOnce(null); // idempotency miss
      prisma.workTask.create.mockResolvedValue({ id: 't-new' });
      const created = makeTask({
        id: 't-new',
        _count: { items: 2 },
        items: [{ status: 'PENDING' }, { status: 'PENDING' }],
      });
      prisma.workTask.findUnique.mockResolvedValueOnce(created); // findOne

      const result = await service.create(input, 'seller1');

      expect(prisma.workTask.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            assignedToId: 'worker1',
            requestedById: 'seller1',
            idempotencyKey: 'k-1',
            items: {
              create: [
                { productId: 'p1', locationId: 'l1', quantity: 2 },
                { productId: 'p2', locationId: null, quantity: 1 },
              ],
            },
          }),
        }),
      );
      expect(gateway.emitCreated).toHaveBeenCalledWith(['t-new'], ['worker1']);
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'work-task.progress',
          taskId: 't-new',
        }),
      );
      expect(result.doneItems).toBe(0);
      expect(result.totalItems).toBe(2);
    });
  });

  /**
   * چیدنِ کالای رسیده.
   *
   * چیزی که این تست‌ها محافظت می‌کنند: **تیک و انتقال باید یک چیز باشند.** اگر
   * تیک بخورد و انتقال نه، قلم از صف بیرون می‌رود در حالی که جنسش هنوز در انبار
   * موقت است — و دیگر هیچ‌کس سراغش نمی‌رود.
   */
  describe('syncMutations — کارِ چیدن', () => {
    const putawayTask = () => makeTask({ id: 't1', kind: 'PUTAWAY' });

    const pm = (over: Record<string, string> = {}) => ({
      clientMutationId: 'cm-1',
      taskId: 't1',
      itemId: 'i1',
      toLocationBarcode: 'LOC-WH-01-03',
      ...over,
    });

    const readyToClaim = () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({
          task: putawayTask(),
          productId: 'p1',
          locationId: 'staging-1',
          quantity: 12,
        }),
      );
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.workTaskItem.groupBy.mockResolvedValueOnce([
        { status: 'DONE', _count: { _all: 1 } },
      ]);
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 1 });
    };

    it('تیک، جنس را از انبار موقت به قفسه منتقل می‌کند', async () => {
      prisma.location.findFirst.mockResolvedValueOnce({ id: 'shelf-9' });
      readyToClaim();

      const res = await service.syncMutations('worker1', [pm()]);

      expect(res.results[0].status).toBe('OK');
      expect(operation.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TRANSFER',
          productId: 'p1',
          locationId: 'staging-1',
          toLocationId: 'shelf-9',
          quantity: 12,
        }),
        expect.anything(),
      );
    });

    it('بدون مقصد، نه تیک می‌خورد نه چیزی منتقل می‌شود', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: putawayTask(), locationId: 'staging-1' }),
      );

      const res = await service.syncMutations('worker1', [
        pm({ toLocationBarcode: '' }),
      ]);

      expect(res.results[0].status).toBe('MISSING_DESTINATION');
      expect(prisma.workTaskItem.updateMany).not.toHaveBeenCalled();
      expect(operation.execute).not.toHaveBeenCalled();
    });

    it('قفسه‌ی ناشناس رد می‌شود و قلم در صف می‌ماند', async () => {
      prisma.location.findFirst.mockResolvedValueOnce(null);
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: putawayTask(), locationId: 'staging-1' }),
      );

      const res = await service.syncMutations('worker1', [pm()]);

      expect(res.results[0].status).toBe('DESTINATION_NOT_FOUND');
      expect(prisma.workTaskItem.updateMany).not.toHaveBeenCalled();
    });

    it('اگر انتقال شکست بخورد، تیک هم برمی‌گردد', async () => {
      // مثلاً جنس بین ثبت فاکتور و چیدن جای دیگری رفته.
      prisma.location.findFirst.mockResolvedValueOnce({ id: 'shelf-9' });
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: putawayTask(), locationId: 'staging-1' }),
      );
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      operation.execute.mockRejectedValueOnce(new Error('INSUFFICIENT_STOCK'));

      const res = await service.syncMutations('worker1', [pm()]);

      expect(res.results[0].status).toBe('TRANSFER_FAILED');
    });

    it('کارِ برداشتن هیچ‌چیز را جابه‌جا نمی‌کند', async () => {
      // کسر واقعیِ برداشتن موقع ثبت فاکتور انجام می‌شود، نه اینجا.
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: makeTask({ id: 't1', kind: 'PICK' }) }),
      );
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.workTaskItem.groupBy.mockResolvedValueOnce([
        { status: 'DONE', _count: { _all: 1 } },
      ]);
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 1 });

      const res = await service.syncMutations('worker1', [
        { clientMutationId: 'cm-2', taskId: 't1', itemId: 'i1' },
      ]);

      expect(res.results[0].status).toBe('OK');
      expect(operation.execute).not.toHaveBeenCalled();
    });
  });

  describe('syncMutations', () => {
    const m = (over: Record<string, string> = {}) => ({
      clientMutationId: 'cm-1',
      taskId: 't1',
      itemId: 'i1',
      ...over,
    });

    it('rejects an empty mutation batch', async () => {
      await expect(service.syncMutations('worker1', [])).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('claims a PENDING item atomically → OK', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: makeTask({ id: 't1' }) }),
      );
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.workTaskItem.groupBy.mockResolvedValueOnce([
        { status: 'DONE', _count: { _all: 1 } },
        { status: 'PENDING', _count: { _all: 1 } },
      ]);
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 1 });

      const res = await service.syncMutations('worker1', [m()]);

      expect(res.results[0]).toEqual({ ...m(), status: 'OK' });
      expect(prisma.workTaskItem.updateMany).toHaveBeenCalledWith({
        where: { id: 'i1', status: 'PENDING' },
        data: expect.objectContaining({
          status: 'DONE',
          doneById: 'worker1',
          clientMutationId: 'cm-1',
        }),
      });
      // یک قلم از دو قلم → IN_PROGRESS
      expect(prisma.workTask.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ data: { status: 'IN_PROGRESS' } }),
      );
      expect(events.broadcast).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'work-task.progress', taskId: 't1' }),
      );
    });

    it('a replayed tick with the same clientMutationId is OK (idempotent)', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({
          status: 'DONE',
          clientMutationId: 'cm-1',
          task: makeTask({ id: 't1' }),
        }),
      );

      const res = await service.syncMutations('worker1', [m()]);

      expect(res.results[0].status).toBe('OK');
      // بدون ادعای جدید — فقط چک idempotency.
      expect(prisma.workTaskItem.updateMany).not.toHaveBeenCalled();
    });

    it('a tick already done by another worker → ALREADY_DONE', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({
          status: 'DONE',
          clientMutationId: 'cm-other',
          task: makeTask({ id: 't1' }),
        }),
      );

      const res = await service.syncMutations('worker2', [m()]);

      expect(res.results[0].status).toBe('ALREADY_DONE');
    });

    it('a cancelled task rejects the tick', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: makeTask({ id: 't1', status: 'CANCELLED' }) }),
      );

      const res = await service.syncMutations('worker1', [m()]);

      expect(res.results[0].status).toBe('TASK_CANCELLED');
      expect(prisma.workTaskItem.updateMany).not.toHaveBeenCalled();
    });

    it('a task assigned to someone else is not visible', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({
          task: makeTask({ id: 't1', assignedToId: 'worker-other' }),
        }),
      );

      const res = await service.syncMutations('worker1', [m()]);

      expect(res.results[0].status).toBe('TASK_NOT_VISIBLE');
    });

    it('an unknown item → ITEM_NOT_FOUND', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(null);

      const res = await service.syncMutations('worker1', [
        m({ itemId: 'nope' }),
      ]);

      expect(res.results[0].status).toBe('ITEM_NOT_FOUND');
    });

    it('marks the task COMPLETED when the last item is ticked', async () => {
      prisma.workTaskItem.findUnique.mockResolvedValueOnce(
        makeItem({ task: makeTask({ id: 't1' }) }),
      );
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.workTaskItem.groupBy.mockResolvedValueOnce([
        { status: 'DONE', _count: { _all: 1 } },
        { status: 'PENDING', _count: { _all: 0 } },
      ]);
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 1 });

      await service.syncMutations('worker1', [m()]);

      expect(prisma.workTask.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: 't1',
            status: { in: ['PENDING', 'IN_PROGRESS'] },
          }),
          data: { status: 'COMPLETED' },
        }),
      );
    });
  });

  describe('findForWorker (خلاصه‌ی صف — doneItems از status قلم‌ها)', () => {
    it('derives doneItems from the item statuses when all are DONE', async () => {
      prisma.workTask.findMany.mockResolvedValueOnce([
        makeTask({
          status: 'COMPLETED',
          _count: { items: 3 },
          // همان شکلی که SUMMARY_INCLUDE برمی‌گرداند: فقط قلم‌های DONE با {id, status}.
          items: [
            { id: 'i1', status: 'DONE' },
            { id: 'i2', status: 'DONE' },
            { id: 'i3', status: 'DONE' },
          ],
        }),
      ]);

      const res = await service.findForWorker('worker1');

      expect(res[0].doneItems).toBe(3);
      expect(res[0].totalItems).toBe(3);
    });

    it('reports partial progress for an in-progress task', async () => {
      prisma.workTask.findMany.mockResolvedValueOnce([
        makeTask({
          status: 'IN_PROGRESS',
          _count: { items: 3 },
          items: [{ id: 'i1', status: 'DONE' }],
        }),
      ]);

      const res = await service.findForWorker('worker1');

      expect(res[0].doneItems).toBe(1);
      expect(res[0].totalItems).toBe(3);
    });
  });

  describe('cancel', () => {
    it('cancels a pending/in-progress task and notifies the worker', async () => {
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 1 });
      const detail = makeTask({
        id: 't1',
        status: 'CANCELLED',
        assignedToId: 'worker1',
      });
      prisma.workTask.findUnique.mockResolvedValueOnce(detail); // findOne

      const result = await service.cancel('t1', 'اشتباه شد');

      expect(prisma.workTask.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 't1', status: { in: ['PENDING', 'IN_PROGRESS'] } },
          data: expect.objectContaining({
            status: 'CANCELLED',
            cancelReason: 'اشتباه شد',
          }),
        }),
      );
      expect(result.status).toBe('CANCELLED');
      expect(gateway.emitCancelled).toHaveBeenCalledWith(['t1'], ['worker1']);
    });

    it('rejects cancelling a completed task', async () => {
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.workTask.findUnique.mockResolvedValueOnce({ status: 'COMPLETED' });

      await expect(service.cancel('t1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('rejects a missing task', async () => {
      prisma.workTask.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.workTask.findUnique.mockResolvedValueOnce(null);

      await expect(service.cancel('nope')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('complete, reassign, updatePriority', () => {
    it('rejects completing a PUTAWAY task with pending items when no destination is given', async () => {
      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({
          id: 't-put',
          kind: 'PUTAWAY',
          items: [makeItem({ id: 'i-put-1', status: 'PENDING', locationId: 'loc-stg' })],
        }),
      );

      await expect(service.complete('t-put', 'mgr1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(operation.execute).not.toHaveBeenCalled();
    });

    it('transfers PUTAWAY pending items when destination barcode is provided in complete()', async () => {
      prisma.workTask.findUnique
        .mockResolvedValueOnce(
          makeTask({
            id: 't-put',
            kind: 'PUTAWAY',
            items: [
              makeItem({
                id: 'i-put-1',
                status: 'PENDING',
                productId: 'p1',
                locationId: 'loc-stg',
                quantity: 5,
              }),
            ],
          }),
        )
        .mockResolvedValueOnce(
          makeTask({
            id: 't-put',
            kind: 'PUTAWAY',
            status: 'COMPLETED',
            _count: { items: 1 },
            items: [makeItem({ id: 'i-put-1', status: 'DONE' })],
          }),
        );
      prisma.location.findFirst.mockResolvedValueOnce({ id: 'loc-rack-1' });
      prisma.workTaskItem.updateMany.mockResolvedValueOnce({ count: 1 });
      prisma.workTaskItem.groupBy.mockResolvedValueOnce([
        { status: 'DONE', _count: { _all: 1 } },
      ]);

      const res = await service.complete('t-put', 'mgr1', {
        toLocationBarcode: 'RACK-01',
      });

      expect(operation.execute).toHaveBeenCalledWith(
        expect.objectContaining({
          type: 'TRANSFER',
          productId: 'p1',
          locationId: 'loc-stg',
          toLocationId: 'loc-rack-1',
          quantity: 5,
        }),
        expect.anything(),
      );
      expect(res.status).toBe('COMPLETED');
    });

    it('reassign deduplicates assigneeIds and pushes WS event', async () => {
      prisma.workTask.findUnique
        .mockResolvedValueOnce(makeTask({ id: 't1' }))
        .mockResolvedValueOnce(makeTask({ id: 't1', assignedToId: null }));

      await service.reassign('t1', ['w1', 'w2', 'w1']);

      expect(models.workTaskAssignee.createMany).toHaveBeenCalledWith({
        data: [
          { taskId: 't1', userId: 'w1' },
          { taskId: 't1', userId: 'w2' },
        ],
      });
      expect(gateway.emitCreated).toHaveBeenCalledWith(['t1'], ['w1', 'w2']);
    });

    it('updatePriority validates enum and task existence', async () => {
      await expect(
        service.updatePriority('t1', 'BOGUS' as any),
      ).rejects.toBeInstanceOf(BadRequestException);

      prisma.workTask.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.updatePriority('missing', 'URGENT'),
      ).rejects.toBeInstanceOf(NotFoundException);

      prisma.workTask.findUnique
        .mockResolvedValueOnce({ id: 't1' })
        .mockResolvedValueOnce(makeTask({ id: 't1', priority: 'URGENT' }));
      const updated = await service.updatePriority('t1', 'URGENT');
      expect(models.workTask.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: { priority: 'URGENT' },
      });
      expect(updated.priority).toBe('URGENT');
    });

    it('update enforces creator/MANAGER/ADMIN permissions and updates note, priority, assignees & items', async () => {
      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING', items: [] }),
      );
      await expect(
        service.update('t1', { note: 'تغییر' }, { userId: 'other-sales', role: Role.SALES }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.workTask.findUnique
        .mockResolvedValueOnce(
          makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING', items: [] }),
        )
        .mockResolvedValueOnce(
          makeTask({ id: 't1', requestedById: 'creator-1', note: 'ویرایش‌شده', priority: 'URGENT' }),
        );

      const res = await service.update(
        't1',
        {
          note: 'ویرایش‌شده',
          priority: 'URGENT' as any,
          assignedToIds: ['w1'],
          items: [{ productId: 'p2', quantity: 3 }],
        },
        { userId: 'creator-1', role: Role.SALES },
      );

      expect(models.workTaskItem.deleteMany).toHaveBeenCalledWith({ where: { taskId: 't1' } });
      expect(models.workTaskItem.createMany).toHaveBeenCalledWith({
        data: [{ taskId: 't1', productId: 'p2', locationId: null, quantity: 3 }],
      });
      expect(models.workTask.update).toHaveBeenCalledWith({
        where: { id: 't1' },
        data: {
          note: 'ویرایش‌شده',
          priority: 'URGENT',
          assignedToId: 'w1',
        },
      });
      expect(res.priority).toBe('URGENT');
    });

    it('remove enforces creator/MANAGER/ADMIN permissions and blocks COMPLETED tasks', async () => {
      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING' }),
      );
      await expect(
        service.remove('t1', { userId: 'other-sales', role: Role.SALES }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'COMPLETED' }),
      );
      await expect(
        service.remove('t1', { userId: 'mgr-1', role: Role.MANAGER }),
      ).rejects.toBeInstanceOf(ConflictException);

      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING', assignedToId: 'w1' }),
      );
      const removed = await service.remove('t1', { userId: 'admin-1', role: Role.ADMIN });
      expect(models.workTask.delete).toHaveBeenCalledWith({ where: { id: 't1' } });
      expect(gateway.emitCancelled).toHaveBeenCalledWith(['t1'], ['w1']);
      expect(removed).toEqual({ deleted: true, id: 't1' });
    });

    it('blocks non-creator STAFF on update/remove at both controller @Roles and service level', async () => {
      const reflector = new Reflector();
      const patchRoles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
        WorkTasksController.prototype.update,
        WorkTasksController,
      ]);
      const deleteRoles = reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
        WorkTasksController.prototype.remove,
        WorkTasksController,
      ]);
      expect(patchRoles).not.toContain(Role.STAFF);
      expect(deleteRoles).not.toContain(Role.STAFF);

      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING', items: [] }),
      );
      await expect(
        service.update('t1', { note: 'تغییر غیرمجاز' }, { userId: 'staff-other', role: Role.STAFF }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      prisma.workTask.findUnique.mockResolvedValueOnce(
        makeTask({ id: 't1', requestedById: 'creator-1', status: 'PENDING' }),
      );
      await expect(
        service.remove('t1', { userId: 'staff-other', role: Role.STAFF }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
