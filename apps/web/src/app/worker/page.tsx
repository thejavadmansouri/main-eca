"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  ClipboardList,
  Factory,
  HardHat,
  Loader2,
  LogOut,
  MessageSquare,
  Moon,
  Package,
  Radio,
  Receipt,
  RefreshCw,
  Sun,
  Truck,
  UserCircle,
  Wallet,
} from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { useKioskOperatorStore } from "@/lib/kiosk-operator-store";
import { clearClientMediaCaches, logoutServer, startVoiceSession } from "@/lib/api";
import { getMyActiveShiftChecklists } from "@/lib/shift-checklists-api";
import { ApiException } from "@/lib/api-error-messages";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ProdCard } from "@/components/production";
import {
  ShiftChecklistRunnerModal,
  type ChecklistModalFilter,
} from "@/components/shift-checklists/ShiftChecklistRunnerModal";
import { useToast } from "@/hooks/use-toast";
import { useWorkerSession } from "./_context/worker-session";

export default function WorkerHomePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, logout } = useAuthStore();
  const { toast } = useToast();
  const { sessionId, setSessionId } = useWorkerSession();
  const [starting, setStarting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [checklistModalOpen, setChecklistModalOpen] = React.useState(false);
  const [checklistFilter, setChecklistFilter] =
    React.useState<ChecklistModalFilter>("SHIFT_START");
  const [isLogoutFlow, setIsLogoutFlow] = React.useState(false);

  const checklistsQuery = useQuery({
    queryKey: ["shift-checklists-my-active", "MOBILE", "", user?.id ?? "anon"],
    queryFn: () => getMyActiveShiftChecklists({ deviceType: "MOBILE" }),
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    retry: false,
  });
  const checklistData = checklistsQuery.data;

  React.useEffect(() => {
    if (!sessionId || !checklistData?.summary || checklistData.summary.pendingStart <= 0) return;
    if (typeof window === "undefined") return;
    const key = `kardo_worker_sc_start_${checklistData.workDate}_${checklistData.actor?.actorKey ?? ""}`;
    if (window.sessionStorage.getItem(key) === "1") return;
    window.sessionStorage.setItem(key, "1");
    setChecklistFilter("SHIFT_START");
    setIsLogoutFlow(false);
    setChecklistModalOpen(true);
  }, [sessionId, checklistData]);

  async function handleStartShift() {
    setError(null);
    setStarting(true);
    try {
      const s = await startVoiceSession({});
      setSessionId(s.id);
      toast({
        title: "شیفت کاری فعال شد",
        description: "شروع کار شما با موفقیت ثبت شد.",
      });
      const refreshed = await checklistsQuery.refetch();
      if ((refreshed.data?.summary.pendingStart ?? 0) > 0) {
        setChecklistFilter("SHIFT_START");
        setIsLogoutFlow(false);
        setChecklistModalOpen(true);
      }
    } catch (e) {
      const msg = e instanceof ApiException ? e.message : "خطا در ثبت شیفت";
      setError(msg);
      toast({ variant: "destructive", title: "خطا", description: msg });
    } finally {
      setStarting(false);
    }
  }

  async function executeLogout() {
    try {
      await logoutServer();
    } catch {
      /* اگر سرور در دسترس نباشد خروج محلی روی تبلت مشترک همچنان انجام می‌شود. */
    }
    setSessionId(null);
    queryClient.clear();
    clearClientMediaCaches();
    useKioskOperatorStore.getState().clear();
    logout();
    router.replace("/login");
  }

  function handleLogout() {
    if ((checklistData?.summary?.pendingEnd ?? 0) > 0) {
      setChecklistFilter("SHIFT_END");
      setIsLogoutFlow(true);
      setChecklistModalOpen(true);
      return;
    }
    void executeLogout();
  }

  const shortId = sessionId ? sessionId.slice(0, 8) : null;

  return (
    <div
      dir="rtl"
      className="flex flex-1 flex-col min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#000000] dark:text-[#f5f5f7] font-sans pb-8"
    >
      {/* ───────────────────────── هدر مشخصات همکار ───────────────────────── */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-black/[0.08] bg-white px-4 py-3 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
        <Link href="/admin/profile" className="flex items-center gap-3 group text-start min-w-0">
          <div className="flex size-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 border border-[#007aff]/20 text-[#007aff] font-bold text-[15px] shrink-0">
            {user?.fullName?.charAt(0) || user?.username?.charAt(0) || "ک"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold text-[#1d1d1f] dark:text-white group-hover:text-[#007aff] transition-colors">
              {user?.fullName ?? user?.username ?? "همکار انبار و کارگاه"}
            </p>
            <div className="flex items-center gap-1.5 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
              <span className="size-2 rounded-full bg-[#248a3d]" />
              <span>پنل کارگاه و پرسنل</span>
            </div>
          </div>
        </Link>

        <div className="flex items-center gap-1">
          <Link
            href="/admin/chat"
            className="flex size-11 items-center justify-center rounded-[12px] text-[#6e6e73] hover:text-[#007aff] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            title="پیام‌رسان"
            aria-label="پیام‌رسان"
          >
            <MessageSquare className="size-5" />
          </Link>
          <Link
            href="/admin/inbox"
            className="flex size-11 items-center justify-center rounded-[12px] text-[#6e6e73] hover:text-[#007aff] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            title="اعلان‌ها و کارها"
            aria-label="اعلان‌ها و کارها"
          >
            <Bell className="size-5" />
          </Link>
          <Link
            href="/admin/profile"
            className="flex size-11 items-center justify-center rounded-[12px] text-[#6e6e73] hover:text-[#007aff] hover:bg-[#f5f5f7] dark:hover:bg-[#2c2c2e] transition-colors"
            title="حساب و حقوق من"
            aria-label="حساب و حقوق من"
          >
            <UserCircle className="size-5" />
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 rounded-[12px] text-[#6e6e73] hover:text-[#d70015] hover:bg-[#d70015]/10 transition-colors"
            onClick={handleLogout}
            aria-label="خروج از حساب"
            title="خروج از حساب"
          >
            <LogOut className="size-5" />
          </Button>
        </div>
      </header>

      {/* ───────────────────────── بدنه اصلی ───────────────────────── */}
      <main className="flex flex-1 flex-col gap-4 p-4 max-w-3xl w-full mx-auto">
        {error ? (
          <Alert variant="destructive" className="rounded-[16px]">
            <AlertCircle className="size-4" />
            <AlertTitle>خطا</AlertTitle>
            <AlertDescription className="text-[13px]">{error}</AlertDescription>
          </Alert>
        ) : null}

        {/* بنر وضعیت شیفت */}
        <ProdCard padding="sm" className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[13px]">
            <Radio className="size-4 text-[#248a3d]" />
            <span className="text-[#6e6e73] dark:text-[#a1a1a6]">وضعیت:</span>
            <span className="font-semibold text-[#1d1d1f] dark:text-white">
              {sessionId ? "شیفت کاری فعال" : "آماده به کار"}
            </span>
          </div>

          {sessionId ? (
            <Badge variant="outline" className="font-mono text-[12px] rounded-[10px]">
              {shortId}
            </Badge>
          ) : (
            <Button
              variant="outline"
              onClick={handleStartShift}
              disabled={starting}
              className="min-h-[44px] px-4 text-[13px] font-semibold rounded-[12px] gap-1.5 border-[#007aff]/30 text-[#007aff] hover:bg-[#007aff]/10"
            >
              {starting ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              ثبت شروع شیفت
            </Button>
          )}
        </ProdCard>

        {checklistData?.summary && checklistData.summary.total > 0 && (
          <ProdCard padding="sm" className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-bold">
                <ClipboardCheck className="size-4 text-[#007aff]" />
                <span>چک‌لیست‌های شیفت امروز</span>
              </div>
              <span className="text-[11px] font-semibold text-[#6e6e73] tabular-nums">
                {toFa(checklistData.summary.completed)} از{" "}
                {toFa(checklistData.summary.total)} تکمیل
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setChecklistFilter("SHIFT_START");
                  setIsLogoutFlow(false);
                  setChecklistModalOpen(true);
                }}
                className={cn(
                  "flex min-h-[48px] items-center justify-between rounded-[12px] border px-3 py-2 text-[12px] font-semibold transition-colors",
                  checklistData.summary.totalStart > 0 &&
                    checklistData.summary.pendingStart === 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                    : "border-amber-500/30 bg-amber-500/10 text-amber-800",
                )}
              >
                <span className="flex items-center gap-1.5">
                  {checklistData.summary.totalStart > 0 &&
                  checklistData.summary.pendingStart === 0 ? (
                    <CheckCircle2 className="size-4" />
                  ) : (
                    <Sun className="size-4" />
                  )}
                  شروع شیفت
                </span>
                <span className="text-[11px] tabular-nums">
                  {checklistData.summary.pendingStart > 0
                    ? `${toFa(checklistData.summary.pendingStart)} مانده`
                    : "تکمیل"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setChecklistFilter("SHIFT_END");
                  setIsLogoutFlow(false);
                  setChecklistModalOpen(true);
                }}
                className={cn(
                  "flex min-h-[48px] items-center justify-between rounded-[12px] border px-3 py-2 text-[12px] font-semibold transition-colors",
                  checklistData.summary.totalEnd > 0 &&
                    checklistData.summary.pendingEnd === 0
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700"
                    : "border-indigo-500/30 bg-indigo-500/10 text-indigo-700",
                )}
              >
                <span className="flex items-center gap-1.5">
                  {checklistData.summary.totalEnd > 0 &&
                  checklistData.summary.pendingEnd === 0 ? (
                    <CheckCircle2 className="size-4" />
                  ) : (
                    <Moon className="size-4" />
                  )}
                  پایان شیفت
                </span>
                <span className="text-[11px] tabular-nums">
                  {checklistData.summary.pendingEnd > 0
                    ? `${toFa(checklistData.summary.pendingEnd)} مانده`
                    : "تکمیل"}
                </span>
              </button>
            </div>
          </ProdCard>
        )}

        {/* کارهای روزانه کارگاه و تولید */}
        <h2 className="text-[13px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] px-1">
          کارهای کارگاه و انبار
        </h2>

        {/* کارت اصلی ۱: تایید مراحل ساخت و ایستگاه‌های کارگاه */}
        <Link
          href="/worker/production"
          className="group block min-h-[76px] rounded-[16px] border-2 border-[#248a3d]/40 bg-white p-4 transition-colors hover:border-[#248a3d] dark:bg-[#1c1c1e]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 items-center justify-center rounded-[12px] bg-[#248a3d] text-white shrink-0">
                <Factory className="size-6" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                    ایستگاه‌های تولید و ساخت
                  </h3>
                  <span className="rounded-[10px] bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                    همه ۱۵ ایستگاه
                  </span>
                </div>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  مشاهده کارهای ایستگاه، ثبت پیشرفت برش، نوار لبه، سی‌ان‌سی، مونتاژ، رنگ و بسته‌بندی
                </p>
              </div>
            </div>
            <ChevronLeft className="size-5 text-[#6e6e73] group-hover:text-[#248a3d] shrink-0" />
          </div>
        </Link>

        {/* کارت ۲: تحویل و تایید ورود بار */}
        <Link
          href="/worker/inbound"
          className="group block min-h-[72px] rounded-[16px] border border-black/[0.08] bg-white p-4 transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff] shrink-0">
                <Truck className="size-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
                  تایید ورود بار به انبار
                </h3>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  بررسی بارنامه، کنترل سلامت کالا و تایید تخلیه در انبار
                </p>
              </div>
            </div>
            <ChevronLeft className="size-5 text-[#6e6e73] group-hover:text-[#007aff] shrink-0" />
          </div>
        </Link>

        {/* کارت ۳: کارهای اعزام و نصب */}
        <Link
          href="/worker/installations"
          className="group block min-h-[72px] rounded-[16px] border border-black/[0.08] bg-white p-4 transition-colors hover:border-[#b25000]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 items-center justify-center rounded-[12px] bg-[#b25000]/10 text-[#b25000] shrink-0">
                <HardHat className="size-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
                  برنامه اعزام و نصب در محل
                </h3>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  آدرس و تماس مشتری، شروع نصب و ثبت تحویل نهایی
                </p>
              </div>
            </div>
            <ChevronLeft className="size-5 text-[#6e6e73] group-hover:text-[#b25000] shrink-0" />
          </div>
        </Link>

        {/* کارت ۴: اسکن بارکد قفسه‌گذاری */}
        <Link
          href="/worker/scan"
          className="group block min-h-[72px] rounded-[16px] border border-black/[0.08] bg-white p-4 transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 items-center justify-center rounded-[12px] bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-white shrink-0">
                <Package className="size-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
                  اسکن کالا و چیدمان قفسه
                </h3>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  ثبت بارکد کالاها و مشخص کردن جای دقیق در قفسه‌های انبار
                </p>
              </div>
            </div>
            <ChevronLeft className="size-5 text-[#6e6e73] shrink-0" />
          </div>
        </Link>

        {/* کارت ۵: شمارش انبار */}
        <Link
          href="/worker/count"
          className="group block min-h-[72px] rounded-[16px] border border-black/[0.08] bg-white p-4 transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="flex size-12 items-center justify-center rounded-[12px] bg-[#f5f5f7] text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-white shrink-0">
                <ClipboardList className="size-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
                  شمارش و انبارگردانی
                </h3>
                <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6] leading-relaxed">
                  شمارش موجودی قفسه‌ها و ثبت اختلاف‌ها
                </p>
              </div>
            </div>
            <ChevronLeft className="size-5 text-[#6e6e73] shrink-0" />
          </div>
        </Link>

        {/* امور پرسنلی */}
        <h2 className="text-[13px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6] px-1 pt-2">
          امور پرسنلی و حقوق
        </h2>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Link
            href="/worker/leaves"
            className="flex min-h-[64px] items-center gap-3 rounded-[16px] border border-black/[0.08] bg-white p-3.5 transition-colors hover:border-[#248a3d]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
          >
            <div className="flex size-11 items-center justify-center rounded-[12px] bg-[#248a3d]/10 text-[#248a3d] shrink-0">
              <CalendarDays className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white truncate">
                مرخصی و کاردکس
              </h3>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                درخواست مرخصی ساعتی و روزانه
              </p>
            </div>
          </Link>

          <Link
            href="/worker/advances"
            className="flex min-h-[64px] items-center gap-3 rounded-[16px] border border-black/[0.08] bg-white p-3.5 transition-colors hover:border-[#b25000]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
          >
            <div className="flex size-11 items-center justify-center rounded-[12px] bg-[#b25000]/10 text-[#b25000] shrink-0">
              <Wallet className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white truncate">
                درخواست مساعده
              </h3>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                ثبت تقاضای مساعده حقوق
              </p>
            </div>
          </Link>

          <Link
            href="/admin/profile?tab=contract"
            className="flex min-h-[64px] items-center gap-3 rounded-[16px] border border-black/[0.08] bg-white p-3.5 transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
          >
            <div className="flex size-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff] shrink-0">
              <Receipt className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white truncate">
                حکم و فیش حقوق
              </h3>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                مشاهده جزئیات حقوق و مزایا
              </p>
            </div>
          </Link>

          <Link
            href="/admin/chat"
            className="flex min-h-[64px] items-center gap-3 rounded-[16px] border border-black/[0.08] bg-white p-3.5 transition-colors hover:border-[#007aff]/50 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
          >
            <div className="flex size-11 items-center justify-center rounded-[12px] bg-[#007aff]/10 text-[#007aff] shrink-0">
              <MessageSquare className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white truncate">
                پیام‌رسان کارگاه
              </h3>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6] truncate">
                گفت‌وگوی مستقیم با دفتر و مدیر
              </p>
            </div>
          </Link>
        </div>

        {user && ["ADMIN", "MANAGER"].includes(user.role) && (
          <div className="pt-3 text-center">
            <Link
              href="/admin"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[12px] border border-black/[0.12] bg-white px-4 text-[13px] font-semibold text-[#1d1d1f] hover:bg-[#f5f5f7] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
            >
              <span>رفتن به پنل مدیریت</span>
              <ArrowRight className="size-4 rotate-180" />
            </Link>
          </div>
        )}
      </main>

      {checklistData && (
        <ShiftChecklistRunnerModal
          open={checklistModalOpen}
          onOpenChange={setChecklistModalOpen}
          workDate={checklistData.workDate}
          actorName={checklistData.actor.actorName}
          deviceType="MOBILE"
          triggerFilter={checklistFilter}
          checklists={checklistData.checklists}
          onCompletedAndContinue={
            isLogoutFlow ? () => void executeLogout() : undefined
          }
          continueLabel={isLogoutFlow ? "خروج بدون تکمیل" : undefined}
        />
      )}
    </div>
  );
}
