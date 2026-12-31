import React from "react";
import { walls, fixtures, checkedRoom, type Room } from "./room-model";
import {
  wallEdit,
  updateWall,
  splitWall,
  removeWall,
  type WallEdit,
} from "./room-walls";
import { useStudioStore } from "./studio-store";

const mm = (n: number) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: 1 });
const rounded = (n: number) => Number(n.toFixed(4));
export function RoomWalls({
  room,
  wall,
  apply,
}: {
  room: Room;
  wall: number;
  apply: (next: Room, i: number) => void;
}) {
  const rows = useStudioStore((s) => s.draft.rows);
  const [base, stage] = React.useState(room),
    [index, select] = React.useState(wall);
  const [data, edit] = React.useState(() => wallEdit(room, wall));
  const [distance, split] = React.useState(Math.round(data.length / 2));
  const [issue, warn] = React.useState("");
  const error = (e: unknown) =>
    e instanceof Error ? e.message : "ابعاد را بررسی کن.";
  function preview() {
    try {
      return { plan: updateWall(base, index, data), problem: "" };
    } catch (e) {
      return { plan: base, problem: error(e) };
    }
  }
  const { plan, problem } = preview(),
    edges = walls(plan);
  const parts = fixtures(base, rows),
    attached = parts.filter((f) => f.wall === index);
  const bound = (axis: "x" | "y") => plan.points.map((p) => p[axis]);
  const x = Math.min(...bound("x")),
    y = Math.min(...bound("y")),
    w = Math.max(...bound("x")) - x,
    h = Math.max(...bound("y")) - y;
  const scale = Math.max(w, h, 100) / 34,
    pad = 4 * scale;
  function show(next: Room, i: number) {
    stage(next);
    select(i);
    edit(wallEdit(next, i));
    split(Math.round(walls(next)[i]!.len / 2));
  }
  function action(
    kind: "select" | "split" | "merge" | "remove" | "save",
    i = index,
  ) {
    try {
      warn("");
      if (problem) throw Error(problem);
      if (kind === "select") show(plan, i);
      else if (kind === "split")
        show(splitWall(plan, rows, index, distance), index + 1);
      else if (kind === "save") apply(checkedRoom(plan, rows), index);
      else {
        const result = removeWall(plan, rows, index, kind === "merge");
        show(result.room, result.wall);
      }
    } catch (e) {
      warn(error(e));
    }
  }
  function field(
    key: Exclude<keyof WallEdit, "name" | "anchor">,
    label: string,
    min?: number,
    max?: number,
  ) {
    return (
      <label>
        {label}
        <input
          required
          data-testid={"wall-" + key}
          type="number"
          dir="ltr"
          min={min}
          max={max}
          step="any"
          value={Number.isFinite(data[key]) ? rounded(data[key]) : ""}
          onChange={(e) => {
            warn("");
            edit({ ...data, [key]: e.currentTarget.valueAsNumber });
          }}
        />
      </label>
    );
  }
  return (
    <form
      className="wall-form"
      onSubmit={(e) => {
        e.preventDefault();
        action("save");
      }}
    >
      <section className="wall-map">
        <label>
          دیوار
          <select
            data-testid="wall-index"
            value={index}
            onChange={(e) => action("select", +e.target.value)}
          >
            {edges.map((a, i) => (
              <option value={i} key={i}>
                {mm(i + 1)} · {a.name || "دیوار"} · {mm(a.len)} mm
              </option>
            ))}
          </select>
        </label>
        <svg
          role="img"
          aria-label="پیش‌نمایش دیوارها"
          viewBox={[x - pad, y - pad, w + 2 * pad, h + 2 * pad].join(" ")}
          direction="ltr"
        >
          <polygon
            points={plan.points.map((p) => p.x + "," + p.y).join(" ")}
            fill="#fff"
          />
          {edges.map((a, i) => {
            const mid = a.at(a.len / 2, -1.8 * scale),
              active = i === index;
            if (!a.len) return null;
            return (
              <g
                key={i}
                onClick={() => action("select", i)}
                style={{ cursor: "pointer" }}
              >
                <title>
                  {a.name || "دیوار " + mm(i + 1)} · {mm(a.len)}
                </title>
                <line
                  x1={a.p.x}
                  y1={a.p.y}
                  x2={a.end.x}
                  y2={a.end.y}
                  stroke={active ? "#006dc4" : "#667787"}
                  strokeWidth={scale * (active ? 0.65 : 0.36)}
                />
                <line
                  x1={a.p.x}
                  y1={a.p.y}
                  x2={a.end.x}
                  y2={a.end.y}
                  stroke="transparent"
                  strokeWidth={scale * 2}
                />
                <text
                  x={mid.x}
                  y={mid.y}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={scale * 1.95}
                  fill={active ? "#0057ac" : "#2e4054"}
                >
                  {mm(i + 1)}
                </text>
                {active && (
                  <circle
                    cx={a.p.x}
                    cy={a.p.y}
                    r={scale * 0.78}
                    fill="#006dc4"
                  />
                )}
                {active && distance > 0 && distance < a.len && (
                  <circle
                    cx={a.at(distance).x}
                    cy={a.at(distance).y}
                    r={scale * 0.54}
                    fill="#cb5900"
                  />
                )}
              </g>
            );
          })}
        </svg>
        <div>
          {mm(attached.filter((f) => f.row).length)} یونیت ·{" "}
          {mm(attached.filter((f) => !f.row).length)} بازشو و ستون ·{" "}
          {mm(base.utilities?.filter((u) => u.wall === index).length ?? 0)}{" "}
          تأسیسات
        </div>
        <p>
          نقطهٔ آبی ابتدای دیوار و نارنجی محل تقسیم است. اندازه‌ها به میلی‌متر و
          زاویه از سمت راست، ساعت‌گرد است.
        </p>
      </section>
      <section className="wall-fields">
        <label className="cal-wide">
          نام دیوار
          <input
            data-testid="wall-name"
            maxLength={40}
            placeholder={"دیوار " + mm(index + 1)}
            value={data.name}
            onChange={(e) => edit({ ...data, name: e.target.value })}
          />
        </label>
        {field("length", "طول", 100, 50000)}
        {field("angle", "زاویه (درجه)")}
        {field("height", "ارتفاع", 100, room.height)}
        {field("thickness", "ضخامت", 1, 1500)}
        <label>
          نقطهٔ ثابت
          <select
            value={data.anchor}
            onChange={(e) =>
              edit({ ...data, anchor: e.target.value as WallEdit["anchor"] })
            }
          >
            <option value="start">ابتدا</option>
            <option value="end">انتها</option>
          </select>
        </label>
        {field("offset", "جابه‌جایی به داخل")}
        <label>
          از ابتدای دیوار
          <input
            type="number"
            dir="ltr"
            step="any"
            data-testid="wall-distance"
            value={Number.isFinite(distance) ? distance : ""}
            onChange={(e) => split(e.currentTarget.valueAsNumber)}
          />
        </label>
        <button
          type="button"
          data-testid="wall-split"
          onClick={() => action("split")}
        >
          تقسیم دیوار
        </button>
        <button
          type="button"
          data-testid="wall-merge"
          onClick={() => action("merge")}
        >
          ادغام با بعدی
        </button>
        <button
          type="button"
          data-testid="wall-remove"
          onClick={() => action("remove")}
        >
          حذف دیوار
        </button>
      </section>
      {(issue || problem) && (
        <div role="alert" className="cal-wide">
          {issue || problem}
        </div>
      )}
      <div className="cal-actions cal-wide">
        <button
          type="button"
          onClick={() => {
            show(room, wall);
            warn("");
          }}
        >
          بازنشانی
        </button>
        <span />
        <button className="room-primary" data-testid="wall-save">
          ثبت دیوارها
        </button>
      </div>
    </form>
  );
}
