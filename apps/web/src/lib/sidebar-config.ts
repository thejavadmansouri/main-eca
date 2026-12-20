"use client";

import * as React from "react";
import {
  Briefcase,
  ClipboardList,
  Folder,
  Layers,
  Settings,
  ShoppingCart,
  Sparkles,
  Star,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import {
  getNavItemId,
  getNavSectionId,
  type NavItem,
  type NavSection,
} from "./nav";
import { getMySidebarConfig, saveMySidebarConfig } from "./api";

export const SIDEBAR_CONFIG_VERSION = 1 as const;
export const SIDEBAR_CONFIG_EVENT = "kardo:sidebar-config-change";

export type CustomSectionIconKey =
  | "folder"
  | "star"
  | "layers"
  | "briefcase"
  | "wrench"
  | "warehouse"
  | "wallet"
  | "users"
  | "settings"
  | "sparkles"
  | "clipboard"
  | "shopping-cart";

export type CustomSectionColorKey =
  | "blue"
  | "orange"
  | "green"
  | "purple"
  | "red"
  | "teal"
  | "slate";

export interface CustomSidebarSection {
  id: string;
  title: string;
  icon: CustomSectionIconKey;
  color: CustomSectionColorKey;
}

export interface SidebarCustomization {
  version: 1;
  /** شناسه‌های بخش‌هایی که از منوی سمت راست حذف (مخفی) شده‌اند */
  hiddenSections: string[];
  /** شناسه‌های آیتم‌ها و زیرمنوهایی که از منوی سمت راست حذف (مخفی) شده‌اند */
  hiddenItems: string[];
  /** عنوان سفارشی بخش‌ها: sectionId -> title */
  sectionTitles: Record<string, string>;
  /** عنوان سفارشی آیتم‌ها و زیرمنوها: itemId -> title */
  itemTitles: Record<string, string>;
  /** ترتیب دلخواه بخش‌های غیرسنجاق‌شده */
  sectionOrder: string[];
  /** جابه‌جایی آیتم/زیرمنو به بخش دیگر: itemId -> targetSectionId */
  itemSectionOverrides: Record<string, string>;
  /** ترتیب دلخواه آیتم‌ها درون هر بخش یا گروه: containerId -> itemIds[] */
  itemOrders: Record<string, string[]>;
  /** بخش‌های سفارشی ساخته‌شده توسط کاربر */
  customSections: CustomSidebarSection[];
  updatedAt?: string;
}

export const CUSTOM_SECTION_ICON_OPTIONS: ReadonlyArray<{
  key: CustomSectionIconKey;
  label: string;
  icon: LucideIcon;
}> = [
  { key: "folder", label: "پوشه", icon: Folder },
  { key: "star", label: "ستاره", icon: Star },
  { key: "sparkles", label: "ویژه", icon: Sparkles },
  { key: "layers", label: "لایه‌ها", icon: Layers },
  { key: "briefcase", label: "اداری", icon: Briefcase },
  { key: "wrench", label: "کارگاه", icon: Wrench },
  { key: "warehouse", label: "انبار", icon: Warehouse },
  { key: "wallet", label: "مالی", icon: Wallet },
  { key: "shopping-cart", label: "فروش", icon: ShoppingCart },
  { key: "clipboard", label: "وظایف", icon: ClipboardList },
  { key: "users", label: "افراد", icon: Users },
  { key: "settings", label: "تنظیمات", icon: Settings },
];

export const CUSTOM_SECTION_COLOR_OPTIONS: ReadonlyArray<{
  key: CustomSectionColorKey;
  label: string;
  iconBg: string;
  iconColor: string;
  swatchClass: string;
}> = [
  {
    key: "blue",
    label: "آبی",
    iconBg: "bg-[var(--apple-blue-tint)]",
    iconColor: "text-[#0066d6] dark:text-[#409cff]",
    swatchClass: "bg-[#007aff]",
  },
  {
    key: "orange",
    label: "نارنجی",
    iconBg: "bg-[var(--apple-orange-tint)]",
    iconColor: "text-[var(--apple-orange)]",
    swatchClass: "bg-[#ff9500]",
  },
  {
    key: "green",
    label: "سبز",
    iconBg: "bg-[var(--apple-green-tint)]",
    iconColor: "text-[var(--apple-green)]",
    swatchClass: "bg-[#34c759]",
  },
  {
    key: "purple",
    label: "بنفش",
    iconBg: "bg-[var(--apple-purple-tint)]",
    iconColor: "text-[var(--apple-purple)]",
    swatchClass: "bg-[#af52de]",
  },
  {
    key: "red",
    label: "قرمز",
    iconBg: "bg-[var(--apple-red-tint)]",
    iconColor: "text-[var(--apple-red)]",
    swatchClass: "bg-[#ff3b30]",
  },
  {
    key: "teal",
    label: "فیروزه‌ای",
    iconBg: "bg-[var(--apple-blue-tint)]",
    iconColor: "text-[var(--apple-teal)]",
    swatchClass: "bg-[#30b0c7]",
  },
  {
    key: "slate",
    label: "خاکستری",
    iconBg: "bg-[var(--fill-quaternary)]",
    iconColor: "text-foreground/80",
    swatchClass: "bg-muted-foreground",
  },
];

const ICON_MAP = new Map<CustomSectionIconKey, LucideIcon>(
  CUSTOM_SECTION_ICON_OPTIONS.map((o) => [o.key, o.icon]),
);

const COLOR_MAP = new Map<
  CustomSectionColorKey,
  (typeof CUSTOM_SECTION_COLOR_OPTIONS)[number]
>(CUSTOM_SECTION_COLOR_OPTIONS.map((o) => [o.key, o]));

export function getCustomSectionIcon(key?: string): LucideIcon {
  return (key && ICON_MAP.get(key as CustomSectionIconKey)) || Folder;
}

export function getCustomSectionColorTheme(
  key?: string,
): { iconBg: string; iconColor: string } | null {
  if (!key) return null;
  const entry = COLOR_MAP.get(key as CustomSectionColorKey);
  if (!entry) return null;
  return { iconBg: entry.iconBg, iconColor: entry.iconColor };
}

export function createEmptySidebarCustomization(): SidebarCustomization {
  return {
    version: SIDEBAR_CONFIG_VERSION,
    hiddenSections: [],
    hiddenItems: [],
    sectionTitles: {},
    itemTitles: {},
    sectionOrder: [],
    itemSectionOverrides: {},
    itemOrders: {},
    customSections: [],
  };
}

export function isSidebarCustomizationEmpty(
  config: SidebarCustomization | null | undefined,
): boolean {
  if (!config) return true;
  return (
    config.hiddenSections.length === 0 &&
    config.hiddenItems.length === 0 &&
    Object.keys(config.sectionTitles).length === 0 &&
    Object.keys(config.itemTitles).length === 0 &&
    config.sectionOrder.length === 0 &&
    Object.keys(config.itemSectionOverrides).length === 0 &&
    Object.keys(config.itemOrders).length === 0 &&
    config.customSections.length === 0
  );
}

function uniqueStrings(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of input) {
    if (typeof v === "string" && v.trim().length > 0 && !seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

function sanitizeStringRecord(
  input: unknown,
  maxValueLength = 80,
): Record<string, string> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof k === "string" && k.length > 0 && typeof v === "string") {
      const trimmed = v.trim().slice(0, maxValueLength);
      if (trimmed.length > 0) {
        out[k] = trimmed;
      }
    }
  }
  return out;
}

