import {
  type StudioDraft,
  type StudioRow,
  type RoomFitting,
  type ParametricPart,
} from "@warehouse-os/wood-engine";
import { formOf, roomUnit } from "./room-model";
import { isPartOrLayerLocked } from "./studio-store";
import { assemblyOf } from "./board-furniture";
import { withHardware } from "./board-hardware";
import { updateMovingPart } from "./room-motion";
export type Product = {
  brand: string;
  name: string;
  code: string;
  source: string;
  category: "cup" | "handle" | "runner";
  angle?: number;
  diameter?: number;
  depth?: number;
  min?: number;
  max?: number;
  edgeMin?: number;
  edgeMax?: number;
  pitch?: number;
  travel?: number;
};
const salice = (
  angle: number,
  code: string,
  last: string,
  max: number,
  k: number,
): Product => ({
  brand: "Salice",
  name: "Series 200 " + angle + "°",
  code,
  source:
    "https://www.salice.com/us/en/products/hinges/self-close/series-200-" +
    angle +
    "-opening-standard-application" +
    last,
  category: "cup",
  angle,
  diameter: 35,
  depth: 11,
  min: angle === 94 ? 19 : 16,
  max,
  edgeMin: 20.5,
  edgeMax: 17.5 + k,
});
export const products: Product[] = [
  salice(110, "C2P6A99", "", 26, 6),
  salice(120, "C2P9A99", "", 26, 6),
  salice(165, "C2PFA99", "_2", 28, 8),
  salice(94, "C2PBA99", "_3", 35, 9),
  {
    brand: "Blum",
    name: "CLIP top BLUMOTION 110°",
    code: "H002",
    source:
      "https://d2.blum.com/services/BEC003/cme198264_ma_dok_bus_%24sen-us_%24aof_%24v1.pdf#page=2",
    category: "cup",
    angle: 110,
    diameter: 35,
    depth: 13,
    min: 16,
    max: 26,
    edgeMin: 20.5,
    edgeMax: 24.5,
  },
  {
    brand: "Hettich",
    name: "Sensys 8645i TH52",
    code: "9071205",
    source:
      "https://shop.hettich.com/be_EN/Hinges/Sensys-hinge-series/Hinges/Sensys-110%C2%B0-hinge-with-integrated-silent-system-%28Sensys-8645i%29%2C-nickel-plated%2C-overlay%2C-Opening-angle-110%C2%B0%2C-TH-drilling-pattern-52-x-5-5-mm%2C-for-screwing-on-%28-%29/p/9071205",
    category: "cup",
    angle: 110,
    diameter: 35,
    depth: 12.8,
    min: 15,
    max: 24,
  },
  {
    brand: "Hettich",
    name: "Sensys 8645i TB45",
    code: "9071225",
    source:
      "https://shop.hettich.com/us_EN/Hinges/Sensys-hinge-series/Hinges/Sensys-110%C2%B0-hinge-with-integrated-silent-system-%28Sensys-8645i%29%2C-nickel-plated%2C-inset%2C-Opening-angle-110%C2%B0%2C-TB-drilling-pattern-45-x-9-5-mm%2C-for-screwing-on-%28-%29/p/9071225",
    category: "cup",
    angle: 110,
    diameter: 35,
    depth: 12.8,
    min: 15,
    max: 24,
  },
  {
    brand: "IKEA",
    name: "BAGGANÄS 143",
    code: "003.384.07",
    source:
      "https://www.ikea.com/se/en/p/bagganaes-handle-brass-colour-00338407/",
    category: "handle",
    diameter: 5,
    pitch: 128,
  },
  {
    brand: "IKEA",
    name: "ENERYDA",
    code: "AA-2579648-1",
    source:
      "https://www.ikea.com/us/en/assembly_instructions/eneryda-handle-black__AA-2579648-1-100.pdf#page=2",
    category: "handle",
    diameter: 5,
    pitch: 96,
  },
  {
    brand: "Hettich",
    name: "KA 5632 · 450",
    code: "1073724",
    source:
      "https://shop.hettich.com/us_EN/Runner-systems/Ball-bearing-runners/Side-installation/KA-5632-ball-bearing-runner%2C-side-installation%2C-dimensions-%28H-x-W%29-46-x-12-7-mm%2C-450-mm%2C-black/p/1073724",
    category: "runner",
    travel: 450,
  },
];
export function fitRunner(
  draft: StudioDraft,
  row: StudioRow,
  p: ParametricPart,
  product?: Product,
) {
  const form = formOf(row);
  if (!form || p.semanticRole !== "DRAWER_FRONT")
    throw Error("پیشانی کشو را در یونیت انتخاب کن.");
  const prefix = p.partKey.replace(/-front$/, "-");
  const parts = assemblyOf(row).parts;
  if (
    row.locked ||
    isPartOrLayerLocked(draft, row.studioRowId) ||
    parts.some(
      (t) =>
        t.partKey.startsWith(prefix) &&
        (t.locked || isPartOrLayerLocked(draft, row.studioRowId, t.partId)),
    )
  )
    throw Error("یکی از اجزای کشو قفل است.");
  if (
    parts.some(
      (t) =>
        t.partKey.startsWith(prefix) &&
        t.partKey !== p.partKey &&
        ((t.metadata?.boardDrilling && !t.metadata.autoDrilling) ||
          t.metadata?.roomFittings ||
          t.metadata?.boardOffsets),
    )
  )
    throw Error("پیش از تغییر ابعاد کشو، الگوهای دستی جعبه را پاک کن.");
  const metadata = { ...p.metadata };
  if (product) metadata.roomProduct = product;
  else delete metadata.roomProduct;
  const seeded = {
    ...row,
    spec: {
      ...row.spec,
      parts: parts.map((t) => (t.partId === p.partId ? { ...t, metadata } : t)),
    },
  };
  const rebuilt = roomUnit(form, draft, seeded);
  const depth = assemblyOf(rebuilt).parts.find(
    (t) => t.partKey === prefix + "side-left",
  )?.dimsMm.heightMm;
  if (!depth || (product && depth !== 450))
    throw Error("عمق نهایی کشو را بررسی کن.");
  return updateMovingPart(draft, rebuilt, p.partId, {
    roomMotion: {
      mode: "DRAWER",
      amount: product ? 450 : Math.min(depth, 300),
    },
  });
}
export function attachProduct(
  draft: StudioDraft,
  row: StudioRow,
  p: ParametricPart,
  product: Product,
  settings: {
    side: "left" | "right";
    edge: number;
    end: number;
    count: number;
  },
) {
  const { side, edge, end, count } = settings;
  if (p.metadata?.doorBend)
    throw Error("برای سطح خم، محل نصب به شابلون مخصوص نیاز دارد.");
  if (product.category === "runner") return fitRunner(draft, row, p, product);
  if (product.category !== "cup" || p.semanticRole !== "DOOR")
    throw Error("لنگهٔ در را انتخاب کن.");
  const t = p.dimsMm.thicknessMm;
  if (t < product.min! || t > product.max!)
    throw Error("ضخامت در با مدل انتخابی سازگار نیست.");
  if (edge < (product.edgeMin ?? 0) || edge > (product.edgeMax ?? Infinity))
    throw Error("مرکز گازور خارج از بازهٔ سازنده است.");
  if (
    product.code === "H002" &&
    (!Number.isInteger(edge - 0.5) ||
      end < 76.2 ||
      p.dimsMm.heightMm - 2 * end <= p.dimsMm.widthMm)
  )
    throw Error("فاصلهٔ گازورها را مطابق راهنمای H002 تنظیم کن.");
  const drilled = withHardware(draft, row, p.partId, {
    kind: "hinge",
    side,
    count,
    edgeMm: edge,
    endMm: end,
    diameterMm: product.diameter!,
    depthMm: product.depth!,
  });
  return updateMovingPart(draft, drilled, p.partId, {
    roomProduct: product,
    roomMotion: {
      mode: side === "left" ? "LEFT" : "RIGHT",
      amount: product.angle,
    },
  });
}
export function handleTemplate(
  product: Product,
  id: string,
  w: number,
  h: number,
  vertical: boolean,
): RoomFitting {
  const dx = vertical ? 0 : product.pitch!,
    dy = vertical ? product.pitch! : 0;
  return {
    id,
    name: product.brand + " " + product.name + " " + product.code,
    face: "FRONT",
    anchorX: "CENTER",
    anchorY: "CENTER",
    referenceWidth: w,
    referenceHeight: h,
    x: (w - dx) / 2,
    y: (h - dy) / 2,
    dx,
    dy,
    count: 2,
    diameter: product.diameter!,
    through: true,
    depth: 1,
  };
}
