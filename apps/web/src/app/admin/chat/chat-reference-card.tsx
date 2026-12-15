"use client";

import Link from "next/link";
import {
  Briefcase,
  Boxes,
  CalendarClock,
  Cog,
  ExternalLink,
  FolderKanban,
  Lock,
  MessageCircle,
  Package,
  Plus,
  Receipt,
  ShoppingBag,
} from "lucide-react";
import type { ChatReferenceEntityType, ChatReferenceItem } from "@/lib/api";
import { cn } from "@/lib/utils";

const ENTITY_META: Record<
  ChatReferenceEntityType,
  { label: string; icon: typeof Package; badgeClass: string }
> = {
  production_order: {
    label: "سفارش کارگاهی",
    icon: Package,
    badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25",
  },
  online_order: {
    label: "سفارش آنلاین",
    icon: ShoppingBag,
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/25",
  },
  crm_lead: {
    label: "پرونده CRM",
    icon: Briefcase,
    badgeClass: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/25",
  },
  customer: {
    label: "پرونده مشتری",
    icon: FolderKanban,
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/25",
  },
  sale_invoice: {
    label: "فاکتور فروش",
    icon: Receipt,
    badgeClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/25",
  },
  product: {
    label: "کالا / موجودی",
    icon: Boxes,
    badgeClass: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/25",
  },
  machine: {
    label: "دستگاه کارگاه",
    icon: Cog,
    badgeClass: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/25",
  },
  leave_request: {
    label: "درخواست مرخصی",
    icon: CalendarClock,
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/25",
  },
};

export function getReferenceEntityMeta(entityType: ChatReferenceEntityType) {
  return ENTITY_META[entityType] || ENTITY_META.production_order;
}

export function ChatReferenceCard({
  reference,
  isMe = false,
  isActiveTopic = false,
  onFocusTopic,
  onAttachReference,
}: {
  reference: ChatReferenceItem;
  isMe?: boolean;
  isActiveTopic?: boolean;
  onFocusTopic?: (ref: ChatReferenceItem) => void;
  onAttachReference?: (ref: ChatReferenceItem) => void;
}) {
  const info = getReferenceEntityMeta(reference.entityType);
  const Icon = info.icon;
  const isRestricted = reference.redacted === true || reference.canOpen === false || !reference.url;

  return (
    <div
      data-testid={`chat-reference-card-${reference.entityType}-${reference.entityId}`}
      className={cn(
        "rounded-xl border p-2.5 text-right transition-colors min-w-[220px] max-w-sm",
        isMe
          ? "bg-primary-foreground/12 border-primary-foreground/25 text-primary-foreground"
          : "bg-muted/45 border-border/80 text-foreground",
        isActiveTopic && "ring-1 ring-amber-400/70",
      )}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span
          className={cn(
            "inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-md border",
            isMe
              ? "bg-primary-foreground/15 text-primary-foreground border-primary-foreground/25"
              : info.badgeClass,
          )}
        >
          <Icon className="size-3 shrink-0" />
          <span>{info.label}</span>
        </span>
        <span
          className={cn(
            "font-mono text-[10px] font-bold px-1.5 py-0.5 rounded",
            isMe ? "bg-primary-foreground/15 text-primary-foreground" : "bg-card text-muted-foreground border border-border/70",
          )}
        >
          {reference.code}
        </span>
      </div>

      <p className="font-bold text-xs truncate">{reference.name}</p>

      {(reference.subtitle || reference.status || reference.meta) && (
        <div
          className={cn(
            "mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]",
            isMe ? "text-primary-foreground/80" : "text-muted-foreground",
          )}
        >
          {reference.subtitle && <span className="truncate">{reference.subtitle}</span>}
          {reference.status && (
            <span
              className={cn(
                "px-1.5 py-0.2 rounded font-semibold",
                isMe ? "bg-primary-foreground/15" : "bg-card border border-border/60 text-foreground/80",
              )}
            >
              {reference.status}
            </span>
          )}
          {reference.meta && <span className="font-mono">{reference.meta}</span>}
        </div>
      )}

      <div
        className={cn(
          "mt-2 pt-1.5 border-t flex items-center justify-between gap-1.5 text-[10px] font-bold",
          isMe ? "border-primary-foreground/20" : "border-border/60",
        )}
      >
        <div className="flex items-center gap-1">
          {!isRestricted && onFocusTopic && (
            <button
              type="button"
              onClick={() => onFocusTopic(reference)}
              className={cn(
                "inline-flex items-center gap-1 px-2 py-1 rounded-lg transition-colors cursor-pointer",
                isMe
                  ? "bg-primary-foreground/15 hover:bg-primary-foreground/25 text-primary-foreground"
                  : "bg-primary/10 hover:bg-primary/20 text-primary",
              )}
            >
              <MessageCircle className="size-3" />
              <span>گفتگو روی این مورد</span>
            </button>
          )}
          {!isRestricted && onAttachReference && (
            <button
              type="button"
              onClick={() => onAttachReference(reference)}
              title="ارجاع در پیام جدید"
              className={cn(
                "inline-flex items-center gap-1 px-1.5 py-1 rounded-lg transition-colors cursor-pointer",
                isMe
                  ? "hover:bg-primary-foreground/15 text-primary-foreground/90"
                  : "hover:bg-muted text-muted-foreground hover:text-foreground",
              )}
            >
              <Plus className="size-3" />
              <span>ارجاع</span>
            </button>
          )}
          {isRestricted && (
            <span
              className={cn(
                "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md",
                isMe ? "text-primary-foreground/80" : "text-muted-foreground",
              )}
            >
              <Lock className="size-3" />
              <span>بدون مجوز مشاهده سند</span>
            </span>
          )}
        </div>

        {!isRestricted && (
          <Link
            href={reference.url}
            className={cn(
              "inline-flex items-center gap-1 px-1.5 py-1 rounded-lg transition-colors",
              isMe
                ? "hover:bg-primary-foreground/15 text-primary-foreground/90"
                : "hover:bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            <span>مشاهده</span>
            <ExternalLink className="size-3" />
          </Link>
        )}
      </div>
    </div>
  );
}
