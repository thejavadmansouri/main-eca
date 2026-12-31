import type { DfmIssue, DfmStatus } from '../../validation/dfm.js';
import type { ProjectSettingsV2 } from './material-standards.js';
import { resolveSettingWithInheritance } from './material-standards.js';
import {
  distributeEqualSpan,
  elevationToWorldY,
  fromUm,
  toUm,
} from './coordinates.js';
import {
  type BackPanelConfig,
  type DesignLayer,
  PARAMETRIC_MODEL_TYPE,
  PARAMETRIC_MODEL_VERSION,
  PARAMETRIC_SCHEMA_VERSION,
  type ParametricAssemblySpec,
  type ParametricConstraint,
  type ParametricPart,
  type PartJointRelation,
  type PartOverrideConflict,
  createDefaultDesignLayers,
  parametricAssemblySpecSchema,
} from './schema.js';

export interface SolvedJointCrossSection {
  jointId: string;
  kind: PartJointRelation['kind'];
  partAId: string;
  partAName: string;
  partBId: string;
  partBName: string;
  deductFrom: PartJointRelation['deductFrom'];
  deductedTargetPartId: string | null;
  deductedAmountMm: number;
  clearanceMm: number;
  grooveEngagementMm: number;
  formulaText: string;
  reverseFormulaText: string;
}

export interface SolvedParametricPart extends ParametricPart {
  worldBoxDimsMm: { widthMm: number; heightMm: number; depthMm: number };
  computedFinishedDimsMm: { widthMm: number; heightMm: number };
  effectiveThicknessMm: number;
  computedElevationFromFloorMm: number;
  layerVisible: boolean;
  layerLocked: boolean;
  thicknessSource: 'PART' | 'ASSEMBLY' | 'PROJECT' | 'WORKSHOP' | 'DEFAULT';
}

export interface ParametricAssemblySolveResult {
  status: DfmStatus;
  issues: DfmIssue[];
  spec: ParametricAssemblySpec;
  parts: SolvedParametricPart[];
  layers: DesignLayer[];
  jointCrossSections: SolvedJointCrossSection[];
  overrideConflicts: PartOverrideConflict[];
  innerSpanMm: {
    widthMm: number;
    heightMm: number;
    depthMm: number;
  };
  solvedScalarVars: Record<string, number>;
  dependencyOrder: string[];
  lastValidSpec?: ParametricAssemblySpec;
}

type ScalarVarKey = `${string}:${'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm'}`;

function makeScalarKey(partId: string, varName: 'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm'): ScalarVarKey {
  return `${partId}:${varName}`;
}

function getWorldBoxDims(part: ParametricPart): { widthMm: number; heightMm: number; depthMm: number } {
  const { widthMm, heightMm, thicknessMm } = part.dimsMm;
  switch (part.orientation) {
    case 'VERTICAL_SIDE':
      // widthMm = vertical height (or span), heightMm = depth; world X=thickness, Y=widthMm, Z=heightMm
      return { widthMm: thicknessMm, heightMm: widthMm, depthMm: heightMm };
    case 'HORIZONTAL_BOARD':
      // widthMm = X length, heightMm = Z depth, thicknessMm = Y thickness
      return { widthMm, heightMm: thicknessMm, depthMm: heightMm };
    case 'VERTICAL_FACE':
    default:
      // widthMm = X, heightMm = Y, thicknessMm = Z
      return { widthMm, heightMm, depthMm: thicknessMm };
  }
}

function makeJointIssue(
  code: string,
  severity: 'WARNING' | 'BLOCKED',
  message: string,
  partA: { partId: string; label: string },
  partB?: { partId: string; label: string },
  field = 'constraints',
): DfmIssue {
  return {
    code,
    severity,
    message,
    anchor: {
      partId: partA.partId,
      field,
    },
    ...(partB
      ? {
          suggestedFix: {
            action: 'review_relation',
            field,
            value: `${partA.label} (${partA.partId}) <-> ${partB.label} (${partB.partId})`,
            alternatives: [partA.partId, partB.partId],
          },
        }
      : {}),
  };
}

function getPartThicknessFromSettings(
  part: ParametricPart,
  spec: ParametricAssemblySpec,
  projectSettings?: ProjectSettingsV2,
  defaultThicknessMm = 18,
): { value: number; source: 'PART' | 'ASSEMBLY' | 'PROJECT' | 'WORKSHOP' | 'DEFAULT' } {
  const hasPartOverride = Boolean(part.overrides?.thicknessMm?.isOverridden);
  const partExplicit = hasPartOverride ? part.dimsMm.thicknessMm : undefined;

  let asmVal: number | undefined;
  let projVal: number | undefined;

  switch (part.semanticRole) {
    case 'SIDE_LEFT':
      asmVal = spec.thicknesses?.leftWallThicknessMm;
      projVal =
        projectSettings?.leftWallThicknessMm ??
        (part.visibilityFlags.concealedStructure ? projectSettings?.concealedParts?.thicknessMm : undefined);
      break;
    case 'SIDE_RIGHT':
      asmVal = spec.thicknesses?.rightWallThicknessMm;
      projVal =
        projectSettings?.rightWallThicknessMm ??
        (part.visibilityFlags.concealedStructure ? projectSettings?.concealedParts?.thicknessMm : undefined);
      break;
    case 'BACK':
      asmVal = spec.backPanel?.thicknessMm ?? spec.thicknesses?.backPanelThicknessMm;
      projVal =
        projectSettings?.backPanelThicknessMm ??
        (part.visibilityFlags.concealedStructure ? projectSettings?.concealedParts?.thicknessMm : undefined);
      break;
    case 'TOP':
      asmVal = spec.thicknesses?.topPanelThicknessMm;
      projVal =
        projectSettings?.topPanelThicknessMm ??
        (part.visibilityFlags.concealedStructure ? projectSettings?.concealedParts?.thicknessMm : undefined);
      break;
    case 'BOTTOM':
      asmVal = spec.thicknesses?.bottomPanelThicknessMm;
      projVal =
        projectSettings?.bottomPanelThicknessMm ??
        (part.visibilityFlags.concealedStructure ? projectSettings?.concealedParts?.thicknessMm : undefined);
      break;
    case 'SHELF':
    case 'FLOATING_SHELF':
      asmVal = spec.thicknesses?.shelfThicknessMm;
      break;
    default:
      if (part.visibilityFlags.concealedStructure && !part.isHardwareAccessory) {
        projVal = projectSettings?.concealedParts?.thicknessMm;
      }
      break;
  }

  const res = resolveSettingWithInheritance({
    partValue: partExplicit,
    assemblyValue: asmVal,
    projectValue: projVal,
    fallbackValue: part.dimsMm.thicknessMm || defaultThicknessMm,
  });

  return { value: res.value, source: res.source };
}

export function isBoxOverlap3D(
  a: { xMm: number; yMm: number; zMm: number; w: number; h: number; d: number },
  b: { xMm: number; yMm: number; zMm: number; w: number; h: number; d: number },
  tolMm = 0.5,
): boolean {
  const overlapX = Math.min(a.xMm + a.w / 2, b.xMm + b.w / 2) - Math.max(a.xMm - a.w / 2, b.xMm - b.w / 2);
  const overlapY = Math.min(a.yMm + a.h / 2, b.yMm + b.h / 2) - Math.max(a.yMm - a.h / 2, b.yMm - b.h / 2);
  const overlapZ = Math.min(a.zMm + a.d / 2, b.zMm + b.d / 2) - Math.max(a.zMm - a.d / 2, b.zMm - b.d / 2);
  return overlapX > tolMm && overlapY > tolMm && overlapZ > tolMm;
}

export interface SolveParametricAssemblyOptions {
  projectSettings?: ProjectSettingsV2;
  defaultThicknessMm?: number;
  checkCollisions?: boolean;
  lastValidSpec?: ParametricAssemblySpec;
}

/**
 * Deterministic scalar-variable DAG solver for `PARAMETRIC_ASSEMBLY_V1`.
 * - Resolves 5 independent wall/panel thicknesses via Part -> Assembly -> Project -> Workshop.
 * - Evaluates canonical single-deduction joints without double-deduction (`T04`).
 * - Applies scalar DAG constraints (`FIXED_DIM`, `EDGE_OFFSET`, `GAP_BETWEEN`, `ALIGN`, `EQUAL_SPLIT`, `MANUAL_POS`).
 * - Handles `BACK` panel modes (`NONE`, `OVERLAY`, `INSET`, `GROOVED`) and auto-groove lifecycle (`T07`).
 */
