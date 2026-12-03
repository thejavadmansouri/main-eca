"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  icon: Icon,
  actions,
  className,
  compact,
}: {
  title: React.ReactNode;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  actions?: React.ReactNode;
  className?: string;
  /**
   * صفحه داخلِ صفحه‌ی دیگری (مثلاً یک تبِ کارتابل) رندر شده: عنوان و توضیح را
   * میزبان می‌گوید، پس فقط دکمه‌ها می‌مانند. بدون این، دو سرتیتر روی هم می‌نشیند.
   */
  compact?: boolean;
}) {

  if (compact) {
    // چیزی برای نشان‌دادن نیست اگر دکمه‌ای هم نباشد.
    if (!actions) return null;
    return (
      <div className={cn("flex flex-wrap items-center justify-end gap-2", className)}>
        {actions}
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <div className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--apple-blue-tint)] text-primary">
            <Icon className="size-5" />
          </div>
        ) : null}
        <div>
          <h1 className="text-[22px] font-bold leading-tight tracking-[-0.02em] text-foreground">
            {title}
          </h1>
          {description ? (
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>
      {actions ? <div className="flex min-w-0 flex-wrap items-center gap-2 [&>div]:max-w-full [&>div.flex]:flex-wrap">{actions}</div> : null}
    </div>
  );
}
