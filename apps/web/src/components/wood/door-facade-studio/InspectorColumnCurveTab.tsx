"use client";

import * as React from "react";
import {
  type AnyColumnSpec,
  type AppliedTemplateSnapshot,
  type ArcChoice,
  type ColumnChainSpecInput,
  type ColumnFaceRole,
  type ColumnSpec,
  type CompiledStudioRow,
  type CompositeColumn,
  type CornerKind,
  type CornerSpec,
  type CurvatureDirection,
  type CurveArchSpec,
  type CurveConstructionMethod,
  type CurveInputMode,
  type DfmIssue,
  type DimensionBasis,
  type EdgeCode,
  type PolygonColumn,
  type RectFilletedSolveResult,
  type RectFilletedSpec,
  resolveCurveGeometryFromMode,
  type Skin,
  type SkinGrainDirection,
  solveColumnSpec,
  solveCurveArch,
  solveRedesignedColumn,
  type StaveJointKind,
  type StaveJointToPrev,
  type StaveSpec,
  type StudioColumnFaceOverride,
  type StudioColumnRowSpec,
  type StudioCurveArchRowSpec,
  type WidthDistribution,
  type WorkshopStandards,
} from "@warehouse-os/wood-engine";
import {
  AlertTriangle,
  Box,
  Columns3,
  Eye,
  EyeOff,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Spline,
  Trash2,
  Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { faToEn } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StudioTemplatePickerDialog } from "./StudioTemplatePickerDialog";
import { ColumnPlatesManager } from "./ColumnPlatesManager";
import { StudioNumberInput, normalizeNumericText } from "./StudioNumberInput";
import { CAD_THEME } from "./cad-theme";
import { resolveRowOrFaceMiterVisuals } from "./catalog-model-canvas";
import { CONSTRUCTION_METHOD_LABELS_FA, formatDfmIssueFa } from "./dfm-messages-fa";
import { applyCopyFaceToAllFacesMacro } from "./studio-macros";
import { createPresetRow, STUDIO_PRESETS, type StudioPresetId } from "./studio-presets";
import { type StudioDisplayUnit, useStudioStore } from "./studio-store";
import type {
  FaceCanvas,
  StudioProjectDefaults,
  StudioRow,
} from "@warehouse-os/wood-engine";

const COLUMN_MODE_OPTIONS: readonly { kind: AnyColumnSpec["kind"]; labelFa: string }[] = [
  { kind: "REGULAR", labelFa: "چندضلعی منظم" },
  { kind: "RECT_CHAMFERED", labelFa: "مستطیل پخ‌دار" },
  { kind: "RECT_FILLETED", labelFa: "مستطیل فیلت / کرو" },
  { kind: "CUSTOM_POLYGON", labelFa: "چندضلعی دلخواه" },
  { kind: "COMPOSITE_STRIPS", labelFa: "ترکیبی / لته‌ای" },
];

const RECT_FILLETED_METHODS: readonly { method: CurveConstructionMethod; labelFa: string }[] = [
  { method: "AUTO", labelFa: "خودکار (AUTO)" },
  { method: "5+3", labelFa: "۵+۳ دولایه" },
  { method: "3+3+3", labelFa: "۳+۳+۳ سه‌لایه" },
  { method: "Kerf 16+3", labelFa: "کرف ۱۶+۳" },
  { method: "SOLID_LAMINATED", labelFa: "لمینیت ضخیم CNC" },
  { method: "SOLID_MACHINED", labelFa: "تراش یکپارچه CNC" },
  { method: "SEGMENTED_FACETED", labelFa: "لت‌دار چندوجهی" },
];

const CURVE_KIND_OPTIONS: readonly { kind: CurveArchSpec["kind"]; labelFa: string }[] = [
  { kind: "SINGLE_EDGE", labelFa: "تک‌لبه منحنی" },
  { kind: "DOUBLE_EDGE", labelFa: "دولبه منحنی" },
  { kind: "CONCAVE_ARCH", labelFa: "طاق مقعر" },
  { kind: "HALF_CYLINDER", labelFa: "نیم‌استوانه" },
  { kind: "QUARTER_CYLINDER", labelFa: "ربع‌استوانه" },
  { kind: "VERTICAL_ARCH", labelFa: "طاق عمودی" },
];

const SKIN_METHOD_OPTIONS: readonly { method: Skin["method"]; labelFa: string }[] = [
  { method: "5+3", labelFa: "۵+۳ دولایه" },
  { method: "3+3+3", labelFa: "۳+۳+۳ سه‌لایه" },
  { method: "Kerf 16+3", labelFa: "کرف ۱۶+۳" },
  { method: "SEGMENTED_FACETED", labelFa: "لت‌دار چندوجهی" },
];

const CURVE_INPUT_MODES: readonly { mode: CurveInputMode; labelFa: string }[] = [
  { mode: "RADIUS_ANGLE", labelFa: "شعاع و زاویه" },
  { mode: "CHORD_SAGITTA", labelFa: "وتر و خیز" },
  { mode: "RADIUS_CHORD", labelFa: "شعاع و وتر" },
];

const MATERIAL_ROLE_LABELS: Record<string, string> = {
  VISIBLE_FACADE: "نمای قابل‌رؤیت",
  HIDDEN_SUBSTRUCTURE: "زیرساخت مخفی",
  LAMINATION_CORE: "مغز لمینیت",
};

function fmtMm(mm: number, unit: StudioDisplayUnit): string {
  if (unit === "mm") return String(Math.round(mm * 100) / 100);
  return String(Math.round((mm / 10 + Number.EPSILON) * 1000) / 1000);
}

function parseMm(raw: string, unit: StudioDisplayUnit): number | null {
  const cleaned = normalizeNumericText(raw);
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return unit === "cm" ? Math.round(num * 10 * 1000) / 1000 : num;
}

function parseNumRaw(raw: string): number | null {
  const cleaned = normalizeNumericText(raw);
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function makeDefaultColumnSpec(
  kind: AnyColumnSpec["kind"],
  prevHeight = 2400,
  prevThick = 16,
): AnyColumnSpec {
  if (kind === "REGULAR") {
    return {
      kind: "REGULAR",
      heightMm: prevHeight,
      thicknessMm: prevThick,
      sideCount: 4,
      diameterMm: 300,
      diameterType: "INSCRIBED",
      generateBulkheads: true,
    };
  }
  if (kind === "RECT_CHAMFERED") {
    return {
      kind: "RECT_CHAMFERED",
      heightMm: prevHeight,
      thicknessMm: prevThick,
      widthMm: 320,
      depthMm: 280,
      chamfers: {
        tl: { dxMm: 30, dyMm: 30 },
        tr: { dxMm: 30, dyMm: 30 },
        bl: { dxMm: 0, dyMm: 0 },
        br: { dxMm: 0, dyMm: 0 },
      },
      generateBulkheads: true,
    };
  }
  if (kind === "RECT_FILLETED") {
    return {
      kind: "RECT_FILLETED",
      widthMm: 800,
      depthMm: 400,
      heightMm: prevHeight,
      thicknessMm: Math.max(18, prevThick),
      openBack: true,
      corners: {
        tl: { kind: "FILLET", radiusMm: 100, dxMm: 0, dyMm: 0 },
        tr: { kind: "FILLET", radiusMm: 100, dxMm: 0, dyMm: 0 },
        bl: { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 },
        br: { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 },
      },
      constructionMethod: "AUTO",
      shellMode: "SEPARATE_PIECES",
      generateBulkheads: true,
      materialId: "mdf_bendable",
    };
  }
  if (kind === "CUSTOM_POLYGON") {
    return {
      kind: "CUSTOM_POLYGON",
      heightMm: prevHeight,
      thicknessMm: prevThick,
      vertices: [
        { xMm: 0, yMm: 0 },
        { xMm: 300, yMm: 0 },
        { xMm: 300, yMm: 250 },
        { xMm: 150, yMm: 350 },
        { xMm: 0, yMm: 250 },
      ],
      closedLoop: false,
      generateBulkheads: true,
    };
  }
    return {
      kind: "COMPOSITE_STRIPS",
      mode: "CUSTOMER_CUTLIST",
      strips: [
        { id: "strip-front", widthMm: 300, heightMm: prevHeight, quantity: 1, thicknessMm: prevThick, faceRole: "VISIBLE_FACADE" },
        { id: "strip-side", widthMm: 200, heightMm: prevHeight, quantity: 2, thicknessMm: prevThick, faceRole: "VISIBLE_FACADE" },
        { id: "strip-back", widthMm: 300, heightMm: prevHeight, quantity: 1, thicknessMm: prevThick, faceRole: "VISIBLE_FACADE" },
      ],
    };
}

function buildRegularPolygonVertices(
  sideCount: number,
  diameterMm = 320,
): Array<{ xMm: number; yMm: number }> {
  const n = Math.max(3, Math.min(12, Math.round(sideCount)));
  const apothem = Math.max(60, diameterMm / 2);
  const circumR = apothem / Math.cos(Math.PI / n);
  const startAngle = -Math.PI / 2 - Math.PI / n;
  const raw = Array.from({ length: n }, (_, i) => {
    const theta = startAngle + (i * 2 * Math.PI) / n;
    return {
      xMm: circumR * Math.cos(theta),
      yMm: circumR * Math.sin(theta),
    };
  });
  const minX = Math.min(...raw.map((p) => p.xMm));
  const minY = Math.min(...raw.map((p) => p.yMm));
  return raw.map((p) => ({
    xMm: Math.round((p.xMm - minX) * 100) / 100,
    yMm: Math.round((p.yMm - minY) * 100) / 100,
  }));
}

function extractEdgeAngleChain(
  rawVertices: ReadonlyArray<{ xMm: number; yMm: number }>,
): Array<{ edgeIndex: number; lengthMm: number; turnDeg: number }> {
  if (rawVertices.length < 3) return [];
  const first = rawVertices[0]!;
  const last = rawVertices[rawVertices.length - 1]!;
  const hasClosingDup =
    rawVertices.length >= 4 && Math.hypot(first.xMm - last.xMm, first.yMm - last.yMm) <= 0.1;
  const pts = hasClosingDup ? rawVertices.slice(0, -1) : rawVertices.slice();
  const n = pts.length;
  const dirs: number[] = [];
  const lens: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const dx = b.xMm - a.xMm;
    const dy = b.yMm - a.yMm;
    lens.push(Math.round(Math.hypot(dx, dy) * 100) / 100);
    dirs.push((Math.atan2(dy, dx) * 180) / Math.PI);
  }
  return lens.map((lengthMm, i) => {
    let diff = dirs[(i + 1) % n]! - dirs[i]!;
    while (diff <= -180) diff += 360;
    while (diff > 180) diff -= 360;
    return {
      edgeIndex: i,
      lengthMm,
      turnDeg: Math.round(diff * 100) / 100,
    };
  });
}

function rebuildVerticesFromEdgeAngles(
  edges: ReadonlyArray<{ lengthMm: number; turnDeg: number }>,
): Array<{ xMm: number; yMm: number }> {
  if (edges.length < 3) return [];
  const pts: Array<{ xMm: number; yMm: number }> = [{ xMm: 0, yMm: 0 }];
  let x = 0;
  let y = 0;
  let headingDeg = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const e = edges[i]!;
    const len = Math.max(10, e.lengthMm);
    const rad = (headingDeg * Math.PI) / 180;
    x += len * Math.cos(rad);
    y += len * Math.sin(rad);
    pts.push({ xMm: Math.round(x * 100) / 100, yMm: Math.round(y * 100) / 100 });
    headingDeg += e.turnDeg;
  }
  const minX = Math.min(...pts.map((p) => p.xMm));
  const minY = Math.min(...pts.map((p) => p.yMm));
  return pts.map((p) => ({
    xMm: Math.round((p.xMm - minX) * 100) / 100,
    yMm: Math.round((p.yMm - minY) * 100) / 100,
  }));
}

function addOutwardPolygonEdge(
  rawVertices: ReadonlyArray<{ xMm: number; yMm: number }>,
): Array<{ xMm: number; yMm: number }> {
  const first = rawVertices[0]!;
  const last = rawVertices[rawVertices.length - 1]!;
  const hasClosingDup =
    rawVertices.length >= 4 && Math.hypot(first.xMm - last.xMm, first.yMm - last.yMm) <= 0.1;
  const pts = hasClosingDup ? rawVertices.slice(0, -1) : rawVertices.slice();
  if (pts.length < 3) return pts.slice();

  // Compute signed area to orient outward normal cleanly
  let signed2 = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    signed2 += a.xMm * b.yMm - b.xMm * a.yMm;
  }
  const ccw = signed2 >= 0 ? 1 : -1;

  // Pick longest edge and push midpoint slightly outward so there is zero self-intersection
  let bestIdx = 0;
  let bestLen = -1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    const len = Math.hypot(b.xMm - a.xMm, b.yMm - a.yMm);
    if (len > bestLen) {
      bestLen = len;
      bestIdx = i;
    }
  }
  const a = pts[bestIdx]!;
  const b = pts[(bestIdx + 1) % pts.length]!;
  const dx = b.xMm - a.xMm;
  const dy = b.yMm - a.yMm;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = (ccw * dy) / len;
  const ny = (-ccw * dx) / len;
  const pushMm = Math.min(60, Math.max(20, len * 0.2));
  const newPt = {
    xMm: Math.round(((a.xMm + b.xMm) / 2 + nx * pushMm) * 100) / 100,
    yMm: Math.round(((a.yMm + b.yMm) / 2 + ny * pushMm) * 100) / 100,
  };
  const next = pts.slice();
  next.splice(bestIdx + 1, 0, newPt);
  return next;
}

function makeDefaultSkin(method: Skin["method"]): Skin {
  if (method === "5+3") return { method: "5+3" };
  if (method === "3+3+3") return { method: "3+3+3" };
  if (method === "Kerf 16+3") return { method: "Kerf 16+3", remainingSkinMm: 1.5, kerfWidthMm: 3.2 };
  return { method: "SEGMENTED_FACETED", segmentCount: 6, segmentThicknessMm: 18 };
}

