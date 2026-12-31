"use client";
import { usePendingForm } from "./room-pending";
import * as React from "react";
import { surfaceStl } from "./room-surface";
import { triggerTextDownload } from "../test-blum/sheet-dxf-exporter";
import {
  compoundDoor,
  folding,
  developDoor,
  type StudioRow,
  type DoorBend,
  type DoorMechanism,
  type RoomFitting,
} from "@warehouse-os/wood-engine";
import { assemblyOf } from "./board-furniture";
import { useStudioStore } from "./studio-store";
import {
  mechanismFor,
  motions,
  angular,
  updateMovingPart,
} from "./room-motion";
import {
  fitRunner,
  attachProduct,
  products,
  type Product,
  handleTemplate,
} from "./room-products";
import { createRowId } from "./shorthand-parser";
export function Mechanisms({
  row,
  preview,
}: {
  row: StudioRow;
  preview: (id: string) => void;
}) {
  const parts = assemblyOf(row).parts.filter(
    (p) => p.semanticRole === "DOOR" || p.semanticRole === "DRAWER_FRONT",
  );
  const [id, choose] = React.useState("");
  const p = parts.find((p) => p.partId === id) ?? parts[0];
  if (!p) return <p>ابتدا به یکی از دهانه‌ها در یا کشو اضافه کن.</p>;
  return (
    <div className="room-fit">
      <label>
        جزء متحرک
        <select
          aria-label="جزء متحرک"
          value={p.partId}
          onChange={(e) => {
            choose(e.target.value);
            preview(e.target.value);
          }}
        >
          {parts.map((q, i) => (
            <option key={q.partId} value={q.partId}>
              {i + 1} · {q.label}
            </option>
          ))}
        </select>
      </label>
      <MotionForm
        row={row}
        preview={preview}
        id={p.partId}
        key={JSON.stringify([p.partId, p.metadata, p.dimsMm])}
      />
    </div>
  );
}
function MotionForm({
  row,
  preview,
  id,
}: {
  row: StudioRow;
  preview: (id: string) => void;
  id: string;
}) {
  const p = assemblyOf(row).parts.find((q) => q.partId === id)!;
  const drawer = p.semanticRole === "DRAWER_FRONT";
  const [motion, set] = React.useState(() => mechanismFor(p));
  const [bend, form] = React.useState<DoorBend | undefined>(
    p.metadata?.doorBend as DoorBend | undefined,
  );
  const [error, warn] = React.useState("");
  const initial = React.useRef(JSON.stringify([motion, bend]));
  usePendingForm(initial.current !== JSON.stringify([motion, bend]));
  const material =
    useStudioStore(
      (s) =>
        s.compiledPlan.rows
          .find((r) => r.studioRowId === row.studioRowId)
          ?.bomItems.find((b) => b.partKey === p.partKey)?.materialId,
    ) ??
    p.materialId ??
    "";
  const others = assemblyOf(row).parts.filter(
    (t) => t.semanticRole === "DOOR" && t.partId !== id,
  );
  const { widthMm: w, heightMm: h, thicknessMm: t } = p.dimsMm;
  let sheet,
    compound,
    problem = "";
  const [stock, resize] = React.useState(() => ({
    width: bend?.stock?.width ?? 0,
    height: bend?.stock?.height ?? 0,
  }));
  const double = bend?.crossRise !== undefined;
  const [inward, invert] = React.useState((bend?.crossRise ?? 0) < 0);

  if (bend)
    try {
      if (double) compound = compoundDoor(w, h, t, bend, material);
      else sheet = developDoor(w, t, bend);
    } catch (e) {
      problem = (e as Error).message;
    }
  const product = p.metadata?.roomProduct as Product | undefined;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const state = useStudioStore.getState();
          if (!state.draft.rows.includes(row))
            throw Error("یونیت تغییر کرده است.");
          if (!Number.isFinite(motion.amount) || motion.amount <= 0)
            throw Error("مقدار بازشو باید مثبت باشد.");
          const updated = updateMovingPart(state.draft, row, id, {
            roomMotion: motion,
            doorBend: bend,
          });
          state.updateRow(row.studioRowId, () => updated);
          preview(id);
          warn("");
        } catch (e) {
          warn((e as Error).message);
        }
      }}
    >
      <label>
        مکانیزم
        <select
          aria-label="مکانیزم"
          value={motion.mode}
          onChange={(e) => {
            const mode = e.target.value as DoorMechanism["mode"];
            set({
              mode,
              amount: angular(mode) ? 90 : mode === "FIXED" ? 1 : 300,
              ...(folding(mode)
                ? {
                    partnerId:
                      others.find(
                        (q) =>
                          q.localTransformMm.xMm *
                            (mode === "FOLD_LEFT" ? 1 : -1) >
                          p.localTransformMm.xMm *
                            (mode === "FOLD_LEFT" ? 1 : -1),
                      )?.partId ?? others[0]?.partId,
                  }
                : mode === "PARALLEL"
                  ? { arm: Math.min(220, Math.max(40, Math.floor(h * 0.55))) }
                  : {}),
            });
          }}
        >
          {Object.entries(motions).map(([key, label]) =>
            key === "FIXED" || drawer === (key === "DRAWER") ? (
              <option key={key} value={key}>
                {label}
              </option>
            ) : null,
          )}
        </select>
      </label>
      {motion.mode !== "FIXED" && (
        <label>
          {angular(motion.mode) ? "زاویه °" : "کورس (mm)"}
          <input
            dir="ltr"
            type="number"
            min="1"
            step="any"
            required
            value={motion.amount || ""}
            onChange={(e) => set({ ...motion, amount: e.target.valueAsNumber })}
          />
        </label>
      )}
      {folding(motion.mode) && (
        <label className="room-wide">
          لنگهٔ دوم
          <select
            required
            aria-label="لنگهٔ دوم"
            value={motion.partnerId ?? ""}
            onChange={(e) => set({ ...motion, partnerId: e.target.value })}
          >
            <option value="">انتخاب کن</option>
            {others.map((o) => (
              <option key={o.partId} value={o.partId}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {motion.mode === "PARALLEL" && (
        <>
          <label className="room-wide">
            طول بازو (mm)
            <input
              dir="ltr"
              type="number"
              min="40"
              max="1000"
              required
              value={motion.arm || ""}
              onChange={(e) => set({ ...motion, arm: e.target.valueAsNumber })}
            />
          </label>
          <small>
            دو جفت بازوی موازی با زاویهٔ شروع ۶۰− درجه. پیش از ساخت، نقاط نصب را
            با شابلون مدل یراق تطبیق بده.
          </small>
        </>
      )}
      {!drawer && (
        <>
          <label className="room-wide">
            سطح لنگه
            <select
              aria-label="سطح لنگه"
              value={bend?.direction ?? "FLAT"}
              onChange={(e) =>
                form(
                  e.target.value === "FLAT"
                    ? undefined
                    : {
                        rise: Math.round(w / 6),
                        trim: 0,
                        k: 0.5,
                        ...bend,
                        direction: e.target.value as DoorBend["direction"],
                      },
                )
              }
            >
              <option value="FLAT">تخت</option>
              <option value="CONVEX">خم محدب</option>
              <option value="CONCAVE">خم مقعر</option>
            </select>
          </label>
          {bend && (
            <>
              <label className="room-wide">
                محور دوم
                <select
                  aria-label="محور دوم"
                  value={!double ? "NONE" : inward ? "IN" : "OUT"}
                  onChange={(e) => {
                    invert(e.target.value === "IN");
                    form({
                      ...bend,
                      stock: undefined,
                      crossRise:
                        e.target.value === "NONE"
                          ? undefined
                          : (e.target.value === "IN" ? -1 : 1) *
                            Math.max(1, Math.round(h / 12)),
                    });
                  }}
                >
                  <option value="NONE">بدون خم ارتفاعی</option>
                  <option value="OUT">محدب در ارتفاع</option>
                  <option value="IN">مقعر در ارتفاع</option>
                </select>
              </label>
              {double && (
                <label>
                  خیز ارتفاعی
                  <input
                    dir="ltr"
                    type="number"
                    min=".1"
                    step="any"
                    required
                    value={Math.abs(bend.crossRise!) || ""}
                    onChange={(e) =>
                      form({
                        ...bend,
                        stock: undefined,
                        crossRise:
                          (inward ? -1 : 1) * (e.target.valueAsNumber || 0),
                      })
                    }
                  />
                </label>
              )}
              {(["rise", "k", "trim", "minimumInsideRadius"] as const).map(
                (key, i) =>
                  double && (key === "k" || key === "trim") ? null : (
                    <label key={key}>
                      {
                        [
                          "خیز خم",
                          "ضریب محور خنثی",
                          "اضافه هر سر",
                          "حداقل شعاع داخلی",
                        ][i]
                      }
                      <input
                        type="number"
                        dir="ltr"
                        step="any"
                        min="0"
                        required={i !== 3}
                        value={Number.isFinite(bend[key]) ? bend[key] : ""}
                        onChange={(e) =>
                          form({
                            ...bend,
                            [key]:
                              e.target.value === "" && i === 3
                                ? undefined
                                : e.target.valueAsNumber,
                          })
                        }
                      />
                    </label>
                  ),
              )}
              {sheet && (
                <div className="room-wide room-sheet-info">
                  <b>گسترده با اضافه‌برش</b>{" "}
                  <bdi>{sheet.blankMm.toFixed(1)} mm</bdi>
                  <div>طول خالص {sheet.developedMm.toFixed(3)}</div>
                  <div>
                    شعاع داخل {sheet.innerRadiusMm.toFixed(2)} · بیرون{" "}
                    {sheet.outerRadiusMm.toFixed(2)}
                  </div>
                  <div>
                    زاویه {sheet.sweepDeg.toFixed(2)}° · وتر {w}
                  </div>
                </div>
              )}
              {compound && (
                <>
                  <div className="room-wide room-sheet-info">
                    <b>
                      {compound.x.sign === compound.y.sign
                        ? "خم هم‌جهت"
                        : "خم زینی"}
                    </b>{" "}
                    · سطح میانی
                    <div>
                      شعاع عرض {compound.x.radius.toFixed(2)} · ارتفاع{" "}
                      {compound.y.radius.toFixed(2)}
                    </div>
                  </div>
                  <button
                    className="room-wide"
                    type="button"
                    onClick={() =>
                      compound &&
                      triggerTextDownload(
                        "formed-" + p.partKey + "-mm.stl",
                        surfaceStl(compound),
                        "model/stl",
                      )
                    }
                  >
                    STL قطعهٔ فرم‌خورده
                  </button>
                  <small>
                    ورق خام با اضافه‌برش، طبق نمونهٔ پرس همین جنس و ضخامت. حداقل{" "}
                    {w} × {h} میلی‌متر.
                  </small>
                  {(["width", "height"] as const).map((key) => (
                    <label key={key}>
                      {key === "width" ? "عرض خام" : "ارتفاع خام"}
                      <input
                        type="number"
                        dir="ltr"
                        step=".1"
                        value={stock[key] || ""}
                        onChange={(e) => {
                          resize({ ...stock, [key]: e.target.valueAsNumber });
                          form({ ...bend, stock: undefined });
                        }}
                      />
                    </label>
                  ))}
                  <label className="room-wide">
                    <input
                      type="checkbox"
                      checked={!!compound.approved}
                      disabled={
                        !(
                          stock.width >= w &&
                          stock.height >= h &&
                          stock.width <= 50000 &&
                          stock.height <= 50000
                        )
                      }
                      onChange={(e) =>
                        form({
                          ...bend,
                          stock:
                            e.target.checked && compound
                              ? { ...stock, key: compound.key }
                              : undefined,
                        })
                      }
                    />{" "}
                    ابعاد خام در کارگاه تأیید شده
                  </label>
                </>
              )}
              {!double && (
                <small>
                  خم تک‌لایه است. ضریب و شعاع مجاز باید با نمونهٔ همین ورق
                  کالیبره شوند. فقط لنگهٔ ساده و بدون سوراخ.
                </small>
              )}
            </>
          )}
        </>
      )}
      {product && (
        <small>
          {product.brand} · {product.code}
        </small>
      )}
      <button disabled={!!problem} className="room-primary room-apply">
        ثبت و نمایش حرکت
      </button>
      <small>
        کنترل برخورد تقریبی است. یراق نصب‌نشده و جزئیات سوراخ‌ها در محاسبه
        نیستند.
      </small>
      {(problem || error) && <small role="alert">{problem || error}</small>}
    </form>
  );
}
export function ProductPicker({
  row,
  id,
  handle,
}: {
  row: StudioRow;
  id: string;
  handle: (f: RoomFitting) => void;
}) {
  const part = assemblyOf(row).parts.find((p) => p.partId === id)!;
  const [query, filter] = React.useState(""),
    [key, pick] = React.useState(""),
    [error, warn] = React.useState("");
  const [side, hand] = React.useState<"left" | "right">(
    part.partKey.endsWith("-2") ? "right" : "left",
  );
  const [edge, setEdge] = React.useState(22.5),
    [end, setEnd] = React.useState(100),
    [count, setCount] = React.useState(2);
  const [vertical, orient] = React.useState(part.semanticRole === "DOOR");
  const saved = part.metadata?.roomProduct as Product | undefined;
  if (!["DOOR", "DRAWER_FRONT"].includes(part.semanticRole)) return null;
  const matches = products.filter((q) =>
    (q.brand + " " + q.name + " " + q.code)
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  const product = matches.find((p) => p.code === key);
  const valid =
    product &&
    (product.category === "handle" ||
      (part.semanticRole === "DOOR") === (product.category === "cup"));
  function apply() {
    try {
      const s = useStudioStore.getState();
      if (!product || !s.draft.rows.includes(row)) return;
      if (product.category === "handle") {
        handle(
          handleTemplate(
            product,
            createRowId("hardware"),
            part.dimsMm.widthMm,
            part.dimsMm.heightMm,
            vertical,
          ),
        );
        return;
      }
      const next = attachProduct(s.draft, row, part, product, {
        edge,
        end,
        count,
        side,
      });
      s.updateRow(row.studioRowId, () => next);
      warn("");
    } catch (e) {
      warn((e as Error).message);
    }
  }
  return (
    <details className="room-products">
      <summary>
        بانک یراق {saved ? "· " + saved.brand + " " + saved.code : ""}
      </summary>
      {saved?.category === "runner" && (
        <button
          type="button"
          onClick={() => {
            try {
              const s = useStudioStore.getState();
              const next = fitRunner(s.draft, row, part);
              s.updateRow(row.studioRowId, () => next);
            } catch (e) {
              warn((e as Error).message);
            }
          }}
        >
          حذف مدل ریل
        </button>
      )}
      <input
        aria-label="جست‌وجوی یراق"
        placeholder="برند، مدل یا کد"
        value={query}
        onChange={(e) => {
          filter(e.target.value);
          warn("");
        }}
      />
      <select
        aria-label="مدل یراق"
        value={product?.code ?? ""}
        onChange={(e) => {
          pick(e.target.value);
          warn("");
        }}
        dir="ltr"
      >
        <option value="">انتخاب مدل ({matches.length})</option>
        {matches.map((q) => (
          <option key={q.code} value={q.code}>
            {q.brand} · {q.name} · {q.code}
          </option>
        ))}
      </select>
      {product && (
        <>
          <div dir="ltr">
            {product.brand} · {product.code}
          </div>
          <a href={product.source} target="_blank" rel="noreferrer">
            راهنمای سازنده ↗
          </a>
          {!valid ? (
            <p>
              برای این مدل {product.category === "cup" ? "یک در" : "پیشانی کشو"}{" "}
              انتخاب کن.
            </p>
          ) : (
            <>
              {product.category === "cup" ? (
                <>
                  <p>
                    گازور {product.diameter} × {product.depth} · ضخامت در{" "}
                    {product.min} تا {product.max}
                  </p>
                  <label>
                    جهت
                    <select
                      aria-label="جهت لولا"
                      value={side}
                      onChange={(e) => hand(e.target.value as "left" | "right")}
                    >
                      <option value="left">چپ</option>
                      <option value="right">راست</option>
                    </select>
                  </label>
                  <label>
                    تعداد
                    <input
                      type="number"
                      min="2"
                      max="8"
                      value={count || ""}
                      onChange={(e) => setCount(e.target.valueAsNumber)}
                    />
                  </label>
                  <label>
                    مرکز از لبه
                    <input
                      type="number"
                      step=".1"
                      value={edge || ""}
                      onChange={(e) => setEdge(e.target.valueAsNumber)}
                    />
                  </label>
                  <label>
                    از دو انتها
                    <input
                      type="number"
                      value={end || ""}
                      onChange={(e) => setEnd(e.target.valueAsNumber)}
                    />
                  </label>
                  <p>
                    فقط کاسهٔ لولا. پایه، پیچ‌ها و پوشش در را با شابلون انتخابی
                    تطبیق بده.
                  </p>
                </>
              ) : product.category === "runner" ? (
                <p>
                  عمق جعبه به ۴۵۰ و فاصلهٔ هر پهلو به ۱۲٫۷ میلی‌متر تغییر
                  می‌کند. حداقل عمق مفید ۴۵۴ است. سوراخ‌ها را با شابلون ریل
                  تنظیم کن.
                </p>
              ) : (
                <>
                  <p>
                    فاصله {product.pitch} · قطر {product.diameter}
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      checked={vertical}
                      onChange={(e) => orient(e.target.checked)}
                    />{" "}
                    عمودی
                  </label>
                </>
              )}
              <button type="button" className="room-primary" onClick={apply}>
                {product.category === "handle"
                  ? "تنظیم محل دستگیره"
                  : product.category === "cup"
                    ? "ثبت گازور و زاویه"
                    : "تنظیم جعبه و ریل"}
              </button>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
