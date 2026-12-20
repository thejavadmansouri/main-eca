"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  FolderInput,
  FolderPlus,
  LayoutList,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";

import { useAuthStore } from "@/lib/auth-store";
import { licensedNavigation, useInstallationModules } from "@/lib/installation-modules";
import { filterNavByRole, NAV_SECTIONS } from "@/lib/nav";
import {
  buildSidebarEditorModel,
  CUSTOM_SECTION_COLOR_OPTIONS,
  CUSTOM_SECTION_ICON_OPTIONS,
  getCustomSectionColorTheme,
  useSidebarCustomization,
  type CustomSectionColorKey,
  type CustomSectionIconKey,
  type SidebarEditorItem,
  type SidebarEditorSection,
} from "@/lib/sidebar-config";
import { toFa } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type FilterTab = "all" | "installed" | "hidden";

function getEditorSectionTheme(section: SidebarEditorSection): {
  iconBg: string;
  iconColor: string;
} {
  const custom = getCustomSectionColorTheme(section.themeKey);
  if (custom) return custom;
  if (section.id === "sales") {
    return {
      iconBg: "bg-[var(--apple-blue-tint)]",
      iconColor: "text-[#0066d6] dark:text-[#409cff]",
    };
  }
  if (section.id === "workshop") {
    return {
      iconBg: "bg-[var(--apple-orange-tint)]",
      iconColor: "text-[var(--apple-orange)]",
    };
  }
  if (section.id === "inventory") {
    return {
      iconBg: "bg-[var(--apple-green-tint)]",
      iconColor: "text-[var(--apple-green)]",
    };
  }
  if (section.id === "finance") {
    return {
      iconBg: "bg-[var(--apple-purple-tint)]",
      iconColor: "text-[var(--apple-purple)]",
    };
  }
  if (section.id === "hr") {
    return {
      iconBg: "bg-[var(--apple-blue-tint)]",
      iconColor: "text-[var(--apple-teal)]",
    };
  }
  return {
    iconBg: "bg-[var(--fill-quaternary)]",
    iconColor: "text-foreground/80",
  };
}

function flattenLeaves(items: SidebarEditorItem[]): SidebarEditorItem[] {
  const out: SidebarEditorItem[] = [];
  for (const item of items) {
    if (item.children?.length) {
      out.push(...flattenLeaves(item.children));
    } else {
      out.push(item);
    }
  }
  return out;
}

interface CustomSectionFormState {
  mode: "create" | "edit";
  sectionId?: string;
  title: string;
  icon: CustomSectionIconKey;
  color: CustomSectionColorKey;
}

