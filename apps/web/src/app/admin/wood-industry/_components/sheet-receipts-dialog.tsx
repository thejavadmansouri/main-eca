"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  getLocations,
  getOrderSheets,
  recordOrderSheets,
  searchProducts,
  type SheetSubmission,
} from "@/lib/api";
import { uuid } from "@/lib/uuid";

const fa = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 4 });
const selectStyle = "w-full rounded-md border bg-background px-2 py-2";

export function SheetReceiptsDialog({
  order,
  onClose,
}: {
  order: { id: string; code: string };
  onClose: () => void;
}) {
  const client = useQueryClient();
  const [mode, setMode] = useState<SheetSubmission["kind"]>("issue");
  const [term, setTerm] = useState("");
  const [notice, setNotice] = useState("");
  const key = ["workshop-sheets", order.id];
  const receipts = useQuery({
    queryKey: key,
    queryFn: () => getOrderSheets(order.id),
  });
  const products = useQuery({
    queryKey: ["sheet-products", term],
    queryFn: () => searchProducts(term.trim()),
    enabled: mode === "issue" && term.trim().length >= 2,
  });
  const locations = useQuery({
    queryKey: ["locations"],
    queryFn: getLocations,
    enabled: mode === "issue",
  });
  const save = useMutation({
    mutationFn: async (payload: SheetSubmission) => {
      // Keep the receipt number on reload or a lost response; clear it after acknowledgement.
      const storageKey =
        "sheet-receipt:" + order.id + ":" + JSON.stringify(payload);
      const requestId = sessionStorage.getItem(storageKey) ?? uuid();
      sessionStorage.setItem(storageKey, requestId);
      await recordOrderSheets(order.id, requestId, payload);
      sessionStorage.removeItem(storageKey);
    },
    onSuccess: async () => {
      setNotice("رسید ثبت شد.");
      await Promise.all([
        client.invalidateQueries({ queryKey: key }),
        client.invalidateQueries({ queryKey: ["wood-offcuts"] }),
      ]);
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (save.isPending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const str = (name: string) => String(data.get(name) ?? "").trim();
    const num = (name: string) => Number(str(name));
    let payload: SheetSubmission;
    if (mode === "issue")
      payload = {
        kind: mode,
        productId: str("product"),
        locationId: str("location"),
        quantity: num("quantity"),
        lengthMm: num("length"),
        widthMm: num("width"),
        thicknessMm: num("thickness"),
      };
    else if (mode === "returns")
      payload = {
        kind: mode,
        issueId: str("issue"),
        quantity: num("quantity"),
      };
    else
      payload = {
        kind: mode,
        issueId: str("issue"),
        lengthMm: num("length"),
        widthMm: num("width"),
        shelfLocation: str("shelf"),
        colorCode: str("color"),
      };
    setNotice("");
    save.mutate(payload, {
      onSuccess: () => {
        form.reset();
        setTerm("");
      },
    });
  }
  const issues = receipts.data?.issues ?? [];
  const area = (row: {
    lengthMm: number;
    widthMm: number;
    inventoryLog: { quantity: number } | null;
  }) =>
    (row.lengthMm * row.widthMm * (row.inventoryLog?.quantity ?? 1)) / 1000000;
  const netArea = issues.reduce(
    (sum, row) =>
      sum + area(row) - row.returns.reduce((s, r) => s + area(r), 0),
    0,
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent
        dir="rtl"
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogHeader>
          <DialogTitle>مصرف ورق · {order.code}</DialogTitle>
          <DialogDescription>
            تحویل ورق به برش، برگشت به قفسه مبدأ و ثبت تکه‌های قابل‌استفاده
          </DialogDescription>
        </DialogHeader>
        {receipts.isLoading ? (
          <p>در حال دریافت حواله‌ها…</p>
        ) : !receipts.data ? (
          <p role="alert">دریافت حواله‌ها ممکن نشد.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-4 text-sm">
              <span>
                مساحت قطعات لیست برش: {fa.format(receipts.data.plannedAreaM2)}{" "}
                مترمربع
              </span>
              <span>تحویل خالص پس از برگشت: {fa.format(netArea)} مترمربع</span>
            </div>

            {((receipts.data as any).reservedMaterials?.length ?? 0) > 0 && (
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-foreground">
                  <span>اقلام رزروشده سفارش در انبار مبدأ:</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-muted text-muted-foreground font-semibold">
                      <tr>
                        <th className="py-1 px-2">کالای انبار</th>
                        <th className="py-1 px-2 text-center">تعداد رزرو</th>
                        <th className="py-1 px-2 text-center">حواله‌شده</th>
                        <th className="py-1 px-2 text-center">باقیمانده</th>
                        <th className="py-1 px-2 text-center">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {((receipts.data as any).reservedMaterials as any[]).map((r: any) => (
                        <tr key={r.materialId} className="hover:bg-muted/40">
                          <td className="py-1.5 px-2 font-bold">{r.name}</td>
                          <td className="py-1.5 px-2 text-center font-mono">{r.plannedQuantity} {r.unit}</td>
                          <td className="py-1.5 px-2 text-center font-mono text-emerald-600">{r.issuedQuantity} {r.unit}</td>
                          <td className="py-1.5 px-2 text-center font-mono font-bold text-primary">{r.remainingQuantity} {r.unit}</td>
                          <td className="py-1.5 px-2 text-center">
                            {r.remainingQuantity > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMode("issue");
                                  setTerm(r.name);
                                }}
                                className="text-[11px] text-primary hover:underline font-bold"
                              >
                                انتخاب جهت حواله
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <form onSubmit={submit} className="space-y-3">
              <fieldset
                disabled={save.isPending}
                className="grid grid-cols-2 gap-3 text-sm"
              >
                <label className="col-span-2">
                  نوع رسید
                  <select
                    className={selectStyle}
                    value={mode}
                    onChange={(e) => {
                      setMode(e.target.value as typeof mode);
                      setNotice("");
                      save.reset();
                    }}
                  >
                    <option value="issue">تحویل ورق کامل</option>
                    <option value="returns">برگشت ورق کامل</option>
                    <option value="offcuts">برگشت تکه به انبار پرتی</option>
                  </select>
                </label>
                {mode === "issue" ? (
                  <>
                    <label>
                      جست‌وجوی ورق
                      <Input
                        value={term}
                        onChange={(e) => setTerm(e.target.value)}
                        placeholder="نام یا کد کالا"
                      />
                    </label>
                    <label>
                      کالای انبار
                      <select
                        key={term}
                        className={selectStyle}
                        name="product"
                        required
                        defaultValue=""
                      >
                        <option value="">انتخاب ورق</option>
                        {products.data?.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} · {p.sku}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="col-span-2">
                      قفسه مبدأ
                      <select
                        className={selectStyle}
                        name="location"
                        required
                        defaultValue=""
                      >
                        <option value="">انتخاب قفسه</option>
                        {locations.data
                          ?.filter(
                            (l) =>
                              l.isActive !== false &&
                              (!receipts.data?.warehouseId ||
                                l.warehouseId === receipts.data.warehouseId),
                          )
                          .map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.path || l.name} · {l.code}
                            </option>
                          ))}
                      </select>
                    </label>
                  </>
                ) : (
                  <label className="col-span-2">
                    حواله تحویل
                    <select
                      name="issue"
                      className={selectStyle}
                      defaultValue=""
                      required
                    >
                      <option value="">انتخاب حواله</option>
                      {issues.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.inventoryLog?.product.name} ·{" "}
                          {i.inventoryLog?.location.name} ·{" "}
                          {fa.format(i.lengthMm)} × {fa.format(i.widthMm)} ·{" "}
                          {i.id.slice(0, 8)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {mode !== "offcuts" && (
                  <label>
                    تعداد ورق
                    <Input
                      name="quantity"
                      type="number"
                      min="1"
                      max="100000"
                      required
                    />
                  </label>
                )}
                {mode !== "returns" && (
                  <>
                    <label>
                      طول (میلی‌متر)
                      <Input
                        key={mode + "L"}
                        name="length"
                        type="number"
                        min="1"
                        max="20000"
                        required
                      />
                    </label>
                    <label>
                      عرض (میلی‌متر)
                      <Input
                        key={mode + "W"}
                        name="width"
                        type="number"
                        min="1"
                        max="20000"
                        required
                      />
                    </label>
                  </>
                )}
                {mode === "issue" && (
                  <label>
                    ضخامت (میلی‌متر)
                    <Input
                      name="thickness"
                      type="number"
                      min="0.01"
                      step="any"
                      max="1000"
                      required
                    />
                  </label>
                )}
                {mode === "offcuts" && (
                  <>
                    <label>
                      قفسه تکه
                      <Input name="shelf" maxLength={160} required />
                    </label>
                    <label>
                      کد رنگ
                      <Input name="color" maxLength={100} />
                    </label>
                  </>
                )}
                <Button type="submit" className="col-span-2">
                  {save.isPending ? "در حال ثبت…" : "ثبت رسید"}
                </Button>
              </fieldset>
              {save.error && <p role="alert">{save.error.message}</p>}
              {notice && <p role="status">{notice}</p>}
            </form>
            <h3 className="font-semibold">گردش ورق این سفارش</h3>
            {!issues.length && (
              <p className="text-sm">
                هنوز ورقی برای این سفارش تحویل نشده است.
              </p>
            )}
            {issues.map((i) => (
              <div key={i.id} className="space-y-1 border-t pt-2 text-sm">
                <strong>
                  {i.inventoryLog?.product.name} ·{" "}
                  {i.inventoryLog?.location.name}
                </strong>
                <p>
                  تحویل {fa.format(i.inventoryLog?.quantity ?? 0)} ورق ·{" "}
                  {fa.format(i.lengthMm)} × {fa.format(i.widthMm)} ×{" "}
                  {fa.format(i.thicknessMm)} میلی‌متر · {i.id.slice(0, 8)}
                </p>
                {i.returns.map((r) => (
                  <p key={r.id}>
                    {r.offcut
                      ? `تکه ${fa.format(r.lengthMm)} × ${fa.format(r.widthMm)} · ${r.offcut.shelfLocation} · ${r.offcut.barcode}`
                      : `برگشت ${fa.format(r.inventoryLog?.quantity ?? 0)} ورق کامل`}
                  </p>
                ))}
              </div>
            ))}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
