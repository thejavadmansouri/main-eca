"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Lock, RefreshCw, Wrench } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { DesignPreview } from "@/components/wood/design-preview";
import { approveOrderCncOps, getOrderCncReview } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { toFa } from "@/lib/format";
import type {
  ApproveOrderCncOpsDto,
  ApproveOrderCncOpsResponse,
  CncReviewItem,
  CncReviewOp,
} from "@/lib/types";

export interface CncApprovalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string | null;
  orderCode?: string | null;
  onApproved?: (result: ApproveOrderCncOpsResponse) => void;
}

interface OpDraft {
  depthMm: string;
  toolFamily: string;
  machineProfileId: string;
}

const DEPTH_SOURCE_LABELS: Record<string, string> = {
  SOURCE_FILE: "از فایل منبع",
  TECH_APPROVED: "تأیید فنی‌شده",
  SUGGESTED: "پیشنهاد طراح",
  MODEL_FORMULA: "فرمول الگو",
  UNSET: "تعیین‌نشده",
};

const TOOL_FAMILY_PRESETS = [
  { value: "V_BIT", label: "V-Bit" },
  { value: "END_MILL", label: "End Mill" },
  { value: "BALL_NOSE", label: "Ball Nose" },
  { value: "FORM_CUTTER", label: "Form Cutter" },
  { value: "DRILL", label: "Drill" },
] as const;

interface OpFieldErrors {
  depthMm?: string;
  toolFamily?: string;
}

function opErrorKey(cuttingItemId: string, opId: string): string {
  return `${cuttingItemId}:${opId}`;
}

function normalizeDepthText(raw: string): string {
  return raw
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[٫،]/g, ".");
}

