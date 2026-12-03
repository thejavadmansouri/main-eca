"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Library, Package, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DesignGallery, type DesignLibraryPart } from "@/components/wood/design-gallery";
import type { DesignBuild } from "@/lib/design-library/types";
import { toFa } from "@/lib/format";

/**
 * صفحهٔ آزمایش و پیش‌نمایش کتابخانهٔ طراحی.
 *
 * همین کامپوننت در گام دوم سفارش هم استفاده می‌شود؛ این صفحه فقط برای
 * بازبینی کارفرما/مسئول فنی است و هیچ سفارش یا موجودی نمی‌سازد.
 */
export default function DesignLibraryPreviewPage() {
  const [previewTarget, setPreviewTarget] = React.useState<HTMLDivElement | null>(null);
  const [applied, setApplied] = React.useState<{ parts: DesignLibraryPart[]; build: DesignBuild } | null>(null);

  return (
    <div dir="rtl" className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-700">
              <Library className="size-5" />
            </span>
            <h1 className="text-lg font-black">کتابخانهٔ طراحی و ساخت کاردو</h1>
          </div>
          <p className="text-xs text-muted-foreground">
            مدل آماده را انتخاب کنید، ابعاد/رنگ/شیار را تغییر دهید و پیش‌نمایش، قطعات، عملیات CNC و مسیر تولید را ببینید.
            این صفحه فقط پیش‌نمایش است و سفارشی ثبت نمی‌کند.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/wood-industry">
              <ArrowRight className="size-4" /> بازگشت به کارگاه
            </Link>
          </Button>
          <Badge variant="outline" className="gap-1 border-violet-500/40 bg-violet-500/10 text-violet-700">
            <Sparkles className="size-3" /> شروع تست: مدل «درب قاب‌دار شیکر»
          </Badge>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <DesignGallery
            productType="DOOR"
            defaultWidth={900}
            defaultHeight={2150}
            defaultThickness={40}
            previewTarget={previewTarget}
            canManageLibrary
            onClose={() => undefined}
            onApply={(parts, build) => setApplied({ parts, build })}
          />
        </div>

        <div className="lg:col-span-4 space-y-3">
          <div ref={setPreviewTarget} />
          {applied ? (
            <div className="rounded-2xl border bg-card p-3 space-y-2">
              <div className="flex items-center gap-2 text-sm font-black">
                <CheckCircle2 className="size-4 text-emerald-600" /> نتیجهٔ افزودن به سفارش (پیش‌نمایش)
              </div>
              <p className="text-xs text-muted-foreground">
                {applied.build.nameFa} · نسخهٔ {applied.build.templateVersion} · {toFa(applied.parts.length)} قطعه
              </p>
              <div className="max-h-72 space-y-1 overflow-auto rounded-lg border p-2 text-[11px]">
                {applied.parts.map((part) => (
                  <div key={part.id} className="flex items-center justify-between gap-2 border-b py-1 last:border-0">
                    <span className="flex items-center gap-1">
                      <Package className="size-3 text-muted-foreground" />
                      {part.name}
                    </span>
                    <span className="font-mono text-muted-foreground">
                      {part.widthMm}×{part.lengthMm}×{part.thicknessMm} · {toFa(part.count)}×
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-amber-700">
                در گام دوم سفارش، همین قطعات با نسخهٔ ثابت طرح ذخیره می‌شوند و ویرایش بعدی کتابخانه آن‌ها را تغییر نمی‌دهد.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed p-4 text-xs text-muted-foreground">
              پس از انتخاب مدل، پیش‌نمایش زنده اینجا و در ستون چپ سفارش نمایش داده می‌شود.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
