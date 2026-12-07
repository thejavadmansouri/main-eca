"use client";

import * as React from "react";
import {
  Box,
  Layers,
  Sparkles,
  Sliders,
  Scissors,
  CheckCircle2,
  RefreshCw,
  Eye,
  Maximize2,
  Palette,
  DoorOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Cabinet3DExplodedViewer } from "../cabinet-3d-exploded-viewer";
import type { RawPartItem } from "./edge-deduction";
import { toFa } from "@/lib/format";
import { snapshotFromImportedPart } from "@/lib/design-library/imported";

function withParametricSnapshots(parts: RawPartItem[]): RawPartItem[] {
  return parts.map((part) => {
    const lengthMm = Number(part.length || part.height || 0);
    const widthMm = Number(part.width || 0);
    if (!(lengthMm > 0 && widthMm > 0)) return part;
    const designSnapshot = snapshotFromImportedPart({
      id: part.id,
      name: part.name,
      lengthMm,
      widthMm,
      thicknessMm: part.thickness,
      material: part.material,
      materialId: part.materialId,
      isDoor: part.isDoor,
      isCnc: part.isCnc,
      edges: part.edges,
      designSource: "PARAMETRIC",
      allowOutlineFallback: true,
      notes: part.notes,
    });
    return designSnapshot ? { ...part, designSnapshot } : part;
  });
}

export type UnitType = "base_standard" | "base_drawers" | "wall_standard" | "tall_oven" | "door_only";

interface ParametricDesignBranchProps {
  onNestingReady: (parts: RawPartItem[]) => void;
}

