import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import {
  CapabilityActor,
  hasAnyStructuredPermission,
  resolveEffectiveCapabilities,
  STRUCTURED_PERMISSIONS,
} from '../auth/permissions.catalog';
import { PrismaService } from '../prisma/prisma.service';
import {
  getStationAliases,
  getStationLabelFa,
  normalizeStationCode,
} from './station-registry';

export type KpiUnit = 'PERCENT' | 'COUNT' | 'RIAL' | 'MINUTES';
export type KpiAvailability = 'OK' | 'NO_DATA';

export interface KpiScope {
  from: string;
  to: string;
  stationCode?: string;
  userId?: string;
}

export interface KpiEvidenceItem {
  id: string;
  refCode: string;
  summary: string;
  at: string;
}

export interface KpiMetric {
  key: string;
  label: string;
  numerator: number;
  denominator: number;
  rate: number | null;
  unit: KpiUnit;
  scope: KpiScope;
  availability: KpiAvailability;
  evidence: KpiEvidenceItem[];
}

export interface QualityKpiActor extends CapabilityActor {
  userId?: string;
  id?: string;
  fullName?: string;
}

export interface WorkshopQualityKpiQuery {
  from?: string;
  to?: string;
  stationCode?: string;
  userId?: string;
}

export interface RootCauseBreakdownItem {
  rootCause: string;
  label: string;
  count: number;
  confirmedCount: number;
  sharePercent: number | null;
  totalDefectCost: number;
  reworkMinutes: number;
}

export interface StationQualityBreakdownItem {
  stationCode: string;
  stationLabel: string;
  acceptedPieces: number;
  totalDefects: number;
  confirmedDefects: number;
  reworkCount: number;
  scrapCount: number;
  firstPassYieldRate: number | null;
  confirmedDefectRate: number | null;
  availability: KpiAvailability;
  totalDefectCost: number;
}

export interface OperatorQualityScorecard {
  userId: string;
  fullName: string;
  acceptedPieces: number;
  confirmedResponsibleDefects: number;
  qualityScorePercent: number | null;
  availability: KpiAvailability;
  evidence: KpiEvidenceItem[];
}

export interface QualityCostSummary {
  materialScrapCost: number;
  reworkLaborCost: number;
  overheadCost: number;
  totalDefectCost: number;
  reworkMinutes: number;
  dossierCount: number;
  currency: 'RIAL';
}

export interface WorkshopQualityKpiResult {
  scope: KpiScope;
  metrics: {
    firstPassYield: KpiMetric;
    confirmedDefectRate: KpiMetric;
    reworkRate: KpiMetric;
    scrapRate: KpiMetric;
    totalDefectCost: KpiMetric;
  };
  byRootCause: RootCauseBreakdownItem[];
  byStation: StationQualityBreakdownItem[];
  operatorScorecards: OperatorQualityScorecard[];
  costSummary: QualityCostSummary;
  confirmedDefectCost: number;
}

export interface OrderDefectCostDossierItem {
  id: string;
  dossierNumber: string;
  status: string;
  attributionStatus: string;
  rootCause: string;
  symptomCode: string;
  disposition: string | null;
  discoveryStationCode: string;
  originStationCode: string | null;
  hasEvidence: boolean;
  responsibleUserId: string | null;
  responsibleFullName: string | null;
  reworkMinutes: number;
  materialScrapCost: number;
  reworkLaborCost: number;
  overheadCost: number;
  totalDefectCost: number;
  createdAt: string;
}

export interface OrderDefectCostBreakdown {
  productionOrderId: string;
  separateFromBomBaseline: true;
  currency: 'RIAL';
  materialScrapCost: number;
  reworkLaborCost: number;
  overheadCost: number;
  totalDefectCost: number;
  reworkMinutes: number;
  dossierCount: number;
  dossiers: OrderDefectCostDossierItem[];
}

interface HandoverRow {
  id: string;
  productionOrderId: string;
  fromStationCode: string;
  toStationCode: string;
  operatorUserId: string | null;
  operatorName: string;
  status: string;
  createdAt: Date | string;
}

