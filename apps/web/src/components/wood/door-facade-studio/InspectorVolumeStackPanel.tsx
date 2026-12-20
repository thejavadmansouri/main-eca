'use client';

import * as React from 'react';
import {
  type AppliedMoldingVolume,
  type CircularHoleFeature,
  type CncGrooveMachiningOp,
  type CornerNotchLFeature,
  type FaceFeatureOp,
  type KafTarashMachiningOp,
  type MachiningOperation,
  type ParametricAssemblySpec,
  type PositiveSlatsVolume,
  type PositiveVolumeOp,
  type RaisedPadVolume,
  type RectCutoutFeature,
  type StaveSpec,
  type StaveSurfaceSpec,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioFlatPanelSpec,
  type StudioRow,
  type SurfaceElement,
  solveColumnSpec,
  solveRectFilleted,
  solveRedesignedColumn,
  solveSurfaceSpec,
  type ColumnSpec,
  type RectFilletedSpec,
} from '@warehouse-os/wood-engine';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  ArrowLeftRight,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Minus,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { StudioNumberInput } from './StudioNumberInput';
import {
  isPartOrLayerLocked,
  parseSubPartFaceAddress,
  resolveRowFaceFeatures,
  resolveRowOrStaveSurface,
  resolveRowPositiveVolumes,
  useStudioStore,
} from './studio-store';

type VolumeSource = 'POSITIVE' | 'FEATURE' | 'MACHINING' | 'ELEMENT';

interface UnifiedVolumeEntry {
  key: string;
  id: string;
  source: VolumeSource;
  polarity: 'POSITIVE' | 'NEGATIVE';
  kindLabelFa: string;
  label: string;
  face: 'FRONT' | 'BACK';
  depthOrHeightText: string;
  dimsText: string;
  hidden: boolean;
  locked: boolean;
  raw: PositiveVolumeOp | FaceFeatureOp | MachiningOperation | SurfaceElement;
}

function makeVolId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function resolveTargetPanelInfo(
  row: StudioRow | undefined,
  activeFaceId: string | null,
  defaultThickness = 18,
): {
  supported: boolean;
  targetLabel: string;
  effectiveFaceId: string | null;
  widthMm: number;
  heightMm: number;
  thicknessMm: number;
} {
  if (!row) {
    return {
      supported: false,
      targetLabel: '—',
      effectiveFaceId: null,
      widthMm: 500,
      heightMm: 720,
      thicknessMm: defaultThickness,
    };
  }
  if (row.kind === 'FLAT_PANEL') {
    const sp = row.spec as StudioFlatPanelSpec;
    return {
      supported: true,
      targetLabel: row.label ?? sp.partName ?? 'درب / پنل تخت',
      effectiveFaceId: null,
      widthMm: Math.max(40, Number(sp.widthMm) || 500),
      heightMm: Math.max(40, Number(sp.heightMm) || 720),
      thicknessMm: Math.max(3, Number(sp.thicknessMm) || defaultThickness),
    };
  }
  if (row.kind === 'PARAMETRIC_ASSEMBLY') {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const addr = parseSubPartFaceAddress(activeFaceId);
    const part =
      (addr.partId ? asm.parts?.find(p => p.partId === addr.partId) : undefined) ??
      asm.parts?.[0];
    if (!part) {
      return {
        supported: false,
        targetLabel: row.label ?? 'سازه پارامتریک',
        effectiveFaceId: null,
        widthMm: 500,
        heightMm: 720,
        thicknessMm: defaultThickness,
      };
    }
    const faceKey = addr.faceKey ?? 'FRONT';
    const effFace = `${part.partId}::${faceKey}`;
    return {
      supported: true,
      targetLabel: `${part.label || part.partId} (${faceKey === 'BACK' ? 'پشت' : faceKey === 'FRONT' ? 'جلو' : faceKey})`,
      effectiveFaceId: effFace,
      widthMm: Math.max(40, Number(part.dimsMm?.widthMm) || 500),
      heightMm: Math.max(40, Number(part.dimsMm?.heightMm) || 720),
      thicknessMm: Math.max(3, Number(part.dimsMm?.thicknessMm) || defaultThickness),
    };
  }
  if (row.kind === 'COLUMN') {
    const sp = row.spec as StudioColumnRowSpec;
    const cs = sp.columnSpec as Record<string, unknown> | undefined;
    let faces: Array<{ faceId: string; widthMm: number; heightMm: number; thicknessMm?: number }> = [];
    if (cs) {
      if (cs.kind === 'STAVE_CHAIN' || Array.isArray(cs.staves)) {
        const res = solveRedesignedColumn(cs as unknown as Parameters<typeof solveRedesignedColumn>[0]) as unknown as {
          flatStaves?: Array<{ faceId: string; widthMm: number; heightMm: number; thicknessMm?: number }>;
          staves?: Array<{ id: string; finishedWidthMm: number; thicknessMm?: number }>;
          heightMm?: number;
        };
        if (Array.isArray(res.flatStaves)) {
          faces = res.flatStaves;
        } else if (Array.isArray(res.staves)) {
          const h = res.heightMm ?? 2400;
          faces = res.staves.map(s => ({
            faceId: s.id,
            widthMm: s.finishedWidthMm,
            heightMm: h,
            thicknessMm: s.thicknessMm,
          }));
        }
      } else if (cs.kind === 'RECT_FILLETED') {
        const res = solveRectFilleted(cs as unknown as RectFilletedSpec);
        faces = res.flatStaves;
      } else {
        const res = solveColumnSpec(cs as unknown as ColumnSpec);
        if (res.status !== 'BLOCKED') {
          if (res.kind === 'COMPOSITE_STRIPS') {
            faces = res.bomParts.map((b, idx) => ({
              faceId: sp.faceOverrides?.[b.partKey]?.faceId ?? b.partKey ?? `face-${idx}`,
              widthMm: b.widthMm,
              heightMm: b.heightMm,
              thicknessMm: b.thicknessMm,
            }));
          } else if (res.kind === 'RECT_FILLETED') {
            faces = res.flatStaves;
          } else {
            faces = res.staves;
          }
        }
      }
    }
    const chosen = (activeFaceId ? faces.find(f => f.faceId === activeFaceId) : undefined) ?? faces[0];
    const staveList = (cs as { staves?: StaveSpec[] } | undefined)?.staves;
    const matchedStave = staveList?.find(s => s.id === chosen?.faceId);
    const tMm = matchedStave?.thicknessMm ?? chosen?.thicknessMm ?? Number(cs?.thicknessMm) ?? defaultThickness;
    const effFace = chosen?.faceId ?? activeFaceId ?? 'face-0';
    return {
      supported: true,
      targetLabel: `ضلع ستون (${effFace})`,
      effectiveFaceId: effFace,
      widthMm: Math.max(40, Number(chosen?.widthMm) || 300),
      heightMm: Math.max(40, Number(chosen?.heightMm) || 2400),
      thicknessMm: Math.max(3, Number(tMm) || defaultThickness),
    };
  }
  if (row.kind === 'COMPOSITE_PROJECT') {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const sub =
      (activeFaceId ? proj.subItems?.find(s => s.subItemId === activeFaceId) : undefined) ??
      proj.subItems?.find(s => s.kind === 'FLAT_PANEL');
    if (sub && sub.kind === 'FLAT_PANEL') {
      const fsp = sub.spec as unknown as StudioFlatPanelSpec;
      return {
        supported: true,
        targetLabel: sub.label ?? sub.subItemId,
        effectiveFaceId: sub.subItemId,
        widthMm: Math.max(40, Number(fsp.widthMm) || 500),
        heightMm: Math.max(40, Number(fsp.heightMm) || 720),
        thicknessMm: Math.max(3, Number(fsp.thicknessMm) || defaultThickness),
      };
    }
  }
  return {
    supported: false,
    targetLabel: row.label ?? row.studioRowId,
    effectiveFaceId: null,
    widthMm: 500,
    heightMm: 720,
    thicknessMm: defaultThickness,
  };
}

