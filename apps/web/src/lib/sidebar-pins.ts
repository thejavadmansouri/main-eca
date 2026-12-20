"use client";

import * as React from "react";

export const MAX_PINNED_ITEMS = 6;
export const SIDEBAR_PINS_EVENT = "kardo:sidebar-pins-change";

export function getSidebarPinsStorageKey(userKey: string): string {
  return `kardo:sidebar-pins:${userKey}`;
}

export function readSidebarPins(userKey: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getSidebarPinsStorageKey(userKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is string => typeof p === "string")
      .slice(0, MAX_PINNED_ITEMS);
  } catch {
    return [];
  }
}

export function writeSidebarPins(userKey: string, next: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      getSidebarPinsStorageKey(userKey),
      JSON.stringify(next.slice(0, MAX_PINNED_ITEMS)),
    );
    window.dispatchEvent(
      new CustomEvent(SIDEBAR_PINS_EVENT, { detail: { userKey } }),
    );
  } catch {
    /* نادیده گرفتن خطای ذخیره‌سازی */
  }
}

export function toggleSidebarPin(
  userKey: string,
  href: string,
): { next: string[]; pinned: boolean } {
  const prev = readSidebarPins(userKey);
  const exists = prev.includes(href);
  const next = exists
    ? prev.filter((p) => p !== href)
    : [href, ...prev].slice(0, MAX_PINNED_ITEMS);
  writeSidebarPins(userKey, next);
  return { next, pinned: !exists };
}

export function useSidebarPins(userKey: string) {
  const [pinnedHrefs, setPinnedHrefs] = React.useState<string[]>(() =>
    readSidebarPins(userKey),
  );

  React.useEffect(() => {
    setPinnedHrefs(readSidebarPins(userKey));
    const key = getSidebarPinsStorageKey(userKey);

    const sync = () => setPinnedHrefs(readSidebarPins(userKey));
    const onStorage = (e: StorageEvent) => {
      if (e.key === key || e.key === null) sync();
    };
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<{ userKey?: string }>).detail;
      if (!detail?.userKey || detail.userKey === userKey) sync();
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener(SIDEBAR_PINS_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(SIDEBAR_PINS_EVENT, onCustom);
    };
  }, [userKey]);

  const togglePin = React.useCallback(
    (href: string) => {
      const res = toggleSidebarPin(userKey, href);
      setPinnedHrefs(res.next);
      return res;
    },
    [userKey],
  );

  const pinnedSet = React.useMemo(() => new Set(pinnedHrefs), [pinnedHrefs]);

  return { pinnedHrefs, pinnedSet, togglePin };
}
