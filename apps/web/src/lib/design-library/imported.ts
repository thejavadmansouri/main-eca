/**
 * تبدیل قطعات واردشده (DXF/پارامتریک/اکسل) به شناسنامهٔ طراحی.
 *
 * هندسهٔ واقعی هر قطعه همان است که از فایل یا مدل پارامتریک آمده؛ این ماژول
 * هیچ کانتور حدسی نمی‌سازد. فقط وقتی هندسه‌ای در ورودی نباشد و
 * `allowOutlineFallback` صریحاً اجازه بدهد، محیط بیرونی قطعه از ابعاد خودش
 * ساخته می‌شود. snapshot تولیدشده کپی عمیق و ثابت است و با ویرایش ورودی تغییر
 * نمی‌کند.
 */

import type { WorkflowStep } from "@/components/wood/test-blum/workflow-generator";
import { normalizeEdgeBand, normalizeStationCode } from "@/lib/piece-label";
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
  CncOperationType,
  DepthSource,
  DesignBuild,
  DesignPart,
  DesignPartSnapshot,
  EdgeSpec,
  GeomPrimitive,
  MaterialSpec,
  PartCategory,
  PartInstallMeta,
  ProductFamily,
  RouteKind,
  RouteStep,
  TemplateSource,
} from "./types";

export type ImportedDesignSource = "DXF" | "PARAMETRIC" | "EXCEL";

export interface ImportedCncOpSpec {
  id?: string;
  label?: string;
  type?: CncOperationType;
  face?: "FRONT" | "BACK" | "EDGE";
  depthMm?: number | null;
  depthSource?: DepthSource;
  toolFamily?: string | null;
  geometryIds?: string[];
  widthMm?: number;
}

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
  /** مسیر تولید صریح (در صورت استخراج از ایمپورتر یا ویرایش کاربر) */
  routeSteps?: RouteStep[];
  /** عملیات CNC استخراج‌شده از فایل (هرگز نباید TECH_APPROVED باشد) */
  cncOps?: ImportedCncOpSpec[];
}

const SOURCE_DEFAULTS: Record<
  ImportedDesignSource,
  { templateCode: string; templateLabel: string; source: TemplateSource }
> = {
  DXF: {
    templateCode: "KARDO-DXF",
    templateLabel: "نقشهٔ DXF واردشده",
    source: makeSource("GEOMETRY_FILE", "فایل هندسی DXF واردشده", "فایل مشتری — فقط برای همین سفارش"),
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
    templateCode: "KARDO-XLSX",
    templateLabel: "فهرست برش اکسل",
    source: makeSource("FABRICATION_FILE", "فهرست برش اکسل کارگاهی", "فایل کارگاهی — فقط برای همین سفارش"),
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

/** نرمال‌سازی مقدار نوار لبه؛ رشته‌های خالی، «-»، «0» و «بدون نوار» نواردار محسوب نمی‌شوند. */
export function edgeBandValue(value: unknown): string | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? String(value) : undefined;
  }
  if (typeof value !== "string" && typeof value !== "boolean") return undefined;
  const normalized = normalizeEdgeBand(value);
  if (!normalized) return undefined;
  const trimmed = normalized.trim();
  if (trimmed === "۰" || trimmed === "ندارد") return undefined;
  return trimmed;
}

const ROUTE_KIND_BY_STATION: Record<string, RouteKind> = {
  SAW: "CUT",
  VENEER_PRESS: "FINISH",
  EDGE: "EDGE",
  CNC: "CNC",
  MITER: "CNC",
  GROOVE: "CNC",
  DRILL: "CNC",
  SANDING: "SAND",
  GLUE: "FINISH",
  VACUUM: "FINISH",
  PAINT: "FINISH",
  ASSM: "ASSEMBLY",
  QC_PACK: "PACK",
  LOAD: "PACK",
  GLASS: "GLASS",
  HARDWARE: "HARDWARE",
};

