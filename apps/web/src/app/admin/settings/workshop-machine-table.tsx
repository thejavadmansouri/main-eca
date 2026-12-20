"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronLeft,
  Pencil,
  Plus,
  Star,
  Trash2,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NumericInput } from "@/components/ui/numeric-input";
import { cn } from "@/lib/utils";

export type MachineTableKind = "cnc" | "vacuum" | "veneer" | "paint" | "sheet";

export interface MachineEntryRecord {
  widthMm: number;
  heightMm: number;
  labelFa?: string;
  isDefault?: boolean;
  isActive?: boolean;
  allowRotation?: boolean;
  oversizePerSideMm?: number;
  trimMm?: number;
  minWidthMm?: number;
  minHeightMm?: number;
  maxThicknessMm?: number;
  maxDrawDepthMm?: number;
  supportedOps?: string[];
  pressType?: "HOT" | "COLD" | "BOTH";
  doubleSidedCapable?: boolean;
  maxHeightClearanceMm?: number;
  finishTypes?: string[];
  thicknessMm?: number;
  allowedGrain?: "NONE" | "LENGTHWISE" | "WIDTHWISE" | "ANY";
  bendable?: boolean;
  verificationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  note?: string;
}

export interface MachinePreset {
  id: string;
  labelFa: string;
  widthMm: number;
  heightMm: number;
  oversizePerSideMm?: number;
  trimMm?: number;
  allowRotation?: boolean;
  pressType?: "HOT" | "COLD" | "BOTH";
}

export interface WorkshopMachineTableProps {
  kind: MachineTableKind;
  title: string;
  subtitle: string;
  entries: Record<string, MachineEntryRecord>;
  presets: readonly MachinePreset[];
  onChange: (next: Record<string, MachineEntryRecord>) => void;
  testIdPrefix: string;
  defaultOpen?: boolean;
  defaultOversizeMm?: number;
  defaultAllowRotation?: boolean;
}

const CNC_OP_OPTIONS: ReadonlyArray<{ id: string; labelFa: string }> = [
  { id: "CONTOUR", labelFa: "برش محیطی" },
  { id: "GROOVE", labelFa: "شیارزنی" },
  { id: "POCKET", labelFa: "حکاکی / پاکت" },
  { id: "FLUTED", labelFa: "شیار فلوت" },
  { id: "DOOR_FRAME", labelFa: "قاب درب" },
  { id: "CURVE", labelFa: "قوس و منحنی" },
  { id: "DRILL", labelFa: "سوراخ‌کاری" },
];

const PAINT_FINISH_OPTIONS: ReadonlyArray<{ id: string; labelFa: string }> = [
  { id: "POLYURETHANE", labelFa: "پلی‌اورتان" },
  { id: "MATTE", labelFa: "مات" },
  { id: "HIGH_GLOSS", labelFa: "براق" },
  { id: "PATINA", labelFa: "پتینه" },
];

const PRESS_TYPE_LABELS: Record<"HOT" | "COLD" | "BOTH", string> = {
  HOT: "پرس گرم",
  COLD: "پرس سرد",
  BOTH: "گرم و سرد",
};

interface DraftFormState {
  id: string;
  labelFa: string;
  widthMm: number;
  heightMm: number;
  oversizeMm: number;
  allowRotation: boolean;
  isDefault: boolean;
  isActive: boolean;
  minWidthMm?: number;
  minHeightMm?: number;
  maxThicknessMm?: number;
  maxDrawDepthMm?: number;
  supportedOps: string[];
  pressType: "HOT" | "COLD" | "BOTH";
  doubleSidedCapable: boolean;
  maxHeightClearanceMm?: number;
  finishTypes: string[];
  thicknessMm?: number;
  allowedGrain: "NONE" | "LENGTHWISE" | "WIDTHWISE" | "ANY";
  bendable: boolean;
  note: string;
}

function defaultIdPrefix(kind: MachineTableKind): string {
  switch (kind) {
    case "cnc":
      return "cnc";
    case "vacuum":
      return "vacuum";
    case "veneer":
      return "veneer";
    case "paint":
      return "paint";
    case "sheet":
      return "SHEET";
  }
}

