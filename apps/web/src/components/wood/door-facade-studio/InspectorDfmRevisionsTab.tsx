"use client";

import * as React from "react";
import {
  CALIBRATION_KEYS,
  type CalibrationKey,
  type DfmIssue,
  type VerificationStatus,
} from "@warehouse-os/wood-engine";
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { CAD_THEME } from "./cad-theme";
import { filterActionableDfmIssues, formatDfmIssueFa } from "./dfm-messages-fa";
import { type QuickFixPreviewResult, useStudioStore } from "./studio-store";

function isNonPersistedOrderId(orderId?: string): boolean {
  if (!orderId) return true;
  const trimmed = orderId.trim();
  if (!trimmed) return true;
  return /^(draft-order|STUDIO-PREVIEW|preview-)/i.test(trimmed);
}

export interface InspectorDfmRevisionsTabProps {
  orderId?: string;
}

export interface OrderRevisionItem {
  id: string;
  revisionNumber: number;
  status?: string;
  reason?: string | null;
  actorId?: string | null;
  createdAt?: string;
}

export interface OrderRevisionsResponse {
  orderId: string;
  orderCode?: string;
  currentRevisionNumber: number;
  activeRevisionId?: string | null;
  revisions: OrderRevisionItem[];
}

const VERIFICATION_META: Record<
  VerificationStatus,
  { labelFa: string; variant: "secondary" | "default" | "success" }
> = {
  DEFAULT: { labelFa: "پیش‌فرض (تاییدنشده)", variant: "secondary" },
  WORKSHOP_VERIFIED: { labelFa: "تایید کارگاه", variant: "default" },
  MATERIAL_VERIFIED: { labelFa: "تایید متریال", variant: "success" },
};

const CALIBRATION_KEY_LABELS: Record<CalibrationKey, string> = {
  cncBedLimits: "محدودیت میز CNC",
  sheetLimits: "محدودیت ابعاد ورق",
  materialLimits: "محدودیت شعاع و متریال",
  slotClearanceMm: "لقی شیار مونتاژ",
  kerfRemainingSkinMm: "پوسته باقیمانده کرف",
  adhesiveMm: "ضخامت چسب",
  veneerMm: "ضخامت روکش",
  minRadiusMm: "حداقل شعاع خمش",
  thicknessToleranceMm: "تلرانس ضخامت ورق",
  standardStudWidthMm: "عرض قید استاندارد",
  minEdgeBearingMm: "حداقل تکیه‌گاه لبه",
};

