"use client";

import * as React from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";

import { formatPhoneFa, toFa } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ContactPhoneDisplayProps {
  phone?: string | null;
  extraCount?: number;
  className?: string;
  compact?: boolean;
}

/**
 * نمایش استاندارد شماره تماس در جدول‌ها و کارت‌های RTL:
 * خود کانتینر در تراز راست‌به‌چپ می‌ماند تا زیر ستون «تلفن همراه» بنشیند،
 * و تنها متن شماره با `dir="ltr"` رندر می‌شود تا ارقام برعکس نشوند.
 */
export function ContactPhoneDisplay({
  phone,
  extraCount = 0,
  className,
  compact = false,
}: ContactPhoneDisplayProps) {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  if (!phone || !phone.trim()) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      toast.success("شماره تماس کپی شد");
    } catch {
      toast.error("کپی شماره انجام نشد");
    }
  };

  return (
    <div className={cn("inline-flex items-center gap-1.5 group/phone", className)}>
      <span
        dir="ltr"
        className={cn(
          "inline-block font-mono tabular-nums tracking-wide text-foreground/85",
          compact ? "text-[11px]" : "text-xs"
        )}
      >
        {formatPhoneFa(phone)}
      </span>

      {extraCount > 0 && (
        <span
          className="rounded bg-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums"
          title={`${toFa(extraCount)} شماره دیگر`}
        >
          +{toFa(extraCount)}
        </span>
      )}

      <button
        type="button"
        onClick={handleCopy}
        title="کپی شماره تماس"
        aria-label="کپی شماره تماس"
        className={cn(
          "inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
          compact ? "opacity-80 group-hover/phone:opacity-100" : "opacity-60 group-hover/phone:opacity-100"
        )}
      >
        {copied ? (
          <Check className="size-3 text-emerald-600" />
        ) : (
          <Copy className="size-3" />
        )}
      </button>
    </div>
  );
}
