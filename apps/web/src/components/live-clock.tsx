"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * ساعت و تاریخ شمسیِ زنده.
 *
 * تا قبل از mount هیچ زمانی رندر نمی‌شود تا خطای hydration رخ ندهد و
 * جای خالی هم‌عرض برای جلوگیری از پرش چیدمان حفظ می‌شود.
 */
export function LiveClock({
  variant = "full",
  className,
}: {
  variant?: "full" | "compact";
  className?: string;
}) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const tick = setInterval(() => setNow(new Date()), 1000);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
  }, []);

  if (!now) {
    return (
      <div
        className={cn(
          "h-8 shrink-0 rounded-full",
          variant === "full" ? "w-44" : "w-24",
          className,
        )}
        aria-hidden
      />
    );
  }

  const time = new Intl.DateTimeFormat("fa-IR-u-ca-persian-nu-arabext", {
    hour: "2-digit",
    minute: "2-digit",
    second: variant === "full" ? "2-digit" : undefined,
    hour12: false,
  }).format(now);

  const date = new Intl.DateTimeFormat(
    "fa-IR-u-ca-persian-nu-arabext",
    variant === "full"
      ? { weekday: "short", day: "numeric", month: "long", year: "numeric" }
      : { month: "2-digit", day: "2-digit" },
  ).format(now);

  return (
    <div
      dir="rtl"
      className={cn(
        "flex h-8 shrink-0 items-center gap-2 rounded-full border border-[var(--separator)]/60 bg-[rgba(118,118,128,0.08)] px-2.5 leading-none select-none dark:bg-[rgba(118,118,128,0.16)]",
        className,
      )}
    >
      <Clock className="size-3.5 shrink-0 text-primary" />
      <span className="text-[12.5px] font-semibold tabular-nums text-foreground">
        {time}
      </span>
      <span className="hidden h-3 w-px bg-[var(--separator)] sm:inline-block" aria-hidden />
      <span className="hidden text-[11px] font-medium tabular-nums text-muted-foreground sm:inline-block">
        {date}
      </span>
    </div>
  );
}