function sanitizeStringArrayRecord(
  input: unknown,
): Record<string, string[]> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (typeof k === "string" && k.length > 0) {
      const arr = uniqueStrings(v);
      if (arr.length > 0) {
        out[k] = arr;
      }
    }
  }
  return out;
}

function sanitizeCustomSections(input: unknown): CustomSidebarSection[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: CustomSidebarSection[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const obj = raw as Record<string, unknown>;
    const id = typeof obj.id === "string" ? obj.id.trim() : "";
    const title = typeof obj.title === "string" ? obj.title.trim().slice(0, 80) : "";
    if (!id.startsWith("custom:") || !title || seen.has(id)) continue;
    seen.add(id);
    const icon: CustomSectionIconKey =
      typeof obj.icon === "string" && ICON_MAP.has(obj.icon as CustomSectionIconKey)
        ? (obj.icon as CustomSectionIconKey)
        : "folder";
    const color: CustomSectionColorKey =
      typeof obj.color === "string" && COLOR_MAP.has(obj.color as CustomSectionColorKey)
        ? (obj.color as CustomSectionColorKey)
        : "blue";
    out.push({ id, title, icon, color });
  }
  return out;
}

export function normalizeSidebarCustomization(
  raw: unknown,
): SidebarCustomization {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptySidebarCustomization();
  }
  const obj = raw as Record<string, unknown>;
  const normalized: SidebarCustomization = {
    version: SIDEBAR_CONFIG_VERSION,
    hiddenSections: uniqueStrings(obj.hiddenSections),
    hiddenItems: uniqueStrings(obj.hiddenItems),
    sectionTitles: sanitizeStringRecord(obj.sectionTitles),
    itemTitles: sanitizeStringRecord(obj.itemTitles),
    sectionOrder: uniqueStrings(obj.sectionOrder),
    itemSectionOverrides: sanitizeStringRecord(obj.itemSectionOverrides, 120),
    itemOrders: sanitizeStringArrayRecord(obj.itemOrders),
    customSections: sanitizeCustomSections(obj.customSections),
  };
  if (typeof obj.updatedAt === "string" && obj.updatedAt.length > 0) {
    normalized.updatedAt = obj.updatedAt;
  }
  return normalized;
}

