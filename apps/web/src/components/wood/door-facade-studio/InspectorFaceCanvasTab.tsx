"use client";

import * as React from "react";
import {
  type AccessoryMode,
  type AppliedTemplateSnapshot,
  type ColumnSpec,
  type DoorFrameMachiningOp,
  type FaceCanvas,
  type FaceFeatureOp,
  type FaceProfile,
  type FaceZone,
  type FlutedMachiningOp,
  type IndependentAccessory,
  type KafTarashMachiningOp,
  type MachiningOperation,
  type ParametricAssemblySpec,
  type RectFilletedSpec,
  type StaveSurfaceSpec,
  type StudioColumnRowSpec,
  type StudioCompositeProjectSpec,
  type StudioCurveArchRowSpec,
  type StudioFlatPanelSpec,
  type StudioRow,
  type SurfaceElement,
  type SurfaceMargins,
  type ZoneLockMode,
  type ZoneSize,
  solveColumnSpec,
  solveFaceCanvas,
  solveFaceFeatures,
  solveRectFilleted,
  solveRedesignedColumn,
  solveSurfaceSpec,
} from "@warehouse-os/wood-engine";
import {
  AlertTriangle,
  Copy,
  Layers,
  Lock,
  Plus,
  Sparkles,
  SplitSquareVertical,
  Trash2,
  Unlock,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faToEn } from "@/lib/format";
import { PLUS_CHOOB_DOORS } from "@/lib/plus-choob-catalog";
import { cn } from "@/lib/utils";
import { StudioTemplatePickerDialog } from "./StudioTemplatePickerDialog";
import { StudioNumberInput } from "./StudioNumberInput";
import { formatDfmIssueFa } from "./dfm-messages-fa";
import {
  isParametricFacePopulated,
  PARAMETRIC_FACE_KEYS,
  resolveParametricFaceKey,
} from "./scene-part-labels";
import {
  parseSubPartFaceAddress,
  resolveRowFaceCanvas,
  resolveRowFaceFeatures,
  resolveRowOrStaveSurface,
  type StudioDisplayUnit,
  useStudioStore,
} from "./studio-store";

const PROFILE_OPTIONS: readonly { value: FaceProfile; labelFa: string }[] = [
  { value: "FLAT", labelFa: "ساده" },
  { value: "SHAKER", labelFa: "شیکر" },
  { value: "DOUBLE_FRAME", labelFa: "دوقاب" },
  { value: "FLUTED", labelFa: "شیاردار" },
  { value: "HORIZONTAL_GROOVE", labelFa: "شیار افقی" },
  { value: "ARCH", labelFa: "قوسی" },
  { value: "GLASS", labelFa: "شیشه‌خور" },
  { value: "STEEL_STRIP", labelFa: "نوار استیل" },
  { value: "LIGHT_LINER", labelFa: "لاینر نوری" },
];

