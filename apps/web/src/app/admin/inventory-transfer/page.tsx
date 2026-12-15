"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  ArrowRightLeft,
  AlertCircle,
  History,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";

import { getInventoryLogs, getLocations, getWarehouses, transferStock } from "@/lib/api";
import type { InventoryLogRow, InventoryTransferDto } from "@/lib/types";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { useToast } from "@/hooks/use-toast";
import {
  formatDateTime,
  formatNumber,
  toFa,
} from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import {
  LoadingState,
  EmptyState,
  ErrorState,
} from "@/components/states";
import { ProductSearchSelect } from "@/components/product-search-select";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const ALLOWED: Array<"ADMIN" | "MANAGER" | "STAFF"> = [
  "ADMIN",
  "MANAGER",
  "STAFF",
];

function formatTransferNote(note?: string | null): {
  direction: "OUT" | "IN" | "UNKNOWN";
  detail: string;
} {
  if (!note) return { direction: "UNKNOWN", detail: "—" };
  if (note.startsWith("TRANSFER OUT -> ")) {
    return {
      direction: "OUT",
      detail: `به: ${note.replace("TRANSFER OUT -> ", "")}`,
    };
  }
  if (note.startsWith("TRANSFER IN <- ")) {
    return {
      direction: "IN",
      detail: `از: ${note.replace("TRANSFER IN <- ", "")}`,
    };
  }
  return { direction: "UNKNOWN", detail: note };
}