export function getSidebarConfigStorageKey(userKey: string): string {
  return `kardo:sidebar-config:${userKey}`;
}

export function readSidebarCustomization(userKey: string): SidebarCustomization {
  if (typeof window === "undefined") return createEmptySidebarCustomization();
  try {
    const raw = window.localStorage.getItem(getSidebarConfigStorageKey(userKey));
    if (!raw) return createEmptySidebarCustomization();
    return normalizeSidebarCustomization(JSON.parse(raw));
  } catch {
    return createEmptySidebarCustomization();
  }
}

export function writeSidebarCustomization(
  userKey: string,
  config: SidebarCustomization,
  emitEvent = true,
): void {
  if (typeof window === "undefined") return;
  try {
    const key = getSidebarConfigStorageKey(userKey);
    if (isSidebarCustomizationEmpty(config)) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(config));
    }
    if (emitEvent) {
      window.dispatchEvent(
        new CustomEvent(SIDEBAR_CONFIG_EVENT, { detail: { userKey } }),
      );
    }
  } catch {
    /* نادیده گرفتن خطای ذخیره‌سازی */
  }
}

function sortByOrder<T>(
  list: T[],
  order: string[] | undefined,
  getId: (entry: T) => string,
): T[] {
  if (!order || order.length === 0 || list.length <= 1) return list;
  const rank = new Map<string, number>();
  order.forEach((id, idx) => rank.set(id, idx));
  return list
    .map((item, originalIndex) => ({
      item,
      originalIndex,
      rank: rank.get(getId(item)),
    }))
    .sort((a, b) => {
      if (a.rank !== undefined && b.rank !== undefined) return a.rank - b.rank;
      if (a.rank !== undefined) return -1;
      if (b.rank !== undefined) return 1;
      return a.originalIndex - b.originalIndex;
    })
    .map((entry) => entry.item);
}

/**
 * پیکربندی شخصی‌سازی کاربر را روی ساختار منوهای مجاز اعمال می‌کند.
 *
 * ترتیب اجرا:
 * 1. افزودن بخش‌های سفارشی کاربر
 * 2. جابه‌جایی آیتم‌ها/زیرمنوها به بخش مقصد (itemSectionOverrides)
 * 3. تغییر عنوان بخش‌ها، گروه‌ها و زیرمنوها
 * 4. مرتب‌سازی بخش‌ها و آیتم‌ها
 * 5. فیلتر کردن بخش‌ها و آیتم‌های مخفی (مگر وقتی includeHidden = true باشد)
 */