function ProfileMiniSvg({ profile }: { profile: FaceProfile }) {
  return (
    <svg viewBox="0 0 24 28" className="h-5 w-4 shrink-0" aria-hidden="true">
      <rect x="1.5" y="1.5" width="21" height="25" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
      {profile === "SHAKER" && (
        <rect x="5" y="5" width="14" height="18" fill="none" stroke="currentColor" strokeWidth="1.2" />
      )}
      {profile === "DOUBLE_FRAME" && (
        <>
          <rect x="4.5" y="4.5" width="15" height="19" fill="none" stroke="currentColor" strokeWidth="1" />
          <rect x="7" y="7" width="10" height="14" fill="none" stroke="currentColor" strokeWidth="1" />
        </>
      )}
      {profile === "FLUTED" && (
        <>
          <line x1="6" y1="4" x2="6" y2="24" stroke="currentColor" strokeWidth="1" />
          <line x1="10" y1="4" x2="10" y2="24" stroke="currentColor" strokeWidth="1" />
          <line x1="14" y1="4" x2="14" y2="24" stroke="currentColor" strokeWidth="1" />
          <line x1="18" y1="4" x2="18" y2="24" stroke="currentColor" strokeWidth="1" />
        </>
      )}
      {profile === "HORIZONTAL_GROOVE" && (
        <>
          <line x1="4" y1="8" x2="20" y2="8" stroke="currentColor" strokeWidth="1" />
          <line x1="4" y1="14" x2="20" y2="14" stroke="currentColor" strokeWidth="1" />
          <line x1="4" y1="20" x2="20" y2="20" stroke="currentColor" strokeWidth="1" />
        </>
      )}
      {profile === "ARCH" && (
        <path d="M5.5 23 V12 A6.5 6.5 0 0 1 18.5 12 V23 Z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      )}
      {profile === "GLASS" && (
        <>
          <rect x="5" y="5" width="14" height="18" fill="currentColor" fillOpacity="0.12" stroke="currentColor" strokeWidth="1.1" />
          <line x1="7" y1="11" x2="12" y2="6.5" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
          <line x1="11" y1="17" x2="17" y2="11" stroke="currentColor" strokeWidth="0.9" opacity="0.7" />
        </>
      )}
      {profile === "STEEL_STRIP" && (
        <>
          <rect x="4" y="12.5" width="16" height="3" fill="currentColor" opacity="0.85" />
        </>
      )}
      {profile === "LIGHT_LINER" && (
        <>
          <line x1="12" y1="4" x2="12" y2="24" stroke="#5ca7f8" strokeWidth="1.8" />
        </>
      )}
    </svg>
  );
}

const MIRROR_OPTIONS: readonly { value: FaceCanvas["mirror"]; labelFa: string }[] = [
  { value: "NONE", labelFa: "بدون قرینه" },
  { value: "X", labelFa: "افقی (X)" },
  { value: "Y", labelFa: "عمودی (Y)" },
  { value: "BOTH", labelFa: "هر دو محور" },
];

function createDefaultCanvas(faceId = "face-main"): FaceCanvas {
  return {
    faceId,
    margins: { top: 60, bottom: 60, left: 60, right: 60 },
    offsetX: 0,
    offsetY: 0,
    mirror: "NONE",
    symmetric: true,
    split: "VERTICAL",
    dividerMm: 0,
    zones: [
      {
        id: "zone-1",
        size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
        profile: "SHAKER",
        depthMm: 6,
      },
    ],
  };
}

function fmtMm(mm: number, unit: StudioDisplayUnit): string {
  if (unit === "mm") return String(mm);
  return String(Math.round((mm / 10 + Number.EPSILON) * 1000) / 1000);
}

function parseMm(raw: string, unit: StudioDisplayUnit): number | null {
  const n = Number(faToEn(raw).trim());
  if (!Number.isFinite(n)) return null;
  return unit === "cm" ? Math.round(n * 10 * 1000) / 1000 : n;
}

export function listColumnFaces(row: StudioRow): { faceId: string; widthMm: number; heightMm: number }[] {
  if (row.kind !== "COLUMN") return [];
  const sp = row.spec as StudioColumnRowSpec;
  if (!sp.columnSpec) return [];
  const rawSpec = sp.columnSpec as Record<string, unknown>;
  if (rawSpec.kind === "STAVE_CHAIN" || Array.isArray(rawSpec.staves)) {
    const solvedChain = solveRedesignedColumn(
      rawSpec as unknown as Parameters<typeof solveRedesignedColumn>[0],
    ) as unknown as {
      status?: string;
      heightMm?: number;
      staves?: Array<{ id: string; finishedWidthMm: number; heightMm?: number }>;
      flatStaves?: Array<{ faceId: string; widthMm: number; heightMm: number }>;
    };
    if (Array.isArray(solvedChain.flatStaves)) {
      return solvedChain.flatStaves.map((s) => ({
        faceId: s.faceId,
        widthMm: s.widthMm,
        heightMm: s.heightMm,
      }));
    }
    const h = solvedChain.status === "BLOCKED" ? 2400 : (solvedChain.heightMm ?? 2400);
    return (solvedChain.staves ?? []).map((s) => ({
      faceId: s.id,
      widthMm: s.finishedWidthMm,
      heightMm: s.heightMm ?? h,
    }));
  }
  if (rawSpec.kind === "RECT_FILLETED") {
    const solvedRect = solveRectFilleted(rawSpec as unknown as RectFilletedSpec);
    return solvedRect.flatStaves.map((s) => ({
      faceId: s.faceId,
      widthMm: s.widthMm,
      heightMm: s.heightMm,
    }));
  }
  const solved = solveColumnSpec(sp.columnSpec as ColumnSpec);
  if (solved.status === "BLOCKED") return [];
  if (solved.kind === "COMPOSITE_STRIPS") {
    return solved.bomParts.map((b, idx) => ({
      faceId: sp.faceOverrides?.[b.partKey]?.faceId ?? b.partKey ?? `face-${idx}`,
      widthMm: b.widthMm,
      heightMm: b.heightMm,
    }));
  }
  if (solved.kind === "RECT_FILLETED") {
    return solved.flatStaves.map((s) => ({
      faceId: s.faceId,
      widthMm: s.widthMm,
      heightMm: s.heightMm,
    }));
  }
  return solved.staves.map((s) => ({
    faceId: s.faceId,
    widthMm: s.widthMm,
    heightMm: s.heightMm,
  }));
}

function resolveCanvasAndDims(
  row: StudioRow | undefined,
  activeFaceId: string | null,
): {
  canvas: FaceCanvas | undefined;
  faceId: string;
  faceDims: { widthMm: number; heightMm: number; thicknessMm: number };
  columnFaces: { faceId: string; widthMm: number; heightMm: number }[];
} {
  if (!row) {
    return {
      canvas: undefined,
      faceId: "face-main",
      faceDims: { widthMm: 500, heightMm: 720, thicknessMm: 18 },
      columnFaces: [],
    };
  }
  if (row.kind === "FLAT_PANEL") {
    const sp = row.spec as StudioFlatPanelSpec;
    return {
      canvas: sp.canvas ?? sp.surface?.faceCanvas,
      faceId: sp.canvas?.faceId ?? "face-main",
      faceDims: {
        widthMm: sp.widthMm ?? 500,
        heightMm: sp.heightMm ?? 720,
        thicknessMm: sp.thicknessMm ?? 18,
      },
      columnFaces: [],
    };
  }
  if (row.kind === "CURVE_ARCH") {
    const sp = row.spec as StudioCurveArchRowSpec;
    const cs = sp.curveArchSpec as
      | { canvas?: FaceCanvas; heightMm?: number; thicknessMm?: number; arc?: { curveStartMm?: number; curveEndMm?: number } }
      | undefined;
    const span =
      cs?.arc && typeof cs.arc.curveEndMm === "number" && typeof cs.arc.curveStartMm === "number"
        ? Math.max(200, cs.arc.curveEndMm - cs.arc.curveStartMm)
        : 600;
    return {
      canvas: cs?.canvas,
      faceId: cs?.canvas?.faceId ?? "face-main",
      faceDims: {
        widthMm: span,
        heightMm: cs?.heightMm ?? 800,
        thicknessMm: cs?.thicknessMm ?? 18,
      },
      columnFaces: [],
    };
  }
  if (row.kind === "COMPOSITE_PROJECT") {
    const proj = row.spec as unknown as StudioCompositeProjectSpec;
    const subItems = Array.isArray(proj?.subItems) ? proj.subItems : [];
    const subFaces: { faceId: string; widthMm: number; heightMm: number; thicknessMm: number; label?: string }[] = [];
    for (const sub of subItems) {
      if (sub.kind === "FLAT_PANEL") {
        const fp = sub.spec as unknown as StudioFlatPanelSpec;
        subFaces.push({
          faceId: sub.subItemId,
          widthMm: fp.widthMm ?? 500,
          heightMm: fp.heightMm ?? 720,
          thicknessMm: fp.thicknessMm ?? 18,
          label: sub.label ?? fp.partName ?? sub.subItemId,
        });
      } else if (sub.kind === "COLUMN") {
        const colChild: StudioRow = {
          studioRowId: sub.subItemId,
          quantity: 1,
          kind: "COLUMN",
          spec: sub.spec,
        };
        const childFaces = listColumnFaces(colChild);
        const colThick = Number(((sub.spec as StudioColumnRowSpec)?.columnSpec as { thicknessMm?: number } | undefined)?.thicknessMm ?? 18);
        if (childFaces.length > 0) {
          for (const cf of childFaces) {
            subFaces.push({
              faceId: `sub:${sub.subItemId}:${cf.faceId}`,
              widthMm: cf.widthMm,
              heightMm: cf.heightMm,
              thicknessMm: colThick,
              label: `${sub.label ?? sub.subItemId} (${cf.faceId})`,
            });
          }
        }
      } else if (sub.kind === "CURVE_ARCH") {
        const cs = (sub.spec as StudioCurveArchRowSpec)?.curveArchSpec as
          | { heightMm?: number; thicknessMm?: number; arc?: { curveStartMm?: number; curveEndMm?: number } }
          | undefined;
        const span =
          cs?.arc && typeof cs.arc.curveEndMm === "number" && typeof cs.arc.curveStartMm === "number"
            ? Math.max(200, cs.arc.curveEndMm - cs.arc.curveStartMm)
            : 600;
        subFaces.push({
          faceId: sub.subItemId,
          widthMm: span,
          heightMm: cs?.heightMm ?? 800,
          thicknessMm: cs?.thicknessMm ?? 18,
          label: sub.label ?? sub.subItemId,
        });
      }
    }
    const addr = parseSubPartFaceAddress(activeFaceId);
    const chosen =
      subFaces.find((f) => f.faceId === activeFaceId) ??
      (addr.subItemId ? subFaces.find((f) => f.faceId === addr.subItemId || f.faceId.startsWith(`sub:${addr.subItemId}:`)) : undefined) ??
      subFaces[0];
    const resolvedFaceId = chosen?.faceId ?? activeFaceId ?? "face-main";
    const resolvedCanvas = resolveRowFaceCanvas(row, resolvedFaceId) ?? undefined;
    return {
      canvas: resolvedCanvas,
      faceId: resolvedCanvas?.faceId ?? resolvedFaceId,
      faceDims: chosen
        ? { widthMm: chosen.widthMm, heightMm: chosen.heightMm, thicknessMm: chosen.thicknessMm }
        : { widthMm: 600, heightMm: 900, thicknessMm: 18 },
      columnFaces: subFaces.map((f) => ({
        faceId: f.faceId,
        widthMm: f.widthMm,
        heightMm: f.heightMm,
      })),
    };
  }
  if (row.kind === "PARAMETRIC_ASSEMBLY") {
    const asm = row.spec as unknown as ParametricAssemblySpec;
    const parts = Array.isArray(asm?.parts) ? asm.parts : [];
    const addr = parseSubPartFaceAddress(activeFaceId);
    const activeKey = resolveParametricFaceKey(addr.faceKey);
    const partFaces = parts.map((p) => ({
      faceId: `part:${p.partId}:${activeKey}`,
      partId: p.partId,
      widthMm: p.dimsMm?.widthMm ?? 500,
      heightMm: p.dimsMm?.heightMm ?? 720,
      thicknessMm: p.dimsMm?.thicknessMm ?? 18,
    }));
    const chosen =
      partFaces.find((f) => f.faceId === activeFaceId || f.partId === activeFaceId || f.partId === addr.partId) ??
      partFaces[0];
    const resolvedFaceId = chosen ? `part:${chosen.partId}:${activeKey}` : (activeFaceId ?? "face-main");
    const resolvedCanvas = resolveRowFaceCanvas(row, resolvedFaceId) ?? undefined;
    return {
      canvas: resolvedCanvas,
      faceId: resolvedFaceId,
      faceDims: chosen
        ? { widthMm: chosen.widthMm, heightMm: chosen.heightMm, thicknessMm: chosen.thicknessMm }
        : { widthMm: 500, heightMm: 720, thicknessMm: 18 },
      columnFaces: partFaces.map((f) => ({
        faceId: f.faceId,
        widthMm: f.widthMm,
        heightMm: f.heightMm,
      })),
    };
  }
  const sp = row.spec as StudioColumnRowSpec;
  const colFaces = listColumnFaces(row);
  const chosenFace =
    colFaces.find((f) => f.faceId === activeFaceId) ??
    (/^F\d+$/.test(activeFaceId ?? "") ? colFaces[Number(activeFaceId!.slice(1)) - 1] : undefined) ??
    colFaces[0] ?? { faceId: activeFaceId ?? "face-0", widthMm: 300, heightMm: 2400 };
  const colSpec = sp.columnSpec as
    | {
        thicknessMm?: number;
        faces?: FaceCanvas[];
        strips?: Array<{ id: string; canvas?: FaceCanvas; thicknessMm?: number }>;
        staves?: Array<{ id: string; canvas?: FaceCanvas; thicknessMm?: number; surface?: StaveSurfaceSpec }>;
      }
    | undefined;
  const faceIdx = colFaces.findIndex((f) => f.faceId === chosenFace.faceId);
  const matchedStave = colSpec?.staves?.find((s) => s.id === chosenFace.faceId);
  const matchedStrip = colSpec?.strips?.find((s) => s.id === chosenFace.faceId);
  const resolvedSurface = resolveRowOrStaveSurface(row, chosenFace.faceId);
  const canvas =
    sp.faceOverrides?.[chosenFace.faceId]?.canvas ??
    matchedStave?.canvas ??
    matchedStave?.surface?.faceCanvas ??
    resolvedSurface?.faceCanvas ??
    (faceIdx >= 0 ? colSpec?.faces?.[faceIdx] : undefined) ??
    matchedStrip?.canvas;

  return {
    canvas,
    faceId: chosenFace.faceId,
    faceDims: {
      widthMm: chosenFace.widthMm,
      heightMm: chosenFace.heightMm,
      thicknessMm: matchedStave?.thicknessMm ?? matchedStrip?.thicknessMm ?? colSpec?.thicknessMm ?? 18,
    },
    columnFaces: colFaces,
  };
}

function makeUniqueZoneId(existingZones: readonly FaceZone[], prefix = "zone"): string {
  const used = new Set<string>();
  const walk = (list: readonly FaceZone[]) => {
    for (const z of list) {
      used.add(z.id);
      if (z.zones) walk(z.zones);
    }
  };
  walk(existingZones);
  let i = 1;
  while (used.has(`${prefix}-${i}`)) i += 1;
  return `${prefix}-${i}`;
}

function updateZoneInTree(
  zones: readonly FaceZone[],
  zoneId: string,
  updater: (z: FaceZone) => FaceZone,
): FaceZone[] {
  return zones.map((z) => {
    if (z.id === zoneId) return updater(z);
    if (z.zones && z.zones.length > 0) {
      return { ...z, zones: updateZoneInTree(z.zones, zoneId, updater) };
    }
    return z;
  });
}

function removeZoneFromTree(zones: readonly FaceZone[], zoneId: string): FaceZone[] {
  return zones
    .filter((z) => z.id !== zoneId)
    .map((z) => {
      if (!z.zones || z.zones.length === 0) return z;
      const nextChildren = removeZoneFromTree(z.zones, zoneId);
      if (nextChildren.length === 0) {
        const { zones: _removed, split: _sp, dividerMm: _dv, ...rest } = z;
        return rest;
      }
      return { ...z, zones: nextChildren };
    });
}

function addChildZoneInTree(
  zones: readonly FaceZone[],
  parentZoneId: string,
  newChild: FaceZone,
): FaceZone[] {
  return zones.map((z) => {
    if (z.id === parentZoneId) {
      const existing = z.zones ?? [];
      return {
        ...z,
        split: z.split ?? "HORIZONTAL",
        dividerMm: z.dividerMm ?? 0,
        zones: [...existing, newChild],
      };
    }
    if (z.zones && z.zones.length > 0) {
      return { ...z, zones: addChildZoneInTree(z.zones, parentZoneId, newChild) };
    }
    return z;
  });
}

function normalizeZoneSizeForChange(
  current: ZoneSize,
  nextUnit: ZoneSize["unit"],
  nextLockMode: ZoneLockMode,
  fallbackSolvedMm?: number,
): ZoneSize {
  let effectiveUnit = nextUnit;
  if (nextLockMode === "FIXED_PERCENT" && effectiveUnit !== "PERCENT") {
    effectiveUnit = "PERCENT";
  }

  if (effectiveUnit === "MM") {
    const val =
      current.unit === "MM"
        ? current.value
        : current.lockedSizeMm ?? fallbackSolvedMm ?? 200;
    return {
      unit: "MM",
      value: Math.max(1, val),
      lockMode: nextLockMode === "FIXED_MM" ? "FIXED_MM" : "UNLOCKED",
    };
  }

  if (effectiveUnit === "PERCENT") {
    const pct =
      current.unit === "PERCENT"
        ? current.value
        : 50;
    return {
      unit: "PERCENT",
      value: Math.min(100, Math.max(1, pct)),
      lockMode: nextLockMode,
      ...(nextLockMode === "FIXED_MM"
        ? { lockedSizeMm: Math.max(1, current.lockedSizeMm ?? fallbackSolvedMm ?? 150) }
        : {}),
    };
  }

  // FLEX
  const weight = current.unit === "FLEX" ? current.weight : 1;
  return {
    unit: "FLEX",
    weight: Math.max(0.1, weight),
    lockMode: nextLockMode === "FIXED_MM" ? "FIXED_MM" : "UNLOCKED",
    ...(nextLockMode === "FIXED_MM"
      ? { lockedSizeMm: Math.max(1, current.lockedSizeMm ?? fallbackSolvedMm ?? 150) }
      : {}),
  };
}

export function InspectorFaceCanvasTab({ singleFace = false }: { singleFace?: boolean } = {}) {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const activeZoneId = useStudioStore((s) => s.activeZoneId);
  const displayUnit = useStudioStore((s) => s.displayUnit);

  const setActiveFace = useStudioStore((s) => s.setActiveFace);
  const setActiveZone = useStudioStore((s) => s.setActiveZone);
  const updateFaceCanvas = useStudioStore((s) => s.updateFaceCanvas);
  const selectiveCopyRow = useStudioStore((s) => s.selectiveCopyRow);
  const runBatchCommand = useStudioStore((s) => s.runBatchCommand);
  const applyTemplateSnapshot = useStudioStore((s) => s.applyTemplateSnapshot);
  const applyPlusChoobModelToRowOrStave = useStudioStore((s) => s.applyPlusChoobModelToRowOrStave);
  const upsertMachiningOperation = useStudioStore((s) => s.upsertMachiningOperation);
  const removeMachiningOperation = useStudioStore((s) => s.removeMachiningOperation);
  const addSurfaceElement = useStudioStore((s) => s.addSurfaceElement);
  const updateSurfaceElement = useStudioStore((s) => s.updateSurfaceElement);
  const removeSurfaceElement = useStudioStore((s) => s.removeSurfaceElement);
  const upsertIndependentAccessory = useStudioStore((s) => s.upsertIndependentAccessory);
  const removeIndependentAccessory = useStudioStore((s) => s.removeIndependentAccessory);
  const upsertFaceFeature = useStudioStore((s) => s.upsertFaceFeature);
  const removeFaceFeature = useStudioStore((s) => s.removeFaceFeature);

  const [presetDialogOpen, setPresetDialogOpen] = React.useState(false);
  const [copyFeedback, setCopyFeedback] = React.useState<string | null>(null);
  const [selectedPlusChoobCode, setSelectedPlusChoobCode] = React.useState<string>("DN 2030");

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const { canvas, faceId, faceDims, columnFaces } = React.useMemo(
    () => resolveCanvasAndDims(activeRow, activeFaceId),
    [activeRow, activeFaceId],
  );

  const solved = React.useMemo(() => {
    if (!canvas) return null;
    return solveFaceCanvas(canvas, faceDims);
  }, [canvas, faceDims]);

  const solvedZoneSizesMap = React.useMemo(() => {
    const map = new Map<string, { widthMm: number; heightMm: number; lockMode: ZoneLockMode }>();
    if (!solved || solved.status === "BLOCKED") return map;
    const walk = (list: typeof solved.zones) => {
      for (const z of list) {
        map.set(z.id, { widthMm: z.widthMm, heightMm: z.heightMm, lockMode: z.lockMode });
        if (z.zones) walk(z.zones);
      }
    };
    walk(solved.zones);
    return map;
  }, [solved]);

  if (!activeRow) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-5 text-center text-xs text-muted-foreground">
        برای ویرایش قاب و بوم (FaceCanvas) ابتدا یک ردیف در جدول ایجاد یا انتخاب کنید.
      </div>
    );
  }

  const commitCanvas = (next: FaceCanvas) => {
    updateFaceCanvas(activeRow.studioRowId, next, faceId);
  };

  const handleCopyToOtherFaces = () => {
    if (!canvas) return;
    if (activeRow.kind === "COLUMN" && columnFaces.length > 1) {
      runBatchCommand("copyFaceToAllColumnFaces", (prev) => ({
        ...prev,
        rows: prev.rows.map((r) => {
          if (r.studioRowId !== activeRow.studioRowId || r.kind !== "COLUMN") return r;
          const sp = r.spec as StudioColumnRowSpec;
          const nextOverrides = { ...(sp.faceOverrides ?? {}) };
          for (const f of columnFaces) {
            if (f.faceId === faceId) continue;
            const prevOv = nextOverrides[f.faceId] ?? {};
            nextOverrides[f.faceId] = {
              ...prevOv,
              faceId: f.faceId,
              canvas: {
                ...JSON.parse(JSON.stringify(canvas)),
                faceId: f.faceId,
              },
            };
          }
          return { ...r, spec: { ...sp, faceOverrides: nextOverrides } };
        }),
      }));
      setCopyFeedback(`تنظیمات قاب به ${columnFaces.length - 1} وجه دیگر کپی شد.`);
      return;
    }

    const targetRowIds = draft.rows
      .filter((r) => r.studioRowId !== activeRow.studioRowId && r.kind === activeRow.kind)
      .map((r) => r.studioRowId);
    if (targetRowIds.length > 0) {
      selectiveCopyRow(activeRow.studioRowId, targetRowIds, "FRAME_ONLY");
      setCopyFeedback(`تنظیمات قاب به ${targetRowIds.length} ردیف هم‌نوع کپی شد.`);
    } else {
      setCopyFeedback("وجه یا ردیف دیگری برای کپی وجود ندارد.");
    }
  };

  const handleApplyTemplate = (snapshot: AppliedTemplateSnapshot) => {
    applyTemplateSnapshot({ rowId: activeRow.studioRowId, faceId }, snapshot);
  };

  const unitLabel = displayUnit === "cm" ? "cm" : "mm";
  const parsedFaceAddr = parseSubPartFaceAddress(faceId);
  const activeParametricFaceKey = resolveParametricFaceKey(parsedFaceAddr.faceKey);

  const parametricParts = React.useMemo(() => {
    if (activeRow.kind !== "PARAMETRIC_ASSEMBLY") return [];
    const asm = activeRow.spec as unknown as ParametricAssemblySpec;
    return Array.isArray(asm?.parts) ? asm.parts : [];
  }, [activeRow]);

  const activeParametricPart = React.useMemo(() => {
    if (parametricParts.length === 0) return null;
    return (
      parametricParts.find((p) => p.partId === parsedFaceAddr.partId) ??
      parametricParts[0] ??
      null
    );
  }, [parametricParts, parsedFaceAddr.partId]);

  return (
    <div className="flex flex-col gap-3" dir="rtl">
      {/* Parametric Part + 4-Face Selector (`FRONT / BACK / BOTTOM / INNER`) */}
      {activeRow.kind === "PARAMETRIC_ASSEMBLY" && activeParametricPart && (
        <div
          data-testid="parametric-face-selector"
          className="space-y-2 rounded-xl border border-[var(--separator)] bg-background/60 p-2.5"
        >
          <label className="block space-y-1">
            <span className="text-[10.5px] font-semibold text-muted-foreground">
              قطعه و وجه فعال ({parametricParts.length} قطعه)
            </span>
            <select
              data-testid="canvas-parametric-part-select"
              aria-label="انتخاب قطعه برای بوم وجه"
              value={activeParametricPart.partId}
              onChange={(e) =>
                setActiveFace(`part:${e.target.value}:${activeParametricFaceKey}`)
              }
              className="h-7 w-full rounded border border-[#454a54] bg-[#24262b] px-2 text-[11px] text-white"
            >
              {parametricParts.map((p) => (
                <option key={p.partId} value={p.partId}>
                  {p.label || p.partId}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-4 gap-1" role="group" aria-label="انتخاب وجه قطعه">
            {PARAMETRIC_FACE_KEYS.map((f) => {
              const selected = activeParametricFaceKey === f.key;
              const populated = isParametricFacePopulated(activeParametricPart.faces?.[f.key]);
              return (
                <button
                  key={f.key}
                  type="button"
                  data-testid={`parametric-face-btn-${f.key}`}
                  aria-pressed={selected}
                  onClick={() =>
                    setActiveFace(`part:${activeParametricPart.partId}:${f.key}`)
                  }
                  className={cn(
                    "inline-flex items-center justify-center gap-1 rounded-lg border px-1.5 py-1 text-[10.5px] font-medium transition-colors",
                    selected
                      ? "border-[#38bdf8] bg-[#0284c7]/25 text-white"
                      : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
                  )}
                >
                  {populated && (
                    <span className="size-1.5 shrink-0 rounded-full bg-[#38bdf8]" aria-hidden />
                  )}
                  <span className="truncate">{f.labelFa}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Column face selector if COLUMN */}
      {!singleFace && activeRow.kind === "COLUMN" && columnFaces.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[var(--separator)] bg-background/60 p-2.5">
          <div className="text-[11px] font-semibold text-muted-foreground">
            انتخاب وجه ستون ({columnFaces.length} وجه)
          </div>
          <div className="flex flex-wrap gap-1">
            {columnFaces.map((f, idx) => (
              <button
                key={f.faceId}
                type="button"
                data-testid={`canvas-face-btn-${f.faceId}`}
                onClick={() => setActiveFace(f.faceId)}
                className={cn(
                  "rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors",
                  faceId === f.faceId
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
                )}
              >
                F{idx + 1} · {f.faceId} ({Math.round(f.widthMm)}mm)
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Header + Preset Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--separator)] bg-card/80 p-2.5">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Layers className="size-3.5 text-primary" />
            <span>بوم قاب</span>
            <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
              {Math.round(faceDims.widthMm)}×{Math.round(faceDims.heightMm)}mm
            </span>
          </div>
          {canvas?.appliedTemplateSnapshot && (
            <div className="flex items-center gap-1 text-[10.5px] text-primary">
              <Sparkles className="size-3" />
              <span>الگو: {canvas.appliedTemplateSnapshot.nameFa}</span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="open-face-template-dialog"
            onClick={() => setPresetDialogOpen(true)}
            className="h-7 gap-1 px-2 text-[11px]"
          >
            <Sparkles className="size-3" />
            <span>الگوها</span>
          </Button>
          {!singleFace && canvas && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="copy-canvas-other-faces"
              onClick={handleCopyToOtherFaces}
              className="h-7 gap-1 px-2 text-[11px]"
            >
              <Copy className="size-3" />
              <span>کپی تنظیمات به سایر وجوه</span>
            </Button>
          )}
        </div>
      </div>

      {copyFeedback && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-2.5 py-1.5 text-[11px] text-primary">
          {copyFeedback}
        </div>
      )}

      {!canvas ? (
        <div className="space-y-3 rounded-xl border border-dashed border-[var(--separator-strong)] p-5 text-center">
          <p className="text-xs text-muted-foreground">
            برای این وجه قاب انتخاب کنید.
          </p>
          <div className="flex justify-center gap-2">
            <Button
              type="button"
              size="sm"
              data-testid="create-face-canvas-btn"
              onClick={() => commitCanvas(createDefaultCanvas(faceId))}
              className="h-8 gap-1 text-xs"
            >
              <Plus className="size-3.5" />
              <span>ایجاد قاب</span>
            </Button>{!singleFace && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPresetDialogOpen(true)}
              className="h-8 gap-1 text-xs"
            >
              <Sparkles className="size-3.5" />
              <span>انتخاب از الگوها</span>
            </Button>)}
          </div>
        </div>
      ) : (
        <>
          {/* Live Solver Status / Inner Frame Readout */}
          {solved && (
            <div
              data-testid="face-canvas-solver-status"
              className={cn(
                "rounded-xl border p-2.5 text-xs",
                solved.status === "BLOCKED"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : solved.status === "WARNING"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                    : "border-emerald-500/30 bg-emerald-500/5 text-emerald-700 dark:text-emerald-300",
              )}
            >
              {solved.status === "BLOCKED" ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="size-3.5" />
                    <span>خطای هندسه بوم</span>
                  </div>
                  {solved.issues.map((iss, idx) => {
                    const fa = formatDfmIssueFa(iss);
                    return (
                      <div key={idx} data-issue-code={iss.code} className="text-[11px]">
                        • {fa.titleFa}: {fa.detailFa}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    قاب داخلی حل‌شده:{" "}
                    <span className="font-mono" dir="ltr">
                      {solved.innerFrame.widthMm}×{solved.innerFrame.heightMm}mm
                    </span>
                  </span>
                  {solved.issues.length > 0 && (
                    <span className="text-[11px]">
                      هشدار: {formatDfmIssueFa(solved.issues[0]!).detailFa}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4-Side Margins */}
          <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">حاشیه چهار طرف ({unitLabel})</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={canvas.symmetric}
                  onChange={(e) =>
                    commitCanvas({ ...canvas, symmetric: e.target.checked })
                  }
                />
                <span>تقارن خودکار</span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["top", "بالا"],
                  ["bottom", "پایین"],
                  ["left", "چپ"],
                  ["right", "راست"],
                ] as const
              ).map(([side, labelFa]) => (
                <div key={side} className="space-y-1">
                  <label className="text-[11px] text-muted-foreground">{labelFa}</label>
                  <StudioNumberInput
                    aria-label={`حاشیه ${side}`}
                    displayUnit={displayUnit}
                    min={0}
                    value={canvas.margins[side]}
                    onCommit={(val) => {
                      if (canvas.symmetric) {
                        commitCanvas({
                          ...canvas,
                          margins: {
                            ...canvas.margins,
                            ...(side === "left" || side === "right"
                              ? { left: val, right: val }
                              : { top: val, bottom: val }),
                          },
                        });
                      } else {
                        commitCanvas({
                          ...canvas,
                          margins: { ...canvas.margins, [side]: val },
                        });
                      }
                    }}
                    className="h-7 font-mono text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Offsets & Mirror */}
          <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
            <span className="text-xs font-semibold">جابه‌جایی و آینه</span>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">
                  جابه‌جایی افقی X ({unitLabel})
                </label>
                <StudioNumberInput
                  aria-label="offsetX"
                  displayUnit={displayUnit}
                  allowNegative
                  value={canvas.offsetX}
                  onCommit={(val) => commitCanvas({ ...canvas, offsetX: val })}
                  className="h-7 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">
                  جابه‌جایی عمودی Y ({unitLabel})
                </label>
                <StudioNumberInput
                  aria-label="offsetY"
                  displayUnit={displayUnit}
                  allowNegative
                  value={canvas.offsetY}
                  onCommit={(val) => commitCanvas({ ...canvas, offsetY: val })}
                  className="h-7 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1 pt-1">
              <label className="text-[11px] text-muted-foreground">قرینه‌سازی (Mirror)</label>
              <div className="grid grid-cols-4 gap-1">
                {MIRROR_OPTIONS.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => commitCanvas({ ...canvas, mirror: m.value })}
                    className={cn(
                      "rounded-lg border px-1.5 py-1 text-[10.5px] font-medium",
                      canvas.mirror === m.value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-[var(--separator-strong)] text-muted-foreground",
                    )}
                  >
                    {m.labelFa}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Datum Align */}
          <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">تراز مبنا بین ردیف‌ها (datumAlign)</span>
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={Boolean(canvas.datumAlign)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      commitCanvas({
                        ...canvas,
                        datumAlign: { datumId: "datum-1", axis: "Y", offsetMm: 0 },
                      });
                    } else {
                      const { datumAlign: _removed, ...rest } = canvas;
                      commitCanvas(rest);
                    }
                  }}
                />
                <span>فعال</span>
              </label>
            </div>
            {canvas.datumAlign && (
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">شناسه مبنا</label>
                  <Input
                    dir="ltr"
                    value={canvas.datumAlign.datumId}
                    onChange={(e) => {
                      const v = e.target.value.trim();
                      if (!v) return;
                      commitCanvas({
                        ...canvas,
                        datumAlign: { ...canvas.datumAlign!, datumId: v },
                      });
                    }}
                    className="h-7 font-mono text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">محور</label>
                  <select
                    aria-label="محور تراز مبنا"
                    value={canvas.datumAlign.axis}
                    onChange={(e) =>
                      commitCanvas({
                        ...canvas,
                        datumAlign: {
                          ...canvas.datumAlign!,
                          axis: e.target.value as "X" | "Y",
                        },
                      })
                    }
                    className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-xs"
                  >
                    <option value="Y">عمودی (Y)</option>
                    <option value="X">افقی (X)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">آفست ({unitLabel})</label>
                  <StudioNumberInput
                    displayUnit={displayUnit}
                    allowNegative
                    value={canvas.datumAlign.offsetMm}
                    onCommit={(val) =>
                      commitCanvas({
                        ...canvas,
                        datumAlign: { ...canvas.datumAlign!, offsetMm: val },
                      })
                    }
                    className="h-7 font-mono text-xs"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Root Split, Divider & Nested Zones */}
          <div className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <SplitSquareVertical className="size-3.5 text-primary" />
                <span>تقسیم‌بندی و قاب‌ها (Zones)</span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="add-root-zone-btn"
                onClick={() => {
                  const newZone: FaceZone = {
                    id: makeUniqueZoneId(canvas.zones),
                    size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
                    profile: "SHAKER",
                    depthMm: 6,
                  };
                  commitCanvas({ ...canvas, zones: [...canvas.zones, newZone] });
                  setActiveZone(newZone.id);
                }}
                className="h-7 gap-1 px-2 text-[11px]"
              >
                <Plus className="size-3" />
                <span>افزودن قاب</span>
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">جهت تقسیم ریشه</label>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ["VERTICAL", "عمودی (بالا/پایین)"],
                      ["HORIZONTAL", "افقی (چپ/راست)"],
                    ] as const
                  ).map(([spVal, label]) => (
                    <button
                      key={spVal}
                      type="button"
                      onClick={() => commitCanvas({ ...canvas, split: spVal })}
                      className={cn(
                        "rounded-lg border px-2 py-1 text-[10.5px] font-medium",
                        canvas.split === spVal
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-[var(--separator-strong)] text-muted-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] text-muted-foreground">
                  عرض جداکننده ({unitLabel})
                </label>
                <StudioNumberInput
                  aria-label="dividerMm"
                  displayUnit={displayUnit}
                  min={0}
                  value={canvas.dividerMm}
                  onCommit={(val) => commitCanvas({ ...canvas, dividerMm: val })}
                  className="h-7 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              {canvas.zones.map((z) => (
                <ZoneNodeEditor
                  key={z.id}
                  zone={z}
                  depth={0}
                  splitAxis={canvas.split}
                  displayUnit={displayUnit}
                  activeZoneId={activeZoneId}
                  solvedMap={solvedZoneSizesMap}
                  onSelect={(id) => setActiveZone(id)}
                  onUpdate={(id, updater) =>
                    commitCanvas({
                      ...canvas,
                      zones: updateZoneInTree(canvas.zones, id, updater),
                    })
                  }
                  onRemove={(id) =>
                    commitCanvas({
                      ...canvas,
                      zones: removeZoneFromTree(canvas.zones, id),
                    })
                  }
                  onAddChild={(parentId) => {
                    const child: FaceZone = {
                      id: makeUniqueZoneId(canvas.zones, `${parentId}-sub`),
                      size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
                      profile: "SHAKER",
                      depthMm: 6,
                    };
                    commitCanvas({
                      ...canvas,
                      zones: addChildZoneInTree(canvas.zones, parentId, child),
                    });
                    setActiveZone(child.id);
                  }}
                />
              ))}
            </div>
          </div>
        </>
      )}

      <StudioTemplatePickerDialog
        open={presetDialogOpen}
        onOpenChange={setPresetDialogOpen}
        category="FACE_CANVAS"
        currentPayload={canvas ? (canvas as unknown as Record<string, unknown>) : null}
        onApply={handleApplyTemplate}
      />

      {/* 4-Layer Surface & Accessories Panel + Face Features */}
      {(activeRow.kind === "FLAT_PANEL" ||
        activeRow.kind === "COLUMN" ||
        activeRow.kind === "COMPOSITE_PROJECT" ||
        activeRow.kind === "PARAMETRIC_ASSEMBLY") && (
        <FourLayerSurfacePanel
          row={activeRow}
          faceId={faceId}
          faceDims={faceDims}
          displayUnit={displayUnit}
          selectedPlusChoobCode={selectedPlusChoobCode}
          setSelectedPlusChoobCode={setSelectedPlusChoobCode}
          onApplyPlusChoob={(code) =>
            applyPlusChoobModelToRowOrStave(activeRow.studioRowId, code, faceId)
          }
          onUpsertOp={(op) => upsertMachiningOperation(activeRow.studioRowId, faceId, op)}
          onRemoveOp={(opId) => removeMachiningOperation(activeRow.studioRowId, faceId, opId)}
          onAddElement={(el) => addSurfaceElement(activeRow.studioRowId, faceId, el)}
          onUpdateElement={(elId, patch) =>
            updateSurfaceElement(activeRow.studioRowId, faceId, elId, patch)
          }
          onRemoveElement={(elId) => removeSurfaceElement(activeRow.studioRowId, faceId, elId)}
          onUpsertAccessory={(acc) => upsertIndependentAccessory(activeRow.studioRowId, faceId, acc)}
          onRemoveAccessory={(accId) => removeIndependentAccessory(activeRow.studioRowId, faceId, accId)}
          onUpsertFeature={(feat) => upsertFaceFeature(activeRow.studioRowId, faceId, feat)}
          onRemoveFeature={(featId) => removeFaceFeature(activeRow.studioRowId, faceId, featId)}
        />
      )}
    </div>
  );
}

interface FourLayerSurfacePanelProps {
  row: StudioRow;
  faceId: string;
  faceDims: { widthMm: number; heightMm: number; thicknessMm: number };
  displayUnit: StudioDisplayUnit;
  selectedPlusChoobCode: string;
  setSelectedPlusChoobCode: (code: string) => void;
  onApplyPlusChoob: (code: string) => void;
  onUpsertOp: (op: MachiningOperation) => void;
  onRemoveOp: (opId: string) => void;
  onAddElement: (el: SurfaceElement) => void;
  onUpdateElement: (elId: string, patch: Partial<SurfaceElement>) => void;
  onRemoveElement: (elId: string) => void;
  onUpsertAccessory: (acc: IndependentAccessory) => void;
  onRemoveAccessory: (accId: string) => void;
  onUpsertFeature: (feat: FaceFeatureOp) => void;
  onRemoveFeature: (featId: string) => void;
}

function FourLayerSurfacePanel({
  row,
  faceId,
  faceDims,
  displayUnit,
  selectedPlusChoobCode,
  setSelectedPlusChoobCode,
  onApplyPlusChoob,
  onUpsertOp,
  onRemoveOp,
  onAddElement,
  onUpdateElement,
  onRemoveElement,
  onUpsertAccessory,
  onRemoveAccessory,
  onUpsertFeature,
  onRemoveFeature,
}: FourLayerSurfacePanelProps) {
  const activeFeatureFace: "FRONT" | "BACK" =
    resolveParametricFaceKey(parseSubPartFaceAddress(faceId).faceKey) === "BACK"
      ? "BACK"
      : "FRONT";
  const surface = React.useMemo(
    () => resolveRowOrStaveSurface(row, faceId) ?? {},
    [row, faceId],
  );
  const features = React.useMemo(
    () => resolveRowFaceFeatures(row, faceId),
    [row, faceId],
  );
  const solvedFeatures = React.useMemo(
    () =>
      solveFaceFeatures({
        panelWidthMm: faceDims.widthMm,
        panelHeightMm: faceDims.heightMm,
        panelThicknessMm: faceDims.thicknessMm,
        features,
      }),
    [faceDims, features],
  );
  const solvedSurface = React.useMemo(
    () =>
      solveSurfaceSpec({
        faceId,
        panelWidthMm: faceDims.widthMm,
        panelHeightMm: faceDims.heightMm,
        panelThicknessMm: faceDims.thicknessMm,
        surface,
      }),
    [faceId, faceDims, surface],
  );

  const unitLabel = displayUnit === "cm" ? "cm" : "mm";
  const ops = surface.machiningOperations ?? [];
  const flutedOp = ops.find((o): o is FlutedMachiningOp => o.kind === "FLUTED");
  const kafOp = ops.find((o): o is KafTarashMachiningOp => o.kind === "KAF_TARASH");
  const doorFrameOp = ops.find((o): o is DoorFrameMachiningOp => o.kind === "DOOR_FRAME");
  const surfaceElements = surface.surfaceElements ?? [];
  const accessories = surface.independentAccessories ?? [];

  const updateMarginVal = (
    op: FlutedMachiningOp | KafTarashMachiningOp | DoorFrameMachiningOp,
    key: keyof SurfaceMargins,
    val: number,
  ) => {
    onUpsertOp({
      ...op,
      margins: { ...op.margins, [key]: val },
    });
  };

  return (
    <div
      className="space-y-3 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
      data-testid="four-layer-surface-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">مدل، ابزار و اکسسوری</span>
        <Badge
          variant="outline"
          data-testid="four-layer-surface-status"
          className={cn(
            "font-mono text-[10px]",
            solvedSurface.status === "BLOCKED"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-400"
              : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
          )}
        >
          {solvedSurface.status === "BLOCKED"
            ? "مسدود"
            : `گوشت باقیمانده ${solvedSurface.remainingWebMm}mm`}
        </Badge>
      </div>

      {/* Layer 1: PlusChoob Catalog */}
      <div
        className="space-y-1.5 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
        data-testid="surface-layer-1-pluschoob"
      >
        <div className="text-[11px] font-semibold">لایه ۱: مدل کاتالوگ پلاس‌چوب / الگو</div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="انتخاب مدل پلاس چوب"
            data-testid="pluschoob-model-select"
            value={selectedPlusChoobCode}
            onChange={(e) => setSelectedPlusChoobCode(e.target.value)}
            className="h-7 flex-1 rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-[11px]"
          >
            {PLUS_CHOOB_DOORS.map((d) => (
              <option key={d.id} value={d.code}>
                {d.code} — {d.titleFa}
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="apply-pluschoob-btn"
            onClick={() => onApplyPlusChoob(selectedPlusChoobCode)}
            className="h-7 px-2 text-[11px]"
          >
            اعمال مدل
          </Button>
        </div>
        {(surface.appliedTemplateSnapshot?.modelCode ?? row.appliedTemplateSnapshot?.code) && (
          <div className="text-[10.5px] text-primary" data-testid="applied-catalog-model-badge">
            مدل فعال: {surface.appliedTemplateSnapshot?.modelCode ?? row.appliedTemplateSnapshot?.code}
          </div>
        )}
      </div>

      {/* Layer 2: Parametric CNC Machining Operations */}
      <div
        className="space-y-2 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
        data-testid="surface-layer-2-machining"
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-[11px] font-semibold">لایه ۲: عملیات پارامتریک CNC (شیار / کف‌تراش / قاب)</span>
          <div className="flex flex-wrap gap-1">
            {!flutedOp && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="add-fluted-op-btn"
                onClick={() =>
                  onUpsertOp({
                    id: `fluted-${faceId}`,
                    kind: "FLUTED",
                    orientation: "VERTICAL",
                    grooveWidthMm: 8,
                    depthMm: 4,
                    pitchMm: 22,
                    lineCount: 8,
                    withFrame: false,
                    margins: { top: 40, bottom: 40, left: 30, right: 30 },
                  })
                }
                className="h-6 px-2 text-[10px]"
              >
                + فلوت
              </Button>
            )}
            {!kafOp && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="add-kaf-tarash-op-btn"
                onClick={() =>
                  onUpsertOp({
                    id: `kaf-${faceId}`,
                    kind: "KAF_TARASH",
                    segments: 2,
                    split: "VERTICAL",
                    dividerGapMm: 40,
                    depthMm: 6,
                    margins: { top: 60, bottom: 60, left: 60, right: 60 },
                  })
                }
                className="h-6 px-2 text-[10px]"
              >
                + کف‌تراش
              </Button>
            )}
            {!doorFrameOp && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="add-door-frame-op-btn"
                onClick={() =>
                  onUpsertOp({
                    id: `frame-${faceId}`,
                    kind: "DOOR_FRAME",
                    frameWidthMm: 60,
                    depthMm: 6,
                    margins: { top: 60, bottom: 60, left: 60, right: 60 },
                  })
                }
                className="h-6 px-2 text-[10px]"
              >
                + قاب چهارطرف
              </Button>
            )}
          </div>
        </div>

        {/* FLUTED editor */}
        {flutedOp && (
          <div className="space-y-1.5 rounded border border-[var(--separator)] p-2" data-testid="fluted-op-editor">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-primary">شیاردار فلوت (FLUTED)</span>
              <button
                type="button"
                onClick={() => onRemoveOp(flutedOp.id)}
                className="text-[10px] text-rose-400 hover:underline"
              >
                حذف
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-[10px]">
              <label className="space-y-0.5">
                <span className="text-muted-foreground">تعداد</span>
                <StudioNumberInput
                  aria-label="تعداد شیار فلوت"
                  min={1}
                  integer
                  value={flutedOp.lineCount}
                  onCommit={(v) => onUpsertOp({ ...flutedOp, lineCount: v })}
                  onClear={() => onUpsertOp({ ...flutedOp, lineCount: undefined })}
                  className="h-6 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-muted-foreground">گام (mm)</span>
                <StudioNumberInput
                  aria-label="گام شیار فلوت"
                  minExclusive={0}
                  value={flutedOp.pitchMm ?? 22}
                  onCommit={(v) => onUpsertOp({ ...flutedOp, pitchMm: v })}
                  className="h-6 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-muted-foreground">عرض</span>
                <StudioNumberInput
                  aria-label="عرض شیار فلوت"
                  minExclusive={0}
                  value={flutedOp.grooveWidthMm ?? 8}
                  onCommit={(v) => onUpsertOp({ ...flutedOp, grooveWidthMm: v })}
                  className="h-6 font-mono text-[11px]"
                />
              </label>
              <label className="space-y-0.5">
                <span className="text-muted-foreground">عمق</span>
                <StudioNumberInput
                  aria-label="عمق شیار فلوت"
                  min={0}
                  value={flutedOp.depthMm}
                  onCommit={(v) => onUpsertOp({ ...flutedOp, depthMm: v })}
                  className="h-6 font-mono text-[11px]"
                />
              </label>
            </div>
            <label className="flex items-center justify-between gap-2 text-[10.5px]">
              <span className="text-muted-foreground">فاصله مرکز اولین شیار از لبه:</span>
              <StudioNumberInput
                aria-label="مرکز اولین شیار فلوت"
                data-testid="fluted-first-center-input"
                min={0}
                value={flutedOp.firstCenterMm}
                onCommit={(v) => onUpsertOp({ ...flutedOp, firstCenterMm: v })}
                onClear={() => onUpsertOp({ ...flutedOp, firstCenterMm: undefined })}
                className="h-6 w-20 font-mono text-[11px]"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[10.5px]">
              <input
                type="checkbox"
                checked={flutedOp.withFrame}
                onChange={(e) => onUpsertOp({ ...flutedOp, withFrame: e.target.checked })}
              />
              <span>قاب محیطی دور فلوت</span>
            </label>
            <div className="grid grid-cols-4 gap-1 text-[10px]">
              {(
                [
                  ["top", "بالا"],
                  ["bottom", "پایین"],
                  ["left", "چپ"],
                  ["right", "راست"],
                ] as const
              ).map(([side, sideLabelFa]) => (
                <label key={side} className="space-y-0.5">
                  <span className="text-muted-foreground">حاشیه {sideLabelFa}</span>
                  <StudioNumberInput
                    min={0}
                    value={flutedOp.margins[side]}
                    onCommit={(val) => updateMarginVal(flutedOp, side, val)}
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* KAF_TARASH editor (1-4 segments) */}
        {kafOp && (
          <div className="space-y-1.5 rounded border border-[var(--separator)] p-2" data-testid="kaf-tarash-op-editor">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-primary">کف‌تراش ({kafOp.segments} بخش)</span>
              <button
                type="button"
                onClick={() => onRemoveOp(kafOp.id)}
                className="text-[10px] text-rose-400 hover:underline"
              >
                حذف
              </button>
            </div>
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-muted-foreground">تعداد بخش:</span>
              {([1, 2, 3, 4] as const).map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  data-testid={`kaf-tarash-seg-${cnt}`}
                  onClick={() => onUpsertOp({ ...kafOp, segments: cnt })}
                  className={cn(
                    "h-6 w-7 rounded border font-mono text-[11px]",
                    kafOp.segments === cnt
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-[var(--separator-strong)] text-muted-foreground",
                  )}
                >
                  {cnt}
                </button>
              ))}
              <StudioNumberInput
                aria-label="فاصله بین بخش کف‌تراش"
                min={0}
                value={kafOp.dividerGapMm}
                onCommit={(v) => onUpsertOp({ ...kafOp, dividerGapMm: v })}
                className="h-6 w-16 font-mono text-[11px]"
              />
              <StudioNumberInput
                aria-label="عمق کف‌تراش"
                min={0}
                value={kafOp.depthMm}
                onCommit={(v) => onUpsertOp({ ...kafOp, depthMm: v })}
                className="h-6 w-14 font-mono text-[11px]"
              />
            </div>
            <div className="grid grid-cols-4 gap-1 text-[10px]">
              {(
                [
                  ["top", "بالا"],
                  ["bottom", "پایین"],
                  ["left", "چپ"],
                  ["right", "راست"],
                ] as const
              ).map(([side, sideLabelFa]) => (
                <label key={side} className="space-y-0.5">
                  <span className="text-muted-foreground">حاشیه {sideLabelFa}</span>
                  <StudioNumberInput
                    min={0}
                    value={kafOp.margins[side]}
                    onCommit={(val) => updateMarginVal(kafOp, side, val)}
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {/* DOOR_FRAME editor */}
        {doorFrameOp && (
          <div className="space-y-1.5 rounded border border-[var(--separator)] p-2" data-testid="door-frame-op-editor">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-primary">قاب محیطی درب</span>
              <button
                type="button"
                onClick={() => onRemoveOp(doorFrameOp.id)}
                className="text-[10px] text-rose-400 hover:underline"
              >
                حذف
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1 text-[10px]">
              {(
                [
                  ["top", "بالا"],
                  ["bottom", "پایین"],
                  ["left", "چپ"],
                  ["right", "راست"],
                ] as const
              ).map(([side, sideLabelFa]) => (
                <label key={side} className="space-y-0.5">
                  <span className="text-muted-foreground">حاشیه {sideLabelFa}</span>
                  <StudioNumberInput
                    min={0}
                    value={doorFrameOp.margins[side]}
                    onCommit={(val) => updateMarginVal(doorFrameOp, side, val)}
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Layer 3: Linear Surface Elements (LIGHT_LINER & STEEL_STRIP) */}
      <div
        className="space-y-1.5 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
        data-testid="surface-layer-3-elements"
      >
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold">لایه ۳: لاینر نوری و نوار استیل ({surfaceElements.length})</span>
          <div className="flex gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="layer3-add-liner-btn"
              onClick={() =>
                onAddElement({
                  id: `liner-${surfaceElements.length + 1}`,
                  kind: "LIGHT_LINER",
                  orientation: "VERTICAL",
                  refEdge: "LEFT",
                  offsetMm: 20,
                  widthMm: 18,
                  depthMm: 8,
                  spanMode: "FULL",
                  startMarginMm: 0,
                  endMarginMm: 0,
                  variant: "recessed",
                })
              }
              className="h-6 px-2 text-[10px]"
            >
              + لاینر
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="layer3-add-steel-btn"
              onClick={() =>
                onAddElement({
                  id: `steel-${surfaceElements.length + 1}`,
                  kind: "STEEL_STRIP",
                  orientation: "VERTICAL",
                  refEdge: "LEFT",
                  offsetMm: 45,
                  widthMm: 10,
                  depthMm: 2,
                  spanMode: "FULL",
                  startMarginMm: 0,
                  endMarginMm: 0,
                  variant: "gold",
                  mountMode: "recessed",
                })
              }
              className="h-6 px-2 text-[10px]"
            >
              + استیل
            </Button>
          </div>
        </div>
        {surfaceElements.map((el) => (
          <div
            key={el.id}
            className="flex flex-wrap items-center justify-between gap-1.5 rounded border border-[var(--separator)] px-2 py-1 text-[10.5px]"
          >
            <span>
              {el.kind === "LIGHT_LINER" ? "لاینر نوری" : "نوار استیل"} · از لبه{" "}
              {el.refEdge === "LEFT"
                ? "چپ"
                : el.refEdge === "RIGHT"
                  ? "راست"
                  : el.refEdge === "TOP"
                    ? "بالا"
                    : "پایین"}{" "}
              <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="font-mono">
                {el.offsetMm}mm
              </span>{" "}
              · عرض{" "}
              <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="font-mono">
                {el.widthMm}
              </span>{" "}
              × عمق{" "}
              <span dir="ltr" style={{ unicodeBidi: "isolate" }} className="font-mono">
                {el.depthMm}
              </span>
            </span>
            <div className="flex items-center gap-1">
              <select
                aria-label={`نوع نصب ${el.id}`}
                data-testid={`surface-element-variant-${el.id}`}
                value={el.variant}
                onChange={(e) =>
                  onUpdateElement(el.id, { variant: e.target.value as SurfaceElement["variant"] } as Partial<SurfaceElement>)
                }
                className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
              >
                {el.kind === "LIGHT_LINER" ? (
                  <>
                    <option value="recessed">توکار (شیاردار)</option>
                    <option value="surface">روکار (سطحی)</option>
                  </>
                ) : (
                  <>
                    <option value="gold">طلایی</option>
                    <option value="silver">نقره‌ای</option>
                    <option value="black">مشکی</option>
                    <option value="brass">برنجی</option>
                  </>
                )}
              </select>
              <button
                type="button"
                onClick={() => onRemoveElement(el.id)}
                className="text-rose-400 hover:underline"
              >
                حذف
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Layer 4: Independent Accessories (CAPITAL / SHELF / STEMWARE_RACK) */}
      <div
        className="space-y-1.5 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
        data-testid="surface-layer-4-accessories"
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-[11px] font-semibold">لایه ۴: اکسسوری‌های مستقل ({accessories.length})</span>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["CAPITAL", "سرستون", 220, 80, 120],
                ["SHELF", "قفسه", 380, 180, 25],
                ["STEMWARE_RACK", "جالیوانی", 360, 240, 32],
              ] as const
            ).map(([kind, labelFa, w, d, h]) => (
              <Button
                key={kind}
                type="button"
                size="sm"
                variant="outline"
                data-testid={`add-accessory-${kind}`}
                onClick={() =>
                  onUpsertAccessory({
                    id: `${kind.toLowerCase()}-${accessories.length + 1}`,
                    kind,
                    mode: kind === "STEMWARE_RACK" ? "HARDWARE_ACCESSORY" : "INDEPENDENT_PART",
                    label: labelFa,
                    quantity: 1,
                    position: kind === "CAPITAL" ? "TOP" : "CUSTOM",
                    widthMm: Math.min(w, Math.round(faceDims.widthMm)),
                    depthMm: d,
                    heightMm: h,
                    offsetYMm: kind === "CAPITAL" ? Math.max(0, faceDims.heightMm - h) : 900,
                    ...(kind === "STEMWARE_RACK"
                      ? { railCount: 3, pitchMm: 90, slotWidthMm: 22 }
                      : {}),
                  })
                }
                className="h-6 px-2 text-[10px]"
              >
                + {labelFa}
              </Button>
            ))}
          </div>
        </div>
        {accessories.map((acc) => (
          <div
            key={acc.id}
            data-testid={`accessory-card-${acc.id}`}
            className="space-y-1.5 rounded border border-[var(--separator)] px-2 py-1.5 text-[10.5px]"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="font-medium">
                {acc.label ?? acc.kind} (
                <span dir="ltr" className="font-mono">
                  {acc.widthMm ?? 0}×{acc.depthMm ?? 0}×{acc.heightMm ?? 0}
                </span>
                )
              </span>
              <div className="flex items-center gap-1">
                <select
                  aria-label={`حالت اکسسوری ${acc.id}`}
                  data-testid={`accessory-mode-${acc.id}`}
                  value={acc.mode}
                  onChange={(e) =>
                    onUpsertAccessory({ ...acc, mode: e.target.value as AccessoryMode })
                  }
                  className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                >
                  <option value="MACHINING_ONLY">فقط ماشین‌کاری</option>
                  <option value="INDEPENDENT_PART">قطعه مستقل BOM</option>
                  <option value="HARDWARE_ACCESSORY">اکسسوری / یراق</option>
                </select>
                <button
                  type="button"
                  onClick={() => onRemoveAccessory(acc.id)}
                  className="text-rose-400 hover:underline"
                >
                  حذف
                </button>
              </div>
            </div>
            {acc.kind === "STEMWARE_RACK" && (
              <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                <label className="space-y-0.5">
                  <span className="text-muted-foreground">تعداد ریل</span>
                  <StudioNumberInput
                    aria-label={`تعداد ریل ${acc.id}`}
                    data-testid={`accessory-rail-count-${acc.id}`}
                    min={1}
                    integer
                    value={acc.railCount ?? 4}
                    onCommit={(v) =>
                      onUpsertAccessory({ ...acc, railCount: Math.max(1, Math.round(v)) })
                    }
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-muted-foreground">گام (mm)</span>
                  <StudioNumberInput
                    aria-label={`گام ریل ${acc.id}`}
                    data-testid={`accessory-pitch-${acc.id}`}
                    minExclusive={0}
                    value={acc.pitchMm ?? 90}
                    onCommit={(v) => onUpsertAccessory({ ...acc, pitchMm: v })}
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
                <label className="space-y-0.5">
                  <span className="text-muted-foreground">عرض شیار</span>
                  <StudioNumberInput
                    aria-label={`عرض شیار ریل ${acc.id}`}
                    data-testid={`accessory-slot-width-${acc.id}`}
                    minExclusive={0}
                    value={acc.slotWidthMm ?? 22}
                    onCommit={(v) => onUpsertAccessory({ ...acc, slotWidthMm: v })}
                    className="h-6 font-mono text-[10.5px]"
                  />
                </label>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Layer 5: Cutouts, Holes, Corner Filleted/Chamfer/Notch & Custom Polygons */}
      <div
        className="space-y-2 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
        data-testid="surface-layer-5-features"
      >
        <div className="flex flex-wrap items-center justify-between gap-1">
          <span className="text-[11px] font-semibold">
            لایه ۵: برش‌ها، سوراخ‌ها و گوشه‌پخ ({features.length})
          </span>
          <div className="flex flex-wrap gap-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-circular-hole"
              onClick={() =>
                onUpsertFeature({
                  id: `hole-${features.length + 1}`,
                  kind: "CIRCULAR_HOLE",
                  refEdgeX: "LEFT",
                  refEdgeY: "BOTTOM",
                  xMm: Math.round(faceDims.widthMm / 2),
                  yMm: Math.round(faceDims.heightMm / 2),
                  diameterMm: 35,
                  face: activeFeatureFace,
                  through: true,
                  purpose: "CABLE",
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + سوراخ گرد
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-rect-cutout"
              onClick={() =>
                onUpsertFeature({
                  id: `cutout-${features.length + 1}`,
                  kind: "RECT_CUTOUT",
                  refEdgeX: "LEFT",
                  refEdgeY: "BOTTOM",
                  xMm: Math.min(100, Math.round(faceDims.widthMm * 0.25)),
                  yMm: Math.min(100, Math.round(faceDims.heightMm * 0.25)),
                  centered: false,
                  widthMm: Math.min(120, Math.max(40, Math.round(faceDims.widthMm * 0.25))),
                  heightMm: Math.min(120, Math.max(40, Math.round(faceDims.heightMm * 0.25))),
                  cornerRadiusMm: 0,
                  face: activeFeatureFace,
                  through: true,
                  purpose: "OUTLET",
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + برش مستطیلی
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-window"
              onClick={() =>
                onUpsertFeature({
                  id: `window-${features.length + 1}`,
                  kind: "WINDOW_OPENING",
                  refEdgeX: "LEFT",
                  refEdgeY: "BOTTOM",
                  xMm: 70,
                  yMm: 70,
                  centered: false,
                  widthMm: Math.max(80, Math.round(faceDims.widthMm - 140)),
                  heightMm: Math.max(80, Math.round(faceDims.heightMm - 140)),
                  cornerRadiusMm: 0,
                  face: activeFeatureFace,
                  through: true,
                  purpose: "WINDOW",
                  glassInfill: {
                    enabled: true,
                    clearanceMm: 2,
                    thicknessMm: 4,
                  },
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + پنجره شیشه‌خور
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-corner-notch"
              onClick={() =>
                onUpsertFeature({
                  id: `notch-${features.length + 1}`,
                  kind: "CORNER_NOTCH_L",
                  corner: "TR",
                  notchWidthMm: 50,
                  notchHeightMm: 50,
                  cornerRadiusMm: 0,
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + برش L گوشه
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-corner-chamfer"
              onClick={() =>
                onUpsertFeature({
                  id: `chamfer-${features.length + 1}`,
                  kind: "CORNER_CHAMFER",
                  corner: "TR",
                  dxMm: 40,
                  dyMm: 40,
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + پخ گوشه
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-corner-fillet"
              onClick={() =>
                onUpsertFeature({
                  id: `fillet-${features.length + 1}`,
                  kind: "CORNER_FILLET",
                  corner: "TR",
                  radiusMm: 30,
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + گردی گوشه
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="add-feature-polygon"
              onClick={() =>
                onUpsertFeature({
                  id: `poly-${features.length + 1}`,
                  kind: "CUSTOM_POLYGON",
                  vertices: [
                    { xMm: 80, yMm: 80 },
                    { xMm: 160, yMm: 80 },
                    { xMm: 120, yMm: 150 },
                  ],
                  face: activeFeatureFace,
                  through: true,
                })
              }
              className="h-6 px-1.5 text-[10px]"
            >
              + چندضلعی
            </Button>
          </div>
        </div>

        {solvedFeatures.issues.length > 0 && (
          <div
            data-testid="face-features-diagnostics"
            className="space-y-1 rounded border border-rose-500/40 bg-rose-950/40 p-2 text-[10.5px] text-rose-200"
          >
            {solvedFeatures.issues.map((iss, idx) => {
              const fa = formatDfmIssueFa(iss);
              return (
                <div key={`${iss.code}-${idx}`} data-issue-code={iss.code} className="flex items-start gap-1">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0 text-rose-400" />
                  <span>{fa.titleFa}: {fa.detailFa}</span>
                </div>
              );
            })}
          </div>
        )}

        {features.map((feat) => (
          <div
            key={feat.id}
            data-testid={`feature-card-${feat.id}`}
            className="space-y-1.5 rounded border border-[var(--separator)] p-2 text-[10.5px]"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[#7dd3fc]">
                {feat.kind === "CIRCULAR_HOLE"
                  ? "سوراخ دایره‌ای"
                  : feat.kind === "RECT_CUTOUT"
                    ? "برش مستطیلی"
                    : feat.kind === "WINDOW_OPENING"
                      ? "پنجره شیشه‌خور"
                      : feat.kind === "CORNER_NOTCH_L"
                        ? "برش L گوشه"
                        : feat.kind === "CORNER_CHAMFER"
                          ? "پخ گوشه"
                          : feat.kind === "CORNER_FILLET"
                            ? "گردی گوشه"
                            : "چندضلعی سفارشی"}
              </span>
              <button
                type="button"
                onClick={() => onRemoveFeature(feat.id)}
                className="text-rose-400 hover:underline"
              >
                حذف
              </button>
            </div>

            {feat.kind === "CIRCULAR_HOLE" && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-3 gap-1">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">X ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      value={feat.xMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, xMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">Y ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      value={feat.yMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, yMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">قطر ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={feat.diameterMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, diameterMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <select
                    aria-label="لبه مرجع افقی"
                    value={feat.refEdgeX ?? "LEFT"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, refEdgeX: e.target.value as "LEFT" | "RIGHT" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="LEFT">مرجع چپ</option>
                    <option value="RIGHT">مرجع راست</option>
                  </select>
                  <select
                    aria-label="لبه مرجع عمودی"
                    value={feat.refEdgeY ?? "BOTTOM"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, refEdgeY: e.target.value as "BOTTOM" | "TOP" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="BOTTOM">مرجع پایین</option>
                    <option value="TOP">مرجع بالا</option>
                  </select>
                  <select
                    aria-label="وجه ماشین‌کاری"
                    value={feat.face ?? "FRONT"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, face: e.target.value as "FRONT" | "BACK" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="FRONT">روی کار</option>
                    <option value="BACK">پشت کار</option>
                  </select>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[10px]">
                    <input
                      type="checkbox"
                      checked={feat.through ?? true}
                      onChange={(e) =>
                        onUpsertFeature({
                          ...feat,
                          through: e.target.checked,
                          ...(e.target.checked ? {} : { depthMm: feat.depthMm ?? 8 }),
                        })
                      }
                    />
                    <span>سوراخ عبوری</span>
                  </label>
                  {!(feat.through ?? true) && (
                    <label className="flex items-center gap-1 text-[10px]">
                      <span>عمق ({unitLabel}):</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        value={feat.depthMm ?? 8}
                        onCommit={(v) => onUpsertFeature({ ...feat, depthMm: v })}
                        className="h-6 w-16 font-mono text-[10.5px]"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {(feat.kind === "RECT_CUTOUT" || feat.kind === "WINDOW_OPENING") && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-4 gap-1">
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">X ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      value={feat.xMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, xMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">Y ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      value={feat.yMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, yMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">عرض ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={feat.widthMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, widthMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground">ارتفاع ({unitLabel})</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={feat.heightMm}
                      onCommit={(v) => onUpsertFeature({ ...feat, heightMm: v })}
                      className="h-6 font-mono text-[10.5px]"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <select
                    aria-label="لبه مرجع افقی"
                    value={feat.refEdgeX ?? "LEFT"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, refEdgeX: e.target.value as "LEFT" | "RIGHT" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="LEFT">مرجع چپ</option>
                    <option value="RIGHT">مرجع راست</option>
                  </select>
                  <select
                    aria-label="لبه مرجع عمودی"
                    value={feat.refEdgeY ?? "BOTTOM"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, refEdgeY: e.target.value as "BOTTOM" | "TOP" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="BOTTOM">مرجع پایین</option>
                    <option value="TOP">مرجع بالا</option>
                  </select>
                  <select
                    aria-label="وجه ماشین‌کاری"
                    value={feat.face ?? "FRONT"}
                    onChange={(e) =>
                      onUpsertFeature({ ...feat, face: e.target.value as "FRONT" | "BACK" })
                    }
                    className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                  >
                    <option value="FRONT">روی کار</option>
                    <option value="BACK">پشت کار</option>
                  </select>
                  <label className="space-y-0.5">
                    <span className="text-[9.5px] text-muted-foreground">گردی گوشه</span>
                    <StudioNumberInput
                      variant="raw"
                      displayUnit={displayUnit}
                      min={0}
                      value={feat.cornerRadiusMm ?? 0}
                      onCommit={(v) => onUpsertFeature({ ...feat, cornerRadiusMm: v })}
                      className="h-6 w-full font-mono text-[10.5px]"
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1 text-[10px]">
                    <input
                      type="checkbox"
                      checked={feat.through ?? true}
                      onChange={(e) =>
                        onUpsertFeature({
                          ...feat,
                          through: e.target.checked,
                          ...(e.target.checked ? {} : { depthMm: feat.depthMm ?? 8 }),
                        })
                      }
                    />
                    <span>برش عبوری</span>
                  </label>
                  {!(feat.through ?? true) && (
                    <label className="flex items-center gap-1 text-[10px]">
                      <span>عمق ({unitLabel}):</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        value={feat.depthMm ?? 8}
                        onCommit={(v) => onUpsertFeature({ ...feat, depthMm: v })}
                        className="h-6 w-16 font-mono text-[10.5px]"
                      />
                    </label>
                  )}
                  {feat.kind === "WINDOW_OPENING" && (
                    <label className="flex items-center gap-1 text-[10px]">
                      <span>لقی شیشه ({unitLabel}):</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        min={0}
                        data-testid={`window-glass-clearance-${feat.id}`}
                        value={feat.glassInfill?.clearanceMm ?? 2}
                        onCommit={(v) =>
                          onUpsertFeature({
                            ...feat,
                            glassInfill: {
                              enabled: feat.glassInfill?.enabled ?? true,
                              thicknessMm: feat.glassInfill?.thicknessMm ?? 4,
                              ...(feat.glassInfill ?? {}),
                              clearanceMm: v,
                            },
                          })
                        }
                        className="h-6 w-14 font-mono text-[10.5px]"
                      />
                    </label>
                  )}
                </div>
              </div>
            )}

            {feat.kind === "CUSTOM_POLYGON" && (
              <div data-testid={`polygon-editor-${feat.id}`} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="وجه چندضلعی"
                      value={feat.face ?? "FRONT"}
                      onChange={(e) =>
                        onUpsertFeature({ ...feat, face: e.target.value as "FRONT" | "BACK" })
                      }
                      className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                    >
                      <option value="FRONT">روی کار</option>
                      <option value="BACK">پشت کار</option>
                    </select>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[10px]">
                      <input
                        type="checkbox"
                        checked={feat.through ?? true}
                        onChange={(e) =>
                          onUpsertFeature({
                            ...feat,
                            through: e.target.checked,
                            ...(e.target.checked ? {} : { depthMm: feat.depthMm ?? 8 }),
                          })
                        }
                      />
                      <span>عبوری</span>
                    </label>
                    {!(feat.through ?? true) && (
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        minExclusive={0}
                        aria-label="عمق چندضلعی"
                        value={feat.depthMm ?? 8}
                        onCommit={(v) => onUpsertFeature({ ...feat, depthMm: v })}
                        className="h-6 w-14 font-mono text-[10.5px]"
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    data-testid={`polygon-add-vertex-${feat.id}`}
                    onClick={() => {
                      const last = feat.vertices[feat.vertices.length - 1] ?? { xMm: 100, yMm: 100 };
                      onUpsertFeature({
                        ...feat,
                        vertices: [...feat.vertices, { xMm: last.xMm + 30, yMm: last.yMm + 20 }],
                      });
                    }}
                    className="rounded border border-[#38bdf8]/40 px-1.5 py-0.5 text-[10px] text-[#7dd3fc] hover:bg-[#0284c7]/20"
                  >
                    + افزودن رأس
                  </button>
                </div>
                <div className="space-y-1">
                  {feat.vertices.map((pt, vIdx) => (
                    <div
                      key={vIdx}
                      data-testid={`polygon-vertex-${feat.id}-${vIdx}`}
                      className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-1"
                    >
                      <span className="font-mono text-[10px] text-muted-foreground">#{vIdx + 1}</span>
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        aria-label={`رأس ${vIdx + 1} X`}
                        data-testid={`polygon-vertex-x-${feat.id}-${vIdx}`}
                        value={pt.xMm}
                        onCommit={(v) => {
                          const nextVerts = feat.vertices.map((item, idx) =>
                            idx === vIdx ? { ...item, xMm: v } : item,
                          );
                          onUpsertFeature({ ...feat, vertices: nextVerts });
                        }}
                        className="h-6 font-mono text-[10.5px]"
                      />
                      <StudioNumberInput
                        variant="raw"
                        displayUnit={displayUnit}
                        aria-label={`رأس ${vIdx + 1} Y`}
                        data-testid={`polygon-vertex-y-${feat.id}-${vIdx}`}
                        value={pt.yMm}
                        onCommit={(v) => {
                          const nextVerts = feat.vertices.map((item, idx) =>
                            idx === vIdx ? { ...item, yMm: v } : item,
                          );
                          onUpsertFeature({ ...feat, vertices: nextVerts });
                        }}
                        className="h-6 font-mono text-[10.5px]"
                      />
                      <button
                        type="button"
                        disabled={feat.vertices.length <= 3}
                        aria-label={`حذف رأس ${vIdx + 1}`}
                        data-testid={`polygon-remove-vertex-${feat.id}-${vIdx}`}
                        onClick={() => {
                          if (feat.vertices.length <= 3) return;
                          onUpsertFeature({
                            ...feat,
                            vertices: feat.vertices.filter((_, idx) => idx !== vIdx),
                          });
                        }}
                        className="rounded px-1 text-rose-400 hover:bg-rose-500/15 disabled:opacity-35"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {feat.kind === "CORNER_FILLET" && (
              <div className="grid grid-cols-2 gap-1">
                <select
                  value={feat.corner}
                  onChange={(e) =>
                    onUpsertFeature({ ...feat, corner: e.target.value as typeof feat.corner })
                  }
                  className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                >
                  <option value="TL">بالا چپ</option>
                  <option value="TR">بالا راست</option>
                  <option value="BL">پایین چپ</option>
                  <option value="BR">پایین راست</option>
                </select>
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  value={feat.radiusMm}
                  onCommit={(v) => onUpsertFeature({ ...feat, radiusMm: v })}
                  className="h-6 font-mono text-[10.5px]"
                />
              </div>
            )}

            {feat.kind === "CORNER_CHAMFER" && (
              <div className="grid grid-cols-3 gap-1">
                <select
                  value={feat.corner}
                  onChange={(e) =>
                    onUpsertFeature({ ...feat, corner: e.target.value as typeof feat.corner })
                  }
                  className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                >
                  <option value="TL">بالا چپ</option>
                  <option value="TR">بالا راست</option>
                  <option value="BL">پایین چپ</option>
                  <option value="BR">پایین راست</option>
                </select>
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  value={feat.dxMm}
                  onCommit={(v) => onUpsertFeature({ ...feat, dxMm: v })}
                  className="h-6 font-mono text-[10.5px]"
                />
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  value={feat.dyMm}
                  onCommit={(v) => onUpsertFeature({ ...feat, dyMm: v })}
                  className="h-6 font-mono text-[10.5px]"
                />
              </div>
            )}

            {feat.kind === "CORNER_NOTCH_L" && (
              <div className="grid grid-cols-3 gap-1">
                <select
                  value={feat.corner}
                  onChange={(e) =>
                    onUpsertFeature({ ...feat, corner: e.target.value as typeof feat.corner })
                  }
                  className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
                >
                  <option value="TL">بالا چپ</option>
                  <option value="TR">بالا راست</option>
                  <option value="BL">پایین چپ</option>
                  <option value="BR">پایین راست</option>
                </select>
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  value={feat.notchWidthMm}
                  onCommit={(v) => onUpsertFeature({ ...feat, notchWidthMm: v })}
                  className="h-6 font-mono text-[10.5px]"
                />
                <StudioNumberInput
                  variant="raw"
                  minExclusive={0}
                  value={feat.notchHeightMm}
                  onCommit={(v) => onUpsertFeature({ ...feat, notchHeightMm: v })}
                  className="h-6 font-mono text-[10.5px]"
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface ZoneNodeEditorProps {
  zone: FaceZone;
  depth: number;
  splitAxis: "VERTICAL" | "HORIZONTAL";
  displayUnit: StudioDisplayUnit;
  activeZoneId: string | null;
  solvedMap: Map<string, { widthMm: number; heightMm: number; lockMode: ZoneLockMode }>;
  onSelect: (id: string) => void;
  onUpdate: (id: string, updater: (z: FaceZone) => FaceZone) => void;
  onRemove: (id: string) => void;
  onAddChild: (parentId: string) => void;
}

function ZoneNodeEditor({
  zone,
  depth,
  splitAxis,
  displayUnit,
  activeZoneId,
  solvedMap,
  onSelect,
  onUpdate,
  onRemove,
  onAddChild,
}: ZoneNodeEditorProps) {
  const isSelected = activeZoneId === zone.id;
  const solved = solvedMap.get(zone.id);
  const currentLock: ZoneLockMode =
    zone.size.lockMode ??
    (zone.size.locked
      ? zone.size.unit === "PERCENT"
        ? "FIXED_PERCENT"
        : "FIXED_MM"
      : "UNLOCKED");
  const fallbackSpan = solved
    ? splitAxis === "VERTICAL"
      ? solved.heightMm
      : solved.widthMm
    : 150;

  return (
    <div
      data-testid={`zone-editor-${zone.id}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(zone.id);
      }}
      className={cn(
        "space-y-2 rounded-xl border p-2.5 transition-colors",
        depth > 0 && "ms-3 border-dashed",
        isSelected
          ? "border-primary bg-primary/[0.04]"
          : "border-[var(--separator)] bg-background/60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] font-semibold text-foreground">
            {zone.id}
          </span>
          {currentLock !== "UNLOCKED" ? (
            <Badge variant="default" className="gap-0.5 text-[10px]">
              <Lock className="size-2.5" />
              <span>{currentLock === "FIXED_PERCENT" ? "درصد ثابت" : "اندازه ثابت"}</span>
            </Badge>
          ) : (
            <Badge variant="secondary" className="gap-0.5 text-[10px]">
              <Unlock className="size-2.5" />
              <span>آزاد</span>
            </Badge>
          )}
          {solved && (
            <span className="font-mono text-[10.5px] text-muted-foreground" dir="ltr">
              {solved.widthMm}×{solved.heightMm}mm
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid={`add-nested-zone-${zone.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onAddChild(zone.id);
            }}
            className="h-6 gap-1 px-1.5 text-[10.5px]"
          >
            <Plus className="size-3" />
            <span>زیرقاب</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`حذف قاب ${zone.id}`}
            onClick={(e) => {
              e.stopPropagation();
              onRemove(zone.id);
            }}
            className="size-6 text-muted-foreground hover:text-destructive"
          >
            <Trash2 className="size-3" />
          </Button>
        </div>
      </div>

      {/* Profile & Depth */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <label className="text-[10.5px] text-muted-foreground">پروفیل قاب</label>
            <select
              aria-label={`پروفیل ${zone.id}`}
              value={zone.profile}
              onChange={(e) =>
                onUpdate(zone.id, (z) => ({ ...z, profile: e.target.value as FaceProfile }))
              }
              className="h-7 w-full rounded-[2px] border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
            >
              {PROFILE_OPTIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.labelFa}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[10.5px] text-muted-foreground">عمق ابزار (mm)</label>
            <StudioNumberInput
              aria-label={`عمق ${zone.id}`}
              min={0}
              value={zone.depthMm ?? 0}
              onCommit={(val) => onUpdate(zone.id, (z) => ({ ...z, depthMm: val }))}
              className="h-7 rounded-[2px] font-mono text-xs"
            />
          </div>
        </div>

        {/* Visual Cabinet-CAD Mini SVG Profile Thumbnails */}
        <div
          data-testid={`profile-svg-picker-${zone.id}`}
          className="grid grid-cols-3 gap-1 rounded-[2px] border border-[#3c3e45] bg-[#18191c] p-1"
        >
          {PROFILE_OPTIONS.map((p) => {
            const active = zone.profile === p.value;
            return (
              <button
                key={p.value}
                type="button"
                title={p.labelFa}
                onClick={() => onUpdate(zone.id, (z) => ({ ...z, profile: p.value }))}
                className={cn(
                  "flex items-center gap-1 rounded-[2px] border px-1 py-0.5 text-[9.5px] transition-colors",
                  active
                    ? "border-[#2f7fe0] bg-[#114c86] text-white"
                    : "border-transparent bg-[#212226] text-[#9fa5b0] hover:border-[#4a4d55] hover:text-[#e1e3e8]",
                )}
              >
                <ProfileMiniSvg profile={p.value} />
                <span className="truncate">{p.labelFa}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Size Unit & Lock Mode */}
      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1">
          <label className="text-[10.5px] text-muted-foreground">واحد اندازه</label>
          <select
            aria-label={`واحد ${zone.id}`}
            value={zone.size.unit}
            onChange={(e) => {
              const nextUnit = e.target.value as ZoneSize["unit"];
              onUpdate(zone.id, (z) => ({
                ...z,
                size: normalizeZoneSizeForChange(z.size, nextUnit, currentLock, fallbackSpan),
              }));
            }}
            className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
          >
            <option value="MM">{displayUnit === "cm" ? "سانتی‌متر" : "میلی‌متر"}</option>
            <option value="PERCENT">درصد</option>
            <option value="FLEX">انعطاف‌پذیر</option>
          </select>
        </div>

        <div className="space-y-1">
          <label className="text-[10.5px] text-muted-foreground">
            {zone.size.unit === "MM"
              ? `مقدار (${displayUnit})`
              : zone.size.unit === "PERCENT"
                ? "درصد (%)"
                : "وزن (Weight)"}
          </label>
          <StudioNumberInput
            aria-label={`مقدار اندازه ${zone.id}`}
            displayUnit={zone.size.unit === "MM" ? displayUnit : undefined}
            minExclusive={0}
            max={zone.size.unit === "PERCENT" ? 100 : undefined}
            clampOnBlur={zone.size.unit === "PERCENT"}
            value={
              zone.size.unit === "MM"
                ? zone.size.value
                : zone.size.unit === "PERCENT"
                  ? zone.size.value
                  : zone.size.weight
            }
            onCommit={(parsed) =>
              onUpdate(zone.id, (z) => {
                if (z.size.unit === "MM") {
                  return { ...z, size: { ...z.size, value: parsed } };
                }
                if (z.size.unit === "PERCENT") {
                  return {
                    ...z,
                    size: { ...z.size, value: Math.min(100, parsed) },
                  };
                }
                return { ...z, size: { ...z.size, weight: parsed } };
              })
            }
            className="h-7 font-mono text-xs"
          />
        </div>

        <div className="space-y-1">
          <label className="text-[10.5px] text-muted-foreground">قفل اندازه</label>
          <select
            aria-label={`قفل ${zone.id}`}
            value={currentLock}
            onChange={(e) => {
              const nextLock = e.target.value as ZoneLockMode;
              onUpdate(zone.id, (z) => ({
                ...z,
                size: normalizeZoneSizeForChange(z.size, z.size.unit, nextLock, fallbackSpan),
              }));
            }}
            className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
          >
            <option value="UNLOCKED">آزاد</option>
            <option value="FIXED_MM">
              ثابت ({displayUnit === "cm" ? "سانتی‌متر" : "میلی‌متر"})
            </option>
            <option value="FIXED_PERCENT">درصد ثابت</option>
          </select>
        </div>
      </div>

      {/* Nested child split controls if this zone has children */}
      {zone.zones && zone.zones.length > 0 && (
        <div className="space-y-2 border-t border-[var(--separator)] pt-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-medium text-muted-foreground">تقسیم زیرقاب‌ها:</span>
            <div className="flex items-center gap-1.5">
              <select
                aria-label={`جهت زیرقاب ${zone.id}`}
                value={zone.split ?? "HORIZONTAL"}
                onChange={(e) =>
                  onUpdate(zone.id, (z) => ({
                    ...z,
                    split: e.target.value as "VERTICAL" | "HORIZONTAL",
                  }))
                }
                className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10.5px]"
              >
                <option value="VERTICAL">عمودی</option>
                <option value="HORIZONTAL">افقی</option>
              </select>
              <StudioNumberInput
                aria-label={`جداکننده زیرقاب ${zone.id}`}
                displayUnit={displayUnit}
                min={0}
                value={zone.dividerMm ?? 0}
                onCommit={(val) => onUpdate(zone.id, (z) => ({ ...z, dividerMm: val }))}
                className="h-6 w-16 font-mono text-[11px]"
              />
            </div>
          </div>

          {zone.zones.map((child) => (
            <ZoneNodeEditor
              key={child.id}
              zone={child}
              depth={depth + 1}
              splitAxis={zone.split ?? "HORIZONTAL"}
              displayUnit={displayUnit}
              activeZoneId={activeZoneId}
              solvedMap={solvedMap}
              onSelect={onSelect}
              onUpdate={onUpdate}
              onRemove={onRemove}
              onAddChild={onAddChild}
            />
          ))}
        </div>
      )}
    </div>
  );
}
