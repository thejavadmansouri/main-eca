"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { toFa } from "@/lib/format";
import type { VeneerPiece } from "./veneer-layout";
import {
  DEFAULT_VACUUM_ROLL_CONFIG,
  planVacuumRoll,
  type VacuumRollConfig,
} from "./vacuum-roll-layout";

const storageKey = "kardo.vacuum-membrane.roll.v1";

const numericKeys: Array<keyof Omit<VacuumRollConfig, "allowRotation">> = [
  "rollWidthMm",
  "maxBedLengthMm",
  "edgeAllowanceMm",
  "partGapMm",
];

const fieldLabels: Record<keyof Omit<VacuumRollConfig, "allowRotation">, string> = {
  rollWidthMm: "عرض رول PVC",
  maxBedLengthMm: "طول میز وکیوم",
  sideMarginMm: "حاشیه کناری رول",
  edgeAllowanceMm: "لبه‌برگردان کشش",
  partGapMm: "فاصله قطعات",
};

function validConfig(cfg: VacuumRollConfig) {
  return (
    Number.isFinite(cfg.rollWidthMm) &&
    cfg.rollWidthMm > cfg.sideMarginMm * 2 &&
    Number.isFinite(cfg.maxBedLengthMm) &&
    cfg.maxBedLengthMm > 0 &&
    Number.isFinite(cfg.sideMarginMm) &&
    cfg.sideMarginMm >= 0 &&
    Number.isFinite(cfg.edgeAllowanceMm) &&
    cfg.edgeAllowanceMm >= 0 &&
    Number.isFinite(cfg.partGapMm) &&
    cfg.partGapMm >= 0
  );
}

