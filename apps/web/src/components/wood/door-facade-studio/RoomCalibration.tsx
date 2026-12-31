import React from "react";
import {
  roomCalibrationSchema,
  type RoomCalibration as Profile,
  type StudioDraft,
} from "@warehouse-os/wood-engine";
import { measurements } from "./calibrate-room";
import { formOf } from "./room-model";
import { useStudioStore } from "./studio-store";
import { triggerTextDownload } from "../test-blum/sheet-dxf-exporter";

const pages = ["ورق", "نوار و برش", "لولا", "ریل کشو", "لقی مونتاژ"];
const stocks = {
  project: "جنس فعلی",
  raw_mdf_16: "MDF 16",
  mdf_raw_18: "MDF 18",
  mdf_32_standard: "MDF 32",
  fiber_3mm: "فیبر ۳",
  fiber_5mm: "فیبر ۵",
  hdf_8mm: "HDF 8",
};
const numbers = {
  sheet: "بدنه و نما",
  back: "پشت‌بند",
  drawerSide: "پهلو و پشت کشو",
  drawerBottom: "کف کشو",
  stockTolerance: "اختلاف مجاز با ضخامت اسمی",
  bodyEdge: "لبهٔ جلوی بدنه و طبقه",
  faceEdge: "چهار لبهٔ نما",
  cutter: "قطر فرز CNC",
  kerf: "عرض برش اره",
  web: "حداقل گوشت باقی‌مانده",
  cupDiameter: "قطر گازور",
  cupDepth: "عمق گازور",
  cupEdge: "مرکز تا لبهٔ در",
  cupEnd: "مرکز تا دو انتها",
  cupCount: "تعداد در هر لنگه",
  slideGap: "فضای ریل در هر طرف",
  slideHeight: "مرکز از پایین پهلو",
  slideFront: "سوراخ اول از جلو",
  slidePitch: "فاصلهٔ دو سوراخ",
  slideDiameter: "قطر مته",
  slideDepth: "عمق سوراخ",
  doorSide: "دو طرف در",
  doorMiddle: "بین لنگه‌ها",
  doorVertical: "بالا و پایین در",
  drawerEdge: "دو طرف پیشانی کشو",
  drawerGap: "فاصلهٔ عمودی پیشانی‌ها",
  shelfGap: "هر طرف طبقهٔ مستقیم",
};
type Key = keyof typeof numbers;
function numeric(value: string) {
  const s = value
    .trim()
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 1632))
    .replace("٫", ".");
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
export function RoomCalibration({
  draft,
  engineering,
  close,
}: {
  draft: StudioDraft;
  engineering?:()=>void;
  close: (applied: boolean) => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [tab, pick] = React.useState(0);
  const [data, set] = React.useState<Record<string, string | boolean | number>>(
    () => measurements(draft),
  );
  const [error, warn] = React.useState("");
  const count = draft.rows.filter(formOf).length;
  React.useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function change(k: string, v: string | boolean) {
    set({ ...data, [k]: v });
    warn("");
  }
  function field(k: Key) {
    return (
      <label key={k}>
        {numbers[k]}
        <input
          aria-label={numbers[k]}
          data-testid={"cal-" + k}
          dir="ltr"
          inputMode="decimal"
          value={String(data[k])}
          onChange={(e) => change(k, e.target.value)}
        />
      </label>
    );
  }
  function stock(
    k: "sheetStock" | "drawerStock" | "bottomStock" | "backStock",
    q: Key,
  ) {
    return (
      <label>
        جنس {numbers[q]}
        <select
          value={String(data[k])}
          data-testid={"cal-" + k}
          onChange={(e) => change(k, e.target.value)}
        >
          {Object.entries(stocks).map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function toggle(k: "deduct" | "hinges" | "slides", text: string) {
    return (
      <label className="cal-toggle">
        <input
          type="checkbox"
          data-testid={"cal-" + k}
          checked={Boolean(data[k])}
          onChange={(e) => change(k, e.target.checked)}
        />
        {text}
      </label>
    );
  }
  function run(download = false) {
    try {
      const profile = { ...data };
      for (const k of Object.keys(numbers) as Key[]) {
        const n = numeric(String(data[k]));
        if (!Number.isFinite(n))
          throw Error(numbers[k] + " را به عدد وارد کن.");
        profile[k] = n;
      }
      const result = roomCalibrationSchema.safeParse(profile);
      if (!result.success) {
        const issue = result.error.issues[0]!;
        const label = numbers[issue.path[0] as Key];
        throw Error(
          label
            ? label +
                " را بررسی کن. " +
                (issue.path[0] === "stockTolerance"
                  ? "حداکثر ۱ میلی‌متر"
                  : issue.path[0] === "cupCount"
                    ? "۲ تا ۸ عدد"
                    : "میلی‌متر، تا یک رقم اعشار")
            : issue.message,
        );
      }
      if (download) {
        triggerTextDownload(
          "kardo-workshop.json",
          JSON.stringify(result.data, null, 2),
          "application/json",
        );
        return;
      }
      useStudioStore.getState().calibrateRoom(result.data);
      close(true);
    } catch (e) {
      warn(e instanceof Error ? e.message : "تنظیمات کارگاه را بررسی کن.");
    }
  }
  async function readFile(file: File) {
    try {
      if (file.size > 20000) throw Error();
      const p: Profile = roomCalibrationSchema.parse(
        JSON.parse(await file.text()),
      );
      set(p);
      warn("");
      pick(0);
    } catch {
      warn("فایل تنظیمات کارگاه معتبر نیست.");
    }
  }
  return (
    <dialog
      ref={ref}
      className="room-cal"
      aria-label="تنظیمات کارگاه"
      onCancel={() => close(false)}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="room-head">
        <strong>تنظیمات کارگاه</strong>
        {engineering&&<button data-testid="room-settings" type="button" title="تنظیمات پیشرفته، متریال و دستگاه‌ها" disabled={JSON.stringify(data)!==JSON.stringify(measurements(draft))} onClick={engineering}>پروژه، متریال و دستگاه‌ها</button>}
        <span>میلی‌متر</span>
      </div>
      <nav aria-label="گروه تنظیمات">
        {pages.map((s, i) => (
          <button key={s} aria-pressed={tab === i} onClick={() => pick(i)}>
            {s}
          </button>
        ))}
      </nav>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        {tab === 0 && (
          <>
            {stock("sheetStock", "sheet")}
            {field("sheet")}
            {stock("backStock", "back")}
            {field("back")}
            {stock("drawerStock", "drawerSide")}
            {field("drawerSide")}
            {stock("bottomStock", "drawerBottom")}
            {field("drawerBottom")}
            {field("stockTolerance")}
            <p>
              ضخامت واقعی ورق را وارد کن. «جنس فعلی» شناسهٔ متریال قطعه را نگه
              می‌دارد.
            </p>
          </>
        )}
        {tab === 1 && (
          <>
            {field("bodyEdge")}
            {field("faceEdge")}
            {toggle("deduct", "کسر ضخامت نوار از ابعاد برش")}
            {field("kerf")}
            {field("cutter")}
            {field("web")}
            <p>
              فرز برای چیدمان و کنترل مسیر است. قطر متهٔ سوراخ‌ها جداست. نوار
              خودکار فقط روی قطعات مستقیم اعمال می‌شود.
            </p>
          </>
        )}
        {tab === 2 && (
          <>
            {toggle("hinges", "سوراخ‌کاری خودکار لنگه‌های لولایی")}
            {field("cupDiameter")}
            {field("cupDepth")}
            {field("cupEdge")}
            {field("cupEnd")}
            {field("cupCount")}
            <p>
              فاصله‌ها از لبهٔ نهایی در هستند. ضخامت ورق {data.sheet} و حداقل
              گوشت {data.web} است. الگوی دستی و یراق برنددار حفظ می‌شوند. نمای
              خم به شابلون جدا نیاز دارد.
            </p>
          </>
        )}
        {tab === 3 && (
          <>
            {field("slideGap")}
            <p>
              این لقی از عرض جعبه کم می‌شود. ریل برنددار ابعاد خودش را دارد.
            </p>
            {toggle("slides", "دو سوراخ روی هر پهلوی جعبهٔ کشو")}
            {field("slideHeight")}
            {field("slideFront")}
            {field("slidePitch")}
            {field("slideDiameter")}
            {field("slideDepth")}
          </>
        )}
        {tab === 4 && (
          <>
            {field("doorSide")}
            {field("doorMiddle")}
            {field("doorVertical")}
            {field("drawerEdge")}
            {field("drawerGap")}
            {field("shelfGap")}
            <p className="cal-wide">
              لقی هر طرف جدا محاسبه می‌شود. طبقهٔ دارای اندازهٔ دستی و طبقهٔ کنج
              تغییری نمی‌کنند.
            </p>
          </>
        )}
      </form>
      <div className="cal-note">
        {error ? (
          <span role="alert">{error}</span>
        ) : (
          <>
            با اعمال، اندازه‌ها و لقی‌های {count} یونیت این پروژه و یونیت‌های
            جدید به‌روز می‌شوند.
          </>
        )}
      </div>
      <div className="cal-actions">
        <label>
          بارگذاری فایل
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void readFile(file);
              e.target.value = "";
            }}
          />
        </label>
        <button onClick={() => run(true)}>دریافت فایل</button>
        <span />
        <button onClick={() => close(false)}>انصراف</button>
        <button
          data-testid="cal-apply"
          className="room-primary"
          onClick={() => run()}
        >
          اعمال روی پروژه
        </button>
      </div>
    </dialog>
  );
}
