"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export const MAX_COMPARE_ITEMS = 4;

interface ShopCompareState {
  ids: string[];
  toggle: (productId: string) => { added: boolean; full: boolean };
  remove: (productId: string) => void;
  clear: () => void;
}

export const useShopCompare = create<ShopCompareState>()(
  persist(
    (set, get) => ({
      ids: [],
      toggle: (productId: string) => {
        const current = get().ids;
        if (current.includes(productId)) {
          set({ ids: current.filter((id) => id !== productId) });
          return { added: false, full: false };
        }
        if (current.length >= MAX_COMPARE_ITEMS) {
          return { added: false, full: true };
        }
        set({ ids: [...current, productId] });
        return { added: true, full: false };
      },
      remove: (productId: string) =>
        set((s) => ({ ids: s.ids.filter((id) => id !== productId) })),
      clear: () => set({ ids: [] }),
    }),
    {
      name: "kardo-shop-compare",
    }
  )
);