export function VacuumMembraneWorkspace({
  pieces,
  orderName,
  sawUnplaced = [],
}: {
  pieces: VeneerPiece[];
  orderName: string;
  sawUnplaced?: string[];
}) {
  const [config, setConfig] = React.useState<VacuumRollConfig>(DEFAULT_VACUUM_ROLL_CONFIG);
  const [ready, setReady] = React.useState(false);
  const [isPrinting, setIsPrinting] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "null");
      if (saved && validConfig({ ...DEFAULT_VACUUM_ROLL_CONFIG, ...saved })) {
        setConfig({ ...DEFAULT_VACUUM_ROLL_CONFIG, ...saved });
      }
    } catch {
      /* Optional storage. */
    }
    setReady(true);
  }, []);

  React.useEffect(() => {
    if (ready && validConfig(config)) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(config));
      } catch {
        /* Optional storage. */
      }
    }
  }, [config, ready]);

  React.useEffect(() => {
    if (!isPrinting) return;
    const handleAfterPrint = () => setIsPrinting(false);
    window.addEventListener("afterprint", handleAfterPrint);
    window.print();
    return () => {
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }, [isPrinting]);

  const result = React.useMemo(() => planVacuumRoll(pieces, config), [pieces, config]);
  const byId = React.useMemo(
    () => new Map(pieces.map((piece, idx) => [piece.id, { ...piece, number: idx + 1 }])),
    [pieces],
  );

  const report = (
    <div dir="rtl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold">نقشه وکیوم ممبران · {orderName}</h3>
          <p className="text-sm text-muted-foreground">
            عرض رول {toFa(config.rollWidthMm)}، طول میز {toFa(config.maxBedLengthMm)}، لبه‌برگردان{" "}
            {toFa(config.edgeAllowanceMm)} و فاصله {toFa(config.partGapMm)} میلی‌متر
          </p>
        </div>
        {pieces.length > 0 && validConfig(config) && (
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="rounded-lg border px-2.5 py-1 font-mono font-bold">
              {toFa(result.beds.length)} میز وکیوم
            </span>
            <span className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-1 font-mono font-bold text-indigo-700 dark:text-indigo-300">
              متراژ برآوردی رول: {toFa(result.totalRequiredMeters.toFixed(2))} متر
            </span>
            <span className="rounded-lg border px-2.5 py-1 font-mono">
              مساحت رول: {toFa(result.grossRollAreaSqM)} m² · پرت {toFa(result.wastePercent)}٪
            </span>
          </div>
        )}
      </div>

      {!pieces.length && (
        <p className="text-sm text-muted-foreground">
          قطعه‌ای در مسیر پرس وکیوم ممبران این سفارش وجود ندارد.
        </p>
      )}
      {sawUnplaced.length > 0 && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          در انتظار اصلاح نقشه برش: {sawUnplaced.join("، ")}
        </p>
      )}

      {result.beds.map((bed) => (
        <section
          key={bed.bedIndex}
          className="space-y-2 rounded-xl border p-3 break-inside-avoid"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-bold">
              میز وکیوم {toFa(bed.bedIndex)} · {bed.group}
            </h4>
            <span className="text-xs font-mono text-muted-foreground">
              طول رول مصرفی این میز: {toFa((bed.usedLengthMm / 1000).toFixed(2))} متر (
              {toFa(bed.usedLengthMm)} mm)
            </span>
          </div>

          <svg
            viewBox={`0 0 ${bed.widthMm} ${Math.max(200, bed.usedLengthMm + 30)}`}
            className="w-full max-h-80 rounded-lg border bg-slate-950/90"
            role="img"
            aria-label={`نقشه میز وکیوم ${toFa(bed.bedIndex)}`}
          >
            <rect width={bed.widthMm} height={Math.max(200, bed.usedLengthMm + 30)} fill="#0f172a" />
            <rect
              x={config.sideMarginMm}
              y={10}
              width={Math.max(10, bed.widthMm - config.sideMarginMm * 2)}
              height={Math.max(180, bed.usedLengthMm + 10)}
              fill="none"
              stroke="#475569"
              strokeDasharray="10 6"
              strokeWidth={3}
            />
            {bed.pieces.map((p) => {
              const info = byId.get(p.id);
              const innerW = Math.max(10, p.placedWidthMm - config.edgeAllowanceMm * 2);
              const innerH = Math.max(10, p.placedLengthMm - config.edgeAllowanceMm * 2);
              const innerX = p.xMm + config.edgeAllowanceMm;
              const innerY = p.yInBedMm + 15 + config.edgeAllowanceMm;
              return (
                <g key={p.id}>
                  <title>
                    {p.name}
                    {info?.barcode ? ` · ${info.barcode}` : ""}
                  </title>
                  <rect
                    x={p.xMm}
                    y={p.yInBedMm + 15}
                    width={p.placedWidthMm}
                    height={p.placedLengthMm}
                    fill="#6366f1"
                    fillOpacity={0.18}
                    stroke="#818cf8"
                    strokeDasharray="8 5"
                    strokeWidth={3}
                  />
                  <rect
                    x={innerX}
                    y={innerY}
                    width={innerW}
                    height={innerH}
                    fill="#38bdf8"
                    fillOpacity={0.32}
                    stroke="#e0f2fe"
                    strokeWidth={3}
                  />
                  <text
                    x={p.xMm + p.placedWidthMm / 2}
                    y={p.yInBedMm + 15 + p.placedLengthMm / 2}
                    dominantBaseline="central"
                    textAnchor="middle"
                    fill="#ffffff"
                    fontSize={Math.max(22, Math.min(bed.widthMm / 34, p.placedWidthMm / 4, p.placedLengthMm / 2.2))}
                  >
                    {toFa(info?.number)}
                    {p.rotated ? " ↻" : ""}
                  </text>
                </g>
              );
            })}
          </svg>

          <table className="w-full text-start text-xs">
            <caption>
              اندازه و موقعیت روی رول PVC از لبه بالا چپ میز (میلی‌متر · شامل{" "}
              {toFa(config.edgeAllowanceMm)} mm لبه‌برگردان)
            </caption>
            <thead>
              <tr>
                {[
                  "شماره",
                  "قطعه",
                  "بارکد",
                  "ابعاد خالص",
                  "با لبه‌برگردان",
                  "X / Y",
                  "چرخش",
                ].map((label) => (
                  <th key={label} className="p-1 text-start">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bed.pieces.map((p) => {
                const info = byId.get(p.id);
                return (
                  <tr key={p.id} className="border-t">
                    <td>{toFa(info?.number)}</td>
                    <td>{p.name}</td>
                    <td>
                      <bdi dir="ltr">{info?.barcode ?? "—"}</bdi>
                    </td>
                    <td>
                      <bdi>
                        {toFa(p.rawWidthMm)} × {toFa(p.rawHeightMm)}
                      </bdi>
                    </td>
                    <td>
                      <bdi>
                        {toFa(p.placedWidthMm)} × {toFa(p.placedLengthMm)}
                      </bdi>
                    </td>
                    <td>
                      <bdi>
                        {toFa(p.xMm)} / {toFa(p.yInBedMm)}
                      </bdi>
                    </td>
                    <td>{p.rotated ? "۹۰°" : "۰°"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}

      {result.unplaced.length > 0 && (
        <section>
          <h4 className="font-bold text-rose-600">قطعات جا نشده در عرض رول</h4>
          <ul className="list-disc pr-5 text-xs">
            {result.unplaced.map((id) => {
              const p = byId.get(id);
              if (!p) return null;
              return (
                <li key={id}>
                  {toFa(p.number)} · {p.name} · {toFa(p.width)} × {toFa(p.height)} میلی‌متر
                  {p.barcode ? (
                    <>
                      {" "}
                      · بارکد <bdi dir="ltr">{p.barcode}</bdi>
                    </>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );

  return (
    <section className="space-y-4 rounded-2xl border bg-card p-4" dir="rtl">
      <div className="flex flex-wrap items-end gap-3">
        {numericKeys.map((key) => (
          <label key={key} className="grid gap-1 text-xs">
            {fieldLabels[key]} (میلی‌متر)
            <input
              type="number"
              dir="ltr"
              min={key === "rollWidthMm" || key === "maxBedLengthMm" ? 1 : 0}
              step="any"
              value={Number.isFinite(config[key]) ? config[key] : ""}
              onChange={(event) => {
                const value = event.currentTarget.valueAsNumber;
                setConfig((prev) => ({ ...prev, [key]: value }));
              }}
              className="w-28 rounded-md border bg-background p-2"
            />
          </label>
        ))}

        <label className="flex items-center gap-2 rounded-md border bg-background px-3 py-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={config.allowRotation}
            onChange={(event) => {
              const checked = event.currentTarget.checked;
              setConfig((prev) => ({ ...prev, allowRotation: checked }));
            }}
          />
          <span>چرخش آزاد رگه</span>
        </label>

        <button
          type="button"
          className="rounded-md border px-3 py-2 text-sm font-semibold"
          disabled={!validConfig(config) || !pieces.length}
          onClick={() => setIsPrinting(true)}
        >
          چاپ نقشه وکیوم
        </button>
      </div>

      {validConfig(config) ? (
        report
      ) : (
        <p role="alert">
          عرض رول و طول میز باید بزرگ‌تر از حاشیه باشند و مقادیر لبه‌برگردان و فاصله منفی نباشند.
        </p>
      )}

      {ready &&
        isPrinting &&
        validConfig(config) &&
        pieces.length > 0 &&
        createPortal(
          <div className="kardo-vacuum-print" hidden>
            <style>{`@media print { body:has(> .kardo-vacuum-print) > :not(.kardo-vacuum-print) { display:none!important } .kardo-vacuum-print[hidden] { display:block!important; color:#111; background:white } }`}</style>
            {report}
          </div>,
          document.body,
        )}
    </section>
  );
}
