import React from "react";
import {
  STATION_CODES,
  compileStudioDraftToOrderPlan,
  productionSchema,
  type Station,
  type StudioProduction,
} from "@warehouse-os/wood-engine";
import { stationLabelFa } from "@/lib/workshop-stations";
import { triggerTextDownload } from "../test-blum/sheet-dxf-exporter";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { estimate, productionDefaults } from "./room-estimate";
import { useStudioStore, isPartOrLayerLocked } from "./studio-store";
import { csv } from "./room-output";
const number = (n: number) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: 3 });
export function RoomProject({ close }: { close: () => void }) {
  const draft = useStudioStore((s) => s.draft),
    plan = useStudioStore((s) => s.compiledPlan);
  const [model, set] = React.useState(draft.production ?? productionDefaults());
  const [page, tab] = React.useState(0),
    [msg, warn] = React.useState(""),
    [id, pick] = React.useState("");
  const [station, select] = React.useState<Station>("SANDING");
  const items = plan.bomItems.filter(
    (x) => x.partKind !== "SUB_ASSEMBLY" && x.bomKind !== "CONSUMABLE",
  );
  const selected = items.find((x) => x.partId === id) ?? items[0];
  const key = selected?.partId.split("/").slice(2).join("/") ?? "";
  const match = (r: StudioProduction["routes"][number]) =>
    r.row === selected?.studioRowId && r.part === key;
  const custom = model.routes.find(match);
  const steps = custom?.steps ?? selected?.route.stations ?? [];
  const data = estimate(items, model);
  function route(next?: Station[]) {
    if (!selected) return;
    set({
      ...model,
      routes: [
        ...model.routes.filter((x) => !match(x)),
        ...(next
          ? [{ row: selected.studioRowId, part: key, steps: next }]
          : []),
      ],
    });
  }
  function move(i: number, delta: number) {
    const copy = [...steps];
    copy.splice(i + delta, 0, ...copy.splice(i, 1));
    route(copy);
  }
  function rate(
    key: "stations" | "materials",
    id: string,
    amount: number,
    label: string,
  ) {
    const value = model[key].find((x) => x.id === id)?.rate;
    return (
      <label key={id}>
        {label}
        <small>
          {number(amount)} {key === "stations" ? "قطعه" : "مترمربع"}
        </small>
        <input
          aria-label={label}
          type="number"
          min={0}
          dir="ltr"
          value={value ?? ""}
          placeholder="بدون نرخ"
          onChange={(e) => {
            const raw = e.target.value;
            const rows = model[key].filter((x) => x.id !== id);
            set({
              ...model,
              [key]: raw === "" ? rows : [...rows, { id, rate: +raw }],
            });
          }}
        />
      </label>
    );
  }
  function save() {
    try {
      const p = productionSchema.parse(model);
      const store = useStudioStore.getState();
      if (store.draft !== draft)
        throw Error("پروژه تغییر کرده، پنجره را دوباره باز کن.");
      for (const r of p.routes) {
        const parts = plan.rows.find((x) => x.studioRowId === r.row)
          ?.parametricAssembly?.parts;
        const child = parts?.find(
          (x) => encodeURIComponent(x.partId) === r.part,
        );
        if (
          !draft.production?.routes.some(
            (x) => JSON.stringify(x) === JSON.stringify(r),
          ) &&
          isPartOrLayerLocked(draft, r.row, child?.partId)
        )
          throw Error("قطعه قفل است.");
      }
      const result = compileStudioDraftToOrderPlan(
        { ...draft, production: p },
        { orderId: draft.orderId ?? "room" },
      );
      const issue = result.dfm.issues.find(
        (i) =>
          i.severity === "BLOCKED" &&
          !plan.dfm.issues.some((x) => x.message === i.message),
      );
      if (issue) throw Error(issue.message);
      store.editProduction(p);
      close();
    } catch (e) {
      warn(
        e instanceof Error && e.name !== "ZodError"
          ? e.message
          : "نرخ، درصد و مسیر هر قطعه را بررسی کن.",
      );
    }
  }
  return (
    <>
      <nav>
        {["خلاصه پروژه", "مراحل ساخت", "قیمت‌گذاری"].map((s, i) => (
          <button key={s} aria-pressed={page === i} onClick={() => tab(i)}>
            {s}
          </button>
        ))}
      </nav>
      <div className="unified-scroll">
        {page === 0 && (
          <>
            <p>
              {draft.rows.length} ردیف · {data.quantity} قطعه و یراق ·{" "}
              {number(
                [...data.materials.values()].reduce((a, b) => a + b.area, 0),
              )}{" "}
              مترمربع ورق خام
            </p>
            <table>
              <thead>
                <tr>
                  <th>ایستگاه</th>
                  <th>تعداد قطعه</th>
                  <th>اجرت (تومان)</th>
                </tr>
              </thead>
              <tbody>
                {[...data.stations].map(([s, n]) => {
                  const price = model.stations.find((x) => x.id === s)?.rate;
                  return (
                    <tr key={s}>
                      <td>{stationLabelFa(s)}</td>
                      <td>{n}</td>
                      <td>
                        {price === undefined ? "بدون نرخ" : number(n * price)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <button
              onClick={() =>
                triggerTextDownload(
                  "project-routes.csv",
                  csv([
                    ["row", "part", "quantity", "route"],
                    ...items.map((x) => [
                      x.studioRowId,
                      x.partName,
                      x.quantity,
                      x.route.stations.join(" > "),
                    ]),
                  ]),
                  "text/csv",
                )
              }
            >
              دریافت مسیرهای ثبت‌شده
            </button>
          </>
        )}
        {page === 1 && selected && (
          <>
            <select
              aria-label="قطعهٔ تولید"
              value={selected.partId}
              onChange={(e) => pick(e.target.value)}
            >
              {items.map((x) => (
                <option key={x.partId} value={x.partId}>
                  {draft.rows.findIndex(
                    (r) => r.studioRowId === x.studioRowId,
                  ) + 1}{" "}
                  · {x.partName} × {x.quantity}
                </option>
              ))}
            </select>
            <p>
              مراحل ضروری به‌صورت خودکار کنترل می‌شوند. برای جابه‌جایی از
              پیکان‌ها استفاده کن.
            </p>
            {steps.map((s, i) => (
              <div className="station-line" key={s}>
                <span>
                  {i + 1} · {stationLabelFa(s)}
                </span>
                <button
                  title="بالا"
                  disabled={i === 0}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </button>
                <button
                  title="پایین"
                  disabled={i === steps.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  title="حذف مرحله"
                  disabled={steps.length === 1}
                  onClick={() => route(steps.filter((q) => s !== q))}
                >
                  <Trash2 />
                </button>
              </div>
            ))}
            <div className="station-line">
              <select
                aria-label="ایستگاه"
                value={station}
                onChange={(e) => select(e.target.value as Station)}
              >
                {STATION_CODES.map((s) => (
                  <option key={s} value={s}>
                    {stationLabelFa(s)}
                  </option>
                ))}
              </select>
              <button
                disabled={steps.includes(station)}
                onClick={() => {
                  const seq = [...steps];
                  const at = seq.findIndex(
                    (s) => s === "ASSM" || s === "QC_PACK",
                  );
                  seq.splice(
                    at < 0 || ["LOAD", "INST"].includes(station)
                      ? seq.length
                      : at,
                    0,
                    station,
                  );
                  route(seq);
                }}
              >
                افزودن مرحله
              </button>
              <button
                onClick={() => {
                  route();
                  warn("پس از ثبت، مسیر استاندارد بازسازی می‌شود.");
                }}
              >
                مسیر استاندارد
              </button>
            </div>
          </>
        )}
        {page === 2 && (
          <>
            <p>
              قیمت ورق به ازای مترمربع خام و اجرت هر ایستگاه به ازای یک قطعه، به
              تومان
            </p>
            <div className="rate-grid">
              {[...data.materials].map(([id, m]) =>
                rate("materials", id, m.area, m.label),
              )}
              {[...data.stations].map(([s, n]) =>
                rate("stations", s, n, stationLabelFa(s)),
              )}
              <label>
                یراق، پرت و سایر هزینه‌ها
                <input
                  type="number"
                  dir="ltr"
                  value={model.extras}
                  onChange={(e) => set({ ...model, extras: +e.target.value })}
                />
              </label>
              <label>
                درصد افزوده
                <input
                  type="number"
                  dir="ltr"
                  value={model.markup}
                  onChange={(e) => set({ ...model, markup: +e.target.value })}
                />
              </label>
            </div>
            <p>
              قیمت {data.other} قلم غیرورقی را در سایر هزینه‌ها لحاظ کن. تغییر
              مسیر پس از ثبت در برآورد می‌آید.
            </p>
          </>
        )}
      </div>
      {msg && <p role="alert">{msg}</p>}
      <div className="cal-actions">
        <strong>
          {data.missing ? "جمع ناقص · " + data.missing + " نرخ خالی" : "برآورد"}{" "}
          · {number(data.total)} تومان
        </strong>
        <span />
        <button onClick={close}>انصراف</button>
        <button className="room-primary" onClick={save}>
          ثبت در پروژه
        </button>
      </div>
    </>
  );
}
