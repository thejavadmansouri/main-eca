"use client";

// تعریف دستگاه جدید — شناسنامه + اتصال به ایستگاه + نصب تیغ‌های موجود
import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CheckCircle, Loader2 } from "lucide-react";

import { createMachine, getWorkshopTools } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { PageHeader } from "@/components/page-header";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

import { getStationMeta, WORKSHOP_STATION_REGISTRY } from "@/lib/workshop-stations";

const DEFAULT_STATION_METERS_PER_HOUR: Record<string, number> = {
  SAW: 120,
  EDGE: 180,
  CNC: 60,
  DRILL: 90,
  MITER: 80,
  SANDING: 50,
  GLUE: 60,
  VENEER_PRESS: 40,
  VACUUM: 40,
  TRIM: 100,
  PAINT: 30,
  GLASS: 40,
  ASSM: 40,
  QC_PACK: 60,
  LOAD: 60,
  INST: 60,
};

export default function MachineNewPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [f, setF] = React.useState({
    code: "",
    name: "",
    stationCode: "SAW",
    brand: "",
    serialNumber: "",
    location: "",
    supplier: "",
    purchasePrice: 0,
    purchaseDate: "",
    usageUnit: "HOURS" as "HOURS" | "METERS",
    metersPerHour: "",
    currentUsage: 0,
    hasOwnWorkstation: true,
    notes: "",
  });
  const [selectedToolIds, setSelectedToolIds] = React.useState<string[]>([]);

  const { data: tools = [] } = useQuery({
    queryKey: ["workshop-tools"],
    queryFn: () => getWorkshopTools(),
  });

  const defaultRateForStation =
    DEFAULT_STATION_METERS_PER_HOUR[f.stationCode] ?? 60;

  const createMutation = useMutation({
    mutationFn: () =>
      createMachine({
        code: f.code,
        name: f.name,
        stationCode: f.stationCode,
        brand: f.brand || undefined,
        serialNumber: f.serialNumber || undefined,
        location: f.location || undefined,
        supplier: f.supplier || undefined,
        purchasePrice: f.purchasePrice || undefined,
        purchaseDate: f.purchaseDate || undefined,
        usageUnit: f.usageUnit,
        metersPerHour: f.metersPerHour ? Number(f.metersPerHour) : undefined,
        currentUsage: f.currentUsage || undefined,
        hasOwnWorkstation: f.hasOwnWorkstation,
        notes: f.notes || undefined,
        toolIds: selectedToolIds.length ? selectedToolIds : undefined,
      }),
    onSuccess: (machine) => {
      queryClient.invalidateQueries({ queryKey: ["machines"] });
      queryClient.invalidateQueries({ queryKey: ["workshop-tools"] });
      toast({ title: "دستگاه ثبت شد", description: "پروندهٔ دستگاه افتتاح شد — سرویس‌های دوره‌ای را تعریف کنید." });
      router.push(`/admin/machines/${machine.id}`);
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err?.message ?? "خطای غیرمنتظره", variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4 max-w-4xl">
      <PageHeader
        title="تعریف دستگاه جدید کارگاه"
        description="ثبت مشخصات فنی، ایستگاه مستقر، ساعت کارکرد و تاریخ خرید ماشین‌آلات"
        backHref="/admin/machines"
        backLabel="بازگشت به لیست دستگاه‌ها"
      />

      <Card className="p-5 border-border">
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-bold">کد دستگاه *</label>
              <Input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="MCH-01" className="mt-1 h-9 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-bold">نام دستگاه *</label>
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="پانل‌بر کاتینگ پایون ۱" className="mt-1 h-9" />
            </div>
            <div>
              <label className="text-[11px] font-bold">ایستگاه مستقر</label>
              <Select value={f.stationCode} onValueChange={(v) => setF({ ...f, stationCode: v })}>
                <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {WORKSHOP_STATION_REGISTRY.map((s) => (
                    <SelectItem key={s.code} value={s.code}>{s.nameFa}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] font-bold">واحد کنتور کارکرد</label>
              <Select value={f.usageUnit} onValueChange={(v) => setF({ ...f, usageUnit: v as "HOURS" | "METERS" })}>
                <SelectTrigger className="w-full mt-1 h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="HOURS">ساعت کارکرد</SelectItem>
                  <SelectItem value="METERS">متر</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">برند</label>
              <Input value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className="mt-1 h-9" placeholder="پایون، Holzma…" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">شمارهٔ سریال</label>
              <Input value={f.serialNumber} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} className="mt-1 h-9 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">مکان فیزیکی</label>
              <Input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} className="mt-1 h-9" placeholder="کارگاه ۱" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">تأمین‌کننده</label>
              <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} className="mt-1 h-9" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">قیمت خرید (ریال)</label>
              <Input type="number" min={0} value={f.purchasePrice} onChange={(e) => setF({ ...f, purchasePrice: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">تاریخ خرید</label>
              <div className="mt-1">
                <JalaliDateInput value={f.purchaseDate} onChange={(iso) => setF({ ...f, purchaseDate: iso })} />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">کارکرد فعلی</label>
              <Input type="number" min={0} step="any" value={f.currentUsage} onChange={(e) => setF({ ...f, currentUsage: Number(e.target.value) })} className="mt-1 h-9 font-mono" />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground">نرخ کارکرد (متر بر ساعت)</label>
              <Input
                type="number"
                min={0.1}
                step="any"
                value={f.metersPerHour}
                onChange={(e) => setF({ ...f, metersPerHour: e.target.value })}
                placeholder={`پیش‌فرض ${getStationMeta(f.stationCode).shortFa}: ${defaultRateForStation}`}
                className="mt-1 h-9 font-mono"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                برای تبدیل خودکار متراژ ورودی ایستگاه به ساعت کاری (در صورت خالی بودن از نرخ پیش‌فرض ایستگاه استفاده می‌شود).
              </p>
            </div>
            <div className="sm:col-span-2 rounded-lg border border-blue-500/25 bg-blue-500/5 px-3 py-2 text-[11px] text-blue-800 dark:text-blue-300">
              با اتصال دستگاه به ایستگاه، متراژ و ساعت کاری قطعات عبوری از آن ایستگاه به‌صورت خودکار روی کنتور این دستگاه و تیغ‌ها/ابزارهای نصب‌شده ثبت می‌شود.
            </div>
            <div className="sm:col-span-2">
              <label className="text-[11px] font-semibold text-muted-foreground">یادداشت</label>
              <Input value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="mt-1 h-9" />
            </div>
            <label className="sm:col-span-2 flex items-center justify-between gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 cursor-pointer">
              <div>
                <div className="text-xs font-bold text-foreground">ایستگاه کاری مستقل برای زمان‌بندی تولید بساز</div>
                <div className="text-[11px] text-muted-foreground">
                  به این دستگاه یک ایستگاه کاری مجزا اختصاص داده می‌شود تا ظرفیت و صف تولید آن مستقل از سایر دستگاه‌ها زمان‌بندی شود.
                </div>
              </div>
              <Switch
                checked={f.hasOwnWorkstation}
                onCheckedChange={(checked) => setF({ ...f, hasOwnWorkstation: checked })}
              />
            </label>
          </div>

          {/* نصب تیغ‌های موجود */}
          {tools.length > 0 ? (
            <div>
              <label className="text-[11px] font-bold">تیغ‌ها و ابزارهای روی این دستگاه (اختیاری)</label>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {tools.map((t) => {
                  const selected = selectedToolIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        setSelectedToolIds((prev) =>
                          selected ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                        )
                      }
                      className={`rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                        selected
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-card text-muted-foreground hover:border-primary/40"
                      }`}
                    >
                      {selected ? <CheckCircle className="inline size-3 ml-1" /> : null}
                      {t.code} — {t.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-end gap-2 mt-5 pt-4 border-t border-border">
          <Button variant="outline" size="sm" className="text-xs font-bold" asChild>
            <Link href="/admin/machines">انصراف</Link>
          </Button>
          <Button
            size="sm"
            disabled={createMutation.isPending || !f.code || !f.name}
            onClick={() => createMutation.mutate()}
            className="gap-1.5 text-xs font-bold"
          >
            {createMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : null}
            ثبت و افتتاح پرونده
          </Button>
        </div>
      </Card>
    </div>
  );
}
