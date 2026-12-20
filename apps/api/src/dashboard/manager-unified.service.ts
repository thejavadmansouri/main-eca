import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  CapabilityActor,
  hasAnyStructuredPermission,
  hasStructuredPermission,
  resolveEffectiveCapabilities,
  STRUCTURED_PERMISSIONS,
} from '../auth/permissions.catalog';
import { PrismaService } from '../prisma/prisma.service';
import { CompaniesService } from '../companies/companies.service';
import { startOfTehranDay } from '../common/tehran-day';
import {
  KpiAvailability,
  KpiMetric,
  QualityKpiService,
  WorkshopQualityKpiResult,
} from '../wood-industry/quality-kpi.service';

export interface ManagerUnifiedActor extends CapabilityActor {
  userId?: string;
  id?: string;
  fullName?: string;
  username?: string;
}

export interface ManagerOverviewQuery {
  from?: string;
  to?: string;
}

export interface UnauthorizedSlice {
  availability: 'UNAUTHORIZED';
  reason?: 'UNLICENSED';
}

export interface UnlicensedSlice {
  availability: 'UNLICENSED';
}

export type BulletinsOverviewSection =
  | UnauthorizedSlice
  | {
      availability: 'OK';
      activePublishedCount: number;
      pinnedCount: number;
      ackRequiredRecipientsCount: number;
      acknowledgedRecipientsCount: number;
      ackCompletionRatePercent: number | null;
      ackAvailability: KpiAvailability;
    };

export type KartablOverviewSection =
  | UnauthorizedSlice
  | {
      availability: 'OK';
      pendingApprovalStepsCount: number;
      overdueSlaStepsCount: number;
      openSecretariatReferralsCount: number;
    };

export type HrLeavesOverviewSlice =
  | UnauthorizedSlice
  | UnlicensedSlice
  | {
      availability: 'OK';
      pendingLeavesCount: number;
      approvedLeavesTodayCount: number;
    };

export type HrAdvancesOverviewSlice =
  | UnauthorizedSlice
  | UnlicensedSlice
  | {
      availability: 'OK';
      pendingAdvancesCount: number;
      approvedUnpaidAdvancesTotal: number;
      currency: 'RIAL';
    };

export interface HrOverviewSection {
  availability: 'OK' | 'PARTIAL' | 'UNAUTHORIZED';
  pendingLeavesCount?: number;
  approvedLeavesTodayCount?: number;
  pendingAdvancesCount?: number;
  approvedUnpaidAdvancesTotal?: number;
  currency?: 'RIAL';
  leaves: HrLeavesOverviewSlice;
  advances: HrAdvancesOverviewSlice;
}

export type WorkshopQualityOverviewSection =
  | UnauthorizedSlice
  | {
      availability: 'OK';
      openDefectDossiersCount: number;
      underReviewCount: number;
      confirmedDefectCostInRange: number;
      currency: 'RIAL';
      firstPassYield: KpiMetric;
    };

export type OperationsProductionSlice =
  | UnauthorizedSlice
  | UnlicensedSlice
  | {
      availability: 'OK';
      delayedProductionOrdersCount: number;
      activeInstallationsScheduledCount: number;
    };

export type OperationsAppointmentsSlice =
  | UnauthorizedSlice
  | UnlicensedSlice
  | {
      availability: 'OK';
      upcomingAppointmentsCount: number;
    };

export type OperationsOverviewSection =
  | {
      availability: 'UNAUTHORIZED';
      reason?: 'UNLICENSED';
      production?: OperationsProductionSlice;
      appointments?: OperationsAppointmentsSlice;
    }
  | {
      availability: 'OK' | 'PARTIAL';
      delayedProductionOrdersCount?: number;
      activeInstallationsScheduledCount?: number;
      upcomingAppointmentsCount?: number;
      production: OperationsProductionSlice;
      appointments: OperationsAppointmentsSlice;
    };

export interface ManagerOverviewResult {
  generatedAt: string;
  range: { from: string; to: string };
  bulletins: BulletinsOverviewSection;
  kartabl: KartablOverviewSection;
  hr: HrOverviewSection;
  workshopQuality: WorkshopQualityOverviewSection;
  operations: OperationsOverviewSection;
}

export interface UnifiedCalendarQuery {
  from: string;
  to: string;
  includeLeaves?: boolean;
  includeShifts?: boolean;
  includeInstallations?: boolean;
  includeAppointments?: boolean;
}

export interface CalendarLeaveItem {
  id: string;
  kind: 'LEAVE';
  title: string;
  employeeId: string;
  employeeName: string;
  departmentId: string | null;
  startTime: string;
  endTime: string;
  allDay: boolean;
  readOnly: true;
}

export interface CalendarShiftItem {
  id: string;
  kind: 'SHIFT';
  title: string;
  stationCode: string;
  startTime: string;
  endTime: string;
  status: string;
  readOnly: true;
}

export interface CalendarInstallationItem {
  id: string;
  kind: 'INSTALLATION';
  title: string;
  status: string;
  startTime: string;
  endTime: string;
  readOnly: true;
}

export interface CalendarAppointmentItem {
  id: string;
  kind: 'APPOINTMENT';
  title: string;
  status: string;
  startTime: string;
  endTime: string;
  responsibleUserId: string | null;
  readOnly: boolean;
  privateNote?: string | null;
  sourceTranscript?: string | null;
  voiceAudioPath?: string | null;
}

export type UnifiedCalendarItem =
  | CalendarLeaveItem
  | CalendarShiftItem
  | CalendarInstallationItem
  | CalendarAppointmentItem;

export interface UnifiedCalendarFeedResult {
  range: { from: string; to: string };
  counts: {
    total: number;
    leaves: number;
    shifts: number;
    installations: number;
    appointments: number;
  };
  items: UnifiedCalendarItem[];
}

export interface KartablSlaReportSection {
  availability: KpiAvailability;
  totalSubmitted: number;
  approvedCount: number;
  rejectedCount: number;
  pendingCount: number;
  averageResolutionHours: number | null;
  breachedSlaStepsCount: number;
  totalTrackedSlaSteps: number;
  slaComplianceRatePercent: number | null;
}

