"use client";

import * as React from "react";
import { KARDO_DS_STORAGE_KEY } from "./design-preview-config";

export type KardoDesignMode = "proposed" | "current";

export { KARDO_DS_STORAGE_KEY };
export const KARDO_DS_EVENT = "kardo-ds-mode-change";

const isPreviewEnv = process.env.NEXT_PUBLIC_KARDO_DESIGN_PREVIEW === "1";

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (e: StorageEvent) => {
    if (e.key === KARDO_DS_STORAGE_KEY) callback();
  };
  window.addEventListener(KARDO_DS_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(KARDO_DS_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getSnapshot(): KardoDesignMode {
  if (!isPreviewEnv || typeof document === "undefined") return "current";
  return document.documentElement.dataset.kardoDs === "current"
    ? "current"
    : "proposed";
}

function getServerSnapshot(): KardoDesignMode {
  return isPreviewEnv ? "proposed" : "current";
}

/**
 * وضعیت فعلی پیش‌نمایش سیستم طراحی کاردو (`proposed` یا `current`).
 * خارج از حالت پیش‌نمایش (`NEXT_PUBLIC_KARDO_DESIGN_PREVIEW !== "1"`) همیشه
 * `"current"` برمی‌گرداند تا نسخهٔ عادی بدون هیچ تغییری بماند.
 */
export function useKardoDesignMode(): KardoDesignMode {
  return React.useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function setKardoDesignMode(next: KardoDesignMode): void {
  if (typeof document !== "undefined") {
    document.documentElement.dataset.kardoDs = next;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KARDO_DS_STORAGE_KEY, next);
    } catch {
      /* نادیده */
    }
    window.dispatchEvent(new Event(KARDO_DS_EVENT));
  }
}
