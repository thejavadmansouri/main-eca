// Kardo Design Studio — Existing Frontend-to-Backend API Bridge
// Exact copies of apps/web/src/lib/studio-templates-api.ts and apps/web/src/lib/studio-free-entry-api.ts
// showing client fetch patterns, endpoints, and TypeScript interfaces.

// ============================================================================
// SOURCE: apps/web/src/lib/studio-templates-api.ts (lines 1-713 of 713)
// ============================================================================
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


// ============================================================================
// SOURCE: apps/web/src/lib/studio-free-entry-api.ts (lines 1-612 of 612)
// ============================================================================
import {
  LEGACY_MATERIAL_MAP,
  type StudioDraft,
  type WoodMaterialProfile,
  type WorkshopStandards,
  initialWorkshopStandards,
} from "@warehouse-os/wood-engine";
import { ApiException } from "./api-error-messages";
import { apiFetch } from "./api";

export interface FreeEntryCustomerSummary {
  id: string;
  fullName: string;
  phone: string;
}

export interface FreeEntryDraftRecord {
  id: string;
  title: string;
  projectTitle: string;
  isFreeEntry: boolean;
  revision: number;
  updatedAt: string;
  customerId?: string | null;
  customer?: FreeEntryCustomerSummary | null;
  convertedOrderId?: string | null;
  convertedOrderCode?: string | null;
  draft: StudioDraft;
}

export interface WorkshopEngineeringSettingsVersionEntry {
  id?: string;
  version: number;
  isActive: boolean;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  calibratedByName?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  standards?: WorkshopStandards;
}

export interface WorkshopEngineeringSettingsResponse {
  id?: string;
  version: number;
  standards: WorkshopStandards;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  updatedAt?: string;
  updatedByName?: string;
  versions?: WorkshopEngineeringSettingsVersionEntry[];
}

export interface CalibrateEngineeringSettingsInput {
  target: "sheetLimits" | "cncBedLimits" | "materialLimits" | "all";
  key?: string;
  caliperReadingMm?: number;
  note?: string;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  version?: number;
}

interface RawEngineeringSettingsEntity {
  id?: string;
  version?: number;
  isActive?: boolean;
  settingsJson?: WorkshopStandards;
  standards?: WorkshopStandards;
  isExperimental?: boolean;
  calibrationStatus?: "DEFAULT" | "WORKSHOP_VERIFIED" | "MATERIAL_VERIFIED";
  calibratedAt?: string | null;
  calibrationNote?: string | null;
  calibratedBy?: { fullName?: string | null; username?: string | null } | null;
  createdAt?: string | null;
  updatedAt?: string;
  updatedByName?: string;
}

function unwrapEngineeringSettingsResponse(
  raw: RawEngineeringSettingsEntity & {
    active?: RawEngineeringSettingsEntity | null;
    versions?: RawEngineeringSettingsEntity[];
  },
): WorkshopEngineeringSettingsResponse | null {
  const entity = raw?.active ?? raw;
  const standards = entity?.settingsJson ?? entity?.standards ?? raw?.standards;
  if (!standards) return null;
  const versions = Array.isArray(raw?.versions)
    ? raw.versions.map((v) => ({
        ...(v.id ? { id: v.id } : {}),
        version: Number(v.version ?? 0),
        isActive: Boolean(v.isActive),
        ...(typeof v.isExperimental === "boolean" ? { isExperimental: v.isExperimental } : {}),
        ...(v.calibrationStatus ? { calibrationStatus: v.calibrationStatus } : {}),
        ...(v.calibratedAt !== undefined ? { calibratedAt: v.calibratedAt } : {}),
        ...(v.calibrationNote !== undefined ? { calibrationNote: v.calibrationNote } : {}),
        ...(v.calibratedBy
          ? {
              calibratedByName:
                v.calibratedBy.fullName ?? v.calibratedBy.username ?? null,
            }
          : {}),
        ...(v.createdAt !== undefined ? { createdAt: v.createdAt } : {}),
        ...(v.updatedAt !== undefined ? { updatedAt: v.updatedAt } : {}),
        ...((v.settingsJson ?? v.standards)
          ? { standards: v.settingsJson ?? v.standards }
          : {}),
      }))
    : undefined;
  return {
    ...(entity?.id ? { id: entity.id } : {}),
    version: raw?.active?.version ?? entity?.version ?? raw?.version ?? 1,
    standards,
    isExperimental: raw?.active?.isExperimental ?? entity?.isExperimental ?? raw?.isExperimental,
    ...(entity?.calibrationStatus ? { calibrationStatus: entity.calibrationStatus } : {}),
    ...(entity?.calibratedAt !== undefined ? { calibratedAt: entity.calibratedAt } : {}),
    ...(entity?.calibrationNote !== undefined ? { calibrationNote: entity.calibrationNote } : {}),
    ...(entity?.updatedAt ? { updatedAt: entity.updatedAt } : {}),
    ...(entity?.updatedByName ? { updatedByName: entity.updatedByName } : {}),
    ...(versions ? { versions } : {}),
  };
}

