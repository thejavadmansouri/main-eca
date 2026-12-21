"use client";

import * as React from "react";
import Link from "next/link";
import type { DfmIssue } from "@warehouse-os/wood-engine";
import { AlertOctagon, AlertTriangle, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiException } from "@/lib/api-error-messages";
import { cn } from "@/lib/utils";
import { formatDfmIssueFa } from "@/components/wood/door-facade-studio/dfm-messages-fa";

export interface ExtractedDfmReleaseError {
  kind: "WARNING" | "BLOCKED";
  message: string;
  issues: DfmIssue[];
}

export function extractDfmReleaseError(err: unknown): ExtractedDfmReleaseError | null {
  if (!err || typeof err !== "object") return null;
  const anyErr = err as {
    code?: unknown;
    error?: unknown;
    message?: unknown;
    raw?: { error?: unknown; issues?: unknown; message?: unknown };
    issues?: unknown;
  };
  const code =
    err instanceof ApiException
      ? err.code
      : typeof anyErr.code === "string"
        ? anyErr.code
        : typeof anyErr.error === "string"
          ? anyErr.error
          : typeof anyErr.raw?.error === "string"
            ? anyErr.raw.error
            : "";

  if (code !== "DFM_WARNING_ACKNOWLEDGMENT_REQUIRED" && code !== "DFM_BLOCKED_FOR_PRODUCTION") {
    return null;
  }

  const rawIssues =
    err instanceof ApiException
      ? err.raw?.issues
      : Array.isArray(anyErr.raw?.issues)
        ? anyErr.raw.issues
        : Array.isArray(anyErr.issues)
          ? anyErr.issues
          : [];

  const issues = Array.isArray(rawIssues)
    ? rawIssues.filter((item): item is DfmIssue => Boolean(item && typeof item === "object" && "code" in item))
    : [];

  const message =
    typeof anyErr.message === "string" && anyErr.message.trim()
      ? anyErr.message
      : code === "DFM_WARNING_ACKNOWLEDGMENT_REQUIRED"
        ? "سفارش دارای هشدار مهندسی DFM است؛ برای آزادسازی باید هشدارها صراحتاً تأیید شوند."
        : "سفارش دارای خطای مهندسی مسدودکننده (DFM BLOCKED) است و قابل آزادسازی نیست.";

  return {
    kind: code === "DFM_WARNING_ACKNOWLEDGMENT_REQUIRED" ? "WARNING" : "BLOCKED",
    message,
    issues,
  };
}

export interface OrderDfmReleaseAlertProps {
  dfmError: ExtractedDfmReleaseError;
  orderId?: string | null;
  acknowledgeDfmWarnings: boolean;
  onAcknowledgeChange: (checked: boolean) => void;
  onRetryRelease?: () => void;
  retrying?: boolean;
}

export function OrderDfmReleaseAlert({
  dfmError,
  orderId,
  acknowledgeDfmWarnings,
  onAcknowledgeChange,
  onRetryRelease,
  retrying = false,
}: OrderDfmReleaseAlertProps) {
  const isBlocked = dfmError.kind === "BLOCKED";
  const studioHref = orderId
    ? `/admin/wood-industry/studio-preview?orderId=${encodeURIComponent(orderId)}&openDfm=1`
    : "/admin/wood-industry/studio-preview?openDfm=1";

  return (
    <div
      data-testid="order-dfm-release-alert"
      data-dfm-kind={dfmError.kind}
      dir="rtl"
      className={cn(
        "space-y-3 rounded-[12px] border p-3.5 text-[12px]",
        isBlocked
          ? "border-rose-500/40 bg-rose-500/8 text-rose-950 dark:border-rose-500/45 dark:bg-rose-950/35 dark:text-rose-100"
          : "border-amber-500/45 bg-amber-500/10 text-amber-950 dark:border-amber-500/45 dark:bg-amber-950/35 dark:text-amber-100",
      )}
    >
      <div className="flex items-start gap-2">
        {isBlocked ? (
          <AlertOctagon className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
        ) : (
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-bold">
            {isBlocked
              ? "خطاهای مسدودکننده DFM (مانع آزادسازی به تولید)"
              : "هشدارهای مهندسی DFM (نیازمند تأیید پیش از آزادسازی)"}
          </div>
          <p className="text-[11.5px] leading-relaxed opacity-90">{dfmError.message}</p>
        </div>
      </div>

      {dfmError.issues.length > 0 && (
        <div className="max-h-52 space-y-2 overflow-y-auto pr-0.5">
          {dfmError.issues.map((issue, idx) => {
            const fa = formatDfmIssueFa(issue);
            const anchorParts = [
              issue.anchor?.faceId ? `face:${issue.anchor.faceId}` : null,
              issue.anchor?.zoneId ? `zone:${issue.anchor.zoneId}` : null,
              issue.anchor?.field ? `field:${issue.anchor.field}` : null,
            ].filter(Boolean);
            return (
              <div
                key={`${issue.code}-${idx}`}
                className="space-y-1 rounded-[10px] border border-black/[0.08] bg-white/90 p-2.5 text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#f3f4f6]"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={issue.severity === "BLOCKED" ? "destructive" : "warning"}
                    className="text-[9.5px]"
                  >
                    {fa.severityFa}
                  </Badge>
                  <span className="font-semibold">{fa.titleFa}</span>
                  <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                    {issue.code}
                  </span>
                </div>
                <p className="text-[11.5px] leading-relaxed text-[#3a3a3c] dark:text-[#d1d5db]">
                  {fa.detailFa}
                </p>
                {fa.fixFa && (
                  <p className="text-[11px] leading-relaxed text-sky-700 dark:text-sky-300">
                    <strong className="font-semibold">راه اصلاح: </strong>
                    {fa.fixFa}
                  </p>
                )}
                {anchorParts.length > 0 && (
                  <div className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                    {anchorParts.join(" · ")}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!isBlocked && (
        <div className="space-y-2 border-t border-amber-500/25 pt-2.5">
          <label className="flex cursor-pointer items-start gap-2 text-[11.5px] font-semibold">
            <Checkbox
              data-testid="release-ack-dfm-warnings"
              checked={acknowledgeDfmWarnings}
              onCheckedChange={(checked) => onAcknowledgeChange(Boolean(checked))}
              className="mt-0.5"
            />
            <span>هشدارهای مهندسی DFM بالا را بررسی و تأیید می‌کنم (صدور مجوز آزادسازی)</span>
          </label>
          {onRetryRelease && acknowledgeDfmWarnings && (
            <Button
              type="button"
              size="sm"
              disabled={retrying}
              data-testid="release-ack-and-retry-btn"
              onClick={onRetryRelease}
              className="w-full gap-1.5 rounded-[10px] bg-amber-600 text-[12px] font-bold text-white hover:bg-amber-700"
            >
              {retrying ? (
                <RefreshCw className="size-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="size-3.5" />
              )}
              <span>تأیید هشدارها و آزادسازی فوری به خط تولید</span>
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          asChild
          data-testid="release-open-studio-dfm-link"
          className="h-8 gap-1.5 rounded-[10px] border-black/[0.15] bg-white text-[11.5px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.18] dark:bg-[#2c2c2e] dark:text-white"
        >
          <Link href={studioHref}>
            <ExternalLink className="size-3.5" />
            <span>باز کردن در استودیو برای رفع دقیق DFM</span>
          </Link>
        </Button>
      </div>
    </div>
  );
}
