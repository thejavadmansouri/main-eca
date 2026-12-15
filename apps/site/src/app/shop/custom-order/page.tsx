"use client";

import * as React from "react";
import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  CheckCircle2,
  Clock,
  Copy,
  DoorOpen,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { PLUS_CHOOB_DOORS } from "@/lib/plus-choob-catalog";
import { submitCustomWoodInquiry } from "@/lib/shop-api";
import { useShopAuth } from "@/lib/shop-auth";
import { faToEn, toFa } from "@/lib/format";
import type {
  CustomWoodInquiryLine,
  CustomWoodInquiryResult,
} from "@/lib/shop-types";

export default function CustomWoodOrderPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-10" />}>
      <CustomWoodOrderInner />
    </Suspense>
  );
}

interface EditableCutRow extends CustomWoodInquiryLine {
  uid: string;
  thicknessMm: "16MM" | "18MM" | "25MM";
}

const ITEM_TYPE_LABELS: Record<CustomWoodInquiryLine["itemType"], string> = {
  MEMBRANE_DOOR: "درب CNC روکش ممبران",
  POLYURETHANE_DOOR: "درب CNC رنگ پلی‌اورتان",
  MDF_CUT: "برش ورق ام‌دی‌اف / هایگلاس",
  COUNTERTOP: "برش صفحه کابینت",
};

const THICKNESS_LABELS: Record<EditableCutRow["thicknessMm"], string> = {
  "16MM": "ورق ۱۶ میل",
  "18MM": "ورق ۱۸ میل",
  "25MM": "ورق ۲۵ میل",
};

const EDGE_LABELS: Record<CustomWoodInquiryLine["edgeBanding"], string> = {
  NONE: "بدون نوارلبه (درب یکپارچه)",
  LENGTH_1: "۱ طول نوار PVC",
  ALL_4_1MM: "۴ طرف نوار ۱ میل",
  ALL_4_2MM: "۴ طرف نوار ۲ میل",
};

const QUICK_PRESETS: {
  label: string;
  lengthMm: number;
  widthMm: number;
  qty: number;
  itemType: CustomWoodInquiryLine["itemType"];
  edgeBanding: CustomWoodInquiryLine["edgeBanding"];
}[] = [
  {
    label: "+ درب زمینی (۷۲۰×۴۵۰)",
    lengthMm: 720,
    widthMm: 450,
    qty: 6,
    itemType: "MEMBRANE_DOOR",
    edgeBanding: "NONE",
  },
  {
    label: "+ درب هوایی (۸۰۰×۴۰۰)",
    lengthMm: 800,
    widthMm: 400,
    qty: 4,
    itemType: "POLYURETHANE_DOOR",
    edgeBanding: "NONE",
  },
  {
    label: "+ درب کمد قدی (۲۴۰۰×۵۵۰)",
    lengthMm: 2400,
    widthMm: 550,
    qty: 2,
    itemType: "POLYURETHANE_DOOR",
    edgeBanding: "NONE",
  },
  {
    label: "+ بدنه و طبقه MDF (۷۲۰×۵۵۰)",
    lengthMm: 720,
    widthMm: 550,
    qty: 6,
    itemType: "MDF_CUT",
    edgeBanding: "ALL_4_2MM",
  },
];

function makeUid() {
  return Math.random().toString(36).slice(2, 9);
}

