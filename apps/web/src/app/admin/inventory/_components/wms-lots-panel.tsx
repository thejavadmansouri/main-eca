"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  CalendarClock,
  ExternalLink,
  Info,
  Lock,
  Package,
  Plus,
  RefreshCw,
} from "lucide-react";

import {
  createLot,
  getExpiringLots,
  getLocations,
  getWarehouses,
} from "@/lib/api";
import type { CreateLotDto, InventoryLotRow } from "@/lib/types";
import { ApiException } from "@/lib/api-error-messages";
import { useToast } from "@/hooks/use-toast";
import { faDate, money, toFa } from "@/lib/format";
import { ProductPicker } from "@/components/product-picker";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { LoadingState, ErrorState, EmptyState } from "@/components/states";
import {
  KardoCodeChip,
  KardoKpiStrip,
  KardoPanel,
  KardoStatusPill,
} from "@/components/kardo-ds";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Alert, AlertDescription } from "@/components/ui/alert";

function daysUntilExpiry(iso?: string | null): number | null {
  if (!iso) return null;
  const target = new Date(iso).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - Date.now()) / 86_400_000);
}

function lotUrgency(days: number | null) {
  if (days === null) return { tone: "neutral" as const, label: "بدون تاریخ" };
  if (days < 0) return { tone: "danger" as const, label: `منقضی (${toFa(Math.abs(days))} روز پیش)` };
  if (days <= 7) return { tone: "danger" as const, label: `بحرانی (${toFa(days)} روز)` };
  if (days <= 30) return { tone: "warning" as const, label: `نزدیک انقضا (${toFa(days)} روز)` };
  return { tone: "success" as const, label: `${toFa(days)} روز مانده` };
}

