import { utilityLabels } from "@warehouse-os/wood-engine";
import {
  compoundDoor,
  compoundPoint,
  bendSection,
  developDoor,
  cornerContour,
  type ParametricAssemblySpec,
} from "@warehouse-os/wood-engine";
import { snapOffset, tenth } from "./room-accuracy";
import * as React from "react";
import {
  walls,
  type Fixture,
  type Point,
  type Room,
  formOf,
} from "./room-model";
type Props = {
  room: Room;
  wall: number;
  items: Fixture[];
  selected: string;
  front: boolean;
  zoom: number;
  trace: Point[];
  inside: boolean;
  select: (id: string) => void;
  choose: (wall: number, transfer: boolean) => void;
  manage: (wall: number) => void;
  draw: (p: Point) => void;
  move: (f: Fixture, offset: number, gap?: number) => void;
};
const points = (p: Point[]) => p.map((q) => q.x + "," + q.y).join(" ");
const mm = (n: number) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: 1, useGrouping: false });
// Draw the solver's finished faces at their actual assembly coordinates.
function Elevation({ f, inside }: { f: Fixture; inside: boolean }) {
  if (!f.row) return null;
  const spec = f.row.spec as ParametricAssemblySpec;
  if (!Array.isArray(spec.parts)) return null;
  const visible = [
    "SIDE_LEFT",
    "SIDE_RIGHT",
    "DIVIDER",
    "TOP",
    "BOTTOM",
    "COUNTERTOP",
    "PLINTH",
    "CUSTOM",
    "SHELF",
    "FLOATING_SHELF",
    "ARCH_FACIA",
    "STEMWARE_RACK",
    ...(inside ? ["DRAWER_BACK"] : ["DOOR", "DRAWER_FRONT"]),
  ];
  const parts = spec.parts
    .filter(
      (p) =>
        visible.includes(p.semanticRole) && !p.visibilityFlags?.hiddenInScene,
    )
    .sort(
      (a, b) =>
        visible.indexOf(a.semanticRole) - visible.indexOf(b.semanticRole),
    );
  return (
    <>
      {parts.map((p) => {
        const dims = p.dimsMm,
          t = p.localTransformMm;
        const w =
          p.orientation === "VERTICAL_SIDE" ? dims.thicknessMm : dims.widthMm;
        const h =
          p.orientation === "VERTICAL_SIDE"
            ? dims.widthMm
            : p.orientation === "HORIZONTAL_BOARD"
              ? dims.thicknessMm
              : dims.heightMm;
        const projection = Math.abs(
          Math.cos(((t.rotYDeg ?? 0) * Math.PI) / 180),
        );
        const contour = p.metadata?.roomOutline as
          { xMm: number; yMm: number }[] | undefined;
        const x = f.width / 2 + t.xMm - (w * projection) / 2,
          y = f.height - t.yMm - h / 2;
        const feature = p.faces?.FRONT?.surface?.faceFeatures?.find(
          (a) => a.kind === "WINDOW_OPENING",
        );
        const face =
          p.semanticRole === "DOOR" || p.semanticRole === "DRAWER_FRONT";
        return (
          <g
            key={p.partId}
            transform={
              "translate(" + x + " " + y + ") scale(" + projection + " 1)"
            }
          >
            <title>{p.label + " · " + mm(w) + " × " + mm(h)}</title>
            {contour && (face || p.semanticRole === "ARCH_FACIA") ? (
              <polygon
                points={contour.map((q) => q.xMm + "," + (h - q.yMm)).join(" ")}
                fill={f.bottom ? "#d6e8f5" : "#f5e8d7"}
              />
            ) : (
              <rect
                width={w}
                height={h}
                fill={
                  face
                    ? f.bottom
                      ? "#d6e8f5"
                      : "#f5e8d7"
                    : p.semanticRole === "PLINTH"
                      ? "#605950"
                      : "#c3af97"
                }
              />
            )}
            {feature && feature.kind === "WINDOW_OPENING" && (
              <rect
                x={feature.xMm}
                y={feature.yMm}
                width={feature.widthMm}
                height={feature.heightMm}
                fill="#a4ccdc"
                fillOpacity=".8"
              />
            )}
            {p.semanticRole === "DRAWER_FRONT" && (
              <path strokeWidth="12" d={"M" + (w / 2 - 50) + " 40h100"} />
            )}
          </g>
        );
      })}
    </>
  );
}
function DrawingItem({
  f,
  front,
  inside,
}: {
  f: Fixture;
  front: boolean;
  inside: boolean;
}) {
  const w = f.width,
    h = front ? f.height : f.depth,
    form = f.row && formOf(f.row);
  if (f.kind === "window")
    return (
      <g stroke="#267b9e" fill="#c7e9f8">
        <rect y={front ? 0 : -26} width={w} height={front ? h : 52} />
        <path d={"M" + w / 2 + " 0v" + h} />
      </g>
    );
  if (f.kind === "door")
    return (
      <g
        transform={f.reverse ? "translate(" + w + " 0) scale(-1 1)" : undefined}
        stroke="#985d2e"
        fill="#fff4dd"
      >
        {front ? (
          <>
            <rect width={w} height={h} />
            <circle cx={w - 100} cy={h * 0.53} r={22} fill="#824927" />
          </>
        ) : (
          <>
            <path
              d={"M0 0H" + w + "A" + w + " " + w + " 0 0 1 0 " + w + "Z"}
              fillOpacity=".55"
              strokeDasharray="28 14"
            />
            <path d={"M0 0v" + w} strokeWidth="24" />
            <path d={"M0 0h" + w} stroke="white" strokeWidth="24" />
          </>
        )}
      </g>
    );
  if (f.kind === "column")
    return (
      <rect width={w} height={h} fill="url(#kardo-post)" stroke="#544f49" />
    );
  if (form?.corner && !front) {
    const c = form.corner,
      poly = cornerContour(w, h, c.returnMm, c.runMm, c).map((p) => ({
        x: p.xMm,
        y: h - p.yMm,
      }));
    return (
      <g stroke="#70583e" fill="#f1dfc6">
        <polygon points={points(poly)} />
        <polyline
          points={points(
            poly.slice(
              c.mirror ? 2 : 1,
              c.mirror ? poly.length - 1 : poly.length - 2,
            ),
          )}
          strokeWidth={14}
          stroke="#946330"
          fill="none"
        />
      </g>
    );
  }
  const upper = f.bottom > 0;
  return (
    <g
      stroke={upper ? "#3c779e" : "#6b543d"}
      fill={upper ? "#c5e2f5" : "#f1dfc6"}
      fillOpacity={!front && upper ? 0.72 : 1}
    >
      <rect
        width={w}
        height={h}
        rx={!front && form?.top ? form.radius : 0}
        strokeDasharray={!front && upper ? "30 12" : undefined}
      />
      {front ? (
        <Elevation f={f} inside={inside} />
      ) : (
        <>
          {f.row &&
            ((f.row.spec as unknown as ParametricAssemblySpec).parts ?? []).map(
              (p) => {
                if (!p.metadata?.doorBend) return null;
                const t = p.localTransformMm,
                  d = p.dimsMm;
                if (
                  (p.metadata.doorBend as { crossRise?: number }).crossRise !==
                  undefined
                ) {
                  try {
                    const m = compoundDoor(
                      d.widthMm,
                      d.heightMm,
                      d.thicknessMm,
                      p.metadata.doorBend,
                    );
                    return (
                      <g key={p.partId}>
                        {[0, 1].map((v) => (
                          <polyline
                            key={v}
                            fill="none"
                            stroke="#206298"
                            strokeDasharray={v ? "14 8" : undefined}
                            points={Array.from(
                              { length: m.x.segments + 1 },
                              (_, i) => {
                                const q = compoundPoint(
                                  m,
                                  (2 * i) / m.x.segments - 1,
                                  v,
                                  1,
                                );
                                return (
                                  w / 2 +
                                  t.xMm +
                                  q.x +
                                  "," +
                                  (h / 2 + t.zMm + q.z)
                                );
                              },
                            ).join(" ")}
                          />
                        ))}
                      </g>
                    );
                  } catch {
                    return null;
                  }
                }
                try {
                  return (
                    <polygon
                      key={p.partId}
                      stroke="#206298"
                      fill="#87bfe5"
                      points={bendSection(
                        developDoor(
                          d.widthMm,
                          d.thicknessMm,
                          p.metadata.doorBend,
                        ),
                      )
                        .map(
                          (q) =>
                            w / 2 +
                            t.xMm +
                            q.x +
                            "," +
                            (h / 2 + t.zMm - d.thicknessMm / 2 + q.z),
                        )
                        .join(" ")}
                    />
                  );
                } catch {
                  return null;
                }
              },
            )}
          {form?.kind === "sink" || form?.kind === "hob" ? (
            <g
              transform={
                "translate(" +
                (w - form.cutWidth) / 2 +
                " " +
                (h - form.cutDepth) / 2 +
                ")"
              }
            >
              <rect
                width={form.cutWidth}
                height={form.cutDepth}
                rx={12}
                fill={form.kind === "sink" ? "#cad6db" : "#354352"}
              />
              {form.kind === "sink" ? (
                <path d={"M" + form.cutWidth / 2 + " 0v" + form.cutDepth} />
              ) : (
                [0, 1, 2, 3].map((i) => (
                  <circle
                    key={i}
                    cx={form.cutWidth * (i % 2 ? 0.73 : 0.27)}
                    cy={form.cutDepth * (i < 2 ? 0.25 : 0.75)}
                    r={65}
                    fill="none"
                    stroke="#e7edf1"
                  />
                ))
              )}
            </g>
          ) : (
            <path d={"M0 " + (h - 25) + "h" + w} strokeWidth={10} />
          )}
        </>
      )}
    </g>
  );
}
export function RoomDrawing({
  room,
  items,
  selected,
  front,
  zoom,
  wall,
  choose,
  manage,
  select,
  move,
  trace,
  draw,
  inside,
}: Props) {
  const [cursor, track] = React.useState<Point>();
  const svg = React.useRef<SVGSVGElement>(null);
  const [drag, setDrag] = React.useState<{
    f: Fixture;
    at: number;
    normal: number;
    gap?: number;
    start: number;
    hint?: string;
  } | null>(null);
  const edges = walls(room),
    side = edges[wall]!;
  const range = front
    ? [
        { x: 0, y: 0 },
        { x: side.len, y: side.height },
      ]
    : [...room.points, ...trace];
  const xs = range.map((p) => p.x),
    ys = range.map((p) => p.y),
    x = Math.min(...xs),
    y = Math.min(...ys);
  const w = Math.max(...xs) - x,
    h = Math.max(...ys) - y;
  const size = Math.max(w, h) / 52;
  const pad = front
    ? 5 * size
    : Math.max(5 * size, ...edges.map((e) => e.thickness + size));
  function position(e: React.PointerEvent | React.MouseEvent) {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
    return { x: p.x, y: p.y };
  }
  function tracePosition(e: React.PointerEvent | React.MouseEvent) {
    const p = position(e),
      scale = svg.current!.getScreenCTM()!.a;
    return trace.length >= 3 && Math.hypot(p.x, p.y) * scale <= 8
      ? { x: 0, y: 0 }
      : { x: tenth(p.x), y: tenth(p.y) };
  }
  function normal(p: Point, i: number) {
    const a = edges[i]!;
    return (
      (p.y - a.p.y) * Math.cos(a.angle) - (p.x - a.p.x) * Math.sin(a.angle)
    );
  }
  function project(p: Point, i: number) {
    const a = edges[i]!;
    return front
      ? p.x
      : (p.x - a.p.x) * Math.cos(a.angle) + (p.y - a.p.y) * Math.sin(a.angle);
  }
  const visible = items
    .filter((f) => (!front || wall === f.wall) && !f.row?.hiddenInScene)
    .sort((a, b) => a.bottom - b.bottom);
  return (
    <div className="room-sheet">
      <svg
        ref={svg}
        role="img"
        aria-label={front ? "نمای دیوار" : "پلان اتاق"}
        style={{ width: zoom + "%", height: zoom + "%", touchAction: "none" }}
        viewBox={[x - pad, y - pad, w + pad * 2, h + pad * 2].join(" ")}
        fontSize={size}
        textAnchor="middle"
        direction="ltr"
        onClick={(e) => {
          if (trace.length) draw(tracePosition(e));
        }}
        onPointerMove={(e) => {
          if (trace.length) track(tracePosition(e));
          if (!drag) return;
          const f = drag.f;
          const scale = svg.current!.getScreenCTM()!.a;
          const distance = project(position(e), f.wall) - drag.at;
          const free =
            !front &&
            f.kind === "unit" &&
            (!!f.setback || (f.row && formOf(f.row)?.kind === "island"));
          const delta = free ? normal(position(e), f.wall) - drag.normal : 0;
          if (Math.hypot(distance, delta) * scale < 2) {
            setDrag({ ...drag, start: f.start, gap: undefined, hint: "" });
            return;
          }
          setDrag({
            ...drag,
            gap:
              free && f.kind === "unit"
                ? Math.max(0, tenth((f.setback ?? 0) + delta))
                : undefined,
            ...snapOffset(
              f.start + distance,
              f,
              items,
              edges[f.wall]!.len,
              scale,
              e.altKey,
            ),
          });
        }}
        onPointerCancel={() => setDrag(null)}
        onPointerUp={() => {
          if (
            drag &&
            (drag.start !== drag.f.start ||
              (drag.gap !== undefined &&
                drag.f.kind === "unit" &&
                drag.gap !== (drag.f.setback ?? 0)))
          )
            move(drag.f, drag.start, drag.gap);
          setDrag(null);
        }}
      >
        <defs>
          <pattern
            id="kardo-post"
            width="55"
            height="55"
            patternUnits="userSpaceOnUse"
          >
            <rect width="55" height="55" fill="#ced3d8" />
            <path d="M0 55L55 0" stroke="#768999" strokeWidth="5" />
          </pattern>
        </defs>
        <g
          opacity={trace.length ? 0.16 : 1}
          pointerEvents={trace.length ? "none" : "auto"}
        >
          {front ? (
            <>
              <rect
                width={w}
                height={h}
                fill="#fafbfc"
                stroke="#364552"
                strokeWidth={9}
              />
              <text x={w / 2} y={-size}>
                {mm(w)}
              </text>
              <text
                transform={
                  "translate(" + -size * 1.6 + " " + h / 2 + ") rotate(-90)"
                }
              >
                {mm(h)}
              </text>
            </>
          ) : (
            <>
              <polygon
                points={points(room.points)}
                fill="white"
                fillOpacity=".67"
              />
              {edges.map((a, i) => (
                <g
                  key={i}
                  className="room-pick"
                  data-testid={`plan-wall-${i}`}
                  onDoubleClick={() => manage(i)}
                  onClick={(e) => choose(i, e.shiftKey)}
                  transform={
                    "translate(" +
                    a.p.x +
                    " " +
                    a.p.y +
                    ") rotate(" +
                    (a.angle * 180) / Math.PI +
                    ")"
                  }
                >
                  <title>
                    {(a.name || "دیوار " + mm(i + 1)) +
                      " · دوبار کلیک برای ویرایش · Shift و کلیک برای انتقال"}
                  </title>
                  <rect
                    y={-a.thickness}
                    width={a.len}
                    height={a.thickness}
                    fill={i === wall ? "#9dccef" : "#b7c3ce"}
                  />
                  <path
                    d={"M0 0H" + a.len}
                    stroke={i === wall ? "#1267ad" : "#334657"}
                    strokeWidth={size * 0.34}
                  />
                  <path
                    d={"M0 0H" + a.len}
                    stroke="transparent"
                    strokeWidth={size * 1.4}
                  />
                  <path
                    d={
                      "M0 0v-" +
                      size * 2.5 +
                      "M0 -" +
                      size * 2 +
                      "H" +
                      a.len +
                      "m0 " +
                      size * 2 +
                      "v-" +
                      size * 2.5
                    }
                    fill="none"
                    stroke="#708397"
                    strokeWidth={size * 0.055}
                  />
                  <g
                    transform={
                      "translate(" +
                      a.len / 2 +
                      " " +
                      -size * 2 +
                      ") rotate(" +
                      (Math.abs(a.angle) > Math.PI / 2 ? 180 : 0) +
                      ")"
                    }
                  >
                    <rect
                      x={-size * 3.2}
                      y={-size * 0.86}
                      width={size * 6.4}
                      height={size * 1.72}
                      rx={size * 0.24}
                      fill={i === wall ? "#1669af" : "#e4ebf1"}
                    />
                    <text
                      y={size * 0.36}
                      fill={i === wall ? "white" : "#254158"}
                    >
                      {mm(i + 1)} · {mm(a.len)}
                    </text>
                  </g>
                </g>
              ))}
            </>
          )}
          {visible.map((f) => {
            const a = edges[f.wall];
            if (!a) return null;
            const start = drag?.f.id === f.id ? drag.start : f.start;
            const at = front
              ? { x: start, y: side.height - f.bottom - f.height }
              : a.at(
                  start,
                  f.kind === "unit"
                    ? ((drag?.f.id === f.id ? drag.gap : undefined) ??
                        f.setback ??
                        0)
                    : 0,
                );
            const height = front
              ? f.height
              : f.kind === "window"
                ? 30
                : f.depth;
            const labelY =
              height *
              (f.row && formOf(f.row)?.corner?.style
                ? 0.28
                : !f.bottom
                  ? 0.78
                  : 0.53);
            const chosen = selected === f.id;
            return (
              <g
                key={f.id}
                data-testid={"room-object-" + f.id}
                className="room-pick"
                strokeWidth={size * 0.085}
                transform={
                  "translate(" +
                  at.x +
                  " " +
                  at.y +
                  ") rotate(" +
                  (front ? 0 : (a.angle * 180) / Math.PI) +
                  ")"
                }
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svg.current!.setPointerCapture(e.pointerId);
                  select(f.id);
                  setDrag({
                    f,
                    start: f.start,
                    at: project(position(e), f.wall),
                    normal: normal(position(e), f.wall),
                  });
                }}
              >
                <title>{f.label + " · " + mm(f.width)}</title>
                <DrawingItem f={f} front={front} inside={inside} />
                {f.row && !front && (
                  <g pointerEvents="none">
                    <text
                      x={f.width / 2}
                      y={labelY}
                      transform={
                        Math.abs(a.angle) > Math.PI / 2
                          ? "rotate(180 " + f.width / 2 + " " + labelY + ")"
                          : undefined
                      }
                      direction="rtl"
                      fill="#142b3b"
                      stroke="#ffffff"
                      strokeWidth={size * 0.14}
                      paintOrder="stroke"
                      fontSize={Math.min(size * 0.93, f.width / 5)}
                    >
                      {f.label}
                    </text>
                  </g>
                )}
                {chosen && !front && f.row && formOf(f.row)?.corner ? (
                  <polygon
                    points={cornerContour(
                      f.width,
                      height,
                      formOf(f.row)!.corner!.returnMm,
                      formOf(f.row)!.corner!.runMm,
                      formOf(f.row)!.corner!,
                    )
                      .map((p) => p.xMm + "," + (height - p.yMm))
                      .join(" ")}
                    stroke="#0078d4"
                    strokeWidth={size * 0.16}
                    fill="none"
                  />
                ) : (
                  chosen && (
                    <rect
                      x={-6}
                      y={-6}
                      width={f.width + 12}
                      height={height + 12}
                      stroke="#0078d4"
                      strokeWidth={size * 0.16}
                      fill="none"
                    />
                  )
                )}
              </g>
            );
          })}
        </g>
        {front &&
          room.placements.map((p) =>
            p.wall === wall && p.fit ? (
              <path
                key={p.rowId}
                data-testid="fit-guide"
                d={p.fit.loops
                  .map(
                    (l) =>
                      l
                        .map(
                          ([x, y], i) =>
                            (i ? "L" : "M") + x + " " + (side.height - y),
                        )
                        .join(" ") + "Z",
                  )
                  .join(" ")}
                fill="none"
                stroke="#0d667d"
                strokeWidth={size * 0.035}
                strokeDasharray={size * 0.12}
                pointerEvents="none"
              />
            ) : null,
          )}
        {(room.utilities ?? []).map((u) => {
          const edge = edges[u.wall];
          if (!edge || (front && u.wall !== wall)) return null;
          const origin = front
            ? { x: u.x, y: side.height - u.y - u.h }
            : edge.at(u.x, u.z);
          const color = u.kind === "gas" ? "#b0520b" : "#03699d";
          if (u.end) {
            const at = (p: { x: number; y: number; z: number }) =>
              front ? { x: p.x, y: side.height - p.y } : edge.at(p.x, p.z);
            const a = at(u),
              b = at(u.end);
            return (
              <g key={u.id} data-testid="utility-mark" pointerEvents="none">
                {[u.w + 2 * u.gap, u.w].map((width, i) => (
                  <line
                    key={i}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={color}
                    strokeWidth={width}
                    strokeLinecap="round"
                    opacity={i ? 0.68 : 0.18}
                  />
                ))}
                <text
                  x={(a.x + b.x) / 2}
                  y={(a.y + b.y - u.w) / 2 - size * 0.15}
                  textAnchor="middle"
                  fontSize={size * 0.52}
                  fill={color}
                >
                  {utilityLabels[u.kind]} Ø{u.w}
                </text>
              </g>
            );
          }
          return (
            <g
              key={u.id}
              data-testid="utility-mark"
              transform={
                "translate(" +
                origin.x +
                " " +
                origin.y +
                ") rotate(" +
                (front ? 0 : (edge.angle * 180) / Math.PI) +
                ")"
              }
              pointerEvents="none"
            >
              {front && u.round ? (
                <circle
                  cx={u.w / 2}
                  cy={u.h / 2}
                  r={u.w / 2}
                  fill={color}
                  fillOpacity={0.55}
                  stroke={color}
                  strokeWidth={size * 0.06}
                />
              ) : (
                <rect
                  width={u.w}
                  height={front ? u.h : u.d}
                  fill={color}
                  fillOpacity={0.43}
                  stroke={color}
                  strokeWidth={size * 0.06}
                />
              )}
              <text
                x={u.w / 2}
                y={-size * 0.22}
                fill={color}
                fontSize={size * 0.55}
                textAnchor="middle"
                stroke="white"
                strokeWidth={size * 0.08}
                paintOrder="stroke"
              >
                {utilityLabels[u.kind]} {u.round ? "Ø" + u.w : ""}
              </text>
            </g>
          );
        })}
        {trace.length > 0 && (
          <g stroke="#1267ad" strokeWidth={size * 0.22} fill="none">
            <polyline points={points(trace)} />
            {cursor && (
              <g>
                <polyline
                  strokeDasharray="26 20"
                  points={points([trace[trace.length - 1]!, cursor, trace[0]!])}
                />
                <text
                  x={cursor.x}
                  y={cursor.y - size}
                  fill="#164f7e"
                  stroke="white"
                  strokeWidth={size * 0.13}
                  paintOrder="stroke"
                >
                  {mm(
                    Math.hypot(
                      cursor.x - trace[trace.length - 1]!.x,
                      cursor.y - trace[trace.length - 1]!.y,
                    ),
                  )}
                </text>
              </g>
            )}
            {trace.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={size * 0.32} fill="white" />
            ))}
          </g>
        )}
      </svg>
      {drag && (
        <div className="room-contact" dir="rtl">
          <b>از ابتدا {mm(drag.start)} میلی‌متر</b>
          {drag.hint && <span>{drag.hint}</span>}
          <small>Alt برای حرکت آزاد</small>
        </div>
      )}
    </div>
  );
}
