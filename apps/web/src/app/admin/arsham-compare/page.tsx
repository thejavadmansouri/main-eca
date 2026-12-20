"use client";

import * as React from "react";
import { ARSHAM_CATALOG } from "@/lib/arsham-catalog";
import { buildTemplate, getTemplate } from "@/lib/design-library";
import { DesignPreview } from "@/components/wood/design-preview";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ArshamComparePage() {
  const samples = ARSHAM_CATALOG.filter((e) =>
    ["ARSHAM-MOD-FLAT-HIGLOSS-WHITE", "ARSHAM-MOD-GROOVE-V-MDF", "ARSHAM-MOD-GLASS-FRAME", "ARSHAM-DECOR-COLUMN-FLUTED"].includes(e.code),
  );

  return (
    <div dir="rtl" className="space-y-6 p-4">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-black">مقایسهٔ کاتالوگ تصویری آرشام دکور</h1>
          <Badge variant="outline" className="text-[11px] border-amber-500/40 bg-amber-500/10 text-amber-700">
            مرجع ایستا — کاتالوگ طراحی (نه آمار زنده تولید)
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          «عکس آشپزخانه (مرجع) ← پیش‌نمایش تک‌درب کاردو (هندسه)». تصاویر بازسازی‌شده با برچسب مشخص‌اند.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {samples.map((e) => {
          const build = e.baseCode ? buildTemplate(e.baseCode, e.params ?? (getTemplate(e.baseCode)?.defaults ?? {})) : null;
          return (
            <Card key={e.code}>
              <CardHeader>
                <CardTitle className="text-sm">{e.nameFa}</CardTitle>
                <div className="flex flex-wrap gap-1">
                  <Badge variant="outline" className="text-[10px]">{e.code}</Badge>
                  <Badge variant="secondary" className="text-[10px]">{e.imageStatus}</Badge>
                </div>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <p className="text-[11px] font-bold">عکس آشپزخانه (مرجع)</p>
                  {e.referenceImages?.[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={e.referenceImages[0]} alt={e.nameFa} className="h-40 w-full object-cover rounded border" />
                  ) : (
                    <div className="h-40 rounded border bg-muted" />
                  )}
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] font-bold">پیش‌نمایش تک‌درب کاردو</p>
                  <div className="h-40 rounded border bg-[#f6efe2] p-2">
                    {build ? (
                      <DesignPreview
                        geometry={build.geometry}
                        ariaLabel={e.nameFa}
                        showDimensions={false}
                        className="h-full w-full max-h-none"
                        fill={build.materials[0]?.displayColor}
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">بدون پیش‌نمایش</span>
                    )}
                  </div>
                </div>
                {e.reviewNote ? (
                  <p className="col-span-2 text-[11px] text-amber-700">{e.reviewNote}</p>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
