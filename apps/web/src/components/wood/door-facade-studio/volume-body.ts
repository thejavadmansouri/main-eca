import {
  type StudioDraft,
  type StudioRow,
  compileStudioDraftToOrderPlan,
  validPanelOutline,
} from "@warehouse-os/wood-engine";
import { assemblyOf } from "./board-furniture";
import { isPartOrLayerLocked } from "./studio-store";
import {
  defaults,
  formOf,
  roomUnit,
  checkedRoom,
  type Room,
} from "./room-model";
import { type Envelope, floorMm, rearPlane } from "./solid-envelope";
import { studioPlanToWizardNestingParts } from "./studio-wizard-adapter";
import { outputProblem } from "./room-output";
type Point = { xMm: number; yMm: number };
const mm = (n: number) => +n.toFixed(6);
function simplify(line: Point[]) {
  const out: Point[] = [];
  for (const c of line) {
    while (out.length > 1) {
      const a = out[out.length - 2]!,
        b = out[out.length - 1]!;
      if (
        Math.abs(
          (b.xMm - a.xMm) * (c.yMm - b.yMm) - (b.yMm - a.yMm) * (c.xMm - b.xMm),
        ) > 1e-8
      )
        break;
      out.pop();
    }
    out.push(c);
  }
  return out;
}
// Shape an open carcass without bending the material. Each slab is restricted
// to the first continuous interior interval across its entire thickness.
export function shapeBody(
  s: Envelope,
  gap: number,
  shelves: number,
  draft: StudioDraft,
) {
  if (!Number.isInteger(shelves) || shelves < 0 || shelves > 12)
    throw Error("تعداد طبقات بین صفر و ۱۲ است.");
  const frame = rearPlane(s, gap),
    { w, h } = frame;
  const depth = floorMm(s.span[2] - frame.z - gap);
  const f = defaults("shelf");
  f.width = w;
  f.height = h;
  f.depth = depth;
  f.bays[0]!.shelves = shelves;
  const row = roomUnit(f, draft);
  const spec = assemblyOf(row);
  const parts = spec.parts;
  const sides = parts.filter((p) => p.orientation === "VERTICAL_SIDE");
  if (sides.length !== 2) throw Error("این حجم به دو پهلوی پیوسته نیاز دارد.");
  const left = Math.min(
    ...sides.map((p) => p.localTransformMm.xMm - p.dimsMm.thicknessMm / 2),
  );
  const rear = Math.min(
    ...sides.map((p) => p.localTransformMm.zMm - p.dimsMm.heightMm / 2),
  );
  const floor = Math.min(
    ...sides.map((p) => p.localTransformMm.yMm - p.dimsMm.widthMm / 2),
  );
  let totalDepth = 0;
  const panels: {
    name: string;
    side: boolean;
    length: number;
    min: number;
    max: number;
    path: Point[];
  }[] = [];
  for (const p of parts) {
    const side = p.orientation === "VERTICAL_SIDE";
    if (p.semanticRole === "BACK") {
      if (
        p.localTransformMm.zMm + p.dimsMm.thicknessMm / 2 - rear >
        frame.depth
      )
        throw Error("عمق برای پشت‌بند کافی نیست.");
      continue;
    }
    if (!side && p.orientation !== "HORIZONTAL_BOARD")
      throw Error("قطعهٔ ناسازگار با حجم · " + p.label);
    const tr = p.localTransformMm,
      { widthMm: length, heightMm: old, thicknessMm: t } = p.dimsMm;
    const x = tr.xMm - left - (side ? t : length) / 2,
      y = tr.yMm - floor - (side ? length : t) / 2;
    const back = mm(tr.zMm - old / 2 - rear),
      frontGap = Math.max(0, mm(depth - back - old));
    if (
      x < -0.001 ||
      y < -0.001 ||
      back < -0.001 ||
      x + (side ? t : length) > w + 0.001 ||
      y + (side ? length : t) > h + 0.001
    )
      throw Error("قطعه از پشت یا کنارهٔ حجم خارج است · " + p.label);
    const n = Math.min(384, Math.max(8, Math.ceil(length / 6)));
    const at = (i: number) => mm((length * i) / n);
    const allowance = frame.z + gap + back + frontGap;
    function section(a: number, width: number, slope = 0) {
      const axis = side ? 1 : 0,
        origin = (side ? frame.y + y : frame.x + x) + a;
      return (
        s.stop(
          frame.x + x + (side ? 0 : a) - gap,
          frame.y + y + (side ? a : 0) - gap,
          (side ? t : width) + 2 * gap,
          (side ? width : t) + 2 * gap,
          frame.z - gap,
          slope
            ? (q) => slope * (q[axis] - origin) + Math.abs(slope) * gap
            : undefined,
        ) - allowance
      );
    }
    const limits = Array.from({ length: n + 1 }, (_, i) =>
      Math.min(old, section(at(i), 0)),
    );
    const cut = limits.slice();
    // The difference between the candidate line and each clipped triangle is
    // affine. Its extrema are at the vertices, including the clearance offset.
    for (let i = 0; i < n; i++) {
      const a = at(i),
        width = at(i + 1) - a,
        first = limits[i]!,
        last = limits[i + 1]!;
      const loss = Math.max(
        0,
        first - section(a, width, (last - first) / width),
      );
      cut[i] = Math.min(cut[i]!, first - loss);
      cut[i + 1] = Math.min(cut[i + 1]!, last - loss);
    }
    const d = floorMm(Math.max(...cut)),
      min = floorMm(Math.min(...cut));
    if (min < 80) throw Error("عمق مفید قطعه کافی نیست · " + p.label);
    const edge = simplify(
      cut.map((v, i) => ({
        xMm: at(i),
        yMm: mm(d - Math.min(d, Math.floor((v + 1e-8) * 1000) / 1000)),
      })),
    );
    const actual = mm(d - Math.min(...edge.map((q) => q.yMm)));
    const path = [
      ...edge.map((q) => ({ ...q, yMm: mm(q.yMm + actual - d) })),
      { xMm: length, yMm: actual },
      { xMm: 0, yMm: actual },
    ];
    if (!validPanelOutline(path, length, actual))
      throw Error("هندسهٔ برش نامعتبر است · " + p.label);
    p.dimsMm.heightMm = actual;
    tr.zMm = rear + back + actual / 2;
    p.metadata = {
      ...p.metadata,
      volumeSection: true,
      ...(actual > min ? { roomOutline: path } : {}),
    };
    totalDepth = Math.max(totalDepth, back + actual);
    panels.push({ name: p.label, side, length, min, max: actual, path });
  }
  if (!panels.length) throw Error("صفحه‌ای برای ساخت پیدا نشد.");
  for (const p of parts) p.localTransformMm.zMm -= rear + totalDepth / 2;
  spec.overallDimsMm.depthMm = mm(totalDepth);
  // The editable pieces now hold the authoritative shape; regenerating a
  // rectangular furniture template would erase the individually trimmed profiles.
  delete spec.furnitureConfig;
  row.label = "بدنهٔ حجمی";
  return { row, panels, frame, totalDepth };
}
// Keep drawer, door and hardware relationships by rebuilding the original
// parametric unit inside a verified, rectangular interior section.
export function fitCabinet(
  s: Envelope,
  gap: number,
  draft: StudioDraft,
  source: StudioRow,
): ReturnType<typeof shapeBody> {
  const form = formOf(source);
  if (
    !form ||
    source.locked ||
    source.quantity !== 1 ||
    source.boardSupport ||
    isPartOrLayerLocked(draft, source.studioRowId) ||
    source.hiddenInScene ||
    assemblyOf(source).parts.some(
      (p) =>
        p.locked ||
        p.metadata?.doorBend ||
        p.metadata?.boardOffsets ||
        p.metadata?.roomMotion ||
        p.localTransformMm.rotYDeg,
    )
  )
    throw Error("برای این یونیت تغییر خودکار ابعاد مجاز نیست.");
  const frame = rearPlane(s, gap);
  let width = frame.w,
    height = frame.h,
    depth = frame.depth;
  for (let i = 0; i < 4; i++) {
    const row = roomUnit({ ...form, width, height, depth }, draft, source);
    const compiled = compileStudioDraftToOrderPlan(
      { ...draft, roomPlan: undefined, rows: [row] },
      { orderId: draft.orderId ?? "volume" },
    );
    const parts = compiled.rows[0]?.parametricAssembly?.parts.filter(
      (p) => !p.visibilityFlags.excludeFromBuild,
    );
    if (!parts?.length) throw Error("کنترل حجم یونیت ممکن نیست.");
    const span = (
      axis: "xMm" | "yMm" | "zMm",
      size: "widthMm" | "heightMm" | "depthMm",
    ) =>
      Math.max(
        ...parts.map(
          (p) => p.localTransformMm[axis] + p.worldBoxDimsMm[size] / 2,
        ),
      ) -
      Math.min(
        ...parts.map(
          (p) => p.localTransformMm[axis] - p.worldBoxDimsMm[size] / 2,
        ),
      );
    const dx = span("xMm", "widthMm") - frame.w,
      dy = span("yMm", "heightMm") - frame.h,
      dz = span("zMm", "depthMm") - frame.depth;
    if (Math.max(dx, dy, dz) <= 0.000001)
      return {
        row,
        panels: [],
        frame: { ...frame, w: width, h: height },
        totalDepth: depth,
      };
    width = floorMm(width - Math.max(0, dx));
    height = floorMm(height - Math.max(0, dy));
    depth = floorMm(depth - Math.max(0, dz));
  }
  throw Error("قطعات یا نمای یونیت از حجم بیرون می‌زنند.");
}
export function placeVolume(
  body: ReturnType<typeof shapeBody>,
  room: Room,
  draft: StudioDraft,
  wall: number,
  start: number,
  bottom: number,
  setback: number,
) {
  if (![start, bottom, setback].every((n) => Number.isFinite(n) && n >= 0))
    throw Error("مبدأ حجم نامعتبر است.");
  const { row, frame } = body,
    rows = [
      ...draft.rows.filter((r) => r.studioRowId !== row.studioRowId),
      row,
    ];
  const prior = room.placements.find((p) => p.rowId === row.studioRowId);
  if (prior?.fit) throw Error("ابتدا مرز قبلی یونیت را آزاد کن.");
  const plan = checkedRoom(
    {
      ...room,
      placements: [
        ...room.placements.filter((p) => p.rowId !== row.studioRowId),
        {
          ...prior,
          rowId: row.studioRowId,
          wall,
          start: mm(start + frame.x),
          bottom: mm(bottom + frame.y),
          setback: mm(setback + frame.z),
        },
      ],
    },
    rows,
  );
  const compiled = compileStudioDraftToOrderPlan(
    { ...draft, rows, roomPlan: plan },
    { orderId: draft.orderId ?? "volume" },
  );
  const issue = compiled.dfm.issues.find((i) => i.severity === "BLOCKED");
  if (issue) throw Error(issue.message);
  const raw = studioPlanToWizardNestingParts(compiled).nestableRawParts;
  const mismatch = outputProblem(compiled, raw);
  if (mismatch) throw Error(mismatch);
  if (body.panels.length)
    for (const p of assemblyOf(row).parts) {
      const item = raw.find(
        (q) => q.studioRowId === row.studioRowId && q.partKey === p.partKey,
      );
      if (
        !item ||
        Math.abs(item.finishedDims.heightMm - p.dimsMm.heightMm) > 0.001 ||
        Math.abs(item.finishedDims.widthMm - p.dimsMm.widthMm) > 0.001 ||
        (p.metadata?.roomOutline &&
          !item.cncOps?.some((o) => o.type === "PANEL_OUTLINE"))
      )
        throw Error("ابعاد برش با حجم یکسان نیست · " + p.label);
    }
  return { plan, row };
}