export function WmsLotsPanel({ canManage = true }: { canManage?: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [daysHorizon, setDaysHorizon] = React.useState<number>(365);
  const [includeAllLots, setIncludeAllLots] = React.useState<boolean>(false);
  const [search, setSearch] = React.useState("");

  // دیالوگ ثبت بچ جدید
  const [createOpen, setCreateOpen] = React.useState(false);
  const [productId, setProductId] = React.useState<string | null>(null);
  const [lotNumber, setLotNumber] = React.useState("");
  const [expiryDate, setExpiryDate] = React.useState("");
  const [quantity, setQuantity] = React.useState("");
  const [unitPrice, setUnitPrice] = React.useState("");
  const [warehouseId, setWarehouseId] = React.useState<string>("NONE");
  const [locationId, setLocationId] = React.useState<string>("NONE");
  const [note, setNote] = React.useState("");
  const [formError, setFormError] = React.useState<{ text: string; isReadOnly?: boolean } | null>(null);

  const lotsQ = useQuery({
    queryKey: ["inventory-lots", "expiring", daysHorizon, includeAllLots],
    queryFn: () =>
      includeAllLots ? getExpiringLots(3650, true) : getExpiringLots(daysHorizon),
  });

  const warehousesQ = useQuery({
    queryKey: ["warehouses", "active"],
    queryFn: () => getWarehouses(),
    enabled: createOpen,
  });

  const locationsQ = useQuery({
    queryKey: ["locations", "all"],
    queryFn: () => getLocations(),
    enabled: createOpen,
  });

  const createMut = useMutation({
    mutationFn: (dto: CreateLotDto) => createLot(dto),
    onSuccess: (created) => {
      toast({
        title: "بچ ثبت شد",
        description: `بچ «${created.lotNumber}» با موفقیت ذخیره شد.`,
      });
      setCreateOpen(false);
      setProductId(null);
      setLotNumber("");
      setExpiryDate("");
      setQuantity("");
      setUnitPrice("");
      setWarehouseId("NONE");
      setLocationId("NONE");
      setNote("");
      setFormError(null);
      queryClient.invalidateQueries({ queryKey: ["inventory-lots"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      const isRo =
        e instanceof ApiException &&
        (e.code === "PREVIEW_READ_ONLY" || (e.status === 403 && e.message.includes("پیش‌نمایش")));
      const msg = e instanceof ApiException ? e.message : "ثبت بچ ناموفق بود.";
      setFormError({ text: msg, isReadOnly: isRo });
    },
  });

  const filteredLocations = React.useMemo(() => {
    const all = locationsQ.data ?? [];
    if (warehouseId === "NONE") return all;
    return all.filter((l) => l.warehouseId === warehouseId);
  }, [locationsQ.data, warehouseId]);

  const rows: InventoryLotRow[] = React.useMemo(() => {
    const list = lotsQ.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (r) =>
        r.lotNumber.toLowerCase().includes(q) ||
        (r.product?.name ?? "").toLowerCase().includes(q) ||
        (r.note ?? "").toLowerCase().includes(q),
    );
  }, [lotsQ.data, search]);

  const stats = React.useMemo(() => {
    const all = lotsQ.data ?? [];
    let expired = 0;
    let urgent30 = 0;
    let totalQty = 0;
    for (const lot of all) {
      totalQty += Number(lot.quantity ?? 0);
      const d = daysUntilExpiry(lot.expiryDate);
      if (d !== null && d < 0) expired += 1;
      else if (d !== null && d <= 30) urgent30 += 1;
    }
    return { total: all.length, expired, urgent30, totalQty };
  }, [lotsQ.data]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (createMut.isPending) return;
    if (!productId) {
      setFormError({ text: "لطفاً کالا را انتخاب کنید." });
      return;
    }
    if (!lotNumber.trim()) {
      setFormError({ text: "شماره بچ / لات الزامی است." });
      return;
    }
    setFormError(null);
    const dto: CreateLotDto = {
      productId,
      lotNumber: lotNumber.trim(),
      expiryDate: expiryDate ? new Date(`${expiryDate}T12:00:00`).toISOString() : undefined,
      quantity: quantity.trim() ? Number(quantity) : undefined,
      unitPrice: unitPrice.trim() ? Number(unitPrice) : undefined,
      warehouseId: warehouseId !== "NONE" ? warehouseId : undefined,
      locationId: locationId !== "NONE" ? locationId : undefined,
      note: note.trim() || undefined,
    };
    createMut.mutate(dto);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-[10px] border border-sky-500/30 bg-sky-500/8 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <Info className="size-4 shrink-0 text-sky-600 dark:text-sky-400" />
          <span>
            مدیریت بچ‌ها (Lot) و تاریخ انقضا — داده‌ها مستقیماً از مسیر{" "}
            <code className="font-mono text-[11px]">GET /inventory-lots/expiring</code>{" "}
            در سطح کل سازمان بارگذاری می‌شوند.
          </span>
        </div>
        {canManage && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setFormError(null);
              setCreateOpen(true);
            }}
            className="h-8 gap-1.5 text-xs font-semibold"
          >
            <Plus className="size-3.5" />
            ثبت بچ جدید
          </Button>
        )}
      </div>

      <KardoKpiStrip
        items={[
          {
            id: "lots-all",
            label: includeAllLots
              ? "کل بچ‌های ثبت‌شده (همه بازه‌ها و بدون انقضا)"
              : `بچ‌های دارای انقضا (تا ${toFa(daysHorizon)} روز)`,
            value: toFa(stats.total),
            unit: "بچ",
            hint: includeAllLots ? "شامل بچ‌های بدون تاریخ انقضا" : "بیشترین تا ۵۰ رکورد نزدیک‌تر",
            icon: CalendarClock,
            tone: "brand",
          },
          {
            id: "lots-expired",
            label: "بچ‌های منقضی‌شده",
            value: toFa(stats.expired),
            unit: "بچ",
            hint: "نیازمند بررسی فوری / قرنطینه",
            icon: AlertCircle,
            tone: stats.expired > 0 ? "danger" : "neutral",
          },
          {
            id: "lots-urgent",
            label: "انقضای نزدیک (≤ ۳۰ روز)",
            value: toFa(stats.urgent30),
            unit: "بچ",
            hint: "اولویت مصرف یا فروش",
            icon: CalendarClock,
            tone: stats.urgent30 > 0 ? "warning" : "neutral",
          },
          {
            id: "lots-qty",
            label: "مجموع تعداد ثبت‌شده",
            value: toFa(stats.totalQty),
            unit: "واحد",
            hint: "در بچ‌های فهرست فعلی",
            icon: Package,
            tone: "info",
          },
        ]}
      />

      <KardoPanel noPadding>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--kardo-surface-subtle,var(--muted))] px-3.5 py-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="فیلتر شماره بچ، نام کالا یا یادداشت..."
              className="h-8 max-w-xs text-xs"
            />
            <div className="inline-flex flex-wrap items-center rounded-[8px] border border-border bg-card p-0.5">
              {([7, 30, 90, 365] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setIncludeAllLots(false);
                    setDaysHorizon(d);
                  }}
                  className={`rounded-[6px] px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                    !includeAllLots && daysHorizon === d
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  تا {toFa(d)} روز
                </button>
              ))}
              <button
                type="button"
                onClick={() => setIncludeAllLots(true)}
                className={`rounded-[6px] px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer ${
                  includeAllLots
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                همه بچ‌ها (شامل بدون انقضا)
              </button>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => lotsQ.refetch()}
            disabled={lotsQ.isFetching}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`size-3.5 ${lotsQ.isFetching ? "animate-spin" : ""}`} />
            به‌روزرسانی
          </Button>
        </div>

        {lotsQ.isLoading ? (
          <div className="p-6">
            <LoadingState label="در حال بارگذاری بچ‌ها و تاریخ انقضا..." />
          </div>
        ) : lotsQ.isError ? (
          <div className="p-6">
            <ErrorState error={lotsQ.error} message="بارگذاری بچ‌ها ناموفق بود." onRetry={() => lotsQ.refetch()} />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="بچی در این بازه انقضا ثبت نشده است"
              description="می‌توانید بازه روز را افزایش دهید یا یک بچ/لات جدید برای کالاهای تاریخ‌دار ثبت کنید."
              icon={CalendarClock}
            />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>شماره بچ / لات</TableHead>
                <TableHead>کالا</TableHead>
                <TableHead className="text-center">تعداد</TableHead>
                <TableHead>تاریخ انقضا</TableHead>
                <TableHead className="text-center">وضعیت</TableHead>
                <TableHead className="text-end">قیمت واحد</TableHead>
                <TableHead>یادداشت</TableHead>
                <TableHead className="w-[110px] text-center">پرونده کالا</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((lot) => {
                const days = daysUntilExpiry(lot.expiryDate);
                const urg = lotUrgency(days);
                return (
                  <TableRow key={lot.id}>
                    <TableCell>
                      <KardoCodeChip value={lot.lotNumber} maxLen={18} />
                    </TableCell>
                    <TableCell className="text-[13px] font-semibold">
                      {lot.product?.name ?? "—"}
                    </TableCell>
                    <TableCell className="text-center tabular-nums font-semibold">
                      {toFa(lot.quantity)} {lot.product?.unit ?? ""}
                    </TableCell>
                    <TableCell className="text-xs tabular-nums">
                      {lot.expiryDate ? faDate(lot.expiryDate) : "—"}
                    </TableCell>
                    <TableCell className="text-center">
                      <KardoStatusPill tone={urg.tone} label={urg.label} />
                    </TableCell>
                    <TableCell className="text-end tabular-nums text-xs font-mono">
                      {lot.unitPrice != null ? money(lot.unitPrice) : "—"}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate text-xs text-muted-foreground">
                      {lot.note || "—"}
                    </TableCell>
                    <TableCell className="text-center">
                      <Button asChild size="sm" variant="ghost" className="h-7 gap-1 text-xs">
                        <Link href={`/admin/products/${encodeURIComponent(lot.productId)}`}>
                          <span>مشاهده</span>
                          <ExternalLink className="size-3" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </KardoPanel>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">ثبت بچ و تاریخ انقضای جدید</DialogTitle>
            <DialogDescription className="text-xs">
              اطلاعات دستهٔ ورودی (چسب، رزین، رنگ یا اقلام تاریخ‌دار) برای ردیابی انقضا در کاردو.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <div className="space-y-1.5">
              <Label>کالا *</Label>
              <ProductPicker
                value={productId}
                onChange={(id) => setProductId(id)}
                placeholder="جستجو و انتخاب کالا..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="lot-num">شماره بچ / لات *</Label>
                <Input
                  id="lot-num"
                  value={lotNumber}
                  onChange={(e) => setLotNumber(e.target.value)}
                  placeholder="مثال: LOT-1405-01"
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lot-exp">تاریخ انقضا (شمسی)</Label>
                <JalaliDateInput
                  id="lot-exp"
                  value={expiryDate}
                  onChange={(v) => setExpiryDate(v || "")}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="lot-qty">تعداد</Label>
                <Input
                  id="lot-qty"
                  type="number"
                  min={0}
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  dir="ltr"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="lot-price">قیمت واحد (ریال)</Label>
                <Input
                  id="lot-price"
                  type="number"
                  min={0}
                  step="any"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  dir="ltr"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>انبار (اختیاری)</Label>
                <Select
                  value={warehouseId}
                  onValueChange={(v) => {
                    setWarehouseId(v);
                    setLocationId("NONE");
                  }}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue placeholder="انتخاب انبار" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون انتخاب</SelectItem>
                    {(warehousesQ.data ?? []).map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>موقعیت قفسه (اختیاری)</Label>
                <Select value={locationId} onValueChange={setLocationId}>
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue placeholder="انتخاب قفسه" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">بدون انتخاب</SelectItem>
                    {filteredLocations.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.name}
                        {l.code ? ` (${l.code})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="lot-note">یادداشت</Label>
              <Textarea
                id="lot-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="شماره فاکتور خرید یا شرایط نگهداری..."
              />
            </div>

            {formError && (
              <Alert variant={formError.isReadOnly ? "default" : "destructive"}>
                {formError.isReadOnly ? <Lock className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
                <AlertDescription className="text-xs">
                  {formError.isReadOnly
                    ? `${formError.text} — حالت پیش‌نمایش فقط‌خواندنی است؛ ثبت واقعی در این حالت مسدود است.`
                    : formError.text}
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
                انصراف
              </Button>
              <Button type="submit" size="sm" disabled={createMut.isPending}>
                {createMut.isPending ? "در حال ثبت..." : "ثبت بچ"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
