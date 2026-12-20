"use client";

import * as React from "react";
import { Loader2, Inbox, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function LoadingState({
  label = "در حال بارگذاری...",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-16 text-muted-foreground",
        className
      )}
    >
      <Loader2 className="h-7 w-7 animate-spin text-primary" />
      <p className="text-[13px]">{label}</p>
    </div>
  );
}

export function EmptyState({
  title = "موردی یافت نشد",
  description,
  icon: Icon = Inbox,
  action,
  className,
}: {
  title?: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-[18px] border border-[var(--separator)] bg-card py-16 text-center shadow-xs",
        className
      )}
    >
      <div className="rounded-full bg-muted p-4">
        <Icon className="h-8 w-8 text-muted-foreground" />
      </div>
      <div>
        <p className="font-medium">{title}</p>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function ErrorState({
  message = "خطا در بارگذاری اطلاعات",
  error,
  onRetry,
  className,
}: {
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  const status = (error as { status?: number } | null)?.status;
  const isForbidden = status === 403;
  const resolvedMessage = isForbidden
    ? "شما مجوز مشاهده این بخش را ندارید."
    : message;

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-3 rounded-[18px] border border-destructive/25 bg-[var(--apple-red-tint)] py-12 text-center",
        className
      )}
    >
      <div className="rounded-full bg-destructive/10 p-4">
        <AlertTriangle className="h-8 w-8 text-destructive" />
      </div>
      <p className="max-w-md text-sm text-destructive">{resolvedMessage}</p>
      {onRetry && !isForbidden ? (
        <Button variant="outline" size="sm" onClick={onRetry}>
          تلاش مجدد
        </Button>
      ) : null}
    </div>
  );
}
