"use client";

import React from "react";
import {
  Scissors,
  Layers,
  Ruler,
  Cpu,
  CircleDot,
  Triangle,
  Sparkles,
  Droplets,
  Wind,
  Paintbrush,
  Square,
  Wrench,
  PackageCheck,
  Truck,
  Home,
  Inbox,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import {
  getStationMeta,
  STATION_TONE_CLASSES,
  type StationTone,
} from "@/lib/workshop-stations";

const STATION_ICON_MAP: Record<string, LucideIcon> = {
  Scissors,
  Layers,
  Spline: Ruler,
  Ruler,
  Cpu,
  CircleDot,
  Triangle,
  Sparkles,
  Droplets,
  Wind,
  Paintbrush,
  Square,
  Wrench,
  PackageCheck,
  Truck,
  Home,
};

export interface ProdPageProps {
  title: string;
  helper?: string;
  icon?: LucideIcon;
  actions?: React.ReactNode;
  subnav?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  maxWidth?: "default" | "wide" | "full";
}

export function ProdPage({
  title,
  helper,
  icon,
  actions,
  subnav,
  children,
  className,
  maxWidth = "full",
}: ProdPageProps) {
  const widthClass =
    maxWidth === "default"
      ? "max-w-5xl mx-auto"
      : maxWidth === "wide"
        ? "max-w-[1440px] mx-auto"
        : "max-w-full";

  return (
    <div dir="rtl" className={cn("w-full space-y-4", widthClass, className)}>
      <PageHeader
        title={title}
        description={helper}
        icon={icon}
        actions={actions}
        subnav={subnav}
      />
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export interface ProdCardProps extends React.HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
  interactive?: boolean;
}

export function ProdCard({
  padding = "md",
  interactive = false,
  className,
  children,
  ...rest
}: ProdCardProps) {
  const padClass =
    padding === "none"
      ? ""
      : padding === "sm"
        ? "p-3"
        : padding === "lg"
          ? "p-6"
          : "p-4";

  return (
    <div
      {...rest}
      className={cn(
        "rounded-[16px] border border-black/[0.08] bg-white text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]",
        interactive &&
          "cursor-pointer transition-colors hover:border-[#007aff]/50 hover:bg-[#f5f9ff] dark:hover:bg-[#232329]",
        padClass,
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface ProdSectionProps {
  title: string;
  helper?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function ProdSection({
  title,
  helper,
  actions,
  children,
  className,
}: ProdSectionProps) {
  return (
    <section
      className={cn(
        "rounded-[16px] border border-black/[0.08] bg-white p-4 dark:border-white/[0.12] dark:bg-[#1c1c1e] sm:p-5",
        className,
      )}
    >
      <div className="mb-4 flex flex-col gap-2 border-b border-black/[0.06] pb-3 dark:border-white/[0.08] sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[16px] font-semibold text-[#1d1d1f] dark:text-white">
            {title}
          </h2>
          {helper ? (
            <p className="mt-0.5 text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
              {helper}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {actions}
          </div>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export interface StationChipProps {
  code?: string | null;
  showIcon?: boolean;
  short?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function StationChip({
  code,
  showIcon = true,
  short = false,
  size = "sm",
  className,
}: StationChipProps) {
  const meta = getStationMeta(code);
  const toneStyle = STATION_TONE_CLASSES[meta.tone];
  const Icon = STATION_ICON_MAP[meta.icon] ?? Layers;

  return (
    <span
      title={meta.helpFa}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[12px] border font-medium whitespace-nowrap",
        size === "sm"
          ? "px-2.5 py-1 text-[12px]"
          : "min-h-[36px] px-3 py-1.5 text-[13px]",
        toneStyle.badge,
        className,
      )}
    >
      {showIcon ? (
        <Icon className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
      ) : (
        <span className={cn("h-2 w-2 rounded-full", toneStyle.dot)} />
      )}
      <span>{short ? meta.shortFa : meta.nameFa}</span>
    </span>
  );
}

export interface BigActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger" | "success";
  size?: "md" | "lg";
}

export function BigActionButton({
  variant = "primary",
  size = "md",
  className,
  type = "button",
  disabled,
  children,
  ...rest
}: BigActionButtonProps) {
  const variantClass =
    variant === "primary"
      ? "bg-[#007aff] text-white border-[#007aff] hover:bg-[#0066d6]"
      : variant === "success"
        ? "bg-[#248a3d] text-white border-[#248a3d] hover:bg-[#1d7232]"
        : variant === "danger"
          ? "bg-[#d70015] text-white border-[#d70015] hover:bg-[#b50012]"
          : "bg-white text-[#1d1d1f] border-black/[0.14] hover:bg-[#f5f5f7] dark:bg-[#2c2c2e] dark:text-white dark:border-white/[0.16] dark:hover:bg-[#3a3a3c]";

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[12px] border px-4 font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#007aff]/40 disabled:cursor-not-allowed disabled:opacity-50",
        size === "lg" ? "h-12 text-[14px] px-5" : "h-11 text-[13px]",
        variantClass,
        className,
      )}
    >
      {children}
    </button>
  );
}

export interface StatPillProps {
  label: string;
  value: string | number;
  tone?: StationTone | "neutral" | "success" | "danger" | "warning" | "primary";
  className?: string;
}

export function StatPill({
  label,
  value,
  tone = "neutral",
  className,
}: StatPillProps) {
  const toneClass =
    tone === "primary"
      ? "border-[#007aff]/20 bg-[#007aff]/10 text-[#005ecb] dark:text-[#66b0ff]"
      : tone === "success"
        ? "border-[#248a3d]/20 bg-[#248a3d]/10 text-[#1d7232] dark:text-[#4cd964]"
        : tone === "danger"
          ? "border-[#d70015]/20 bg-[#d70015]/10 text-[#b80012] dark:text-[#ff6961]"
          : tone === "warning"
            ? "border-[#b25000]/20 bg-[#b25000]/10 text-[#9c4500] dark:text-[#ffb340]"
            : tone === "neutral"
              ? "border-black/[0.08] bg-[#f5f5f7] text-[#1d1d1f] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white"
              : STATION_TONE_CLASSES[tone].badge;

  return (
    <div
      className={cn(
        "inline-flex items-center gap-2 rounded-[12px] border px-3 py-1.5 text-[13px]",
        toneClass,
        className,
      )}
    >
      <span className="text-[12px] opacity-80">{label}</span>
      <span className="font-bold tabular-nums">{value}</span>
    </div>
  );
}

export interface ProdEmptyStateProps {
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function ProdEmptyState({
  title,
  description,
  action,
  className,
}: ProdEmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[16px] border border-dashed border-black/[0.14] bg-white px-6 py-10 text-center dark:border-white/[0.16] dark:bg-[#1c1c1e]",
        className,
      )}
    >
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#f5f5f7] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
        <Inbox className="h-6 w-6" />
      </div>
      <h3 className="text-[15px] font-semibold text-[#1d1d1f] dark:text-white">
        {title}
      </h3>
      <p className="mt-1 max-w-md text-[13px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