export function SidebarMenuPanel({ embedded }: { embedded?: boolean } = {}) {
  const user = useAuthStore((s) => s.user);
  const userKey = user?.id ?? "guest";
  const modules = useInstallationModules().data?.modules;

  const baseSections = React.useMemo(
    () =>
      licensedNavigation(
        filterNavByRole(
          NAV_SECTIONS,
          user?.role,
          user?.canManageSite,
          user?.permissions ?? [],
        ),
        modules,
      ),
    [user?.role, user?.canManageSite, user?.permissions, modules],
  );

  const {
    config,
    isCustomized,
    toggleSectionHidden,
    toggleItemHidden,
    renameSection,
    renameItem,
    moveSection,
    moveItemInContainer,
    moveItemToSection,
    addCustomSection,
    updateCustomSection,
    deleteCustomSection,
    resetAll,
  } = useSidebarCustomization(userKey);

  const editorSections = React.useMemo(
    () => buildSidebarEditorModel(baseSections, config),
    [baseSections, config],
  );

  const [query, setQuery] = React.useState("");
  const [filterTab, setFilterTab] = React.useState<FilterTab>("all");
  const [expandedSections, setExpandedSections] = React.useState<Record<string, boolean>>({});

  // وضعیت ویرایش عنوان درجا
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editingValue, setEditingValue] = React.useState("");

  // دیالوگ ساخت / ویرایش گروه سفارشی
  const [customDialog, setCustomDialog] = React.useState<CustomSectionFormState | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = React.useState<SidebarEditorSection | null>(
    null,
  );
  const [resetConfirmOpen, setResetConfirmOpen] = React.useState(false);

  const regularSectionIds = React.useMemo(
    () => editorSections.filter((s) => !s.pinned).map((s) => s.id),
    [editorSections],
  );

  const sectionOptions = React.useMemo(
    () =>
      editorSections.map((s) => ({
        id: s.id,
        label: s.title,
      })),
    [editorSections],
  );

  const stats = React.useMemo(() => {
    let totalItems = 0;
    let hiddenItems = 0;
    let hiddenSections = 0;
    for (const sec of editorSections) {
      if (sec.hidden) hiddenSections += 1;
      const leaves = flattenLeaves(sec.items);
      totalItems += leaves.length;
      for (const leaf of leaves) {
        if (sec.hidden || leaf.hidden) hiddenItems += 1;
      }
    }
    return {
      totalSections: editorSections.length,
      hiddenSections,
      totalItems,
      installedItems: totalItems - hiddenItems,
      hiddenItems,
    };
  }, [editorSections]);

  const normalizedQuery = query.trim().toLowerCase();

  const matchesText = React.useCallback(
    (title: string, originalTitle: string, href?: string) => {
      if (!normalizedQuery) return true;
      return (
        title.toLowerCase().includes(normalizedQuery) ||
        originalTitle.toLowerCase().includes(normalizedQuery) ||
        (href ? href.toLowerCase().includes(normalizedQuery) : false)
      );
    },
    [normalizedQuery],
  );

  const filteredSections = React.useMemo(() => {
    const filterItem = (
      item: SidebarEditorItem,
      sectionHidden: boolean,
    ): SidebarEditorItem | null => {
      const effectiveHidden = sectionHidden || item.hidden;
      if (item.children?.length) {
        const groupMatched = matchesText(item.title, item.originalTitle);
        const filteredChildren = item.children
          .map((c) => {
            const childHidden = effectiveHidden || c.hidden;
            const childTextOk =
              groupMatched || matchesText(c.title, c.originalTitle, c.href);
            if (!childTextOk) return null;
            if (filterTab === "installed" && childHidden) return null;
            if (filterTab === "hidden" && !childHidden) return null;
            return c;
          })
          .filter((c): c is SidebarEditorItem => c !== null);

        if (filteredChildren.length > 0) {
          return { ...item, children: filteredChildren };
        }
        if (
          groupMatched &&
          ((filterTab === "hidden" && effectiveHidden) ||
            (filterTab === "installed" && !effectiveHidden) ||
            filterTab === "all")
        ) {
          return item;
        }
        return null;
      }

      if (!matchesText(item.title, item.originalTitle, item.href)) return null;
      if (filterTab === "installed" && effectiveHidden) return null;
      if (filterTab === "hidden" && !effectiveHidden) return null;
      return item;
    };

    return editorSections
      .map((sec) => {
        const secTitleMatched = matchesText(sec.title, sec.originalTitle);
        const matchingItems = sec.items
          .map((it) =>
            secTitleMatched && normalizedQuery
              ? filterItem(it, sec.hidden) ??
                (filterTab === "all" ||
                (filterTab === "hidden" && (sec.hidden || it.hidden)) ||
                (filterTab === "installed" && !sec.hidden && !it.hidden)
                  ? it
                  : null)
              : filterItem(it, sec.hidden),
          )
          .filter((it): it is SidebarEditorItem => it !== null);

        // گروه‌های سفارشی خالی هم در حالت «همه» و بدون جستجو نمایش داده شوند تا کاربر ببیند ساخته شده
        if (
          sec.isCustom &&
          sec.items.length === 0 &&
          !normalizedQuery &&
          (filterTab === "all" ||
            (filterTab === "hidden" && sec.hidden) ||
            (filterTab === "installed" && !sec.hidden))
        ) {
          return sec;
        }

        if (matchingItems.length > 0) {
          return { ...sec, items: matchingItems };
        }

        if (
          secTitleMatched &&
          ((filterTab === "hidden" && sec.hidden) ||
            (filterTab === "installed" && !sec.hidden) ||
            (filterTab === "all" && sec.items.length === 0))
        ) {
          return { ...sec, items: matchingItems };
        }

        return null;
      })
      .filter((s): s is SidebarEditorSection => s !== null);
  }, [editorSections, filterTab, matchesText, normalizedQuery]);

  const startEditing = (id: string, currentTitle: string) => {
    setEditingId(id);
    setEditingValue(currentTitle);
  };

  const cancelEditing = () => {
    setEditingId(null);
    setEditingValue("");
  };

  const saveSectionTitle = (section: SidebarEditorSection) => {
    renameSection(section.id, editingValue, section.originalTitle);
    toast.success("عنوان بخش به‌روزرسانی شد");
    cancelEditing();
  };

  const saveItemTitle = (item: SidebarEditorItem) => {
    renameItem(item.id, editingValue, item.originalTitle);
    toast.success("عنوان زیرمنو به‌روزرسانی شد");
    cancelEditing();
  };

  const handleSaveCustomDialog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customDialog) return;
    const trimmed = customDialog.title.trim();
    if (!trimmed) {
      toast.error("لطفاً نام گروه را وارد کنید");
      return;
    }
    if (customDialog.mode === "create") {
      const created = addCustomSection(
        trimmed,
        customDialog.icon,
        customDialog.color,
      );
      if (created) {
        setExpandedSections((prev) => ({ ...prev, [created.id]: true }));
        toast.success(`گروه «${created.title}» ساخته شد`);
      }
    } else if (customDialog.sectionId) {
      updateCustomSection(customDialog.sectionId, {
        title: trimmed,
        icon: customDialog.icon,
        color: customDialog.color,
      });
      toast.success("مشخصات گروه سفارشی ذخیره شد");
    }
    setCustomDialog(null);
  };

  const isSectionExpanded = (secId: string) => {
    if (normalizedQuery || filterTab === "hidden") return true;
    return expandedSections[secId] ?? true;
  };

  const toggleExpandAll = (open: boolean) => {
    const next: Record<string, boolean> = {};
    for (const sec of editorSections) {
      next[sec.id] = open;
    }
    setExpandedSections(next);
  };

  const renderItemRow = (
    item: SidebarEditorItem,
    containerId: string,
    siblingIds: string[],
    index: number,
    sectionHidden: boolean,
    nested = false,
  ) => {
    const Icon = item.icon;
    const isEditing = editingId === `item:${item.id}`;
    const isRenamed = item.title !== item.originalTitle;
    const isMoved = item.sectionId !== item.originalSectionId;
    const isDetachedFromGroup =
      !!item.originalParentGroupId && !nested;
    const isInstalled = !item.hidden;
    const effectiveHidden = sectionHidden || item.hidden;

    return (
      <div
        key={item.id}
        data-testid={`menu-editor-item-${item.id}`}
        className={cn(
          "flex flex-col gap-2 rounded-xl border px-3 py-2.5 transition-colors sm:flex-row sm:items-center sm:justify-between",
          nested && "ms-5 bg-muted/20",
          effectiveHidden
            ? "border-dashed border-amber-500/35 bg-amber-500/[0.04]"
            : "border-border/70 bg-card hover:border-border",
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {/* دکمه‌های ترتیب بالا/پایین */}
          <div className="flex shrink-0 flex-col gap-0.5">
            <button
              type="button"
              disabled={index === 0}
              onClick={() =>
                moveItemInContainer(containerId, siblingIds, item.id, "up")
              }
              aria-label={`انتقال ${item.title} به بالا`}
              title="انتقال به بالا"
              className="flex size-5 items-center justify-center rounded border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowUp className="size-3" />
            </button>
            <button
              type="button"
              disabled={index === siblingIds.length - 1}
              onClick={() =>
                moveItemInContainer(containerId, siblingIds, item.id, "down")
              }
              aria-label={`انتقال ${item.title} به پایین`}
              title="انتقال به پایین"
              className="flex size-5 items-center justify-center rounded border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowDown className="size-3" />
            </button>
          </div>

          <div
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg border",
              effectiveHidden
                ? "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                : "border-border/60 bg-muted/40 text-muted-foreground",
            )}
          >
            <Icon className="size-4" />
          </div>

          <div className="min-w-0 flex-1">
            {isEditing ? (
              <div className="flex items-center gap-1.5">
                <Input
                  value={editingValue}
                  onChange={(e) => setEditingValue(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveItemTitle(item);
                    if (e.key === "Escape") cancelEditing();
                  }}
                  autoFocus
                  className="h-8 text-xs"
                  aria-label="عنوان جدید زیرمنو"
                />
                <Button
                  type="button"
                  size="icon"
                  variant="default"
                  className="size-8 shrink-0"
                  onClick={() => saveItemTitle(item)}
                  title="ذخیره نام"
                >
                  <Check className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-8 shrink-0"
                  onClick={cancelEditing}
                  title="انصراف"
                >
                  <X className="size-3.5" />
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "truncate text-xs font-semibold",
                    effectiveHidden
                      ? "text-muted-foreground line-through decoration-amber-500/60"
                      : "text-foreground",
                  )}
                >
                  {item.title}
                </span>
                {item.children?.length ? (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                    زیرگروه ({toFa(item.children.length)})
                  </Badge>
                ) : null}
                {isRenamed && (
                  <span className="inline-flex items-center gap-1 text-[10.5px] text-muted-foreground">
                    <span>(اصلی: {item.originalTitle})</span>
                    <button
                      type="button"
                      onClick={() => renameItem(item.id, "", item.originalTitle)}
                      className="text-primary hover:underline cursor-pointer"
                      title="بازگشت به نام اصلی"
                    >
                      بازگردانی
                    </button>
                  </span>
                )}
                {(isMoved || isDetachedFromGroup) && (
                  <Badge
                    variant="secondary"
                    className="text-[10px] px-1.5 py-0 bg-primary/10 text-primary"
                  >
                    جابه‌جاشده
                  </Badge>
                )}
                {item.hidden ? (
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0"
                  >
                    حذف‌شده از منو
                  </Badge>
                ) : sectionHidden ? (
                  <Badge
                    variant="outline"
                    className="border-amber-500/30 text-amber-700 dark:text-amber-300 text-[10px] px-1.5 py-0"
                  >
                    گروه مخفی است
                  </Badge>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* عملیات روی هر زیرمنو */}
        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
          {/* انتقال به گروه دیگر */}
          <div className="flex items-center gap-1" title="انتقال این زیرمنو به گروه دیگر">
            <FolderInput className="size-3.5 text-muted-foreground hidden md:block" />
            <select
              aria-label={`انتقال ${item.title} به گروه دیگر`}
              value={nested ? "__parent__" : item.sectionId}
              onChange={(e) => {
                const val = e.target.value;
                moveItemToSection(
                  item.id,
                  val,
                  item.originalSectionId,
                  !!item.originalParentGroupId,
                );
                toast.success(`«${item.title}» به گروه انتخابی منتقل شد`);
              }}
              className="h-7 max-w-[155px] rounded-md border border-border/80 bg-background px-2 text-[11px] font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              {item.originalParentGroupId && (
                <option value="__parent__">زیرگروه اصلی (انبارگردانی)</option>
              )}
              {sectionOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* تغییر نام */}
          {!isEditing && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-foreground"
              onClick={() => startEditing(`item:${item.id}`, item.title)}
              title="ویرایش عنوان"
              aria-label={`ویرایش عنوان ${item.title}`}
            >
              <Pencil className="size-3.5" />
            </Button>
          )}

          {/* باز کردن مستقیم صفحه (مخصوصاً کاربردی برای منوهای مخفی‌شده) */}
          {item.href && (
            <Button
              asChild
              variant="ghost"
              size="icon"
              className="size-7 text-muted-foreground hover:text-primary"
              title="باز کردن مستقیم این صفحه"
            >
              <Link
                href={item.href}
                aria-label={`باز کردن صفحه ${item.title}`}
              >
                <ExternalLink className="size-3.5" />
              </Link>
            </Button>
          )}

          {/* دکمه حذف / نصب در منوی سمت راست */}
          <div className="flex items-center gap-1.5 border-s border-border/70 ps-2">
            {isInstalled ? (
              <>
                <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 hidden sm:inline">
                  نصب‌شده
                </span>
                <Switch
                  checked={true}
                  onCheckedChange={() => {
                    toggleItemHidden(item.id, true);
                    toast.info(`«${item.title}» از منوی سمت راست برداشته شد`);
                  }}
                  aria-label={`حذف ${item.title} از منوی سمت راست`}
                />
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="default"
                className="h-7 gap-1 px-2.5 text-[11px]"
                onClick={() => {
                  toggleItemHidden(item.id, false);
                  toast.success(`«${item.title}» دوباره در منوی سمت راست نصب شد`);
                }}
              >
                <Plus className="size-3" />
                <span>نصب در منو</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5" dir="rtl">
      <PageHeader
        compact={embedded}
        title="شخصی‌سازی منوی سمت راست (سایدبار)"
        description="تغییر نام، چیدمان، ساخت گروه جدید و حذف یا نصب مجدد هر منو و زیرمنو — اختصاصی برای حساب کاربری شما"
        icon={LayoutList}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5 text-xs"
              onClick={() =>
                setCustomDialog({
                  mode: "create",
                  title: "",
                  icon: "star",
                  color: "blue",
                })
              }
            >
              <FolderPlus className="size-3.5" />
              <span>ساخت گروه جدید</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!isCustomized}
              className="gap-1.5 text-xs"
              onClick={() => setResetConfirmOpen(true)}
            >
              <RotateCcw className="size-3.5" />
              <span>بازگشت به پیش‌فرض</span>
            </Button>
          </div>
        }
      />

      {/* کارت راهنما و آمار زنده */}
      <Card className="border-border/80 p-4 shadow-xs space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                <Eye className="size-3.5" />
                {toFa(stats.installedItems)} مورد نصب‌شده در سایدبار
              </span>
              <span
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5",
                  stats.hiddenItems > 0
                    ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <EyeOff className="size-3.5" />
                {toFa(stats.hiddenItems)} مورد نصب‌نشده (مخفی)
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground">
                {toFa(stats.totalSections)} سرگروه
              </span>
            </div>
            <p className="text-[11.5px] text-muted-foreground">
              حذف یک گزینه از منو به معنی پاک‌شدن آن از سیستم نیست؛ فقط در منوی سمت راست نمایش داده نمی‌شود و هر زمان بخواهید از همین صفحه می‌توانید دوباره نصبش کنید یا مستقیم وارد صفحه‌اش شوید.
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => toggleExpandAll(true)}
            >
              باز کردن همه
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-[11px]"
              onClick={() => toggleExpandAll(false)}
            >
              بستن همه
            </Button>
          </div>
        </div>

        {/* نوار جستجو و فیلتر */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجوی نام بخش یا زیرمنو..."
              className="h-9 ps-8 text-xs"
            />
          </div>

          <div
            role="tablist"
            aria-label="فیلتر وضعیت منوها"
            className="inline-flex rounded-[9px] bg-[rgba(118,118,128,0.12)] p-[2px] dark:bg-[rgba(118,118,128,0.2)]"
          >
            {(
              [
                { key: "all", label: `همه (${toFa(stats.totalItems)})` },
                {
                  key: "installed",
                  label: `نصب‌شده (${toFa(stats.installedItems)})`,
                },
                {
                  key: "hidden",
                  label: `نصب‌نشده (${toFa(stats.hiddenItems)})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                role="tab"
                aria-selected={filterTab === opt.key}
                onClick={() => setFilterTab(opt.key)}
                className={cn(
                  "rounded-[7px] px-3 py-1 text-[11.5px] font-semibold transition-all cursor-pointer",
                  filterTab === opt.key
                    ? "bg-card text-foreground shadow-2xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* لیست بخش‌ها و زیرمنوها */}
      {filteredSections.length === 0 ? (
        <Card className="p-8 text-center border-dashed">
          <p className="text-sm font-medium text-muted-foreground">
            {filterTab === "hidden"
              ? "هیچ منو یا زیرمنویی از سایدبار حذف (مخفی) نشده است."
              : "موردی مطابق جستجوی شما پیدا نشد."}
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredSections.map((section) => {
            const SectionIcon = section.icon;
            const theme = getEditorSectionTheme(section);
            const expanded = isSectionExpanded(section.id);
            const isEditingSec = editingId === `sec:${section.id}`;
            const isRenamedSec =
              !section.pinned && section.title !== section.originalTitle;
            const regularIdx = regularSectionIds.indexOf(section.id);
            const allSecLeaves = flattenLeaves(section.items);
            const visibleSecLeaves = allSecLeaves.filter(
              (it) => !section.hidden && !it.hidden,
            ).length;
            const topLevelItemIds = section.items.map((it) => it.id);

            return (
              <Card
                key={section.id}
                data-testid={`menu-editor-section-${section.id}`}
                className={cn(
                  "overflow-hidden transition-colors shadow-xs",
                  section.hidden
                    ? "border-dashed border-amber-500/45 bg-amber-500/[0.03]"
                    : "border-border/80",
                )}
              >
                {/* سربرگ سرگروه */}
                <div className="flex flex-col gap-2.5 border-b border-border/60 bg-muted/25 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {/* ترتیب سرگروه */}
                    {!section.pinned ? (
                      <div className="flex shrink-0 flex-col gap-0.5">
                        <button
                          type="button"
                          disabled={regularIdx <= 0}
                          onClick={() =>
                            moveSection(regularSectionIds, section.id, "up")
                          }
                          aria-label={`انتقال بخش ${section.title} به بالا`}
                          title="انتقال بخش به بالا"
                          className="flex size-5 items-center justify-center rounded border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="size-3" />
                        </button>
                        <button
                          type="button"
                          disabled={
                            regularIdx === -1 ||
                            regularIdx >= regularSectionIds.length - 1
                          }
                          onClick={() =>
                            moveSection(regularSectionIds, section.id, "down")
                          }
                          aria-label={`انتقال بخش ${section.title} به پایین`}
                          title="انتقال بخش به پایین"
                          className="flex size-5 items-center justify-center rounded border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="size-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-5 shrink-0" />
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSections((prev) => ({
                          ...prev,
                          [section.id]: !expanded,
                        }))
                      }
                      aria-expanded={expanded}
                      className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-muted cursor-pointer"
                      title={expanded ? "بستن زیرمنوها" : "باز کردن زیرمنوها"}
                    >
                      <ChevronDown
                        className={cn(
                          "size-4 text-muted-foreground transition-transform duration-150",
                          !expanded && "-rotate-90",
                        )}
                      />
                    </button>

                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-lg",
                        theme.iconBg,
                        theme.iconColor,
                      )}
                    >
                      <SectionIcon className="size-4" />
                    </span>

                    <div className="min-w-0 flex-1">
                      {isEditingSec ? (
                        <div className="flex items-center gap-1.5 max-w-sm">
                          <Input
                            value={editingValue}
                            onChange={(e) => setEditingValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveSectionTitle(section);
                              if (e.key === "Escape") cancelEditing();
                            }}
                            autoFocus
                            className="h-8 text-xs font-semibold"
                            aria-label="عنوان جدید بخش"
                          />
                          <Button
                            type="button"
                            size="icon"
                            className="size-8 shrink-0"
                            onClick={() => saveSectionTitle(section)}
                            title="ذخیره عنوان"
                          >
                            <Check className="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="size-8 shrink-0"
                            onClick={cancelEditing}
                            title="انصراف"
                          >
                            <X className="size-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <h3
                            className={cn(
                              "text-sm font-bold",
                              section.hidden
                                ? "text-muted-foreground line-through decoration-amber-500/70"
                                : "text-foreground",
                            )}
                          >
                            {section.title}
                          </h3>
                          {section.pinned && (
                            <Badge variant="secondary" className="text-[10px]">
                              سنجاق بالای منو
                            </Badge>
                          )}
                          {section.isCustom && (
                            <Badge
                              variant="outline"
                              className="border-primary/35 bg-primary/10 text-primary text-[10px]"
                            >
                              گروه سفارشی
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-[10px] tabular-nums">
                            {toFa(visibleSecLeaves)} از {toFa(allSecLeaves.length)} فعال
                          </Badge>
                          {isRenamedSec && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                              <span>(اصلی: {section.originalTitle})</span>
                              <button
                                type="button"
                                onClick={() =>
                                  renameSection(
                                    section.id,
                                    "",
                                    section.originalTitle,
                                  )
                                }
                                className="text-primary hover:underline cursor-pointer"
                              >
                                بازگردانی
                              </button>
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* کنترل‌های سرگروه */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    {!section.pinned && !isEditingSec && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          startEditing(`sec:${section.id}`, section.title)
                        }
                      >
                        <Pencil className="size-3" />
                        <span>تغییر نام</span>
                      </Button>
                    )}

                    {section.isCustom && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                          onClick={() =>
                            setCustomDialog({
                              mode: "edit",
                              sectionId: section.id,
                              title: section.title,
                              icon: section.iconKey ?? "folder",
                              color: section.colorKey ?? "blue",
                            })
                          }
                        >
                          <Palette className="size-3" />
                          <span>آیکون و رنگ</span>
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-rose-600 hover:bg-rose-500/10 hover:text-rose-700"
                          onClick={() => setDeleteTarget(section)}
                          title="حذف گروه سفارشی"
                          aria-label={`حذف گروه ${section.title}`}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </>
                    )}

                    {/* حذف / نصب کل بخش در منوی سمت راست */}
                    <div className="flex items-center gap-2 border-s border-border/70 ps-2.5">
                      {!section.hidden ? (
                        <>
                          <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                            فعال در منو
                          </span>
                          <Switch
                            checked={true}
                            onCheckedChange={() => {
                              toggleSectionHidden(section.id, true);
                              toast.info(
                                `بخش «${section.title}» از منوی سمت راست برداشته شد`,
                              );
                            }}
                            aria-label={`حذف بخش ${section.title} از منو`}
                          />
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          className="h-7 gap-1 px-2.5 text-[11px]"
                          onClick={() => {
                            toggleSectionHidden(section.id, false);
                            toast.success(
                              `بخش «${section.title}» دوباره در منوی سمت راست نصب شد`,
                            );
                          }}
                        >
                          <Plus className="size-3" />
                          <span>نصب کل بخش</span>
                        </Button>
                      )}
                    </div>
                  </div>
                </div>

                {/* زیرمنوهای بخش */}
                {expanded && (
                  <div className="space-y-2 p-3">
                    {section.items.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-border/70 px-3 py-4 text-center text-xs text-muted-foreground">
                        هنوز زیرمنویی در این گروه نیست. با انتخاب این گروه از منوی «انتقال به گروه» کنار هر زیرمنو، می‌توانید آیتم‌های دلخواه را اینجا جمع کنید.
                      </p>
                    ) : (
                      section.items.map((item, idx) => (
                        <React.Fragment key={item.id}>
                          {renderItemRow(
                            item,
                            section.id,
                            topLevelItemIds,
                            idx,
                            section.hidden,
                            false,
                          )}
                          {item.children?.length ? (
                            <div className="space-y-1.5">
                              {item.children.map((child, childIdx) =>
                                renderItemRow(
                                  child,
                                  item.id,
                                  item.children!.map((c) => c.id),
                                  childIdx,
                                  section.hidden || item.hidden,
                                  true,
                                ),
                              )}
                            </div>
                          ) : null}
                        </React.Fragment>
                      ))
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* دیالوگ ساخت یا ویرایش گروه سفارشی */}
      <Dialog
        open={!!customDialog}
        onOpenChange={(open) => {
          if (!open) setCustomDialog(null);
        }}
      >
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader className="text-right">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <FolderPlus className="size-4 text-primary" />
              <span>
                {customDialog?.mode === "edit"
                  ? "ویرایش گروه سفارشی"
                  : "ساخت گروه جدید در منوی سمت راست"}
              </span>
            </DialogTitle>
            <DialogDescription className="text-xs text-right">
              پس از ساخت گروه، می‌توانید هر زیرمنویی را از گروه‌های دیگر به این گروه منتقل کنید.
            </DialogDescription>
          </DialogHeader>

          {customDialog && (
            <form onSubmit={handleSaveCustomDialog} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  عنوان گروه
                </label>
                <Input
                  value={customDialog.title}
                  onChange={(e) =>
                    setCustomDialog({ ...customDialog, title: e.target.value })
                  }
                  placeholder="مثلاً: کارهای روزمره من، پیگیری فوری..."
                  autoFocus
                  className="text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  رنگ آیکون
                </label>
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_SECTION_COLOR_OPTIONS.map((c) => {
                    const selected = customDialog.color === c.key;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() =>
                          setCustomDialog({ ...customDialog, color: c.key })
                        }
                        className={cn(
                          "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-all cursor-pointer",
                          selected
                            ? "border-primary bg-primary/10 text-foreground ring-1 ring-primary/30"
                            : "border-border/70 text-muted-foreground hover:bg-muted/50",
                        )}
                      >
                        <span className={cn("size-2.5 rounded-full", c.swatchClass)} />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">
                  انتخاب آیکون
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {CUSTOM_SECTION_ICON_OPTIONS.map((opt) => {
                    const OptIcon = opt.icon;
                    const selected = customDialog.icon === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() =>
                          setCustomDialog({ ...customDialog, icon: opt.key })
                        }
                        className={cn(
                          "flex flex-col items-center gap-1 rounded-lg border py-2 text-[11px] font-medium transition-all cursor-pointer",
                          selected
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border/70 text-muted-foreground hover:bg-muted/50 hover:text-foreground",
                        )}
                      >
                        <OptIcon className="size-4" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <DialogFooter className="gap-2 sm:justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setCustomDialog(null)}
                >
                  انصراف
                </Button>
                <Button type="submit" size="sm">
                  {customDialog.mode === "edit" ? "ذخیره تغییرات" : "ایجاد گروه"}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* تأیید حذف گروه سفارشی */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>
              حذف گروه سفارشی «{deleteTarget?.title}»؟
            </AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              این گروه از منوی سمت راست حذف می‌شود، اما هیچ زیرمنویی پاک نمی‌شود؛ تمام زیرمنوهای داخل آن به‌صورت خودکار به گروه اصلی خود برمی‌گردند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTarget) {
                  deleteCustomSection(deleteTarget.id);
                  toast.success(`گروه «${deleteTarget.title}» حذف شد`);
                }
                setDeleteTarget(null);
              }}
            >
              حذف گروه
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* تأیید بازگشت به حالت پیش‌فرض */}
      <AlertDialog open={resetConfirmOpen} onOpenChange={setResetConfirmOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader className="text-right">
            <AlertDialogTitle>بازگشت منو به حالت پیش‌فرض؟</AlertDialogTitle>
            <AlertDialogDescription className="text-right">
              همه تغییرات منوی سمت راست شما (نام‌های سفارشی، ترتیب‌ها، گروه‌های ساخته‌شده و آیتم‌های مخفی) به حالت استاندارد کاردو برمی‌گردد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                resetAll();
                toast.success("منوی سمت راست به حالت پیش‌فرض بازگشت");
                setResetConfirmOpen(false);
              }}
            >
              بازگشت به پیش‌فرض
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
