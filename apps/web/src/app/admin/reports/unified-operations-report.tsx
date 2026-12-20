"use client";

import * as React from "react";
import {
  Activity,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coins,
  FileSearch,
  Lock,
  ShieldCheck,
  Users,
  Wrench,
} from "lucide-react";

import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { faDate, faDateTime, toFa } from "@/lib/format";

export type KpiUnitDto = "PERCENT" | "COUNT" | "RIAL" | "MINUTES";
export type KpiAvailabilityDto = "OK" | "NO_DATA";

export interface KpiScopeDto {
  from: string;
  to: string;
  stationCode?: string;
  userId?: string;
}

export interface KpiEvidenceDto {
  id: string;
  refCode: string;
  summary: string;
  at: string;
}

export interface KpiMetricDto {
  key: string;
  label: string;
  numerator: number;
  denominator: number;
  rate: number | null;
  unit: KpiUnitDto;
  scope: KpiScopeDto;
  availability: KpiAvailabilityDto;
  evidence: KpiEvidenceDto[];
}

export interface RootCauseBreakdownDto {
  rootCause: string;
  label: string;
  count: number;
  confirmedCount: number;
  sharePercent: number | null;
  totalDefectCost: number;
  reworkMinutes: number;
}

export interface StationQualityBreakdownDto {
  stationCode: string;
  stationLabel: string;
  acceptedPieces: number;
  totalDefects: number;
  confirmedDefects: number;
  reworkCount: number;
  scrapCount: number;
  firstPassYieldRate: number | null;
  confirmedDefectRate: number | null;
  availability: KpiAvailabilityDto;
  totalDefectCost: number;
}

export interface OperatorScorecardDto {
  userId: string;
  fullName: string;
  acceptedPieces: number;
  confirmedResponsibleDefects: number;
  qualityScorePercent: number | null;
  availability?: KpiAvailabilityDto;
  evidence: KpiEvidenceDto[];
}

export interface QualityCostSummaryDto {
  materialScrapCost: number;
  reworkLaborCost: number;
  overheadCost: number;
  totalDefectCost: number;
  reworkMinutes?: number;
  dossierCount?: number;
  currency: "RIAL";
}

export interface WorkshopQualityReportDto {
  scope: KpiScopeDto;
  metrics: {
    firstPassYield: KpiMetricDto;
    confirmedDefectRate: KpiMetricDto;
    reworkRate: KpiMetricDto;
    scrapRate: KpiMetricDto;
    totalDefectCost: KpiMetricDto;
  };
  byRootCause: RootCauseBreakdownDto[];
  byStation: StationQualityBreakdownDto[];
  operatorScorecards: OperatorScorecardDto[];
  costSummary: QualityCostSummaryDto;
}

export interface KartablSlaReportDto {
  availability: KpiAvailabilityDto;
  totalSubmitted: number;
  approvedCount: number;
  rejectedCount: number;
  pendingCount: number;
  averageResolutionHours: number | null;
  breachedSlaStepsCount: number;
  totalTrackedSlaSteps?: number;
  slaComplianceRatePercent?: number | null;
}

export interface BulletinComplianceReportDto {
  availability: KpiAvailabilityDto;
  publishedBulletinsCount: number;
  ackRequiredBulletinsCount?: number;
  totalActiveRecipients: number;
  readRecipientsCount?: number;
  ackRequiredRecipientsCount?: number;
  acknowledgedRecipientsCount?: number;
  readRatePercent: number | null;
  ackRatePercent: number | null;
}

export interface DepartmentLeaveAvailabilityDto {
  departmentId: string;
  departmentName: string;
  approvedLeavesCount: number;
  totalDays: number;
  totalHours: number;
}

export type WorkforceAvailabilityReportDto =
  | { availability: "UNAUTHORIZED" }
  | {
      availability: KpiAvailabilityDto;
      totalApprovedLeavesCount: number;
      totalLeaveDays: number;
      totalLeaveHours: number;
      byDepartment: DepartmentLeaveAvailabilityDto[];
    };

export interface UnifiedOperationalReportData {
  generatedAt?: string;
  range: { from: string; to: string };
  quality: WorkshopQualityReportDto;
  kartablSla: KartablSlaReportDto;
  bulletinCompliance: BulletinComplianceReportDto;
  workforceAvailability: WorkforceAvailabilityReportDto;
}

export interface UnifiedOperationsReportProps {
  report?: UnifiedOperationalReportData | null;
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRetry?: () => void;
}

