"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  PlayCircle,
  HelpCircle,
  LayoutDashboard,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { toFa } from "@/lib/format";

interface OnboardingHeaderProps {
  completedStepsCount: number;
  totalStepsCount: number;
  primaryActionLabel: string;
  primaryActionHref?: string;
  onPrimaryActionClick?: () => void;
  isAllReady: boolean;
  onDismiss: () => void;
}

export function OnboardingHeader({
  completedStepsCount,
  totalStepsCount,
  primaryActionLabel,
  primaryActionHref,
  onPrimaryActionClick,
  isAllReady,
  onDismiss,
}: OnboardingHeaderProps) {
  const router = useRouter();
  const progressPercent = Math.round((completedStepsCount / totalStepsCount) * 100);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/80 bg-linear-to-b from-card via-card to-muted/30 p-5 sm:p-7 shadow-xs">
      {/* هدر بالایی: عنوان و خروج به داشبورد */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Sparkles className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
                  راه‌اندازی کاردو
                </h1>
                <Badge
                  variant={isAllReady ? "default" : "outline"}
                  className={
                    isAllReady
                      ? "bg-emerald-600 text-white hover:bg-emerald-600"
                      : "border-amber-500/40 text-amber-600 bg-amber-500/10 font-bold"
                  }
                >
                  {isAllReady ? "آماده ثبت سفارش" : "چک‌لیست شروع کارگاه"}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm font-medium text-muted-foreground mt-0.5">
                دور یک سؤال اساسی: <strong className="text-foreground font-bold">«برای اولین سفارش چه چیزی کم دارم؟»</strong>
              </p>
            </div>
          </div>
        </div>

        {/* دکمه‌های کنترل و بستن راهنما */}
        <div className="flex items-center gap-2 self-end sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={onDismiss}
            className="text-xs font-bold gap-1.5 h-9 hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            title="رفتن به داشبورد مدیریت و خروج موقت از صفحه راه‌اندازی"
          >
            <LayoutDashboard className="size-3.5" />
            ورود به داشبورد معمول
          </Button>
        </div>
      </div>

      {/* نوار پیشرفت و اقدام اصلی متناسب با وضعیت */}
      <div className="pt-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        <div className="md:col-span-7 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-foreground flex items-center gap-1.5">
              {isAllReady ? (
                <>
                  <CheckCircle2 className="size-4 text-emerald-600" />
                  تمام مراحل ضروری آماده است
                </>
              ) : (
                <>
                  <AlertTriangle className="size-4 text-amber-500" />
                  مراحل ضروری تا اولین سفارش:
                </>
              )}
            </span>
            <span className="font-mono font-bold text-muted-foreground">
              {toFa(completedStepsCount)} از {toFa(totalStepsCount)} تکمیل‌شده ({toFa(progressPercent)}٪)
            </span>
          </div>

          <Progress value={progressPercent} className="h-2.5 bg-muted" />

          <p className="text-[11px] text-muted-foreground">
            پیش از ثبت اولین سفارش، تعریف طرف‌حساب، تعیین حساب مقصد دریافت و دست‌کم یک انبار فعال ضروری است. هر زمان بخواهید می‌توانید از همین صفحه به داشبورد برگردید.
          </p>
        </div>

        {/* اقدام اصلی متناسب با وضعیت واقعی کارگاه */}
        <div className="md:col-span-5 flex flex-col sm:flex-row items-stretch md:items-center justify-end gap-2.5">
          {primaryActionHref ? (
            <Button
              asChild
              size="default"
              className={
                isAllReady
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm h-11 px-5 shadow-sm gap-2"
                  : "bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm h-11 px-5 shadow-sm gap-2"
              }
            >
              <Link href={primaryActionHref}>
                {isAllReady ? <PlayCircle className="size-4.5" /> : <Sparkles className="size-4.5" />}
                {primaryActionLabel}
                <ArrowLeft className="size-4" />
              </Link>
            </Button>
          ) : (
            <Button
              onClick={onPrimaryActionClick}
              size="default"
              className={
                isAllReady
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white font-black text-sm h-11 px-5 shadow-sm gap-2 cursor-pointer"
                  : "bg-primary hover:bg-primary/90 text-primary-foreground font-black text-sm h-11 px-5 shadow-sm gap-2 cursor-pointer"
              }
            >
              {isAllReady ? <PlayCircle className="size-4.5" /> : <Sparkles className="size-4.5" />}
              {primaryActionLabel}
              <ArrowLeft className="size-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