export function solveParametricAssembly(
  rawSpec: ParametricAssemblySpec,
  options?: SolveParametricAssemblyOptions,
): ParametricAssemblySolveResult {
  const issues: DfmIssue[] = [];
  const parsed = parametricAssemblySpecSchema.safeParse(rawSpec);
  if (!parsed.success) {
    const hasNonPositiveDim = parsed.error.issues.some(
      iss =>
        iss.code === 'too_small' &&
        iss.path.some(seg => seg === 'widthMm' || seg === 'heightMm' || seg === 'thicknessMm' || seg === 'lengthMm' || seg === 'depthMm'),
    );
    issues.push({
      code: hasNonPositiveDim ? 'NEGATIVE_OR_ZERO_DIMENSION' : 'PARAMETRIC_INVALID_SPEC',
      severity: 'BLOCKED',
      message: parsed.error.issues[0]?.message ?? 'Invalid ParametricAssemblySpec.',
      anchor: { field: 'spec' },
    });
    return {
      status: 'BLOCKED',
      issues,
      spec: rawSpec,
      parts: [],
      layers: rawSpec.layers ?? createDefaultDesignLayers(),
      jointCrossSections: [],
      overrideConflicts: [],
      innerSpanMm: { widthMm: 0, heightMm: 0, depthMm: 0 },
      solvedScalarVars: {},
      dependencyOrder: [],
      lastValidSpec: options?.lastValidSpec,
    };
  }

  const spec = parsed.data;
  const layers = spec.layers && spec.layers.length > 0 ? spec.layers : createDefaultDesignLayers();
  const layerMap = new Map(layers.map(l => [l.layerId, l]));
  const projectSettings = options?.projectSettings;
  const defaultThicknessMm = options?.defaultThicknessMm ?? 18;

  // Deep clone working parts so input is never mutated
  let workingParts: ParametricPart[] = spec.parts.map(p => ({
    ...p,
    dimsMm: { ...p.dimsMm },
    localTransformMm: { ...p.localTransformMm },
    visibilityFlags: { ...p.visibilityFlags },
    faces: Object.fromEntries(
      Object.entries(p.faces ?? {}).map(([k, f]) => [
        k,
        {
          ...f,
          ...(f.surface ? {
            surface: {
              ...f.surface,
              ...(f.surface.machiningOperations
                ? { machiningOperations: f.surface.machiningOperations.map(op => ({ ...op })) }
                : {}),
              ...(f.surface.surfaceElements
                ? { surfaceElements: f.surface.surfaceElements.map(el => ({ ...el })) }
                : {}),
              ...(f.surface.independentAccessories
                ? { independentAccessories: f.surface.independentAccessories.map(acc => ({ ...acc })) }
                : {}),
            },
          } : {}),
        },
      ]),
    ),
  }));

  // Capture initial structural dimensions before projectSettings/assembly thickness resolution
  const preLeftWall = workingParts.find(p => p.semanticRole === 'SIDE_LEFT');
  const preRightWall = workingParts.find(p => p.semanticRole === 'SIDE_RIGHT');
  const preTopPanel = workingParts.find(p => p.semanticRole === 'TOP');
  const preBottomPanel = workingParts.find(p => p.semanticRole === 'BOTTOM');
  const origLeftWallKind = typeof preLeftWall?.metadata?.wallKind === 'string' ? preLeftWall.metadata.wallKind : 'SINGLE_LAYER';
  const origRightWallKind = typeof preRightWall?.metadata?.wallKind === 'string' ? preRightWall.metadata.wallKind : 'SINGLE_LAYER';
  const origLeftOcc =
    typeof preLeftWall?.metadata?.occupiedWidthMm === 'number'
      ? preLeftWall.metadata.occupiedWidthMm
      : (preLeftWall?.dimsMm.thicknessMm ?? 0);
  const origRightOcc =
    typeof preRightWall?.metadata?.occupiedWidthMm === 'number'
      ? preRightWall.metadata.occupiedWidthMm
      : (preRightWall?.dimsMm.thicknessMm ?? 0);
  const origLeftT = preLeftWall?.dimsMm.thicknessMm ?? 0;
  const origRightT = preRightWall?.dimsMm.thicknessMm ?? 0;
  const origLeftX = preLeftWall?.localTransformMm.xMm ?? 0;
  const origRightX = preRightWall?.localTransformMm.xMm ?? 0;
  const origTopY = preTopPanel?.localTransformMm.yMm ?? 0;
  const origBotY = preBottomPanel?.localTransformMm.yMm ?? 0;
  const origTopT = preTopPanel?.dimsMm.thicknessMm ?? 0;
  const origBotT = preBottomPanel?.dimsMm.thicknessMm ?? 0;
  const origBackT = workingParts.find(p => p.semanticRole === 'BACK')?.dimsMm.thicknessMm ?? 0;

  // 1. Resolve thicknesses & check back-panel lifecycle (`T07`)
  const thicknessResolutionMap = new Map<string, { value: number; source: 'PART' | 'ASSEMBLY' | 'PROJECT' | 'WORKSHOP' | 'DEFAULT' }>();
  for (const p of workingParts) {
    const tRes = getPartThicknessFromSettings(p, spec, projectSettings, defaultThicknessMm);
    thicknessResolutionMap.set(p.partId, tRes);
    p.dimsMm.thicknessMm = tRes.value;
  }

  // Strip previously auto-generated back grooves before re-evaluating back panel mode (`T07`)
  for (const p of workingParts) {
    for (const face of Object.values(p.faces)) {
      if (face.cncOps) {
        face.cncOps = face.cncOps.filter(op => op.autoGeneratedBackGroove !== true);
      }
      if (face.surface?.machiningOperations) {
        face.surface.machiningOperations = face.surface.machiningOperations.filter(
          op => !op.id.startsWith('auto-back-groove-'),
        );
      }
    }
  }

  const backCfg = spec.backPanel;
  const backPartsCount = workingParts.filter(p => p.semanticRole === 'BACK').length;
  const existingBackIdx = workingParts.findIndex(p => p.semanticRole === 'BACK');
  const overrideConflicts: PartOverrideConflict[] = [...(spec.overrideConflicts ?? [])];

  if (backCfg && !(backCfg.mode !== 'NONE' && backPartsCount > 1)) {
    if (backCfg.mode === 'NONE') {
      if (existingBackIdx >= 0) {
        const backPart = workingParts[existingBackIdx]!;
        const hasManualOps =
          backCfg.hasManualOperations ||
          Object.values(backPart.faces).some(
            f =>
              (f.surface?.machiningOperations?.length ?? 0) > 0 ||
              (f.surface?.surfaceElements?.length ?? 0) > 0 ||
              (f.features?.length ?? 0) > 0 ||
              (f.cncOps?.length ?? 0) > 0,
          );
        if (hasManualOps) {
          issues.push({
            code: 'BACK_PANEL_MANUAL_OPS_REMOVED',
            severity: 'WARNING',
            message: `Back panel "${backPart.label}" has manual operations that will be removed because back mode was switched to NONE.`,
            anchor: { partId: backPart.partId, field: 'backPanel.mode' },
          });
        }
        workingParts.splice(existingBackIdx, 1);
      }
    } else {
      // Compute carcass inner dimensions from left/right/top/bottom walls
      const leftWall = workingParts.find(p => p.semanticRole === 'SIDE_LEFT');
      const rightWall = workingParts.find(p => p.semanticRole === 'SIDE_RIGHT');
      const topPanel = workingParts.find(p => p.semanticRole === 'TOP');
      const bottomPanel = workingParts.find(p => p.semanticRole === 'BOTTOM');

      const leftT =
        leftWall && (leftWall.metadata?.wallKind === 'CURVED' || leftWall.metadata?.wallKind === 'VOLUMETRIC_COLUMN') && typeof leftWall.metadata?.occupiedWidthMm === 'number'
          ? leftWall.metadata.occupiedWidthMm
          : (leftWall?.dimsMm.thicknessMm ?? spec.thicknesses?.leftWallThicknessMm ?? projectSettings?.leftWallThicknessMm ?? 0);
      const rightT =
        rightWall && (rightWall.metadata?.wallKind === 'CURVED' || rightWall.metadata?.wallKind === 'VOLUMETRIC_COLUMN') && typeof rightWall.metadata?.occupiedWidthMm === 'number'
          ? rightWall.metadata.occupiedWidthMm
          : (rightWall?.dimsMm.thicknessMm ?? spec.thicknesses?.rightWallThicknessMm ?? projectSettings?.rightWallThicknessMm ?? 0);
      const topT = topPanel?.dimsMm.thicknessMm ?? spec.thicknesses?.topPanelThicknessMm ?? projectSettings?.topPanelThicknessMm ?? 0;
      const bottomT = bottomPanel?.dimsMm.thicknessMm ?? spec.thicknesses?.bottomPanelThicknessMm ?? projectSettings?.bottomPanelThicknessMm ?? 0;

      const innerW = Math.max(1, fromUm(toUm(spec.overallDimsMm.lengthMm) - toUm(leftT) - toUm(rightT)));
      const innerH = Math.max(1, fromUm(toUm(spec.overallDimsMm.heightMm) - toUm(topT) - toUm(bottomT)));
      const backT =
        backCfg.thicknessMm ??
        spec.thicknesses?.backPanelThicknessMm ??
        projectSettings?.backPanelThicknessMm ??
        (!backCfg.exteriorVisible ? projectSettings?.concealedParts?.thicknessMm : undefined) ??
        8;

      const eng = backCfg.mode === 'GROOVED' ? (backCfg.grooveEngagementMm ?? 6) : 0;
      const backW =
        backCfg.widthMm ??
        (backCfg.mode === 'OVERLAY'
          ? spec.overallDimsMm.lengthMm
          : fromUm(toUm(innerW) + 2 * toUm(eng)));
      const backH =
        backCfg.heightMm ??
        (backCfg.mode === 'OVERLAY'
          ? spec.overallDimsMm.heightMm
          : fromUm(toUm(innerH) + 2 * toUm(eng)));

      // Board islands have a centred worktop but the carcass may be offset.
      const centerZ = spec.furnitureConfig?.boardThicknessMm
        ? bottomPanel?.localTransformMm.zMm ?? topPanel?.localTransformMm.zMm ?? 0 : 0;
      const zBack = centerZ + (backCfg.mode === 'OVERLAY'
          ? -(spec.overallDimsMm.depthMm / 2 + (backCfg.affectsOverallDepth ? backT / 2 : -backT / 2))
          : -(spec.overallDimsMm.depthMm / 2 - (backCfg.setbackFromRearMm ?? 18) - backT / 2));

      const carcassLeftEdgeX = leftWall
        ? origLeftX - (origLeftWallKind === 'VOLUMETRIC_COLUMN' ? origLeftT : origLeftOcc) / 2
        : -spec.overallDimsMm.lengthMm / 2;
      const carcassRightEdgeX = rightWall
        ? origRightX + (origRightWallKind === 'VOLUMETRIC_COLUMN' ? origRightT : origRightOcc) / 2
        : spec.overallDimsMm.lengthMm / 2;
      const backCenterX =
        backCfg.mode === 'OVERLAY'
          ? (carcassLeftEdgeX + carcassRightEdgeX) / 2
          : (carcassLeftEdgeX + leftT + carcassRightEdgeX - rightT) / 2;
      const backCenterY =
        backCfg.mode !== 'OVERLAY' && topPanel && bottomPanel
          ? (bottomPanel.localTransformMm.yMm + origBotT / 2 + topPanel.localTransformMm.yMm - origTopT / 2) / 2
          : spec.overallDimsMm.heightMm / 2;

      if (existingBackIdx >= 0) {
        const bp = workingParts[existingBackIdx]!;
        bp.dimsMm = {
          widthMm: bp.overrides?.widthMm?.isOverridden ? bp.dimsMm.widthMm : backW,
          heightMm: bp.overrides?.heightMm?.isOverridden ? bp.dimsMm.heightMm : backH,
          thicknessMm: backT,
        };
        if (!bp.overrides?.xMm?.isOverridden) {
          bp.localTransformMm.xMm = backCenterX;
        }
        if (!bp.overrides?.yMm?.isOverridden) {
          bp.localTransformMm.yMm = backCenterY;
        }
        bp.localTransformMm.zMm = zBack;
        bp.visibilityFlags.concealedStructure = !backCfg.exteriorVisible;
        bp.visibilityFlags.exteriorVisible = backCfg.exteriorVisible;
        bp.materialRole = backCfg.exteriorVisible ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE';
      } else {
        const backPart: ParametricPart = {
          partId: 'part-back-panel',
          partKey: 'back-panel',
          label: 'پشتی بدنه',
          semanticRole: 'BACK',
          layerId: backCfg.exteriorVisible ? 'layer-structure' : 'layer-substructure',
          orientation: 'VERTICAL_FACE',
          dimsMm: { widthMm: backW, heightMm: backH, thicknessMm: backT },
          localTransformMm: {
            xMm: 0,
            yMm: spec.overallDimsMm.heightMm / 2,
            zMm: zBack,
            rotXDeg: 0,
            rotYDeg: 0,
            rotZDeg: 0,
          },
          ...(backCfg.materialId ? { materialId: backCfg.materialId } : spec.substructureMaterialId ? { materialId: spec.substructureMaterialId } : {}),
          ...(backCfg.materialType ? { materialType: backCfg.materialType } : spec.substructureMaterialType ? { materialType: spec.substructureMaterialType } : {}),
          materialRole: backCfg.exteriorVisible ? 'VISIBLE_FACADE' : 'HIDDEN_SUBSTRUCTURE',
          grainDirection: backCfg.veneerOrientation ?? 'NONE',
          sheetNestable: true,
          materialCostExempt: false,
          visibilityFlags: {
            hiddenInScene: false,
            exteriorVisible: backCfg.exteriorVisible ?? false,
            concealedStructure: !backCfg.exteriorVisible,
            excludeFromBuild: false,
          },
          locked: false,
          faces: {},
        };
        workingParts.push(backPart);
        thicknessResolutionMap.set(backPart.partId, {
          value: backT,
          source: backCfg.thicknessMm !== undefined ? 'ASSEMBLY' : 'DEFAULT',
        });
      }

      // Auto-create back grooves on surrounding carcass boards when GROOVED (`T07`)
      if (backCfg.mode === 'GROOVED' && eng > 0) {
        const grooveWidthMm = fromUm(toUm(backT) + toUm(0.5));
        const surroundParts = [leftWall, rightWall, topPanel, bottomPanel].filter(
          (p): p is ParametricPart => Boolean(p),
        );
        for (const sp of surroundParts) {
          const faceKey = 'INNER';
          const existingFace = sp.faces[faceKey] ?? { faceId: `${sp.partId}-inner`, cncOps: [] };
          const grooveOp = {
            type: 'CNC_GROOVE',
            opId: `auto-back-groove-${sp.partId}`,
            autoGeneratedBackGroove: true,
            setbackMm: backCfg.setbackFromRearMm ?? 18,
            widthMm: grooveWidthMm,
            depthMm: eng,
          };
          sp.faces[faceKey] = {
            ...existingFace,
            cncOps: [...(existingFace.cncOps ?? []), grooveOp],
          };
        }
      }
    }
  }

  const partMap = new Map<string, ParametricPart>(workingParts.map(p => [p.partId, p]));

  // 2. Build scalar-variable store & dependency DAG
  const scalarStore = new Map<ScalarVarKey, number>();
  const lockedVars = new Set<ScalarVarKey>();

  for (const p of workingParts) {
    scalarStore.set(makeScalarKey(p.partId, 'widthMm'), p.dimsMm.widthMm);
    scalarStore.set(makeScalarKey(p.partId, 'heightMm'), p.dimsMm.heightMm);
    scalarStore.set(makeScalarKey(p.partId, 'thicknessMm'), p.dimsMm.thicknessMm);
    scalarStore.set(makeScalarKey(p.partId, 'xMm'), p.localTransformMm.xMm);
    scalarStore.set(makeScalarKey(p.partId, 'yMm'), p.localTransformMm.yMm);
    scalarStore.set(makeScalarKey(p.partId, 'zMm'), p.localTransformMm.zMm);

    const layer = layerMap.get(p.layerId);
    const isLocked = p.locked || Boolean(layer?.locked);
    if (isLocked) {
      lockedVars.add(makeScalarKey(p.partId, 'widthMm'));
      lockedVars.add(makeScalarKey(p.partId, 'heightMm'));
      lockedVars.add(makeScalarKey(p.partId, 'thicknessMm'));
      lockedVars.add(makeScalarKey(p.partId, 'xMm'));
      lockedVars.add(makeScalarKey(p.partId, 'yMm'));
      lockedVars.add(makeScalarKey(p.partId, 'zMm'));
    }
  }

  // Validate joint endpoints and build joint-driven scalar dependencies
  const jointCrossSections: SolvedJointCrossSection[] = [];
  const dagEdges = new Map<ScalarVarKey, Set<ScalarVarKey>>(); // producer -> consumers
  const inDegree = new Map<ScalarVarKey, number>();

  const ensureNode = (k: ScalarVarKey) => {
    if (!dagEdges.has(k)) dagEdges.set(k, new Set());
    if (!inDegree.has(k)) inDegree.set(k, 0);
  };
  const addEdge = (from: ScalarVarKey, to: ScalarVarKey) => {
    if (from === to) return;
    ensureNode(from);
    ensureNode(to);
    const set = dagEdges.get(from)!;
    if (!set.has(to)) {
      set.add(to);
      inDegree.set(to, (inDegree.get(to) ?? 0) + 1);
    }
  };

  // Deduplicate joint effects per canonical jointId so reverse lookups never double-deduct (`T04`)
  const seenJointKeys = new Set<string>();
  const deductionsByPart = new Map<string, Array<{ amountMm: number; axisVar: 'widthMm' | 'heightMm'; sourcePartId: string; jointId: string }>>();

  for (const j of spec.joints) {
    const partA = partMap.get(j.partAId);
    const partB = partMap.get(j.partBId);
    if (!partA || !partB) {
      const missingId = !partA ? j.partAId : j.partBId;
      const present = partA ?? partB;
      issues.push({
        code: 'MISSING_REFERENCE_PART',
        severity: 'BLOCKED',
        message: `Joint "${j.jointId}" references missing part "${missingId}".`,
        anchor: { partId: present?.partId ?? missingId, field: 'joints' },
      });
      continue;
    }

    const normKind = j.kind === 'OVER_UNDER' ? 'UNDER_OVER' : j.kind;
    const canonicalPairKey =
      j.partAId < j.partBId
        ? `${j.partAId}|${j.edgeOrFaceA}|${j.partBId}|${j.edgeOrFaceB}|${normKind}`
        : `${j.partBId}|${j.edgeOrFaceB}|${j.partAId}|${j.edgeOrFaceA}|${normKind}`;
    if (seenJointKeys.has(canonicalPairKey)) {
      // Already represented canonically — never double-deduct (`T04`)!
      continue;
    }
    seenJointKeys.add(canonicalPairKey);

    const tA = partA.dimsMm.thicknessMm;
    const tB = partB.dimsMm.thicknessMm;
    const clearance = j.clearanceMm ?? 0;
    const engagement = j.grooveEngagementMm ?? 0;

    let deductedTargetPartId: string | null = null;
    let deductedAmountMm = 0;

    if (j.kind === 'BUTT_NO_DEDUCT' || j.kind === 'MITER' || j.kind === 'FREE') {
      deductedAmountMm = 0;
    } else if (j.kind === 'SPACED') {
      if (j.deductFrom === 'PART_A') {
        deductedTargetPartId = partA.partId;
        deductedAmountMm = clearance;
      } else if (j.deductFrom === 'PART_B') {
        deductedTargetPartId = partB.partId;
        deductedAmountMm = clearance;
      }
    } else if (j.kind === 'GROOVE') {
      if (j.deductFrom === 'PART_A') {
        deductedTargetPartId = partA.partId;
        deductedAmountMm = Math.max(0, tB - engagement + clearance);
      } else if (j.deductFrom === 'PART_B') {
        deductedTargetPartId = partB.partId;
        deductedAmountMm = Math.max(0, tA - engagement + clearance);
      }
    } else {
      // UNDER_OVER, OVER_UNDER, INSET
      if (j.deductFrom === 'PART_A') {
        deductedTargetPartId = partA.partId;
        deductedAmountMm = fromUm(toUm(tB) + toUm(clearance));
      } else if (j.deductFrom === 'PART_B') {
        deductedTargetPartId = partB.partId;
        deductedAmountMm = fromUm(toUm(tA) + toUm(clearance));
      }
    }

    if (deductedTargetPartId && deductedAmountMm > 0) {
      const targetPart = partMap.get(deductedTargetPartId)!;
      const sourcePart = deductedTargetPartId === partA.partId ? partB : partA;
      const targetEdge = deductedTargetPartId === partA.partId ? j.edgeOrFaceA : j.edgeOrFaceB;
      const axisVar: 'widthMm' | 'heightMm' =
        targetEdge === 'TOP' || targetEdge === 'BOTTOM' || targetPart.orientation === 'VERTICAL_SIDE'
          ? 'widthMm'
          : targetEdge === 'LEFT' || targetEdge === 'RIGHT'
            ? 'widthMm'
            : 'heightMm';

      // Note: For VERTICAL_SIDE panels in our convention, `dimsMm.widthMm` is vertical span (height)
      // and `dimsMm.heightMm` is depth.
      const arr = deductionsByPart.get(deductedTargetPartId) ?? [];
      arr.push({
        amountMm: deductedAmountMm,
        axisVar,
        sourcePartId: sourcePart.partId,
        jointId: j.jointId,
      });
      deductionsByPart.set(deductedTargetPartId, arr);

      addEdge(
        makeScalarKey(sourcePart.partId, 'thicknessMm'),
        makeScalarKey(targetPart.partId, axisVar),
      );
    }

    const baseLen = deductedTargetPartId
      ? (partMap.get(deductedTargetPartId)!.orientation === 'VERTICAL_SIDE'
          ? spec.overallDimsMm.heightMm
          : spec.overallDimsMm.lengthMm)
      : 0;
    const formulaText =
      deductedTargetPartId && deductedAmountMm > 0
        ? `${partMap.get(deductedTargetPartId)!.label}: کسر ${deductedAmountMm}mm (مرجع ${baseLen}mm)`
        : `${partA.label} ↔ ${partB.label}: بدون کسر (${j.kind})`;

    jointCrossSections.push({
      jointId: j.jointId,
      kind: j.kind,
      partAId: partA.partId,
      partAName: partA.label,
      partBId: partB.partId,
      partBName: partB.label,
      deductFrom: j.deductFrom,
      deductedTargetPartId,
      deductedAmountMm,
      clearanceMm: clearance,
      grooveEngagementMm: engagement,
      formulaText,
      reverseFormulaText: deductedTargetPartId
        ? `از سمت مقابل (${partMap.get(deductedTargetPartId)!.label}) به میزان ${deductedAmountMm}mm کسر می‌شود`
        : formulaText,
    });
  }

  // Apply joint deductions relative to assembly nominal spans when parts follow carcass roles
  for (const [targetPartId, list] of deductionsByPart.entries()) {
    const p = partMap.get(targetPartId)!;
    if (p.overrides?.widthMm?.isOverridden || p.overrides?.heightMm?.isOverridden) continue;

    let widthDedUm = 0;
    let heightDedUm = 0;
    for (const d of list) {
      if (d.axisVar === 'widthMm') widthDedUm += toUm(d.amountMm);
      else heightDedUm += toUm(d.amountMm);
    }

    if (widthDedUm > 0) {
      const baseSpanMm =
        p.orientation === 'VERTICAL_SIDE'
          ? spec.overallDimsMm.heightMm
          : spec.overallDimsMm.lengthMm;
      const nextW = fromUm(toUm(baseSpanMm) - widthDedUm);
      if (lockedVars.has(makeScalarKey(p.partId, 'widthMm')) && Math.abs(nextW - p.dimsMm.widthMm) > 0.001) {
        const src = partMap.get(list[0]!.sourcePartId)!;
        issues.push(
          makeJointIssue(
            'LOCK_CONFLICT',
            'BLOCKED',
            `Locked part "${p.label}" width (${p.dimsMm.widthMm}mm) conflicts with joint deduction from "${src.label}" (${nextW}mm).`,
            p,
            src,
            'joints',
          ),
        );
      } else {
        scalarStore.set(makeScalarKey(p.partId, 'widthMm'), nextW);
      }
      if (nextW <= 0) {
        issues.push({
          code: 'NEGATIVE_OR_ZERO_DIMENSION',
          severity: 'BLOCKED',
          message: `Joint deductions on "${p.label}" reduced width to non-positive (${nextW}mm).`,
          anchor: { partId: p.partId, field: 'widthMm' },
        });
      }
    }

    if (heightDedUm > 0) {
      const baseSpanMm =
        p.orientation === 'VERTICAL_SIDE' || p.orientation === 'HORIZONTAL_BOARD'
          ? spec.overallDimsMm.depthMm
          : spec.overallDimsMm.heightMm;
      const nextH = fromUm(toUm(baseSpanMm) - heightDedUm);
      if (lockedVars.has(makeScalarKey(p.partId, 'heightMm')) && Math.abs(nextH - p.dimsMm.heightMm) > 0.001) {
        const src = partMap.get(list[0]!.sourcePartId)!;
        issues.push(
          makeJointIssue(
            'LOCK_CONFLICT',
            'BLOCKED',
            `Locked part "${p.label}" height (${p.dimsMm.heightMm}mm) conflicts with joint deduction from "${src.label}" (${nextH}mm).`,
            p,
            src,
            'joints',
          ),
        );
      } else {
        scalarStore.set(makeScalarKey(p.partId, 'heightMm'), nextH);
      }
      if (nextH <= 0) {
        issues.push({
          code: 'NEGATIVE_OR_ZERO_DIMENSION',
          severity: 'BLOCKED',
          message: `Joint deductions on "${p.label}" reduced height to non-positive (${nextH}mm).`,
          anchor: { partId: p.partId, field: 'heightMm' },
        });
      }
    }
  }

  // Keep CARCASS outer shell & inner shelf X/Y aligned with overallDimsMm and resolved wall thicknesses
  if (spec.assemblyKind === 'CARCASS') {
    const L = spec.overallDimsMm.lengthMm;
    const D = spec.overallDimsMm.depthMm;
    const H = spec.overallDimsMm.heightMm;
    const leftP = partMap.get('part-side-left');
    const rightP = partMap.get('part-side-right');
    const topP = partMap.get('part-top');
    const botP = partMap.get('part-bottom');
    const tL = leftP ? (scalarStore.get(makeScalarKey(leftP.partId, 'thicknessMm')) ?? leftP.dimsMm.thicknessMm) : 0;
    const tR = rightP ? (scalarStore.get(makeScalarKey(rightP.partId, 'thicknessMm')) ?? rightP.dimsMm.thicknessMm) : 0;
    const tTop = topP ? (scalarStore.get(makeScalarKey(topP.partId, 'thicknessMm')) ?? topP.dimsMm.thicknessMm) : 0;
    const tBot = botP ? (scalarStore.get(makeScalarKey(botP.partId, 'thicknessMm')) ?? botP.dimsMm.thicknessMm) : 0;

    if (leftP && !lockedVars.has(makeScalarKey(leftP.partId, 'xMm')) && !leftP.overrides?.xMm?.isOverridden) {
      scalarStore.set(makeScalarKey(leftP.partId, 'xMm'), -L / 2 + tL / 2);
      if (!deductionsByPart.has(leftP.partId) && !leftP.overrides?.widthMm?.isOverridden) {
        scalarStore.set(makeScalarKey(leftP.partId, 'widthMm'), H);
        scalarStore.set(makeScalarKey(leftP.partId, 'yMm'), H / 2);
      } else if (!leftP.overrides?.yMm?.isOverridden) {
        const sH = scalarStore.get(makeScalarKey(leftP.partId, 'widthMm')) ?? leftP.dimsMm.widthMm;
        scalarStore.set(makeScalarKey(leftP.partId, 'yMm'), tBot + sH / 2);
      }
      if (!leftP.overrides?.heightMm?.isOverridden) {
        scalarStore.set(makeScalarKey(leftP.partId, 'heightMm'), D);
      }
    }
    if (rightP && !lockedVars.has(makeScalarKey(rightP.partId, 'xMm')) && !rightP.overrides?.xMm?.isOverridden) {
      scalarStore.set(makeScalarKey(rightP.partId, 'xMm'), L / 2 - tR / 2);
      if (!deductionsByPart.has(rightP.partId) && !rightP.overrides?.widthMm?.isOverridden) {
        scalarStore.set(makeScalarKey(rightP.partId, 'widthMm'), H);
        scalarStore.set(makeScalarKey(rightP.partId, 'yMm'), H / 2);
      } else if (!rightP.overrides?.yMm?.isOverridden) {
        const sH = scalarStore.get(makeScalarKey(rightP.partId, 'widthMm')) ?? rightP.dimsMm.widthMm;
        scalarStore.set(makeScalarKey(rightP.partId, 'yMm'), tBot + sH / 2);
      }
      if (!rightP.overrides?.heightMm?.isOverridden) {
        scalarStore.set(makeScalarKey(rightP.partId, 'heightMm'), D);
      }
    }
    if (topP && !lockedVars.has(makeScalarKey(topP.partId, 'xMm')) && !topP.overrides?.xMm?.isOverridden) {
      const topHasDed = deductionsByPart.has(topP.partId);
      scalarStore.set(makeScalarKey(topP.partId, 'xMm'), topHasDed ? (tL - tR) / 2 : 0);
      scalarStore.set(makeScalarKey(topP.partId, 'yMm'), H - tTop / 2);
      if (!topHasDed && !topP.overrides?.widthMm?.isOverridden) {
        scalarStore.set(makeScalarKey(topP.partId, 'widthMm'), L);
      }
      if (!topP.overrides?.heightMm?.isOverridden) {
        scalarStore.set(makeScalarKey(topP.partId, 'heightMm'), D);
      }
    }
    if (botP && !lockedVars.has(makeScalarKey(botP.partId, 'xMm')) && !botP.overrides?.xMm?.isOverridden) {
      const botHasDed = deductionsByPart.has(botP.partId);
      scalarStore.set(makeScalarKey(botP.partId, 'xMm'), botHasDed ? (tL - tR) / 2 : 0);
      scalarStore.set(makeScalarKey(botP.partId, 'yMm'), tBot / 2);
      if (!botHasDed && !botP.overrides?.widthMm?.isOverridden) {
        scalarStore.set(makeScalarKey(botP.partId, 'widthMm'), L);
      }
      if (!botP.overrides?.heightMm?.isOverridden) {
        scalarStore.set(makeScalarKey(botP.partId, 'heightMm'), D);
      }
    }
    for (const p of workingParts) {
      if (p.semanticRole === 'SHELF' && !lockedVars.has(makeScalarKey(p.partId, 'xMm')) && !p.overrides?.xMm?.isOverridden) {
        scalarStore.set(makeScalarKey(p.partId, 'xMm'), (tL - tR) / 2);
      }
    }
  } else {
    // Propagate compile-time wall/top/bottom thickness overrides onto COFFEE_BAR / DECOR / ISLAND parts
    const leftP = workingParts.find(p => p.semanticRole === 'SIDE_LEFT');
    const rightP = workingParts.find(p => p.semanticRole === 'SIDE_RIGHT');
    const topP = workingParts.find(p => p.semanticRole === 'TOP');
    const botP = workingParts.find(p => p.semanticRole === 'BOTTOM');

    const newLeftT = leftP ? (scalarStore.get(makeScalarKey(leftP.partId, 'thicknessMm')) ?? leftP.dimsMm.thicknessMm) : 0;
    const newRightT = rightP ? (scalarStore.get(makeScalarKey(rightP.partId, 'thicknessMm')) ?? rightP.dimsMm.thicknessMm) : 0;
    const newTopT = topP ? (scalarStore.get(makeScalarKey(topP.partId, 'thicknessMm')) ?? topP.dimsMm.thicknessMm) : 0;
    const newBotT = botP ? (scalarStore.get(makeScalarKey(botP.partId, 'thicknessMm')) ?? botP.dimsMm.thicknessMm) : 0;

    const leftIsFixedWidthWall = origLeftWallKind === 'CURVED' || origLeftWallKind === 'VOLUMETRIC_COLUMN';
    const rightIsFixedWidthWall = origRightWallKind === 'CURVED' || origRightWallKind === 'VOLUMETRIC_COLUMN';
    const newLeftOcc = leftP ? (leftIsFixedWidthWall ? origLeftOcc : newLeftT) : 0;
    const newRightOcc = rightP ? (rightIsFixedWidthWall ? origRightOcc : newRightT) : 0;

    const occChanged =
      Math.abs(newLeftOcc - origLeftOcc) > 1e-4 ||
      Math.abs(newRightOcc - origRightOcc) > 1e-4 ||
      Math.abs(newTopT - origTopT) > 1e-4 ||
      Math.abs(newBotT - origBotT) > 1e-4;

    if (occChanged) {
      const canSet = (p: ParametricPart, field: 'widthMm' | 'heightMm' | 'xMm' | 'yMm') =>
        !lockedVars.has(makeScalarKey(p.partId, field)) && !p.overrides?.[field]?.isOverridden;

      const carcassLeftX = leftP
        ? origLeftX - (origLeftWallKind === 'VOLUMETRIC_COLUMN' ? origLeftT : origLeftOcc) / 2
        : -spec.overallDimsMm.lengthMm / 2;
      const carcassRightX = rightP
        ? origRightX + (origRightWallKind === 'VOLUMETRIC_COLUMN' ? origRightT : origRightOcc) / 2
        : spec.overallDimsMm.lengthMm / 2;
      const origInnerLeftX = carcassLeftX + origLeftOcc;
      const origInnerRightX = carcassRightX - origRightOcc;
      const origInnerW = Math.max(1, fromUm(toUm(origInnerRightX) - toUm(origInnerLeftX)));
      const origInnerCenterX = (origInnerLeftX + origInnerRightX) / 2;

      const newInnerLeftX = carcassLeftX + newLeftOcc;
      const newInnerRightX = carcassRightX - newRightOcc;
      const newInnerW = Math.max(1, fromUm(toUm(newInnerRightX) - toUm(newInnerLeftX)));
      const newInnerCenterX = (newInnerLeftX + newInnerRightX) / 2;
      const deltaW = fromUm(toUm(newInnerW) - toUm(origInnerW));

      if (leftP && !leftIsFixedWidthWall && canSet(leftP, 'xMm')) {
        scalarStore.set(makeScalarKey(leftP.partId, 'xMm'), carcassLeftX + newLeftOcc / 2);
      }
      if (rightP && !rightIsFixedWidthWall && canSet(rightP, 'xMm')) {
        scalarStore.set(makeScalarKey(rightP.partId, 'xMm'), carcassRightX - newRightOcc / 2);
      }

      if (topP && !deductionsByPart.has(topP.partId)) {
        if (canSet(topP, 'widthMm')) {
          scalarStore.set(makeScalarKey(topP.partId, 'widthMm'), newInnerW);
        }
        if (canSet(topP, 'xMm')) {
          scalarStore.set(makeScalarKey(topP.partId, 'xMm'), newInnerCenterX);
        }
        if (Math.abs(newTopT - origTopT) > 1e-4 && canSet(topP, 'yMm')) {
          const curY = scalarStore.get(makeScalarKey(topP.partId, 'yMm')) ?? topP.localTransformMm.yMm;
          scalarStore.set(makeScalarKey(topP.partId, 'yMm'), fromUm(toUm(curY) - Math.round(toUm(newTopT - origTopT) / 2)));
        }
      }

      if (botP && !deductionsByPart.has(botP.partId)) {
        if (canSet(botP, 'widthMm')) {
          scalarStore.set(makeScalarKey(botP.partId, 'widthMm'), newInnerW);
        }
        if (canSet(botP, 'xMm')) {
          scalarStore.set(makeScalarKey(botP.partId, 'xMm'), newInnerCenterX);
        }
        if (Math.abs(newBotT - origBotT) > 1e-4 && canSet(botP, 'yMm')) {
          const curY = scalarStore.get(makeScalarKey(botP.partId, 'yMm')) ?? botP.localTransformMm.yMm;
          scalarStore.set(makeScalarKey(botP.partId, 'yMm'), fromUm(toUm(curY) + Math.round(toUm(newBotT - origBotT) / 2)));
        }
      }

      for (const p of workingParts) {
        if (p.semanticRole === 'ARCH_FACIA') {
          if (canSet(p, 'widthMm')) scalarStore.set(makeScalarKey(p.partId, 'widthMm'), newInnerW);
          if (canSet(p, 'xMm')) scalarStore.set(makeScalarKey(p.partId, 'xMm'), newInnerCenterX);
        } else if (p.semanticRole === 'STEMWARE_RACK') {
          if (canSet(p, 'xMm')) {
            const curX = scalarStore.get(makeScalarKey(p.partId, 'xMm')) ?? p.localTransformMm.xMm;
            scalarStore.set(makeScalarKey(p.partId, 'xMm'), fromUm(toUm(curX) + toUm(newInnerCenterX - origInnerCenterX)));
          }
        } else if (p.semanticRole === 'BACK' && backPartsCount > 1 && spec.backPanel?.mode !== 'OVERLAY') {
          if (canSet(p, 'widthMm')) {
            const curW = scalarStore.get(makeScalarKey(p.partId, 'widthMm')) ?? p.dimsMm.widthMm;
            scalarStore.set(makeScalarKey(p.partId, 'widthMm'), Math.max(1, fromUm(toUm(curW) + toUm(deltaW))));
          }
          if (canSet(p, 'xMm')) {
            scalarStore.set(makeScalarKey(p.partId, 'xMm'), newInnerCenterX);
          }
        }
      }

      const fCfg = spec.furnitureConfig as {
        zones?: Array<{
          id: string;
          kind?: string;
          widthMode?: string;
          widthMm?: number;
          weight?: number;
          front?: string;
          leafCount?: number;
          drawerCount?: number;
          roomCutStepMm?: number;
          drawerSideGapMm?: number;
          doorOuterGapMm?: number;
          doorCenterGapMm?: number;
        }>;
        shelves?: Array<{
          id: string;
          zoneId?: string;
          startXMm?: number;
          endXMm?: number;
        }>;
      } | undefined;

      const zonesCfg = Array.isArray(fCfg?.zones) ? fCfg.zones : [];
      const zoneBounds = new Map<string, { widthMm: number; centerX: number }>();

      if (zonesCfg.length > 0) {
        const fixedZonesSum = zonesCfg
          .filter(z => z.widthMode === 'FIXED_MM')
          .reduce((acc, z) => acc + (Number(z.widthMm) || 0), 0);
        const flexWeightSum = zonesCfg
          .filter(z => z.widthMode !== 'FIXED_MM')
          .reduce((acc, z) => acc + (Number(z.weight) || 1), 0);
        const flexAvailableMm = Math.max(0, newInnerW - fixedZonesSum);
        let zoneCursorX = newInnerLeftX;

        for (const zone of zonesCfg) {
          const zoneW =
            zone.widthMode === 'FIXED_MM'
              ? (Number(zone.widthMm) || 300)
              : flexWeightSum > 0
                ? fromUm(Math.round(toUm(flexAvailableMm) * ((Number(zone.weight) || 1) / flexWeightSum)))
                : newInnerW / Math.max(1, zonesCfg.length);
          const zoneCenterX = zoneCursorX + zoneW / 2;
          zoneBounds.set(zone.id, { widthMm: zoneW, centerX: zoneCenterX });

          if (zone.front === 'DOOR' || zone.front === 'GLASS_DOOR') {
            const leafCount = Math.max(1, Number(zone.leafCount) || 1);
            const outerGap = Number(zone.doorOuterGapMm ?? 2);
            const centerGap = Number(zone.doorCenterGapMm ?? 2);
            const horizGaps = outerGap * 2 + Math.max(0, leafCount - 1) * centerGap;
            const splitW = distributeEqualSpan({
              totalSpanMm: zoneW,
              count: leafCount,
              gapsMm: horizGaps,
              stepQuantumMm: zone.roomCutStepMm ?? 1,
            });
            if (splitW.ok) {
              let leafCursor = zoneCursorX + outerGap;
              for (let l = 0; l < leafCount; l++) {
                const leafW = splitW.partsMm[l]!;
                const doorPart = partMap.get(`part-zone-${zone.id}-door-${l + 1}`);
                if (doorPart) {
                  if (canSet(doorPart, 'widthMm')) {
                    scalarStore.set(makeScalarKey(doorPart.partId, 'widthMm'), leafW);
                  }
                  if (canSet(doorPart, 'xMm')) {
                    scalarStore.set(makeScalarKey(doorPart.partId, 'xMm'), leafCursor + leafW / 2);
                  }
                }
                leafCursor += leafW + centerGap;
              }
            }
          }

          const drawerCount =
            (zone.drawerCount ?? 0) > 0
              ? Number(zone.drawerCount)
              : zone.kind === 'DRAWER_STACK'
                ? 2
                : 0;
          if (drawerCount > 0) {
            const boxW = Math.max(80, zoneW - 26);
            const drFrontW = Math.max(80, zoneW - 2 * (zone.drawerSideGapMm ?? 2));
            for (let dr = 0; dr < drawerCount; dr++) {
              const prefix = `part-zone-${zone.id}-drawer-${dr + 1}`;
              const frontP = partMap.get(`${prefix}-front`);
              const sideLP = partMap.get(`${prefix}-side-left`);
              const sideRP = partMap.get(`${prefix}-side-right`);
              const backP = partMap.get(`${prefix}-back`);
              const botDrawerP = partMap.get(`${prefix}-bottom`);
              const slidesP = partMap.get(`${prefix}-slides`);

              if (frontP) {
                if (canSet(frontP, 'widthMm')) scalarStore.set(makeScalarKey(frontP.partId, 'widthMm'), drFrontW);
                if (canSet(frontP, 'xMm')) scalarStore.set(makeScalarKey(frontP.partId, 'xMm'), zoneCenterX);
              }
              if (sideLP && canSet(sideLP, 'xMm')) {
                scalarStore.set(makeScalarKey(sideLP.partId, 'xMm'), zoneCenterX - boxW / 2 + 8);
              }
              if (sideRP && canSet(sideRP, 'xMm')) {
                scalarStore.set(makeScalarKey(sideRP.partId, 'xMm'), zoneCenterX + boxW / 2 - 8);
              }
              if (backP) {
                if (canSet(backP, 'widthMm')) scalarStore.set(makeScalarKey(backP.partId, 'widthMm'), Math.max(40, boxW - 32));
                if (canSet(backP, 'xMm')) scalarStore.set(makeScalarKey(backP.partId, 'xMm'), zoneCenterX);
              }
              if (botDrawerP) {
                if (canSet(botDrawerP, 'widthMm')) scalarStore.set(makeScalarKey(botDrawerP.partId, 'widthMm'), Math.max(40, boxW - 20));
                if (canSet(botDrawerP, 'xMm')) scalarStore.set(makeScalarKey(botDrawerP.partId, 'xMm'), zoneCenterX);
              }
              if (slidesP && canSet(slidesP, 'xMm')) {
                scalarStore.set(makeScalarKey(slidesP.partId, 'xMm'), zoneCenterX);
              }
            }
          }

          zoneCursorX += zoneW;
        }
      }

      const shelvesCfg = Array.isArray(fCfg?.shelves) ? fCfg.shelves : [];
      const shelfCfgById = new Map(shelvesCfg.map(s => [`part-shelf-${s.id}`, s]));
      for (const p of workingParts) {
        if (p.semanticRole !== 'SHELF' && p.semanticRole !== 'FLOATING_SHELF') continue;
        const shCfg = shelfCfgById.get(p.partId);
        if (shCfg?.zoneId && zoneBounds.has(shCfg.zoneId)) {
          const zb = zoneBounds.get(shCfg.zoneId)!;
          if (canSet(p, 'widthMm')) scalarStore.set(makeScalarKey(p.partId, 'widthMm'), zb.widthMm);
          if (canSet(p, 'xMm')) scalarStore.set(makeScalarKey(p.partId, 'xMm'), zb.centerX);
        } else if (shCfg && shCfg.startXMm !== undefined && shCfg.endXMm !== undefined) {
          if (canSet(p, 'xMm')) {
            const spanW = Math.max(20, shCfg.endXMm - shCfg.startXMm);
            scalarStore.set(makeScalarKey(p.partId, 'xMm'), newInnerLeftX + shCfg.startXMm + spanW / 2);
          }
        } else if (!shCfg || (!shCfg.zoneId && shCfg.startXMm === undefined)) {
          const curW = scalarStore.get(makeScalarKey(p.partId, 'widthMm')) ?? p.dimsMm.widthMm;
          if (Math.abs(curW - origInnerW) <= 0.5) {
            if (canSet(p, 'widthMm')) scalarStore.set(makeScalarKey(p.partId, 'widthMm'), newInnerW);
            if (canSet(p, 'xMm')) scalarStore.set(makeScalarKey(p.partId, 'xMm'), newInnerCenterX);
          }
        }
      }
    }
  }

  // Reconcile BACK panel (single & split) vertical bounds AFTER TOP/BOTTOM thickness & Y propagation (`Bug 2A`)
  if (backCfg && backCfg.mode !== 'NONE' && backCfg.mode !== 'OVERLAY') {
    const topP = workingParts.find(p => p.semanticRole === 'TOP');
    const botP = workingParts.find(p => p.semanticRole === 'BOTTOM');
    const backParts = workingParts.filter(p => p.semanticRole === 'BACK');
    if (topP && botP && backParts.length > 0) {
      const canSetBack = (p: ParametricPart, field: 'heightMm' | 'yMm' | 'zMm') =>
        !lockedVars.has(makeScalarKey(p.partId, field)) && !p.overrides?.[field]?.isOverridden;
      const finalTopY = scalarStore.get(makeScalarKey(topP.partId, 'yMm')) ?? topP.localTransformMm.yMm;
      const finalTopT = scalarStore.get(makeScalarKey(topP.partId, 'thicknessMm')) ?? topP.dimsMm.thicknessMm;
      const finalBotY = scalarStore.get(makeScalarKey(botP.partId, 'yMm')) ?? botP.localTransformMm.yMm;
      const finalBotT = scalarStore.get(makeScalarKey(botP.partId, 'thicknessMm')) ?? botP.dimsMm.thicknessMm;

      const topBottomEdgeY = finalTopY - finalTopT / 2;
      const botTopEdgeY = finalBotY + finalBotT / 2;
      const eng = backCfg.mode === 'GROOVED' ? (backCfg.grooveEngagementMm ?? 6) : 0;

      if (backParts.length === 1) {
        const bp = backParts[0]!;
        const freeH = Math.max(1, fromUm(toUm(topBottomEdgeY) - toUm(botTopEdgeY)));
        const nextBackH = backCfg.heightMm ?? fromUm(toUm(freeH) + 2 * toUm(eng));
        const nextBackY = (botTopEdgeY + topBottomEdgeY) / 2;
        if (!backCfg.heightMm && canSetBack(bp, 'heightMm')) {
          scalarStore.set(makeScalarKey(bp.partId, 'heightMm'), nextBackH);
        }
        if (canSetBack(bp, 'yMm')) {
          scalarStore.set(makeScalarKey(bp.partId, 'yMm'), nextBackY);
        }
      } else {
        const sortedBacks = [...backParts].sort(
          (a, b) =>
            (scalarStore.get(makeScalarKey(a.partId, 'yMm')) ?? a.localTransformMm.yMm) -
            (scalarStore.get(makeScalarKey(b.partId, 'yMm')) ?? b.localTransformMm.yMm),
        );
        const lower = sortedBacks[0]!;
        const upper = sortedBacks[sortedBacks.length - 1]!;
        const lowerCurY = scalarStore.get(makeScalarKey(lower.partId, 'yMm')) ?? lower.localTransformMm.yMm;
        const lowerCurH = scalarStore.get(makeScalarKey(lower.partId, 'heightMm')) ?? lower.dimsMm.heightMm;
        const rawSplitY = lowerCurY + lowerCurH / 2;
        const splitY = Math.min(topBottomEdgeY - 20, Math.max(botTopEdgeY + 20, rawSplitY));

        const lowerOuterY = botTopEdgeY - eng;
        const upperOuterY = topBottomEdgeY + eng;
        const lowerH = Math.max(1, fromUm(toUm(splitY) - toUm(lowerOuterY)));
        const upperH = Math.max(1, fromUm(toUm(upperOuterY) - toUm(splitY)));

        if (canSetBack(lower, 'heightMm')) scalarStore.set(makeScalarKey(lower.partId, 'heightMm'), lowerH);
        if (canSetBack(lower, 'yMm')) scalarStore.set(makeScalarKey(lower.partId, 'yMm'), (lowerOuterY + splitY) / 2);
        if (canSetBack(upper, 'heightMm')) scalarStore.set(makeScalarKey(upper.partId, 'heightMm'), upperH);
        if (canSetBack(upper, 'yMm')) scalarStore.set(makeScalarKey(upper.partId, 'yMm'), (splitY + upperOuterY) / 2);

        for (const bp of sortedBacks) {
          const newBackT = scalarStore.get(makeScalarKey(bp.partId, 'thicknessMm')) ?? bp.dimsMm.thicknessMm;
          if (origBackT > 0 && Math.abs(newBackT - origBackT) > 1e-4 && canSetBack(bp, 'zMm')) {
            const curZ = scalarStore.get(makeScalarKey(bp.partId, 'zMm')) ?? bp.localTransformMm.zMm;
            scalarStore.set(makeScalarKey(bp.partId, 'zMm'), fromUm(toUm(curZ) + Math.round(toUm(newBackT - origBackT) / 2)));
          }
        }
      }
    }
  }

  // 3. Build constraint DAG & check for true scalar cycles
  const enabledConstraints = spec.constraints.filter(c => c.enabled !== false);
  const constraintByTargetVar = new Map<ScalarVarKey, ParametricConstraint[]>();

  for (const c of enabledConstraints) {
    const targetPart = partMap.get(c.targetPartId);
    if (!targetPart) {
      issues.push({
        code: 'MISSING_REFERENCE_PART',
        severity: 'BLOCKED',
        message: `Constraint "${c.constraintId}" targets missing part "${c.targetPartId}".`,
        anchor: { partId: c.targetPartId, field: 'constraints' },
      });
      continue;
    }

    const refIds = [
      ...(c.referencePartId ? [c.referencePartId] : []),
      ...(c.referencePartIds ?? []),
    ];
    let missingRef = false;
    for (const rid of refIds) {
      if (!partMap.has(rid)) {
        issues.push({
          code: 'MISSING_REFERENCE_PART',
          severity: 'BLOCKED',
          message: `Constraint "${c.constraintId}" on "${targetPart.label}" references missing part "${rid}".`,
          anchor: { partId: targetPart.partId, field: 'constraints' },
        });
        missingRef = true;
      }
    }
    if (missingRef) continue;

    if (c.targetPartIds) {
      let missingTarget = false;
      for (const tid of c.targetPartIds) {
        if (!partMap.has(tid)) {
          issues.push({
            code: 'MISSING_REFERENCE_PART',
            severity: 'BLOCKED',
            message: `EQUAL_SPLIT constraint "${c.constraintId}" references missing target part "${tid}".`,
            anchor: { partId: tid, field: 'constraints' },
          });
          missingTarget = true;
        }
      }
      if (missingTarget) continue;
    }

    const rawVar =
      c.targetVar ??
      (c.axis === 'Y' ? 'yMm' : c.axis === 'Z' ? 'zMm' : c.kind === 'FIXED_DIM' ? 'widthMm' : 'xMm');
    const axisVar: 'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm' =
      rawVar === 'depthMm' ? 'heightMm' : rawVar;

    const tIds = c.kind === 'EQUAL_SPLIT' && c.targetPartIds?.length ? c.targetPartIds : [c.targetPartId];
    for (const tid of tIds) {
      const targetNode = makeScalarKey(tid, axisVar);
      ensureNode(targetNode);
      const list = constraintByTargetVar.get(targetNode) ?? [];
      list.push(c);
      constraintByTargetVar.set(targetNode, list);

      for (const rid of refIds) {
        const refVar: typeof axisVar =
          c.kind === 'GAP_BETWEEN' || c.kind === 'EDGE_OFFSET' || c.kind === 'ALIGN'
            ? axisVar
            : 'widthMm';
        addEdge(makeScalarKey(rid, refVar), targetNode);
      }
    }
  }

  // Topological sort on scalar variable DAG
  const queue: ScalarVarKey[] = [];
  const inDegCopy = new Map(inDegree);
  for (const [node, deg] of inDegCopy.entries()) {
    if (deg === 0) queue.push(node);
  }
  const dependencyOrder: string[] = [];
  const visited = new Set<ScalarVarKey>();

  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited.add(curr);
    dependencyOrder.push(curr);
    for (const next of dagEdges.get(curr) ?? []) {
      const nd = (inDegCopy.get(next) ?? 0) - 1;
      inDegCopy.set(next, nd);
      if (nd === 0) queue.push(next);
    }
  }

  if (visited.size < dagEdges.size) {
    // True scalar cycle detected: identify two involved parts
    const cycleNodes = Array.from(dagEdges.keys()).filter(k => !visited.has(k));
    const firstNode = cycleNodes[0]!;
    const firstPartId = firstNode.split(':')[0]!;
    const firstPart = partMap.get(firstPartId);
    let secondPart: ParametricPart | undefined;
    for (const k of cycleNodes) {
      const pid = k.split(':')[0]!;
      if (pid !== firstPartId) {
        secondPart = partMap.get(pid);
        break;
      }
    }
    const partA = firstPart ?? { partId: firstPartId, label: firstPartId };
    const partB = secondPart ?? partA;
    issues.push(
      makeJointIssue(
        'CONSTRAINT_CYCLE',
        'BLOCKED',
        `Unresolvable constraint cycle detected between "${partA.label}" and "${partB.label}".`,
        partA,
        partB,
        'constraints',
      ),
    );
  }

  // 4. Evaluate constraints in deterministic topological order
  const evaluatedEqualSplitIds = new Set<string>();
  const applyValue = (
    partIdStr: string,
    varName: 'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm',
    newVal: number,
    constraint: ParametricConstraint,
  ) => {
    const key = makeScalarKey(partIdStr, varName);
    const part = partMap.get(partIdStr)!;
    if (!Number.isFinite(newVal)) {
      issues.push({
        code: 'NEGATIVE_OR_ZERO_DIMENSION',
        severity: 'BLOCKED',
        message: `Constraint "${constraint.constraintId}" on "${part.label}" produced non-finite value (${newVal}).`,
        anchor: { partId: part.partId, field: varName },
      });
      return;
    }
    if ((varName === 'widthMm' || varName === 'heightMm' || varName === 'thicknessMm') && newVal <= 0) {
      issues.push({
        code: 'NEGATIVE_OR_ZERO_DIMENSION',
        severity: 'BLOCKED',
        message: `Constraint "${constraint.constraintId}" on "${part.label}" produced non-positive ${varName} (${newVal}mm).`,
        anchor: { partId: part.partId, field: varName },
      });
      return;
    }
    const currVal = scalarStore.get(key) ?? 0;
    if (lockedVars.has(key) && Math.abs(currVal - newVal) > 0.001) {
      const refPart = constraint.referencePartId ? partMap.get(constraint.referencePartId) : undefined;
      issues.push(
        makeJointIssue(
          'LOCK_CONFLICT',
          'BLOCKED',
          `Locked part "${part.label}" (${varName}=${currVal}mm) cannot be overwritten to ${newVal}mm by constraint "${constraint.constraintId}".`,
          part,
          refPart,
          varName,
        ),
      );
      return;
    }
    scalarStore.set(key, fromUm(toUm(newVal)));
  };

  for (const node of dependencyOrder) {
    const constraints = constraintByTargetVar.get(node as ScalarVarKey);
    if (!constraints) continue;
    const [targetPartId, varName] = node.split(':') as [string, 'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm'];

    for (const c of constraints) {
      if (c.kind === 'FIXED_DIM' || c.kind === 'MANUAL_POS') {
        if (c.valueMm !== undefined) {
          applyValue(targetPartId, varName, c.valueMm, c);
        }
      } else if (c.kind === 'EDGE_OFFSET') {
        const refPart = c.referencePartId ? partMap.get(c.referencePartId) : undefined;
        const offset = c.valueMm ?? 0;
        if (refPart) {
          const refVal = scalarStore.get(makeScalarKey(refPart.partId, varName)) ?? 0;
          applyValue(targetPartId, varName, refVal + offset, c);
        } else {
          applyValue(targetPartId, varName, offset, c);
        }
      } else if (c.kind === 'ALIGN') {
        const refPart = c.referencePartId ? partMap.get(c.referencePartId) : undefined;
        if (refPart) {
          const refPos = scalarStore.get(makeScalarKey(refPart.partId, varName)) ?? 0;
          applyValue(targetPartId, varName, refPos + (c.valueMm ?? 0), c);
        }
      } else if (c.kind === 'GAP_BETWEEN') {
        const refPart = c.referencePartId ? partMap.get(c.referencePartId) : undefined;
        const targetPart = partMap.get(targetPartId)!;
        if (refPart) {
          const refBox = getWorldBoxDims({
            ...refPart,
            dimsMm: {
              widthMm: scalarStore.get(makeScalarKey(refPart.partId, 'widthMm')) ?? refPart.dimsMm.widthMm,
              heightMm: scalarStore.get(makeScalarKey(refPart.partId, 'heightMm')) ?? refPart.dimsMm.heightMm,
              thicknessMm: scalarStore.get(makeScalarKey(refPart.partId, 'thicknessMm')) ?? refPart.dimsMm.thicknessMm,
            },
          });
          const targetBox = getWorldBoxDims({
            ...targetPart,
            dimsMm: {
              widthMm: scalarStore.get(makeScalarKey(targetPart.partId, 'widthMm')) ?? targetPart.dimsMm.widthMm,
              heightMm: scalarStore.get(makeScalarKey(targetPart.partId, 'heightMm')) ?? targetPart.dimsMm.heightMm,
              thicknessMm: scalarStore.get(makeScalarKey(targetPart.partId, 'thicknessMm')) ?? targetPart.dimsMm.thicknessMm,
            },
          });
          const refCenter = scalarStore.get(makeScalarKey(refPart.partId, varName)) ?? 0;
          const refHalf = varName === 'yMm' ? refBox.heightMm / 2 : varName === 'zMm' ? refBox.depthMm / 2 : refBox.widthMm / 2;
          const targetHalf = varName === 'yMm' ? targetBox.heightMm / 2 : varName === 'zMm' ? targetBox.depthMm / 2 : targetBox.widthMm / 2;
          const gap = c.valueMm ?? 0;
          applyValue(targetPartId, varName, refCenter + refHalf + gap + targetHalf, c);
        }
      } else if (c.kind === 'EQUAL_SPLIT') {
        if (evaluatedEqualSplitIds.has(c.constraintId)) continue;
        evaluatedEqualSplitIds.add(c.constraintId);
        const ids = c.targetPartIds && c.targetPartIds.length > 0 ? c.targetPartIds : [targetPartId];
        const totalSpan = c.valueMm ?? spec.overallDimsMm.lengthMm;
        const splitRes = distributeEqualSpan({
          totalSpanMm: totalSpan,
          count: ids.length,
          gapsMm: c.gapsMm ?? 0,
          stepQuantumMm: c.stepQuantumMm ?? 1,
        });
        if (!splitRes.ok) {
          issues.push({
            code: splitRes.code,
            severity: 'BLOCKED',
            message: splitRes.message,
            anchor: { partId: targetPartId, field: varName },
          });
        } else {
          for (let i = 0; i < ids.length; i++) {
            applyValue(ids[i]!, varName, splitRes.partsMm[i]!, c);
          }
        }
      }
    }
  }

  // Also run any EQUAL_SPLIT constraints not reached in DAG (e.g., no incoming edges)
  for (const c of enabledConstraints) {
    if (c.kind !== 'EQUAL_SPLIT' || evaluatedEqualSplitIds.has(c.constraintId)) continue;
    evaluatedEqualSplitIds.add(c.constraintId);
    const rawVar = c.targetVar ?? 'widthMm';
    const varName: 'widthMm' | 'heightMm' | 'thicknessMm' | 'xMm' | 'yMm' | 'zMm' =
      rawVar === 'depthMm' ? 'heightMm' : rawVar;
    const ids = c.targetPartIds && c.targetPartIds.length > 0 ? c.targetPartIds : [c.targetPartId];
    if (ids.some(id => !partMap.has(id))) continue;
    const totalSpan = c.valueMm ?? spec.overallDimsMm.lengthMm;
    const splitRes = distributeEqualSpan({
      totalSpanMm: totalSpan,
      count: ids.length,
      gapsMm: c.gapsMm ?? 0,
      stepQuantumMm: c.stepQuantumMm ?? 1,
    });
    if (!splitRes.ok) {
      issues.push({
        code: splitRes.code,
        severity: 'BLOCKED',
        message: splitRes.message,
        anchor: { partId: ids[0]!, field: varName },
      });
    } else {
      for (let i = 0; i < ids.length; i++) {
        applyValue(ids[i]!, varName, splitRes.partsMm[i]!, c);
      }
    }
  }

  // 5. Commit solved scalars into SolvedParametricPart[] and validate bounds
  const solvedParts: SolvedParametricPart[] = workingParts.map(p => {
    const widthMm = scalarStore.get(makeScalarKey(p.partId, 'widthMm')) ?? p.dimsMm.widthMm;
    const heightMm = scalarStore.get(makeScalarKey(p.partId, 'heightMm')) ?? p.dimsMm.heightMm;
    const thicknessMm = scalarStore.get(makeScalarKey(p.partId, 'thicknessMm')) ?? p.dimsMm.thicknessMm;
    const xMm = scalarStore.get(makeScalarKey(p.partId, 'xMm')) ?? p.localTransformMm.xMm;
    const yMm = scalarStore.get(makeScalarKey(p.partId, 'yMm')) ?? p.localTransformMm.yMm;
    const zMm = scalarStore.get(makeScalarKey(p.partId, 'zMm')) ?? p.localTransformMm.zMm;

    if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0 || !Number.isFinite(thicknessMm) || thicknessMm <= 0) {
      issues.push({
        code: 'NEGATIVE_OR_ZERO_DIMENSION',
        severity: 'BLOCKED',
        message: `Part "${p.label}" resolved to invalid dimensions (${widthMm}x${heightMm}x${thicknessMm}mm).`,
        anchor: { partId: p.partId, field: 'dimsMm' },
      });
    }

    const updatedPart: ParametricPart = {
      ...p,
      dimsMm: { widthMm, heightMm, thicknessMm },
      localTransformMm: {
        ...p.localTransformMm,
        xMm,
        yMm,
        zMm,
      },
    };
    const worldBoxDimsMm = getWorldBoxDims(updatedPart);
    const layer = layerMap.get(p.layerId);
    const tRes = thicknessResolutionMap.get(p.partId) ?? { value: thicknessMm, source: 'DEFAULT' as const };

    return {
      ...updatedPart,
      worldBoxDimsMm,
      computedFinishedDimsMm: { widthMm, heightMm },
      effectiveThicknessMm: thicknessMm,
      computedElevationFromFloorMm: fromUm(toUm(yMm - worldBoxDimsMm.heightMm / 2)),
      layerVisible: layer ? layer.visible : true,
      layerLocked: layer ? layer.locked : false,
      thicknessSource: tRes.source,
    };
  });

  for (const door of solvedParts) {
    const space = door.metadata?.boardDoorSpace as
      {bottom:number;top:number;below?:string;above?:string} | undefined;
    if (!space) continue;
    const below = space.below && solvedParts.find(p=>p.partKey===space.below);
    const above = space.above && solvedParts.find(p=>p.partKey===space.above);
    const y = door.localTransformMm.yMm, h = door.worldBoxDimsMm.heightMm;
    const bottom = below ? below.localTransformMm.yMm + below.worldBoxDimsMm.heightMm/2 : space.bottom;
    const top = above ? above.localTransformMm.yMm - above.worldBoxDimsMm.heightMm/2 : space.top;
    if ((space.below && !below) || (space.above && !above) ||
        y-h/2 < bottom-0.001 || y+h/2 > top+0.001) {
      issues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',anchor:{partId:door.partId,field:'boardDoorOpening'},
        message:'فضای درب تغییر کرده است. طبقات بالا و پایین و ارتفاع درب را بررسی کنید.'});
    }
  }

  // A fixed shelf must continue to fit after its cabinet is rebuilt.
  for (const shelf of solvedParts) {
    const space = shelf.metadata?.boardShelfSpace as
      {centerX:number;span:number;innerBase:number;ceiling:number;frontZ:number;usableDepth:number} | undefined;
    if (!space) continue;
    const {xMm:x,yMm:y,zMm:z} = shelf.localTransformMm;
    const {widthMm:w,heightMm:h,depthMm:d} = shelf.worldBoxDimsMm;
    if (Math.abs(x-space.centerX) + w/2 > space.span/2 + 0.001 ||
        y-h/2 < space.innerBase-0.001 || y+h/2 > space.ceiling+0.001 ||
        z+d/2 > space.frontZ+0.001 || z-d/2 < space.frontZ-space.usableDepth-0.001) {
      issues.push({code:'INVALID_DIMENSIONS',severity:'BLOCKED',anchor:{partId:shelf.partId,field:'boardShelfFits'},
        message: 'ابعاد یا موقعیت «' + shelf.label + '» از فضای مفید دهانه خارج می‌شود.'});
    }
  }

  // 6. Optional 3D physical collision check between independent sibling parts
  if (options?.checkCollisions) {
    const jointedPairs = new Set<string>();
    for (const j of spec.joints) {
      jointedPairs.add(`${j.partAId}|${j.partBId}`);
      jointedPairs.add(`${j.partBId}|${j.partAId}`);
    }
    const buildParts = solvedParts.filter(p => !p.visibilityFlags.excludeFromBuild && !p.isHardwareAccessory);
    const isSameDrawerJoinery = (a: SolvedParametricPart, b: SolvedParametricPart) => {
      if (!a.semanticRole.startsWith('DRAWER_') || !b.semanticRole.startsWith('DRAWER_')) return false;
      const prefixA = a.partId.replace(/-(front|side-left|side-right|back|bottom|slides)$/, '');
      const prefixB = b.partId.replace(/-(front|side-left|side-right|back|bottom|slides)$/, '');
      return prefixA === prefixB;
    };
    for (let i = 0; i < buildParts.length; i++) {
      for (let k = i + 1; k < buildParts.length; k++) {
        const a = buildParts[i]!;
        const b = buildParts[k]!;
        if (jointedPairs.has(`${a.partId}|${b.partId}`)) continue;
        // Skip grooved back panel vs carcass parts
        if ((a.semanticRole === 'BACK' || b.semanticRole === 'BACK') && spec.backPanel?.mode === 'GROOVED') {
          continue;
        }
        // Skip intentional furniture joinery pairs (fascia vs top, divider dado vs horizontal boards, drawer box joinery)
        if (spec.assemblyKind !== 'CARCASS') {
          const roles = new Set([a.semanticRole, b.semanticRole]);
          if (roles.has('ARCH_FACIA') && (roles.has('TOP') || roles.has('SIDE_LEFT') || roles.has('SIDE_RIGHT'))) {
            continue;
          }
          if (roles.has('DIVIDER') && (roles.has('SHELF') || roles.has('FLOATING_SHELF') || roles.has('TOP') || roles.has('BOTTOM'))) {
            continue;
          }
          if (roles.has('BOTTOM') && (a.semanticRole.startsWith('DRAWER_') || b.semanticRole.startsWith('DRAWER_'))) {
            continue;
          }
          if (isSameDrawerJoinery(a, b)) {
            continue;
          }
        }
        const overlaps = isBoxOverlap3D(
          {
            xMm: a.localTransformMm.xMm,
            yMm: a.localTransformMm.yMm,
            zMm: a.localTransformMm.zMm,
            w: a.worldBoxDimsMm.widthMm,
            h: a.worldBoxDimsMm.heightMm,
            d: a.worldBoxDimsMm.depthMm,
          },
          {
            xMm: b.localTransformMm.xMm,
            yMm: b.localTransformMm.yMm,
            zMm: b.localTransformMm.zMm,
            w: b.worldBoxDimsMm.widthMm,
            h: b.worldBoxDimsMm.heightMm,
            d: b.worldBoxDimsMm.depthMm,
          },
          0.5,
        );
        if (overlaps) {
          issues.push(
            makeJointIssue(
              'PART_COLLISION',
              'BLOCKED',
              `Physical 3D collision between "${a.label}" and "${b.label}".`,
              a,
              b,
              'localTransformMm',
            ),
          );
        }
      }
    }
  }

  // Compute carcass inner span summary
  const leftPart = solvedParts.find(p => p.semanticRole === 'SIDE_LEFT');
  const rightPart = solvedParts.find(p => p.semanticRole === 'SIDE_RIGHT');
  const topPart = solvedParts.find(p => p.semanticRole === 'TOP');
  const bottomPart = solvedParts.find(p => p.semanticRole === 'BOTTOM');

  const leftOccupiedMm =
    leftPart &&
    (leftPart.metadata?.wallKind === 'CURVED' || leftPart.metadata?.wallKind === 'VOLUMETRIC_COLUMN') &&
    typeof leftPart.metadata?.occupiedWidthMm === 'number'
      ? leftPart.metadata.occupiedWidthMm
      : (leftPart?.dimsMm.thicknessMm ?? 0);
  const rightOccupiedMm =
    rightPart &&
    (rightPart.metadata?.wallKind === 'CURVED' || rightPart.metadata?.wallKind === 'VOLUMETRIC_COLUMN') &&
    typeof rightPart.metadata?.occupiedWidthMm === 'number'
      ? rightPart.metadata.occupiedWidthMm
      : (rightPart?.dimsMm.thicknessMm ?? 0);

  const innerW = fromUm(
    toUm(spec.overallDimsMm.lengthMm) -
      toUm(leftOccupiedMm) -
      toUm(rightOccupiedMm),
  );
  const innerH = fromUm(
    toUm(spec.overallDimsMm.heightMm) -
      toUm(topPart?.dimsMm.thicknessMm ?? 0) -
      toUm(bottomPart?.dimsMm.thicknessMm ?? 0),
  );
  const backPart = solvedParts.find(p => p.semanticRole === 'BACK');
  const innerD = fromUm(
    toUm(spec.overallDimsMm.depthMm) -
      (spec.backPanel?.mode === 'INSET' || spec.backPanel?.mode === 'GROOVED'
        ? toUm(backPart?.dimsMm.thicknessMm ?? 0)
        : 0),
  );

  const solvedScalarVars: Record<string, number> = {};
  for (const [k, v] of scalarStore.entries()) {
    solvedScalarVars[k] = v;
  }

  const status: DfmStatus = issues.some(i => i.severity === 'BLOCKED')
    ? 'BLOCKED'
    : issues.length > 0
      ? 'WARNING'
      : 'OK';

  const solvedSpec: ParametricAssemblySpec = {
    ...spec,
    layers,
    parts: solvedParts.map(sp => ({
      partId: sp.partId,
      partKey: sp.partKey,
      label: sp.label,
      semanticRole: sp.semanticRole,
      layerId: sp.layerId,
      orientation: sp.orientation,
      dimsMm: sp.dimsMm,
      localTransformMm: sp.localTransformMm,
      ...(sp.materialId ? { materialId: sp.materialId } : {}),
      ...(sp.materialType ? { materialType: sp.materialType } : {}),
      ...(sp.materialRole ? { materialRole: sp.materialRole } : {}),
      ...(sp.finish ? { finish: sp.finish } : {}),
      ...(sp.grainDirection ? { grainDirection: sp.grainDirection } : {}),
      ...(sp.edgeBandsMm ? { edgeBandsMm: sp.edgeBandsMm } : {}),
      ...(sp.pressOversizePerSideMm !== undefined ? { pressOversizePerSideMm: sp.pressOversizePerSideMm } : {}),
      ...(sp.cncTrimOversizePerSideMm !== undefined ? { cncTrimOversizePerSideMm: sp.cncTrimOversizePerSideMm } : {}),
      ...(sp.ignoreUnderMm !== undefined ? { ignoreUnderMm: sp.ignoreUnderMm } : {}),
      ...(sp.requiresVacuum !== undefined ? { requiresVacuum: sp.requiresVacuum } : {}),
      ...(sp.requiresCnc !== undefined ? { requiresCnc: sp.requiresCnc } : {}),
      ...(sp.sheetNestable !== undefined ? { sheetNestable: sp.sheetNestable } : {}),
      ...(sp.materialCostExempt !== undefined ? { materialCostExempt: sp.materialCostExempt } : {}),
      ...(sp.isHardwareAccessory !== undefined ? { isHardwareAccessory: sp.isHardwareAccessory } : {}),
      ...(sp.isGlass !== undefined ? { isGlass: sp.isGlass } : {}),
      ...(sp.sku ? { sku: sp.sku } : {}),
      ...(sp.sheetId ? { sheetId: sp.sheetId } : {}),
      ...(sp.cncBedId ? { cncBedId: sp.cncBedId } : {}),
      visibilityFlags: sp.visibilityFlags,
      locked: sp.locked,
      ...(sp.overrides ? { overrides: sp.overrides } : {}),
      faces: sp.faces,
      ...(sp.metadata ? { metadata: sp.metadata } : {}),
    })),
    ...(overrideConflicts.length > 0 ? { overrideConflicts } : {}),
  };

  return {
    status,
    issues,
    spec: solvedSpec,
    parts: solvedParts,
    layers,
    jointCrossSections,
    overrideConflicts,
    innerSpanMm: {
      widthMm: innerW,
      heightMm: innerH,
      depthMm: innerD,
    },
    solvedScalarVars,
    dependencyOrder,
    lastValidSpec: status !== 'BLOCKED' ? solvedSpec : options?.lastValidSpec,
  };
}