/** داخلِ صفحه‌ی «موجودی» سرتیترِ خودش را نشان نمی‌دهد. */
export function InventoryTransferPanel({ embedded }: { embedded?: boolean } = {}) {
  const hasRole = useAuthStore((s) => s.hasRole);
  const canManage = hasRole(...ALLOWED);
  const canSeeLogs = hasRole("ADMIN", "MANAGER");

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader
          compact={embedded}
          title="انتقال بین قفسه‌ها و انبارها"
          description="جابجایی موجودی بین موقعیت‌ها"
          icon={ArrowLeftRight}
        />
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>دسترسی غیرمجاز</AlertTitle>
          <AlertDescription>
            انتقال موجودی فقط برای مدیر کل، مدیر و کاربر انبار مجاز است.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        compact={embedded}
        title="انتقال بین قفسه‌ها و انبارها"
        description="جابجایی اتمیک موجودی از یک موقعیت مبدأ به موقعیت مقصد همراه با ثبت تاریخچه حرکات"
        icon={ArrowLeftRight}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        <div className={canSeeLogs ? "lg:col-span-2" : "lg:col-span-5 max-w-2xl"}>
          <TransferForm />
        </div>
        {canSeeLogs ? (
          <div className="lg:col-span-3">
            <RecentTransfers />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// ----- فرم انتقال -----
function TransferForm() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [productId, setProductId] = React.useState<string>("");
  const [productLabel, setProductLabel] = React.useState<string>("");
  const [fromLocationId, setFromLocationId] = React.useState<string>("");
  const [toLocationId, setToLocationId] = React.useState<string>("");
  const [quantity, setQuantity] = React.useState<string>("");
  const [note, setNote] = React.useState<string>("");
  const [formError, setFormError] = React.useState<string | null>(null);

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: () => getWarehouses(),
  });

  // بارگذاری موقعیت‌ها — طبق بخش ۶.۶ — GET /locations
  const locationsQ = useQuery({
    queryKey: ["locations", "all"],
    queryFn: () => getLocations(),
  });

  const warehouseNameById = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const w of warehousesQ.data ?? []) map.set(w.id, w.name);
    return map;
  }, [warehousesQ.data]);

  const resetForm = () => {
    setProductId("");
    setProductLabel("");
    setFromLocationId("");
    setToLocationId("");
    setQuantity("");
    setNote("");
    setFormError(null);
  };

  // طبق بخش ۶.۷ — POST /inventory-transfer
  const transferMut = useMutation({
    mutationFn: (dto: InventoryTransferDto) => transferStock(dto),
    onSuccess: () => {
      toast({
        title: "انتقال ثبت شد",
        description: `${formatNumber(Number(quantity))} عدد با موفقیت منتقل شد.`,
      });
      queryClient.invalidateQueries({
        queryKey: ["inventory"],
      });
      resetForm();
    },
    onError: (e: unknown) => {
      const msg =
        e instanceof ApiException
          ? e.message
          : "انتقال ناموفق بود. دوباره تلاش کنید.";
      toast({
        title: "خطا",
        description: msg,
        variant: "destructive",
      });
    },
  });

  const handleSubmit = () => {
    if (!productId) {
      setFormError("محصول را انتخاب کنید.");
      return;
    }
    if (!fromLocationId) {
      setFormError("موقعیت مبدأ را انتخاب کنید.");
      return;
    }
    if (!toLocationId) {
      setFormError("موقعیت مقصد را انتخاب کنید.");
      return;
    }
    if (fromLocationId === toLocationId) {
      setFormError("موقعیت مبدأ و مقصد نمی‌توانند یکسان باشند.");
      return;
    }
    const qty = Number(quantity);
    if (!Number.isInteger(qty) || qty <= 0) {
      setFormError("تعداد باید عدد صحیح بزرگتر از صفر باشد.");
      return;
    }
    setFormError(null);
    transferMut.mutate({
      productId,
      fromLocationId,
      toLocationId,
      quantity: qty,
      ...(note.trim() ? { note: note.trim() } : {}),
    } as InventoryTransferDto);
  };

  const locationOptions = locationsQ.data ?? [];
  const formatLocOption = (l: (typeof locationOptions)[number]) => {
    const wh = l.warehouseId ? warehouseNameById.get(l.warehouseId) : undefined;
    return `${wh ? `${wh} › ` : ""}${l.path || l.name}${l.code ? ` (${l.code})` : ""}`;
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowRightLeft className="h-4 w-4 text-primary" />
          فرم انتقال موجودی
        </CardTitle>
        <CardDescription>
          محصول، موقعیت مبدأ، موقعیت مقصد و تعداد انتقال را مشخص کنید.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-product">محصول</Label>
          <ProductSearchSelect
            value={productId}
            onChange={(p) => {
              setProductId(p?.id ?? "");
              setProductLabel(p?.name ?? "");
            }}
            placeholder="انتخاب محصول..."
          />
          {productId ? (
            <span className="text-xs text-muted-foreground">
              انتخاب‌شده: {productLabel || productId}
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-from">موقعیت مبدأ</Label>
          <Select
            value={fromLocationId}
            onValueChange={(v) => {
              setFromLocationId(v);
              if (v === toLocationId) {
                setFormError("موقعیت مبدأ و مقصد نمی‌توانند یکسان باشند.");
              } else {
                setFormError(null);
              }
            }}
            disabled={locationsQ.isLoading}
          >
            <SelectTrigger id="t-from" className="w-full">
              <SelectValue
                placeholder={
                  locationsQ.isLoading
                    ? "در حال بارگذاری..."
                    : "انتخاب مبدأ"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {locationOptions
                .filter((l) => l.id !== toLocationId)
                .map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {formatLocOption(l)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-to">موقعیت مقصد</Label>
          <Select
            value={toLocationId}
            onValueChange={(v) => {
              setToLocationId(v);
              if (v === fromLocationId) {
                setFormError("موقعیت مبدأ و مقصد نمی‌توانند یکسان باشند.");
              } else {
                setFormError(null);
              }
            }}
            disabled={locationsQ.isLoading}
          >
            <SelectTrigger id="t-to" className="w-full">
              <SelectValue
                placeholder={
                  locationsQ.isLoading
                    ? "در حال بارگذاری..."
                    : "انتخاب مقصد"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {locationOptions
                .filter((l) => l.id !== fromLocationId)
                .map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {formatLocOption(l)}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          {fromLocationId && toLocationId && fromLocationId !== toLocationId ? (
            <span className="text-xs text-emerald-600">
              از «{locationOptions.find((l) => l.id === fromLocationId)?.name ?? "—"}»
              {" "}به{" "}
              «{locationOptions.find((l) => l.id === toLocationId)?.name ?? "—"}»
            </span>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-qty">تعداد</Label>
          <Input
            id="t-qty"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="مثال: 5"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="t-note">شرح / علت انتقال (اختیاری)</Label>
          <Input
            id="t-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="مثال: ارسال به کارگاه برش، چیدمان قفسه جدید..."
            maxLength={200}
          />
        </div>

        {formError ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{formError}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={transferMut.isPending}
          >
            <ArrowLeftRight className="h-4 w-4" />
            {transferMut.isPending ? "در حال انتقال..." : "ثبت انتقال"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={resetForm}
            disabled={transferMut.isPending}
          >
            پاک کردن
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ----- تاریخچه غنی انتقال‌ها -----
function RecentTransfers() {
  const q = useQuery({
    queryKey: ["inventory", "logs", { action: "TRANSFER", limit: 25 }],
    queryFn: () =>
      getInventoryLogs({ action: "TRANSFER", limit: 25 }),
    refetchInterval: 30_000,
  });

  const items = q.data?.items ?? [];

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="h-4 w-4 text-primary" />
              تاریخچه جابه‌جایی و انتقال‌ها
            </CardTitle>
            <CardDescription className="mt-0.5">
              نمایش {toFa(items.length)} حرکت انتقال اخیر با جزئیات مبدأ، مقصد، انبار و کاربر ثبت‌کننده
            </CardDescription>
          </div>
          <Badge variant="outline" className="text-xs">
            {toFa(q.data?.total ?? items.length)} رکورد کل
          </Badge>
        </div>
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <LoadingState label="در حال بارگذاری..." />
        ) : q.isError ? (
          <ErrorState
            message="بارگذاری انتقال‌های اخیر ناموفق بود."
            onRetry={() => q.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="انتقالی ثبت نشده"
            description="هنوز هیچ انتقالی انجام نشده است."
            icon={ArrowLeftRight}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>محصول</TableHead>
                  <TableHead>نوع حرکت</TableHead>
                  <TableHead>موقعیت و انبار</TableHead>
                  <TableHead>مسیر / شرح</TableHead>
                  <TableHead className="text-end">تعداد</TableHead>
                  <TableHead>کاربر</TableHead>
                  <TableHead>تاریخ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((log: InventoryLogRow & {
                  location?: {
                    id: string;
                    name: string;
                    code?: string | null;
                    warehouse?: { id: string; name: string } | null;
                  } | null;
                }) => {
                  const parsed = formatTransferNote(log.note);
                  return (
                    <TableRow key={log.id}>
                      <TableCell className="font-medium">
                        <div className="flex flex-col">
                          <span className="truncate">
                            {log.product?.name ?? "محصول حذف‌شده"}
                          </span>
                          {log.product?.sku ? (
                            <span className="font-mono text-xs text-muted-foreground">
                              {log.product.sku}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell>
                        {parsed.direction === "OUT" ? (
                          <Badge
                            variant="secondary"
                            className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
                          >
                            <ArrowUpRight className="h-3 w-3" />
                            خروج انتقال
                          </Badge>
                        ) : parsed.direction === "IN" ? (
                          <Badge
                            variant="secondary"
                            className="gap-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                          >
                            <ArrowDownLeft className="h-3 w-3" />
                            ورود انتقال
                          </Badge>
                        ) : (
                          <Badge variant="secondary">انتقال</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col text-xs">
                          <span className="font-medium text-foreground">
                            {log.location?.name ?? "—"}
                            {log.location?.code ? ` (${log.location.code})` : ""}
                          </span>
                          {log.location?.warehouse?.name ? (
                            <span className="text-[11px] text-muted-foreground">
                              {log.location.warehouse.name}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[220px] truncate text-xs text-muted-foreground" title={parsed.detail}>
                        {parsed.detail}
                      </TableCell>
                      <TableCell className="text-end font-bold tabular-nums">
                        {formatNumber(log.quantity)}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {log.user?.fullName || log.user?.username || "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {formatDateTime(log.createdAt)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

/** مسیرِ مستقل — پیوندهای قدیمی نباید بشکنند. */
export default function InventoryTransferPage() {
  return <InventoryTransferPanel />;
}
