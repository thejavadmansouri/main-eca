"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, GitCompareArrows, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { MAX_COMPARE_ITEMS, useShopCompare } from "@/lib/shop-compare";
import { toFa } from "@/lib/format";

export function CompareFloatingBar() {
  const pathname = usePathname();
  const ids = useShopCompare((s) => s.ids);
  const clear = useShopCompare((s) => s.clear);

  if (ids.length === 0 || pathname?.startsWith("/shop/compare")) {
    return null;
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-16 z-30 flex justify-center px-4 sm:bottom-5">
      <div className="glass-header pointer-events-auto flex items-center gap-3 rounded-2xl border border-primary/25 px-4 py-2.5 shadow-lg">
        <span className="flex size-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <GitCompareArrows className="size-4" aria-hidden />
        </span>
        <div className="text-xs sm:text-sm">
          <span className="font-bold">{toFa(ids.length)}</span>
          <span className="text-muted-foreground">
            {" "}
            از {toFa(MAX_COMPARE_ITEMS)} کالا در لیست مقایسه
          </span>
        </div>
        <Button asChild size="sm" className="h-8 rounded-xl px-3 text-xs font-bold">
          <Link href="/shop/compare">
            مشاهده مقایسه
            <ArrowLeft className="size-3.5" aria-hidden />
          </Link>
        </Button>
        <button
          type="button"
          onClick={clear}
          aria-label="پاک کردن لیست مقایسه"
          className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-destructive"
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