// ============================================================================
// Carcass Box Builder (Supports T01, T02, T03, T04, T07, T08)
// ============================================================================

export interface CreateCarcassAssemblyInput {
  partName?: string;
  lengthMm: number;
  depthMm: number;
  heightMm: number;
  leftWallThicknessMm?: number;
  rightWallThicknessMm?: number;
  topPanelThicknessMm?: number;
  bottomPanelThicknessMm?: number;
  shelfThicknessMm?: number;
  shelfDepthMm?: number;
  shelfCount?: number;
  shelfClearancePerSideMm?: number;
  topBottomSpanMode?: 'BETWEEN_SIDES' | 'FULL_WIDTH';
  inheritThicknessesFromProject?: boolean;
  backPanel?: BackPanelConfig;
  materialId?: string;
  materialType?: string;
  substructureMaterialId?: string;
  substructureMaterialType?: string;
  finish?: string;
  sheetId?: string;
  cncBedId?: string;
}

export function createCarcassAssemblySpec(input: CreateCarcassAssemblyInput): ParametricAssemblySpec {
  const L = input.lengthMm;
  const D = input.depthMm;
  const H = input.heightMm;
  const tL = input.leftWallThicknessMm ?? 18;
  const tR = input.rightWallThicknessMm ?? 18;
  const tTop = input.topPanelThicknessMm ?? 18;
  const tBot = input.bottomPanelThicknessMm ?? 18;
  const tShelf = input.shelfThicknessMm ?? 18;
  const shelfDepth = input.shelfDepthMm ?? D;
  const shelfCount = input.shelfCount ?? 1;
  const shelfClearance = input.shelfClearancePerSideMm ?? 0;
  const spanMode = input.topBottomSpanMode ?? 'BETWEEN_SIDES';

  const parts: ParametricPart[] = [];
  const joints: PartJointRelation[] = [];
  const constraints: ParametricConstraint[] = [];

  const commonMat = {
    ...(input.materialId ? { materialId: input.materialId } : {}),
    ...(input.materialType ? { materialType: input.materialType } : {}),
    ...(input.finish ? { finish: input.finish } : {}),
    ...(input.sheetId ? { sheetId: input.sheetId } : {}),
    ...(input.cncBedId ? { cncBedId: input.cncBedId } : {}),
  };

  // Sides: when BETWEEN_SIDES, sides are full height H; when FULL_WIDTH, top/bottom are full width L and sides are between them
  const sideHeight = spanMode === 'BETWEEN_SIDES' ? H : fromUm(toUm(H) - toUm(tTop) - toUm(tBot));
  const sideYCenter = spanMode === 'BETWEEN_SIDES' ? H / 2 : tBot + sideHeight / 2;

  parts.push({
    partId: 'part-side-left',
    partKey: 'side-left',
    label: 'دیواره چپ',
    semanticRole: 'SIDE_LEFT',
    layerId: 'layer-structure',
    orientation: 'VERTICAL_SIDE',
    dimsMm: { widthMm: sideHeight, heightMm: D, thicknessMm: tL },
    localTransformMm: {
      xMm: -L / 2 + tL / 2,
      yMm: sideYCenter,
      zMm: 0,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  parts.push({
    partId: 'part-side-right',
    partKey: 'side-right',
    label: 'دیواره راست',
    semanticRole: 'SIDE_RIGHT',
    layerId: 'layer-structure',
    orientation: 'VERTICAL_SIDE',
    dimsMm: { widthMm: sideHeight, heightMm: D, thicknessMm: tR },
    localTransformMm: {
      xMm: L / 2 - tR / 2,
      yMm: sideYCenter,
      zMm: 0,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  const innerW = fromUm(toUm(L) - toUm(tL) - toUm(tR));
  const topBotW = spanMode === 'BETWEEN_SIDES' ? innerW : L;
  const topBotX = spanMode === 'BETWEEN_SIDES' ? (tL - tR) / 2 : 0;

  parts.push({
    partId: 'part-top',
    partKey: 'top-panel',
    label: 'سقف بدنه',
    semanticRole: 'TOP',
    layerId: 'layer-structure',
    orientation: 'HORIZONTAL_BOARD',
    dimsMm: { widthMm: topBotW, heightMm: D, thicknessMm: tTop },
    localTransformMm: {
      xMm: topBotX,
      yMm: H - tTop / 2,
      zMm: 0,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  parts.push({
    partId: 'part-bottom',
    partKey: 'bottom-panel',
    label: 'کف بدنه',
    semanticRole: 'BOTTOM',
    layerId: 'layer-structure',
    orientation: 'HORIZONTAL_BOARD',
    dimsMm: { widthMm: topBotW, heightMm: D, thicknessMm: tBot },
    localTransformMm: {
      xMm: topBotX,
      yMm: tBot / 2,
      zMm: 0,
      rotXDeg: 0,
      rotYDeg: 0,
      rotZDeg: 0,
    },
    ...commonMat,
    visibilityFlags: { hiddenInScene: false, exteriorVisible: true, concealedStructure: false, excludeFromBuild: false },
    locked: false,
    faces: {},
  });

  // Joints between top/bottom & sides (canonical single-deduction!)
  if (spanMode === 'BETWEEN_SIDES') {
    joints.push(
      { jointId: 'j-top-left', partAId: 'part-top', edgeOrFaceA: 'LEFT', partBId: 'part-side-left', edgeOrFaceB: 'TOP', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-top-right', partAId: 'part-top', edgeOrFaceA: 'RIGHT', partBId: 'part-side-right', edgeOrFaceB: 'TOP', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-bot-left', partAId: 'part-bottom', edgeOrFaceA: 'LEFT', partBId: 'part-side-left', edgeOrFaceB: 'BOTTOM', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-bot-right', partAId: 'part-bottom', edgeOrFaceA: 'RIGHT', partBId: 'part-side-right', edgeOrFaceB: 'BOTTOM', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: 0 },
    );
  } else {
    joints.push(
      { jointId: 'j-left-top', partAId: 'part-side-left', edgeOrFaceA: 'TOP', partBId: 'part-top', edgeOrFaceB: 'LEFT', kind: 'UNDER_OVER', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-left-bot', partAId: 'part-side-left', edgeOrFaceA: 'BOTTOM', partBId: 'part-bottom', edgeOrFaceB: 'LEFT', kind: 'OVER_UNDER', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-right-top', partAId: 'part-side-right', edgeOrFaceA: 'TOP', partBId: 'part-top', edgeOrFaceB: 'RIGHT', kind: 'UNDER_OVER', deductFrom: 'PART_A', clearanceMm: 0 },
      { jointId: 'j-right-bot', partAId: 'part-side-right', edgeOrFaceA: 'BOTTOM', partBId: 'part-bottom', edgeOrFaceB: 'RIGHT', kind: 'OVER_UNDER', deductFrom: 'PART_A', clearanceMm: 0 },
    );
  }

  // Shelves evenly distributed inside free height `H - tTop - tBot` (`T08`)
  const freeH = fromUm(toUm(H) - toUm(tTop) - toUm(tBot));
  const shelfW = fromUm(toUm(innerW) - 2 * toUm(shelfClearance));
  const shelfGapCount = shelfCount + 1;
  const totalShelvesT = shelfCount * tShelf;
  const eachGapMm = shelfCount > 0 && freeH > totalShelvesT ? (freeH - totalShelvesT) / shelfGapCount : 0;

  for (let i = 0; i < shelfCount; i++) {
    const shelfId = `part-shelf-${i + 1}`;
    const bottomFaceY = tBot + (i + 1) * eachGapMm + i * tShelf;
    const centerY = elevationToWorldY(bottomFaceY, tShelf, 'BOTTOM');
    parts.push({
      partId: shelfId,
      partKey: `shelf-${i + 1}`,
      label: `طبقه ${i + 1}`,
      semanticRole: 'SHELF',
      layerId: 'layer-interior',
      orientation: 'HORIZONTAL_BOARD',
      dimsMm: { widthMm: shelfW, heightMm: shelfDepth, thicknessMm: tShelf },
      localTransformMm: {
        xMm: (tL - tR) / 2,
        yMm: centerY,
        zMm: (D - shelfDepth) / 2,
        rotXDeg: 0,
        rotYDeg: 0,
        rotZDeg: 0,
      },
      ...commonMat,
      visibilityFlags: { hiddenInScene: false, exteriorVisible: false, concealedStructure: false, excludeFromBuild: false },
      locked: false,
      faces: {},
    });

    joints.push(
      { jointId: `j-shelf-${i + 1}-left`, partAId: shelfId, edgeOrFaceA: 'LEFT', partBId: 'part-side-left', edgeOrFaceB: 'INNER', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: shelfClearance },
      { jointId: `j-shelf-${i + 1}-right`, partAId: shelfId, edgeOrFaceA: 'RIGHT', partBId: 'part-side-right', edgeOrFaceB: 'INNER', kind: 'INSET', deductFrom: 'PART_A', clearanceMm: shelfClearance },
    );

    constraints.push({
      constraintId: `c-shelf-${i + 1}-gap`,
      kind: 'GAP_BETWEEN',
      targetPartId: shelfId,
      targetVar: 'yMm',
      referencePartId: i === 0 ? 'part-bottom' : `part-shelf-${i}`,
      axis: 'Y',
      valueMm: eachGapMm,
      enabled: true,
    });
  }

  return {
    modelType: PARAMETRIC_MODEL_TYPE,
    modelVersion: PARAMETRIC_MODEL_VERSION,
    schemaVersion: PARAMETRIC_SCHEMA_VERSION,
    assemblyKind: 'CARCASS',
    ...(input.partName ? { partName: input.partName } : {}),
    overallDimsMm: { lengthMm: L, depthMm: D, heightMm: H },
    ...(input.inheritThicknessesFromProject
      ? {}
      : {
          thicknesses: {
            leftWallThicknessMm: tL,
            rightWallThicknessMm: tR,
            topPanelThicknessMm: tTop,
            bottomPanelThicknessMm: tBot,
            shelfThicknessMm: tShelf,
            ...(input.backPanel?.thicknessMm ? { backPanelThicknessMm: input.backPanel.thicknessMm } : {}),
          },
        }),
    ...(input.backPanel ? { backPanel: input.backPanel } : {}),
    layers: createDefaultDesignLayers(),
    parts,
    joints,
    constraints,
    ...commonMat,
    ...(input.substructureMaterialId ? { substructureMaterialId: input.substructureMaterialId } : {}),
    ...(input.substructureMaterialType ? { substructureMaterialType: input.substructureMaterialType } : {}),
  };
}