function buildUnifiedVolumeEntries(
  positiveVolumes: readonly PositiveVolumeOp[],
  faceFeatures: readonly FaceFeatureOp[],
  surface: StaveSurfaceSpec | null,
): UnifiedVolumeEntry[] {
  const entries: UnifiedVolumeEntry[] = [];

  for (const pv of positiveVolumes) {
    if (pv.kind === 'RAISED_PAD') {
      entries.push({
        key: `POS-${pv.id}`,
        id: pv.id,
        source: 'POSITIVE',
        polarity: 'POSITIVE',
        kindLabelFa: pv.mountMethod === 'MITER_BOX' ? 'باکس برجسته ۴۵°' : 'پد برجسته (+Z)',
        label: pv.label ?? (pv.mountMethod === 'MITER_BOX' ? 'باکس برجسته' : 'پد برجسته'),
        face: pv.face,
        depthOrHeightText: `+${pv.thicknessMm}mm`,
        dimsText: `${pv.widthMm}×${pv.heightMm}`,
        hidden: Boolean(pv.hidden),
        locked: Boolean(pv.locked),
        raw: pv,
      });
    } else if (pv.kind === 'APPLIED_MOLDING') {
      entries.push({
        key: `POS-${pv.id}`,
        id: pv.id,
        source: 'POSITIVE',
        polarity: 'POSITIVE',
        kindLabelFa: 'قاب / زهوار روکار',
        label: pv.label ?? 'قاب زهوار روکار',
        face: pv.face,
        depthOrHeightText: `+${pv.thicknessMm}mm`,
        dimsText: `عرض ${pv.moldingWidthMm} · حاشیه ${pv.margins.top}`,
        hidden: Boolean(pv.hidden),
        locked: Boolean(pv.locked),
        raw: pv,
      });
    } else {
      entries.push({
        key: `POS-${pv.id}`,
        id: pv.id,
        source: 'POSITIVE',
        polarity: 'POSITIVE',
        kindLabelFa: 'میله‌ای برجسته',
        label: pv.label ?? 'میله‌ای برجسته',
        face: pv.face,
        depthOrHeightText: `+${pv.thicknessMm}mm`,
        dimsText: `${pv.orientation === 'VERTICAL' ? 'عمودی' : 'افقی'} · ${pv.slatWidthMm}/${pv.gapMm}`,
        hidden: Boolean(pv.hidden),
        locked: Boolean(pv.locked),
        raw: pv,
      });
    }
  }

  for (const ff of faceFeatures) {
    const ffHidden = Boolean((ff as { hidden?: boolean }).hidden);
    const ffLocked = Boolean((ff as { locked?: boolean }).locked);
    if (ff.kind === 'RECT_CUTOUT' || ff.kind === 'WINDOW_OPENING') {
      const isWin = ff.kind === 'WINDOW_OPENING';
      entries.push({
        key: `FEAT-${ff.id}`,
        id: ff.id,
        source: 'FEATURE',
        polarity: 'NEGATIVE',
        kindLabelFa: isWin ? 'پنجره شیشه‌خور' : ff.through ? 'برش مستطیلی عبوری' : 'حفره / پاکت',
        label: ff.label ?? (isWin ? 'پنجره شیشه‌خور' : ff.through ? 'برش عبوری' : 'حفره مستطیلی'),
        face: ff.face,
        depthOrHeightText: ff.through ? 'عبوری' : `-${ff.depthMm ?? 6}mm`,
        dimsText: `${ff.widthMm}×${ff.heightMm}`,
        hidden: ffHidden,
        locked: ffLocked,
        raw: ff,
      });
    } else if (ff.kind === 'CIRCULAR_HOLE') {
      entries.push({
        key: `FEAT-${ff.id}`,
        id: ff.id,
        source: 'FEATURE',
        polarity: 'NEGATIVE',
        kindLabelFa: 'سوراخ گرد',
        label: ff.label ?? `سوراخ Ø${ff.diameterMm}`,
        face: ff.face,
        depthOrHeightText: ff.through ? 'عبوری' : `-${ff.depthMm ?? 10}mm`,
        dimsText: `Ø${ff.diameterMm}mm`,
        hidden: ffHidden,
        locked: ffLocked,
        raw: ff,
      });
    } else if (ff.kind === 'CORNER_NOTCH_L') {
      entries.push({
        key: `FEAT-${ff.id}`,
        id: ff.id,
        source: 'FEATURE',
        polarity: 'NEGATIVE',
        kindLabelFa: 'برش L گوشه',
        label: ff.label ?? `برش گوشه (${ff.corner})`,
        face: 'FRONT',
        depthOrHeightText: 'عبوری',
        dimsText: `${ff.notchWidthMm}×${ff.notchHeightMm}`,
        hidden: ffHidden,
        locked: ffLocked,
        raw: ff,
      });
    } else if (ff.kind === 'CORNER_CHAMFER' || ff.kind === 'CORNER_FILLET') {
      entries.push({
        key: `FEAT-${ff.id}`,
        id: ff.id,
        source: 'FEATURE',
        polarity: 'NEGATIVE',
        kindLabelFa: ff.kind === 'CORNER_FILLET' ? 'گردی گوشه' : 'پخ گوشه',
        label: ff.label ?? `${ff.kind === 'CORNER_FILLET' ? 'R' : 'پخ'} (${ff.corner})`,
        face: 'FRONT',
        depthOrHeightText: 'عبوری',
        dimsText: ff.kind === 'CORNER_FILLET' ? `R${ff.radiusMm}` : `${ff.dxMm}×${ff.dyMm}`,
        hidden: ffHidden,
        locked: ffLocked,
        raw: ff,
      });
    } else if (ff.kind === 'CUSTOM_POLYGON') {
      entries.push({
        key: `FEAT-${ff.id}`,
        id: ff.id,
        source: 'FEATURE',
        polarity: 'NEGATIVE',
        kindLabelFa: 'چندضلعی سفارشی',
        label: ff.label ?? `چندضلعی (${ff.vertices.length} رأس)`,
        face: ff.face,
        depthOrHeightText: ff.through ? 'عبوری' : `-${ff.depthMm ?? 6}mm`,
        dimsText: `${ff.vertices.length} رأس`,
        hidden: ffHidden,
        locked: ffLocked,
        raw: ff,
      });
    }
  }

  for (const op of surface?.machiningOperations ?? []) {
    const opHidden = Boolean((op as { hidden?: boolean }).hidden);
    const opLocked = Boolean((op as { locked?: boolean }).locked);
    if (op.kind === 'KAF_TARASH') {
      entries.push({
        key: `MACH-${op.id}`,
        id: op.id,
        source: 'MACHINING',
        polarity: 'NEGATIVE',
        kindLabelFa: 'کف‌تراش',
        label: op.label ?? `کف‌تراش (${op.segments} بخش)`,
        face: 'FRONT',
        depthOrHeightText: `-${op.depthMm}mm`,
        dimsText: `حاشیه ${op.margins.top}`,
        hidden: opHidden,
        locked: opLocked,
        raw: op,
      });
    } else if (op.kind === 'FLUTED') {
      entries.push({
        key: `MACH-${op.id}`,
        id: op.id,
        source: 'MACHINING',
        polarity: 'NEGATIVE',
        kindLabelFa: 'شیار فلوت',
        label: op.label ?? 'فلوت موازی',
        face: 'FRONT',
        depthOrHeightText: `-${op.depthMm}mm`,
        dimsText: `گام ${op.pitchMm ?? 20}mm`,
        hidden: opHidden,
        locked: opLocked,
        raw: op,
      });
    } else if (op.kind === 'CNC_GROOVE') {
      entries.push({
        key: `MACH-${op.id}`,
        id: op.id,
        source: 'MACHINING',
        polarity: 'NEGATIVE',
        kindLabelFa: 'شیار CNC',
        label: op.label ?? 'شیار خطی CNC',
        face: 'FRONT',
        depthOrHeightText: `-${op.depthMm}mm`,
        dimsText: `عرض ${op.widthMm} · فاصله ${op.offsetMm}`,
        hidden: opHidden,
        locked: opLocked,
        raw: op,
      });
    } else if (op.kind === 'DOOR_FRAME') {
      entries.push({
        key: `MACH-${op.id}`,
        id: op.id,
        source: 'MACHINING',
        polarity: 'NEGATIVE',
        kindLabelFa: 'قاب CNC',
        label: op.label ?? `قاب ${op.profile ?? 'شیکر'}`,
        face: 'FRONT',
        depthOrHeightText: `-${op.depthMm ?? 6}mm`,
        dimsText: `حاشیه ${op.margins.top}`,
        hidden: opHidden,
        locked: opLocked,
        raw: op,
      });
    }
  }

  for (const el of surface?.surfaceElements ?? []) {
    const elHidden = Boolean((el as { hidden?: boolean }).hidden);
    const elLocked = Boolean((el as { locked?: boolean }).locked);
    const isSurface =
      (el.kind === 'LIGHT_LINER' && el.variant === 'surface') ||
      (el.kind === 'STEEL_STRIP' && el.mountMode === 'surface');
    entries.push({
      key: `EL-${el.id}`,
      id: el.id,
      source: 'ELEMENT',
      polarity: isSurface ? 'POSITIVE' : 'NEGATIVE',
      kindLabelFa: el.kind === 'LIGHT_LINER' ? 'لاینر نوری' : 'نوار استیل',
      label: el.label ?? (el.kind === 'LIGHT_LINER' ? 'لاینر نوری' : 'نوار استیل'),
      face: 'FRONT',
      depthOrHeightText: isSurface ? 'روکار' : `-${el.depthMm}mm`,
      dimsText: `عرض ${el.widthMm} · فاصله ${el.offsetMm}`,
      hidden: elHidden,
      locked: elLocked,
      raw: el,
    });
  }

  return entries;
}

