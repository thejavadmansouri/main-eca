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
  DISPLAY_CATEGORY_LABELS_FA,
  filterStudioTemplates,
  listStudioTemplates,
  type StudioTemplateCategory,
  type StudioTemplateDisplayCategory,
  type StudioTemplateLevel,
  type StudioTemplateRecord,
} from "@/lib/studio-templates-api";
import { cn } from "@/lib/utils";
import { normalizeNumericText } from "./StudioNumberInput";

export interface StudioTemplatePickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category?: StudioTemplateCategory | "ALL";
  initialMode?: "pick" | "save";
  allowCategorySwitch?: boolean;
  projectStart?: boolean;
  currentPayload?: Record<string, unknown> | null;
  targetDimensionsMm?: { widthMm?: number; heightMm?: number } | null;
  onApply: (
    snapshot: AppliedTemplateSnapshot,
    record: StudioTemplateRecord,
    applyDimensions?: { targetOuterWidthMm?: number; targetHeightMm?: number },
  ) => void;
  onNewProjectFromTemplate?: (
    snapshot: AppliedTemplateSnapshot,
    record: StudioTemplateRecord,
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
  FACE_CANVAS: "الگوی قاب و بوم",
  DOOR_STYLE: "سبک درب و نما",
  COLUMN_PRESET: "پیش‌تنظیم ستون و تیر",
  CURVE_PRESET: "پیش‌تنظیم قوس",
  OPTION_BUNDLE: "بسته گزینه‌ها",
  COMPOSITE_PROJECT: "پروژه ترکیبی",
  PARAMETRIC_ASSEMBLY: "سازه پارامتریک (کافی‌بار / جزیره / دکور)",
  TRIM_STYLE: "سبک تاج، پاخور و زیرچراغی",
};

