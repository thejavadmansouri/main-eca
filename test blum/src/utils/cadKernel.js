import binary from './cadKernelBinary.js';

const bytes = Uint8Array.from(atob(binary), (char) => char.charCodeAt(0));
const kernel = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
const sideIds = { back: 0, left: 1, right: 2 };
const values = (count) => new Float64Array(kernel.memory.buffer, kernel.result_ptr(), count);
const rect = (x, y, width, height) => ({x, y, width, height});
function rects(count) {
  const data = values(count);
  const rects = [];
  for (let i = 0; i < count; i += 4) rects.push(rect(data[i], data[i+1], data[i+2], data[i+3]));
  return rects;
}
function points(count) {
  const data = values(count);
  const result = [];
  for (let i = 0; i < count; i += 2) result.push({ x: data[i], y: data[i+1] });
  return result;
}
export const WALL_THICKNESS_MM = kernel.default_wall_thickness();
export const WALL_BACK_INNER_Y_MM = kernel.inner_y();
export function freeWallPolygon(ent) {
  return points(kernel.outline(ent.x1,ent.y1,ent.x2,ent.y2,ent.thicknessMm ?? WALL_THICKNESS_MM));
}
export function offsetSegment(a,b,distance) {
  return points(kernel.offset(a.x,a.y,b.x,b.y,distance));
}
export function intersectSegments(a,b,c,d) {
  const count = kernel.intersection(a.x,a.y,b.x,b.y,c.x,c.y,d.x,d.y);
  if (!count) return null;
  const [x,y] = values(count);
  return {x,y};
}
export function arcThrough(a,mid,b) {
  const count = kernel.arc(a.x,a.y,mid.x,mid.y,b.x,b.y);
  if (!count) return null;
  const [cx,cy,r,start,sweep] = values(count);
  return {cx,cy,r,start,sweep};
}
export function curveSegments(radius, sweep, toleranceMm = 0.1) {
  return kernel.segment_count(radius, sweep, toleranceMm);
}
export function wallRect(side, backSpanMm, offset, width, depth) {
  const count = kernel.wall_rect_mm(sideIds[side], backSpanMm, offset, width, depth);
  return rect(...values(count));
}
export function fitWallInterval(offset, width, span) {
  return Array.from(values(kernel.fit(offset, width, span)));
}
export function subtractRect(a, b) {
  return rects(kernel.difference(a.x,a.y,a.width,a.height,b.x,b.y,b.width,b.height));
}
export function findNestingSpace(spaces, part) {
  const ptr = kernel.reserve_spaces(spaces.length);
  const dims = new Float64Array(kernel.memory.buffer, ptr, spaces.length * 2);
  for (let i=0; i<spaces.length; i++) {
    dims[i*2] = spaces[i].width;
    dims[i*2+1] = spaces[i].height;
  }
  const count = kernel.select_fit(part.width,part.height,Boolean(part.allowRotation));
  if (!count) return null;
  const [rectIndex, rotated] = values(count);
  return {rectIndex, rotated:Boolean(rotated)};
}
export function splitNestingSpace(r,w,h,kerf,rule) {
  const ruleId = rule === 'shorterAxis' ? 0 : rule === 'longerAxis' ? 1 : 2;
  return rects(kernel.split(r.x,r.y,r.width,r.height,w,h,kerf,ruleId));
}

const shapeIds = { straight: 0, l_shape: 1, u_shape: 2 };
const snapKindIds = { end: 0, inter: 1, center: 2, mid: 3 };
const snapKindNames = ['end', 'inter', 'center', 'mid'];

export function wallRectsMm(shape, backSpanMm, leftSpanMm, rightSpanMm, thicknessMm = WALL_THICKNESS_MM) {
  const shapeId = typeof shape === 'number' ? shape : (shapeIds[shape] ?? 0);
  const count = kernel.compute_wall_rects_mm(shapeId, backSpanMm, leftSpanMm, rightSpanMm, thicknessMm);
  if (count !== 12) return null;
  const d = values(12);
  const back = rect(d[0], d[1], d[2], d[3]);
  const left = Number.isNaN(d[4]) ? null : rect(d[4], d[5], d[6], d[7]);
  const right = Number.isNaN(d[8]) ? null : rect(d[8], d[9], d[10], d[11]);
  return { back, left, right };
}