export function ParametricDesignBranch({ onNestingReady }: ParametricDesignBranchProps) {
  const [unitType, setUnitType] = React.useState<UnitType>("base_standard");
  const [width, setWidth] = React.useState<number>(800);
  const [height, setHeight] = React.useState<number>(850);
  const [depth, setDepth] = React.useState<number>(560);
  const [thickness, setThickness] = React.useState<number>(16);
  const [plinthHeight, setPlinthHeight] = React.useState<number>(100);
  const [shelvesCount, setShelvesCount] = React.useState<number>(1);
  const [doorStyle, setDoorStyle] = React.useState<string>("shaker");
  const [bodyMaterial, setBodyMaterial] = React.useState<string>("white_16");
  const [doorMaterial, setDoorMaterial] = React.useState<string>("walnut_18");

  // همگام‌سازی ابعاد اولیه با تغییر نوع یونیت
  const handleUnitTypeChange = (type: UnitType) => {
    setUnitType(type);
    if (type === "wall_standard") {
      setWidth(800);
      setHeight(720);
      setDepth(340);
      setPlinthHeight(0);
    } else if (type === "tall_oven") {
      setWidth(600);
      setHeight(2150);
      setDepth(580);
      setPlinthHeight(100);
    } else if (type === "base_drawers") {
      setWidth(600);
      setHeight(850);
      setDepth(560);
      setPlinthHeight(100);
    } else if (type === "door_only") {
      setWidth(400);
      setHeight(720);
      setDepth(18);
      setPlinthHeight(0);
    } else {
      setWidth(800);
      setHeight(850);
      setDepth(560);
      setPlinthHeight(100);
    }
  };

  // محاسبه مهندسی قطعات یونیت پارامتریک
  const computedParts: RawPartItem[] = React.useMemo(() => {
    const parts: RawPartItem[] = [];
    const carcassH = Math.max(200, height - plinthHeight);
    const innerW = Math.max(100, width - 2 * thickness);
    const isWoodDoor = doorMaterial === "walnut_18" || doorMaterial === "oak_18";

    if (unitType === "door_only") {
      parts.push({
        id: "p-door-single",
        name: `درب ${doorStyle === "shaker" ? "ابزارخورده شیکر" : doorStyle === "double_frame" ? "دوبل قاب‌دار" : "ساده ممبران"}`,
        count: 1,
        width,
        height,
        length: height,
        thickness: 18,
        material: isWoodDoor ? "روکش گردو طبیعی ۱۸ میل" : "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: doorMaterial,
        allowRotation: !isWoodDoor,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: doorStyle !== "flat",
        notes: `مدل درب: ${doorStyle} + جای کاسه لولا`,
      });
      return withParametricSnapshots(parts);
    }

    // ۱. دیواره‌های طرفین (۲ عدد)
    parts.push({
      id: "p-gables",
      name: "دیواره طرفین (Gables)",
      count: 2,
      width: depth,
      height: carcassH,
      length: carcassH,
      thickness,
      material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
      materialId: bodyMaterial,
      allowRotation: true,
      edges: { top: true, bottom: true, left: true, right: false },
      edgeThickness: 2,
      notes: "شیار فیبر پشت ۱۶ میل + نوار لبه جلو ۲ میل",
    });

    // ۲. کف یونیت
    parts.push({
      id: "p-bottom",
      name: "کف یونیت اصلی",
      count: 1,
      width: depth,
      height: innerW,
      length: innerW,
      thickness,
      material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
      materialId: bodyMaterial,
      allowRotation: true,
      edges: { top: true, bottom: false, left: false, right: false },
      edgeThickness: 2,
      notes: "نوار لبه جلو ۲ میل",
    });

    // ۳. سقف یا قیدها
    if (unitType === "wall_standard") {
      parts.push({
        id: "p-top-full",
        name: "طاق کامل بالای یونیت هوایی",
        count: 1,
        width: depth,
        height: innerW,
        length: innerW,
        thickness,
        material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: bodyMaterial,
        allowRotation: true,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 2,
      });
    } else {
      parts.push({
        id: "p-stretchers",
        name: "قیدهای مهار سقف (۲ عدد)",
        count: 2,
        width: 100,
        height: innerW,
        length: innerW,
        thickness,
        material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: bodyMaterial,
        allowRotation: true,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 1,
      });
    }

    // ۴. فیبر پشت‌بند ۳ میل
    const backH = carcassH - 12;
    const backW = innerW + 16;
    parts.push({
      id: "p-back",
      name: "فیبر ۳ میل پشت‌بند شیارخورده",
      count: 1,
      width: backW,
      height: backH,
      length: backH,
      thickness: 4,
      material: "فیبر پشت ۳ یا ۴ میل",
      materialId: "fiber_4",
      allowRotation: true,
      edges: { top: false, bottom: false, left: false, right: false },
      edgeThickness: 0,
      notes: "ابعاد داخل شیار بدنه",
    });

    // ۵. طبقات متحرک
    if (shelvesCount > 0 && unitType !== "base_drawers") {
      parts.push({
        id: "p-shelf",
        name: `طبقه متحرک میانی (${shelvesCount} عدد)`,
        count: shelvesCount,
        width: Math.max(100, depth - 25),
        height: Math.max(100, innerW - 4),
        length: Math.max(100, innerW - 4),
        thickness,
        material: "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: bodyMaterial,
        allowRotation: true,
        edges: { top: true, bottom: false, left: false, right: false },
        edgeThickness: 2,
        notes: "نوار لبه جلو ۲ میل ضدآب",
      });
    }

    // ۶. درب‌ها یا پیشانی کشوها
    if (unitType === "base_drawers") {
      const drawerFrontH = Math.round((carcassH - 12) / 3);
      const drawerFrontW = width - 4;
      parts.push({
        id: "p-drawer-fronts",
        name: "پیشانی کشو قابلمه‌ای (۳ عدد)",
        count: 3,
        width: drawerFrontW,
        height: drawerFrontH,
        length: drawerFrontH,
        thickness: 18,
        material: isWoodDoor ? "روکش گردو طبیعی ۱۸ میل" : "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: doorMaterial,
        allowRotation: !isWoodDoor,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: doorStyle !== "flat",
      });
    } else {
      const doorH = carcassH - 4;
      const doorW = width >= 600 ? Math.round((width - 6) / 2) : width - 4;
      const doorCount = width >= 600 ? 2 : 1;

      parts.push({
        id: "p-unit-doors",
        name: `درب ${doorCount === 2 ? "جفت دو لنگه" : "تک لنگه"} یونیت`,
        count: doorCount,
        width: doorW,
        height: doorH,
        length: doorH,
        thickness: 18,
        material: isWoodDoor ? "روکش گردو طبیعی ۱۸ میل" : "ام‌دی‌اف سفید صابونی ۱۶ میل",
        materialId: doorMaterial,
        allowRotation: !isWoodDoor,
        edges: { top: true, bottom: true, left: true, right: true },
        edgeThickness: 2,
        isDoor: true,
        isCnc: doorStyle !== "flat",
        notes: "سوراخ کاسه لولا ۳۵ میل",
      });
    }

    return withParametricSnapshots(parts);
  }, [unitType, width, height, depth, thickness, plinthHeight, shelvesCount, doorStyle, bodyMaterial, doorMaterial]);

  const totalPieces = computedParts.reduce((sum, p) => sum + p.count, 0);

  return (
    <div className="space-y-6 text-foreground font-sans" dir="rtl">
      {/* انتخاب مدل یونیت */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {[
          { type: "base_standard", label: "زمینی ۲ درب", desc: "یونیت استاندارد آشپزخانه" },
          { type: "base_drawers", label: "زمینی ۳ کشو", desc: "کشوهای ریل آرام‌بند" },
          { type: "wall_standard", label: "هوایی دو درب", desc: "عمق ۳۴ سانتیمتر" },
          { type: "tall_oven", label: "کمد قدی فر/ماکرو", desc: "ارتفاع ۲۱۵ سانتیمتر" },
          { type: "door_only", label: "فقط درب / نما", desc: "تک لنگه ممبران یا CNC" },
        ].map((item) => (
          <button
            key={item.type}
            type="button"
            onClick={() => handleUnitTypeChange(item.type as UnitType)}
            className={`p-3 rounded-xl border text-right transition-all flex flex-col justify-between ${
              unitType === item.type
                ? "bg-primary/10 border-primary text-primary shadow-xs ring-2 ring-primary/20"
                : "bg-card border-border/70 hover:bg-muted/50 text-muted-foreground"
            }`}
          >
            <div className="font-bold text-xs">{item.label}</div>
            <div className="text-[10px] opacity-75 mt-1">{item.desc}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* ستون راست (کنترل‌های پارامتریک): ۴ ستون */}
        <div className="lg:col-span-5 space-y-4 bg-card p-5 rounded-2xl border border-border/70 shadow-xs">
          <div className="flex items-center gap-2 border-b border-border/60 pb-3">
            <Sliders className="size-4 text-primary" />
            <span className="text-xs font-bold">پارامترهای فنی یونیت (میلی‌متر)</span>
          </div>

          <div className="space-y-3 text-xs">
            {/* عرض */}
            <div className="space-y-1">
              <div className="flex justify-between font-medium">
                <span>عرض کل یونیت:</span>
                <span className="font-mono font-bold text-primary">{toFa(width)} mm</span>
              </div>
              <Slider
                min={300}
                max={1200}
                step={10}
                value={[width]}
                onValueChange={(v) => setWidth(v[0])}
              />
            </div>

            {/* ارتفاع */}
            <div className="space-y-1">
              <div className="flex justify-between font-medium">
                <span>ارتفاع کل یونیت:</span>
                <span className="font-mono font-bold text-primary">{toFa(height)} mm</span>
              </div>
              <Slider
                min={300}
                max={2400}
                step={10}
                value={[height]}
                onValueChange={(v) => setHeight(v[0])}
              />
            </div>

            {/* عمق */}
            {unitType !== "door_only" && (
              <div className="space-y-1">
                <div className="flex justify-between font-medium">
                  <span>عمق بدنه یونیت:</span>
                  <span className="font-mono font-bold text-primary">{toFa(depth)} mm</span>
                </div>
                <Slider
                  min={250}
                  max={700}
                  step={10}
                  value={[depth]}
                  onValueChange={(v) => setDepth(v[0])}
                />
              </div>
            )}

            {/* متریال و سبک درب */}
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground">سبک درب / ابزار CNC:</label>
                <select
                  value={doorStyle}
                  onChange={(e) => setDoorStyle(e.target.value)}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                >
                  <option value="flat">ساده (مدرن / هایگلاس)</option>
                  <option value="shaker">کلاسیک شیکر (CNC)</option>
                  <option value="double_frame">دوبل قاب‌دار نئوکلاسیک</option>
                  <option value="fluted">شیاردار آکاردئونی (لاینر)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground">جنس درب‌ها و نما:</label>
                <select
                  value={doorMaterial}
                  onChange={(e) => setDoorMaterial(e.target.value)}
                  className="w-full h-8 text-xs rounded-md border border-input bg-background px-2 font-medium"
                >
                  <option value="white_16">ام‌دی‌اف سفید صابونی</option>
                  <option value="walnut_18">گردو طبیعی رگه‌دار (۱۸ میل)</option>
                  <option value="oak_18">بلوط طبیعی رگه‌دار (۱۸ میل)</option>
                  <option value="highgloss_16">هایگلاس سفید براق</option>
                </select>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-border/60">
            <Button
              type="button"
              onClick={() => onNestingReady(computedParts)}
              className="w-full font-bold bg-primary text-primary-foreground shadow-sm hover:opacity-95"
            >
              <Scissors className="size-4 ml-1.5" />
              تأیید طرح و ارسال {toFa(totalPieces)} قطعه به چیدمان ورق ←
            </Button>
          </div>
        </div>

        {/* ستون چپ (پیش‌نمایش سه‌بعدی و جدول فهرست قطعات استخراج‌شده): ۷ ستون */}
        <div className="lg:col-span-7 space-y-4">
          <Card className="p-4 border-border/70 overflow-hidden bg-card">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold flex items-center gap-1.5">
                <Eye className="size-4 text-primary" />
                فهرست قطعات مهندسی استخراج‌شده ({toFa(totalPieces)} عدد)
              </span>
              <Badge variant="outline" className="text-[10px] bg-muted">
                آماده برای Nesting
              </Badge>
            </div>

            <div className="max-h-[360px] overflow-y-auto rounded-lg border border-border/60">
              <table className="w-full text-xs">
                <thead className="bg-muted/70 text-muted-foreground sticky top-0">
                  <tr className="border-b border-border/60">
                    <th className="p-2 text-right">نام قطعه</th>
                    <th className="p-2 text-center">طول (mm)</th>
                    <th className="p-2 text-center">عرض (mm)</th>
                    <th className="p-2 text-center">تعداد</th>
                    <th className="p-2 text-right">جنس</th>
                    <th className="p-2 text-center">چرخش</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {computedParts.map((p, idx) => (
                    <tr key={idx} className="hover:bg-muted/20">
                      <td className="p-2 font-medium">{p.name}</td>
                      <td className="p-2 text-center font-mono font-bold">{toFa(p.height || p.length)}</td>
                      <td className="p-2 text-center font-mono font-bold">{toFa(p.width)}</td>
                      <td className="p-2 text-center font-bold text-primary">{toFa(p.count)}</td>
                      <td className="p-2 text-muted-foreground truncate max-w-[120px]">{p.material}</td>
                      <td className="p-2 text-center">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${
                          p.allowRotation ? "text-emerald-500 bg-emerald-500/10" : "text-amber-500 bg-amber-500/10"
                        }`}>
                          {p.allowRotation ? "آزاد" : "قفل"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
