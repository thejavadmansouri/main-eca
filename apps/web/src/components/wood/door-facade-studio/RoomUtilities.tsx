import React from "react";
import {
  type RoomUtility,
  utilityLabels,
  compileStudioDraftToOrderPlan,
} from "@warehouse-os/wood-engine";
import { createRowId } from "./shorthand-parser";
import { type Room, walls, checkedRoom } from "./room-model";
import { useStudioStore } from "./studio-store";
export function RoomUtilities({
  room,
  wall,
  close,
}: {
  room: Room;
  wall: number;
  close: () => void;
}) {
  const draft = useStudioStore((s) => s.draft);
  const seed = (kind: RoomUtility["kind"] = "water"): RoomUtility => {
    const round = !["boiler", "outlet"].includes(kind);
    const w = round ? 50 : kind === "boiler" ? 450 : 80;
    return {
      id: createRowId("utility"),
      kind,
      wall,
      x: 200,
      y: 220,
      z: 0,
      w,
      h: kind === "boiler" ? 800 : w,
      d: kind === "boiler" ? 300 : 50,
      round,
      gap: 0,
      cut: false,
    };
  };
  const [rows, list] = React.useState(room.utilities ?? []);
  const [u, set] = React.useState<RoomUtility>(
    () => rows.find((a) => a.wall === wall) ?? seed(),
  );
  const [message, warn] = React.useState("");
  const [endpoints, useEnds] = React.useState(false);
  const merge = (delta: Partial<RoomUtility>) => {
    set({ ...u, cut: false, ...delta });
    warn("");
  };
  function field(k: "x" | "y" | "z" | "w" | "h" | "d" | "gap", label: string) {
    const origin =
      !u.round && endpoints
        ? k === "w"
          ? u.x
          : k === "h"
            ? u.y
            : k === "d"
              ? u.z
              : undefined
        : undefined;
    const shown =
      origin === undefined ? u[k] : Math.round((origin + u[k]) * 10) / 10;
    return (
      <label>
        {origin === undefined
          ? label
          : k === "w"
            ? "انتها از ابتدای دیوار"
            : k === "h"
              ? "انتها از کف"
              : "انتها از دیوار"}
        <input
          dir="ltr"
          data-testid={"utility-" + k}
          type="number"
          required
          step={0.1}
          min={
            origin === undefined
              ? ["w", "h", "d"].includes(k)
                ? 0.1
                : 0
              : Math.round((origin + 0.1) * 10) / 10
          }
          value={Number.isNaN(shown) ? "" : shown}
          onChange={(e) => {
            const raw = e.target.valueAsNumber;
            const v =
              origin === undefined ? raw : Math.round((raw - origin) * 10) / 10;
            merge({ [k]: v, ...(k === "w" && u.round ? { h: v } : {}) });
          }}
        />
      </label>
    );
  }
  function apply(remove = false) {
    try {
      if (
        !remove &&
        u.end &&
        Math.hypot(u.x - u.end.x, u.y - u.end.y, u.z - u.end.z) < 0.1
      )
        throw Error("دو نقطهٔ مسیر باید متفاوت باشند.");
      const next = rows.filter((r) => r.id !== u.id);
      if (!remove) next.push(u);
      const plan = checkedRoom({ ...room, utilities: next }, draft.rows);
      const checked = compileStudioDraftToOrderPlan(
        { ...draft, roomPlan: plan },
        { orderId: draft.orderId ?? "room" },
      );
      const issues = checked.dfm.issues.filter(
        (i) => i.anchor.field === "utilities",
      );
      const ops = checked.bomItems.flatMap((b) =>
        b.cncOps.filter((o) => o.utility).map(() => b.partName),
      );
      useStudioStore.getState().editRoom(plan);
      list(next);
      set(remove ? (next[0] ?? seed()) : u);
      warn(
        issues.length
          ? issues.map((i) => i.message).join(" · ")
          : ops.length
            ? "بازشوهای پروژه · " + ops.join("، ")
            : "ثبت شد. برشی روی قطعه ایجاد نشد.",
      );
    } catch (e) {
      warn(e instanceof Error ? e.message : "ابعاد تأسیسات معتبر نیست.");
    }
  }
  return (
    <>
      <div className="station-line">
        <select
          aria-label="تأسیسات طرح"
          value={u.id}
          onChange={(e) => {
            set(rows.find((r) => r.id === e.target.value) ?? seed());
            warn("");
          }}
        >
          {!rows.some((r) => r.id === u.id) && (
            <option value={u.id}>مورد جدید</option>
          )}
          {rows.map((r) => (
            <option value={r.id} key={r.id}>
              {utilityLabels[r.kind]} · دیوار {r.wall + 1} · {r.x} × {r.y}
            </option>
          ))}
        </select>
        <button
          onClick={() => {
            set(seed());
            warn("");
          }}
        >
          مورد جدید
        </button>
        <button
          disabled={!rows.some((r) => r.id === u.id)}
          onClick={() => apply(true)}
        >
          حذف
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <label>
          نوع
          <select
            aria-label="نوع تأسیسات"
            value={u.kind}
            onChange={(e) => {
              const t = seed(e.target.value as RoomUtility["kind"]);
              set({ ...t, id: u.id, wall: u.wall, x: u.x, y: u.y, z: u.z });
              warn("");
            }}
          >
            {Object.entries(utilityLabels).map(([k, s]) => (
              <option value={k} key={k}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          دیوار مرجع
          <select
            aria-label="دیوار مرجع"
            value={u.wall}
            onChange={(e) => merge({ wall: +e.target.value })}
          >
            {walls(room).map((a, i) => (
              <option key={i} value={i}>
                {i + 1} · {a.len.toFixed(1)}
              </option>
            ))}
          </select>
        </label>
        {!["boiler", "outlet"].includes(u.kind) && (
          <label className="cal-toggle">
            <input
              type="checkbox"
              data-testid="utility-pipe"
              checked={!!u.end}
              onChange={(e) => {
                useEnds(false);
                const radius = u.w / 2;
                merge(
                  e.target.checked
                    ? {
                        round: true,
                        h: u.w,
                        x: u.x + radius,
                        y: u.y + radius,
                        end: { x: u.x + radius, y: u.y + radius, z: u.z + u.d },
                      }
                    : {
                        end: undefined,
                        x: Math.max(0, u.x - radius),
                        y: Math.max(0, u.y - radius),
                      },
                );
              }}
            />
            مسیر سه‌بعدی با دو نقطه
          </label>
        )}
        {field("x", u.end ? "شروع روی دیوار" : "از ابتدای دیوار")}
        {field("y", "از کف")}
        {field("z", "فاصله از دیوار")}
        {u.end
          ? (["x", "y", "z"] as const).map((key, i) => (
              <label key={key}>
                {
                  [
                    "پایان روی دیوار",
                    "ارتفاع پایان از کف",
                    "عمق پایان از دیوار",
                  ][i]
                }
                <input
                  type="number"
                  dir="ltr"
                  step={0.1}
                  required
                  min={0}
                  data-testid={"pipe-" + key}
                  value={Number.isFinite(u.end![key]) ? u.end![key] : ""}
                  onChange={(e) =>
                    merge({ end: { ...u.end!, [key]: e.target.valueAsNumber } })
                  }
                />
              </label>
            ))
          : field("d", "عمق به سمت اتاق")}
        {field("w", u.round ? "قطر" : "طول افقی")}
        {!u.round && field("h", "ارتفاع")}
        {field("gap", "حریم هر طرف")}
        {!u.end && (
          <label className="cal-toggle">
            <input
              type="checkbox"
              data-testid="utility-round"
              checked={u.round}
              disabled={u.kind === "boiler"}
              onChange={(e) =>
                merge({
                  round: e.target.checked,
                  h: e.target.checked ? u.w : u.h,
                  cut: false,
                })
              }
            />
            مقطع گرد عمود بر دیوار
          </label>
        )}
        {!u.round && (
          <label className="cal-toggle">
            <input
              type="checkbox"
              data-testid="utility-ends"
              checked={endpoints}
              onChange={(e) => useEnds(e.target.checked)}
            />
            ورود مختصات انتهای محدوده
          </label>
        )}
        {u.end ? (
          <p className="cal-wide">
            مختصات محور لوله، میلی‌متر · طول{" "}
            {Math.hypot(u.x - u.end.x, u.y - u.end.y, u.z - u.end.z).toFixed(1)}{" "}
            · حریم و دو سر گرد در کنترل تداخل لحاظ می‌شوند.
          </p>
        ) : (
          <p className="cal-wide">
            مبدأ، گوشهٔ پایین چپ محدوده است.{" "}
            {u.round
              ? "برای مسیر موازی دیوار، تیک مقطع گرد را بردار."
              : "هر بخش مستقیم را جداگانه از مختصات کمتر به بیشتر ثبت کن. تغییر مبدأ، کل محدوده را جابه‌جا می‌کند."}
          </p>
        )}
        <label className="cal-toggle">
          <input
            data-testid="utility-cut"
            type="checkbox"
            checked={u.cut}
            disabled={u.kind === "boiler"}
            onChange={(e) => merge({ cut: e.target.checked })}
          />
          تأیید بازشو روی پشت‌بند در محدودهٔ تداخل
        </label>
        <div className="cal-actions cal-wide">
          <button
            className="room-primary"
            data-testid="utility-apply"
            type="submit"
          >
            ثبت تأسیسات
          </button>
          <span />
          <button type="button" onClick={close}>
            بستن
          </button>
        </div>
      </form>
      <div className="cal-note" role="status">
        {message ||
          "خطای تداخل مانع خروجی تولید می‌شود. پکیج فقط محدودهٔ اشغال را مشخص می‌کند."}
      </div>
    </>
  );
}