const WORKFLOW_META_BY_STATION: Record<string, { id: string; badge: string }> = {
  SAW: { id: "cut", badge: "۱: برش" },
  VENEER_PRESS: { id: "veneer_press", badge: "۲: پرس روکش" },
  CNC: { id: "cnc", badge: "۲: CNC" },
  EDGE: { id: "pvc", badge: "۲: PVC" },
  MITER: { id: "miter", badge: "۲: ۴۵°" },
  GROOVE: { id: "groove", badge: "۲: شیار" },
  DRILL: { id: "drill", badge: "۲: سوراخکاری" },
  SANDING: { id: "sanding_1", badge: "۳: سنباده" },
  GLUE: { id: "glue", badge: "۵: چسب وکیوم" },
  VACUUM: { id: "vacuum", badge: "۵: پرس وکیوم" },
  PAINT: { id: "paint", badge: "۶: رنگ‌آمیزی" },
  GLASS: { id: "glass", badge: "۶: شیشه و آلومینیوم" },
  ASSM: { id: "assm", badge: "۷: مونتاژ" },
  QC_PACK: { id: "qc", badge: "۸: کنترل کیفیت" },
  LOAD: { id: "load", badge: "۹: بارگیری" },
};

/** تبدیل گام‌های مسیر کارگاهی (`WorkflowStep[]`) به گام‌های مسیر طراحی (`RouteStep[]`). */
export function workflowStepsToRouteSteps(steps: WorkflowStep[]): RouteStep[] {
  const active = steps.filter((step) => step.active !== false);
  const source = active.length > 0 ? active : steps;
  return source.map((step, idx) => {
    const stationCode = normalizeStationCode(step.stationCode) || step.stationCode;
    const nextCode = idx + 1 < source.length
      ? normalizeStationCode(source[idx + 1]!.stationCode) || source[idx + 1]!.stationCode
      : undefined;
    const qc = step.note || step.reason;
    return {
      id: step.id || `route-step-${idx + 1}-${stationCode.toLowerCase()}`,
      kind: ROUTE_KIND_BY_STATION[stationCode] ?? "CNC",
      stationCode,
      title: step.title,
      required: true,
      ...(qc ? { qc } : {}),
      ...(nextCode ? { next: nextCode } : {}),
    };
  });
}

/** بازیابی گام‌های مسیر کارگاهی (`WorkflowStep[]`) از `designSnapshot.route.steps`. */
export function routeStepsToWorkflowSteps(steps: RouteStep[]): WorkflowStep[] {
  let sandingSeen = 0;
  return steps.map((step) => {
    const stationCode = normalizeStationCode(step.stationCode) || step.stationCode;
    const meta = WORKFLOW_META_BY_STATION[stationCode];
    let id = meta?.id ?? (step.id || stationCode.toLowerCase());
    let badge = meta?.badge ?? step.stationCode;
    if (stationCode === "SANDING") {
      sandingSeen += 1;
      if (sandingSeen > 1) {
        id = "sanding_2";
        badge = "۴: سنباده نرم";
      }
    }
    const note = step.qc || step.prerequisite || step.title;
    return {
      id,
      stationCode,
      title: step.title,
      stationBadge: badge,
      active: true,
      done: false,
      note,
      ...(step.qc ? { reason: step.qc } : {}),
    };
  });
}

/** بررسی اینکه آیا مسیر تولید شامل ایستگاه فعال CNC هست یا خیر. */
export function routeContainsCnc(
  steps?: ReadonlyArray<{ stationCode?: string | null; active?: boolean | null }> | null,
): boolean {
  if (!Array.isArray(steps) || steps.length === 0) return false;
  return steps.some(
    (step) =>
      step &&
      step.active !== false &&
      normalizeStationCode(step.stationCode) === "CNC",
  );
}

function inferImportedCncOpType(primitives: GeomPrimitive[]): CncOperationType {
  if (primitives.some((p) => p.layer !== "OUTLINE" && p.role === "cut")) return "PROFILE";
  if (primitives.some((p) => p.layer === "POCKET" || p.role === "pocket")) return "POCKET";
  if (primitives.some((p) => p.layer === "HOLE" || p.role === "hole")) return "DRILL";
  return "GROOVE";
}

