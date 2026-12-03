"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Plus,
  Search,
  Filter,
  CheckCircle,
  Tag,
  Printer,
  Sparkles,
  ArrowRightLeft,
  Trash2,
  Maximize2,
  RefreshCw,
  ArrowRight,
} from "lucide-react";

import { getOffcuts, createOffcut, consumeOffcut, getComprehensiveProductionMatrix } from "@/lib/api";
import { money, toFa } from "@/lib/format";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { WoodOffcutRow } from "@/lib/types";

export function OffcutsTab() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [searchTerm, setSearchTerm] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string>("ALL");
  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [consumeTarget, setConsumeTarget] = React.useState<WoodOffcutRow | null>(null);
  const [selectedOrderId, setSelectedOrderId] = React.useState<string>("");
  const [printLabelTarget, setPrintLabelTarget] = React.useState<WoodOffcutRow | null>(null);

  // Form State
  const [materialType, setMaterialType] = React.useState("ام‌دی‌اف سفید صابونی ۱۶ میل");
  const [colorCode, setColorCode] = React.useState("سفید صابونی پاک‌چوب");
  const [lengthMm, setLengthMm] = React.useState(1200);
  const [widthMm, setWidthMm] = React.useState(600);
  const [thicknessMm, setThicknessMm] = React.useState(16);
  const [shelfLocation, setShelfLocation] = React.useState("قفسه P3 - ردیف ۲");
  const [notes, setNotes] = React.useState("");

  // Queries
  const { data: offcuts = [], isLoading, refetch } = useQuery({
    queryKey: ["wood-offcuts"],
    queryFn: () => getOffcuts(),
  });

  const { data: orders = [] } = useQuery({
    queryKey: ["wood-matrix-orders"],
    queryFn: () => getComprehensiveProductionMatrix(),
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: createOffcut,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-offcuts"] });
      toast({ title: "ثبت موفق", description: "قطعه پرتی مفید با بارکد اختصاصی ذخیره شد." });
      setIsAddOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast({ title: "خطا در ثبت", description: err.message, variant: "destructive" });
    },
  });

  const consumeMutation = useMutation({
    mutationFn: ({ id, orderId }: { id: string; orderId: string }) =>
      consumeOffcut(id, { consumedInOrderId: orderId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["wood-offcuts"] });
      queryClient.invalidateQueries({ queryKey: ["wood-matrix-orders"] });
      queryClient.invalidateQueries({ queryKey: ["production-matrix"] });
      queryClient.invalidateQueries({ queryKey: ["order-costing"] });
      toast({ title: "مصرف پرتی", description: "قطعه به سفارش تخصیص یافت و از هزینه متریال کسر شد." });
      setConsumeTarget(null);
      setSelectedOrderId("");
    },
    onError: (err: any) => {
      toast({ title: "خطا", description: err.message, variant: "destructive" });
    },
  });

  function resetForm() {
    setLengthMm(1200);
    setWidthMm(600);
    setNotes("");
  }

  const filteredOffcuts = React.useMemo(() => {
    return offcuts.filter((o) => {
      const matchSearch =
        o.materialType.toLowerCase().includes(searchTerm.toLowerCase()) ||
        o.barcode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (o.colorCode && o.colorCode.toLowerCase().includes(searchTerm.toLowerCase()));
      const matchStatus = statusFilter === "ALL" || o.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [offcuts, searchTerm, statusFilter]);

  const availableCount = offcuts.filter((o) => o.status === "AVAILABLE").length;
  const totalValue = offcuts
    .filter((o) => o.status === "AVAILABLE")
    .reduce((sum, o) => sum + (o.estimatedValue || 0), 0);
  const totalArea = offcuts
    .filter((o) => o.status === "AVAILABLE")
    .reduce((sum, o) => sum + (o.areaSqM || 0), 0);

  return (
    <div className="space-y-4">
      {/* هدر ماژول و کارت‌های شاخص */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="p-3.5 border-border bg-emerald-500/5 border-emerald-500/20">
          <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
            قطعات پرتی مفید آماده مصرف
          </div>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-400 mt-1">
            {toFa(availableCount)} <span className="text-xs font-normal">قطعه استاندارد</span>
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            مساحت آزاد: {toFa(totalArea.toFixed(2))} مترمربع
          </div>
        </Card>

        <Card className="p-3.5 border-border bg-amber-500/5 border-amber-500/20">
          <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
            ارزش ریالی سرمایه ذخیره‌شده
          </div>
          <div className="text-2xl font-black text-amber-700 dark:text-amber-400 mt-1">
            {money(totalValue)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-0.5">
            صرفه‌جویی مستقیم در شکستن ورق‌های نو
          </div>
        </Card>

        <Card className="p-3.5 border-border flex items-center justify-between">
          <div>
            <div className="text-xs font-bold">اقدام سریع کارگاهی</div>
            <div className="text-[11px] text-muted-foreground mt-0.5">
              ثبت قطعات تکه‌شده هنگام برشکاری
            </div>
          </div>
          <Button onClick={() => setIsAddOpen(true)} className="gap-1.5 text-xs h-8">
            <Plus className="size-3.5" />
            ثبت پرتی جدید
          </Button>
        </Card>
      </div>

      {/* نوار جستجو و فیلتر */}
      <Card className="p-3 border-border">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative flex-1">
              <Search className="size-3.5 absolute right-2.5 top-2.5 text-muted-foreground" />
              <Input
                placeholder="جستجو در بارکد پرتی، روکش، کد رنگ..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pr-8 h-8 text-xs"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-36 h-8 text-xs">
                <SelectValue placeholder="وضعیت" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">همه وضعیت‌ها</SelectItem>
                <SelectItem value="AVAILABLE">موجود در انبار</SelectItem>
                <SelectItem value="CONSUMED">مصرف شده</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button variant="outline" size="sm" onClick={() => refetch()} className="gap-1.5 text-xs h-8">
            <RefreshCw className="size-3" />
            تازه‌سازی
          </Button>
        </div>
      </Card>

      {/* گرید قطعات پرتی */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">در حال فراخوانی اطلاعات انبار پرتی...</div>
      ) : filteredOffcuts.length === 0 ? (
        <Card className="p-8 text-center text-xs text-muted-foreground border-dashed">
          هیچ قطعه پرتی ثبت نشده است. هنگام کاتینگ هر تکه بالای ۳۰×۶۰ سانت را ثبت کنید تا با بارکد زرد ذخیره شود.
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredOffcuts.map((o) => {
            const isAvail = o.status === "AVAILABLE";
            return (
              <Card
                key={o.id}
                className={`p-3.5 border transition-all ${
                  isAvail
                    ? "border-emerald-500/30 hover:border-emerald-500/60 bg-card"
                    : "border-border opacity-70 bg-muted/30"
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-2">
                  <div>
                    <span className="font-mono text-xs font-black text-amber-600 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {o.barcode}
                    </span>
                    <h4 className="text-xs font-bold text-foreground mt-1.5 line-clamp-1">{o.materialType}</h4>
                    {o.colorCode && <div className="text-[11px] text-muted-foreground">{o.colorCode}</div>}
                  </div>
                  <Badge variant={isAvail ? "default" : "secondary"} className="text-[10px]">
                    {isAvail ? "موجود" : "مصرف شده"}
                  </Badge>
                </div>

                <div className="grid grid-cols-2 gap-2 my-2.5 py-1.5 bg-muted/40 rounded-lg p-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground">ابعاد هندسی:</span>
                    <div className="font-bold text-foreground font-mono">
                      {o.lengthMm} × {o.widthMm} <span className="text-[10px] font-normal font-sans">میل</span>
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground">مساحت و ارزش:</span>
                    <div className="font-bold text-foreground font-mono">
                      {toFa(o.areaSqM.toFixed(2))} m² ({money(o.estimatedValue)})
                    </div>
                  </div>
                </div>

                <div className="text-[11px] text-muted-foreground flex items-center justify-between mb-3">
                  <span>محل قفسه:</span>
                  <span className="font-semibold text-foreground">{o.shelfLocation || "انبار پرتی"}</span>
                </div>

                {o.sourceOrder && (
                  <div className="text-[10px] bg-amber-500/10 text-amber-800 dark:text-amber-300 p-1.5 rounded mb-1.5 border border-amber-500/20">
                    تولیدشده از سفارش: <b>{o.sourceOrder.code}</b> ({o.sourceOrder.projectTitle || "پروژه"})
                  </div>
                )}

                {o.consumedOrder && (
                  <div className="text-[10px] bg-blue-500/10 text-blue-700 dark:text-blue-400 p-1.5 rounded mb-3 border border-blue-500/20">
                    مصرف‌شده در سفارش: <b>{o.consumedOrder.code}</b> ({o.consumedOrder.projectTitle || "پروژه"})
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-2 border-t border-border/60">
                  {isAvail && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1 text-[11px] h-7 gap-1 text-emerald-700 border-emerald-500/30 hover:bg-emerald-50"
                      onClick={() => setConsumeTarget(o)}
                    >
                      <ArrowRightLeft className="size-3" />
                      تخصیص به سفارش
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[11px] h-7 gap-1"
                    onClick={() => setPrintLabelTarget(o)}
                    title="چاپ لیبل زرد پرتی"
                  >
                    <Printer className="size-3" />
                    لیبل
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* مودال ثبت پرتی جدید */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="w-[92vw] max-w-2xl max-h-[90vh] overflow-y-auto p-0 flex flex-col border border-border shadow-2xl">
          <div className="sticky top-0 z-20 flex items-center justify-between border-b border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsAddOpen(false)}
                className="gap-2 font-bold text-xs hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
              <div className="h-6 w-px bg-border" />
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  ثبت پرتی مفید در انبار (Offcut Intake)
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  قطعات باقی‌مانده از کاتینگ را با مشخصات ابعاد و قفسه وارد کنید تا بارکد اختصاصی دریافت کند
                </DialogDescription>
              </div>
            </div>
            <Button
              size="sm"
              disabled={createMutation.isPending}
              onClick={() => {
                createMutation.mutate({
                  materialType,
                  colorCode,
                  lengthMm,
                  widthMm,
                  thicknessMm,
                  shelfLocation,
                  notes,
                });
              }}
              className="gap-1.5 font-bold shadow-xs text-xs"
            >
              <CheckCircle className="size-3.5" />
              {createMutation.isPending ? "در حال ثبت..." : "ثبت و صدور بارکد"}
            </Button>
          </div>

          <div className="p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[11px] font-bold text-foreground">نوع ورق / روکش *</label>
                <Input
                  value={materialType}
                  onChange={(e) => setMaterialType(e.target.value)}
                  placeholder="ام‌دی‌اف پاک‌چوب، هایگلاس AGT"
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-foreground">کد رنگ یا نام طرح</label>
                <Input
                  value={colorCode}
                  onChange={(e) => setColorCode(e.target.value)}
                  placeholder="گردویی کد ۲۱۰، سفید مات"
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">طول (mm) *</label>
                <Input
                  type="number"
                  value={lengthMm}
                  onChange={(e) => setLengthMm(Number(e.target.value))}
                  className="mt-1.5 h-9 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">عرض (mm) *</label>
                <Input
                  type="number"
                  value={widthMm}
                  onChange={(e) => setWidthMm(Number(e.target.value))}
                  className="mt-1.5 h-9 text-xs font-mono font-bold"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">ضخامت (mm)</label>
                <Input
                  type="number"
                  value={thicknessMm}
                  onChange={(e) => setThicknessMm(Number(e.target.value))}
                  className="mt-1.5 h-9 text-xs font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-muted-foreground">محل قفسه در انبار پرتی</label>
                <Input
                  value={shelfLocation}
                  onChange={(e) => setShelfLocation(e.target.value)}
                  placeholder="قفسه P2 - طبقه اول"
                  className="mt-1.5 h-9 text-xs"
                />
              </div>

              <div className="sm:col-span-2 p-3 bg-muted/40 rounded-xl text-xs flex items-center justify-between border border-border">
                <span className="text-muted-foreground font-semibold">مساحت برآوردی قطعه پرتی:</span>
                <strong className="font-mono text-sm text-primary">{toFa(((lengthMm * widthMm) / 1000000).toFixed(3))} m²</strong>
              </div>

              <div className="sm:col-span-2">
                <label className="text-[11px] font-semibold text-muted-foreground">یادداشت و توضیحات کارگاهی</label>
                <Input
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="لبه سالم است، جهت درب کشو یا قید یونیت عالیست"
                  className="mt-1.5 h-9 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="sticky bottom-0 z-20 flex items-center justify-between border-t border-border bg-card/95 px-6 py-4 backdrop-blur-md">
            <Button variant="outline" size="sm" onClick={() => setIsAddOpen(false)} className="gap-2 font-bold text-xs">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={createMutation.isPending}
              onClick={() => {
                createMutation.mutate({
                  materialType,
                  colorCode,
                  lengthMm,
                  widthMm,
                  thicknessMm,
                  shelfLocation,
                  notes,
                });
              }}
              className="gap-2 font-bold text-xs"
            >
              <CheckCircle className="size-3.5" />
              {createMutation.isPending ? "در حال ثبت..." : "ثبت و صدور بارکد"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* مودال تخصیص و مصرف در سفارش */}
      <Dialog open={!!consumeTarget} onOpenChange={(open) => !open && setConsumeTarget(null)}>
        <DialogContent className="w-[92vw] max-w-xl p-6 border border-border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <DialogTitle className="text-base font-bold">تخصیص پرتی به سفارش</DialogTitle>
                <DialogDescription className="text-xs mt-0.5">
                  این قطعه پرتی ({consumeTarget?.barcode}) را به کدام سفارش اختصاص می‌دهید؟ ارزش ریالی آن از هزینه متریال سفارش کسر خواهد شد.
                </DialogDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConsumeTarget(null)}
                className="gap-1.5 text-xs font-bold hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-3 text-xs">
            <div>
              <label className="text-[11px] font-bold text-foreground">انتخاب سفارش تولید مقصد *</label>
              <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
                <SelectTrigger className="w-full mt-1.5 h-9 text-xs">
                  <SelectValue placeholder="یک سفارش را انتخاب فرمایید..." />
                </SelectTrigger>
                <SelectContent>
                  {orders.map((ord) => (
                    <SelectItem key={ord.id} value={ord.id}>
                      {ord.code} — {ord.customerName || ord.projectTitle || "پروژه"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setConsumeTarget(null)} className="gap-2 text-xs font-bold">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button
              size="sm"
              disabled={!selectedOrderId || consumeMutation.isPending}
              onClick={() => {
                if (consumeTarget && selectedOrderId) {
                  consumeMutation.mutate({ id: consumeTarget.id, orderId: selectedOrderId });
                }
              }}
              className="gap-2 text-xs font-bold"
            >
              <CheckCircle className="size-3.5" />
              تایید مصرف و کسر هزینه
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* مودال پیش‌نمایش لیبل زرد پرتی */}
      <Dialog open={!!printLabelTarget} onOpenChange={(open) => !open && setPrintLabelTarget(null)}>
        <DialogContent className="w-[92vw] max-w-lg p-6 border border-border shadow-2xl">
          <DialogHeader>
            <div className="flex items-center justify-between border-b pb-3">
              <DialogTitle className="text-base font-bold">لیبل انبار پرتی مفید (Offcut Label)</DialogTitle>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPrintLabelTarget(null)}
                className="gap-1.5 text-xs font-bold hover:bg-muted"
              >
                <ArrowRight className="size-4" />
                بازگشت
              </Button>
            </div>
          </DialogHeader>

          {printLabelTarget && (
            <div className="p-4 border-2 border-dashed border-amber-500 rounded-xl bg-amber-500/10 flex flex-col gap-3 font-mono text-xs my-2">
              <div className="flex justify-between border-b border-amber-500/30 pb-2 font-sans font-bold text-amber-800 dark:text-amber-300">
                <span>کاردو — پرتی مفید چوب</span>
                <span>{toFa(new Date().toLocaleDateString("fa-IR"))}</span>
              </div>
              <div className="text-center py-2">
                <div className="text-xl font-black tracking-widest text-foreground font-mono">
                  {printLabelTarget.barcode}
                </div>
                <div className="text-xs text-muted-foreground font-sans mt-1">
                  {printLabelTarget.materialType}
                </div>
              </div>
              <div className="bg-background/80 p-2.5 rounded-lg border border-amber-500/20 flex justify-between font-sans">
                <span>ابعاد قطعه:</span>
                <strong className="font-mono text-sm">{printLabelTarget.lengthMm} × {printLabelTarget.widthMm} mm</strong>
              </div>
              <div className="bg-background/80 p-2.5 rounded-lg border border-amber-500/20 flex justify-between font-sans">
                <span>محل قفسه:</span>
                <strong className="text-sm">{printLabelTarget.shelfLocation || "انبار پرتی"}</strong>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setPrintLabelTarget(null)} className="gap-2 text-xs font-bold">
              <ArrowRight className="size-4" />
              بازگشت
            </Button>
            <Button size="sm" onClick={() => window.print()} className="gap-1.5 text-xs font-bold">
              <Printer className="size-3.5" />
              چاپ لیبل حرارتی
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
