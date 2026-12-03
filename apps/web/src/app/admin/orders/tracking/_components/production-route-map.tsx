"use client";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { getWoodWorkstations } from "@/lib/api";
import { planSheets, stock } from "@/lib/wood-sheet-plan";
import { faDateTime, toFa } from "@/lib/format";

export function ProductionRouteMap({order}: {order: any}) {
  const section = React.useRef<HTMLElement>(null);
  const [layout, setLayout] = React.useState(false);
  const stations = useQuery({queryKey:["wood-workstations"], queryFn:getWoodWorkstations});
  const parts = order.cuttingListItems ?? [];
  const sheets = React.useMemo(() => layout ? planSheets(parts.map((p:any) => ({
    name:p.partName, lengthMm:p.lengthMm, widthMm:p.widthMm, material:p.materialType,
    thicknessMm:p.thicknessMm, count:p.quantity, grain:p.grainDirection === "WIDTHWISE" ? "HORIZONTAL" : "VERTICAL",
  }))) : null, [layout, parts]);
  function print() {
    if (!section.current) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.opener = null;
    const doc = win.document;
    doc.title = "برگه مسیر ساخت " + order.code;
    doc.documentElement.dir = "rtl";
    const node = section.current.cloneNode(true) as HTMLElement;
    node.querySelectorAll("button").forEach(b => b.remove());
    node.querySelectorAll("details").forEach(d => d.open = true);
    const css = doc.createElement("style");
    css.textContent = "body{font:14px/1.9 Tahoma}details{padding:5px;border-bottom:1px solid #ccc}svg{width:90%;height:auto}@page{margin:14mm}";
    doc.head.append(css); doc.body.append(node); win.focus(); win.print();
  }
  return <section ref={section} className="space-y-3 rounded-xl border p-4">
    <header className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">برگه مسیر ساخت · {order.code}</h3><button type="button" className="text-primary underline" onClick={print}>چاپ / ذخیره PDF</button></header>
    {order.stageUpdates?.filter((u:any) => u.title === "مسیر مصوب هنگام شروع تولید").map((u:any) => <p key={u.id}>مسیر مصوب · {faDateTime(u.createdAt)} · {u.notes}</p>)}
    {!order.customRoute?.length && <p>مسیر سفارش هنوز تعیین نشده است.</p>}
    <ol className="grid gap-2 sm:grid-cols-2">{order.customRoute?.map((code:string,i:number) => {
      const st = stations.data?.find(s => s.code === code);
      const groups = parts.map((p:any) => ({id:p.id,name:p.partName,count:Array.isArray(p.pieceStatuses) && p.pieceStatuses.length ? p.pieceStatuses.filter((v:any) => v.currentStationCode === code).length : p.currentStationCode === code ? p.quantity : 0})).filter((g:{count:number}) => g.count > 0);
      return <li key={code}><details className="rounded-lg border p-3"><summary className="cursor-pointer font-bold">{toFa(i+1)}. {st?.name || code} · {toFa(groups.reduce((n:number,g:{count:number}) => n+g.count,0))} قطعه</summary>
        <p>مسئول: {st ? (st.assignedUserName || "عمومی") : "تعیین نشده"} · {order.status === "DRAFT" ? "در انتظار شروع" : groups.length ? "دارای قطعه" : "بدون قطعه در ایستگاه"}</p>
        {groups.map((g:{id:string;name:string;count:number}) => <p key={g.id}>{g.name} · {toFa(g.count)}</p>)}</details></li>;
    })}</ol>
    {!!parts.length && <button type="button" className="text-primary underline" onClick={() => setLayout(!layout)}>{layout ? "بستن چیدمان" : "نقشهٔ پیشنهادی برش ورق‌ها"}</button>}
    {sheets && <div><p>ورق {toFa(stock.length)} × {toFa(stock.width)} میلی‌متر</p>{!!sheets.errors.length && <p>بدون چیدمان: {sheets.errors.join("، ")}</p>}
      {sheets.sheets.map((sheet,i) => <details key={i}><summary>ورق {toFa(i+1)} · {sheet.material} · {toFa(sheet.thickness)} میلی‌متر</summary>
        <svg viewBox="0 0 2800 1220" className="w-full border" aria-label="نقشه برش">{sheet.cuts.map((r,j) => <g key={j}><rect x={r.x} y={r.y} width={r.l} height={r.w} fill="#daeee7" stroke="#166653" strokeWidth="4"/><text x={r.x+r.l/2} y={r.y+r.w/2} textAnchor="middle" fontSize="34">{toFa(j+1)}</text></g>)}</svg>
        <p>{sheet.cuts.map((r,j) => toFa(j+1)+" · "+r.name).join("، ")}</p></details>)}</div>}
  </section>;
}