const FREE_INDEX_STORAGE_KEY = "kardo-free-projects-index-v1";
const FREE_PROJECT_PREFIX = "kardo-free-project-v1:";

export function createNewFreeEntryProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `free-${crypto.randomUUID()}`;
  }
  return `free-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Link to a production order converted from a free-entry studio project.
 * The wood-industry workshop page opens an order through its `?order=<id>` deep link
 * (same convention used by the customer wood tab and workshop reports); there is no
 * `/admin/wood-industry/orders/:id` route.
 */
export function buildConvertedOrderHref(orderId: string): string {
  return `/admin/wood-industry?order=${encodeURIComponent(orderId)}`;
}

export interface WarehouseProductSearchItem {
  id: string;
  sku?: string | null;
  name: string;
  unit?: string | null;
}

export interface WoodMaterialBankProductInfo {
  id: string;
  sku?: string | null;
  name: string;
  unit?: string | null;
  isActive?: boolean;
  inventorySummary?: {
    totalQuantity: number;
    locationCount: number;
  };
}

export interface WoodMaterialBankItem extends WoodMaterialProfile {
  product?: WoodMaterialBankProductInfo | null;
  isActive?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
}

export interface CreateWoodMaterialInput {
  code: string;
  nameFa: string;
  materialKind: WoodMaterialProfile["materialKind"];
  nominalThicknessMm: number;
  actualThicknessMm?: number | null;
  allowedSheetSizes: Array<{ widthMm: number; heightMm: number; trimMm?: number }>;
  hasGrain?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
  allowRotation?: boolean;
  veneerType?: string | null;
  colorCode?: string | null;
  bendable?: boolean;
  minBendRadiusMm?: number | null;
  productId?: string | null;
  mappingStatus?: WoodMaterialProfile["mappingStatus"];
  isExperimental?: boolean;
  isActive?: boolean;
}

export interface UpdateWoodMaterialInput {
  nameFa?: string;
  materialKind?: WoodMaterialProfile["materialKind"];
  nominalThicknessMm?: number;
  actualThicknessMm?: number | null;
  allowedSheetSizes?: Array<{ widthMm: number; heightMm: number; trimMm?: number }>;
  hasGrain?: boolean;
  defaultGrain?: WoodMaterialProfile["grainDirection"];
  allowRotation?: boolean;
  veneerType?: string | null;
  colorCode?: string | null;
  bendable?: boolean;
  minBendRadiusMm?: number | null;
  productId?: string | null;
  mappingStatus?: WoodMaterialProfile["mappingStatus"];
  isExperimental?: boolean;
  isActive?: boolean;
}

export const WOOD_MATERIALS_UPDATED_EVENT = "kardo:materials-updated";

export function notifyWoodMaterialsUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(WOOD_MATERIALS_UPDATED_EVENT));
  }
}

function normalizeWoodMaterialItem(raw: WoodMaterialBankItem): WoodMaterialBankItem {
  return {
    ...raw,
    grainDirection: raw.grainDirection ?? raw.defaultGrain ?? "NONE",
  };
}

export function getFallbackMaterialProfiles(): WoodMaterialBankItem[] {
  const profiles: WoodMaterialBankItem[] = [];
  const seen = new Set<string>();
  for (const [legacyId, entry] of Object.entries(LEGACY_MATERIAL_MAP)) {
    const id = entry.id || legacyId;
    if (seen.has(id)) continue;
    seen.add(id);
    profiles.push({
      ...entry,
      id,
    });
  }
  return profiles;
}

export async function listWoodMaterials(): Promise<{
  materials: WoodMaterialBankItem[];
  fromApi: boolean;
}> {
  try {
    const res = await apiFetch<WoodMaterialBankItem[] | { items: WoodMaterialBankItem[] }>(
      "/wood-industry/materials",
    );
    const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
    if (items.length > 0) {
      return {
        materials: items.map(normalizeWoodMaterialItem),
        fromApi: true,
      };
    }
    return { materials: getFallbackMaterialProfiles(), fromApi: false };
  } catch {
    return { materials: getFallbackMaterialProfiles(), fromApi: false };
  }
}

export async function createWoodMaterial(
  input: CreateWoodMaterialInput,
): Promise<WoodMaterialBankItem> {
  const res = await apiFetch<WoodMaterialBankItem>("/wood-industry/materials", {
    method: "POST",
    body: input,
  });
  return normalizeWoodMaterialItem(res);
}

export async function updateWoodMaterial(
  id: string,
  input: UpdateWoodMaterialInput,
): Promise<WoodMaterialBankItem> {
  const res = await apiFetch<WoodMaterialBankItem>(
    `/wood-industry/materials/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: input,
    },
  );
  return normalizeWoodMaterialItem(res);
}

