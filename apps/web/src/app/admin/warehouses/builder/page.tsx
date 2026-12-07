"use client";

// جادان‌ساز انبار — تعریف انبار + ساختار درختی (راهرو/قفسه/طبقه)
// با کد و بارکد خودکار طبق الگو و چاپ برچسب QR قفسه‌ها
import * as React from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  ArrowRight,
  Warehouse,
  Plus,
  Loader2,
  Printer,
  CheckCircle,
  Building2,
} from "lucide-react";

import {
  getWarehouses,
  createWarehouse,
  getLocationTypes,
  createLocationType,
  generateLocationTree,
} from "@/lib/api";
import { toFa } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  const createWhMutation = useMutation({
    mutationFn: () => createWarehouse({ name: whName, code: whCode }),
    onSuccess: (wh) => {
      queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      setWhId(wh.id);
      setWhCodeResolved(wh.code);
      setStep(2);
      toast({ title: "انبار ساخته شد", description: "حالا ساختار قفسه‌ها را تعریف کنید." });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ساخته نشد", variant: "destructive" });
    },
  });

  const buildMutation = useMutation({
    mutationFn: async () => {
      // ① انواع موقعیت این انبار را (در صورت نبود) بساز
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

      // ② درخت را بساز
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
      setStep(3);
      toast({
        title: "ساختار ساخته شد",
        description: `${toFa(res.createdCount)} موقعیت جدید، ${toFa(res.skippedCount)} تکراری رد شد.`,
      });
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "ساخته نشد", variant: "destructive" });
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
      if (parents.length > 400) break; // محافظت از جادان‌های خیلی بزرگ در پیش‌نمایش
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
  }, [step, leafCodes.join(",")]);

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
        body { font-family: Tahoma, sans-serif; padding: 16px; }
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
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
        <div className="flex items-center gap-3">
          <Link href="/admin/inventory">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs">
              <ArrowRight className="size-4" /> بازگشت
            </Button>
          </Link>
          <div>
            <h1 className="text-sm font-black flex items-center gap-1.5">
              <Building2 className="size-4" /> جادان‌ساز انبار
            </h1>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              کد و بارکد قفسه‌ها خودکار ساخته می‌شود (الگو: {whCodeResolved || "W1"}-A1-S01-L01)
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {[1, 2, 3].map((s) => (
            <span
              key={s}
              className={`size-2.5 rounded-full ${step >= s ? "bg-primary" : "bg-muted"}`}
              title={`مرحله ${s}`}
            />
          ))}
        </div>
      </div>

      {/* ── مرحله ۱: انبار ── */}
      <Card className="p-4 border-border">
        <h3 className="text-xs font-bold mb-3 flex items-center gap-1.5">
          <Warehouse className="size-3.5" /> مرحله ۱ — انبار
        </h3>
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold">انبار جدید</label>
              <Input value={whName} onChange={(e) => setWhName(e.target.value)} placeholder="مثلاً: انبار اصلی" className="mt-1 h-9" />
            </div>
            <div>
              <label className="text-[11px] font-bold">کد انبار</label>
              <Input value={whCode} onChange={(e) => setWhCode(e.target.value.toUpperCase())} placeholder="W1" className="mt-1 h-9 font-mono" />
            </div>
          </div>
          <Button
            size="sm"
            disabled={createWhMutation.isPending || !whName || !whCode}
            onClick={() => createWhMutation.mutate()}
            className="gap-1.5 text-xs"
          >
            {createWhMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            ساخت انبار و ادامه
          </Button>

          {warehouses.length > 0 ? (
            <div>
              <label className="text-[11px] font-bold block mb-1.5">یا ادامه روی انبار موجود</label>
              <div className="flex flex-wrap gap-1.5">
                {warehouses.map((wh) => (
                  <button
                    key={wh.id}
                    type="button"
                    onClick={() => {
                      setWhId(wh.id);
                      setWhCodeResolved(wh.code);
                      setWhName(wh.name);
                      setStep(2);
                    }}
                    className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                      whId === wh.id
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-card text-muted-foreground hover:border-primary/40"
                    }`}
                  >
                    {wh.name} ({wh.code})
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </Card>

      {/* ── مرحله ۲: ساختار ── */}
      {step >= 2 && whId ? (
        <Card className="p-4 border-border">
          <h3 className="text-xs font-bold mb-3">مرحله ۲ — ساختار قفسه‌ها</h3>
          <div className="space-y-2.5 text-xs">
            {levels.map((level, idx) => (
              <div key={idx} className="rounded-lg border border-border bg-muted/30 p-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold">عنوان سطح {idx + 1}</label>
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
                  { typeName: `سطح ${prev.length + 1}`, count: 2, naming: "numeric", prefix: "" },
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
                    .map((l, i) => `-${labelFor(i === 0 ? 0 : 0, l.naming)}`)
                    .join("")}
                </span>{" "}
                — بارکد: <span className="font-mono">LOC-{whCodeResolved}…</span>
              </div>
              <p className="text-[10px] text-muted-foreground mt-1">
                هر قفسه یک بارکد یکتا می‌گیرد؛ ورود کالا با اسکن همان بارکد انجام می‌شود.
              </p>
            </div>

            <Button
              size="sm"
              disabled={buildMutation.isPending || totalLocations > 20000}
              onClick={() => buildMutation.mutate()}
              className="gap-1.5 text-xs"
            >
              {buildMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle className="size-3.5" />}
              ساخت ساختار
            </Button>
            {totalLocations > 20000 ? (
              <p className="text-[10px] text-red-600">تعداد موقعیت‌ها خیلی زیاد است (بیش از ۲۰ هزار).</p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {/* ── مرحله ۳: نتیجه و برچسب ── */}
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
              نمایش ۱۰۰ مورد اول از {toFa(leafCodes.length)} — همه در چاپ می‌آیند.
            </p>
          ) : null}
          <Link href="/admin/warehouses/access" className="inline-block mt-3">
            <Button size="sm" variant="outline" className="gap-1.5 text-xs">
              <Warehouse className="size-3.5" /> قدم بعد: تخصیص انباردار
            </Button>
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