export function applySidebarCustomization(
  baseSections: NavSection[],
  config: SidebarCustomization | null | undefined,
  options?: { includeHidden?: boolean },
): NavSection[] {
  const includeHidden = options?.includeHidden === true;
  if (!config || isSidebarCustomizationEmpty(config)) {
    return baseSections;
  }

  const hiddenSectionSet = new Set(config.hiddenSections);
  const hiddenItemSet = new Set(config.hiddenItems);

  // ساخت ظرف بخش‌ها (بخش‌های سیستم + بخش‌های سفارشی کاربر)
  const buckets = new Map<
    string,
    {
      section: NavSection;
      items: NavItem[];
    }
  >();

  for (const sec of baseSections) {
    const secId = getNavSectionId(sec);
    buckets.set(secId, {
      section: {
        ...sec,
        id: secId,
        title: sec.pinned
          ? sec.title
          : (config.sectionTitles[secId] ?? sec.title),
      },
      items: [],
    });
  }

  for (const cs of config.customSections) {
    if (buckets.has(cs.id)) continue;
    buckets.set(cs.id, {
      section: {
        id: cs.id,
        title: config.sectionTitles[cs.id] ?? cs.title,
        icon: getCustomSectionIcon(cs.icon),
        themeKey: cs.color,
        isCustom: true,
        items: [],
      },
      items: [],
    });
  }

  const renameLeaf = (item: NavItem): NavItem => {
    const itemId = getNavItemId(item);
    const customTitle = config.itemTitles[itemId];
    return customTitle ? { ...item, id: itemId, title: customTitle } : { ...item, id: itemId };
  };

  // توزیع آیتم‌ها و زیرمنوها در بخش‌های مقصد
  for (const sec of baseSections) {
    const defaultSecId = getNavSectionId(sec);
    for (const item of sec.items) {
      const itemId = getNavItemId(item);
      if (item.children?.length) {
        const groupTargetId = config.itemSectionOverrides[itemId];
        const resolvedGroupSecId =
          groupTargetId && buckets.has(groupTargetId)
            ? groupTargetId
            : defaultSecId;

        const remainingChildren: NavItem[] = [];
        for (const child of item.children) {
          const childId = getNavItemId(child);
          const childOverrideSecId = config.itemSectionOverrides[childId];
          if (childOverrideSecId && buckets.has(childOverrideSecId)) {
            buckets.get(childOverrideSecId)!.items.push(renameLeaf(child));
          } else {
            remainingChildren.push(renameLeaf(child));
          }
        }

        if (remainingChildren.length > 0) {
          const orderedChildren = sortByOrder(
            remainingChildren,
            config.itemOrders[itemId],
            getNavItemId,
          );
          const groupTitle = config.itemTitles[itemId] ?? item.title;
          buckets.get(resolvedGroupSecId)!.items.push({
            ...item,
            id: itemId,
            title: groupTitle,
            children: orderedChildren,
          });
        }
      } else {
        const overrideSecId = config.itemSectionOverrides[itemId];
        const targetSecId =
          overrideSecId && buckets.has(overrideSecId)
            ? overrideSecId
            : defaultSecId;
        buckets.get(targetSecId)!.items.push(renameLeaf(item));
      }
    }
  }

  // ساخت لیست نهایی بخش‌ها با ترتیب دلخواه
  const allEntries = Array.from(buckets.values());
  const pinnedEntries = allEntries.filter((e) => e.section.pinned);
  const regularEntries = sortByOrder(
    allEntries.filter((e) => !e.section.pinned),
    config.sectionOrder,
    (e) => getNavSectionId(e.section),
  );

  const orderedEntries = [...pinnedEntries, ...regularEntries];

  const out: NavSection[] = [];
  for (const entry of orderedEntries) {
    const secId = getNavSectionId(entry.section);
    if (!includeHidden && hiddenSectionSet.has(secId)) {
      continue;
    }

    const orderedItems = sortByOrder(
      entry.items,
      config.itemOrders[secId],
      getNavItemId,
    );

    const filteredItems: NavItem[] = [];
    for (const item of orderedItems) {
      const itemId = getNavItemId(item);
      if (!includeHidden && hiddenItemSet.has(itemId)) {
        continue;
      }
      if (item.children?.length) {
        const kids = includeHidden
          ? item.children
          : item.children.filter((c) => !hiddenItemSet.has(getNavItemId(c)));
        if (kids.length === 0 && !includeHidden) continue;
        filteredItems.push({ ...item, children: kids });
      } else {
        filteredItems.push(item);
      }
    }

    if (filteredItems.length === 0 && !includeHidden) {
      continue;
    }

    out.push({
      ...entry.section,
      items: filteredItems,
    });
  }

  return out;
}