function defaultDimensionsForKind(kind: MachineTableKind): { w: number; h: number } {
  switch (kind) {
    case "cnc":
      return { w: 3000, h: 2100 };
    case "vacuum":
    case "veneer":
      return { w: 2500, h: 1300 };
    case "paint":
      return { w: 3000, h: 1500 };
    case "sheet":
      return { w: 3660, h: 1830 };
  }
}

export function WorkshopMachineTable({
  kind,
  title,
  subtitle,
  entries,
  presets,
  onChange,
  testIdPrefix,
  defaultOpen = true,
  defaultOversizeMm = 0,
  defaultAllowRotation = true,
}: WorkshopMachineTableProps) {
  const [open, setOpen] = React.useState(defaultOpen);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingKey, setEditingKey] = React.useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [form, setForm] = React.useState<DraftFormState>(() => {
    const dims = defaultDimensionsForKind(kind);
    return {
      id: "",
      labelFa: "",
      widthMm: dims.w,
      heightMm: dims.h,
      oversizeMm: defaultOversizeMm,
      allowRotation: defaultAllowRotation,
      isDefault: false,
      isActive: true,
      supportedOps: [],
      pressType: "BOTH",
      doubleSidedCapable: false,
      finishTypes: [],
      allowedGrain: "ANY",
      bendable: false,
      note: "",
    };
  });

  const rows = React.useMemo(() => Object.entries(entries), [entries]);
  const isSheet = kind === "sheet";
  const oversizeLabel = isSheet ? "حاشیه برش (mm)" : "اضافه‌سایز هر طرف (mm)";

  const openAddDialog = () => {
    const dims = defaultDimensionsForKind(kind);
    const nextIdx = rows.length + 1;
    const prefix = defaultIdPrefix(kind);
    setEditingKey(null);
    setFormError(null);
    setAdvancedOpen(false);
    setForm({
      id: `${prefix}_${nextIdx}`,
      labelFa: "",
      widthMm: dims.w,
      heightMm: dims.h,
      oversizeMm: defaultOversizeMm,
      allowRotation: defaultAllowRotation,
      isDefault: !isSheet && rows.length === 0,
      isActive: true,
      minWidthMm: undefined,
      minHeightMm: undefined,
      maxThicknessMm: undefined,
      maxDrawDepthMm: undefined,
      supportedOps: [],
      pressType: "BOTH",
      doubleSidedCapable: false,
      maxHeightClearanceMm: undefined,
      finishTypes: [],
      thicknessMm: undefined,
      allowedGrain: "ANY",
      bendable: false,
      note: "",
    });
    setDialogOpen(true);
  };

  const openEditDialog = (key: string, val: MachineEntryRecord) => {
    setEditingKey(key);
    setFormError(null);
    const hasAdvanced = Boolean(
      val.isActive === false ||
        val.minWidthMm !== undefined ||
        val.minHeightMm !== undefined ||
        val.maxThicknessMm !== undefined ||
        val.maxDrawDepthMm !== undefined ||
        (val.supportedOps && val.supportedOps.length > 0) ||
        val.pressType !== undefined ||
        val.doubleSidedCapable ||
        val.maxHeightClearanceMm !== undefined ||
        (val.finishTypes && val.finishTypes.length > 0) ||
        val.thicknessMm !== undefined ||
        val.allowedGrain !== undefined ||
        val.bendable !== undefined ||
        val.note,
    );
    setAdvancedOpen(hasAdvanced);
    setForm({
      id: key,
      labelFa: val.labelFa ?? key,
      widthMm: val.widthMm,
      heightMm: val.heightMm,
      oversizeMm: isSheet ? (val.trimMm ?? 0) : (val.oversizePerSideMm ?? defaultOversizeMm),
      allowRotation: val.allowRotation ?? defaultAllowRotation,
      isDefault: Boolean(val.isDefault),
      isActive: val.isActive !== false,
      minWidthMm: val.minWidthMm,
      minHeightMm: val.minHeightMm,
      maxThicknessMm: val.maxThicknessMm,
      maxDrawDepthMm: val.maxDrawDepthMm,
      supportedOps: [...(val.supportedOps ?? [])],
      pressType: val.pressType ?? "BOTH",
      doubleSidedCapable: Boolean(val.doubleSidedCapable),
      maxHeightClearanceMm: val.maxHeightClearanceMm,
      finishTypes: [...(val.finishTypes ?? [])],
      thicknessMm: val.thicknessMm,
      allowedGrain: val.allowedGrain ?? "ANY",
      bendable: Boolean(val.bendable),
      note: val.note ?? "",
    });
    setDialogOpen(true);
  };

  const handleToggleDefault = (targetKey: string) => {
    const next: Record<string, MachineEntryRecord> = {};
    for (const [k, v] of rows) {
      next[k] = {
        ...v,
        isDefault: k === targetKey ? !v.isDefault : false,
      };
    }
    onChange(next);
  };

  const handleDelete = (targetKey: string) => {
    const next = { ...entries };
    delete next[targetKey];
    onChange(next);
  };

  const handleQuickAddPreset = (preset: MachinePreset) => {
    const next: Record<string, MachineEntryRecord> = {};
    const makeDefault = !isSheet && rows.length === 0;
    for (const [k, v] of rows) {
      next[k] = v;
    }
    next[preset.id] = {
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      labelFa: preset.labelFa,
      ...(makeDefault ? { isDefault: true } : {}),
      isActive: true,
      allowRotation: preset.allowRotation ?? defaultAllowRotation,
      ...(isSheet
        ? preset.trimMm !== undefined
          ? { trimMm: preset.trimMm }
          : {}
        : { oversizePerSideMm: preset.oversizePerSideMm ?? defaultOversizeMm }),
      ...(kind === "veneer" && preset.pressType ? { pressType: preset.pressType } : {}),
    };
    onChange(next);
    setOpen(true);
  };

  const handleSaveDialog = (e: React.FormEvent) => {
    e.preventDefault();
    const safeId = (editingKey ?? form.id).trim().replace(/\s+/g, "_");
    if (!safeId) {
      setFormError("کد دستگاه الزامی است.");
      return;
    }
    if (!editingKey && entries[safeId]) {
      setFormError(`کد «${safeId}» قبلاً ثبت شده است.`);
      return;
    }
    if (!(form.widthMm > 0 && form.heightMm > 0)) {
      setFormError("طول و عرض باید بزرگ‌تر از صفر باشند.");
      return;
    }

    const built: MachineEntryRecord = {
      widthMm: form.widthMm,
      heightMm: form.heightMm,
      ...(form.labelFa.trim() ? { labelFa: form.labelFa.trim() } : {}),
      ...(!isSheet ? { isDefault: form.isDefault } : {}),
      isActive: form.isActive,
      allowRotation: form.allowRotation,
      ...(isSheet
        ? { trimMm: Math.max(0, form.oversizeMm) }
        : { oversizePerSideMm: Math.max(0, form.oversizeMm) }),
      ...(form.minWidthMm !== undefined && form.minWidthMm > 0 ? { minWidthMm: form.minWidthMm } : {}),
      ...(form.minHeightMm !== undefined && form.minHeightMm > 0 ? { minHeightMm: form.minHeightMm } : {}),
      ...(form.maxThicknessMm !== undefined && form.maxThicknessMm > 0
        ? { maxThicknessMm: form.maxThicknessMm }
        : {}),
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
    };

    if (kind === "cnc" && form.supportedOps.length > 0) {
      built.supportedOps = form.supportedOps;
    }
    if (kind === "vacuum" && form.maxDrawDepthMm !== undefined && form.maxDrawDepthMm > 0) {
      built.maxDrawDepthMm = form.maxDrawDepthMm;
    }
    if (kind === "veneer") {
      if (advancedOpen || form.pressType !== "BOTH") {
        built.pressType = form.pressType;
      }
      if (form.doubleSidedCapable) {
        built.doubleSidedCapable = true;
      }
    }
    if (kind === "paint") {
      if (form.maxHeightClearanceMm !== undefined && form.maxHeightClearanceMm > 0) {
        built.maxHeightClearanceMm = form.maxHeightClearanceMm;
      }
      if (form.finishTypes.length > 0) {
        built.finishTypes = form.finishTypes;
      }
    }
    if (isSheet) {
      if (form.thicknessMm !== undefined && form.thicknessMm > 0) {
        built.thicknessMm = form.thicknessMm;
      }
      if (advancedOpen && form.allowedGrain !== "ANY") {
        built.allowedGrain = form.allowedGrain;
      }
      if (form.bendable) {
        built.bendable = true;
      }
    }

    const prevRecord = editingKey ? entries[editingKey] : undefined;
    if (prevRecord?.verificationStatus) {
      built.verificationStatus = prevRecord.verificationStatus;
    }

    const next: Record<string, MachineEntryRecord> = {};
    for (const [k, v] of rows) {
      if (k === editingKey) continue;
      next[k] = !isSheet && form.isDefault ? { ...v, isDefault: false } : v;
    }
    next[safeId] = built;
    onChange(next);
    setDialogOpen(false);
    setOpen(true);
  };

  const renderDetailsPills = (val: MachineEntryRecord): string[] => {
    const pills: string[] = [];
    if (val.minWidthMm || val.minHeightMm) {
      pills.push(`حداقل ${val.minWidthMm ?? 0}×${val.minHeightMm ?? 0}`);
    }
    if (val.maxThicknessMm) {
      pills.push(`ضخامت ≤ ${val.maxThicknessMm}`);
    }
    if (kind === "vacuum" && val.maxDrawDepthMm) {
      pills.push(`عمق ≤ ${val.maxDrawDepthMm}`);
    }
    if (kind === "veneer") {
      if (val.pressType) pills.push(PRESS_TYPE_LABELS[val.pressType]);
      if (val.doubleSidedCapable) pills.push("دورو");
    }
    if (kind === "cnc" && val.supportedOps && val.supportedOps.length > 0) {
      pills.push(`${val.supportedOps.length} عملیات`);
    }
    if (kind === "paint" && val.finishTypes && val.finishTypes.length > 0) {
      pills.push(`${val.finishTypes.length} نوع رنگ`);
    }
    if (isSheet && val.thicknessMm) {
      pills.push(`${val.thicknessMm}mm`);
    }
    return pills;
  };

  return (
    <Card className="overflow-hidden border-border bg-card" data-testid={`${testIdPrefix}-section`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-right"
          aria-expanded={open}
        >
          {open ? (
            <ChevronDown className="size-4 text-muted-foreground" />
          ) : (
            <ChevronLeft className="size-4 text-muted-foreground" />
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-foreground">{title}</span>
              <Badge variant="secondary" className="font-mono text-[11px]">
                {rows.length}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground">{subtitle}</p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((preset) =>
            entries[preset.id] ? null : (
              <Button
                key={preset.id}
                type="button"
                variant="outline"
                size="sm"
                data-testid={`${testIdPrefix}-preset-${preset.id}`}
                onClick={() => handleQuickAddPreset(preset)}
                className="h-7 px-2 text-[11px]"
              >
                + {preset.widthMm}×{preset.heightMm}
              </Button>
            ),
          )}
          <Button
            type="button"
            size="sm"
            data-testid={`${testIdPrefix}-add-btn`}
            onClick={openAddDialog}
            className="h-7 gap-1 px-2.5 text-xs"
          >
            <Plus className="size-3.5" />
            <span>افزودن</span>
          </Button>
        </div>
      </div>

      {open && (
        <div className="p-2.5">
          {rows.length === 0 ? (
            <div
              data-testid={`${testIdPrefix}-empty`}
              className="rounded-md border border-dashed border-border px-3 py-3 text-center text-xs text-muted-foreground"
            >
              هنوز موردی ثبت نشده است. از دکمه «افزودن» یا پیش‌فرض‌های آماده بالا استفاده کنید.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-xs">
                <thead>
                  <tr className="border-b border-border/70 text-[11px] text-muted-foreground">
                    {!isSheet && <th className="w-12 px-2 py-1.5 text-center font-medium">پیش‌فرض</th>}
                    <th className="px-2 py-1.5 font-medium">نام / کد</th>
                    <th className="px-2 py-1.5 font-medium">ابعاد (mm)</th>
                    <th className="px-2 py-1.5 font-medium">{isSheet ? "حاشیه دوربری" : "اضافه‌سایز"}</th>
                    <th className="px-2 py-1.5 font-medium">چرخش</th>
                    <th className="px-2 py-1.5 font-medium">وضعیت و مشخصات</th>
                    <th className="w-20 px-2 py-1.5 text-left font-medium">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {rows.map(([key, val]) => {
                    const active = val.isActive !== false;
                    const pills = renderDetailsPills(val);
                    const ov = isSheet ? (val.trimMm ?? 0) : (val.oversizePerSideMm ?? defaultOversizeMm);
                    return (
                      <tr
                        key={key}
                        data-testid={`${testIdPrefix}-row-${key}`}
                        className={cn(
                          "transition-colors hover:bg-muted/40",
                          !active && "opacity-60",
                        )}
                      >
                        {!isSheet && (
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              aria-label={`پیش‌فرض ${val.labelFa ?? key}`}
                              data-testid={`${testIdPrefix}-default-${key}`}
                              onClick={() => handleToggleDefault(key)}
                              className={cn(
                                "inline-flex size-6 items-center justify-center rounded transition-colors",
                                val.isDefault
                                  ? "text-amber-500"
                                  : "text-muted-foreground/40 hover:text-amber-500",
                              )}
                            >
                              <Star className={cn("size-3.5", val.isDefault && "fill-current")} />
                            </button>
                          </td>
                        )}
                        <td className="px-2 py-1.5">
                          <div className="font-medium text-foreground">{val.labelFa ?? key}</div>
                          {val.labelFa && val.labelFa !== key && (
                            <div dir="ltr" className="font-mono text-[10px] text-muted-foreground">
                              {key}
                            </div>
                          )}
                        </td>
                        <td dir="ltr" className="px-2 py-1.5 text-right font-mono font-medium">
                          {val.widthMm} × {val.heightMm}
                        </td>
                        <td className="px-2 py-1.5 font-mono text-muted-foreground">
                          {ov > 0 ? `${ov} mm` : "—"}
                        </td>
                        <td className="px-2 py-1.5">
                          {(val.allowRotation ?? defaultAllowRotation) ? "مجاز" : "قفل"}
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex flex-wrap items-center gap-1">
                            <Badge
                              variant={active ? "secondary" : "outline"}
                              className={cn(
                                "text-[10px]",
                                active
                                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                  : "text-muted-foreground",
                              )}
                            >
                              {active ? "فعال" : "غیرفعال"}
                            </Badge>
                            {pills.map((p) => (
                              <Badge key={p} variant="outline" className="text-[10px] font-normal">
                                {p}
                              </Badge>
                            ))}
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`ویرایش ${val.labelFa ?? key}`}
                              data-testid={`${testIdPrefix}-edit-${key}`}
                              onClick={() => openEditDialog(key, val)}
                              className="size-7"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={`حذف ${val.labelFa ?? key}`}
                              data-testid={`${testIdPrefix}-delete-${key}`}
                              onClick={() => handleDelete(key)}
                              className="size-7 text-destructive hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle>
              {editingKey ? `ویرایش ${title}` : `افزودن به ${title}`}
            </DialogTitle>
            <DialogDescription>
              مشخصات پایه را وارد کنید؛ برای گزینه‌های صنعتی بیشتر بخش تنظیمات پیشرفته را باز کنید.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveDialog} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-medium text-foreground">نام فارسی</span>
                <Input
                  data-testid={`${testIdPrefix}-dialog-label`}
                  value={form.labelFa}
                  onChange={(e) => setForm((f) => ({ ...f, labelFa: e.target.value }))}
                  placeholder={isSheet ? "مثلاً MDF سفید ۳۶۶" : "مثلاً دستگاه شماره ۱"}
                  className="h-8 text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-foreground">کد سیستمی (انگلیسی)</span>
                <Input
                  dir="ltr"
                  data-testid={`${testIdPrefix}-dialog-id`}
                  value={form.id}
                  disabled={Boolean(editingKey)}
                  onChange={(e) => setForm((f) => ({ ...f, id: e.target.value }))}
                  placeholder={`${defaultIdPrefix(kind)}_1`}
                  className="h-8 font-mono text-xs"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <label className="space-y-1">
                <span className="font-medium text-foreground">حداکثر طول (mm)</span>
                <NumericInput
                  data-testid={`${testIdPrefix}-dialog-width`}
                  value={form.widthMm}
                  min={1}
                  onChange={(v) => setForm((f) => ({ ...f, widthMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-foreground">حداکثر عرض (mm)</span>
                <NumericInput
                  data-testid={`${testIdPrefix}-dialog-height`}
                  value={form.heightMm}
                  min={1}
                  onChange={(v) => setForm((f) => ({ ...f, heightMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-foreground">{oversizeLabel}</span>
                <NumericInput
                  data-testid={`${testIdPrefix}-dialog-oversize`}
                  value={form.oversizeMm}
                  min={0}
                  allowDecimal
                  onChange={(v) => setForm((f) => ({ ...f, oversizeMm: v }))}
                  className="h-8 font-mono text-xs"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-4 rounded-md border border-border/70 bg-muted/30 px-3 py-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  data-testid={`${testIdPrefix}-dialog-rotation`}
                  checked={form.allowRotation}
                  onChange={(e) => setForm((f) => ({ ...f, allowRotation: e.target.checked }))}
                />
                <span>اجازه چرخش قطعه</span>
              </label>
              {!isSheet && (
                <label className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    data-testid={`${testIdPrefix}-dialog-default`}
                    checked={form.isDefault}
                    onChange={(e) => setForm((f) => ({ ...f, isDefault: e.target.checked }))}
                  />
                  <span>دستگاه پیش‌فرض کارگاه</span>
                </label>
              )}
            </div>

            <div className="rounded-md border border-border">
              <button
                type="button"
                data-testid={`${testIdPrefix}-dialog-advanced-toggle`}
                onClick={() => setAdvancedOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-foreground hover:bg-muted/40"
              >
                <span>تنظیمات پیشرفته / صنعتی (اختیاری)</span>
                {advancedOpen ? (
                  <ChevronDown className="size-4 text-muted-foreground" />
                ) : (
                  <ChevronLeft className="size-4 text-muted-foreground" />
                )}
              </button>

              {advancedOpen && (
                <div className="space-y-3 border-t border-border px-3 py-2.5">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      data-testid={`${testIdPrefix}-dialog-active`}
                      checked={form.isActive}
                      onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                    />
                    <span>دستگاه فعال است (در کنترل ظرفیت لحاظ شود)</span>
                  </label>

                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">حداقل طول (mm)</span>
                      <NumericInput
                        data-testid={`${testIdPrefix}-dialog-min-width`}
                        value={form.minWidthMm ?? 0}
                        min={0}
                        onChange={(v) => setForm((f) => ({ ...f, minWidthMm: v > 0 ? v : undefined }))}
                        className="h-7 font-mono text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">حداقل عرض (mm)</span>
                      <NumericInput
                        data-testid={`${testIdPrefix}-dialog-min-height`}
                        value={form.minHeightMm ?? 0}
                        min={0}
                        onChange={(v) => setForm((f) => ({ ...f, minHeightMm: v > 0 ? v : undefined }))}
                        className="h-7 font-mono text-xs"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[11px] text-muted-foreground">حداکثر ضخامت / Z (mm)</span>
                      <NumericInput
                        data-testid={`${testIdPrefix}-dialog-max-thickness`}
                        value={form.maxThicknessMm ?? 0}
                        min={0}
                        onChange={(v) =>
                          setForm((f) => ({ ...f, maxThicknessMm: v > 0 ? v : undefined }))
                        }
                        className="h-7 font-mono text-xs"
                      />
                    </label>
                  </div>

                  {kind === "cnc" && (
                    <div className="space-y-1.5">
                      <span className="text-[11px] text-muted-foreground">
                        عملیات مجاز دستگاه (خالی = همه عملیات مجاز)
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {CNC_OP_OPTIONS.map((op) => {
                          const checked = form.supportedOps.includes(op.id);
                          return (
                            <label
                              key={op.id}
                              className="flex cursor-pointer items-center gap-1.5 rounded border border-border px-2 py-1 text-[11px]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    supportedOps: e.target.checked
                                      ? [...f.supportedOps, op.id]
                                      : f.supportedOps.filter((x) => x !== op.id),
                                  }))
                                }
                              />
                              <span>{op.labelFa}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {kind === "vacuum" && (
                    <label className="block space-y-1">
                      <span className="text-[11px] text-muted-foreground">حداکثر عمق کشش ممبران (mm)</span>
                      <NumericInput
                        data-testid={`${testIdPrefix}-dialog-max-draw`}
                        value={form.maxDrawDepthMm ?? 0}
                        min={0}
                        onChange={(v) =>
                          setForm((f) => ({ ...f, maxDrawDepthMm: v > 0 ? v : undefined }))
                        }
                        className="h-7 w-40 font-mono text-xs"
                      />
                    </label>
                  )}

                  {kind === "veneer" && (
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="space-y-1">
                        <span className="block text-[11px] text-muted-foreground">نوع پرس روکش</span>
                        <select
                          data-testid={`${testIdPrefix}-dialog-press-type`}
                          value={form.pressType}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              pressType: e.target.value as "HOT" | "COLD" | "BOTH",
                            }))
                          }
                          className="h-7 rounded border border-input bg-background px-2 text-xs"
                        >
                          <option value="BOTH">گرم و سرد</option>
                          <option value="HOT">پرس گرم</option>
                          <option value="COLD">پرس سرد</option>
                        </select>
                      </label>
                      <label className="mt-4 flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          data-testid={`${testIdPrefix}-dialog-double-sided`}
                          checked={form.doubleSidedCapable}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, doubleSidedCapable: e.target.checked }))
                          }
                        />
                        <span>پرس هم‌زمان دو رو</span>
                      </label>
                    </div>
                  )}

                  {kind === "paint" && (
                    <div className="space-y-2">
                      <label className="block space-y-1">
                        <span className="text-[11px] text-muted-foreground">حداکثر ارتفاع آویز/پایه (mm)</span>
                        <NumericInput
                          value={form.maxHeightClearanceMm ?? 0}
                          min={0}
                          onChange={(v) =>
                            setForm((f) => ({
                              ...f,
                              maxHeightClearanceMm: v > 0 ? v : undefined,
                            }))
                          }
                          className="h-7 w-40 font-mono text-xs"
                        />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {PAINT_FINISH_OPTIONS.map((fin) => {
                          const checked = form.finishTypes.includes(fin.id);
                          return (
                            <label
                              key={fin.id}
                              className="flex cursor-pointer items-center gap-1.5 rounded border border-border px-2 py-1 text-[11px]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setForm((f) => ({
                                    ...f,
                                    finishTypes: e.target.checked
                                      ? [...f.finishTypes, fin.id]
                                      : f.finishTypes.filter((x) => x !== fin.id),
                                  }))
                                }
                              />
                              <span>{fin.labelFa}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {isSheet && (
                    <div className="grid grid-cols-3 gap-2">
                      <label className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">ضخامت مرجع (mm)</span>
                        <NumericInput
                          value={form.thicknessMm ?? 0}
                          min={0}
                          allowDecimal
                          onChange={(v) => setForm((f) => ({ ...f, thicknessMm: v > 0 ? v : undefined }))}
                          className="h-7 font-mono text-xs"
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[11px] text-muted-foreground">رگه مجاز</span>
                        <select
                          value={form.allowedGrain}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              allowedGrain: e.target.value as DraftFormState["allowedGrain"],
                            }))
                          }
                          className="h-7 w-full rounded border border-input bg-background px-1.5 text-xs"
                        >
                          <option value="ANY">آزاد</option>
                          <option value="LENGTHWISE">طولی</option>
                          <option value="WIDTHWISE">عرضی</option>
                          <option value="NONE">بدون رگه</option>
                        </select>
                      </label>
                      <label className="mt-5 flex cursor-pointer items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={form.bendable}
                          onChange={(e) => setForm((f) => ({ ...f, bendable: e.target.checked }))}
                        />
                        <span>قابل خمش</span>
                      </label>
                    </div>
                  )}

                  <label className="block space-y-1">
                    <span className="text-[11px] text-muted-foreground">یادداشت فنی</span>
                    <Input
                      value={form.note}
                      onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
                      placeholder="توضیح اپراتور یا محدودیت خاص..."
                      className="h-7 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>

            {formError && (
              <div className="rounded border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive">
                {formError}
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" size="sm" data-testid={`${testIdPrefix}-dialog-submit`}>
                ثبت
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
