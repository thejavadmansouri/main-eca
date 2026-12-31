import React from "react";
import { cafeDefaults, curves, type Bay } from "./room-model";
export function RoomCafe({
  bay,
  patch,
}: {
  bay: Bay;
  patch: (p: Partial<Bay>) => void;
}) {
  const [selected, set] = React.useState(1);
  const index = Math.min(Math.max(1, bay.drawers || 1), selected);
  const curve = bay.drawerCurves?.[index];
  const cafe = bay.cafe;
  function shape(kind: keyof typeof curves, rise = 40) {
    const drawerCurves = { ...bay.drawerCurves };
    if (kind === "FLAT") delete drawerCurves[index];
    else drawerCurves[index] = { kind, riseMm: rise };
    patch({ drawerCurves });
  }
  function field(
    k: "rise" | "upper" | "stack" | "rackDepth" | "rackWidth",
    label: string,
  ) {
    return (
      cafe && (
        <label>
          {label}
          <input
            type="number"
            step="0.1"
            dir="ltr"
            min="0.1"
            value={cafe[k]}
            onChange={(e) => patch({ cafe: { ...cafe, [k]: +e.target.value } })}
          />
        </label>
      )
    );
  }
  return (
    <>
      <label>
        پیشانی از پایین
        <select
          aria-label="پیشانی از پایین"
          value={index}
          onChange={(e) => set(+e.target.value)}
        >
          {Array.from(
            { length: Math.min(6, Math.max(bay.drawers || 1, 1)) },
            (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ),
          )}
        </select>
      </label>
      <label>
        فرم پیشانی
        <select
          aria-label="فرم پیشانی"
          value={curve?.kind ?? "FLAT"}
          onChange={(e) => shape(e.target.value as keyof typeof curves)}
        >
          {Object.entries(curves).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      {curve && (
        <label>
          شعاع یا خیز
          <input
            aria-label="شعاع پیشانی"
            type="number"
            min={0.1}
            step={0.1}
            value={curve.riseMm}
            dir="ltr"
            onChange={(e) => shape(curve.kind, +e.target.value)}
          />
        </label>
      )}
      <label className="cal-wide">
        <input
          type="checkbox"
          checked={!!cafe}
          onChange={(e) =>
            patch({ cafe: e.target.checked ? cafeDefaults() : undefined })
          }
        />{" "}
        قاب و طبقات کافی‌بار
      </label>
      {cafe && (
        <>
          {field("stack", "ارتفاع بخش کشو")}
          {field("upper", "زیر طبقه از کف داخلی")}
          <label>
            فرم قاب بالا
            <select
              aria-label="فرم قاب بالا"
              value={cafe.style}
              onChange={(e) =>
                patch({
                  cafe: { ...cafe, style: e.target.value as typeof cafe.style },
                })
              }
            >
              <option value="SCOOP">هلال</option>
              <option value="ELLIPSE">هلال معکوس</option>
              <option value="ROUND">گوشه‌گرد</option>
            </select>
          </label>
          {field("rise", "خیز یا شعاع قاب")}
          <label className="cal-wide">
            <input
              type="checkbox"
              checked={cafe.rack}
              onChange={(e) =>
                patch({ cafe: { ...cafe, rack: e.target.checked } })
              }
            />{" "}
            جاگیلاسی زیر طبقه
          </label>
          {cafe.rack && (
            <>
              {field("rackWidth", "عرض جاگیلاسی")}
              {field("rackDepth", "عمق جاگیلاسی")}
            </>
          )}
        </>
      )}
    </>
  );
}
