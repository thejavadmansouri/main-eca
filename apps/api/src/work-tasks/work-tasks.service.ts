import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import {
  Prisma,
  WorkTaskStatus,
  WorkTaskItemStatus,
  WorkTaskKind,
  WorkTaskPriority,
  Role,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { WorkTasksGateway } from './work-tasks.gateway';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

export interface CreateWorkTaskLine {
  productId: string;
  /** اختیاری — مثل PickTask: جنس ثبت‌نشده آدرس ندارد ولی کارگر پیدایش می‌کند. */
  locationId?: string | null;
  quantity: number;
}

export interface UpdateWorkTaskInput {
  note?: string;
  priority?: WorkTaskPriority;
  warehouseId?: string;
  assignedToIds?: string[];
  items?: CreateWorkTaskLine[];
}

export interface SyncMutation {
  clientMutationId: string;
  taskId: string;
  itemId: string;
  /**
   * قفسه‌ی مقصد — فقط برای کارِ **چیدن**، و آنجا اجباری است.
   *
   * بارکد فرستاده می‌شود نه شناسه: کارگر قفسه را اسکن می‌کند و گوشیِ آفلاین
   * راهی برای تبدیلش به id ندارد. سرور خودش پیدایش می‌کند.
   */
  toLocationBarcode?: string;
}

const ASSIGNEE_INCLUDE = {
  assignees: {
    include: { user: { select: { id: true, fullName: true } } },
  },
} satisfies Prisma.WorkTaskInclude;

const SUMMARY_INCLUDE = {
  _count: { select: { items: true } },
  // فقط برای شمارشِ done — ردیف کامل لازم نیست، ولی `status` حتماً باید بیاید:
  // toTaskDto با `filter(i => i.status === DONE)` می‌شمارد و بدون status همیشه صفر می‌شود.
  items: {
    where: { status: WorkTaskItemStatus.DONE },
    select: { id: true, status: true },
  },
  invoice: { select: { number: true } },
  quotation: { select: { number: true } },
  purchase: { select: { number: true } },
  requestedBy: { select: { id: true, fullName: true } },
  assignedTo: { select: { id: true, fullName: true } },
  ...ASSIGNEE_INCLUDE,
} satisfies Prisma.WorkTaskInclude;

const DETAIL_INCLUDE = {
  items: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          unit: true,
          internalBarcode: true,
        },
      },
      location: {
        select: { id: true, name: true, code: true, barcode: true, path: true },
      },
      doneBy: { select: { id: true, fullName: true } },
    },
  },
  invoice: { select: { number: true } },
  quotation: { select: { number: true } },
  purchase: { select: { number: true } },
  requestedBy: { select: { id: true, fullName: true } },
  assignedTo: { select: { id: true, fullName: true } },
  ...ASSIGNEE_INCLUDE,
} satisfies Prisma.WorkTaskInclude;

/**
 * «کارِ کارگر» با پیشرفت زنده — POS می‌فرستد، کارگر تیک می‌زند، مدیر درصد را می‌بیند.
 *
 * عمداً **هیچ تماسی با موجودی ندارد**: نه کسر، نه رزرو، نه حرکتِ لجر. فقط یک
 * تابلوی کار. `doneItems/totalItems` همیشه از آیتم‌ها مشتق می‌شود، ستون جدا
 * نمی‌شود تا منبعِ دروغ درست نشود.
 */
@Injectable()
export class WorkTasksService {
  constructor(
    private prisma: PrismaService,
    private gateway: WorkTasksGateway,
    private events: EventsGateway,
    private operation: InventoryOperationService,
  ) {}

  /**
   * کارگرهایی که می‌شود کار را به آن‌ها تخصیص داد.
   *
   * از `/pick-tasks/workers` به اینجا منتقل شد وقتی صفِ برداشت در همین Task
   * ادغام شد. انتخابگرِ کارگر در صندوق همین را صدا می‌زند.
   */
  listWorkers() {
    return this.prisma.user.findMany({
      where: { role: Role.STAFF },
      select: { id: true, fullName: true, username: true },
      orderBy: { fullName: 'asc' },
    });
  }

