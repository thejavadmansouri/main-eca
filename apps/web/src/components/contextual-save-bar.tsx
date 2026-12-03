"use client";

import * as React from "react";
import { AlertCircle, Check, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface ContextualSaveBarProps {
  visible?: boolean;
  isDirty?: boolean;
  message?: string;
  saveLabel?: string;
  discardLabel?: string;
  isSaving?: boolean;
  onSave: () => void | Promise<void>;
  onDiscard: () => void;
  className?: string;
  extraActions?: React.ReactNode;
}

/**
 * نوار ذخیره شناور و زمینه-محور (Shopify Polaris ContextualSaveBar)
 * فقط زمانی که فرم تغییر کرده باشد (isDirty === true) در بالای صفحه نمایش داده می‌شود.
 */
export function ContextualSaveBar({
  visible,
  isDirty,
  message = "تغییرات ذخیره‌نشده دارید",
  saveLabel = "ذخیره تغییرات",
  discardLabel = "انصراف",
  isSaving = false,
  onSave,
  onDiscard,
  className,
  extraActions,
}: ContextualSaveBarProps) {
  const isShown = visible ?? isDirty ?? false;
  if (!isShown) return null;

  return (
    <aside
      aria-label="نوار ذخیره تغییرات"
      className={cn(
        "sticky top-2 z-50 mx-auto w-full max-w-5xl px-3 transition-all duration-300 animate-in fade-in slide-in-from-top-4",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900/95 dark:bg-slate-950/95 px-4 py-2.5 text-white shadow-2xl backdrop-blur-md border border-slate-700/80 ring-1 ring-white/10">
        <div className="flex items-center gap-2.5">
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-400">
            <AlertCircle className="size-4" />
          </div>
          <span className="text-xs font-bold tracking-tight text-slate-100 sm:text-sm">
            {message}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {extraActions}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onDiscard}
            disabled={isSaving}
            className="h-8 gap-1.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="size-3.5" />
            <span>{discardLabel}</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={onSave}
            disabled={isSaving}
            className="h-8 gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-bold text-white shadow-md hover:bg-emerald-500 active:scale-95 transition-all"
          >
            {isSaving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Check className="size-3.5 stroke-[2.5]" />
            )}
            <span>{saveLabel}</span>
          </Button>
        </div>
      </div>
    </aside>
  );
}
