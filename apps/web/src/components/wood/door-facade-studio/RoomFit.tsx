import React from "react";
import type { Pair, Polygon } from "polygon-clipping";
import { boardRegion, regionPath } from "./panel-boolean";
import { panelBox } from "./panel-layout";
import {
  type Room,
  type Kind,
  defaults,
  kinds,
  roomUnit,
  walls,
  unitDims,
} from "./room-model";
import { limits } from "./room-inscribe";
import { fitUnit } from "./room-fit";
import { useStudioStore, isPartOrLayerLocked } from "./studio-store";
const initial = "0,0  1600,0  1600,1800  1200,2350  400,2350  0,1800";
function read(text: string): Polygon {
  const raw = text
    .trim()
    .replace(/[۰-۹]/g, (x) => String(x.charCodeAt(0) - 1776))
    .replace(/[،]/g, ",");
  const points: Pair[] = raw
    ? raw.split(/\s+/).map((pair) => {
        const [x, y, z] = pair.split(",");
        if (!x || !y || z !== undefined || !Number.isFinite(+x + +y))
          throw Error("هر نقطه را به شکل x,y بنویس.");
        return [+x, +y] as Pair;
      })
    : [];
  return [points];
}
export function RoomFit({
  room,
  wall,
  selected,
  done,
}: {
  room: Room;
  wall: number;
  selected: string;
  done: (id: string) => void;
}) {
  const draft = useStudioStore((s) => s.draft);
  const units = draft.rows.filter(
    (r) =>
      r.kind === "PARAMETRIC_ASSEMBLY" &&
      r.spec.overallDimsMm &&
      !r.hiddenInScene,
  );
  const [unit, pick] = React.useState(
    units.find((r) => r.studioRowId === selected)?.studioRowId ?? "base",
  );
  const row = units.find((r) => r.studioRowId === unit);
  const prior = room.placements.find((p) => p.rowId === unit);
  const [source, choose] = React.useState(prior?.fit ? "saved" : "draw");
  const [align, alignTo] = React.useState(prior?.fit ? 2 : -1);
  const [text, change] = React.useState(initial);
  const [gap, clearance] = React.useState(prior?.fit?.gap ?? 5);
  const [depth, setback] = React.useState(prior?.setback ?? 0);
  const [x, left] = React.useState(0),
    [y, bottom] = React.useState(0);
  const [w, width] = React.useState(800),
    [h, height] = React.useState(840);
  const [error, warn] = React.useState("");
  const forms = React.useMemo(
    () =>
      draft.rows.flatMap((r) => {
        if (!panelBox(r)) return [];
        const poly = boardRegion(r);
        return [poly, ...poly.slice(1).map((loop) => [loop])].map(
          (loops, i) => ({
            id: r.studioRowId + "-" + i,
            loops,
            title: (r.label || "پنل") + (i ? " · بازشو " + i : ""),
          }),
        );
      }),
    [draft.rows],
  );
  const edge = walls(room)[wall]!;
  const shape = React.useMemo(() => {
    try {
      if (source === "saved" && prior?.fit) return { loops: prior.fit.loops };
      const raw =
        source === "draw"
          ? read(text)
          : forms.find((f) => f.id === source)!.loops;
      const l = limits(raw[0]!);
      const dx = source === "draw" ? 0 : l.left,
        dy = source === "draw" ? 0 : l.low;
      const loops: Polygon = raw.map((loop) =>
        loop.map(([a, b]) => [a + x - dx, b + y - dy]),
      );
      return { loops };
    } catch (e) {
      return { message: e instanceof Error ? e.message : "فرم را انتخاب کن." };
    }
  }, [forms, source, prior, text, x, y]);
  const result = React.useMemo(() => {
    try {
      if (!shape.loops || shape.loops[0]!.length < 3)
        throw Error(shape.message || "حداقل سه نقطه انتخاب کن.");
      if (![gap, depth, x, y].every((n) => Number.isFinite(n) && n >= 0))
        throw Error("اندازه‌ها را بررسی کن.");
      const form = row ? undefined : defaults(unit as Kind);
      const candidate =
        row ?? roomUnit({ ...form!, width: w, height: h }, draft);
      return {
        fit: fitUnit(
          draft,
          room,
          wall,
          candidate,
          shape.loops,
          gap,
          depth,
          align,
        ),
      };
    } catch (e) {
      return { message: e instanceof Error ? e.message : "موقعیت معتبر نیست." };
    }
  }, [draft, room, wall, row, unit, w, h, gap, depth, shape, x, y, align]);
  const fit = result.fit;
  function input(
    label: string,
    key: string,
    n: number,
    set: (v: number) => void,
  ) {
    return (
      <label>
        {label}
        <input
          type="number"
          required
          step={0.1}
          min={0}
          data-testid={"fit-" + key}
          dir="ltr"
          value={Number.isFinite(n) ? n : ""}
          onChange={(e) => set(e.target.valueAsNumber)}
        />
      </label>
    );
  }
  function submit() {
    if (!fit) return;
    try {
      const store = useStudioStore.getState();
      if (store.draft !== draft) throw Error("طرح تغییر کرده است.");
      store.editRoom(fit.plan, row ? undefined : fit.row);
      done(fit.row.studioRowId);
    } catch (e) {
      warn(String(e));
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label>
        مرز در نمای دیوار {wall + 1}
        <select
          data-testid="fit-source"
          value={source}
          onChange={(e) => {
            choose(e.target.value);
            alignTo(e.target.value === "saved" ? 2 : -1);
            left(0);
            bottom(0);
          }}
        >
          <option value="draw">ترسیم با کلیک یا مختصات</option>
          {prior?.fit && <option value="saved">مرز ذخیره‌شده</option>}
          {forms.map((f) => (
            <option key={f.id} value={f.id}>
              {f.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        یونیت
        <select
          data-testid="fit-kind"
          value={unit}
          onChange={(e) => {
            const v = e.target.value;
            pick(v);
            const p = room.placements.find((a) => a.rowId === v);
            setback(p?.setback ?? 0);
            alignTo(p?.fit ? 2 : -1);
            if (p?.fit) {
              choose("saved");
              clearance(p.fit.gap);
            } else if (source === "saved") choose("draw");
            if (v in kinds) {
              const f = defaults(v as Kind);
              alignTo(v === "upper" || v === "shelf" ? 1 : -1);
              width(f.width);
              height(f.height);
            }
          }}
        >
          {Object.entries(kinds).map(([k, name]) => (
            <option key={k} value={k}>
              جدید · {name}
            </option>
          ))}
          {units.map((u, i) => (
            <option key={u.studioRowId} value={u.studioRowId}>
              {i + 1} · {u.label} · {unitDims(u).width} × {unitDims(u).height}
            </option>
          ))}
        </select>
      </label>
      <svg
        className="cal-wide"
        data-testid="fit-preview"
        style={{
          width: "100%",
          height: 180,
          background: "#edf1f5",
          cursor: source === "draw" ? "crosshair" : "default",
          touchAction: "none",
        }}
        viewBox={`0 ${-edge.height} ${edge.len} ${edge.height}`}
        onClick={(e) => {
          if (source !== "draw") return;
          const m = e.currentTarget.getScreenCTM();
          if (!m) return;
          const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            m.inverse(),
          );
          if (p.x < 0 || p.x > edge.len || p.y > 0 || p.y < -edge.height)
            return;
          const s = Math.round(p.x - x) + "," + Math.round(-p.y - y);
          change((t) => (t === initial ? s : (t + " " + s).trim()));
        }}
      >
        <rect
          x={0}
          y={-edge.height}
          width={edge.len}
          height={edge.height}
          fill="white"
          stroke="#81909d"
          strokeWidth="8"
        />
        {room.placements
          .filter((p) => p.wall === wall && p.rowId !== unit)
          .map((p) => {
            const u = units.find((r) => r.studioRowId === p.rowId);
            if (!u) return null;
            const d = unitDims(u);
            return (
              <rect
                key={p.rowId}
                x={p.start}
                y={-p.bottom - d.height}
                width={d.width}
                height={d.height}
                fill="#bac5cf"
              />
            );
          })}
        {shape.loops && (
          <>
            <path
              d={regionPath(shape.loops)}
              fill="#1697a222"
              fillRule="evenodd"
              stroke="#16636d"
              strokeWidth={edge.height / 180}
            />
            {shape.loops[0]!.length < 3 &&
              shape.loops[0]!.map(([a, b], i) => (
                <circle
                  key={i}
                  cx={a}
                  cy={-b}
                  r={edge.height / 75}
                  fill="#105fa3"
                />
              ))}
          </>
        )}
        {fit && (
          <rect
            data-testid="fit-rect"
            x={fit.pos.start}
            y={-fit.pos.bottom - fit.height}
            width={fit.width}
            height={fit.height}
            stroke="#1260a8"
            strokeWidth={edge.height / 180}
            fill="#297bb964"
          />
        )}
      </svg>
      {source === "draw" && (
        <div className="cal-wide station-line">
          <input
            aria-label="مختصات مرز"
            data-testid="fit-points"
            dir="ltr"
            style={{ flex: 1 }}
            value={text}
            onChange={(e) => change(e.target.value)}
          />
          <button
            type="button"
            onClick={() =>
              change((t) => t.trim().split(/\s+/).slice(0, -1).join(" "))
            }
          >
            حذف نقطه
          </button>
          <button type="button" onClick={() => change("")}>
            پاک کردن
          </button>
        </div>
      )}
      {source !== "saved" && (
        <>
          {input("فاصلهٔ فرم از ابتدای دیوار", "x", x, left)}
          {input("ارتفاع مبدأ فرم", "y", y, bottom)}
        </>
      )}
      {!row && (
        <>
          {input("عرض یونیت", "width", w, width)}
          {input("ارتفاع یونیت", "height", h, height)}
        </>
      )}
      <label className="cal-wide">
        تراز در فرم
        <select
          data-testid="fit-align"
          value={align}
          onChange={(e) => alignTo(+e.target.value)}
        >
          {prior?.fit && source === "saved" && (
            <option value={2}>موقعیت فعلی</option>
          )}
          <option value={-1}>پایین</option>
          <option value={0}>وسط</option>
          <option value={1}>بالا</option>
        </select>
      </label>
      {input("لقی دور یونیت", "gap", gap, clearance)}
      {input("فاصلهٔ یونیت از دیوار", "depth", depth, setback)}
      <div className="cal-wide cal-note" role="status">
        {error ||
          result.message ||
          (fit &&
            "از ابتدای دیوار " +
              fit.pos.start.toFixed(2) +
              " · از کف " +
              fit.pos.bottom.toFixed(2) +
              " میلی‌متر")}
      </div>
      <div className="cal-wide cal-actions">
        <button
          type="submit"
          className="room-primary"
          data-testid="fit-apply"
          disabled={!fit}
        >
          جای‌گذاری
        </button>
        {prior?.fit && !isPartOrLayerLocked(draft, unit) && (
          <button
            type="button"
            onClick={() => {
              useStudioStore.getState().editRoom({
                ...room,
                placements: room.placements.map((p) =>
                  p.rowId === unit ? { ...p, fit: undefined } : p,
                ),
              });
              done(unit);
            }}
          >
            آزادسازی مرز
          </button>
        )}
        <span>مرز به‌صورت الگوی ثابت ذخیره می‌شود.</span>
      </div>
    </form>
  );
}