function formatGroupedFa(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return toFa(n.toLocaleString("en-US")).replace(/,/g, "٬");
}

function formatRialExplicit(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "بدون داده";
  return `${formatGroupedFa(Math.round(n))} ریال`;
}

function formatPercentExplicit(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "بدون داده کافی";
  return `${formatGroupedFa(n)} درصد`;
}

function formatHoursExplicit(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "بدون داده کافی";
  return `${formatGroupedFa(n)} ساعت`;
}

function formatScopeLabel(scope: KpiScopeDto): string {
  const rangeText = `${faDate(scope.from)} تا ${faDate(scope.to)}`;
  const extras: string[] = [];
  if (scope.stationCode) extras.push(`ایستگاه ${scope.stationCode}`);
  if (scope.userId) extras.push(`کاربر ${scope.userId}`);
  return extras.length > 0 ? `${rangeText} · ${extras.join(" · ")}` : rangeText;
}

function QualityKpiCard({ metric }: { metric: KpiMetricDto }) {
  const [expanded, setExpanded] = React.useState(false);
  const isNoData = metric.availability === "NO_DATA" || metric.rate === null;

  const primaryValue = (() => {
    if (isNoData) return "بدون داده کافی";
    switch (metric.unit) {
      case "PERCENT":
        return formatPercentExplicit(metric.rate);
      case "RIAL":
        return formatRialExplicit(metric.numerator);
      case "MINUTES":
        return `${formatGroupedFa(metric.numerator)} دقیقه`;
      case "COUNT":
      default:
        return `${formatGroupedFa(metric.numerator)} مورد`;
    }
  })();

  const ratioDisplay =
    metric.unit === "RIAL"
      ? metric.denominator === 0
        ? "بدون پرونده خرابی"
        : `${formatRialExplicit(metric.numerator)} / ${formatGroupedFa(metric.denominator)} پرونده`
      : `${formatGroupedFa(metric.numerator)} / ${formatGroupedFa(metric.denominator)}`;

  const toneBadgeVariant = (() => {
    if (isNoData) return "secondary" as const;
    if (metric.key === "firstPassYield") {
      return (metric.rate ?? 0) >= 95
        ? ("success" as const)
        : (metric.rate ?? 0) >= 85
          ? ("warning" as const)
          : ("destructive" as const);
    }
    if (metric.unit === "PERCENT") {
      return (metric.rate ?? 0) === 0
        ? ("success" as const)
        : (metric.rate ?? 0) <= 5
          ? ("warning" as const)
          : ("destructive" as const);
    }
    return "default" as const;
  })();

  const visibleEvidence = expanded
    ? metric.evidence
    : metric.evidence.slice(0, 2);

  return (
    <Card data-testid={`kpi-card-${metric.key}`} className="gap-3 py-4">
      <CardHeader className="px-4 pb-0">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-[13.5px] font-semibold leading-6">
            {metric.label}
          </CardTitle>
          <Badge variant={toneBadgeVariant}>
            {isNoData ? "بدون داده کافی" : "محاسبهٔ زنده"}
          </Badge>
        </div>
        <CardDescription className="text-[11.5px]">
          دامنه: {formatScopeLabel(metric.scope)}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-3 px-4">
        <div className="space-y-1">
          <p
            className={`text-xl font-bold tabular-nums ${
              isNoData ? "text-muted-foreground" : "text-foreground"
            }`}
          >
            {primaryValue}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
            <span className="tabular-nums">
              صورت / مخرج: <strong className="text-foreground">{ratioDisplay}</strong>
            </span>
            {!isNoData && metric.unit === "RIAL" && metric.rate !== null && (
              <span className="tabular-nums">
                میانگین هر پرونده: {formatRialExplicit(metric.rate)}
              </span>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[var(--separator)] bg-muted/35 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted-foreground">
              <FileSearch className="size-3.5" />
              شواهد قابل بازبینی ({formatGroupedFa(metric.evidence.length)} مورد)
            </span>
            {metric.evidence.length > 2 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px]"
                onClick={() => setExpanded((prev) => !prev)}
              >
                {expanded ? (
                  <>
                    بستن
                    <ChevronUp className="ms-1 size-3" />
                  </>
                ) : (
                  <>
                    همه ({formatGroupedFa(metric.evidence.length)})
                    <ChevronDown className="ms-1 size-3" />
                  </>
                )}
              </Button>
            )}
          </div>

          {metric.evidence.length === 0 ? (
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              شاهدی در این بازه ثبت نشده است.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5 text-[11.5px]">
              {visibleEvidence.map((ev) => (
                <li
                  key={`${metric.key}-${ev.id}`}
                  className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg bg-background/80 px-2 py-1"
                >
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      {ev.refCode}
                    </span>
                    <span className="mx-1.5 text-muted-foreground">·</span>
                    <span className="text-foreground">{ev.summary}</span>
                  </div>
                  <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
                    {faDateTime(ev.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function UnifiedOperationsReport({
  report,
  isLoading = false,
  isError = false,
  errorMessage,
  onRetry,
}: UnifiedOperationsReportProps) {
  if (isLoading) {
    return (
      <div dir="rtl">
        <LoadingState label="در حال محاسبهٔ گزارش جامع عملیاتی و کیفیت..." />
      </div>
    );
  }

  if (isError) {
    return (
      <div dir="rtl">
        <ErrorState
          message={errorMessage || "خطا در دریافت گزارش جامع عملیاتی"}
          onRetry={onRetry}
        />
      </div>
    );
  }

  if (!report) {
    return (
      <div dir="rtl">
        <EmptyState
          title="گزارش یکپارچه‌ای برای نمایش وجود ندارد"
          description="بازهٔ زمانی مورد نظر را انتخاب کنید تا شاخص‌های کیفیت کارگاه، SLA کارتابل و ابلاغ‌ها محاسبه شوند."
        />
      </div>
    );
  }

  const qualityMetrics: KpiMetricDto[] = [
    report.quality.metrics.firstPassYield,
    report.quality.metrics.confirmedDefectRate,
    report.quality.metrics.reworkRate,
    report.quality.metrics.scrapRate,
    report.quality.metrics.totalDefectCost,
  ];

  const { costSummary, byRootCause, operatorScorecards } = report.quality;
  const { kartablSla, bulletinCompliance, workforceAvailability } = report;

  return (
    <div dir="rtl" className="space-y-6">
      {/* نوار شفافیت دامنه و استقلال محاسبات */}
      <Card className="py-4">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-[var(--apple-blue-tint)] text-primary">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-bold">
                گزارش یکپارچهٔ عملیات، کیفیت کارگاه، کارتابل و ابلاغ‌ها
              </h2>
              <p className="text-[12px] text-muted-foreground">
                بازهٔ گزارش: {faDate(report.range.from)} تا {faDate(report.range.to)}
                {report.generatedAt
                  ? ` · به‌روزرسانی: ${faDateTime(report.generatedAt)}`
                  : ""}
              </p>
            </div>
          </div>
          <Badge variant="outline" className="text-[11px]">
            محاسبهٔ زنده سمت سرور · تفکیک کامل کیفیت از حقوق و مرخصی
          </Badge>
        </CardContent>
      </Card>

      {/* ۱. کارت‌های شاخص شفاف کیفیت کارگاه */}
      <section aria-label="شاخص‌های کیفیت کارگاه" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-[14.5px] font-bold">
            <Activity className="size-4 text-primary" />
            شاخص‌های شفاف کیفیت کارگاه
          </h3>
          <span className="text-[12px] text-muted-foreground">
            مبنا: لاگ تحویل سالم ایستگاه‌ها و پرونده‌های خرابی مستند
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {qualityMetrics.map((metric) => (
            <QualityKpiCard key={metric.key} metric={metric} />
          ))}
        </div>
      </section>

      {/* ۲. تفکیک هزینهٔ دوباره‌کاری و ضایعات (ریال) */}
      <section aria-label="تفکیک هزینه دوباره‌کاری و ضایعات" className="space-y-3">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="flex items-center gap-2">
                <Coins className="size-4 text-amber-600" />
                تفکیک هزینهٔ دوباره‌کاری و ضایعات (ریال)
              </CardTitle>
              <Badge variant="secondary">مجزا از بهای تمام‌شدهٔ پایهٔ BOM</Badge>
            </div>
            <CardDescription>
              تمامی مبالغ به ریال و مستقل از فیش حقوقی، مساعده و ماندهٔ مشتری گزارش می‌شوند.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-[var(--separator)] bg-muted/25 p-3">
                <p className="text-[12px] text-muted-foreground">ضایعات متریال</p>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {formatRialExplicit(costSummary.materialScrapCost)}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--separator)] bg-muted/25 p-3">
                <p className="text-[12px] text-muted-foreground">دستمزد دوباره‌کاری</p>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {formatRialExplicit(costSummary.reworkLaborCost)}
                </p>
              </div>
              <div className="rounded-xl border border-[var(--separator)] bg-muted/25 p-3">
                <p className="text-[12px] text-muted-foreground">سربار کارگاه</p>
                <p className="mt-1 text-base font-bold tabular-nums">
                  {formatRialExplicit(costSummary.overheadCost)}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-[var(--apple-orange-tint)] p-3">
                <p className="text-[12px] font-medium text-amber-800 dark:text-amber-300">
                  جمع کل هزینهٔ کیفیت
                </p>
                <p className="mt-1 text-base font-bold tabular-nums text-foreground">
                  {formatRialExplicit(costSummary.totalDefectCost)}
                </p>
                {costSummary.reworkMinutes !== undefined && (
                  <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                    زمان دوباره‌کاری: {formatGroupedFa(costSummary.reworkMinutes)} دقیقه
                  </p>
                )}
              </div>
            </div>

            {byRootCause.length > 0 && (
              <div className="space-y-2">
                <p className="text-[12.5px] font-semibold text-muted-foreground">
                  تفکیک بر اساس علت ریشه‌ای
                </p>
                <div className="flex flex-wrap gap-2">
                  {byRootCause.map((item) => (
                    <div
                      key={item.rootCause}
                      className="flex items-center gap-2 rounded-xl border border-[var(--separator)] bg-background px-3 py-1.5 text-[12px]"
                    >
                      <span className="font-medium">{item.label}</span>
                      <Badge variant="secondary" className="tabular-nums">
                        {formatGroupedFa(item.count)} مورد
                      </Badge>
                      {item.sharePercent !== null && (
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          ({formatPercentExplicit(item.sharePercent)})
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {operatorScorecards.length > 0 && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground">
                  <Wrench className="size-3.5" />
                  شاخص فردی اپراتورها (فقط پرونده‌های تأییدشده با مدرک مستند)
                </p>
                <div className="overflow-x-auto rounded-xl border border-[var(--separator)]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>اپراتور</TableHead>
                        <TableHead>قطعات تحویل سالم (مخرج)</TableHead>
                        <TableHead>خرابی منتسب مستند (صورت)</TableHead>
                        <TableHead>امتیاز کیفیت</TableHead>
                        <TableHead>شواهد</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {operatorScorecards.map((op) => (
                        <TableRow key={op.userId}>
                          <TableCell className="font-medium">{op.fullName}</TableCell>
                          <TableCell className="tabular-nums">
                            {formatGroupedFa(op.acceptedPieces)} قطعه
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatGroupedFa(op.confirmedResponsibleDefects)} مورد
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {op.qualityScorePercent === null ? (
                              <Badge variant="secondary">بدون داده کافی</Badge>
                            ) : (
                              <span className="font-semibold">
                                {formatPercentExplicit(op.qualityScorePercent)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="tabular-nums text-muted-foreground">
                            {formatGroupedFa(op.evidence.length)} سند
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* ۳ و ۴. شاخص SLA کارتابل + نرخ تأیید ابلاغ‌ها */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card data-testid="section-kartabl-sla">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="size-4 text-primary" />
              شاخص SLA کارتابل اداری
            </CardTitle>
            <CardDescription>
              آمار فراداده‌ای گردش درخواست‌ها بدون افشای متن یا عناوین محرمانه
            </CardDescription>
          </CardHeader>
          <CardContent>
            {kartablSla.availability === "NO_DATA" ? (
              <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-6 text-center">
                <Badge variant="secondary">بدون داده کافی</Badge>
                <p className="mt-2 text-[12.5px] text-muted-foreground">
                  در این بازه درخواست اداری یا مرحلهٔ SLA ثبت نشده است.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">کل درخواست‌های ثبت‌شده</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatGroupedFa(kartablSla.totalSubmitted)} مورد
                  </p>
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                    تأیید: {formatGroupedFa(kartablSla.approvedCount)} · رد:{" "}
                    {formatGroupedFa(kartablSla.rejectedCount)} · در جریان:{" "}
                    {formatGroupedFa(kartablSla.pendingCount)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">میانگین زمان رسیدگی</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatHoursExplicit(kartablSla.averageResolutionHours)}
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">مراحل خارج از SLA</p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-destructive">
                    {formatGroupedFa(kartablSla.breachedSlaStepsCount)} مورد
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">نرخ رعایت SLA</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatPercentExplicit(kartablSla.slaComplianceRatePercent)}
                  </p>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-testid="section-bulletin-compliance">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BellRing className="size-4 text-primary" />
              نرخ مطالعه و تأیید ابلاغ‌ها
            </CardTitle>
            <CardDescription>
              پایش دریافت و تأیید نسخهٔ جاری ابلاغ‌های منتشرشده در سازمان
            </CardDescription>
          </CardHeader>
          <CardContent>
            {bulletinCompliance.availability === "NO_DATA" ? (
              <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-6 text-center">
                <Badge variant="secondary">بدون داده کافی</Badge>
                <p className="mt-2 text-[12.5px] text-muted-foreground">
                  در این بازه ابلاغ منتشرشده‌ای با مخاطب فعال وجود ندارد.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--separator)] p-3">
                    <p className="text-[12px] text-muted-foreground">ابلاغ‌های منتشرشده</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatGroupedFa(bulletinCompliance.publishedBulletinsCount)} مورد
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--separator)] p-3">
                    <p className="text-[12px] text-muted-foreground">مخاطبان فعال</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatGroupedFa(bulletinCompliance.totalActiveRecipients)} نفر
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[var(--separator)] p-3">
                    <p className="text-[12px] text-muted-foreground">نرخ مطالعهٔ ابلاغ‌ها</p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatPercentExplicit(bulletinCompliance.readRatePercent)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[var(--separator)] p-3">
                    <p className="flex items-center gap-1 text-[12px] text-muted-foreground">
                      <CheckCircle2 className="size-3.5 text-emerald-600" />
                      نرخ تأیید ابلاغ‌ها
                    </p>
                    <p className="mt-1 text-lg font-bold tabular-nums">
                      {formatPercentExplicit(bulletinCompliance.ackRatePercent)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ۵. دسترسی‌پذیری نیروی انسانی (با تفکیک صریح UNAUTHORIZED و NO_DATA) */}
      <Card data-testid="section-workforce-availability">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="size-4 text-primary" />
            دسترسی‌پذیری نیروی انسانی به تفکیک واحد سازمانی
          </CardTitle>
          <CardDescription>
            مجموع روز و ساعت مرخصی‌های تأییدشده بدون افشای مدارک پزشکی، علت یا اطلاعات حقوقی
          </CardDescription>
        </CardHeader>
        <CardContent>
          {workforceAvailability.availability === "UNAUTHORIZED" ? (
            <div
              role="status"
              className="flex flex-col items-center justify-center gap-2 rounded-xl border border-amber-500/25 bg-[var(--apple-orange-tint)] px-6 py-8 text-center"
            >
              <div className="rounded-full bg-amber-500/15 p-3 text-amber-700 dark:text-amber-300">
                <Lock className="size-5" />
              </div>
              <Badge variant="warning">دسترسی مجاز نیست</Badge>
              <p className="max-w-md text-[13px] text-muted-foreground">
                مشاهدهٔ آمار مرخصی و دسترسی‌پذیری پرسنل نیازمند مجوز کارگزینی (hr:view) است.
              </p>
            </div>
          ) : workforceAvailability.availability === "NO_DATA" ? (
            <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-6 text-center">
              <Badge variant="secondary">بدون داده کافی</Badge>
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                در این بازه مرخصی تأییدشده‌ای برای واحدهای سازمانی ثبت نشده است.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">تعداد مرخصی تأییدشده</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatGroupedFa(workforceAvailability.totalApprovedLeavesCount)} مورد
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">جمع روز مرخصی</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatGroupedFa(workforceAvailability.totalLeaveDays)} روز
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--separator)] p-3">
                  <p className="text-[12px] text-muted-foreground">جمع ساعت مرخصی ساعتی</p>
                  <p className="mt-1 text-lg font-bold tabular-nums">
                    {formatGroupedFa(workforceAvailability.totalLeaveHours)} ساعت
                  </p>
                </div>
              </div>

              {workforceAvailability.byDepartment.length > 0 && (
                <div className="overflow-x-auto rounded-xl border border-[var(--separator)]">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>واحد سازمانی</TableHead>
                        <TableHead>تعداد مرخصی</TableHead>
                        <TableHead>مجموع روز</TableHead>
                        <TableHead>مجموع ساعت</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {workforceAvailability.byDepartment.map((dept) => (
                        <TableRow key={dept.departmentId}>
                          <TableCell className="font-medium">
                            {dept.departmentName}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatGroupedFa(dept.approvedLeavesCount)} مورد
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatGroupedFa(dept.totalDays)} روز
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatGroupedFa(dept.totalHours)} ساعت
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default UnifiedOperationsReport;