function buildImportedCncOp(
  partKey: string,
  primitives: GeomPrimitive[],
  thicknessMm: number,
  spec?: ImportedCncOpSpec,
  index = 0,
): CncOperation {
  const face = spec?.face ?? "FRONT";
  const rawDepth = typeof spec?.depthMm === "number" && Number.isFinite(spec.depthMm) ? round2(spec.depthMm) : 0;
  const hasPositiveDepth = rawDepth > 0;
  // عملیات واردشده هرگز نباید تأیید فنی (TECH_APPROVED) یا امضای مسئول فنی داشته باشد.
  const depthSource: DepthSource =
    spec?.depthSource === "SOURCE_FILE" && hasPositiveDepth ? "SOURCE_FILE" : "UNSET";
  const depthMm = depthSource === "SOURCE_FILE" ? rawDepth : 0;
  const inferredType = spec?.type ?? inferImportedCncOpType(primitives);
  const type: CncOperationType =
    depthSource === "SOURCE_FILE" && thicknessMm > 0 && depthMm >= thicknessMm
      ? "PROFILE"
      : inferredType;
  const geometryIds =
    spec?.geometryIds ??
    primitives
      .filter((p) => p.layer !== "OUTLINE" && p.layer !== "DISPLAY")
      .map((p) => p.id);

  return {
    id: spec?.id?.trim() || `${partKey}-cnc-${index + 1}`,
    partKey,
    face,
    type,
    label: spec?.label?.trim() || "عملیات CNC (نیازمند تأیید فنی)",
    geometryIds,
    ...(spec?.widthMm !== undefined ? { widthMm: spec.widthMm } : {}),
    depthMm,
    depthSource,
    depthReference: face === "BACK" ? "BACK_FACE" : face === "EDGE" ? "EDGE" : "FRONT_FACE",
    toolFamily: spec?.toolFamily?.trim() || "",
    toolProfile: null,
    passes: null,
    passDepthMm: null,
    order: index + 1,
    prerequisite: [],
    requiresApproval: true,
    machineProfileId: "",
    approvedBy: "",
    approvedAt: "",
  };
}

function resolveImportedCncOps(
  partKey: string,
  primitives: GeomPrimitive[],
  thicknessMm: number,
  routeSteps: RouteStep[],
  specs?: ImportedCncOpSpec[],
): CncOperation[] {
  if (!routeContainsCnc(routeSteps)) return [];
  if (Array.isArray(specs) && specs.length > 0) {
    return specs.map((spec, idx) => buildImportedCncOp(partKey, primitives, thicknessMm, spec, idx));
  }
  return [buildImportedCncOp(partKey, primitives, thicknessMm, undefined, 0)];
}

