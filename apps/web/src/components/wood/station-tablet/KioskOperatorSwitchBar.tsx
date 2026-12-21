"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, KeyRound, Loader2, LogOut, RefreshCw, Search, UserCheck } from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { KIOSK_EXPIRY_WARNING_MS, useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { listKioskOperators, verifyKioskPin, type KioskOperatorOption } from "@/lib/api";
import { ApiException } from "@/lib/api-error-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/**
 * انتخابگر سریع اپراتور با پین ۴ تا ۶ رقمی روی تبلت مشترک کارگاه (DEC-02).
 * بدون قطع نشست حساب ایستگاه، هویت اپراتور فعلی را امضاشده در هدر X-Operator-Token ثبت می‌کند.
 */
export function KioskOperatorSwitchBar({
  fallbackLabel: _fallbackLabel,
  onRequestEndShift,
}: {
  fallbackLabel?: string;
  onRequestEndShift?: () => boolean;
}) {
  const queryClient = useQueryClient();
  const invalidateWorkshopQueries = React.useCallback(() => {
    void Promise.all(
      [
        "active-work-sessions",
        "wood-station-queue",
        "wood-station-history",
        "station-batch-review",
        "production-matrix",
        "shopfloor-matrix",
        "cutting-list",
        "shift-checklists-my-active",
      ].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
  }, [queryClient]);

  const currentUser = useAuthStore((s) => s.user);
  const stationUserId = currentUser?.id ?? null;
  const [nowMs, setNowMs] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const kioskState = useKioskOperatorStore();
  const expiresAtMs = kioskState.expiresAt ? Date.parse(kioskState.expiresAt) : NaN;
  const isSameStation = Boolean(
    stationUserId && kioskState.stationUserId === stationUserId,
  );
  const activeOperator =
    isSameStation &&
    kioskState.operatorToken &&
    Number.isFinite(expiresAtMs) &&
    expiresAtMs > nowMs
      ? kioskState.operator
      : null;
  const expiredOperator =
    !activeOperator && isSameStation
      ? kioskState.expiredOperator ??
        (kioskState.operator && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs
          ? kioskState.operator
          : null)
      : null;
  const remainingMinutes =
    activeOperator && Number.isFinite(expiresAtMs)
      ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 60_000))
      : null;
  const isExpiringSoon =
    activeOperator !== null &&
    Number.isFinite(expiresAtMs) &&
    expiresAtMs - nowMs > 0 &&
    expiresAtMs - nowMs <= KIOSK_EXPIRY_WARNING_MS;

  const setOperatorSession = useKioskOperatorStore((s) => s.setOperatorSession);
  const clearOperator = useKioskOperatorStore((s) => s.clear);

  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState("");
  const [selected, setSelected] = React.useState<KioskOperatorOption | null>(null);
  const [pin, setPin] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const operatorsQ = useQuery({
    queryKey: ["kiosk-operators", stationUserId],
    queryFn: () =>
      typeof listKioskOperators === "function"
        ? listKioskOperators()
        : Promise.resolve([]),
    enabled: open && Boolean(stationUserId),
    staleTime: 60_000,
    retry: false,
  });

  const filtered = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = operatorsQ.data ?? [];
    if (!q) return list;
    return list.filter(
      (op) =>
        op.fullName.toLowerCase().includes(q) ||
        op.personnelCode.toLowerCase().includes(q) ||
        (op.departmentName ?? "").toLowerCase().includes(q),
    );
  }, [operatorsQ.data, search]);

  const handleDigit = (d: string) => {
    setErrorMsg(null);
    setPin((prev) => (prev.length < 6 ? `${prev}${d}` : prev));
  };

  const handleBackspace = () => {
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  };

  const handleConfirm = async () => {
    if (!selected || !stationUserId) return;
    if (!/^\d{4,6}$/.test(pin)) {
      setErrorMsg("پین باید بین ۴ تا ۶ رقم باشد.");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await verifyKioskPin({
        employeeId: selected.employeeId,
        pin,
      });
      setOperatorSession({
        stationUserId,
        operatorToken: res.operatorToken,
        expiresAt: res.expiresAt,
        operator: res.operator,
      });
      invalidateWorkshopQueries();
      setOpen(false);
      setSelected(null);
      setPin("");
      setSearch("");
    } catch (e) {
      setErrorMsg(
        e instanceof ApiException
          ? e.message
          : "تأیید پین اپراتور ناموفق بود. دوباره تلاش کنید.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const displayName = activeOperator
    ? activeOperator.fullName?.trim() ||
      activeOperator.personnelCode?.trim() ||
      "هویت نامشخص"
    : currentUser?.fullName?.trim() ||
      currentUser?.username?.trim() ||
      "هویت نامشخص";

  return (
    <>
      <button
        type="button"
        data-testid="kiosk-operator-switch-btn"
        onClick={() => {
          setErrorMsg(null);
          setPin("");
          setOpen(true);
        }}
        className={cn(
          "inline-flex min-h-[40px] items-center gap-2 rounded-[12px] border px-3 py-1.5 text-[13px] font-medium transition-colors cursor-pointer",
          expiredOperator
            ? "border-rose-500/60 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            : isExpiringSoon
              ? "border-amber-500/60 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              : activeOperator
                ? "border-[#248a3d]/40 bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
                : "border-black/[0.08] bg-[#f5f5f7] text-[#1d1d1f] hover:border-[#007aff]/40 dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#f5f5f7]",
        )}
        title="تغییر سریع اپراتور فعال روی تبلت مشترک"
      >
        {expiredOperator || isExpiringSoon ? (
          <AlertTriangle className="h-4 w-4 shrink-0" />
        ) : (
          <UserCheck className="h-4 w-4 shrink-0 text-[#007aff]" />
        )}
        <span className="max-w-[160px] truncate">
          {expiredOperator
            ? `تمدید پین: ${expiredOperator.fullName?.trim() || expiredOperator.personnelCode?.trim() || "اپراتور"}`
            : displayName}
        </span>
        {activeOperator && isExpiringSoon && remainingMinutes !== null && (
          <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium">
            {remainingMinutes} دقیقه
          </span>
        )}
        {activeOperator && !isExpiringSoon && (
          <span className="rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-mono text-[#1d7232] dark:bg-black/30 dark:text-[#4cd964]">
            {activeOperator.personnelCode}
          </span>
        )}
        <KeyRound className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle>انتخاب اپراتور فعال روی تبلت مشترک</DialogTitle>
            <DialogDescription>
              بدون خروج از حساب ایستگاه، با انتخاب نام و وارد کردن پین ۴ تا ۶ رقمی هویت خود را فعال کنید.
            </DialogDescription>
          </DialogHeader>

          {expiredOperator && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
              <span>
                اعتبار پین <strong>{expiredOperator.fullName}</strong> تمام شده است؛ برای ادامه ثبت عملیات، دوباره پین وارد کنید یا نوبت را پایان دهید.
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 shrink-0 gap-1 text-rose-700 hover:text-rose-800"
                onClick={() => {
                  if (onRequestEndShift?.()) {
                    setOpen(false);
                    return;
                  }
                  clearOperator();
                  invalidateWorkshopQueries();
                  setSelected(null);
                  setPin("");
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>پایان نوبت</span>
              </Button>
            </div>
          )}

          {activeOperator && (
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs">
              <span>
                اپراتور فعال: <strong>{activeOperator.fullName}</strong> ({activeOperator.personnelCode})
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1 text-rose-600 hover:text-rose-700"
                onClick={() => {
                  if (onRequestEndShift?.()) {
                    setOpen(false);
                    return;
                  }
                  clearOperator();
                  invalidateWorkshopQueries();
                  setSelected(null);
                  setPin("");
                }}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>پایان نوبت</span>
              </Button>
            </div>
          )}

          {!selected ? (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجوی نام یا کد پرسنلی..."
                  className="ps-9"
                />
              </div>

              {operatorsQ.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال دریافت فهرست اپراتورها...</span>
                </div>
              ) : operatorsQ.isError ? (
                <div className="space-y-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-center text-xs text-rose-700 dark:text-rose-300">
                  <p>دریافت فهرست اپراتورها ناموفق بود.</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => operatorsQ.refetch()}
                    className="gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>تلاش دوباره</span>
                  </Button>
                </div>
              ) : filtered.length === 0 ? (
                <div className="py-6 text-center text-xs text-muted-foreground">
                  اپراتوری با این مشخصات یافت نشد.
                </div>
              ) : (
                <div className="max-h-64 space-y-1.5 overflow-y-auto pe-1">
                  {filtered.map((op) => (
                    <button
                      key={op.employeeId}
                      type="button"
                      disabled={!op.hasKioskPin}
                      onClick={() => {
                        setSelected(op);
                        setPin("");
                        setErrorMsg(null);
                      }}
                      className={cn(
                        "flex min-h-[48px] w-full items-center justify-between rounded-xl border px-3 py-2 text-start text-xs transition-colors",
                        op.hasKioskPin
                          ? "border-border bg-card hover:border-primary/60 cursor-pointer"
                          : "border-border/50 bg-muted/40 opacity-60 cursor-not-allowed",
                      )}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-foreground">
                          {op.fullName}
                        </div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          کد {op.personnelCode}
                          {op.departmentName ? ` · ${op.departmentName}` : ""}
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-medium text-muted-foreground">
                        {op.hasKioskPin ? "ورود با پین" : "بدون پین"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between rounded-xl border bg-muted/40 px-3 py-2 text-xs">
                <div>
                  <div className="font-bold">{selected.fullName}</div>
                  <div className="text-[11px] text-muted-foreground">
                    کد پرسنلی: {selected.personnelCode}
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setSelected(null);
                    setPin("");
                    setErrorMsg(null);
                  }}
                >
                  تغییر فرد
                </Button>
              </div>

              <div className="rounded-xl border bg-background px-4 py-3 text-center font-mono text-2xl tracking-[0.5em]">
                {pin ? "•".repeat(pin.length) : "----"}
              </div>

              {errorMsg && (
                <p className="text-center text-xs font-medium text-rose-600">
                  {errorMsg}
                </p>
              )}

              <div className="grid grid-cols-3 gap-2" dir="ltr">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                  <Button
                    key={d}
                    type="button"
                    variant="outline"
                    className="h-12 text-lg font-bold"
                    onClick={() => handleDigit(d)}
                  >
                    {d}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 text-xs"
                  onClick={() => {
                    setPin("");
                    setErrorMsg(null);
                  }}
                >
                  پاک
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 text-lg font-bold"
                  onClick={() => handleDigit("0")}
                >
                  0
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 text-xs"
                  onClick={handleBackspace}
                >
                  حذف رقم
                </Button>
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setSelected(null)}
                >
                  بازگشت
                </Button>
                <Button
                  type="button"
                  disabled={submitting || pin.length < 4}
                  onClick={handleConfirm}
                  className="min-h-[44px] flex-1"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "تأیید و فعال‌سازی اپراتور"
                  )}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
