"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { toFa } from "@/lib/format";
import { planVeneer, type PressBed, type VeneerPiece } from "./veneer-layout";

const defaults: PressBed = { width: 2500, height: 1250, margin: 30, gap: 30 };
const fields = { width: "عرض بستر", height: "طول بستر", margin: "حاشیه بستر", gap: "فاصله قطعات" };
const keys = Object.keys(defaults) as (keyof PressBed)[];
const storageKey = "kardo.veneer-press.bed.v1";

function valid(bed: PressBed) {
  return keys.every(key => Number.isFinite(bed[key]) && bed[key] >= 0)
    && bed.width > 2 * bed.margin && bed.height > 2 * bed.margin;
}

export function VeneerPressWorkspace({ pieces, orderName, sawUnplaced = [] }: {
  pieces: VeneerPiece[];
  orderName: string;
  sawUnplaced?: string[];
}) {
  const [bed, setBed] = React.useState(defaults);
  const [ready, setReady] = React.useState(false);
  const [isPrinting, setIsPrinting] = React.useState(false);
  React.useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved && valid(saved)) setBed(saved);
    } catch { /* Browser storage is optional. */ }
    setReady(true);
  }, []);
  React.useEffect(() => {
    if (ready && valid(bed)) {
      try { localStorage.setItem(storageKey, JSON.stringify(bed)); } catch { /* Optional storage. */ }
    }
  }, [bed, ready]);
  React.useEffect(() => {
    if (!isPrinting) return;
    const handleAfterPrint = () => setIsPrinting(false);
    window.addEventListener("afterprint", handleAfterPrint);
    window.print();
    return () => {
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [isPrinting]);
  const result = React.useMemo(() => planVeneer(pieces, bed), [pieces, bed]);
  const byId = React.useMemo(() => new Map(pieces.map((piece, i) => [piece.id, { ...piece, number: i + 1 }])), [pieces]);
  const report = <div dir="rtl" className="space-y-4">
    <h3 className="font-bold">نقشه پرس روکش · {orderName}</h3>
    <p className="text-sm">ابعاد بستر {toFa(bed.width)} × {toFa(bed.height)}، حاشیه {toFa(bed.margin)} و فاصله {toFa(bed.gap)} میلی‌متر · {toFa(result.beds.length)} نوبت پرس</p>
    {!pieces.length && <p>قطعه‌ای در مسیر پرس روکش این سفارش وجود ندارد.</p>}
    {sawUnplaced.length > 0 && <p className="text-sm">در انتظار اصلاح نقشه برش: {sawUnplaced.join("، ")}</p>}
    {result.beds.map((load, index) => <section key={index} className="space-y-2 rounded-xl border p-3 break-inside-avoid">
      <h4 className="font-bold">بستر {toFa(index + 1)} · {load.group}</h4>
      <svg viewBox={`0 0 ${bed.width} ${bed.height}`} className="w-full max-h-80" role="img" aria-label={`نقشه بستر ${toFa(index + 1)}`}>
        <rect width={bed.width} height={bed.height} fill="#f3f1e9" stroke="#57534e" />
        <rect x={bed.margin} y={bed.margin} width={bed.width - bed.margin * 2} height={bed.height - bed.margin * 2} fill="none" stroke="#78716c" strokeDasharray="8 5" />
        {load.pieces.map(p => <g key={p.id}><title>{p.name}{byId.get(p.id)?.barcode ? ` · ${byId.get(p.id)?.barcode}` : ""}</title>
          <rect x={p.x} y={p.y} width={p.width} height={p.height} fill="#bce3d6" stroke="#265f55" strokeWidth="2" />
          <text x={p.x + p.width / 2} y={p.y + p.height / 2} dominantBaseline="central" textAnchor="middle" fill="#133b33" fontSize={Math.min(bed.width / 38, p.width / 3, p.height / 2)}>{toFa(byId.get(p.id)?.number)}</text>
        </g>)}
      </svg>
      <table className="w-full text-start text-xs"><caption>اندازه و موقعیت از گوشه بالا چپ بستر (میلی‌متر)</caption><thead><tr>{["شماره", "قطعه", "بارکد", "عرض × طول", "X / Y", "چرخش"].map(label => <th key={label} className="p-1 text-start">{label}</th>)}</tr></thead>
        <tbody>{load.pieces.map(p => <tr key={p.id} className="border-t"><td>{toFa(byId.get(p.id)?.number)}</td><td>{p.name}</td><td><bdi dir="ltr">{byId.get(p.id)?.barcode ?? "—"}</bdi></td><td><bdi>{toFa(p.width)} × {toFa(p.height)}</bdi></td><td><bdi>{toFa(p.x)} / {toFa(p.y)}</bdi></td><td>{p.rotated ? "۹۰°" : "۰°"}</td></tr>)}</tbody>
      </table>
    </section>)}
    {result.unplaced.length > 0 && <section><h4 className="font-bold">قطعات جا نشده روی بستر</h4><ul>{result.unplaced.map(id => {
      const p = byId.get(id)!;
      return <li key={id}>{toFa(p.number)} · {p.name} · {toFa(p.width)} × {toFa(p.height)} میلی‌متر{p.barcode ? <> · بارکد <bdi dir="ltr">{p.barcode}</bdi></> : null}</li>;
    })}</ul></section>}
  </div>;
  return <section className="space-y-4 rounded-2xl border bg-card p-4" dir="rtl">
    <div className="flex flex-wrap items-end gap-3">{keys.map(key => <label key={key} className="grid gap-1 text-xs">{fields[key]} (میلی‌متر)
      <input type="number" dir="ltr" min={key === "width" || key === "height" ? 1 : 0} step="any" value={Number.isFinite(bed[key]) ? bed[key] : ""} onChange={event => {
        const value = event.currentTarget.valueAsNumber;
        setBed(prev => ({ ...prev, [key]: value }));
      }} className="w-28 rounded-md border bg-background p-2" />
    </label>)}
      <button type="button" className="rounded-md border px-3 py-2 text-sm" disabled={!valid(bed) || !pieces.length} onClick={() => setIsPrinting(true)}>چاپ نقشه پرس</button>
    </div>
    {valid(bed) ? report : <p role="alert">ابعاد بستر و حاشیه را طوری وارد کنید که فضای قابل استفاده باقی بماند. فاصله باید صفر یا بیشتر باشد.</p>}
    {ready && isPrinting && valid(bed) && pieces.length > 0 && createPortal(<div className="kardo-press-print" hidden>
      <style>{`@media print { body:has(> .kardo-press-print) > :not(.kardo-press-print) { display:none!important } .kardo-press-print[hidden] { display:block!important; color:#111; background:white } }`}</style>
      {report}
    </div>, document.body)}
  </section>;
}