/** الصاق/به‌روزرسانی مسیر مراحل تولید در `designSnapshot.route.steps` بدون جهش ورودی. */
export function attachRouteStepsToSnapshot(
  snapshot: DesignPartSnapshot,
  steps: RouteStep[],
  fallbackPartFamily = "CARCASS",
): DesignPartSnapshot {
  const copiedSteps = steps.map((step) => ({ ...step }));
  const route = snapshot.route
    ? { ...snapshot.route, steps: copiedSteps }
    : {
        partFamily: snapshot.category === "GLASS" ? "GLASS" : snapshot.category === "FRONT" ? "FRONT" : fallbackPartFamily,
        partKeys: [snapshot.partKey],
        steps: copiedSteps,
      };
  const hasCnc = routeContainsCnc(copiedSteps);
  const isImportedSnapshot =
    snapshot.templateCode === "KARDO-PARAMETRIC" ||
    snapshot.source?.kind === "GEOMETRY_FILE" ||
    snapshot.source?.kind === "FABRICATION_FILE" ||
    !String(snapshot.templateCode ?? "").startsWith("KD-");

  const existingCncOps = Array.isArray(snapshot.cncOps) ? snapshot.cncOps : [];
  let cncOps = existingCncOps;
  if (!hasCnc) {
    cncOps = [];
  } else if (cncOps.length === 0 && isImportedSnapshot) {
    cncOps = [
      buildImportedCncOp(
        snapshot.partKey,
        snapshot.geometry?.primitives ?? [],
        snapshot.material?.thicknessMm ?? 16,
        undefined,
        0,
      ),
    ];
  }

  const nextSnapshot: DesignPartSnapshot = {
    ...snapshot,
    route,
    cncOps,
  };

  if (cncOps.length === 0 && existingCncOps.length > 0 && snapshot.readiness) {
    const remainingIssues = snapshot.readiness.issues.filter(
      (issue) =>
        issue.code !== "CNC_DEPTH_UNSET" &&
        issue.code !== "CNC_TOOL_UNSET" &&
        issue.code !== "MACHINE_PROFILE_UNCONFIRMED" &&
        issue.code !== "CNC_DEPTH_NOT_TECH_APPROVED" &&
        issue.code !== "CNC_APPROVER_MISSING",
    );
    const hasBlocker = remainingIssues.some((issue) => issue.severity === "blocker");
    nextSnapshot.readiness = {
      design: snapshot.readiness.design,
      production: snapshot.readiness.design === "BLOCKED" || hasBlocker ? "DESIGN_READY" : "PRODUCTION_READY",
      issues: remainingIssues,
    };
  } else if (cncOps.length > 0 && snapshot.cncOps.length === 0 && snapshot.readiness) {
    const issues = [...snapshot.readiness.issues];
    const op = cncOps[0]!;
    if (!(typeof op.depthMm === "number" && op.depthMm > 0)) {
      issues.push({
        code: "CNC_DEPTH_UNSET",
        label: `عمق «${op.label}» تأیید نشده است.`,
        severity: "blocker",
        partKey: snapshot.partKey,
        opId: op.id,
      });
    }
    if (!op.toolFamily?.trim()) {
      issues.push({
        code: "CNC_TOOL_UNSET",
        label: `خانوادهٔ ابزار برای «${op.label}» تعیین نشده است.`,
        severity: "blocker",
        partKey: snapshot.partKey,
        opId: op.id,
      });
    }
    if (!op.machineProfileId?.trim()) {
      issues.push({
        code: "MACHINE_PROFILE_UNCONFIRMED",
        label: `پروفایل دستگاه برای «${op.label}» تأیید نشده است.`,
        severity: "blocker",
        partKey: snapshot.partKey,
        opId: op.id,
      });
    }
    nextSnapshot.readiness = {
      design: snapshot.readiness.design,
      production: "DESIGN_READY",
      issues,
    };
  }

  return nextSnapshot;
}

function edgeSpecFor(input: ImportedPartSnapshotInput): EdgeSpec {
  if (
    input.edgeL1 !== undefined ||
    input.edgeL2 !== undefined ||
    input.edgeW1 !== undefined ||
    input.edgeW2 !== undefined
  ) {
    return {
      L1: edgeBandValue(input.edgeL1),
      L2: edgeBandValue(input.edgeL2),
      W1: edgeBandValue(input.edgeW1),
      W2: edgeBandValue(input.edgeW2),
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

  const defaultRoute = routeForPart(part, Boolean(input.isCnc));
  const route = input.routeSteps?.length
    ? { ...defaultRoute, steps: input.routeSteps.map((step) => ({ ...step })) }
    : defaultRoute;
  const cncOps = resolveImportedCncOps(
    part.key,
    geometry.primitives,
    material.thicknessMm,
    route.steps,
    input.cncOps,
  );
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
    cncOps,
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
    cncOps: build.cncOps,
    route,
    material: part.material,
    workFace: part.workFace,
    installMeta: part.installMeta,
  } satisfies DesignPartSnapshot;

  // کپی عمیق: snapshot باید از ورودی و از سایر قطعات مستقل بماند.
  return JSON.parse(JSON.stringify(snapshot)) as DesignPartSnapshot;
}
