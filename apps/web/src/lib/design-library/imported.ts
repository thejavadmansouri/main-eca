/**
 * تبدیل قطعات واردشده از تست بلوم (DXF/پارامتریک/اکسل) به شناسنامهٔ طراحی.
 *
 * هندسهٔ واقعی هر قطعه همان است که از فایل یا مدل پارامتریک آمده؛ این ماژول
 * هیچ کانتور حدسی نمی‌سازد. فقط وقتی هندسه‌ای در ورودی نباشد و
 * `allowOutlineFallback` صریحاً اجازه بدهد، محیط بیرونی قطعه از ابعاد خودش
 * ساخته می‌شود. snapshot تولیدشده کپی عمیق و ثابت است و با ویرایش ورودی تغییر
 * نمی‌کند.
 */

import {
  computeParamsSignature,
  defaultMaterial,
  finalizeBuild,
  geometryOf,
  glassMaterial,
  makeSource,
  routeForPart,
} from "./engine";
import type {
  CncOperation,
  DesignBuild,
  DesignPart,
  DesignPartSnapshot,
  EdgeSpec,
  GeomPrimitive,
  MaterialSpec,
  PartCategory,
  PartInstallMeta,
  ProductFamily,
  TemplateSource,
} from "./types";

export type ImportedDesignSource = "DXF" | "PARAMETRIC" | "EXCEL";

export interface ImportedPartSnapshotInput {
  id?: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number;
  material?: string;
  materialId?: string;
  isDoor?: boolean;
  isCnc?: boolean;
  grain?: "VERTICAL" | "HORIZONTAL" | "NONE";
  edges?: { top?: boolean; bottom?: boolean; left?: boolean; right?: boolean };
  edgeL1?: string;
  edgeL2?: string;
  edgeW1?: string;
  edgeW2?: string;
  geometry?: GeomPrimitive[];
  /** ابعاد ظرف هندسه؛ اگر نیامده باشد از ابعاد قطعه استفاده می‌شود. */
  geometryWidthMm?: number;
  geometryHeightMm?: number;
  designInstanceId?: string;
  designSource?: ImportedDesignSource;
  templateCode?: string;
  templateVersion?: string;
  templateLabel?: string;
  notes?: string;
  /** فقط برای ورودی‌هایی که هندسه ندارند و باید محیط سادهٔ قطعه ساخته شود. */
  allowOutlineFallback?: boolean;
}

const SOURCE_DEFAULTS: Record<
  ImportedDesignSource,
  { templateCode: string; templateLabel: string; source: TemplateSource }
