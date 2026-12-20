import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getYear } from 'date-fns-jalali/getYear';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import {
  type CapabilityActor,
  resolveEffectiveCapabilities,
} from '../auth/permissions.catalog';
import {
  getStationAliases,
  getStationLabelFa,
  normalizeStationCode,
} from './station-registry';
import {
  DEFECT_ATTRIBUTION_STATUSES,
  DEFECT_ROOT_CAUSES,
  DEFECT_SEVERITIES,
  DEFECT_SYMPTOM_CODES,
  NON_INDIVIDUAL_DEFECT_ROOT_CAUSES,
  type DefectDossierQueryDto,
  type ReportDefectDossierDto,
  type ReviewDefectDossierDto,
} from './dto/phase7-workshop.dto';

export interface WorkshopActor extends CapabilityActor {
  userId?: string;
  id?: string;
  username?: string;
  fullName?: string;
}

export interface BriefUser {
  id: string;
  fullName: string;
  username: string;
  role: string;
}

export type PieceTimelineEventCategory =
  | 'BARCODE_PRINT'
  | 'SCAN'
  | 'HANDOVER'
  | 'WORK_SESSION'
  | 'ASSEMBLY_BINDING'
  | 'DEFECT_REPORTED'
  | 'DEFECT_EVENT'
  | 'REMAKE_LINEAGE';

export interface PieceTimelineEvent {
  id: string;
  timestamp: string;
  category: PieceTimelineEventCategory;
  stationCode: string | null;
  stationLabel: string | null;
  title: string;
  subtitle: string | null;
  actorName: string | null;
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
  status: true,
  currentStage: true,
} as const;

const PART_BRIEF_SELECT = {
  id: true,
  partName: true,
  materialType: true,
  lengthMm: true,
  widthMm: true,
  thicknessMm: true,
  quantity: true,
  barcode: true,
  pieceBarcodes: true,
  partKind: true,
  replacesPieceBarcode: true,
  currentStationCode: true,
  status: true,
} as const;

const DOSSIER_DETAIL_INCLUDE = {
  reporter: { select: USER_BRIEF_SELECT },
  executor: { select: USER_BRIEF_SELECT },
  reviewer: { select: USER_BRIEF_SELECT },
  responsible: { select: USER_BRIEF_SELECT },
  productionOrder: { select: ORDER_BRIEF_SELECT },
  part: { select: PART_BRIEF_SELECT },
  events: {
    include: {
      actor: { select: USER_BRIEF_SELECT },
    },
    orderBy: { createdAt: 'asc' as const },
  },
} as const;

function currentJalaliYear(now = new Date()): string {
  try {
    const year = getYear(now);
    if (Number.isFinite(year) && year >= 1300) return String(year);
  } catch {
    /* fallback below */
  }
  try {
    const formatted = new Intl.DateTimeFormat('en-u-ca-persian', {
      year: 'numeric',
    }).format(now);
    const digits = formatted.replace(/\D/g, '');
    if (digits.length >= 4) return digits.slice(0, 4);
  } catch {
    /* fallback below */
  }
  return String(now.getFullYear());
}

function sanitizeStringArray(values?: string[] | null): string[] {
  if (!Array.isArray(values)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = String(raw ?? '').trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
  }
  return out;
}

function parseDateOrThrow(value: string, label: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`مقدار تاریخ ${label} نامعتبر است.`);
  }
  return date;
}

