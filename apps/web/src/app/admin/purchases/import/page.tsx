"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Send,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";

import {
  confirmPurchaseImport,
  downloadPurchaseImportTemplate,
  getSuppliers,
  getWarehouses,
  previewPurchaseImport,
} from "@/lib/api";
import { WorkerPicker } from "@/app/admin/pos/_components/worker-picker";
import { ApiException } from "@/lib/api-error-messages";
import { useAuthStore } from "@/lib/auth-store";
import { uuid } from "@/lib/uuid";
import type { Product, PurchaseImportRow, PurchasePriceWarning } from "@/lib/types";
import { PriceWarningDialog } from "../_components/price-warning-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { JalaliDateInput } from "@/components/jalali-date-input";
import { PageHeader } from "@/components/page-header";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toFa } from "@/lib/format";
import { ProductSearchSelect } from "@/components/product-search-select";
import { QuickAddProductDialog } from "@/app/admin/purchases/_components/quick-add-product-dialog";

const ALLOWED = ["ADMIN", "MANAGER"] as const;

function isValidImportNumbers(row: Pick<PurchaseImportRow, "quantity" | "unitPrice">): boolean {
  return (
    Number.isInteger(row.quantity) &&
    row.quantity > 0 &&
    Number.isInteger(row.unitPrice) &&
    row.unitPrice >= 0
  );
}

function normalizeImportRow(row: PurchaseImportRow): PurchaseImportRow {
  const valid = Boolean(row.product) && isValidImportNumbers(row);
  return {
    ...row,
    status: valid ? "READY" : "REVIEW",
  };
}

function aggregatePurchaseLines(
  rows: PurchaseImportRow[],
): Array<{ productId: string; quantity: number; unitPrice: number }> {
  const grouped = new Map<
    string,
    { productId: string; quantity: number; totalCost: number; unitPrice: number; samePrice: boolean }
  >();
  for (const r of rows) {
    if (!r.product) continue;
    const existing = grouped.get(r.product.id);
    if (!existing) {
      grouped.set(r.product.id, {
        productId: r.product.id,
        quantity: r.quantity,
        totalCost: r.quantity * r.unitPrice,
        unitPrice: r.unitPrice,
        samePrice: true,
      });
    } else {
      const nextQty = existing.quantity + r.quantity;
      const nextCost = existing.totalCost + r.quantity * r.unitPrice;
      const samePrice = existing.samePrice && existing.unitPrice === r.unitPrice;
      grouped.set(r.product.id, {
        productId: r.product.id,
        quantity: nextQty,
        totalCost: nextCost,
        unitPrice: samePrice ? existing.unitPrice : Math.round(nextCost / nextQty),
        samePrice,
      });
    }
  }
  return Array.from(grouped.values()).map(({ productId, quantity, unitPrice }) => ({
    productId,
    quantity,
    unitPrice,
  }));
}

