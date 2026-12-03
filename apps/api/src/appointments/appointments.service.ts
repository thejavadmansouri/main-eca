import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  AppointmentSource,
  AppointmentStatus,
  Prisma,
} from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsRemindersService } from './appointments-reminders.service';
import { effectiveRange, intervalsOverlap } from './appointments-overlap';
import {
  CreateAppointmentDto,
  CreateAppointmentResourceDto,
  CreateAppointmentTypeDto,
  CreateBookingLinkDto,
  CreateReminderConfigDto,
  UpdateAppointmentDto,
  UpdateAppointmentResourceDto,
  UpdateAppointmentSettingsDto,
  UpdateAppointmentTypeDto,
  UpdateReminderConfigDto,
} from './dto/appointments.dto';

type DbClient = Prisma.TransactionClient | PrismaService;

const DEFAULT_TYPES: Array<{ code: string; title: string; durationMinutes: number }> = [
  { code: 'MEASUREMENT_VISIT', title: 'بازدید اندازه‌گیری', durationMinutes: 60 },
  { code: 'DESIGN_CONFIRMATION', title: 'تأیید طرح', durationMinutes: 45 },
  { code: 'SHOWROOM_MEETING', title: 'جلسه شوروم', durationMinutes: 60 },
  { code: 'INSTALLATION', title: 'نصب', durationMinutes: 180 },
  { code: 'SERVICE', title: 'خدمات', durationMinutes: 90 },
];

/**
 * هستهٔ تقویم و قرارها.
 *
 * قاعده‌های کلیدی:
 * - **کنترل هم‌زمانی سمت سرور**: برای هر منبع مشترک یک قفل advisory گرفته
 *   می‌شود و سپس تداخل بررسی می‌شود؛ دو فروشندهٔ هم‌زمان روی یک نصاب/شوروم
 *   دقیقاً یکی موفق و دیگری پیام تداخل می‌گیرد.
 * - **بازهٔ نیمه‌باز**: `[start, end)` — پایانِ یکی و شروعِ بعدی تداخل ندارد.
 * - **خوش‌بینانه**: ویرایش با `version` — تغییر هم‌زمان بی‌صدا بازنویسی نمی‌شود.
 */
@Injectable()
export class AppointmentsService {
  private readonly log = new Logger('AppointmentsService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly reminders: AppointmentsRemindersService,
  ) {}

  /** کاشت انواعِ پیش‌فرض و تنظیمات — در onModuleInit. */
  async ensureDefaults() {
    for (const t of DEFAULT_TYPES) {
      await this.prisma.appointmentType.upsert({
        where: { code: t.code },
        create: t,
        update: {},
      });
    }
    await this.prisma.appointmentSettings.findFirst().then(async (s) => {
      if (!s) {
        await this.prisma.appointmentSettings.create({ data: {} });
      }
    });
  }

  // ───────────────────────── انواع قرار ─────────────────────────

  listTypes() {
    return this.prisma.appointmentType.findMany({ orderBy: { title: 'asc' } });
  }

