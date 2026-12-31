"use client";
import { usePendingForm } from "./room-pending";
import * as React from "react";
import {
  compileFittings,
  positionFitting,
  fittingSchema,
  type RoomFitting,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { assemblyOf } from "./board-furniture";
import { ProductPicker } from "./RoomMechanisms";
import { BoardHardware } from "./BoardHardware";
import { setRoomFittings } from "./room-hardware";
import { createRowId } from "./shorthand-parser";
import { useStudioStore } from "./studio-store";
import { triggerTextDownload } from "../test-blum/sheet-dxf-exporter";

const names = [
  "دستگیره",
  "پایه لولا",
  "جک",
  "پین طبقه",
  "اتصال بدنه",
  "ریل",
  "مگنت",
  "قفل",
  "پایه",
  "سفارشی",
];
export function FittingList({ partIds }: { partIds?: Set<string> }) {
  const plan = useStudioStore((s) => s.compiledPlan);
  const rows = useStudioStore((s) => s.draft.rows);
  const codes = new Map(
    rows
      .filter((r) => r.kind === "PARAMETRIC_ASSEMBLY")
      .map((r) => [
        r.studioRowId,
        new Map(
          assemblyOf(r).parts.map((p) => [
            p.partKey,
            (p.metadata?.roomProduct as { code?: string } | undefined)?.code,
          ]),
        ),
      ]),
  );
  const entries = plan.rows.flatMap((row, i) =>
    row.bomItems
      .filter((p) => !partIds || partIds.has(p.partId))
      .flatMap((p) =>
        p.cncOps
          .filter(
            (o) =>
              (o.type === "CIRCULAR_HOLE" || o.type === "AXIS_BORE") &&
              o.hardware,
          )
          .map((o) => [
            i + 1,
            p.partName,
            p.partKey,
            p.quantity,
            o.hardware === "hinge"
              ? (codes.get(row.studioRowId)?.get(p.partKey) ?? "")
              : "",
            o.fittingName ?? (o.hardware === "hinge" ? "گازور" : "ریل"),
            o.fittingId ?? o.hardware,
            o.face,
            o.centerXMm,
            o.centerYMm,
            o.diameterMm,
            o.depthMm,
            o.through ? "عبوری" : "کور",
            o.tiltDeg ?? 0,
            o.azimuthDeg ?? 0,
            o.axialLengthMm ?? o.depthMm,
          ]),
      ),
  );
  if (!entries.length || plan.dfm.status === "BLOCKED") return null;
  function download() {
    const rows = [
      [
        "ردیف",
        "قطعه",
        "کد",
        "تعداد قطعه",
        "مدل لولا",
        "یراق",
        "شناسه الگو",
        "وجه",
        "X mm",
        "Y mm",
        "قطر mm",
        "عمق mm",
        "نوع",
        "شیب از عمود",
        "سمت",
        "طول محور",
      ],
      ...entries,
    ];
    const csv = rows
      .map((row) =>
        row
          .map((v) => {
            const value = String(v ?? "");
            return (
              '"' +
              (typeof v === "string" && /^\s*[=+@-]/.test(value) ? "'" : "") +
              value.replaceAll('"', '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n");
    triggerTextDownload(
      "hardware-drilling.csv",
      "\ufeff" + csv,
      "text/csv;charset=utf-8",
    );
  }
  return (
    <button type="button" data-testid="drill-list" onClick={download}>
      سوراخ‌کاری یراق · CSV
    </button>
  );
}

export function RoomFittings({ row }: { row: StudioRow }) {
  const store = useStudioStore.getState;
  const rows = useStudioStore((s) => s.draft.rows);
  const library = React.useMemo(
    () =>
      rows.flatMap((r, i) =>
        r.kind === "PARAMETRIC_ASSEMBLY"
          ? assemblyOf(r).parts.flatMap((p) =>
              (
                fittingSchema.array().safeParse(p.metadata?.roomFittings)
                  .data ?? []
              ).map((pattern) => ({
                pattern,
                label: i + 1 + " · " + p.label + " · " + pattern.name,
              })),
            )
          : [],
      ),
    [rows],
  );
  const compiled = useStudioStore((s) =>
    s.compiledPlan.rows.find((r) => r.studioRowId === row.studioRowId),
  );
  const parts = assemblyOf(row).parts.filter((p) =>
    compiled?.bomItems.some(
      (item) => item.partKey === p.partKey && item.sheetNestable !== false,
    ),
  );
  const [selected, choose] = React.useState("");
  const [error, warn] = React.useState("");
  const [edit, set] = React.useState<RoomFitting | null>(null);
  usePendingForm(!!edit);
  const part =
    parts.find((p) => p.partId === selected) ??
    parts.find((p) => p.semanticRole === "DOOR") ??
    parts[0];
  const item = compiled?.bomItems.find((p) => p.partKey === part?.partKey);
  if (!part || !item) return <p>قطعهٔ ورقی پیدا نشد.</p>;
  const saved =
    fittingSchema.array().safeParse(part.metadata?.roomFittings).data ?? [];
  const { widthMm: w, heightMm: h } = item.finishedDims;
  const outline = part.metadata?.roomOutline as
    { xMm: number; yMm: number }[] | undefined;
  function current(pattern: RoomFitting) {
    const f = positionFitting(pattern, w, h);
    return { ...f, referenceWidth: w, referenceHeight: h };
  }
  const preview = edit
    ? Array.from({ length: Math.min(64, Math.max(0, edit.count)) }, (_, i) => ({
        x: edit.x + edit.dx * i,
        y: edit.y + edit.dy * i,
      }))
    : [];
  const study = (() => {
    if (!edit?.tilt) return;
    try {
      const other = item!.cncOps.filter(
        (o) => o.fittingId !== edit.id && o.type !== "PANEL_OUTLINE",
      );
      const ops = compileFittings(
        [edit],
        other,
        outline,
        part!.partId,
        w,
        h,
        item!.thicknessMm,
        store().draft.workshopStandards?.roomCalibration?.web ?? 4,
      );
      const n = (x: unknown) => Number(x).toFixed(3);
      return {
        text: ops
          .map(
            (o) =>
              [o.centerXMm, o.centerYMm, o.entryZMm].map(n).join(" , ") +
              " → " +
              [o.endXMm, o.endYMm, o.endZMm].map(n).join(" , "),
          )
          .join("\n"),
      };
    } catch (e) {
      return {
        error:
          e instanceof Error && e.name !== "ZodError"
            ? e.message
            : "اندازه و زاویه را بررسی کن.",
      };
    }
  })();
  const supported =
    store().draft.workshopStandards?.supportedCncExportOps?.includes(
      "AXIS_BORE",
    ) === true;
  function apply(next: RoomFitting[]) {
    try {
      const state = store();
      if (!state.draft.rows.includes(row)) throw Error("قطعه تغییر کرده است.");
      const updated = setRoomFittings(state.draft, row, part!.partId, next);
      state.updateRow(row.studioRowId, () => updated);
      set(null);
      warn("");
    } catch (e) {
      warn(e instanceof Error ? e.message : "الگوی معتبر وارد کن.");
    }
  }
  function num(
    key: "x" | "y" | "dx" | "dy" | "count" | "diameter" | "depth",
    label: string,
  ) {
    if (!edit) return null;
    const reverse =
      (key === "x" && edit.anchorX === "RIGHT") ||
      (key === "y" && edit.anchorY === "TOP");
    const center =
      (key === "x" && edit.anchorX === "CENTER") ||
      (key === "y" && edit.anchorY === "CENTER");
    const length = key === "x" ? w : h;
    const shown = reverse
      ? length - edit[key]
      : center
        ? edit[key] - length / 2
        : edit[key];
    return (
      <label>
        {reverse
          ? key === "x"
            ? "مرکز از راست"
            : "مرکز از بالا"
          : center
            ? key === "x"
              ? "آفست افقی"
              : "آفست عمودی"
            : label}
        <input
          type="number"
          dir="ltr"
          step="any"
          required
          value={Number.isFinite(shown) ? +shown.toFixed(6) : ""}
          onChange={(e) => {
            const v = e.target.valueAsNumber;
            set({
              ...edit,
              [key]: reverse ? length - v : center ? length / 2 + v : v,
            });
          }}
        />
      </label>
    );
  }
  return (
    <div className="room-fit">
      <label>
        قطعهٔ یراق
        <select
          aria-label="قطعهٔ یراق"
          value={part.partId}
          onChange={(e) => {
            choose(e.target.value);
            set(null);
            warn("");
          }}
        >
          {parts.map((p, i) => (
            <option key={p.partId} value={p.partId}>
              {i + 1} · {p.label}
            </option>
          ))}
        </select>
      </label>
      <small dir="ltr">
        {w} × {h} × {item.thicknessMm} mm
      </small>
      <svg
        viewBox={[-10, -10, w + 20, h + 20].join(" ")}
        aria-label="پیش‌نمایش سوراخ‌ها"
      >
        <g fill="#e3d3b9" stroke="#71604a" strokeWidth="2">
          {outline ? (
            <polygon
              points={outline.map((q) => q.xMm + "," + (h - q.yMm)).join(" ")}
            />
          ) : (
            <rect width={w} height={h} />
          )}
          {item.cncOps.map((op, i) =>
            op.type === "AXIS_BORE" && (!edit || op.fittingId !== edit.id) ? (
              <line
                key={"axis" + i}
                x1={Number(op.centerXMm)}
                y1={h - Number(op.centerYMm)}
                x2={Number(op.endXMm)}
                y2={h - Number(op.endYMm)}
                stroke="#004d87"
                strokeWidth={Number(op.diameterMm)}
                strokeLinecap="round"
              />
            ) : null,
          )}
          {edit?.tilt &&
            preview.map(({ x, y }, i) => {
              const a = (edit.tilt! * Math.PI) / 180,
                b = ((edit.azimuth ?? 0) * Math.PI) / 180,
                len = edit.through
                  ? item.thicknessMm * Math.tan(a)
                  : edit.depth * Math.sin(a);
              return (
                <line
                  key={"preview" + i}
                  x1={x}
                  y1={h - y}
                  x2={x + len * Math.cos(b)}
                  y2={h - y - len * Math.sin(b)}
                  stroke="#ad4400"
                  strokeWidth={edit.diameter}
                  strokeLinecap="round"
                />
              );
            })}
          {item.cncOps.map((op, i) =>
            op.type === "WINDOW_OPENING" || op.type === "RECT_CUTOUT" ? (
              <rect
                key={i}
                x={Number(op.minXMm)}
                y={h - Number(op.maxYMm)}
                width={Number(op.widthMm)}
                height={Number(op.heightMm)}
                rx={Number(op.cornerRadiusMm ?? 0)}
                fill="#e6ebef"
              />
            ) : null,
          )}
          {item.cncOps.map((op, i) =>
            op.type === "CIRCULAR_HOLE" &&
            (!edit || op.fittingId !== edit.id) ? (
              <circle
                key={i}
                cx={Number(op.centerXMm)}
                cy={h - Number(op.centerYMm)}
                r={Number(op.diameterMm) / 2}
                fill="#125ca0"
              />
            ) : null,
          )}
          {edit &&
            preview.map((p, i) =>
              Number.isFinite(p.x + p.y) && edit.diameter > 0 ? (
                <circle
                  key={i}
                  cx={p.x}
                  cy={h - p.y}
                  r={edit.diameter / 2}
                  fill="#e3530b"
                  stroke="#e3530b"
                  strokeWidth={Math.max(w, h) / 90}
                />
              ) : null,
            )}
        </g>
      </svg>
      {!!part.metadata?.doorBend && (
        <p>برای سوراخ‌کاری ابتدا خم این لنگه را بردار.</p>
      )}
      {!edit && !part.metadata?.doorBend && (
        <>
          <ProductPicker
            key={part.partId}
            row={row}
            id={part.partId}
            handle={set}
          />
          <BoardHardware row={row} selectedId={part.partId} />
          {saved.map((p) => (
            <button key={p.id} type="button" onClick={() => set(current(p))}>
              {p.name} · {p.count} سوراخ
            </button>
          ))}
          {library.length > 0 && (
            <label>
              کپی الگو از قطعه
              <select
                aria-label="کپی الگو از قطعه"
                value=""
                onChange={(e) => {
                  set({
                    ...current(library[+e.target.value]!.pattern),
                    id: createRowId("hardware"),
                  });
                  warn("");
                }}
              >
                <option disabled value="">
                  انتخاب الگو
                </option>
                {library.map((q, i) => (
                  <option value={i} key={i}>
                    {q.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button
            type="button"
            data-testid="new-fitting"
            onClick={() =>
              set({
                id: createRowId("hardware"),
                name: "دستگیره",
                x: w / 2,
                y: h / 2,
                referenceWidth: w,
                referenceHeight: h,
                dx: 0,
                dy: 0,
                count: 1,
                diameter: 5,
                through: true,
                depth: Math.min(8, item.thicknessMm - 4),
                face: "FRONT",
              })
            }
          >
            افزودن الگوی یراق
          </button>
        </>
      )}
      {edit && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            apply([...saved.filter((p) => p.id !== edit.id), edit]);
          }}
        >
          <label>
            نام یا کد یراق
            <input
              list="fit-names"
              value={edit.name}
              onChange={(e) => set({ ...edit, name: e.target.value })}
            />
          </label>
          <datalist id="fit-names">
            {names.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
          <label>
            وجه
            <select
              value={edit.face}
              onChange={(e) =>
                set({ ...edit, face: e.target.value as RoomFitting["face"] })
              }
            >
              <option value="FRONT">رو</option>
              <option value="BACK">پشت</option>
            </select>
          </label>
          <label>
            مرجع افقی
            <select
              aria-label="مرجع افقی"
              value={edit.anchorX ?? "LEFT"}
              onChange={(e) =>
                set({
                  ...edit,
                  referenceWidth: w,
                  anchorX: e.target.value as RoomFitting["anchorX"],
                })
              }
            >
              <option value="LEFT">چپ</option>
              <option value="CENTER">وسط</option>
              <option value="RIGHT">راست</option>
            </select>
          </label>
          <label>
            مرجع عمودی
            <select
              aria-label="مرجع عمودی"
              value={edit.anchorY ?? "BOTTOM"}
              onChange={(e) =>
                set({
                  ...edit,
                  referenceHeight: h,
                  anchorY: e.target.value as RoomFitting["anchorY"],
                })
              }
            >
              <option value="BOTTOM">پایین</option>
              <option value="CENTER">وسط</option>
              <option value="TOP">بالا</option>
            </select>
          </label>
          <small>
            فاصلهٔ اولین سوراخ از مرجع و گام سوراخ‌ها با تغییر ابعاد ثابت
            می‌مانند. جهت‌ها از نمای رو هستند.
          </small>
          <button
            type="button"
            onClick={() =>
              set({
                ...edit,
                anchorX:
                  edit.anchorX === "CENTER"
                    ? "CENTER"
                    : edit.anchorX === "RIGHT"
                      ? "LEFT"
                      : edit.anchorX === "LEFT"
                        ? "RIGHT"
                        : undefined,
                x: Number((w - edit.x).toFixed(3)),
                dx: -edit.dx,
                azimuth: edit.tilt
                  ? (180 - (edit.azimuth ?? 0)) % 360
                  : undefined,
              })
            }
          >
            قرینهٔ افقی
          </button>
          <button
            type="button"
            onClick={() =>
              set({
                ...edit,
                anchorY:
                  edit.anchorY === "CENTER"
                    ? "CENTER"
                    : edit.anchorY === "TOP"
                      ? "BOTTOM"
                      : edit.anchorY === "BOTTOM"
                        ? "TOP"
                        : undefined,
                y: Number((h - edit.y).toFixed(3)),
                dy: -edit.dy,
                azimuth: edit.tilt ? -(edit.azimuth ?? 0) : undefined,
              })
            }
          >
            قرینهٔ عمودی
          </button>
          {num("x", "مرکز از چپ")}
          {num("y", "مرکز از پایین")}
          {num("count", "تعداد سوراخ")}
          {num("diameter", "قطر")}
          {edit.count > 1 && (
            <>
              {num("dx", "گام افقی")}
              {num("dy", "گام عمودی")}
            </>
          )}
          <label>
            <input
              type="checkbox"
              checked={edit.through}
              onChange={(e) => set({ ...edit, through: e.target.checked })}
            />{" "}
            عبوری
          </label>
          {!edit.through && num("depth", edit.tilt ? "عمق روی محور" : "عمق")}
          <label className="room-wide">
            <input
              type="checkbox"
              data-testid="axis-mode"
              checked={edit.tilt !== undefined}
              onChange={(e) =>
                set({
                  ...edit,
                  tilt: e.target.checked ? 30 : undefined,
                  azimuth: e.target.checked ? 0 : undefined,
                })
              }
            />
            سوراخ‌کاری مایل
          </label>
          {edit.tilt !== undefined && (
            <>
              <label>
                شیب از عمود °
                <input
                  dir="ltr"
                  data-testid="axis-tilt"
                  type="number"
                  min={0.001}
                  max={89.999}
                  step="any"
                  required
                  value={Number.isFinite(edit.tilt) ? edit.tilt : ""}
                  onChange={(e) =>
                    set({ ...edit, tilt: e.target.valueAsNumber })
                  }
                />
              </label>
              <label>
                سمت از راست °
                <input
                  dir="ltr"
                  data-testid="axis-azimuth"
                  type="number"
                  min={-360}
                  max={360}
                  step="any"
                  required
                  value={Number.isFinite(edit.azimuth) ? edit.azimuth : ""}
                  onChange={(e) =>
                    set({ ...edit, azimuth: e.target.valueAsNumber })
                  }
                />
              </label>
              <small className="room-wide">
                دید از رو، سمت ۹۰° به بالا · طول محور{" "}
                {(edit.through
                  ? item.thicknessMm / Math.cos((edit.tilt * Math.PI) / 180)
                  : edit.depth
                ).toFixed(3)}{" "}
                میلی‌متر
              </small>
            </>
          )}
          <button
            type="button"
            className="room-wide"
            onClick={() =>
              set({
                ...edit,
                anchorX: "CENTER",
                anchorY: "CENTER",
                referenceWidth: w,
                referenceHeight: h,
                x: (w - edit.dx * (edit.count - 1)) / 2,
                y: (h - edit.dy * (edit.count - 1)) / 2,
              })
            }
          >
            وسط‌چین الگو
          </button>
          {edit.tilt !== undefined && (
            <div className="room-wide" data-testid="axis-review" role="status">
              {study?.error ||
                (!study ? (
                  "شیب را وارد کن."
                ) : (
                  <>
                    <small>
                      ورود و انتهای محور در قطعهٔ نهایی · پشت ورق Z=0
                    </small>
                    <pre
                      dir="ltr"
                      style={{ fontSize: 11, whiteSpace: "pre-wrap" }}
                    >
                      {study.text}
                    </pre>
                  </>
                ))}
              {!supported && (
                <p>
                  فقط پیش‌نمایش · خروجی کارگاه از محور مایل پشتیبانی نمی‌کند.
                </p>
              )}
              {study?.text && (
                <button
                  type="button"
                  data-testid="axis-note"
                  onClick={() =>
                    triggerTextDownload(
                      "axis-study.txt",
                      [
                        "پیش‌نمایش هندسی غیرقابل اجرا · ابعاد بر حسب میلی‌متر",
                        part.label,
                        edit.name,
                        edit.face,
                        edit.through ? "عبوری" : "کور",
                        "طول محور " +
                          (edit.through
                            ? item.thicknessMm /
                              Math.cos(((edit.tilt ?? 0) * Math.PI) / 180)
                            : edit.depth
                          ).toFixed(3),
                        "قطر " +
                          edit.diameter +
                          " · شیب " +
                          edit.tilt +
                          " · سمت " +
                          edit.azimuth,
                        "ورود و انتهای محور · Z صفر در پشت ورق",
                        study.text,
                      ].join("\r\n"),
                      "text/plain",
                    )
                  }
                >
                  گزارش هندسی
                </button>
              )}
            </div>
          )}
          <button
            disabled={edit.tilt !== undefined && (!supported || !study?.text)}
            className="room-primary room-apply"
          >
            ثبت الگو
          </button>
          <button
            type="button"
            onClick={() => {
              set(null);
              warn("");
            }}
          >
            انصراف
          </button>
          {saved.some((p) => p.id === edit.id) && (
            <button
              type="button"
              onClick={() => apply(saved.filter((p) => p.id !== edit.id))}
            >
              حذف الگو
            </button>
          )}
        </form>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
