import type { StudioRawPartItem } from "@/lib/studio-nesting-adapter";

// Operation coordinates in the design/BOM are measured from the finished face.
// Project once at a file or nesting boundary. Keep the panel's nominal dimensions for labels.
export function stockFace(p: StudioRawPartItem) {
  const datum = p.cutDatum;
  if (!datum) return p;
  const dx = datum.x,
    dy = datum.y;
  const shift = (value: unknown, amount: number) =>
    Number((Number(value) - amount).toFixed(6));
  const cncOps = p.cncOps?.map((source) => {
    const op = { ...source };
    for (const key of ["endXMm", "centerXMm", "minXMm", "maxXMm"])
      if (key in op) op[key] = shift(op[key], dx);
    for (const key of ["endYMm", "centerYMm", "minYMm", "maxYMm"])
      if (key in op) op[key] = shift(op[key], dy);
    if (Array.isArray(op.vertices))
      op.vertices = op.vertices.map((v) => ({
        ...v,
        xMm: shift(v.xMm, dx),
        yMm: shift(v.yMm, dy),
      }));
    return op;
  });
  return {
    ...p,
    cncOps,
    cutDatum: undefined,
    finishedWidth: p.width,
    finishedHeight: p.height,
    faceInsetMm: 0,
  };
}