function toIsoStringSafe(value: Date | string | null | undefined): string {
  if (!value) return new Date(0).toISOString();
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

@Injectable()
export class DefectDossierService {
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
      throw new ForbiddenException('دسترسی به پرونده‌های خرابی و عملیات کارگاه ندارید.');
    }
    return userId;
  }

  private assertCanSuperviseWorkshop(actor?: WorkshopActor | null): string {
    const userId = this.resolveActorUserId(actor);
    const caps = resolveEffectiveCapabilities(actor ?? {});
    if (!caps.canSuperviseWorkshop) {
      throw new ForbiddenException(
        'تنها سرپرست یا مدیر کارگاه (workshop:supervisor / workshop:manage) مجاز به بررسی و تصمیم‌گیری پرونده خرابی است.',
      );
    }
    return userId;
  }

  private async runTx<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    if (typeof this.prisma.$transaction === 'function') {
      return this.prisma.$transaction((tx) => fn(tx));
    }
    return fn(this.prisma);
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
      /* خطای ثبت ممیزی نباید عملیات اصلی را متوقف کند */
    }
  }

  private emitWorkshopChanged(orderId?: string | null) {
    try {
      this.events?.broadcast({
        type: 'workshop.changed',
        orderId: orderId ?? null,
      });
    } catch {
      /* ارسال رویداد نباید جریان اصلی را مختل کند */
    }
  }

  private isDossierNumberUniqueViolation(err: any): boolean {
    if (!err || err.code !== 'P2002') return false;
    const target = err.meta?.target;
    if (Array.isArray(target)) return target.includes('dossierNumber');
    if (typeof target === 'string') return target.includes('dossierNumber');
    return true;
  }

  private async nextDossierNumber(db: any = this.prisma, offset = 0): Promise<string> {
    const year = currentJalaliYear();
    const prefix = `DEF-${year}-`;
    const latest = await db.defectDossier.findFirst({
      where: { dossierNumber: { startsWith: prefix } },
      orderBy: { dossierNumber: 'desc' },
      select: { dossierNumber: true },
    });
    const lastSeq = latest?.dossierNumber
      ? Number.parseInt(String(latest.dossierNumber).slice(prefix.length), 10) || 0
      : 0;
    return `${prefix}${String(lastSeq + 1 + offset).padStart(4, '0')}`;
  }

  /**
   * اسنپ‌شات صرفاً خواندنی از مجری و همکاران ایستگاه مبدأ احتمالی.
   * این اطلاعات صرفاً سابقه تاریخی است و هرگز به‌معنای انتساب مقصر یا اثر روی حقوق/امتیاز نیست.
   */
  private async snapshotOriginContext(params: {
    productionOrderId: string;
    originStationCode: string | null;
    partId?: string | null;
  }): Promise<{ executorUserId: string | null; collaboratorUserIds: string[] }> {
    const { productionOrderId, originStationCode, partId } = params;
    if (!originStationCode) {
      return { executorUserId: null, collaboratorUserIds: [] };
    }

    const originAliases = getStationAliases(originStationCode);
    let executorUserId: string | null = null;
    const collaboratorSet = new Set<string>();

    // ۱. آخرین لاگ تحویل از ایستگاه مبدأ احتمالی (در صورت وجود، ابتدا مرتبط با همان قطعه)
    if (typeof this.prisma.stationHandoverLog?.findFirst === 'function') {
      let latestHandover = partId
        ? await this.prisma.stationHandoverLog.findFirst({
            where: {
              productionOrderId,
              partId,
              fromStationCode: { in: originAliases },
            },
            orderBy: { createdAt: 'desc' },
            select: {
              operatorUserId: true,
              collaboratorsSnapshot: true,
            },
          })
        : null;

      if (!latestHandover) {
        latestHandover = await this.prisma.stationHandoverLog.findFirst({
          where: {
            productionOrderId,
            fromStationCode: { in: originAliases },
          },
          orderBy: { createdAt: 'desc' },
          select: {
            operatorUserId: true,
            collaboratorsSnapshot: true,
          },
        });
      }

      if (latestHandover?.operatorUserId) {
        executorUserId = String(latestHandover.operatorUserId);
      }

      if (Array.isArray(latestHandover?.collaboratorsSnapshot)) {
        for (const entry of latestHandover.collaboratorsSnapshot as Array<{
          userId?: unknown;
        }>) {
          const uid = String(entry?.userId ?? '').trim();
          if (uid) collaboratorSet.add(uid);
        }
      }
    }

    // ۲. همکاران ثبت‌شده در ایستگاه مبدأ روی همین سفارش
    if (typeof this.prisma.stationCollaborator?.findMany === 'function') {
      const collaborators = await this.prisma.stationCollaborator.findMany({
        where: {
          productionOrderId,
          stationCode: { in: originAliases },
        },
        orderBy: { startedAt: 'desc' },
        select: {
          userId: true,
          role: true,
        },
      });

      for (const collab of collaborators || []) {
        const uid = String(collab?.userId ?? '').trim();
        if (uid) collaboratorSet.add(uid);
      }

      if (!executorUserId && Array.isArray(collaborators) && collaborators.length > 0) {
        const lead =
          collaborators.find((c) => String(c.role).toUpperCase() === 'LEAD') ??
          collaborators[0];
        if (lead?.userId) {
          executorUserId = String(lead.userId);
        }
      }
    }

    // ۳. در نبود تحویل یا همکار، آخرین نشست کاری ثبت‌شده در ایستگاه مبدأ
    if (
      !executorUserId &&
      typeof this.prisma.operatorWorkSession?.findFirst === 'function'
    ) {
      const session = await this.prisma.operatorWorkSession.findFirst({
        where: {
          productionOrderId,
          stationCode: { in: originAliases },
          operatorUserId: { not: null },
        },
        orderBy: { startedAt: 'desc' },
        select: { operatorUserId: true },
      });
      if (session?.operatorUserId) {
        executorUserId = String(session.operatorUserId);
      }
    }

    return {
      executorUserId,
      collaboratorUserIds: Array.from(collaboratorSet),
    };
  }

  private async hydrateCollaborators<
    T extends { collaboratorUserIds?: string[] | null },
  >(dossiers: T[]): Promise<Array<T & { collaborators: BriefUser[] }>> {
    const allIds = new Set<string>();
    for (const d of dossiers) {
      for (const id of d.collaboratorUserIds ?? []) {
        if (id) allIds.add(id);
      }
    }

    const userMap = new Map<string, BriefUser>();
    if (allIds.size > 0 && typeof this.prisma.user?.findMany === 'function') {
      const users = await this.prisma.user.findMany({
        where: { id: { in: Array.from(allIds) } },
        select: USER_BRIEF_SELECT,
      });
      for (const u of users || []) {
        userMap.set(u.id, {
          id: u.id,
          fullName: u.fullName,
          username: u.username,
          role: String(u.role),
        });
      }
    }

    return dossiers.map((d) => ({
      ...d,
      collaborators: (d.collaboratorUserIds ?? [])
        .map((uid) => userMap.get(uid))
        .filter((u): u is BriefUser => Boolean(u)),
    }));
  }

  /**
   * ثبت گزارش اولیه خرابی توسط هر کاربر دارای دسترسی کارگاه.
   * اصل ۷: گزارش اولیه هرگز مقصر قطعی یا اثر خودکار بر حقوق/امتیاز ثبت نمی‌کند.
   */
  async reportDefect(actor: WorkshopActor, dto: ReportDefectDossierDto) {
    const reporterUserId = this.assertCanAccessWorkshop(actor);

    const productionOrderId = String(dto.productionOrderId ?? '').trim();
    const discoveryStationCode = normalizeStationCode(dto.discoveryStationCode);
    const originStationCode = dto.originStationCode
      ? normalizeStationCode(dto.originStationCode)
      : null;
    const description = String(dto.description ?? '').trim();

    if (!productionOrderId) {
      throw new BadRequestException('شناسه سفارش تولید الزامی است.');
    }
    if (!discoveryStationCode) {
      throw new BadRequestException('ایستگاه محل کشف خرابی الزامی است.');
    }
    if (!(DEFECT_SYMPTOM_CODES as readonly string[]).includes(dto.symptomCode)) {
      throw new BadRequestException('کد علامت خرابی معتبر نیست.');
    }
    if (!description) {
      throw new BadRequestException('شرح مشاهده‌شده خرابی الزامی است.');
    }
    const severity = dto.severity ?? 'MEDIUM';
    if (!(DEFECT_SEVERITIES as readonly string[]).includes(severity)) {
      throw new BadRequestException('شدت خرابی معتبر نیست.');
    }

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: productionOrderId },
      select: { id: true, code: true },
    });
    if (!order) {
      throw new NotFoundException('سفارش تولید یافت نشد.');
    }

    let resolvedPartId: string | null = dto.partId?.trim() || null;
    let resolvedPieceBarcode: string | null = dto.pieceBarcode?.trim() || null;

    if (resolvedPartId && typeof this.prisma.cuttingListItem?.findUnique === 'function') {
      const part = await this.prisma.cuttingListItem.findUnique({
        where: { id: resolvedPartId },
        select: {
          id: true,
          productionOrderId: true,
          barcode: true,
          pieceBarcodes: true,
        },
      });
      if (!part) {
        throw new NotFoundException('قطعه مشخص‌شده در لیست برش یافت نشد.');
      }
      if (part.productionOrderId !== productionOrderId) {
        throw new BadRequestException(
          'قطعه انتخاب‌شده متعلق به این سفارش تولید نیست.',
        );
      }
      if (!resolvedPieceBarcode) {
        const idx =
          typeof dto.pieceIndex === 'number' && dto.pieceIndex >= 1
            ? dto.pieceIndex - 1
            : 0;
        resolvedPieceBarcode = part.pieceBarcodes?.[idx] ?? part.barcode ?? null;
      }
    }

    const evidencePhotos = sanitizeStringArray(dto.evidencePhotos);
    const hasEvidence = evidencePhotos.length > 0;

    // اسنپ‌شات خواندنی سابقه ایستگاه مبدأ احتمالی (بدون انتساب تقصیر)
    const { executorUserId, collaboratorUserIds } =
      await this.snapshotOriginContext({
        productionOrderId,
        originStationCode,
        partId: resolvedPartId,
      });

    let created: any = null;
    for (let attempt = 0; attempt < 12; attempt++) {
      try {
        created = await this.runTx(async (tx) => {
          const dossierNumber = await this.nextDossierNumber(tx, attempt);

          const dossier = await tx.defectDossier.create({
            data: {
              dossierNumber,
              productionOrderId,
              partId: resolvedPartId,
              pieceIndex: dto.pieceIndex ?? null,
              pieceBarcode: resolvedPieceBarcode,
              discoveryStationCode,
              originStationCode,
              reworkTargetStationCode: null,
              symptomCode: dto.symptomCode,
              // اصل ۷: در گزارش اولیه علت و مسئولیت هرگز قطعی ثبت نمی‌شود
              rootCause: 'UNKNOWN',
              severity,
              status: 'REPORTED',
              attributionStatus: 'UNCONFIRMED',
              reporterUserId,
              executorUserId,
              collaboratorUserIds,
              reviewerUserId: null,
              responsibleUserId: null,
              description,
              evidencePhotos,
              evidenceSummary: null,
              resolutionNote: null,
              disposition: null,
              reworkMinutes: 0,
              materialScrapCost: 0,
              reworkLaborCost: 0,
              overheadCost: 0,
              totalDefectCost: 0,
              costCurrency: 'RIAL',
              hasEvidence,
              linkedHandoverLogId: dto.linkedHandoverLogId?.trim() || null,
              reviewedAt: null,
              resolvedAt: null,
              version: 1,
            },
            include: DOSSIER_DETAIL_INCLUDE,
          });

          const initialEvent = await tx.defectDossierEvent.create({
            data: {
              dossierId: dossier.id,
              actorUserId: reporterUserId,
              action: 'REPORTED',
              fromStatus: null,
              toStatus: 'REPORTED',
              previousResponsibleUserId: null,
              newResponsibleUserId: null,
              previousRootCause: null,
              newRootCause: 'UNKNOWN',
              note: description,
              meta: {
                discoveryStationCode,
                originStationCode,
                symptomCode: dto.symptomCode,
                severity,
                hasEvidence,
                snapshotExecutorUserId: executorUserId,
                snapshotCollaboratorUserIds: collaboratorUserIds,
              } as Prisma.InputJsonValue,
            },
            include: {
              actor: { select: USER_BRIEF_SELECT },
            },
          });

          const events =
            Array.isArray(dossier.events) && dossier.events.length > 0
              ? dossier.events
              : [initialEvent];

          return { ...dossier, events };
        });
        break;
      } catch (err: any) {
        if (this.isDossierNumberUniqueViolation(err) && attempt < 11) {
          continue;
        }
        throw err;
      }
    }
    if (!created) {
      throw new ConflictException(
        'تولید شماره پرونده خرابی به دلیل هم‌زمانی ممکن نشد؛ لطفاً دوباره تلاش کنید.',
      );
    }

    await this.safeWriteAuditLog({
      userId: reporterUserId,
      action: 'DEFECT_DOSSIER_REPORTED',
      entity: 'DefectDossier',
      entityId: created.id,
      newData: {
        dossierNumber: created.dossierNumber,
        productionOrderId,
        discoveryStationCode,
        originStationCode,
        symptomCode: dto.symptomCode,
        status: 'REPORTED',
        rootCause: 'UNKNOWN',
        attributionStatus: 'UNCONFIRMED',
        responsibleUserId: null,
        hasEvidence,
      },
    });

    this.emitWorkshopChanged(productionOrderId);

    const [hydrated] = await this.hydrateCollaborators([created]);
    return hydrated;
  }

  /**
   * بررسی اولیه یا اصلاح تصمیم پرونده خرابی توسط سرپرست/مدیر کارگاه.
   * اصل ۷: انتساب مسئولیت به فرد تنها با شواهد مستند و در علل غیرسیستمی مجاز است.
   */
  async reviewOrReviseDefect(
    actor: WorkshopActor,
    id: string,
    dto: ReviewDefectDossierDto,
  ) {
    const reviewerUserId = this.assertCanSuperviseWorkshop(actor);

    const existing = await this.prisma.defectDossier.findUnique({
      where: { id },
      include: DOSSIER_DETAIL_INCLUDE,
    });
    if (!existing) {
      throw new NotFoundException('پرونده خرابی یافت نشد.');
    }

    if (
      dto.expectedVersion !== undefined &&
      dto.expectedVersion !== null &&
      existing.version !== dto.expectedVersion
    ) {
      throw new ConflictException(
        'نسخه پرونده خرابی تغییر کرده است. لطفاً آخرین وضعیت پرونده را بازخوانی کرده و دوباره اقدام کنید.',
      );
    }

    if (!(DEFECT_ROOT_CAUSES as readonly string[]).includes(dto.rootCause)) {
      throw new BadRequestException('علت ریشه‌ای انتخاب‌شده معتبر نیست.');
    }
    if (
      !(DEFECT_ATTRIBUTION_STATUSES as readonly string[]).includes(
        dto.attributionStatus,
      )
    ) {
      throw new BadRequestException('وضعیت انتساب مسئولیت معتبر نیست.');
    }

    const mergedEvidencePhotos =
      dto.evidencePhotos !== undefined
        ? sanitizeStringArray(dto.evidencePhotos)
        : sanitizeStringArray(existing.evidencePhotos);

    const nextEvidenceSummary =
      dto.evidenceSummary !== undefined
        ? dto.evidenceSummary?.trim() || null
        : existing.evidenceSummary ?? null;

    const isDismissed =
      dto.status === 'DISMISSED' || dto.disposition === 'DISMISSED';

    const requestedResponsibleUserId =
      dto.attributionStatus === 'CONFIRMED'
        ? dto.responsibleUserId?.trim() || null
        : null;

    if (isDismissed && dto.attributionStatus === 'CONFIRMED') {
      throw new BadRequestException(
        'پروندهٔ ردشده (DISMISSED) نمی‌تواند دارای انتساب مسئولیت قطعی (CONFIRMED) باشد.',
      );
    }

    if (dto.attributionStatus === 'CONFIRMED') {
      if (!requestedResponsibleUserId) {
        throw new BadRequestException(
          'برای ثبت انتساب مسئولیت قطعی (CONFIRMED)، انتخاب کاربر مسئول الزامی است.',
        );
      }

      if (
        (NON_INDIVIDUAL_DEFECT_ROOT_CAUSES as readonly string[]).includes(
          dto.rootCause,
        )
      ) {
        throw new BadRequestException(
          'در علل دستگاه، طراحی، متریال، تأمین‌کننده یا نامشخص نمی‌توان فرد را مسئول قطعی ثبت کرد؛ وضعیت را NO_INDIVIDUAL_FAULT انتخاب کنید.',
        );
      }

      const hasDocumentedEvidence =
        dto.hasEvidence === true ||
        mergedEvidencePhotos.length > 0 ||
        Boolean(nextEvidenceSummary && nextEvidenceSummary.length > 0);

      if (!hasDocumentedEvidence) {
        throw new BadRequestException(
          'انتساب مسئولیت به فرد بدون ثبت مدرک یا شواهد بررسی مجاز نیست.',
        );
      }
    }

    // اگر وضعیت انتساب CONFIRMED نباشد یا پرونده DISMISSED باشد، responsibleUserId اجباراً null می‌شود
    const effectiveAttributionStatus = isDismissed
      ? 'NO_INDIVIDUAL_FAULT'
      : dto.attributionStatus;
    const finalResponsibleUserId =
      effectiveAttributionStatus === 'CONFIRMED' ? requestedResponsibleUserId : null;

    const nextOriginStationCode =
      dto.originStationCode !== undefined
        ? dto.originStationCode
          ? normalizeStationCode(dto.originStationCode)
          : null
        : existing.originStationCode;

    const nextReworkTargetStationCode =
      dto.reworkTargetStationCode !== undefined
        ? dto.reworkTargetStationCode
          ? normalizeStationCode(dto.reworkTargetStationCode)
          : null
        : existing.reworkTargetStationCode;

    const nextDisposition =
      dto.disposition !== undefined ? dto.disposition ?? null : existing.disposition;

    const nextResolutionNote =
      dto.resolutionNote !== undefined
        ? dto.resolutionNote?.trim() || null
        : existing.resolutionNote ?? null;

    const nextHasEvidence =
      dto.hasEvidence === true ||
      mergedEvidencePhotos.length > 0 ||
      Boolean(nextEvidenceSummary && nextEvidenceSummary.length > 0);

    const reworkMinutes =
      dto.reworkMinutes !== undefined
        ? Math.max(0, Math.round(dto.reworkMinutes))
        : existing.reworkMinutes ?? 0;

    const materialScrapCost =
      dto.materialScrapCost !== undefined
        ? Math.max(0, Number(dto.materialScrapCost))
        : existing.materialScrapCost ?? 0;

    const overheadCost =
      dto.overheadCost !== undefined
        ? Math.max(0, Number(dto.overheadCost))
        : existing.overheadCost ?? 0;

    let reworkLaborCost: number;
    if (dto.reworkLaborCost !== undefined && dto.reworkLaborCost !== null) {
      reworkLaborCost = Math.max(0, Number(dto.reworkLaborCost));
    } else if (reworkMinutes > 0) {
      const rateStation =
        nextReworkTargetStationCode ??
        nextOriginStationCode ??
        existing.discoveryStationCode;
      let computedFromStation: number | null = null;
      if (rateStation && typeof this.prisma.workstation?.findFirst === 'function') {
        const ws = await this.prisma.workstation.findFirst({
          where: { code: { in: getStationAliases(rateStation) } },
          select: { hourlyRate: true },
        });
        if (ws && typeof ws.hourlyRate === 'number' && ws.hourlyRate > 0) {
          computedFromStation = Math.round((reworkMinutes / 60) * ws.hourlyRate);
        }
      }
      reworkLaborCost = computedFromStation ?? existing.reworkLaborCost ?? 0;
    } else {
      reworkLaborCost = existing.reworkLaborCost ?? 0;
    }

    const totalDefectCost =
      Math.round((materialScrapCost + reworkLaborCost + overheadCost) * 100) /
      100;

    const wasPreviouslyReviewed = existing.reviewedAt != null;
    const eventAction = wasPreviouslyReviewed
      ? 'DECISION_REVISED'
      : dto.status === 'RESOLVED' || dto.status === 'CLOSED'
        ? 'RESOLVED'
        : 'REVIEWED';

    const now = new Date();
    const nextResolvedAt =
      dto.status === 'RESOLVED' || dto.status === 'CLOSED'
        ? existing.resolvedAt ?? now
        : null;
    const updated = await this.runTx(async (tx) => {
      let currentVersion = existing.version ?? 1;
      if (typeof (tx as any).$queryRaw === 'function') {
        const lockedRows = await (tx as any).$queryRaw<
          Array<{ id: string; version: number }>
        >`
          SELECT "id", "version" FROM "DefectDossier" WHERE "id" = ${id} FOR UPDATE
        `;
        if (lockedRows?.[0]?.version !== undefined) {
          currentVersion = lockedRows[0].version;
        }
      }
      if (
        dto.expectedVersion !== undefined &&
        dto.expectedVersion !== null &&
        currentVersion !== dto.expectedVersion
      ) {
        throw new ConflictException(
          'نسخه پرونده خرابی تغییر کرده است. لطفاً آخرین وضعیت پرونده را بازخوانی کرده و دوباره اقدام کنید.',
        );
      }
      const nextVersion = currentVersion + 1;

      const updateData = {
        status: dto.status,
        rootCause: dto.rootCause,
        attributionStatus: effectiveAttributionStatus,
        originStationCode: nextOriginStationCode,
        reworkTargetStationCode: nextReworkTargetStationCode,
        reviewerUserId,
        responsibleUserId: finalResponsibleUserId,
        disposition: nextDisposition,
        evidencePhotos: mergedEvidencePhotos,
        evidenceSummary: nextEvidenceSummary,
        hasEvidence: nextHasEvidence,
        resolutionNote: nextResolutionNote,
        reworkMinutes,
        materialScrapCost,
        reworkLaborCost,
        overheadCost,
        totalDefectCost,
        reviewedAt: now,
        resolvedAt: nextResolvedAt,
        version: nextVersion,
      };

      let saved: any;
      if (typeof (tx.defectDossier as any).updateMany === 'function') {
        const claimed = await (tx.defectDossier as any).updateMany({
          where: { id, version: currentVersion },
          data: updateData,
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'نسخه پرونده خرابی هم‌زمان تغییر کرده است. لطفاً آخرین وضعیت را بازخوانی کنید.',
          );
        }
        saved = await tx.defectDossier.findUnique({
          where: { id },
          include: DOSSIER_DETAIL_INCLUDE,
        });
      } else {
        saved = await tx.defectDossier.update({
          where: { id },
          data: updateData,
          include: DOSSIER_DETAIL_INCLUDE,
        });
      }

      const createdEvent = await tx.defectDossierEvent.create({
        data: {
          dossierId: id,
          actorUserId: reviewerUserId,
          action: eventAction,
          fromStatus: existing.status,
          toStatus: dto.status,
          previousResponsibleUserId: existing.responsibleUserId ?? null,
          newResponsibleUserId: finalResponsibleUserId,
          previousRootCause: existing.rootCause,
          newRootCause: dto.rootCause,
          note:
            dto.note?.trim() ||
            nextResolutionNote ||
            nextEvidenceSummary ||
            null,
          meta: {
            previousAttributionStatus: existing.attributionStatus,
            newAttributionStatus: effectiveAttributionStatus,
            previousOriginStationCode: existing.originStationCode ?? null,
            newOriginStationCode: nextOriginStationCode,
            reworkTargetStationCode: nextReworkTargetStationCode,
            disposition: nextDisposition,
            hasEvidence: nextHasEvidence,
            reworkMinutes,
            materialScrapCost,
            reworkLaborCost,
            overheadCost,
            totalDefectCost,
            version: saved?.version ?? nextVersion,
          } as Prisma.InputJsonValue,
        },
        include: {
          actor: { select: USER_BRIEF_SELECT },
        },
      });

      const mergedEvents =
        Array.isArray(saved.events) &&
        saved.events.some((ev: any) => ev.id === createdEvent.id)
          ? saved.events
          : [...(saved.events ?? existing.events ?? []), createdEvent];

      return { ...saved, events: mergedEvents };
    });

    await this.safeWriteAuditLog({
      userId: reviewerUserId,
      action:
        eventAction === 'DECISION_REVISED'
          ? 'DEFECT_DOSSIER_DECISION_REVISED'
          : 'DEFECT_DOSSIER_REVIEWED',
      entity: 'DefectDossier',
      entityId: id,
      oldData: {
        status: existing.status,
        rootCause: existing.rootCause,
        attributionStatus: existing.attributionStatus,
        responsibleUserId: existing.responsibleUserId,
        originStationCode: existing.originStationCode,
        totalDefectCost: existing.totalDefectCost,
        version: existing.version,
      },
      newData: {
        status: dto.status,
        rootCause: dto.rootCause,
        attributionStatus: effectiveAttributionStatus,
        responsibleUserId: finalResponsibleUserId,
        originStationCode: nextOriginStationCode,
        totalDefectCost,
        version: updated.version,
      },
    });

    this.emitWorkshopChanged(existing.productionOrderId);

    const [hydrated] = await this.hydrateCollaborators([updated]);
    return hydrated;
  }

  /**
   * فهرست پرونده‌های خرابی همراه با تفکیک ۵ نقش، فیلتر ایستگاه کشف/ایجاد، علت، مسئول و جستجو.
   */
  async listDefects(actor: WorkshopActor, query: DefectDossierQueryDto = {}) {
    this.assertCanAccessWorkshop(actor);

    const where: Prisma.DefectDossierWhereInput = {};
    if (query.productionOrderId?.trim()) {
      where.productionOrderId = query.productionOrderId.trim();
    }
    if (query.discoveryStationCode?.trim()) {
      where.discoveryStationCode = {
        in: getStationAliases(query.discoveryStationCode),
      };
    }
    if (query.originStationCode?.trim()) {
      where.originStationCode = {
        in: getStationAliases(query.originStationCode),
      };
    }
    if (query.responsibleUserId?.trim()) {
      where.responsibleUserId = query.responsibleUserId.trim();
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.rootCause) {
      where.rootCause = query.rootCause;
    }
    if (query.pieceBarcode?.trim()) {
      where.pieceBarcode = {
        contains: query.pieceBarcode.trim(),
        mode: 'insensitive',
      };
    }
    if (query.from || query.to) {
      const createdAtFilter: Prisma.DateTimeFilter = {};
      if (query.from) createdAtFilter.gte = parseDateOrThrow(query.from, 'شروع');
      if (query.to) createdAtFilter.lte = parseDateOrThrow(query.to, 'پایان');
      where.createdAt = createdAtFilter;
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { dossierNumber: { contains: term, mode: 'insensitive' } },
        { description: { contains: term, mode: 'insensitive' } },
        { pieceBarcode: { contains: term, mode: 'insensitive' } },
        { evidenceSummary: { contains: term, mode: 'insensitive' } },
        { resolutionNote: { contains: term, mode: 'insensitive' } },
        { productionOrder: { code: { contains: term, mode: 'insensitive' } } },
        {
          productionOrder: {
            customerName: { contains: term, mode: 'insensitive' },
          },
        },
        { part: { partName: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const take = Math.min(Math.max(Number(query.limit) || 50, 1), 200);
    const skip = Math.max(Number(query.offset) || 0, 0);

    const hasCount = typeof this.prisma.defectDossier.count === 'function';
    const hasAggregate =
      typeof (this.prisma.defectDossier as any).aggregate === 'function';

    const nonDismissedWhere: Prisma.DefectDossierWhereInput = {
      AND: [where, { status: { not: 'DISMISSED' } }],
    };

    const [
      rows,
      total,
      costAgg,
      aggOpenCount,
      aggConfirmedAttributionCount,
      aggNoIndividualFaultCount,
    ] = await Promise.all([
      this.prisma.defectDossier.findMany({
        where,
        include: DOSSIER_DETAIL_INCLUDE,
        orderBy: { createdAt: 'desc' },
        take,
        skip,
      }),
      hasCount
        ? this.prisma.defectDossier.count({ where })
        : Promise.resolve(-1),
      hasAggregate
        ? (this.prisma.defectDossier as any).aggregate({
            where: nonDismissedWhere,
            _sum: { totalDefectCost: true },
          })
        : Promise.resolve(null),
      hasAggregate && hasCount
        ? this.prisma.defectDossier.count({
            where: {
              AND: [
                where,
                { status: { in: ['REPORTED', 'UNDER_REVIEW', 'CONFIRMED'] } },
              ],
            },
          })
        : Promise.resolve(-1),
      hasAggregate && hasCount
        ? this.prisma.defectDossier.count({
            where: {
              AND: [
                where,
                { status: { not: 'DISMISSED' } },
                { attributionStatus: 'CONFIRMED' },
              ],
            },
          })
        : Promise.resolve(-1),
      hasAggregate && hasCount
        ? this.prisma.defectDossier.count({
            where: {
              AND: [
                where,
                { status: { not: 'DISMISSED' } },
                { attributionStatus: 'NO_INDIVIDUAL_FAULT' },
              ],
            },
          })
        : Promise.resolve(-1),
    ]);

    const items = await this.hydrateCollaborators(rows || []);
    const resolvedTotal = total >= 0 ? total : items.length;

    let totalCost = 0;
    let openCount = 0;
    let confirmedAttributionCount = 0;
    let noIndividualFaultCount = 0;

    if (hasAggregate && hasCount && costAgg && aggOpenCount >= 0) {
      totalCost = Number(costAgg._sum?.totalDefectCost ?? 0);
      openCount = aggOpenCount;
      confirmedAttributionCount = Math.max(0, aggConfirmedAttributionCount);
      noIndividualFaultCount = Math.max(0, aggNoIndividualFaultCount);
    } else {
      for (const item of items) {
        const isDismissed = item.status === 'DISMISSED';
        if (!isDismissed) {
          totalCost += Number(item.totalDefectCost ?? 0);
          if (item.attributionStatus === 'CONFIRMED') {
            confirmedAttributionCount += 1;
          }
          if (item.attributionStatus === 'NO_INDIVIDUAL_FAULT') {
            noIndividualFaultCount += 1;
          }
        }
        if (
          item.status === 'REPORTED' ||
          item.status === 'UNDER_REVIEW' ||
          item.status === 'CONFIRMED'
        ) {
          openCount += 1;
        }
      }
    }

    return {
      items,
      total: resolvedTotal,
      limit: take,
      offset: skip,
      summary: {
        totalCost: Math.round(totalCost * 100) / 100,
        costCurrency: 'RIAL' as const,
        openCount,
        confirmedAttributionCount,
        noIndividualFaultCount,
      },
    };
  }

  /**
   * جزئیات کامل یک پرونده خرابی با تمام ۵ نقش، سفارش، قطعه و تاریخچه رویدادها.
   */
  async getDefectDetail(actor: WorkshopActor, id: string) {
    this.assertCanAccessWorkshop(actor);

    const dossier = await this.prisma.defectDossier.findUnique({
      where: { id },
      include: DOSSIER_DETAIL_INCLUDE,
    });
    if (!dossier) {
      throw new NotFoundException('پرونده خرابی یافت نشد.');
    }

    const [hydrated] = await this.hydrateCollaborators([dossier]);
    return hydrated;
  }

  /**
   * خط زمانی یکپارچه و تاریخچه کامل یک قطعه فیزیکی در تمام ایستگاه‌ها.
   * منابع تجمیع‌شده: CuttingListItem، PartBarcodePrintLog، ProductionScanLog،
   * StationHandoverLog، OperatorWorkSession، AssemblyPieceBinding و DefectDossier.
   */
  async getPieceTimeline(actor: WorkshopActor, barcodeOrPartRef: string) {
    this.assertCanAccessWorkshop(actor);

    const ref = String(barcodeOrPartRef ?? '').trim();
    if (!ref) {
      throw new BadRequestException('بارکد یا شناسه قطعه برای مشاهده خط زمانی الزامی است.');
    }

    const matchedItems =
      typeof this.prisma.cuttingListItem?.findMany === 'function'
        ? await this.prisma.cuttingListItem.findMany({
            where: {
              OR: [
                { id: ref },
                { barcode: ref },
                { pieceBarcodes: { has: ref } },
                { replacesPieceBarcode: ref },
              ],
            },
            include: {
              productionOrder: { select: ORDER_BRIEF_SELECT },
            },
          })
        : [];

    const primaryPart =
      matchedItems.find(
        (item: any) =>
          item.id === ref ||
          item.barcode === ref ||
          (Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.includes(ref)),
      ) ??
      matchedItems[0] ??
      null;

    let resolvedPieceIndex: number | null = null;
    if (primaryPart && Array.isArray(primaryPart.pieceBarcodes)) {
      const idx = primaryPart.pieceBarcodes.indexOf(ref);
      if (idx >= 0) resolvedPieceIndex = idx + 1;
    }

    const barcodeSet = new Set<string>([ref]);
    const partIdSet = new Set<string>();
    for (const item of matchedItems) {
      partIdSet.add(item.id);
      if (item.barcode) barcodeSet.add(item.barcode);
      if (item.replacesPieceBarcode) barcodeSet.add(item.replacesPieceBarcode);
      if (Array.isArray(item.pieceBarcodes)) {
        for (const pb of item.pieceBarcodes) {
          if (pb) barcodeSet.add(pb);
        }
      }
    }

    const barcodes = Array.from(barcodeSet);
    const partIds = Array.from(partIdSet);

    const [
      printLogs,
      scanLogs,
      handoverLogs,
      workSessions,
      assemblyBindings,
      defectDossiers,
    ] = await Promise.all([
      typeof this.prisma.partBarcodePrintLog?.findMany === 'function'
        ? this.prisma.partBarcodePrintLog.findMany({
            where: {
              OR: [
                { barcode: { in: barcodes } },
                ...(partIds.length > 0 ? [{ partId: { in: partIds } }] : []),
              ],
            },
            orderBy: { printedAt: 'asc' },
          })
        : Promise.resolve([]),

      typeof this.prisma.productionScanLog?.findMany === 'function'
        ? this.prisma.productionScanLog.findMany({
            where: { barcode: { in: barcodes } },
            include: {
              workstation: { select: { id: true, code: true, name: true } },
            },
            orderBy: { scannedAt: 'asc' },
          })
        : Promise.resolve([]),

      typeof this.prisma.stationHandoverLog?.findMany === 'function' &&
      partIds.length > 0
        ? this.prisma.stationHandoverLog.findMany({
            where: { partId: { in: partIds } },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),

      typeof this.prisma.operatorWorkSession?.findMany === 'function' &&
      partIds.length > 0
        ? this.prisma.operatorWorkSession.findMany({
            where: { partId: { in: partIds } },
            include: {
              operator: { select: USER_BRIEF_SELECT },
            },
            orderBy: { startedAt: 'asc' },
          })
        : Promise.resolve([]),

      typeof this.prisma.assemblyPieceBinding?.findMany === 'function'
        ? this.prisma.assemblyPieceBinding.findMany({
            where: {
              OR: [
                { parentPieceBarcode: { in: barcodes } },
                { childPieceBarcode: { in: barcodes } },
                { replacesPieceBarcode: { in: barcodes } },
                ...(partIds.length > 0
                  ? [
                      { parentItemId: { in: partIds } },
                      { childItemId: { in: partIds } },
                    ]
                  : []),
              ],
            },
            include: {
              parentItem: { select: { id: true, partName: true, barcode: true } },
              childItem: { select: { id: true, partName: true, barcode: true } },
            },
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),

      typeof this.prisma.defectDossier?.findMany === 'function'
        ? this.prisma.defectDossier.findMany({
            where: {
              OR: [
                { pieceBarcode: { in: barcodes } },
                ...(partIds.length > 0 ? [{ partId: { in: partIds } }] : []),
              ],
            },
            include: DOSSIER_DETAIL_INCLUDE,
            orderBy: { createdAt: 'asc' },
          })
        : Promise.resolve([]),
    ]);

    const filteredPrints = (printLogs || []).filter(
      (p: any) =>
        p.barcode === ref ||
        resolvedPieceIndex === null ||
        p.pieceIndex === resolvedPieceIndex,
    );
    const filteredHandovers = (handoverLogs || []).filter(
      (h: any) =>
        resolvedPieceIndex === null ||
        h.pieceIndex == null ||
        h.pieceIndex === resolvedPieceIndex,
    );

    const hasAnyData =
      matchedItems.length > 0 ||
      filteredPrints.length > 0 ||
      (scanLogs || []).length > 0 ||
      filteredHandovers.length > 0 ||
      (workSessions || []).length > 0 ||
      (assemblyBindings || []).length > 0 ||
      (defectDossiers || []).length > 0;

    if (!hasAnyData) {
      throw new NotFoundException('سابقه‌ای برای این قطعه یا بارکد یافت نشد.');
    }

    const timeline: PieceTimelineEvent[] = [];

    // ۰. تبارنامه بازسازی قطعه (remake lineage)
    for (const item of matchedItems) {
      if (item.replacesPieceBarcode) {
        timeline.push({
          id: `remake:${item.id}`,
          timestamp: toIsoStringSafe(item.createdAt),
          category: 'REMAKE_LINEAGE',
          stationCode: item.currentStationCode
            ? normalizeStationCode(item.currentStationCode)
            : null,
          stationLabel: item.currentStationCode
            ? getStationLabelFa(item.currentStationCode)
            : null,
          title: `ساخت قطعه جایگزین برای بارکد ${item.replacesPieceBarcode}`,
          subtitle: item.partName,
          actorName: null,
          status: item.status ?? null,
          meta: {
            partId: item.id,
            barcode: item.barcode,
            replacesPieceBarcode: item.replacesPieceBarcode,
          },
        });
      }
    }

    // ۱. چاپ و بازچاپ برچسب بارکد
    for (const log of filteredPrints) {
      const isReprint = String(log.action).toUpperCase() === 'REPRINT';
      timeline.push({
        id: `print:${log.id}`,
        timestamp: toIsoStringSafe(log.printedAt),
        category: 'BARCODE_PRINT',
        stationCode: null,
        stationLabel: null,
        title: isReprint ? 'چاپ مجدد برچسب قطعه' : 'صدور اولیه برچسب بارکد قطعه',
        subtitle: log.reason ? `دلیل: ${log.reason}` : log.notes ?? null,
        actorName: log.printedBy ?? null,
        status: log.action ?? null,
        meta: {
          barcode: log.barcode,
          pieceIndex: log.pieceIndex,
          reason: log.reason,
          notes: log.notes ?? null,
        },
      });
    }

    // ۲. اسکن‌های خط تولید
    for (const scan of scanLogs || []) {
      const code = normalizeStationCode(scan.stationCode);
      timeline.push({
        id: `scan:${scan.id}`,
        timestamp: toIsoStringSafe(scan.scannedAt),
        category: 'SCAN',
        stationCode: code || null,
        stationLabel: code ? getStationLabelFa(code) : null,
        title: `اسکن ایستگاه ${code ? getStationLabelFa(code) : ''}`.trim(),
        subtitle: scan.message ?? scan.action ?? null,
        actorName: scan.operatorName ?? null,
        status: scan.isSuccess ? 'SUCCESS' : 'FAILED',
        meta: {
          barcode: scan.barcode,
          action: scan.action,
          isSuccess: scan.isSuccess,
          workstationId: scan.workstationId ?? null,
        },
      });
    }

    // ۳. تحویل بین ایستگاه‌ها
    for (const h of filteredHandovers) {
      const fromCode = normalizeStationCode(h.fromStationCode);
      const toCode = normalizeStationCode(h.toStationCode);
      timeline.push({
        id: `handover:${h.id}`,
        timestamp: toIsoStringSafe(h.createdAt),
        category: 'HANDOVER',
        stationCode: fromCode || null,
        stationLabel: fromCode ? getStationLabelFa(fromCode) : null,
        title: `تحویل از ${getStationLabelFa(fromCode)} به ${getStationLabelFa(toCode)}`,
        subtitle: h.defectNotes ?? h.defectReason ?? h.disposition ?? null,
        actorName: h.operatorName ?? null,
        status: h.status ?? null,
        meta: {
          fromStationCode: fromCode,
          toStationCode: toCode,
          pieceIndex: h.pieceIndex ?? null,
          disposition: h.disposition ?? null,
          defectReason: h.defectReason ?? null,
          collaboratorsSnapshot: h.collaboratorsSnapshot ?? null,
        },
      });
    }

    // ۴. نشست‌های کاری اپراتورها
    for (const session of workSessions || []) {
      const code = normalizeStationCode(session.stationCode);
      timeline.push({
        id: `session:${session.id}`,
        timestamp: toIsoStringSafe(session.startedAt),
        category: 'WORK_SESSION',
        stationCode: code || null,
        stationLabel: code ? getStationLabelFa(code) : null,
        title: `ثبت کارکرد ایستگاه ${getStationLabelFa(code)}`,
        subtitle:
          session.durationMinutes != null
            ? `مدت کارکرد: ${Math.round(session.durationMinutes)} دقیقه`
            : session.notes ?? null,
        actorName: session.operator?.fullName ?? session.operatorName ?? null,
        status: session.status ?? null,
        meta: {
          startedAt: toIsoStringSafe(session.startedAt),
          endedAt: session.endedAt ? toIsoStringSafe(session.endedAt) : null,
          durationMinutes: session.durationMinutes ?? null,
          notes: session.notes ?? null,
        },
      });
    }

    // ۵. پیوندهای مونتاژ و تبارنامه جایگزینی
    for (const binding of assemblyBindings || []) {
      timeline.push({
        id: `binding:${binding.id}`,
        timestamp: toIsoStringSafe(binding.boundAt ?? binding.createdAt),
        category: 'ASSEMBLY_BINDING',
        stationCode: 'ASSM',
        stationLabel: getStationLabelFa('ASSM'),
        title: `پیوند مونتاژ (${binding.parentPieceBarcode} ← ${binding.childPieceBarcode ?? 'اسلات'})`,
        subtitle: binding.replacesPieceBarcode
          ? `جایگزین قطعه ${binding.replacesPieceBarcode}`
          : binding.slotId
            ? `اسلات: ${binding.slotId}`
            : null,
        actorName: null,
        status: binding.status ?? null,
        meta: {
          parentPieceBarcode: binding.parentPieceBarcode,
          childPieceBarcode: binding.childPieceBarcode ?? null,
          bindingMode: binding.bindingMode,
          slotId: binding.slotId ?? null,
          replacesPieceBarcode: binding.replacesPieceBarcode ?? null,
          parentPartName: binding.parentItem?.partName ?? null,
          childPartName: binding.childItem?.partName ?? null,
        },
      });
    }

    // ۶. پرونده‌های خرابی و رویدادهای بررسی / اصلاح تصمیم
    for (const dossier of defectDossiers || []) {
      const discoveryCode = normalizeStationCode(dossier.discoveryStationCode);
      const originCode = dossier.originStationCode
        ? normalizeStationCode(dossier.originStationCode)
        : null;
      const events = Array.isArray(dossier.events) ? dossier.events : [];

      if (events.length === 0) {
        timeline.push({
          id: `defect:${dossier.id}`,
          timestamp: toIsoStringSafe(dossier.createdAt),
          category: 'DEFECT_REPORTED',
          stationCode: discoveryCode || null,
          stationLabel: discoveryCode ? getStationLabelFa(discoveryCode) : null,
          title: `پرونده خرابی ${dossier.dossierNumber}`,
          subtitle: dossier.description,
          actorName: dossier.reporter?.fullName ?? null,
          status: dossier.status,
          meta: {
            dossierId: dossier.id,
            dossierNumber: dossier.dossierNumber,
            discoveryStationCode: discoveryCode,
            originStationCode: originCode,
            symptomCode: dossier.symptomCode,
            rootCause: dossier.rootCause,
            attributionStatus: dossier.attributionStatus,
            responsibleUserId: dossier.responsibleUserId ?? null,
            totalDefectCost: dossier.totalDefectCost ?? 0,
          },
        });
      } else {
        for (const ev of events) {
          const isInitial = ev.action === 'REPORTED';
          timeline.push({
            id: `defect-event:${ev.id}`,
            timestamp: toIsoStringSafe(ev.createdAt),
            category: isInitial ? 'DEFECT_REPORTED' : 'DEFECT_EVENT',
            stationCode: discoveryCode || null,
            stationLabel: discoveryCode ? getStationLabelFa(discoveryCode) : null,
            title: isInitial
              ? `ثبت پرونده خرابی ${dossier.dossierNumber}`
              : ev.action === 'DECISION_REVISED'
                ? `اصلاح تصمیم پرونده ${dossier.dossierNumber}`
                : `بررسی پرونده خرابی ${dossier.dossierNumber}`,
            subtitle: ev.note ?? dossier.description ?? null,
            actorName: ev.actor?.fullName ?? dossier.reporter?.fullName ?? null,
            status: ev.toStatus ?? dossier.status,
            meta: {
              dossierId: dossier.id,
              dossierNumber: dossier.dossierNumber,
              action: ev.action,
              discoveryStationCode: discoveryCode,
              originStationCode: originCode,
              previousRootCause: ev.previousRootCause ?? null,
              newRootCause: ev.newRootCause ?? dossier.rootCause,
              previousResponsibleUserId: ev.previousResponsibleUserId ?? null,
              newResponsibleUserId: ev.newResponsibleUserId ?? null,
              attributionStatus: dossier.attributionStatus,
              totalDefectCost: dossier.totalDefectCost ?? 0,
            },
          });
        }
      }
    }

    timeline.sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    const replacedByItems = matchedItems
      .filter((item: any) => item.replacesPieceBarcode && item.id !== primaryPart?.id)
      .map((item: any) => ({
        id: item.id,
        partName: item.partName,
        barcode: item.barcode,
        pieceBarcodes: item.pieceBarcodes ?? [],
        replacesPieceBarcode: item.replacesPieceBarcode,
      }));

    return {
      query: ref,
      pieceBarcode:
        resolvedPieceIndex != null && primaryPart?.pieceBarcodes?.[resolvedPieceIndex - 1]
          ? primaryPart.pieceBarcodes[resolvedPieceIndex - 1]
          : primaryPart?.barcode ?? ref,
      pieceIndex: resolvedPieceIndex,
      part: primaryPart
        ? {
            id: primaryPart.id,
            partName: primaryPart.partName,
            materialType: primaryPart.materialType,
            lengthMm: primaryPart.lengthMm,
            widthMm: primaryPart.widthMm,
            thicknessMm: primaryPart.thicknessMm,
            quantity: primaryPart.quantity,
            barcode: primaryPart.barcode,
            pieceBarcodes: primaryPart.pieceBarcodes ?? [],
            partKind: primaryPart.partKind,
            currentStationCode: primaryPart.currentStationCode,
            status: primaryPart.status,
            replacesPieceBarcode: primaryPart.replacesPieceBarcode ?? null,
          }
        : null,
      productionOrder: primaryPart?.productionOrder ?? null,
      lineage: {
        replacesPieceBarcode: primaryPart?.replacesPieceBarcode ?? null,
        replacedByItems,
        assemblyBindingsCount: (assemblyBindings || []).length,
      },
      counts: {
        prints: filteredPrints.length,
        scans: (scanLogs || []).length,
        handovers: filteredHandovers.length,
        workSessions: (workSessions || []).length,
        bindings: (assemblyBindings || []).length,
        defects: (defectDossiers || []).length,
        totalEvents: timeline.length,
      },
      timeline,
    };
  }
}
