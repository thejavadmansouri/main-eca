/**
 * خروجی DXF لایه‌بندی‌شده از همان مدل هندسی پیش‌نمایش.
 *
 * این فایل «برنامهٔ آمادهٔ دستگاه» نیست؛ فقط هندسهٔ قطعی/نمایشی است.
 * عمق شیار، ابزار و ترتیب ماشین‌کاری در برگهٔ عملیات و پروفایل فنی می‌آید.
 */

import type { DesignBuild, DesignGeometry, DesignPart, GeomPrimitive } from "./types";

type Cad = typeof import("makerjs");

const LAYER_ORDER = ["OUTLINE", "INNER", "GROOVE", "POCKET", "HOLE", "DISPLAY"] as const;

type LayerName = (typeof LAYER_ORDER)[number];

function labelForPart(part: DesignPart): string {
  return `${part.key} · ${part.name} · ${part.final.widthMm}×${part.final.lengthMm}×${part.final.thicknessMm} mm`;
}

function primsToModel(cad: Cad, geometry: DesignGeometry, prefix: string): Record<string, unknown> {
  const models: Record<string, unknown> = {};
  const H = geometry.heightMm;
  const byLayer = new Map<LayerName, Record<string, unknown>>();
  for (const layer of LAYER_ORDER) byLayer.set(layer, {});
  let index = 0;
  const put = (layer: LayerName, path: unknown) => {
    const bucket = byLayer.get(layer)!;
    bucket[`${prefix}-${index++}`] = path;
  };

  for (const p of geometry.primitives) {
    const layer = (LAYER_ORDER.includes(p.layer) ? p.layer : "DISPLAY") as LayerName;
    if (p.kind === "rect") {
      const corners: Array<[number, number]> = [
        [p.x, H - p.y],
        [p.x + p.w, H - p.y],
        [p.x + p.w, H - p.y - p.h],
        [p.x, H - p.y - p.h],
      ];
      for (let i = 0; i < 4; i++) {
        const line = new cad.paths.Line(corners[i], corners[(i + 1) % 4]);
        Object.assign(line, { layer });
        put(layer, line);
      }
    } else if (p.kind === "line") {
      const line = new cad.paths.Line([p.x1, H - p.y1], [p.x2, H - p.y2]);
      Object.assign(line, { layer });
      put(layer, line);
    } else if (p.kind === "circle") {
      const circle = new cad.paths.Circle([p.cx, H - p.cy], p.r);
      Object.assign(circle, { layer });
      put(layer, circle);
    } else if (p.kind === "arc") {
      const pts = arcPoints(p.cx, p.cy, p.r, p.startDeg, p.endDeg);
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[i + 1];
        const line = new cad.paths.Line([x1, H - y1], [x2, H - y2]);
        Object.assign(line, { layer });
        put(layer, line);
      }
    } else if (p.kind === "polyline") {
      const pts = p.points;
      const count = p.closed ? pts.length : pts.length - 1;
      for (let i = 0; i < count; i++) {
        const [x1, y1] = pts[i];
        const [x2, y2] = pts[(i + 1) % pts.length];
        const line = new cad.paths.Line([x1, H - y1], [x2, H - y2]);
        Object.assign(line, { layer });
        put(layer, line);
      }
    }
  }

  for (const layer of LAYER_ORDER) {
    const bucket = byLayer.get(layer)!;
    if (Object.keys(bucket).length) {
      models[layer] = { layer, paths: bucket };
    }
  }
  return models;
}

function arcPoints(cx: number, cy: number, r: number, startDeg: number, endDeg: number, steps = 48): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const from = (startDeg * Math.PI) / 180;
  const to = (endDeg * Math.PI) / 180;
  for (let i = 0; i <= steps; i++) {
    const a = from + ((to - from) * i) / steps;
    out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return out;
}

export type DxfResult = { filename: string; content: string; partKey: string | null };

export interface DxfMeta {
  orderCode?: string;
  partBarcode?: string;
}

export async function buildDesignDxf(
  build: DesignBuild,
  partKey?: string | null,
  meta?: DxfMeta,
): Promise<DxfResult | null> {
  const { default: cad } = await import("makerjs");
  let geometry: DesignGeometry;
  let filename: string;
  let metaLine: string;
  let prefix: string;

  if (partKey) {
    const part = build.parts.find((p) => p.key === partKey);
    if (!part || !part.geometry.length) return null;
    geometry = {
      widthMm: part.final.widthMm,
      heightMm: part.final.lengthMm,
      unit: "mm",
      origin: "TOP_LEFT",
      axes: "X_RIGHT_Y_DOWN",
      primitives: part.geometry,
    };
    const barcodeSuffix = meta?.partBarcode ? `-${meta.partBarcode}` : "";
    filename = `kardo-${build.templateCode}-${part.key}-${part.final.widthMm}x${part.final.lengthMm}${barcodeSuffix}.dxf`;
    metaLine = `${build.templateCode} v${build.templateVersion} | ${labelForPart(part)} | ${build.nameFa}${
      meta?.orderCode ? ` | ORDER ${meta.orderCode}` : ""
    }${meta?.partBarcode ? ` | BARCODE ${meta.partBarcode}` : ""}`;
    prefix = part.key;
  } else {
    geometry = build.geometry;
    filename = `kardo-${build.templateCode}-${build.geometry.widthMm}x${build.geometry.heightMm}.dxf`;
    metaLine = `${build.templateCode} v${build.templateVersion} | ${build.nameFa} | assembly${
      meta?.orderCode ? ` | ORDER ${meta.orderCode}` : ""
    }`;
    prefix = "assembly";
  }

  const models = primsToModel(cad, geometry, prefix);
  let content = cad.exporter.toDXF(
    { units: cad.unitType.Millimeter, models: models as never },
    { units: cad.unitType.Millimeter },
  );
  const comment = [
    "999",
    `KARDO DESIGN ${metaLine}`,
    "999",
    "GEOMETRY ONLY - NOT A MACHINE PROGRAM",
    "999",
    "depth/tool/order are in the operations sheet and approved technical profile",
    "",
  ].join("\n");
  content = comment + content;
  return { filename, content, partKey: partKey ?? null };
}

export async function downloadDesignDxf(
  build: DesignBuild,
  partKey?: string | null,
  meta?: DxfMeta,
): Promise<boolean> {
  const result = await buildDesignDxf(build, partKey, meta);
  if (!result) return false;
  const url = URL.createObjectURL(new Blob([result.content], { type: "application/dxf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = result.filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