export async function seedDefaultWoodMaterials(): Promise<{
  seeded: number;
  skipped: number;
}> {
  return apiFetch<{ seeded: number; skipped: number }>(
    "/wood-industry/materials/seed-defaults",
    { method: "POST", body: {} },
  );
}

export async function searchWarehouseProducts(
  query: string,
): Promise<WarehouseProductSearchItem[]> {
  const res = await apiFetch<
    WarehouseProductSearchItem[] | { items?: WarehouseProductSearchItem[] }
  >(`/products/search?q=${encodeURIComponent(query.trim())}`);
  const items = Array.isArray(res) ? res : Array.isArray(res?.items) ? res.items : [];
  return items.map((p) => ({
    id: String(p.id),
    sku: p.sku ?? null,
    name: String(p.name ?? p.id),
    unit: p.unit ?? null,
  }));
}

export async function getWorkshopEngineeringSettings(): Promise<{
  data: WorkshopEngineeringSettingsResponse;
  fromApi: boolean;
}> {
  try {
    const res = await apiFetch<
      RawEngineeringSettingsEntity & {
        active?: RawEngineeringSettingsEntity | null;
        versions?: RawEngineeringSettingsEntity[];
      }
    >("/wood-industry/engineering-settings");
    const unwrapped = unwrapEngineeringSettingsResponse(res);
    if (unwrapped) {
      return { data: unwrapped, fromApi: true };
    }
  } catch {
    // Fallback cleanly when endpoint is unavailable/offline
  }
  return {
    fromApi: false,
    data: {
      version: 1,
      standards: initialWorkshopStandards(),
      isExperimental: true,
    },
  };
}

export async function updateWorkshopEngineeringSettings(
  standards: WorkshopStandards,
  expectedVersion?: number,
  isExperimental?: boolean,
): Promise<WorkshopEngineeringSettingsResponse> {
  const stdWithFlag = standards as WorkshopStandards & { isExperimental?: boolean };
  const resolvedExperimental =
    typeof stdWithFlag.isExperimental === "boolean"
      ? stdWithFlag.isExperimental
      : typeof isExperimental === "boolean"
        ? isExperimental
        : true;
  const res = await apiFetch<
    RawEngineeringSettingsEntity & {
      active?: RawEngineeringSettingsEntity | null;
      versions?: RawEngineeringSettingsEntity[];
    }
  >("/wood-industry/engineering-settings", {
    method: "PUT",
    body: {
      settingsJson: standards,
      isExperimental: resolvedExperimental,
      ...(typeof expectedVersion === "number" && expectedVersion >= 0 ? { expectedVersion } : {}),
    },
  });
  return (
    unwrapEngineeringSettingsResponse(res) ?? {
      version: expectedVersion ?? 1,
      standards,
      isExperimental: resolvedExperimental,
    }
  );
}

