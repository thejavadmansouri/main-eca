import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { resolveEffectiveCapabilities } from '../auth/permissions.catalog';
import {
  getStationAliases,
  getStationLabelFa,
  normalizeStationCode,
} from './station-registry';
import {
  SHIFT_CODES,
  STATION_MEMORY_ENTRY_TYPES,
  type CreateShiftHandoverDto,
  type CreateStationMemoryNoteDto,
  type StationMemoryQueryDto,
} from './dto/phase7-workshop.dto';
import type { WorkshopActor } from './defect-dossier.service';

export type StationMemoryFeedSource =
  | 'MEMORY_NOTE'
  | 'SHIFT_HANDOVER'
  | 'DEFECT_RESOLUTION';

export interface StationMemoryFeedItem {
  id: string;
  source: StationMemoryFeedSource;
  entryType: string;
  stationCode: string;
  stationLabel: string;
  title: string;
  content: string;
  occurredAt: string;
  author: {
    id: string;
    fullName: string;
    username: string;
    role: string;
  } | null;
  downtimeMinutes: number;
  tags: string[];
  mediaUrls: string[];
  isPinned: boolean;
  status: string | null;
  meta: Record<string, unknown>;
}

const USER_BRIEF_SELECT = {
  id: true,
  fullName: true,
  username: true,
  role: true,
} as const;

const ORDER_BRIEF_SELECT = {
  id: true,
  code: true,
  customerName: true,
  projectTitle: true,
} as const;

function sanitizeList(values?: string[] | null): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const cleaned = String(v ?? '').trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

function parseDateOrThrow(value: string, label: string): Date {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new BadRequestException(`مقدار تاریخ ${label} نامعتبر است.`);
  }
  return d;
}

