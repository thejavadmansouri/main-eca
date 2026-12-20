import {
  buildParametricFurnitureAssembly,
  type CompositeProjectSubItem,
  type FaceFeatureOpInput,
  initialWorkshopStandards,
  type ParametricAssemblySpec,
  type ParametricFurnitureConfigInput,
  type PositiveVolumeOpInput,
  type RectFilletedSpec,
  resolveCabinetCalcSettings,
  resolveCurveGeometryFromMode,
  type StaveSurfaceSpec,
  type StudioCompositeProjectSpecInput,
  type StudioDraft,
  studioDraftSchema,
  type StudioFlatPanelSpec,
  type StudioRow,
  studioRowSchema,
  type SurfaceElementInput,
} from '@warehouse-os/wood-engine';
import {
  buildDoorRows,
  buildFaceCanvasForDesign,
  composeFinishString,
  resolveMaterial,
  type StudioCatalogContext,
} from './door-draft-builder.js';
import type {
  CreateCompositeProjectInput,
  CreateParametricFurnitureInput,
  EditSurfaceVolumesInput,
  UpdateParametricFurnitureInput,
} from './tool-schemas.js';

function makeRandId(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

const MATERIAL_ALLOWED_THICKNESSES: Readonly<Record<string, readonly number[]>> = {
  mdf_raw_18: [18],
  'MAT-MDF-18-RAW': [18],
  'MAT-MDF-18-HG': [18],
  raw_mdf_16: [16],
  'MAT-MDF-16-RAW': [16],
  'MAT-MDF-16-AG': [16],
  mdf_18_standard: [18, 25, 32, 36],
  hdf_8mm: [8],
  mdf_bendable: [3, 5, 8, 16],
};

/**
 * Prevents INCOMPATIBLE_MATERIAL_THICKNESS BLOCKED errors when the LLM picks or omits
 * materialId on a 16mm back, 8mm back, 25mm shelf, or 32/36mm countertop/waterfall.
 */
function resolveSubPartMaterial(
  explicitMaterialId: string | undefined,
  parentMaterialId: string,
  thicknessMm: number,
): string | undefined {
  if (explicitMaterialId?.trim()) return explicitMaterialId.trim();
  const allowed = MATERIAL_ALLOWED_THICKNESSES[parentMaterialId];
  if (!allowed) return undefined;
  if (allowed.some((t) => Math.abs(t - thicknessMm) < 0.1)) {
    return undefined;
  }
  if (Math.abs(thicknessMm - 16) < 0.1) {
    return 'raw_mdf_16';
  }
  if (Math.abs(thicknessMm - 8) < 0.1) {
    return 'hdf_8mm';
  }
  if (thicknessMm <= 6) {
    return 'mdf_bendable';
  }
  return 'mdf_18_standard';
}

function applyZoneDoorDesigns(
  spec: ParametricAssemblySpec,
  zones: readonly { id?: string; designCode?: string }[] | undefined,
  catalog?: StudioCatalogContext,
): void {
  if (!zones?.length) return;
  for (let i = 0; i < zones.length; i++) {
    const z = zones[i]!;
    if (!z.designCode?.trim()) continue;
    const zid = z.id?.trim() || `zone-${i + 1}`;
    const prefix = `part-zone-${zid}-door-`;
    for (const part of spec.parts) {
      if (!part.partId.startsWith(prefix)) continue;
      const resolved = buildFaceCanvasForDesign(z.designCode, catalog, {
        widthMm: part.dimsMm.widthMm,
        heightMm: part.dimsMm.heightMm,
        thicknessMm: part.dimsMm.thicknessMm,
        hasHingeCup: true,
      });
      if (resolved.canvas) {
        part.faces = {
          ...(part.faces ?? {}),
          FRONT: {
            faceId: `${part.partId}-front`,
            canvas: resolved.canvas,
            ...(resolved.extraSpec?.surface
              ? { surface: resolved.extraSpec.surface as Record<string, unknown> }
              : {}),
          },
        };
      }
      part.metadata = {
        ...(part.metadata ?? {}),
        doorDesignCode: resolved.resolvedCode,
        doorDesignNameFa: resolved.designNameFa,
      };
    }
  }
}

function buildConfigFromCreateInput(
  input: CreateParametricFurnitureInput,
  catalog?: StudioCatalogContext,
): {
  config: ParametricFurnitureConfigInput;
  materialId: string;
  materialType: string;
  finish?: string;
} {
  const activeCalc = catalog?.workshopStandards?.cabinetCalc
    ? resolveCabinetCalcSettings(catalog.workshopStandards)
    : null;
  const effThicknessMm = input.thicknessMm ?? activeCalc?.units.boardThicknessMm ?? 18;
  const mat = resolveMaterial(
    input.materialId,
    input.materialType,
    effThicknessMm,
    catalog,
  );
  const finish = composeFinishString(input.finish, input.colorRal);

  const zones = (input.zones ?? []).map((z, idx) => {
    const zMat = z.materialId
      ? resolveMaterial(z.materialId, undefined, effThicknessMm, catalog)
      : undefined;
    const zFinish = composeFinishString(z.finish, z.colorRal);
    return {
      id: z.id?.trim() || `zone-${idx + 1}`,
      ...(z.label ? { label: z.label } : {}),
      side: z.side ?? 'FRONT',
      ...(z.depthMm !== undefined ? { depthMm: z.depthMm } : {}),
      kind: z.kind,
      widthMode: z.widthMode,
      ...(z.widthMm !== undefined ? { widthMm: z.widthMm } : {}),
      weight: z.weight ?? 1,
      ...(z.startXMm !== undefined ? { startXMm: z.startXMm } : {}),
      ...(z.bottomElevationMm !== undefined
        ? { bottomElevationMm: z.bottomElevationMm }
        : {}),
      ...(z.heightMm !== undefined ? { heightMm: z.heightMm } : {}),
      front: z.front,
      leafCount: z.leafCount ?? 1,
      drawerCount: z.drawerCount ?? 0,
      ...(z.drawerHeightsMm?.length ? { drawerHeightsMm: z.drawerHeightsMm } : {}),
      ...(zMat ? { materialId: zMat.materialId, materialType: zMat.materialType } : {}),
      ...(zFinish ? { finish: zFinish } : {}),
    };
  });

  const shelves = (input.shelves ?? []).map((s, idx) => {
    const shelfThick = s.thicknessMm ?? 18;
    const shelfMat = resolveSubPartMaterial(s.materialId, mat.materialId, shelfThick);
    return {
      id: s.id?.trim() || `shelf-${idx + 1}`,
      kind: s.kind,
      elevationFromFloorMm: s.elevationFromFloorMm,
      thicknessMm: shelfThick,
      ...(s.depthMm !== undefined ? { depthMm: s.depthMm } : {}),
      frontSetbackMm: s.frontSetbackMm ?? 0,
      ...(s.zoneId ? { zoneId: s.zoneId } : {}),
      ...(s.startXMm !== undefined ? { startXMm: s.startXMm } : {}),
      ...(s.endXMm !== undefined ? { endXMm: s.endXMm } : {}),
      ...(s.lightLiner !== undefined ? { lightLiner: s.lightLiner } : {}),
      ...(shelfMat ? { materialId: shelfMat } : {}),
      ...(s.finish ? { finish: s.finish } : {}),
    };
  });

  const topStyle = input.topStyle
    ? (() => {
        const topThick = input.topStyle.thicknessMm ?? 18;
        const topMat = resolveSubPartMaterial(
          input.topStyle.materialId,
          mat.materialId,
          topThick,
        );
        return {
          kind: input.topStyle.kind,
          thicknessMm: topThick,
          fasciaHeightMm: input.topStyle.fasciaHeightMm ?? 300,
          ...(input.topStyle.chordMm !== undefined
            ? { chordMm: input.topStyle.chordMm }
            : {}),
          ...(input.topStyle.sagittaMm !== undefined
            ? { sagittaMm: input.topStyle.sagittaMm }
            : {}),
          ...(input.topStyle.archShape
            ? { archShape: input.topStyle.archShape }
            : {}),
          ...(input.topStyle.ribCount !== undefined
            ? { ribCount: input.topStyle.ribCount }
            : {}),
          ...(input.topStyle.ribThicknessMm !== undefined
            ? { ribThicknessMm: input.topStyle.ribThicknessMm }
            : {}),
          ...(topMat ? { materialId: topMat } : {}),
          ...(input.topStyle.finish ? { finish: input.topStyle.finish } : {}),
        };
      })()
    : undefined;

  const back = input.back
    ? (() => {
        const backThick = input.back.thicknessMm ?? 18;
        const backMat = resolveSubPartMaterial(
          input.back.materialId,
          mat.materialId,
          backThick,
        );
        return {
          mode: input.back.mode,
          thicknessMm: backThick,
          exteriorVisible: input.back.exteriorVisible ?? false,
          doubleSided: input.back.doubleSided ?? false,
          ...(backMat ? { materialId: backMat } : {}),
          ...(input.back.materialType
            ? { materialType: input.back.materialType }
            : {}),
          ...(input.back.finish ? { finish: input.back.finish } : {}),
        };
      })()
    : undefined;

  const normalizeWall = (w: CreateParametricFurnitureInput['leftWall']) => {
    if (!w) return undefined;
    const wThick = w.thicknessMm ?? effThicknessMm;
    const wMat = resolveSubPartMaterial(w.materialId, mat.materialId, wThick);
    return {
      ...w,
      ...(wMat ? { materialId: wMat } : {}),
    };
  };

  const normalizedCountertop = input.countertop
    ? (() => {
        const ctThick = input.countertop.thicknessMm ?? 36;
        const ctMat = resolveSubPartMaterial(undefined, mat.materialId, ctThick);
        const { cutouts: rawCutouts, barTier: rawBarTier, ...restCountertop } = input.countertop;
        const normalizedBarTier = rawBarTier
          ? (() => {
              const btMat = resolveSubPartMaterial(
                undefined,
                mat.materialId,
                rawBarTier.thicknessMm ?? 36,
              );
              return {
                ...rawBarTier,
                ...(btMat ? { materialId: btMat } : {}),
              };
            })()
          : undefined;
        return {
          ...restCountertop,
          ...(ctMat ? { materialId: ctMat } : {}),
          ...(normalizedBarTier ? { barTier: normalizedBarTier } : {}),
          ...(rawCutouts
            ? {
                cutouts: rawCutouts.map((co, idx) => ({
                  ...co,
                  id: co.id?.trim() || `cutout-${idx + 1}`,
                })),
              }
            : {}),
        };
      })()
    : undefined;

  const normalizedCustomParts = input.customParts
    ? input.customParts.map((cp, idx) => {
        const cpMat = resolveSubPartMaterial(
          undefined,
          mat.materialId,
          cp.thicknessMm ?? 18,
        );
        return {
          ...cp,
          id: cp.id?.trim() || `cp-${idx + 1}`,
          ...(cpMat ? { materialId: cpMat } : {}),
        };
      })
    : undefined;

  const leftWall = normalizeWall(input.leftWall);
  const rightWall = normalizeWall(input.rightWall);

  const config: ParametricFurnitureConfigInput = {
    subKind: input.subKind ?? 'COFFEE_BAR',
    partName:
      input.label?.trim() ||
      (input.subKind === 'ISLAND'
        ? 'جزیره آشپزخانه'
        : input.subKind === 'DECOR'
          ? 'دکور اختصاصی'
          : 'کافی‌بار اختصاصی'),
    totalLengthMm: input.totalLengthMm,
    totalDepthMm: input.totalDepthMm,
    totalHeightMm: input.totalHeightMm,
    plinthHeightMm: input.plinthHeightMm ?? activeCalc?.units.plinthHeightMm ?? 100,
    lowerHeightMm: input.lowerHeightMm ?? activeCalc?.units.baseHeightMm ?? 800,
    materialId: mat.materialId,
    materialType: mat.materialType,
    ...(finish ? { finish } : {}),
    ...(input.plinthFinish ? { plinthFinish: input.plinthFinish } : {}),
    ...(leftWall ? { leftWall } : {}),
    ...(rightWall ? { rightWall } : {}),
    ...(topStyle ? { topStyle } : {}),
    ...(back ? { back } : {}),
    lowerForm: input.lowerForm ?? 'DOOR_BASE',
    zones,
    shelves,
    dividers: (input.dividers ?? []).map((d, idx) => ({
      ...d,
      id: d.id?.trim() || `div-${idx + 1}`,
    })),
    stemwareRacks: (input.stemwareRacks ?? []).map((r, idx) => ({
      ...r,
      id: r.id?.trim() || `sw-${idx + 1}`,
      ...(r.mode === 'INDEPENDENT_PART'
        ? {
            heightMm: [16, 18, 25].includes(r.heightMm ?? 0)
              ? r.heightMm
              : (input.thicknessMm && [16, 18, 25].includes(input.thicknessMm)
                  ? input.thicknessMm
                  : 18),
          }
        : {}),
    })),
    linerLocations: input.linerLocations ?? [],
    ...(normalizedCountertop ? { countertop: normalizedCountertop } : {}),
    ...(normalizedCustomParts ? { customParts: normalizedCustomParts } : {}),
    ...(input.attachedTrims ? { attachedTrims: input.attachedTrims } : {}),
  };

  return { config, materialId: mat.materialId, materialType: mat.materialType, finish };
}

export function buildParametricFurnitureRow(
  input: CreateParametricFurnitureInput,
  catalog?: StudioCatalogContext,
  rowId = makeRandId('agent-asm'),
): StudioRow {
  const { config } = buildConfigFromCreateInput(input, catalog);
  const built = buildParametricFurnitureAssembly(
    config,
    undefined,
    catalog?.workshopStandards?.cabinetCalc ?? null,
  );
  applyZoneDoorDesigns(built.spec, input.zones, catalog);
  return studioRowSchema.parse({
    studioRowId: rowId,
    label: input.label?.trim() || config.partName || 'یونیت پارامتریک',
    quantity: 1,
    kind: 'PARAMETRIC_ASSEMBLY',
    spec: built.spec as unknown as Record<string, unknown>,
  });
}

export function buildParametricFurnitureDraft(
  input: CreateParametricFurnitureInput,
  catalog: StudioCatalogContext | undefined,
  orderId: string,
  existingDraft?: StudioDraft,
): StudioDraft {
  const standards = catalog?.workshopStandards ?? initialWorkshopStandards();
  const asmRow = buildParametricFurnitureRow(input, catalog);
  const { materialId, materialType } = buildConfigFromCreateInput(
    input,
    catalog,
  );

  const extraDoorRows =
    input.extraDoors && input.extraDoors.length > 0
      ? buildDoorRows(
          input.extraDoors,
          {
            materialId,
            materialType,
            thicknessMm: input.thicknessMm ?? 18,
            finish: input.finish,
            colorRal: input.colorRal,
          },
          catalog,
        )
      : [];

  if (existingDraft) {
    return studioDraftSchema.parse({
      ...existingDraft,
      projectTitle: input.projectTitle || existingDraft.projectTitle,
      rows: [...existingDraft.rows, asmRow, ...extraDoorRows],
    });
  }

  const activeCalc = catalog?.workshopStandards?.cabinetCalc
    ? resolveCabinetCalcSettings(catalog.workshopStandards)
    : null;
  const eb = activeCalc?.edgeAndCutting.doorEdgeBandMm ?? 2;

  return studioDraftSchema.parse({
    draftVersion: 2,
    orderId,
    projectTitle: input.projectTitle,
    workshopStandards: standards,
    projectDefaults: {
      materialId,
      materialType,
      thicknessMm: input.thicknessMm ?? activeCalc?.units.boardThicknessMm ?? 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 0 },
      edgeBandsMm: { state: 'VALUE', value: { L1: eb, L2: eb, W1: eb, W2: eb } },
    },
    rows: [asmRow, ...extraDoorRows],
  });
}