export function InspectorDfmRevisionsTab({ orderId }: InspectorDfmRevisionsTabProps) {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const setActiveRow = useStudioStore((s) => s.setActiveRow);
  const focusPartForEditing = useStudioStore((s) => s.focusPartForEditing);
  const previewQuickFix = useStudioStore((s) => s.previewQuickFix);
  const applyQuickFix = useStudioStore((s) => s.applyQuickFix);

  const activeRow = React.useMemo(
    () =>
      compiledPlan.rows.find((r) => r.studioRowId === activeRowId) ?? compiledPlan.rows[0],
    [compiledPlan.rows, activeRowId],
  );

  const rowActionableCount = React.useMemo(
    () => filterActionableDfmIssues(activeRow?.dfmIssues ?? [], draft.rows.length).length,
    [activeRow?.dfmIssues, draft.rows.length],
  );
  const allActionableCount = React.useMemo(
    () => filterActionableDfmIssues(compiledPlan.dfm.issues, draft.rows.length).length,
    [compiledPlan.dfm.issues, draft.rows.length],
  );

  const userPickedScopeRef = React.useRef(false);
  const [scopeFilter, setScopeFilter] = React.useState<"ROW" | "ALL">(() =>
    rowActionableCount === 0 && allActionableCount > 0 ? "ALL" : "ROW",
  );
  const [activePreview, setActivePreview] = React.useState<{
    issueKey: string;
    issue: DfmIssue;
    result: QuickFixPreviewResult;
  } | null>(null);

  React.useEffect(() => {
    if (!userPickedScopeRef.current && scopeFilter === "ROW" && rowActionableCount === 0 && allActionableCount > 0) {
      setScopeFilter("ALL");
    }
  }, [scopeFilter, rowActionableCount, allActionableCount]);

  const findRowIdForIssue = React.useCallback(
    (issue: DfmIssue): { rowId: string; tab: "face_canvas" | "column_curve" } | null => {
      const partId = issue.anchor?.partId;
      if (!partId) return null;
      const compiledMatch = compiledPlan.rows.find(
        (r) =>
          r.studioRowId === partId ||
          r.bomItems.some((b) => b.partId === partId || b.partKey === partId),
      );
      if (!compiledMatch) return null;
      const rawRow = draft.rows.find((r) => r.studioRowId === compiledMatch.studioRowId);
      return {
        rowId: compiledMatch.studioRowId,
        tab: rawRow?.kind === "FLAT_PANEL" ? "face_canvas" : "column_curve",
      };
    },
    [compiledPlan.rows, draft.rows],
  );

  const [revisionsData, setRevisionsData] = React.useState<OrderRevisionsResponse | null>(null);
  const [revisionsLoading, setRevisionsLoading] = React.useState(false);
  const [revisionsError, setRevisionsError] = React.useState<string | null>(null);

  const issues = React.useMemo(() => {
    const raw =
      scopeFilter === "ROW" && activeRow ? activeRow.dfmIssues : compiledPlan.dfm.issues;
    return filterActionableDfmIssues(raw, draft.rows.length);
  }, [scopeFilter, activeRow, compiledPlan.dfm.issues, draft.rows.length]);

  const blockedIssues = React.useMemo(
    () => issues.filter((i) => i.severity === "BLOCKED"),
    [issues],
  );
  const warningIssues = React.useMemo(
    () => issues.filter((i) => i.severity === "WARNING"),
    [issues],
  );

  const calibrationEntries = React.useMemo(() => {
    const stdMap = draft.workshopStandards?.calibration?.standards ?? {};
    return CALIBRATION_KEYS.map((key) => ({
      key,
      labelFa: CALIBRATION_KEY_LABELS[key],
      status: (stdMap[key]?.status ?? "DEFAULT") as VerificationStatus,
    }));
  }, [draft.workshopStandards]);

  const verifiedCount = React.useMemo(
    () => calibrationEntries.filter((e) => e.status !== "DEFAULT").length,
    [calibrationEntries],
  );

  const fetchRevisions = React.useCallback(async () => {
    if (isNonPersistedOrderId(orderId)) return;
    setRevisionsLoading(true);
    setRevisionsError(null);
    try {
      const res = await apiFetch<OrderRevisionsResponse>(
        `/wood-industry/orders/${encodeURIComponent(orderId!)}/revisions`,
      );
      setRevisionsData(res);
    } catch (err) {
      setRevisionsError(err instanceof Error ? err.message : "خطا در دریافت تاریخچه نسخه‌ها");
    } finally {
      setRevisionsLoading(false);
    }
  }, [orderId]);

  React.useEffect(() => {
    if (!isNonPersistedOrderId(orderId)) {
      void fetchRevisions();
    } else {
      setRevisionsData(null);
      setRevisionsError(null);
    }
  }, [orderId, fetchRevisions]);

  const handlePreviewFix = (issueKey: string, issue: DfmIssue) => {
    const result = previewQuickFix(issue);
    setActivePreview({ issueKey, issue, result });
  };

  const handleApplyFix = (issue: DfmIssue) => {
    applyQuickFix(issue);
    setActivePreview(null);
  };

  return (
    <div className="flex flex-col gap-2.5" dir="rtl">
      {/* DFM Scope Filter & Summary */}
      <div className={cn("space-y-2 rounded-lg border p-2.5", CAD_THEME.cardBg)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f3f4f6]">
            {blockedIssues.length > 0 ? (
              <AlertOctagon className="size-4 text-rose-400" />
            ) : warningIssues.length > 0 ? (
              <AlertTriangle className="size-4 text-amber-400" />
            ) : (
              <CheckCircle2 className="size-4 text-emerald-400" />
            )}
            <span>اعتبارسنجی ساخت (DFM)</span>
          </div>

          <div className="inline-flex rounded bg-[#1c1e22] p-0.5 text-[11px]">
            <button
              type="button"
              data-testid="dfm-scope-row-btn"
              onClick={() => {
                userPickedScopeRef.current = true;
                setScopeFilter("ROW");
              }}
              className={cn(
                "rounded px-2 py-0.5 font-medium",
                scopeFilter === "ROW" ? "bg-[#38bdf8] text-[#111317]" : "text-[#c4c9d4] hover:text-white",
              )}
            >
              ردیف فعال ({rowActionableCount})
            </button>
            <button
              type="button"
              data-testid="dfm-scope-all-btn"
              onClick={() => {
                userPickedScopeRef.current = true;
                setScopeFilter("ALL");
              }}
              className={cn(
                "rounded px-2 py-0.5 font-medium",
                scopeFilter === "ALL" ? "bg-[#38bdf8] text-[#111317]" : "text-[#c4c9d4] hover:text-white",
              )}
            >
              کل سفارش ({allActionableCount})
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <Badge variant={blockedIssues.length > 0 ? "destructive" : "secondary"} className="text-[10px]">
            مسدودکننده: {blockedIssues.length}
          </Badge>
          <Badge variant={warningIssues.length > 0 ? "warning" : "secondary"} className="text-[10px]">
            هشدار: {warningIssues.length}
          </Badge>
          {blockedIssues.length === 0 && warningIssues.length === 0 && (
            <span className="text-emerald-400">
              طراحی سالم و آماده تولید است.
            </span>
          )}
        </div>
      </div>

      {/* Grouped BLOCKED Issues */}
      {blockedIssues.length > 0 && (
        <div className="space-y-2" data-testid="dfm-blocked-group">
          <div className="text-[11.5px] font-semibold text-destructive">
            خطاهای مسدودکننده ({blockedIssues.length})
          </div>
          {blockedIssues.map((iss, idx) => {
            const key = `blocked-${iss.code}-${idx}`;
            const target = findRowIdForIssue(iss);
            return (
              <DfmIssueCard
                key={key}
                issueKey={key}
                issue={iss}
                preview={activePreview?.issueKey === key ? activePreview.result : null}
                onPreview={() => handlePreviewFix(key, iss)}
                onApply={() => handleApplyFix(iss)}
                onClosePreview={() => setActivePreview(null)}
                onJumpToRow={
                  target
                    ? () => {
                        setActiveRow(target.rowId);
                        focusPartForEditing({
                          rowId: target.rowId,
                          faceId: iss.anchor?.faceId,
                          tab: target.tab,
                        });
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
      )}

      {/* Grouped WARNING Issues */}
      {warningIssues.length > 0 && (
        <div className="space-y-2" data-testid="dfm-warning-group">
          <div className="text-[11.5px] font-semibold text-amber-600 dark:text-amber-400">
            هشدارهای مهندسی ({warningIssues.length})
          </div>
          {warningIssues.map((iss, idx) => {
            const key = `warning-${iss.code}-${idx}`;
            const target = findRowIdForIssue(iss);
            return (
              <DfmIssueCard
                key={key}
                issueKey={key}
                issue={iss}
                preview={activePreview?.issueKey === key ? activePreview.result : null}
                onPreview={() => handlePreviewFix(key, iss)}
                onApply={() => handleApplyFix(iss)}
                onClosePreview={() => setActivePreview(null)}
                onJumpToRow={
                  target
                    ? () => {
                        setActiveRow(target.rowId);
                        focusPartForEditing({
                          rowId: target.rowId,
                          faceId: iss.anchor?.faceId,
                          tab: target.tab,
                        });
                      }
                    : undefined
                }
              />
            );
          })}
        </div>
      )}

      {/* WorkshopStandards Verification Status */}
      <div
        data-testid="workshop-standards-status"
        className={cn("space-y-2 rounded-lg border p-2.5", CAD_THEME.cardBg)}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#f3f4f6]">
            <ShieldCheck className="size-3.5 text-[#38bdf8]" />
            <span>کالیبراسیون استانداردهای کارگاه</span>
          </span>
          <Badge variant={verifiedCount === calibrationEntries.length ? "success" : "secondary"} className="text-[10px]">
            {verifiedCount}/{calibrationEntries.length} تایید شده
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-1" data-testid="workshop-standards-grid">
          {calibrationEntries.map((item) => {
            const meta = VERIFICATION_META[item.status];
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded border border-[#3d414a] bg-[#1c1e22] px-2 py-1 text-[10.5px]"
              >
                <span className="min-w-0 flex-1 truncate text-[#e5e7eb]" title={item.labelFa}>
                  {item.labelFa}
                </span>
                <Badge variant={meta.variant} className="shrink-0 whitespace-nowrap text-[9.5px]">
                  {meta.labelFa}
                </Badge>
              </div>
            );
          })}
        </div>
      </div>

      {/* Order Revisions History */}
      <div
        data-testid="order-revisions-section"
        className={cn("space-y-2 rounded-lg border p-2.5", CAD_THEME.cardBg)}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#f3f4f6]">
            <History className="size-3.5 text-[#38bdf8]" />
            <span>تاریخچه نسخه‌های تولید (Revisions)</span>
          </span>
          {!isNonPersistedOrderId(orderId) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => void fetchRevisions()}
              disabled={revisionsLoading}
              className="h-6 gap-1 px-2 text-[11px] text-[#c4c9d4] hover:text-white"
            >
              <RefreshCw className={cn("size-3", revisionsLoading && "animate-spin")} />
              <span>بروزرسانی</span>
            </Button>
          )}
        </div>

        {isNonPersistedOrderId(orderId) ? (
          <div className="rounded border border-dashed border-[#454a54] p-2.5 text-center text-[11px] text-[#9ca3af]">
            پس از ثبت اولیه سفارش، تاریخچه نسخه‌های مهندسی در اینجا نمایش داده می‌شود.
          </div>
        ) : revisionsLoading ? (
          <div className="py-4 text-center text-[11px] text-[#9ca3af]">
            در حال دریافت تاریخچه نسخه‌ها...
          </div>
        ) : revisionsError ? (
          <div className="rounded border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-300">
            {revisionsError}
          </div>
        ) : !revisionsData || revisionsData.revisions.length === 0 ? (
          <div className="rounded border border-dashed border-[#454a54] p-2.5 text-center text-[11px] text-[#9ca3af]">
            هنوز هیچ نسخه کامپایل‌شده‌ای برای سفارش {revisionsData?.orderCode ?? orderId} ثبت نشده است.
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="text-[11px] text-[#c4c9d4]">
              نسخه فعال فعلی:{" "}
              <strong className="font-mono text-[#f3f4f6]">
                Rev #{revisionsData.currentRevisionNumber}
              </strong>
            </div>
            {revisionsData.revisions.map((rev) => (
              <div
                key={rev.id}
                data-testid={`revision-item-${rev.revisionNumber}`}
                className="flex items-start justify-between gap-2 rounded border border-[#3d414a] bg-[#1c1e22] p-2 text-[11px]"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-semibold text-[#f3f4f6]">Rev #{rev.revisionNumber}</span>
                    {rev.status && (
                      <Badge variant="outline" className="border-[#454a54] text-[9.5px] text-[#d1d5db]">
                        {rev.status}
                      </Badge>
                    )}
                  </div>
                  {rev.reason && (
                    <div className="text-[#c4c9d4]">{rev.reason}</div>
                  )}
                </div>
                {rev.createdAt && (
                  <span className="shrink-0 font-mono text-[10px] text-[#9ca3af]" dir="ltr">
                    {rev.createdAt.slice(0, 16).replace("T", " ")}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

interface DfmIssueCardProps {
  issueKey: string;
  issue: DfmIssue;
  preview: QuickFixPreviewResult | null;
  onPreview: () => void;
  onApply: () => void;
  onClosePreview: () => void;
  onJumpToRow?: () => void;
}

function DfmIssueCard({
  issue,
  preview,
  onPreview,
  onApply,
  onClosePreview,
  onJumpToRow,
}: DfmIssueCardProps) {
  const isBlocked = issue.severity === "BLOCKED";
  const fa = formatDfmIssueFa(issue);
  const beforeWeb = preview?.beforeRow?.cncCrossSectionMetrics[0]?.remainingWebMm;
  const afterWeb = preview?.afterRow?.cncCrossSectionMetrics[0]?.remainingWebMm;
  const beforeDims = preview?.beforeRow?.bomItems[0]?.cutDims;
  const afterDims = preview?.afterRow?.bomItems[0]?.cutDims;

  return (
    <div
      data-testid={`dfm-issue-${issue.code}`}
      className={cn(
        "space-y-2 rounded-lg border p-2.5 text-xs",
        isBlocked
          ? "border-rose-500/45 bg-rose-950/35 text-rose-100"
          : "border-amber-500/45 bg-amber-950/30 text-amber-100",
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={isBlocked ? "destructive" : "warning"}
              data-severity={issue.severity}
              className="text-[9.5px]"
            >
              {fa.severityFa}
            </Badge>
            <span className="text-[11px] font-semibold text-[#f9fafb]">{fa.titleFa}</span>
          </div>
          <p className="text-[11px] leading-relaxed text-[#e5e7eb]">{fa.detailFa}</p>
          {fa.fixFa && (
            <p className="text-[10.5px] leading-relaxed text-sky-300">
              <strong className="font-semibold">راه اصلاح: </strong>
              {fa.fixFa}
            </p>
          )}
          {(issue.anchor.field || issue.anchor.faceId || issue.anchor.zoneId) && (
            <div className="font-mono text-[10px] text-[#9ca3af]" dir="ltr">
              {[
                issue.anchor.faceId && `face:${issue.anchor.faceId}`,
                issue.anchor.zoneId && `zone:${issue.anchor.zoneId}`,
                issue.anchor.field && `field:${issue.anchor.field}`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          )}
        </div>
      </div>

      {(issue.suggestedFix || onJumpToRow) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {onJumpToRow && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid={`dfm-jump-row-${issue.code}`}
              onClick={onJumpToRow}
              className="h-7 gap-1 px-2 text-[11px]"
            >
              <Eye className="size-3" />
              <span>رفتن به ردیف</span>
            </Button>
          )}
          {issue.suggestedFix && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid={`preview-fix-${issue.code}`}
                onClick={onPreview}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <Eye className="size-3" />
                <span>پیش‌نمایش اصلاح</span>
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid={`apply-fix-${issue.code}`}
                onClick={onApply}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <Wrench className="size-3" />
                <span>اعمال اصلاح</span>
              </Button>
            </>
          )}
        </div>
      )}

      {preview && (
        <div
          data-testid={`quickfix-preview-${issue.code}`}
          className="space-y-1.5 rounded-lg border border-primary/30 bg-background p-2.5 text-[11px]"
        >
          <div className="flex items-center justify-between font-semibold text-primary">
            <span>مقایسه قبل و بعد اصلاح (Before / After)</span>
            <button
              type="button"
              onClick={onClosePreview}
              className="text-[10.5px] text-muted-foreground hover:text-foreground"
            >
              بستن
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded bg-destructive/10 p-1.5">
              <div className="text-[10px] text-muted-foreground">قبل</div>
              <div className="font-semibold">
                وضعیت:{" "}
                {preview.beforeRow?.dfmStatus === "OK"
                  ? "سالم"
                  : preview.beforeRow?.dfmStatus === "WARNING"
                    ? "نیازمند بررسی"
                    : preview.beforeRow?.dfmStatus === "BLOCKED"
                      ? "خطای مسدودکننده"
                      : "—"}
                {preview.beforeRow?.dfmStatus && (
                  <span className="hidden" aria-hidden="true">
                    {preview.beforeRow.dfmStatus}
                  </span>
                )}
              </div>
              {beforeWeb !== undefined && (
                <div className="font-mono text-[10.5px]" dir="ltr">
                  گوشت: {beforeWeb}mm
                </div>
              )}
              {beforeDims && (
                <div className="font-mono text-[10.5px]" dir="ltr">
                  برش: {beforeDims.widthMm}×{beforeDims.heightMm}mm
                </div>
              )}
            </div>
            <div className="rounded bg-emerald-500/10 p-1.5">
              <div className="text-[10px] text-muted-foreground">بعد</div>
              <div className="font-semibold">
                وضعیت:{" "}
                {preview.afterRow?.dfmStatus === "OK"
                  ? "سالم"
                  : preview.afterRow?.dfmStatus === "WARNING"
                    ? "نیازمند بررسی"
                    : preview.afterRow?.dfmStatus === "BLOCKED"
                      ? "خطای مسدودکننده"
                      : "—"}
                {preview.afterRow?.dfmStatus && (
                  <span className="hidden" aria-hidden="true">
                    {preview.afterRow.dfmStatus}
                  </span>
                )}
              </div>
              {afterWeb !== undefined && (
                <div className="font-mono text-[10.5px]" dir="ltr">
                  گوشت: {afterWeb}mm
                </div>
              )}
              {afterDims && (
                <div className="font-mono text-[10.5px]" dir="ltr">
                  برش: {afterDims.widthMm}×{afterDims.heightMm}mm
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