export interface SidebarEditorItem {
  id: string;
  title: string;
  originalTitle: string;
  href?: string;
  icon: LucideIcon;
  hidden: boolean;
  sectionId: string;
  originalSectionId: string;
  originalParentGroupId?: string;
  children?: SidebarEditorItem[];
}

export interface SidebarEditorSection {
  id: string;
  title: string;
  originalTitle: string;
  icon: LucideIcon;
  pinned?: boolean;
  isCustom?: boolean;
  iconKey?: CustomSectionIconKey;
  colorKey?: CustomSectionColorKey;
  themeKey?: string;
  hidden: boolean;
  items: SidebarEditorItem[];
}

/**
 * مدل جامع برای صفحه مدیریت/ویرایش منو در تنظیمات:
 * شامل همه بخش‌ها (حتی خالی یا مخفی) و همه زیرمنوها (حتی حذف‌شده از سایدبار)
 * به همراه عنوان اصلی، بخش اصلی و وضعیت نصب/مخفی.
 */
export function buildSidebarEditorModel(
  baseSections: NavSection[],
  config: SidebarCustomization,
): SidebarEditorSection[] {
  const hiddenSectionSet = new Set(config.hiddenSections);
  const hiddenItemSet = new Set(config.hiddenItems);

  const buckets = new Map<string, SidebarEditorSection>();

  for (const sec of baseSections) {
    const secId = getNavSectionId(sec);
    const originalTitle = sec.pinned ? "پیشخوان (بالای منو)" : sec.title;
    buckets.set(secId, {
      id: secId,
      title: sec.pinned
        ? originalTitle
        : (config.sectionTitles[secId] ?? sec.title),
      originalTitle,
      icon: sec.icon,
      pinned: sec.pinned,
      themeKey: sec.themeKey,
      hidden: hiddenSectionSet.has(secId),
      items: [],
    });
  }

  for (const cs of config.customSections) {
    if (buckets.has(cs.id)) continue;
    buckets.set(cs.id, {
      id: cs.id,
      title: config.sectionTitles[cs.id] ?? cs.title,
      originalTitle: cs.title,
      icon: getCustomSectionIcon(cs.icon),
      isCustom: true,
      iconKey: cs.icon,
      colorKey: cs.color,
      themeKey: cs.color,
      hidden: hiddenSectionSet.has(cs.id),
      items: [],
    });
  }

  const makeLeaf = (
    item: NavItem,
    originalSectionId: string,
    targetSectionId: string,
    originalParentGroupId?: string,
  ): SidebarEditorItem => {
    const id = getNavItemId(item);
    return {
      id,
      title: config.itemTitles[id] ?? item.title,
      originalTitle: item.title,
      href: item.href,
      icon: item.icon,
      hidden: hiddenItemSet.has(id),
      sectionId: targetSectionId,
      originalSectionId,
      originalParentGroupId,
    };
  };

  for (const sec of baseSections) {
    const defaultSecId = getNavSectionId(sec);
    for (const item of sec.items) {
      const itemId = getNavItemId(item);
      if (item.children?.length) {
        const groupOverride = config.itemSectionOverrides[itemId];
        const groupSecId =
          groupOverride && buckets.has(groupOverride)
            ? groupOverride
            : defaultSecId;

        const remainingChildren: SidebarEditorItem[] = [];
        for (const child of item.children) {
          const childId = getNavItemId(child);
          const childOverride = config.itemSectionOverrides[childId];
          if (childOverride && buckets.has(childOverride)) {
            buckets
              .get(childOverride)!
              .items.push(makeLeaf(child, defaultSecId, childOverride, itemId));
          } else {
            remainingChildren.push(
              makeLeaf(child, defaultSecId, groupSecId, itemId),
            );
          }
        }

        if (remainingChildren.length > 0) {
          const orderedKids = sortByOrder(
            remainingChildren,
            config.itemOrders[itemId],
            (c) => c.id,
          );
          buckets.get(groupSecId)!.items.push({
            id: itemId,
            title: config.itemTitles[itemId] ?? item.title,
            originalTitle: item.title,
            icon: item.icon,
            hidden: hiddenItemSet.has(itemId),
            sectionId: groupSecId,
            originalSectionId: defaultSecId,
            children: orderedKids,
          });
        }
      } else {
        const overrideSecId = config.itemSectionOverrides[itemId];
        const targetSecId =
          overrideSecId && buckets.has(overrideSecId)
            ? overrideSecId
            : defaultSecId;
        buckets
          .get(targetSecId)!
          .items.push(makeLeaf(item, defaultSecId, targetSecId));
      }
    }
  }

  const allSections = Array.from(buckets.values()).map((sec) => ({
    ...sec,
    items: sortByOrder(sec.items, config.itemOrders[sec.id], (it) => it.id),
  }));

  const pinned = allSections.filter((s) => s.pinned);
  const regular = sortByOrder(
    allSections.filter((s) => !s.pinned),
    config.sectionOrder,
    (s) => s.id,
  );

  return [...pinned, ...regular];
}