export default function PurchaseImportPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const canUse = useAuthStore((s) => s.hasRole)(...ALLOWED);
  const [file, setFile] = React.useState<File | null>(null);
  const [rows, setRows] = React.useState<PurchaseImportRow[]>([]);
  const [warehouseId, setWarehouseId] = React.useState("");
  const [supplierId, setSupplierId] = React.useState("");
  const [supplierRef, setSupplierRef] = React.useState("");
  const [invoiceDate, setInvoiceDate] = React.useState("");
  const [putaway, setPutaway] = React.useState<
    null | { mode: "anyone" } | { mode: "workers"; ids: string[] }
  >(null);
  const [putawayPickerOpen, setPutawayPickerOpen] = React.useState(false);
  const [creatingRow, setCreatingRow] =
    React.useState<PurchaseImportRow | null>(null);
  const [activeRow, setActiveRow] = React.useState<number | null>(null);
  const [priceWarnings, setPriceWarnings] = React.useState<PurchasePriceWarning[] | null>(null);
  const idem = React.useRef<string | null>(null);
  const rowRefs = React.useRef<Record<number, HTMLTableRowElement | null>>({});

  const warehousesQ = useQuery({
    queryKey: ["warehouses"],
    queryFn: getWarehouses,
    enabled: canUse,
  });
  const suppliersQ = useQuery({
    queryKey: ["suppliers"],
    queryFn: getSuppliers,
    enabled: canUse,
  });

  const preview = useMutation({
    mutationFn: (selected: File) => previewPurchaseImport(selected),
    onSuccess: (result) => {
      const normalized = result.map(normalizeImportRow);
      setRows(normalized);
      toast.success(`${toFa(normalized.length)} ردیف بررسی شد`);
    },
    onError: (error) =>
      toast.error(
        error instanceof ApiException
          ? error.message
          : "خواندن فایل ناموفق بود",
      ),
  });
  const confirm = useMutation({
    mutationFn: (confirmPriceWarnings?: boolean) => {
      if (!idem.current) idem.current = uuid();
      const aggregatedLines = aggregatePurchaseLines(ready);
      return confirmPurchaseImport({
        idempotencyKey: idem.current,
        confirmPriceWarnings,
        warehouseId: warehouseId || warehousesQ.data?.[0]?.id || "",
        supplierId,
        supplierRef: supplierRef.trim() || undefined,
        invoiceDate: invoiceDate || undefined,
        sendPutaway: putaway ? true : undefined,
        assignedToIds:
          putaway?.mode === "workers" ? putaway.ids : undefined,
        lines: aggregatedLines,
      });
    },
    onSuccess: async (purchase) => {
      setPriceWarnings(null);
      idem.current = null;
      await qc.invalidateQueries({ queryKey: ["purchases"] });
      if (putaway) void qc.invalidateQueries({ queryKey: ["work-tasks"] });
      toast.success(
        putaway
          ? `فاکتور خرید ${toFa(purchase.number)} ثبت شد و برای چیدن به کارگر ارسال شد`
          : `فاکتور خرید ${toFa(purchase.number)} ثبت شد`,
      );
      router.push(`/admin/purchases/${purchase.id}`);
    },
    onError: (error) => {
      if (error instanceof ApiException && error.code === "PRICE_WARNINGS") {
        const list = (error.raw as { warnings?: PurchasePriceWarning[] }).warnings;
        if (list?.length) {
          setPriceWarnings(list);
          return;
        }
      }
      idem.current = null;
      toast.error(
        error instanceof ApiException ? error.message : "ثبت فاکتور ناموفق بود",
      );
    },
  });

  const tryConfirm = () => {
    if (confirm.isPending) return;
    if (!supplierId) {
      toast.error("تأمین‌کننده الزامی است");
      return;
    }
    if (ready.length === 0) {
      toast.error("هیچ ردیف آماده‌ای برای ثبت نیست");
      return;
    }
    confirm.mutate(undefined);
  };

  const ready = rows.filter(
    (r) => r.status === "READY" && r.product && isValidImportNumbers(r),
  );
  const review = rows.length - ready.length;

  const duplicateProductIds = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of rows) {
      if (r.product?.id) {
        counts.set(r.product.id, (counts.get(r.product.id) ?? 0) + 1);
      }
    }
    const dups = new Set<string>();
    for (const [pid, cnt] of counts.entries()) {
      if (cnt > 1) dups.add(pid);
    }
    return dups;
  }, [rows]);

  const mergeDuplicateRows = () => {
    setRows((current) => {
      const merged: PurchaseImportRow[] = [];
      const byProductId = new Map<string, number>();
      for (const row of current) {
        const pid = row.product?.id;
        if (!pid) {
          merged.push(row);
          continue;
        }
        const existingIdx = byProductId.get(pid);
        if (existingIdx === undefined) {
          byProductId.set(pid, merged.length);
          merged.push(row);
        } else {
          const prev = merged[existingIdx];
          const nextQty = prev.quantity + row.quantity;
          const totalCost = prev.quantity * prev.unitPrice + row.quantity * row.unitPrice;
          const nextUnitPrice =
            prev.unitPrice === row.unitPrice
              ? prev.unitPrice
              : nextQty > 0
                ? Math.round(totalCost / nextQty)
                : prev.unitPrice;
          merged[existingIdx] = normalizeImportRow({
            ...prev,
            quantity: nextQty,
            unitPrice: nextUnitPrice,
          });
        }
      }
      return merged;
    });
    toast.success("ردیف‌های تکراری کالا با هم تجمیع شدند");
  };
  const focusRow = (index: number) => {
    const row = rows[index];
    if (!row) return;
    rowRefs.current[row.row]?.focus();
    setActiveRow(row.row);
  };

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.matches(
        "input, textarea, select, [contenteditable=true]",
      );
      if (event.key === "F2" && !typing && activeRow !== null) {
        event.preventDefault();
        document.getElementById(`import-product-${activeRow}`)?.click();
      }
      if (
        event.ctrlKey &&
        event.key === "Enter" &&
        rows.length > 0 &&
        review === 0
      ) {
        event.preventDefault();
        if (!confirm.isPending) tryConfirm();
      }
      if (event.key === "Escape" && !typing && !creatingRow) {
        event.preventDefault();
        router.push("/admin/purchases");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // tryConfirm از supplierId/ready می‌خواند — عمداً در deps نیست تا شنونده هر تایپ عوض نشود
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeRow, confirm.isPending, creatingRow, review, rows.length, router, supplierId]);

  if (!canUse)
    return (
      <Card className="p-6 text-center text-muted-foreground">
        ورود خرید فقط برای مدیر است.
      </Card>
    );

  const setProduct = (rowNumber: number, product: Product | null) => {
    setRows((current) =>
      current.map((row) =>
        row.row === rowNumber
          ? normalizeImportRow({
              ...row,
              product: product
                ? { id: product.id, name: product.name, sku: product.sku }
                : null,
            })
          : row,
      ),
    );
  };

  return (
    <div className="flex min-h-full flex-col gap-4 pb-20">
      <PageHeader
        title="ورود فاکتور خرید از اکسل"
        description="ابتدا پیش‌نمایش بگیرید؛ فقط ردیف‌های تطبیق‌داده‌شده ثبت می‌شوند."
        backHref="/admin/purchases"
        backLabel="بازگشت به فاکتورهای خرید"
        actions={
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-xs"
            onClick={() =>
              downloadPurchaseImportTemplate().catch(() =>
                toast.error("دانلود قالب ناموفق بود"),
              )
            }
          >
            <Download className="size-3.5" />
            دانلود قالب نمونه
          </Button>
        }
      />

      <Card className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="فایل Excel">
          <Input
            type="file"
            accept=".xlsx,.xls"
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setRows([]);
            }}
          />
        </Field>
        <Field label="انبار مقصد">
          <Select
            value={warehouseId || warehousesQ.data?.[0]?.id || ""}
            onValueChange={setWarehouseId}
          >
            <SelectTrigger>
              <SelectValue placeholder="انتخاب انبار" />
            </SelectTrigger>
            <SelectContent>
              {(warehousesQ.data ?? []).map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="تأمین‌کننده *">
          <Select value={supplierId || undefined} onValueChange={setSupplierId}>
            <SelectTrigger>
              <SelectValue placeholder="انتخاب تأمین‌کننده (الزامی)" />
            </SelectTrigger>
            <SelectContent>
              {(suppliersQ.data ?? []).map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="شماره فاکتور فروشنده">
          <Input
            value={supplierRef}
            onChange={(e) => setSupplierRef(e.target.value)}
          />
        </Field>
        <Field label="تاریخ فاکتور (شمسی)">
          <JalaliDateInput
            value={invoiceDate}
            onChange={(val) => setInvoiceDate(val || "")}
          />
        </Field>
        <div className="flex items-end pb-1">
          {putaway ? (
            <span className="flex h-9 items-center gap-1 rounded-md border border-primary/40 bg-primary/5 px-2 text-sm font-medium">
              <Send className="size-3.5" />
              {putaway.mode === "anyone"
                ? "چیدن: هر کارگر آزاد"
                : `چیدن: ${toFa(putaway.ids.length)} کارگر`}
              <button
                type="button"
                className="ms-1 rounded p-0.5 hover:bg-muted"
                onClick={() => setPutaway(null)}
              >
                <X className="size-3.5" />
              </button>
            </span>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-9"
              onClick={() => setPutawayPickerOpen(true)}
            >
              <Send className="me-2 size-3.5" />
              ارسال به کارگر برای چیدن
            </Button>
          )}
        </div>
        <div className="flex items-end">
          <Button
            className="w-full"
            disabled={!file || preview.isPending}
            onClick={() => file && preview.mutate(file)}
          >
            <Upload className="me-2 size-4" />
            {preview.isPending ? "در حال بررسی…" : "پیش‌نمایش فایل"}
          </Button>
        </div>
      </Card>

      {rows.length > 0 ? (
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
            <div className="flex items-center gap-2 font-semibold">
              <FileSpreadsheet className="size-4 text-primary" />
              نتیجه تطبیق کالاها
            </div>
            <div className="text-sm text-muted-foreground">
              آماده: {toFa(ready.length)} · نیازمند بررسی: {toFa(review)}
            </div>
          </div>
          {duplicateProductIds.size > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
              <span>
                هشدار: برای {toFa(duplicateProductIds.size)} کالا بیش از یک ردیف در فایل وجود دارد. هنگام ثبت، ردیف‌های هم‌کالا تجمیع می‌شوند.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={mergeDuplicateRows}
                className="h-7 text-xs border-amber-500/40"
              >
                تجمیع ردیف‌های تکراری
              </Button>
            </div>
          ) : null}
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ردیف</TableHead>
                  <TableHead>نام فایل</TableHead>
                  <TableHead>SKU/بارکد</TableHead>
                  <TableHead>تعداد</TableHead>
                  <TableHead>قیمت خرید</TableHead>
                  <TableHead>تطبیق دستی</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.row}
                    ref={(element) => {
                      rowRefs.current[row.row] = element;
                    }}
                    tabIndex={0}
                    aria-selected={activeRow === row.row}
                    onFocus={() => setActiveRow(row.row)}
                    onKeyDown={(event) => {
                      const index = rows.findIndex(
                        (item) => item.row === row.row,
                      );
                      if (
                        event.key === "ArrowDown" ||
                        event.key === "ArrowUp"
                      ) {
                        event.preventDefault();
                        focusRow(index + (event.key === "ArrowDown" ? 1 : -1));
                      } else if (event.key === "Enter" || event.key === "F2") {
                        event.preventDefault();
                        document
                          .getElementById(`import-product-${row.row}`)
                          ?.click();
                      }
                    }}
                    className="focus-visible:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  >
                    <TableCell>{toFa(row.row)}</TableCell>
                    <TableCell>{row.productName || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {row.sku || row.barcode || "—"}
                    </TableCell>
                    <TableCell>{toFa(row.quantity)}</TableCell>
                    <TableCell>{toFa(row.unitPrice)}</TableCell>
                    <TableCell className="min-w-[18rem]">
                      <div className="flex items-center gap-2">
                        <ProductSearchSelect
                          id={`import-product-${row.row}`}
                          value={row.product?.id}
                          onChange={(product) => setProduct(row.row, product)}
                          placeholder={
                            row.product
                              ? `${row.product.name} (${row.product.sku})`
                              : "انتخاب کالای موجود"
                          }
                          className="min-w-0 flex-1"
                        />
                        {!row.product ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            id={`import-create-${row.row}`}
                            onClick={() => setCreatingRow(row)}
                          >
                            ساخت جدید
                          </Button>
                        ) : null}
                      </div>
                      <div
                        className={`mt-1 text-xs ${row.status === "READY" ? "text-emerald-600" : "text-destructive"}`}
                      >
                        {!row.product
                          ? "کالا پیدا نشد"
                          : !isValidImportNumbers(row)
                            ? "تعداد و قیمت باید عدد صحیح باشند (تعداد > ۰، قیمت ≥ ۰)"
                            : duplicateProductIds.has(row.product.id)
                              ? `${row.product.name} (${row.product.sku}) — ردیف تکراری (تجمیع می‌شود)`
                              : `${row.product.name} (${row.product.sku})`}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 p-4">
            <p className="text-xs text-muted-foreground">
              ↑↓ ردیف · Enter/F2 انتخاب کالا · Ctrl+Enter ثبت · Esc بازگشت
            </p>
            <Button
              disabled={
                confirm.isPending ||
                !supplierId ||
                !(warehouseId || warehousesQ.data?.[0]?.id) ||
                ready.length === 0 ||
                review > 0
              }
              onClick={tryConfirm}
            >
              <CheckCircle2 className="me-2 size-4" />
              ثبت فاکتور واردشده
            </Button>
          </div>
        </Card>
      ) : null}
      <QuickAddProductDialog
        open={!!creatingRow}
        onOpenChange={(open) => !open && setCreatingRow(null)}
        barcode={creatingRow?.barcode}
        suggestedName={creatingRow?.productName}
        defaultPurchasePrice={creatingRow?.unitPrice}
        onCreated={(product) => {
          if (creatingRow) setProduct(creatingRow.row, product);
          setCreatingRow(null);
        }}
      />
      <WorkerPicker
        open={putawayPickerOpen}
        itemCount={ready.length}
        pending={false}
        title="انتخاب کارگر برای چیدن"
        onPick={(ids) => {
          setPutaway(ids.length ? { mode: "workers", ids } : { mode: "anyone" });
          setPutawayPickerOpen(false);
        }}
        onClose={() => setPutawayPickerOpen(false)}
      />
      <PriceWarningDialog
        warnings={priceWarnings}
        pending={confirm.isPending}
        onCancel={() => {
          setPriceWarnings(null);
          idem.current = null;
        }}
        onConfirm={() => confirm.mutate(true)}
      />
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
