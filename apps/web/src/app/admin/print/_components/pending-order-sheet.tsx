"use client";

import { toDisplay } from "@/lib/currency";
import {
  amount,
  faDate,
  money,
  numberToWordsFa,
  qty,
  toFa,
} from "@/lib/format";
import { PrintStyles, type PaperSize } from "./print-styles";
import { ShopHeader, ShopPaymentInfo } from "./shop-header";

export interface PendingOrderPrintLine {
  id?: string;
  name: string;
  material?: string | null;
  dimensions?: string | null;
  color?: string | null;
  thicknessMm?: number | null;
  quantity: number | string;
  unit?: string | null;
  unitPrice?: number | null;
  totalPrice?: number | null;
}

export interface PendingOrderPrintData {
  id: string;
  code: string;
  status?: string | null;
  currentStage?: string | null;
  projectTitle?: string | null;
  projectOrigin?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  endClientName?: string | null;
  deliveryDestination?: string | null;
  deliveryAddress?: string | null;
  projectAddress?: string | null;
  createdAt?: string | null;
  dueDate?: string | null;
  priority?: number | null;
  estimatedMinutes?: number | null;
  salePrice?: number | null;
  totalCost?: number | null;
  totalMaterialCost?: number | null;
  totalLaborCost?: number | null;
  customRoute?: string[] | null;
  notes?: string | null;
  customer?: {
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    nationalId?: string | null;
    address?: string | null;
    phones?: Array<{ phone: string }>;
  } | null;
  referrer?: {
    fullName?: string | null;
    firstName?: string | null;
    lastName?: string | null;
    phones?: Array<{ phone: string }>;
  } | null;
  initialMaterials?: {
    priceLines?: PendingOrderPrintLine[];
    sectionParts?: Array<{
      id?: string;
      name: string;
      material?: string;
      lengthMm?: number;
      widthMm?: number;
      thicknessMm?: number;
      count?: number;
      price?: number;
    }>;
    pricingSummary?: {
      subTotal?: number;
      discountAmount?: number;
      finalTotal?: number;
      depositPercent?: number;
      depositAmount?: number;
      balanceAmount?: number;
      validityDays?: number;
    };
    projectSite?: { address?: string; city?: string };
    productType?: string;
    pricingStatus?: string;
  } | null;
  cuttingList?: Array<{
    id?: string;
    partName: string;
    materialType?: string | null;
    lengthMm?: number | null;
    widthMm?: number | null;
    thicknessMm?: number | null;
    quantity?: number | null;
  }>;
}

function formatPrintDate(raw?: string | null): string {
  if (!raw) return "تعیین نشده";
  const trimmed = raw.trim();
  if (!trimmed) return "تعیین نشده";
  // اگر از قبل رشته شمسی باشد (مثلاً ۱۴۰۵/۰۲/۱۵ یا 1405/02/15) با ارقام فارسی برگردان
  if (/^[۱-۹1][۳۴۰-۹0-9]{3}[\/-]\d{1,2}/.test(trimmed) || /^۱۴/.test(trimmed)) {
    return toFa(trimmed);
  }
  const formatted = faDate(trimmed);
  return formatted === "—" ? toFa(trimmed) : formatted;
}

const ORIGIN_LABELS: Record<string, string> = {
  DIRECT: "مشتری مستقیم",
  COLLABORATOR_REFERRAL: "معرفی همکار",
};

const PRIORITY_LABELS: Record<number, string> = {
  1: "عادی",
  2: "فوری",
  3: "اضطراری (VIP)",
};