interface DefectRow {
  id: string;
  dossierNumber: string;
  productionOrderId: string;
  discoveryStationCode: string;
  originStationCode: string | null;
  symptomCode: string;
  rootCause: string;
  severity: string;
  status: string;
  attributionStatus: string;
  responsibleUserId: string | null;
  hasEvidence: boolean;
  disposition: string | null;
  reworkMinutes: number;
  materialScrapCost: number;
  reworkLaborCost: number;
  overheadCost: number;
  totalDefectCost: number;
  costCurrency: string;
  evidenceSummary: string | null;
  description: string;
  createdAt: Date | string;
  reviewedAt: Date | string | null;
  resolvedAt: Date | string | null;
  responsible?: { id: string; fullName: string } | null;
}

const ROOT_CAUSE_LABELS_FA: Record<string, string> = {
  WORKMANSHIP: 'خطای اجرایی / اپراتوری',
  MACHINE: 'نقص یا تنظیم دستگاه',
  DESIGN: 'ایراد نقشه یا طراحی',
  MATERIAL: 'ایراد متریال یا ورق',
  TOOL_WEAR: 'فرسودگی تیغه یا ابزار',
  HANDLING: 'آسیب حین جابه‌جایی',
  SUPPLIER: 'نقص تأمین‌کننده',
  UNKNOWN: 'نامشخص / در دست بررسی',
};