  createType(dto: CreateAppointmentTypeDto) {
    return this.prisma.appointmentType.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        title: dto.title,
        durationMinutes: dto.durationMinutes ?? 60,
        bufferBeforeMinutes: dto.bufferBeforeMinutes ?? 0,
        bufferAfterMinutes: dto.bufferAfterMinutes ?? 0,
        color: dto.color ?? '#64748b',
      },
    });
  }

  async updateType(id: string, dto: UpdateAppointmentTypeDto) {
    const type = await this.prisma.appointmentType.findUnique({ where: { id } });
    if (!type) throw new NotFoundException('نوع قرار یافت نشد');
    return this.prisma.appointmentType.update({
      where: { id },
      data: {
        title: dto.title,
        durationMinutes: dto.durationMinutes,
        bufferBeforeMinutes: dto.bufferBeforeMinutes,
        bufferAfterMinutes: dto.bufferAfterMinutes,
        color: dto.color,
        isActive: dto.isActive,
      },
    });
  }

  // ───────────────────────── منابع مشترک ─────────────────────────

  listResources(kind?: string) {
    return this.prisma.appointmentResource.findMany({
      where: kind ? { kind: kind as any } : undefined,
      orderBy: { name: 'asc' },
      include: {
        employee: { select: { firstName: true, lastName: true, jobTitle: true } },
        user: { select: { fullName: true } },
      },
    });
  }

  createResource(dto: CreateAppointmentResourceDto) {
    return this.prisma.appointmentResource.create({
      data: {
        name: dto.name,
        kind: dto.kind as any,
        employeeId: dto.employeeId ?? null,
        userId: dto.userId ?? null,
      },
    });
  }

  async updateResource(id: string, dto: UpdateAppointmentResourceDto) {
    const r = await this.prisma.appointmentResource.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('منبع یافت نشد');
    return this.prisma.appointmentResource.update({
      where: { id },
      data: {
        name: dto.name,
        kind: dto.kind as any,
        isActive: dto.isActive,
      },
    });
  }

  // ───────────────────────── تنظیمات ─────────────────────────

  async getSettings() {
    let s = await this.prisma.appointmentSettings.findFirst();
    if (!s) s = await this.prisma.appointmentSettings.create({ data: {} });
    return s;
  }

  async updateSettings(dto: UpdateAppointmentSettingsDto) {
    const s = await this.getSettings();
    return this.prisma.appointmentSettings.update({
      where: { id: s.id },
      data: {
        defaultReminderHoursBefore: dto.defaultReminderHoursBefore,
        sameDayOnlyConfirmation: dto.sameDayOnlyConfirmation,
        timezone: dto.timezone,
        workingHoursStart: dto.workingHoursStart,
        workingHoursEnd: dto.workingHoursEnd,
        workingDays: dto.workingDays,
        holidays: dto.holidays,
        bookingLeadMinutes: dto.bookingLeadMinutes,
      },
    });
  }

  listReminderConfigs(typeId?: string) {
    return this.prisma.appointmentReminderConfig.findMany({
      where: typeId ? { typeId } : undefined,
      orderBy: { channel: 'asc' },
    });
  }

  createReminderConfig(dto: CreateReminderConfigDto) {
    return this.prisma.appointmentReminderConfig.create({
      data: {
        typeId: dto.typeId ?? null,
        channel: dto.channel as any,
        templateKey: dto.templateKey ?? null,
        hoursBefore: dto.hoursBefore ?? 24,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateReminderConfig(id: string, dto: UpdateReminderConfigDto) {
    const c = await this.prisma.appointmentReminderConfig.findUnique({
      where: { id },
    });
    if (!c) throw new NotFoundException('تنظیم یادآوری یافت نشد');
    return this.prisma.appointmentReminderConfig.update({
      where: { id },
      data: {
        templateKey: dto.templateKey,
        hoursBefore: dto.hoursBefore,
        isActive: dto.isActive,
      },
    });
  }

  // ───────────────────────── قرارها ─────────────────────────

  /** فهرست با فیلتر؛ کارمندِ بدون مجوزِ مدیریت فقط قرارِ خودش/تیمش را می‌بیند. */
  async list(query: {
    from?: string;
    to?: string;
    resourceId?: string;
    status?: string;
    source?: string;
    responsibleUserId?: string;
    teamId?: string;
    typeId?: string;
    customerId?: string;
    crmLeadId?: string;
    search?: string;
  }, user?: any) {
    const where: Prisma.AppointmentWhereInput = {
      ...(query.status ? { status: query.status as AppointmentStatus } : {}),
      ...(query.source ? { source: query.source as AppointmentSource } : {}),
      ...(query.typeId ? { typeId: query.typeId } : {}),
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.crmLeadId ? { crmLeadId: query.crmLeadId } : {}),
      ...(query.search
        ? { title: { contains: query.search, mode: 'insensitive' } }
        : {}),
      ...(query.responsibleUserId
        ? { responsibleUserId: query.responsibleUserId }
        : {}),
      ...(query.resourceId
        ? { resourceAssignments: { some: { resourceId: query.resourceId } } }
        : {}),
      ...(query.from || query.to
        ? {
            startTime: {
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
            endTime: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
            },
          }
        : {}),
    };

    const restrictions: Prisma.AppointmentWhereInput[] = [];
    const unrestricted = this.isUnrestricted(user);
    const viewerUserId = user?.userId ?? user?.id;
    const viewerTeamId = unrestricted ? null : await this.teamIdForUser(user);

    if (!unrestricted) {
      if (query.teamId && query.teamId !== viewerTeamId) {
        throw new ForbiddenException('دسترسی به قرارهای این تیم مجاز نیست');
      }
      const own: Prisma.AppointmentWhereInput[] = [];
      if (viewerUserId) {
        own.push(
          { responsibleUserId: viewerUserId },
          { participants: { some: { userId: viewerUserId } } },
        );
      }
      if (viewerTeamId) own.push(...this.teamMembershipWhere(viewerTeamId));
      restrictions.push(own.length ? { OR: own } : { id: { in: [] } });
    }

    if (query.teamId) {
      restrictions.push({ OR: this.teamMembershipWhere(query.teamId) });
    }

    if (restrictions.length) {
      where.AND = restrictions;
    }

    return this.prisma.appointment.findMany({
      where,
      orderBy: { startTime: 'asc' },
      include: {
        type: true,
        customer: { select: { id: true, firstName: true, lastName: true } },
        crmLead: { select: { id: true, title: true, stage: true } },
        productionOrder: { select: { id: true, code: true, projectTitle: true } },
        responsibleUser: { select: { id: true, fullName: true } },
        guests: true,
        participants: { include: { user: { select: { fullName: true } } } },
        resourceAssignments: { include: { resource: true } },
      },
    });
  }

  async getById(id: string, user?: any) {
    const a = await this.prisma.appointment.findUnique({
      where: { id },
      include: {
        type: true,
        customer: true,
        crmLead: true,
        productionOrder: { select: { id: true, code: true, projectTitle: true } },
        responsibleUser: { select: { id: true, fullName: true } },
        guests: true,
        participants: {
          include: {
            user: { select: { id: true, fullName: true } },
            employee: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        resourceAssignments: { include: { resource: true } },
        history: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!a) throw new NotFoundException('قرار یافت نشد');
    if (user) this.assertScoped(a, user);
    return a;
  }

  /** کارمندِ دارای مجوزِ مشاهده فقط قرارِ خودش را می‌بیند — وگرنه ۴۰۳. */
  private assertScoped(appointment: any, user: any) {
    if (!this.scopeForUser(user)) return; // مدیر/مدیریت — بدون محدودیت
    const allowed =
      appointment.responsibleUserId === user.id ||
      (appointment.participants ?? []).some((p: any) => p.userId === user.id);
    if (!allowed) {
      throw new ForbiddenException('دسترسی به این قرار مجاز نیست');
    }
  }

  async create(dto: CreateAppointmentDto, actor?: any) {
    if (dto.idempotencyKey) {
      const existing = await this.prisma.appointment.findUnique({
        where: { idempotencyKey: dto.idempotencyKey },
        include: { guests: true, resourceAssignments: true, type: true },
      });
      if (existing) return existing;
    }

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('پایان قرار باید بعد از شروع آن باشد');
    }

    const type = await this.prisma.appointmentType.findUnique({
      where: { id: dto.typeId },
    });
    if (!type || !type.isActive) {
      throw new BadRequestException('نوع قرار یافت نشد یا غیرفعال است');
    }

    const resourceIds = [...new Set(dto.resourceIds ?? [])];
    await this.ensureResourcesActive(resourceIds);

    const participantUserIds = new Set<string>();
    const participantEmployeeIds = new Set<string>();
    for (const u of dto.participantUserIds ?? []) participantUserIds.add(u);
    for (const e of dto.participantEmployeeIds ?? []) participantEmployeeIds.add(e);
    for (const p of dto.participants ?? []) {
      if (p.userId) participantUserIds.add(p.userId);
      if (p.employeeId) participantEmployeeIds.add(p.employeeId);
    }

    const initialStatus = (dto.status as AppointmentStatus) || AppointmentStatus.SCHEDULED;
    const source = (dto.source as AppointmentSource) || AppointmentSource.INTERNAL;

    const created = this.prisma.$transaction(async (tx) => {
      await this.acquireResourceLocks(tx, resourceIds);

      const conflicts = await this.findConflicts(tx, {
        start,
        end,
        resourceIds,
        bufferBefore: type.bufferBeforeMinutes,
        bufferAfter: type.bufferAfterMinutes,
      });
      if (conflicts.length) {
        throw new ConflictException({
          error: 'RESOURCE_CONFLICT',
          message: 'منبع انتخابی در این بازه رزرو شده است — زمان جدیدی انتخاب کنید',
          conflicts: conflicts.map((c) => ({
            id: c.id,
            title: c.title,
            startTime: c.startTime,
            endTime: c.endTime,
          })),
        });
      }

      const appointment = await tx.appointment.create({
        data: {
          typeId: type.id,
          title: dto.title,
          customerId: dto.customerId ?? null,
          crmLeadId: dto.crmLeadId ?? null,
          productionOrderId: dto.productionOrderId ?? null,
          responsibleUserId: dto.responsibleUserId ?? null,
          address: dto.address,
          privateNote: dto.privateNote,
          startTime: start,
          endTime: end,
          timezone: dto.timezone ?? 'Asia/Tehran',
          status: initialStatus,
          source,
          idempotencyKey: dto.idempotencyKey ?? null,
          guests: {
            create: (dto.guests ?? []).map((g) => ({
              name: g.name,
              phone: g.phone ?? null,
              email: g.email ?? null,
            })),
          },
          participants: {
            create: [
              ...[...participantUserIds].map((userId) => ({ userId })),
              ...[...participantEmployeeIds].map((employeeId) => ({
                employeeId,
              })),
            ],
          },
          resourceAssignments: {
            create: resourceIds.map((resourceId) => ({ resourceId })),
          },
          history: {
            create: {
              changeType: 'CREATED',
              note: 'ثبت قرار',
              actorUserId: actor?.id ?? null,
            },
          },
        },
        include: { type: true, guests: true, resourceAssignments: true },
      });

      await this.reminders.scheduleForAppointment(
        appointment.id,
        {
          version: appointment.version,
          channels: dto.inviteChannels,
          hoursBefore: dto.reminderHoursBefore ?? undefined,
          sendConfirmation: dto.sendConfirmation,
        },
        tx,
      );

      return appointment;
    });

    try {
      return await created;
    } catch (e) {
      if (this.isIdempotencyRaceLost(e, dto.idempotencyKey)) {
        const existing = await this.prisma.appointment.findUnique({
          where: { idempotencyKey: dto.idempotencyKey },
          include: { guests: true, resourceAssignments: true, type: true },
        });
        if (existing) return existing;
      }
      throw e;
    }
  }

  private isIdempotencyRaceLost(e: unknown, key?: string): boolean {
    if (!key) return false;
    return (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === 'P2002' &&
      JSON.stringify((e.meta as any)?.target ?? '').includes('idempotencyKey')
    );
  }

  async update(id: string, dto: UpdateAppointmentDto, actor?: any) {
    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('قرار یافت نشد');

    const data: Prisma.AppointmentUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.privateNote !== undefined) data.privateNote = dto.privateNote;
    if (dto.responsibleUserId !== undefined) {
      data.responsibleUser = dto.responsibleUserId
        ? { connect: { id: dto.responsibleUserId } }
        : { disconnect: true };
    }
    if (dto.typeId !== undefined) data.type = { connect: { id: dto.typeId } };

    const updated = await this.applyVersionedUpdate(id, dto.version, data, {
      changeType: 'UPDATED',
      actor,
    });
    if (!updated) {
      throw new ConflictException({
        error: 'STALE_VERSION',
        message: 'این قرار هم‌زمان توسط کاربر دیگری تغییر کرده — بازخوانی و دوباره تلاش کنید',
      });
    }
    return this.getById(id);
  }

  async reschedule(
    id: string,
    dto: { startTime: string; endTime: string; version: number; notifyChannels?: string[] },
    actor?: any,
  ) {
    const existing = await this.prisma.appointment.findUnique({
      where: { id },
      include: { type: true, resourceAssignments: true },
    });
    if (!existing) throw new NotFoundException('قرار یافت نشد');
    if (existing.status === 'CANCELLED') {
      throw new BadRequestException('قرار لغوشده قابل تغییر زمان نیست');
    }

    const start = new Date(dto.startTime);
    const end = new Date(dto.endTime);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('پایان قرار باید بعد از شروع آن باشد');
    }

    const resourceIds = existing.resourceAssignments.map((r) => r.resourceId);

    return this.prisma.$transaction(async (tx) => {
      await this.acquireResourceLocks(tx, resourceIds);
      const conflicts = await this.findConflicts(tx, {
        start,
        end,
        resourceIds,
        bufferBefore: existing.type.bufferBeforeMinutes,
        bufferAfter: existing.type.bufferAfterMinutes,
        excludeId: id,
      });
      if (conflicts.length) {
        throw new ConflictException({
          error: 'RESOURCE_CONFLICT',
          message: 'منبع انتخابی در این بازه رزرو شده است',
          conflicts: conflicts.map((c) => ({ id: c.id, title: c.title, startTime: c.startTime, endTime: c.endTime })),
        });
      }

      const updated = await tx.appointment.updateMany({
        where: { id, version: dto.version },
        data: {
          startTime: start,
          endTime: end,
          version: { increment: 1 },
        },
      });
      if (!updated.count) {
        throw new ConflictException({
          error: 'STALE_VERSION',
          message: 'این قرار هم‌زمان توسط کاربر دیگری تغییر کرده',
        });
      }

      await tx.appointmentHistory.create({
        data: {
          appointmentId: id,
          changeType: 'RESCHEDULED',
          field: 'startTime',
          oldValue: existing.startTime.toISOString(),
          newValue: start.toISOString(),
          actorUserId: actor?.id ?? null,
        },
      });

      // نسخهٔ جدید: یادآوری‌های کهنه لغو و یادآوری تازه برنامه‌ریزی می‌شود.
      const newVersion = dto.version + 1;
      await this.reminders.cancelQueuedForAppointment(id, tx);
      await this.reminders.scheduleForAppointment(
        id,
        { version: newVersion, channels: dto.notifyChannels, purpose: 'RESCHEDULED' },
        tx,
      );

      return this.getById(id);
    });
  }

  async cancel(id: string, dto: { reason?: string; version: number }, actor?: any) {
    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('قرار یافت نشد');

    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.updateMany({
        where: { id, version: dto.version },
        data: { status: AppointmentStatus.CANCELLED, version: { increment: 1 } },
      });
      if (!updated.count) {
        throw new ConflictException({
          error: 'STALE_VERSION',
          message: 'این قرار هم‌زمان توسط کاربر دیگری تغییر کرده',
        });
      }
      await tx.appointmentHistory.create({
        data: {
          appointmentId: id,
          changeType: 'CANCELLED',
          note: dto.reason ?? 'لغو قرار',
          actorUserId: actor?.id ?? null,
        },
      });
      await this.reminders.cancelQueuedForAppointment(id, tx);
    });

    // لغو، ظرفیت منبع را آزاد می‌کند — هیچ قفلی روی منبع باقی نمی‌ماند.
    return this.getById(id);
  }

  async setOutcome(
    id: string,
    dto: { outcome?: string; noShow?: boolean; nextFollowUpAt?: string; nextFollowUpOwnerId?: string; version: number },
    actor?: any,
  ) {
    const existing = await this.prisma.appointment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('قرار یافت نشد');

    const updated = await this.applyVersionedUpdate(
      id,
      dto.version,
      {
        outcome: dto.outcome ?? null,
        noShow: dto.noShow ?? false,
        nextFollowUpAt: dto.nextFollowUpAt ? new Date(dto.nextFollowUpAt) : null,
        nextFollowUpOwner: dto.nextFollowUpOwnerId
          ? { connect: { id: dto.nextFollowUpOwnerId } }
          : { disconnect: true },
        status: dto.noShow ? AppointmentStatus.NO_SHOW : AppointmentStatus.COMPLETED,
      },
      { changeType: 'OUTCOME', actor },
    );
    if (!updated) {
      throw new ConflictException({
        error: 'STALE_VERSION',
        message: 'این قرار هم‌زمان توسط کاربر دیگری تغییر کرده',
      });
    }
    return this.getById(id);
  }

  async history(id: string, user?: any) {
    const a = await this.prisma.appointment.findUnique({
      where: { id },
      include: { participants: true },
    });
    if (!a) throw new NotFoundException('قرار یافت نشد');
    if (user) this.assertScoped(a, user);
    return this.prisma.appointmentHistory.findMany({
      where: { appointmentId: id },
      orderBy: { createdAt: 'asc' },
    });
  }

  listReminders(id: string) {
    return this.prisma.appointmentReminder.findMany({
      where: { appointmentId: id },
      orderBy: { scheduledFor: 'asc' },
    });
  }

  /** تطبیق دستیِ رسیدهای تحویل — فقط خواندن از سرویس‌دهنده، بدون ارسال. */
  reconcileReminderReceipts(limit?: number) {
    return this.reminders.reconcileDeliveryReceipts({ limit });
  }

  // ───────────────────────── تداخل و دسترس‌پذیری ─────────────────────────

  /** بررسی تداخل پیش از ثبت — برای نمایش در فرم. */
  async checkConflicts(input: {
    startTime: string;
    endTime: string;
    resourceIds: string[];
    typeId: string;
    excludeId?: string;
  }) {
    const type = await this.prisma.appointmentType.findUnique({
      where: { id: input.typeId },
    });
    if (!type) throw new NotFoundException('نوع قرار یافت نشد');
    const conflicts = await this.findConflicts(this.prisma, {
      start: new Date(input.startTime),
      end: new Date(input.endTime),
      resourceIds: input.resourceIds,
      bufferBefore: type.bufferBeforeMinutes,
      bufferAfter: type.bufferAfterMinutes,
      excludeId: input.excludeId,
    });
    return {
      available: conflicts.length === 0,
      conflicts: conflicts.map((c) => ({ id: c.id, title: c.title, startTime: c.startTime, endTime: c.endTime })),
    };
  }

  /** ساعت‌های آزاد برای رزرو عمومی — فقط بازه‌های مجاز (ساعت کاری، تعطیلی و بافر). */
  async availability(input: {
    from: string;
    to: string;
    resourceIds: string[];
    durationMinutes?: number;
  }) {
    const from = new Date(input.from);
    const to = new Date(input.to);
    const duration = input.durationMinutes ?? 60;
    const settings = await this.getSettings();

    const assignments = await this.prisma.appointmentResourceAssignment.findMany({
      where: { resourceId: { in: input.resourceIds } },
      include: { appointment: { include: { type: true } } },
    });

    // بازهٔ اشغالِ هر قرار با بافرِ نوعِ خودش.
    const busy = assignments
      .filter((a) => a.appointment.status !== 'CANCELLED')
      .map((a) => {
        const r = effectiveRange(
          a.appointment.startTime,
          a.appointment.endTime,
          a.appointment.type?.bufferBeforeMinutes ?? 0,
          a.appointment.type?.bufferAfterMinutes ?? 0,
        );
        return { start: r.start.getTime(), end: r.end.getTime() };
      })
      .filter((b) => b.start < to.getTime() && b.end > from.getTime())
      .sort((a, b) => a.start - b.start);

    const merged: Array<{ start: number; end: number }> = [];
    for (const b of busy) {
      const last = merged[merged.length - 1];
      if (last && b.start <= last.end) {
        last.end = Math.max(last.end, b.end);
      } else {
        merged.push({ ...b });
      }
    }

    const step = 30 * 60_000;
    const free: Array<{ startTime: string; endTime: string }> = [];
    let cursor = from.getTime();

    const withinWorkingHours = (ms: number): boolean => {
      return this.slotWithinWorkingHours(new Date(ms), duration, settings);
    };

    for (const b of merged) {
      while (cursor + duration * 60_000 <= b.start) {
        if (withinWorkingHours(cursor)) {
          free.push(this.slot(cursor, duration));
        }
        cursor += step;
      }
      cursor = Math.max(cursor, b.end);
    }
    while (cursor + duration * 60_000 <= to.getTime()) {
      if (withinWorkingHours(cursor)) {
        free.push(this.slot(cursor, duration));
      }
      cursor += step;
    }

    return {
      busy: merged.map((b) => ({
        startTime: new Date(b.start).toISOString(),
        endTime: new Date(b.end).toISOString(),
      })),
      free,
    };
  }

  private slot(ms: number, duration: number) {
    return {
      startTime: new Date(ms).toISOString(),
      endTime: new Date(ms + duration * 60_000).toISOString(),
    };
  }

  /** آیا بازهٔ [start, start+duration] داخل ساعات کاریِ روزهای کاری می‌گنجد. */
  private slotWithinWorkingHours(
    start: Date,
    durationMinutes: number,
    settings: any,
  ): boolean {
    const tz = settings?.timezone ?? 'Asia/Tehran';
    const workingDays: number[] = settings?.workingDays?.length
      ? settings.workingDays
      : [1, 2, 3, 4, 5, 6];
    const holidays: string[] = settings?.holidays ?? [];
    const startPart = this.localParts(start, tz);
    const endPart = this.localParts(
      new Date(start.getTime() + durationMinutes * 60_000),
      tz,
    );

    if (!workingDays.includes(startPart.jalaliWeekday)) return false;
    if (holidays.includes(startPart.dateKey)) return false;

    const startMin = this.minutesOf(startPart);
    const endMin = this.minutesOf(endPart);
    const open = this.minutesOfTime(settings?.workingHoursStart ?? '08:00');
    const close = this.minutesOfTime(settings?.workingHoursEnd ?? '18:00');

    // کلِ بازه باید در یک روزِ کاری و داخلِ ساعتِ کاری باشد.
    if (startPart.dateKey !== endPart.dateKey) return false;
    return startMin >= open && endMin <= close;
  }

  private localParts(date: Date, tz: string) {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    });
    const parts: Record<string, string> = {};
    for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
    const jsWeekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(
      parts.weekday,
    );
    // ۱=شنبه … ۷=جمعه
    const jalaliWeekday = ((jsWeekday + 1) % 7) + 1;
    const dateKey = `${parts.year}-${parts.month}-${parts.day}`;
    return {
      hour: Number(parts.hour),
      minute: Number(parts.minute),
      jalaliWeekday,
      dateKey,
    };
  }

  private minutesOf(p: { hour: number; minute: number }) {
    return p.hour * 60 + p.minute;
  }

  private minutesOfTime(hhmm: string) {
    const [h, m] = hhmm.split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private windowWithinWorkingHours(from: Date, to: Date, settings: any): boolean {
    if (!(from.getTime() < to.getTime())) return false;
    const tz = settings?.timezone ?? 'Asia/Tehran';
    const workingDays: number[] = settings?.workingDays?.length
      ? settings.workingDays
      : [1, 2, 3, 4, 5, 6];
    const holidays: string[] = settings?.holidays ?? [];
    const fromPart = this.localParts(from, tz);
    const toPart = this.localParts(to, tz);
    if (fromPart.dateKey !== toPart.dateKey) return false;
    if (!workingDays.includes(fromPart.jalaliWeekday)) return false;
    if (holidays.includes(fromPart.dateKey)) return false;
    const open = this.minutesOfTime(settings?.workingHoursStart ?? '08:00');
    const close = this.minutesOfTime(settings?.workingHoursEnd ?? '18:00');
    return this.minutesOf(fromPart) >= open && this.minutesOf(toPart) <= close;
  }

  // ───────────────────────── لینک رزرو ─────────────────────────

  createBookingLink(dto: CreateBookingLinkDto) {
    const token = randomBytes(24).toString('hex');
    return this.prisma.appointmentBookingLink.create({
      data: {
        token,
        appointmentId: dto.appointmentId ?? null,
        guestId: dto.guestId ?? null,
        purpose: dto.purpose as any,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      },
    });
  }

  listBookingLinks(appointmentId?: string) {
    return this.prisma.appointmentBookingLink.findMany({
      where: appointmentId ? { appointmentId } : undefined,
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeBookingLink(id: string) {
    const link = await this.prisma.appointmentBookingLink.findUnique({
      where: { id },
    });
    if (!link) throw new NotFoundException('لینک یافت نشد');
    return this.prisma.appointmentBookingLink.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
  }

  // ───────────────────────── رزرو عمومی ─────────────────────────

  /** خواندنِ لینک — هیچ تغییری در وضعیت نمی‌دهد (پیش‌نمایش پیام‌رسان امن است). */
  async resolveBookingLink(token: string) {
    const link = await this.validLink(token);
    if (!link.appointmentId) {
      return {
        token: link.token,
        purpose: link.purpose,
        expiresAt: link.expiresAt,
        revokedAt: link.revokedAt,
        appointment: null,
        canBook: link.purpose === 'BOOK',
        canConfirm: link.purpose === 'CONFIRM',
        canCancel: link.purpose === 'CANCEL',
        canReschedule: link.purpose === 'RESCHEDULE',
      };
    }
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: link.appointmentId },
      include: { type: true, guests: true },
    });
    if (!appointment) throw new NotFoundException('قرار یافت نشد');
    const scopedGuest = link.guestId
      ? (appointment.guests ?? []).find((g) => g.id === link.guestId)
      : null;
    return {
      token: link.token,
      purpose: link.purpose,
      expiresAt: link.expiresAt,
      revokedAt: link.revokedAt,
      appointment: this.publicView(appointment, link.guestId),
      guest: scopedGuest
        ? { id: scopedGuest.id, name: scopedGuest.name, response: scopedGuest.response }
        : null,
      type: appointment.type,
      canBook: link.purpose === 'BOOK',
      canConfirm: link.purpose === 'CONFIRM',
      canCancel: link.purpose === 'CANCEL',
      canReschedule: link.purpose === 'RESCHEDULE',
    };
  }

  /** ساعت‌های آزاد برای رزرو عمومی — فقط بازه‌های مجاز، بدون جزئیاتِ قرارهای دیگر. */
  async publicAvailability(token: string, from: string, to: string) {
    const link = await this.validLink(token);
    if (!link.appointmentId) throw new BadRequestException('لینک رزرو نامعتبر است');
    const context = await this.prisma.appointment.findUnique({
      where: { id: link.appointmentId },
      include: { type: true, resourceAssignments: true },
    });
    if (!context) throw new NotFoundException('قرار یافت نشد');
    const settings = await this.getSettings();
    if (!this.windowWithinWorkingHours(new Date(from), new Date(to), settings)) {
      return { free: [] };
    }
    const resourceIds = context.resourceAssignments.map((r) => r.resourceId);
    const { free } = await this.availability({
      from,
      to,
      resourceIds,
      durationMinutes: context.type.durationMinutes,
    });
    return { free };
  }

  /** ثبت نهایی عمومی — همان کنترل تداخل داخلی را اجرا می‌کند. */
  async publicBook(token: string, dto: {
    startTime: string;
    endTime?: string;
    name: string;
    phone?: string;
    email?: string;
    note?: string;
  }) {
    const link = await this.validLink(token);
    if (link.purpose !== 'BOOK') throw new BadRequestException('این لینک برای رزرو نیست');
    if (!link.appointmentId) throw new BadRequestException('لینک رزرو نامعتبر است');

    const context = await this.prisma.appointment.findUnique({
      where: { id: link.appointmentId },
      include: { type: true, resourceAssignments: true },
    });
    if (!context) throw new NotFoundException('قرار یافت نشد');

    const start = new Date(dto.startTime);
    const end = dto.endTime
      ? new Date(dto.endTime)
      : new Date(start.getTime() + (context.type.durationMinutes ?? 60) * 60_000);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('پایان قرار باید بعد از شروع آن باشد');
    }
    if (start.getTime() <= Date.now()) {
      throw new BadRequestException('زمان انتخابی گذشته است — ساعت دیگری انتخاب کنید');
    }

    const resourceIds = context.resourceAssignments.map((r) => r.resourceId);

    return this.prisma.$transaction(async (tx) => {
      await this.acquireResourceLocks(tx, resourceIds);
      const conflicts = await this.findConflicts(tx, {
        start,
        end,
        resourceIds,
        bufferBefore: context.type.bufferBeforeMinutes,
        bufferAfter: context.type.bufferAfterMinutes,
      });
      if (conflicts.length) {
        throw new ConflictException({
          error: 'RESOURCE_CONFLICT',
          message: 'این ساعت دیگر آزاد نیست — زمان جدیدی انتخاب کنید',
        });
      }

      const appointment = await tx.appointment.create({
        data: {
          typeId: context.typeId,
          title: context.title,
          responsibleUserId: context.responsibleUserId,
          address: context.address,
          startTime: start,
          endTime: end,
          timezone: context.timezone,
          source: AppointmentSource.PUBLIC,
          guests: {
            create: [
              {
                name: dto.name,
                phone: dto.phone ?? null,
                email: dto.email ?? null,
                response: 'ACCEPTED',
                respondedAt: new Date(),
              },
            ],
          },
          resourceAssignments: {
            create: resourceIds.map((resourceId) => ({ resourceId })),
          },
          history: { create: { changeType: 'CREATED', note: 'رزرو عمومی' } },
        },
        include: { type: true, guests: true },
      });

      await this.reminders.scheduleForAppointment(
        appointment.id,
        { version: appointment.version, purpose: 'CONFIRMATION' },
        tx,
      );

      return this.publicView(appointment);
    });
  }

  /** پاسخ مهمان (تأیید/رد/شاید) — فقط در محدودهٔ همان دعوت. */
  async publicRespond(token: string, response: string) {
    const link = await this.validLink(token);
    if (link.purpose !== 'CONFIRM') throw new BadRequestException('این لینک برای پاسخ نیست');
    const guest = await this.guestForLink(link);
    return this.prisma.appointmentGuest.update({
      where: { id: guest.id },
      data: { response: response as any, respondedAt: new Date() },
    });
  }

  /** لغو توسط مهمان — فقط همان قرار. */
  async publicCancel(token: string) {
    const link = await this.validLink(token);
    if (link.purpose !== 'CANCEL') throw new BadRequestException('این لینک برای لغو نیست');
    const guest = await this.guestForLink(link);

    await this.prisma.$transaction(async (tx) => {
      await tx.appointment.update({
        where: { id: guest.appointmentId },
        data: { status: AppointmentStatus.CANCELLED },
      });
      await tx.appointmentHistory.create({
        data: { appointmentId: guest.appointmentId, changeType: 'CANCELLED', note: 'لغو توسط مهمان' },
      });
      await this.reminders.cancelQueuedForAppointment(guest.appointmentId, tx);
    });
    return { cancelled: true };
  }

  /** تغییر زمان توسط مهمان — همان کنترل تداخل و همان محدودهٔ دعوت. */
  async publicReschedule(token: string, dto: { startTime: string; endTime?: string }) {
    const link = await this.validLink(token);
    if (link.purpose !== 'RESCHEDULE') throw new BadRequestException('این لینک برای تغییر زمان نیست');
    const guest = await this.guestForLink(link);

    const existing = await this.prisma.appointment.findUnique({
      where: { id: guest.appointmentId },
      include: { type: true, resourceAssignments: true },
    });
    if (!existing) throw new NotFoundException('قرار یافت نشد');
    if (existing.status === 'CANCELLED') {
      throw new BadRequestException('قرار لغوشده قابل تغییر زمان نیست');
    }

    const existingId = existing.id;
    const type = existing.type;
    const start = new Date(dto.startTime);
    const end = dto.endTime
      ? new Date(dto.endTime)
      : new Date(start.getTime() + (type.durationMinutes ?? 60) * 60_000);
    if (end.getTime() <= start.getTime()) {
      throw new BadRequestException('پایان قرار باید بعد از شروع آن باشد');
    }

    const resourceIds = existing.resourceAssignments.map((r) => r.resourceId);

    await this.prisma.$transaction(async (tx) => {
      await this.acquireResourceLocks(tx, resourceIds);
      const conflicts = await this.findConflicts(tx, {
        start,
        end,
        resourceIds,
        bufferBefore: type.bufferBeforeMinutes,
        bufferAfter: type.bufferAfterMinutes,
        excludeId: existingId,
      });
      if (conflicts.length) {
        throw new ConflictException({
          error: 'RESOURCE_CONFLICT',
          message: 'این ساعت دیگر آزاد نیست — زمان جدیدی انتخاب کنید',
        });
      }

      await tx.appointment.update({
        where: { id: existingId },
        data: { startTime: start, endTime: end, version: { increment: 1 } },
      });
      await tx.appointmentHistory.create({
        data: {
          appointmentId: existingId,
          changeType: 'RESCHEDULED',
          field: 'startTime',
          oldValue: existing.startTime.toISOString(),
          newValue: start.toISOString(),
        },
      });
      await this.reminders.cancelQueuedForAppointment(existingId, tx);
      await this.reminders.scheduleForAppointment(
        existingId,
        { version: existing.version + 1, purpose: 'RESCHEDULED' },
        tx,
      );
    });

    return this.getById(existingId);
  }

  // ───────────────────────── private helpers ─────────────────────────

  private async validLink(token: string) {
    const link = await this.prisma.appointmentBookingLink.findUnique({
      where: { token },
    });
    if (!link || link.revokedAt) {
      throw new NotFoundException('لینک نامعتبر یا ابطال‌شده است');
    }
    if (link.expiresAt && link.expiresAt.getTime() < Date.now()) {
      throw new BadRequestException('لینک منقضی شده است');
    }
    return link;
  }

  private async guestForLink(link: any) {
    const where = link.guestId
      ? { id: link.guestId }
      : link.appointmentId
        ? { appointmentId: link.appointmentId }
        : undefined;
    if (!where) throw new BadRequestException('لینک نامعتبر است');
    const guests = await this.prisma.appointmentGuest.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: 1,
    });
    const guest = guests[0];
    if (!guest) throw new NotFoundException('مهمان یافت نشد');
    if (link.appointmentId && guest.appointmentId !== link.appointmentId) {
      throw new BadRequestException('مهمان خارج از محدودهٔ این دعوت است');
    }
    return guest;
  }

  /** نمای عمومی — بدون یادداشت داخلی و مشخصات سایر مشتریان/مهمان‌ها. */
  private publicView(appointment: any, guestId?: string | null) {
    const guests = (appointment.guests ?? []).filter((g: any) =>
      guestId ? g.id === guestId : true,
    );
    return {
      id: appointment.id,
      title: appointment.title,
      type: appointment.type ? { id: appointment.type.id, title: appointment.type.title } : null,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      timezone: appointment.timezone,
      address: appointment.address,
      status: appointment.status,
      guests: guests.map((g: any) => ({
        id: g.id,
        name: g.name,
        response: g.response,
      })),
    };
  }

  /**
   * آیا کاربر بدون محدودیت دامنه می‌بیند؟ مدیر، مدیر سیستم و دارندهٔ مجوز
   * مدیریت تقویم. فهرست از همین قاعده استفاده می‌کند تا فیلتر `teamId` هرگز
   * دامنهٔ دیدِ کارمند را باز نکند.
   */
  private isUnrestricted(user?: any): boolean {
    if (!user) return true;
    if (user.role === 'ADMIN' || user.role === 'MANAGER') return true;
    const perms: string[] = Array.isArray(user.permissions)
      ? user.permissions
      : [];
    return perms.includes('*') || perms.includes('appointments:manage');
  }

  /** تیم (دپارتمان) کاربر از روی پروندهٔ کارمندیِ متصل به حساب. */
  private async teamIdForUser(user?: any): Promise<string | null> {
    const userId = user?.userId ?? user?.id;
    if (!userId) return null;
    const employee = await this.prisma.employee.findUnique({
      where: { userId },
      select: { departmentId: true },
    });
    return employee?.departmentId ?? null;
  }

  /**
   * عضویتِ یک قرار در تیم: مسئولِ قرار یا هر شرکت‌کنندهٔ داخلی که کارمند/حسابش
   * در آن دپارتمان باشد. مدل جداگانه‌ای برای «تیم» وجود ندارد؛ تیم همان
   * `Department` روی `Employee` است.
   */
  private teamMembershipWhere(teamId: string): Prisma.AppointmentWhereInput[] {
    return [
      { responsibleUser: { employee: { departmentId: teamId } } },
      { participants: { some: { employee: { departmentId: teamId } } } },
      {
        participants: {
          some: { user: { employee: { departmentId: teamId } } },
        },
      },
    ];
  }

  private scopeForUser(user?: any): Prisma.AppointmentWhereInput['OR'] | null {
    if (!user) return null;
    if (user.role === 'ADMIN' || user.role === 'MANAGER') return null;
    const perms: string[] = Array.isArray(user.permissions) ? user.permissions : [];
    if (perms.includes('*') || perms.includes('appointments:manage')) {
      return null;
    }
    // دامنهٔ جزئیات/تاریخچه فقط خودِ کاربر است؛ فهرست، دامنهٔ تیم را جداگانه
    // در `list` اعمال می‌کند.
    return [
      { responsibleUserId: user.id },
      { participants: { some: { userId: user.id } } },
    ];
  }

  private async ensureResourcesActive(resourceIds: string[]) {
    if (!resourceIds.length) return;
    const resources = await this.prisma.appointmentResource.findMany({
      where: { id: { in: resourceIds } },
    });
    if (resources.length !== resourceIds.length) {
      throw new BadRequestException('یک یا چند منبع یافت نشد');
    }
    if (resources.some((r) => !r.isActive)) {
      throw new BadRequestException('یک یا چند منبع غیرفعال است');
    }
  }

  /** قفل مشورتی به ازای هر منبع — ترتیب یکسان برای جلوگیری از بن‌بست. */
  private async acquireResourceLocks(tx: DbClient, resourceIds: string[]) {
    const sorted = [...resourceIds].sort();
    if (!sorted.length) return;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('appt:' || id)) FROM unnest(${sorted}::text[]) AS id`;
  }

  /** تشخیص تداخل با بازهٔ نیمه‌باز و بافر قبل/بعد. */
  private async findConflicts(
    tx: DbClient,
    input: {
      start: Date;
      end: Date;
      resourceIds: string[];
      bufferBefore: number;
      bufferAfter: number;
      excludeId?: string;
    },
  ) {
    if (!input.resourceIds.length) return [];

    const { start: effStart, end: effEnd } = effectiveRange(
      input.start,
      input.end,
      input.bufferBefore,
      input.bufferAfter,
    );

    const assignments = await tx.appointmentResourceAssignment.findMany({
      where: { resourceId: { in: input.resourceIds } },
      include: { appointment: { include: { type: true } } },
    });

    return assignments
      .filter((a) => {
        const appt = a.appointment;
        if (appt.status === 'CANCELLED') return false;
        if (input.excludeId && appt.id === input.excludeId) return false;
        // بازهٔ مؤثرِ قرارِ موجود هم بافرِ خودش را دارد (رفتوآمد).
        const existingRange = effectiveRange(
          appt.startTime,
          appt.endTime,
          appt.type?.bufferBeforeMinutes ?? 0,
          appt.type?.bufferAfterMinutes ?? 0,
        );
        // نیمه‌باز: end == start تداخل نیست.
        return intervalsOverlap(
          existingRange.start,
          existingRange.end,
          effStart,
          effEnd,
        );
      })
      .map((a) => a.appointment);
  }

  /** به‌روزرسانی خوش‌بینانه: فقط وقتی version می‌خواند و شمارنده یکی جلو می‌رود. */
  private async applyVersionedUpdate(
    id: string,
    version: number,
    data: Prisma.AppointmentUpdateInput,
    meta: { changeType: string; actor?: any },
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.updateMany({
        where: { id, version },
        data: { ...data, version: { increment: 1 } },
      });
      if (!updated.count) return false;

      await tx.appointmentHistory.create({
        data: {
          appointmentId: id,
          changeType: meta.changeType,
          actorUserId: meta.actor?.id ?? null,
        },
      });
      return true;
    });
  }
}