export function PendingOrderSheet({
  order,
  size = "a4",
}: {
  order: PendingOrderPrintData;
  size?: PaperSize;
}) {
  const init = order.initialMaterials ?? {};
  const priceLines = Array.isArray(init.priceLines) ? init.priceLines : [];
  const sectionParts = Array.isArray(init.sectionParts) ? init.sectionParts : [];
  const cuttingList = Array.isArray(order.cuttingList) ? order.cuttingList : [];

  const rows: PendingOrderPrintLine[] =
    priceLines.length > 0
      ? priceLines
      : cuttingList.length > 0
        ? cuttingList.map((c, idx) => ({
            id: c.id ?? `cut-${idx}`,
            name: c.partName,
            material: c.materialType ?? "—",
            dimensions:
              c.lengthMm && c.widthMm
                ? `${toFa(c.lengthMm)} × ${toFa(c.widthMm)}${c.thicknessMm ? ` × ${toFa(c.thicknessMm)} mm` : " mm"}`
                : "—",
            quantity: c.quantity ?? 1,
            unit: "قطعه",
            unitPrice: null,
            totalPrice: null,
          }))
        : sectionParts.map((p, idx) => ({
            id: p.id ?? `part-${idx}`,
            name: p.name,
            material: p.material ?? "—",
            dimensions:
              p.lengthMm && p.widthMm
                ? `${toFa(p.lengthMm)} × ${toFa(p.widthMm)}${p.thicknessMm ? ` × ${toFa(p.thicknessMm)} mm` : " mm"}`
                : "—",
            quantity: p.count ?? 1,
            unit: "قطعه",
            unitPrice: p.price ?? null,
            totalPrice: p.price ? p.price * (p.count ?? 1) : null,
          }));

  const hasPricedRows = rows.some((r) => (r.totalPrice ?? 0) > 0 || (r.unitPrice ?? 0) > 0);
  const pricing = init.pricingSummary;
  const rowsSum = rows.reduce((sum, r) => sum + (Number(r.totalPrice) || 0), 0);
  const finalTotal = Number(pricing?.finalTotal ?? order.salePrice ?? order.totalCost ?? rowsSum) || 0;
  const discountAmount = Number(pricing?.discountAmount ?? 0) || 0;
  const subTotal = Number(pricing?.subTotal ?? (rowsSum > 0 ? rowsSum : finalTotal + discountAmount)) || 0;
  const depositPercent = Number(pricing?.depositPercent ?? 0) || 0;
  const depositAmount = Number(pricing?.depositAmount ?? Math.round((finalTotal * depositPercent) / 100)) || 0;
  const balanceAmount = Number(pricing?.balanceAmount ?? Math.max(0, finalTotal - depositAmount)) || 0;

  const customerName =
    order.customerName?.trim() ||
    order.customer?.fullName?.trim() ||
    [order.customer?.firstName, order.customer?.lastName].filter(Boolean).join(" ").trim() ||
    "—";
  const customerPhone =
    order.customerPhone?.trim() || order.customer?.phones?.[0]?.phone || "—";

  const referrerName =
    order.referrer?.fullName?.trim() ||
    [order.referrer?.firstName, order.referrer?.lastName].filter(Boolean).join(" ").trim() ||
    "";
  const referrerPhone = order.referrer?.phones?.[0]?.phone || "";

  const addressText =
    order.deliveryAddress?.trim() ||
    order.projectAddress?.trim() ||
    init.projectSite?.address?.trim() ||
    order.customer?.address?.trim() ||
    (order.deliveryDestination === "WORKSHOP"
      ? "تحویل حضوری در کارگاه"
      : "تعیین نشده");

  const issuedDate = formatPrintDate(order.createdAt ?? new Date().toISOString());
  const dueDate = formatPrintDate(order.dueDate);
  const routeSteps = Array.isArray(order.customRoute) ? order.customRoute : [];

  return (
    <>
      <div className={`sheet ${size}`} dir="rtl">
        <header className="head">
          <div>
            <div className="title">سند خلاصه سفارش در انتظار</div>
            <ShopHeader />
            <div className="muted">
              {init.pricingStatus === "PENDING_MEASUREMENT"
                ? "در انتظار اندازه‌گیری و تکمیل مشخصات فنی"
                : "خلاصه مشخصات فنی، اقلام و برآورد مالی پیش از شروع تولید"}
            </div>
          </div>

          <div className="head-meta">
            <div>
              <span className="muted">شماره سفارش: </span>
              <span className="num strong">{toFa(order.code)}</span>
            </div>
            <div>
              <span className="muted">تاریخ ثبت: </span>
              <span className="num">{issuedDate}</span>
            </div>
            <div>
              <span className="muted">موعد تحویل: </span>
              <span className="num strong">{dueDate}</span>
            </div>
            {order.priority ? (
              <div className="muted">
                اولویت: {PRIORITY_LABELS[order.priority] ?? toFa(order.priority)}
              </div>
            ) : null}
          </div>
        </header>

        <section
          style={{
            display: "grid",
            gridTemplateColumns: "1fr 1fr",
            gap: "4mm",
            marginTop: "3mm",
            padding: "2.5mm",
            border: "1px solid #cbd5e1",
            background: "#f8fafc",
          }}
        >
          <div>
            <div>
              <span className="muted">نوع مراجعه: </span>
              <span className="strong">
                {ORIGIN_LABELS[order.projectOrigin || "DIRECT"] || "مشتری مستقیم"}
              </span>
            </div>
            <div>
              <span className="muted">مشتری نهایی: </span>
              <span className="strong">{customerName}</span>
            </div>
            <div>
              <span className="muted">تلفن تماس: </span>
              <span className="num" dir="ltr">
                {toFa(customerPhone)}
              </span>
            </div>
            {order.customer?.nationalId && (
              <div className="muted">کد ملی: {toFa(order.customer.nationalId)}</div>
            )}
          </div>

          <div>
            {referrerName && (
              <div>
                <span className="muted">همکار معرف (طرف قرارداد): </span>
                <span className="strong">{referrerName}</span>
                {referrerPhone ? (
                  <span className="num muted"> ({toFa(referrerPhone)})</span>
                ) : null}
              </div>
            )}
            <div>
              <span className="muted">عنوان پروژه: </span>
              <span className="strong">{order.projectTitle || "سفارش کارگاهی"}</span>
            </div>
            <div>
              <span className="muted">محل تحویل / اجرا: </span>
              <span>{addressText}</span>
            </div>
            {routeSteps.length > 0 && (
              <div className="muted">
                مسیر تولید: {routeSteps.join(" ← ")}
                {order.estimatedMinutes ? ` (${toFa((order.estimatedMinutes / 60).toFixed(1))} ساعت)` : ""}
              </div>
            )}
          </div>
        </section>

        <table className="items">
          <thead>
            <tr>
              <th className="w-row center">ردیف</th>
              <th>شرح قلم / متریال</th>
              <th>مشخصات و ابعاد</th>
              <th className="w-qty center">مقدار</th>
              {hasPricedRows && <th className="w-price">قیمت واحد</th>}
              {hasPricedRows && <th className="w-price">جمع سطر</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={hasPricedRows ? 6 : 4} className="center muted">
                  هنوز قلم یا قطعه‌ای برای این سفارش ثبت نشده است.
                </td>
              </tr>
            ) : (
              rows.map((item, idx) => (
                <tr key={item.id ?? idx}>
                  <td className="num center">{toFa(idx + 1)}</td>
                  <td>
                    <span className="strong">{item.name}</span>
                    {(item.material || item.color) && (
                      <div className="line-note">
                        {[item.material, item.color ? `رنگ: ${item.color}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}
                  </td>
                  <td className="num">
                    {item.dimensions ||
                      (item.thicknessMm ? `ضخامت ${toFa(item.thicknessMm)} mm` : "—")}
                  </td>
                  <td className="num center">
                    {qty(Number(item.quantity) || 0)} {item.unit || ""}
                  </td>
                  {hasPricedRows && (
                    <td className="num">
                      {item.unitPrice ? money(item.unitPrice) : "—"}
                    </td>
                  )}
                  {hasPricedRows && (
                    <td className="num strong">
                      {item.totalPrice ? money(item.totalPrice) : "—"}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>

        {finalTotal > 0 && (
          <section className="totals" style={{ justifyContent: "space-between", alignItems: "flex-start", gap: "4mm" }}>
            <div style={{ flex: 1, fontSize: "0.9em" }} className="muted">
              <div>
                <b>مبلغ به حروف: </b>
                {numberToWordsFa(toDisplay(finalTotal))} {amount(0).replace("۰ ", "")}
              </div>
              {pricing?.validityDays ? (
                <div>اعتبار برآورد: {toFa(pricing.validityDays)} روز کاری</div>
              ) : null}
            </div>
            <table>
              <tbody>
                <tr>
                  <td>جمع کل اقلام و خدمات</td>
                  <td className="num">{money(subTotal)}</td>
                </tr>
                {discountAmount > 0 && (
                  <tr>
                    <td>تخفیف</td>
                    <td className="num">− {money(discountAmount)}</td>
                  </tr>
                )}
                <tr className="grand">
                  <td>مبلغ نهایی</td>
                  <td className="num">{amount(finalTotal)}</td>
                </tr>
                {depositAmount > 0 && (
                  <tr>
                    <td>بیعانه مقرر ({toFa(depositPercent)}٪)</td>
                    <td className="num">{money(depositAmount)}</td>
                  </tr>
                )}
                {balanceAmount > 0 && depositAmount > 0 && (
                  <tr className="due">
                    <td>مانده قابل پرداخت</td>
                    <td className="num">{money(balanceAmount)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </section>
        )}

        {order.notes && (
          <section
            className="note"
            style={{
              marginTop: "2.5mm",
              padding: "2mm",
              border: "1px dashed #cbd5e1",
              whiteSpace: "pre-line",
              fontSize: "0.88em",
            }}
          >
            <b>توضیحات سفارش:</b>
            {"\n"}
            {order.notes}
          </section>
        )}

        <ShopPaymentInfo />

        <footer className="foot">
          <div className="foot-col muted">
            این سند خلاصه وضعیت سفارش در انتظار بررسی/تولید است و پس از تأیید نهایی وارد صف ساخت می‌شود.
          </div>
          <div className="foot-sign">
            <div>امضای کارفرما / همکار</div>
            <div>تأیید مدیر کارگاه</div>
          </div>
        </footer>

        <div className="credit">نرم‌افزار کاردو</div>
      </div>

      <PrintStyles size={size} />
    </>
  );
}