function reorderIds(
  currentOrder: string[],
  targetId: string,
  direction: "up" | "down",
): string[] {
  const index = currentOrder.indexOf(targetId);
  if (index === -1) return currentOrder;
  const swapWith = direction === "up" ? index - 1 : index + 1;
  if (swapWith < 0 || swapWith >= currentOrder.length) return currentOrder;
  const next = [...currentOrder];
  const [moved] = next.splice(index, 1);
  next.splice(swapWith, 0, moved);
  return next;
}

// جلوگیری از واکشی تکراری سرور برای یک کاربر در هر نشست صفحه
const hydratedUsers = new Set<string>();
const pendingSyncTimers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleServerSave(userKey: string, next: SidebarCustomization) {
  if (!userKey || userKey === "guest") return;
  const existing = pendingSyncTimers.get(userKey);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pendingSyncTimers.delete(userKey);
    const payload = isSidebarCustomizationEmpty(next)
      ? null
      : (next as unknown as Record<string, unknown>);
    void saveMySidebarConfig(payload).catch(() => {
      /* در حالت آفلاین یا تست، تنظیمات همچنان در localStorage محفوظ می‌ماند */
    });
  }, 350);
  pendingSyncTimers.set(userKey, timer);
}

export function useSidebarCustomization(userKey: string) {
  const [config, setConfig] = React.useState<SidebarCustomization>(() =>
    readSidebarCustomization(userKey),
  );

  // همگام‌سازی هنگام تغییر کاربر یا تغییرات هم‌زمان در همان تب/تب‌های دیگر
  React.useEffect(() => {
    setConfig(readSidebarCustomization(userKey));
    const key = getSidebarConfigStorageKey(userKey);

    const syncFromLocal = () => setConfig(readSidebarCustomization(userKey));
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) syncFromLocal();
    };
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ userKey?: string }>).detail;
      if (!detail?.userKey || detail.userKey === userKey) syncFromLocal();
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(SIDEBAR_CONFIG_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SIDEBAR_CONFIG_EVENT, onCustom);
    };
  }, [userKey]);

  // واکشی یک‌باره از دیتابیس سرور برای هر کاربر لاگین‌شده (همگام‌سازی بین دستگاه‌ها)
  React.useEffect(() => {
    if (!userKey || userKey === "guest" || hydratedUsers.has(userKey)) return;
    if (typeof window === "undefined") return;
    hydratedUsers.add(userKey);

    let cancelled = false;
    void getMySidebarConfig()
      .then((res) => {
        if (cancelled) return;
        const serverCfg = res?.config
          ? normalizeSidebarCustomization(res.config)
          : null;
        const localCfg = readSidebarCustomization(userKey);
        const localEmpty = isSidebarCustomizationEmpty(localCfg);
        const serverEmpty = !serverCfg || isSidebarCustomizationEmpty(serverCfg);

        if (!serverEmpty) {
          const serverTime = serverCfg.updatedAt ? Date.parse(serverCfg.updatedAt) : 0;
          const localTime = localCfg.updatedAt ? Date.parse(localCfg.updatedAt) : 0;
          if (localEmpty || serverTime >= localTime) {
            writeSidebarCustomization(userKey, serverCfg, true);
            setConfig(serverCfg);
          }
        } else if (!localEmpty) {
          // اگر کاربر قبلاً لوکال تغییر داده ولی هنوز روی سرور نبوده، به سرور بفرست
          scheduleServerSave(userKey, localCfg);
        }
      })
      .catch(() => {
        /* در تست یا حالت آفلاین خطا را نادیده بگیر */
      });

    return () => {
      cancelled = true;
    };
  }, [userKey]);

  const commit = React.useCallback(
    (updater: (prev: SidebarCustomization) => SidebarCustomization) => {
      const current = readSidebarCustomization(userKey);
      const draft = updater(current);
      const next: SidebarCustomization = isSidebarCustomizationEmpty(draft)
        ? createEmptySidebarCustomization()
        : {
            ...draft,
            version: SIDEBAR_CONFIG_VERSION,
            updatedAt: new Date().toISOString(),
          };
      writeSidebarCustomization(userKey, next, true);
      setConfig(next);
      scheduleServerSave(userKey, next);
      return next;
    },
    [userKey],
  );

  const toggleSectionHidden = React.useCallback(
    (sectionId: string, hidden?: boolean) => {
      commit((prev) => {
        const currentlyHidden = prev.hiddenSections.includes(sectionId);
        const shouldHide = hidden !== undefined ? hidden : !currentlyHidden;
        const hiddenSections = shouldHide
          ? Array.from(new Set([...prev.hiddenSections, sectionId]))
          : prev.hiddenSections.filter((id) => id !== sectionId);
        return { ...prev, hiddenSections };
      });
    },
    [commit],
  );

  const toggleItemHidden = React.useCallback(
    (itemId: string, hidden?: boolean) => {
      commit((prev) => {
        const currentlyHidden = prev.hiddenItems.includes(itemId);
        const shouldHide = hidden !== undefined ? hidden : !currentlyHidden;
        const hiddenItems = shouldHide
          ? Array.from(new Set([...prev.hiddenItems, itemId]))
          : prev.hiddenItems.filter((id) => id !== itemId);
        return { ...prev, hiddenItems };
      });
    },
    [commit],
  );

  const renameSection = React.useCallback(
    (sectionId: string, nextTitle: string, originalTitle?: string) => {
      const trimmed = nextTitle.trim().slice(0, 80);
      commit((prev) => {
        const sectionTitles = { ...prev.sectionTitles };
        const customSections = prev.customSections.map((cs) =>
          cs.id === sectionId && trimmed ? { ...cs, title: trimmed } : cs,
        );
        if (!trimmed || (originalTitle && trimmed === originalTitle)) {
          delete sectionTitles[sectionId];
        } else {
          sectionTitles[sectionId] = trimmed;
        }
        return { ...prev, sectionTitles, customSections };
      });
    },
    [commit],
  );

  const renameItem = React.useCallback(
    (itemId: string, nextTitle: string, originalTitle?: string) => {
      const trimmed = nextTitle.trim().slice(0, 80);
      commit((prev) => {
        const itemTitles = { ...prev.itemTitles };
        if (!trimmed || (originalTitle && trimmed === originalTitle)) {
          delete itemTitles[itemId];
        } else {
          itemTitles[itemId] = trimmed;
        }
        return { ...prev, itemTitles };
      });
    },
    [commit],
  );

  const moveSection = React.useCallback(
    (orderedSectionIds: string[], sectionId: string, direction: "up" | "down") => {
      const nextOrder = reorderIds(orderedSectionIds, sectionId, direction);
      commit((prev) => ({ ...prev, sectionOrder: nextOrder }));
    },
    [commit],
  );

  const moveItemInContainer = React.useCallback(
    (
      containerId: string,
      orderedItemIds: string[],
      itemId: string,
      direction: "up" | "down",
    ) => {
      const nextOrder = reorderIds(orderedItemIds, itemId, direction);
      commit((prev) => ({
        ...prev,
        itemOrders: {
          ...prev.itemOrders,
          [containerId]: nextOrder,
        },
      }));
    },
    [commit],
  );

  const moveItemToSection = React.useCallback(
    (
      itemId: string,
      targetSectionId: string,
      originalSectionId: string,
      fromNestedGroup?: boolean,
    ) => {
      commit((prev) => {
        const itemSectionOverrides = { ...prev.itemSectionOverrides };
        // اگر زیرمنوی داخل گروه تو در تو است و به بخش اصلی خودش برگردانده شود
        // با کلید ویژه __parent__ به گروه اصلی برمی‌گردد؛ در غیر این صورت override روی بخش هدف می‌نشیند.
        if (
          targetSectionId === "__parent__" ||
          (!fromNestedGroup && targetSectionId === originalSectionId)
        ) {
          delete itemSectionOverrides[itemId];
        } else {
          itemSectionOverrides[itemId] = targetSectionId;
        }
        return { ...prev, itemSectionOverrides };
      });
    },
    [commit],
  );

  const addCustomSection = React.useCallback(
    (title: string, icon: CustomSectionIconKey, color: CustomSectionColorKey) => {
      const trimmed = title.trim().slice(0, 80);
      if (!trimmed) return null;
      const id = `custom:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const created: CustomSidebarSection = { id, title: trimmed, icon, color };
      commit((prev) => ({
        ...prev,
        customSections: [...prev.customSections, created],
      }));
      return created;
    },
    [commit],
  );

  const updateCustomSection = React.useCallback(
    (
      sectionId: string,
      patch: Partial<Pick<CustomSidebarSection, "title" | "icon" | "color">>,
    ) => {
      commit((prev) => {
        const nextTitle = patch.title?.trim().slice(0, 80);
        const customSections = prev.customSections.map((cs) => {
          if (cs.id !== sectionId) return cs;
          return {
            ...cs,
            title: nextTitle || cs.title,
            icon: patch.icon ?? cs.icon,
            color: patch.color ?? cs.color,
          };
        });
        const sectionTitles = { ...prev.sectionTitles };
        if (nextTitle) {
          delete sectionTitles[sectionId];
        }
        return { ...prev, customSections, sectionTitles };
      });
    },
    [commit],
  );

  const deleteCustomSection = React.useCallback(
    (sectionId: string) => {
      commit((prev) => {
        const customSections = prev.customSections.filter(
          (cs) => cs.id !== sectionId,
        );
        const hiddenSections = prev.hiddenSections.filter(
          (id) => id !== sectionId,
        );
        const sectionOrder = prev.sectionOrder.filter((id) => id !== sectionId);
        const sectionTitles = { ...prev.sectionTitles };
        delete sectionTitles[sectionId];
        const itemOrders = { ...prev.itemOrders };
        delete itemOrders[sectionId];
        // هر آیتمی که داخل این گروه سفارشی بوده، خودکار به گروه اصلی خودش برمی‌گردد
        const itemSectionOverrides = { ...prev.itemSectionOverrides };
        for (const [itemId, target] of Object.entries(itemSectionOverrides)) {
          if (target === sectionId) {
            delete itemSectionOverrides[itemId];
          }
        }
        return {
          ...prev,
          customSections,
          hiddenSections,
          sectionOrder,
          sectionTitles,
          itemOrders,
          itemSectionOverrides,
        };
      });
    },
    [commit],
  );

  const resetAll = React.useCallback(() => {
    commit(() => createEmptySidebarCustomization());
  }, [commit]);

  return {
    config,
    isCustomized: !isSidebarCustomizationEmpty(config),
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
  };
}