export interface BulletinComplianceReportSection {
  availability: KpiAvailability;
  publishedBulletinsCount: number;
  ackRequiredBulletinsCount: number;
  totalActiveRecipients: number;
  readRecipientsCount: number;
  ackRequiredRecipientsCount: number;
  acknowledgedRecipientsCount: number;
  readRatePercent: number | null;
  ackRatePercent: number | null;
}

export interface DepartmentLeaveAvailabilityItem {
  departmentId: string;
  departmentName: string;
  approvedLeavesCount: number;
  totalDays: number;
  totalHours: number;
}

export type WorkforceAvailabilityReportSection =
  | (UnauthorizedSlice & { moduleStatus?: 'UNLICENSED' })
  | {
      availability: KpiAvailability;
      totalApprovedLeavesCount: number;
      totalLeaveDays: number;
      totalLeaveHours: number;
      byDepartment: DepartmentLeaveAvailabilityItem[];
    };

export interface UnlicensedQualityKpiResult {
  availability: 'UNLICENSED';
  scope: WorkshopQualityKpiResult['scope'];
  metrics: Record<
    keyof WorkshopQualityKpiResult['metrics'],
    {
      key: string;
      label: string;
      numerator: null;
      denominator: null;
      rate: null;
      unit: 'PERCENT' | 'COUNT' | 'RIAL' | 'MINUTES';
      scope: WorkshopQualityKpiResult['scope'];
      availability: 'UNLICENSED';
      evidence: [];
    }
  >;
  byRootCause: [];
  byStation: [];
  operatorScorecards: [];
  costSummary: {
    availability: 'UNLICENSED';
    currency: 'RIAL';
    dossierCount: null;
    materialScrapCost: null;
    reworkLaborCost: null;
    overheadCost: null;
    totalDefectCost: null;
    reworkMinutes: null;
  };
  confirmedDefectCost: null;
}

export interface UnifiedOperationalReportResult {
  generatedAt: string;
  range: { from: string; to: string };
  quality: (WorkshopQualityKpiResult & { availability?: 'OK' }) | UnlicensedQualityKpiResult;
  kartablSla: KartablSlaReportSection;
  bulletinCompliance: BulletinComplianceReportSection;
  workforceAvailability: WorkforceAvailabilityReportSection;
}

const DEFAULT_RANGE_DAYS = 30;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getActorUserId(actor: ManagerUnifiedActor | null | undefined): string | null {
  const id = actor?.userId ?? actor?.id ?? null;
  return id && id.trim().length > 0 ? id.trim() : null;
}

function isActorAdmin(actor: ManagerUnifiedActor | null | undefined): boolean {
  return actor?.role === Role.ADMIN || actor?.role === 'ADMIN';
}

function isActorManager(actor: ManagerUnifiedActor | null | undefined): boolean {
  return actor?.role === Role.MANAGER || actor?.role === 'MANAGER';
}

function toIso(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

function resolveOptionalRange(
  from?: string,
  to?: string,
): { fromDate: Date; toDate: Date } {
  const now = new Date();
  const toDate = to ? new Date(to) : now;
  const fromDate = from
    ? new Date(from)
    : new Date(toDate.getTime() - DEFAULT_RANGE_DAYS * 86_400_000);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new BadRequestException('بازه زمانی نامعتبر است');
  }
  if (fromDate.getTime() > toDate.getTime()) {
    throw new BadRequestException('تاریخ شروع نمی‌تواند پس از تاریخ پایان باشد');
  }
  return { fromDate, toDate };
}

function resolveRequiredRange(
  from: string,
  to: string,
): { fromDate: Date; toDate: Date } {
  if (!from || !to) {
    throw new BadRequestException('تاریخ شروع و پایان تقویم الزامی است');
  }
  return resolveOptionalRange(from, to);
}

function combineDateWithHm(base: Date | string, hhmm?: string | null): string {
  const iso = toIso(base);
  if (!hhmm) return iso;
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return iso;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return iso;
  const datePart = iso.slice(0, 10);
  const candidate = new Date(
    `${datePart}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00.000Z`,
  );
  return Number.isNaN(candidate.getTime()) ? iso : candidate.toISOString();
}

/**
 * سرویس یکپارچهٔ داشبورد مدیریت، فید تقویم بدون نشت محرمانگی و گزارش عملیاتی میان‌ماژولی (فاز ۹).
 */