export function columnRectMm(side, backSpanMm, leftSpanMm, rightSpanMm, ceilingMm, offsetMm, widthMm, depthMm, heightMm) {
  const sideId = typeof side === 'number' ? side : sideIds[side];
  const count = kernel.column_rect_mm(sideId, backSpanMm, leftSpanMm, rightSpanMm, ceilingMm, offsetMm, widthMm, depthMm, heightMm);
  if (count !== 8) return null;
  const [o, w, d, h, rx, ry, rw, rh] = values(8);
  return { offsetMm: o, widthMm: w, depthMm: d, heightMm: h, rect: rect(rx, ry, rw, rh) };
}

export function openingRectMm(side, isDoor, backSpanMm, leftSpanMm, rightSpanMm, ceilingMm, offsetMm, widthMm, sillMm, heightMm) {
  const sideId = typeof side === 'number' ? side : sideIds[side];
  const count = kernel.opening_rect_mm(sideId, isDoor ? 1 : 0, backSpanMm, leftSpanMm, rightSpanMm, ceilingMm, offsetMm, widthMm, sillMm, heightMm);
  if (count !== 8) return null;
  const [o, w, b, h, rx, ry, rw, rh] = values(8);
  return { offsetMm: o, widthMm: w, bottomMm: b, heightMm: h, rect: rect(rx, ry, rw, rh) };
}

export function cornerTriangle(aMm, bMm, diagMm) {
  const count = kernel.solve_corner_triangle_mm(aMm, bMm, diagMm);
  if (count !== 5) return null;
  const [angleRad, angleDeg, skewDeg, bx, by] = values(5);
  return { angleRad, angleDeg, skewDeg, bx, by };
}

export function extrudeRectM(r, bottomMm, heightMm) {
  const count = kernel.extrude_rect_m(r.x, r.y, r.width, r.height, bottomMm, heightMm);
  if (count !== 6) return null;
  const [cx, cy, cz, sx, sy, sz] = values(6);
  return { cx, cy, cz, sx, sy, sz };
}

export function bestSnap(raw, targets, toleranceMm) {
  if (!Array.isArray(targets) || targets.length === 0) return null;
  const ptr = kernel.reserve_points(targets.length * 3);
  const buf = new Float64Array(kernel.memory.buffer, ptr, targets.length * 3);
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    buf[i * 3] = t.x;
    buf[i * 3 + 1] = t.y;
    buf[i * 3 + 2] = typeof t.kind === 'number' ? t.kind : (snapKindIds[t.type ?? t.kind] ?? 255);
  }
  const count = kernel.best_snap_target(raw.x, raw.y, targets.length, toleranceMm);
  if (count !== 4) return null;
  const [index, x, y, kind] = values(4);
  return { index, x, y, kind, type: snapKindNames[kind] ?? null };
}

export function offsetPolyline(pts, closed, distanceMm, refPt) {
  if (!Array.isArray(pts) || pts.length < 2) return null;
  const ptr = kernel.reserve_points(pts.length * 2);
  const buf = new Float64Array(kernel.memory.buffer, ptr, pts.length * 2);
  for (let i = 0; i < pts.length; i++) {
    buf[i * 2] = pts[i].x;
    buf[i * 2 + 1] = pts[i].y;
  }
  const count = kernel.offset_polyline_mm(pts.length, closed ? 1 : 0, distanceMm, refPt.x, refPt.y);
  if (!count) return null;
  return points(count);
}

export function rectOverlaps(unitRects, colRects) {
  const uLen = Array.isArray(unitRects) ? unitRects.length : 0;
  const cLen = Array.isArray(colRects) ? colRects.length : 0;
  if (uLen === 0 || cLen === 0) return [];
  const ptr = kernel.reserve_points((uLen + cLen) * 4);
  const buf = new Float64Array(kernel.memory.buffer, ptr, (uLen + cLen) * 4);
  for (let i = 0; i < uLen; i++) {
    const r = unitRects[i];
    buf[i * 4] = r.x;
    buf[i * 4 + 1] = r.y;
    buf[i * 4 + 2] = r.width;
    buf[i * 4 + 3] = r.height;
  }
  for (let i = 0; i < cLen; i++) {
    const r = colRects[i];
    const base = (uLen + i) * 4;
    buf[base] = r.x;
    buf[base + 1] = r.y;
    buf[base + 2] = r.width;
    buf[base + 3] = r.height;
  }
  const count = kernel.check_rect_overlaps(uLen, cLen);
  if (!count) return [];
  const data = values(count);
  const pairs = [];
  for (let i = 0; i < count; i += 2) {
    pairs.push([data[i], data[i + 1]]);
  }
  return pairs;
}
