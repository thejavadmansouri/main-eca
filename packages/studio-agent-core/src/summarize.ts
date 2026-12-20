import type {
  CanonicalOrderPlan,
  DfmIssue,
  ParametricAssemblySpec,
  StudioDraft,
  StudioFlatPanelSpec,
} from '@warehouse-os/wood-engine';

export interface ParametricPartSummary {
  partKey: string;
  label: string;
  semanticRole: string;
  finish?: string;
  dimsMm: { widthMm: number; heightMm: number; thicknessMm: number };
  positiveVolumesCount: number;
  negativeFeaturesCount: number;
}

export interface DraftSummaryReport {
  projectTitle: string;
  rowCount: number;
  totalQuantity: number;
  totalAreaSqm: number;
  materials: Array<{
    materialId: string;
    materialType: string;
    thicknessMm: number;
    pieceCount: number;
    areaSqm: number;
  }>;
  dfmStatus: 'OK' | 'WARNING' | 'BLOCKED';
  dfmBlockingCount: number;
  dfmWarningCount: number;
  calibrationPending: boolean;
  dfmIssuesFa: Array<{
    code: string;
    severity: 'WARNING' | 'BLOCKED';
    messageFa: string;
  }>;
  rowsPreview: Array<{
    studioRowId: string;
    label: string;
    category: string;
    widthMm: number;
    heightMm: number;
    thicknessMm: number;
    quantity: number;
    finish?: string;
    colorRal?: string;
    designNameFa?: string;
    partsCount?: number;
    partsPreview?: ParametricPartSummary[];
  }>;
}

const DFM_CODE_FA: Record<string, string> = {
  UNVERIFIED_WORKSHOP_STANDARDS: 'استانداردهای کارگاهی هنوز کالیبره نشده‌اند (حالت پیش‌فرض).',
  PART_EXCEEDS_SHEET_LIMITS: 'ابعاد قطعه از حداکثر ابعاد ورق مجاز کارگاه بزرگ‌تر است.',
  PART_EXCEEDS_CNC_BED_LIMITS: 'ابعاد قطعه از محدوده میز دستگاه CNC بزرگ‌تر است.',
  INVALID_DIMENSIONS: 'ابعاد قطعه نامعتبر است.',
  GROOVE_TOO_DEEP_FOR_THICKNESS: 'عمق شیار نسبت به ضخامت ورق بیش از حد مجاز است.',
  HINGE_WEB_TOO_THIN: 'گوشت باقی‌مانده پشت جای لولا کمتر از حداقل مجاز است.',
  SEAM_STAGGER_BELOW_WORKSHOP_MIN: 'فاصله درز کمتر از حداقل استاندارد کارگاه است.',
};

function translateDfmIssue(issue: DfmIssue): {
  code: string;
  severity: 'WARNING' | 'BLOCKED';
  messageFa: string;
} {
  return {
    code: issue.code,
    severity: issue.severity,
    messageFa: DFM_CODE_FA[issue.code] ?? issue.message,
  };
}