export async function calibrateWorkshopEngineeringSettings(
  input: CalibrateEngineeringSettingsInput,
): Promise<WorkshopEngineeringSettingsResponse> {
  const hasCaliper =
    typeof input.caliperReadingMm === "number" &&
    Number.isFinite(input.caliperReadingMm) &&
    input.caliperReadingMm > 0;
  const resolvedStatus =
    input.calibrationStatus === "WORKSHOP_VERIFIED" ||
    input.calibrationStatus === "MATERIAL_VERIFIED"
      ? input.calibrationStatus
      : hasCaliper
        ? "MATERIAL_VERIFIED"
        : "WORKSHOP_VERIFIED";
  const res = await apiFetch<
    RawEngineeringSettingsEntity & {
      active?: RawEngineeringSettingsEntity | null;
      versions?: RawEngineeringSettingsEntity[];
    }
  >("/wood-industry/engineering-settings/calibrate", {
    method: "POST",
    body: {
      calibrationStatus: resolvedStatus,
      calibrationNote: input.note?.trim() || "تأیید کالیبراسیون کارگاه",
      ...(input.target ? { target: input.target } : {}),
      ...(hasCaliper ? { caliperReadingMm: input.caliperReadingMm } : {}),
      ...(typeof input.version === "number" && input.version >= 1 ? { version: input.version } : {}),
    },
  });
  return (
    unwrapEngineeringSettingsResponse(res) ?? {
      version: input.version && input.version >= 1 ? input.version : 1,
      standards: initialWorkshopStandards(),
      isExperimental: false,
      calibrationStatus: resolvedStatus,
    }
  );
}

export function listLocalFreeEntryProjects(): FreeEntryDraftRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const rawIdx = window.localStorage.getItem(FREE_INDEX_STORAGE_KEY);
    if (!rawIdx) return [];
    const ids = JSON.parse(rawIdx) as string[];
    if (!Array.isArray(ids)) return [];
    const out: FreeEntryDraftRecord[] = [];
    for (const id of ids) {
      const rawItem = window.localStorage.getItem(`${FREE_PROJECT_PREFIX}${id}`);
      if (!rawItem) continue;
      const parsed = JSON.parse(rawItem) as FreeEntryDraftRecord;
      if (parsed && parsed.id && parsed.draft) {
        out.push(parsed);
      }
    }
    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function saveLocalFreeEntryProject(record: FreeEntryDraftRecord): FreeEntryDraftRecord {
  if (typeof window === "undefined") return record;
  try {
    window.localStorage.setItem(`${FREE_PROJECT_PREFIX}${record.id}`, JSON.stringify(record));
    const rawIdx = window.localStorage.getItem(FREE_INDEX_STORAGE_KEY);
    const ids = rawIdx ? ((JSON.parse(rawIdx) as string[]) ?? []) : [];
    const nextIds = Array.from(new Set([record.id, ...ids])).slice(0, 50);
    window.localStorage.setItem(FREE_INDEX_STORAGE_KEY, JSON.stringify(nextIds));
  } catch {
    // Ignore storage quota errors
  }
  return record;
}