function toIsoSafe(value: Date | string | null | undefined): string {
  if (!value) return new Date(0).toISOString();
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

const SHIFT_LABELS_FA: Record<string, string> = {
  MORNING: 'شیفت صبح',
  EVENING: 'شیفت عصر',
  NIGHT: 'شیفت شب',
  CUSTOM: 'شیفت سفارشی',
};

@Injectable()
export class StationMemoryService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly events?: EventsGateway,
  ) {}

  private resolveActorUserId(actor?: WorkshopActor | null): string {
    const id = String(actor?.userId ?? actor?.id ?? '').trim();
    if (!id) {
      throw new ForbiddenException('هویت کاربر احراز نشده است.');
    }
    return id;
  }

  private assertCanAccessWorkshop(actor?: WorkshopActor | null): string {
    const userId = this.resolveActorUserId(actor);
    const caps = resolveEffectiveCapabilities(actor ?? {});
    if (!caps.canAccessWorkshop) {
      throw new ForbiddenException('دسترسی به تحویل شیفت و حافظه ایستگاه ندارید.');
    }
    return userId;
  }

  private async safeWriteAuditLog(params: {
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    oldData?: unknown;
    newData?: unknown;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: params.userId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          oldData: (params.oldData ?? undefined) as Prisma.InputJsonValue | undefined,
          newData: (params.newData ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    } catch {
      /* خطای ممیزی نباید عملیات اصلی را متوقف کند */
    }
  }

  private emitWorkshopChanged(orderId?: string | null) {
    try {
      this.events?.broadcast({
        type: 'workshop.changed',
        orderId: orderId ?? null,
      });
    } catch {
      /* خطای WS نباید جریان اصلی را متوقف کند */
    }
  }

  /**
   * ثبت گزارش تحویل شیفت ایستگاه (خلاصه WIP، توقف، چالش‌ها و راه‌حل).
   */
  async createShiftHandover(actor: WorkshopActor, dto: CreateShiftHandoverDto) {
    const outgoingUserId = this.assertCanAccessWorkshop(actor);

    const stationCode = normalizeStationCode(dto.stationCode);
    if (!stationCode) {
      throw new BadRequestException('کد ایستگاه برای تحویل شیفت الزامی است.');
    }
    if (!(SHIFT_CODES as readonly string[]).includes(dto.shiftCode)) {
      throw new BadRequestException('نوبت شیفت انتخاب‌شده معتبر نیست.');
    }

    const shiftDate = parseDateOrThrow(dto.shiftDate, 'شیفت');
    const downtimeMinutes = Math.max(0, Math.round(dto.downtimeMinutes ?? 0));
    const mediaUrls = sanitizeList(dto.mediaUrls);
    const tags = sanitizeList(dto.tags);

    const created = await this.prisma.stationShiftHandover.create({
      data: {
        stationCode,
        shiftDate,
        shiftCode: dto.shiftCode,
        outgoingUserId,
        incomingUserId: dto.incomingUserId?.trim() || null,
        wipSummary: dto.wipSummary?.trim() || null,
        downtimeMinutes,
        downtimeReason: dto.downtimeReason?.trim() || null,
        issuesNote: dto.issuesNote?.trim() || null,
        solutionNote: dto.solutionNote?.trim() || null,
        mediaUrls,
        tags,
        status: 'SUBMITTED',
        acknowledgedAt: null,
        acknowledgedById: null,
      },
      include: {
        outgoingUser: { select: USER_BRIEF_SELECT },
        incomingUser: { select: USER_BRIEF_SELECT },
        acknowledgedBy: { select: USER_BRIEF_SELECT },
      },
    });

    await this.safeWriteAuditLog({
      userId: outgoingUserId,
      action: 'STATION_SHIFT_HANDOVER_CREATED',
      entity: 'StationShiftHandover',
      entityId: created.id,
      newData: {
        stationCode,
        shiftDate: shiftDate.toISOString(),
        shiftCode: dto.shiftCode,
        downtimeMinutes,
        incomingUserId: created.incomingUserId,
      },
    });

    this.emitWorkshopChanged(null);
    return created;
  }

  /**
   * تأیید تحویل شیفت توسط اپراتور تحویل‌گیرنده یا سرپرست کارگاه.
   */
  async acknowledgeShiftHandover(actor: WorkshopActor, id: string) {
    const actorUserId = this.assertCanAccessWorkshop(actor);
    const caps = resolveEffectiveCapabilities(actor ?? {});

    const existing = await this.prisma.stationShiftHandover.findUnique({
      where: { id },
      include: {
        outgoingUser: { select: USER_BRIEF_SELECT },
        incomingUser: { select: USER_BRIEF_SELECT },
        acknowledgedBy: { select: USER_BRIEF_SELECT },
      },
    });
    if (!existing) {
      throw new NotFoundException('گزارش تحویل شیفت یافت نشد.');
    }
    if (existing.status === 'ACKNOWLEDGED') {
      throw new BadRequestException('این تحویل شیفت قبلاً تأیید شده است.');
    }
    if (existing.outgoingUserId === actorUserId && !caps.canSuperviseWorkshop) {
      throw new ForbiddenException(
        'تحویل‌دهنده شیفت نمی‌تواند تحویل خود را تأیید کند؛ اپراتور شیفت بعدی یا سرپرست کارگاه باید تأیید نماید.',
      );
    }

    const updated = await this.prisma.stationShiftHandover.update({
      where: { id },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
        acknowledgedById: actorUserId,
        incomingUserId: existing.incomingUserId ?? actorUserId,
      },
      include: {
        outgoingUser: { select: USER_BRIEF_SELECT },
        incomingUser: { select: USER_BRIEF_SELECT },
        acknowledgedBy: { select: USER_BRIEF_SELECT },
      },
    });

    await this.safeWriteAuditLog({
      userId: actorUserId,
      action: 'STATION_SHIFT_HANDOVER_ACKNOWLEDGED',
      entity: 'StationShiftHandover',
      entityId: id,
      oldData: { status: existing.status },
      newData: {
        status: 'ACKNOWLEDGED',
        acknowledgedById: actorUserId,
      },
    });

    this.emitWorkshopChanged(null);
    return updated;
  }

  /**
   * فهرست تحویل شیفت‌های ایستگاه با فیلتر ایستگاه، بازه تاریخ، وضعیت و جستجو.
   */
  async listShiftHandovers(
    actor: WorkshopActor,
    query: StationMemoryQueryDto = {},
  ) {
    this.assertCanAccessWorkshop(actor);

    const where: Prisma.StationShiftHandoverWhereInput = {};
    if (query.stationCode?.trim()) {
      where.stationCode = { in: getStationAliases(query.stationCode) };
    }
    if (query.status?.trim()) {
      where.status = query.status.trim();
    }
    if (query.from || query.to) {
      const shiftDateFilter: Prisma.DateTimeFilter = {};
      if (query.from) shiftDateFilter.gte = parseDateOrThrow(query.from, 'شروع');
      if (query.to) shiftDateFilter.lte = parseDateOrThrow(query.to, 'پایان');
      where.shiftDate = shiftDateFilter;
    }
    if (query.q?.trim()) {
      const term = query.q.trim();
      where.OR = [
        { wipSummary: { contains: term, mode: 'insensitive' } },
        { downtimeReason: { contains: term, mode: 'insensitive' } },
        { issuesNote: { contains: term, mode: 'insensitive' } },
        { solutionNote: { contains: term, mode: 'insensitive' } },
        { tags: { has: term } },
      ];
    }

    const take = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const skip = Math.max(Number(query.offset) || 0, 0);

    const [items, total] = await Promise.all([
      this.prisma.stationShiftHandover.findMany({
        where,
        include: {
          outgoingUser: { select: USER_BRIEF_SELECT },
          incomingUser: { select: USER_BRIEF_SELECT },
          acknowledgedBy: { select: USER_BRIEF_SELECT },
        },
        orderBy: [{ shiftDate: 'desc' }, { createdAt: 'desc' }],
        take,
        skip,
      }),
      typeof this.prisma.stationShiftHandover.count === 'function'
        ? this.prisma.stationShiftHandover.count({ where })
        : Promise.resolve(-1),
    ]);

    return {
      items: items || [],
      total: total >= 0 ? total : (items || []).length,
      limit: take,
      offset: skip,
    };
  }

  /**
   * ثبت یادداشت در حافظه ایستگاه (تجربه، راه‌حل، توقف، نکته دستگاه، ایمنی).
   */
  async createMemoryNote(
    actor: WorkshopActor,
    dto: CreateStationMemoryNoteDto,
  ) {
    const authorUserId = this.assertCanAccessWorkshop(actor);

    const stationCode = normalizeStationCode(dto.stationCode);
    if (!stationCode) {
      throw new BadRequestException('کد ایستگاه الزامی است.');
    }
    if (
      !(STATION_MEMORY_ENTRY_TYPES as readonly string[]).includes(dto.entryType)
    ) {
      throw new BadRequestException('نوع یادداشت حافظه ایستگاه معتبر نیست.');
    }

    const title = String(dto.title ?? '').trim();
    const content = String(dto.content ?? '').trim();
    if (!title || !content) {
      throw new BadRequestException('عنوان و شرح یادداشت الزامی است.');
    }

    const productionOrderId = dto.productionOrderId?.trim() || null;
    if (
      productionOrderId &&
      typeof this.prisma.productionOrder?.findUnique === 'function'
    ) {
      const order = await this.prisma.productionOrder.findUnique({
        where: { id: productionOrderId },
        select: { id: true },
      });
      if (!order) {
        throw new NotFoundException('سفارش تولید مرتبط یافت نشد.');
      }
    }

    const created = await this.prisma.stationMemoryNote.create({
      data: {
        stationCode,
        entryType: dto.entryType,
        title,
        content,
        productionOrderId,
        machineId: dto.machineId?.trim() || null,
        downtimeMinutes: Math.max(0, Math.round(dto.downtimeMinutes ?? 0)),
        mediaUrls: sanitizeList(dto.mediaUrls),
        tags: sanitizeList(dto.tags),
        isPinned: Boolean(dto.isPinned),
        authorUserId,
      },
      include: {
        author: { select: USER_BRIEF_SELECT },
        productionOrder: { select: ORDER_BRIEF_SELECT },
      },
    });

    await this.safeWriteAuditLog({
      userId: authorUserId,
      action: 'STATION_MEMORY_NOTE_CREATED',
      entity: 'StationMemoryNote',
      entityId: created.id,
      newData: {
        stationCode,
        entryType: dto.entryType,
        title,
        isPinned: created.isPinned,
      },
    });

    this.emitWorkshopChanged(productionOrderId);
    return created;
  }

  /**
   * تغییر وضعیت پین (سنجاق) یک یادداشت حافظه ایستگاه.
   */
  async togglePinMemoryNote(actor: WorkshopActor, id: string) {
    const actorUserId = this.assertCanAccessWorkshop(actor);
    const caps = resolveEffectiveCapabilities(actor ?? {});

    const existing = await this.prisma.stationMemoryNote.findUnique({
      where: { id },
      include: {
        author: { select: USER_BRIEF_SELECT },
        productionOrder: { select: ORDER_BRIEF_SELECT },
      },
    });
    if (!existing) {
      throw new NotFoundException('یادداشت حافظه ایستگاه یافت نشد.');
    }
    if (existing.authorUserId !== actorUserId && !caps.canSuperviseWorkshop) {
      throw new ForbiddenException(
        'تنها نویسنده یادداشت یا سرپرست کارگاه می‌تواند وضعیت سنجاق (پین) را تغییر دهد.',
      );
    }

    const updated = await this.prisma.stationMemoryNote.update({
      where: { id },
      data: { isPinned: !existing.isPinned },
      include: {
        author: { select: USER_BRIEF_SELECT },
        productionOrder: { select: ORDER_BRIEF_SELECT },
      },
    });

    await this.safeWriteAuditLog({
      userId: actorUserId,
      action: 'STATION_MEMORY_NOTE_PIN_TOGGLED',
      entity: 'StationMemoryNote',
      entityId: id,
      oldData: { isPinned: existing.isPinned },
      newData: { isPinned: updated.isPinned },
    });

    this.emitWorkshopChanged(existing.productionOrderId);
    return updated;
  }

  /**
   * جستجوی یکپارچه در حافظه ایستگاه:
   * تجمیع StationMemoryNote، StationShiftHandover و راه‌حل/نتایج DefectDossier
   * بر اساس کلیدواژه q، ایستگاه، نوع و بازه تاریخ در یک فید زمانی یکپارچه.
   */
  async searchStationMemory(
    actor: WorkshopActor,
    query: StationMemoryQueryDto = {},
  ) {
    this.assertCanAccessWorkshop(actor);

    const term = String(query.q ?? '').trim();
    const stationAliases = query.stationCode?.trim()
      ? getStationAliases(query.stationCode)
      : null;
    const fromDate = query.from ? parseDateOrThrow(query.from, 'شروع') : null;
    const toDate = query.to ? parseDateOrThrow(query.to, 'پایان') : null;
    const entryTypeFilter = query.entryType?.trim().toUpperCase() || null;
    const take = Math.min(Math.max(Number(query.limit) || 50, 1), 200);

    const includeNotes =
      !entryTypeFilter ||
      entryTypeFilter === 'ALL' ||
      entryTypeFilter === 'MEMORY_NOTE' ||
      (STATION_MEMORY_ENTRY_TYPES as readonly string[]).includes(entryTypeFilter);

    const includeHandovers =
      !entryTypeFilter ||
      entryTypeFilter === 'ALL' ||
      entryTypeFilter === 'SHIFT_HANDOVER' ||
      entryTypeFilter === 'DOWNTIME' ||
      entryTypeFilter === 'SOLUTION';

    const includeDefectResolutions =
      !entryTypeFilter ||
      entryTypeFilter === 'ALL' ||
      entryTypeFilter === 'DEFECT_RESOLUTION' ||
      entryTypeFilter === 'SOLUTION';

    // ۱. فیلتر یادداشت‌های حافظه ایستگاه
    const noteWhere: Prisma.StationMemoryNoteWhereInput = {};
    if (stationAliases) {
      noteWhere.stationCode = { in: stationAliases };
    }
    if (
      entryTypeFilter &&
      (STATION_MEMORY_ENTRY_TYPES as readonly string[]).includes(entryTypeFilter)
    ) {
      noteWhere.entryType = entryTypeFilter;
    }
    if (fromDate || toDate) {
      noteWhere.createdAt = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
    }
    if (term) {
      noteWhere.OR = [
        { title: { contains: term, mode: 'insensitive' } },
        { content: { contains: term, mode: 'insensitive' } },
        { tags: { has: term } },
      ];
    }

    // ۲. فیلتر تحویل شیفت‌ها
    const handoverWhere: Prisma.StationShiftHandoverWhereInput = {};
    if (stationAliases) {
      handoverWhere.stationCode = { in: stationAliases };
    }
    if (fromDate || toDate) {
      handoverWhere.shiftDate = {
        ...(fromDate ? { gte: fromDate } : {}),
        ...(toDate ? { lte: toDate } : {}),
      };
    }
    if (term) {
      handoverWhere.OR = [
        { wipSummary: { contains: term, mode: 'insensitive' } },
        { downtimeReason: { contains: term, mode: 'insensitive' } },
        { issuesNote: { contains: term, mode: 'insensitive' } },
        { solutionNote: { contains: term, mode: 'insensitive' } },
        { tags: { has: term } },
      ];
    }
    if (entryTypeFilter === 'DOWNTIME') {
      handoverWhere.downtimeMinutes = { gt: 0 };
    }
    if (entryTypeFilter === 'SOLUTION') {
      handoverWhere.solutionNote = { not: null };
    }

    // ۳. فیلتر راه‌حل‌ها و نتایج پرونده‌های خرابی
    const defectAnd: Prisma.DefectDossierWhereInput[] = [
      {
        OR: [
          { resolutionNote: { not: null } },
          { evidenceSummary: { not: null } },
          { status: { in: ['RESOLVED', 'CLOSED', 'CONFIRMED'] } },
        ],
      },
    ];
    if (stationAliases) {
      defectAnd.push({
        OR: [
          { originStationCode: { in: stationAliases } },
          { discoveryStationCode: { in: stationAliases } },
          { reworkTargetStationCode: { in: stationAliases } },
        ],
      });
    }
    if (fromDate || toDate) {
      defectAnd.push({
        createdAt: {
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        },
      });
    }
    if (term) {
      defectAnd.push({
        OR: [
          { dossierNumber: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          { evidenceSummary: { contains: term, mode: 'insensitive' } },
          { resolutionNote: { contains: term, mode: 'insensitive' } },
        ],
      });
    }
    const defectWhere: Prisma.DefectDossierWhereInput = { AND: defectAnd };

    const [notes, handovers, defects] = await Promise.all([
      includeNotes && typeof this.prisma.stationMemoryNote?.findMany === 'function'
        ? this.prisma.stationMemoryNote.findMany({
            where: noteWhere,
            include: {
              author: { select: USER_BRIEF_SELECT },
              productionOrder: { select: ORDER_BRIEF_SELECT },
            },
            orderBy: { createdAt: 'desc' },
            take,
          })
        : Promise.resolve([]),

      includeHandovers &&
      typeof this.prisma.stationShiftHandover?.findMany === 'function'
        ? this.prisma.stationShiftHandover.findMany({
            where: handoverWhere,
            include: {
              outgoingUser: { select: USER_BRIEF_SELECT },
              incomingUser: { select: USER_BRIEF_SELECT },
              acknowledgedBy: { select: USER_BRIEF_SELECT },
            },
            orderBy: [{ shiftDate: 'desc' }, { createdAt: 'desc' }],
            take,
          })
        : Promise.resolve([]),

      includeDefectResolutions &&
      typeof this.prisma.defectDossier?.findMany === 'function'
        ? this.prisma.defectDossier.findMany({
            where: defectWhere,
            include: {
              reviewer: { select: USER_BRIEF_SELECT },
              reporter: { select: USER_BRIEF_SELECT },
              productionOrder: { select: ORDER_BRIEF_SELECT },
            },
            orderBy: { updatedAt: 'desc' },
            take,
          })
        : Promise.resolve([]),
    ]);

    const feed: StationMemoryFeedItem[] = [];

    for (const note of notes || []) {
      const code = normalizeStationCode(note.stationCode);
      feed.push({
        id: note.id,
        source: 'MEMORY_NOTE',
        entryType: note.entryType,
        stationCode: code,
        stationLabel: getStationLabelFa(code),
        title: note.title,
        content: note.content,
        occurredAt: toIsoSafe(note.createdAt),
        author: note.author
          ? {
              id: note.author.id,
              fullName: note.author.fullName,
              username: note.author.username,
              role: String(note.author.role),
            }
          : null,
        downtimeMinutes: Number(note.downtimeMinutes ?? 0),
        tags: note.tags ?? [],
        mediaUrls: note.mediaUrls ?? [],
        isPinned: Boolean(note.isPinned),
        status: null,
        meta: {
          productionOrderId: note.productionOrderId ?? null,
          productionOrderCode: note.productionOrder?.code ?? null,
          machineId: note.machineId ?? null,
        },
      });
    }

    for (const h of handovers || []) {
      const code = normalizeStationCode(h.stationCode);
      const parts = [
        h.wipSummary ? `کار در جریان: ${h.wipSummary}` : null,
        h.issuesNote ? `چالش‌ها: ${h.issuesNote}` : null,
        h.solutionNote ? `راه‌حل: ${h.solutionNote}` : null,
        h.downtimeMinutes > 0
          ? `توقف: ${h.downtimeMinutes} دقیقه${h.downtimeReason ? ` (${h.downtimeReason})` : ''}`
          : null,
      ].filter(Boolean);

      feed.push({
        id: h.id,
        source: 'SHIFT_HANDOVER',
        entryType: 'SHIFT_HANDOVER',
        stationCode: code,
        stationLabel: getStationLabelFa(code),
        title: `تحویل ${SHIFT_LABELS_FA[h.shiftCode] ?? h.shiftCode} — ${getStationLabelFa(code)}`,
        content: parts.join(' | ') || 'تحویل شیفت بدون توضیح تکمیلی',
        occurredAt: toIsoSafe(h.shiftDate ?? h.createdAt),
        author: h.outgoingUser
          ? {
              id: h.outgoingUser.id,
              fullName: h.outgoingUser.fullName,
              username: h.outgoingUser.username,
              role: String(h.outgoingUser.role),
            }
          : null,
        downtimeMinutes: Number(h.downtimeMinutes ?? 0),
        tags: h.tags ?? [],
        mediaUrls: h.mediaUrls ?? [],
        isPinned: false,
        status: h.status,
        meta: {
          shiftCode: h.shiftCode,
          shiftDate: toIsoSafe(h.shiftDate),
          incomingUser: h.incomingUser ?? null,
          acknowledgedBy: h.acknowledgedBy ?? null,
          acknowledgedAt: h.acknowledgedAt ? toIsoSafe(h.acknowledgedAt) : null,
          downtimeReason: h.downtimeReason ?? null,
          wipSummary: h.wipSummary ?? null,
          issuesNote: h.issuesNote ?? null,
          solutionNote: h.solutionNote ?? null,
        },
      });
    }

    for (const d of defects || []) {
      const code = normalizeStationCode(
        d.originStationCode ?? d.discoveryStationCode,
      );
      const contentParts = [
        d.resolutionNote ? `نتیجه و راه‌حل: ${d.resolutionNote}` : null,
        d.evidenceSummary ? `شواهد بررسی: ${d.evidenceSummary}` : null,
        !d.resolutionNote && !d.evidenceSummary ? d.description : null,
      ].filter(Boolean);

      const author = d.reviewer ?? d.reporter ?? null;
      feed.push({
        id: d.id,
        source: 'DEFECT_RESOLUTION',
        entryType: 'DEFECT_RESOLUTION',
        stationCode: code,
        stationLabel: getStationLabelFa(code),
        title: `پرونده خرابی ${d.dossierNumber}${d.productionOrder?.code ? ` — سفارش ${d.productionOrder.code}` : ''}`,
        content: contentParts.join(' | '),
        occurredAt: toIsoSafe(d.resolvedAt ?? d.reviewedAt ?? d.updatedAt ?? d.createdAt),
        author: author
          ? {
              id: author.id,
              fullName: author.fullName,
              username: author.username,
              role: String(author.role),
            }
          : null,
        downtimeMinutes: Number(d.reworkMinutes ?? 0),
        tags: [d.symptomCode, d.rootCause].filter(Boolean),
        mediaUrls: d.evidencePhotos ?? [],
        isPinned: false,
        status: d.status,
        meta: {
          dossierNumber: d.dossierNumber,
          discoveryStationCode: normalizeStationCode(d.discoveryStationCode),
          originStationCode: d.originStationCode
            ? normalizeStationCode(d.originStationCode)
            : null,
          symptomCode: d.symptomCode,
          rootCause: d.rootCause,
          disposition: d.disposition ?? null,
          totalDefectCost: d.totalDefectCost ?? 0,
          productionOrderId: d.productionOrderId,
        },
      });
    }

    feed.sort(
      (a, b) =>
        new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime(),
    );

    const sliced = feed.slice(0, take);

    return {
      items: sliced,
      total: feed.length,
      limit: take,
      counts: {
        notes: (notes || []).length,
        handovers: (handovers || []).length,
        defectResolutions: (defects || []).length,
      },
    };
  }
}