function inferTemplateCategoryFromPayload(
  payload?: Record<string, unknown> | null,
): StudioTemplateCategory {
  if (!payload || typeof payload !== "object") return "DOOR_STYLE";
  const rowObj =
    payload.studioRow && typeof payload.studioRow === "object"
      ? (payload.studioRow as Record<string, unknown>)
      : payload;
  const kind = typeof rowObj.kind === "string" ? rowObj.kind : undefined;
  if (kind === "PARAMETRIC_ASSEMBLY") return "PARAMETRIC_ASSEMBLY";
  if (kind === "LINEAR_TRIM" || "trimCategory" in rowObj) return "TRIM_STYLE";
  if (kind === "COMPOSITE_PROJECT") return "COMPOSITE_PROJECT";
  if (kind === "COLUMN" || "columnSpec" in rowObj || payload.templateFormat === "PARAMETRIC_COLUMN_V1") {
    return "COLUMN_PRESET";
  }
  if (kind === "CURVE_ARCH" || "curveArchSpec" in rowObj) return "CURVE_PRESET";
  if (kind === "FLAT_PANEL") return "DOOR_STYLE";
  if ("zones" in payload && "margins" in payload) return "FACE_CANVAS";
  return "DOOR_STYLE";
}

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
            : category === "COMPOSITE_PROJECT"
              ? "CP"
              : category === "PARAMETRIC_ASSEMBLY"
                ? "PA"
                : category === "TRIM_STYLE"
                  ? "TRM"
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
  category: initialCategory = "ALL",
  initialMode = "pick",
  allowCategorySwitch = false,
  projectStart = false,
  currentPayload,
  targetDimensionsMm,
  onApply,
  onNewProjectFromTemplate,
}: StudioTemplatePickerDialogProps) {
  const [mode, setMode] = React.useState<"pick" | "save">(initialMode);
  const [activeCategory, setActiveCategory] = React.useState<StudioTemplateCategory | "ALL">(
    initialCategory,
  );
  const [displayCatFilter, setDisplayCatFilter] = React.useState<
    StudioTemplateDisplayCategory | "ALL"
  >("ALL");
  const [folderFilter, setFolderFilter] = React.useState<string>("ALL");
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
  const [saveDisplayCategory, setSaveDisplayCategory] = React.useState<string>("");
  const [saveFolderName, setSaveFolderName] = React.useState("");
  const [saveTagsText, setSaveTagsText] = React.useState("");
  const [saveLevel, setSaveLevel] = React.useState<"USER_PERSONAL" | "WORKSHOP_SHARED">(
    "USER_PERSONAL",
  );
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    setActiveCategory(initialCategory);
  }, [initialCategory]);

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
    }
  }, [open, initialMode]);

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
        ...(activeCategory !== "ALL" ? { category: activeCategory } : {}),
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

  const availableFolders = React.useMemo(() => {
    const set = new Set<string>();
    for (const t of templates) {
      if (t.folderName) set.add(t.folderName);
    }
    return Array.from(set);
  }, [templates]);

  const filteredTemplates = React.useMemo(
    () =>
      filterStudioTemplates(templates, {
        ...(activeCategory !== "ALL" ? { category: activeCategory } : {}),
        ...(displayCatFilter !== "ALL" ? { displayCategory: displayCatFilter } : {}),
        ...(folderFilter !== "ALL" ? { folderName: folderFilter } : {}),
        ...(levelFilter !== "ALL" ? { level: levelFilter } : {}),
        ...(search.trim() ? { search } : {}),
      }),
    [templates, activeCategory, displayCatFilter, folderFilter, levelFilter, search],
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
    const resolvedCat: StudioTemplateCategory =
      activeCategory === "ALL" ? inferTemplateCategoryFromPayload(currentPayload) : activeCategory;
    const finalCode = saveCode.trim() || generatePresetCode(resolvedCat, trimmedName);
    const parsedTags = saveTagsText
      .split(/[،,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    setSaving(true);
    setErrorMsg(null);
    try {
      const created = await createStudioTemplate({
        code: finalCode,
        nameFa: trimmedName,
        ...(saveDescFa.trim() ? { descriptionFa: saveDescFa.trim() } : {}),
        ...(saveDisplayCategory ? { displayCategory: saveDisplayCategory } : {}),
        ...(saveFolderName.trim() ? { folderName: saveFolderName.trim() } : {}),
        ...(parsedTags.length > 0 ? { tags: parsedTags } : {}),
        level: saveLevel,
        category: resolvedCat,
        schemaVersion: 1,
        payload: currentPayload,
      });
      setTemplates((prev) => [created, ...prev]);
      setSaveNameFa("");
      setSaveCode("");
      setSaveDescFa("");
      setSaveDisplayCategory("");
      setSaveFolderName("");
      setSaveTagsText("");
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
            <span>
              الگوهای استودیو —{" "}
              {activeCategory === "ALL" ? "همه الگوها و نمونه‌ها" : CATEGORY_LABELS[activeCategory]}
            </span>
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

          {(allowCategorySwitch || initialCategory === "ALL") && (
            <select
              aria-label="دسته‌بندی الگو"
              value={activeCategory}
              onChange={(e) => setActiveCategory(e.target.value as StudioTemplateCategory | "ALL")}
              className="h-8 rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-xs"
            >
              <option value="ALL">همه دسته‌ها</option>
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
              {availableFolders.length > 0 && (
                <select
                  aria-label="فیلتر پوشه الگوها"
                  data-testid="template-folder-filter"
                  value={folderFilter}
                  onChange={(e) => setFolderFilter(e.target.value)}
                  className="h-7 rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-[11px]"
                >
                  <option value="ALL">همه پوشه‌ها</option>
                  {availableFolders.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {activeCategory === "ALL" && (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setDisplayCatFilter("ALL")}
                  className={cn(
                    "rounded border px-2 py-0.5 text-[10.5px]",
                    displayCatFilter === "ALL"
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-[var(--separator-strong)] text-muted-foreground",
                  )}
                >
                  همه دسته‌های نمایشی
                </button>
                {(Object.entries(DISPLAY_CATEGORY_LABELS_FA) as Array<[StudioTemplateDisplayCategory, string]>).map(
                  ([key, labelFa]) => (
                    <button
                      key={key}
                      type="button"
                      data-testid={`template-display-cat-${key}`}
                      onClick={() => setDisplayCatFilter(key)}
                      className={cn(
                        "rounded border px-2 py-0.5 text-[10.5px]",
                        displayCatFilter === key
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-[var(--separator-strong)] text-muted-foreground",
                      )}
                    >
                      {labelFa}
                    </button>
                  ),
                )}
              </div>
            )}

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
                  const needsPart = projectStart && ["TRIM_STYLE", "OPTION_BUNDLE"].includes(tpl.category) && !tpl.payload.studioRow && !tpl.payload.spec;
                  return (
                    <div
                      key={tpl.id}
                      data-testid={`studio-template-item-${tpl.code}`}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[var(--separator)] bg-background/60 p-3 transition-colors hover:border-primary/40"
                    >
                      {tpl.svgPreview && (
                        <div
                          data-testid={`template-svg-preview-${tpl.code}`}
                          className="size-12 shrink-0 rounded border border-[var(--separator)] bg-card p-1 text-primary"
                          dangerouslySetInnerHTML={{ __html: tpl.svgPreview }}
                        />
                      )}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[13px] font-semibold text-foreground">
                            {tpl.nameFa}
                          </span>
                          <Badge variant={meta.badgeVariant} className="gap-1 text-[10px]">
                            {meta.icon}
                            <span>{meta.labelFa}</span>
                          </Badge>
                          {tpl.isExperimental && (
                            <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.2 text-[9.5px] text-amber-300">
                              آزمایشی
                            </span>
                          )}
                          {tpl.folderName && (
                            <span className="rounded border border-[var(--separator-strong)] px-1.5 py-0.2 text-[9.5px] text-muted-foreground">
                              {tpl.folderName}
                            </span>
                          )}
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
                        <div className="font-mono text-[11px] text-muted-foreground" dir="ltr" style={{ unicodeBidi: "isolate" }}>
                          {tpl.code}
                          {tpl.dimensionsSummaryMm ? ` · ${tpl.dimensionsSummaryMm} mm` : ""}
                        </div>
                        {tpl.descriptionFa && (
                          <p className="text-[11.5px] text-muted-foreground leading-relaxed">
                            {tpl.descriptionFa}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <div className="flex items-center gap-1.5">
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
                            data-testid={`template-apply-btn-${tpl.code}`}
                            disabled={needsPart}
                            onClick={() => handleApply(tpl)}
                            className="h-7 gap-1 px-2.5 text-xs"
                          >
                            <Check className="size-3.5" />
                            <span>{projectStart ? (needsPart ? "نیاز به قطعه دارد" : "ساخت پروژه") : onNewProjectFromTemplate ? "افزودن به پروژه" : "اعمال"}</span>
                          </Button>
                        </div>
                        {onNewProjectFromTemplate && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            data-testid={`template-new-project-btn-${tpl.code}`}
                            onClick={() => {
                              onNewProjectFromTemplate(buildAppliedTemplateSnapshot(tpl), tpl);
                              onOpenChange(false);
                            }}
                            className="h-6 px-2 text-[10.5px]"
                          >
                            پروژه جدید از الگو
                          </Button>
                        )}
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

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">گروه نمایشی</label>
                <select
                  aria-label="گروه نمایشی الگو"
                  data-testid="template-save-display-category"
                  value={saveDisplayCategory}
                  onChange={(e) => setSaveDisplayCategory(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-xs"
                >
                  <option value="">خودکار</option>
                  {(
                    Object.entries(DISPLAY_CATEGORY_LABELS_FA) as Array<
                      [StudioTemplateDisplayCategory, string]
                    >
                  ).map(([key, labelFa]) => (
                    <option key={key} value={key}>
                      {labelFa}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">نام پوشه (اختیاری)</label>
                <Input
                  data-testid="template-save-folder"
                  value={saveFolderName}
                  onChange={(e) => setSaveFolderName(e.target.value)}
                  placeholder="مثلاً: کافی‌بار سفارشی"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">برچسب‌ها (با ویرگول)</label>
                <Input
                  data-testid="template-save-tags"
                  value={saveTagsText}
                  onChange={(e) => setSaveTagsText(e.target.value)}
                  placeholder="کلاسیک، قوس‌دار، نورمخفی"
                  className="h-8 text-xs"
                />
              </div>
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