export function InspectorColumnCurveTab({ compact = false }: { compact?: boolean } = {}) {
  const draft = useStudioStore((s) => s.draft);
  const activeRowId = useStudioStore((s) => s.activeRowId);
  const activeFaceId = useStudioStore((s) => s.activeFaceId);
  const displayUnit = useStudioStore((s) => s.displayUnit);
  const compiledPlan = useStudioStore((s) => s.compiledPlan);

  const updateRow = useStudioStore((s) => s.updateRow);
  const updateColumnStave = useStudioStore((s) => s.updateColumnStave);
  const setActiveFace = useStudioStore((s) => s.setActiveFace);
  const focusPartForEditing = useStudioStore((s) => s.focusPartForEditing);
  const updatePolygonVertices = useStudioStore((s) => s.updatePolygonVertices);
  const updateCurveGeometry = useStudioStore((s) => s.updateCurveGeometry);
  const applyTemplateSnapshot = useStudioStore((s) => s.applyTemplateSnapshot);

  const [presetDialogOpen, setPresetDialogOpen] = React.useState(false);

  const activeRow = React.useMemo(
    () => draft.rows.find((r) => r.studioRowId === activeRowId) ?? draft.rows[0],
    [draft.rows, activeRowId],
  );

  const compiledRow = React.useMemo(
    () =>
      activeRow
        ? compiledPlan.rows.find((r) => r.studioRowId === activeRow.studioRowId)
        : undefined,
    [compiledPlan.rows, activeRow],
  );

  if (!activeRow) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--separator-strong)] p-5 text-center text-xs text-muted-foreground">
        ابتدا یک ردیف در جدول سفارش انتخاب کنید.
      </div>
    );
  }

  const handleApplyTemplate = (snapshot: AppliedTemplateSnapshot) => {
    applyTemplateSnapshot({ rowId: activeRow.studioRowId }, snapshot);
  };

  return (
    <div className="flex flex-col gap-3" dir="rtl">
      {activeRow.kind === "COLUMN" && (
        <ColumnSpecEditor
          row={activeRow}
          compiledRow={compiledRow}
          projectDefaults={draft.projectDefaults}
          workshopStandards={draft.workshopStandards}
          displayUnit={displayUnit}
          activeFaceId={activeFaceId}
          onSelectFace={setActiveFace}
          onEditFace={(faceId) =>
            focusPartForEditing({
              rowId: activeRow.studioRowId,
              faceId,
              tab: "face_canvas",
              viewMode: "unrolled",
              viewport: "2D",
            })
          }
          onUpdateSpec={(nextSpec) =>
            updateRow(activeRow.studioRowId, { spec: nextSpec as unknown as Record<string, unknown> })
          }
          onUpdateStave={(staveId, updater) =>
            updateColumnStave(activeRow.studioRowId, staveId, updater)
          }
          onUpdateVertices={(verts) => updatePolygonVertices(activeRow.studioRowId, verts)}
          onOpenPresets={() => setPresetDialogOpen(true)}
        />
      )}

      {activeRow.kind === "CURVE_ARCH" && (
        <CurveArchSpecEditor
          compact={compact}
          row={activeRow}
          displayUnit={displayUnit}
          standards={draft.workshopStandards}
          onUpdateSpec={(nextSpec) =>
            updateRow(activeRow.studioRowId, { spec: nextSpec as unknown as Record<string, unknown> })
          }
          onUpdateCurveGeometry={(arcPatch, arcIndex) =>
            updateCurveGeometry(activeRow.studioRowId, arcPatch, arcIndex)
          }
          onOpenPresets={() => setPresetDialogOpen(true)}
        />
      )}

      {activeRow.kind === "FLAT_PANEL" && (
        <div className="rounded-xl border border-[var(--separator)] bg-background/60 p-3 text-xs text-muted-foreground">
          ردیف انتخاب‌شده از نوع <strong className="text-foreground">پنل/درب تخت (FLAT_PANEL)</strong> است.
          برای تنظیمات ستون یا قوس، یک ردیف ستون یا قوس انتخاب کنید. لیست قطعات (BOM) این ردیف در پایین نمایش داده شده است.
        </div>
      )}

      {activeRow.kind === "COMPOSITE_PROJECT" && (
        <div
          data-testid="inspector-composite-project-hint"
          className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200"
        >
          ردیف انتخاب‌شده از نوع <strong>پروژه ترکیبی (COMPOSITE_PROJECT)</strong> است. بخش‌ها و چیدمان سه‌بعدی آن از جدول پایین یا پنل ویژگی‌های پروژه قابل تنظیم است.
        </div>
      )}

      {/* Live BOM Table */}
      <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <Box className="size-3.5 text-primary" />
            <span>جدول BOM قطعات خروجی ({compiledRow?.bomItems.length ?? 0})</span>
          </span>
        </div>

        {!compiledRow || compiledRow.bomItems.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--separator-strong)] p-3 text-center text-[11px] text-muted-foreground">
            قطعه قابل ساختی محاسبه نشد (خطاهای هندسی را بررسی کنید).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-[11px]" data-testid="inspector-bom-table">
              <thead>
                <tr className="border-b border-[var(--separator)] text-muted-foreground">
                  <th className="py-1.5 pe-2 text-start font-medium">قطعه</th>
                  <th className="px-2 py-1.5 text-start font-medium">نقش</th>
                  <th className="px-2 py-1.5 text-start font-medium">برش (mm)</th>
                  <th className="px-2 py-1.5 text-center font-medium">تعداد</th>
                  <th className="ps-2 py-1.5 text-start font-medium">ایستگاه‌ها</th>
                </tr>
              </thead>
              <tbody>
                {compiledRow.bomItems.map((item) => (
                  <tr
                    key={item.partId}
                    className="border-b border-[var(--separator)]/60 last:border-b-0"
                  >
                    <td className="py-1.5 pe-2">
                      <div className="font-medium text-foreground">{item.partName}</div>
                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        {item.partKind === "SUB_ASSEMBLY" && (
                          <Badge variant="secondary" className="text-[9.5px]">
                            SUB_ASSEMBLY
                          </Badge>
                        )}
                        {item.bookmatchGroup && (
                          <Badge variant="outline" className="text-[9.5px]">
                            Bookmatch: {item.bookmatchGroup}
                            {item.grainSequence !== undefined ? ` #${item.grainSequence}` : ""}
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <Badge
                        variant={
                          item.materialRole === "VISIBLE_FACADE"
                            ? "default"
                            : item.materialRole === "HIDDEN_SUBSTRUCTURE"
                              ? "secondary"
                              : "outline"
                        }
                        className="text-[9.5px]"
                      >
                        {MATERIAL_ROLE_LABELS[item.materialRole] ?? item.materialRole}
                      </Badge>
                    </td>
                    <td className="px-2 py-1.5 font-mono" dir="ltr">
                      {item.cutDims.widthMm}×{item.cutDims.heightMm}×{item.thicknessMm}
                    </td>
                    <td className="px-2 py-1.5 text-center font-mono">{item.quantity}</td>
                    <td className="ps-2 py-1.5 text-[10px] text-muted-foreground" dir="ltr">
                      {item.route.stations.join(" → ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {(activeRow.kind === "COLUMN" || activeRow.kind === "CURVE_ARCH") && (
        <StudioTemplatePickerDialog
          open={presetDialogOpen}
          onOpenChange={setPresetDialogOpen}
          category={activeRow.kind === "COLUMN" ? "COLUMN_PRESET" : "CURVE_PRESET"}
          currentPayload={
            activeRow.kind === "COLUMN"
              ? ((activeRow.spec as StudioColumnRowSpec).columnSpec as Record<string, unknown>)
              : ((activeRow.spec as StudioCurveArchRowSpec).curveArchSpec as Record<string, unknown>)
          }
          onApply={handleApplyTemplate}
        />
      )}
    </div>
  );
}

// ============================================================================
// Column Mode Editor
// ============================================================================

interface ColumnSpecEditorProps {
  row: StudioRow;
  compiledRow?: CompiledStudioRow;
  projectDefaults?: StudioProjectDefaults;
  workshopStandards?: WorkshopStandards;
  displayUnit: StudioDisplayUnit;
  activeFaceId: string | null;
  onSelectFace: (faceId: string | null) => void;
  onEditFace: (faceId: string) => void;
  onUpdateSpec: (nextSpec: StudioColumnRowSpec) => void;
  onUpdateStave: (staveId: string, updater: (stave: StaveSpec) => StaveSpec) => void;
  onUpdateVertices: (vertices: Array<{ xMm: number; yMm: number }>) => void;
  onOpenPresets: () => void;
}

function ColumnSpecEditor({
  row,
  compiledRow,
  projectDefaults,
  workshopStandards,
  displayUnit,
  activeFaceId,
  onSelectFace,
  onEditFace,
  onUpdateSpec,
  onUpdateStave,
  onUpdateVertices,
  onOpenPresets,
}: ColumnSpecEditorProps) {
  const sp = row.spec as StudioColumnRowSpec;
  const rawCol = (sp.columnSpec ?? makeDefaultColumnSpec("REGULAR")) as Record<string, unknown>;
  const isStaveChain = rawCol.kind === "STAVE_CHAIN" || Array.isArray(rawCol.staves);
  const colSpec = rawCol as AnyColumnSpec;
  const unitLabel = displayUnit === "cm" ? "cm" : "mm";

  const solvedChain = React.useMemo(
    () =>
      isStaveChain
        ? solveRedesignedColumn(rawCol as unknown as ColumnChainSpecInput, {
            workshopStandards,
            bulkheadSpacingMm: workshopStandards?.bulkheadSpacingMm,
            bulkheadClearanceMm: workshopStandards?.bulkheadClearanceMm,
          })
        : null,
    [isStaveChain, rawCol, workshopStandards],
  );

  const solved = React.useMemo(
    () =>
      isStaveChain
        ? null
        : solveColumnSpec(colSpec, {
            columnCount: row.quantity ?? 1,
            workshopStandards,
            materialId: sp.materialId ?? projectDefaults?.materialId,
          }),
    [isStaveChain, colSpec, row.quantity, workshopStandards, sp.materialId, projectDefaults?.materialId],
  );

  const bulkheadCount = isStaveChain
    ? solvedChain && solvedChain.status !== "BLOCKED"
      ? solvedChain.bulkheads.length
      : 0
    : solved
      ? solved.kind === "RECT_FILLETED"
        ? solved.bulkheads.length
        : solved.status === "BLOCKED"
          ? 0
          : solved.bulkheads.length
      : 0;

  const facesList = React.useMemo(() => {
    if (isStaveChain) {
      if (!solvedChain || solvedChain.status === "BLOCKED") return [];
      return solvedChain.staves.map((st, idx) => ({
        key: st.id,
        label: `F${idx + 1} (${st.label ?? st.id})`,
        role: sp.faceOverrides?.[st.id]?.role ?? st.role,
        widthMm: st.finishedWidthMm,
        bevelText: `${st.leftBevelDeg}° / ${st.rightBevelDeg}°`,
      }));
    }
    if (!solved) return [];
    if (solved.kind === "RECT_FILLETED") {
      return solved.flatStaves.map((st, idx) => ({
        key: st.faceId,
        label: `F${idx + 1} (${st.id})`,
        role: sp.faceOverrides?.[st.faceId]?.role ?? st.role,
        widthMm: st.widthMm,
        bevelText: `${st.leftBevelDeg}° / ${st.rightBevelDeg}°`,
      }));
    }
    if (solved.status === "BLOCKED") return [];
    if (solved.kind === "COMPOSITE_STRIPS") {
      return solved.bomParts.map((b, idx) => ({
        key: b.partKey,
        label: `F${idx + 1} (${b.partKey})`,
        role: sp.faceOverrides?.[b.partKey]?.role ?? b.role,
        widthMm: b.widthMm,
        bevelText: Object.entries(b.edgeBevelsDeg)
          .map(([k, v]) => `${k}:${v}°`)
          .join(" "),
      }));
    }
    return solved.staves.map((s, idx) => ({
      key: s.faceId,
      label: `F${idx + 1} (${s.faceId})`,
      role: sp.faceOverrides?.[s.faceId]?.role ?? s.role,
      widthMm: s.widthMm,
      bevelText: `${s.leftBevelDeg}° / ${s.rightBevelDeg}°`,
    }));
  }, [isStaveChain, solvedChain, solved, sp.faceOverrides]);

  const selectedFaceKey =
    facesList.find((f) => f.key === activeFaceId)?.key ?? facesList[0]?.key ?? "face-0";
  const faceOverride: StudioColumnFaceOverride = sp.faceOverrides?.[selectedFaceKey] ?? {};

  const updateColSpec = (nextCol: AnyColumnSpec | Record<string, unknown>) => {
    onUpdateSpec({ ...sp, columnSpec: nextCol as ColumnSpec });
  };

  const updateFaceOverride = (patch: Partial<StudioColumnFaceOverride>) => {
    const prevAll = sp.faceOverrides ?? {};
    const prevOv = prevAll[selectedFaceKey] ?? {};
    onUpdateSpec({
      ...sp,
      faceOverrides: {
        ...prevAll,
        [selectedFaceKey]: { ...prevOv, faceId: prevOv.faceId ?? selectedFaceKey, ...patch },
      },
    });
  };

  const writeFaceMiterOption = (faceKey: string, mode: string | "INHERITED") => {
    const prevAll = sp.faceOverrides ?? {};
    const prevOv = prevAll[faceKey] ?? {};
    const existingCanvas: FaceCanvas = prevOv.canvas ?? {
      faceId: faceKey,
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      offsetX: 0,
      offsetY: 0,
      mirror: "NONE",
      symmetric: true,
      split: "VERTICAL",
      dividerMm: 0,
      zones: [
        {
          id: `zone-${faceKey}`,
          size: { unit: "FLEX", weight: 1, lockMode: "UNLOCKED" },
          profile: "FLAT",
        },
      ],
    };
    const nextMiterOpt =
      mode === "INHERITED"
        ? ({ state: "INHERITED" } as const)
        : ({ state: "VALUE", value: mode } as const);
    onUpdateSpec({
      ...sp,
      faceOverrides: {
        ...prevAll,
        [faceKey]: {
          ...prevOv,
          faceId: prevOv.faceId ?? faceKey,
          canvas: {
            ...existingCanvas,
            options: {
              ...(existingCanvas.options ?? {}),
              "edge.miter": nextMiterOpt,
            },
          },
        },
      },
    });
  };

  const selectedFaceMiterOpt = sp.faceOverrides?.[selectedFaceKey]?.canvas?.options?.["edge.miter"];
  const selectedFaceMiterValue =
    selectedFaceMiterOpt?.state === "VALUE" && typeof selectedFaceMiterOpt.value === "string"
      ? selectedFaceMiterOpt.value
      : selectedFaceMiterOpt?.state === "DISABLED" || selectedFaceMiterOpt?.state === "EXPLICIT_ZERO"
        ? "none"
        : "INHERITED";

  return (
    <div className="space-y-3">
      {/* Mode Switcher */}
      <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/80 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold">
            <Columns3 className="size-3.5 text-primary" />
            <span>حالت مهندسی ستون</span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenPresets}
            className="h-7 gap-1 px-2 text-[11px]"
          >
            <Sparkles className="size-3" />
            <span>پیش‌تنظیم‌ها</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {COLUMN_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.kind}
              type="button"
              data-testid={`column-mode-${opt.kind}`}
              onClick={() => {
                if (colSpec.kind === opt.kind && !isStaveChain) return;
                const prevH = "heightMm" in colSpec && colSpec.heightMm ? colSpec.heightMm : 2400;
                const prevT =
                  "thicknessMm" in colSpec && colSpec.thicknessMm ? colSpec.thicknessMm : 16;
                const nextCol = makeDefaultColumnSpec(opt.kind, prevH, prevT);
                if (
                  nextCol.kind !== "COMPOSITE_STRIPS" &&
                  "generateBulkheads" in colSpec &&
                  colSpec.generateBulkheads !== undefined
                ) {
                  nextCol.generateBulkheads = colSpec.generateBulkheads;
                }
                // Clear stale per-face overrides so hidden walls don't leak across modes
                onUpdateSpec({
                  ...sp,
                  columnSpec: nextCol,
                  faceOverrides: {},
                });
                onSelectFace(null);
              }}
              className={cn(
                "rounded-lg border px-2 py-1.5 text-[11px] font-medium transition-colors",
                colSpec.kind === opt.kind && !isStaveChain
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-[var(--separator-strong)] text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.labelFa}
            </button>
          ))}
        </div>

        {/* Non-filleted column BLOCKED alert (RECT_FILLETED has its own rich DFM + alternatives UI below) */}
        {!isStaveChain && solved && solved.kind !== "RECT_FILLETED" && solved.status === "BLOCKED" && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
            {solved.issues.map((iss, i) => {
              const fa = formatDfmIssueFa(iss);
              return (
                <div key={i} data-issue-code={iss.code}>
                  • {fa.titleFa}: {fa.detailFa}
                </div>
              );
            })}
          </div>
        )}
        {isStaveChain && solvedChain && solvedChain.status === "BLOCKED" && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
            {solvedChain.issues.map((iss, i) => {
              const fa = formatDfmIssueFa(iss);
              return (
                <div key={i} data-issue-code={iss.code}>
                  • {fa.titleFa}: {fa.detailFa}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* STAVE_CHAIN Axis Orientation (Column Y / Horizontal Beam X) & Dimension Basis */}
      {isStaveChain && (
        <div
          data-testid="inspector-column-beam-orientation"
          className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            <Columns3 className="size-3.5 text-violet-300" />
            <span>جهت محوری ستون / تیر افقی</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ["VERTICAL", "ستون عمودی (محور Y)", "column-orientation-vertical"],
                ["HORIZONTAL", "تیر / آرشیت افقی (محور X)", "column-orientation-horizontal"],
              ] as const
            ).map(([axisVal, axisLabel, tid]) => {
              const activeAxis = rawCol.axisOrientation === "HORIZONTAL" ? "HORIZONTAL" : "VERTICAL";
              return (
                <button
                  key={axisVal}
                  type="button"
                  data-testid={tid}
                  onClick={() => updateColSpec({ ...rawCol, axisOrientation: axisVal })}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-[11px] transition-colors",
                    activeAxis === axisVal ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                  )}
                >
                  {axisLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isStaveChain && (
        <div
          data-testid="stave-chain-dimension-controls"
          className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
        >
          <div className="text-xs font-semibold">مبنای ابعاد و توزیع عرض لت‌ها</div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">مبنای ابعاد (dimensionBasis)</label>
              <select
                aria-label="dimensionBasis"
                data-testid="column-dimension-basis-select"
                value={String(rawCol.dimensionBasis ?? "FINISHED_FACE")}
                onChange={(e) =>
                  updateColSpec({
                    ...rawCol,
                    dimensionBasis: e.target.value as DimensionBasis,
                  })
                }
                className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
              >
                <option value="FINISHED_FACE">نمای تمام‌شده (FINISHED_FACE)</option>
                <option value="RAW_CUT">برش خام اره (RAW_CUT)</option>
                <option value="ASSEMBLY_OUTER">بیرون‌تا‌بیرون مونتاژ (ASSEMBLY_OUTER)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">توزیع عرض (widthDistribution)</label>
              <select
                aria-label="widthDistribution"
                data-testid="column-width-distribution-select"
                value={String(rawCol.widthDistribution ?? "MANUAL_WITH_LOCKS")}
                onChange={(e) =>
                  updateColSpec({
                    ...rawCol,
                    widthDistribution: e.target.value as WidthDistribution,
                  })
                }
                className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
              >
                <option value="AUTO_FROM_FORM">خودکار از فرم (AUTO_FROM_FORM)</option>
                <option value="EQUAL_SPLIT">تقسیم مساوی (EQUAL_SPLIT)</option>
                <option value="MANUAL_WITH_LOCKS">دستی با قفل لت (MANUAL_WITH_LOCKS)</option>
              </select>
            </div>
          </div>
          {rawCol.dimensionBasis === "ASSEMBLY_OUTER" && (
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="space-y-1">
                <label className="text-[10.5px] text-muted-foreground">عرض بیرونی ({unitLabel})</label>
                <StudioNumberInput
                  aria-label="outerWidthMm"
                  displayUnit={displayUnit}
                  minExclusive={0}
                  value={Number(rawCol.outerWidthMm ?? 800)}
                  onCommit={(v) => updateColSpec({ ...rawCol, outerWidthMm: v })}
                  className="h-7 font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] text-muted-foreground">عمق بیرونی ({unitLabel})</label>
                <StudioNumberInput
                  aria-label="outerDepthMm"
                  displayUnit={displayUnit}
                  minExclusive={0}
                  value={Number(rawCol.outerDepthMm ?? 400)}
                  onCommit={(v) => updateColSpec({ ...rawCol, outerDepthMm: v })}
                  className="h-7 font-mono text-xs"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode-Specific Controls */}
      {colSpec.kind === "REGULAR" && (
        <div className="space-y-2 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">تعداد وجه (۳ تا ۱۲)</label>
              <StudioNumberInput
                aria-label="تعداد وجه"
                value={colSpec.sideCount}
                min={3}
                max={12}
                integer
                clampOnBlur
                onCommit={(n) => updateColSpec({ ...colSpec, sideCount: n })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">نوع قطر</label>
              <select
                aria-label="نوع قطر"
                value={colSpec.diameterType}
                onChange={(e) =>
                  updateColSpec({
                    ...colSpec,
                    diameterType: e.target.value as "INSCRIBED" | "CIRCUMSCRIBED",
                  })
                }
                className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-2 text-xs"
              >
                <option value="INSCRIBED">محاطی (آچارگیر)</option>
                <option value="CIRCUMSCRIBED">محیطی (گوشه‌به‌گوشه)</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">قطر ({unitLabel})</label>
              <StudioNumberInput
                aria-label="قطر ستون"
                displayUnit={displayUnit}
                minExclusive={0}
                value={colSpec.diameterMm}
                onCommit={(v) => updateColSpec({ ...colSpec, diameterMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">ارتفاع ({unitLabel})</label>
              <StudioNumberInput
                aria-label="ارتفاع ستون"
                displayUnit={displayUnit}
                minExclusive={0}
                value={colSpec.heightMm}
                onCommit={(v) => updateColSpec({ ...colSpec, heightMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">ضخامت ورق (mm)</label>
              <StudioNumberInput
                aria-label="ضخامت ورق ستون"
                minExclusive={0}
                value={colSpec.thicknessMm}
                onCommit={(v) => updateColSpec({ ...colSpec, thicknessMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex cursor-pointer items-center gap-1.5 text-[11px]">
                <input
                  type="checkbox"
                  checked={colSpec.generateBulkheads ?? true}
                  onChange={(e) =>
                    updateColSpec({ ...colSpec, generateBulkheads: e.target.checked })
                  }
                />
                <span>تولید بک‌هد داخلی</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {colSpec.kind === "RECT_CHAMFERED" && (
        <div className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">عرض ({unitLabel})</label>
              <StudioNumberInput
                displayUnit={displayUnit}
                minExclusive={0}
                value={colSpec.widthMm}
                onCommit={(v) => updateColSpec({ ...colSpec, widthMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">عمق ({unitLabel})</label>
              <StudioNumberInput
                displayUnit={displayUnit}
                minExclusive={0}
                value={colSpec.depthMm}
                onCommit={(v) => updateColSpec({ ...colSpec, depthMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">ارتفاع ({unitLabel})</label>
              <StudioNumberInput
                displayUnit={displayUnit}
                minExclusive={0}
                value={colSpec.heightMm}
                onCommit={(v) => updateColSpec({ ...colSpec, heightMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">ضخامت ورق (mm)</label>
              <StudioNumberInput
                minExclusive={0}
                value={colSpec.thicknessMm}
                onCommit={(v) => updateColSpec({ ...colSpec, thicknessMm: v })}
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5 border-t border-[var(--separator)] pt-2">
            <span className="text-[11px] font-medium text-muted-foreground">
              پخ گوشه‌ها (dx / dy به {unitLabel})
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["tl", "tr", "bl", "br"] as const).map((corner) => (
                <div key={corner} className="flex items-center gap-1 rounded-lg border border-[var(--separator)] p-1.5">
                  <span className="w-7 font-mono text-[10.5px] uppercase text-muted-foreground">
                    {corner}
                  </span>
                  <StudioNumberInput
                    aria-label={`${corner} dx`}
                    displayUnit={displayUnit}
                    min={0}
                    value={colSpec.chamfers[corner].dxMm}
                    onCommit={(v) =>
                      updateColSpec({
                        ...colSpec,
                        chamfers: {
                          ...colSpec.chamfers,
                          [corner]: {
                            dxMm: v,
                            dyMm:
                              v === 0
                                ? 0
                                : colSpec.chamfers[corner].dyMm === 0
                                  ? v
                                  : colSpec.chamfers[corner].dyMm,
                          },
                        },
                      })
                    }
                    className="h-6 font-mono text-[11px]"
                  />
                  <StudioNumberInput
                    aria-label={`${corner} dy`}
                    displayUnit={displayUnit}
                    min={0}
                    value={colSpec.chamfers[corner].dyMm}
                    onCommit={(v) =>
                      updateColSpec({
                        ...colSpec,
                        chamfers: {
                          ...colSpec.chamfers,
                          [corner]: {
                            dxMm:
                              v === 0
                                ? 0
                                : colSpec.chamfers[corner].dxMm === 0
                                  ? v
                                  : colSpec.chamfers[corner].dxMm,
                            dyMm: v,
                          },
                        },
                      })
                    }
                    className="h-6 font-mono text-[11px]"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {colSpec.kind === "RECT_FILLETED" && (
        <RectFilletedEditor
          colSpec={colSpec}
          solved={solved as RectFilletedSolveResult}
          displayUnit={displayUnit}
          unitLabel={unitLabel}
          onChange={(next) => updateColSpec(next)}
        />
      )}

      {colSpec.kind === "CUSTOM_POLYGON" && (
        <CustomPolygonEditor
          colSpec={colSpec}
          displayUnit={displayUnit}
          unitLabel={unitLabel}
          onChange={(next) => updateColSpec(next)}
          onUpdateVertices={onUpdateVertices}
        />
      )}

      {!isStaveChain && colSpec.kind === "COMPOSITE_STRIPS" && (
        <CompositeColumnEditor
          colSpec={colSpec}
          displayUnit={displayUnit}
          onChange={updateColSpec}
        />
      )}

      {(isStaveChain ||
        colSpec.kind !== "COMPOSITE_STRIPS" ||
        colSpec.mode === "PARAMETRIC_ASSEMBLY") && (
        <ColumnPlatesManager
          sp={sp}
          colSpec={colSpec}
          isStaveChain={isStaveChain}
          compiledRow={compiledRow}
          bulkheadCount={bulkheadCount}
          activeFaceId={activeFaceId}
          displayUnit={displayUnit}
          onUpdateSpec={onUpdateSpec}
          onUpdateColSpec={(nextCol) =>
            updateColSpec(nextCol as AnyColumnSpec)
          }
          onSelectPlate={(plateId) => onSelectFace(plateId)}
        />
      )}

      {/* Bookmatch / GrainSequence / Per-Face Management Table & Detail Overrides */}
      <div
        data-testid="column-faces-manager"
        className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <span className="text-xs font-semibold">
            مدیریت تک‌تک اضلاع ({facesList.length} وجه) و بوک‌مچ
          </span>
          {facesList.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                data-testid="col-faces-all-visible"
                onClick={() => {
                  const nextOv = { ...(sp.faceOverrides ?? {}) };
                  for (const key of Object.keys(nextOv)) {
                    if (nextOv[key]?.role === "HIDDEN_WALL") {
                      nextOv[key] = { ...nextOv[key], role: "VISIBLE_FACADE" };
                    }
                  }
                  if (colSpec.kind === "COMPOSITE_STRIPS" && !isStaveChain) {
                    onUpdateSpec({
                      ...sp,
                      faceOverrides: nextOv,
                      columnSpec: {
                        ...colSpec,
                        hiddenFaces: [],
                        strips: colSpec.strips.map((s) => ({
                          ...s,
                          faceRole: "VISIBLE_FACADE",
                        })),
                      },
                    });
                  } else if (colSpec.kind === "RECT_FILLETED" || isStaveChain) {
                    onUpdateSpec({
                      ...sp,
                      faceOverrides: nextOv,
                    });
                  } else {
                    onUpdateSpec({
                      ...sp,
                      faceOverrides: nextOv,
                      columnSpec: { ...colSpec, hiddenFaces: [] },
                    });
                  }
                }}
                className="rounded border border-emerald-500/40 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                همه نمایان
              </button>
              <button
                type="button"
                data-testid="col-faces-copy-all"
                onClick={() => {
                  onSelectFace(selectedFaceKey);
                  applyCopyFaceToAllFacesMacro(useStudioStore.getState());
                }}
                className="inline-flex items-center gap-0.5 rounded border border-violet-400/40 bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-200 hover:bg-violet-500/20"
              >
                <Wand2 className="size-2.5" />
                <span>کپی روی همه</span>
              </button>
              {sp.faceOverrides && Object.keys(sp.faceOverrides).length > 0 && (
                <button
                  type="button"
                  data-testid="col-faces-reset-all"
                  onClick={() => onUpdateSpec({ ...sp, faceOverrides: {} })}
                  className="rounded border border-[#454a54] bg-[#2a2d34] px-1.5 py-0.5 text-[10px] text-[#d1d5db] hover:bg-[#343841]"
                >
                  بازنشانی
                </button>
              )}
            </div>
          )}
        </div>

        {!isStaveChain &&
          colSpec.kind !== "COMPOSITE_STRIPS" &&
          colSpec.kind !== "RECT_FILLETED" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">گروه Bookmatch</label>
              <Input
                aria-label="bookmatchGroup ستون"
                dir="ltr"
                value={(colSpec as PolygonColumn).bookmatchGroup ?? ""}
                placeholder="مثلاً BM-COL-1"
                onChange={(e) =>
                  updateColSpec({
                    ...colSpec,
                    ...(e.target.value.trim()
                      ? { bookmatchGroup: e.target.value.trim() }
                      : { bookmatchGroup: undefined }),
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">شروع توالی رگه</label>
              <StudioNumberInput
                aria-label="grainSequence ستون"
                min={0}
                integer
                value={(colSpec as PolygonColumn).grainSequence}
                placeholder="0"
                onCommit={(n) => updateColSpec({ ...colSpec, grainSequence: n })}
                onClear={() => updateColSpec({ ...colSpec, grainSequence: undefined })}
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {facesList.length > 0 && (
          <>
            <div className="max-h-52 space-y-1 overflow-y-auto pt-1">
              {facesList.map((f) => {
                const isSelectedFace = selectedFaceKey === f.key;
                const isHiddenFace = f.role === "HIDDEN_WALL";
                return (
                  <div
                    key={f.key}
                    className={cn(
                      "flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px]",
                      isSelectedFace
                        ? "border-primary bg-primary/10"
                        : "border-[var(--separator)] bg-background/40",
                    )}
                  >
                    <button
                      type="button"
                      data-testid={`col-face-override-btn-${f.key}`}
                      onClick={() => onSelectFace(f.key)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-right"
                    >
                      <span
                        className={cn(
                          "font-semibold",
                          isSelectedFace ? "text-primary" : "text-foreground",
                        )}
                      >
                        {f.label}
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                        {fmtMm(f.widthMm, displayUnit)}
                        {unitLabel}
                      </span>
                      {f.bevelText && (
                        <span className="hidden truncate font-mono text-[9.5px] text-[#7dd3fc] sm:inline" dir="ltr">
                          ∠{f.bevelText}
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      {(() => {
                        const faceMiter = resolveRowOrFaceMiterVisuals(row, f.key, projectDefaults);
                        return (
                          <button
                            type="button"
                            data-testid={`col-face-miter-${f.key}`}
                            title={
                              faceMiter.enabled
                                ? `${faceMiter.labelFa} — کلیک برای حذف فارسی‌بر این ضلع`
                                : "۹۰° ساده — کلیک برای فعال‌سازی فارسی‌بر روی این ضلع"
                            }
                            onClick={() => {
                              onSelectFace(f.key);
                              writeFaceMiterOption(f.key, faceMiter.enabled ? "none" : "2");
                            }}
                            className={cn(
                              "inline-flex h-5 items-center gap-0.5 rounded border px-1.5 text-[9.5px] font-medium",
                              faceMiter.enabled
                                ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                                : "border-[#454a54] bg-[#2a2d34] text-[#9ca3af]",
                            )}
                          >
                            <span>{faceMiter.enabled ? "فارسی‌بر" : "۹۰° ساده"}</span>
                          </button>
                        );
                      })()}

                      <button
                        type="button"
                        data-testid={`col-face-eye-${f.key}`}
                        title={isHiddenFace ? "تبدیل به نمای قابل دید" : "تبدیل به دیوار مخفی"}
                        onClick={() => {
                          onSelectFace(f.key);
                          const prevAll = sp.faceOverrides ?? {};
                          const prevOv = prevAll[f.key] ?? {};
                          onUpdateSpec({
                            ...sp,
                            faceOverrides: {
                              ...prevAll,
                              [f.key]: {
                                ...prevOv,
                                faceId: prevOv.faceId ?? f.key,
                                role: isHiddenFace ? "VISIBLE_FACADE" : "HIDDEN_WALL",
                              },
                            },
                          });
                        }}
                        className={cn(
                          "inline-flex h-5 items-center gap-0.5 rounded border px-1.5 text-[9.5px] font-medium",
                          isHiddenFace
                            ? "border-[#454a54] bg-[#2a2d34] text-[#9ca3af]"
                            : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
                        )}
                      >
                        {isHiddenFace ? <EyeOff className="size-2.5" /> : <Eye className="size-2.5" />}
                        <span>{isHiddenFace ? "مخفی" : "نمایان"}</span>
                      </button>

                      <button
                        type="button"
                        data-testid={`col-face-edit-${f.key}`}
                        title="ویرایش قاب و طرح این ضلع"
                        onClick={() => onEditFace(f.key)}
                        className="inline-flex h-5 items-center gap-0.5 rounded border border-[#38bdf8]/45 bg-[#0284c7]/20 px-1.5 text-[9.5px] font-medium text-[#7dd3fc] hover:bg-[#0284c7]/35"
                      >
                        <Pencil className="size-2.5" />
                        <span>قاب</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div
              data-testid="per-face-override-panel"
              className="space-y-2 rounded-lg border border-[var(--separator)] bg-background/60 p-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold">
                  تنظیمات ضلع انتخاب‌شده <span className="font-mono text-primary">{selectedFaceKey}</span>
                </span>
                {sp.faceOverrides?.[selectedFaceKey] && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      const next = { ...(sp.faceOverrides ?? {}) };
                      delete next[selectedFaceKey];
                      onUpdateSpec({ ...sp, faceOverrides: next });
                    }}
                    className="h-6 gap-1 px-1.5 text-[10.5px]"
                  >
                    <RotateCcw className="size-3" />
                    <span>بازنشانی</span>
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">نقش وجه (Role)</label>
                  <select
                    aria-label="نقش وجه ستون"
                    value={faceOverride.role ?? "VISIBLE_FACADE"}
                    onChange={(e) =>
                      updateFaceOverride({ role: e.target.value as ColumnFaceRole })
                    }
                    className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
                  >
                    <option value="VISIBLE_FACADE">نمای قابل‌رؤیت (VISIBLE_FACADE)</option>
                    <option value="HIDDEN_WALL">دیوار مخفی (HIDDEN_WALL)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">فارسی‌بر اختصاصی این ضلع</label>
                  <select
                    aria-label="فارسی‌بر اختصاصی وجه"
                    data-testid="col-face-miter-select"
                    value={selectedFaceMiterValue}
                    onChange={(e) => writeFaceMiterOption(selectedFaceKey, e.target.value)}
                    className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
                  >
                    <option value="INHERITED">پیش‌فرض ستون (ارث‌بری)</option>
                    <option value="none">ندارد (۹۰° ساده)</option>
                    <option value="2">۲ لبه عمودی (چپ و راست)</option>
                    <option value="45_all">۴ لبه (دور تا دور)</option>
                    <option value="45_left">فقط لبه چپ</option>
                    <option value="45_right">فقط لبه راست</option>
                    <option value="45_top">فقط لبه بالا</option>
                    <option value="45_bottom">فقط لبه پایین</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">جهت رگه چوب</label>
                  <select
                    aria-label="جهت رگه وجه"
                    value={faceOverride.grainDirection ?? "NONE"}
                    onChange={(e) =>
                      updateFaceOverride({
                        grainDirection: e.target.value as SkinGrainDirection,
                      })
                    }
                    className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
                  >
                    <option value="NONE">آزاد (NONE)</option>
                    <option value="LENGTHWISE">طولی (LENGTHWISE)</option>
                    <option value="WIDTHWISE">عرضی (WIDTHWISE)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">پوشش / رنگ این ضلع</label>
                  <Input
                    aria-label="پوشش وجه"
                    value={faceOverride.finish ?? ""}
                    placeholder="پیش‌فرض سفارش"
                    onChange={(e) =>
                      updateFaceOverride({
                        finish: e.target.value.trim() || undefined,
                      })
                    }
                    className="h-7 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">جنس ورق این ضلع</label>
                  <Input
                    aria-label="جنس وجه"
                    value={faceOverride.materialType ?? ""}
                    placeholder="پیش‌فرض سفارش"
                    onChange={(e) =>
                      updateFaceOverride({
                        materialType: e.target.value.trim() || undefined,
                      })
                    }
                    className="h-7 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">گروه Bookmatch وجه</label>
                  <Input
                    dir="ltr"
                    value={faceOverride.bookmatchGroup ?? ""}
                    onChange={(e) =>
                      updateFaceOverride({
                        bookmatchGroup: e.target.value.trim() || undefined,
                      })
                    }
                    className="h-7 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10.5px] text-muted-foreground">توالی رگه وجه</label>
                  <StudioNumberInput
                    min={0}
                    integer
                    value={faceOverride.grainSequence}
                    onCommit={(n) => updateFaceOverride({ grainSequence: n })}
                    onClear={() => updateFaceOverride({ grainSequence: undefined })}
                    className="h-7 font-mono text-xs"
                  />
                </div>
              </div>

              {isStaveChain && (() => {
                const rawStaves = Array.isArray(rawCol.staves) ? (rawCol.staves as StaveSpec[]) : [];
                const selIdx = rawStaves.findIndex((s) => s.id === selectedFaceKey);
                const selStave = selIdx >= 0 ? rawStaves[selIdx] : undefined;
                if (!selStave) return null;
                const canEditJointToPrev = selIdx > 0 || Boolean(rawCol.closedLoop);
                if (!canEditJointToPrev) {
                  return (
                    <p className="border-t border-[var(--separator)] pt-2 text-[10.5px] text-muted-foreground">
                      لت اول نقطه شروع زنجیره است و اتصال قبلی ندارد.
                    </p>
                  );
                }
                const curJoint: StaveJointToPrev = selStave.jointToPrev ?? {
                  kind: "MITER",
                  angleDeg: 0,
                  deductFrom: "NEITHER",
                };
                const commitJoint = (next: StaveJointToPrev) =>
                  onUpdateStave(selStave.id, (st) => ({ ...st, jointToPrev: next }));
                return (
                  <div
                    data-testid="stave-joint-to-prev-editor"
                    className="space-y-2 border-t border-[var(--separator)] pt-2"
                  >
                    <div className="text-[11px] font-semibold">
                      اتصال به لت قبلی (<span dir="ltr" className="font-mono">jointToPrev</span>)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <label className="text-[10.5px] text-muted-foreground">نوع اتصال</label>
                        <select
                          aria-label="نوع اتصال به لت قبلی"
                          data-testid="stave-joint-kind-select"
                          value={curJoint.kind}
                          onChange={(e) => {
                            const nextKind = e.target.value as StaveJointKind;
                            commitJoint({
                              ...curJoint,
                              kind: nextKind,
                              deductFrom: nextKind === "BUTT" ? curJoint.deductFrom : "NEITHER",
                            });
                          }}
                          className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
                        >
                          <option value="MITER">فارسی‌بر (MITER)</option>
                          <option value="BUTT">لب‌به‌لب (BUTT)</option>
                          <option value="NONE">جدا / بدون اتصال (NONE)</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10.5px] text-muted-foreground">کسر ضخامت</label>
                        <select
                          aria-label="کسر ضخامت اتصال"
                          data-testid="stave-joint-deduct-select"
                          disabled={curJoint.kind !== "BUTT"}
                          value={curJoint.deductFrom}
                          onChange={(e) =>
                            commitJoint({
                              ...curJoint,
                              deductFrom: e.target.value as StaveJointToPrev["deductFrom"],
                            })
                          }
                          className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px] disabled:opacity-50"
                        >
                          <option value="NEITHER">بدون کسر ضخامت</option>
                          <option value="CURR">کسر ضخامت از این لت</option>
                          <option value="PREV">کسر ضخامت از لت قبلی</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-end gap-2">
                      <div className="w-28 space-y-1">
                        <label className="text-[10.5px] text-muted-foreground">زاویه چرخش (°)</label>
                        <StudioNumberInput
                          aria-label="زاویه اتصال به لت قبلی"
                          data-testid="stave-joint-angle-input"
                          allowNegative
                          min={-179}
                          max={179}
                          clampOnBlur
                          value={curJoint.angleDeg}
                          onCommit={(v) => commitJoint({ ...curJoint, angleDeg: v })}
                          className="h-7 font-mono text-xs"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1 pb-0.5">
                        {([-90, 0, 45, 90] as const).map((deg) => (
                          <button
                            key={deg}
                            type="button"
                            data-testid={`stave-joint-angle-preset-${deg}`}
                            onClick={() => commitJoint({ ...curJoint, angleDeg: deg })}
                            className={cn(
                              "h-6 rounded border px-1.5 font-mono text-[10px] transition-colors",
                              Math.abs(curJoint.angleDeg - deg) < 0.01
                                ? CAD_THEME.pillActive
                                : CAD_THEME.pillIdle,
                            )}
                          >
                            {deg > 0 ? `+${deg}°` : `${deg}°`}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

interface RectFilletedEditorProps {
  colSpec: RectFilletedSpec;
  solved: RectFilletedSolveResult;
  displayUnit: StudioDisplayUnit;
  unitLabel: string;
  onChange: (next: RectFilletedSpec) => void;
}

const CORNER_LABELS_FA: Record<"tl" | "tr" | "bl" | "br", string> = {
  tl: "جلو-چپ (TL)",
  tr: "جلو-راست (TR)",
  bl: "پشت-چپ (BL)",
  br: "پشت-راست (BR)",
};

function RectFilletedEditor({
  colSpec,
  solved,
  displayUnit,
  unitLabel,
  onChange,
}: RectFilletedEditorProps) {
  const hasSemicircle =
    solved.semicircles.front ||
    solved.semicircles.back ||
    solved.semicircles.left ||
    solved.semicircles.right;

  const frontMasterRadiusMm =
    colSpec.corners.tl.kind === "FILLET" &&
    colSpec.corners.tr.kind === "FILLET" &&
    colSpec.corners.tl.radiusMm === colSpec.corners.tr.radiusMm
      ? colSpec.corners.tl.radiusMm
      : colSpec.corners.tl.kind === "FILLET"
        ? colSpec.corners.tl.radiusMm
        : 0;

  const maxFrontRadiusMm = Math.max(10, Math.floor(colSpec.widthMm / 2));

  const updateCorner = (
    cornerKey: "tl" | "tr" | "bl" | "br",
    patch: Partial<CornerSpec>,
  ) => {
    const prev = colSpec.corners[cornerKey];
    const nextKind: CornerKind = patch.kind ?? prev.kind;
    let nextCorner: CornerSpec;
    if (nextKind === "SHARP") {
      nextCorner = { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 };
    } else if (nextKind === "FILLET") {
      nextCorner = {
        kind: "FILLET",
        radiusMm: Math.max(1, patch.radiusMm ?? (prev.radiusMm > 0 ? prev.radiusMm : 100)),
        dxMm: 0,
        dyMm: 0,
      };
    } else {
      nextCorner = {
        kind: "CHAMFER",
        radiusMm: 0,
        dxMm: Math.max(1, patch.dxMm ?? (prev.dxMm > 0 ? prev.dxMm : 30)),
        dyMm: Math.max(1, patch.dyMm ?? (prev.dyMm > 0 ? prev.dyMm : 30)),
      };
    }
    onChange({
      ...colSpec,
      corners: {
        ...colSpec.corners,
        [cornerKey]: nextCorner,
      },
    });
  };

  const blockedIssues = solved.issues.filter((i) => i.severity === "BLOCKED");
  const allAlternatives = Array.from(
    new Set([
      ...solved.validAlternatives,
      ...blockedIssues.flatMap((i) => i.suggestedFix?.alternatives ?? []),
    ]),
  );

  return (
    <div
      data-testid="rect-filleted-editor"
      className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3"
    >
      {/* Header + Exact Semicircle 180° Badge */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">مشخصات مستطیل فیلت‌دار (RECT_FILLETED)</span>
        <div className="flex flex-wrap items-center gap-1">
          {hasSemicircle && (
            <Badge
              data-testid="rect-filleted-semicircle-badge"
              className="border border-cyan-500/50 bg-cyan-500/20 text-[10px] text-cyan-200"
            >
              نیم‌دایره دقیق ۱۸۰°
            </Badge>
          )}
          {solved.resolvedMethod && (
            <Badge variant="outline" className="font-mono text-[10px]">
              {solved.resolvedMethod}
            </Badge>
          )}
        </div>
      </div>

      {/* DFM Blocked Banner with Geometric Preview Note + 1-Click Alternatives */}
      {blockedIssues.length > 0 && (
        <div
          data-testid="rect-filleted-dfm-blocked"
          className="space-y-2 rounded-lg border border-rose-500/50 bg-rose-950/35 p-2.5 text-[11px] text-rose-100"
        >
          <div className="flex items-center gap-1.5 font-semibold text-rose-300">
            <AlertTriangle className="size-3.5 shrink-0" />
            <span>هشدار ساخت (پیش‌نمایش هندسی فعال است)</span>
          </div>
          {blockedIssues.map((iss, idx) => {
            const fa = formatDfmIssueFa(iss);
            return (
              <div key={`${iss.code}-${idx}`} className="space-y-0.5 text-[10.5px]">
                <div className="font-semibold text-white">{fa.titleFa}</div>
                <div className="text-rose-200/90">{fa.detailFa}</div>
              </div>
            );
          })}
          {allAlternatives.length > 0 && (
            <div className="space-y-1 border-t border-rose-500/30 pt-1.5">
              <div className="text-[10px] font-medium text-emerald-300">
                تغییر ۱-کلیکی به روش ساخت مجاز مطابق استاندارد کارگاه:
              </div>
              <div className="flex flex-wrap gap-1">
                {allAlternatives.map((alt) => (
                  <button
                    key={alt}
                    type="button"
                    data-testid={`rect-filleted-alt-btn-${alt}`}
                    onClick={() =>
                      onChange({
                        ...colSpec,
                        constructionMethod: alt as CurveConstructionMethod,
                      })
                    }
                    className="rounded border border-emerald-500/50 bg-emerald-500/20 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/35"
                  >
                    {CONSTRUCTION_METHOD_LABELS_FA[alt] ?? alt}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Core Rectangle Dimensions */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">عرض ({unitLabel})</label>
          <StudioNumberInput
            aria-label="عرض ستون فیلت‌دار"
            data-testid="rect-filleted-width"
            displayUnit={displayUnit}
            minExclusive={0}
            value={colSpec.widthMm}
            onCommit={(v) => onChange({ ...colSpec, widthMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">عمق ({unitLabel})</label>
          <StudioNumberInput
            aria-label="عمق ستون فیلت‌دار"
            data-testid="rect-filleted-depth"
            displayUnit={displayUnit}
            minExclusive={0}
            value={colSpec.depthMm}
            onCommit={(v) => onChange({ ...colSpec, depthMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">ارتفاع ({unitLabel})</label>
          <StudioNumberInput
            aria-label="ارتفاع ستون فیلت‌دار"
            displayUnit={displayUnit}
            minExclusive={0}
            value={colSpec.heightMm}
            onCommit={(v) => onChange({ ...colSpec, heightMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">ضخامت ورق (mm)</label>
          <StudioNumberInput
            aria-label="ضخامت ستون فیلت‌دار"
            minExclusive={0}
            value={colSpec.thicknessMm}
            onCommit={(v) => onChange({ ...colSpec, thicknessMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
      </div>

      {/* Open Back Toggle */}
      <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--separator)] bg-background/40 px-2.5 py-1.5 text-[11px]">
        <span>پشت ستون باز (متصل به دیوار — Open Back)</span>
        <input
          type="checkbox"
          data-testid="rect-filleted-open-back"
          checked={colSpec.openBack}
          onChange={(e) => {
            const nextOpenBack = e.target.checked;
            onChange({
              ...colSpec,
              openBack: nextOpenBack,
              ...(nextOpenBack
                ? {
                    corners: {
                      ...colSpec.corners,
                      bl: { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 },
                      br: { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 },
                    },
                  }
                : {}),
            });
          }}
        />
      </label>

      {/* Master Front-Radius Slider */}
      <div className="space-y-1 rounded-lg border border-[var(--separator)] bg-background/40 p-2">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium">اسلایدر شعاع جلو (TL & TR هم‌زمان)</span>
          <span className="font-mono text-[#7dd3fc]">R = {Math.round(frontMasterRadiusMm)} mm</span>
        </div>
        <input
          type="range"
          data-testid="rect-filleted-master-front-slider"
          aria-label="شعاع هر دو گوشه جلو"
          min={0}
          max={maxFrontRadiusMm}
          step={5}
          value={Math.min(maxFrontRadiusMm, Math.round(frontMasterRadiusMm))}
          onChange={(e) => {
            const r = Number(e.target.value);
            const cornerVal: CornerSpec =
              r <= 0
                ? { kind: "SHARP", radiusMm: 0, dxMm: 0, dyMm: 0 }
                : { kind: "FILLET", radiusMm: r, dxMm: 0, dyMm: 0 };
            onChange({
              ...colSpec,
              corners: {
                ...colSpec.corners,
                tl: cornerVal,
                tr: cornerVal,
              },
            });
          }}
          className="h-1.5 w-full cursor-pointer accent-[#38bdf8]"
        />
      </div>

      {/* 4 Independent Corners (SHARP | CHAMFER | FILLET) */}
      <div className="space-y-1.5 border-t border-[var(--separator)] pt-2">
        <span className="text-[11px] font-semibold text-muted-foreground">
          تنظیم مستقل ۴ گوشه (تیز / پخ / فیلت)
        </span>
        <div className="space-y-1.5">
          {(["tl", "tr", "bl", "br"] as const).map((cKey) => {
            const corner = colSpec.corners[cKey];
            const lockedByOpenBack = colSpec.openBack && (cKey === "bl" || cKey === "br");
            return (
              <div
                key={cKey}
                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--separator)] bg-background/40 p-1.5 text-[10.5px]"
              >
                <span className="w-24 font-medium text-[#e5e7eb]">{CORNER_LABELS_FA[cKey]}</span>
                <select
                  aria-label={`نوع گوشه ${cKey}`}
                  data-testid={`rect-filleted-corner-${cKey}-kind`}
                  disabled={lockedByOpenBack}
                  value={corner.kind}
                  onChange={(e) =>
                    updateCorner(cKey, { kind: e.target.value as CornerKind })
                  }
                  className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10.5px] disabled:opacity-45"
                >
                  <option value="SHARP">تیز (SHARP)</option>
                  <option value="FILLET">گرد (FILLET)</option>
                  <option value="CHAMFER">پخ (CHAMFER)</option>
                </select>

                {corner.kind === "FILLET" && (
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-muted-foreground">R:</span>
                    <StudioNumberInput
                      aria-label={`شعاع گوشه ${cKey}`}
                      data-testid={`rect-filleted-corner-${cKey}-radius`}
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={corner.radiusMm}
                      onCommit={(v) => updateCorner(cKey, { kind: "FILLET", radiusMm: v })}
                      className="h-6 w-16 font-mono text-[11px]"
                    />
                  </div>
                )}

                {corner.kind === "CHAMFER" && (
                  <div className="flex items-center gap-1">
                    <StudioNumberInput
                      aria-label={`پخ افقی ${cKey}`}
                      data-testid={`rect-filleted-corner-${cKey}-dx`}
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={corner.dxMm}
                      onCommit={(v) => updateCorner(cKey, { kind: "CHAMFER", dxMm: v })}
                      className="h-6 w-14 font-mono text-[11px]"
                      title="dx"
                    />
                    <StudioNumberInput
                      aria-label={`پخ عمودی ${cKey}`}
                      data-testid={`rect-filleted-corner-${cKey}-dy`}
                      displayUnit={displayUnit}
                      minExclusive={0}
                      value={corner.dyMm}
                      onCommit={(v) => updateCorner(cKey, { kind: "CHAMFER", dyMm: v })}
                      className="h-6 w-14 font-mono text-[11px]"
                      title="dy"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Shell Mode & Construction Method */}
      <div className="space-y-2 border-t border-[var(--separator)] pt-2">
        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">حالت پوسته (Shell Mode)</label>
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                ["SEPARATE_PIECES", "قطعات مجزا (SEPARATE)"],
                ["CONTINUOUS_SHELL", "پوسته پیوسته (CONTINUOUS)"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                data-testid={`rect-filleted-shell-${mode}`}
                onClick={() => onChange({ ...colSpec, shellMode: mode })}
                className={cn(
                  "rounded border px-2 py-1 text-[10.5px] font-medium transition",
                  colSpec.shellMode === mode ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-medium text-muted-foreground">
            روش ساخت قوس (Construction Method)
          </label>
          <div className="grid grid-cols-2 gap-1">
            {RECT_FILLETED_METHODS.map((m) => (
              <button
                key={m.method}
                type="button"
                data-testid={`rect-filleted-method-${m.method}`}
                onClick={() => onChange({ ...colSpec, constructionMethod: m.method })}
                className={cn(
                  "rounded border px-2 py-1 text-[10.5px] font-medium transition",
                  colSpec.constructionMethod === m.method ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                )}
              >
                {m.labelFa}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Live Solved Geometry Summary */}
      <div
        data-testid="rect-filleted-geometry-summary"
        className="grid grid-cols-3 gap-1 rounded border border-[#3d414a] bg-[#1c1e22] p-2 text-center font-mono text-[10px]"
        dir="ltr"
      >
        <div>
          <div className="text-[#9ca3af]">Flat Staves</div>
          <div className="font-semibold text-[#f3f4f6]">{solved.flatStaves.length}</div>
        </div>
        <div>
          <div className="text-[#9ca3af]">Curved Arcs</div>
          <div className="font-semibold text-[#7dd3fc]">{solved.curvedArcs.length}</div>
        </div>
        <div>
          <div className="text-[#9ca3af]">Bulkheads</div>
          <div className="font-semibold text-emerald-300">{solved.bulkheads.length}</div>
        </div>
      </div>
    </div>
  );
}

interface CustomPolygonEditorProps {
  colSpec: Extract<PolygonColumn, { kind: "CUSTOM_POLYGON" }>;
  displayUnit: StudioDisplayUnit;
  unitLabel: string;
  onChange: (next: Extract<PolygonColumn, { kind: "CUSTOM_POLYGON" }>) => void;
  onUpdateVertices: (vertices: Array<{ xMm: number; yMm: number }>) => void;
}

function CustomPolygonEditor({
  colSpec,
  displayUnit,
  unitLabel,
  onChange,
  onUpdateVertices,
}: CustomPolygonEditorProps) {
  const [entryMode, setEntryMode] = React.useState<"EDGES" | "VERTICES">("EDGES");
  const edgeChain = React.useMemo(() => extractEdgeAngleChain(colSpec.vertices), [colSpec.vertices]);

  const handleApplyQuickSides = (sideCount: number) => {
    const verts = buildRegularPolygonVertices(sideCount, 320);
    onUpdateVertices(verts);
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">ارتفاع ({unitLabel})</label>
          <StudioNumberInput
            displayUnit={displayUnit}
            minExclusive={0}
            value={colSpec.heightMm}
            onCommit={(v) => onChange({ ...colSpec, heightMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
        <div className="space-y-1">
          <label className="text-[11px] text-muted-foreground">ضخامت ورق (mm)</label>
          <StudioNumberInput
            minExclusive={0}
            value={colSpec.thicknessMm}
            onCommit={(v) => onChange({ ...colSpec, thicknessMm: v })}
            className="h-7 font-mono text-xs"
          />
        </div>
      </div>

      {/* Quick N-gon Builder */}
      <div className="space-y-1 rounded-lg border border-[#3d414a] bg-[#1c1e22] p-2">
        <div className="flex items-center justify-between text-[10.5px]">
          <span className="font-medium text-[#e5e7eb]">تعداد ضلع پایه:</span>
          <span className="font-mono text-[#7dd3fc]">{edgeChain.length} ضلعی</span>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {[4, 5, 6, 7, 8, 10].map((n) => (
            <button
              key={n}
              type="button"
              data-testid={`custom-poly-quick-sides-${n}`}
              onClick={() => handleApplyQuickSides(n)}
              className={cn(
                "rounded border px-2 py-0.5 font-mono text-[10.5px] transition",
                edgeChain.length === n
                  ? "border-[#38bdf8] bg-[#0284c7] text-white"
                  : "border-[#454a54] bg-[#2a2d34] text-[#d1d5db] hover:bg-[#343841]",
              )}
            >
              {n} ضلع
            </button>
          ))}
        </div>
      </div>

      {/* Mode Tabs: Workshop Edge Width + Angle vs X/Y Coordinates */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="grid flex-1 grid-cols-2 gap-1 rounded bg-[#1c1e22] p-0.5">
          <button
            type="button"
            data-testid="custom-poly-mode-edges"
            onClick={() => setEntryMode("EDGES")}
            className={cn(
              "rounded px-2 py-1 text-[10.5px] font-medium",
              entryMode === "EDGES" ? "bg-[#343841] text-white" : "text-[#9ca3af]",
            )}
          >
            عرض ضلع و زاویه
          </button>
          <button
            type="button"
            data-testid="custom-poly-mode-vertices"
            onClick={() => setEntryMode("VERTICES")}
            className={cn(
              "rounded px-2 py-1 text-[10.5px] font-medium",
              entryMode === "VERTICES" ? "bg-[#343841] text-white" : "text-[#9ca3af]",
            )}
          >
            مختصات رئوس (X/Y)
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="custom-poly-add-edge"
          onClick={() => onUpdateVertices(addOutwardPolygonEdge(colSpec.vertices))}
          className="h-6 gap-1 px-2 text-[10.5px]"
        >
          <Plus className="size-3" />
          <span>ضلع جدید</span>
        </Button>
      </div>

      {entryMode === "EDGES" ? (
        <div className="max-h-56 space-y-1 overflow-y-auto">
          {edgeChain.map((edge, idx) => {
            const isClosing = idx === edgeChain.length - 1;
            return (
              <div
                key={`edge-${idx}`}
                data-testid={`custom-poly-edge-row-${idx}`}
                className="grid grid-cols-[36px_1fr_1fr_24px] items-center gap-1 rounded border border-[var(--separator)] bg-background/40 px-1.5 py-1"
              >
                <span className="font-mono text-[10.5px] font-semibold text-[#7dd3fc]">
                  F{idx + 1}
                </span>
                {isClosing ? (
                  <span
                    className="col-span-2 truncate text-[10px] text-muted-foreground"
                    title="ضلع بسته شونده خودکار برای بستن چندضلعی"
                  >
                    بستن خودکار: {fmtMm(edge.lengthMm, displayUnit)} {unitLabel}
                  </span>
                ) : (
                  <>
                    <StudioNumberInput
                      aria-label={`عرض ضلع ${idx + 1}`}
                      displayUnit={displayUnit}
                      min={15}
                      clampOnBlur
                      value={edge.lengthMm}
                      onCommit={(v) => {
                        const nextChain = edgeChain.map((item, i) =>
                          i === idx ? { ...item, lengthMm: v } : item,
                        );
                        onUpdateVertices(rebuildVerticesFromEdgeAngles(nextChain));
                      }}
                      className="h-6 font-mono text-[11px]"
                      title={`عرض ضلع (${unitLabel})`}
                    />
                    <StudioNumberInput
                      aria-label={`زاویه کنج ${idx + 1}`}
                      min={-174}
                      max={174}
                      allowNegative
                      clampOnBlur
                      value={edge.turnDeg}
                      onCommit={(a) => {
                        const nextChain = edgeChain.map((item, i) =>
                          i === idx ? { ...item, turnDeg: a } : item,
                        );
                        onUpdateVertices(rebuildVerticesFromEdgeAngles(nextChain));
                      }}
                      className="h-6 font-mono text-[11px]"
                      title="زاویه چرخش به ضلع بعد (درجه)"
                    />
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={edgeChain.length <= 3}
                  aria-label={`حذف ضلع ${idx + 1}`}
                  onClick={() =>
                    onUpdateVertices(colSpec.vertices.filter((_, i) => i !== idx))
                  }
                  className="size-6 text-muted-foreground hover:text-destructive disabled:opacity-35"
                >
                  <Trash2 className="size-3" />
                </Button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="max-h-44 space-y-1 overflow-y-auto">
          {colSpec.vertices.map((pt, idx) => (
            <div key={idx} className="flex items-center gap-1.5">
              <span className="w-6 font-mono text-[10px] text-muted-foreground">P{idx + 1}</span>
              <StudioNumberInput
                aria-label={`رأس ${idx + 1} X`}
                displayUnit={displayUnit}
                allowNegative
                value={pt.xMm}
                onCommit={(v) => {
                  const next = colSpec.vertices.map((p, i) =>
                    i === idx ? { ...p, xMm: v } : p,
                  );
                  onUpdateVertices(next);
                }}
                className="h-6 font-mono text-[11px]"
              />
              <StudioNumberInput
                aria-label={`رأس ${idx + 1} Y`}
                displayUnit={displayUnit}
                allowNegative
                value={pt.yMm}
                onCommit={(v) => {
                  const next = colSpec.vertices.map((p, i) =>
                    i === idx ? { ...p, yMm: v } : p,
                  );
                  onUpdateVertices(next);
                }}
                className="h-6 font-mono text-[11px]"
              />
              {colSpec.vertices.length > 3 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() =>
                    onUpdateVertices(colSpec.vertices.filter((_, i) => i !== idx))
                  }
                  className="size-6 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface CompositeColumnEditorProps {
  colSpec: CompositeColumn;
  displayUnit: StudioDisplayUnit;
  onChange: (next: CompositeColumn) => void;
}

function CompositeColumnEditor({
  colSpec,
  displayUnit,
  onChange,
}: CompositeColumnEditorProps) {
  const unitLabel = displayUnit === "cm" ? "cm" : "mm";

  const switchCompositeMode = (nextMode: CompositeColumn["mode"]) => {
    if (colSpec.mode === nextMode) return;
    if (nextMode === "CUSTOMER_CUTLIST") {
      onChange({
        kind: "COMPOSITE_STRIPS",
        mode: "CUSTOMER_CUTLIST",
        strips: colSpec.strips,
        ...(colSpec.bookmatchGroup ? { bookmatchGroup: colSpec.bookmatchGroup } : {}),
        ...(colSpec.grainSequence !== undefined ? { grainSequence: colSpec.grainSequence } : {}),
        ...(colSpec.faceRoles ? { faceRoles: colSpec.faceRoles } : {}),
      });
    } else {
      const s0 = colSpec.strips[0]?.id ?? "strip-1";
      const s1 = colSpec.strips[1]?.id ?? s0;
      const occ1 = s1 === s0 ? 1 : 0;
      onChange({
        kind: "COMPOSITE_STRIPS",
        mode: "PARAMETRIC_ASSEMBLY",
        strips: colSpec.strips,
        joints: [
          {
            from: { stripId: s0, occurrence: 0, edge: "L2" },
            to: { stripId: s1, occurrence: occ1, edge: "L1" },
            kind: "MITER",
            angleDeg: 90,
            deductFrom: "NEITHER",
          },
        ],
        closedLoop: false,
        generateBulkheads: false,
      });
    }
  };

  const handleAddStrip = () => {
    const existingIds = new Set(colSpec.strips.map((s) => s.id));
    let nextNum = colSpec.strips.length + 1;
    while (existingIds.has(`strip-${nextNum}`)) {
      nextNum += 1;
    }
    onChange({
      ...colSpec,
      strips: [
        ...colSpec.strips,
        {
          id: `strip-${nextNum}`,
          widthMm: 200,
          heightMm: 2400,
          quantity: 1,
          thicknessMm: 16,
          faceRole: "VISIBLE_FACADE",
        },
      ],
    });
  };

  const handleDeleteStrip = (stripIndex: number) => {
    if (colSpec.strips.length <= 1) return;
    const removed = colSpec.strips[stripIndex];
    if (!removed) return;
    const nextStrips = colSpec.strips.filter((_, i) => i !== stripIndex);

    const nextFaceRoles = colSpec.faceRoles
      ? Object.fromEntries(
          Object.entries(colSpec.faceRoles).filter(([k]) => k !== removed.id),
        )
      : undefined;
    const nextHiddenFaces = colSpec.hiddenFaces
      ? colSpec.hiddenFaces.filter((id) => id !== removed.id)
      : undefined;

    const cleanCommon = {
      ...(colSpec.bookmatchGroup ? { bookmatchGroup: colSpec.bookmatchGroup } : {}),
      ...(colSpec.grainSequence !== undefined ? { grainSequence: colSpec.grainSequence } : {}),
      ...(nextFaceRoles && Object.keys(nextFaceRoles).length > 0 ? { faceRoles: nextFaceRoles } : {}),
      ...(nextHiddenFaces && nextHiddenFaces.length > 0 ? { hiddenFaces: nextHiddenFaces } : {}),
    };

    if (colSpec.mode === "CUSTOMER_CUTLIST") {
      onChange({
        kind: "COMPOSITE_STRIPS",
        mode: "CUSTOMER_CUTLIST",
        strips: nextStrips,
        ...cleanCommon,
      });
      return;
    }

    const remainingJoints = colSpec.joints.filter(
      (j) => j.from.stripId !== removed.id && j.to.stripId !== removed.id,
    );
    if (remainingJoints.length > 0) {
      onChange({
        ...colSpec,
        ...cleanCommon,
        strips: nextStrips,
        joints: remainingJoints,
      });
      return;
    }

    const totalOccurrences = nextStrips.reduce((sum, s) => sum + s.quantity, 0);
    if (totalOccurrences >= 2) {
      const s0 = nextStrips[0]!;
      const s1 = nextStrips[1] ?? s0;
      const occ1 = s1.id === s0.id ? 1 : 0;
      onChange({
        ...colSpec,
        ...cleanCommon,
        strips: nextStrips,
        joints: [
          {
            from: { stripId: s0.id, occurrence: 0, edge: "L2" },
            to: { stripId: s1.id, occurrence: occ1, edge: "L1" },
            kind: "MITER",
            angleDeg: 90,
            deductFrom: "NEITHER",
          },
        ],
      });
      return;
    }

    onChange({
      kind: "COMPOSITE_STRIPS",
      mode: "CUSTOMER_CUTLIST",
      strips: nextStrips,
      ...cleanCommon,
    });
  };

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--separator)] bg-card/70 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold">نوع ستون ترکیبی</span>
        {colSpec.mode === "CUSTOMER_CUTLIST" && (
          <Badge variant="secondary" className="text-[10px]">
            DETACHED_PARTS · لیست برش مشتری
          </Badge>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          data-testid="composite-mode-CUSTOMER_CUTLIST"
          onClick={() => switchCompositeMode("CUSTOMER_CUTLIST")}
          className={cn(
            "rounded-lg border px-2 py-1 text-[11px] font-medium",
            colSpec.mode === "CUSTOMER_CUTLIST"
              ? "border-primary bg-primary/10 text-primary"
              : "border-[var(--separator-strong)] text-muted-foreground",
          )}
        >
          لیست برش مشتری (CUSTOMER_CUTLIST)
        </button>
        <button
          type="button"
          data-testid="composite-mode-PARAMETRIC_ASSEMBLY"
          onClick={() => switchCompositeMode("PARAMETRIC_ASSEMBLY")}
          className={cn(
            "rounded-lg border px-2 py-1 text-[11px] font-medium",
            colSpec.mode === "PARAMETRIC_ASSEMBLY"
              ? "border-primary bg-primary/10 text-primary"
              : "border-[var(--separator-strong)] text-muted-foreground",
          )}
        >
          مونتاژ پارامتریک (PARAMETRIC_ASSEMBLY)
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold">لت‌ها / نوارها ({colSpec.strips.length})</span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="add-composite-strip-btn"
            onClick={handleAddStrip}
            className="h-6 gap-1 px-2 text-[10.5px]"
          >
            <Plus className="size-3" />
            <span>لت جدید</span>
          </Button>
        </div>

        {colSpec.strips.map((st, idx) => (
          <div
            key={st.id}
            data-testid={`composite-strip-row-${st.id}`}
            className="grid grid-cols-[minmax(54px,1.2fr)_minmax(46px,1fr)_minmax(50px,1fr)_38px_54px_24px] items-center gap-1 rounded-lg border border-[var(--separator)] p-1.5"
          >
            <span className="truncate font-mono text-[10.5px]" title={st.id}>
              {st.id}
            </span>
            <StudioNumberInput
              aria-label={`عرض لت ${st.id}`}
              displayUnit={displayUnit}
              minExclusive={0}
              value={st.widthMm}
              onCommit={(v) =>
                onChange({
                  ...colSpec,
                  strips: colSpec.strips.map((item, i) =>
                    i === idx ? { ...item, widthMm: v } : item,
                  ),
                })
              }
              className="h-6 font-mono text-[11px]"
              title={`عرض (${unitLabel})`}
            />
            <StudioNumberInput
              aria-label={`طول لت ${st.id}`}
              displayUnit={displayUnit}
              minExclusive={0}
              value={st.heightMm}
              onCommit={(v) =>
                onChange({
                  ...colSpec,
                  strips: colSpec.strips.map((item, i) =>
                    i === idx ? { ...item, heightMm: v } : item,
                  ),
                })
              }
              className="h-6 font-mono text-[11px]"
              title={`طول (${unitLabel})`}
            />
            <StudioNumberInput
              aria-label={`تعداد لت ${st.id}`}
              min={1}
              integer
              clampOnBlur
              value={st.quantity}
              onCommit={(n) =>
                onChange({
                  ...colSpec,
                  strips: colSpec.strips.map((item, i) =>
                    i === idx ? { ...item, quantity: n } : item,
                  ),
                })
              }
              className="h-6 font-mono text-[11px]"
              title="تعداد"
            />
            <select
              aria-label={`نقش لت ${st.id}`}
              value={st.faceRole ?? "VISIBLE_FACADE"}
              onChange={(e) =>
                onChange({
                  ...colSpec,
                  strips: colSpec.strips.map((item, i) =>
                    i === idx
                      ? { ...item, faceRole: e.target.value as ColumnFaceRole }
                      : item,
                  ),
                })
              }
              className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10px]"
            >
              <option value="VISIBLE_FACADE">نما</option>
              <option value="HIDDEN_WALL">مخفی</option>
            </select>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              data-testid={`delete-strip-${st.id}`}
              aria-label={`حذف لت ${st.id}`}
              disabled={colSpec.strips.length <= 1}
              onClick={() => handleDeleteStrip(idx)}
              title={colSpec.strips.length <= 1 ? "حداقل یک لت باید باقی بماند" : `حذف ${st.id}`}
              className="size-6 text-[#9ca3af] hover:bg-rose-500/15 hover:text-rose-400 disabled:pointer-events-none disabled:opacity-35"
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        ))}
      </div>

      {colSpec.mode === "PARAMETRIC_ASSEMBLY" && (
        <div className="space-y-1.5 border-t border-[var(--separator)] pt-2">
          <span className="text-[11px] font-semibold">
            اتصالات پارامتریک ({colSpec.joints.length})
          </span>
          {colSpec.joints.map((j, idx) => (
            <div
              key={idx}
              className="flex flex-wrap items-center gap-1.5 rounded-lg border border-[var(--separator)] p-1.5 text-[10.5px]"
            >
              <span className="font-mono">
                {j.from.stripId}#{j.from.occurrence}.{j.from.edge} → {j.to.stripId}#{j.to.occurrence}.{j.to.edge}
              </span>
              <select
                value={j.kind}
                onChange={(e) =>
                  onChange({
                    ...colSpec,
                    joints: colSpec.joints.map((jt, i) =>
                      i === idx ? { ...jt, kind: e.target.value as "BUTT" | "MITER" } : jt,
                    ),
                  })
                }
                className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10.5px]"
              >
                <option value="MITER">فارسی (MITER)</option>
                <option value="BUTT">لب‌به‌لب (BUTT)</option>
              </select>
              <select
                value={j.deductFrom}
                onChange={(e) =>
                  onChange({
                    ...colSpec,
                    joints: colSpec.joints.map((jt, i) =>
                      i === idx
                        ? { ...jt, deductFrom: e.target.value as "FROM" | "TO" | "NEITHER" }
                        : jt,
                    ),
                  })
                }
                className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10.5px]"
              >
                <option value="NEITHER">بدون کسر</option>
                <option value="FROM">کسر از مبدأ</option>
                <option value="TO">کسر از مقصد</option>
              </select>
              <select
                value={j.from.edge}
                onChange={(e) =>
                  onChange({
                    ...colSpec,
                    joints: colSpec.joints.map((jt, i) =>
                      i === idx
                        ? { ...jt, from: { ...jt.from, edge: e.target.value as EdgeCode } }
                        : jt,
                    ),
                  })
                }
                className="h-6 rounded border border-[var(--separator-strong)] bg-background px-1 text-[10.5px]"
              >
                <option value="L1">L1</option>
                <option value="L2">L2</option>
                <option value="W1">W1</option>
                <option value="W2">W2</option>
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// Curve / Arch Editor (6 Forms × 4 Skins + 3 Input Modes via wood-engine)
// ============================================================================

interface CurveArchSpecEditorProps {
  compact?: boolean;
  row: { studioRowId: string; spec: Record<string, unknown> };
  displayUnit: StudioDisplayUnit;
  standards?: WorkshopStandards;
  onUpdateSpec: (nextSpec: StudioCurveArchRowSpec) => void;
  onUpdateCurveGeometry: (arcPatch: Record<string, unknown>, arcIndex?: number) => void;
  onOpenPresets: () => void;
}

function CurveArchSpecEditor({
  compact,
  row,
  displayUnit,
  standards,
  onUpdateSpec,
  onUpdateCurveGeometry,
  onOpenPresets,
}: CurveArchSpecEditorProps) {
  const sp = row.spec as StudioCurveArchRowSpec;
  const curveSpec = (sp.curveArchSpec ?? {
    kind: "SINGLE_EDGE",
    heightMm: 2400,
    seams: { minStaggerMm: 300, support: "VERTICAL_STUD_CENTER" },
    arc: {
      geometryMode: "RADIUS_ANGLE",
      finishedRadiusMm: 450,
      curveStartMm: 0,
      curveEndMm: 707,
      sweepDeg: 90,
      skin: { method: "5+3" },
      curvatureDirection: "CONVEX",
    },
  }) as CurveArchSpec;

  const [activeArcIndex, setActiveArcIndex] = React.useState<0 | 1>(0);
  const unitLabel = displayUnit === "cm" ? "cm" : "mm";

  const activeArc =
    curveSpec.kind === "DOUBLE_EDGE" && activeArcIndex === 1 && curveSpec.secondArc
      ? curveSpec.secondArc
      : curveSpec.arc;

  const currentMode: CurveInputMode = activeArc.geometryMode ?? "RADIUS_ANGLE";
  const currentDirection: CurvatureDirection =
    activeArc.curvatureDirection ??
    (curveSpec.kind === "CONCAVE_ARCH" ? "CONCAVE" : "CONVEX");

  // Resolve initial derived values exclusively through wood-engine
  const engineResolved = React.useMemo(
    () =>
      resolveCurveGeometryFromMode({
        mode: currentMode,
        curvatureDirection: currentDirection,
        finishedRadiusMm: activeArc.finishedRadiusMm,
        sweepDeg: activeArc.sweepDeg,
        chordMm: activeArc.chordMm,
        sagittaMm: activeArc.sagittaMm,
        arcChoice: activeArc.arcChoice,
      }),
    [
      currentMode,
      currentDirection,
      activeArc.finishedRadiusMm,
      activeArc.sweepDeg,
      activeArc.chordMm,
      activeArc.sagittaMm,
      activeArc.arcChoice,
    ],
  );

  const round2 = (n: number) => Math.round(n * 100) / 100;

  // Local draft fields allow entering edge-case values (e.g. sagitta=0 or chord > 2R)
  // so resolveCurveGeometryFromMode can display live BLOCKED validation errors.
  const [draftInputs, setDraftInputs] = React.useState<{
    radiusMm: string;
    sweepDeg: string;
    chordMm: string;
    sagittaMm: string;
    arcChoice: ArcChoice;
  }>(() => ({
    radiusMm: String(engineResolved.ok ? round2(engineResolved.value.finishedRadiusMm) : (activeArc.finishedRadiusMm ?? 450)),
    sweepDeg: String(engineResolved.ok ? round2(engineResolved.value.sweepDeg) : (activeArc.sweepDeg ?? 90)),
    chordMm: String(engineResolved.ok ? round2(engineResolved.value.chordMm) : (activeArc.chordMm ?? 600)),
    sagittaMm: String(engineResolved.ok ? round2(engineResolved.value.sagittaMm) : (activeArc.sagittaMm ?? 120)),
    arcChoice: engineResolved.ok ? engineResolved.value.arcChoice : (activeArc.arcChoice ?? "MINOR"),
  }));
  const [liveModeIssues, setLiveModeIssues] = React.useState<DfmIssue[]>([]);
  const focusedFieldRef = React.useRef<"radiusMm" | "sweepDeg" | "chordMm" | "sagittaMm" | null>(null);
  const prevRowArcKeyRef = React.useRef<string>(`${row.studioRowId}|${activeArcIndex}`);

  const arcSyncSignature = engineResolved.ok
    ? [
        row.studioRowId,
        activeArcIndex,
        currentMode,
        currentDirection,
        round2(engineResolved.value.finishedRadiusMm),
        round2(engineResolved.value.sweepDeg),
        round2(engineResolved.value.chordMm),
        round2(engineResolved.value.sagittaMm),
        engineResolved.value.arcChoice,
      ].join("|")
    : [
        row.studioRowId,
        activeArcIndex,
        currentMode,
        currentDirection,
        activeArc.finishedRadiusMm ?? "",
        activeArc.sweepDeg ?? "",
        activeArc.chordMm ?? "",
        activeArc.sagittaMm ?? "",
        activeArc.arcChoice ?? "",
      ].join("|");

  // Sync draft inputs when switching rows/arcs or when arc geometry changes externally (e.g. Stage 2D drag, Undo/Redo)
  React.useEffect(() => {
    const rowArcKey = `${row.studioRowId}|${activeArcIndex}`;
    const rowOrArcChanged = prevRowArcKeyRef.current !== rowArcKey;
    prevRowArcKeyRef.current = rowArcKey;
    if (rowOrArcChanged) {
      focusedFieldRef.current = null;
    }

    if (engineResolved.ok) {
      const nextRadius = round2(engineResolved.value.finishedRadiusMm);
      const nextSweep = round2(engineResolved.value.sweepDeg);
      const nextChord = round2(engineResolved.value.chordMm);
      const nextSagitta = round2(engineResolved.value.sagittaMm);

      const syncField = (
        field: "radiusMm" | "sweepDeg" | "chordMm" | "sagittaMm",
        prevVal: string,
        resolvedNum: number,
      ): string => {
        if (rowOrArcChanged) return String(resolvedNum);
        const parsed = parseNumRaw(prevVal);
        if (
          (focusedFieldRef.current === field || parsed !== null) &&
          parsed !== null &&
          round2(parsed) === resolvedNum
        ) {
          return prevVal;
        }
        return String(resolvedNum);
      };

      setDraftInputs((prev) => ({
        radiusMm: syncField("radiusMm", prev.radiusMm, nextRadius),
        sweepDeg: syncField("sweepDeg", prev.sweepDeg, nextSweep),
        chordMm: syncField("chordMm", prev.chordMm, nextChord),
        sagittaMm: syncField("sagittaMm", prev.sagittaMm, nextSagitta),
        arcChoice: engineResolved.value.arcChoice,
      }));
      setLiveModeIssues([]);
    }
  }, [arcSyncSignature]); // eslint-disable-line react-hooks/exhaustive-deps

  const validateAndCommitModeInputs = (
    modeToEval: CurveInputMode,
    directionToEval: CurvatureDirection,
    nextInputs: typeof draftInputs,
  ) => {
    setDraftInputs(nextInputs);
    const radiusNum = parseNumRaw(nextInputs.radiusMm);
    const sweepNum = parseNumRaw(nextInputs.sweepDeg);
    const chordNum = parseNumRaw(nextInputs.chordMm);
    const sagittaNum = parseNumRaw(nextInputs.sagittaMm);

    const res = resolveCurveGeometryFromMode({
      mode: modeToEval,
      curvatureDirection: directionToEval,
      finishedRadiusMm: radiusNum ?? undefined,
      sweepDeg: sweepNum ?? undefined,
      chordMm: chordNum ?? undefined,
      sagittaMm: sagittaNum ?? undefined,
      arcChoice: nextInputs.arcChoice,
    });

    if (!res.ok) {
      setLiveModeIssues(res.issues);
      return;
    }

    setLiveModeIssues([]);
    const newArcLenMm =
      Math.round(((res.value.finishedRadiusMm * res.value.sweepDeg * Math.PI) / 180) * 10) / 10;
    const straightStart = Math.max(0, activeArc.curveStartMm);
    const straightEnd = Math.max(
      0,
      (activeArc.totalPanelLengthMm ?? activeArc.curveEndMm) - activeArc.curveEndMm,
    );
    const nextCurveEndMm = Math.round((straightStart + newArcLenMm) * 10) / 10;
    const nextTotalPanelLengthMm = Math.round((nextCurveEndMm + straightEnd) * 10) / 10;

    onUpdateCurveGeometry(
      {
        geometryMode: modeToEval,
        curvatureDirection: res.value.curvatureDirection,
        finishedRadiusMm: res.value.finishedRadiusMm,
        sweepDeg: res.value.sweepDeg,
        chordMm: res.value.chordMm,
        sagittaMm: res.value.sagittaMm,
        arcChoice: res.value.arcChoice,
        curveEndMm: nextCurveEndMm,
        totalPanelLengthMm: nextTotalPanelLengthMm,
      },
      activeArcIndex,
    );
  };

  const handleModeSwitch = (nextMode: CurveInputMode) => {
    // Carry over solved parameters from wood-engine so switching modes is lossless
    const nextDraft = engineResolved.ok
      ? {
          radiusMm: String(Math.round(engineResolved.value.finishedRadiusMm * 100) / 100),
          sweepDeg: String(Math.round(engineResolved.value.sweepDeg * 100) / 100),
          chordMm: String(Math.round(engineResolved.value.chordMm * 100) / 100),
          sagittaMm: String(Math.round(engineResolved.value.sagittaMm * 100) / 100),
          arcChoice: engineResolved.value.arcChoice,
        }
      : draftInputs;
    validateAndCommitModeInputs(nextMode, currentDirection, nextDraft);
  };

  const solvedCurve = React.useMemo(
    () =>
      solveCurveArch(curveSpec, {
        ribSpacingMm: standards?.ribSpacingMm,
        studSpacingMm: standards?.studSpacingMm,
        standardStudWidthMm: standards?.standardStudWidthMm,
      }),
    [curveSpec, standards?.ribSpacingMm, standards?.studSpacingMm, standards?.standardStudWidthMm],
  );
  const curvePresets = React.useMemo(
    () => STUDIO_PRESETS.filter((p) => p.category === "curve_arch"),
    [],
  );

  const handleApplyWorkshopCurvePreset = (presetId: StudioPresetId) => {
    const presetRow = createPresetRow(presetId);
    const presetSpec = presetRow.spec as StudioCurveArchRowSpec;
    setActiveArcIndex(0);
    setLiveModeIssues([]);
    onUpdateSpec({
      ...sp,
      curveArchSpec: presetSpec.curveArchSpec,
    });
  };

  const firstSolvedArc = solvedCurve.arcs[activeArcIndex] ?? solvedCurve.arcs[0];

  return (
    <div className="space-y-2.5 text-[#f3f4f6]">
      {/* Quick Workshop Arch / Hood / Coffee-Bar Preset Strip */}
      {!compact && <div className={cn("space-y-2 rounded-lg border p-2.5", CAD_THEME.cardBg)}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f3f4f6]">
            <Sparkles className="size-3.5 text-[#38bdf8]" />
            <span>الگوهای آماده هلال هود، کافی‌بار و کرو</span>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenPresets}
            className="h-6 gap-1 border-[#454a54] bg-[#24262b] px-2 text-[10.5px] text-[#e5e7eb] hover:bg-[#343841]"
          >
            <span>کتابخانه الگوها</span>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-1" data-testid="curve-workshop-presets">
          {curvePresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              data-testid={`curve-preset-${preset.id}`}
              onClick={() => handleApplyWorkshopCurvePreset(preset.id)}
              className="flex flex-col items-start rounded border border-[#40444e] bg-[#22242a] px-2 py-1 text-right transition hover:border-[#38bdf8]/60 hover:bg-[#2e323b]"
            >
              <span className="truncate text-[10.5px] font-semibold text-[#f3f4f6]">
                {preset.titleFa}
              </span>
              <span className="truncate font-mono text-[9.5px] text-[#9ca3af]">
                {preset.dimensionsHintFa}
              </span>
            </button>
          ))}
        </div>
      </div>}

      {/* Curve Kind & Skin Method */}
      <div className={cn("space-y-2 rounded-lg border p-2.5", CAD_THEME.cardBg)}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-[#f3f4f6]">
            <Spline className="size-3.5 text-[#38bdf8]" />
            <span>فرم قوس و فرمول پوسته</span>
          </span>
        </div>

        {/* 6 Curve Forms */}
        <div className="grid grid-cols-2 gap-1">
          {CURVE_KIND_OPTIONS.map((opt) => (
            <button
              key={opt.kind}
              type="button"
              data-testid={`curve-kind-${opt.kind}`}
              onClick={() => {
                if (curveSpec.kind === opt.kind) return;
                if (opt.kind === "DOUBLE_EDGE") {
                  onUpdateSpec({
                    ...sp,
                    curveArchSpec: { ...curveSpec, kind: "DOUBLE_EDGE" },
                  });
                } else {
                  const { secondArc: _removed, ...rest } = curveSpec as CurveArchSpec & {
                    secondArc?: unknown;
                  };
                  onUpdateSpec({
                    ...sp,
                    curveArchSpec: { ...rest, kind: opt.kind } as CurveArchSpec,
                  });
                  setActiveArcIndex(0);
                }
              }}
              className={cn(
                "rounded border px-2 py-1 text-[11px] font-medium transition-colors",
                curveSpec.kind === opt.kind ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
              )}
            >
              {opt.labelFa}
            </button>
          ))}
        </div>

        {/* DOUBLE_EDGE Arc Selector */}
        {curveSpec.kind === "DOUBLE_EDGE" && (
          <div className="flex items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setActiveArcIndex(0)}
              className={cn(
                "rounded border px-2.5 py-1 text-[11px] font-medium",
                activeArcIndex === 0 ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
              )}
            >
              قوس ۱ (اصلی)
            </button>
            <button
              type="button"
              onClick={() => setActiveArcIndex(1)}
              className={cn(
                "rounded border px-2.5 py-1 text-[11px] font-medium",
                activeArcIndex === 1 ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
              )}
            >
              قوس ۲ {curveSpec.secondArc ? "(سفارشی)" : "(قرینه)"}
            </button>
          </div>
        )}

        {/* 4 Skin Methods */}
        <div className="space-y-1 pt-1">
          <label className="text-[11px] text-[#c4c9d4]">روش ساخت پوسته (Skin)</label>
          <div className="grid grid-cols-2 gap-1">
            {SKIN_METHOD_OPTIONS.map((sk) => (
              <button
                key={sk.method}
                type="button"
                data-testid={`curve-skin-${sk.method}`}
                onClick={() =>
                  onUpdateCurveGeometry({ skin: makeDefaultSkin(sk.method) }, activeArcIndex)
                }
                className={cn(
                  "rounded border px-2 py-1 text-[11px] font-medium transition-colors",
                  activeArc.skin.method === sk.method ? CAD_THEME.pillActive : CAD_THEME.pillIdle,
                )}
              >
                {sk.labelFa}
              </button>
            ))}
          </div>
        </div>

        {activeArc.skin.method === "SEGMENTED_FACETED" && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">تعداد لت (Segments)</label>
              <StudioNumberInput
                min={2}
                integer
                clampOnBlur
                value={activeArc.skin.segmentCount}
                onCommit={(n) =>
                  onUpdateCurveGeometry(
                    { skin: { ...activeArc.skin, segmentCount: n } },
                    activeArcIndex,
                  )
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10.5px] text-muted-foreground">ضخامت لت (mm)</label>
              <StudioNumberInput
                minExclusive={0}
                value={activeArc.skin.segmentThicknessMm}
                onCommit={(n) =>
                  onUpdateCurveGeometry(
                    { skin: { ...activeArc.skin, segmentThicknessMm: n } },
                    activeArcIndex,
                  )
                }
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>
        )}
      </div>

      {/* 3 Curve Input Modes + CONVEX/CONCAVE */}
      <div className={cn("space-y-2.5 rounded-lg border p-2.5", CAD_THEME.cardBg)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#f3f4f6]">اندازه‌گذاری دقیق قوس</span>
          {/* CONVEX / CONCAVE toggle */}
          <div className="inline-flex rounded border border-[#454a54] bg-[#1c1e22] p-0.5">
            {(
              [
                ["CONVEX", "محدب"],
                ["CONCAVE", "مقعر"],
              ] as const
            ).map(([dir, labelFa]) => (
              <button
                key={dir}
                type="button"
                data-testid={`curve-direction-${dir}`}
                onClick={() => validateAndCommitModeInputs(currentMode, dir, draftInputs)}
                className={cn(
                  "rounded px-2 py-0.5 text-[10.5px] font-medium",
                  currentDirection === dir
                    ? "bg-[#0284c7] text-white"
                    : "text-[#c4c9d4] hover:text-white",
                )}
              >
                {labelFa}
              </button>
            ))}
          </div>
        </div>

        <div
          role="group"
          aria-label="حالت ورودی قوس"
          className="grid grid-cols-3 gap-1 rounded bg-[#1c1e22] p-0.5"
        >
          {CURVE_INPUT_MODES.map((m) => (
            <button
              key={m.mode}
              type="button"
              data-testid={`curve-input-mode-${m.mode}`}
              onClick={() => handleModeSwitch(m.mode)}
              className={cn(
                "rounded px-1.5 py-1 text-[10.5px] font-medium transition-colors",
                currentMode === m.mode
                  ? "bg-[#343841] text-white font-semibold"
                  : "text-[#b4bac5] hover:text-white",
              )}
            >
              {m.labelFa}
            </button>
          ))}
        </div>

        {/* Inputs per mode */}
        {currentMode === "RADIUS_ANGLE" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">شعاع تمام‌شده (mm)</label>
              <Input
                aria-label="finishedRadiusMm"
                data-testid="curve-input-radius"
                dir="ltr"
                value={draftInputs.radiusMm}
                onFocus={() => {
                  focusedFieldRef.current = "radiusMm";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "radiusMm") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    radiusMm: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">زاویه قوس (درجه)</label>
              <Input
                aria-label="sweepDeg"
                data-testid="curve-input-sweep"
                dir="ltr"
                value={draftInputs.sweepDeg}
                onFocus={() => {
                  focusedFieldRef.current = "sweepDeg";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "sweepDeg") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    sweepDeg: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {currentMode === "CHORD_SAGITTA" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">طول وتر (mm)</label>
              <Input
                aria-label="chordMm"
                data-testid="curve-input-chord"
                dir="ltr"
                value={draftInputs.chordMm}
                onFocus={() => {
                  focusedFieldRef.current = "chordMm";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "chordMm") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    chordMm: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">خیز قوس / ساژیتا (mm)</label>
              <Input
                aria-label="sagittaMm"
                data-testid="curve-input-sagitta"
                dir="ltr"
                value={draftInputs.sagittaMm}
                onFocus={() => {
                  focusedFieldRef.current = "sagittaMm";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "sagittaMm") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    sagittaMm: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
          </div>
        )}

        {currentMode === "RADIUS_CHORD" && (
          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">شعاع (mm)</label>
              <Input
                aria-label="finishedRadiusMm"
                data-testid="curve-input-radius"
                dir="ltr"
                value={draftInputs.radiusMm}
                onFocus={() => {
                  focusedFieldRef.current = "radiusMm";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "radiusMm") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    radiusMm: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">وتر (mm)</label>
              <Input
                aria-label="chordMm"
                data-testid="curve-input-chord"
                dir="ltr"
                value={draftInputs.chordMm}
                onFocus={() => {
                  focusedFieldRef.current = "chordMm";
                }}
                onBlur={() => {
                  if (focusedFieldRef.current === "chordMm") focusedFieldRef.current = null;
                }}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    chordMm: e.target.value,
                  })
                }
                className="h-7 font-mono text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] text-muted-foreground">انتخاب قوس</label>
              <select
                aria-label="arcChoice"
                data-testid="curve-input-arc-choice"
                value={draftInputs.arcChoice}
                onChange={(e) =>
                  validateAndCommitModeInputs(currentMode, currentDirection, {
                    ...draftInputs,
                    arcChoice: e.target.value as ArcChoice,
                  })
                }
                className="h-7 w-full rounded-lg border border-[var(--separator-strong)] bg-background px-1.5 text-[11px]"
              >
                <option value="MINOR">قوس کوچک (MINOR)</option>
                <option value="MAJOR">قوس بزرگ (MAJOR)</option>
              </select>
            </div>
          </div>
        )}

        {/* Live BLOCKED errors from resolveCurveGeometryFromMode or solveCurveArch */}
        {liveModeIssues.length > 0 && (
          <div
            data-testid="curve-mode-blocked-error"
            className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive"
          >
            {liveModeIssues.map((iss, idx) => (
              <div key={idx} className="flex items-center gap-1.5">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>
                  [{iss.code}] {iss.message}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Derived geometry readout exclusively from wood-engine */}
        {engineResolved.ok && liveModeIssues.length === 0 && (
          <div
            data-testid="curve-derived-readout"
            className="grid grid-cols-4 gap-1 rounded border border-[#3d414a] bg-[#1c1e22] p-2 text-center font-mono text-[10.5px]"
            dir="ltr"
          >
            <div>
              <div className="text-[9.5px] text-[#9ca3af]">R</div>
              <div className="font-semibold text-[#7dd3fc]">
                {Math.round(engineResolved.value.finishedRadiusMm * 100) / 100}mm
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-[#9ca3af]">Sweep</div>
              <div className="font-semibold text-[#f3f4f6]">
                {Math.round(engineResolved.value.sweepDeg * 100) / 100}°
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-[#9ca3af]">Chord</div>
              <div className="font-semibold text-[#f3f4f6]">
                {Math.round(engineResolved.value.chordMm * 100) / 100}mm
              </div>
            </div>
            <div>
              <div className="text-[9.5px] text-[#9ca3af]">Sagitta</div>
              <div className="font-semibold text-amber-300">
                {Math.round(engineResolved.value.sagittaMm * 100) / 100}mm
              </div>
            </div>
          </div>
        )}

        {/* Precision Straight Run & Total Panel Length Inputs */}
        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <div className="space-y-0.5">
            <label className="text-[10px] text-[#c4c9d4]">شروع قوس ({unitLabel})</label>
            <StudioNumberInput
              aria-label="curveStartMm"
              displayUnit={displayUnit}
              min={0}
              validate={(v) => v < activeArc.curveEndMm}
              clampOnBlur={false}
              value={activeArc.curveStartMm}
              onCommit={(v) => onUpdateCurveGeometry({ curveStartMm: v }, activeArcIndex)}
              className={cn("h-7 font-mono text-[11px]", CAD_THEME.inputBg)}
            />
          </div>
          <div className="space-y-0.5">
            <label className="text-[10px] text-[#c4c9d4]">پایان قوس ({unitLabel})</label>
            <StudioNumberInput
              aria-label="curveEndMm"
              displayUnit={displayUnit}
              minExclusive={0}
              validate={(v) => v > activeArc.curveStartMm}
              clampOnBlur={false}
              value={activeArc.curveEndMm}
              onCommit={(v) => {
                const nextTotal = Math.max(v, activeArc.totalPanelLengthMm ?? v);
                onUpdateCurveGeometry(
                  { curveEndMm: v, totalPanelLengthMm: nextTotal },
                  activeArcIndex,
                );
              }}
              className={cn("h-7 font-mono text-[11px]", CAD_THEME.inputBg)}
            />
          </div>
          <div className="space-y-0.5">
            <label className="text-[10px] text-[#c4c9d4]">طول کل ({unitLabel})</label>
            <StudioNumberInput
              aria-label="totalPanelLengthMm"
              displayUnit={displayUnit}
              min={activeArc.curveEndMm}
              clampOnBlur
              value={activeArc.totalPanelLengthMm ?? activeArc.curveEndMm}
              onCommit={(v) => onUpdateCurveGeometry({ totalPanelLengthMm: v }, activeArcIndex)}
              className={cn("h-7 font-mono text-[11px]", CAD_THEME.inputBg)}
            />
          </div>
        </div>

        {/* Exact Developed Skin Lengths & Substructure Readout */}
        {firstSolvedArc && solvedCurve.status !== "BLOCKED" && (
          <div
            data-testid="curve-skin-cut-readout"
            className="space-y-1 rounded border border-[#3d414a] bg-[#1c1e22] p-2 text-[10.5px]"
          >
            <div className="flex items-center justify-between text-[#c4c9d4]">
              <span>طول دقیق برش لایه‌های پوسته:</span>
              <span className="font-mono text-[#7dd3fc]">
                قید: {firstSolvedArc.ribs.length} · ستونک: {firstSolvedArc.studs.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 font-mono" dir="ltr">
              {(firstSolvedArc.layers ?? []).map((layer) => (
                <span
                  key={layer.layerIndex}
                  className="rounded border border-[#454a54] bg-[#2a2d34] px-1.5 py-0.5 text-[10px] text-[#f3f4f6]"
                >
                  L{layer.layerIndex + 1} ({layer.thicknessMm}mm):{" "}
                  <strong className="text-emerald-300">{layer.cutLengthMm.toFixed(1)}mm</strong>
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Height & Seam stagger */}
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div className="space-y-1">
            <label className="text-[11px] text-[#c4c9d4]">ارتفاع قوس ({unitLabel})</label>
            <StudioNumberInput
              displayUnit={displayUnit}
              minExclusive={0}
              value={curveSpec.heightMm}
              onCommit={(v) =>
                onUpdateSpec({
                  ...sp,
                  curveArchSpec: { ...curveSpec, heightMm: v },
                })
              }
              className={cn("h-7 font-mono text-xs", CAD_THEME.inputBg)}
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-[#c4c9d4]">حداقل فاصله درز (mm)</label>
            <StudioNumberInput
              minExclusive={0}
              value={curveSpec.seams.minStaggerMm}
              onCommit={(v) =>
                onUpdateSpec({
                  ...sp,
                  curveArchSpec: {
                    ...curveSpec,
                    seams: { ...curveSpec.seams, minStaggerMm: v },
                  },
                })
              }
              className={cn("h-7 font-mono text-xs", CAD_THEME.inputBg)}
            />
          </div>
        </div>

        {/* Substructure (Ribs & Studs) Settings */}
        <div
          data-testid="curve-substructure-settings"
          className="space-y-2 rounded border border-[#3d414a] bg-[#1c1e22] p-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#f3f4f6]">
              <input
                type="checkbox"
                data-testid="curve-generate-substructure-toggle"
                checked={curveSpec.generateSubstructure ?? true}
                onChange={(e) =>
                  onUpdateSpec({
                    ...sp,
                    curveArchSpec: {
                      ...curveSpec,
                      generateSubstructure: e.target.checked,
                    },
                  })
                }
              />
              <span>تولید زیرسازی داخلی (دنده‌ها و ستونک‌ها)</span>
            </label>
            {(curveSpec.ribSpacingMm !== undefined || curveSpec.studSpacingMm !== undefined) && (
              <button
                type="button"
                data-testid="curve-substructure-reset-btn"
                onClick={() => {
                  const nextCurve = { ...curveSpec };
                  delete nextCurve.ribSpacingMm;
                  delete nextCurve.studSpacingMm;
                  onUpdateSpec({ ...sp, curveArchSpec: nextCurve });
                }}
                className="inline-flex items-center gap-1 text-[10px] text-[#7dd3fc] hover:underline"
              >
                <RotateCcw className="size-3" />
                <span>بازنشانی به پیش‌فرض کارگاه</span>
              </button>
            )}
          </div>
          {curveSpec.generateSubstructure !== false && (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10.5px] text-[#c4c9d4]">فاصله دنده‌های افقی (mm)</label>
                <StudioNumberInput
                  aria-label="فاصله دنده قوس"
                  data-testid="curve-rib-spacing-input"
                  minExclusive={0}
                  value={curveSpec.ribSpacingMm ?? standards?.ribSpacingMm ?? 400}
                  onCommit={(v) =>
                    onUpdateSpec({
                      ...sp,
                      curveArchSpec: { ...curveSpec, ribSpacingMm: v },
                    })
                  }
                  className={cn("h-7 font-mono text-xs", CAD_THEME.inputBg)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10.5px] text-[#c4c9d4]">فاصله ستونک‌های عمودی (mm)</label>
                <StudioNumberInput
                  aria-label="فاصله ستونک قوس"
                  data-testid="curve-stud-spacing-input"
                  minExclusive={0}
                  value={curveSpec.studSpacingMm ?? standards?.studSpacingMm ?? 220}
                  onCommit={(v) =>
                    onUpdateSpec({
                      ...sp,
                      curveArchSpec: { ...curveSpec, studSpacingMm: v },
                    })
                  }
                  className={cn("h-7 font-mono text-xs", CAD_THEME.inputBg)}
                />
              </div>
            </div>
          )}
        </div>

        {solvedCurve.status === "BLOCKED" && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
            {solvedCurve.issues.map((iss, idx) => (
              <div key={idx}>• {iss.message}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
