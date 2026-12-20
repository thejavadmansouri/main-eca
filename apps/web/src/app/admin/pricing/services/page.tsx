"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Wrench, Pencil, Plus } from "lucide-react";
import { getWorkshopServiceRates, saveWorkshopServiceRate } from "@/lib/api";
import { money } from "@/lib/format";
import { unitLabel } from "@/lib/currency";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { MoneyInput } from "@/components/money-input";
import { PageHeader } from "@/components/page-header";

const SERVICE_UNITS = [
  "متر مربع",
  "متر طول",
  "پروژه",
  "ساعت",
  "عدد",
  "ورق",
  "یونیت",
] as const;

export default function ServiceRatePage() {
  const cache = useQueryClient();
  const rates = useQuery({
    queryKey: ["workshop-service-rates"],
    queryFn: getWorkshopServiceRates,
  });
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<string>("متر مربع");
  const [amount, setAmount] = useState<number | null>(null);

  const save = useMutation({
    mutationFn: saveWorkshopServiceRate,
    onSuccess: () => {
      cache.invalidateQueries({ queryKey: ["workshop-service-rates"] });
      setName("");
      setUnit("متر مربع");
      setAmount(null);
      toast.success("نرخ خدمت با موفقیت ثبت شد");
    },
    onError: () => toast.error("ثبت نرخ موفق نبود"),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="نرخ‌نامه خدمات کارگاه"
        description="تعریف بهای واحد خدمات برش، CNC، فارسی‌کاری، نوار پی‌وی‌سی و مونتاژ"
        icon={Wrench}
      />

      {/* فرم ثبت یا ویرایش نرخ خدمت */}
      <Card className="border bg-card shadow-xs">
        <CardHeader className="border-b bg-muted/20 pb-3">
          <CardTitle className="text-sm font-bold flex items-center gap-2">
            <Plus className="size-4 text-primary" />
            تعریف و ویرایش تعرفه خدمت
          </CardTitle>
          <CardDescription className="text-xs">
            برای هر خدمت، عنوان، واحد محاسبه و نرخ یک واحد (به {unitLabel()}) را تعیین کنید.
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <form
            className="grid gap-4 sm:grid-cols-4 items-end"
            onSubmit={(e) => {
              e.preventDefault();
              if (amount !== null && name.trim() && unit.trim()) {
                save.mutate({ name: name.trim(), unit: unit.trim(), amount });
              }
            }}
          >
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">نام خدمت کارگاه</label>
              <Input
                required
                maxLength={120}
                placeholder="مثال: فارسی‌کاری لبه، CNC شیار..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">واحد محاسبه</label>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-xs text-foreground focus-visible:outline-2 focus-visible:outline-ring"
              >
                {SERVICE_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/80">
                نرخ واحد ({unitLabel()})
              </label>
              <MoneyInput value={amount ?? 0} onChange={setAmount} />
            </div>

            <Button
              className="h-9 text-xs font-bold"
              disabled={save.isPending || amount === null || !name.trim() || !unit.trim()}
            >
              {save.isPending ? "در حال ثبت…" : "ثبت در نرخ‌نامه"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* جدول نرخ‌های مصوب کارگاه */}
      <Card className="overflow-hidden border bg-card shadow-xs">
        <CardHeader className="border-b bg-muted/20 pb-3">
          <CardTitle className="text-sm font-bold">تعرفه‌های فعال خدمات کارگاه</CardTitle>
          <CardDescription className="text-xs">
            این نرخ‌ها به عنوان نرخ مبنا در محاسبه فاکتورها و بهای تمام‌شده قطعات به کار می‌روند.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {rates.isError ? (
            <div className="p-8 text-center">
              <p className="text-xs text-destructive mb-2">دریافت تعرفه‌ها ناموفق بود.</p>
              <Button size="sm" variant="outline" onClick={() => rates.refetch()}>
                تلاش دوباره
              </Button>
            </div>
          ) : rates.isPending ? (
            <p className="p-8 text-center text-xs text-muted-foreground">در حال بارگذاری نرخ‌ها…</p>
          ) : !rates.data?.length ? (
            <p className="p-8 text-center text-xs text-muted-foreground">
              هنوز خدمتی در نرخ‌نامه ثبت نشده است. از فرم بالا اولین خدمت را اضافه کنید.
            </p>
          ) : (
            <Table className="text-xs">
              <TableHeader className="bg-muted/40">
                <TableRow>
                  <TableHead className="font-bold">عنوان خدمت</TableHead>
                  <TableHead className="w-32 font-bold">واحد محاسبه</TableHead>
                  <TableHead className="w-48 font-bold font-mono text-end">
                    نرخ مصوب ({unitLabel()})
                  </TableHead>
                  <TableHead className="w-28 text-center">عملیات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rates.data.map((r) => (
                  <TableRow key={r.id} className="hover:bg-muted/20">
                    <TableCell className="font-semibold text-foreground">{r.name}</TableCell>
                    <TableCell className="text-muted-foreground">{r.unit}</TableCell>
                    <TableCell className="text-end font-bold font-mono text-foreground">
                      {money(r.amount)}
                    </TableCell>
                    <TableCell className="text-center">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 text-xs text-primary hover:text-primary hover:bg-primary/10"
                        onClick={() => {
                          setName(r.name);
                          setUnit(r.unit);
                          setAmount(r.amount);
                        }}
                      >
                        <Pencil className="size-3" />
                        ویرایش
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
