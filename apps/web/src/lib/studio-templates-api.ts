import {
  generateSampleSvgPreview,
  KARDO_BUILT_IN_SAMPLES,
  type AppliedTemplateSnapshot,
  type ColumnChainSpecInput,
  type KardoTemplateDisplayCategory,
  type StaveSpecInput,
  type StudioColumnRowSpec,
  type StudioRow,
} from "@warehouse-os/wood-engine";
import { apiFetch } from "./api";
import { ApiException } from "./api-error-messages";

export type StudioTemplateLevel =
  | "KARDO_DEFAULT"
  | "WORKSHOP_SHARED"
  | "USER_PERSONAL";

export type StudioTemplateCategory =
  | "FACE_CANVAS"
  | "DOOR_STYLE"
  | "COLUMN_PRESET"
  | "CURVE_PRESET"
  | "OPTION_BUNDLE"
  | "COMPOSITE_PROJECT"
  | "PARAMETRIC_ASSEMBLY"
  | "TRIM_STYLE";

export type StudioTemplateDisplayCategory = KardoTemplateDisplayCategory;

export const DISPLAY_CATEGORY_LABELS_FA: Record<StudioTemplateDisplayCategory, string> = {
  FLAT_DOOR_FACADE: "درب و نمای تخت",
  UTILITY_PANEL: "پنل کاربردی / سوراخ‌کاری",
  ASYMMETRIC_PANEL: "پنل نامتقارن / قوس",
  FILLETED_EDGE: "ستون و قطعه گوشه‌گرد",
  VERTICAL_COLUMN: "ستون عمودی",
  HORIZONTAL_BEAM: "تیر و آرشیت افقی",
  COFFEE_BAR: "کافی‌بار و مینی‌بار",
  KITCHEN_ISLAND: "جزیره آشپزخانه",
  DECOR: "دکور و کتابخانه",
  LINEAR_TRIM: "تاج، پاخور و زیرچراغی",
};