export function loadLocalFreeEntryProject(projectId: string): FreeEntryDraftRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${FREE_PROJECT_PREFIX}${projectId}`);
    if (!raw) return null;
    return JSON.parse(raw) as FreeEntryDraftRecord;
  } catch {
    return null;
  }
}

export async function listRemoteFreeEntryDrafts(): Promise<FreeEntryDraftRecord[]> {
  try {
    const raw = await apiFetch<Array<Record<string, unknown>> | { items?: Array<Record<string, unknown>> }>(
      "/wood-industry/order-drafts?isFreeEntry=true",
    );
    const rows = Array.isArray(raw) ? raw : Array.isArray(raw?.items) ? raw.items : [];
    const out: FreeEntryDraftRecord[] = [];
    for (const r of rows) {
      const payload = (r.payload ?? {}) as Record<string, unknown>;
      const draftObj = (payload.studioDraft ??
        payload.doorFacadeStudioDraft ??
        payload.draft) as StudioDraft | undefined;
      if (!draftObj || !Array.isArray(draftObj.rows)) continue;
      out.push({
        id: String(r.id ?? draftObj.orderId),
        title: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه آزاد"),
        projectTitle: String(r.projectTitle ?? r.title ?? draftObj.projectTitle ?? "پروژه آزاد"),
        isFreeEntry: true,
        revision: Number(r.revision ?? 1),
        updatedAt: String(r.updatedAt ?? new Date().toISOString()),
        customerId: typeof r.customerId === "string" ? r.customerId : null,
        convertedOrderId: typeof r.convertedOrderId === "string" ? r.convertedOrderId : null,
        draft: draftObj,
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function saveFreeEntryDraftRemote(params: {
  draftId?: string | null;
  projectId: string;
  title: string;
  draft: StudioDraft;
  expectedRevision?: number;
  customerId?: string | null;
}): Promise<{ id: string; revision: number; updatedAt: string }> {
  const payload = {
    studioDraft: params.draft,
    doorFacadeStudioDraft: params.draft,
    isFreeEntry: true,
    projectId: params.projectId,
  };
  const body = {
    title: params.title,
    projectTitle: params.title,
    partsCount: params.draft.rows.length,
    scopeKey: `free_entry:${params.projectId}`,
    isFreeEntry: true,
    ...(params.customerId ? { customerId: params.customerId } : {}),
    ...(params.expectedRevision !== undefined ? { expectedRevision: params.expectedRevision } : {}),
    payload,
  };

  if (params.draftId) {
    const res = await apiFetch<{ id: string; revision?: number; updatedAt?: string }>(
      `/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}`,
      { method: "PATCH", body },
    );
    return {
      id: res.id,
      revision: typeof res.revision === "number" ? res.revision : (params.expectedRevision ?? 1) + 1,
      updatedAt: res.updatedAt ?? new Date().toISOString(),
    };
  }
  const res = await apiFetch<{ id: string; revision?: number; updatedAt?: string }>(
    "/wood-industry/order-drafts",
    { method: "POST", body },
  );
  return {
    id: res.id,
    revision: typeof res.revision === "number" ? res.revision : 1,
    updatedAt: res.updatedAt ?? new Date().toISOString(),
  };
}

export function isRevisionConflictError(err: unknown): boolean {
  if (err instanceof ApiException) {
    return err.status === 409;
  }
  if (typeof err === "object" && err !== null && "status" in err) {
    return (err as { status?: number }).status === 409;
  }
  return false;
}

export async function assignCustomerToFreeDraft(params: {
  draftId: string;
  customerId?: string;
  newCustomer?: { fullName: string; phone: string };
}): Promise<{ draftId: string; revision?: number; customer: FreeEntryCustomerSummary }> {
  const res = await apiFetch<{
    draftId?: string;
    id?: string;
    revision?: number;
    draft?: { revision?: number };
    customer?: FreeEntryCustomerSummary | null;
    customerId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
  }>(`/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}/assign-customer`, {
    method: "POST",
    body: {
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.newCustomer ? { newCustomer: params.newCustomer } : {}),
    },
  });
  const nextRevision =
    typeof res.revision === "number"
      ? res.revision
      : typeof res.draft?.revision === "number"
        ? res.draft.revision
        : undefined;
  return {
    draftId: res.draftId ?? res.id ?? params.draftId,
    ...(typeof nextRevision === "number" ? { revision: nextRevision } : {}),
    customer: res.customer ?? {
      id: String(res.customerId ?? params.customerId ?? ""),
      fullName: String(res.customerName ?? params.newCustomer?.fullName ?? ""),
      phone: String(res.customerPhone ?? params.newCustomer?.phone ?? ""),
    },
  };
}

export async function convertFreeDraftToOrder(params: {
  draftId: string;
  idempotencyKey: string;
  customerId?: string;
  projectTitle?: string;
}): Promise<{ orderId: string; orderCode?: string; revision?: number }> {
  const res = await apiFetch<{
    orderId?: string;
    orderCode?: string;
    revision?: number;
    order?: { id?: string; orderNumber?: string; code?: string; revision?: number };
    draft?: { revision?: number };
  }>(`/wood-industry/order-drafts/${encodeURIComponent(params.draftId)}/convert-to-order`, {
    method: "POST",
    body: {
      idempotencyKey: params.idempotencyKey,
      ...(params.customerId ? { customerId: params.customerId } : {}),
      ...(params.projectTitle ? { projectTitle: params.projectTitle } : {}),
    },
  });
  return {
    orderId: res.orderId ?? res.order?.id ?? "",
    orderCode: res.orderCode ?? res.order?.orderNumber ?? res.order?.code,
    revision: res.revision ?? res.draft?.revision ?? res.order?.revision,
  };
}