> = {
  DXF: {
    templateCode: "BLUM-DXF",
    templateLabel: "نقشهٔ DXF تست بلوم",
    source: makeSource("GEOMETRY_FILE", "فایل هندسی DXF تست بلوم", "فایل مشتری — فقط برای همین سفارش"),
  },
  PARAMETRIC: {
    templateCode: "KARDO-PARAMETRIC",
    templateLabel: "طراحی پارامتریک کاردو",
    source: makeSource(
      "KARDO_ORIGINAL",
      "طراحی پارامتریک کاردو",
      "مالکیت کاردو — استفاده و ویرایش داخل نرم‌افزار آزاد",
      { author: "تیم طراحی کاردو", attributionRequired: false, redistributable: true },
    ),
  },
  EXCEL: {
    templateCode: "BLUM-XLSX",
    templateLabel: "فهرست برش اکسل تست بلوم",
    source: makeSource("FABRICATION_FILE", "فهرست برش اکسل تست بلوم", "فایل کارگاهی — فقط برای همین سفارش"),
  },
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function materialCore(input: ImportedPartSnapshotInput): "GLASS" | "HDF" | "PVC" | "MDF" {
  const id = (input.materialId || "").toLowerCase();
  const name = (input.material || "").toLowerCase();
  if (id.includes("glass") || name.includes("شیشه")) return "GLASS";
  if (id.includes("fiber") || id.includes("hdf") || name.includes("فیبر")) return "HDF";
  if (id.includes("pvc") || name.includes("پی‌وی‌سی") || name.includes("فومیزه")) return "PVC";
  return "MDF";
}

function partCategory(input: ImportedPartSnapshotInput): PartCategory {
  if (materialCore(input) === "GLASS") return "GLASS";
  if (input.isDoor) return "FRONT";
  return "CARCASS";
}

function displayColorFor(input: ImportedPartSnapshotInput): string {
  const id = (input.materialId || "").toLowerCase();
  const name = (input.material || "").toLowerCase();
  if (id.includes("glass") || name.includes("شیشه")) return "#cfe8ee";
  if (id.includes("walnut") || name.includes("گردو")) return "#78350f";
  if (id.includes("oak") || name.includes("بلوط")) return "#d97706";
  if (id.includes("highgloss") || name.includes("هایگلاس")) return "#e0f2fe";
  if (id.includes("fiber") || name.includes("فیبر")) return "#f4f4f5";
  return "#f8fafc";
}

function edgeSpecFor(input: ImportedPartSnapshotInput): EdgeSpec {
  if (input.edgeL1 || input.edgeL2 || input.edgeW1 || input.edgeW2) {
    return {
      L1: input.edgeL1,
      L2: input.edgeL2,
      W1: input.edgeW1,
      W2: input.edgeW2,
    };
  }
  const band = input.isDoor ? "PVC 2mm" : "PVC 1mm";
  return {
    L1: input.edges?.top ? band : undefined,
    L2: input.edges?.bottom ? band : undefined,
    W1: input.edges?.left ? band : undefined,
    W2: input.edges?.right ? band : undefined,
  };
}

function materialFor(input: ImportedPartSnapshotInput): MaterialSpec {
  const thicknessMm = Math.max(1, Number(input.thicknessMm) || 16);
  const core = materialCore(input);
  const code = (input.materialId || `${core}-${thicknessMm}-IMPORTED`).trim();
  const finish = (input.material || `${core} ${thicknessMm}mm`).trim();
  const grain = input.grain || (input.lengthMm >= input.widthMm ? "VERTICAL" : "HORIZONTAL");
  const overrides: Partial<MaterialSpec> = {
    code,
    finish,
    displayColor: displayColorFor(input),
    thicknessMm,
    grain,
    edges: edgeSpecFor(input),
  };
  if (core === "GLASS") return glassMaterial(thicknessMm, { ...overrides, grain: "NONE" });
  return defaultMaterial(core, thicknessMm, overrides);
}

function outlineGeometry(widthMm: number, heightMm: number, partKey: string): GeomPrimitive[] {
  return [
    {
      id: `${partKey}-outline`,
      kind: "rect",
      layer: "OUTLINE",
      role: "cut",
      x: 0,
      y: 0,
      w: Math.max(1, round2(widthMm)),
      h: Math.max(1, round2(heightMm)),
    },
  ];
}

function familyFor(input: ImportedPartSnapshotInput, category: PartCategory): ProductFamily {
  if (category === "GLASS") return "CUSTOM";
  return input.isDoor ? "DOOR" : category === "FRONT" ? "DOOR" : "CABINET";
}

function installMetaFor(
  input: ImportedPartSnapshotInput,
  category: PartCategory,
  unitCode: string,
  unitName: string,
  instanceId: string,
): PartInstallMeta {
  const usageKind: PartInstallMeta["usageKind"] =
    category === "GLASS" ? "GLASS_PANE" : category === "FRONT" ? "CABINET_DOOR" : "CARCASS";
  return {
    usageKind,
    unitCode,
    unitName,
    unitInstanceId: instanceId,
    installPosition: `${unitName} — ${input.name}`,
    installLabelText: `${unitName} | ${input.name}`,
  };
}

/**
 * ساخت snapshot مستقل برای یک قطعهٔ واردشده.
 *
 * اگر `allowOutlineFallback === false` و هندسه‌ای وجود نداشته باشد، null برمی‌گردد
 * تا هیچ کانتور ساختگی جای هندسهٔ واقعی فایل را نگیرد.
 */
export function snapshotFromImportedPart(input: ImportedPartSnapshotInput): DesignPartSnapshot | null {
  const lengthMm = Number(input.lengthMm);
  const widthMm = Number(input.widthMm);
  if (!(lengthMm > 0 && widthMm > 0)) return null;

  const sourceKind = input.designSource || "PARAMETRIC";
  const defaults = SOURCE_DEFAULTS[sourceKind];
  const templateCode = (input.templateCode || defaults.templateCode).trim();
  const templateVersion = (input.templateVersion || "1").trim();
  const templateLabel = (input.templateLabel || defaults.templateLabel).trim();
  const partKey = (input.id || `${templateCode}-part`).trim();
  const instanceId = (input.designInstanceId || `${templateCode}-${partKey}`).trim();
  const category = partCategory(input);
  const material = materialFor(input);

  const hasSourceGeometry = Array.isArray(input.geometry) && input.geometry.length > 0;
  if (!hasSourceGeometry && input.allowOutlineFallback === false) return null;

  const geometry = geometryOf(
    Number(input.geometryWidthMm) > 0 ? Number(input.geometryWidthMm) : widthMm,
    Number(input.geometryHeightMm) > 0 ? Number(input.geometryHeightMm) : lengthMm,
    hasSourceGeometry ? input.geometry! : outlineGeometry(widthMm, lengthMm, partKey),
  );

  const edge = edgeSpecFor(input);
  const part: DesignPart = {
    key: partKey,
    name: input.name.trim() || partKey,
    category,
    quantityPerUnit: 1,
    raw: {
      lengthMm: round2(lengthMm),
      widthMm: round2(widthMm),
      thicknessMm: material.thicknessMm,
    },
    final: {
      lengthMm: round2(lengthMm),
      widthMm: round2(widthMm),
      thicknessMm: material.thicknessMm,
    },
    grain: material.grain,
    edge,
    workFace: "FRONT",
    measureFrom: "OUTER",
    material,
    geometry: geometry.primitives,
    installMeta: installMetaFor(input, category, templateCode, templateLabel, instanceId),
  };

  const emptyOps: CncOperation[] = [];
  const route = routeForPart(part, Boolean(input.isCnc));
  const source = defaults.source;
  const base = {
    templateCode,
    templateVersion,
    nameFa: templateLabel,
    family: familyFor(input, category),
    style: input.isCnc ? ("SHAKER_CNC" as const) : input.isDoor ? ("FLAT" as const) : ("BASE_UNIT" as const),
    params: {
      source: sourceKind,
      importedName: input.name,
      width: round2(widthMm),
      height: round2(lengthMm),
      thickness: material.thicknessMm,
      ...(input.notes ? { notes: input.notes } : {}),
    },
    unit: "mm" as const,
    geometry,
    parts: [part],
    cncOps: emptyOps,
    routes: [route],
    materials: [material],
    source,
  };

  const build: DesignBuild = finalizeBuild(base);
  const snapshot = {
    templateCode: build.templateCode,
    templateVersion: build.templateVersion,
    designInstanceId: instanceId,
    nameFa: build.nameFa,
    family: build.family,
    style: build.style,
    params: build.params,
    paramsSignature: build.paramsSignature ?? computeParamsSignature(build),
    source: build.source,
    readiness: {
      design: build.readiness.design,
      production: build.readiness.production,
      issues: build.readiness.issues.filter((issue) => !issue.partKey || issue.partKey === part.key),
    },
    partKey: part.key,
    partName: part.name,
    category: part.category,
    geometry: build.geometry,
    cncOps: [],
    route,
    material: part.material,
    workFace: part.workFace,
    installMeta: part.installMeta,
  } satisfies DesignPartSnapshot;

  // کپی عمیق: snapshot باید از ورودی و از سایر قطعات مستقل بماند.
  return JSON.parse(JSON.stringify(snapshot)) as DesignPartSnapshot;
}
