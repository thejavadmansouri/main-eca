"use client";

import * as React from "react";
import {
  Ruler,
  Plus,
  Trash2,
  Printer,
  Download,
  Recycle,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toFa } from "@/lib/format";
import {
  build1DCutListCsv,
  optimize1DLinear,
  type LinearPartInput,
  type LinearStockInput,
} from "./linear-optimizer";
import { build1DReportHtml, openPrintableCuttingReport } from "./cutting-report-pdf";
import { triggerTextDownload } from "./sheet-dxf-exporter";

interface LinearOptimizerWorkspaceProps {
  orderName?: string;
  initialParts?: LinearPartInput[];
  initialStockBars?: LinearStockInput[];
}

export function LinearOptimizerWorkspace({
  orderName = "برش شاخه‌ای پروفیل کاردو",
  initialParts,
  initialStockBars,
}: LinearOptimizerWorkspaceProps) {
  const [parts, setParts] = React.useState<LinearPartInput[]>(() =>
    initialParts && initialParts.length > 0 ? initialParts : [],
  );
  const initialPartsSig = React.useMemo(
    () => JSON.stringify(initialParts ?? []),
    [initialParts],
  );
  const lastInitialSigRef = React.useRef(initialPartsSig);

  React.useEffect(() => {
    if (initialPartsSig === lastInitialSigRef.current) return;
    lastInitialSigRef.current = initialPartsSig;
    setParts((prev) => {
      const manual = prev.filter((p) => p.id?.startsWith("1d-manual-"));
      return [...(initialParts ?? []), ...manual];
    });
  }, [initialPartsSig, initialParts]);
  const [stockLengthMm, setStockLengthMm] = React.useState<number>(6000);
  const [offcutBars, setOffcutBars] = React.useState<LinearStockInput[]>([]);
  const [kerfMm, setKerfMm] = React.useState<number>(3);
  const [trimStartMm, setTrimStartMm] = React.useState<number>(10);
  const [minReusableRemnantMm, setMinReusableRemnantMm] = React.useState<number>(300);

  // افزودن قطعه ۱بعدی
  const [newName, setNewName] = React.useState("پروفیل / دستگیره جدید");
  const [newMat, setNewMat] = React.useState("پروفیل آلومینیوم مشکی");
  const [newLen, setNewLen] = React.useState(1200);
  const [newCount, setNewCount] = React.useState(2);

  // افزودن شاخه پرتی موجود
  const [offcutLen, setOffcutLen] = React.useState(1850);
  const [offcutMat, setOffcutMat] = React.useState("پروفیل آلومینیوم مشکی");

  const stockPool = React.useMemo<LinearStockInput[]>(() => {
    const base =
      initialStockBars && initialStockBars.length > 0
        ? initialStockBars
        : [{ id: "std-bar", name: `شاخه استاندارد ${(stockLengthMm / 1000).toFixed(1)}m`, lengthMm: stockLengthMm }];
    return [...offcutBars, ...base];
  }, [initialStockBars, stockLengthMm, offcutBars]);

  const result = React.useMemo(
    () =>
      optimize1DLinear(parts, stockPool, {
        kerfMm,
        trimStartMm,
        minReusableRemnantMm,
        useOffcutsFirst: true,
        strategy: "auto",
      }),
    [parts, stockPool, kerfMm, trimStartMm, minReusableRemnantMm],
  );

  const handleAddPart = () => {
    if (!Number.isFinite(newLen) || newLen <= 0) return;
    setParts((prev) => [
      ...prev,
      {
        id: `1d-manual-${Date.now()}`,
        name: newName.trim() || "قطعه خطی",
        material: newMat.trim() || "عمومی",
        lengthMm: newLen,
        count: Math.max(1, Number.isFinite(newCount) ? Math.floor(newCount) : 1),
      },
    ]);
  };

  const handleAddOffcutBar = () => {
    if (offcutLen <= 50) return;
    setOffcutBars((prev) => [
      ...prev,
      {
        id: `off-1d-${Date.now()}`,
        name: `تکه پرتی انبار`,
        lengthMm: offcutLen,
        quantity: 1,
        isOffcut: true,
        material: offcutMat.trim() || undefined,
      },
    ]);
  };

  const handleExportCsv = () => {
    const csv = build1DCutListCsv(result);
    triggerTextDownload("kardo-1d-linear-cutlist.csv", csv, "text/csv;charset=utf-8");
    toast.success("فایل CSV برنامه برش شاخه‌ای دانلود شد.");
  };

  const handlePrintPdf = () => {
    const html = build1DReportHtml(result, { orderName });
    openPrintableCuttingReport(html, "kardo-1d-cut-plan.html");
  };

  return (
    <div className="space-y-4 font-sans" dir="rtl">
      {/* نوار خلاصه ۱بعدی */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3.5 rounded-2xl border border-border/70">
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-blue-600 dark:text-blue-400">
            <Ruler className="size-4" />
            <span>بهینه‌ساز برش ۱بعدی شاخه‌ای</span>
          </div>
          <span>شاخه نو: <strong className="font-mono">{toFa(result.grandNewBars)}</strong></span>
          {result.grandOffcutBars > 0 && (
            <span className="text-amber-600 font-bold">♻ پرتی بازیافتی: {toFa(result.grandOffcutBars)}</span>
          )}
          <span>قطعات: <strong className="font-mono text-emerald-600">{toFa(result.grandTotalParts)}</strong></span>
          <span>راندمان: <strong className="font-mono text-primary">{toFa(result.overallEfficiency)}%</strong></span>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} className="text-xs rounded-xl gap-1.5">
            <Download className="size-3.5" /> خروجی CSV
          </Button>
          <Button type="button" size="sm" onClick={handlePrintPdf} className="text-xs rounded-xl gap-1.5">
            <Printer className="size-3.5" /> چاپ / PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* ورودی قطعات و تنظیمات شاخه */}
        <div className="lg:col-span-5 space-y-3">
          <Card className="p-3.5 rounded-2xl border border-border/70 space-y-2.5 text-xs">
            <div className="font-bold flex items-center justify-between">
              <span>تنظیمات شاخه و اره فارسی‌بر</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">طول شاخه نو (mm)</span>
                <Input type="number" min={100} value={stockLengthMm} onChange={(e) => { const n = Number(e.target.value); setStockLengthMm(Number.isFinite(n) && n > 0 ? n : 6000); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">تیغه اره (mm)</span>
                <Input type="number" min={0} value={kerfMm} onChange={(e) => { const n = Number(e.target.value); setKerfMm(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">سرشاخه Trim (mm)</span>
                <Input type="number" min={0} value={trimStartMm} onChange={(e) => { const n = Number(e.target.value); setTrimStartMm(Number.isFinite(n) ? Math.max(0, n) : 0); }} className="h-8 text-xs font-mono" />
              </label>
              <label className="space-y-1">
                <span className="text-[10px] text-muted-foreground">حداقل پرتی مفید</span>
                <Input type="number" min={50} value={minReusableRemnantMm} onChange={(e) => { const n = Number(e.target.value); setMinReusableRemnantMm(Number.isFinite(n) ? Math.max(50, n) : 50); }} className="h-8 text-xs font-mono" />
              </label>
            </div>
          </Card>

          <Card className="p-3.5 rounded-2xl border border-border/70 space-y-2.5 text-xs">
            <div className="font-bold">لیست قطعات برش خطی</div>
            <div className="grid grid-cols-6 gap-1.5">
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="نام قطعه" className="h-8 text-xs col-span-3" />
              <Input value={newMat} onChange={(e) => setNewMat(e.target.value)} placeholder="پروفیل / جنس" className="h-8 text-xs col-span-3" />
              <Input type="number" value={newLen} onChange={(e) => setNewLen(Number(e.target.value) || 0)} placeholder="طول mm" className="h-8 text-xs font-mono col-span-2" />
              <Input type="number" value={newCount} onChange={(e) => setNewCount(Math.max(1, Number(e.target.value)))} placeholder="تعداد" className="h-8 text-xs font-mono col-span-2" />
              <Button type="button" size="sm" onClick={handleAddPart} className="h-8 text-xs col-span-2 gap-1">
                <Plus className="size-3.5" /> افزودن
              </Button>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1">
              {parts.map((p, idx) => (
                <div key={p.id || idx} className="flex items-center justify-between p-2 rounded-xl border border-border/60 bg-muted/20">
                  <div>
                    <div className="font-bold">{p.name}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {p.material || "عمومی"} · <span className="font-mono font-bold">{toFa(p.lengthMm)} mm</span> · {toFa(p.count)} شاخه/عدد
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setParts((prev) => prev.filter((_, i) => i !== idx))}
                    className="size-7 text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </Card>

          {/* پرتی‌های شاخه‌ای انبار */}
          <Card className="p-3.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-xs">
            <div className="font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
              <Recycle className="size-4" />
              <span>تکه‌شاخه‌های پرتی موجود در انبار (اولویت اول مصرف)</span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              <Input value={offcutMat} onChange={(e) => setOffcutMat(e.target.value)} placeholder="جنس پروفیل" className="h-7 text-[11px] col-span-2" />
              <Input type="number" value={offcutLen} onChange={(e) => setOffcutLen(Number(e.target.value) || 0)} placeholder="طول mm" className="h-7 text-[11px] font-mono col-span-2" />
              <Button type="button" size="sm" variant="outline" onClick={handleAddOffcutBar} className="h-7 text-[11px] border-amber-500/40 text-amber-700">
                + پرتی
              </Button>
            </div>
            {offcutBars.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {offcutBars.map((b) => (
                  <Badge key={b.id} variant="outline" className="text-[10px] bg-background border-amber-500/40 gap-1">
                    <span>{b.material || "عمومی"}: {toFa(b.lengthMm)} mm</span>
                    <button type="button" onClick={() => setOffcutBars((prev) => prev.filter((x) => x.id !== b.id))} className="text-rose-600 font-bold">×</button>
                  </Badge>
                ))}
              </div>
            )}
          </Card>
        </div>

        {/* نمودار شاخه‌ها */}
        <div className="lg:col-span-7 space-y-3">
          {result.groups.length === 0 && (
            <Card className="p-8 text-center text-xs text-muted-foreground border-dashed">
              هنوز قطعه‌ای برای برش شاخه‌ای اضافه نشده است. از بخش مقابل ابعاد و تعداد پروفیل را وارد کنید.
            </Card>
          )}
          {result.groups.map((group) => (
            <Card key={group.groupKey} className="p-4 rounded-2xl border border-border/70 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="font-bold text-sm">{group.materialLabel}</div>
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline" className="font-mono">
                    {toFa(group.totalBarsCount)} شاخه ({toFa(group.newBarsCount)} نو / {toFa(group.offcutBarsCount)} پرتی)
                  </Badge>
                  <Badge className="bg-emerald-600 text-white font-mono">
                    راندمان {toFa(group.overallEfficiency)}%
                  </Badge>
                </div>
              </div>

              {group.unplacedParts.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>{toFa(group.unplacedParts.length)} قطعه از طول شاخه استاندارد بلندتر است.</span>
                </div>
              )}

              <div className="space-y-3">
                {group.bars.map((bar) => (
                  <div key={String(bar.barNumber)} className="p-3 rounded-xl border border-border/70 bg-muted/20 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold flex items-center gap-1.5">
                        {bar.isOffcut && <Recycle className="size-3.5 text-amber-500" />}
                        <span>{bar.isOffcut ? bar.barNumber : `شاخه #${toFa(bar.barNumber)}`}</span>
                        <span className="text-muted-foreground font-normal">({toFa(bar.stockLengthMm)} mm)</span>
                      </span>
                      <span className="font-mono text-[11px]">
                        مفید: <strong>{toFa(bar.usedLengthMm)} mm</strong> · پرت:{" "}
                        <span className={bar.isReusableRemnant ? "text-amber-600 font-bold" : "text-muted-foreground"}>
                          {toFa(bar.remnantMm)} mm {bar.isReusableRemnant ? "♻ قابل ذخیره" : ""}
                        </span>{" "}
                        · {toFa(bar.efficiency)}%
                      </span>
                    </div>

                    {/* نوار گرافیکی برش خطی */}
                    <div className="h-9 w-full rounded-lg border border-slate-700 bg-slate-900 overflow-hidden flex items-stretch text-[10px] font-bold text-white">
                      {bar.cuts.map((c, cIdx) => {
                        const pct = (c.lengthMm / bar.stockLengthMm) * 100;
                        return (
                          <div
                            key={c.partId}
                            style={{ width: `${pct}%` }}
                            title={`${c.name} — ${c.lengthMm} mm`}
                            className={`h-full flex items-center justify-center border-l border-slate-950 px-1 truncate ${
                              cIdx % 2 === 0 ? "bg-sky-600" : "bg-indigo-600"
                            }`}
                          >
                            {pct > 7 ? `${toFa(c.lengthMm)} (${c.name})` : toFa(c.lengthMm)}
                          </div>
                        );
                      })}
                      {bar.remnantMm > 0 && (
                        <div
                          className={`flex-1 h-full flex items-center justify-center px-1 truncate ${
                            bar.isReusableRemnant ? "bg-amber-600/80 text-white" : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {toFa(bar.remnantMm)}
                        </div>
                      )}
                    </div>

                    <div className="text-[11px] text-muted-foreground leading-relaxed">
                      {bar.cuttingSteps.join("  ←  ")}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