export function InspectorVolumeStackPanel(): React.JSX.Element {
  const draft = useStudioStore(s => s.draft);
  const activeRowId = useStudioStore(s => s.activeRowId);
  const activeFaceId = useStudioStore(s => s.activeFaceId);
  const upsertPositiveVolume = useStudioStore(s => s.upsertPositiveVolume);
  const upsertFaceFeature = useStudioStore(s => s.upsertFaceFeature);
  const upsertMachiningOperation = useStudioStore(s => s.upsertMachiningOperation);
  const addSurfaceElement = useStudioStore(s => s.addSurfaceElement);
  const updateSurfaceElement = useStudioStore(s => s.updateSurfaceElement);
  const toggleVolumeItemHidden = useStudioStore(s => s.toggleVolumeItemHidden);
  const toggleVolumeItemLocked = useStudioStore(s => s.toggleVolumeItemLocked);
  const removeVolumeItem = useStudioStore(s => s.removeVolumeItem);

  const activeRow = React.useMemo(
    () => draft.rows.find(r => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const defaultThicknessMm = draft.projectDefaults?.thicknessMm ?? 18;
  const minRemainingWebMm = draft.workshopStandards?.minRemainingWebMm ?? 4;

  const target = React.useMemo(
    () => resolveTargetPanelInfo(activeRow, activeFaceId, defaultThicknessMm),
    [activeRow, activeFaceId, defaultThicknessMm],
  );

  const surface = React.useMemo(
    () => (activeRow && target.supported ? resolveRowOrStaveSurface(activeRow, target.effectiveFaceId) : null),
    [activeRow, target.supported, target.effectiveFaceId],
  );

  const positiveVolumes = React.useMemo(
    () => (activeRow && target.supported ? resolveRowPositiveVolumes(activeRow, target.effectiveFaceId) : []),
    [activeRow, target.supported, target.effectiveFaceId],
  );

  const faceFeatures = React.useMemo(
    () => (activeRow && target.supported ? resolveRowFaceFeatures(activeRow, target.effectiveFaceId) : []),
    [activeRow, target.supported, target.effectiveFaceId],
  );

  const livePlan = React.useMemo(() => {
    if (!target.supported) return null;
    return solveSurfaceSpec({
      faceId: target.effectiveFaceId ?? 'front',
      panelWidthMm: target.widthMm,
      panelHeightMm: target.heightMm,
      panelThicknessMm: target.thicknessMm,
      minRemainingWebMm,
      surface: surface ?? undefined,
      faceFeatures,
      positiveVolumes,
    });
  }, [target, minRemainingWebMm, surface, faceFeatures, positiveVolumes]);

  const entries = React.useMemo(
    () => buildUnifiedVolumeEntries(positiveVolumes, faceFeatures, surface),
    [positiveVolumes, faceFeatures, surface],
  );

  const [selectedKey, setSelectedKey] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (entries.length === 0) {
      if (selectedKey !== null) setSelectedKey(null);
      return;
    }
    if (!selectedKey || !entries.some(e => e.key === selectedKey)) {
      setSelectedKey(entries[0]!.key);
    }
  }, [entries, selectedKey]);

  const selectedEntry = React.useMemo(
    () => entries.find(e => e.key === selectedKey) ?? null,
    [entries, selectedKey],
  );

  const panelLocked = React.useMemo(
    () => (activeRow ? isPartOrLayerLocked(draft, activeRow.studioRowId, target.effectiveFaceId) : false),
    [draft, activeRow, target.effectiveFaceId],
  );

  if (!activeRow || !target.supported) {
    return (
      <div
        data-testid="inspector-volume-stack-unsupported"
        className="rounded border border-dashed border-[#3a3d45] bg-[#14161a] p-3 text-[11px] text-[#9ca3af]"
      >
        حجم مثبت و منفی برای ردیف‌های پنل تخت، اضلاع ستون و قطعات سازه پارامتریک فعال است. یک قطعه یا پنل انتخاب کنید.
      </div>
    );
  }

  const rowId = activeRow.studioRowId;
  const effFace = target.effectiveFaceId;
  const pw = target.widthMm;
  const ph = target.heightMm;

  const positiveCount = entries.filter(e => e.polarity === 'POSITIVE').length;
  const negativeCount = entries.filter(e => e.polarity === 'NEGATIVE').length;
  const remainingWebMm = livePlan?.remainingWebMm ?? target.thicknessMm;
  const maxProtrusionMm = Math.max(livePlan?.maxFrontProtrusionMm ?? 0, livePlan?.maxBackProtrusionMm ?? 0);
  const webSeverity =
    remainingWebMm <= 0 ? 'BLOCKED' : remainingWebMm < minRemainingWebMm ? 'WARNING' : 'OK';

  // ─── Quick-Add Positive Handlers ───
  const handleAddRaisedPad = () => {
    const id = makeVolId('pad');
    const pad: RaisedPadVolume = {
      id,
      kind: 'RAISED_PAD',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: Math.round((pw / 2) * 10) / 10,
      yMm: Math.round((ph / 2) * 10) / 10,
      centered: true,
      widthMm: Math.max(40, Math.round(pw * 0.45)),
      heightMm: Math.max(40, Math.round(ph * 0.45)),
      thicknessMm: 16,
      cornerRadiusMm: 0,
      face: 'FRONT',
      mountMethod: 'GLUE_PRESS',
      label: 'پد برجسته',
    };
    upsertPositiveVolume(rowId, effFace, pad);
    setSelectedKey(`POS-${id}`);
  };

  const handleAddAppliedMolding = () => {
    const id = makeVolId('mold');
    const margin = Math.max(15, Math.min(60, Math.floor(Math.min(pw, ph) * 0.14)));
    const mw = Math.max(16, Math.min(35, Math.floor((Math.min(pw, ph) - 2 * margin) * 0.25)));
    const mold: AppliedMoldingVolume = {
      id,
      kind: 'APPLIED_MOLDING',
      margins: { top: margin, bottom: margin, left: margin, right: margin },
      moldingWidthMm: mw,
      thicknessMm: 12,
      miterCorners: true,
      face: 'FRONT',
      label: 'قاب زهوار روکار',
    };
    upsertPositiveVolume(rowId, effFace, mold);
    setSelectedKey(`POS-${id}`);
  };

  const handleAddPositiveSlats = () => {
    const id = makeVolId('slat');
    const slats: PositiveSlatsVolume = {
      id,
      kind: 'POSITIVE_SLATS',
      orientation: 'VERTICAL',
      margins: { top: 20, bottom: 20, left: 20, right: 20 },
      slatWidthMm: 24,
      thicknessMm: 16,
      gapMm: 16,
      face: 'FRONT',
      label: 'میله‌ای برجسته',
    };
    upsertPositiveVolume(rowId, effFace, slats);
    setSelectedKey(`POS-${id}`);
  };

  const handleAddSurfaceLiner = () => {
    const id = makeVolId('liner');
    addSurfaceElement(rowId, effFace, {
      id,
      kind: 'LIGHT_LINER',
      variant: 'surface',
      orientation: 'VERTICAL',
      refEdge: 'LEFT',
      offsetMm: Math.min(60, Math.max(10, Math.round(pw * 0.12))),
      widthMm: 14,
      depthMm: 0,
      spanMode: 'FULL',
      startMarginMm: 0,
      endMarginMm: 0,
      label: 'لاینر نوری روکار',
    });
    setSelectedKey(`EL-${id}`);
  };

  // ─── Quick-Add Negative Handlers ───
  const handleAddPocket = () => {
    const id = makeVolId('pocket');
    const feat: RectCutoutFeature = {
      id,
      kind: 'RECT_CUTOUT',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: Math.round((pw / 2) * 10) / 10,
      yMm: Math.round((ph / 2) * 10) / 10,
      centered: true,
      widthMm: Math.max(40, Math.round(pw * 0.36)),
      heightMm: Math.max(40, Math.round(ph * 0.36)),
      cornerRadiusMm: 6,
      face: 'FRONT',
      through: false,
      depthMm: Math.min(6, Math.max(2, target.thicknessMm - minRemainingWebMm - 1)),
      label: 'حفره / پاکت',
    };
    upsertFaceFeature(rowId, effFace, feat);
    setSelectedKey(`FEAT-${id}`);
  };

  const handleAddWindowCutout = () => {
    const id = makeVolId('win');
    const feat: RectCutoutFeature = {
      id,
      kind: 'WINDOW_OPENING',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: Math.round((pw / 2) * 10) / 10,
      yMm: Math.round((ph / 2) * 10) / 10,
      centered: true,
      widthMm: Math.max(60, Math.round(pw * 0.52)),
      heightMm: Math.max(60, Math.round(ph * 0.55)),
      cornerRadiusMm: 4,
      face: 'FRONT',
      through: true,
      purpose: 'WINDOW',
      glassInfill: { enabled: true, clearanceMm: 2, thicknessMm: 4 },
      label: 'پنجره شیشه‌خور',
    };
    upsertFaceFeature(rowId, effFace, feat);
    setSelectedKey(`FEAT-${id}`);
  };

  const handleAddCircularHole = () => {
    const id = makeVolId('hole');
    const feat: CircularHoleFeature = {
      id,
      kind: 'CIRCULAR_HOLE',
      refEdgeX: 'LEFT',
      refEdgeY: 'BOTTOM',
      xMm: Math.round((pw / 2) * 10) / 10,
      yMm: Math.round((ph / 2) * 10) / 10,
      diameterMm: Math.min(35, Math.max(10, Math.round(Math.min(pw, ph) * 0.2))),
      face: 'FRONT',
      through: true,
      purpose: 'GENERAL',
      label: 'سوراخ گرد',
    };
    upsertFaceFeature(rowId, effFace, feat);
    setSelectedKey(`FEAT-${id}`);
  };

  const handleAddCornerNotch = () => {
    const id = makeVolId('notch');
    const nw = Math.min(80, Math.max(20, Math.round(pw * 0.2)));
    const nh = Math.min(80, Math.max(20, Math.round(ph * 0.2)));
    const feat: CornerNotchLFeature = {
      id,
      kind: 'CORNER_NOTCH_L',
      corner: 'TR',
      notchWidthMm: nw,
      notchHeightMm: nh,
      cornerRadiusMm: 4,
      label: 'برش L گوشه',
    };
    upsertFaceFeature(rowId, effFace, feat);
    setSelectedKey(`FEAT-${id}`);
  };

  const handleAddKafTarash = () => {
    const id = makeVolId('kaf');
    const m = Math.min(60, Math.max(20, Math.floor(Math.min(pw, ph) * 0.15)));
    const op: KafTarashMachiningOp = {
      id,
      kind: 'KAF_TARASH',
      segments: 1,
      split: 'VERTICAL',
      dividerGapMm: 40,
      depthMm: 6,
      margins: { top: m, bottom: m, left: m, right: m },
      label: 'کف‌تراش',
    };
    upsertMachiningOperation(rowId, effFace, op);
    setSelectedKey(`MACH-${id}`);
  };

  const handleAddCncGroove = () => {
    const id = makeVolId('grv');
    const op: CncGrooveMachiningOp = {
      id,
      kind: 'CNC_GROOVE',
      orientation: 'VERTICAL',
      refEdge: 'LEFT',
      offsetMm: Math.min(60, Math.max(15, Math.round(pw * 0.15))),
      widthMm: 14,
      depthMm: 8,
      spanMode: 'FULL',
      startMarginMm: 0,
      endMarginMm: 0,
      label: 'شیار CNC',
    };
    upsertMachiningOperation(rowId, effFace, op);
    setSelectedKey(`MACH-${id}`);
  };

  const handleDuplicateEntry = (entry: UnifiedVolumeEntry) => {
    if (panelLocked) return;
    if (entry.source === 'POSITIVE') {
      const id = makeVolId('pv');
      const { hidden: _h, locked: _l, ...rest } = entry.raw as PositiveVolumeOp;
      const copy = { ...rest, id, label: `${entry.label} (کپی)` };
      upsertPositiveVolume(rowId, effFace, copy);
      setSelectedKey(`POS-${id}`);
    } else if (entry.source === 'FEATURE') {
      const id = makeVolId('ff');
      const { hidden: _h, locked: _l, ...rest } = entry.raw as FaceFeatureOp;
      const copy = { ...rest, id, label: `${entry.label} (کپی)` };
      upsertFaceFeature(rowId, effFace, copy);
      setSelectedKey(`FEAT-${id}`);
    } else if (entry.source === 'MACHINING') {
      const id = makeVolId('op');
      const { hidden: _h, locked: _l, ...rest } = entry.raw as MachiningOperation;
      const copy = { ...rest, id, label: `${entry.label} (کپی)` };
      upsertMachiningOperation(rowId, effFace, copy);
      setSelectedKey(`MACH-${id}`);
    } else {
      const id = makeVolId('el');
      const { hidden: _h, locked: _l, ...rest } = entry.raw as SurfaceElement;
      const copy = { ...rest, id, label: `${entry.label} (کپی)` };
      addSurfaceElement(rowId, effFace, copy);
      setSelectedKey(`EL-${id}`);
    }
  };

  const isSelectedEditable = Boolean(selectedEntry && !selectedEntry.locked && !panelLocked);

  return (
    <div data-testid="inspector-volume-stack-panel" className="space-y-2.5 text-[11px]" dir="rtl">
      {/* Target & Live Web Summary */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-2 py-1.5">
        <div className="flex flex-wrap items-center gap-1">
          <span className="font-semibold text-[#e1e3e8]">{target.targetLabel}</span>
          <Badge variant="outline" className="rounded-[2px] border-[#3c3e45] bg-[#212226] text-[9.5px] text-[#5bb872]">
            +مثبت ({positiveCount})
          </Badge>
          <Badge variant="outline" className="rounded-[2px] border-[#3c3e45] bg-[#212226] text-[9.5px] text-[#dc5b5b]">
            −منفی ({negativeCount})
          </Badge>
        </div>
        <div className="flex items-center gap-1">
          {maxProtrusionMm > 0 && (
            <Badge className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] font-mono text-[9.5px] text-[#5bb872]">
              +{maxProtrusionMm}mm
            </Badge>
          )}
          <Badge
            data-testid="volume-remaining-web-badge"
            className={cn(
              'rounded-[2px] border font-mono text-[9.5px]',
              webSeverity === 'OK'
                ? 'border-[#5bb872]/40 bg-[#5bb872]/10 text-[#5bb872]'
                : webSeverity === 'WARNING'
                  ? 'border-[#d89b38]/40 bg-[#d89b38]/10 text-[#d89b38]'
                  : 'border-[#dc5b5b]/50 bg-[#dc5b5b]/15 text-[#dc5b5b]',
            )}
          >
            گوشت: {remainingWebMm}mm
          </Badge>
        </div>
      </div>

      {/* Live Surface Volume Warnings / Blocks */}
      {livePlan && livePlan.issues.length > 0 && (
        <div data-testid="volume-live-issues" className="space-y-1">
          {livePlan.issues.slice(0, 3).map((iss, idx) => (
            <div
              key={`${iss.code}-${idx}`}
              className={cn(
                'flex items-center gap-1.5 rounded-[2px] border px-2 py-1 text-[10px]',
                iss.severity === 'BLOCKED'
                  ? 'border-[#dc5b5b]/40 bg-[#dc5b5b]/10 text-[#e1e3e8]'
                  : 'border-[#d89b38]/40 bg-[#d89b38]/10 text-[#e1e3e8]',
              )}
            >
              <ShieldAlert className={cn('h-3.5 w-3.5 shrink-0', iss.severity === 'BLOCKED' ? 'text-[#dc5b5b]' : 'text-[#d89b38]')} />
              <span className="truncate">{iss.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Quick Add Positive (+Z) */}
      <div className="space-y-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold text-[#d9dde4]">
          <Plus className="h-3 w-3 text-[#5bb872]" />
          <span>افزودن حجم مثبت (+Z برجسته / روکار)</span>
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-raised-pad"
            onClick={handleAddRaisedPad}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#5bb872]">+</span> پد برجسته
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-applied-molding"
            onClick={handleAddAppliedMolding}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#5bb872]">+</span> قاب / زهوار روکار
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-positive-slats"
            onClick={handleAddPositiveSlats}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#5bb872]">+</span> میله‌ای برجسته
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-surface-liner"
            onClick={handleAddSurfaceLiner}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#5bb872]">+</span> لاینر روکار
          </button>
        </div>
      </div>

      {/* Quick Add Negative (-Z) */}
      <div className="space-y-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold text-[#d9dde4]">
          <Minus className="h-3 w-3 text-[#dc5b5b]" />
          <span>کم‌کردن حجم منفی (−Z کاهنده / برش CNC)</span>
        </div>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-pocket"
            onClick={handleAddPocket}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> حفره / پاکت
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-window-cutout"
            onClick={handleAddWindowCutout}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> برش عبوری / پنجره
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-circular-hole"
            onClick={handleAddCircularHole}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> سوراخ گرد
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-corner-notch"
            onClick={handleAddCornerNotch}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> برش L گوشه
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-kaf-tarash"
            onClick={handleAddKafTarash}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> کف‌تراش
          </button>
          <button
            type="button"
            disabled={panelLocked}
            data-testid="quick-add-cnc-groove"
            onClick={handleAddCncGroove}
            className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[10px] font-medium text-[#d9dde4] hover:border-[#4a4d55] hover:bg-[#36383e] hover:text-white disabled:opacity-40"
          >
            <span className="text-[#dc5b5b]">−</span> شیار CNC
          </button>
        </div>
      </div>

      {/* Unified Volume Feature Stack */}
      <div data-testid="volume-feature-stack" className="space-y-1">
        {entries.length === 0 ? (
          <div className="rounded-[2px] border border-dashed border-[#3c3e45] bg-[#18191c] px-2.5 py-2 text-center text-[10px] text-[#8d939e]">
            هنوز هیچ حجم مثبت یا منفی روی این قطعه اضافه نشده است. از دکمه‌های بالا با ۱ کلیک اضافه کنید.
          </div>
        ) : (
          entries.map(entry => {
            const isSelected = selectedKey === entry.key;
            return (
              <div
                key={entry.key}
                data-testid={`volume-stack-row-${entry.id}`}
                data-polarity={entry.polarity}
                data-hidden={entry.hidden ? 'true' : 'false'}
                className={cn(
                  'rounded-[2px] border transition-colors',
                  isSelected
                    ? 'border-[#2f7fe0] bg-[#114c86]/30'
                    : 'border-[#3c3e45] bg-[#1d1e21] hover:border-[#4a4d55]',
                  entry.hidden && 'opacity-55',
                )}
              >
                <div className="flex items-center justify-between gap-1 px-2 py-1">
                  <button
                    type="button"
                    data-testid={`vol-select-${entry.id}`}
                    onClick={() => setSelectedKey(entry.key)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-right"
                  >
                    <Badge
                      className={cn(
                        'shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0 font-mono text-[9.5px]',
                        entry.polarity === 'POSITIVE'
                          ? 'text-[#5bb872]'
                          : 'text-[#dc5b5b]',
                      )}
                    >
                      {entry.depthOrHeightText}
                    </Badge>
                    <Badge
                      variant="outline"
                      className="shrink-0 rounded-[2px] border-[#3c3e45] px-1 py-0 text-[9px] text-[#9fa5b0]"
                    >
                      {entry.face === 'BACK' ? 'پشت' : 'جلو'}
                    </Badge>
                    <span className="truncate text-[10.5px] font-medium text-[#e1e3e8]">
                      {entry.label}
                    </span>
                    <span className="shrink-0 font-mono text-[9.5px] text-[#8d939e]">
                      {entry.dimsText}
                    </span>
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      title={
                        entry.hidden
                          ? 'نمایش در بوم (در لیست برش محاسبه می‌شود)'
                          : 'مخفی در بوم (در لیست برش باقی می‌ماند)'
                      }
                      data-testid={`vol-eye-${entry.id}`}
                      aria-pressed={entry.hidden}
                      onClick={() => toggleVolumeItemHidden(rowId, effFace, entry.source, entry.id)}
                      className="rounded-[2px] p-1 text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]"
                    >
                      {entry.hidden ? <EyeOff className="h-3 w-3 text-[#d89b38]" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      title={entry.locked ? 'باز کردن قفل' : 'قفل کردن'}
                      data-testid={`vol-lock-${entry.id}`}
                      aria-pressed={entry.locked}
                      onClick={() => toggleVolumeItemLocked(rowId, effFace, entry.source, entry.id)}
                      className="rounded-[2px] p-1 text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8]"
                    >
                      {entry.locked ? <Lock className="h-3 w-3 text-[#d89b38]" /> : <Unlock className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      title="کپی حجم"
                      data-testid={`vol-dup-${entry.id}`}
                      disabled={panelLocked}
                      onClick={() => handleDuplicateEntry(entry)}
                      className="rounded-[2px] p-1 text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#e1e3e8] disabled:opacity-40"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title="حذف حجم"
                      data-testid={`vol-delete-${entry.id}`}
                      disabled={panelLocked || entry.locked}
                      onClick={() => removeVolumeItem(rowId, effFace, entry.source, entry.id)}
                      className="rounded-[2px] p-1 text-[#9fa5b0] hover:bg-[#36383e] hover:text-[#dc5b5b] disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Inline Editor for Selected Stack Item */}
                {isSelected && (
                  <div
                    data-testid={`volume-item-editor-${entry.id}`}
                    className="space-y-2 border-t border-[#3c3e45] bg-[#18191c] p-2 text-[10.5px]"
                  >
                    {entry.locked && (
                      <div className="rounded border border-amber-500/40 bg-amber-950/30 px-2 py-1 text-[10px] text-amber-200">
                        این حجم قفل شده است؛ برای ویرایش ابتدا آیکون قفل را باز کنید.
                      </div>
                    )}

                    {/* POSITIVE EDITORS */}
                    {entry.source === 'POSITIVE' && entry.raw.kind === 'RAISED_PAD' && (() => {
                      const pad = entry.raw as RaisedPadVolume;
                      const updatePad = (patch: Partial<RaisedPadVolume>) =>
                        upsertPositiveVolume(rowId, effFace, { ...pad, ...patch });
                      return (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-align-h-${pad.id}`}
                              onClick={() => updatePad({ refEdgeX: 'LEFT', centered: true, xMm: Math.round((pw / 2) * 10) / 10 })}
                              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb] hover:bg-[#2a2e37]"
                            >
                              <AlignCenterHorizontal className="h-3 w-3" /> وسط افقی
                            </button>
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-align-v-${pad.id}`}
                              onClick={() => updatePad({ refEdgeY: 'BOTTOM', centered: true, yMm: Math.round((ph / 2) * 10) / 10 })}
                              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb] hover:bg-[#2a2e37]"
                            >
                              <AlignCenterVertical className="h-3 w-3" /> وسط عمودی
                            </button>
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-align-center-${pad.id}`}
                              onClick={() =>
                                updatePad({
                                  refEdgeX: 'LEFT',
                                  refEdgeY: 'BOTTOM',
                                  centered: true,
                                  xMm: Math.round((pw / 2) * 10) / 10,
                                  yMm: Math.round((ph / 2) * 10) / 10,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/25"
                            >
                              <Sparkles className="h-3 w-3" /> وسط کامل
                            </button>
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-flip-face-${pad.id}`}
                              onClick={() => updatePad({ face: pad.face === 'FRONT' ? 'BACK' : 'FRONT' })}
                              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb] hover:bg-[#2a2e37]"
                            >
                              <ArrowLeftRight className="h-3 w-3" /> جلو ↔ پشت
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">عرض (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={pad.widthMm}
                                onCommit={v => updatePad({ widthMm: Math.max(10, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">ارتفاع (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={pad.heightMm}
                                onCommit={v => updatePad({ heightMm: Math.max(10, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-emerald-300">برجستگی +Z (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={pad.thicknessMm}
                                onCommit={v => updatePad({ thicknessMm: Math.max(1, v) })}
                              />
                            </label>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">X (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                allowNegative
                                disabled={!isSelectedEditable}
                                value={pad.xMm}
                                onCommit={v => updatePad({ xMm: v })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">Y (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                allowNegative
                                disabled={!isSelectedEditable}
                                value={pad.yMm}
                                onCommit={v => updatePad({ yMm: v })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">شعاع گوشه (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={pad.cornerRadiusMm}
                                onCommit={v => updatePad({ cornerRadiusMm: Math.max(0, v) })}
                              />
                            </label>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <label className="flex items-center gap-1.5">
                              <span className="text-[9.5px] text-[#9ca3af]">روش ساخت:</span>
                              <select
                                disabled={!isSelectedEditable}
                                data-testid={`vol-pad-mount-${pad.id}`}
                                value={pad.mountMethod}
                                onChange={e => updatePad({ mountMethod: e.target.value as RaisedPadVolume['mountMethod'] })}
                                className="rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#f3f4f6]"
                              >
                                <option value="GLUE_PRESS">چسب و پرس (۱ تکه)</option>
                                <option value="SCREW_HIDDEN">پیچ مخفی از پشت</option>
                                <option value="MITER_BOX">باکس فارسی ۴۵° (۵ تکه)</option>
                              </select>
                            </label>
                            <label className="flex items-center gap-1 text-[10px] text-[#cbd5e1]">
                              <input
                                type="checkbox"
                                disabled={!isSelectedEditable}
                                checked={pad.centered}
                                onChange={e => updatePad({ centered: e.target.checked })}
                              />
                              مختصات از مرکز
                            </label>
                          </div>
                        </div>
                      );
                    })()}

                    {entry.source === 'POSITIVE' && entry.raw.kind === 'APPLIED_MOLDING' && (() => {
                      const mold = entry.raw as AppliedMoldingVolume;
                      const updateMold = (patch: Partial<AppliedMoldingVolume>) =>
                        upsertPositiveVolume(rowId, effFace, { ...mold, ...patch });
                      return (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">عرض زهوار (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={mold.moldingWidthMm}
                                onCommit={v => updateMold({ moldingWidthMm: Math.max(8, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-emerald-300">برجستگی +Z (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={mold.thicknessMm}
                                onCommit={v => updateMold({ thicknessMm: Math.max(1, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">حاشیه یکسان (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={mold.margins.top}
                                onCommit={v => {
                                  const m = Math.max(0, v);
                                  updateMold({ margins: { top: m, bottom: m, left: m, right: m } });
                                }}
                              />
                            </label>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <label className="flex items-center gap-1 text-[10px] text-[#cbd5e1]">
                              <input
                                type="checkbox"
                                disabled={!isSelectedEditable}
                                checked={mold.miterCorners}
                                onChange={e => updateMold({ miterCorners: e.target.checked })}
                              />
                              اتصال گوشه فارسی ۴۵°
                            </label>
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              onClick={() => updateMold({ face: mold.face === 'FRONT' ? 'BACK' : 'FRONT' })}
                              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb]"
                            >
                              <ArrowLeftRight className="h-3 w-3" /> {mold.face === 'BACK' ? 'پشت' : 'جلو'}
                            </button>
                          </div>
                        </div>
                      );
                    })()}

                    {entry.source === 'POSITIVE' && entry.raw.kind === 'POSITIVE_SLATS' && (() => {
                      const slats = entry.raw as PositiveSlatsVolume;
                      const updateSlats = (patch: Partial<PositiveSlatsVolume>) =>
                        upsertPositiveVolume(rowId, effFace, { ...slats, ...patch });
                      return (
                        <div className="space-y-2">
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">عرض میله (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={slats.slatWidthMm}
                                onCommit={v => updateSlats({ slatWidthMm: Math.max(4, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">فاصله خالی (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={slats.gapMm}
                                onCommit={v => updateSlats({ gapMm: Math.max(2, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-emerald-300">برجستگی +Z (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={slats.thicknessMm}
                                onCommit={v => updateSlats({ thicknessMm: Math.max(1, v) })}
                              />
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="flex items-center gap-1.5">
                              <span className="text-[9.5px] text-[#9ca3af]">جهت:</span>
                              <select
                                disabled={!isSelectedEditable}
                                value={slats.orientation}
                                onChange={e =>
                                  updateSlats({ orientation: e.target.value as PositiveSlatsVolume['orientation'] })
                                }
                                className="rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#f3f4f6]"
                              >
                                <option value="VERTICAL">عمودی</option>
                                <option value="HORIZONTAL">افقی</option>
                              </select>
                            </label>
                            <label className="flex items-center gap-1">
                              <span className="text-[9.5px] text-[#9ca3af]">حاشیه:</span>
                              <StudioNumberInput
                                variant="raw"
                                className="w-16"
                                disabled={!isSelectedEditable}
                                value={slats.margins.left}
                                onCommit={v => {
                                  const m = Math.max(0, v);
                                  updateSlats({ margins: { top: m, bottom: m, left: m, right: m } });
                                }}
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })()}

                    {/* NEGATIVE FEATURE EDITORS */}
                    {entry.source === 'FEATURE' &&
                      (entry.raw.kind === 'RECT_CUTOUT' || entry.raw.kind === 'WINDOW_OPENING') &&
                      (() => {
                        const rect = entry.raw as RectCutoutFeature;
                        const updateRect = (patch: Partial<RectCutoutFeature>) =>
                          upsertFaceFeature(rowId, effFace, { ...rect, ...patch });
                        return (
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <button
                                type="button"
                                disabled={!isSelectedEditable}
                                data-testid={`vol-align-center-${rect.id}`}
                                onClick={() =>
                                  updateRect({
                                    refEdgeX: 'LEFT',
                                    refEdgeY: 'BOTTOM',
                                    centered: true,
                                    xMm: Math.round((pw / 2) * 10) / 10,
                                    yMm: Math.round((ph / 2) * 10) / 10,
                                  })
                                }
                                className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-500/25"
                              >
                                <Sparkles className="h-3 w-3" /> وسط کامل
                              </button>
                              <button
                                type="button"
                                disabled={!isSelectedEditable}
                                data-testid={`vol-flip-face-${rect.id}`}
                                onClick={() =>
                                  updateRect({ face: rect.face === 'FRONT' ? 'BACK' : 'FRONT' })
                                }
                                className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb] hover:bg-[#2a2e37]"
                              >
                                <ArrowLeftRight className="h-3 w-3" /> جلو ↔ پشت ({rect.face === 'BACK' ? 'پشت' : 'جلو'})
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-[#9ca3af]">عرض (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  disabled={!isSelectedEditable}
                                  value={rect.widthMm}
                                  onCommit={v => updateRect({ widthMm: Math.max(4, v) })}
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-[#9ca3af]">ارتفاع (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  disabled={!isSelectedEditable}
                                  value={rect.heightMm}
                                  onCommit={v => updateRect({ heightMm: Math.max(4, v) })}
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-rose-300">عمق −Z (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  disabled={!isSelectedEditable || rect.through}
                                  value={rect.through ? target.thicknessMm : (rect.depthMm ?? 6)}
                                  onCommit={v => updateRect({ depthMm: Math.max(1, v), through: false })}
                                />
                              </label>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-[#9ca3af]">X (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  allowNegative
                                  disabled={!isSelectedEditable}
                                  value={rect.xMm}
                                  onCommit={v => updateRect({ xMm: v })}
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-[#9ca3af]">Y (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  allowNegative
                                  disabled={!isSelectedEditable}
                                  value={rect.yMm}
                                  onCommit={v => updateRect({ yMm: v })}
                                />
                              </label>
                              <label className="space-y-0.5">
                                <span className="text-[9.5px] text-[#9ca3af]">گردی گوشه (mm)</span>
                                <StudioNumberInput
                                  variant="raw"
                                  disabled={!isSelectedEditable}
                                  value={rect.cornerRadiusMm}
                                  onCommit={v => updateRect({ cornerRadiusMm: Math.max(0, v) })}
                                />
                              </label>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="flex items-center gap-1 text-[10px] text-[#cbd5e1]">
                                <input
                                  type="checkbox"
                                  data-testid={`vol-through-${rect.id}`}
                                  disabled={!isSelectedEditable}
                                  checked={rect.through}
                                  onChange={e =>
                                    updateRect({
                                      through: e.target.checked,
                                      depthMm: e.target.checked ? undefined : (rect.depthMm ?? 6),
                                    })
                                  }
                                />
                                برش عبوری کامل
                              </label>
                              <label className="flex items-center gap-1 text-[10px] text-[#cbd5e1]">
                                <input
                                  type="checkbox"
                                  disabled={!isSelectedEditable}
                                  checked={rect.centered}
                                  onChange={e => updateRect({ centered: e.target.checked })}
                                />
                                از مرکز
                              </label>
                            </div>
                          </div>
                        );
                      })()}

                    {entry.source === 'FEATURE' && entry.raw.kind === 'CIRCULAR_HOLE' && (() => {
                      const hole = entry.raw as CircularHoleFeature;
                      const updateHole = (patch: Partial<CircularHoleFeature>) =>
                        upsertFaceFeature(rowId, effFace, { ...hole, ...patch });
                      return (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-align-center-${hole.id}`}
                              onClick={() =>
                                updateHole({
                                  refEdgeX: 'LEFT',
                                  refEdgeY: 'BOTTOM',
                                  xMm: Math.round((pw / 2) * 10) / 10,
                                  yMm: Math.round((ph / 2) * 10) / 10,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 text-[10px] text-sky-200"
                            >
                              <Sparkles className="h-3 w-3" /> وسط کامل
                            </button>
                            <button
                              type="button"
                              disabled={!isSelectedEditable}
                              data-testid={`vol-flip-face-${hole.id}`}
                              onClick={() => updateHole({ face: hole.face === 'FRONT' ? 'BACK' : 'FRONT' })}
                              className="inline-flex items-center gap-1 rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-0.5 text-[10px] text-[#e5e7eb]"
                            >
                              <ArrowLeftRight className="h-3 w-3" /> جلو ↔ پشت ({hole.face === 'BACK' ? 'پشت' : 'جلو'})
                            </button>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">قطر (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={hole.diameterMm}
                                onCommit={v => updateHole({ diameterMm: Math.max(2, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">مرکز X</span>
                              <StudioNumberInput
                                variant="raw"
                                allowNegative
                                disabled={!isSelectedEditable}
                                value={hole.xMm}
                                onCommit={v => updateHole({ xMm: v })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">مرکز Y</span>
                              <StudioNumberInput
                                variant="raw"
                                allowNegative
                                disabled={!isSelectedEditable}
                                value={hole.yMm}
                                onCommit={v => updateHole({ yMm: v })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-rose-300">عمق −Z</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable || hole.through}
                                value={hole.through ? target.thicknessMm : (hole.depthMm ?? 12)}
                                onCommit={v => updateHole({ depthMm: Math.max(1, v), through: false })}
                              />
                            </label>
                          </div>
                          <label className="flex items-center gap-1 text-[10px] text-[#cbd5e1]">
                            <input
                              type="checkbox"
                              data-testid={`vol-through-${hole.id}`}
                              disabled={!isSelectedEditable}
                              checked={hole.through}
                              onChange={e =>
                                updateHole({
                                  through: e.target.checked,
                                  depthMm: e.target.checked ? undefined : (hole.depthMm ?? 12),
                                })
                              }
                            />
                            سوراخ عبوری کامل
                          </label>
                        </div>
                      );
                    })()}

                    {entry.source === 'FEATURE' && entry.raw.kind === 'CORNER_NOTCH_L' && (() => {
                      const notch = entry.raw as CornerNotchLFeature;
                      const updateNotch = (patch: Partial<CornerNotchLFeature>) =>
                        upsertFaceFeature(rowId, effFace, { ...notch, ...patch });
                      return (
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">گوشه</span>
                            <select
                              disabled={!isSelectedEditable}
                              value={notch.corner}
                              onChange={e => updateNotch({ corner: e.target.value as CornerNotchLFeature['corner'] })}
                              className="w-full rounded border border-[#454a54] bg-[#1c1e22] px-1.5 py-1 text-[10px] text-[#f3f4f6]"
                            >
                              <option value="TR">بالا راست (TR)</option>
                              <option value="TL">بالا چپ (TL)</option>
                              <option value="BR">پایین راست (BR)</option>
                              <option value="BL">پایین چپ (BL)</option>
                            </select>
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">عرض برش</span>
                            <StudioNumberInput
                              variant="raw"
                              disabled={!isSelectedEditable}
                              value={notch.notchWidthMm}
                              onCommit={v => updateNotch({ notchWidthMm: Math.max(5, v) })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">ارتفاع برش</span>
                            <StudioNumberInput
                              variant="raw"
                              disabled={!isSelectedEditable}
                              value={notch.notchHeightMm}
                              onCommit={v => updateNotch({ notchHeightMm: Math.max(5, v) })}
                            />
                          </label>
                        </div>
                      );
                    })()}

                    {entry.source === 'MACHINING' && (() => {
                      const op = entry.raw as MachiningOperation;
                      if (op.kind === 'KAF_TARASH') {
                        return (
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-rose-300">عمق کف‌تراش</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.depthMm}
                                onCommit={v => upsertMachiningOperation(rowId, effFace, { ...op, depthMm: Math.max(0.5, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">تعداد بخش</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.segments}
                                onCommit={v =>
                                  upsertMachiningOperation(rowId, effFace, {
                                    ...op,
                                    segments: Math.min(4, Math.max(1, Math.round(v))) as 1 | 2 | 3 | 4,
                                  })
                                }
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">حاشیه (mm)</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.margins.top}
                                onCommit={v => {
                                  const m = Math.max(0, v);
                                  upsertMachiningOperation(rowId, effFace, {
                                    ...op,
                                    margins: { top: m, bottom: m, left: m, right: m },
                                  });
                                }}
                              />
                            </label>
                          </div>
                        );
                      }
                      if (op.kind === 'CNC_GROOVE') {
                        return (
                          <div className="grid grid-cols-3 gap-1.5">
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">فاصله از لبه</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.offsetMm}
                                onCommit={v => upsertMachiningOperation(rowId, effFace, { ...op, offsetMm: Math.max(0, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-[#9ca3af]">عرض شیار</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.widthMm}
                                onCommit={v => upsertMachiningOperation(rowId, effFace, { ...op, widthMm: Math.max(1, v) })}
                              />
                            </label>
                            <label className="space-y-0.5">
                              <span className="text-[9.5px] text-rose-300">عمق −Z</span>
                              <StudioNumberInput
                                variant="raw"
                                disabled={!isSelectedEditable}
                                value={op.depthMm}
                                onCommit={v => upsertMachiningOperation(rowId, effFace, { ...op, depthMm: Math.max(0, v) })}
                              />
                            </label>
                          </div>
                        );
                      }
                      return (
                        <div className="text-[10px] text-[#9ca3af]">
                          تنظیمات کامل این عملیات در بخش «قاب، بوم و ابزار سطح» نیز در دسترس است.
                        </div>
                      );
                    })()}

                    {entry.source === 'ELEMENT' && (() => {
                      const el = entry.raw as SurfaceElement;
                      return (
                        <div className="grid grid-cols-3 gap-1.5">
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">فاصله از لبه</span>
                            <StudioNumberInput
                              variant="raw"
                              disabled={!isSelectedEditable}
                              value={el.offsetMm}
                              onCommit={v => updateSurfaceElement(rowId, effFace, el.id, { offsetMm: Math.max(0, v) })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">عرض (mm)</span>
                            <StudioNumberInput
                              variant="raw"
                              disabled={!isSelectedEditable}
                              value={el.widthMm}
                              onCommit={v => updateSurfaceElement(rowId, effFace, el.id, { widthMm: Math.max(1, v) })}
                            />
                          </label>
                          <label className="space-y-0.5">
                            <span className="text-[9.5px] text-[#9ca3af]">عمق (0=روکار)</span>
                            <StudioNumberInput
                              variant="raw"
                              disabled={!isSelectedEditable}
                              value={el.depthMm}
                              onCommit={v => updateSurfaceElement(rowId, effFace, el.id, { depthMm: Math.max(0, v) })}
                            />
                          </label>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
