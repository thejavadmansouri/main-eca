"use client";

import * as React from "react";
import type { AppliedTemplateSnapshot } from "@warehouse-os/wood-engine";
import {
  BookmarkPlus,
  Check,
  Layers,
  Lock,
  Search,
  Sparkles,
  Trash2,
  User,
  Users,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  buildAppliedTemplateSnapshot,
  createStudioTemplate,
  deleteStudioTemplate,
  filterStudioTemplates,
  listStudioTemplates,
  type StudioTemplateCategory,
  type StudioTemplateLevel,
  type StudioTemplateRecord,
} from "@/lib/studio-templates-api";
import { cn } from "@/lib/utils";
import { normalizeNumericText } from "./StudioNumberInput";

export interface StudioTemplatePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: StudioTemplateCategory;
  allowCategorySwitch?: boolean;
  currentPayload?: Record<string, unknown> | null;
  targetDimensionsMm?: { widthMm?: number; heightMm?: number } | null;
  onApply: (
    snapshot: AppliedTemplateSnapshot,
    record: StudioTemplateRecord,
    applyDimensions?: { targetOuterWidthMm?: number; targetHeightMm?: number },
  ) => void;
}

const LEVEL_META: Record<
  StudioTemplateLevel,
  { labelFa: string; badgeVariant: "default" | "success" | "secondary"; icon: React.ReactNode }
> = {
  KARDO_DEFAULT: {
    labelFa: "پیش‌فرض کاردو",
    badgeVariant: "secondary",
    icon: <Sparkles className="size-3" />,
  },
  WORKSHOP_SHARED: {
    labelFa: "اشتراکی کارگاه",
    badgeVariant: "default",
    icon: <Users className="size-3" />,
  },
  USER_PERSONAL: {
    labelFa: "شخصی من",
    badgeVariant: "success",
    icon: <User className="size-3" />,
  },
};

const CATEGORY_LABELS: Record<StudioTemplateCategory, string> = {
  FACE_CANVAS: "الگوی قاب و بوم (FaceCanvas)",
  DOOR_STYLE: "سبک درب",
  COLUMN_PRESET: "پیش‌تنظیم ستون",
  CURVE_PRESET: "پیش‌تنظیم قوس",
  OPTION_BUNDLE: "بسته گزینه‌ها",
};

function generatePresetCode(category: StudioTemplateCategory, nameFa: string): string {
  const prefix =
    category === "FACE_CANVAS"
      ? "FC"
      : category === "DOOR_STYLE"
        ? "DR"
        : category === "COLUMN_PRESET"
          ? "CL"
          : category === "CURVE_PRESET"
            ? "CV"
            : "OP";
  const slug = nameFa
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 14);
  const stamp = Date.now().toString(36).toUpperCase().slice(-4);
  return `USR-${prefix}-${slug || "PRESET"}-${stamp}`;
}

