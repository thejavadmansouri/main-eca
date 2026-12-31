import React from "react";
import { readVolume, tapered } from "./solid-envelope";
import { placeVolume, shapeBody, fitCabinet } from "./volume-body";
import { type Room, formOf } from "./room-model";
import { useStudioStore } from "./studio-store";
export function RoomVolume({
  room,
  wall,
  done,
}: {
  room: Room;
  wall: number;
  done: (id: string) => void;
}) {
  const draft = useStudioStore((s) => s.draft);
  const [values, set] = React.useState({
    width: 1200,
    height: 1800,
    bl: 620,
    br: 550,
    tl: 420,
    tr: 380,
    gap: 2,
    count: 3,
    start: 0,
    bottom: 0,
    setback: 0,
  });
  const [target, changeTarget] = React.useState("");
  const cabinets = React.useMemo(
    () =>
      draft.rows.filter((r) => r.kind === "PARAMETRIC_ASSEMBLY" && formOf(r)),
    [draft.rows],
  );
  const current = cabinets.find((r) => r.studioRowId === target);
  const [mode, select] = React.useState("corners");
  const [data, load] = React.useState<ArrayBuffer>();
  const [error, warn] = React.useState("");
  const [pick, choose] = React.useState(0);
  const [busy, work] = React.useState(false);
  const token = React.useRef(0);
  const { width, height, bl, br, tl, tr, gap, count, start, bottom, setback } =
    values;
  const shape = React.useMemo(() => {
    try {
      const volume =
        mode === "corners"
          ? tapered(width, height, [bl, br, tr, tl])
          : data
            ? readVolume(data, mode === "z")
            : undefined;
      if (!volume)
        return { message: "فایل بستهٔ STL بر حسب میلی‌متر انتخاب کن." };
      const body = current
        ? fitCabinet(volume, gap, draft, current)
        : shapeBody(volume, gap, count, draft);
      return { body, volume };
    } catch (e) {
      return { message: e instanceof Error ? e.message : "هندسه معتبر نیست." };
    }
  }, [width, height, bl, br, tl, tr, gap, count, draft, mode, data, current]);
  const body = shape.body;
  const panel = body?.panels[pick] ?? body?.panels[0];
  function input(key: keyof typeof values, label: string) {
    return (
      <label>
        {label}
        <input
          data-testid={"volume-" + key}
          dir="ltr"
          type="number"
          required
          min={0}
          step={key === "count" ? 1 : 0.1}
          value={Number.isFinite(values[key]) ? values[key] : ""}
          onChange={(e) => {
            warn("");
            set({ ...values, [key]: e.target.valueAsNumber });
          }}
        />
      </label>
    );
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!body || busy) return;
        try {
          const store = useStudioStore.getState();
          if (store.draft !== draft) throw Error("طرح تغییر کرده است.");
          const next = placeVolume(
            body,
            room,
            draft,
            wall,
            start,
            bottom,
            setback,
          );
          store.editRoom(next.plan, next.row);
          done(next.row.studioRowId);
        } catch (e) {
          warn(e instanceof Error ? e.message : "جای‌گذاری نامعتبر است.");
        }
      }}
    >
      <label>
        حجم مرجع
        <select
          data-testid="volume-source"
          value={mode}
          onChange={(e) => {
            select(e.target.value);
            warn("");
          }}
        >
          <option value="corners">عمق چهار گوشه</option>
          <option value="z">STL · ارتفاع Z</option>
          <option value="y">STL · ارتفاع Y</option>
        </select>
      </label>
      {cabinets.length > 0 && (
        <label className="cal-wide">
          بدنه
          <select
            data-testid="volume-target"
            value={target}
            onChange={(e) => {
              changeTarget(e.target.value);
              warn("");
            }}
          >
            <option value="">جدید · برش مطابق حجم</option>
            {cabinets.map((c, i) => (
              <option value={c.studioRowId} key={c.studioRowId}>
                {i + 1} · تغییر ابعاد {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!current && (
        <label>
          برش قطعه
          <select
            data-testid="volume-section"
            value={panel ? body!.panels.indexOf(panel) : 0}
            onChange={(e) => choose(+e.target.value)}
          >
            {body?.panels.map((p, i) => (
              <option key={i} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {panel && (
        <svg
          className="cal-wide"
          style={{ height: 148, width: "100%", background: "#eef2f5" }}
          viewBox={[-25, -25, panel.length + 50, panel.max + 50].join(" ")}
          aria-label="مرز قطعه در ورق خام"
        >
          <rect
            x={0}
            y={0}
            width={panel.length}
            height={panel.max}
            stroke="#677986"
            strokeDasharray="12 10"
            strokeWidth={3}
            fill="#fff"
          />
          <polygon
            points={panel.path
              .map((p) => p.xMm + "," + (panel.max - p.yMm))
              .join(" ")}
            fill="#c2dce8"
            stroke="#16577b"
            strokeWidth={4}
          />
        </svg>
      )}
      {panel && (
        <small className="cal-wide">
          عمق قطعه از {panel.min} تا {panel.max} میلی‌متر ·{" "}
          {body!.panels.length} صفحهٔ افقی و جانبی
        </small>
      )}
      {mode === "corners" ? (
        <>
          {input("width", "عرض حجم")}
          {input("height", "ارتفاع حجم")}
          {input("tl", "عمق بالا چپ")}
          {input("tr", "عمق بالا راست")}
          {input("bl", "عمق پایین چپ")}
          {input("br", "عمق پایین راست")}
        </>
      ) : (
        <label className="cal-wide">
          حجم بسته، حداکثر ۴۰ هزار مثلث
          <input
            type="file"
            accept=".stl"
            data-testid="volume-stl"
            onChange={async (e) => {
              const file = e.target.files?.[0],
                seq = ++token.current;
              load(undefined);
              warn("");
              work(true);
              try {
                if (!file || file.size > 12 * 1024 * 1024)
                  throw Error("فایل STL تا ۱۲ مگابایت انتخاب کن.");
                const data = await file.arrayBuffer();
                if (seq === token.current) load(data);
              } catch {
                if (seq === token.current)
                  warn("فایل STL تا ۱۲ مگابایت انتخاب کن.");
              } finally {
                if (seq === token.current) work(false);
              }
            }}
          />
        </label>
      )}
      {!current && input("count", "تعداد طبقه")}
      {input("gap", "لقی از حجم")}
      {input("start", "شروع حجم روی دیوار")}
      {input("bottom", "ارتفاع حجم از کف")}
      {input("setback", "فاصلهٔ حجم از دیوار")}
      <small>
        {current
          ? "یونیت انتخابی با حفظ نما و تقسیمات در بخش مستطیلی حجم بازسازی می‌شود."
          : "پشت صاف، جلوی باز · ابعاد و مرز برش قطعات در پروژه ذخیره می‌شوند."}
      </small>
      <div
        role="status"
        className="cal-wide cal-note"
        data-testid="volume-status"
      >
        {error ||
          shape.message ||
          (body &&
            "ابعاد بدنه · " +
              [body.frame.w, body.frame.h, body.totalDepth]
                .map((n) => n.toFixed(1))
                .join(" × ") +
              " میلی‌متر")}
      </div>
      <div className="cal-actions cal-wide">
        <button
          data-testid="volume-apply"
          type="submit"
          disabled={busy || !body}
          className="room-primary"
        >
          {current ? "بازسازی یونیت" : "ساخت بدنه"}
        </button>
      </div>
    </form>
  );
}