export function summarizeCompiledDraft(
  draft: StudioDraft,
  plan: CanonicalOrderPlan,
): DraftSummaryReport {
  let totalQuantity = 0;
  let totalAreaMm2 = 0;
  const matMap = new Map<
    string,
    {
      materialId: string;
      materialType: string;
      thicknessMm: number;
      pieceCount: number;
      areaMm2: number;
    }
  >();

  const rowsPreview: DraftSummaryReport['rowsPreview'] = [];

  for (const row of draft.rows) {
    const qty = row.quantity ?? 1;
    totalQuantity += qty;

    if (row.kind === 'FLAT_PANEL') {
      const sp = row.spec as unknown as StudioFlatPanelSpec;
      const w = Number(sp.widthMm ?? 0);
      const h = Number(sp.heightMm ?? 0);
      const t = Number(sp.thicknessMm ?? draft.projectDefaults.thicknessMm ?? 18);
      const areaMm2 = w * h * qty;
      totalAreaMm2 += areaMm2;

      const matId = sp.materialId ?? draft.projectDefaults.materialId ?? 'mdf_raw_18';
      const matType = sp.materialType ?? draft.projectDefaults.materialType ?? matId;
      const key = `${matId}__${t}`;
      const prev = matMap.get(key);
      if (prev) {
        prev.pieceCount += qty;
        prev.areaMm2 += areaMm2;
      } else {
        matMap.set(key, {
          materialId: matId,
          materialType: matType,
          thicknessMm: t,
          pieceCount: qty,
          areaMm2,
        });
      }

      const dcs = (sp.doorControlSpecs ?? {}) as Record<string, unknown>;
      rowsPreview.push({
        studioRowId: row.studioRowId,
        label: row.label ?? sp.partName ?? row.studioRowId,
        category: sp.productCategory ?? 'DOOR',
        widthMm: w,
        heightMm: h,
        thicknessMm: t,
        quantity: qty,
        ...(sp.finish ? { finish: sp.finish } : {}),
        ...(typeof dcs.colorRal === 'string' ? { colorRal: dcs.colorRal } : {}),
        ...(typeof dcs.designNameFa === 'string' ? { designNameFa: dcs.designNameFa } : {}),
      });
    } else if (row.kind === 'PARAMETRIC_ASSEMBLY') {
      const asm = row.spec as unknown as ParametricAssemblySpec;
      const w = Number(asm.overallDimsMm?.lengthMm ?? 0);
      const h = Number(asm.overallDimsMm?.heightMm ?? 0);
      const d = Number(asm.overallDimsMm?.depthMm ?? 0);
      const partsArr = Array.isArray(asm.parts) ? asm.parts : [];
      let rowAreaMm2 = 0;
      const partsPreview: ParametricPartSummary[] = [];

      for (const p of partsArr) {
        if (!p.isHardwareAccessory) {
          rowAreaMm2 += Number(p.dimsMm?.widthMm ?? 0) * Number(p.dimsMm?.heightMm ?? 0) * qty;
        }
        let posCount = 0;
        let negCount = 0;
        for (const f of Object.values(p.faces ?? {})) {
          posCount += f?.surface?.positiveVolumes?.length ?? 0;
          negCount += f?.surface?.faceFeatures?.length ?? 0;
        }
        partsPreview.push({
          partKey: p.partKey,
          label: p.label,
          semanticRole: p.semanticRole,
          ...(p.finish ? { finish: p.finish } : {}),
          dimsMm: p.dimsMm,
          positiveVolumesCount: posCount,
          negativeFeaturesCount: negCount,
        });
      }

      totalAreaMm2 += rowAreaMm2;
      const matId = asm.materialId ?? draft.projectDefaults.materialId ?? 'mdf_raw_18';
      const matType = asm.materialType ?? draft.projectDefaults.materialType ?? matId;
      const key = `${matId}__18`;
      const prev = matMap.get(key);
      if (prev) {
        prev.pieceCount += partsArr.filter((p) => !p.isHardwareAccessory).length * qty;
        prev.areaMm2 += rowAreaMm2;
      } else {
        matMap.set(key, {
          materialId: matId,
          materialType: matType,
          thicknessMm: 18,
          pieceCount: partsArr.filter((p) => !p.isHardwareAccessory).length * qty,
          areaMm2: rowAreaMm2,
        });
      }

      rowsPreview.push({
        studioRowId: row.studioRowId,
        label: row.label ?? asm.partName ?? row.studioRowId,
        category: `${asm.assemblyKind} (عمق ${d}mm)`,
        widthMm: w,
        heightMm: h,
        thicknessMm: 18,
        quantity: qty,
        ...(asm.finish ? { finish: asm.finish } : {}),
        partsCount: partsArr.length,
        partsPreview: partsPreview.slice(0, 35),
      });
    } else {
      rowsPreview.push({
        studioRowId: row.studioRowId,
        label: row.label ?? row.kind,
        category: row.kind,
        widthMm: 0,
        heightMm: 0,
        thicknessMm: draft.projectDefaults.thicknessMm ?? 18,
        quantity: qty,
      });
    }
  }

  const allIssues = plan.dfm.issues;
  const calibrationPending = allIssues.some((i) => i.code === 'UNVERIFIED_WORKSHOP_STANDARDS');
  const actionableIssues = allIssues.filter((i) => i.code !== 'UNVERIFIED_WORKSHOP_STANDARDS');
  const dfmBlockingCount = actionableIssues.filter((i) => i.severity === 'BLOCKED').length;
  const dfmWarningCount = actionableIssues.filter((i) => i.severity === 'WARNING').length;

  return {
    projectTitle: draft.projectTitle ?? 'پروژه طراحی',
    rowCount: draft.rows.length,
    totalQuantity,
    totalAreaSqm: Math.round((totalAreaMm2 / 1_000_000) * 100) / 100,
    materials: Array.from(matMap.values()).map((m) => ({
      materialId: m.materialId,
      materialType: m.materialType,
      thicknessMm: m.thicknessMm,
      pieceCount: m.pieceCount,
      areaSqm: Math.round((m.areaMm2 / 1_000_000) * 100) / 100,
    })),
    dfmStatus: dfmBlockingCount > 0 ? 'BLOCKED' : dfmWarningCount > 0 ? 'WARNING' : 'OK',
    dfmBlockingCount,
    dfmWarningCount,
    calibrationPending,
    dfmIssuesFa: actionableIssues.map(translateDfmIssue),
    rowsPreview,
  };
}
