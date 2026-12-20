import * as React from "react";
import { pieceSearchCode, shortPieceCode } from "@/lib/piece-search-code";
import { faDateTime, toFa } from "@/lib/format";

type Piece = { index: number; pieceBarcode?: string; currentStationCode?: string; status?: string; completedStations?: string[]; defectNotes?: string; defectReason?: string };
type Part = { id: string; partName: string; quantity: number; barcode?: string; currentStationCode?: string; designSnapshot?: { templateVersion?: string }; pieceStatuses?: Piece[] };
type Scan = { id: string; barcode: string; scannedAt: string; stationCode: string; operatorName: string; action: string; isSuccess?: boolean };
const statuses: Record<string, string> = { PENDING: "در انتظار", ACCEPTED: "تحویل پذیرفته شد", DEFECT_REPORTED: "خرابی ثبت شد", REWORK: "دوباره‌کاری", SCRAPPED: "ضایعات" };

export function PieceHistory({ parts, logs, stationLabel }: { parts: Part[]; logs: Scan[]; stationLabel: (code: string) => string }) {
  const [query, setQuery] = React.useState("");
  const [selected, setSelected] = React.useState("");
  const groups = new Map<string, { part: Part; piece: Piece; barcode: string }[]>();
  for (const part of parts) {
    const tracked = new Map(part.pieceStatuses?.map(piece => [piece.index, piece]));
    for (let index = 1; index <= part.quantity; index++) {
      const piece = tracked.get(index) ?? { index };
      const barcode = piece.pieceBarcode || (part.barcode ? `${part.barcode}-${index}` : "");
      if (!pieceSearchCode(barcode).includes(pieceSearchCode(query)) &&
          !`${barcode} ${part.partName}`.toLowerCase().includes(query.trim().toLowerCase())) continue;
      const station = piece.currentStationCode || (tracked.size ? "" : part.currentStationCode) || "تعیین نشده";
      const group = groups.get(station) || [];
      group.push({ part, piece, barcode });
      groups.set(station, group);
    }
  }
  const active = [...groups.values()].flat().find(row => selected === `${row.part.id}/${row.piece.index}`);
  const legacyHandoverBarcode = active ? `${active.part.id}#P${active.piece.index}` : null;
  const scans = active?.barcode
    ? logs.filter(
        log => log.barcode === active.barcode || (legacyHandoverBarcode && log.barcode === legacyHandoverBarcode),
      )
    : [];
  return <section className="space-y-3 rounded-lg border p-3">
    <h3 className="font-bold">پیگیری تک‌قطعه</h3>
    <input aria-label="جست‌وجوی بارکد یا نام قطعه" placeholder="بارکد یا نام قطعه" value={query} onChange={e => setQuery(e.target.value)} className="rounded border bg-background p-2" />
    {[...groups].map(([station, rows]) => <details key={station} open={query.trim() ? true : undefined}><summary className="cursor-pointer py-2">{stationLabel(station)} · {toFa(rows.length)} قطعه</summary>
      <div className="flex flex-wrap gap-2">{rows.map(({ part, piece, barcode }) => <button type="button" className="rounded border p-2" key={part.id + "/" + piece.index}
        onClick={() => setSelected(part.id + "/" + piece.index)}>{part.partName} · <bdi>{shortPieceCode(barcode) || toFa(piece.index)}</bdi> · {statuses[piece.status || ""] || piece.status || "فاقد وضعیت مستقل"}</button>)}</div>
    </details>)}
    {!groups.size && <p>قطعه‌ای پیدا نشد.</p>}
    {active && <article className="space-y-1 rounded border p-3" aria-live="polite">
      <h4 className="font-bold">{active.part.partName} · <bdi>{active.barcode}</bdi></h4>
      <p>نسخهٔ طرح: {active.part.designSnapshot?.templateVersion || "ثبت نشده"}</p>
      <p>ایستگاه‌های تکمیل‌شده: {active.piece.completedStations?.map(stationLabel).join("، ") || "ثبت نشده"}</p>
      {(active.piece.defectReason || active.piece.defectNotes) && <p>خرابی: {[active.piece.defectReason, active.piece.defectNotes].filter(Boolean).join(" · ")}</p>}
      {scans.length ? scans.map(log => <p key={log.id}>{faDateTime(log.scannedAt)} · {stationLabel(log.stationCode)} · {log.operatorName} · {log.action}{log.isSuccess === false && " · ناموفق"}</p>) : <p>اسکنی با بارکد این قطعه ثبت نشده است.</p>}
    </article>}
  </section>;
}
