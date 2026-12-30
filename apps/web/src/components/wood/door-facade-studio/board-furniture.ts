import {
  buildParametricFurnitureAssembly, parametricFurnitureConfigSchema, resolveMaterialReference, validateMaterialThickness,
  type ParametricAssemblySpec, type StudioDraft, type StudioRow,
} from '@warehouse-os/wood-engine';
import { createRowId } from './shorthand-parser';
import { panelBox } from './panel-layout';

export type BodyKind = 'COFFEE_BAR' | 'ISLAND';

export function boardBody(row: StudioRow) {
  if (row.kind !== 'PARAMETRIC_ASSEMBLY' || row.hiddenInScene || row.hiddenPartKeys?.length) return false;
  const config = parametricFurnitureConfigSchema.safeParse(row.spec.furnitureConfig);
  return config.success && (config.data.subKind === 'COFFEE_BAR' || config.data.subKind === 'ISLAND');
}

export function boardCompatible(row: StudioRow) {
  return !!panelBox(row) || boardBody(row);
}

export function bodyDefaults(kind: BodyKind, thickness: number) {
  const island = kind === 'ISLAND';
  return {
    kind, length: 1800, depth: island ? 900 : 600, height: island ? 900 : 2100,
    thickness, plinth: 100, top: 36, overhang: 270, lower: 800, shelf: 1450, doors: 2,
  };
}

export function createBoardBody(form: ReturnType<typeof bodyDefaults>, draft: StudioDraft): StudioRow {
  const { kind, length, height, depth, thickness, plinth, overhang, top, lower, shelf, doors } = form;
  const island = kind === 'ISLAND';
  const bodyHeight = height - plinth - (island ? top : 0);
  const bodyDepth = depth - (island ? overhang + 30 : 0);
  if (![length, height, depth, thickness, plinth, overhang, top, lower, shelf, doors].every(Number.isFinite) ||
      Math.min(length, height, depth, thickness, top) <= 0 || plinth < 0 || overhang < 0 ||
      !Number.isInteger(doors) || doors < 0 || doors > 4 ||
      length <= 2 * thickness + Math.max(1, doors) * 40 || bodyHeight <= 2 * thickness + 100 ||
      bodyDepth <= 3 * thickness + 40) throw Error('ابعاد بدنه، صفحه و پاخور را بررسی کنید.');
  if (!island && (lower < 100 || lower + plinth >= shelf || shelf + 2 * thickness >= height || lower + plinth + thickness >= shelf))
    throw Error('طبقه باید بالای یونیت پایین و زیر سقف قرار بگیرد.');
  const name = island ? 'جزیره' : 'کافی‌بار';
  const defaults = draft.projectDefaults;
  function stock(mm: number) {
    const candidate = mm === defaults.thicknessMm ? defaults.materialId
      : mm === 16 ? 'raw_mdf_16' : mm === 18 ? 'mdf_raw_18' : mm === 32 ? 'mdf_32_standard' : 'mdf_18_standard';
    const profile = resolveMaterialReference(candidate).profile;
    if (!profile || validateMaterialThickness(profile, mm)) {
      throw Error('جنس ورق برای این ضخامت مشخص نیست. ضخامت ۱۶، ۱۸، ۲۵، ۳۲ یا ۳۶ را انتخاب کنید.');
    }
    return { materialId: profile.id, materialType: profile.nominalThicknessMm === mm
      ? profile.nameFa : `ام‌دی‌اف ${mm} میلی‌متر` };
  }
  const built = buildParametricFurnitureAssembly({
    subKind: kind, partName: name, totalLengthMm: length, totalDepthMm: depth, totalHeightMm: height,
    plinthHeightMm: plinth, lowerHeightMm: island ? bodyHeight : lower,
    boardThicknessMm: thickness, ...stock(thickness),
    leftWall: { thicknessMm: thickness }, rightWall: { thicknessMm: thickness },
    topStyle: { thicknessMm: thickness }, back: { mode: 'INSET', thicknessMm: thickness },
    zones: [{ id: 'base', front: doors ? 'DOOR' : 'OPEN', leafCount: doors || 1 }],
    shelves: island ? [] : [
      { id: 'work', elevationFromFloorMm: plinth + lower, thicknessMm: thickness },
      { id: 'display', elevationFromFloorMm: shelf, thicknessMm: thickness },
    ],
    countertop: island ? {
      enabled: true, ...stock(top), thicknessMm: top, overhangFrontMm: 30, overhangBackMm: overhang,
    } : undefined,
  }, undefined, draft.workshopStandards?.cabinetCalc);
  const problem = built.solved.issues.find(issue => issue.severity === 'BLOCKED');
  if (problem) throw Error(problem.message);
  return {
    studioRowId: createRowId('board-body'), kind: 'PARAMETRIC_ASSEMBLY', quantity: 1,
    label: name, spec: { ...built.spec },
  };
}

export function assemblyOf(row: StudioRow) {
  return row.spec as unknown as ParametricAssemblySpec;
}