function parseDepthMm(raw: string): number {
  const normalized = normalizeDepthText(raw).trim();
  if (!normalized) return Number.NaN;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function initialOpDraft(op: CncReviewOp, singleMachineId = ""): OpDraft {
  const shouldPrefillDepth =
    op.depthSource !== "UNSET" && Number(op.depthMm) > 0;
  return {
    depthMm: shouldPrefillDepth ? String(op.depthMm) : "",
    toolFamily: op.toolFamily ? String(op.toolFamily) : "",
    machineProfileId: op.machineProfileId
      ? String(op.machineProfileId)
      : singleMachineId,
  };
}

export function CncApprovalDialog({
  open,
  onOpenChange,
  orderId,
  orderCode,
  onApproved,
}: CncApprovalDialogProps) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canApprove = user?.role === "ADMIN" || user?.role === "MANAGER";

  const [drafts, setDrafts] = React.useState<
    Record<string, Record<string, OpDraft>>
  >({});
  const [serverStatuses, setServerStatuses] = React.useState<
    Record<string, { ready: boolean; blockers: string[] }>
  >({});
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, OpFieldErrors>
  >({});
  const [approveError, setApproveError] = React.useState<string | null>(null);

  const reviewQuery = useQuery({
    queryKey: ["order-cnc-review", orderId],
    queryFn: () => getOrderCncReview(orderId!),
    enabled: open && Boolean(orderId),
  });

  const singleMachineId =
    reviewQuery.data?.machines?.length === 1
      ? reviewQuery.data.machines[0].id
      : "";

  React.useEffect(() => {
    if (!open) {
      setApproveError(null);
      setFieldErrors({});
      return;
    }
    if (!reviewQuery.data) return;
    setApproveError(null);
    setFieldErrors({});
    const autoMachineId =
      reviewQuery.data.machines?.length === 1
        ? reviewQuery.data.machines[0].id
        : "";
    const nextDrafts: Record<string, Record<string, OpDraft>> = {};
    const nextStatuses: Record<string, { ready: boolean; blockers: string[] }> = {};
    for (const item of reviewQuery.data.items) {
      const opMap: Record<string, OpDraft> = {};
      for (const op of item.ops) {
        opMap[op.opId] = initialOpDraft(op, autoMachineId);
      }
      nextDrafts[item.cuttingItemId] = opMap;
      nextStatuses[item.cuttingItemId] = {
        ready: Boolean(item.ready),
        blockers: Array.isArray(item.blockers) ? item.blockers : [],
      };
    }
    setDrafts(nextDrafts);
    setServerStatuses(nextStatuses);
  }, [open, reviewQuery.data]);

  const updateOpDraft = (
    cuttingItemId: string,
    opId: string,
    patch: Partial<OpDraft>,
  ) => {
    setDrafts((prev) => ({
      ...prev,
      [cuttingItemId]: {
        ...(prev[cuttingItemId] ?? {}),
        [opId]: {
          ...(prev[cuttingItemId]?.[opId] ?? {
            depthMm: "",
            toolFamily: "",
            machineProfileId: singleMachineId,
          }),
          ...patch,
        },
      },
    }));
    if (patch.depthMm !== undefined || patch.toolFamily !== undefined) {
      const key = opErrorKey(cuttingItemId, opId);
      setFieldErrors((prev) => {
        const current = prev[key];
        if (!current) return prev;
        const nextEntry: OpFieldErrors = { ...current };
        if (patch.depthMm !== undefined) delete nextEntry.depthMm;
        if (patch.toolFamily !== undefined) delete nextEntry.toolFamily;
        const next = { ...prev };
        if (nextEntry.depthMm || nextEntry.toolFamily) {
          next[key] = nextEntry;
        } else {
          delete next[key];
        }
        return next;
      });
    }
  };

  const approveMutation = useMutation({
    mutationFn: async () => {
      if (!orderId || !reviewQuery.data) {
        throw new Error("اطلاعات سفارش برای تأیید فنی موجود نیست.");
      }
      setApproveError(null);
      const items = reviewQuery.data.items.map((item) => ({
        cuttingItemId: item.cuttingItemId,
        ops: item.ops.map((op) => {
          const draft =
            drafts[item.cuttingItemId]?.[op.opId] ??
            initialOpDraft(op, singleMachineId);
          const trimmedDepth = (draft?.depthMm ?? "").trim();
          const trimmedTool = (draft?.toolFamily ?? "").trim();
          const trimmedMachineId = (draft?.machineProfileId ?? "").trim();
          return {
            opId: op.opId,
            ...(trimmedDepth ? { depthMm: parseDepthMm(trimmedDepth) } : {}),
            ...(trimmedTool ? { toolFamily: trimmedTool } : {}),
            ...(trimmedMachineId ? { machineProfileId: trimmedMachineId } : {}),
          };
        }),
      }));
      return approveOrderCncOps(orderId, { items } as ApproveOrderCncOpsDto);
    },
    onSuccess: (res) => {
      const nextStatuses: Record<string, { ready: boolean; blockers: string[] }> = {};
      for (const row of res.items) {
        nextStatuses[row.cuttingItemId] = {
          ready: Boolean(row.ready),
          blockers: Array.isArray(row.blockers) ? row.blockers : [],
        };
      }
      setServerStatuses((prev) => ({ ...prev, ...nextStatuses }));

      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      if (orderId) {
        queryClient.invalidateQueries({ queryKey: ["wood-order", orderId] });
        queryClient.invalidateQueries({ queryKey: ["order-cnc-review", orderId] });
      }
      queryClient.invalidateQueries({ queryKey: ["station-queue"] });
      queryClient.invalidateQueries({ queryKey: ["wood-station-queue"] });

      const hasUnready =
        res.cncPendingApprovalCount > 0 ||
        res.items.some((it) => !it.ready || (it.blockers && it.blockers.length > 0));

      if (hasUnready) {
        toast.error("برخی قطعات هنوز دارای موانع فنی هستند؛ جزئیات را بررسی کنید.");
        return;
      }

      toast.success("تأیید فنی CNC با موفقیت ثبت شد.");
      onApproved?.(res);
      onOpenChange(false);
    },
    onError: (err: any) => {
      const msg = err?.message || "ثبت تأیید فنی CNC ناموفق بود.";
      setApproveError(msg);
      toast.error(msg);
    },
  });

  const items: CncReviewItem[] = reviewQuery.data?.items ?? [];
  const machines = reviewQuery.data?.machines ?? [];

  const handleSubmit = () => {
    if (!reviewQuery.data) return;
    const nextErrors: Record<string, OpFieldErrors> = {};
    let firstPartName = "";
    let firstOpLabel = "";
    let firstInvalidInputId = "";

    for (const item of reviewQuery.data.items) {
      for (const op of item.ops) {
        const draft =
          drafts[item.cuttingItemId]?.[op.opId] ??
          initialOpDraft(op, singleMachineId);
        const opErrors: OpFieldErrors = {};
        const trimmedDepth = (draft.depthMm ?? "").trim();

        if (trimmedDepth !== "") {
          const depthMm = parseDepthMm(trimmedDepth);
          if (!Number.isFinite(depthMm) || !(depthMm > 0)) {
            opErrors.depthMm = "عمق برش باید بزرگ‌تر از صفر باشد.";
            if (!firstInvalidInputId) {
              firstInvalidInputId = `cnc-depth-${item.cuttingItemId}-${op.opId}`;
            }
          } else if (
            item.thicknessMm > 0 &&
            op.type !== "PROFILE" &&
            depthMm >= item.thicknessMm
          ) {
            opErrors.depthMm = `عمق برش باید کمتر از ضخامت قطعه (${toFa(item.thicknessMm)} mm) باشد.`;
            if (!firstInvalidInputId) {
              firstInvalidInputId = `cnc-depth-${item.cuttingItemId}-${op.opId}`;
            }
          }
        }

        if (opErrors.depthMm) {
          nextErrors[opErrorKey(item.cuttingItemId, op.opId)] = opErrors;
          if (!firstPartName) {
            firstPartName = item.partName;
            firstOpLabel = op.label;
          }
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      const summaryMsg = `مقدار عمق برش برای «${firstPartName} — ${firstOpLabel}» معتبر نیست.`;
      setFieldErrors(nextErrors);
      setApproveError(summaryMsg);
      toast.error(summaryMsg);
      if (firstInvalidInputId && typeof document !== "undefined") {
        document.getElementById(firstInvalidInputId)?.focus();
      }
      return;
    }

    setFieldErrors({});
    setApproveError(null);
    approveMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-4xl max-h-[90vh] flex flex-col bg-card text-foreground font-sans"
        dir="rtl"
      >
        <DialogHeader className="shrink-0 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Wrench className="size-4 text-violet-600" />
              <span>تأیید فنی عملیات CNC</span>
              {orderCode ? (
                <Badge variant="outline" className="font-mono text-xs" dir="ltr">
                  {orderCode}
                </Badge>
              ) : null}
            </DialogTitle>
            {reviewQuery.data ? (
              <Badge
                variant="outline"
                className={
                  reviewQuery.data.cncPendingApprovalCount > 0
                    ? "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                    : "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                }
              >
                {reviewQuery.data.cncPendingApprovalCount > 0
                  ? `${toFa(reviewQuery.data.cncPendingApprovalCount)} مورد در انتظار تأیید`
                  : "همه موارد تأیید شده‌اند"}
              </Badge>
            ) : null}
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            ایستگاه یا دستگاه CNC را مشخص و تأیید کنید. عمق برش و خانواده ابزار اختیاری است و در صورت خالی گذاشتن توسط اپراتور CNC در پای دستگاه تعیین می‌شود.
          </DialogDescription>
        </DialogHeader>

        {!canApprove && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 shrink-0"
          >
            <Lock className="size-4 shrink-0" />
            <span>منتظر تأیید مسئول فنی — فقط مدیر یا ادمین می‌تواند پارامترهای CNC را ویرایش و تأیید کند.</span>
          </div>
        )}

        {!reviewQuery.isLoading && !reviewQuery.isError && reviewQuery.data && machines.length === 0 && (
          <div
            role="status"
            data-testid="cnc-no-machines-notice"
            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[13px] font-medium text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 shrink-0"
          >
            <span>هنوز دستگاه CNC تعریف نشده؛ تأیید بدون انتخاب دستگاه ثبت می‌شود</span>
            <a
              href="/admin/wood-industry?tab=workstations"
              className="font-semibold underline underline-offset-2 text-[#007aff] hover:text-[#005ecb] dark:text-[#66b0ff]"
            >
              تعریف دستگاه در ایستگاه‌ها
            </a>
          </div>
        )}

        {approveError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-[13px] font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 shrink-0"
          >
            <AlertTriangle className="size-4 shrink-0" />
            <span>{approveError}</span>
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto space-y-3 py-1">
          {reviewQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
              <RefreshCw className="size-4 animate-spin" />
              <span>در حال بارگذاری عملیات CNC...</span>
            </div>
          ) : reviewQuery.isError ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
            >
              <span>دریافت فهرست بازبینی CNC ناموفق بود.</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => reviewQuery.refetch()}
              >
                تلاش دوباره
              </Button>
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-lg border border-dashed py-8 text-center text-xs text-muted-foreground">
              عملیات CNC نیازمند تأیید برای این سفارش ثبت نشده است.
            </div>
          ) : (
            items.map((item) => {
              const status = serverStatuses[item.cuttingItemId] ?? {
                ready: item.ready,
                blockers: item.blockers ?? [],
              };
              const hasGeometry = Boolean(
                item.designSnapshot?.geometry &&
                  Array.isArray(item.designSnapshot.geometry.primitives),
              );

              return (
                <div
                  key={item.cuttingItemId}
                  data-testid={`cnc-review-item-${item.cuttingItemId}`}
                  className="rounded-xl border border-border bg-background p-3 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      {hasGeometry ? (
                        <div className="size-20 shrink-0 overflow-hidden rounded-lg border bg-white p-1">
                          <DesignPreview
                            geometry={item.designSnapshot.geometry}
                            showDimensions={false}
                            fill={item.designSnapshot.material?.displayColor}
                            ariaLabel={`پیش‌نمایش ${item.partName}`}
                            className="h-full w-full"
                          />
                        </div>
                      ) : null}

                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-sm font-bold text-foreground">
                            {item.partName}
                          </h4>
                          <Badge variant="outline" className="text-[11px] font-mono">
                            ضخامت {toFa(item.thicknessMm)} mm
                          </Badge>
                          <Badge
                            variant="outline"
                            className={
                              status.ready
                                ? "border-emerald-400 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300"
                                : "border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                            }
                          >
                            {status.ready ? "آماده تولید" : "نیازمند تأیید فنی"}
                          </Badge>
                        </div>

                        {item.pieceBarcodes?.length ? (
                          <div className="flex flex-wrap items-center gap-1">
                            <span className="text-[11px] text-muted-foreground">بارکد قطعات:</span>
                            {item.pieceBarcodes.map((bc) => (
                              <span
                                key={bc}
                                dir="ltr"
                                className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground"
                              >
                                {bc}
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {status.blockers.length > 0 && (
                    <div
                      role="alert"
                      className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200 space-y-1"
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <AlertTriangle className="size-3.5 shrink-0" />
                        <span>موانع فنی:</span>
                      </div>
                      <ul className="list-disc list-inside space-y-0.5">
                        {status.blockers.map((blocker, idx) => (
                          <li key={idx}>{blocker}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="space-y-2">
                    {item.ops.map((op) => {
                      const draft =
                        drafts[item.cuttingItemId]?.[op.opId] ??
                        initialOpDraft(op, singleMachineId);
                      const fieldError =
                        fieldErrors[opErrorKey(item.cuttingItemId, op.opId)];
                      const depthInputId = `cnc-depth-${item.cuttingItemId}-${op.opId}`;
                      const toolInputId = `cnc-tool-${item.cuttingItemId}-${op.opId}`;
                      const machineSelectId = `cnc-machine-${item.cuttingItemId}-${op.opId}`;

                      return (
                        <div
                          key={op.opId}
                          data-testid={`cnc-op-${item.cuttingItemId}-${op.opId}`}
                          className="rounded-lg border border-border/70 bg-muted/20 p-2.5 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-bold text-foreground">{op.label}</span>
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {op.type}
                              </Badge>
                              <Badge variant="secondary" className="text-[10px]">
                                {DEPTH_SOURCE_LABELS[op.depthSource] ?? op.depthSource}
                              </Badge>
                            </div>
                            {op.approvedBy ? (
                              <span className="text-[11px] text-emerald-700 dark:text-emerald-300">
                                تأیید شده توسط {op.approvedBy}
                              </span>
                            ) : null}
                          </div>

                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <div className="space-y-1">
                              <label
                                htmlFor={machineSelectId}
                                className="block text-[11px] font-medium text-muted-foreground"
                              >
                                دستگاه CNC — {op.label}
                              </label>
                              <select
                                id={machineSelectId}
                                disabled={!canApprove || approveMutation.isPending}
                                value={draft.machineProfileId}
                                onChange={(e) =>
                                  updateOpDraft(item.cuttingItemId, op.opId, {
                                    machineProfileId: e.target.value,
                                  })
                                }
                                className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <option value="">انتخاب دستگاه...</option>
                                {machines.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name} ({m.code})
                                    {m.operatorName ? ` — اپراتور: ${m.operatorName}` : ""}
                                  </option>
                                ))}
                              </select>
                              {(() => {
                                const selectedMachine = machines.find(
                                  (m) => m.id === draft.machineProfileId,
                                );
                                return selectedMachine?.operatorName ? (
                                  <p className="text-[11px] text-muted-foreground">
                                    اپراتور: {selectedMachine.operatorName}
                                  </p>
                                ) : null;
                              })()}
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor={depthInputId}
                                className="block text-[11px] font-medium text-muted-foreground"
                              >
                                عمق برش (mm) — {op.label}{" "}
                                <span className="text-muted-foreground/80 font-normal">
                                  (اختیاری)
                                </span>
                              </label>
                              <Input
                                id={depthInputId}
                                type="text"
                                inputMode="decimal"
                                aria-invalid={Boolean(fieldError?.depthMm)}
                                disabled={!canApprove || approveMutation.isPending}
                                value={draft.depthMm}
                                onChange={(e) =>
                                  updateOpDraft(item.cuttingItemId, op.opId, {
                                    depthMm: normalizeDepthText(e.target.value),
                                  })
                                }
                                placeholder="اختیاری (اپراتور CNC)"
                                className={`h-8 text-xs font-mono ${
                                  fieldError?.depthMm
                                    ? "border-rose-500 focus-visible:ring-rose-500"
                                    : ""
                                }`}
                                dir="ltr"
                              />
                              {fieldError?.depthMm ? (
                                <p
                                  role="alert"
                                  className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
                                >
                                  {fieldError.depthMm}
                                </p>
                              ) : null}
                            </div>

                            <div className="space-y-1">
                              <label
                                htmlFor={toolInputId}
                                className="block text-[11px] font-medium text-muted-foreground"
                              >
                                خانواده ابزار — {op.label}{" "}
                                <span className="text-muted-foreground/80 font-normal">
                                  (اختیاری)
                                </span>
                              </label>
                              <Input
                                id={toolInputId}
                                type="text"
                                list="cnc-tool-family-presets"
                                aria-invalid={Boolean(fieldError?.toolFamily)}
                                disabled={!canApprove || approveMutation.isPending}
                                value={draft.toolFamily}
                                onChange={(e) =>
                                  updateOpDraft(item.cuttingItemId, op.opId, {
                                    toolFamily: e.target.value,
                                  })
                                }
                                placeholder="اختیاری (تعیین توسط اپراتور)"
                                className={`h-8 text-xs font-mono ${
                                  fieldError?.toolFamily
                                    ? "border-rose-500 focus-visible:ring-rose-500"
                                    : ""
                                }`}
                                dir="ltr"
                              />
                              {canApprove ? (
                                <div className="flex flex-wrap gap-1 pt-0.5" dir="ltr">
                                  {TOOL_FAMILY_PRESETS.map((preset) => {
                                    const active =
                                      draft.toolFamily.trim() === preset.value;
                                    return (
                                      <button
                                        key={preset.value}
                                        type="button"
                                        disabled={approveMutation.isPending}
                                        onClick={() =>
                                          updateOpDraft(item.cuttingItemId, op.opId, {
                                            toolFamily: preset.value,
                                          })
                                        }
                                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
                                          active
                                            ? "border-violet-600 bg-violet-600 text-white"
                                            : "border-border bg-background text-muted-foreground hover:bg-muted"
                                        }`}
                                      >
                                        {preset.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : null}
                              {fieldError?.toolFamily ? (
                                <p
                                  role="alert"
                                  className="text-[11px] font-medium text-rose-600 dark:text-rose-400"
                                >
                                  {fieldError.toolFamily}
                                </p>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <datalist id="cnc-tool-family-presets">
          {TOOL_FAMILY_PRESETS.map((preset) => (
            <option key={preset.value} value={preset.value}>
              {preset.label}
            </option>
          ))}
        </datalist>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-3 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            بستن
          </Button>
          {canApprove ? (
            <Button
              type="button"
              disabled={
                approveMutation.isPending ||
                reviewQuery.isLoading ||
                items.length === 0
              }
              onClick={handleSubmit}
              className="gap-1.5 font-bold"
            >
              {approveMutation.isPending ? (
                <RefreshCw className="size-4 animate-spin" />
              ) : (
                <CheckCircle2 className="size-4" />
              )}
              تأیید فنی
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