  /** فروشنده/مدیر یک Task با چند قلم می‌سازد — موجودی دست نمی‌خورد. */
  async create(
    input: {
      warehouseId: string;
      lines: CreateWorkTaskLine[];
      invoiceId?: string;
      quotationId?: string;
      purchaseId?: string;
      /**
       * چند گیرنده — خالی = «هر کارگری».
       * اگر فقط `assignedToId` آمده باشد (صندوق قدیم)، همان یک نفر است.
       */
      assignedToIds?: string[];
      assignedToId?: string | null;
      note?: string;
      idempotencyKey?: string;
      /** پیش‌فرض PICK — رفتارِ همه‌ی صداکننده‌های موجود دست‌نخورده می‌ماند. */
      kind?: WorkTaskKind;
      /** فوری = مشتری پشت پیشخوان ایستاده. پیش‌فرض عادی. */
      priority?: WorkTaskPriority;
    },
    requestedById?: string,
  ) {
    if (!input.lines?.length) {
      throw new BadRequestException({
        error: 'NO_LINES',
        message: 'حداقل یک کالا باید انتخاب شود',
      });
    }
    input.lines.forEach((l, i) => {
      if (!l.quantity || l.quantity <= 0) {
        throw new BadRequestException({
          error: 'INVALID_QUANTITY',
          lineIndex: i,
          message: 'تعداد باید بزرگ‌تر از صفر باشد',
        });
      }
    });

    // ارسال دوباره (دبل‌کلیک یا retry شبکه) Task تکراری نمی‌سازد.
    if (input.idempotencyKey) {
      const existing = await this.prisma.workTask.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        select: { id: true },
      });
      if (existing) return this.findOne(existing.id);
    }

    const assigneeIds = this.resolveAssigneeIds(input);
    // یک نفر → ستون قدیم هم پر می‌شود؛ چند نفر → فقط جدول assignees.
    const primaryAssignee =
      assigneeIds.length === 1 ? assigneeIds[0]! : null;

    const task = await this.prisma.workTask.create({
      data: {
        warehouseId: input.warehouseId,
        kind: input.kind ?? WorkTaskKind.PICK,
        priority: input.priority ?? WorkTaskPriority.NORMAL,
        invoiceId: input.invoiceId ?? null,
        quotationId: input.quotationId ?? null,
        purchaseId: input.purchaseId ?? null,
        assignedToId: primaryAssignee,
        requestedById: requestedById ?? null,
        note: input.note ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        items: {
          create: input.lines.map((l) => ({
            productId: l.productId,
            locationId: l.locationId ?? null,
            quantity: l.quantity,
          })),
        },
        ...(assigneeIds.length
          ? {
              assignees: {
                create: assigneeIds.map((userId) => ({ userId })),
              },
            }
          : {}),
      },
    });

    // همان لحظه به گوشی کارگر push — گیرنده‌های مشخص فقط آن‌ها؛
    // «هر کارگری» برای همه‌ی اتصال‌های زنده. اپ گوشی با این پیام فوراً تازه می‌شود.
    this.gateway.emitCreated(
      [task.id],
      assigneeIds.length ? assigneeIds : null,
    );
    // POS هم لیستش را تازه کند (پیشرفت ۰٪ در ابتدا).
    this.events.broadcast({ type: 'work-task.progress', taskId: task.id });

    return this.findOne(task.id);
  }

  /** صف کارهای کارگر — تخصیصی به خودش + بدون‌تخصیص؛ لغوشده‌ها دیده نمی‌شوند. */
  async findForWorker(userId: string, warehouseId?: string) {
    const tasks = await this.prisma.workTask.findMany({
      where: {
        status: { not: WorkTaskStatus.CANCELLED },
        ...(warehouseId ? { warehouseId } : {}),
        OR: [
          // چندنفره: فقط اگر در جدول assignees باشد
          { assignees: { some: { userId } } },
          // بدون ردیف assignee: منطق قدیم (هر کارگری / یک نفر)
          {
            AND: [
              { assignees: { none: {} } },
              { OR: [{ assignedToId: null }, { assignedToId: userId }] },
            ],
          },
        ],
      },
      include: SUMMARY_INCLUDE,
      /*
       * فوری‌ها اول، بعد قدیمی‌ترها.
       *
       * `desc` روی تاریخ غلط بود: تازه‌ترین کار بالا می‌نشست و کاری که سه روز
       * معطل مانده ته صف. صف کارِ انسانی باید از قدیمی‌ترین خالی شود، وگرنه
       * همیشه همان یکی می‌ماند.
       */
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });
    return tasks.map((t) => this.toTaskDto(t));
  }

  /** نمای فروشنده/مدیر روی همه‌ی کارها + پیشرفت. */
  async findMany(filter: {
    status?: WorkTaskStatus;
    warehouseId?: string;
    invoiceId?: string;
  }) {
    const where: Prisma.WorkTaskWhereInput = {};
    if (filter.status) where.status = filter.status;
    if (filter.warehouseId) where.warehouseId = filter.warehouseId;
    if (filter.invoiceId) where.invoiceId = filter.invoiceId;

    const tasks = await this.prisma.workTask.findMany({
      where,
      include: SUMMARY_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return tasks.map((t) => this.toTaskDto(t));
  }

  /** جزئیات کامل یک Task. کارگر فقط کارِ خودش/بدون‌تخصیص را می‌بیند. */
  async findOne(id: string, viewer?: { userId: string; role: Role }) {
    const task = await this.prisma.workTask.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }
    // کارگر نباید کارِ تخصیص‌یافته به دیگری یا کارِ لغوشده را ببیند.
    if (viewer?.role === Role.STAFF) {
      if (
        task.status === WorkTaskStatus.CANCELLED ||
        !this.isVisibleToWorker(task, viewer.userId)
      ) {
        throw new NotFoundException({
          error: 'WORK_TASK_NOT_FOUND',
          message: 'کار پیدا نشد',
        });
      }
    }
    return this.toTaskDto(task, { withItems: true });
  }

  /**
   * تیک‌های آفلاین کارگر — batch از outbox گوشی می‌آید.
   *
   * هر قلم ادعای اتمیک دارد: `updateMany where status=PENDING` — دو کارگرِ
   * هم‌زمان روی Taskِ بدون‌تخصیص نمی‌توانند یک قلم را دو بار بزنند. `clientMutationId`
   * همان تیک را idempotent می‌کند: تکرارِ sync (شبکه‌ی قطع‌ووصل) «موفق» برمی‌گردد
   * و صفِ گوشی پاک می‌شود — نه خطا.
   */
  async syncMutations(userId: string, mutations: SyncMutation[]) {
    if (!mutations?.length) {
      throw new BadRequestException({
        error: 'NO_MUTATIONS',
        message: 'هیچ تیکی ارسال نشده',
      });
    }

    const results: Array<{
      clientMutationId: string;
      taskId: string;
      itemId: string;
      status:
        | 'OK'
        | 'ALREADY_DONE'
        | 'TASK_CANCELLED'
        | 'TASK_NOT_VISIBLE'
        | 'ITEM_NOT_FOUND'
        // سه‌تای زیر فقط برای کارِ چیدن معنا دارند.
        | 'MISSING_DESTINATION'
        | 'DESTINATION_NOT_FOUND'
        | 'TRANSFER_FAILED';
    }> = [];
    const affectedTaskIds = new Set<string>();

    for (const m of mutations) {
      const item = await this.prisma.workTaskItem.findUnique({
        where: { id: m.itemId },
        include: {
          task: { include: { assignees: { select: { userId: true } } } },
        },
      });

      if (!item || item.taskId !== m.taskId) {
        results.push({ ...m, status: 'ITEM_NOT_FOUND' });
        continue;
      }

      const task = item.task;
      if (task.status === WorkTaskStatus.CANCELLED) {
        results.push({ ...m, status: 'TASK_CANCELLED' });
        continue;
      }
      if (!this.isVisibleToWorker(task, userId)) {
        results.push({ ...m, status: 'TASK_NOT_VISIBLE' });
        continue;
      }

      // قبلاً DONE شده؟ همان کلید → پخشِ دوباره (OK)؛ کلیدِ دیگر → دیگری برده.
      if (item.status === WorkTaskItemStatus.DONE) {
        results.push({
          ...m,
          status:
            item.clientMutationId === m.clientMutationId
              ? 'OK'
              : 'ALREADY_DONE',
        });
        continue;
      }

      /*
       * کارِ چیدن باید مقصد داشته باشد.
       *
       * تیکِ کارِ **برداشتن** عمداً به موجودی دست نمی‌زند — کسر واقعی موقع ثبت
       * فاکتور انجام می‌شود. ولی برای چیدن، اگر تیک چیزی جابه‌جا نکند، جنس تا
       * ابد در انبار موقت می‌ماند و صف هیچ‌وقت خالی نمی‌شود.
       *
       * پس تیک و انتقال **یک چیزند**: در یک تراکنش، یا هر دو یا هیچ‌کدام. اگر
       * جدا بودند، یک قطعی وسط کار قلمی می‌ساخت که «انجام شده» است ولی جنسش
       * هنوز در انبار موقت — و دیگر کسی سراغش نمی‌رفت، چون از صف بیرون رفته.
       */
      const isPutaway = task.kind === WorkTaskKind.PUTAWAY;
      let destinationId: string | null = null;

      if (isPutaway) {
        const barcode = m.toLocationBarcode?.trim();

        if (!barcode) {
          results.push({ ...m, status: 'MISSING_DESTINATION' });
          continue;
        }

        // مقصد باید در همان انبار و فعال باشد — وگرنه جنس روی قفسه‌ای می‌نشیند
        // که در درخت نیست و «بی‌صاحب» می‌شود.
        const destination = await this.prisma.location.findFirst({
          where: { barcode, warehouseId: task.warehouseId, isActive: true },
          select: { id: true },
        });

        if (!destination) {
          results.push({ ...m, status: 'DESTINATION_NOT_FOUND' });
          continue;
        }

        destinationId = destination.id;
      }

      // ادعای اتمیک — اگر race ببازیم و قلم را دیگری برده، DONE می‌بینیم و دوباره چک می‌کنیم.
      let claimed: { count: number };

      try {
        claimed = await this.prisma.$transaction(async (tx) => {
          const c = await tx.workTaskItem.updateMany({
            where: { id: m.itemId, status: WorkTaskItemStatus.PENDING },
            data: {
              status: WorkTaskItemStatus.DONE,
              doneById: userId,
              doneAt: new Date(),
              clientMutationId: m.clientMutationId,
            },
          });

          // فقط برنده‌ی ادعا جنس را جابه‌جا می‌کند؛ وگرنه تیکِ تکراری موجودی را
          // دو بار منتقل می‌کرد.
          if (c.count === 1 && isPutaway && item.locationId && destinationId) {
            await this.operation.execute(
              {
                type: 'TRANSFER',
                productId: item.productId,
                locationId: item.locationId,
                toLocationId: destinationId,
                quantity: item.quantity,
                userId,
                source: 'PUTAWAY',
                note: 'چیدن کالای رسیده',
              },
              tx,
            );
          }

          return c;
        });
      } catch {
        // انتقال نشد — مثلاً جنس بین ثبت فاکتور و چیدن جای دیگری رفته. تیک هم
        // برنگشت، پس قلم در صف می‌ماند و کارگر دوباره تلاش می‌کند.
        results.push({ ...m, status: 'TRANSFER_FAILED' });
        continue;
      }

      if (claimed.count === 1) {
        results.push({ ...m, status: 'OK' });
        affectedTaskIds.add(m.taskId);
      } else {
        const now = await this.prisma.workTaskItem.findUnique({
          where: { id: m.itemId },
        });
        results.push({
          ...m,
          status:
            now?.clientMutationId === m.clientMutationId
              ? 'OK'
              : 'ALREADY_DONE',
        });
        if (now?.clientMutationId === m.clientMutationId)
          affectedTaskIds.add(m.taskId);
      }
    }

    // وضعیت هر Taskِ دست‌خورده را بازمحاسبه کن و progress را push کن.
    for (const taskId of affectedTaskIds) {
      await this.refreshStatusAndNotify(taskId);
    }

    return { results };
  }

  async cancel(id: string, reason?: string) {
    const claimed = await this.prisma.workTask.updateMany({
      where: {
        id,
        status: { in: [WorkTaskStatus.PENDING, WorkTaskStatus.IN_PROGRESS] },
      },
      data: {
        status: WorkTaskStatus.CANCELLED,
        cancelReason: reason ?? null,
        cancelledAt: new Date(),
      },
    });
    if (claimed.count === 0) {
      const current = await this.prisma.workTask.findUnique({
        where: { id },
        select: { status: true },
      });
      if (!current) {
        throw new NotFoundException({
          error: 'WORK_TASK_NOT_FOUND',
          message: 'کار پیدا نشد',
        });
      }
      throw new ConflictException({
        error: 'NOT_CANCELLABLE',
        status: current.status,
        message:
          current.status === WorkTaskStatus.COMPLETED
            ? 'این کار تمام شده — قابل لغو نیست'
            : 'این کار قبلاً لغو شده است',
      });
    }
    const task = await this.findOne(id);
    const fromAssignees = (task.assignees ?? [])
      .map((a: { id: string }) => a.id)
      .filter(Boolean);
    const notifyIds = fromAssignees.length
      ? fromAssignees
      : task.assignedToId
        ? [task.assignedToId]
        : null;
    this.gateway.emitCancelled([id], notifyIds);
    this.events.broadcast({ type: 'work-task.progress', taskId: id });
    return task;
  }

  async complete(
    id: string,
    doneById?: string,
    opts?: {
      toLocationId?: string;
      toLocationBarcode?: string;
      destinations?: Record<string, string>;
    },
  ) {
    const task = await this.prisma.workTask.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }
    if (task.status === WorkTaskStatus.COMPLETED) return this.findOne(id);
    if (task.status === WorkTaskStatus.CANCELLED) {
      throw new ConflictException({
        error: 'TASK_CANCELLED',
        message: 'این کار لغو شده است',
      });
    }

    const pendingItems = (task.items ?? []).filter(
      (i) => i.status === WorkTaskItemStatus.PENDING,
    );
    const effectiveDoneById = doneById || task.assignedToId || null;

    if (task.kind === WorkTaskKind.PUTAWAY && pendingItems.length > 0) {
      const resolvedDestinations = new Map<string, string>();
      const sharedId = opts?.toLocationId?.trim();
      const sharedBarcode = opts?.toLocationBarcode?.trim();

      for (const item of pendingItems) {
        const perItemDest = opts?.destinations?.[item.id]?.trim();
        const destRef = perItemDest || sharedId || sharedBarcode;
        if (!destRef) {
          throw new BadRequestException({
            error: 'PUTAWAY_REQUIRES_DESTINATION',
            itemId: item.id,
            message:
              'برای تکمیل کار چیدن، تعیین قفسه مقصد برای همه‌ی اقلام باقی‌مانده الزامی است',
          });
        }

        const destination = await this.prisma.location.findFirst({
          where: {
            warehouseId: task.warehouseId,
            isActive: true,
            deletedAt: null,
            OR: [{ id: destRef }, { barcode: destRef }],
          },
          select: { id: true },
        });
        if (!destination) {
          throw new BadRequestException({
            error: 'DESTINATION_NOT_FOUND',
            itemId: item.id,
            message: 'قفسه مقصد معتبر در انبار این کار پیدا نشد',
          });
        }
        resolvedDestinations.set(item.id, destination.id);
      }

      await this.prisma.$transaction(async (tx) => {
        const now = new Date();
        for (const item of pendingItems) {
          const claimed = await tx.workTaskItem.updateMany({
            where: { id: item.id, status: WorkTaskItemStatus.PENDING },
            data: {
              status: WorkTaskItemStatus.DONE,
              doneById: effectiveDoneById,
              doneAt: now,
            },
          });
          const destId = resolvedDestinations.get(item.id);
          if (claimed.count === 1 && item.locationId && destId) {
            await this.operation.execute(
              {
                type: 'TRANSFER',
                productId: item.productId,
                locationId: item.locationId,
                toLocationId: destId,
                quantity: item.quantity,
                userId: doneById ?? null,
                source: 'PUTAWAY',
                note: 'چیدن کالای رسیده',
              },
              tx,
            );
          }
        }

        await tx.workTask.update({
          where: { id },
          data: { status: WorkTaskStatus.COMPLETED },
        });
      });
    } else {
      await this.prisma.$transaction(async (tx) => {
        await tx.workTaskItem.updateMany({
          where: { taskId: id, status: WorkTaskItemStatus.PENDING },
          data: {
            status: WorkTaskItemStatus.DONE,
            doneById: effectiveDoneById,
            doneAt: new Date(),
          },
        });

        await tx.workTask.update({
          where: { id },
          data: {
            status: WorkTaskStatus.COMPLETED,
          },
        });
      });
    }

    await this.refreshStatusAndNotify(id);
    return this.findOne(id);
  }

  async reassign(id: string, assigneeIds: string[]) {
    const task = await this.prisma.workTask.findUnique({ where: { id } });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }

    const uniqueIds = [
      ...new Set(
        (assigneeIds ?? []).filter(
          (uid): uid is string => typeof uid === 'string' && uid.trim().length > 0,
        ),
      ),
    ];
    const primary = uniqueIds.length === 1 ? uniqueIds[0]! : null;

    await this.prisma.$transaction(async (tx) => {
      await tx.workTaskAssignee.deleteMany({ where: { taskId: id } });
      if (uniqueIds.length) {
        await tx.workTaskAssignee.createMany({
          data: uniqueIds.map((userId) => ({ taskId: id, userId })),
        });
      }
      await tx.workTask.update({
        where: { id },
        data: { assignedToId: primary },
      });
    });

    this.gateway.emitCreated([id], uniqueIds.length ? uniqueIds : null);
    this.events.broadcast({ type: 'work-task.progress', taskId: id });
    return this.findOne(id);
  }

  async updatePriority(id: string, priority: WorkTaskPriority) {
    if (!priority || !Object.values(WorkTaskPriority).includes(priority)) {
      throw new BadRequestException({
        error: 'INVALID_PRIORITY',
        message: 'مقدار اولویت نامعتبر است',
      });
    }
    const task = await this.prisma.workTask.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }

    await this.prisma.workTask.update({
      where: { id },
      data: { priority },
    });
    this.events.broadcast({ type: 'work-task.progress', taskId: id });
    return this.findOne(id);
  }

  async update(
    id: string,
    input: UpdateWorkTaskInput,
    actor?: { userId?: string; id?: string; role?: Role },
  ) {
    const task = await this.prisma.workTask.findUnique({
      where: { id },
      include: {
        items: { select: { id: true, status: true } },
        assignees: { select: { userId: true } },
      },
    });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }

    this.assertCanManageTask(task, actor);

    if (
      task.status === WorkTaskStatus.COMPLETED ||
      task.status === WorkTaskStatus.CANCELLED
    ) {
      throw new ConflictException({
        error: 'TASK_NOT_EDITABLE',
        message: 'کار تکمیل‌شده یا لغوشده قابل ویرایش نیست',
      });
    }

    if (
      input.priority !== undefined &&
      !Object.values(WorkTaskPriority).includes(input.priority)
    ) {
      throw new BadRequestException({
        error: 'INVALID_PRIORITY',
        message: 'مقدار اولویت نامعتبر است',
      });
    }

    if (input.items !== undefined) {
      if (!Array.isArray(input.items) || input.items.length === 0) {
        throw new BadRequestException({
          error: 'NO_LINES',
          message: 'حداقل یک کالا باید انتخاب شود',
        });
      }
      input.items.forEach((l, i) => {
        if (!l.productId || !l.quantity || l.quantity <= 0) {
          throw new BadRequestException({
            error: 'INVALID_QUANTITY',
            lineIndex: i,
            message: 'تعداد باید بزرگ‌تر از صفر باشد',
          });
        }
      });
      const hasDone = (task.items ?? []).some(
        (i) => i.status === WorkTaskItemStatus.DONE,
      );
      if (hasDone) {
        throw new ConflictException({
          error: 'ITEMS_ALREADY_STARTED',
          message: 'پس از تیک خوردن اقلام، فهرست اقلام قابل جایگزینی نیست',
        });
      }
    }

    const assigneeIds =
      input.assignedToIds !== undefined
        ? [
            ...new Set(
              input.assignedToIds.filter(
                (uid): uid is string =>
                  typeof uid === 'string' && uid.trim().length > 0,
              ),
            ),
          ]
        : undefined;

    await this.prisma.$transaction(async (tx) => {
      if (assigneeIds !== undefined) {
        await tx.workTaskAssignee.deleteMany({ where: { taskId: id } });
        if (assigneeIds.length > 0) {
          await tx.workTaskAssignee.createMany({
            data: assigneeIds.map((userId) => ({ taskId: id, userId })),
          });
        }
      }

      if (input.items !== undefined) {
        await tx.workTaskItem.deleteMany({ where: { taskId: id } });
        await tx.workTaskItem.createMany({
          data: input.items.map((l) => ({
            taskId: id,
            productId: l.productId,
            locationId: l.locationId ?? null,
            quantity: l.quantity,
          })),
        });
      }

      await tx.workTask.update({
        where: { id },
        data: {
          ...(input.note !== undefined ? { note: input.note.trim() || null } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.warehouseId !== undefined ? { warehouseId: input.warehouseId } : {}),
          ...(assigneeIds !== undefined
            ? {
                assignedToId:
                  assigneeIds.length === 1 ? assigneeIds[0]! : null,
              }
            : {}),
        },
      });
    });

    if (assigneeIds !== undefined) {
      this.gateway.emitCreated([id], assigneeIds.length ? assigneeIds : null);
    }
    this.events.broadcast({ type: 'work-task.progress', taskId: id });
    return this.findOne(id);
  }

  async remove(
    id: string,
    actor?: { userId?: string; id?: string; role?: Role },
  ) {
    const task = await this.prisma.workTask.findUnique({
      where: { id },
      include: { assignees: { select: { userId: true } } },
    });
    if (!task) {
      throw new NotFoundException({
        error: 'WORK_TASK_NOT_FOUND',
        message: 'کار پیدا نشد',
      });
    }

    this.assertCanManageTask(task, actor);

    if (task.status === WorkTaskStatus.COMPLETED) {
      throw new ConflictException({
        error: 'TASK_COMPLETED',
        message: 'کار تکمیل‌شده قابل حذف نیست',
      });
    }

    await this.prisma.workTask.delete({ where: { id } });

    const fromAssignees = (task.assignees ?? [])
      .map((a) => a.userId)
      .filter(Boolean);
    const notifyIds = fromAssignees.length
      ? fromAssignees
      : task.assignedToId
        ? [task.assignedToId]
        : null;
    this.gateway.emitCancelled([id], notifyIds);
    this.events.broadcast({ type: 'work-task.progress', taskId: id });

    return { deleted: true, id };
  }

  private assertCanManageTask(
    task: { requestedById: string | null },
    actor?: { userId?: string; id?: string; role?: Role },
  ) {
    if (!actor) return;
    const actorId = actor.userId ?? actor.id;
    if (actor.role === Role.ADMIN || actor.role === Role.MANAGER) return;
    if (actorId && task.requestedById === actorId) return;
    throw new ForbiddenException({
      error: 'FORBIDDEN_WORK_TASK_ACTION',
      message: 'فقط ایجادکننده وظیفه یا مدیر مجاز به ویرایش یا حذف آن است',
    });
  }

  /** PENDING → IN_PROGRESS → COMPLETED بر اساس تیک‌ها + push پیشرفت به همه. */
  private async refreshStatusAndNotify(taskId: string) {
    const grouped = await this.prisma.workTaskItem.groupBy({
      by: ['status'],
      where: { taskId },
      _count: { _all: true },
    });
    const total = grouped.reduce((s, g) => s + g._count._all, 0);
    const done =
      grouped.find((g) => g.status === WorkTaskItemStatus.DONE)?._count._all ??
      0;

    let next: WorkTaskStatus;
    if (done >= total && total > 0) next = WorkTaskStatus.COMPLETED;
    else if (done > 0) next = WorkTaskStatus.IN_PROGRESS;
    else next = WorkTaskStatus.PENDING;

    // فقط جلو می‌رود — هیچ‌وقت وضعیت را به عقب برنمی‌گرداند.
    await this.prisma.workTask.updateMany({
      where: {
        id: taskId,
        ...(next === WorkTaskStatus.COMPLETED
          ? {
              status: {
                in: [WorkTaskStatus.PENDING, WorkTaskStatus.IN_PROGRESS],
              },
            }
          : { status: { not: next } }),
      },
      data: { status: next },
    });

    this.events.broadcast({ type: 'work-task.progress', taskId });
  }

  /**
   * گیرنده‌ها را از `assignedToIds` یا `assignedToId` قدیم یکدست می‌کند.
   * خالی = استخر عمومی («هر کارگری»).
   */
  private resolveAssigneeIds(input: {
    assignedToIds?: string[];
    assignedToId?: string | null;
  }): string[] {
    const fromList = (input.assignedToIds ?? []).filter(Boolean);
    if (fromList.length) return [...new Set(fromList)];
    if (input.assignedToId) return [input.assignedToId];
    return [];
  }

  /**
   * آیا این کارگر این Task را می‌بیند؟
   * - اگر ردیف assignees باشد → فقط همان‌ها
   * - وگرنه منطق قدیم: assignedToId null = همه، وگرنه فقط همان نفر
   */
  private isVisibleToWorker(
    task: {
      assignedToId: string | null;
      assignees?: Array<{ userId: string }>;
    },
    userId: string,
  ): boolean {
    const assignees = task.assignees ?? [];
    if (assignees.length > 0) {
      return assignees.some((a) => a.userId === userId);
    }
    return task.assignedToId === null || task.assignedToId === userId;
  }

  private toTaskDto(task: any, opts: { withItems?: boolean } = {}) {
    const allItems = task.items ?? [];
    const doneItems = allItems.filter(
      (i: any) => i.status === WorkTaskItemStatus.DONE,
    ).length;
    const totalItems = task._count?.items ?? allItems.length;
    const assignees = (task.assignees ?? []).map((a: any) => ({
      id: a.user?.id ?? a.userId,
      fullName: a.user?.fullName ?? '',
    }));

    return {
      id: task.id,
      status: task.status,
      // بدونِ این، گوشیِ کارگر نمی‌تواند «بردار و بیاور» را از «ببر بچین» جدا
      // کند و هر دو یک‌شکل نشان داده می‌شوند.
      kind: task.kind,
      priority: task.priority,
      /** چند ساعت است که این کار بی‌جواب مانده — «۳ روز است» را کارگر باید ببیند. */
      ageHours: Math.floor(
        (Date.now() - new Date(task.createdAt).getTime()) / 3_600_000,
      ),
      warehouseId: task.warehouseId,
      invoiceId: task.invoiceId,
      quotationId: task.quotationId,
      purchaseId: task.purchaseId ?? null,
      assignedToId: task.assignedToId,
      note: task.note,
      cancelReason: task.cancelReason,
      createdAt: task.createdAt,
      updatedAt: task.updatedAt,
      doneItems,
      totalItems,
      invoice: task.invoice ? { number: task.invoice.number } : null,
      quotation: task.quotation ? { number: task.quotation.number } : null,
      purchase: task.purchase ? { number: task.purchase.number } : null,
      requestedBy: task.requestedBy ?? null,
      assignedTo: task.assignedTo ?? null,
      assignees,
      items: opts.withItems ? allItems.map(this.toItemDto) : undefined,
    };
  }

  private toItemDto(item: any) {
    return {
      id: item.id,
      taskId: item.taskId,
      status: item.status,
      productId: item.productId,
      locationId: item.locationId,
      quantity: item.quantity,
      doneById: item.doneById,
      doneAt: item.doneAt,
      product: item.product
        ? {
            id: item.product.id,
            name: item.product.name,
            sku: item.product.sku,
            unit: item.product.unit,
          }
        : null,
      location: item.location
        ? {
            id: item.location.id,
            name: item.location.name,
            code: item.location.code,
            barcode: item.location.barcode,
            path: item.location.path,
          }
        : null,
      doneBy: item.doneBy ?? null,
    };
  }
}