@Injectable()
export class ManagerUnifiedService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly qualityKpiService?: QualityKpiService,
    @Optional() private readonly companies?: CompaniesService,
  ) {}

  private resolveQualityService(): QualityKpiService {
    return this.qualityKpiService ?? new QualityKpiService(this.prisma);
  }

  /**
   * فهرست ماژول‌های فعال قرارداد در نصب لایسنس‌دار.
   * در حالت توسعه‌دهنده (`KARDO_LICENSE_COMPANY_ID === undefined`) مقدار `null`
   * برمی‌گرداند یعنی همهٔ ماژول‌ها فعال‌اند؛ در نصب لایسنس‌دار fail-closed عمل می‌کند.
   */
  private async resolveActiveLicenseModules(): Promise<Set<string> | null> {
    const companyId = process.env.KARDO_LICENSE_COMPANY_ID;
    if (companyId === undefined) return null;
    const trimmed = companyId.trim();
    if (!trimmed || !this.companies) return new Set<string>();
    const res = await this.companies.activeModules(trimmed);
    return new Set(Array.isArray(res?.modules) ? res.modules : []);
  }

  private hasLicensedModule(
    activeModules: Set<string> | null,
    moduleCode: string,
  ): boolean {
    return activeModules === null || activeModules.has(moduleCode);
  }

  private buildUnlicensedQualityKpis(
    fromIso: string,
    toIsoStr: string,
  ): UnlicensedQualityKpiResult {
    const scope = { from: fromIso, to: toIsoStr };
    const unlicensedMetric = (
      key: string,
      label: string,
      unit: 'PERCENT' | 'COUNT' | 'RIAL' | 'MINUTES',
    ) => ({
      key,
      label,
      numerator: null,
      denominator: null,
      rate: null,
      unit,
      scope,
      availability: 'UNLICENSED' as const,
      evidence: [] as [],
    });
    return {
      availability: 'UNLICENSED',
      scope,
      metrics: {
        firstPassYield: unlicensedMetric('firstPassYield', 'تحویل سالم بار اول', 'PERCENT'),
        confirmedDefectRate: unlicensedMetric('confirmedDefectRate', 'نرخ خرابی تأییدشده', 'PERCENT'),
        reworkRate: unlicensedMetric('reworkRate', 'نرخ دوباره‌کاری', 'PERCENT'),
        scrapRate: unlicensedMetric('scrapRate', 'نرخ ضایعات و بازساخت', 'PERCENT'),
        totalDefectCost: unlicensedMetric('totalDefectCost', 'جمع هزینه خرابی', 'RIAL'),
      },
      byRootCause: [],
      byStation: [],
      operatorScorecards: [],
      costSummary: {
        availability: 'UNLICENSED',
        currency: 'RIAL',
        dossierCount: null,
        materialScrapCost: null,
        reworkLaborCost: null,
        overheadCost: null,
        totalDefectCost: null,
        reworkMinutes: null,
      },
      confirmedDefectCost: null,
    };
  }

  async getManagerOverview(
    actor: ManagerUnifiedActor,
    query: ManagerOverviewQuery = {},
  ): Promise<ManagerOverviewResult> {
    if (!actor || (!getActorUserId(actor) && !actor.role)) {
      throw new ForbiddenException('دسترسی به نمای یکپارچه مدیریت مجاز نیست');
    }

    const isAdmin = isActorAdmin(actor);
    const isManager = isActorManager(actor);
    const hasOverviewAccess =
      isAdmin ||
      isManager ||
      hasAnyStructuredPermission(actor, [
        STRUCTURED_PERMISSIONS.REPORTS_VIEW,
        STRUCTURED_PERMISSIONS.OFFICE_MANAGE,
        STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
        STRUCTURED_PERMISSIONS.HR_VIEW,
      ]);

    if (!hasOverviewAccess) {
      throw new ForbiddenException('دسترسی به نمای یکپارچه مدیریت مجاز نیست');
    }

    const now = new Date();
    const { fromDate, toDate } = resolveOptionalRange(query.from, query.to);
    const fromIso = fromDate.toISOString();
    const toIsoStr = toDate.toISOString();
    const caps = resolveEffectiveCapabilities(actor);
    const hasReportsView = hasStructuredPermission(
      actor,
      STRUCTURED_PERMISSIONS.REPORTS_VIEW,
    );

    const activeModules = await this.resolveActiveLicenseModules();
    const hasHrLicense = this.hasLicensedModule(activeModules, 'hr');
    const hasProductionLicense = this.hasLicensedModule(activeModules, 'production');
    const hasAppointmentsLicense = this.hasLicensedModule(
      activeModules,
      'appointments',
    );

    const canSeeBulletins =
      caps.canBroadcastNotifications || isManager || isAdmin;
    const canSeeKartabl =
      caps.canManageOffice || isManager || isAdmin || hasReportsView;
    const hasHrLeavesRole = caps.canViewHr;
    const hasHrAdvancesRole = caps.canPayroll || caps.canViewTreasury;
    const hasWorkshopRole =
      caps.canManageWorkshop ||
      caps.canSuperviseWorkshop ||
      isManager ||
      isAdmin ||
      hasReportsView;
    const hasOpsRole =
      caps.canManageWorkshop || isManager || isAdmin || hasReportsView;
    const hasAppointmentsOpsRole =
      hasOpsRole || caps.canViewAppointments || caps.canManageAppointments;

    const [bulletins, kartabl, hr, workshopQuality, operations] =
      await Promise.all([
        canSeeBulletins
          ? this.computeBulletinsOverview()
          : Promise.resolve<BulletinsOverviewSection>({
              availability: 'UNAUTHORIZED',
            }),
        canSeeKartabl
          ? this.computeKartablOverview(now)
          : Promise.resolve<KartablOverviewSection>({
              availability: 'UNAUTHORIZED',
            }),
        this.computeHrOverview(
          now,
          hasHrLeavesRole,
          hasHrAdvancesRole,
          hasHrLicense,
        ),
        hasWorkshopRole && hasProductionLicense
          ? this.computeWorkshopQualityOverview(actor, fromIso, toIsoStr)
          : Promise.resolve<WorkshopQualityOverviewSection>({
              availability: 'UNAUTHORIZED',
              ...(hasWorkshopRole && !hasProductionLicense ? { reason: 'UNLICENSED' as const } : {}),
            }),
        this.computeOperationsOverview(
          now,
          fromDate,
          toDate,
          hasProductionLicense,
          hasAppointmentsLicense,
          hasOpsRole,
          hasAppointmentsOpsRole,
        ),
      ]);

    return {
      generatedAt: now.toISOString(),
      range: { from: fromIso, to: toIsoStr },
      bulletins,
      kartabl,
      hr,
      workshopQuality,
      operations,
    };
  }

  private async computeBulletinsOverview(): Promise<BulletinsOverviewSection> {
    const [activePublishedCount, pinnedCount, ackRecipients] =
      await Promise.all([
        this.prisma.notificationBulletin.count({
          where: { status: 'PUBLISHED' },
        }),
        this.prisma.notificationBulletin.count({
          where: { status: 'PUBLISHED', isPinned: true },
        }),
        this.prisma.notificationBulletinRecipient.findMany({
          where: {
            isActive: true,
            bulletin: {
              status: 'PUBLISHED',
              requiresAck: true,
            },
          },
          select: {
            acknowledgedAt: true,
            acknowledgedVersion: true,
            bulletin: {
              select: { currentVersion: true },
            },
          },
        }),
      ]);

    const ackRequiredRecipientsCount = ackRecipients.length;
    const acknowledgedRecipientsCount = ackRecipients.filter(
      (r) =>
        r.acknowledgedAt != null &&
        (r.bulletin?.currentVersion == null ||
          r.acknowledgedVersion >= r.bulletin.currentVersion),
    ).length;

    const ackCompletionRatePercent =
      ackRequiredRecipientsCount > 0
        ? round2((acknowledgedRecipientsCount / ackRequiredRecipientsCount) * 100)
        : null;

    return {
      availability: 'OK',
      activePublishedCount,
      pinnedCount,
      ackRequiredRecipientsCount,
      acknowledgedRecipientsCount,
      ackCompletionRatePercent,
      ackAvailability: ackRequiredRecipientsCount > 0 ? 'OK' : 'NO_DATA',
    };
  }

  private async computeKartablOverview(
    now: Date,
  ): Promise<KartablOverviewSection> {
    // فقط شمارش فراداده‌ای — هرگز عنوان، متن یا پیوست اسناد محرمانه خوانده نمی‌شود
    const [
      pendingApprovalStepsCount,
      overdueSlaStepsCount,
      openSecretariatReferralsCount,
    ] = await Promise.all([
      this.prisma.adminRequestStep.count({
        where: { status: 'PENDING' },
      }),
      this.prisma.adminRequestStep.count({
        where: {
          status: 'PENDING',
          dueAt: { lt: now },
        },
      }),
      this.prisma.correspondenceReferral.count({
        where: { status: { in: ['OPEN', 'SEEN'] } },
      }),
    ]);

    return {
      availability: 'OK',
      pendingApprovalStepsCount,
      overdueSlaStepsCount,
      openSecretariatReferralsCount,
    };
  }

  private async computeHrOverview(
    now: Date,
    hasLeavesRole: boolean,
    hasAdvancesRole: boolean,
    hasHrLicense = true,
  ): Promise<HrOverviewSection> {
    const canViewHr = hasLeavesRole && hasHrLicense;
    const canViewAdvances = hasAdvancesRole && hasHrLicense;

    const unavailableLeaves: HrLeavesOverviewSlice = !hasLeavesRole
      ? { availability: 'UNAUTHORIZED' }
      : { availability: 'UNLICENSED' };
    const unavailableAdvances: HrAdvancesOverviewSlice = !hasAdvancesRole
      ? { availability: 'UNAUTHORIZED' }
      : { availability: 'UNLICENSED' };

    if (!canViewHr && !canViewAdvances) {
      return {
        availability: 'UNAUTHORIZED',
        leaves: unavailableLeaves,
        advances: unavailableAdvances,
      };
    }

    const todayStart = startOfTehranDay(now);
    const todayEnd = new Date(todayStart.getTime() + 86_400_000 - 1);

    const [leavesSlice, advancesSlice] = await Promise.all([
      canViewHr
        ? (async (): Promise<HrLeavesOverviewSlice> => {
            const [pendingLeavesCount, approvedLeavesTodayCount] =
              await Promise.all([
                this.prisma.employeeLeave.count({
                  where: { status: 'PENDING' },
                }),
                this.prisma.employeeLeave.count({
                  where: {
                    status: 'APPROVED',
                    startDate: { lte: todayEnd },
                    endDate: { gte: todayStart },
                  },
                }),
              ]);
            return {
              availability: 'OK',
              pendingLeavesCount,
              approvedLeavesTodayCount,
            };
          })()
        : Promise.resolve<HrLeavesOverviewSlice>(unavailableLeaves),
      canViewAdvances
        ? (async (): Promise<HrAdvancesOverviewSlice> => {
            const [pendingAdvancesCount, unpaidAggregate] = await Promise.all([
              this.prisma.salaryAdvance.count({
                where: { status: 'PENDING' },
              }),
              this.prisma.salaryAdvance.aggregate({
                where: { status: 'APPROVED', paidDate: null },
                _sum: { amount: true },
              }),
            ]);
            return {
              availability: 'OK',
              pendingAdvancesCount,
              approvedUnpaidAdvancesTotal: round2(
                Number(unpaidAggregate._sum?.amount) || 0,
              ),
              currency: 'RIAL',
            };
          })()
        : Promise.resolve<HrAdvancesOverviewSlice>(unavailableAdvances),
    ]);

    return {
      availability: canViewHr && canViewAdvances ? 'OK' : 'PARTIAL',
      ...(leavesSlice.availability === 'OK'
        ? {
            pendingLeavesCount: leavesSlice.pendingLeavesCount,
            approvedLeavesTodayCount: leavesSlice.approvedLeavesTodayCount,
          }
        : {}),
      ...(advancesSlice.availability === 'OK'
        ? {
            pendingAdvancesCount: advancesSlice.pendingAdvancesCount,
            approvedUnpaidAdvancesTotal:
              advancesSlice.approvedUnpaidAdvancesTotal,
            currency: 'RIAL' as const,
          }
        : {}),
      leaves: leavesSlice,
      advances: advancesSlice,
    };
  }

  private async computeWorkshopQualityOverview(
    actor: ManagerUnifiedActor,
    fromIso: string,
    toIsoStr: string,
  ): Promise<WorkshopQualityOverviewSection> {
    const qualityService = this.resolveQualityService();

    const [openDefectDossiersCount, underReviewCount, qualityKpis] =
      await Promise.all([
        this.prisma.defectDossier.count({
          where: { status: { in: ['REPORTED', 'UNDER_REVIEW', 'CONFIRMED'] } },
        }),
        this.prisma.defectDossier.count({
          where: { status: 'UNDER_REVIEW' },
        }),
        qualityService.getWorkshopQualityKpis(actor, {
          from: fromIso,
          to: toIsoStr,
        }),
      ]);

    return {
      availability: 'OK',
      openDefectDossiersCount,
      underReviewCount,
      confirmedDefectCostInRange:
        qualityKpis.confirmedDefectCost ?? qualityKpis.costSummary.totalDefectCost,
      currency: 'RIAL',
      firstPassYield: qualityKpis.metrics.firstPassYield,
    };
  }

  private async computeOperationsOverview(
    now: Date,
    fromDate: Date,
    toDate: Date,
    hasProductionLicense = true,
    hasAppointmentsLicense = true,
    hasOpsRole = true,
    hasAppointmentsOpsRole = true,
  ): Promise<OperationsOverviewSection> {
    const canSeeProduction = hasOpsRole && hasProductionLicense;
    const canSeeAppointments = hasAppointmentsOpsRole && hasAppointmentsLicense;

    const productionUnavailable: OperationsProductionSlice = !hasOpsRole
      ? { availability: 'UNAUTHORIZED' }
      : { availability: 'UNLICENSED' };
    const appointmentsUnavailable: OperationsAppointmentsSlice = !hasAppointmentsOpsRole
      ? { availability: 'UNAUTHORIZED' }
      : { availability: 'UNLICENSED' };

    if (!canSeeProduction && !canSeeAppointments) {
      if (!hasOpsRole && !hasAppointmentsOpsRole) {
        return { availability: 'UNAUTHORIZED' };
      }
      return {
        availability: 'UNAUTHORIZED',
        reason: 'UNLICENSED',
        production: productionUnavailable,
        appointments: appointmentsUnavailable,
      };
    }

    const upcomingEnd =
      toDate.getTime() > now.getTime()
        ? toDate
        : new Date(now.getTime() + 7 * 86_400_000);

    const [productionSlice, appointmentsSlice] = await Promise.all([
      canSeeProduction
        ? (async (): Promise<OperationsProductionSlice> => {
            const [delayedProductionOrdersCount, activeInstallationsScheduledCount] =
              await Promise.all([
                this.prisma.productionOrder.count({
                  where: {
                    status: { notIn: ['COMPLETED', 'CANCELLED'] },
                    OR: [{ isDelayed: true }, { dueDate: { lt: now } }],
                  },
                }),
                this.prisma.installationOrder.count({
                  where: {
                    status: { notIn: ['COMPLETED', 'CANCELLED'] },
                    scheduledDate: { gte: fromDate, lte: toDate },
                  },
                }),
              ]);
            return {
              availability: 'OK',
              delayedProductionOrdersCount,
              activeInstallationsScheduledCount,
            };
          })()
        : Promise.resolve<OperationsProductionSlice>(productionUnavailable),
      canSeeAppointments
        ? (async (): Promise<OperationsAppointmentsSlice> => {
            const upcomingAppointmentsCount =
              await this.prisma.appointment.count({
                where: {
                  status: { in: ['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS'] },
                  startTime: { gte: now, lte: upcomingEnd },
                },
              });
            return {
              availability: 'OK',
              upcomingAppointmentsCount,
            };
          })()
        : Promise.resolve<OperationsAppointmentsSlice>(appointmentsUnavailable),
    ]);

    const bothOk =
      productionSlice.availability === 'OK' &&
      appointmentsSlice.availability === 'OK';

    return {
      availability: bothOk ? 'OK' : 'PARTIAL',
      ...(productionSlice.availability === 'OK'
        ? {
            delayedProductionOrdersCount:
              productionSlice.delayedProductionOrdersCount,
            activeInstallationsScheduledCount:
              productionSlice.activeInstallationsScheduledCount,
          }
        : {}),
      ...(appointmentsSlice.availability === 'OK'
        ? {
            upcomingAppointmentsCount:
              appointmentsSlice.upcomingAppointmentsCount,
          }
        : {}),
      production: productionSlice,
      appointments: appointmentsSlice,
    };
  }

  /**
   * فید یکپارچهٔ فقط‌خواندنی تقویم بدون تکرار داده در جدول Appointment.
   *
   * قوانین ضدنشت محرمانگی:
   * 1. مرخصی‌ها: فقط APPROVED و بدون افشای `leaveType` (به‌ویژه SICK)، `reason`،
   *    `medicalCertUrl`، `managerNotes` یا هرگونه اطلاعات مالی/مساعده.
   * 2. نصب‌ها: فقط شماره سفارش، وضعیت و تاریخ برنامه‌ریزی — بدون قیمت، بیعانه،
   *    شماره تماس مشتری یا امضای دیجیتال.
   * 3. قرارها: فیلدهای خصوصی (`privateNote`, `sourceTranscript`, `voiceAudioPath`)
   *    برای غیرمالک قرار به‌طور کامل حذف می‌شوند.
   */
  async getUnifiedCalendarFeed(
    actor: ManagerUnifiedActor,
    query: UnifiedCalendarQuery,
  ): Promise<UnifiedCalendarFeedResult> {
    const actorUserId = getActorUserId(actor);
    if (!actor || (!actorUserId && !actor.role)) {
      throw new ForbiddenException('احراز هویت برای مشاهدهٔ تقویم الزامی است');
    }

    const { fromDate, toDate } = resolveRequiredRange(query.from, query.to);
    const activeModules = await this.resolveActiveLicenseModules();
    const includeLeaves =
      (query.includeLeaves ?? true) && this.hasLicensedModule(activeModules, 'hr');
    const includeShifts =
      (query.includeShifts ?? true) &&
      this.hasLicensedModule(activeModules, 'production');
    const includeInstallations =
      (query.includeInstallations ?? true) &&
      this.hasLicensedModule(activeModules, 'production');
    const includeAppointments =
      (query.includeAppointments ?? true) &&
      this.hasLicensedModule(activeModules, 'appointments');

    const caps = resolveEffectiveCapabilities(actor);
    const isAdmin = isActorAdmin(actor);
    const isManager = isActorManager(actor);
    const canSeeAllAppointments =
      isAdmin ||
      isManager ||
      caps.canViewAppointments ||
      caps.canManageAppointments;

    const [leaveItems, shiftItems, installationItems, appointmentItems] =
      await Promise.all([
        includeLeaves
          ? this.projectCalendarLeaves(fromDate, toDate)
          : Promise.resolve<CalendarLeaveItem[]>([]),
        includeShifts
          ? this.projectCalendarShifts(fromDate, toDate)
          : Promise.resolve<CalendarShiftItem[]>([]),
        includeInstallations
          ? this.projectCalendarInstallations(fromDate, toDate)
          : Promise.resolve<CalendarInstallationItem[]>([]),
        includeAppointments &&
        typeof this.prisma.appointment?.findMany === 'function'
          ? this.projectCalendarAppointments(
              fromDate,
              toDate,
              actorUserId,
              canSeeAllAppointments,
            )
          : Promise.resolve<CalendarAppointmentItem[]>([]),
      ]);

    const items: UnifiedCalendarItem[] = [
      ...leaveItems,
      ...shiftItems,
      ...installationItems,
      ...appointmentItems,
    ].sort(
      (a, b) =>
        new Date(a.startTime).getTime() - new Date(b.startTime).getTime(),
    );

    return {
      range: { from: fromDate.toISOString(), to: toDate.toISOString() },
      counts: {
        total: items.length,
        leaves: leaveItems.length,
        shifts: shiftItems.length,
        installations: installationItems.length,
        appointments: appointmentItems.length,
      },
      items,
    };
  }

  private async projectCalendarLeaves(
    fromDate: Date,
    toDate: Date,
  ): Promise<CalendarLeaveItem[]> {
    const rows = await this.prisma.employeeLeave.findMany({
      where: {
        status: 'APPROVED',
        startDate: { lte: toDate },
        endDate: { gte: fromDate },
      },
      select: {
        id: true,
        employeeId: true,
        leaveType: true,
        startDate: true,
        endDate: true,
        startTime: true,
        endTime: true,
        status: true,
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            departmentId: true,
          },
        },
      },
      orderBy: { startDate: 'asc' },
    });

    // فیلتر دفاعی اضافه در حافظه جهت تضمین عدم خروج مرخصی PENDING/REJECTED
    return rows
      .filter((l) => l.status === 'APPROVED')
      .map((l): CalendarLeaveItem => {
        const employeeName =
          [l.employee?.firstName, l.employee?.lastName]
            .filter(Boolean)
            .join(' ')
            .trim() || 'پرسنل';
        const isHourly = l.leaveType === 'HOURLY';
        const startIso = isHourly
          ? combineDateWithHm(l.startDate, l.startTime)
          : toIso(l.startDate);
        const endIso = isHourly
          ? combineDateWithHm(l.endDate, l.endTime)
          : toIso(l.endDate);

        // ساختار دقیق و عاری از هرگونه فیلد محرمانه (بدون leaveType، reason، medicalCertUrl، managerNotes)
        return {
          id: `cal-leave:${l.id}`,
          kind: 'LEAVE',
          title: `عدم حضور / مرخصی — ${employeeName}`,
          employeeId: l.employeeId,
          employeeName,
          departmentId: l.employee?.departmentId ?? null,
          startTime: startIso,
          endTime: endIso,
          allDay: !isHourly,
          readOnly: true,
        };
      });
  }

  private async projectCalendarShifts(
    fromDate: Date,
    toDate: Date,
  ): Promise<CalendarShiftItem[]> {
    const rows = await this.prisma.stationShiftHandover.findMany({
      where: {
        shiftDate: { gte: fromDate, lte: toDate },
      },
      select: {
        id: true,
        stationCode: true,
        shiftDate: true,
        status: true,
      },
      orderBy: { shiftDate: 'asc' },
    });

    return rows.map((s): CalendarShiftItem => {
      const iso = toIso(s.shiftDate);
      return {
        id: `cal-shift:${s.id}`,
        kind: 'SHIFT',
        title: `تحویل شیفت ${s.stationCode}`,
        stationCode: s.stationCode,
        startTime: iso,
        endTime: iso,
        status: s.status,
        readOnly: true,
      };
    });
  }

  private async projectCalendarInstallations(
    fromDate: Date,
    toDate: Date,
  ): Promise<CalendarInstallationItem[]> {
    // هرگز قیمت، بیعانه، شماره تماس مشتری یا امضای دیجیتال انتخاب/ارسال نمی‌شود
    const rows = await this.prisma.installationOrder.findMany({
      where: {
        scheduledDate: { gte: fromDate, lte: toDate },
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        scheduledDate: true,
      },
      orderBy: { scheduledDate: 'asc' },
    });

    return rows.map((i): CalendarInstallationItem => {
      const iso = toIso(i.scheduledDate);
      return {
        id: `cal-inst:${i.id}`,
        kind: 'INSTALLATION',
        title: `نصب سفارش ${i.orderNumber}`,
        status: i.status,
        startTime: iso,
        endTime: iso,
        readOnly: true,
      };
    });
  }

  private async projectCalendarAppointments(
    fromDate: Date,
    toDate: Date,
    actorUserId: string | null,
    canSeeAllAppointments: boolean,
  ): Promise<CalendarAppointmentItem[]> {
    const rows = await this.prisma.appointment.findMany({
      where: {
        status: { not: 'CANCELLED' },
        startTime: { lte: toDate },
        endTime: { gte: fromDate },
        ...(!canSeeAllAppointments && actorUserId
          ? {
              OR: [
                { responsibleUserId: actorUserId },
                { nextFollowUpOwnerId: actorUserId },
                { participants: { some: { userId: actorUserId } } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        title: true,
        status: true,
        startTime: true,
        endTime: true,
        responsibleUserId: true,
        nextFollowUpOwnerId: true,
        privateNote: true,
        sourceTranscript: true,
        voiceAudioPath: true,
        participants: {
          select: { userId: true },
        },
      },
      orderBy: { startTime: 'asc' },
    });

    return rows
      .filter((a) => {
        if (a.status === 'CANCELLED') return false;
        if (canSeeAllAppointments) return true;
        if (!actorUserId) return false;
        return (
          a.responsibleUserId === actorUserId ||
          a.nextFollowUpOwnerId === actorUserId ||
          (a.participants ?? []).some((p) => p.userId === actorUserId)
        );
      })
      .map((a): CalendarAppointmentItem => {
        const isOwner = Boolean(
          actorUserId && a.responsibleUserId === actorUserId,
        );
        const base: CalendarAppointmentItem = {
          id: `cal-appt:${a.id}`,
          kind: 'APPOINTMENT',
          title: a.title,
          status: a.status,
          startTime: toIso(a.startTime),
          endTime: toIso(a.endTime),
          responsibleUserId: a.responsibleUserId ?? null,
          readOnly: !isOwner,
        };
        // فیلدهای محرمانهٔ قرار صرفاً برای مالک قرار بازگردانده می‌شوند
        if (isOwner) {
          base.privateNote = a.privateNote ?? null;
          base.sourceTranscript = a.sourceTranscript ?? null;
          base.voiceAudioPath = a.voiceAudioPath ?? null;
        }
        return base;
      });
  }

  async getUnifiedOperationalReport(
    actor: ManagerUnifiedActor,
    query: ManagerOverviewQuery = {},
  ): Promise<UnifiedOperationalReportResult> {
    if (!actor || (!getActorUserId(actor) && !actor.role)) {
      throw new ForbiddenException('دسترسی به گزارش جامع عملیاتی مجاز نیست');
    }

    const isAdmin = isActorAdmin(actor);
    const isManager = isActorManager(actor);
    const canViewReport =
      isAdmin ||
      isManager ||
      hasAnyStructuredPermission(actor, [STRUCTURED_PERMISSIONS.REPORTS_VIEW]);

    if (!canViewReport) {
      throw new ForbiddenException('دسترسی به گزارش جامع عملیاتی مجاز نیست');
    }

    const now = new Date();
    const { fromDate, toDate } = resolveOptionalRange(query.from, query.to);
    const fromIso = fromDate.toISOString();
    const toIsoStr = toDate.toISOString();
    const caps = resolveEffectiveCapabilities(actor);
    const qualityService = this.resolveQualityService();

    const activeModules = await this.resolveActiveLicenseModules();
    const hasProductionLicense = this.hasLicensedModule(activeModules, 'production');
    const hasHrLicense = this.hasLicensedModule(activeModules, 'hr');

    const [quality, kartablSla, bulletinCompliance, workforceAvailability] =
      await Promise.all([
        hasProductionLicense
          ? qualityService
              .getWorkshopQualityKpis(actor, {
                from: fromIso,
                to: toIsoStr,
              })
              .then((res) => ({ ...res, availability: 'OK' as const }))
          : Promise.resolve(this.buildUnlicensedQualityKpis(fromIso, toIsoStr)),
        this.computeKartablSlaReport(fromDate, toDate, now),
        this.computeBulletinComplianceReport(fromDate, toDate),
        caps.canViewHr && hasHrLicense
          ? this.computeWorkforceAvailabilityReport(fromDate, toDate)
          : Promise.resolve<WorkforceAvailabilityReportSection>({
              availability: 'UNAUTHORIZED',
              ...(caps.canViewHr && !hasHrLicense ? { moduleStatus: 'UNLICENSED' as const } : {}),
            }),
      ]);

    return {
      generatedAt: now.toISOString(),
      range: { from: fromIso, to: toIsoStr },
      quality,
      kartablSla,
      bulletinCompliance,
      workforceAvailability,
    };
  }

  private async computeKartablSlaReport(
    fromDate: Date,
    toDate: Date,
    now: Date,
  ): Promise<KartablSlaReportSection> {
    // فقط فیلدهای وضعیت و زمان‌بندی — صفر متن یا عنوان محرمانه
    const [requests, steps] = await Promise.all([
      this.prisma.adminRequest.findMany({
        where: {
          submittedAt: { gte: fromDate, lte: toDate },
        },
        select: {
          id: true,
          status: true,
          submittedAt: true,
          decidedAt: true,
        },
      }),
      this.prisma.adminRequestStep.findMany({
        where: {
          createdAt: { gte: fromDate, lte: toDate },
        },
        select: {
          id: true,
          status: true,
          dueAt: true,
          decidedAt: true,
        },
      }),
    ]);

    const totalSubmitted = requests.length;
    const approvedCount = requests.filter((r) => r.status === 'APPROVED').length;
    const rejectedCount = requests.filter((r) => r.status === 'REJECTED').length;
    const pendingCount = requests.filter((r) =>
      ['PENDING', 'IN_REVIEW', 'RETURNED'].includes(r.status),
    ).length;

    const decidedDurationsHours: number[] = [];
    for (const r of requests) {
      if (!r.decidedAt || !r.submittedAt) continue;
      const diffMs =
        new Date(r.decidedAt).getTime() - new Date(r.submittedAt).getTime();
      if (Number.isFinite(diffMs) && diffMs >= 0) {
        decidedDurationsHours.push(diffMs / 3_600_000);
      }
    }

    const averageResolutionHours =
      decidedDurationsHours.length > 0
        ? round2(
            decidedDurationsHours.reduce((sum, h) => sum + h, 0) /
              decidedDurationsHours.length,
          )
        : null;

    const trackedSlaSteps = steps.filter((s) => s.dueAt != null);
    const breachedSlaStepsCount = trackedSlaSteps.filter((s) => {
      const dueMs = new Date(s.dueAt!).getTime();
      if (s.decidedAt != null) {
        return new Date(s.decidedAt).getTime() > dueMs;
      }
      return s.status === 'PENDING' && now.getTime() > dueMs;
    }).length;

    const totalTrackedSlaSteps = trackedSlaSteps.length;
    const slaComplianceRatePercent =
      totalTrackedSlaSteps > 0
        ? round2(
            ((totalTrackedSlaSteps - breachedSlaStepsCount) /
              totalTrackedSlaSteps) *
              100,
          )
        : null;

    return {
      availability:
        totalSubmitted > 0 || steps.length > 0 ? 'OK' : 'NO_DATA',
      totalSubmitted,
      approvedCount,
      rejectedCount,
      pendingCount,
      averageResolutionHours,
      breachedSlaStepsCount,
      totalTrackedSlaSteps,
      slaComplianceRatePercent,
    };
  }

  private async computeBulletinComplianceReport(
    fromDate: Date,
    toDate: Date,
  ): Promise<BulletinComplianceReportSection> {
    const bulletins = await this.prisma.notificationBulletin.findMany({
      where: {
        status: 'PUBLISHED',
        createdAt: { gte: fromDate, lte: toDate },
      },
      select: {
        id: true,
        currentVersion: true,
        requiresAck: true,
        recipients: {
          where: { isActive: true },
          select: {
            id: true,
            isActive: true,
            readAt: true,
            readVersion: true,
            acknowledgedAt: true,
            acknowledgedVersion: true,
          },
        },
      },
    });

    const publishedBulletinsCount = bulletins.length;
    let ackRequiredBulletinsCount = 0;
    let totalActiveRecipients = 0;
    let readRecipientsCount = 0;
    let ackRequiredRecipientsCount = 0;
    let acknowledgedRecipientsCount = 0;

    for (const b of bulletins) {
      if (b.requiresAck) ackRequiredBulletinsCount += 1;
      const activeRecipients = (b.recipients ?? []).filter(
        (r) => r.isActive !== false,
      );
      totalActiveRecipients += activeRecipients.length;
      for (const r of activeRecipients) {
        if (r.readAt != null && (r.readVersion ?? 0) >= (b.currentVersion ?? 1)) {
          readRecipientsCount += 1;
        }
        if (b.requiresAck) {
          ackRequiredRecipientsCount += 1;
          if (
            r.acknowledgedAt != null &&
            (r.acknowledgedVersion ?? 0) >= (b.currentVersion ?? 1)
          ) {
            acknowledgedRecipientsCount += 1;
          }
        }
      }
    }

    const readRatePercent =
      totalActiveRecipients > 0
        ? round2((readRecipientsCount / totalActiveRecipients) * 100)
        : null;
    const ackRatePercent =
      ackRequiredRecipientsCount > 0
        ? round2(
            (acknowledgedRecipientsCount / ackRequiredRecipientsCount) * 100,
          )
        : null;

    return {
      availability:
        publishedBulletinsCount > 0 && totalActiveRecipients > 0
          ? 'OK'
          : 'NO_DATA',
      publishedBulletinsCount,
      ackRequiredBulletinsCount,
      totalActiveRecipients,
      readRecipientsCount,
      ackRequiredRecipientsCount,
      acknowledgedRecipientsCount,
      readRatePercent,
      ackRatePercent,
    };
  }

  private clipLeaveDaysToRange(
    rawDays: unknown,
    startDate: Date | string | null | undefined,
    endDate: Date | string | null | undefined,
    fromDate: Date,
    toDate: Date,
  ): number {
    const cleanDays = Math.max(0, Number(rawDays) || 0);
    if (!startDate || !endDate) {
      return cleanDays;
    }
    const leaveStart = startDate instanceof Date ? startDate : new Date(startDate);
    const leaveEnd = endDate instanceof Date ? endDate : new Date(endDate);
    if (Number.isNaN(leaveStart.getTime()) || Number.isNaN(leaveEnd.getTime())) {
      return cleanDays;
    }

    const toUtcDayMs = (d: Date) =>
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    const leaveStartDay = toUtcDayMs(leaveStart);
    const leaveEndDay = toUtcDayMs(leaveEnd);
    const rangeStartDay = toUtcDayMs(fromDate);
    const rangeEndDay = toUtcDayMs(toDate);

    const overlapStart = Math.max(leaveStartDay, rangeStartDay);
    const overlapEnd = Math.min(leaveEndDay, rangeEndDay);
    if (overlapEnd < overlapStart) {
      return 0;
    }

    // اگر کل بازهٔ مرخصی داخل محدودهٔ گزارش باشد، مقدار دقیق ثبت‌شده (مثلاً نیم‌روز) حفظ می‌شود
    if (leaveStartDay >= rangeStartDay && leaveEndDay <= rangeEndDay) {
      return cleanDays;
    }

    const overlapDays = Math.floor((overlapEnd - overlapStart) / 86_400_000) + 1;
    return round2(Math.min(cleanDays, overlapDays));
  }

  private async computeWorkforceAvailabilityReport(
    fromDate: Date,
    toDate: Date,
  ): Promise<WorkforceAvailabilityReportSection> {
    // اکیداً بدون medicalCertUrl، reason، leaveType (استعلاجی) و اطلاعات حقوق/مساعده
    const rows = await this.prisma.employeeLeave.findMany({
      where: {
        status: 'APPROVED',
        startDate: { lte: toDate },
        endDate: { gte: fromDate },
      },
      select: {
        id: true,
        status: true,
        startDate: true,
        endDate: true,
        days: true,
        hours: true,
        employee: {
          select: {
            departmentId: true,
            department: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    const approved = rows.filter((r) => r.status === 'APPROVED');
    if (approved.length === 0) {
      return {
        availability: 'NO_DATA',
        totalApprovedLeavesCount: 0,
        totalLeaveDays: 0,
        totalLeaveHours: 0,
        byDepartment: [],
      };
    }

    const deptMap = new Map<string, DepartmentLeaveAvailabilityItem>();
    let totalLeaveDays = 0;
    let totalLeaveHours = 0;

    for (const r of approved) {
      const deptId = r.employee?.department?.id ?? r.employee?.departmentId ?? 'UNASSIGNED';
      const deptName = r.employee?.department?.name ?? 'بدون واحد سازمانی';
      const days = this.clipLeaveDaysToRange(
        r.days,
        (r as any).startDate,
        (r as any).endDate,
        fromDate,
        toDate,
      );
      const hours = Math.max(0, Number(r.hours) || 0);
      totalLeaveDays += days;
      totalLeaveHours += hours;

      const current = deptMap.get(deptId) ?? {
        departmentId: deptId,
        departmentName: deptName,
        approvedLeavesCount: 0,
        totalDays: 0,
        totalHours: 0,
      };
      current.approvedLeavesCount += 1;
      current.totalDays = round2(current.totalDays + days);
      current.totalHours = round2(current.totalHours + hours);
      deptMap.set(deptId, current);
    }

    const byDepartment = Array.from(deptMap.values()).sort(
      (a, b) => b.totalDays - a.totalDays || b.totalHours - a.totalHours,
    );

    return {
      availability: 'OK',
      totalApprovedLeavesCount: approved.length,
      totalLeaveDays: round2(totalLeaveDays),
      totalLeaveHours: round2(totalLeaveHours),
      byDepartment,
    };
  }
}
