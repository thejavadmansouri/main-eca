"use client";
import { resolveCabinetCalcSettings } from "@warehouse-os/wood-engine";
import { RoomPanels, type RoomPanel } from "./RoomPanels";
import {
  checkLockedWalls,
  redraw,
  suggestStart,
  wallPositions,
} from "./room-walls";
import { RoomCafe } from "./RoomCafe";
import { dimensions, tenth, editWidth } from "./room-accuracy";
import { PendingForms, usePendingForm } from "./room-pending";
import * as React from "react";
import {
  Ruler,
  BoxSelect,
  Scan,
  TableProperties,
  PlugZap,
  ClipboardList,
  SlidersHorizontal,
  PanelsTopLeft as AdvancedIcon,
  Play,
  Pause,
  RotateCcw,
  Coffee,
  Box,
  PanelsTopLeft,
  SquareDashed,
  Undo2,
  Redo2,
  Scissors,
  Save,
  DoorOpen,
  PanelTop,
  Columns2,
  Maximize,
  Plus,
  Minus,
  Trash2,
  Copy,
  ArrowRight,
  PencilRuler,
  Crosshair,
  Grid2X2,
  Layers,
  Eye,
  ChevronLeft,
} from "lucide-react";
import { PRESS_REVIEW, type StudioRow } from "@warehouse-os/wood-engine";
import { useStudioStore, isPartOrLayerLocked } from "./studio-store";
import { boardBody } from "./board-furniture";
import { createRowId } from "./shorthand-parser";
import { RoomCalibration } from "./RoomCalibration";
import { outputProblem } from "./room-output";
import { faceFiles } from "./room-exchange";
import {
  buildZipArchive,
  triggerBinaryDownload,
} from "../test-blum/sheet-dxf-exporter";
import { RoomFittings, FittingList } from "./RoomFittings";
import { RoomDrawing } from "./RoomDrawing";
import { Mechanisms } from "./RoomMechanisms";
import { RoomView } from "./RoomView";
import {
  curves,
  backs,
  fronts,
  newBay,
  type Bay,
  area,
  checkedRoom,
  defaults,
  fixtures,
  formOf,
  kinds,
  rectangle,
  roomProblem,
  roomUnit,
  unitDims,
  walls,
  type Room,
  type Fixture,
  type Kind,
  type Opening,
  type Point,
  type UnitForm,
} from "./room-model";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";

type Props = {
  title: string;
  rename: (title: string) => void;
  home: () => void;
  advanced: () => void;
  board?: () => void;
  save: () => void;
  nest: () => void;
  status: string;
};
type View = "plan" | "front" | "model" | "parts";
const nfa = (n: number) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: 1, useGrouping: false });
const icons = {
  plan: SquareDashed,
  front: PanelsTopLeft,
  model: Box,
  parts: Layers,
};
const views = {
  plan: "پلان",
  front: "نمای دیوار",
  model: "سه‌بعدی",
  parts: "قطعات",
};
const openingNames = { window: "پنجره", door: "در", column: "ستون" };
const openingIcons = { window: PanelTop, door: DoorOpen, column: Columns2 };
const presets = Object.keys(kinds) as Kind[];
const blank = rectangle();
function Num({
  label,
  value,
  set,
}: {
  label: string;
  value: number;
  set: (v: number) => void;
}) {
  return (
    <label>
      {label}
      <input
        dir="ltr"
        type="number"
        min="0"
        step="any"
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => set(e.target.valueAsNumber)}
      />
    </label>
  );
}
type Raw = ReturnType<
  typeof studioPlanToWizardNestingParts