const MAX_EVIDENCE_ITEMS = 25;
const DEFAULT_LOOKBACK_DAYS = 30;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function parseDateValue(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

function toIso(value: Date | string | null | undefined): string {
  if (!value) return new Date(0).toISOString();
  const d = parseDateValue(value);
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

function getActorUserId(actor: QualityKpiActor | null | undefined): string | null {
  const id = actor?.userId ?? actor?.id ?? null;
  return id && id.trim().length > 0 ? id.trim() : null;
}

function resolveDateRange(from?: string, to?: string): { fromDate: Date; toDate: Date } {
  const now = new Date();
  const toDate = to ? new Date(to) : now;
  const fromDate = from
    ? new Date(from)
    : new Date(toDate.getTime() - DEFAULT_LOOKBACK_DAYS * 86_400_000);

  if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
    throw new BadRequestException('بازه زمانی گزارش کیفیت نامعتبر است');
  }
  if (fromDate.getTime() > toDate.getTime()) {
    throw new BadRequestException('تاریخ شروع نمی‌تواند پس از تاریخ پایان باشد');
  }
  return { fromDate, toDate };
}

function isDismissedDefect(d: Pick<DefectRow, 'status' | 'disposition'>): boolean {
  return d.status === 'DISMISSED' || d.disposition === 'DISMISSED';
}

/**
 * قاعدهٔ سختگیرانهٔ انتساب فردی (اصل شماره ۸):
 * فقط پروندهٔ تأییدشده، دارای مدرک مستند (`hasEvidence === true`) و مسئول مشخص
 * (`responsibleUserId != null`) در شاخص فردی اپراتور لحاظ می‌شود.
 * گزارش‌های اولیه (`REPORTED`/`UNCONFIRMED`)، موارد بدون تقصیر فردی (`NO_INDIVIDUAL_FAULT`)
 * و سوابق بدون مدرک (`hasEvidence === false`) اکیداً از شاخص فردی حذف می‌شوند.
 */
function isIndividuallyAttributableDefect(
  d: Pick<DefectRow, 'status' | 'disposition' | 'attributionStatus' | 'hasEvidence' | 'responsibleUserId'>,
): boolean {
  if (isDismissedDefect(d)) return false;
  if (d.status === 'REPORTED') return false;
  if (d.attributionStatus !== 'CONFIRMED') return false;
  if (d.hasEvidence !== true) return false;
  return Boolean(d.responsibleUserId && d.responsibleUserId.trim().length > 0);
}

/**
 * پروندهٔ خرابی تأییدشده در سطح کارگاه (شامل خطای فردی تأییدشده و خطای غیرفردی
 * مانند دستگاه/متریال/طراحی، اما بدون گزارش‌های اولیهٔ تأییدنشده یا ردشده).
 */
function isWorkshopConfirmedDefect(
  d: Pick<DefectRow, 'status' | 'disposition' | 'attributionStatus'>,
): boolean {
  if (isDismissedDefect(d)) return false;
  if (d.status === 'REPORTED') return false;
  if (
    d.status === 'CONFIRMED' ||
    d.status === 'RESOLVED' ||
    d.status === 'CLOSED'
  ) {
    return true;
  }
  return (
    d.attributionStatus === 'CONFIRMED' ||
    d.attributionStatus === 'NO_INDIVIDUAL_FAULT'
  );
}

function effectiveDefectStation(
  d: Pick<DefectRow, 'originStationCode' | 'discoveryStationCode'>,
): string {
  return (
    normalizeStationCode(d.originStationCode || d.discoveryStationCode) ||
    'UNKNOWN'
  );
}

function computeDossierCostParts(
  d: Pick<
    DefectRow,
    'materialScrapCost' | 'reworkLaborCost' | 'overheadCost' | 'totalDefectCost' | 'reworkMinutes'
  >,
) {
  const materialScrapCost = Math.max(0, Number(d.materialScrapCost) || 0);
  const reworkLaborCost = Math.max(0, Number(d.reworkLaborCost) || 0);
  const overheadCost = Math.max(0, Number(d.overheadCost) || 0);
  const explicitTotal = Math.max(0, Number(d.totalDefectCost) || 0);
  const totalDefectCost =
    explicitTotal > 0 ? explicitTotal : materialScrapCost + reworkLaborCost + overheadCost;
  const reworkMinutes = Math.max(0, Number(d.reworkMinutes) || 0);
  return {
    materialScrapCost,
    reworkLaborCost,
    overheadCost,
    totalDefectCost,
    reworkMinutes,
  };
}

function defectToEvidence(d: DefectRow): KpiEvidenceItem {
  const station = effectiveDefectStation(d);
  const summary =
    d.evidenceSummary?.trim() ||
    `${d.symptomCode} — ${getStationLabelFa(station)}`;
  return {
    id: d.id,
    refCode: d.dossierNumber,
    summary,
    at: toIso(d.reviewedAt ?? d.createdAt),
  };
}

function handoverToEvidence(h: HandoverRow): KpiEvidenceItem {
  const fromNorm = normalizeStationCode(h.fromStationCode);
  const toNorm = normalizeStationCode(h.toStationCode);
  return {
    id: h.id,
    refCode: `${fromNorm || h.fromStationCode}→${toNorm || h.toStationCode}`,
    summary: `تحویل سالم در ${getStationLabelFa(fromNorm)} (${h.operatorName || 'اپراتور'})`,
    at: toIso(h.createdAt),
  };
}

function sortEvidenceDesc(items: KpiEvidenceItem[]): KpiEvidenceItem[] {
  return [...items]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, MAX_EVIDENCE_ITEMS);
}

/**
 * موتور محاسبهٔ سمت سرور شاخص‌های کیفیت و هزینهٔ دوباره‌کاری/ضایعات کارگاه (فاز ۸).
 *
 * تضمین جداسازی کامل (Master Prompt Principle #8):
 * این سرویس منحصراً از `StationHandoverLog` و `DefectDossier` می‌خواند و هرگز
 * به `EmployeeLeave`، `SalaryAdvance`، `PayrollSlip`، اطلاعات بانکی یا ماندهٔ
 * مالی مشتریان دسترسی ندارد.
 */
@Injectable()
export class QualityKpiService {
  constructor(private readonly prisma: PrismaService) {}