function CustomWoodOrderInner() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") ?? "DC 2050";
  const customer = useShopAuth((s) => s.customer);

  const [selectedDoorCode, setSelectedDoorCode] = React.useState(initialCode);

  const activeDoor = React.useMemo(
    () =>
      PLUS_CHOOB_DOORS.find((d) => d.code === selectedDoorCode) ??
      PLUS_CHOOB_DOORS[0],
    [selectedDoorCode]
  );

  const [rows, setRows] = React.useState<EditableCutRow[]>(() => {
    const paramCode = searchParams.get("code");
    const found = paramCode
      ? PLUS_CHOOB_DOORS.find((d) => d.code === paramCode)
      : undefined;
    return [
      {
        uid: "row-1",
        itemType: found
          ? found.supportsMembrane
            ? "MEMBRANE_DOOR"
            : "POLYURETHANE_DOOR"
          : "MDF_CUT",
        materialCode: found ? `${found.code} — ${found.titleFa}` : "",
        thicknessMm: found?.thicknessesMm.includes(25) ? "25MM" : "18MM",
        lengthMm: 720,
        widthMm: 450,
        quantity: 1,
        edgeBanding: "NONE",
        grainDirection: true,
      },
    ];
  });

  React.useEffect(() => {
    const paramCode = searchParams.get("code");
    if (paramCode) {
      setSelectedDoorCode(paramCode);
      const found = PLUS_CHOOB_DOORS.find((d) => d.code === paramCode);
      setRows((prev) =>
        prev.map((r, i) =>
          i === 0
            ? {
                ...r,
                itemType:
                  found && !found.supportsMembrane
                    ? "POLYURETHANE_DOOR"
                    : "MEMBRANE_DOOR",
                materialCode: `${paramCode} — ${found?.titleFa ?? "طرح انتخابی"}`,
                thicknessMm: found?.thicknessesMm.includes(25) ? "25MM" : "18MM",
              }
            : r
        )
      );
    }
  }, [searchParams]);

  const [customerName, setCustomerName] = React.useState(
    () =>
      customer
        ? [customer.firstName, customer.lastName].filter(Boolean).join(" ")
        : ""
  );
  const [customerPhone, setCustomerPhone] = React.useState(
    () => customer?.phone ?? ""
  );
  const [city, setCity] = React.useState("");
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<CustomWoodInquiryResult | null>(
    null
  );

  const updateRow = (uid: string, patch: Partial<EditableCutRow>) => {
    setRows((prev) =>
      prev.map((r) => (r.uid === uid ? { ...r, ...patch } : r))
    );
  };

  const applyDoorToFirstRow = (code: string) => {
    setSelectedDoorCode(code);
    const door = PLUS_CHOOB_DOORS.find((d) => d.code === code);
    if (!door) return;
    setRows((prev) => [
      {
        ...prev[0],
        itemType: door.supportsMembrane ? "MEMBRANE_DOOR" : "POLYURETHANE_DOOR",
        materialCode: `${door.code} — ${door.titleFa}`,
        thicknessMm: door.thicknessesMm.includes(25) ? "25MM" : "18MM",
      },
      ...prev.slice(1),
    ]);
  };

  const addBlankRow = () => {
    const last = rows[rows.length - 1];
    setRows((prev) => [
      ...prev,
      {
        uid: makeUid(),
        itemType: last?.itemType ?? "MEMBRANE_DOOR",
        materialCode: last?.materialCode ?? `${activeDoor.code} — سفید مات`,
        thicknessMm: last?.thicknessMm ?? "18MM",
        lengthMm: 720,
        widthMm: 450,
        quantity: 2,
        edgeBanding: last?.edgeBanding ?? "NONE",
        grainDirection: true,
      },
    ]);
  };

  const addPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    setRows((prev) => [
      ...prev,
      {
        uid: makeUid(),
        itemType: preset.itemType,
        materialCode:
          preset.itemType === "MDF_CUT"
            ? ""
            : `${activeDoor.code} — ${activeDoor.titleFa}`,
        thicknessMm: preset.itemType === "MDF_CUT" ? "16MM" : "18MM",
        lengthMm: preset.lengthMm,
        widthMm: preset.widthMm,
        quantity: preset.qty,
        edgeBanding: preset.edgeBanding,
        grainDirection: true,
      },
    ]);
  };

  const removeRow = (uid: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.uid !== uid));
  };

  const metrics = React.useMemo(() => {
    let totalPieces = 0;
    let totalAreaM2 = 0;
    let totalEdgeMeters = 0;

    for (const r of rows) {
      const l = Math.max(0, Number(r.lengthMm) || 0);
      const w = Math.max(0, Number(r.widthMm) || 0);
      const q = Math.max(0, Number(r.quantity) || 0);
      totalPieces += q;
      totalAreaM2 += (l * w * q) / 1_000_000;
      if (r.edgeBanding === "LENGTH_1") {
        totalEdgeMeters += (l * q) / 1000;
      } else if (
        r.edgeBanding === "ALL_4_1MM" ||
        r.edgeBanding === "ALL_4_2MM"
      ) {
        totalEdgeMeters += (2 * (l + w) * q) / 1000;
      }
    }

    const sheetArea = 1.83 * 3.66;
    const estimatedSheets =
      totalAreaM2 > 0
        ? Math.max(1, Math.ceil((totalAreaM2 * 1.15) / sheetArea))
        : 0;

    return {
      totalPieces,
      totalAreaM2,
      totalEdgeMeters,
      estimatedSheets,
    };
  }, [rows]);

  const copyForWhatsApp = () => {
    const linesTxt = rows
      .map(
        (r, i) =>
          `${i + 1}) ${ITEM_TYPE_LABELS[r.itemType]} | ${r.materialCode} (${THICKNESS_LABELS[r.thicknessMm]}) | ${r.lengthMm}×${r.widthMm}mm × ${r.quantity} عدد`
      )
      .join("\n");
    const summary = `سلام، سفارش تولید درب و برش ورق:\n${linesTxt}\n• جمع قطعات: ${metrics.totalPieces} عدد\n• مساحت کل: ${metrics.totalAreaM2.toFixed(2)} مترمربع\n• نوارلبه: ${metrics.totalEdgeMeters.toFixed(1)} متر`;
    navigator.clipboard?.writeText(summary);
    toast.success("متن سفارش کپی شد");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await submitCustomWoodInquiry({
        customerName: customerName.trim(),
        customerPhone: faToEn(customerPhone).trim(),
        city: city.trim() || undefined,
        note: note.trim() || undefined,
        lines: rows.map(({ uid: _uid, thicknessMm, ...line }) => ({
          ...line,
          materialCode: `${line.materialCode} (${THICKNESS_LABELS[thicknessMm]})`,
        })),
      });
      setResult(res);
      toast.success("لیست سفارش با موفقیت ثبت شد");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "خطا در ثبت سفارش سفارشی"
      );
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <div className="kardo-card space-y-5 p-6 text-center sm:p-10">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#1D7A5F]/15 text-[#1D7A5F]">
            <CheckCircle2 className="size-8" aria-hidden />
          </span>
          <h1 className="text-xl font-black text-[#0C333A] sm:text-2xl">
            سفارش برش و تولید سفارشی ثبت شد
          </h1>
          <p className="text-sm leading-7 text-muted-foreground">
            {result.message}
          </p>

          <div className="mx-auto inline-flex items-center gap-2 rounded-xl bg-[#0C333A] px-4 py-2.5 text-white">
            <span className="text-xs text-[#CBE2E3]">کد پیگیری:</span>
            <span dir="ltr" className="font-mono text-base font-bold text-[#EBAA84]">
              {result.trackingCode}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(result.trackingCode);
                toast.success("کد پیگیری کپی شد");
              }}
              aria-label="کپی کد پیگیری"
              className="rounded-lg p-1 text-[#EBAA84] hover:bg-white/10"
            >
              <Copy className="size-4" aria-hidden />
            </button>
          </div>

          <div className="apple-kpi text-sm">
            <div className="apple-kpi-cell">
              <span className="text-xs text-muted-foreground">تعداد قطعات</span>
              <strong className="text-base tabular-nums">
                {toFa(result.totalPieces)} عدد
              </strong>
            </div>
            <div className="apple-kpi-cell">
              <span className="text-xs text-muted-foreground">مساحت کل</span>
              <strong className="text-base tabular-nums">
                {toFa(result.totalAreaM2)} مترمربع
              </strong>
            </div>
            <div className="apple-kpi-cell">
              <span className="text-xs text-muted-foreground">نوارلبه</span>
              <strong className="text-base tabular-nums">
                {toFa(result.totalEdgeMeters)} متر
              </strong>
            </div>
            <div className="apple-kpi-cell">
              <span className="text-xs text-muted-foreground">تخمین ورق</span>
              <strong className="text-base tabular-nums text-[#B8643B]">
                {toFa(result.estimatedSheets)} ورق
              </strong>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              className="pc-btn pc-btn-outline text-xs"
              onClick={() => setResult(null)}
            >
              ثبت لیست جدید
            </button>
            <Link href="/shop" className="pc-btn pc-btn-primary text-xs">
              بازگشت به فروشگاه
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-7">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-black text-[#0C333A] sm:text-2xl dark:text-white">
            ثبت سفارش برش ورق و درب کابینت سفارشی
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            مدل درب CNC یا کد ورق ام‌دی‌اف را انتخاب کرده و ابعاد هر ردیف را به میلی‌متر وارد کنید.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 print:hidden">
          <Link href="/shop/doors" className="pc-btn pc-btn-outline py-2 text-xs">
            <DoorOpen className="size-4" aria-hidden />
            مشاهده ۳۴ مدل درب
          </Link>
          <button
            type="button"
            onClick={() => window.print()}
            className="pc-btn pc-btn-turquoise py-2 text-xs"
          >
            <Printer className="size-4" aria-hidden />
            چاپ برگه ابعاد
          </button>
        </div>
      </div>

      {/* شاخص‌های محاسبه آنی */}
      <div className="apple-kpi mb-6">
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">تعداد کل قطعات</span>
          <span className="text-xl font-black tabular-nums text-[#0C333A]">
            {toFa(metrics.totalPieces)} عدد
          </span>
        </div>
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">مساحت خالص کل</span>
          <span className="text-xl font-black tabular-nums text-[#0C333A]">
            {toFa(metrics.totalAreaM2.toFixed(2))} مترمربع
          </span>
        </div>
        <div className="apple-kpi-cell">
          <span className="text-xs text-muted-foreground">متراژ نوارلبه PVC</span>
          <span className="text-xl font-black tabular-nums text-[#195A63]">
            {toFa(metrics.totalEdgeMeters.toFixed(1))} متر
          </span>
        </div>
        <div className="apple-kpi-cell bg-[#E3F2F3]/40">
          <span className="text-xs font-bold text-[#B8643B]">
            تخمین ورق استاندارد (۳۶۶×۱۸۳)
          </span>
          <span className="text-xl font-black tabular-nums text-[#B8643B]">
            {toFa(metrics.estimatedSheets)} ورق
          </span>
        </div>
      </div>

      {/* نوار انتخاب مدل درب */}
      <div className="kardo-card mb-5 p-4 print:hidden">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[#0C333A]">
            انتخاب سریع کد مدل درب CNC:
          </span>
          <Link
            href="/shop/doors"
            className="text-xs font-bold text-[#B8643B] hover:underline"
          >
            کاتالوگ کامل ←
          </Link>
        </div>
        <div className="scroll-thin flex gap-2 overflow-x-auto pb-1">
          {PLUS_CHOOB_DOORS.map((d) => {
            const active = d.code === selectedDoorCode;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => applyDoorToFirstRow(d.code)}
                className={`flex shrink-0 items-center gap-2.5 rounded-xl border p-2 text-right transition-colors ${
                  active
                    ? "border-[#0C333A] bg-[#0C333A] text-white"
                    : "border-border bg-background hover:border-[#0C333A]/40"
                }`}
              >
                <span className="pc-turquoise-stage flex h-11 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg p-0.5">
                  <img
                    src={d.imagePath}
                    alt={d.code}
                    className="relative z-10 h-full w-full object-contain"
                  />
                </span>
                <div className="pe-1">
                  <span
                    dir="ltr"
                    className={`block font-mono text-xs font-bold ${
                      active ? "text-[#EBAA84]" : "text-[#0C333A]"
                    }`}
                  >
                    {d.code}
                  </span>
                  <span
                    className={`block max-w-[120px] truncate text-[11px] ${
                      active ? "text-[#CBE2E3]" : "text-muted-foreground"
                    }`}
                  >
                    {d.titleFa}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* پریست‌های ابعاد رایج */}
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <span className="text-xs font-bold text-muted-foreground">ابعاد پرکاربرد:</span>
        {QUICK_PRESETS.map((pr) => (
          <button
            key={pr.label}
            type="button"
            onClick={() => addPreset(pr)}
            className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-[#0C333A] hover:border-[#0C333A]"
          >
            {pr.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.75fr_1fr]">
        <div className="space-y-4">
          <div className="kardo-card space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-extrabold text-[#0C333A] sm:text-base">
                لیست ابعاد قطعات (به میلی‌متر)
              </h2>
              <button
                type="button"
                onClick={addBlankRow}
                className="pc-btn pc-btn-primary py-1.5 text-xs print:hidden"
              >
                <Plus className="size-4" aria-hidden />
                افزودن ردیف
              </button>
            </div>

            <div className="space-y-3">
              {rows.map((row, index) => (
                <div
                  key={row.uid}
                  className="rounded-2xl border border-border bg-background/70 p-3.5"
                >
                  <div className="mb-2.5 flex items-center justify-between">
                    <span className="apple-pill" data-tone="turquoise">
                      ردیف {toFa(index + 1)}
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeRow(row.uid)}
                        aria-label={`حذف ردیف ${index + 1}`}
                        className="rounded-lg p-1 text-muted-foreground hover:text-destructive print:hidden"
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    )}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-bold">نوع خدمات</Label>
                      <Select
                        value={row.itemType}
                        onValueChange={(v) =>
                          updateRow(row.uid, {
                            itemType: v as CustomWoodInquiryLine["itemType"],
                          })
                        }
                      >
                        <SelectTrigger className="h-9 w-full rounded-xl bg-card text-xs">
                          <SelectValue>{ITEM_TYPE_LABELS[row.itemType]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(ITEM_TYPE_LABELS).map(([k, lbl]) => (
                            <SelectItem key={k} value={k}>
                              {lbl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-bold">کد طرح یا رنگ ورق</Label>
                      <Input
                        required
                        value={row.materialCode}
                        onChange={(e) =>
                          updateRow(row.uid, { materialCode: e.target.value })
                        }
                        placeholder="مثلاً: DC 2057 یا سفید ۱۲۱"
                        className="h-9 rounded-xl bg-card text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-bold">ضخامت ورق</Label>
                      <Select
                        value={row.thicknessMm}
                        onValueChange={(v) =>
                          updateRow(row.uid, {
                            thicknessMm: v as EditableCutRow["thicknessMm"],
                          })
                        }
                      >
                        <SelectTrigger className="h-9 w-full rounded-xl bg-card text-xs">
                          <SelectValue>
                            {THICKNESS_LABELS[row.thicknessMm]}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="16MM">ورق ۱۶ میل</SelectItem>
                          <SelectItem value="18MM">ورق ۱۸ میل</SelectItem>
                          <SelectItem value="25MM">ورق ۲۵ میل</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                    <div className="space-y-1">
                      <Label className="text-xs">طول / ارتفاع (mm)</Label>
                      <Input
                        inputMode="numeric"
                        required
                        value={toFa(row.lengthMm)}
                        onChange={(e) => {
                          const n =
                            parseInt(
                              faToEn(e.target.value).replace(/[^\d]/g, "") || "0",
                              10
                            ) || 0;
                          updateRow(row.uid, { lengthMm: Math.min(3660, n) });
                        }}
                        className="h-9 rounded-xl bg-card text-center text-sm font-bold tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">عرض (mm)</Label>
                      <Input
                        inputMode="numeric"
                        required
                        value={toFa(row.widthMm)}
                        onChange={(e) => {
                          const n =
                            parseInt(
                              faToEn(e.target.value).replace(/[^\d]/g, "") || "0",
                              10
                            ) || 0;
                          updateRow(row.uid, { widthMm: Math.min(2100, n) });
                        }}
                        className="h-9 rounded-xl bg-card text-center text-sm font-bold tabular-nums"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs">تعداد</Label>
                      <Input
                        inputMode="numeric"
                        required
                        value={toFa(row.quantity)}
                        onChange={(e) => {
                          const n =
                            parseInt(
                              faToEn(e.target.value).replace(/[^\d]/g, "") || "1",
                              10
                            ) || 1;
                          updateRow(row.uid, {
                            quantity: Math.max(1, Math.min(500, n)),
                          });
                        }}
                        className="h-9 rounded-xl bg-card text-center text-sm font-bold tabular-nums"
                      />
                    </div>

                    <div className="col-span-3 space-y-1 sm:col-span-2">
                      <Label className="text-xs">نوارلبه PVC</Label>
                      <Select
                        value={row.edgeBanding}
                        onValueChange={(v) =>
                          updateRow(row.uid, {
                            edgeBanding: v as CustomWoodInquiryLine["edgeBanding"],
                          })
                        }
                      >
                        <SelectTrigger className="h-9 w-full rounded-xl bg-card text-xs">
                          <SelectValue>{EDGE_LABELS[row.edgeBanding]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(EDGE_LABELS).map(([k, lbl]) => (
                            <SelectItem key={k} value={k}>
                              {lbl}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-2">
                      <Switch
                        id={`grain-${row.uid}`}
                        checked={row.grainDirection}
                        onCheckedChange={(v) =>
                          updateRow(row.uid, { grainDirection: v })
                        }
                      />
                      <label
                        htmlFor={`grain-${row.uid}`}
                        className="cursor-pointer select-none font-medium"
                      >
                        رعایت جهت راه‌چوب در طول
                      </label>
                    </span>
                    <span className="font-bold tabular-nums text-[#0C333A]">
                      {toFa(
                        (
                          (row.lengthMm * row.widthMm * row.quantity) /
                          1_000_000
                        ).toFixed(2)
                      )}{" "}
                      مترمربع
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* اطلاع‌رسانی واقعی زمان آماده‌سازی به جای استپر نمایشی فیک */}
          <div className="kardo-card flex flex-wrap items-center gap-3 p-4 text-xs text-muted-foreground print:hidden">
            <Clock className="size-4 shrink-0 text-[#B8643B]" aria-hidden />
            <span>
              <strong className="text-foreground">زمان تحویل کارگاه:</strong> برش ورق و
              نوارلبه ۲ تا ۳ روز کاری · درب ممبران ۵ تا ۷ روز کاری · درب رنگ پلی‌اورتان ۱۰ تا ۱۴ روز کاری.
            </span>
          </div>
        </div>

        {/* ستون چپ: خلاصه طرح و مشخصات تماس */}
        <div className="space-y-4 print:hidden">
          <div className="pc-summary-plaque p-5">
            <div className="flex items-center gap-3.5">
              <div className="pc-turquoise-stage flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-xl p-1.5">
                <img
                  src={activeDoor.imagePath}
                  alt={activeDoor.code}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <span className="text-xs text-[#CBE2E3]">مدل درب انتخابی</span>
                <h3 dir="ltr" className="text-right font-mono text-lg font-bold text-[#EBAA84]">
                  {activeDoor.code}
                </h3>
                <p className="truncate text-xs text-white">{activeDoor.titleFa}</p>
              </div>
            </div>

            <div className="my-3.5 h-px bg-white/15" />

            <div className="space-y-2 text-xs text-[#E3F2F3]">
              <div className="flex justify-between">
                <span>تعداد کل قطعات:</span>
                <strong className="tabular-nums text-white">
                  {toFa(metrics.totalPieces)} عدد ({toFa(rows.length)} ردیف)
                </strong>
              </div>
              <div className="flex justify-between">
                <span>متراژ نوارلبه:</span>
                <strong className="tabular-nums text-white">
                  {toFa(metrics.totalEdgeMeters.toFixed(1))} متر
                </strong>
              </div>
              <div className="flex justify-between border-t border-white/15 pt-2 text-sm">
                <span className="font-bold">مساحت کل سفارش:</span>
                <strong className="font-black tabular-nums text-[#EBAA84]">
                  {toFa(metrics.totalAreaM2.toFixed(2))} مترمربع
                </strong>
              </div>
            </div>

            <button
              type="button"
              onClick={copyForWhatsApp}
              className="pc-btn pc-btn-whatsapp mt-4 w-full py-2 text-xs"
            >
              <MessageCircle className="size-4" aria-hidden />
              کپی لیست ابعاد برای واتساپ
            </button>
          </div>

          <div className="kardo-card space-y-3.5 p-5">
            <h2 className="text-sm font-extrabold text-[#0C333A] sm:text-base">
              مشخصات سفارش‌دهنده
            </h2>

            <div className="space-y-1">
              <Label htmlFor="cw-name" className="text-xs font-bold">
                نام و نام خانوادگی / کارگاه
              </Label>
              <Input
                id="cw-name"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="نام و نام خانوادگی یا نام کارگاه"
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cw-phone" className="text-xs font-bold">
                شماره موبایل
              </Label>
              <Input
                id="cw-phone"
                dir="ltr"
                inputMode="tel"
                required
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="09..."
                className="rounded-xl text-right"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cw-city" className="text-xs font-bold">
                شهر / منطقه تحویل (اختیاری)
              </Label>
              <Input
                id="cw-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="شهر مقصد"
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cw-note" className="text-xs font-bold">
                توضیحات فنی (گازور لولا، کد رنگ و…)
              </Label>
              <Textarea
                id="cw-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="توضیح تکمیلی…"
                className="rounded-xl text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={
                busy ||
                !customerName.trim() ||
                faToEn(customerPhone).trim().length < 10
              }
              className="pc-btn pc-btn-copper w-full py-2.5"
            >
              {busy ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                  در حال ثبت…
                </>
              ) : (
                "ثبت سفارش و دریافت کد پیگیری"
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