export interface StudioTemplateRecord {
  id: string;
  code: string;
  nameFa: string;
  descriptionFa: string | null;
  level: StudioTemplateLevel;
  category: StudioTemplateCategory;
  templateType?: StudioTemplateCategory;
  displayCategory?: StudioTemplateDisplayCategory | string | null;
  folderName?: string | null;
  tags?: string[];
  isExperimental?: boolean;
  svgPreview?: string | null;
  dimensionsSummaryMm?: string | null;
  schemaVersion: number;
  payload: Record<string, unknown>;
  ownerUserId: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ListStudioTemplatesParams {
  level?: StudioTemplateLevel;
  category?: StudioTemplateCategory;
  displayCategory?: StudioTemplateDisplayCategory | string;
  folderName?: string;
  tag?: string;
  search?: string;
  includeBuiltinDefaults?: boolean;
}

export interface CreateStudioTemplateInput {
  code: string;
  nameFa: string;
  descriptionFa?: string;
  level: StudioTemplateLevel;
  category: StudioTemplateCategory;
  templateType?: StudioTemplateCategory;
  displayCategory?: string;
  folderName?: string;
  tags?: string[];
  isExperimental?: boolean;
  schemaVersion?: number;
  payload: Record<string, unknown>;
  isActive?: boolean;
}

export interface UpdateStudioTemplateInput {
  nameFa?: string;
  descriptionFa?: string | null;
  displayCategory?: string | null;
  folderName?: string | null;
  tags?: string[];
  schemaVersion?: number;
  payload?: Record<string, unknown>;
  isActive?: boolean;
}

export interface DeleteStudioTemplateResponse {
  deleted: boolean;
  id: string;
  isActive: boolean;
}

export const STUDIO_TEMPLATES_CACHE_KEY = "kardo_studio_templates_cache_v1";

const BUILTIN_TIMESTAMP = "2026-12-13T00:00:00.000Z";

export const BUILTIN_KARDO_DEFAULT_TEMPLATES: readonly StudioTemplateRecord[] = [
  {
    id: "builtin-kardo-face-shaker-60",
    code: "KD-DEFAULT-FACE-SHAKER-60",
    nameFa: "قاب شیکر استاندارد ۶ سانتی‌متری",
    descriptionFa: "قاب کلاسیک تک‌فریم با حاشیه ۶۰ میلی‌متری متقارن",
    level: "KARDO_DEFAULT",
    category: "FACE_CANVAS",
    schemaVersion: 1,
    payload: {
      faceId: "face-main",
      margins: { top: 60, bottom: 60, left: 60, right: 60 },
      offsetX: 0,
      offsetY: 0,
      mirror: "NONE",
      symmetric: true,
      split: "VERTICAL",
      dividerMm: 0,
      zones: [
        {
          id: "shaker-center",
          size: { unit: "FLEX", weight: 1 },
          profile: "SHAKER",
          depthMm: 6,
        },
      ],
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-face-double-frame",
    code: "KD-DEFAULT-FACE-DOUBLE-FRAME",
    nameFa: "دوقاب عمودی متقارن کاردو",
    descriptionFa: "دو پنل عمودی با جداکننده ۶۰ میلی‌متری و ابزار دوقاب",
    level: "KARDO_DEFAULT",
    category: "FACE_CANVAS",
    schemaVersion: 1,
    payload: {
      faceId: "face-main",
      margins: { top: 65, bottom: 65, left: 65, right: 65 },
      offsetX: 0,
      offsetY: 0,
      mirror: "Y",
      symmetric: true,
      split: "VERTICAL",
      dividerMm: 60,
      zones: [
        {
          id: "top-panel",
          size: { unit: "PERCENT", value: 35, lockMode: "FIXED_PERCENT" },
          profile: "DOUBLE_FRAME",
          depthMm: 7,
        },
        {
          id: "bottom-panel",
          size: { unit: "FLEX", weight: 1 },
          profile: "DOUBLE_FRAME",
          depthMm: 7,
        },
      ],
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-door-neoclassic",
    code: "KD-DEFAULT-DOOR-NEOCLASSIC",
    nameFa: "درب نئوکلاسیک شیکر ۱۸ میل",
    descriptionFa: "سبک درب استاندارد کاردو با پوشش پلی‌اورتان و قاب شیکر",
    level: "KARDO_DEFAULT",
    category: "DOOR_STYLE",
    schemaVersion: 1,
    payload: {
      kind: "FLAT_PANEL",
      label: "درب نئوکلاسیک شیکر",
      spec: {
        productCategory: "DOOR",
        thicknessMm: 18,
        pressOversizePerSideMm: { state: "INHERITED" },
        cncTrimOversizePerSideMm: { state: "INHERITED" },
        canvas: {
          faceId: "face-main",
          margins: { top: 60, bottom: 60, left: 60, right: 60 },
          offsetX: 0,
          offsetY: 0,
          mirror: "NONE",
          symmetric: true,
          split: "VERTICAL",
          dividerMm: 0,
          zones: [
            {
              id: "shaker-core",
              size: { unit: "FLEX", weight: 1 },
              profile: "SHAKER",
              depthMm: 6,
            },
          ],
        },
      },
      options: {
        "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
      },
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-column-square-4",
    code: "KD-DEFAULT-COLUMN-SQUARE-4",
    nameFa: "ستون چهاروجهی ۳۰×۳۰ استاندارد",
    descriptionFa: "ستون چهارضلعی فارسی‌بر ۴۵ درجه با کلاف داخلی",
    level: "KARDO_DEFAULT",
    category: "COLUMN_PRESET",
    schemaVersion: 1,
    payload: {
      kind: "REGULAR",
      heightMm: 2600,
      thicknessMm: 16,
      sideCount: 4,
      diameterMm: 300,
      diameterType: "INSCRIBED",
      generateBulkheads: true,
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-column-6stave-sample",
    code: "KD-DEFAULT-COLUMN-6STAVE-SAMPLE",
    nameFa: "ستون ۶ لته پارامتریک (ساده + راه‌راه + قاب در)",
    descriptionFa: "ستون زنجیره‌ای ۶ لته با عرض‌های ۱۰، ۱۵، ۲۰، ۲۰، ۱۵، ۱۰ سانت و روکش یکپارچه",
    level: "KARDO_DEFAULT",
    category: "COLUMN_PRESET",
    schemaVersion: 2,
    payload: {
      templateFormat: "PARAMETRIC_COLUMN_V1",
      referenceOuterWidthMm: 900,
      referenceHeightMm: 2400,
      finish: "VENEER",
      miterTiming: "AFTER_COATING",
      columnSpec: {
        kind: "STAVE_CHAIN",
        dimensionBasis: "FINISHED_FACE",
        widthDistribution: "MANUAL_WITH_LOCKS",
        form: "STEPPED_N",
        heightMm: 2400,
        thicknessMm: 16,
        closedLoop: false,
        generateBulkheads: false,
        staves: [
          { id: "stave-1", label: "لت ۱", quantity: 1, widthMm: 100, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", miterEdges: { left: { kind: "NONE", angleDeg: 0 }, right: { kind: "MITER_45", angleDeg: 45 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
          { id: "stave-2", label: "لت ۲", quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", jointToPrev: { kind: "MITER", angleDeg: -90, deductFrom: "NEITHER" }, miterEdges: { left: { kind: "MITER_45", angleDeg: 45 }, right: { kind: "MITER_45", angleDeg: 45 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
          { id: "stave-3", label: "لت ۳", quantity: 1, widthMm: 200, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", jointToPrev: { kind: "MITER", angleDeg: 90, deductFrom: "NEITHER" }, miterEdges: { left: { kind: "MITER_45", angleDeg: 45 }, right: { kind: "MITER_45", angleDeg: 45 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
          { id: "stave-4", label: "لت ۴", quantity: 1, widthMm: 200, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", jointToPrev: { kind: "MITER", angleDeg: 0, deductFrom: "NEITHER" }, miterEdges: { left: { kind: "MITER_45", angleDeg: 45 }, right: { kind: "MITER_45", angleDeg: 45 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
          { id: "stave-5", label: "لت ۵", quantity: 1, widthMm: 150, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", jointToPrev: { kind: "MITER", angleDeg: 90, deductFrom: "NEITHER" }, miterEdges: { left: { kind: "MITER_45", angleDeg: 45 }, right: { kind: "MITER_45", angleDeg: 45 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
          { id: "stave-6", label: "لت ۶", quantity: 1, widthMm: 100, heightMm: 2400, thicknessMm: 16, role: "VISIBLE_FACADE", jointToPrev: { kind: "MITER", angleDeg: -90, deductFrom: "NEITHER" }, miterEdges: { left: { kind: "MITER_45", angleDeg: 45 }, right: { kind: "NONE", angleDeg: 0 } }, assemblyGroupId: "group-A", integrityMode: "CONNECTED_TO_END", miterTiming: "AFTER_COATING" },
        ],
      },
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-curve-convex-5plus3",
    code: "KD-DEFAULT-CURVE-CONVEX-5PLUS3",
    nameFa: "قوس محدب ۵+۳ با درز زیگزاگ",
    descriptionFa: "روکش دولایه ۵+۳ میلی‌متری روی ریب و قیدهای عمودی",
    level: "KARDO_DEFAULT",
    category: "CURVE_PRESET",
    schemaVersion: 1,
    payload: {
      kind: "SINGLE_EDGE",
      heightMm: 2400,
      arc: {
        finishedRadiusMm: 450,
        curveStartMm: 0,
        curveEndMm: 707,
        sweepDeg: 90,
        skin: { method: "5+3" },
        curvatureDirection: "CONVEX",
      },
      seams: {
        minStaggerMm: 300,
        support: "VERTICAL_STUD_CENTER",
      },
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  {
    id: "builtin-kardo-options-poly-double",
    code: "KD-DEFAULT-OPTIONS-POLY-DOUBLE",
    nameFa: "بسته گزینه‌های رنگ پلی‌اورتان دورو",
    descriptionFa: "رنگ پلی‌اورتان دورو با بسته‌بندی ویژه",
    level: "KARDO_DEFAULT",
    category: "OPTION_BUNDLE",
    schemaVersion: 1,
    payload: {
      "finish.coating": { state: "VALUE", value: "POLYURETHANE" },
      "finish.doubleSided": { state: "VALUE", value: "same_color" },
      "packing.level": { state: "VALUE", value: "premium" },
    },
    ownerUserId: null,
    isActive: true,
    createdAt: BUILTIN_TIMESTAMP,
    updatedAt: BUILTIN_TIMESTAMP,
  },
  ...KARDO_BUILT_IN_SAMPLES.map((sample): StudioTemplateRecord => {
    const builtRow = sample.buildRow();
    let category: StudioTemplateCategory = sample.templateType;
    let payload: Record<string, unknown>;
    if (sample.templateType === "COLUMN_PRESET" && builtRow.kind === "COLUMN") {
      const colSpec = (builtRow.spec as StudioColumnRowSpec).columnSpec as Record<string, unknown>;
      if (colSpec?.kind === "STAVE_CHAIN") {
        payload = {
          templateFormat: "PARAMETRIC_COLUMN_V1",
          columnSpec: colSpec,
        };
      } else {
        payload = colSpec;
      }
    } else if (builtRow.kind === "FLAT_PANEL") {
      category = "DOOR_STYLE";
      payload = {
        kind: builtRow.kind,
        label: builtRow.label,
        quantity: builtRow.quantity,
        spec: builtRow.spec,
        ...(builtRow.options ? { options: builtRow.options } : {}),
      };
    } else {
      payload = {
        studioRow: builtRow,
        kind: builtRow.kind,
        label: builtRow.label,
        quantity: builtRow.quantity,
        spec: builtRow.spec,
      };
    }
    return {
      id: `builtin-${sample.code.toLowerCase()}`,
      code: sample.code,
      nameFa: sample.nameFa,
      descriptionFa: sample.descriptionFa,
      level: "KARDO_DEFAULT",
      category,
      templateType: sample.templateType,
      displayCategory: sample.displayCategory,
      folderName: sample.folderName,
      tags: [...sample.tags],
      isExperimental: sample.isExperimental,
      svgPreview: generateSampleSvgPreview(sample.code),
      dimensionsSummaryMm: sample.dimensionsSummaryMm,
      schemaVersion: 2,
      payload,
      ownerUserId: null,
      isActive: true,
      createdAt: BUILTIN_TIMESTAMP,
      updatedAt: BUILTIN_TIMESTAMP,
    };
  }),
];

function getSafeLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return (globalThis as unknown as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    // ignore storage access errors
  }
  return null;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function readStudioTemplatesCache(): StudioTemplateRecord[] | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(STUDIO_TEMPLATES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed as StudioTemplateRecord[];
  } catch {
    return null;
  }
}

export function writeStudioTemplatesCache(
  templates: readonly StudioTemplateRecord[],
): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.setItem(STUDIO_TEMPLATES_CACHE_KEY, JSON.stringify(templates));
  } catch {
    // ignore quota / restricted storage errors
  }
}

function upsertTemplatesCache(record: StudioTemplateRecord): void {
  const existing = readStudioTemplatesCache() ?? [];
  const next = existing.filter((item) => item.id !== record.id);
  next.unshift(record);
  writeStudioTemplatesCache(next);
}

function removeFromTemplatesCache(id: string): void {
  const existing = readStudioTemplatesCache();
  if (!existing) return;
  writeStudioTemplatesCache(existing.filter((item) => item.id !== id));
}

export function mergeWithBuiltinKardoDefaults(
  templates: readonly StudioTemplateRecord[],
): StudioTemplateRecord[] {
  const seenCodes = new Set(templates.map((t) => t.code));
  const merged = [...templates];
  for (const builtin of BUILTIN_KARDO_DEFAULT_TEMPLATES) {
    if (!seenCodes.has(builtin.code)) {
      merged.push(deepClone(builtin));
    }
  }
  return merged;
}

export function filterStudioTemplates(
  templates: readonly StudioTemplateRecord[],
  params?: ListStudioTemplatesParams,
): StudioTemplateRecord[] {
  const search = params?.search?.trim().toLowerCase();
  const tagFilter = params?.tag?.trim().toLowerCase();
  return templates.filter((tpl) => {
    if (tpl.isActive === false) return false;
    if (params?.level && tpl.level !== params.level) return false;
    if (params?.category && tpl.category !== params.category) return false;
    if (params?.displayCategory && tpl.displayCategory !== params.displayCategory) {
      return false;
    }
    if (params?.folderName && tpl.folderName !== params.folderName) return false;
    if (tagFilter && !(tpl.tags ?? []).some((t) => t.toLowerCase() === tagFilter)) {
      return false;
    }
    if (search) {
      const hay = `${tpl.nameFa} ${tpl.code} ${tpl.descriptionFa ?? ""} ${tpl.folderName ?? ""} ${(tpl.tags ?? []).join(" ")}`.toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });
}

export function buildAppliedTemplateSnapshot(
  template: StudioTemplateRecord,
  appliedAtIso = new Date().toISOString(),
): AppliedTemplateSnapshot {
  return {
    templateId: template.id,
    code: template.code,
    nameFa: template.nameFa,
    level: template.level,
    category: template.category,
    ...(template.templateType ? { templateType: template.templateType } : {}),
    ...(template.displayCategory ? { displayCategory: template.displayCategory } : {}),
    schemaVersion: template.schemaVersion,
    appliedAtIso,
    payloadSnapshot: deepClone(template.payload),
  };
}

/**
 * Serializes a complete configured COLUMN row (staves + per-stave designs + assembly groups)
 * as a parametric COLUMN_PRESET template payload that can be re-applied to different dimensions.
 */
export function buildParametricColumnTemplatePayload(row: StudioRow): Record<string, unknown> | null {
  if (row.kind !== "COLUMN") return null;
  const sp = row.spec as StudioColumnRowSpec;
  const rawCol = (sp.columnSpec ?? {}) as Record<string, unknown>;

  if (Array.isArray(rawCol.staves) && rawCol.staves.length > 0) {
    const staves = rawCol.staves as StaveSpecInput[];
    const totalWidthMm = staves.reduce((acc, s) => acc + Number(s.widthMm ?? 0), 0);
    const refHeightMm =
      typeof rawCol.heightMm === "number"
        ? rawCol.heightMm
        : Number(staves[0]?.heightMm ?? 2400);
    return {
      templateFormat: "PARAMETRIC_COLUMN_V1",
      referenceOuterWidthMm: Math.round(totalWidthMm * 100) / 100,
      referenceHeightMm: refHeightMm,
      ...(sp.finish ? { finish: sp.finish } : {}),
      ...(sp.miterTiming ? { miterTiming: sp.miterTiming } : {}),
      ...(sp.faceOverrides ? { faceOverrides: deepClone(sp.faceOverrides) } : {}),
      ...(row.options ? { options: deepClone(row.options) } : {}),
      columnSpec: deepClone(rawCol),
    };
  }

  return deepClone(rawCol);
}

/**
 * Re-applies a saved COLUMN_PRESET payload onto a target row, rescaling unlocked staves
 * proportionally when targetOuterWidthMm or targetHeightMm are provided.
 */
export function applyParametricColumnTemplatePayload(
  targetRow: StudioRow,
  payload: Record<string, unknown>,
  opts?: { targetOuterWidthMm?: number; targetHeightMm?: number },
): StudioRow {
  if (targetRow.kind !== "COLUMN") return targetRow;
  const sp = deepClone(targetRow.spec as StudioColumnRowSpec);
  const clonedPayload = deepClone(payload);

  if (clonedPayload.templateFormat === "PARAMETRIC_COLUMN_V1" && clonedPayload.columnSpec) {
    const colSpec = clonedPayload.columnSpec as ColumnChainSpecInput;
    const staves = Array.isArray(colSpec.staves) ? [...colSpec.staves] : [];
    const targetH =
      opts?.targetHeightMm && opts.targetHeightMm > 0
        ? opts.targetHeightMm
        : typeof colSpec.heightMm === "number"
          ? colSpec.heightMm
          : 2400;

    if (staves.length > 0) {
      let scaledStaves = staves.map((s) => ({
        ...s,
        heightMm: targetH,
      }));

      if (opts?.targetOuterWidthMm && opts.targetOuterWidthMm > 0) {
        const lockedSum = scaledStaves
          .filter((s) => s.lockedWidth)
          .reduce((acc, s) => acc + s.widthMm, 0);
        const unlocked = scaledStaves.filter((s) => !s.lockedWidth);
        const targetPool =
          unlocked.length > 0
            ? Math.max(unlocked.length * 10, opts.targetOuterWidthMm - lockedSum)
            : opts.targetOuterWidthMm;
        const currentPool =
          unlocked.length > 0
            ? unlocked.reduce((acc, s) => acc + s.widthMm, 0)
            : scaledStaves.reduce((acc, s) => acc + s.widthMm, 0);
        if (currentPool > 0) {
          const factor = targetPool / currentPool;
          scaledStaves = scaledStaves.map((s) => {
            if (unlocked.length > 0 && s.lockedWidth) return s;
            return {
              ...s,
              widthMm: Math.max(10, Math.round(s.widthMm * factor * 10) / 10),
            };
          });
        }
      }

      colSpec.staves = scaledStaves;
      colSpec.heightMm = targetH;
      if (opts?.targetOuterWidthMm && opts.targetOuterWidthMm > 0 && colSpec.outerWidthMm) {
        colSpec.outerWidthMm = opts.targetOuterWidthMm;
      }
    }

    sp.columnSpec = colSpec;
    if (typeof clonedPayload.finish === "string") sp.finish = clonedPayload.finish;
    if (clonedPayload.miterTiming === "BEFORE_COATING" || clonedPayload.miterTiming === "AFTER_COATING") {
      sp.miterTiming = clonedPayload.miterTiming;
    }
    if (clonedPayload.faceOverrides && typeof clonedPayload.faceOverrides === "object") {
      sp.faceOverrides = clonedPayload.faceOverrides as StudioColumnRowSpec["faceOverrides"];
    }

    return {
      ...targetRow,
      spec: sp as unknown as Record<string, unknown>,
      ...(clonedPayload.options && typeof clonedPayload.options === "object"
        ? {
            options: {
              ...(targetRow.options ?? {}),
              ...(clonedPayload.options as StudioRow["options"]),
            },
          }
        : {}),
    };
  }

  sp.columnSpec = clonedPayload;
  return {
    ...targetRow,
    spec: sp as unknown as Record<string, unknown>,
  };
}

export async function listStudioTemplates(
  params?: ListStudioTemplatesParams,
): Promise<StudioTemplateRecord[]> {
  const qs = new URLSearchParams();
  if (params?.level) qs.set("level", params.level);
  if (params?.category) qs.set("category", params.category);
  if (params?.search?.trim()) qs.set("search", params.search.trim());
  const queryStr = qs.toString();
  const path = queryStr
    ? `/wood-industry/studio-templates?${queryStr}`
    : "/wood-industry/studio-templates";

  try {
    const remote = await apiFetch<StudioTemplateRecord[]>(path);
    const list = Array.isArray(remote) ? remote : [];

    if (!params?.level && !params?.category && !params?.search?.trim()) {
      writeStudioTemplatesCache(list);
    } else if (list.length > 0) {
      const prev = readStudioTemplatesCache() ?? [];
      const byId = new Map(prev.map((item) => [item.id, item]));
      for (const item of list) {
        byId.set(item.id, item);
      }
      writeStudioTemplatesCache(Array.from(byId.values()));
    }

    if (params?.includeBuiltinDefaults) {
      return filterStudioTemplates(mergeWithBuiltinKardoDefaults(list), params);
    }
    return list;
  } catch (err) {
    if (err instanceof ApiException && err.status >= 400 && err.status < 500) {
      throw err;
    }

    const cached = readStudioTemplatesCache();
    if (cached && cached.length > 0) {
      return filterStudioTemplates(mergeWithBuiltinKardoDefaults(cached), params);
    }

    return filterStudioTemplates(
      BUILTIN_KARDO_DEFAULT_TEMPLATES.map((t) => deepClone(t)),
      params,
    );
  }
}

export async function createStudioTemplate(
  input: CreateStudioTemplateInput,
): Promise<StudioTemplateRecord> {
  const created = await apiFetch<StudioTemplateRecord>(
    "/wood-industry/studio-templates",
    {
      method: "POST",
      body: input,
    },
  );
  upsertTemplatesCache(created);
  return created;
}

export async function updateStudioTemplate(
  id: string,
  input: UpdateStudioTemplateInput,
): Promise<StudioTemplateRecord> {
  const updated = await apiFetch<StudioTemplateRecord>(
    `/wood-industry/studio-templates/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  upsertTemplatesCache(updated);
  return updated;
}

export async function deleteStudioTemplate(
  id: string,
): Promise<DeleteStudioTemplateResponse> {
  const res = await apiFetch<DeleteStudioTemplateResponse>(
    `/wood-industry/studio-templates/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
  removeFromTemplatesCache(id);
  return res;
}