export function StudioTemplatePickerDialog({
  open,
  onOpenChange,
  category: initialCategory,
  allowCategorySwitch = false,
  currentPayload,
  targetDimensionsMm,
  onApply,
}: StudioTemplatePickerDialogProps) {
  const [mode, setMode] = React.useState<"pick" | "save">("pick");
  const [activeCategory, setActiveCategory] = React.useState<StudioTemplateCategory>(initialCategory);
  const [levelFilter, setLevelFilter] = React.useState<StudioTemplateLevel | "ALL">("ALL");
  const [search, setSearch] = React.useState("");
  const [templates, setTemplates] = React.useState<StudioTemplateRecord[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [targetWidthDraft, setTargetWidthDraft] = React.useState<string>("");
  const [targetHeightDraft, setTargetHeightDraft] = React.useState<string>("");

  const [saveNameFa, setSaveNameFa] = React.useState("");
  const [saveCode, setSaveCode] = React.useState("");
  const [saveDescFa, setSaveDescFa] = React.useState("");
  const [saveLevel, setSaveLevel] = React.useState<"USER_PERSONAL" | "WORKSHOP_SHARED">(
    "USER_PERSONAL",
  );
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  React.useEffect(() => {
    if (open) {
      setTargetWidthDraft(
        targetDimensionsMm?.widthMm ? String(Math.round(targetDimensionsMm.widthMm)) : "",
      );
      setTargetHeightDraft(
        targetDimensionsMm?.heightMm ? String(Math.round(targetDimensionsMm.heightMm)) : "",
      );
    }
  }, [open, targetDimensionsMm?.widthMm, targetDimensionsMm?.heightMm]);

  const loadTemplates = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listStudioTemplates({
        category: activeCategory,
        includeBuiltinDefaults: true,
      });
      setTemplates(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "خطا در دریافت الگوها");
    } finally {
      setLoading(false);
    }
  }, [activeCategory]);

  React.useEffect(() => {
    if (open) {
      void loadTemplates();
    }
  }, [open, loadTemplates]);

  const filteredTemplates = React.useMemo(
    () =>
      filterStudioTemplates(templates, {
        category: activeCategory,
        ...(levelFilter !== "ALL" ? { level: levelFilter } : {}),
        ...(search.trim() ? { search } : {}),
      }),
    [templates, activeCategory, levelFilter, search],
  );

  const handleApply = (tpl: StudioTemplateRecord) => {
    const snapshot = buildAppliedTemplateSnapshot(tpl);
    const wNorm = normalizeNumericText(targetWidthDraft);
    const hNorm = normalizeNumericText(targetHeightDraft);
    const wNum = wNorm ? Number(wNorm) : NaN;
    const hNum = hNorm ? Number(hNorm) : NaN;
    const applyDims =
      activeCategory === "COLUMN_PRESET" &&
      ((Number.isFinite(wNum) && wNum > 0) || (Number.isFinite(hNum) && hNum > 0))
        ? {
            ...(Number.isFinite(wNum) && wNum > 0 ? { targetOuterWidthMm: wNum } : {}),
            ...(Number.isFinite(hNum) && hNum > 0 ? { targetHeightMm: hNum } : {}),
          }
        : undefined;
    onApply(snapshot, tpl, applyDims);
    onOpenChange(false);
  };

  const handleDelete = async (tpl: StudioTemplateRecord) => {
    if (tpl.level === "KARDO_DEFAULT") return;
    setErrorMsg(null);
    try {
      await deleteStudioTemplate(tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "خطا در حذف الگو");
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPayload) return;
    const trimmedName = saveNameFa.trim();
    if (!trimmedName) {
      setErrorMsg("نام فارسی الگو الزامی است.");
      return;
    }
    const finalCode = saveCode.trim() || generatePresetCode(activeCategory, trimmedName);
    setSaving(true);
    setErrorMsg(null);
    try {
      const created = await createStudioTemplate({
        code: finalCode,
        nameFa: trimmedName,
        ...(saveDescFa.trim() ? { descriptionFa: saveDescFa.trim() } : {}),
        level: saveLevel,
        category: activeCategory,
        schemaVersion: 1,
        payload: currentPayload,
      });
      setTemplates((prev) => [created, ...prev]);
      setSaveNameFa("");
      setSaveCode("");
      setSaveDescFa("");
      setMode("pick");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "خطا در ذخیره الگو");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent dir="rtl" className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <span>الگوهای ۳ سطحی استودیو — {CATEGORY_LABELS[activeCategory]}</span>
          </DialogTitle>
          <DialogDescription>
            الگوهای کاردو (فقط‌خواندنی)، اشتراکی کارگاه و شخصی شما با ثبت اسنپ‌شات تغییرناپذیر روی ردیف اعمال می‌شوند.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--separator)] pb-2.5">
          <div className="inline-flex rounded-[10px] bg-[rgba(118,118,128,0.12)] p-[3px]">
            <button
              type="button"
              onClick={() => setMode("pick")}
              className={cn(
                "rounded-[7px] px-3 py-1 text-xs font-medium transition-colors",
                mode === "pick" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
              )}
            >
              انتخاب و اعمال الگو
            </button>
            {currentPayload && (
              <button
                type="button"
                onClick={() => setMode("save")}
                className={cn(
                  "flex items-center gap-1 rounded-[7px] px-3 py-1 text-xs font-medium transition-colors",
                  mode === "save" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
                )}
              >
                <BookmarkPlus className="size-3.5" />
                <span>ذخیره وضعیت فعلی</span>
              </button>
            )}
          </div>

          {allowCategorySwitch && (
            <select
              aria-label="دسته‌بندی الگو"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value as StudioTemplateCategory)}
              className="h-8 rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-xs"
            >
              {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
          >
            {errorMsg}
          </div>
        )}

        {mode === "pick" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="جستجوی نام یا کد الگو..."
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ["ALL", "همه"],
                    ["KARDO_DEFAULT", "پیش‌فرض کاردو"],
                    ["WORKSHOP_SHARED", "اشتراکی کارگاه"],
                    ["USER_PERSONAL", "شخصی"],
                  ] as const
                ).map(([lvl, label]) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLevelFilter(lvl)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                      levelFilter === lvl
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[340px] space-y-2 overflow-y-auto pe-1">
              {activeCategory === "COLUMN_PRESET" && (
                <div
                  data-testid="parametric-column-target-dims"
                  className="grid grid-cols-2 gap-2 rounded-lg border border-[var(--separator)] bg-muted/30 p-2 text-[11px]"
                >
                  <label className="space-y-0.5">
                    <span className="text-muted-foreground">عرض هدف ستون (mm — اختیاری)</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder="تطبیق با الگوی ذخیره"
                      value={targetWidthDraft}
                      onChange={(e) => setTargetWidthDraft(e.target.value)}
                      className="h-7 font-mono text-xs"
                      dir="ltr"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-muted-foreground">ارتفاع هدف ستون (mm — اختیاری)</span>
                    <Input
                      type="text"
                      inputMode="decimal"
                      placeholder="تطبیق با الگوی ذخیره"
                      value={targetHeightDraft}
                      onChange={(e) => setTargetHeightDraft(e.target.value)}
                      className="h-7 font-mono text-xs"
                      dir="ltr"
                    />
                  </label>
                </div>
              )}
              {loading ? (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  در حال بارگذاری الگوها...
                </div>
              ) : filteredTemplates.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--separator-strong)] py-8 text-center text-xs text-muted-foreground">
                  الگویی با این فیلتر یافت نشد.
                </div>
              ) : (
                filteredTemplates.map((tpl) => {
                  const meta = LEVEL_META[tpl.level];
                  return (
                    <div
                      key={tpl.id}
                      data-testid={`studio-template-item-${tpl.code}`}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[var(--separator)] bg-background/60 p-3 transition-colors hover:border-primary/40"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-semibold text-foreground">
                            {tpl.nameFa}
                          </span>
                          <Badge variant={meta.badgeVariant} className="gap-1 text-[10px]">
                            {meta.icon}
                            <span>{meta.labelFa}</span>
                          </Badge>
                          {tpl.level === "KARDO_DEFAULT" && (
                            <span
                              title="الگوی سیستمی فقط‌خواندنی"
                              className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground"
                            >
                              <Lock className="size-2.5" />
                              ثابت
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-muted-foreground" dir="ltr">
                          {tpl.code}
                        </div>
                        {tpl.descriptionFa && (
                          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                            {tpl.descriptionFa}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {tpl.level !== "KARDO_DEFAULT" && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={`حذف الگو ${tpl.nameFa}`}
                            onClick={() => void handleDelete(tpl)}
                            className="size-7 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleApply(tpl)}
                          className="h-7 gap-1 px-2.5 text-xs"
                        >
                          <Check className="size-3.5" />
                          <span>اعمال</span>
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSavePreset} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">نام فارسی الگو *</label>
                <Input
                  value={saveNameFa}
                  onChange={(e) => setSaveNameFa(e.target.value)}
                  placeholder="مثلاً: قاب دوتکه کلاسیک ۸ سانت"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">کد یکتا (اختیاری)</label>
                <Input
                  dir="ltr"
                  value={saveCode}
                  onChange={(e) => setSaveCode(e.target.value)}
                  placeholder="خودکار تولید می‌شود"
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-foreground">توضیحات</label>
              <Input
                value={saveDescFa}
                onChange={(e) => setSaveDescFa(e.target.value)}
                placeholder="توضیح کوتاه برای همکاران کارگاه..."
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-foreground">سطح دسترسی الگو</label>
              <div className="grid grid-cols-2 gap-2">
                {(["USER_PERSONAL", "WORKSHOP_SHARED"] as const).map((lvl) => {
                  const meta = LEVEL_META[lvl];
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setSaveLevel(lvl)}
                      className={cn(
                        "flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors",
                        saveLevel === lvl
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-[var(--separator-strong)] text-muted-foreground",
                      )}
                    >
                      {meta.icon}
                      <span>{meta.labelFa}</span>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted-foreground">
                الگوهای اشتراکی کارگاه نیازمند دسترسی مدیر یا سرپرست تولید هستند؛ الگوهای شخصی برای همه کاربران مجاز است.
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMode("pick")}
                className="h-8 text-xs"
              >
                انصراف
              </Button>
              <Button type="submit" size="sm" disabled={saving} className="h-8 text-xs">
                {saving ? "در حال ذخیره..." : "ذخیره الگو"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
