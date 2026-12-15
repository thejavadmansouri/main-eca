"use client";

// قفسه‌بندی و جانمایی انبار — مدیریت انبارها، ساختار درختی (راهرو/قفسه/طبقه)،
// تولید کد و بارکد خودکار و اتصال یکپارچه به دسترسی انبارها
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  ArrowRight,
  Warehouse as WarehouseIcon,
  Plus,
  Loader2,
  Printer,
  CheckCircle,
  Building2,
  ShieldCheck,
  Pencil,
  Trash2,
  RotateCcw,
  Boxes,
  PackagePlus,
  Layers,
} from "lucide-react";

import {
  getWarehouses,
  getInactiveWarehouses,
  createWarehouse,
  updateWarehouse,
  deleteWarehouse,
  reactivateWarehouse,
  getLocationTypes,
  createLocationType,
  generateLocationTree,
} from "@/lib/api";
import type { Warehouse } from "@/lib/types";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { PageHeader } from "@/components/page-header";
import { useToast } from "@/hooks/use-toast";

type LevelConfig = {
  typeName: string; // راهرو / قفسه / طبقه
  count: number;
  naming: "numeric" | "alpha";
  prefix: string;
};

/** برچسب عددی/حرفی همان قاعدهٔ location-builder */
function labelFor(index: number, naming: "numeric" | "alpha"): string {
  if (naming === "alpha") {
    let n = index;
    let s = "";
    do {
      s = String.fromCharCode(65 + (n % 26)) + s;
      n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return s;
  }
  return String(index + 1).padStart(2, "0");
}

export default function WarehouseBuilderPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [whName, setWhName] = React.useState("");
  const [whCode, setWhCode] = React.useState("");
  const [whId, setWhId] = React.useState<string | null>(null);
  const [whCodeResolved, setWhCodeResolved] = React.useState<string>("");
  const [levels, setLevels] = React.useState<LevelConfig[]>([
    { typeName: "راهرو", count: 3, naming: "alpha", prefix: "راهرو" },
    { typeName: "قفسه", count: 6, naming: "numeric", prefix: "قفسه" },
    { typeName: "طبقه", count: 4, naming: "numeric", prefix: "طبقه" },
  ]);
  const [qrMap, setQrMap] = React.useState<Record<string, string>>({});

  // ویرایش / حذف انبار در همین صفحه یکپارچه
  const [editingWh, setEditingWh] = React.useState<Warehouse | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editCode, setEditCode] = React.useState("");
  const [deleteTarget, setDeleteTarget] = React.useState<Warehouse | null>(null);

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  const { data: inactiveWarehouses = [] } = useQuery({
    queryKey: ["warehouses", "inactive"],
    queryFn: () => getInactiveWarehouses(),
  });

  const createWhMutation = useMutation({
    mutationFn: () => createWarehouse({ name: whName, code: whCode }),
    onSuccess: (wh) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      setWhId(wh.id);
      setWhCodeResolved(wh.code);
      setStep(2);
      toast({
        title: "انبار ساخته شد",
        description: "اکنون ساختار قفسه‌بندی و جانمایی این انبار را تعریف کنید.",
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ساخت انبار ناموفق بود.", variant: "destructive" });
    },
  });

  const updateWhMutation = useMutation({
    mutationFn: () =>
      updateWarehouse(editingWh!.id, {
        name: editName.trim(),
        ...(editingWh?.locationCount ? {} : { code: editCode.trim().toUpperCase() }),
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      if (whId === updated.id) {
        setWhName(updated.name);
        setWhCodeResolved(updated.code);
      }
      setEditingWh(null);
      toast({ title: "انبار به‌روزرسانی شد", description: `مشخصات انبار «${updated.name}» ذخیره شد.` });
    },
    onError: (err: any) => {
      toast({ title: "خطا در ویرایش", description: err?.message ?? "ویرایش انجام نشد.", variant: "destructive" });
    },
  });

  const deleteWhMutation = useMutation({
    mutationFn: (id: string) => deleteWarehouse(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      if (whId === deleteTarget?.id) {
        setWhId(null);
        setStep(1);
      }
      setDeleteTarget(null);
      toast({ title: "انجام شد", description: res.message });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "حذف یا غیرفعال‌سازی انجام نشد.", variant: "destructive" });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: (id: string) => reactivateWarehouse(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      toast({ title: "انبار بازگردانده شد", description: res.message });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "بازگردانی ناموفق بود.", variant: "destructive" });
    },
  });

  const buildMutation = useMutation({
    mutationFn: async () => {
      const existingTypes = await getLocationTypes(whId!);
      const typeIdByDepth: Record<number, string> = {};
      for (const t of existingTypes) typeIdByDepth[t.depth] = t.id;

      for (let depth = 0; depth < levels.length; depth++) {
        if (!typeIdByDepth[depth]) {
          const created = await createLocationType({
            warehouseId: whId!,
            name: levels[depth].typeName,
            depth,
          });
          typeIdByDepth[depth] = created.id;
        }
      }

      return generateLocationTree({
        warehouseId: whId!,
        levels: levels.map((l, depth) => ({
          locationTypeId: typeIdByDepth[depth],
          count: l.count,
          naming: l.naming,
          prefix: l.prefix,
        })),
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      queryClient.invalidateQueries({ queryKey: ["locations"] });
      setStep(3);
      toast({
        title: "قفسه‌بندی ساخته شد",
        description: `${toFa(res.createdCount)} موقعیت جدید ثبت و ${toFa(res.skippedCount)} مورد تکراری رد شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ساخت ساختار ناموفق بود.", variant: "destructive" });
    },
  });

  // کدهای برگ (قفسه‌های سطح آخر) برای پیش‌نمایش و برچسب
  const leafCodes = React.useMemo(() => {
    if (!whCodeResolved || step !== 3) return [];
    let parents = [whCodeResolved];
    for (const level of levels) {
      const next: string[] = [];
      for (const parent of parents) {
        for (let i = 0; i < level.count; i++) {
          next.push(`${parent}-${labelFor(i, level.naming)}`);
        }
      }
      parents = next;
      if (parents.length > 400) break;
    }
    return parents;
  }, [whCodeResolved, levels, step]);

  // QR برچسب‌ها
  React.useEffect(() => {
    if (step !== 3) return;
    (async () => {
      const map: Record<string, string> = {};
      for (const code of leafCodes.slice(0, 100)) {
        try {
          map[code] = await QRCode.toDataURL(`LOC-${code}`, { margin: 1, width: 200 });
        } catch {
          /* بی‌اهمیت */
        }
      }
      setQrMap(map);
    })();
  }, [step, leafCodes]);

  const printLabels = () => {
    const w = window.open("", "_blank", "width=900,height=640");
    if (!w) return;
    const cards = leafCodes
      .slice(0, 200)
      .map(
        (code) => `
        <div class="card">
          <div class="code">${code}</div>
          <img src="${qrMap[code] ?? ""}" />
          <div class="hint">اسکن ← موجودی این قفسه</div>
        </div>`,
      )
      .join("");
    w.document.write(`
      <html dir="rtl"><head><title>برچسب قفسه‌ها</title><style>
        body { font-family: 'Vazirmatn Variable', 'Vazirmatn', Tahoma, sans-serif; padding: 16px; }
        .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
        .card { border: 1px dashed #999; border-radius: 8px; text-align: center; padding: 10px; page-break-inside: avoid; }
        .code { font-weight: 900; font-size: 13px; letter-spacing: 1px; }
        img { width: 110px; height: 110px; }
        .hint { font-size: 9px; color: #888; }
      </style></head><body>
        <h3 style="font-size:14px">برچسب قفسه‌های انبار «${whName || whCodeResolved}»</h3>
        <div class="grid">${cards}</div>
        <script>window.onload = () => window.print();</script>
      </body></html>
    `);
    w.document.close();
  };

  const totalLocations = levels.reduce(
    (acc, level, i) => (i === 0 ? level.count : acc * level.count),
    1,
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="قفسه‌بندی و جانمایی انبار"
        description={`تعریف و مدیریت انبارها، تولید خودکار راهرو/قفسه/طبقه و چاپ برچسب QR (الگو: ${whCodeResolved || "W1"}-A-01-01)`}
        icon={Building2}
        backHref="/admin/inventory"
        backLabel="بازگشت به موجودی انبار"
        actions={
          <div className="flex items-center gap-1.5">
            {[1, 2, 3].map((s) => (
              <span
                key={s}
                className={`size-2.5 rounded-full ${step >= s ? "bg-primary" : "bg-muted"}`}
                title={`مرحله ${toFa(s)}`}
              />
            ))}
          </div>
        }
      />

      {/* نوار ناوبری یکپارچه بین قفسه‌بندی، دسترسی انبارها و ثبت موجودی */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-1.5">
        <Link
          href="/admin/warehouses/builder"
          className="inline-flex items-center gap-1.5 rounded-lg bg-background px-3 py-1.5 text-xs font-bold text-foreground shadow-xs"
        >
          <Layers className="size-3.5 text-primary" />
          قفسه‌بندی و جانمایی انبار
        </Link>
        <Link
          href="/admin/warehouses/access"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <ShieldCheck className="size-3.5" />
          دسترسی انبارها و کاربران
        </Link>
        <Link
          href="/admin/inventory?tab=operations"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <PackagePlus className="size-3.5" />
          ورودی انبار / ثبت موجودی انبار
        </Link>
        <Link
          href="/admin/inventory"
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-background/60 hover:text-foreground transition-colors"
        >
          <Boxes className="size-3.5" />
          موجودی و کاردکس
        </Link>
      </div>

      {/* ── مرحله ۱: ایجاد و مدیریت انبارها ── */}
      <Card className="p-4 border-border space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold flex items-center gap-1.5">
            <WarehouseIcon className="size-3.5 text-primary" /> مرحله ۱ — تعریف و انتخاب انبار
          </h3>
          <Badge variant="secondary" className="text-[10px]">
            {toFa(warehouses.length)} انبار فعال
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
          <div>
            <label className="text-[11px] font-bold">نام انبار جدید</label>
            <Input
              value={whName}
              onChange={(e) => setWhName(e.target.value)}
              placeholder="مثلاً: انبار ورق MDF یا سالن مرکزی"
              className="mt-1 h-9"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold">کد انبار (حروف انگلیسی و عدد)</label>
            <Input
              dir="ltr"
              value={whCode}
              onChange={(e) => setWhCode(e.target.value.toUpperCase())}
              placeholder="W1"
              className="mt-1 h-9 font-mono text-left"
            />
          </div>
          <Button
            size="sm"
            disabled={createWhMutation.isPending || !whName.trim() || !whCode.trim()}
            onClick={() => createWhMutation.mutate()}
            className="gap-1.5 h-9 text-xs"
          >
            {createWhMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            ساخت انبار و شروع قفسه‌بندی
          </Button>
        </div>

        {warehouses.length > 0 ? (
          <div className="pt-2 border-t space-y-2">
            <label className="text-[11px] font-bold block">انبارهای موجود (برای قفسه‌بندی، ویرایش یا تنظیم دسترسی انتخاب کنید)</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {warehouses.map((wh) => {
                const isSelected = whId === wh.id;
                return (
                  <div
                    key={wh.id}
                    className={`rounded-xl border p-3 transition-all ${
                      isSelected
                        ? "border-primary bg-primary/5 ring-1 ring-primary/30"
                        : "border-border bg-card hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-foreground">{wh.name}</div>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <span className="font-mono bg-muted px-1.5 py-0.5 rounded">{wh.code}</span>
                          <span>{toFa(wh.locationCount ?? 0)} موقعیت</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-muted-foreground hover:text-foreground"
                          title="ویرایش انبار"
                          onClick={() => {
                            setEditingWh(wh);
                            setEditName(wh.name);
                            setEditCode(wh.code);
                          }}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="size-7 text-destructive hover:bg-destructive/10"
                          title={wh.locationCount ? "غیرفعال‌سازی انبار" : "حذف انبار"}
                          onClick={() => setDeleteTarget(wh)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "default" : "outline"}
                        className="h-7 flex-1 text-[11px]"
                        onClick={() => {
                          setWhId(wh.id);
                          setWhCodeResolved(wh.code);
                          setWhName(wh.name);
                          setStep(2);
                        }}
                      >
                        <Layers className="size-3 ms-1" />
                        قفسه‌بندی
                      </Button>
                      <Button
                        asChild
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                      >
                        <Link href={`/admin/warehouses/access?warehouseId=${encodeURIComponent(wh.id)}`}>
                          <ShieldCheck className="size-3 ms-1" />
                          دسترسی
                        </Link>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        {inactiveWarehouses.length > 0 ? (
          <div className="pt-2 border-t space-y-2">
            <div className="text-[11px] font-bold text-muted-foreground">انبارهای غیرفعال</div>
            <div className="flex flex-wrap gap-2">
              {inactiveWarehouses.map((wh) => (
                <div
                  key={wh.id}
                  className="flex items-center gap-2 rounded-lg border border-dashed bg-muted/30 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium">{wh.name}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">({wh.code})</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 px-2 text-[10px] gap-1"
                    disabled={reactivateMutation.isPending}
                    onClick={() => reactivateMutation.mutate(wh.id)}
                  >
                    <RotateCcw className="size-3" />
                    بازگردانی
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      {/* ── مرحله ۲: ساختار قفسه‌بندی و جانمایی ── */}
      {step >= 2 && whId ? (
        <Card className="p-4 border-border">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-xs font-bold">
              مرحله ۲ — قفسه‌بندی و جانمایی انبار «{whName || whCodeResolved}»
            </h3>
            <Link href={`/admin/warehouses/access?warehouseId=${encodeURIComponent(whId)}`}>
              <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]">
                <ShieldCheck className="size-3" /> مدیریت دسترسی کاربران به این انبار
              </Button>
            </Link>
          </div>
          <div className="space-y-2.5 text-xs">
            {levels.map((level, idx) => (
              <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold">عنوان سطح {toFa(idx + 1)}</label>
                    <Input
                      value={level.typeName}
                      onChange={(e) => setLevels((prev) => prev.map((l, i) => (i === idx ? { ...l, typeName: e.target.value } : l)))}
                      className="mt-1 h-8 text-[11px]"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold">تعداد</label>
                    <Input
                      type="number"
                      min={1}
                      max={200}
                      value={level.count}
                      onChange={(e) => setLevels((prev) => prev.map((l, i) => (i === idx ? { ...l, count: Math.max(1, Number(e.target.value)) } : l)))}
                      className="mt-1 h-8 text-[11px] font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold">شماره‌گذاری</label>
                    <select
                      value={level.naming}
                      onChange={(e) => setLevels((prev) => prev.map((l, i) => (i === idx ? { ...l, naming: e.target.value as "numeric" | "alpha" } : l)))}
                      className="mt-1 w-full h-8 rounded-md border border-border bg-background px-2 text-[11px]"
                    >
                      <option value="numeric">عددی (01, 02…)</option>
                      <option value="alpha">حرفی (A, B…)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold">پیشوند نام</label>
                    <Input
                      value={level.prefix}
                      onChange={(e) => setLevels((prev) => prev.map((l, i) => (i === idx ? { ...l, prefix: e.target.value } : l)))}
                      className="mt-1 h-8 text-[11px]"
                    />
                  </div>
                </div>
                {levels.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => setLevels((prev) => prev.filter((_, i) => i !== idx))}
                    className="mt-2 text-[10px] text-red-600 hover:bg-red-500/10 rounded px-1.5 py-0.5"
                  >
                    حذف این سطح
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setLevels((prev) => [
                  ...prev,
                  { typeName: `سطح ${toFa(prev.length + 1)}`, count: 2, naming: "numeric", prefix: "" },
                ])
              }
              className="text-[11px] text-primary hover:bg-primary/5 rounded px-2 py-1 font-bold"
            >
              <Plus className="inline size-3 ml-1" /> افزودن سطح
            </button>

            <div className="rounded-lg border border-primary/20 bg-primary/5 p-3">
              <div className="text-[11px] font-bold">
                پیش‌نمایش: {toFa(totalLocations)} موقعیت — نمونه کد:{" "}
                <span className="font-mono">
                  {whCodeResolved}
                  {levels
                    .map((l) => `-${labelFor(0, l.naming)}`)
                    .join("")}
                </span>{" "}
                — بارکد: <span className="font-mono">LOC-{whCodeResolved}…</span>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                هر قفسه یک بارکد یکتا دریافت می‌کند؛ ورود و جابه‌جایی کالا با اسکن همان بارکد انجام می‌شود.
              </p>
            </div>

            <Button
              size="sm"
              disabled={buildMutation.isPending || totalLocations > 20000}
              onClick={() => buildMutation.mutate()}
              className="gap-1.5 text-xs"
            >
              {buildMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle className="size-3.5" />}
              ساخت ساختار قفسه‌بندی
            </Button>
            {totalLocations > 20000 ? (
              <p className="text-[10px] text-red-600">تعداد موقعیت‌ها بیش از حد مجاز (۲۰ هزار) است.</p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* ── مرحله ۳: نتیجه و برچسب QR ── */}
      {step >= 3 ? (
        <Card className="p-4 border-border">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold">مرحله ۳ — برچسب QR قفسه‌ها</h3>
            <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={printLabels}>
              <Printer className="size-3" /> چاپ برچسب‌ها
            </Button>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 max-h-72 overflow-y-auto">
            {leafCodes.slice(0, 100).map((code) => (
              <div key={code} className="rounded-lg border border-border bg-card p-1.5 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={qrMap[code] ?? ""} alt={code} className="w-full rounded" />
                <div className="font-mono text-[8px] mt-0.5 truncate" title={code}>
                  {code}
                </div>
              </div>
            ))}
          </div>
          {leafCodes.length > 100 ? (
            <p className="mt-2 text-[10px] text-muted-foreground">
              نمایش ۱۰۰ مورد اول از {toFa(leafCodes.length)} — همه موارد در چاپ لحاظ می‌شوند.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={`/admin/warehouses/access${whId ? `?warehouseId=${encodeURIComponent(whId)}` : ""}`}>
              <Button size="sm" variant="outline" className="gap-1.5 text-xs">
                <ShieldCheck className="size-3.5" /> گام بعد: تخصیص دسترسی انباردار
              </Button>
            </Link>
            <Link href="/admin/inventory?tab=operations">
              <Button size="sm" className="gap-1.5 text-xs">
                <PackagePlus className="size-3.5" /> ورودی انبار / ثبت موجودی انبار
              </Button>
            </Link>
          </div>
        </Card>
      ) : null}

      {/* دیالوگ ویرایش انبار */}
      <Dialog open={!!editingWh} onOpenChange={(o) => !o && setEditingWh(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>ویرایش انبار</DialogTitle>
            <DialogDescription>
              نام انبار همیشه قابل تغییر است؛ کد انبار تنها پیش از ایجاد قفسه قابل ویرایش خواهد بود.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <div>
              <label className="font-bold">نام انبار</label>
              <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="mt-1 h-9" />
            </div>
            <div>
              <label className="font-bold">کد انبار</label>
              <Input
                dir="ltr"
                value={editCode}
                onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                disabled={Boolean(editingWh?.locationCount && editingWh.locationCount > 0)}
                className="mt-1 h-9 font-mono text-left"
              />
              {editingWh?.locationCount ? (
                <p className="mt-1 text-[10px] text-muted-foreground">
                  به دلیل وجود {toFa(editingWh.locationCount)} موقعیت قفسه، کد این انبار قفل شده است.
                </p>
              ) : null}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingWh(null)} disabled={updateWhMutation.isPending}>
              انصراف
            </Button>
            <Button
              disabled={updateWhMutation.isPending || !editName.trim()}
              onClick={() => updateWhMutation.mutate()}
            >
              {updateWhMutation.isPending ? <Loader2 className="size-3.5 animate-spin me-1" /> : null}
              ذخیره تغییرات
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* تأیید حذف / غیرفعال‌سازی انبار */}
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={deleteTarget?.locationCount ? "غیرفعال‌سازی انبار" : "حذف انبار"}
        description={
          deleteTarget?.locationCount
            ? `انبار «${deleteTarget.name}» دارای ${toFa(deleteTarget.locationCount)} موقعیت ثبت‌شده است و با تأیید این عملیات غیرفعال می‌شود تا سوابق موجودی حفظ بمانند.`
            : `انبار «${deleteTarget?.name ?? ""}» هیچ موقعیتی ندارد و با تأیید این عملیات به صورت کامل حذف می‌شود.`
        }
        confirmText={deleteTarget?.locationCount ? "غیرفعال کن" : "حذف کن"}
        cancelText="انصراف"
        destructive
        loading={deleteWhMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteWhMutation.mutate(deleteTarget.id);
        }}
      />
    </div>
  );
}
