"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronUp, Compass, MessageSquare, PackagePlus, RefreshCw, Truck, UserCheck, Users, Wrench } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ToastAction } from "@/components/ui/toast";
import { authorizeProductionRelease, getOrderShortageProcurement, getStaffOptions } from "@/lib/api";
import { toFa } from "@/lib/format";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import { bomItemsErrorAction } from "@/components/wood/bom-items-error-action";
import { stationLabelFa } from "@/lib/workshop-stations";
import { BigActionButton, StationChip } from "@/components/production";
import type { WorkstationRow, WoodProductionOrderSummary } from "@/lib/types";
import { OrderShortageProcurementDialog } from "./order-shortage-procurement-dialog";
import {
  extractDfmReleaseError,
  OrderDfmReleaseAlert,
  type ExtractedDfmReleaseError,
} from "./order-dfm-release-alert";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: WoodProductionOrderSummary | null;
  workstations?: WorkstationRow[];
  onOpenRouteCustomizer: (order: WoodProductionOrderSummary) => void;
  onSuccess?: () => void;
}

export function OrderStageReleaseDialog({
  open,
  onOpenChange,
  order,
  workstations = [],
  onOpenRouteCustomizer,
  onSuccess,
}: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);

  const [reason, setReason] = React.useState("");
  const [assignedInstaller, setAssignedInstaller] = React.useState("");
  const [installerPhone, setInstallerPhone] = React.useState("");
  const [driverName, setDriverName] = React.useState("");
  const [releaseError, setReleaseError] = React.useState<string | null>(null);
  const [dfmReleaseError, setDfmReleaseError] = React.useState<ExtractedDfmReleaseError | null>(null);
  const [acknowledgeDfmWarnings, setAcknowledgeDfmWarnings] = React.useState(false);
  const [procurementOpen, setProcurementOpen] = React.useState(false);
  const [showMemberPicker, setShowMemberPicker] = React.useState(false);
  const [extraMemberIds, setExtraMemberIds] = React.useState<string[]>([]);

  const staffOptionsQuery = useQuery({
    queryKey: ["staff-options"],
    queryFn: getStaffOptions,
    enabled: open && showMemberPicker,
    staleTime: 60_000,
  });

  const procurementQuery = useQuery({
    queryKey: ["wood-order-shortage-procurement", order?.id],
    queryFn: () => getOrderShortageProcurement(order!.id),
    enabled: open && Boolean(order?.id),
    retry: false,
  });

  const shortageMaterials = React.useMemo(() => {
    const list = procurementQuery.data?.items ?? procurementQuery.data?.materials ?? [];
    return list.filter(
      (m) =>
        Number(m.shortageQty ?? 0) > 0 ||
        m.status === "SHORTAGE" ||
        m.status === "UNMAPPED" ||
        m.status === "UNMATCHED" ||
        !m.productId,
    );
  }, [procurementQuery.data?.items, procurementQuery.data?.materials]);

  const hasShortageAlert =
    Boolean(procurementQuery.data?.hasShortage) ||
    (procurementQuery.data?.unmappedCount ?? 0) > 0 ||
    shortageMaterials.length > 0;

  React.useEffect(() => {
    if (open && order) {
      setReason("");
      setAssignedInstaller(order.assignedInstaller ?? "");
      setInstallerPhone(order.installerPhone ?? "");
      setDriverName("");
      setReleaseError(null);
      setDfmReleaseError(null);
      setAcknowledgeDfmWarnings(false);
      setShowMemberPicker(false);
      setExtraMemberIds([]);
    }
  }, [open, order?.id]);

  const routeCodes = React.useMemo(
    () => (Array.isArray(order?.customRoute) ? order.customRoute.filter(Boolean) : []),
    [order?.customRoute],
  );

  const mutation = useMutation({
    mutationFn: (overrideAck?: boolean) => {
      if (!order?.id) throw new Error("شناسه سفارش نامعتبر است.");
      const shouldAck = overrideAck === true || acknowledgeDfmWarnings;
      return authorizeProductionRelease(order.id, {
        authorizedBy: user?.fullName || user?.username || "مدیر",
        reason: reason.trim() || undefined,
        customRoute: routeCodes.length > 0 ? routeCodes : undefined,
        assignedInstaller: assignedInstaller.trim() || undefined,
        installerPhone: installerPhone.trim() || undefined,
        driverName: driverName.trim() || undefined,
        ...(extraMemberIds.length > 0 ? { projectGroupMemberIds: extraMemberIds } : {}),
        ...(shouldAck ? { acknowledgeDfmWarnings: true } : {}),
      });
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["workshop-pending-orders"] });
      queryClient.invalidateQueries({ queryKey: ["wood-orders"] });
      queryClient.invalidateQueries({ queryKey: ["shopfloor-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["production-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["chat-groups"] });
      queryClient.invalidateQueries({ queryKey: ["chat-unread-summary"] });
      queryClient.invalidateQueries({ queryKey: ["sidebar-notifications"] });
      if (order?.id) {
        queryClient.invalidateQueries({ queryKey: ["wood-order-detail", order.id] });
      }
      const shortage = result.shortageReport;
      const shortageCount = shortage?.materials?.length ?? 0;
      const groupChannelId = result.projectChatGroup?.channelId;
      toast({
        title: shortage?.hasShortage
          ? "سفارش با کسری مواد به کارگاه آزاد شد"
          : "سفارش وارد صف اولین ایستگاه شد",
        description: shortage?.hasShortage
          ? `${toFa(shortageCount)} قلم کسری در فهرست کسری‌ها ثبت شد؛ کار جزئی از ایستگاه اول شروع می‌شود.${groupChannelId ? " گروه پروژه نیز ایجاد شد." : ""}`
          : shortage?.cutlistPending
            ? `لیست برش هنوز ثبت نشده؛ کسری اقلام فرمول بعداً دوباره محاسبه می‌شود.${groupChannelId ? " گروه پروژه نیز ایجاد شد." : ""}`
            : groupChannelId
              ? `گروه چت «${result.projectChatGroup?.name || order?.code}» با اطلاعات کامل پروژه ساخته شد.`
              : undefined,
        action: groupChannelId ? (
          <ToastAction asChild altText="ورود به گروه پروژه">
            <Link href={`/admin/chat?channel=${encodeURIComponent(groupChannelId)}`}>
              ورود به گروه پروژه
            </Link>
          </ToastAction>
        ) : undefined,
      });
      onSuccess?.();
      onOpenChange(false);
    },
    onError: (error: Error) => {
      const dfmErr = extractDfmReleaseError(error);
      if (dfmErr) {
        setDfmReleaseError(dfmErr);
        setReleaseError(null);
      } else {
        setDfmReleaseError(null);
        setReleaseError(error.message);
      }
      toast({
        title: dfmErr
          ? dfmErr.kind === "BLOCKED"
            ? "خطای مسدودکننده DFM مانع آزادسازی شد"
            : "هشدارهای DFM نیازمند تأیید هستند"
          : "آزادسازی انجام نشد",
        action: dfmErr ? undefined : bomItemsErrorAction(error),
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg rounded-[16px] border-black/[0.08] bg-white dark:border-white/[0.12] dark:bg-[#1c1c1e] dir-rtl">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-[12px] bg-[#007aff]/10 text-[#007aff] flex items-center justify-center shrink-0">
              <UserCheck className="size-5" />
            </div>
            <div>
              <DialogTitle className="text-[16px] font-semibold text-[#1d1d1f] dark:text-white">
                شروع کار و آزادسازی به خط تولید
              </DialogTitle>
              <DialogDescription className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] mt-0.5">
                سفارش <span className="font-mono font-semibold text-[#1d1d1f] dark:text-white">{order?.code}</span> ·{" "}
                {order?.customerName || "مشتری"}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-3 py-2 text-[13px]">
          {/* هشدار/خطای DFM با جزئیات فارسی، چک‌باکس تأیید و لینک مستقیم به استودیو */}
          {dfmReleaseError && (
            <OrderDfmReleaseAlert
              dfmError={dfmReleaseError}
              orderId={order?.id}
              acknowledgeDfmWarnings={acknowledgeDfmWarnings}
              onAcknowledgeChange={setAcknowledgeDfmWarnings}
              onRetryRelease={() => mutation.mutate(true)}
              retrying={mutation.isPending}
            />
          )}

          {/* هشدار کسری مواد و دسترسی تک‌کلیکی به تأمین کسری و ورود به انبار */}
          {(hasShortageAlert || releaseError) && order && (() => {
            const showProcurementBtn =
              hasShortageAlert ||
              Boolean(
                releaseError && /کمبود|کسری|موجودی|انبار|BOM|مواد/i.test(releaseError),
              );
            return (
              <div className="rounded-[12px] border border-[#d70015]/25 bg-[#d70015]/5 p-3.5 space-y-2.5 text-[#b80012] dark:border-[#d70015]/40 dark:bg-[#d70015]/15 dark:text-[#ff6961]">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="size-4 text-[#d70015] dark:text-[#ff6961] shrink-0 mt-0.5" />
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="font-semibold text-[13px]">
                      {releaseError
                        ? "آزادسازی با خطا مواجه شد"
                        : `کسری مواد اولیه در انبار (${toFa(shortageMaterials.length || procurementQuery.data?.shortageCount || 1)} قلم)`}
                    </div>
                    {releaseError && (
                      <p className="text-[12px] leading-relaxed">{releaseError}</p>
                    )}
                    {shortageMaterials.length > 0 && (
                      <ul className="space-y-1 pt-0.5 text-[12px]">
                        {shortageMaterials.slice(0, 5).map((mat, idx) => (
                          <li
                            key={`${mat.productId ?? mat.materialName}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-[10px] bg-white px-2.5 py-1.5 text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-white"
                          >
                            <span className="font-medium truncate">{mat.materialName}</span>
                            <span className="font-mono font-semibold text-[#d70015] dark:text-[#ff6961] shrink-0">
                              {mat.status === "UNMAPPED" || mat.status === "UNMATCHED" || !mat.productId
                                ? `ثبت‌نشده (${toFa(mat.requiredQty)} ${mat.unit})`
                                : `کسری ${toFa(mat.shortageQty)} ${mat.unit}`}
                            </span>
                          </li>
                        ))}
                        {shortageMaterials.length > 5 && (
                          <li className="text-[12px] text-[#b80012] dark:text-[#ff6961]">
                            و {toFa(shortageMaterials.length - 5)} قلم دیگر...
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                </div>
                {showProcurementBtn && (
                  <BigActionButton
                    type="button"
                    variant="danger"
                    onClick={() => setProcurementOpen(true)}
                    className="w-full"
                  >
                    <PackagePlus className="size-4" />
                    باز کردن صفحه تأمین کسری و ورود به انبار
                  </BigActionButton>
                )}
              </div>
            );
          })()}

          {/* خلاصه مسیر ساخت و دسترسی سریع به تنظیم مسیر */}
          <div className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 space-y-2.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-[#1d1d1f] dark:text-white flex items-center gap-1.5 text-[13px]">
                <Compass className="size-4 text-[#6e6e73] dark:text-[#a1a1a6]" />
                خلاصه مسیر ساخت
              </span>
              {order && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenRouteCustomizer(order)}
                  className="h-9 px-3 text-[12px] rounded-[12px] gap-1.5"
                >
                  <Compass className="size-3.5" />
                  بررسی مسیر ساخت
                </Button>
              )}
            </div>

            {routeCodes.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {routeCodes.map((code, idx) => {
                  const station = workstations.find(
                    (w) => w.code.toUpperCase() === code.toUpperCase(),
                  );
                  return (
                    <React.Fragment key={`${code}-${idx}`}>
                      {station?.name ? (
                        <Badge
                          variant="outline"
                          className="rounded-[12px] px-2.5 py-1 text-[12px] font-medium border-black/[0.08] bg-white text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-white"
                          title={stationLabelFa(code)}
                        >
                          {station.name}
                        </Badge>
                      ) : (
                        <StationChip code={code} size="sm" />
                      )}
                      {idx < routeCodes.length - 1 && (
                        <span className="text-[#6e6e73] dark:text-[#a1a1a6]">←</span>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            ) : (
              <p className="text-[12px] text-[#9c4500] dark:text-[#ffb340] leading-relaxed">
                مسیر سفارشی ثبت نشده است؛ در صورت آزادسازی، مسیر هوشمند کارگاه تعیین می‌شود یا از «بررسی مسیر ساخت» تنظیم کنید.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="release-assigned-installer"
                className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] flex items-center gap-1"
              >
                <Wrench className="size-3.5" />
                نصاب مسئول (اختیاری)
              </label>
              <Input
                id="release-assigned-installer"
                aria-label="نصاب مسئول"
                value={assignedInstaller}
                onChange={(e) => setAssignedInstaller(e.target.value)}
                placeholder="نام نصاب"
                className="mt-1 h-10 text-[13px] rounded-[12px]"
              />
            </div>

            <div>
              <label
                htmlFor="release-installer-phone"
                className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] block"
              >
                تلفن نصاب (اختیاری)
              </label>
              <Input
                id="release-installer-phone"
                aria-label="تلفن نصاب"
                value={installerPhone}
                onChange={(e) => setInstallerPhone(e.target.value)}
                placeholder="۰۹۱۲..."
                className="mt-1 h-10 text-[13px] font-mono rounded-[12px]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="release-driver-name"
              className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] flex items-center gap-1"
            >
              <Truck className="size-3.5" />
              نام راننده / ناوگان حمل (اختیاری)
            </label>
            <Input
              id="release-driver-name"
              aria-label="نام راننده"
              value={driverName}
              onChange={(e) => setDriverName(e.target.value)}
              placeholder="نام راننده یا خودرو حمل"
              className="mt-1 h-10 text-[13px] rounded-[12px]"
            />
          </div>

          <div>
            <label
              htmlFor="release-reason"
              className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] block"
            >
              دلیل یا یادداشت مجوز آزادسازی (اختیاری)
            </label>
            <Input
              id="release-reason"
              aria-label="دلیل مجوز شروع تولید"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="دلیل شروع کار یا یادداشت مدیر"
              className="mt-1 h-10 text-[13px] rounded-[12px]"
            />
          </div>

          {/* گروه چت اختصاصی پروژه */}
          <div className="rounded-[12px] border border-[#007aff]/20 bg-[#007aff]/5 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#1d1d1f] dark:text-white">
                <MessageSquare className="size-3.5 text-[#007aff]" />
                <span>گروه چت اختصاصی پروژه</span>
              </div>
              <button
                type="button"
                onClick={() => setShowMemberPicker((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#007aff] hover:underline cursor-pointer"
              >
                <Users className="size-3" />
                <span>
                  {extraMemberIds.length > 0
                    ? `${toFa(extraMemberIds.length)} عضو اضافه`
                    : "افزودن همکار دیگر"}
                </span>
                {showMemberPicker ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
              </button>
            </div>
            <p className="text-[11px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
              با ورود سفارش به خط تولید، گروهی با نام همین سفارش، اطلاعات کامل پروژه و اعضای درگیر ایستگاه‌های مسیر به‌صورت خودکار ایجاد می‌شود.
            </p>
            {showMemberPicker && (
              <div className="max-h-36 overflow-y-auto rounded-[10px] border border-black/[0.08] bg-white p-2 space-y-1.5 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                {staffOptionsQuery.isLoading ? (
                  <p className="text-[11px] text-[#6e6e73]">در حال دریافت فهرست همکاران...</p>
                ) : (staffOptionsQuery.data ?? []).filter((u) => u.id !== user?.id).length === 0 ? (
                  <p className="text-[11px] text-[#6e6e73]">همکار دیگری یافت نشد.</p>
                ) : (
                  (staffOptionsQuery.data ?? [])
                    .filter((u) => u.id !== user?.id)
                    .map((staff) => {
                      const checked = extraMemberIds.includes(staff.id);
                      return (
                        <label
                          key={staff.id}
                          className="flex items-center gap-2 text-[12px] cursor-pointer py-0.5"
                        >
                          <Checkbox
                            checked={checked}
                            onCheckedChange={(val) => {
                              setExtraMemberIds((prev) =>
                                val
                                  ? [...new Set([...prev, staff.id])]
                                  : prev.filter((id) => id !== staff.id),
                              );
                            }}
                          />
                          <span className="font-medium text-[#1d1d1f] dark:text-white">
                            {staff.fullName}
                          </span>
                        </label>
                      );
                    })
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <BigActionButton
            type="button"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            انصراف
          </BigActionButton>
          <BigActionButton
            type="button"
            variant="primary"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate(undefined)}
          >
            {mutation.isPending ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : (
              <UserCheck className="size-4" />
            )}
            تأیید و ارسال به کارگاه
          </BigActionButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <OrderShortageProcurementDialog
      open={procurementOpen}
      onOpenChange={(nextOpen) => {
        setProcurementOpen(nextOpen);
        if (!nextOpen) {
          setReleaseError(null);
          void procurementQuery.refetch();
        }
      }}
      orderId={order?.id ?? null}
      orderCode={order?.code}
      customerName={order?.customerName}
      orderStatus={order?.status ?? "DRAFT"}
      onSuccess={(result) => {
        setReleaseError(null);
        void procurementQuery.refetch();
        if (result?.released) {
          onSuccess?.();
          onOpenChange(false);
        }
      }}
    />
    </>
  );
}
