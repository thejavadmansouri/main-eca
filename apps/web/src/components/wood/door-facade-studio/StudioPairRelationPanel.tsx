'use client';

import * as React from 'react';
import { boardPair, PiecePairActions } from './PiecePairActions';
import {
  solveParametricAssembly,
  type FaceCanvas,
  type ParametricAssemblySpec,
  type ParametricConstraint,
  type ParametricPart,
  type PartJointRelation,
  type StaveIntegrityMode,
  type StaveJointToPrev,
  type StaveMiterTiming,
  type StaveSpec,
  type StudioFlatPanelSpec,
  type StudioRow,
} from '@warehouse-os/wood-engine';
import {
  AlertTriangle,
  ArrowLeftRight,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Link2,
  Lock,
  Maximize2,
  Minimize2,
  Ruler,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { getSuggestedCabinetColors } from '@/lib/ral-colors';
import { cn } from '@/lib/utils';
import { CAD_THEME } from './cad-theme';
import {
  resolveColumnDeductForOverlap,
  resolvePairContext,
} from './pair-relation-helpers';
import { formatMmForUnit } from './shorthand-parser';
import { StudioNumberInput } from './StudioNumberInput';
import { CadTip } from './StudioTooltip';
import {
  useStudioStore,
  type StudioDisplayUnit,
  type StudioPartRef,
} from './studio-store';

const HUD_POS_STORAGE_KEY = 'kardo-studio-pair-hud-pos';

const MULTI_COATING_CHOICES = [
  { value: 'POLYURETHANE', labelFa: 'پلی‌اورتان' },
  { value: 'HIGHGLOSS', labelFa: 'هایگلاس' },
  { value: 'MEMBRANE', labelFa: 'ممبران' },
  { value: 'VENEER', labelFa: 'روکش چوب' },
  { value: 'RAW', labelFa: 'خام' },
] as const;

const MULTI_THICKNESS_PRESETS = [16, 18, 25, 36] as const;

function readSavedHudPos(): { x: number; y: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(HUD_POS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (
      typeof parsed?.x === 'number' &&
      Number.isFinite(parsed.x) &&
      typeof parsed?.y === 'number' &&
      Number.isFinite(parsed.y)
    ) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeSavedHudPos(pos: { x: number; y: number } | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (pos) {
      window.localStorage.setItem(HUD_POS_STORAGE_KEY, JSON.stringify(pos));
    } else {
      window.localStorage.removeItem(HUD_POS_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function fmtGap(mm: number, unit: StudioDisplayUnit): string {
  const sign = mm > 0 ? '+' : mm < 0 ? '−' : '';
  return `${sign}${formatMmForUnit(Math.abs(mm), unit)}${unit}`;
}

function PairJointSchematicSvg({
  kind,
  clearanceMm = 0,
  grooveDepthMm = 6,
  deductLabelFa,
}: {
  kind: PartJointRelation['kind'];
  clearanceMm?: number;
  grooveDepthMm?: number;
  deductLabelFa: string;
}) {
  return (
    <svg
      viewBox="0 0 220 74"
      className="h-[68px] w-full rounded-[2px] border border-[#3c3e45] bg-[#18191c]"
      role="img"
      aria-label="شماتیک مقطع اتصال جفت‌قطعه"
    >
      {/* Part B: Vertical / teal */}
      <rect
        x="34"
        y="14"
        width="20"
        height="48"
        fill="rgba(45, 212, 191, 0.2)"
        stroke="#2dd4bf"
        strokeWidth="1.4"
      />
      <text x="44" y="42" textAnchor="middle" fontSize="9" fill="#2dd4bf" fontWeight="700">
        B
      </text>

      {/* Part A: Horizontal / CAD blue */}
      {kind === 'MITER' ? (
        <polygon
          points="54,14 176,14 176,34 34,34"
          fill="rgba(47, 127, 224, 0.28)"
          stroke="#5ca7f8"
          strokeWidth="1.4"
        />
      ) : kind === 'OVER_UNDER' ? (
        <rect
          x="34"
          y="10"
          width="142"
          height="18"
          fill="rgba(47, 127, 224, 0.28)"
          stroke="#5ca7f8"
          strokeWidth="1.4"
        />
      ) : kind === 'UNDER_OVER' ? (
        <rect
          x="54"
          y="22"
          width="122"
          height="18"
          fill="rgba(47, 127, 224, 0.28)"
          stroke="#5ca7f8"
          strokeWidth="1.4"
        />
      ) : kind === 'GROOVE' ? (
        <>
          <rect
            x="47"
            y="20"
            width="129"
            height="18"
            fill="rgba(47, 127, 224, 0.28)"
            stroke="#5ca7f8"
            strokeWidth="1.4"
          />
          <rect
            x="47"
            y="19"
            width="7"
            height="20"
            fill="none"
            stroke="#d89b38"
            strokeDasharray="2 1"
          />
          <text x="115" y="54" textAnchor="middle" fontSize="8" fill="#d89b38">
            عمق شیار: {grooveDepthMm}mm
          </text>
        </>
      ) : kind === 'SPACED' ? (
        <>
          <rect
            x="72"
            y="18"
            width="104"
            height="18"
            fill="rgba(47, 127, 224, 0.28)"
            stroke="#5ca7f8"
            strokeWidth="1.4"
          />
          <line x1="54" y1="27" x2="72" y2="27" stroke="#d89b38" strokeWidth="1.5" strokeDasharray="2 1" />
          <text x="115" y="54" textAnchor="middle" fontSize="8" fill="#d89b38">
            فاصله: {clearanceMm}mm
          </text>
        </>
      ) : (
        <rect
          x={54}
          y="14"
          width="122"
          height="18"
          fill="rgba(47, 127, 224, 0.28)"
          stroke="#5ca7f8"
          strokeWidth="1.4"
        />
      )}

      <text x="118" y="27" textAnchor="middle" fontSize="9" fill="#e1e3e8" fontWeight="700">
        A
      </text>
      <text x="110" y="67" textAnchor="middle" fontSize="8" fill="#9fa5b0">
        {deductLabelFa}
      </text>
    </svg>
  );
}

function ColumnCornerSvg({
  kind,
  deductFrom,
  aIsPrev,
}: {
  kind: 'NONE' | 'BUTT' | 'MITER';
  deductFrom: 'PREV' | 'CURR' | 'NEITHER';
  aIsPrev: boolean;
}) {
  const overlapA = kind === 'BUTT' && deductFrom === (aIsPrev ? 'CURR' : 'PREV');
  const overlapB = kind === 'BUTT' && deductFrom === (aIsPrev ? 'PREV' : 'CURR');
  return (
    <svg
      viewBox="0 0 180 68"
      className="h-[62px] w-full rounded-[2px] border border-[#3c3e45] bg-[#18191c]"
      role="img"
      aria-label="شماتیک اتصال گوشه ستون"
    >
      {kind === 'MITER' ? (
        <>
          <polygon points="36,16 124,16 106,34 36,34" fill="rgba(47,127,224,0.3)" stroke="#5ca7f8" strokeWidth="1.3" />
          <polygon points="124,16 124,58 106,58 106,34" fill="rgba(45,212,191,0.28)" stroke="#2dd4bf" strokeWidth="1.3" />
          <line x1="124" y1="16" x2="106" y2="34" stroke="#e1e3e8" strokeWidth="1.4" />
        </>
      ) : overlapA ? (
        <>
          <rect x="36" y="16" width="88" height="18" fill="rgba(47,127,224,0.3)" stroke="#5ca7f8" strokeWidth="1.3" />
          <rect x="106" y="34" width="18" height="26" fill="rgba(45,212,191,0.28)" stroke="#2dd4bf" strokeWidth="1.3" />
        </>
      ) : overlapB ? (
        <>
          <rect x="36" y="16" width="70" height="18" fill="rgba(47,127,224,0.3)" stroke="#5ca7f8" strokeWidth="1.3" />
          <rect x="106" y="16" width="18" height="44" fill="rgba(45,212,191,0.28)" stroke="#2dd4bf" strokeWidth="1.3" />
        </>
      ) : (
        <>
          <rect x="36" y="16" width="72" height="18" fill="rgba(47,127,224,0.3)" stroke="#5ca7f8" strokeWidth="1.3" />
          <rect x="108" y="34" width="18" height="26" fill="rgba(45,212,191,0.28)" stroke="#2dd4bf" strokeWidth="1.3" />
        </>
      )}
      <text x="72" y="28" textAnchor="middle" fontSize="8.5" fill="#e1e3e8" fontWeight="700">A</text>
      <text x="115" y="48" textAnchor="middle" fontSize="8.5" fill="#2dd4bf" fontWeight="700">B</text>
    </svg>
  );
}

export function StudioPairRelationPanel({onPairDone}: {onPairDone?: (id:string) => void} = {}): React.JSX.Element | null {
  const draft = useStudioStore(s => s.draft);
  const compiledPlan = useStudioStore(s => s.compiledPlan);
  const displayUnit = useStudioStore(s => s.displayUnit);
  const activeTool = useStudioStore(s => s.activeTool);
  const selectedPartPair = useStudioStore(s => s.selectedPartPair);
  const selectedParts = useStudioStore(s => s.selectedParts);
  const pairAnchorPart = useStudioStore(s => s.pairAnchorPart);
  const swapSelectedPartPair = useStudioStore(s => s.swapSelectedPartPair);
  const clearSelectedPartPair = useStudioStore(s => s.clearSelectedPartPair);
  const removePartFromSelection = useStudioStore(s => s.removePartFromSelection);
  const makePartSelectionAnchor = useStudioStore(s => s.makePartSelectionAnchor);
  const upsertParametricPairJoint = useStudioStore(s => s.upsertParametricPairJoint);
  const removeParametricPartJoint = useStudioStore(s => s.removeParametricPartJoint);
  const upsertParametricPairConstraint = useStudioStore(s => s.upsertParametricPairConstraint);
  const updateParametricAssembly = useStudioStore(s => s.updateParametricAssembly);
  const updateParametricPart = useStudioStore(s => s.updateParametricPart);
  const togglePartLock = useStudioStore(s => s.togglePartLock);
  const toggleScenePartHidden = useStudioStore(s => s.toggleScenePartHidden);
  const setRowLocked = useStudioStore(s => s.setRowLocked);
  const setRowHiddenInScene = useStudioStore(s => s.setRowHiddenInScene);
  const duplicateRow = useStudioStore(s => s.duplicateRow);
  const deleteRows = useStudioStore(s => s.deleteRows);
  const updateColumnStave = useStudioStore(s => s.updateColumnStave);
  const updateCompositeSubItemTransform3D = useStudioStore(s => s.updateCompositeSubItemTransform3D);
  const updateRow = useStudioStore(s => s.updateRow);
  const updateFaceCanvas = useStudioStore(s => s.updateFaceCanvas);

  const [gapAxis, setGapAxis] = React.useState<'X' | 'Y' | 'Z'>('X');
  const [gapValueMm, setGapValueMm] = React.useState<number>(50);
  const [multiDistributeAxis, setMultiDistributeAxis] = React.useState<'X' | 'Z' | 'Y'>('X');
  const [minimized, setMinimized] = React.useState<boolean>(false);
  React.useEffect(() => { setMinimized(false); }, [selectedParts]);
  const [pos, setPos] = React.useState<{ x: number; y: number } | null>(() => readSavedHudPos());
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const dragSessionRef = React.useRef<{
    startClientX: number;
    startClientY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const clampPosition = React.useCallback((rawX: number, rawY: number) => {
    const el = panelRef.current;
    const parent = (el?.offsetParent as HTMLElement | null) ?? el?.parentElement ?? null;
    const parentW = parent && parent.clientWidth > 0 ? parent.clientWidth : 1200;
    const parentH = parent && parent.clientHeight > 0 ? parent.clientHeight : 800;
    const elW = el && el.offsetWidth > 0 ? el.offsetWidth : 348;
    const maxX = Math.max(8, parentW - elW - 8);
    const maxY = Math.max(8, parentH - 44);
    return {
      x: Math.round(Math.min(maxX, Math.max(8, rawX))),
      y: Math.round(Math.min(maxY, Math.max(8, rawY))),
    };
  }, []);

  React.useEffect(() => {
    writeSavedHudPos(pos);
  }, [pos]);

  const startDragAt = React.useCallback(
    (clientX: number, clientY: number) => {
      const el = panelRef.current;
      const originX = pos ? pos.x : (el?.offsetLeft ?? 8);
      const originY = pos ? pos.y : (el?.offsetTop ?? 8);
      dragSessionRef.current = {
        startClientX: clientX,
        startClientY: clientY,
        originX,
        originY,
      };
    },
    [pos],
  );

  React.useEffect(() => {
    const handleMouseMove = (ev: MouseEvent) => {
      const sess = dragSessionRef.current;
      if (!sess) return;
      const next = clampPosition(
        sess.originX + (ev.clientX - sess.startClientX),
        sess.originY + (ev.clientY - sess.startClientY),
      );
      setPos(next);
    };
    const handleTouchMove = (ev: TouchEvent) => {
      const sess = dragSessionRef.current;
      const touch = ev.touches[0];
      if (!sess || !touch) return;
      const next = clampPosition(
        sess.originX + (touch.clientX - sess.startClientX),
        sess.originY + (touch.clientY - sess.startClientY),
      );
      setPos(next);
    };
    const endDrag = () => {
      dragSessionRef.current = null;
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', endDrag);
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', endDrag);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', endDrag);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', endDrag);
    };
  }, [clampPosition]);

  const activeParts: StudioPartRef[] = React.useMemo(() => {
    if (selectedParts.length >= 2) return selectedParts;
    if (selectedPartPair) return [selectedPartPair[0], selectedPartPair[1]];
    return [];
  }, [selectedParts, selectedPartPair]);

  const effectivePair: [StudioPartRef, StudioPartRef] | null = React.useMemo(() => {
    if (selectedPartPair) return selectedPartPair;
    if (activeParts.length >= 2) return [activeParts[0]!, activeParts[1]!];
    return null;
  }, [selectedPartPair, activeParts]);

  const pairCtx = React.useMemo(() => {
    if (!effectivePair || activeParts.length >= 3) return null;
    return resolvePairContext(draft, effectivePair, compiledPlan);
  }, [draft, effectivePair, activeParts.length, compiledPlan]);

  React.useEffect(() => {
    if (pairCtx?.category === 'PARAMETRIC_PAIR') {
      const firstGap = pairCtx.existingConstraints.find(c => c.kind === 'GAP_BETWEEN');
      if (firstGap && typeof firstGap.gapsMm === 'number') {
        setGapValueMm(firstGap.gapsMm);
        if (firstGap.axis) setGapAxis(firstGap.axis);
      } else if (pairCtx.isStemwarePair) {
        setGapAxis('X');
        setGapValueMm(50);
      }
    }
  }, [pairCtx]);

  // Waiting banner for 1-click Pair Connect mode (before 2nd piece is picked)
  if (activeParts.length < 2 && activeTool === 'pair_connect') {
    return (
      <div
        dir="rtl"
        data-testid="pair-connect-mode-banner"
        className="pointer-events-auto absolute top-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-[2px] border border-[#2f7fe0] bg-[#114c86]/95 px-3 py-1 text-[10.5px] text-white shadow-xl"
      >
        <Link2 className="h-3.5 w-3.5 shrink-0" />
        <span>
          {pairAnchorPart
            ? `قطعه اول: «${pairAnchorPart.labelFa}» — اکنون روی قطعه دوم کلیک کنید`
            : 'حالت اتصال جفت‌قطعه فعال است — روی قطعه اول و سپس قطعه دوم کلیک کنید'}
        </span>
        <button
          type="button"
          data-testid="pair-connect-cancel-btn"
          onClick={() => clearSelectedPartPair()}
          className="rounded-[2px] border border-white/25 bg-black/20 px-1.5 py-0.5 text-[9.5px] hover:bg-black/40"
        >
          لغو (Esc)
        </button>
      </div>
    );
  }

  if (activeParts.length < 2) return null;
  const isMultiMode = activeParts.length >= 3;
  if (!isMultiMode && !pairCtx) return null;

  const refA = activeParts[0]!;
  const refB = activeParts[1]!;

  const renderBody = () => {
    if (!pairCtx) return null;
    if (pairCtx.category === 'UNSUPPORTED_PAIR') {
      return (
        <div className="rounded-[2px] border border-dashed border-[#3c3e45] bg-[#18191c] p-2 text-[10px] text-[#9fa5b0]">
          {pairCtx.reasonFa}
        </div>
      );
    }

    if (pairCtx.category === 'PARAMETRIC_PAIR') {
      const {
        row,
        partA,
        partB,
        existingJoint,
        gapMm,
        isColliding,
        isStemwarePair,
        stemwareRole,
      } = pairCtx;
      const curKind: PartJointRelation['kind'] = existingJoint?.kind ?? 'FREE';
      const original = existingJoint?.deductFrom ?? 'NEITHER';
      const curDeduct = !pairCtx.jointReversed || original === 'NEITHER' ? original :
        original === 'PART_A' ? 'PART_B' : 'PART_A';
      const curClearance = existingJoint?.clearanceMm ?? 0;
      const curGrooveDepth = existingJoint?.grooveDepthMm ?? 6;
      const curGrooveEng = existingJoint?.grooveEngagementMm ?? 6;

      const applyJoint = (patch: Partial<PartJointRelation> & { kind: PartJointRelation['kind'] }) => {
        const deductFrom = patch.deductFrom ?? (patch.kind === 'INSET' ? 'PART_A' : 'NEITHER');
        upsertParametricPairJoint(row.studioRowId, {
          jointId: existingJoint?.jointId ?? `pair-${partA.partId}-${partB.partId}`,
          partAId: partA.partId,
          edgeOrFaceA: (pairCtx.jointReversed ? existingJoint?.edgeOrFaceB : existingJoint?.edgeOrFaceA) ?? 'EDGE',
          partBId: partB.partId,
          edgeOrFaceB: (pairCtx.jointReversed ? existingJoint?.edgeOrFaceA : existingJoint?.edgeOrFaceB) ?? 'FACE',
          clearanceMm: patch.clearanceMm ?? (curKind === patch.kind ? curClearance : patch.kind === 'SPACED' ? 2 : 0),
          ...(patch.kind === 'GROOVE' ? {grooveDepthMm:curGrooveDepth,grooveEngagementMm:curGrooveEng,
            grooveSetbackMm:existingJoint?.grooveSetbackMm} : {}),
          ...(patch.angleDeg !== undefined ? { angleDeg: patch.angleDeg } : {}),
          ...(patch.grooveDepthMm !== undefined ? { grooveDepthMm: patch.grooveDepthMm } : {}),
          ...(patch.grooveEngagementMm !== undefined ? { grooveEngagementMm: patch.grooveEngagementMm } : {}),
          ...patch,
          deductFrom,
        });
      };

      const stemPart = stemwareRole === 'B' ? partB : partA;
      const wallPart = stemwareRole === 'B' ? partA : partB;

      const deductLabelFa =
        curDeduct === 'PART_A'
          ? `کسر ضخامت از ${partA.label}`
          : curDeduct === 'PART_B'
            ? `کسر ضخامت از ${partB.label}`
            : 'بدون کسر ضخامت';

      return (
        <div className="space-y-2">
          {isColliding && (
            <div
              data-testid="pair-collision-warning"
              className="flex items-center gap-1.5 rounded-[2px] border border-[#dc5b5b]/50 bg-[#dc5b5b]/15 px-2 py-1 text-[10px] text-[#fca5a5]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#dc5b5b]" />
              <span>تداخل فیزیکی بین A و B تشخیص داده شد — نوع اتصال یا فاصله را اصلاح کنید.</span>
            </div>
          )}

          {/* Live relative gap strip */}
          <div className="grid grid-cols-3 gap-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 py-1 text-center font-mono text-[9.5px]">
            <div>
              <span className="text-[#8d939e]">ΔX </span>
              <span className={gapMm.dx < -0.5 ? 'text-[#dc5b5b]' : 'text-[#e1e3e8]'}>
                {fmtGap(gapMm.dx, displayUnit)}
              </span>
            </div>
            <div>
              <span className="text-[#8d939e]">ΔY </span>
              <span className={gapMm.dy < -0.5 ? 'text-[#dc5b5b]' : 'text-[#e1e3e8]'}>
                {fmtGap(gapMm.dy, displayUnit)}
              </span>
            </div>
            <div>
              <span className="text-[#8d939e]">ΔZ </span>
              <span className={gapMm.dz < -0.5 ? 'text-[#dc5b5b]' : 'text-[#e1e3e8]'}>
                {fmtGap(gapMm.dz, displayUnit)}
              </span>
            </div>
          </div>

          {/* Stemware Rack Smart Presets */}
          {isStemwarePair && (
            <div
              data-testid="pair-stemware-presets"
              className="space-y-1 rounded-[2px] border border-[#2f7fe0]/40 bg-[#114c86]/20 p-1.5"
            >
              <div className="text-[10px] font-semibold text-[#e1e3e8]">
                پریست‌های سریع جاگیلاسی ↔ دیواره / سقف
              </div>
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  data-testid="pair-preset-stemware-safe50"
                  onClick={() => {
                    applyJoint({ kind: 'SPACED', deductFrom: 'NEITHER', clearanceMm: 50 });
                    upsertParametricPairConstraint(row.studioRowId, {
                      constraintId: `c-stem-gap-x-${stemPart.partId}-${wallPart.partId}`,
                      kind: 'GAP_BETWEEN',
                      targetPartId: stemPart.partId,
                      referencePartId: wallPart.partId,
                      axis: 'X',
                      gapsMm: 50,
                      enabled: true,
                    });
                  }}
                  className="rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-1.5 py-0.5 text-[9.5px] font-medium text-white hover:bg-[#1f6fd0]"
                >
                  فاصله ایمن گیلاس (۵۰mm)
                </button>
                <button
                  type="button"
                  data-testid="pair-preset-stemware-flush0"
                  onClick={() => {
                    applyJoint({ kind: 'INSET', deductFrom: 'NEITHER', clearanceMm: 0 });
                    upsertParametricPairConstraint(row.studioRowId, {
                      constraintId: `c-stem-flush-x-${stemPart.partId}-${wallPart.partId}`,
                      kind: 'GAP_BETWEEN',
                      targetPartId: stemPart.partId,
                      referencePartId: wallPart.partId,
                      axis: 'X',
                      gapsMm: 0,
                      enabled: true,
                    });
                  }}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  چسبیده به دیواره (۰mm)
                </button>
                <button
                  type="button"
                  data-testid="pair-preset-stemware-groove6"
                  onClick={() =>
                    applyJoint({
                      kind: 'GROOVE',
                      deductFrom: 'NEITHER',
                      clearanceMm: 0,
                      grooveDepthMm: 6,
                      grooveEngagementMm: 6,
                    })
                  }
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  داخل شیار دیواره (۶mm)
                </button>
                <button
                  type="button"
                  data-testid="pair-preset-stemware-align-front"
                  onClick={() =>
                    upsertParametricPairConstraint(row.studioRowId, {
                      constraintId: `c-stem-align-z-${stemPart.partId}-${wallPart.partId}`,
                      kind: 'ALIGN',
                      targetPartId: stemPart.partId,
                      referencePartId: wallPart.partId,
                      axis: 'Z',
                      alignMode: 'MAX',
                      enabled: true,
                    })
                  }
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  تراز لبه جلو (Z)
                </button>
                <button
                  type="button"
                  data-testid="pair-preset-stemware-under-top"
                  onClick={() =>
                    upsertParametricPairConstraint(row.studioRowId, {
                      constraintId: `c-stem-gap-y-${stemPart.partId}-${wallPart.partId}`,
                      kind: 'GAP_BETWEEN',
                      targetPartId: stemPart.partId,
                      referencePartId: wallPart.partId,
                      axis: 'Y',
                      gapsMm: 0,
                      enabled: true,
                    })
                  }
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  نصب زیر سقف/طبقه (Y)
                </button>
              </div>
            </div>
          )}

          {/* Joinery Mode Buttons */}
          <div className="space-y-1">
            <div className="text-[10px] font-semibold text-[#9fa5b0]">نوع اتصال و همپوشانی (Joinery)</div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['MITER', 'فارسی ۴۵°', { kind: 'MITER', deductFrom: 'NEITHER', angleDeg: 45 }],
                  ['OVER_UNDER', 'A روی B', { kind: 'OVER_UNDER', deductFrom: 'PART_B' }],
                  ['UNDER_OVER', 'B روی A', { kind: 'UNDER_OVER', deductFrom: 'PART_A' }],
                  ['INSET', 'توکار (کسر A)', { kind: 'INSET', deductFrom: 'PART_A' }],
                  ['GROOVE', 'شیار / کام', { kind: 'GROOVE', deductFrom: 'PART_A', grooveDepthMm: 6, grooveEngagementMm: 6 }],
                  ['BUTT_NO_DEDUCT', 'لب‌به‌لب', { kind: 'BUTT_NO_DEDUCT', deductFrom: 'NEITHER' }],
                  ['SPACED', 'با فاصله', { kind: 'SPACED', deductFrom: 'NEITHER', clearanceMm: 2 }],
                ] as const
              ).map(([btnKind, labelFa, patch]) => (
                <button
                  key={btnKind}
                  type="button"
                  data-testid={`pair-joint-btn-${btnKind}`}
                  onClick={() => applyJoint(patch)}
                  className={cn(
                    'rounded-[2px] border px-1.5 py-1 text-[10px] font-medium transition-colors',
                    curKind === btnKind
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]',
                  )}
                >
                  {labelFa}
                </button>
              ))}
            </div>
          </div>

          <PairJointSchematicSvg
            kind={curKind}
            clearanceMm={curClearance}
            grooveDepthMm={curGrooveDepth}
            deductLabelFa={deductLabelFa}
          />

          {/* Fine Deduction & Clearances */}
          <div className="space-y-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] text-[#9fa5b0]">کسر ضخامت از:</span>
              <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#212226]">
                {(
                  [
                    ['PART_A', 'A'],
                    ['PART_B', 'B'],
                    ['NEITHER', 'هیچ‌کدام'],
                  ] as const
                ).map(([dVal, dLbl]) => (
                  <button
                    key={dVal}
                    type="button"
                    data-testid={`pair-deduct-${dVal}`}
                    onClick={() => applyJoint({ kind: curKind === 'FREE' ? 'INSET' : curKind, deductFrom: dVal })}
                    className={cn(
                      'px-1.5 py-0.5 text-[9.5px]',
                      curDeduct === dVal
                        ? 'bg-[#114c86] text-white'
                        : 'text-[#9fa5b0] hover:bg-[#36383e]',
                    )}
                  >
                    {dLbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] text-[#8d939e]">لقی / فاصله:</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  min={0}
                  aria-label="لقی اتصال"
                  value={curClearance}
                  onCommit={mm =>
                    applyJoint({
                      kind: curKind === 'FREE' ? 'SPACED' : curKind,
                      clearanceMm: mm,
                      deductFrom: curDeduct,
                    })
                  }
                  className="h-5 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
                />
              </label>

              {curKind === 'GROOVE' && (
                <label className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] text-[#8d939e]">عمق شیار:</span>
                  <StudioNumberInput
                    variant="raw"
                    displayUnit={displayUnit}
                    min={0}
                    aria-label="عمق شیار"
                    value={curGrooveDepth}
                    onCommit={mm =>
                      applyJoint({
                        kind: 'GROOVE',
                        grooveDepthMm: mm,
                        grooveEngagementMm: curGrooveEng === curGrooveDepth ? mm : Math.min(curGrooveEng, mm),
                        deductFrom: curDeduct,
                      })
                    }
                    className="h-5 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
                  />
                </label>
              )}
            </div>
          </div>

          {/* Relative Alignment & Parametric Gap */}
          <div className="space-y-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1 text-[10px] font-semibold text-[#d9dde4]">
                <Ruler className="h-3 w-3 text-[#9fa5b0]" />
                <span>تراز و فاصله نسبی (A نسبت به B)</span>
              </span>
              <div className="inline-flex overflow-hidden rounded-[2px] border border-[#3c3e45] bg-[#212226]">
                {(['X', 'Y', 'Z'] as const).map(ax => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => setGapAxis(ax)}
                    className={cn(
                      'px-1.5 py-0.5 font-mono text-[9.5px]',
                      gapAxis === ax ? 'bg-[#114c86] text-white' : 'text-[#9fa5b0] hover:bg-[#36383e]',
                    )}
                  >
                    {ax}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ['MIN', 'شروع (MIN)'],
                  ['CENTER', 'وسط'],
                  ['MAX', 'انتها (MAX)'],
                ] as const
              ).map(([mode, lbl]) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`pair-align-${mode}`}
                  onClick={() =>
                    upsertParametricPairConstraint(row.studioRowId, {
                      constraintId: `pair-align-${gapAxis}-${partA.partId}-${partB.partId}`,
                      kind: 'ALIGN',
                      targetPartId: partA.partId,
                      referencePartId: partB.partId,
                      axis: gapAxis,
                      alignMode: mode,
                      enabled: true,
                    })
                  }
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#d9dde4] hover:bg-[#36383e]"
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[9.5px] text-[#8d939e]">فاصله ({displayUnit}):</span>
              <StudioNumberInput
                variant="raw"
                displayUnit={displayUnit}
                allowNegative
                aria-label="فاصله نسبی قطعات"
                value={gapValueMm}
                onCommit={mm => setGapValueMm(mm)}
                className="h-5 flex-1 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
              />
              <button
                type="button"
                data-testid="pair-apply-gap-btn"
                onClick={() =>
                  upsertParametricPairConstraint(row.studioRowId, {
                    constraintId: `pair-gap-${gapAxis}-${partA.partId}-${partB.partId}`,
                    kind: 'GAP_BETWEEN',
                    targetPartId: partA.partId,
                    referencePartId: partB.partId,
                    axis: gapAxis,
                    gapsMm: gapValueMm,
                    enabled: true,
                  })
                }
                className="rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 py-0.5 text-[9.5px] font-medium text-white hover:bg-[#1f6fd0]"
              >
                اعمال فاصله
              </button>
            </div>
          </div>

          {existingJoint && (
            <button
              type="button"
              data-testid="pair-remove-joint-btn"
              onClick={() => removeParametricPartJoint(row.studioRowId, existingJoint.jointId)}
              className="flex w-full items-center justify-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] py-1 text-[10px] text-[#dc5b5b] hover:bg-[#36383e]"
            >
              <Trash2 className="h-3 w-3" />
              <span>حذف اتصال بین این دو قطعه</span>
            </button>
          )}
        </div>
      );
    }

    if (pairCtx.category === 'COLUMN_STAVE_ADJACENT') {
      const { row, staveA, staveB, jointOwnerStave, aIsPrev } = pairCtx;
      const curJoint = jointOwnerStave.jointToPrev ?? {
        kind: 'MITER' as const,
        angleDeg: 90,
        deductFrom: 'NEITHER' as const,
        offsetZMm: 0,
      };
      const curAngle = curJoint.angleDeg ?? 90;
      const curOffsetZ = curJoint.offsetZMm ?? 0;

      const patchOwnerJoint = (next: StaveJointToPrev) => {
        updateColumnStave(row.studioRowId, jointOwnerStave.id, s => ({
          ...s,
          jointToPrev: next,
        }));
      };

      const isMiter = curJoint.kind === 'MITER';
      const deductOverlapA = resolveColumnDeductForOverlap(aIsPrev, 'A');
      const deductOverlapB = resolveColumnDeductForOverlap(aIsPrev, 'B');
      const isOverlapA = curJoint.kind === 'BUTT' && curJoint.deductFrom === deductOverlapA;
      const isOverlapB = curJoint.kind === 'BUTT' && curJoint.deductFrom === deductOverlapB;
      const isPlainButt = curJoint.kind === 'BUTT' && curJoint.deductFrom === 'NEITHER';

      const miterTiming: StaveMiterTiming = staveA.miterTiming ?? 'BEFORE_COATING';
      const integrityMode: StaveIntegrityMode = staveA.integrityMode ?? 'SEPARATE';

      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-2 py-1 text-[10px]">
            <span className="text-[#9fa5b0]">اتصال گوشه مجاور ستون:</span>
            <span className="font-mono text-[#e1e3e8]">زاویه {curAngle}°</span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="pair-stave-joint-miter"
              onClick={() =>
                patchOwnerJoint({
                  kind: 'MITER',
                  angleDeg: curAngle || 90,
                  deductFrom: 'NEITHER',
                  ...(curOffsetZ !== 0 ? { offsetZMm: curOffsetZ } : {}),
                })
              }
              className={cn(
                'rounded-[2px] border px-1.5 py-1 text-[10px] font-medium transition-colors',
                isMiter
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]',
              )}
            >
              فارسی ۴۵° دوطرفه
            </button>
            <button
              type="button"
              data-testid="pair-stave-joint-overlap-a"
              onClick={() =>
                patchOwnerJoint({
                  kind: 'BUTT',
                  angleDeg: curAngle || 90,
                  deductFrom: deductOverlapA,
                  ...(curOffsetZ !== 0 ? { offsetZMm: curOffsetZ } : {}),
                })
              }
              className={cn(
                'rounded-[2px] border px-1.5 py-1 text-[10px] font-medium transition-colors',
                isOverlapA
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]',
              )}
            >
              A روی B (اورلپ A · کسر از B)
            </button>
            <button
              type="button"
              data-testid="pair-stave-joint-overlap-b"
              onClick={() =>
                patchOwnerJoint({
                  kind: 'BUTT',
                  angleDeg: curAngle || 90,
                  deductFrom: deductOverlapB,
                  ...(curOffsetZ !== 0 ? { offsetZMm: curOffsetZ } : {}),
                })
              }
              className={cn(
                'rounded-[2px] border px-1.5 py-1 text-[10px] font-medium transition-colors',
                isOverlapB
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]',
              )}
            >
              B روی A (اورلپ B · کسر از A)
            </button>
            <button
              type="button"
              data-testid="pair-stave-joint-butt"
              onClick={() =>
                patchOwnerJoint({
                  kind: 'BUTT',
                  angleDeg: curAngle || 90,
                  deductFrom: 'NEITHER',
                  ...(curOffsetZ !== 0 ? { offsetZMm: curOffsetZ } : {}),
                })
              }
              className={cn(
                'rounded-[2px] border px-1.5 py-1 text-[10px] font-medium transition-colors',
                isPlainButt
                  ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                  : 'border-[#3c3e45] bg-[#28292d] text-[#d9dde4] hover:bg-[#36383e]',
              )}
            >
              لب‌به‌لب بدون کسر
            </button>
          </div>

          <ColumnCornerSvg
            kind={curJoint.kind}
            deductFrom={curJoint.deductFrom}
            aIsPrev={aIsPrev}
          />

          {/* Angle presets + custom angle + Z step offset */}
          <div className="space-y-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[9.5px] text-[#8d939e]">زاویه:</span>
              {[90, 45, 135, -90].map(deg => (
                <button
                  key={deg}
                  type="button"
                  onClick={() => patchOwnerJoint({ ...curJoint, angleDeg: deg })}
                  className={cn(
                    'rounded-[2px] border px-1.5 py-0.5 font-mono text-[9.5px]',
                    Math.abs(curAngle - deg) < 0.1
                      ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                      : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0] hover:text-white',
                  )}
                >
                  {deg < 0 ? `${deg}° مقعر` : `${deg}°`}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] text-[#8d939e]">زاویه دقیق°:</span>
                <StudioNumberInput
                  variant="raw"
                  allowNegative
                  aria-label="زاویه اتصال ستون"
                  value={curAngle}
                  onCommit={deg => patchOwnerJoint({ ...curJoint, angleDeg: deg })}
                  className="h-5 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
                />
              </label>
              <label className="flex items-center justify-between gap-1">
                <span className="text-[9.5px] text-[#8d939e]">پله Z ({displayUnit}):</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  allowNegative
                  aria-label="پله عمق اتصال"
                  value={curOffsetZ}
                  onCommit={mm => patchOwnerJoint({ ...curJoint, offsetZMm: mm })}
                  className="h-5 w-14 rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
                />
              </label>
            </div>
          </div>

          {/* Coating timing & integrity for both staves */}
          <div className="grid grid-cols-2 gap-1.5 text-[9.5px]">
            <div className="space-y-0.5">
              <span className="text-[#8d939e]">زمان فارسی‌بر:</span>
              <div className="grid grid-cols-2 gap-0.5">
                {(
                  [
                    ['BEFORE_COATING', 'قبل روکش'],
                    ['AFTER_COATING', 'بعد روکش'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      updateColumnStave(row.studioRowId, staveA.id, s => ({ ...s, miterTiming: val }));
                      updateColumnStave(row.studioRowId, staveB.id, s => ({ ...s, miterTiming: val }));
                    }}
                    className={cn(
                      'rounded-[2px] border py-0.5',
                      miterTiming === val
                        ? 'border-[#2f7fe0] bg-[#114c86] text-white'
                        : 'border-[#3c3e45] bg-[#28292d] text-[#9fa5b0]',
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-0.5">
              <span className="text-[#8d939e]">یکپارچگی بلانک:</span>
              <select
                aria-label="یکپارچگی دو ضلع ستون"
                value={integrityMode}
                onChange={e => {
                  const val = e.target.value as StaveIntegrityMode;
                  updateColumnStave(row.studioRowId, staveA.id, s => ({ ...s, integrityMode: val }));
                  updateColumnStave(row.studioRowId, staveB.id, s => ({ ...s, integrityMode: val }));
                }}
                className="h-5 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-[9.5px] text-[#e1e3e8]"
              >
                <option value="SEPARATE">جداگانه</option>
                <option value="CONNECTED_TO_END">متصل تا انتها</option>
                <option value="MONOLITHIC_BLANK">بلانک یکپارچه</option>
              </select>
            </div>
          </div>
        </div>
      );
    }

    if (pairCtx.category === 'COLUMN_STAVE_NON_ADJACENT') {
      const { row, staveA, staveB } = pairCtx;
      return (
        <div className="space-y-1.5">
          <div className="rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-2 py-1 text-[10px] text-[#9fa5b0]">
            این دو ضلع ستون مجاور هم نیستند؛ می‌توانید مشخصات A را روی B همسان‌سازی کنید.
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => updateColumnStave(row.studioRowId, staveB.id, s => ({ ...s, widthMm: staveA.widthMm }))}
              className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-1 text-[10px] text-[#e1e3e8] hover:bg-[#36383e]"
            >
              هم‌عرض کردن B با A
            </button>
            <button
              type="button"
              onClick={() => updateColumnStave(row.studioRowId, staveB.id, s => ({ ...s, thicknessMm: staveA.thicknessMm }))}
              className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-1 text-[10px] text-[#e1e3e8] hover:bg-[#36383e]"
            >
              هم‌ضخامت کردن B با A
            </button>
            {staveA.canvas && (
              <button
                type="button"
                onClick={() => updateFaceCanvas(row.studioRowId, { ...staveA.canvas!, faceId: staveB.id }, staveB.id)}
                className="col-span-2 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 py-1 text-[10px] text-white hover:bg-[#1f6fd0]"
              >
                کپی طرح قاب و CNC از A به B
              </button>
            )}
          </div>
        </div>
      );
    }

    if (pairCtx.category === 'COMPOSITE_SUBITEM_PAIR') {
      const { row, subA, subB, deltaMm } = pairCtx;
      const tA = subA.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 };
      const tB = subB.transform3D ?? { xMm: 0, yMm: 0, zMm: 0, rotYDeg: 0 };
      return (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] px-1.5 py-1 text-center font-mono text-[9.5px]">
            <span>ΔX {fmtGap(deltaMm.dx, displayUnit)}</span>
            <span>ΔY {fmtGap(deltaMm.dy, displayUnit)}</span>
            <span>ΔZ {fmtGap(deltaMm.dz, displayUnit)}</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => updateCompositeSubItemTransform3D(row.studioRowId, subB.subItemId, { yMm: tA.yMm })}
              className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-1 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
            >
              تراز ارتفاع Y
            </button>
            <button
              type="button"
              onClick={() => updateCompositeSubItemTransform3D(row.studioRowId, subB.subItemId, { zMm: tA.zMm })}
              className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-1 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
            >
              تراز عمق Z
            </button>
            <button
              type="button"
              onClick={() => updateCompositeSubItemTransform3D(row.studioRowId, subB.subItemId, { xMm: tA.xMm })}
              className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-1 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
            >
              هم‌راستای X
            </button>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['xMm', 'ΔX', tA.xMm, tB.xMm],
                ['yMm', 'ΔY', tA.yMm, tB.yMm],
                ['zMm', 'ΔZ', tA.zMm, tB.zMm],
              ] as const
            ).map(([field, lbl, aVal, bVal]) => (
              <label key={field} className="space-y-0.5">
                <span className="text-[9.5px] text-[#8d939e]">{lbl} ({displayUnit})</span>
                <StudioNumberInput
                  variant="raw"
                  displayUnit={displayUnit}
                  allowNegative
                  value={Math.round((bVal - aVal) * 10) / 10}
                  onCommit={d => updateCompositeSubItemTransform3D(row.studioRowId, subB.subItemId, { [field]: aVal + d })}
                  className="h-5 w-full rounded-[2px] border border-[#3c3e45] bg-[#1d1e21] px-1 text-center font-mono text-[10px] text-[#e1e3e8]"
                />
              </label>
            ))}
          </div>
        </div>
      );
    }

    // STANDALONE_ROW_PAIR
    const { rowA, rowB } = pairCtx;
    const isBothFlat = rowA.kind === 'FLAT_PANEL' && rowB.kind === 'FLAT_PANEL';
    const fpA = rowA.spec as StudioFlatPanelSpec;
    const fpB = rowB.spec as StudioFlatPanelSpec;
    const tA = Number(fpA.thicknessMm) || draft.projectDefaults.thicknessMm || 18;
    const tB = Number(fpB.thicknessMm) || draft.projectDefaults.thicknessMm || 18;

    return (
      <div className="space-y-2">
        {isBothFlat ? (
          <>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                data-testid="pair-standalone-miter"
                onClick={() => {
                  updateRow(rowA.studioRowId, cur => ({
                    ...cur,
                    options: { ...(cur.options ?? {}), 'edge.miter': { state: 'VALUE', value: '45_right' } },
                  }));
                  updateRow(rowB.studioRowId, cur => ({
                    ...cur,
                    options: { ...(cur.options ?? {}), 'edge.miter': { state: 'VALUE', value: '45_left' } },
                  }));
                }}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-1 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
              >
                فارسی ۴۵° لبه مشترک (A↔B)
              </button>
              <button
                type="button"
                data-testid="pair-standalone-overlap-a"
                onClick={() => {
                  const nextW = Math.max(40, (Number(fpB.widthMm) || 400) - tA);
                  updateRow(rowB.studioRowId, { spec: { ...fpB, widthMm: nextW } });
                }}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-1 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
              >
                A روی B (کسر {tA}mm از B)
              </button>
              <button
                type="button"
                data-testid="pair-standalone-overlap-b"
                onClick={() => {
                  const nextW = Math.max(40, (Number(fpA.widthMm) || 400) - tB);
                  updateRow(rowA.studioRowId, { spec: { ...fpA, widthMm: nextW } });
                }}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-1 text-[10px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
              >
                B روی A (کسر {tB}mm از A)
              </button>
              <button
                type="button"
                onClick={() =>
                  updateRow(rowB.studioRowId, { spec: { ...fpB, heightMm: fpA.heightMm } })
                }
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-1 text-[10px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                هم‌ارتفاع (B = A)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => updateRow(rowB.studioRowId, { spec: { ...fpB, widthMm: fpA.widthMm } })}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#d9dde4] hover:bg-[#36383e]"
              >
                هم‌عرض (B=A)
              </button>
              <button
                type="button"
                onClick={() => updateRow(rowB.studioRowId, { spec: { ...fpB, thicknessMm: fpA.thicknessMm } })}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#d9dde4] hover:bg-[#36383e]"
              >
                هم‌ضخامت (B=A)
              </button>
              <button
                type="button"
                onClick={() =>
                  updateRow(rowB.studioRowId, cur => ({
                    ...cur,
                    options: {
                      ...(cur.options ?? {}),
                      ...(rowA.options?.['finish.coating'] ? { 'finish.coating': rowA.options['finish.coating'] } : {}),
                      ...(rowA.options?.['finish.ralColor'] ? { 'finish.ralColor': rowA.options['finish.ralColor'] } : {}),
                    },
                  }))
                }
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#d9dde4] hover:bg-[#36383e]"
              >
                هم‌رنگ/روکش
              </button>
            </div>
          </>
        ) : (
          <div className="rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-2 text-[10px] text-[#9fa5b0]">
            دو ردیف «{rowA.label || rowA.studioRowId}» و «{rowB.label || rowB.studioRowId}» انتخاب شده‌اند.
            <div className="mt-1.5 flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() =>
                  updateRow(rowB.studioRowId, cur => ({
                    ...cur,
                    options: {
                      ...(cur.options ?? {}),
                      ...(rowA.options?.['finish.coating'] ? { 'finish.coating': rowA.options['finish.coating'] } : {}),
                      ...(rowA.options?.['finish.ralColor'] ? { 'finish.ralColor': rowA.options['finish.ralColor'] } : {}),
                    },
                  }))
                }
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-2 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                همسان‌سازی روکش و رنگ (B از A)
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const suggestedSwatches = getSuggestedCabinetColors().slice(0, 6);

  const renderMultiPartBody = () => {
    const rowsById = new Map(draft.rows.map(r => [r.studioRowId, r]));

    interface ResolvedParametricEntry {
      ref: StudioPartRef;
      row: StudioRow;
      asm: ParametricAssemblySpec;
      part: ParametricPart;
    }
    interface ResolvedStaveEntry {
      ref: StudioPartRef;
      row: StudioRow;
      stave: StaveSpec;
      staveIndex: number;
    }

    const parametricEntries: ResolvedParametricEntry[] = [];
    const staveEntries: ResolvedStaveEntry[] = [];
    const standaloneRows: StudioRow[] = [];
    const affectedRowIds = new Set<string>();

    for (const ref of activeParts) {
      const row = rowsById.get(ref.rowId);
      if (!row) continue;
      affectedRowIds.add(row.studioRowId);
      if (ref.kind === 'PARAMETRIC_PART' && row.kind === 'PARAMETRIC_ASSEMBLY') {
        const asm = row.spec as unknown as ParametricAssemblySpec;
        const part = (asm.parts ?? []).find(
          p => p.partId === ref.partId || p.partId === ref.partKey,
        );
        if (part) parametricEntries.push({ ref, row, asm, part });
      } else if (ref.kind === 'COLUMN_STAVE' && row.kind === 'COLUMN') {
        const staves =
          ((row.spec as { columnSpec?: { staves?: StaveSpec[] } })?.columnSpec?.staves ?? []);
        const idx = staves.findIndex(s => s.id === (ref.faceId ?? ref.partId));
        if (idx >= 0) {
          staveEntries.push({ ref, row, stave: staves[idx]!, staveIndex: idx });
        }
      } else if (ref.kind === 'STANDALONE_ROW') {
        if (!standaloneRows.some(r => r.studioRowId === row.studioRowId)) {
          standaloneRows.push(row);
        }
      }
    }

    const uniqueAffectedRowIds = Array.from(affectedRowIds);

    const applyBulkThickness = (thicknessMm: number) => {
      for (const entry of parametricEntries) {
        updateParametricPart(entry.row.studioRowId, entry.part.partId, {
          dimsMm: { thicknessMm },
        });
      }
      for (const sEntry of staveEntries) {
        updateColumnStave(sEntry.row.studioRowId, sEntry.stave.id, s => ({
          ...s,
          thicknessMm,
        }));
      }
      for (const sRow of standaloneRows) {
        if (sRow.kind === 'FLAT_PANEL') {
          updateRow(sRow.studioRowId, cur => ({
            ...cur,
            spec: { ...(cur.spec as StudioFlatPanelSpec), thicknessMm } as unknown as Record<
              string,
              unknown
            >,
          }));
        }
      }
    };

    const applyBulkCoating = (coating: string) => {
      for (const entry of parametricEntries) {
        updateParametricPart(entry.row.studioRowId, entry.part.partId, { finish: coating });
      }
      for (const rId of uniqueAffectedRowIds) {
        const row = rowsById.get(rId);
        if (!row) continue;
        if (row.kind !== 'PARAMETRIC_ASSEMBLY') {
          updateRow(rId, cur => ({
            ...cur,
            options: {
              ...(cur.options ?? {}),
              'finish.coating': { state: 'VALUE', value: coating },
            },
          }));
        }
      }
    };

    const applyBulkRal = (ralCode: string) => {
      for (const rId of uniqueAffectedRowIds) {
        updateRow(rId, cur => ({
          ...cur,
          options: {
            ...(cur.options ?? {}),
            'finish.ralColor': { state: 'VALUE', value: ralCode },
          },
        }));
      }
    };

    const applyBulkGrain = (grain: 'LENGTHWISE' | 'WIDTHWISE' | 'NONE') => {
      for (const entry of parametricEntries) {
        updateParametricPart(entry.row.studioRowId, entry.part.partId, { grainDirection: grain });
      }
      for (const sRow of standaloneRows) {
        updateRow(sRow.studioRowId, cur => ({
          ...cur,
          options: {
            ...(cur.options ?? {}),
            'grain.direction': { state: 'VALUE', value: grain },
          },
        }));
      }
    };

    const applyBulkMiterMode = (mode: 'none' | '45_all' | '45_left_right') => {
      for (const sEntry of staveEntries) {
        updateColumnStave(sEntry.row.studioRowId, sEntry.stave.id, st => {
          const baseCanvas: FaceCanvas = st.canvas ?? {
            faceId: st.id,
            margins: { top: 0, bottom: 0, left: 0, right: 0 },
            offsetX: 0,
            offsetY: 0,
            mirror: 'NONE',
            symmetric: false,
            split: 'VERTICAL',
            dividerMm: 0,
            zones: [],
          };
          return {
            ...st,
            canvas: {
              ...baseCanvas,
              options: {
                ...(baseCanvas.options ?? {}),
                'edge.miter': { state: 'VALUE', value: mode },
              },
            },
          };
        });
      }
      for (const sRow of standaloneRows) {
        updateRow(sRow.studioRowId, cur => ({
          ...cur,
          options: {
            ...(cur.options ?? {}),
            'edge.miter': { state: 'VALUE', value: mode },
          },
        }));
      }
    };

    const applyAlignParametric = (axis: 'X' | 'Y' | 'Z') => {
      const byRow = new Map<string, ResolvedParametricEntry[]>();
      for (const entry of parametricEntries) {
        const list = byRow.get(entry.row.studioRowId) ?? [];
        list.push(entry);
        byRow.set(entry.row.studioRowId, list);
      }
      for (const [rowId, entries] of byRow.entries()) {
        if (entries.length < 2) continue;
        const prop = axis === 'X' ? 'xMm' : axis === 'Y' ? 'yMm' : 'zMm';
        const minVal = Math.min(...entries.map(e => e.part.localTransformMm[prop]));
        const idSet = new Set(entries.map(e => e.part.partId));
        updateParametricAssembly(rowId, asm => ({
          ...asm,
          parts: (asm.parts ?? []).map(p =>
            idSet.has(p.partId)
              ? { ...p, localTransformMm: { ...p.localTransformMm, [prop]: minVal } }
              : p,
          ),
        }));
      }
    };

    const applyEqualDistributeParametric = (axis: 'X' | 'Y' | 'Z') => {
      const byRow = new Map<string, ResolvedParametricEntry[]>();
      for (const entry of parametricEntries) {
        const list = byRow.get(entry.row.studioRowId) ?? [];
        list.push(entry);
        byRow.set(entry.row.studioRowId, list);
      }
      const posProp = axis === 'X' ? 'xMm' : axis === 'Y' ? 'yMm' : 'zMm';
      const boxDimProp = axis === 'X' ? 'widthMm' : axis === 'Y' ? 'heightMm' : 'depthMm';
      const fallbackDimProp = axis === 'X' ? 'widthMm' : axis === 'Y' ? 'heightMm' : 'thicknessMm';

      for (const [rowId, entries] of byRow.entries()) {
        if (entries.length < 3) continue;
        const solvedParts = solveParametricAssembly(entries[0]!.asm).parts;
        const getSpan = (p: ParametricPart) => {
          const sp = solvedParts.find(x => x.partId === p.partId);
          return sp?.worldBoxDimsMm[boxDimProp] ?? p.dimsMm[fallbackDimProp];
        };
        const sorted = [...entries].sort(
          (a, b) => a.part.localTransformMm[posProp] - b.part.localTransformMm[posProp],
        );
        const first = sorted[0]!;
        const last = sorted[sorted.length - 1]!;
        const startEdge = first.part.localTransformMm[posProp] - getSpan(first.part) / 2;
        const endEdge = last.part.localTransformMm[posProp] + getSpan(last.part) / 2;
        const totalSpan = sorted.reduce((acc, e) => acc + getSpan(e.part), 0);
        const gapMm = (endEdge - startEdge - totalSpan) / (sorted.length - 1);
        const targetCenterByPartId = new Map<string, number>();
        let cursorEdge = startEdge;
        for (const item of sorted) {
          const span = getSpan(item.part);
          targetCenterByPartId.set(
            item.part.partId,
            Math.round((cursorEdge + span / 2) * 10) / 10,
          );
          cursorEdge += span + gapMm;
        }
        updateParametricAssembly(rowId, asm => ({
          ...asm,
          parts: (asm.parts ?? []).map(p => {
            const nextCenter = targetCenterByPartId.get(p.partId);
            if (nextCenter === undefined) return p;
            return { ...p, localTransformMm: { ...p.localTransformMm, [posProp]: nextCenter } };
          }),
        }));
      }
    };

    const applyColumnChainJoint = (kind: 'MITER' | 'BUTT', deductFrom: 'NEITHER' | 'PREV' | 'CURR') => {
      for (const sEntry of staveEntries) {
        updateColumnStave(sEntry.row.studioRowId, sEntry.stave.id, st => ({
          ...st,
          jointToPrev: {
            angleDeg: st.jointToPrev?.angleDeg ?? 90,
            kind,
            deductFrom,
            ...(st.jointToPrev?.offsetZMm ? { offsetZMm: st.jointToPrev.offsetZMm } : {}),
          },
        }));
      }
    };

    const applyCopyFromAnchor = () => {
      if (refA.kind === 'PARAMETRIC_PART') {
        const anchorEntry = parametricEntries.find(e => e.ref.partId === refA.partId);
        if (!anchorEntry) return;
        for (const entry of parametricEntries) {
          if (entry.part.partId === anchorEntry.part.partId && entry.row.studioRowId === anchorEntry.row.studioRowId) {
            continue;
          }
          updateParametricPart(entry.row.studioRowId, entry.part.partId, {
            dimsMm: { thicknessMm: anchorEntry.part.dimsMm.thicknessMm },
            ...(anchorEntry.part.finish !== undefined ? { finish: anchorEntry.part.finish } : {}),
            ...(anchorEntry.part.grainDirection ? { grainDirection: anchorEntry.part.grainDirection } : {}),
          });
        }
        return;
      }
      const anchorRow = rowsById.get(refA.rowId);
      if (!anchorRow) return;
      for (const sRow of standaloneRows) {
        if (sRow.studioRowId === anchorRow.studioRowId) continue;
        updateRow(sRow.studioRowId, cur => ({
          ...cur,
          options: {
            ...(cur.options ?? {}),
            ...(anchorRow.options?.['finish.coating']
              ? { 'finish.coating': anchorRow.options['finish.coating'] }
              : {}),
            ...(anchorRow.options?.['finish.ralColor']
              ? { 'finish.ralColor': anchorRow.options['finish.ralColor'] }
              : {}),
            ...(anchorRow.options?.['grain.direction']
              ? { 'grain.direction': anchorRow.options['grain.direction'] }
              : {}),
          },
        }));
      }
    };

    const setLockAll = (locked: boolean) => {
      for (const entry of parametricEntries) {
        togglePartLock(entry.row.studioRowId, entry.part.partId, locked);
      }
      for (const sRow of standaloneRows) {
        setRowLocked(sRow.studioRowId, locked);
      }
    };

    const setHideAll = (hidden: boolean) => {
      for (const entry of parametricEntries) {
        const curHidden = Boolean(entry.part.visibilityFlags?.hiddenInScene);
        if (curHidden !== hidden) {
          toggleScenePartHidden(entry.row.studioRowId, entry.part.partId, entry.part.partId);
        }
      }
      for (const sEntry of staveEntries) {
        const isHidden = Boolean(sEntry.row.hiddenPartKeys?.includes(`stave-${sEntry.stave.id}`));
        if (isHidden !== hidden) {
          toggleScenePartHidden(
            sEntry.row.studioRowId,
            `stave-${sEntry.stave.id}`,
            sEntry.stave.id,
          );
        }
      }
      for (const sRow of standaloneRows) {
        setRowHiddenInScene(sRow.studioRowId, hidden);
      }
    };

    return (
      <div data-testid="studio-multi-part-body" className="space-y-2">
        {/* 1. Selected Parts Chips */}
        <div className="space-y-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
          <div className="flex items-center justify-between text-[9.5px] text-[#9fa5b0]">
            <span>فهرست قطعات انتخاب‌شده ({activeParts.length}) — کلیک برای مبنا:</span>
            <button
              type="button"
              data-testid="multi-clear-selection-btn"
              onClick={() => clearSelectedPartPair()}
              className="text-[#9fa5b0] underline hover:text-white"
            >
              لغو همه
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {activeParts.map((partRef, idx) => {
              const roleChar = String.fromCharCode(65 + idx);
              return (
                <span
                  key={`${partRef.rowId}:${partRef.partId ?? partRef.partKey}:${idx}`}
                  data-testid={`multi-part-chip-${idx}`}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9.5px]',
                    idx === 0
                      ? 'border-[#2f7fe0] bg-[#114c86]/50 text-white'
                      : idx === 1
                        ? 'border-[#0f766e] bg-[#0f766e]/35 text-[#ccfbf1]'
                        : 'border-[#4f46e5]/60 bg-[#312e81]/45 text-[#e0e7ff]',
                  )}
                >
                  <button
                    type="button"
                    data-testid={`multi-part-anchor-${idx}`}
                    title="قرار دادن به‌عنوان مبنا (A)"
                    onClick={() => makePartSelectionAnchor(partRef)}
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                  >
                    <span className="font-mono font-bold">{roleChar}</span>
                    <span className="max-w-[78px] truncate">{partRef.labelFa}</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`multi-part-remove-${idx}`}
                    aria-label={`حذف ${partRef.labelFa} از انتخاب`}
                    onClick={() => removePartFromSelection(partRef)}
                    className="rounded-[2px] p-px text-[#cbd5e1] hover:bg-black/40 hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>

        {/* 2. Alignment & Equal Distribution (for 2+ Parametric Parts) */}
        {parametricEntries.length >= 2 && (
          <div className="space-y-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
            <div className="text-[9.5px] font-medium text-[#9fa5b0]">هم‌ترازی و پخش مساوی قطعات پارامتریک</div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                data-testid="multi-align-x-min"
                onClick={() => applyAlignParametric('X')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                هم‌تراز چپ X
              </button>
              <button
                type="button"
                data-testid="multi-align-y-min"
                onClick={() => applyAlignParametric('Y')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                هم‌تراز ارتفاع Y
              </button>
              <button
                type="button"
                data-testid="multi-align-z-min"
                onClick={() => applyAlignParametric('Z')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                هم‌تراز عمق Z
              </button>
            </div>
            {parametricEntries.length >= 3 && (
              <div className="flex items-center gap-1 pt-0.5">
                <select
                  aria-label="محور پخش مساوی"
                  data-testid="multi-distribute-axis"
                  value={multiDistributeAxis}
                  onChange={e => setMultiDistributeAxis(e.target.value as 'X' | 'Z' | 'Y')}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8]"
                >
                  <option value="X">محور X (افقی)</option>
                  <option value="Y">محور Y (ارتفاعی)</option>
                  <option value="Z">محور Z (عمق)</option>
                </select>
                <button
                  type="button"
                  data-testid="multi-equal-distribute-btn"
                  onClick={() => applyEqualDistributeParametric(multiDistributeAxis)}
                  className="flex-1 rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-2 py-0.5 text-[9.5px] font-medium text-white hover:bg-[#195da3]"
                >
                  پخش با فاصله مساوی
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. Column Stave Chain Joinery (for 2+ Staves) */}
        {staveEntries.length >= 2 && (
          <div className="space-y-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
            <div className="text-[9.5px] font-medium text-[#9fa5b0]">اتصال زنجیره‌ای اضلاع ستون</div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                data-testid="multi-stave-miter-all"
                onClick={() => applyColumnChainJoint('MITER', 'NEITHER')}
                className="rounded-[2px] border border-[#2f7fe0] bg-[#114c86] px-1 py-1 text-[9.5px] font-medium text-white hover:bg-[#195da3]"
              >
                فارسی ۴۵° همه
              </button>
              <button
                type="button"
                data-testid="multi-stave-butt-prev"
                onClick={() => applyColumnChainJoint('BUTT', 'PREV')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-1 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                اورلپ به قبلی
              </button>
              <button
                type="button"
                data-testid="multi-stave-butt-curr"
                onClick={() => applyColumnChainJoint('BUTT', 'CURR')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1 py-1 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                کسر از بعدی
              </button>
            </div>
          </div>
        )}

        {/* 4. Bulk Thickness & Finish & RAL */}
        <div className="space-y-1.5 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[9.5px] text-[#9fa5b0]">ضخامت یکجا:</span>
            <div className="flex items-center gap-1">
              {MULTI_THICKNESS_PRESETS.map(t => (
                <button
                  key={t}
                  type="button"
                  data-testid={`multi-thickness-${t}`}
                  onClick={() => applyBulkThickness(t)}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 font-mono text-[9.5px] text-[#e1e3e8] hover:border-[#2f7fe0] hover:bg-[#114c86] hover:text-white"
                >
                  {t}mm
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-[9.5px] text-[#9fa5b0]">روکش / جنس:</span>
            <select
              aria-label="تغییر یکجای روکش قطعات انتخاب‌شده"
              data-testid="multi-coating-select"
              defaultValue=""
              onChange={e => {
                if (!e.target.value) return;
                applyBulkCoating(e.target.value);
              }}
              className="w-[156px] rounded-[2px] border border-[#3c3e45] bg-[#212226] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8]"
            >
              <option value="">اعمال به همه...</option>
              {MULTI_COATING_CHOICES.map(c => (
                <option key={c.value} value={c.value}>
                  {c.labelFa}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-[9.5px] text-[#9fa5b0]">رنگ RAL:</span>
            <div className="flex items-center gap-1">
              {suggestedSwatches.map(sw => (
                <button
                  key={sw.ralCode}
                  type="button"
                  data-testid={`multi-ral-swatch-${sw.number}`}
                  title={`${sw.ralCode} — ${sw.nameFa}`}
                  onClick={() => applyBulkRal(sw.ralCode)}
                  style={{ backgroundColor: sw.hex }}
                  className="h-4 w-4 rounded-[2px] border border-[#4a4d55] hover:scale-110"
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-[9.5px] text-[#9fa5b0]">راه چوب:</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                data-testid="multi-grain-lengthwise"
                onClick={() => applyBulkGrain('LENGTHWISE')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                طولی
              </button>
              <button
                type="button"
                data-testid="multi-grain-widthwise"
                onClick={() => applyBulkGrain('WIDTHWISE')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                عرضی
              </button>
              <button
                type="button"
                data-testid="multi-grain-none"
                onClick={() => applyBulkGrain('NONE')}
                className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                بدون راه
              </button>
            </div>
          </div>

          {(staveEntries.length > 0 || standaloneRows.length > 0) && (
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] text-[#9fa5b0]">لبه فارسی ۴۵°:</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="multi-miter-45-all"
                  onClick={() => applyBulkMiterMode('45_all')}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  ۴ طرف ۴۵°
                </button>
                <button
                  type="button"
                  data-testid="multi-miter-lr"
                  onClick={() => applyBulkMiterMode('45_left_right')}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  چپ و راست
                </button>
                <button
                  type="button"
                  data-testid="multi-miter-none"
                  onClick={() => applyBulkMiterMode('none')}
                  className="rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9px] text-[#e1e3e8] hover:bg-[#36383e]"
                >
                  ساده ۹۰°
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 5. Sync, Lock, Visibility, Duplicate & Delete */}
        <div className="flex flex-wrap items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1.5">
          <button
            type="button"
            data-testid="multi-copy-from-anchor"
            onClick={applyCopyFromAnchor}
            title="همسان‌سازی روکش و ضخامت بقیه قطعات با قطعه A"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
          >
            <Copy className="h-3 w-3" />
            <span>کپی خصایص از A</span>
          </button>
          <button
            type="button"
            data-testid="multi-lock-all"
            onClick={() => setLockAll(true)}
            title="قفل‌کردن همه موارد انتخاب‌شده"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
          >
            <Lock className="h-3 w-3" />
            <span>قفل</span>
          </button>
          <button
            type="button"
            data-testid="multi-unlock-all"
            onClick={() => setLockAll(false)}
            title="بازکردن قفل همه"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
          >
            <Unlock className="h-3 w-3" />
            <span>باز</span>
          </button>
          <button
            type="button"
            data-testid="multi-hide-all"
            onClick={() => setHideAll(true)}
            title="مخفی‌کردن در نما"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
          >
            <EyeOff className="h-3 w-3" />
            <span>مخفی</span>
          </button>
          <button
            type="button"
            data-testid="multi-show-all"
            onClick={() => setHideAll(false)}
            title="نمایش همه"
            className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
          >
            <Eye className="h-3 w-3" />
            <span>نمایش</span>
          </button>
          {standaloneRows.length > 0 && (
            <>
              <button
                type="button"
                data-testid="multi-duplicate-all"
                onClick={() => {
                  for (const sr of standaloneRows) {
                    duplicateRow(sr.studioRowId);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#3c3e45] bg-[#28292d] px-1.5 py-0.5 text-[9.5px] text-[#e1e3e8] hover:bg-[#36383e]"
              >
                <Copy className="h-3 w-3" />
                <span>تکثیر</span>
              </button>
              <button
                type="button"
                data-testid="multi-delete-all"
                onClick={() => deleteRows(standaloneRows.map(r => r.studioRowId))}
                className="inline-flex items-center gap-1 rounded-[2px] border border-[#dc5b5b]/50 bg-[#dc5b5b]/15 px-1.5 py-0.5 text-[9.5px] text-[#fca5a5] hover:bg-[#dc5b5b]/30"
              >
                <Trash2 className="h-3 w-3" />
                <span>حذف ردیف‌ها</span>
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      ref={panelRef}
      dir="rtl"
      data-testid="studio-pair-relation-panel"
      style={pos ? { left: `${pos.x}px`, top: `${pos.y}px`, bottom: 'auto', right: 'auto' } : undefined}
      className={cn(
        'pointer-events-auto absolute bottom-2 left-2 z-20 w-[356px] max-w-[calc(100%-16px)] max-h-[82%] overflow-y-auto rounded-[2px] border border-[#4a4d55] bg-[#212226]/95 p-2 text-[9.5px] text-[#e1e3e8] shadow-2xl backdrop-blur-xs',
        CAD_THEME.panelBg,
      )}
    >
      {/* Header: Drag Handle, A <-> B or Multi badge, Swap, Minimize, Close */}
      <div
        data-testid="pair-panel-drag-handle"
        title="کشیدن برای جابه‌جایی پنجره — دابل‌کلیک برای بازگشت به محل پیش‌فرض"
        onMouseDown={ev => {
          if ((ev.target as HTMLElement).closest('button')) return;
          startDragAt(ev.clientX, ev.clientY);
        }}
        onTouchStart={ev => {
          if ((ev.target as HTMLElement).closest('button')) return;
          const t = ev.touches[0];
          if (t) startDragAt(t.clientX, t.clientY);
        }}
        onDoubleClick={ev => {
          if ((ev.target as HTMLElement).closest('button')) return;
          setPos(null);
        }}
        className={cn(
          'flex cursor-move select-none items-center justify-between gap-1 border-[#3c3e45]',
          minimized ? '' : 'mb-2 border-b pb-1.5',
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1">
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-[#6d737f]" />
          {isMultiMode ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#e1e3e8]">
              <span className="rounded-[2px] bg-[#114c86] px-1.5 py-px font-mono text-[9.5px] font-bold text-white">
                {activeParts.length}×
              </span>
              <span>کنترل گروهی چندقطعه</span>
            </span>
          ) : (
            <>
              <span className="shrink-0 rounded-[2px] bg-[#114c86] px-1.5 py-px font-mono text-[9.5px] font-bold text-white">
                A
              </span>
              <span className="truncate font-semibold text-[#e1e3e8]" title={refA.labelFa}>
                {refA.labelFa}
              </span>
              <CadTip label="جابه‌جایی مبنا A و B" side="top">
                <button
                  type="button"
                  data-testid="pair-swap-btn"
                  aria-label="جابه‌جایی A و B"
                  onClick={() => swapSelectedPartPair()}
                  className="shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#28292d] p-0.5 text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                </button>
              </CadTip>
              <span className="shrink-0 rounded-[2px] bg-[#0f766e] px-1.5 py-px font-mono text-[9.5px] font-bold text-white">
                B
              </span>
              <span className="truncate font-semibold text-[#e1e3e8]" title={refB.labelFa}>
                {refB.labelFa}
              </span>
            </>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <CadTip label={minimized ? 'باز کردن پنل' : 'جمع‌کردن پنل'} side="top">
            <button
              type="button"
              data-testid="pair-panel-minimize-btn"
              aria-label={minimized ? 'باز کردن پنل خصایص' : 'جمع‌کردن پنل خصایص'}
              aria-expanded={!minimized}
              onClick={() => setMinimized(m => !m)}
              className="shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#28292d] p-0.5 text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
            >
              {minimized ? <Maximize2 className="h-3.5 w-3.5" /> : <Minimize2 className="h-3.5 w-3.5" />}
            </button>
          </CadTip>
          <CadTip label="بستن پنل" shortcut="Esc" side="top">
            <button
              type="button"
              data-testid="pair-close-btn"
              aria-label="بستن پنل اتصال جفت‌قطعه"
              onClick={() => clearSelectedPartPair()}
              className="shrink-0 rounded-[2px] border border-[#3c3e45] bg-[#28292d] p-0.5 text-[#9fa5b0] hover:bg-[#36383e] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </CadTip>
        </div>
      </div>

      {!minimized && (isMultiMode ? renderMultiPartBody() : pairCtx && <>
        <PiecePairActions key={JSON.stringify([refA.rowId,refB.rowId])} ctx={pairCtx} done={onPairDone}/>
        {!boardPair(pairCtx) && renderBody()}
      </>)}
    </div>
  );
}