  private assertCanViewQualityKpis(
    actor: QualityKpiActor | null | undefined,
    requestedUserId?: string,
  ): void {
    if (!actor) {
      throw new ForbiddenException('دسترسی به شاخص‌های کیفیت کارگاه مجاز نیست');
    }
    const caps = resolveEffectiveCapabilities(actor);
    const isAdmin = actor.role === Role.ADMIN || actor.role === 'ADMIN';
    const isManager = actor.role === Role.MANAGER || actor.role === 'MANAGER';
    const hasReportsPerm = hasAnyStructuredPermission(actor, [
      STRUCTURED_PERMISSIONS.REPORTS_VIEW,
    ]);

    if (
      isAdmin ||
      isManager ||
      caps.canSuperviseWorkshop ||
      caps.canManageWorkshop ||
      hasReportsPerm
    ) {
      return;
    }

    const actorUserId = getActorUserId(actor);
    if (
      caps.canAccessWorkshop &&
      requestedUserId &&
      actorUserId &&
      requestedUserId === actorUserId
    ) {
      return;
    }

    throw new ForbiddenException('دسترسی به شاخص‌های کیفیت کارگاه مجاز نیست');
  }

  async getWorkshopQualityKpis(
    actor: QualityKpiActor,
    query: WorkshopQualityKpiQuery = {},
  ): Promise<WorkshopQualityKpiResult> {
    const normalizedStation = query.stationCode
      ? normalizeStationCode(query.stationCode)
      : undefined;
    const requestedUserId = query.userId?.trim() || undefined;

    this.assertCanViewQualityKpis(actor, requestedUserId);

    const { fromDate, toDate } = resolveDateRange(query.from, query.to);
    const scope: KpiScope = {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      ...(normalizedStation ? { stationCode: normalizedStation } : {}),
      ...(requestedUserId ? { userId: requestedUserId } : {}),
    };

    const stationAliases = normalizedStation
      ? getStationAliases(normalizedStation)
      : undefined;

    const handoverWhere: Prisma.StationHandoverLogWhereInput = {
      status: 'ACCEPTED',
      createdAt: { gte: fromDate, lte: toDate },
      ...(stationAliases ? { fromStationCode: { in: stationAliases } } : {}),
      ...(requestedUserId ? { operatorUserId: requestedUserId } : {}),
    };

    const defectWhere: Prisma.DefectDossierWhereInput = {
      createdAt: { gte: fromDate, lte: toDate },
    };

    const [rawHandovers, rawDefects] = await Promise.all([
      this.prisma.stationHandoverLog.findMany({
        where: handoverWhere,
        select: {
          id: true,
          productionOrderId: true,
          fromStationCode: true,
          toStationCode: true,
          operatorUserId: true,
          operatorName: true,
          status: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.defectDossier.findMany({
        where: defectWhere,
        select: {
          id: true,
          dossierNumber: true,
          productionOrderId: true,
          discoveryStationCode: true,
          originStationCode: true,
          symptomCode: true,
          rootCause: true,
          severity: true,
          status: true,
          attributionStatus: true,
          responsibleUserId: true,
          hasEvidence: true,
          disposition: true,
          reworkMinutes: true,
          materialScrapCost: true,
          reworkLaborCost: true,
          overheadCost: true,
          totalDefectCost: true,
          costCurrency: true,
          evidenceSummary: true,
          description: true,
          createdAt: true,
          reviewedAt: true,
          resolvedAt: true,
          responsible: {
            select: {
              id: true,
              fullName: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const fromMs = fromDate.getTime();
    const toMs = toDate.getTime();

    const acceptedHandovers: HandoverRow[] = (rawHandovers as HandoverRow[]).filter(
      (h) => {
        if (h.status !== 'ACCEPTED') return false;
        const ts = parseDateValue(h.createdAt).getTime();
        if (!Number.isNaN(ts) && (ts < fromMs || ts > toMs)) return false;
        if (
          normalizedStation &&
          normalizeStationCode(h.fromStationCode) !== normalizedStation
        ) {
          return false;
        }
        if (requestedUserId && h.operatorUserId !== requestedUserId) {
          return false;
        }
        return true;
      },
    );

    const inScopeDefects: DefectRow[] = (rawDefects as DefectRow[]).filter((d) => {
      if (isDismissedDefect(d)) return false;
      const ts = parseDateValue(d.createdAt).getTime();
      if (!Number.isNaN(ts) && (ts < fromMs || ts > toMs)) return false;
      if (normalizedStation && effectiveDefectStation(d) !== normalizedStation) {
        return false;
      }
      return true;
    });

    // در سطح فردی (userId مشخص)، فقط پرونده‌های تأییدشده با مدرک و مسئول مشخص وارد می‌شوند.
    const effectiveScopeDefects = requestedUserId
      ? inScopeDefects.filter(
          (d) =>
            isIndividuallyAttributableDefect(d) &&
            d.responsibleUserId === requestedUserId,
        )
      : inScopeDefects;

    const confirmedScopeDefects = requestedUserId
      ? effectiveScopeDefects
      : effectiveScopeDefects.filter((d) => isWorkshopConfirmedDefect(d));

    const reworkDefects = confirmedScopeDefects.filter(
      (d) => d.disposition === 'REWORK',
    );
    const scrapDefects = confirmedScopeDefects.filter(
      (d) => d.disposition === 'SCRAP_REMAKE' || d.disposition === 'SCRAPPED',
    );

    const confirmedDefectCount = confirmedScopeDefects.length;
    const denominator = Math.max(acceptedHandovers.length, confirmedDefectCount);
    const fpyNumerator =
      denominator > 0 ? Math.max(0, denominator - confirmedDefectCount) : 0;

    const firstPassYield: KpiMetric = {
      key: 'firstPassYield',
      label: 'نرخ تولید سالم در گذر اول (FPY)',
      numerator: fpyNumerator,
      denominator,
      rate: denominator > 0 ? round2((fpyNumerator / denominator) * 100) : null,
      unit: 'PERCENT',
      scope,
      availability: denominator > 0 ? 'OK' : 'NO_DATA',
      evidence: sortEvidenceDesc([
        ...confirmedScopeDefects.slice(0, 10).map(defectToEvidence),
        ...acceptedHandovers.slice(0, 15).map(handoverToEvidence),
      ]),
    };

    const confirmedDefectRate: KpiMetric = {
      key: 'confirmedDefectRate',
      label: 'نرخ خرابی تأییدشده',
      numerator: confirmedDefectCount,
      denominator,
      rate:
        denominator > 0
          ? round2((confirmedDefectCount / denominator) * 100)
          : null,
      unit: 'PERCENT',
      scope,
      availability: denominator > 0 ? 'OK' : 'NO_DATA',
      evidence: sortEvidenceDesc(confirmedScopeDefects.map(defectToEvidence)),
    };

    const reworkRate: KpiMetric = {
      key: 'reworkRate',
      label: 'نرخ دوباره‌کاری',
      numerator: reworkDefects.length,
      denominator,
      rate:
        denominator > 0
          ? round2((reworkDefects.length / denominator) * 100)
          : null,
      unit: 'PERCENT',
      scope,
      availability: denominator > 0 ? 'OK' : 'NO_DATA',
      evidence: sortEvidenceDesc(reworkDefects.map(defectToEvidence)),
    };

    const scrapRate: KpiMetric = {
      key: 'scrapRate',
      label: 'نرخ ضایعات و بازتولید',
      numerator: scrapDefects.length,
      denominator,
      rate:
        denominator > 0
          ? round2((scrapDefects.length / denominator) * 100)
          : null,
      unit: 'PERCENT',
      scope,
      availability: denominator > 0 ? 'OK' : 'NO_DATA',
      evidence: sortEvidenceDesc(scrapDefects.map(defectToEvidence)),
    };

    let sumMaterialScrap = 0;
    let sumReworkLabor = 0;
    let sumOverhead = 0;
    let sumTotalCost = 0;
    let sumReworkMinutes = 0;

    for (const d of effectiveScopeDefects) {
      const parts = computeDossierCostParts(d);
      sumMaterialScrap += parts.materialScrapCost;
      sumReworkLabor += parts.reworkLaborCost;
      sumOverhead += parts.overheadCost;
      sumTotalCost += parts.totalDefectCost;
      sumReworkMinutes += parts.reworkMinutes;
    }

    const costSummary: QualityCostSummary = {
      materialScrapCost: round2(sumMaterialScrap),
      reworkLaborCost: round2(sumReworkLabor),
      overheadCost: round2(sumOverhead),
      totalDefectCost: round2(sumTotalCost),
      reworkMinutes: Math.round(sumReworkMinutes),
      dossierCount: effectiveScopeDefects.length,
      currency: 'RIAL',
    };

    const costDenominator = effectiveScopeDefects.length;
    const confirmedDefectCost = round2(
      confirmedScopeDefects.reduce(
        (acc, d) => acc + computeDossierCostParts(d).totalDefectCost,
        0,
      ),
    );

    const totalDefectCost: KpiMetric = {
      key: 'totalDefectCost',
      label: 'هزینهٔ کل دوباره‌کاری و ضایعات',
      numerator: costSummary.totalDefectCost,
      denominator: costDenominator,
      rate:
        costDenominator > 0
          ? round2(costSummary.totalDefectCost / costDenominator)
          : null,
      unit: 'RIAL',
      scope,
      availability: costDenominator > 0 ? 'OK' : 'NO_DATA',
      evidence: sortEvidenceDesc(
        effectiveScopeDefects
          .filter((d) => computeDossierCostParts(d).totalDefectCost > 0)
          .map(defectToEvidence),
      ),
    };

    // تفکیک بر اساس علت ریشه‌ای (در سطح کارگاه شامل همهٔ خرابی‌های غیرردشده از جمله NO_INDIVIDUAL_FAULT)
    const rootCauseMap = new Map<
      string,
      {
        count: number;
        confirmedCount: number;
        totalDefectCost: number;
        reworkMinutes: number;
      }
    >();
    for (const d of effectiveScopeDefects) {
      const rc = (d.rootCause || 'UNKNOWN').trim().toUpperCase();
      const entry = rootCauseMap.get(rc) ?? {
        count: 0,
        confirmedCount: 0,
        totalDefectCost: 0,
        reworkMinutes: 0,
      };
      const parts = computeDossierCostParts(d);
      entry.count += 1;
      if (isWorkshopConfirmedDefect(d)) entry.confirmedCount += 1;
      entry.totalDefectCost += parts.totalDefectCost;
      entry.reworkMinutes += parts.reworkMinutes;
      rootCauseMap.set(rc, entry);
    }

    const totalRootCauseCount = effectiveScopeDefects.length;
    const byRootCause: RootCauseBreakdownItem[] = Array.from(
      rootCauseMap.entries(),
    )
      .map(([rootCause, data]) => ({
        rootCause,
        label: ROOT_CAUSE_LABELS_FA[rootCause] ?? rootCause,
        count: data.count,
        confirmedCount: data.confirmedCount,
        sharePercent:
          totalRootCauseCount > 0
            ? round2((data.count / totalRootCauseCount) * 100)
            : null,
        totalDefectCost: round2(data.totalDefectCost),
        reworkMinutes: Math.round(data.reworkMinutes),
      }))
      .sort((a, b) => b.count - a.count || b.totalDefectCost - a.totalDefectCost);

    // تفکیک بر اساس ایستگاه
    const stationMap = new Map<
      string,
      {
        acceptedPieces: number;
        totalDefects: number;
        confirmedDefects: number;
        reworkCount: number;
        scrapCount: number;
        totalDefectCost: number;
      }
    >();
    const ensureStation = (code: string) => {
      const norm = normalizeStationCode(code) || 'UNKNOWN';
      let item = stationMap.get(norm);
      if (!item) {
        item = {
          acceptedPieces: 0,
          totalDefects: 0,
          confirmedDefects: 0,
          reworkCount: 0,
          scrapCount: 0,
          totalDefectCost: 0,
        };
        stationMap.set(norm, item);
      }
      return item;
    };

    for (const h of acceptedHandovers) {
      ensureStation(h.fromStationCode).acceptedPieces += 1;
    }
    for (const d of effectiveScopeDefects) {
      const st = ensureStation(effectiveDefectStation(d));
      st.totalDefects += 1;
      const parts = computeDossierCostParts(d);
      st.totalDefectCost += parts.totalDefectCost;
      if (isWorkshopConfirmedDefect(d)) {
        st.confirmedDefects += 1;
        if (d.disposition === 'REWORK') st.reworkCount += 1;
        if (d.disposition === 'SCRAP_REMAKE' || d.disposition === 'SCRAPPED') {
          st.scrapCount += 1;
        }
      }
    }

    const byStation: StationQualityBreakdownItem[] = Array.from(
      stationMap.entries(),
    )
      .map(([stationCode, st]) => {
        const hasDenom = st.acceptedPieces > 0;
        const passPieces = hasDenom
          ? Math.max(0, st.acceptedPieces - st.confirmedDefects)
          : 0;
        return {
          stationCode,
          stationLabel: getStationLabelFa(stationCode),
          acceptedPieces: st.acceptedPieces,
          totalDefects: st.totalDefects,
          confirmedDefects: st.confirmedDefects,
          reworkCount: st.reworkCount,
          scrapCount: st.scrapCount,
          firstPassYieldRate: hasDenom
            ? round2((passPieces / st.acceptedPieces) * 100)
            : null,
          confirmedDefectRate: hasDenom
            ? round2((st.confirmedDefects / st.acceptedPieces) * 100)
            : null,
          availability: hasDenom ? ('OK' as const) : ('NO_DATA' as const),
          totalDefectCost: round2(st.totalDefectCost),
        };
      })
      .sort(
        (a, b) =>
          b.confirmedDefects - a.confirmedDefects ||
          b.acceptedPieces - a.acceptedPieces,
      );

    // کارت امتیاز فردی اپراتورها — اکیداً فقط پرونده‌های تأییدشده با مدرک و مسئول مشخص
    const operatorMap = new Map<
      string,
      {
        fullName: string;
        acceptedPieces: number;
        confirmedResponsibleDefects: number;
        evidence: KpiEvidenceItem[];
      }
    >();

    const ensureOperator = (userId: string, fullName?: string | null) => {
      let op = operatorMap.get(userId);
      if (!op) {
        op = {
          fullName: fullName?.trim() || 'اپراتور کارگاه',
          acceptedPieces: 0,
          confirmedResponsibleDefects: 0,
          evidence: [],
        };
        operatorMap.set(userId, op);
      } else if (
        fullName?.trim() &&
        op.fullName === 'اپراتور کارگاه'
      ) {
        op.fullName = fullName.trim();
      }
      return op;
    };

    for (const h of acceptedHandovers) {
      if (!h.operatorUserId) continue;
      if (requestedUserId && h.operatorUserId !== requestedUserId) continue;
      const op = ensureOperator(h.operatorUserId, h.operatorName);
      op.acceptedPieces += 1;
    }

    for (const d of inScopeDefects) {
      if (!isIndividuallyAttributableDefect(d)) continue;
      const respUserId = d.responsibleUserId!;
      if (requestedUserId && respUserId !== requestedUserId) continue;
      const op = ensureOperator(respUserId, d.responsible?.fullName ?? null);
      op.confirmedResponsibleDefects += 1;
      op.evidence.push(defectToEvidence(d));
    }

    const operatorScorecards: OperatorQualityScorecard[] = Array.from(
      operatorMap.entries(),
    )
      .map(([userId, op]) => {
        const opDenom = Math.max(
          op.acceptedPieces,
          op.confirmedResponsibleDefects,
        );
        const hasDenom = opDenom > 0;
        const qualityScorePercent = hasDenom
          ? round2(
              Math.max(
                0,
                ((opDenom - op.confirmedResponsibleDefects) / opDenom) * 100,
              ),
            )
          : null;
        return {
          userId,
          fullName: op.fullName,
          acceptedPieces: op.acceptedPieces,
          confirmedResponsibleDefects: op.confirmedResponsibleDefects,
          qualityScorePercent,
          availability: hasDenom ? ('OK' as const) : ('NO_DATA' as const),
          evidence: sortEvidenceDesc(op.evidence),
        };
      })
      .sort(
        (a, b) =>
          b.acceptedPieces - a.acceptedPieces ||
          a.confirmedResponsibleDefects - b.confirmedResponsibleDefects,
      );

    return {
      scope,
      metrics: {
        firstPassYield,
        confirmedDefectRate,
        reworkRate,
        scrapRate,
        totalDefectCost,
      },
      byRootCause,
      byStation,
      operatorScorecards,
      costSummary,
      confirmedDefectCost,
    };
  }

  async getOrderDefectCostBreakdown(
    actor: QualityKpiActor,
    productionOrderId: string,
  ): Promise<OrderDefectCostBreakdown> {
    this.assertCanViewQualityKpis(actor);
    const orderId = productionOrderId?.trim();
    if (!orderId) {
      throw new BadRequestException('شناسه سفارش تولید الزامی است');
    }

    const rawDossiers = (await this.prisma.defectDossier.findMany({
      where: { productionOrderId: orderId },
      select: {
        id: true,
        dossierNumber: true,
        productionOrderId: true,
        discoveryStationCode: true,
        originStationCode: true,
        symptomCode: true,
        rootCause: true,
        severity: true,
        status: true,
        attributionStatus: true,
        responsibleUserId: true,
        hasEvidence: true,
        disposition: true,
        reworkMinutes: true,
        materialScrapCost: true,
        reworkLaborCost: true,
        overheadCost: true,
        totalDefectCost: true,
        costCurrency: true,
        evidenceSummary: true,
        description: true,
        createdAt: true,
        reviewedAt: true,
        resolvedAt: true,
        responsible: {
          select: {
            id: true,
            fullName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    })) as DefectRow[];

    const activeDossiers = rawDossiers.filter((d) => !isDismissedDefect(d));

    let materialScrapCost = 0;
    let reworkLaborCost = 0;
    let overheadCost = 0;
    let totalDefectCost = 0;
    let reworkMinutes = 0;

    const dossiers: OrderDefectCostDossierItem[] = activeDossiers.map((d) => {
      const parts = computeDossierCostParts(d);
      materialScrapCost += parts.materialScrapCost;
      reworkLaborCost += parts.reworkLaborCost;
      overheadCost += parts.overheadCost;
      totalDefectCost += parts.totalDefectCost;
      reworkMinutes += parts.reworkMinutes;

      return {
        id: d.id,
        dossierNumber: d.dossierNumber,
        status: d.status,
        attributionStatus: d.attributionStatus,
        rootCause: d.rootCause,
        symptomCode: d.symptomCode,
        disposition: d.disposition ?? null,
        discoveryStationCode: normalizeStationCode(d.discoveryStationCode),
        originStationCode: d.originStationCode
          ? normalizeStationCode(d.originStationCode)
          : null,
        hasEvidence: d.hasEvidence === true,
        responsibleUserId: isIndividuallyAttributableDefect(d)
          ? d.responsibleUserId
          : null,
        responsibleFullName: isIndividuallyAttributableDefect(d)
          ? (d.responsible?.fullName ?? null)
          : null,
        reworkMinutes: parts.reworkMinutes,
        materialScrapCost: round2(parts.materialScrapCost),
        reworkLaborCost: round2(parts.reworkLaborCost),
        overheadCost: round2(parts.overheadCost),
        totalDefectCost: round2(parts.totalDefectCost),
        createdAt: toIso(d.createdAt),
      };
    });

    return {
      productionOrderId: orderId,
      separateFromBomBaseline: true,
      currency: 'RIAL',
      materialScrapCost: round2(materialScrapCost),
      reworkLaborCost: round2(reworkLaborCost),
      overheadCost: round2(overheadCost),
      totalDefectCost: round2(totalDefectCost),
      reworkMinutes: Math.round(reworkMinutes),
      dossierCount: activeDossiers.length,
      dossiers,
    };
  }
}