>["nestableRawParts"];
function downloadPack(
  parts: Raw,
  draft: ReturnType<typeof useStudioStore.getState>["draft"],
  full = false,
) {
  const files = faceFiles(parts, draft);
  const count = files.filter(
    (f) => f.name.startsWith("part-") && f.name.endsWith(".dxf"),
  ).length;
  const missing = parts.length - count;
  if (full && missing)
    throw Error(
      "برای " +
        nfa(missing) +
        " ردیف نقشهٔ کامل نداریم. بخش قطعات را بررسی کن.",
    );
  triggerBinaryDownload(
    missing ? "partial-kardo-parts.zip" : "kardo-parts.zip",
    buildZipArchive(files),
  );
  return missing
    ? "برای " +
        nfa(missing) +
        " ردیف نقشه کامل نیست. موارد REVIEW را در جدول برش کنترل کن."
    : nfa(count) + " نقشه · فهرست برش و عملیات · مبدأ پایین چپ از نمای رو";
}
function PartList({
  pick,
  issue,
}: {
  issue?: string;
  pick: (id: string) => void;
}) {
  const plan = useStudioStore((s) => s.compiledPlan);
  const draft = useStudioStore((s) => s.draft);
  const [message, tell] = React.useState("");
  const [filter, set] = React.useState("");
  const [group, setGroup] = React.useState("");
  const { nestableRawParts: parts, summary } = React.useMemo(
    () => studioPlanToWizardNestingParts(plan),
    [plan],
  );
  const shown = parts.filter(
    (p) =>
      (!group || p.materialId === group) &&
      [
        p.partKey,
        p.materialType,
        plan.rows.find((r) => r.studioRowId === p.studioRowId)?.label,
        p.name,
      ]
        .join(" ")
        .includes(filter),
  );
  const blocked =
    !!issue ||
    plan.dfm.status === "BLOCKED" ||
    !!(draft.roomPlan && roomProblem(draft.roomPlan, draft.rows));
  function exchange() {
    if (blocked) return;
    try {
      tell(downloadPack(shown, draft));
    } catch (e) {
      tell((e as Error).message);
    }
  }
  return (
    <div className="room-parts">
      <div className="room-line">
        <button
          type="button"
          data-testid="face-dxf"
          disabled={blocked || !shown.length}
          onClick={exchange}
        >
          بستهٔ برش · ردیف‌های نمایان
        </button>
        {!blocked && (
          <FittingList partIds={new Set(shown.map((p) => p.partId))} />
        )}
        <input
          placeholder="جست‌وجوی قطعه یا یونیت"
          value={filter}
          onChange={(e) => set(e.target.value)}
        />
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          aria-label="فیلتر متریال"
        >
          <option value="">همهٔ ورق‌ها</option>
          {Array.from(
            new Map(parts.map((p) => [p.materialId, p.materialType])).entries(),
          ).map(([id, label]) => (
            <option key={id} value={id}>
              {label || id}
            </option>
          ))}
        </select>
        <b>
          {nfa(shown.reduce((a, p) => a + p.quantity, 0))} قطعه ·{" "}
          {nfa(
            shown.reduce((a, p) => a + p.quantity * p.widthMm * p.lengthMm, 0) /
              1e6,
          )}{" "}
          مترمربع
        </b>
      </div>
      {message && <p role="status">{message}</p>}
      <p>
        ابعاد برش از محاسبات تولید، به میلی‌متر ·{" "}
        {nfa(summary.totalExcludedPhysicalPieces)} قطعهٔ غیرورقی یا مونتاژی خارج
        از چیدمان
      </p>
      {plan.dfm.issues.map((x, i) => (
        <p key={i}>
          {x.code === "UNVERIFIED_WORKSHOP_STANDARDS"
            ? "پیش‌فرض‌های کارگاه هنوز کالیبره نشده‌اند."
            : x.message}
        </p>
      ))}
      <table>
        <thead>
          <tr>
            {[
              "ردیف",
              "یونیت",
              "قطعه",
              "تعداد",
              "نهایی · ارتفاع × عرض",
              "برش · طول × عرض",
              "ضخامت",
              "جنس",
              "CNC",
            ].map((t) => (
              <th key={t}>{t}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((p, i) => {
            const index = plan.rows.findIndex(
              (r) => r.studioRowId === p.studioRowId,
            );
            return (
              <tr key={i}>
                <td>{nfa(index + 1)}</td>
                <td>
                  <button onClick={() => pick(p.studioRowId)}>
                    {plan.rows[index]?.label || "قطعه"}
                  </button>
                </td>
                <td>{p.name || p.partKey}</td>
                <td>{nfa(p.quantity)}</td>
                <td dir="ltr">
                  {nfa(p.finishedDims.heightMm)} × {nfa(p.finishedDims.widthMm)}
                </td>
                <td dir="ltr">
                  {nfa(p.lengthMm)} × {nfa(p.widthMm)}
                </td>
                <td>{nfa(p.thicknessMm)}</td>
                <td>{p.materialType}</td>
                <td>{p.isCnc ? "دارد" : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!shown.length && <p>قطعهٔ ورقی پیدا نشد.</p>}
    </div>
  );
}

export function RoomWorkspace({
  title,
  rename,
  home,
  advanced,
  board,
  save,
  nest,
  status,
}: Props) {
  const draft = useStudioStore((s) => s.draft),
    room = draft.roomPlan ?? blank;
  const canUndo = useStudioStore((s) => !!s.undoStack.length),
    canRedo = useStudioStore((s) => !!s.redoStack.length);
  const [view, setView] = React.useState<View>("plan"),
    [side, setSide] = React.useState(0),
    [selected, choose] = React.useState("");
  const [error, warn] = React.useState(""),
    [inside, setInside] = React.useState(false),
    [zoom, scale] = React.useState(100);
  const [trace, draw] = React.useState<Point[]>([]),
    [angle, turn] = React.useState(0),
    [length, type] = React.useState("");
  const [panel, openPanel] = React.useState<RoomPanel>();
  const [calibrating, configure] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [progress, position] = React.useState(0),
    [running, play] = React.useState(false),
    [moving, focusPart] = React.useState("");
  React.useEffect(() => {
    play(false);
    position(0);
    focusPart("");
  }, [selected]);
  React.useEffect(() => {
    if (!running) return;
    let frame = 0;
    const start = performance.now();
    function tick(time: number) {
      const x = Math.min(1, (time - start) / 2200);
      position(Math.round(50 - 50 * Math.cos(2 * Math.PI * x)));
      if (x < 1) frame = requestAnimationFrame(tick);
      else play(false);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [running]);
  const [reset, clearForm] = React.useState(0);
  const [follow, tie] = React.useState(false);
  const [unapplied, mark] = React.useState<string[]>([]);
  const register = React.useCallback(
    (id: string, pending: boolean) =>
      mark((old) => (pending ? [...old, id] : old.filter((v) => v !== id))),
    [],
  );
  const pending = unapplied.length > 0 || !!length.trim();
  const [faceId, openFaces] = React.useState("");
  const input = React.useRef<HTMLInputElement>(null);
  const edges = React.useMemo(() => walls(room), [room]),
    wall = edges[side] ? side : 0,
    edge = edges[wall]!;
  const items = React.useMemo(
    () => fixtures(room, draft.rows),
    [room, draft.rows],
  );
  const active = items.find((f) => f.id === selected);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);
  const allParts = React.useMemo(
    () => studioPlanToWizardNestingParts(compiledPlan).nestableRawParts,
    [compiledPlan],
  );
  const mismatch = React.useMemo(
    () => outputProblem(compiledPlan, allParts),
    [compiledPlan, allParts],
  );
  const pendingPress = useStudioStore((s) =>
    s.compiledPlan.dfm.issues.some((i) => i.message === PRESS_REVIEW),
  );
  const problem = React.useMemo(
    () => roomProblem(room, draft.rows),
    [room, draft.rows],
  );
  const get = useStudioStore.getState;
  React.useEffect(() => {
    if (trace.length === 1) input.current?.focus();
  }, [trace.length]);
  const busy = trace.length > 0;
  function attempt(fn: () => void) {
    try {
      warn("");
      fn();
    } catch (e) {
      warn(e instanceof Error ? e.message : "اطلاعات نامعتبر است.");
    }
  }
  function savePlan(next: Room, row?: StudioRow) {
    if (get().draft !== draft)
      throw Error("طرح تغییر کرده است. دوباره تلاش کن.");
    const rows = row
      ? [...draft.rows.filter((r) => r.studioRowId !== row.studioRowId), row]
      : draft.rows;
    const valid = checkedRoom(next, rows);
    if (next.points !== room.points)
      checkLockedWalls(room, valid, (id) => isPartOrLayerLocked(draft, id));
    get().editRoom(valid, row);
  }
  function select(id: string) {
    const f = items.find((x) => x.id === id);
    if (f) setSide(f.wall);
    choose(id);
    type("");
    warn("");
    if (f?.row) get().setActiveRow(id);
  }
  function changeWall(i: number) {
    setSide(i);
    choose("");
    warn("");
  }
  function pickWall(i: number, transfer = false) {
    if (busy) return;
    if (pending) {
      warn("ابتدا تغییرات باز را ثبت یا لغو کن.");
      return;
    }
    if (!transfer || !active) {
      changeWall(i);
      return;
    }
    const start = suggestStart(room, draft.rows, active, i);
    if (start === undefined) {
      warn("برای این قطعه روی دیوار مقصد فضای مناسب پیدا نشد.");
      return;
    }
    modify(active, start, active.bottom, undefined, undefined, i);
  }
  function manageWall(i: number) {
    if (busy || pending) return;
    changeWall(i);
    play(false);
    openPanel("walls");
  }
  function changeView(v: View) {
    play(false);
    position(0);
    focusPart("");
    setView(v);
    scale(100);
    warn("");
  }
  function history(back: boolean) {
    warn("");
    if (busy) {
      if (back) {
        const prev = trace.at(-2),
          last = trace.at(-1);
        if (last && prev)
          turn(
            tenth(
              (Math.atan2(last.y - prev.y, last.x - prev.x) * 180) / Math.PI,
            ),
          );
        draw(trace.slice(0, -1));
        type("");
      }
      return;
    }
    if (back) get().undo();
    else get().redo();
  }
  function place(
    kind: Kind | Opening["kind"],
    copy?: Fixture,
    existing?: StudioRow,
  ) {
    attempt(() => {
      if (existing && isPartOrLayerLocked(draft, existing.studioRowId))
        throw Error("یونیت یا لایه قفل است.");
      const opening = kind in openingNames;
      const model = opening
        ? undefined
        : copy?.row
          ? formOf(copy.row)
          : defaults(kind as Kind);
      const row =
        existing ??
        (copy?.row && model
          ? {
              ...roomUnit(model, draft, copy.row),
              studioRowId: createRowId("room-unit"),
              quantity: 1,
              hiddenInScene: false,
            }
          : model
            ? roomUnit(model, draft)
            : undefined);
      const id = row?.studioRowId ?? createRowId("opening");
      const width = existing
        ? unitDims(existing).width
        : (copy?.width ??
          model?.width ??
          (kind === "door" ? 900 : kind === "window" ? 1200 : 350));
      const bottom = copy?.bottom ?? model?.bottom ?? 0;
      const local = items.filter((f) => f.wall === wall);
      const prior =
        active?.wall === wall && active?.bottom === bottom
          ? active.start + active.width
          : undefined;
      const center = (edge.len - width) / 2;
      const window = local.find((f) => f.kind === "window");
      const gap =
        copy?.kind === "unit"
          ? (copy.setback ?? 0)
          : kind === "island"
            ? tenth(
                Math.max(
                  0,
                  (Math.max(
                    ...room.points.map(
                      (p) =>
                        (p.y - edge.p.y) * Math.cos(edge.angle) -
                        (p.x - edge.p.x) * Math.sin(edge.angle),
                    ),
                  ) -
                    (model?.depth ?? 900)) /
                    2,
                ),
              )
            : 0;
      const priority = copy
        ? prior
        : kind === "island"
          ? center
          : kind === "sink" && window
            ? window.start + (window.width - width) / 2
            : kind === "window"
              ? center
              : kind === "door"
                ? 150
                : prior;
      const candidates = [
        priority,
        ...local.map((f) => f.start + f.width).sort((a, b) => a - b),
        0,
        edge.len - width,
        center,
        ...local.map((f) => f.start - width),
        ...items.map((f) => f.depth),
        ...wallPositions(
          room,
          items,
          wall,
          width,
          row
            ? unitDims(row).depth
            : kind === "door"
              ? width
              : kind === "column"
                ? 350
                : 1,
          gap,
        ),
      ];
      for (const start of new Set(candidates)) {
        if (
          start === undefined ||
          start < 0 ||
          start + width > edge.len + 0.001
        )
          continue;
        const next = row
          ? {
              ...room,
              placements: [
                ...room.placements,
                {
                  rowId: id,
                  wall,
                  start,
                  bottom,
                  setback: gap,
                  ...(kind === "sink" || kind === "hob"
                    ? { appliance: kind }
                    : {}),
                },
              ],
            }
          : {
              ...room,
              openings: [
                ...room.openings,
                {
                  id,
                  wall,
                  start,
                  width,
                  height:
                    kind === "door"
                      ? 2100
                      : kind === "column"
                        ? edge.height
                        : 1200,
                  sill: kind === "window" ? 1000 : 0,
                  depth: kind === "column" ? 350 : 0,
                  reverse: false,
                  kind: kind as Opening["kind"],
                },
              ],
            };
        if (
          roomProblem(
            next,
            row && !existing ? [...draft.rows, row] : draft.rows,
          )
        )
          continue;
        savePlan(next, existing ? undefined : row);
        choose(id);
        if (row) get().setActiveRow(id);
        if (view === "parts") changeView("front");
        return;
      }
      throw Error(
        "روی این دیوار فضای مناسب پیدا نشد. دیوار دیگری انتخاب کن یا اندازه و جای اجزا را تغییر بده.",
      );
    });
  }
  function modify(
    f: Fixture,
    start: number,
    bottom = f.bottom,
    form?: UnitForm,
    op?: Opening,
    destination = f.wall,
    setback = f.kind === "unit" ? (f.setback ?? 0) : 0,
  ) {
    attempt(() => {
      if (f.row && isPartOrLayerLocked(draft, f.id))
        throw Error("یونیت یا لایه قفل است.");
      if (form && f.row) {
        const next = editWidth(
          room,
          draft,
          f,
          form,
          start,
          bottom,
          destination,
          setback,
          follow,
        );
        savePlan(next.room, next.row);
        setSide(destination);
        return;
      }
      savePlan({
        ...room,
        placements: room.placements.map((p) =>
          p.rowId === f.id
            ? { ...p, start, bottom, wall: destination, setback }
            : p,
        ),
        openings: room.openings.map((o) =>
          o.id === f.id
            ? { ...(op ?? o), wall: destination, start, sill: bottom }
            : o,
        ),
      });
      setSide(destination);
    });
  }
  function remove(f: Fixture) {
    attempt(() => {
      if (f.row) {
        if (
          isPartOrLayerLocked(draft, f.id) ||
          draft.rows.some((r) => r.boardSupport?.rowId === f.id)
        )
          throw Error("یونیت قفل است یا قطعهٔ وابسته دارد.");
        get().deleteRows([f.id]);
      } else
        savePlan({
          ...room,
          openings: room.openings.filter((o) => o.id !== f.id),
        });
      choose("");
    });
  }
  function tracePoint(p: Point) {
    const last = trace[trace.length - 1]!;
    if (trace.length >= 3 && Math.hypot(p.x, p.y) < 0.001) {
      finish();
      return;
    }
    if (Math.hypot(last.x - p.x, last.y - p.y) < 100) {
      warn("حداقل طول ضلع ۱۰۰ میلی‌متر است.");
      return;
    }
    turn(
      tenth((Math.atan2(p.y - last.y, p.x - last.x) * 180) / Math.PI + 90) %
        360,
    );
    draw([...trace, p]);
    type("");
    warn("");
    input.current?.focus();
  }
  function finish() {
    attempt(() => {
      if (trace.length < 3) throw Error("حداقل سه نقطه لازم است.");
      savePlan(redraw(room, trace));
      type("");
      draw([]);
      changeWall(0);
    });
  }
  function command() {
    const values = dimensions(length);
    const v = values[0]!;
    if (!v || !values.every((n) => Number.isFinite(n) && n > 0)) {
      warn("اندازهٔ مثبت با دقت یک‌دهم میلی‌متر وارد کن.");
      return;
    }
    if (busy) {
      if (values.length !== 1) {
        warn("طول هر دیوار را جداگانه وارد کن.");
        return;
      }
      const p = trace[trace.length - 1]!,
        a = (angle * Math.PI) / 180;
      if (!Number.isFinite(a)) {
        warn("زاویه را وارد کن.");
        return;
      }
      tracePoint({
        x: +(p.x + v * Math.cos(a)).toFixed(6),
        y: +(p.y + v * Math.sin(a)).toFixed(6),
      });
    } else
      attempt(() => {
        if (unapplied.length) throw Error("ابتدا تغییرات پنل را اعمال کن.");
        if (active?.row) {
          if (values.length !== 3)
            throw Error("عرض، ارتفاع و عمق یونیت را به‌ترتیب وارد کن.");
          const model = formOf(active.row);
          if (!model) throw Error("این یونیت را در بخش پیشرفته ویرایش کن.");
          const next = editWidth(
            room,
            draft,
            active,
            { ...model, width: v, height: values[1]!, depth: values[2]! },
            active.start,
            active.bottom,
            active.wall,
            active.kind === "unit" ? (active.setback ?? 0) : 0,
            follow,
          );
          savePlan(next.room, next.row);
          type("");
          return;
        }
        if (custom)
          throw Error("برای تغییر پلان چندضلعی ابزار دیوار را انتخاب کن.");
        if (values.length !== 2)
          throw Error(
            "دو عدد برای اتاق یا سه عدد برای عرض، ارتفاع و عمق یونیت انتخابی وارد کن.",
          );
        savePlan({ ...room, points: rectangle(v, values[1]!).points });
        type("");
        changeWall(0);
      });
  }
  React.useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector(
          'dialog.room-cal[open],[data-testid="workshop-settings-drawer"]',
        )
      )
        return;
      if (e.key === "Escape") {
        draw([]);
        warn("");
        choose("");
        type("");
        return;
      }
      if (
        (e.target as HTMLElement)?.closest(
          "input,select,textarea,[contenteditable]",
        )
      )
        return;
      if (
        !pending &&
        !busy &&
        active?.row &&
        formOf(active.row) &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "d"
      ) {
        e.preventDefault();
        if (!e.repeat) place(formOf(active.row)!.kind, active);
        return;
      }
      if (
        !pending &&
        !busy &&
        (view === "plan" || view === "front") &&
        active &&
        ["ArrowLeft", "ArrowRight"].includes(e.key) &&
        !e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        !(e.target as HTMLElement).closest("button")
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        modify(
          active,
          tenth(active.start + (e.key === "ArrowRight" ? step : -step)),
        );
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        ["z", "y"].includes(e.key.toLowerCase())
      ) {
        e.preventDefault();
        history(e.key.toLowerCase() === "z" && !e.shiftKey);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const used = items
    .filter(
      (f) =>
        f.wall === wall && f.bottom === 0 && (f.kind !== "unit" || !f.setback),
    )
    .reduce((sum, f) => sum + f.width, 0);
  const ready = !!draft.roomPlan;
  const custom = !isRectangle(room);
  const ordered = [...items].sort(
    (a, b) => a.wall - b.wall || a.start - b.start,
  );
  const other = draft.rows.filter(
    (r) => !items.some((f) => f.id === r.studioRowId),
  );
  return (
    <PendingForms.Provider value={register}>
      <section
        dir="rtl"
        aria-label="طراحی آشپزخانه"
        className="room-studio"
        data-testid="room-studio"
      >
        {panel && (
          <RoomPanels
            kind={panel}
            applyWalls={(next, i) => {
              savePlan(next);
              changeWall(i);
              openPanel(undefined);
              clearForm((n) => n + 1);
            }}
            selected={selected}
            placed={(id) => {
              openPanel(undefined);
              clearForm((n) => n + 1);
              choose(id);
              get().setActiveRow(id);
              changeView(panel === "volume" ? "model" : "front");
            }}
            room={room}
            wall={wall}
            close={() => {
              openPanel(undefined);
              clearForm((n) => n + 1);
            }}
          />
        )}
        {calibrating && (
          <RoomCalibration
            engineering={() => {
              configure(false);
              openPanel("settings");
            }}
            draft={draft}
            close={(ok) => {
              configure(false);
              if (ok) {
                clearForm((n) => n + 1);
                warn("");
              }
            }}
          />
        )}
        <header className="room-line">
          <button onClick={home} title="پروژه‌ها" aria-label="پروژه‌ها">
            <ArrowRight />
            پروژه‌ها
          </button>
          {editing ? (
            <input
              aria-label="نام پروژه"
              autoFocus
              defaultValue={title}
              onBlur={(e) => {
                if (e.target.value.trim()) rename(e.target.value.trim());
                setEditing(false);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
            />
          ) : (
            <button className="room-title" onClick={() => setEditing(true)}>
              {title}
            </button>
          )}
          <button
            title="جزئیات پروژه و قیمت‌گذاری"
            aria-label="جزئیات پروژه"
            disabled={pending || busy}
            data-testid="room-project"
            onClick={() => {
              play(false);
              openPanel("project");
            }}
          >
            <ClipboardList />
          </button>
          <button
            title="ذخیره پروژه"
            aria-label="ذخیره"
            disabled={busy}
            onClick={() => {
              if (!ready) get().editRoom(room);
              save();
            }}
          >
            <Save />
            ذخیره
          </button>
          <small role="status">{status}</small>
          <i />
          <button
            disabled={!canUndo && !busy}
            title="واگرد"
            onClick={() => history(true)}
          >
            <Undo2 />
          </button>
          <button
            disabled={!canRedo || busy}
            title="انجام دوباره"
            onClick={() => history(false)}
          >
            <Redo2 />
          </button>
          {board && (
            <button
              title="ترسیم آزاد"
              aria-label="ترسیم آزاد"
              disabled={busy || pending}
              onClick={board}
            >
              <PencilRuler />
              ترسیم آزاد
            </button>
          )}
          <button
            disabled={busy || pending}
            title={
              pending
                ? "ابتدا تغییرات باز را ثبت یا لغو کن"
                : "ورق، نوار، ابزار، لولا، ریل و لقی"
            }
            aria-label="تنظیمات کارگاه"
            data-testid="room-calibration"
            onClick={() => {
              play(false);
              configure(true);
            }}
          >
            <SlidersHorizontal /> تنظیمات کارگاه
          </button>

          <button
            title="پیشرفته"
            aria-label="پیشرفته"
            disabled={busy || pending}
            onClick={advanced}
          >
            <AdvancedIcon />
            پیشرفته
          </button>
          {view !== "parts" && (
            <button
              aria-label="خروجی قطعات"
              data-testid="room-pack"
              disabled={
                pending ||
                busy ||
                !!problem ||
                !!mismatch ||
                !allParts.length ||
                compiledPlan.dfm.status === "BLOCKED"
              }
              title="تمام قطعات پروژه، DXF، جدول برش و سوراخ‌ها"
              onClick={() =>
                attempt(() => {
                  downloadPack(allParts, draft, true);
                })
              }
            >
              <Layers />
              خروجی قطعات
            </button>
          )}
          <button
            className="room-primary"
            aria-label="چیدمان و برش"
            data-testid="room-nest"
            disabled={
              pending ||
              busy ||
              !!problem ||
              !!mismatch ||
              compiledPlan.dfm.status === "BLOCKED" ||
              !draft.rows.length
            }
            title={pendingPress ? PRESS_REVIEW : "چیدمان و برش"}
            onClick={nest}
          >
            <Scissors />
            چیدمان و برش
          </button>
        </header>
        <div className="room-line room-tools">
          <button
            title={busy ? "لغو رسم" : "دیوار"}
            aria-label={busy ? "لغو رسم" : "دیوار"}
            aria-pressed={busy}
            onClick={() => {
              if (busy) {
                draw([]);
                type("");
                return;
              }
              changeView("plan");
              draw([{ x: 0, y: 0 }]);
              type("");
              turn(0);
              choose("");
              input.current?.focus();
            }}
          >
            <PencilRuler />
            {busy ? "لغو رسم" : "دیوار"}
          </button>
          {(Object.keys(openingNames) as Opening["kind"][]).map((k) => {
            const Icon = openingIcons[k];
            return (
              <button
                title={openingNames[k]}
                aria-label={openingNames[k]}
                key={k}
                disabled={busy}
                data-testid={"place-" + k}
                onClick={() => place(k)}
              >
                <Icon />
                {openingNames[k]}
              </button>
            );
          })}
          <span className="room-divider" />
          <button
            title="تأسیسات"
            aria-label="تأسیسات"
            data-testid="room-utilities"
            disabled={busy || pending}
            onClick={() => {
              play(false);
              openPanel("utilities");
            }}
          >
            <PlugZap />
          </button>
          <span className="room-divider" />
          <button
            title="جای‌گذاری یونیت در فرم"
            aria-label="جای‌گذاری یونیت در فرم"
            data-testid="room-fit"
            disabled={busy || pending}
            onClick={() => {
              play(false);
              openPanel("fit");
            }}
          >
            <Scan />
          </button>
          <button
            data-testid="room-volume"
            title="ساخت بدنه داخل حجم"
            aria-label="ساخت بدنه داخل حجم"
            disabled={busy || pending}
            onClick={() => {
              play(false);
              openPanel("volume");
            }}
          >
            <BoxSelect />
          </button>
          {presets.map((k, i) => (
            <button
              key={k}
              disabled={busy}
              title={kinds[k]}
              aria-label={kinds[k]}
              data-testid={"place-" + k}
              onClick={() => place(k)}
            >
              {k === "cafe" ? (
                <Coffee />
              ) : (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                >
                  <path
                    d={
                      [
                        "M2 6H22V21H2ZM12 6V21M2 3H22",
                        "M2 3H22V16H2ZM12 3V16",
                        "M6 2H18V22H6ZM6 10H18",
                        "M3 3H21V21H3ZM3 9H21M3 15H21",
                        "M2 5H22M2 12H22M2 19H22",
                        "M2 11H22L20 19H4ZM12 10V4H17V7",
                        "M2 5H22V19H2ZM7 10H10M14 14H17",
                        "M1 5H23V8H1ZM4 8V20H20V8M12 8V20M12 14H20",
                        "M3 3H21V12H12V21H3ZM3 3L12 12",
                        "M3 3H21V11L11 21H3Z",
                      ][i]
                    }
                  />
                </svg>
              )}
              {kinds[k]}
            </button>
          ))}
        </div>
        <nav className="room-line">
          {(Object.keys(views) as View[]).map((k) => {
            const Icon = icons[k];
            return (
              <button
                key={k}
                disabled={busy}
                title={views[k]}
                aria-label={views[k]}
                data-testid={"room-" + k}
                aria-pressed={view === k}
                onClick={() => changeView(k)}
              >
                <Icon />
                {views[k]}
              </button>
            );
          })}
          <span className="room-divider" />
          <button
            title="ورود سریع در و ستون"
            aria-label="ورود سریع"
            data-testid="room-grid"
            disabled={pending || busy}
            onClick={() => {
              play(false);
              openPanel("grid");
            }}
          >
            <TableProperties />
          </button>
          <button
            title="مدیریت دیوارها"
            aria-label="مدیریت دیوارها"
            data-testid="room-walls"
            disabled={busy || pending}
            onClick={() => manageWall(wall)}
          >
            <Ruler />
          </button>
          <select
            title="دیوار فعال · برای انتقال قطعه، Shift را نگه دار و روی دیوار کلیک کن."
            aria-label="دیوار فعال"
            value={wall}
            disabled={busy || pending}
            onChange={(e) => changeWall(+e.target.value)}
          >
            {edges.map((a, i) => (
              <option value={i} key={i}>
                {a.name ? nfa(i + 1) + " · " + a.name : "دیوار " + nfa(i + 1)} ·{" "}
                {nfa(a.len)}
              </option>
            ))}
          </select>
          <i />
          {view === "model" && (
            <>
              <button
                onClick={() => {
                  setInside(false);
                  play(!running);
                }}
                title={running ? "توقف" : "پخش حرکت"}
                aria-label={running ? "توقف" : "پخش حرکت"}
              >
                {running ? <Pause /> : <Play />}
                {running ? "توقف" : "پخش حرکت"}
              </button>
              <input
                dir="ltr"
                aria-label="درصد بازشو"
                className="room-slider"
                type="range"
                min="0"
                max="100"
                value={progress}
                onChange={(e) => {
                  play(false);
                  setInside(false);
                  position(e.target.valueAsNumber);
                }}
              />
              <button
                onClick={() => {
                  play(false);
                  position(0);
                }}
                title="بستن"
                aria-label="بستن"
              >
                <RotateCcw />
                بستن
              </button>
              {moving && (
                <button
                  title="کل یونیت"
                  aria-label="کل یونیت"
                  onClick={() => focusPart("")}
                >
                  <Box />
                  کل یونیت
                </button>
              )}
            </>
          )}
          {view === "front" || view === "model" ? (
            <button
              title="داخل یونیت"
              aria-label="داخل یونیت"
              aria-pressed={inside}
              onClick={() => setInside(!inside)}
            >
              <Eye />
              داخل یونیت
            </button>
          ) : null}
          {view !== "model" && view !== "parts" && (
            <>
              <button
                title="کوچک‌نمایی"
                disabled={zoom === 100}
                onClick={() => scale(zoom - 25)}
              >
                <Minus />
              </button>
              <button title="اندازه بوم" onClick={() => scale(100)}>
                <Maximize />
                {nfa(zoom)}٪
              </button>
              <button
                title="بزرگ‌نمایی"
                disabled={zoom >= 300}
                onClick={() => scale(zoom + 25)}
              >
                <Plus />
              </button>
            </>
          )}
        </nav>
        <main>
          <div className="room-stage">
            {view === "parts" ? (
              <PartList
                issue={pending ? "ثبت تغییرات" : mismatch}
                pick={(id) => {
                  if (items.some((f) => f.id === id)) {
                    select(id);
                    changeView("front");
                  } else {
                    get().setActiveRow(id);
                    advanced();
                  }
                }}
              />
            ) : view === "model" ? (
              <RoomView
                selectWall={pickWall}
                seek={(n) => {
                  play(false);
                  setInside(false);
                  position(n);
                }}
                selected={active?.row ? selected : ""}
                progress={progress}
                part={moving}
                room={room}
                select={select}
                inside={inside}
              />
            ) : (
              <RoomDrawing
                {...{
                  room,
                  wall,
                  items,
                  select,
                  selected,
                  zoom,
                  trace,
                  inside,
                }}
                move={(f, start, gap) =>
                  modify(f, start, f.bottom, undefined, undefined, f.wall, gap)
                }
                front={view === "front"}
                choose={pickWall}
                manage={manageWall}
                draw={tracePoint}
              />
            )}
            {view === "plan" && !busy && (
              <span className="room-area">{nfa(area(room) / 1e6)} مترمربع</span>
            )}
          </div>
          <aside key={selected + ":" + reset}>
            <div className="room-head">
              <b>{active?.label ?? "ابعاد فضا"}</b>
              {active ? (
                <button onClick={() => choose("")}>
                  اتاق <ChevronLeft />
                </button>
              ) : (
                <span>میلی‌متر</span>
              )}
            </div>
            {active ? (
              <Properties
                key={JSON.stringify([
                  active.id,
                  active.wall,
                  active.kind === "unit" ? active.setback : 0,
                  active.start,
                  active.bottom,
                  active.row ? formOf(active.row) : active,
                ])}
                preview={(id) => {
                  setView("model");
                  setInside(false);
                  focusPart(id);
                  position(70);
                  play(false);
                }}
                faces={faceId === active.id}
                show={(yes) => openFaces(yes ? active.id : "")}
                f={active}
                edges={edges}
                suggest={(i) => suggestStart(room, draft.rows, active, i)}
                modify={modify}
                remove={() => remove(active)}
                copy={() => {
                  const kind = active.row && formOf(active.row)?.kind;
                  if (kind) place(kind, active);
                }}
              />
            ) : (
              <RoomSize
                key={JSON.stringify([room.height, room.points])}
                room={room}
                busy={busy}
                apply={(r) => attempt(() => savePlan(r))}
              />
            )}
            <div className="room-head">
              <b>اجزای پلان</b>
              <span>{nfa(items.length)}</span>
            </div>
            {!items.length && (
              <p>
                دیوار را انتخاب کن و از نوار بالا در، پنجره یا یونیت اضافه کن.
              </p>
            )}
            {ordered.map((f) => (
              <button
                key={f.id}
                className="room-item"
                aria-pressed={selected === f.id}
                disabled={busy}
                onClick={() => select(f.id)}
              >
                <span>{nfa(f.wall + 1)}</span>
                {f.label}
                <i />
                <small>
                  {nfa(f.width)} × {nfa(f.height)}
                </small>
              </button>
            ))}
            {other.length > 0 && (
              <>
                <div className="room-head">خارج از پلان · در لیست ساخت</div>
                {other.map((r) => (
                  <div className="room-attach" key={r.studioRowId}>
                    <button
                      disabled={busy}
                      onClick={() => {
                        get().setActiveRow(r.studioRowId);
                        advanced();
                      }}
                    >
                      {r.label || r.kind}
                    </button>
                    {boardBody(r) && r.quantity === 1 && (
                      <button
                        disabled={busy}
                        title="قرار دادن روی دیوار فعال"
                        onClick={() =>
                          place(formOf(r)?.kind ?? "base", undefined, r)
                        }
                      >
                        <Plus />
                        روی دیوار {nfa(wall + 1)}
                      </button>
                    )}
                  </div>
                ))}
              </>
            )}
          </aside>
        </main>
        {!!draft.rows.length &&
          !error &&
          !problem &&
          !pendingPress &&
          (mismatch || compiledPlan.dfm.status === "BLOCKED") && (
            <div className="room-warning" role="alert">
              {mismatch ??
                compiledPlan.dfm.issues.find((i) => i.severity === "BLOCKED")
                  ?.message}
            </div>
          )}
        {pending && !busy && !error && !problem && (
          <div className="room-warning" role="status">
            پیش از خروجی، تغییرات را ثبت یا لغو کن.{" "}
            <button
              type="button"
              onClick={() => {
                clearForm((n) => n + 1);
                type("");
              }}
            >
              لغو ویرایش
            </button>
          </div>
        )}
        {pendingPress && !error && !problem && (
          <div className="room-warning">{PRESS_REVIEW}</div>
        )}
        {(error || problem) && (
          <div role="alert" className="room-warning">
            {error || problem}
          </div>
        )}
        <footer className="room-line">
          <Grid2X2 />
          {busy
            ? "طول ضلع " + nfa(trace.length)
            : active?.row
              ? "یونیت · عرض × ارتفاع × عمق"
              : custom
                ? "پلان چندضلعی"
                : "عرض × عمق"}
          <input
            hidden={custom && !busy && !active?.row}
            ref={input}
            aria-label="فرمان اندازه"
            dir="ltr"
            value={length}
            placeholder={
              busy
                ? "4000"
                : active?.row
                  ? [active.width, active.height, active.depth].join(" × ")
                  : "4000 × 3000"
            }
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") command();
            }}
          />
          {busy && (
            <>
              <label>
                زاویه °{" "}
                <input
                  type="number"
                  dir="ltr"
                  aria-label="زاویه"
                  step="any"
                  value={angle}
                  onChange={(e) => turn(+e.target.value)}
                />
              </label>
              <button onClick={finish}>بستن پلان</button>
            </>
          )}
          {(!custom || busy || active?.row) && (
            <button onClick={command}>ثبت ↵</button>
          )}
          {!busy && active?.row && (
            <label title="هنگام تغییر عرض، یونیت‌های چسبیده در ادامهٔ همین ردیف هم جابه‌جا شوند">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => tie(e.target.checked)}
              />{" "}
              حفظ اتصال ردیف
            </label>
          )}
          <i />
          <span>
            {busy
              ? "شروع از مبدأ، گردش ساعت‌گرد"
              : ready
                ? "باقی‌ماندهٔ ردیف زمینی " + nfa(edge.len - used) + " میلی‌متر"
                : "پلان اولیه · قابل تغییر"}
          </span>
        </footer>
      </section>
    </PendingForms.Provider>
  );
}

function isRectangle(room: Room) {
  return (
    JSON.stringify(room.points) ===
    JSON.stringify(rectangle(room.points[1]!.x, room.points[2]!.y).points)
  );
}
function RoomSize({
  room,
  apply,
  busy,
}: {
  room: Room;
  apply: (room: Room) => void;
  busy: boolean;
}) {
  const [width, w] = React.useState(room.points[1]!.x),
    [depth, d] = React.useState(room.points[2]!.y),
    [height, h] = React.useState(room.height);
  const rect = isRectangle(room);
  usePendingForm(
    height !== room.height ||
      (rect && (width !== room.points[1]!.x || depth !== room.points[2]!.y)),
  );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply({
          ...room,
          height,
          points: rect ? rectangle(width, depth).points : room.points,
          openings: room.openings.map((o) =>
            o.kind === "column"
              ? { ...o, height: room.wallSettings?.[o.wall]?.height ?? height }
              : o,
          ),
        });
      }}
    >
      {rect && (
        <>
          <Num label="عرض" value={width} set={w} />
          <Num label="عمق" value={depth} set={d} />
        </>
      )}
      <Num label="ارتفاع سقف" value={height} set={h} />
      <button disabled={busy} className="room-primary">
        ثبت ابعاد
      </button>
    </form>
  );
}
function Facades({
  form,
  update,
}: {
  form: UnitForm;
  update: (next: UnitForm) => void;
}) {
  const rows = useStudioStore((s) => s.draft.rows);
  const profile = useStudioStore(
    (s) => s.draft.workshopStandards?.roomCalibration,
  );
  const project = useStudioStore((s) => s.draft);
  const calc = project.projectSettings?.cabinetCalc
    ? resolveCabinetCalcSettings(
        project.workshopStandards,
        project.projectSettings,
      )
    : project.workshopStandards?.cabinetCalc;
  const [index, pick] = React.useState(0);
  const bays = form.bays,
    bay = bays[index]!;
  const door = bay.front === "DOOR" || bay.front === "GLASS_DOOR";
  const appliance =
    form.kind === "sink" || form.kind === "hob" || !!form.corner;
  function patch(p: Partial<Bay>) {
    update({
      ...form,
      bays: bays.map((b, i) => (i === index ? { ...b, ...p } : b)),
    });
  }
  function add() {
    update({ ...form, bays: [...bays, newBay(createRowId("bay"))] });
    pick(bays.length);
  }
  function remove() {
    update({ ...form, bays: bays.filter((_, i) => i !== index) });
    pick(Math.max(0, index - 1));
  }
  const shelves = Array.from(
    { length: Math.max(0, Math.min(8, bay.shelves || 0)) },
    (_, i) => i + 1,
  );
  const sum = bays.reduce((n, b) => n + b.weight, 0);
  return (
    <>
      <div className="room-bays">
        <div>
          <b>دهانه و نما</b>
          {!appliance && (
            <button type="button" onClick={add}>
              <Plus />
              دهانه
            </button>
          )}
        </div>
        {!appliance && rows.length > 1 && (
          <select
            className="room-reuse"
            value=""
            aria-label="برداشت نما و تقسیم‌بندی"
            onChange={(e) => {
              const row = rows.find((r) => r.studioRowId === e.target.value);
              const other = row && formOf(row);
              if (other) {
                pick(0);
                update({ ...form, bays: other.bays });
              }
            }}
          >
            <option disabled value="">
              برداشت نما و تقسیم‌بندی از…
            </option>
            {rows.map((r, i) =>
              formOf(r) ? (
                <option key={r.studioRowId} value={r.studioRowId}>
                  {nfa(i + 1)} · {r.label} · {nfa(unitDims(r).width)}
                </option>
              ) : null,
            )}
          </select>
        )}
        {bays.length > 1 && (
          <div dir="ltr" className="room-split">
            {bays.map((b, i) => (
              <button
                type="button"
                key={b.id}
                aria-pressed={index === i}
                onClick={() => pick(i)}
                title={fronts[b.front]}
                style={{ flexGrow: sum && b.weight > 0 ? b.weight : 1 }}
              >
                {nfa(i + 1)}
              </button>
            ))}
          </div>
        )}
      </div>
      <label>
        نوع نما
        <select
          aria-label="نوع نما"
          value={bay.front}
          onChange={(e) =>
            patch({ front: e.target.value as Bay["front"], from: 0, to: 0 })
          }
        >
          {Object.entries(fronts).map(([k, label]) =>
            (appliance && k === "DRAWERS") ||
            (form.corner && k === "GLASS_DOOR") ? null : (
              <option key={k} value={k}>
                {label}
              </option>
            ),
          )}
        </select>
      </label>
      {bays.length > 1 && (
        <Num
          label="سهم عرض"
          value={bay.weight}
          set={(weight) => patch({ weight })}
        />
      )}
      {bay.front === "DRAWERS" ? (
        <Num
          label="تعداد کشو"
          value={bay.drawers}
          set={(drawers) => patch({ drawers })}
        />
      ) : (
        <Num
          label="تعداد طبقه"
          value={bay.shelves}
          set={(shelves) => patch({ shelves, from: 0, to: 0 })}
        />
      )}
      {bay.front === "DRAWERS" && <RoomCafe bay={bay} patch={patch} />}
      {bay.front === "DRAWERS" && profile && (
        <small>
          لقی کارگاه · هر طرف {nfa(profile.drawerEdge)}، عمودی{" "}
          {nfa(profile.drawerGap)} میلی‌متر
        </small>
      )}
      {bay.front === "DRAWERS" && !profile && (
        <>
          <Num
            label="لقی عمودی کشو"
            value={bay.drawerGap}
            set={(drawerGap) => patch({ drawerGap })}
          />
          {calc ? (
            <small>لقی هر طرف {nfa(calc.doors.widthGapMm / 2)} میلی‌متر</small>
          ) : (
            <Num
              label="لقی هر طرف کشو"
              value={bay.drawerEdge}
              set={(drawerEdge) => patch({ drawerEdge })}
            />
          )}
        </>
      )}
      {bay.front === "DOOR" && (
        <>
          <label>
            فرم لنگه
            <select
              aria-label="فرم لنگه"
              value={bay.curve}
              onChange={(e) => patch({ curve: e.target.value as Bay["curve"] })}
            >
              {Object.entries(curves).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {bay.curve !== "FLAT" && (
            <Num
              label={bay.curve === "ROUND" ? "شعاع" : "خیز قوس"}
              value={bay.rise}
              set={(rise) => patch({ rise })}
            />
          )}
        </>
      )}
      {door && !form.corner && (
        <Num
          label="تعداد لنگه"
          value={bay.leaves}
          set={(leaves) => patch({ leaves })}
        />
      )}
      {door && shelves.length > 0 && (
        <>
          <label>
            پایین در
            <select
              aria-label="پایین در"
              value={bay.from}
              onChange={(e) => patch({ from: +e.target.value })}
            >
              <option value="0">کف یونیت</option>
              {shelves
                .filter((n) => !bay.to || n < bay.to)
                .map((n) => (
                  <option key={n} value={n}>
                    روی طبقه {nfa(n)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            بالای در
            <select
              aria-label="بالای در"
              value={bay.to}
              onChange={(e) => patch({ to: +e.target.value })}
            >
              <option value="0">سقف یونیت</option>
              {shelves
                .filter((n) => n > bay.from)
                .map((n) => (
                  <option key={n} value={n}>
                    زیر طبقه {nfa(n)}
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
      {door &&
        (profile ? (
          <>
            {!calc && bay.front === "GLASS_DOOR" && (
              <Num
                label="عرض قاب"
                value={bay.frame}
                set={(frame) => patch({ frame })}
              />
            )}
            <small>
              لقی کارگاه · طرفین {nfa(profile.doorSide)}، بین درها{" "}
              {nfa(profile.doorMiddle)}، بالا و پایین{" "}
              {nfa(profile.doorVertical)} میلی‌متر
            </small>
          </>
        ) : calc ? (
          <small>
            لقی کارگاه {nfa(calc.doors.widthGapMm)} میلی‌متر
            {bay.front === "GLASS_DOOR"
              ? " · قاب " + nfa(calc.doors.frameRailWidthMm)
              : ""}
          </small>
        ) : (
          <>
            {bay.front === "GLASS_DOOR" && (
              <Num
                label="عرض قاب"
                value={bay.frame}
                set={(frame) => patch({ frame })}
              />
            )}
            <Num
              label="لقی دور در"
              value={bay.outer}
              set={(outer) => patch({ outer })}
            />
            {bay.leaves > 1 && (
              <Num
                label="بین لنگه‌ها"
                value={bay.gap}
                set={(gap) => patch({ gap })}
              />
            )}
          </>
        ))}
      {index > 0 && (
        <button type="button" onClick={remove}>
          حذف دهانه {nfa(index + 1)}
        </button>
      )}
    </>
  );
}
function Properties({
  f,
  suggest,
  edges,
  modify,
  copy,
  remove,
  faces,
  show,
  preview,
}: {
  preview: (id: string) => void;
  faces: boolean;
  show: (v: boolean) => void;
  f: Fixture;
  suggest: (i: number) => number | undefined;
  edges: ReturnType<typeof walls>;
  modify: (
    f: Fixture,
    n: number,
    h: number,
    form?: UnitForm,
    o?: Opening,
    destination?: number,
    setback?: number,
  ) => void;
  copy: () => void;
  remove: () => void;
}) {
  const [tools, tool] = React.useState<"details" | "hardware" | "motion">(
    "details",
  );
  const hardware = tools === "hardware";
  const [gap, setGap] = React.useState(
    f.kind === "unit" ? (f.setback ?? 0) : 0,
  );
  const [dest, moveTo] = React.useState(f.wall);
  const edge = edges[dest]?.len ?? 0;
  const [start, s] = React.useState(f.start),
    [bottom, b] = React.useState(f.bottom);
  const [form, set] = React.useState(() => (f.row ? formOf(f.row) : undefined));
  const [op, put] = React.useState<Opening | undefined>(() =>
    f.kind === "unit"
      ? undefined
      : {
          kind: f.kind,
          id: f.id,
          wall: f.wall,
          width: f.width,
          height: f.height,
          sill: f.sill,
          depth: f.depth,
          start: f.start,
          reverse: f.reverse,
        },
  );
  const [dirty, touch] = React.useState(false);
  const initial = React.useRef(
    JSON.stringify([form, op, dest, start, bottom, gap]),
  );
  const changed =
    initial.current !== JSON.stringify([form, op, dest, start, bottom, gap]);
  usePendingForm(changed);
  const width = form?.width ?? op?.width ?? f.width;
  function attr(
    key:
      | "width"
      | "height"
      | "depth"
      | "plinth"
      | "radius"
      | "cutWidth"
      | "cutDepth",
    label: string,
  ) {
    const value = form
      ? form[key]
      : key === "width" || key === "height" || key === "depth"
        ? op?.[key]
        : undefined;
    return value === undefined ? null : (
      <Num
        label={label}
        value={value}
        set={(v) => {
          if (form) {
            touch(true);
            set({ ...form, [key]: v });
          } else if (op) put({ ...op, [key]: v });
        }}
      />
    );
  }
  return (
    <>
      {!form && f.row && (
        <button
          type="button"
          onClick={() => tool(hardware ? "details" : "hardware")}
        >
          {hardware ? "موقعیت" : "یراق"}
        </button>
      )}
      {form && (
        <div className="room-property-tabs">
          <button
            type="button"
            aria-pressed={tools === "details" && !faces}
            onClick={() => {
              tool("details");
              show(false);
            }}
          >
            بدنه و ابعاد
          </button>
          <button
            type="button"
            aria-pressed={tools === "details" && faces}
            onClick={() => {
              tool("details");
              show(true);
            }}
          >
            نما و طبقه
          </button>
          <button
            type="button"
            disabled={changed}
            title={changed ? "ابتدا تغییرات را اعمال کن" : "یراق و سوراخ‌کاری"}
            aria-pressed={hardware}
            onClick={() => tool("hardware")}
          >
            یراق
          </button>
          <button
            type="button"
            disabled={changed}
            aria-pressed={tools === "motion"}
            onClick={() => tool("motion")}
          >
            خم و حرکت
          </button>
        </div>
      )}
      {tools === "motion" && f.row ? (
        <Mechanisms row={f.row} preview={preview} />
      ) : hardware && f.row ? (
        <RoomFittings row={f.row} />
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            modify(f, start, bottom, dirty ? form : undefined, op, dest, gap);
          }}
        >
          {(!form || !faces) && (
            <>
              <label className="room-destination">
                دیوار نصب
                <select
                  aria-label="دیوار نصب"
                  value={dest}
                  onChange={(e) => {
                    moveTo(+e.target.value);
                    s(suggest(+e.target.value) ?? 0);
                  }}
                >
                  {edges.map((a, i) => (
                    <option key={i} value={i}>
                      {a.name
                        ? nfa(i + 1) + " · " + a.name
                        : "دیوار " + nfa(i + 1)}{" "}
                      · {nfa(a.len)}
                    </option>
                  ))}
                </select>
              </label>
              <Num label="از ابتدای دیوار" value={start} set={s} />
              <label>
                تا انتهای دیوار
                <button
                  type="button"
                  title="وسط دیوار"
                  onClick={() => s((edge - width) / 2)}
                >
                  <Crosshair />
                  {nfa(edge - start - width)} · وسط
                </button>
              </label>
              {attr("width", "عرض")}
              {op?.kind !== "column" && attr("height", "ارتفاع")}
              {(form || op?.kind === "column") && attr("depth", "عمق")}
              {(f.row || op?.kind === "window") && (
                <Num label="فاصله از کف" value={bottom} set={b} />
              )}
              {f.row && <Num label="فاصله از دیوار" value={gap} set={setGap} />}
              {op?.kind === "door" && (
                <button
                  type="button"
                  onClick={() => put({ ...op, reverse: !op.reverse })}
                >
                  تغییر لولا · {op.reverse ? "راست" : "چپ"}
                </button>
              )}
              {form && (
                <>
                  {form.corner ? (
                    <>
                      <Num
                        label="عرض برگشت"
                        value={form.corner.returnMm}
                        set={(v) => {
                          touch(true);
                          set({
                            ...form,
                            corner: { ...form.corner!, returnMm: v },
                          });
                        }}
                      />
                      <Num
                        label="عمق بازو"
                        value={form.corner.runMm}
                        set={(v) => {
                          touch(true);
                          set({
                            ...form,
                            corner: { ...form.corner!, runMm: v },
                          });
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          touch(true);
                          set({
                            ...form,
                            corner: {
                              ...form.corner!,
                              mirror: !form.corner!.mirror,
                            },
                          });
                        }}
                      >
                        برگشت {form.corner.mirror ? "راست" : "چپ"} ⇄
                      </button>
                      <small>بدنهٔ کنج بدون پشت و پاخور، با سقف مستقل</small>
                    </>
                  ) : (
                    <>
                      {attr("plinth", "پاخور")}
                      <label>
                        پشت یونیت
                        <select
                          value={form.back}
                          onChange={(e) => {
                            touch(true);
                            set({
                              ...form,
                              back: e.target.value as UnitForm["back"],
                            });
                          }}
                        >
                          {Object.entries(backs).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {form.kind === "sink" || form.kind === "hob" ? (
                        <>
                          {attr("cutWidth", "عرض برش صفحه")}
                          {attr("cutDepth", "عمق برش صفحه")}
                          <small>
                            برش وسط صفحه است. پیش از تولید با شابلون محصول تطبیق
                            بده.
                          </small>
                        </>
                      ) : (
                        form.kind !== "island" && (
                          <label>
                            <input
                              type="checkbox"
                              checked={form.top}
                              onChange={(e) => {
                                touch(true);
                                set({ ...form, top: e.target.checked });
                              }}
                            />{" "}
                            صفحهٔ مستقل
                          </label>
                        )
                      )}
                      {form.top && attr("radius", "شعاع گوشهٔ صفحه")}
                    </>
                  )}
                </>
              )}
            </>
          )}
          {faces && form && (
            <Facades
              form={form}
              update={(v) => {
                touch(true);
                set(v);
              }}
            />
          )}
          <button className="room-primary room-apply">اعمال تغییرات</button>
          {form && (
            <button
              type="button"
              disabled={changed}
              onClick={copy}
              title="تکرار یونیت همراه با نما و یراق"
            >
              <Copy />
              تکرار یونیت
            </button>
          )}
          <button type="button" onClick={remove}>
            <Trash2 />
            حذف
          </button>
        </form>
      )}
    </>
  );
}