export function applyParametricFurniturePatch(
  draft: StudioDraft,
  patch: UpdateParametricFurnitureInput,
  catalog?: StudioCatalogContext,
): { nextDraft: StudioDraft; changeSummaryFa: string[] } {
  const changes: string[] = [];
  const targetIdx = patch.rowId
    ? draft.rows.findIndex((r) => r.studioRowId === patch.rowId)
    : draft.rows.findIndex((r) => r.kind === 'PARAMETRIC_ASSEMBLY');

  if (targetIdx < 0 || draft.rows[targetIdx]?.kind !== 'PARAMETRIC_ASSEMBLY') {
    throw new Error('ردیف یونیت پارامتریک مورد نظر در پیش‌نویس یافت نشد.');
  }

  const targetRow = draft.rows[targetIdx]!;
  const prevSpec = targetRow.spec as unknown as ParametricAssemblySpec;
  const prevCfg = (prevSpec.furnitureConfig ?? {}) as Record<string, unknown>;

  const baseMatId =
    (typeof prevCfg.materialId === 'string' && prevCfg.materialId) ||
    draft.projectDefaults.materialId ||
    'mdf_raw_18';
  const nextFinish = composeFinishString(patch.finish, patch.colorRal);
  const mergedCfg: Record<string, unknown> = {
    ...prevCfg,
    ...(patch.totalLengthMm !== undefined ? { totalLengthMm: patch.totalLengthMm } : {}),
    ...(patch.totalDepthMm !== undefined ? { totalDepthMm: patch.totalDepthMm } : {}),
    ...(patch.totalHeightMm !== undefined ? { totalHeightMm: patch.totalHeightMm } : {}),
    ...(patch.plinthHeightMm !== undefined ? { plinthHeightMm: patch.plinthHeightMm } : {}),
    ...(patch.lowerHeightMm !== undefined ? { lowerHeightMm: patch.lowerHeightMm } : {}),
    ...(nextFinish ? { finish: nextFinish } : {}),
    ...(patch.plinthFinish ? { plinthFinish: patch.plinthFinish } : {}),
    ...(patch.leftWall
      ? {
          leftWall: {
            ...patch.leftWall,
            ...(resolveSubPartMaterial(
              patch.leftWall.materialId,
              baseMatId,
              patch.leftWall.thicknessMm ?? 18,
            )
              ? {
                  materialId: resolveSubPartMaterial(
                    patch.leftWall.materialId,
                    baseMatId,
                    patch.leftWall.thicknessMm ?? 18,
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(patch.rightWall
      ? {
          rightWall: {
            ...patch.rightWall,
            ...(resolveSubPartMaterial(
              patch.rightWall.materialId,
              baseMatId,
              patch.rightWall.thicknessMm ?? 18,
            )
              ? {
                  materialId: resolveSubPartMaterial(
                    patch.rightWall.materialId,
                    baseMatId,
                    patch.rightWall.thicknessMm ?? 18,
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(patch.topStyle
      ? {
          topStyle: {
            ...((prevCfg.topStyle as Record<string, unknown> | undefined) ?? {}),
            ...patch.topStyle,
          },
        }
      : {}),
    ...(patch.back
      ? {
          back: {
            ...((prevCfg.back as Record<string, unknown> | undefined) ?? {}),
            ...patch.back,
            ...(resolveSubPartMaterial(
              patch.back.materialId,
              baseMatId,
              patch.back.thicknessMm ?? 18,
            )
              ? {
                  materialId: resolveSubPartMaterial(
                    patch.back.materialId,
                    baseMatId,
                    patch.back.thicknessMm ?? 18,
                  ),
                }
              : {}),
          },
        }
      : {}),
    ...(patch.lowerForm ? { lowerForm: patch.lowerForm } : {}),
    ...(patch.zones
      ? {
          zones: patch.zones.map((z, idx) => ({
            ...z,
            id: z.id?.trim() || `zone-${idx + 1}`,
            side: z.side ?? 'FRONT',
            ...(z.finish || z.colorRal
              ? { finish: composeFinishString(z.finish, z.colorRal) }
              : {}),
            ...(z.materialId
              ? {
                  materialId: resolveMaterial(
                    z.materialId,
                    undefined,
                    draft.projectDefaults.thicknessMm ?? 18,
                    catalog,
                  ).materialId,
                }
              : {}),
          })),
        }
      : {}),
    ...(patch.shelves
      ? {
          shelves: patch.shelves.map((s, idx) => {
            const sMat = resolveSubPartMaterial(
              s.materialId,
              baseMatId,
              s.thicknessMm ?? 18,
            );
            return {
              ...s,
              id: s.id?.trim() || `shelf-${idx + 1}`,
              ...(sMat ? { materialId: sMat } : {}),
            };
          }),
        }
      : {}),
    ...(patch.dividers
      ? {
          dividers: patch.dividers.map((d, idx) => ({
            ...d,
            id: d.id?.trim() || `div-${idx + 1}`,
          })),
        }
      : {}),
    ...(patch.stemwareRacks
      ? {
          stemwareRacks: patch.stemwareRacks.map((r, idx) => ({
            ...r,
            id: r.id?.trim() || `sw-${idx + 1}`,
            ...(r.mode === 'INDEPENDENT_PART'
              ? {
                  heightMm: [16, 18, 25].includes(r.heightMm ?? 0)
                    ? r.heightMm
                    : 18,
                }
              : {}),
          })),
        }
      : {}),
    ...(patch.linerLocations ? { linerLocations: patch.linerLocations } : {}),
    ...(patch.countertop
      ? {
          countertop: {
            ...((prevCfg.countertop as Record<string, unknown> | undefined) ?? {}),
            ...patch.countertop,
            ...(resolveSubPartMaterial(
              undefined,
              baseMatId,
              patch.countertop.thicknessMm ?? 36,
            )
              ? {
                  materialId: resolveSubPartMaterial(
                    undefined,
                    baseMatId,
                    patch.countertop.thicknessMm ?? 36,
                  ),
                }
              : {}),
            ...(patch.countertop.barTier
              ? {
                  barTier: {
                    ...patch.countertop.barTier,
                    ...(resolveSubPartMaterial(
                      undefined,
                      baseMatId,
                      patch.countertop.barTier.thicknessMm ?? 36,
                    )
                      ? {
                          materialId: resolveSubPartMaterial(
                            undefined,
                            baseMatId,
                            patch.countertop.barTier.thicknessMm ?? 36,
                          ),
                        }
                      : {}),
                  },
                }
              : {}),
            ...(patch.countertop.cutouts
              ? {
                  cutouts: patch.countertop.cutouts.map((co, idx) => ({
                    ...co,
                    id: co.id?.trim() || `cutout-${idx + 1}`,
                  })),
                }
              : {}),
          },
        }
      : {}),
    ...(patch.customParts
      ? {
          customParts: patch.customParts.map((cp, idx) => {
            const cpMat = resolveSubPartMaterial(
              undefined,
              baseMatId,
              cp.thicknessMm ?? 18,
            );
            return {
              ...cp,
              id: cp.id?.trim() || `cp-${idx + 1}`,
              ...(cpMat ? { materialId: cpMat } : {}),
            };
          }),
        }
      : {}),
    ...(patch.attachedTrims
      ? {
          attachedTrims: {
            ...((prevCfg.attachedTrims as Record<string, unknown> | undefined) ?? {}),
            ...patch.attachedTrims,
          },
        }
      : {}),
  };

  const rebuilt = buildParametricFurnitureAssembly(
    mergedCfg as ParametricFurnitureConfigInput,
    prevSpec,
    catalog?.workshopStandards?.cabinetCalc ?? null,
  );
  const nextSpec = rebuilt.spec;
  applyZoneDoorDesigns(
    nextSpec,
    (patch.zones ?? (mergedCfg.zones as { id?: string; designCode?: string }[] | undefined)),
    catalog,
  );

  if (patch.partOverrides?.length) {
    for (const ov of patch.partOverrides) {
      const part = nextSpec.parts.find(
        (p) => p.partKey === ov.partKey || p.partId === ov.partKey,
      );
      if (part) {
        const f = composeFinishString(ov.finish, ov.colorRal);
        if (f) {
          part.finish = f;
          part.overrides = {
            ...(part.overrides ?? {}),
            finish: { value: f, provenance: 'override', isOverridden: true },
          };
        }
        if (ov.materialId) {
          const mat = resolveMaterial(
            ov.materialId,
            undefined,
            part.dimsMm.thicknessMm,
            catalog,
          );
          part.materialId = mat.materialId;
          part.materialType = mat.materialType;
          part.overrides = {
            ...(part.overrides ?? {}),
            materialId: {
              value: mat.materialId,
              provenance: 'override',
              isOverridden: true,
            },
          };
        }
        if (ov.label) {
          part.label = ov.label;
          part.overrides = {
            ...(part.overrides ?? {}),
            label: { value: ov.label, provenance: 'override', isOverridden: true },
          };
        }
        changes.push(`رنگ/مشخصات قطعه «${part.label}» به‌روزرسانی شد`);
      }
    }
  }

  changes.unshift(`یونیت «${patch.label ?? targetRow.label ?? 'پارامتریک'}» بازسازی و به‌روزرسانی شد`);

  const nextRows = draft.rows.map((r, i) =>
    i === targetIdx
      ? {
          ...r,
          ...(patch.label ? { label: patch.label } : {}),
          spec: nextSpec as unknown as Record<string, unknown>,
        }
      : r,
  );

  const nextDraft = studioDraftSchema.parse({
    ...draft,
    ...(patch.projectTitle ? { projectTitle: patch.projectTitle } : {}),
    rows: nextRows,
  });

  return { nextDraft, changeSummaryFa: changes };
}

interface PanelDims {
  widthMm: number;
  heightMm: number;
}

function normalizePositiveVolume(
  v: NonNullable<EditSurfaceVolumesInput['positiveVolumes']>[number],
  panelDims: PanelDims,
): PositiveVolumeOpInput {
  const id = v.id || makeRandId('pv');
  if (v.kind === 'RAISED_PAD') {
    const centered = v.centered ?? (v.xMm === undefined && v.yMm === undefined);
    const xMm = v.xMm ?? (centered ? Math.round(panelDims.widthMm / 2) : 60);
    const yMm = v.yMm ?? (centered ? Math.round(panelDims.heightMm / 2) : 60);
    return {
      id,
      kind: 'RAISED_PAD',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm,
      yMm,
      centered,
      widthMm: v.widthMm ?? 250,
      heightMm: v.heightMm ?? 300,
      thicknessMm: v.thicknessMm ?? 16,
      cornerRadiusMm: v.cornerRadiusMm ?? 0,
      face: 'FRONT',
      mountMethod: v.mountMethod ?? 'GLUE_PRESS',
      ...(v.materialId ? { materialId: v.materialId } : {}),
      ...(v.label ? { label: v.label } : {}),
    };
  }
  if (v.kind === 'APPLIED_MOLDING') {
    return {
      id,
      kind: 'APPLIED_MOLDING',
      margins: v.margins ?? { top: 60, bottom: 60, left: 60, right: 60 },
      moldingWidthMm: v.moldingWidthMm ?? 35,
      thicknessMm: v.thicknessMm ?? 12,
      miterCorners: v.miterCorners ?? true,
      face: 'FRONT',
      ...(v.materialId ? { materialId: v.materialId } : {}),
      ...(v.label ? { label: v.label } : {}),
    };
  }
  return {
    id,
    kind: 'POSITIVE_SLATS',
    orientation: v.orientation ?? 'VERTICAL',
    margins: v.margins ?? { top: 0, bottom: 0, left: 0, right: 0 },
    slatWidthMm: v.slatWidthMm ?? 24,
    thicknessMm: v.thicknessMm ?? 16,
    gapMm: v.gapMm ?? 16,
    ...(v.count !== undefined ? { count: v.count } : {}),
    face: 'FRONT',
    ...(v.materialId ? { materialId: v.materialId } : {}),
    ...(v.label ? { label: v.label } : {}),
  };
}

function normalizeNegativeFeature(
  f: NonNullable<EditSurfaceVolumesInput['negativeFeatures']>[number],
  panelDims: PanelDims,
): FaceFeatureOpInput {
  const id = f.id || makeRandId('nf');
  if (f.kind === 'CIRCULAR_HOLE') {
    return {
      id,
      kind: 'CIRCULAR_HOLE',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: f.xMm ?? 100,
      yMm: f.yMm ?? 100,
      diameterMm: f.diameterMm ?? 60,
      face: 'FRONT',
      through: f.through ?? true,
      ...(f.depthMm !== undefined ? { depthMm: f.depthMm } : {}),
      ...(f.purpose === 'CABLE' || f.purpose === 'PIPE' || f.purpose === 'SPOT_LIGHT' || f.purpose === 'GENERAL'
        ? { purpose: f.purpose }
        : { purpose: 'SPOT_LIGHT' }),
      ...(f.label ? { label: f.label } : {}),
    };
  }
  if (f.kind === 'CORNER_NOTCH_L') {
    return {
      id,
      kind: 'CORNER_NOTCH_L',
      corner: f.corner ?? 'TR',
      notchWidthMm: f.notchWidthMm ?? 80,
      notchHeightMm: f.notchHeightMm ?? 80,
      cornerRadiusMm: f.cornerRadiusMm ?? 0,
      ...(f.label ? { label: f.label } : {}),
    };
  }
  if (f.kind === 'CORNER_CHAMFER') {
    return {
      id,
      kind: 'CORNER_CHAMFER',
      corner: f.corner ?? 'TR',
      dxMm: f.dxMm ?? 60,
      dyMm: f.dyMm ?? 60,
      ...(f.label ? { label: f.label } : {}),
    };
  }
  if (f.kind === 'CORNER_FILLET') {
    return {
      id,
      kind: 'CORNER_FILLET',
      corner: f.corner ?? 'TR',
      radiusMm: f.radiusMm ?? 60,
      ...(f.label ? { label: f.label } : {}),
    };
  }
  const centered = f.centered ?? (f.xMm === undefined && f.yMm === undefined);
  const xMm = f.xMm ?? (centered ? Math.round(panelDims.widthMm / 2) : 80);
  const yMm = f.yMm ?? (centered ? Math.round(panelDims.heightMm / 2) : 80);
  return {
    id,
    kind: f.kind,
    refEdgeX: 'LEFT',
    refEdgeY: 'BOTTOM',
    xMm,
    yMm,
    centered,
    widthMm: f.widthMm ?? 300,
    heightMm: f.heightMm ?? 200,
    cornerRadiusMm: f.cornerRadiusMm ?? 0,
    face: 'FRONT',
    through: f.through ?? true,
    ...(f.depthMm !== undefined ? { depthMm: f.depthMm } : {}),
    ...(f.purpose === 'OUTLET' || f.purpose === 'VENT' || f.purpose === 'CABLE' || f.purpose === 'WINDOW' || f.purpose === 'GENERAL'
      ? { purpose: f.purpose }
      : {}),
    ...(f.kind === 'WINDOW_OPENING' || f.withGlass
      ? { glassInfill: { enabled: true, clearanceMm: 2, thicknessMm: 4 } }
      : {}),
    ...(f.label ? { label: f.label } : {}),
  };
}

function normalizeSurfaceElement(
  el: NonNullable<EditSurfaceVolumesInput['surfaceElements']>[number],
): SurfaceElementInput {
  const id = el.id || makeRandId('se');
  const orientation =
    el.orientation ??
    (el.refEdge === 'LEFT' || el.refEdge === 'RIGHT' ? 'VERTICAL' : 'HORIZONTAL');
  const refEdge =
    el.refEdge ?? (orientation === 'VERTICAL' ? 'LEFT' : 'BOTTOM');

  if (el.kind === 'STEEL_STRIP') {
    return {
      id,
      kind: 'STEEL_STRIP',
      variant:
        el.variant === 'silver' || el.variant === 'black' ? el.variant : 'gold',
      mountMode: 'recessed',
      orientation,
      refEdge,
      offsetMm: el.offsetMm ?? 25,
      widthMm: el.widthMm ?? 10,
      depthMm: el.depthMm ?? 4,
      spanMode: el.spanMode ?? 'FULL',
      startMarginMm: 0,
      endMarginMm: 0,
    };
  }
  return {
    id,
    kind: 'LIGHT_LINER',
    variant: el.variant === 'surface' ? 'surface' : 'recessed',
    orientation,
    refEdge,
    offsetMm: el.offsetMm ?? 15,
    widthMm: el.widthMm ?? 14,
    depthMm: el.depthMm ?? 6,
    spanMode: el.spanMode ?? 'FULL',
    startMarginMm: 0,
    endMarginMm: 0,
  };
}

function mergeSurfaceSpec(
  existing: StaveSurfaceSpec | undefined,
  input: EditSurfaceVolumesInput,
  panelDims: PanelDims,
): { surface: StaveSurfaceSpec; summaryFa: string } {
  if (input.action === 'CLEAR_ALL') {
    return {
      surface: {
        ...(existing ?? {}),
        positiveVolumes: [],
        faceFeatures: [],
        surfaceElements: [],
      },
      summaryFa: 'تمام حجم‌های مثبت/منفی و لاینرهای وجه پاک شدند',
    };
  }

  if (input.action === 'REMOVE') {
    const removeSet = new Set(input.removeIds ?? []);
    return {
      surface: {
        ...(existing ?? {}),
        positiveVolumes: (existing?.positiveVolumes ?? []).filter(
          (p) => !removeSet.has(p.id),
        ),
        faceFeatures: (existing?.faceFeatures ?? []).filter(
          (f) => !removeSet.has(f.id),
        ),
        surfaceElements: (existing?.surfaceElements ?? []).filter(
          (s) => !removeSet.has(s.id),
        ),
      },
      summaryFa: `${removeSet.size} مورد از حجم‌ها/ویژگی‌های سطح حذف شد`,
    };
  }

  const nextPos = [...(existing?.positiveVolumes ?? [])];
  for (const rawPv of input.positiveVolumes ?? []) {
    const built = normalizePositiveVolume(rawPv, panelDims) as unknown as NonNullable<
      StaveSurfaceSpec['positiveVolumes']
    >[number];
    const idx = nextPos.findIndex((p) => p.id === built.id);
    if (idx >= 0) nextPos[idx] = built;
    else nextPos.push(built);
  }

  const nextNeg = [...(existing?.faceFeatures ?? [])];
  for (const rawNf of input.negativeFeatures ?? []) {
    const built = normalizeNegativeFeature(rawNf, panelDims) as unknown as NonNullable<
      StaveSurfaceSpec['faceFeatures']
    >[number];
    const idx = nextNeg.findIndex((f) => f.id === built.id);
    if (idx >= 0) nextNeg[idx] = built;
    else nextNeg.push(built);
  }

  const nextEl = [...(existing?.surfaceElements ?? [])];
  for (const rawEl of input.surfaceElements ?? []) {
    const built = normalizeSurfaceElement(rawEl) as unknown as NonNullable<
      StaveSurfaceSpec['surfaceElements']
    >[number];
    const idx = nextEl.findIndex((s) => s.id === built.id);
    if (idx >= 0) nextEl[idx] = built;
    else nextEl.push(built);
  }

  return {
    surface: {
      ...(existing ?? {}),
      ...(nextPos.length > 0 ? { positiveVolumes: nextPos } : {}),
      ...(nextNeg.length > 0 ? { faceFeatures: nextNeg } : {}),
      ...(nextEl.length > 0 ? { surfaceElements: nextEl } : {}),
    },
    summaryFa: `حجم مثبت (${input.positiveVolumes?.length ?? 0})، حجم منفی (${input.negativeFeatures?.length ?? 0}) و المان سطح (${input.surfaceElements?.length ?? 0}) اعمال شد`,
  };
}

export function applySurfaceVolumesPatch(
  draft: StudioDraft,
  input: EditSurfaceVolumesInput,
): { nextDraft: StudioDraft; changeSummaryFa: string[]; targetLabel: string } {
  const rowIdx = input.rowId
    ? draft.rows.findIndex((r) => r.studioRowId === input.rowId)
    : 0;

  if (rowIdx < 0 || !draft.rows[rowIdx]) {
    throw new Error('ردیف مورد نظر برای ویرایش حجم یافت نشد.');
  }

  const row = draft.rows[rowIdx]!;

  if (row.kind === 'FLAT_PANEL') {
    const sp = { ...(row.spec as unknown as StudioFlatPanelSpec) };
    const merged = mergeSurfaceSpec(sp.surface, input, {
      widthMm: sp.widthMm ?? 600,
      heightMm: sp.heightMm ?? 800,
    });
    sp.surface = merged.surface;
    if ((merged.surface.faceFeatures?.length ?? 0) > 0) {
      sp.requiresCnc = true;
    }
    const nextRows = draft.rows.map((r, i) =>
      i === rowIdx ? { ...r, spec: sp as unknown as Record<string, unknown> } : r,
    );
    return {
      nextDraft: studioDraftSchema.parse({ ...draft, rows: nextRows }),
      changeSummaryFa: [`${row.label ?? row.studioRowId}: ${merged.summaryFa}`],
      targetLabel: row.label ?? row.studioRowId,
    };
  }

  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asmSpec = structuredClone(
      row.spec as unknown as ParametricAssemblySpec,
    );
    const targetPart = input.partKey
      ? asmSpec.parts.find(
          (p) => p.partKey === input.partKey || p.partId === input.partKey,
        )
      : asmSpec.parts.find((p) => p.partKey === 'back-panel') ??
        asmSpec.parts.find((p) => p.visibilityFlags?.exteriorVisible) ??
        asmSpec.parts[0];

    if (!targetPart) {
      throw new Error('قطعه هدف در یونیت پارامتریک یافت نشد.');
    }

    const faceName = input.face ?? 'FRONT';
    const existingFace = targetPart.faces[faceName] ?? {
      faceId: `${targetPart.partId}-${faceName.toLowerCase()}`,
    };
    const merged = mergeSurfaceSpec(existingFace.surface, input, {
      widthMm: targetPart.dimsMm.widthMm,
      heightMm: targetPart.dimsMm.heightMm,
    });
    targetPart.faces[faceName] = {
      ...existingFace,
      surface: merged.surface,
    };

    const nextRows = draft.rows.map((r, i) =>
      i === rowIdx
        ? { ...r, spec: asmSpec as unknown as Record<string, unknown> }
        : r,
    );
    return {
      nextDraft: studioDraftSchema.parse({ ...draft, rows: nextRows }),
      changeSummaryFa: [`قطعه «${targetPart.label}» (${faceName}): ${merged.summaryFa}`],
      targetLabel: `${row.label ?? 'یونیت'} / ${targetPart.label}`,
    };
  }

  throw new Error(`ویرایش حجم برای نوع ردیف «${row.kind}» پشتیبانی نمی‌شود.`);
}

export function buildCompositeProjectRow(
  input: CreateCompositeProjectInput,
  catalog?: StudioCatalogContext,
  rowId = makeRandId('agent-comp'),
): StudioRow {
  const effThicknessMm = input.thicknessMm ?? 18;
  const mat = resolveMaterial(
    input.materialId,
    input.materialType,
    effThicknessMm,
    catalog,
  );
  const projFinish = composeFinishString(input.finish, input.colorRal);

  const builtSubItems: Array<{
    item: CompositeProjectSubItem;
    widthMm: number;
    depthMm: number;
  }> = [];

  for (let subIdx = 0; subIdx < input.subItems.length; subIdx++) {
    const sub = input.subItems[subIdx]!;
    const resolvedSubItemId = sub.subItemId?.trim() || `sub-${subIdx + 1}`;
    let spec: Record<string, unknown> = {};
    let widthMm = 600;
    let depthMm = 600;

    if (sub.kind === 'PARAMETRIC_ASSEMBLY') {
      const pc = sub.parametricConfig ?? {
        subKind: 'COFFEE_BAR' as const,
        totalLengthMm: 1600,
        totalDepthMm: 600,
        totalHeightMm: 2200,
        plinthHeightMm: 100,
        lowerHeightMm: 800,
        lowerForm: 'DOOR_BASE' as const,
        zones: [],
        shelves: [],
        dividers: [],
        stemwareRacks: [],
        linerLocations: [],
      };
      widthMm = pc.totalLengthMm;
      depthMm = pc.totalDepthMm;
      const { config: normalizedParamCfg } = buildConfigFromCreateInput(
        {
          projectTitle: input.projectTitle,
          label: sub.label ?? input.label ?? 'یونیت پارامتریک',
          materialId: mat.materialId,
          materialType: mat.materialType,
          thicknessMm: effThicknessMm,
          finish: pc.finish ?? projFinish,
          subKind: pc.subKind ?? 'COFFEE_BAR',
          totalLengthMm: pc.totalLengthMm,
          totalDepthMm: pc.totalDepthMm,
          totalHeightMm: pc.totalHeightMm,
          plinthHeightMm: pc.plinthHeightMm ?? 100,
          lowerHeightMm: pc.lowerHeightMm ?? 800,
          leftWall: pc.leftWall,
          rightWall: pc.rightWall,
          topStyle: pc.topStyle,
          back: pc.back,
          lowerForm: pc.lowerForm ?? 'DOOR_BASE',
          zones: pc.zones ?? [],
          shelves: pc.shelves ?? [],
          dividers: pc.dividers ?? [],
          stemwareRacks: pc.stemwareRacks ?? [],
          linerLocations: pc.linerLocations ?? [],
          countertop: pc.countertop,
          customParts: pc.customParts,
          attachedTrims: pc.attachedTrims,
        },
        catalog,
      );
      const paramBuilt = buildParametricFurnitureAssembly(
        normalizedParamCfg,
        undefined,
        catalog?.workshopStandards?.cabinetCalc ?? null,
      );
      applyZoneDoorDesigns(paramBuilt.spec, pc.zones, catalog);
      spec = paramBuilt.spec as unknown as Record<string, unknown>;
    } else if (sub.kind === 'COLUMN') {
      const cc = sub.columnConfig ?? {
        variant: 'RECT_FILLETED' as const,
        widthMm: 450,
        depthMm: 900,
        heightMm: 900,
        thicknessMm: effThicknessMm,
        cornerRadiusMm: 440,
        roundedSide: 'LEFT' as const,
        openBack: false,
        constructionMethod: '5+3' as const,
        fluted: false,
      };
      const colMatId =
        resolveSubPartMaterial(undefined, mat.materialId, cc.thicknessMm) ??
        mat.materialId;
      widthMm = cc.widthMm;
      depthMm = cc.depthMm;
      if (cc.variant === 'RECT_FILLETED') {
        const r = Math.min(cc.cornerRadiusMm, Math.floor(Math.min(cc.widthMm, cc.depthMm) / 2));
        const roundL = cc.roundedSide === 'LEFT' || cc.roundedSide === 'BOTH';
        const roundR = cc.roundedSide === 'RIGHT' || cc.roundedSide === 'BOTH';
        const sharp = { kind: 'SHARP' as const, radiusMm: 0, dxMm: 0, dyMm: 0 };
        const fil = { kind: 'FILLET' as const, radiusMm: Math.max(20, r), dxMm: 0, dyMm: 0 };
        const colSpec: RectFilletedSpec = {
          kind: 'RECT_FILLETED',
          widthMm: cc.widthMm,
          depthMm: cc.depthMm,
          heightMm: cc.heightMm,
          thicknessMm: cc.thicknessMm,
          openBack: cc.openBack,
          corners: {
            tl: roundL ? fil : sharp,
            bl: roundL ? fil : sharp,
            tr: roundR ? fil : sharp,
            br: roundR ? fil : sharp,
          },
          constructionMethod: cc.constructionMethod,
          shellMode: 'CONTINUOUS_SHELL',
          generateBulkheads: true,
          bulkheadSpacingMm: 450,
        };
        spec = {
          partName: sub.label ?? 'ستون گرد',
          materialId: colMatId,
          materialType: mat.materialType,
          ...(projFinish ? { finish: projFinish } : {}),
          columnSpec: colSpec,
        };
      } else if (cc.variant === 'STAVE_6') {
        const t = cc.thicknessMm;
        const h = cc.heightMm;
        const sOuter = Math.max(80, Math.round(cc.widthMm * 0.12));
        const sMid = Math.max(100, Math.round(cc.widthMm * 0.18));
        const sDoor = Math.max(140, Math.round((cc.widthMm - 2 * sOuter - 2 * sMid) / 2));
        const miterBoth = {
          left: { kind: 'MITER_45' as const, angleDeg: 45 },
          right: { kind: 'MITER_45' as const, angleDeg: 45 },
        };
        const buildFlutedStaveCanvas = (faceId: string) => ({
          faceId,
          margins: { top: 60, bottom: 60, left: 20, right: 20 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE' as const,
          symmetric: true,
          split: 'VERTICAL' as const,
          dividerMm: 0,
          zones: [{ id: `${faceId}-fluted`, size: { unit: 'FLEX' as const, weight: 1, lockMode: 'UNLOCKED' as const }, profile: 'FLUTED' as const, depthMm: 3.5 }],
        });
        const buildShakerStaveCanvas = (faceId: string) => ({
          faceId,
          margins: { top: 60, bottom: 60, left: 30, right: 30 },
          offsetX: 0,
          offsetY: 0,
          mirror: 'NONE' as const,
          symmetric: true,
          split: 'VERTICAL' as const,
          dividerMm: 0,
          zones: [{ id: `${faceId}-shaker`, size: { unit: 'FLEX' as const, weight: 1, lockMode: 'UNLOCKED' as const }, profile: 'SHAKER' as const, depthMm: 4 }],
        });
        spec = {
          partName: sub.label ?? 'ستون ۶ لته سفارشی',
          materialId: colMatId,
          materialType: mat.materialType,
          ...(projFinish ? { finish: projFinish } : {}),
          columnSpec: {
            kind: 'STAVE_CHAIN',
            dimensionBasis: 'FINISHED_FACE',
            widthDistribution: 'MANUAL_WITH_LOCKS',
            form: 'STEPPED_N',
            heightMm: h,
            thicknessMm: t,
            closedLoop: false,
            generateBulkheads: false,
            finish: projFinish ?? 'POLYURETHANE',
            staves: [
              { id: 'stave-1', label: 'لت ۱ (ساده)', quantity: 1, widthMm: sOuter, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', miterEdges: { left: { kind: 'NONE', angleDeg: 0 }, right: { kind: 'MITER_45', angleDeg: 45 } } },
              { id: 'stave-2', label: 'لت ۲ (شیاردار)', quantity: 1, widthMm: sMid, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' }, miterEdges: miterBoth, canvas: buildFlutedStaveCanvas('stave-2') },
              { id: 'stave-3', label: 'لت ۳ (قاب‌دار چپ)', quantity: 1, widthMm: sDoor, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: miterBoth, canvas: buildShakerStaveCanvas('stave-3') },
              { id: 'stave-4', label: 'لت ۴ (قاب‌دار راست)', quantity: 1, widthMm: sDoor, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 0, deductFrom: 'NEITHER' }, miterEdges: miterBoth, canvas: buildShakerStaveCanvas('stave-4') },
              { id: 'stave-5', label: 'لت ۵ (شیاردار)', quantity: 1, widthMm: sMid, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: miterBoth, canvas: buildFlutedStaveCanvas('stave-5') },
              { id: 'stave-6', label: 'لت ۶ (ساده)', quantity: 1, widthMm: sOuter, heightMm: h, thicknessMm: t, lockedWidth: true, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: -90, deductFrom: 'NEITHER' }, miterEdges: { left: { kind: 'MITER_45', angleDeg: 45 }, right: { kind: 'NONE', angleDeg: 0 } } },
            ],
          },
        };
      } else {
        const t = cc.thicknessMm;
        const miter = {
          left: { kind: 'MITER_45' as const, angleDeg: 45 },
          right: { kind: 'MITER_45' as const, angleDeg: 45 },
        };
        spec = {
          partName: sub.label ?? 'ستون باکس',
          materialId: colMatId,
          materialType: mat.materialType,
          ...(projFinish ? { finish: projFinish } : {}),
          columnSpec: {
            kind: 'STAVE_CHAIN',
            axisOrientation: 'VERTICAL',
            dimensionBasis: 'ASSEMBLY_OUTER',
            widthDistribution: 'AUTO_FROM_FORM',
            form: 'BOX_4',
            outerWidthMm: cc.widthMm,
            outerDepthMm: cc.depthMm,
            heightMm: cc.heightMm,
            thicknessMm: t,
            closedLoop: true,
            generateBulkheads: true,
            staves: [
              { id: 'stave-f', label: 'جلو', quantity: 1, widthMm: cc.widthMm, heightMm: cc.heightMm, thicknessMm: t, role: 'VISIBLE_FACADE', miterEdges: miter },
              { id: 'stave-r', label: 'راست', quantity: 1, widthMm: cc.depthMm, heightMm: cc.heightMm, thicknessMm: t, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: miter },
              { id: 'stave-b', label: 'پشت', quantity: 1, widthMm: cc.widthMm, heightMm: cc.heightMm, thicknessMm: t, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: miter },
              { id: 'stave-l', label: 'چپ', quantity: 1, widthMm: cc.depthMm, heightMm: cc.heightMm, thicknessMm: t, role: 'VISIBLE_FACADE', jointToPrev: { kind: 'MITER', angleDeg: 90, deductFrom: 'NEITHER' }, miterEdges: miter },
            ],
          },
        };
      }
    } else if (sub.kind === 'CURVE_ARCH') {
      const ca = sub.curveConfig ?? {
        chordMm: 900,
        sagittaMm: 220,
        heightMm: 900,
        direction: 'CONVEX' as const,
        method: '5+3' as const,
      };
      widthMm = ca.chordMm;
      depthMm = Math.max(100, ca.sagittaMm + 50);
      const geom = resolveCurveGeometryFromMode({
        mode: 'CHORD_SAGITTA',
        curvatureDirection: ca.direction,
        chordMm: ca.chordMm,
        sagittaMm: ca.sagittaMm,
      });
      const r = geom.ok ? geom.value.finishedRadiusMm : 500;
      const sweep = geom.ok ? geom.value.sweepDeg : 90;
      const arcLen = Math.round(r * ((sweep * Math.PI) / 180) * 10) / 10;
      spec = {
        partName: sub.label ?? 'هلال قوس',
        materialId: mat.materialId,
        materialType: mat.materialType,
        curveArchSpec: {
          kind: 'SINGLE_EDGE',
          heightMm: ca.heightMm,
          seams: { minStaggerMm: 300, support: 'VERTICAL_STUD_CENTER' },
          arc: {
            geometryMode: 'CHORD_SAGITTA',
            chordMm: ca.chordMm,
            sagittaMm: ca.sagittaMm,
            finishedRadiusMm: r,
            sweepDeg: sweep,
            arcChoice: 'MINOR',
            curvatureDirection: ca.direction,
            curveStartMm: 0,
            curveEndMm: arcLen,
            totalPanelLengthMm: arcLen,
            skin: { method: ca.method },
          },
        },
      };
    } else if (sub.kind === 'LINEAR_TRIM') {
      const tc = sub.trimConfig ?? {
        trimCategory: 'CROWN' as const,
        totalLengthMm: 2400,
        heightMm: 100,
        thicknessMm: 18,
        profile: 'THREE_STEP' as const,
      };
      widthMm = Math.min(2400, tc.totalLengthMm);
      depthMm = tc.thicknessMm;
      spec = {
        schemaVersion: 1,
        trimCategory: tc.trimCategory,
        coatingMode: 'POLYURETHANE',
        lengthInputMode: 'TOTAL_METERS',
        totalLengthMm: tc.totalLengthMm,
        preferredStickLengthMm: 2400,
        mainBody: {
          heightBasis: 'MAIN_BODY',
          heightMm: tc.heightMm,
          thicknessMm: tc.thicknessMm,
          profile: tc.profile,
        },
      };
    } else if (sub.kind === 'ACCESSORY') {
      const ac = sub.accessoryConfig ?? {
        kind: 'SHELF' as const,
        widthMm: 600,
        depthMm: 260,
        heightMm: 25,
      };
      widthMm = ac.widthMm;
      depthMm = ac.depthMm;
      spec = {
        id: resolvedSubItemId,
        kind: ac.kind,
        mode: ac.kind === 'STEMWARE_RACK' ? 'HARDWARE_ACCESSORY' : 'INDEPENDENT_PART',
        widthMm: ac.widthMm,
        depthMm: ac.depthMm,
        heightMm: ac.heightMm,
      };
    } else {
      const pc = sub.panelConfig ?? {
        widthMm: 600,
        heightMm: 720,
        thicknessMm: effThicknessMm,
      };
      widthMm = pc.widthMm;
      depthMm = pc.thicknessMm;
      spec = {
        productCategory: 'PANEL',
        partName: sub.label ?? 'پنل تخت',
        widthMm: pc.widthMm,
        heightMm: pc.heightMm,
        thicknessMm: pc.thicknessMm,
        materialId: mat.materialId,
        materialType: mat.materialType,
        ...(pc.finish ?? projFinish ? { finish: pc.finish ?? projFinish } : {}),
      };
    }

    builtSubItems.push({
      item: {
        subItemId: resolvedSubItemId,
        ...(sub.label ? { label: sub.label } : {}),
        kind: sub.kind,
        spec,
        transform3D: sub.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 },
      },
      widthMm,
      depthMm,
    });
  }

  // Auto-layout transforms when layoutMode !== 'MANUAL'
  if (input.layoutMode === 'ROW_X' && builtSubItems.length > 1) {
    const totalW = builtSubItems.reduce((acc, b) => acc + b.widthMm, 0);
    let curX = -totalW / 2;
    for (const b of builtSubItems) {
      b.item.transform3D = {
        ...b.item.transform3D,
        xMm: Math.round(curX + b.widthMm / 2),
      };
      curX += b.widthMm;
    }
  } else if (input.layoutMode === 'CAPSULE_ISLAND' && builtSubItems.length >= 2) {
    const centerIdx = Math.max(
      0,
      builtSubItems.findIndex((b) => b.item.kind === 'PARAMETRIC_ASSEMBLY'),
    );
    const center = builtSubItems[centerIdx]!;
    center.item.transform3D = { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 };
    let leftEdge = -center.widthMm / 2;
    let rightEdge = center.widthMm / 2;
    let sideToggle = 0;
    for (let i = 0; i < builtSubItems.length; i++) {
      if (i === centerIdx) continue;
      const b = builtSubItems[i]!;
      const goLeft = sideToggle % 2 === 0;
      sideToggle++;
      if (goLeft) {
        b.item.transform3D = { xMm: Math.round(leftEdge - b.widthMm / 2), yMm: 0, zMm: 0, rotYDeg: 0 };
        leftEdge -= b.widthMm;
      } else {
        b.item.transform3D = { xMm: Math.round(rightEdge + b.widthMm / 2), yMm: 0, zMm: 0, rotYDeg: 0 };
        rightEdge += b.widthMm;
      }
    }
  } else if (input.layoutMode === 'L_SHAPE' && builtSubItems.length >= 2) {
    const main = builtSubItems[0]!;
    main.item.transform3D = { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 };
    let zCursor = main.depthMm / 2;
    for (let i = 1; i < builtSubItems.length; i++) {
      const wing = builtSubItems[i]!;
      wing.item.transform3D = {
        xMm: Math.round(main.widthMm / 2 - wing.depthMm / 2),
        yMm: 0,
        zMm: Math.round(zCursor + wing.widthMm / 2),
        rotYDeg: 90,
      };
      zCursor += wing.widthMm;
    }
  }

  const compSpec: StudioCompositeProjectSpecInput = {
    partName: input.label?.trim() || input.projectTitle,
    materialId: mat.materialId,
    materialType: mat.materialType,
    ...(projFinish ? { finish: projFinish } : {}),
    subItems: builtSubItems.map((b) => b.item),
  };

  return studioRowSchema.parse({
    studioRowId: rowId,
    label: input.label?.trim() || input.projectTitle,
    quantity: 1,
    kind: 'COMPOSITE_PROJECT',
    spec: compSpec as unknown as Record<string, unknown>,
  });
}

export function buildCompositeProjectDraft(
  input: CreateCompositeProjectInput,
  catalog: StudioCatalogContext | undefined,
  orderId: string,
  existingDraft?: StudioDraft,
): StudioDraft {
  const standards = catalog?.workshopStandards ?? initialWorkshopStandards();
  const compRow = buildCompositeProjectRow(input, catalog);
  const mat = resolveMaterial(
    input.materialId,
    input.materialType,
    input.thicknessMm ?? 18,
    catalog,
  );

  if (existingDraft) {
    return studioDraftSchema.parse({
      ...existingDraft,
      projectTitle: input.projectTitle || existingDraft.projectTitle,
      rows: [...existingDraft.rows, compRow],
    });
  }

  return studioDraftSchema.parse({
    draftVersion: 2,
    orderId,
    projectTitle: input.projectTitle,
    workshopStandards: standards,
    projectDefaults: {
      materialId: mat.materialId,
      materialType: mat.materialType,
      thicknessMm: input.thicknessMm ?? 18,
      pressOversizePerSideMm: { state: 'VALUE', value: 10 },
      cncTrimOversizePerSideMm: { state: 'VALUE', value: 0 },
      edgeBandsMm: { state: 'VALUE', value: { L1: 2, L2: 2, W1: 2, W2: 2 } },
    },
    rows: [compRow],
  });
}
