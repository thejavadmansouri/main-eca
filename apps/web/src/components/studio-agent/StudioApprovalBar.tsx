"use client";

import * as React from "react";
import { Check, Copy, Lock, Send, ShieldCheck, Unlock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { QrCodeSvg } from "@/components/wood/labels/QrCodeSvg";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";
import { formatNumberFa, formatToman } from "@/lib/format";
import { cn } from "@/lib/utils";
import { STUDIO_AGENT_DRAFT_CHANGED_EVENT } from "./agent-context-store";

export interface StudioApprovalBarProps {
  remoteDraftId: string | null;
  expectedRevision?: number;
  hasUnsavedChanges?: boolean;
  approvalStatus: string;
  clientApprovedName?: string | null;
  clientApprovedAt?: string | null;
  clientNote?: string | null;
  managerApprovedAt?: string | null;
  onStatusUpdated: (next: {
    approvalStatus: string;
    managerApprovedAt?: string | null;
  }) => void;
}

const STATUS_META: Record<string, { labelFa: string; cls: string }> = {
  DRAFT: {
    labelFa: "پیش‌نویس",
    cls: "border-slate-600 bg-slate-800 text-slate-200",
  },
  PENDING_APPROVAL: {
    labelFa: "در انتظار تأیید کارفرما/مدیر",
    cls: "border-amber-500/50 bg-amber-950/60 text-amber-200",
  },
  CLIENT_APPROVED: {
    labelFa: "تأیید و امضای کارفرما (قفل)",
    cls: "border-sky-500/50 bg-sky-950/60 text-sky-200",
  },
  CHANGES_REQUESTED: {
    labelFa: "کارفرما درخواست اصلاح دارد",
    cls: "border-rose-500/50 bg-rose-950/60 text-rose-200",
  },
  MANAGER_APPROVED: {
    labelFa: "تأیید نهایی مدیر (قفل)",
    cls: "border-emerald-500/50 bg-emerald-950/60 text-emerald-200",
  },
};

export function StudioApprovalBar({
  remoteDraftId,
  expectedRevision,
  hasUnsavedChanges = false,
  approvalStatus,
  clientApprovedName,
  clientApprovedAt,
  clientNote,
  managerApprovedAt,
  onStatusUpdated,
}: StudioApprovalBarProps) {
  const hasRole = useAuthStore((s) => s.hasRole);
  const isManager = hasRole("ADMIN", "MANAGER");

  const [busy, setBusy] = React.useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = React.useState(false);
  const [approvalUrl, setApprovalUrl] = React.useState<string>("");
  const [copied, setCopied] = React.useState(false);
  const [draftUsage, setDraftUsage] = React.useState<{
    costToman: number;
    aiCallsCount: number;
  } | null>(null);

  React.useEffect(() => {
    if (!remoteDraftId) return;
    let active = true;
    const loadUsage = () => {
      apiFetch<{ costToman: number; aiCallsCount: number }>(
        `/studio-agent/usage/draft/${encodeURIComponent(remoteDraftId)}`,
      )
        .then((res) => {
          if (active) setDraftUsage(res);
        })
        .catch(() => {
          // optional telemetry pill
        });
    };
    loadUsage();
    window.addEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, loadUsage);
    return () => {
      active = false;
      window.removeEventListener(STUDIO_AGENT_DRAFT_CHANGED_EVENT, loadUsage);
    };
  }, [remoteDraftId, approvalStatus]);

  if (!remoteDraftId) {
    return null;
  }

  const meta = STATUS_META[approvalStatus] ?? STATUS_META.DRAFT!;
  const isLocked =
    approvalStatus === "CLIENT_APPROVED" || approvalStatus === "MANAGER_APPROVED";

  const handleCreateClientLink = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{
        approvalUrl: string;
        approvalStatus: string;
      }>(`/wood-industry/order-drafts/${encodeURIComponent(remoteDraftId)}/approval-link`, {
        method: "POST",
        body: { expiresInDays: 7, expectedRevision },
      });
      const browserOrigin =
        typeof window !== "undefined" ? window.location.origin : "";
      const pathOnly = res.approvalUrl.replace(/^https?:\/\/[^/]+/, "");
      setApprovalUrl(browserOrigin ? `${browserOrigin}${pathOnly}` : res.approvalUrl);
      onStatusUpdated({ approvalStatus: res.approvalStatus });
      setLinkDialogOpen(true);
    } catch (err: any) {
      toast.error(err?.message || "خطا در ساخت لینک تأیید کارفرما");
    } finally {
      setBusy(false);
    }
  };

  const handleManagerApprove = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{
        approvalStatus: string;
        managerApprovedAt: string;
      }>(`/wood-industry/order-drafts/${encodeURIComponent(remoteDraftId)}/manager-approve`, {
        method: "POST",
        body: { expectedRevision },
      });
      onStatusUpdated({
        approvalStatus: res.approvalStatus,
        managerApprovedAt: res.managerApprovedAt,
      });
      toast.success("طرح توسط مدیر در استودیو تأیید و قفل شد.");
    } catch (err: any) {
      toast.error(err?.message || "خطا در ثبت تأیید مدیر");
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ approvalStatus: string }>(
        `/wood-industry/order-drafts/${encodeURIComponent(remoteDraftId)}/reopen-approval`,
        { method: "POST", body: { expectedRevision } },
      );
      onStatusUpdated({ approvalStatus: res.approvalStatus, managerApprovedAt: null });
      toast.success("قفل پیش‌نویس باز شد و آماده ویرایش است.");
    } catch (err: any) {
      toast.error(err?.message || "خطا در بازگشایی پیش‌نویس");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      dir="rtl"
      data-testid="studio-approval-bar"
      className="flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-[#3c3f46] bg-[#202227] px-2.5 py-1.5 text-[11px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold",
            meta.cls,
          )}
        >
          {isLocked && <Lock className="size-3" />}
          <span>{meta.labelFa}</span>
        </span>

        {clientApprovedName && (
          <span className="text-[10.5px] text-slate-300">
            کارفرما: <strong className="text-white">{clientApprovedName}</strong>
            {clientApprovedAt ? ` (${new Date(clientApprovedAt).toLocaleDateString("fa-IR")})` : ""}
          </span>
        )}
        {clientNote && (
          <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-amber-200">
            یادداشت کارفرما: {clientNote}
          </span>
        )}
        {managerApprovedAt && (
          <span className="text-[10px] text-emerald-300">
            تأیید مدیر: {new Date(managerApprovedAt).toLocaleDateString("fa-IR")}
          </span>
        )}
        {draftUsage && draftUsage.aiCallsCount > 0 && (
          <span
            data-testid="studio-draft-ai-cost-pill"
            className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-950/50 px-2 py-0.5 text-[10px] text-sky-200"
          >
            هزینه AI این طراحی: {formatToman(draftUsage.costToman)} (
            {formatNumberFa(draftUsage.aiCallsCount)} بار)
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!isLocked && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy || hasUnsavedChanges}
            title={hasUnsavedChanges ? "ابتدا تغییرات را روی سرور ذخیره کنید" : undefined}
            data-testid="studio-send-approval-link-btn"
            onClick={() => void handleCreateClientLink()}
            className="h-6 gap-1 rounded-[2px] border-sky-500/40 bg-sky-950/50 px-2 text-[10.5px] text-sky-200 hover:bg-sky-900/60"
          >
            <Send className="size-3" />
            <span>ارسال لینک تأیید کارفرما</span>
          </Button>
        )}

        {isManager && approvalStatus !== "MANAGER_APPROVED" && approvalStatus !== "CHANGES_REQUESTED" && (
          <Button
            type="button"
            size="sm"
            disabled={busy || hasUnsavedChanges}
            title={hasUnsavedChanges ? "ابتدا تغییرات را روی سرور ذخیره کنید" : undefined}
            data-testid="studio-manager-approve-btn"
            onClick={() => void handleManagerApprove()}
            className="h-6 gap-1 rounded-[2px] bg-emerald-700 px-2 text-[10.5px] text-white hover:bg-emerald-600"
          >
            <ShieldCheck className="size-3" />
            <span>تأیید مدیر و قفل طرح</span>
          </Button>
        )}

        {isManager && isLocked && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            data-testid="studio-reopen-approval-btn"
            onClick={() => void handleReopen()}
            className="h-6 gap-1 rounded-[2px] border-amber-500/40 bg-amber-950/40 px-2 text-[10.5px] text-amber-200 hover:bg-amber-900/50"
          >
            <Unlock className="size-3" />
            <span>بازگشایی قفل</span>
          </Button>
        )}
      </div>

      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md border-[#3a3d45] bg-[#24262b] text-[#f3f4f6]">
          <DialogHeader>
            <DialogTitle className="text-sm text-white">لینک تأیید طرح برای کارفرما</DialogTitle>
            <DialogDescription className="text-xs text-[#9ca3af]">
              این لینک فقط پیش‌نمایش و جدول قطعات همین پیش‌نویس را نشان می‌دهد و کارفرما بدون نیاز به ورود می‌تواند طرح را تأیید و امضا کند.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={approvalUrl}
                className="h-8 flex-1 rounded border border-[#454a54] bg-[#1c1e22] px-2 font-mono text-[11px] text-sky-300"
              />
              <Button
                type="button"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(approvalUrl);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  } catch {
                    toast.error("امکان کپی خودکار نبود.");
                  }
                }}
                className="h-8 gap-1 bg-sky-600 text-white hover:bg-sky-500"
              >
                {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                <span>{copied ? "کپی شد" : "کپی"}</span>
              </Button>
            </div>
            {approvalUrl && (
              <div className="flex justify-center rounded-lg bg-white p-3">
                <QrCodeSvg value={approvalUrl} sizeMm={36} />
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
