"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Boxes,
  CheckCircle2,
  CircleDot,
  Clock,
  Cpu,
  Droplets,
  Eye,
  Factory,
  FileText,
  GitBranch,
  Home,
  Layers,
  Lock,
  PackageCheck,
  PackagePlus,
  Paintbrush,
  Plus,
  QrCode,
  RefreshCw,
  Ruler,
  Scissors,
  Search,
  Sliders,
  Sparkles,
  Square,
  Tablet,
  Triangle,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wind,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  BigActionButton,
  ProdCard,
  ProdEmptyState,
  ProdSection,
  StatPill,
  StationChip,
} from "@/components/production";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import {
  applyStationTeamToOrder,
  finishOrderCollaboration,
  getCuttingList,
  getOrderShortageProcurement,
  getWoodOrder,
  joinOrderCollaboration,
  listCollaborationOperators,
  listOrderCollaborators,
  updateCollaborationShares,
} from "@/lib/api";
import { faDate, toFa } from "@/lib/format";
import type {
  LockedNestingPlanSheet,
  LockedNestingPlanV1,
} from "@/lib/locked-nesting-plan";
import {
  analyzePieceCncRequirement,
  hasAnyEdgeBanding,
  resolvePieceRoute,
} from "@/lib/piece-routing";
import type {
  CollaborationOperator,
  CuttingListItemRow,
  StationCollaboratorRow,
  WorkstationRow,
  WorkstationTeamMember,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import {
  getStationMeta as getCanonicalStationMeta,
  normalizeWorkshopStationCode,
  STATION_TONE_CLASSES,
  stationShortFa,
  WORKSHOP_STATION_REGISTRY,
} from "@/lib/workshop-stations";
import { OrderShortageProcurementDialog } from "./order-shortage-procurement-dialog";
import { OrderWorkshopPdfButtons } from "@/components/wood/order-workshop-pdf-buttons";
import {
  buildDetailedCncPieceInfo,
  formatDefectReasonFa,
  getPieceWorkBadgeClasses,
  getPieceWorkCardClasses,
  getPieceWorkLabelFa,
  isPieceStatusDefective,
  type PieceWorkVisualState,
} from "@/components/wood/station-tablet/piece-work-state";

export interface StationPieceCountEntry {
  total?: number | null;
  done?: number | null;
  completed?: number | null;
  inProgress?: number | null;
  pending?: number | null;
}

export interface TreeMapOrderSummary {
  id: string;
  code: string;
  customerName?: string | null;
  projectTitle?: string | null;
  productName?: string | null;
  dueDate?: string | null;
  status?: string | null;
  currentStage?: string | null;
  totalParts?: number | null;
  piecesTotal?: number | null;
  piecesDone?: number | null;
  progressPercent?: number | null;
  stationPieceCounts?: Record<string, number | StationPieceCountEntry> | null;
  customRoute?: string[] | null;
  isDelayed?: boolean;
  sheetCount?: number | null;
  customer?: { fullName?: string | null } | null;
}

export interface OrderProductionTreeMapProps {
  orders: TreeMapOrderSummary[];
  workstations: WorkstationRow[];
  activeOrderId?: string | null;
  onActiveOrderChange?: (orderId: string) => void;
  onOpenNewOrder?: () => void;
  onOpenKardoAi?: (orderId?: string) => void;
  onOpenWorkstations?: (stationCode?: string) => void;
  onOpenDossier?: (orderId: string) => void;
  stationWorkHref?: (params: {
    orderId: string;
    orderCode: string;
    stationCode: string;
  }) => string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

interface AnalyzedPiece {
  item: CuttingListItemRow;
  qty: number;
  hasEdge: boolean;
  edgeLabels: string[];
  requiresCnc: boolean;
  cncReasons: string[];
  route: string[];
  currentStation: string;
  completedSet: Set<string>;
  isDirectToAssm: boolean;
  skipsCncAfterEdge: boolean;
}

interface SheetNodeGroup {
  id: string;
  materialName: string;
  thicknessMm: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetCount: number;
  pieceCount: number;
  yieldPercent: number | null;
  offcutsCount: number;
  isFromLockedPlan: boolean;
  layouts: LockedNestingPlanSheet[];
  pieces: AnalyzedPiece[];
}

interface StationBucket {
  code: string;
  title: string;
  helpFa: string;
  pieces: AnalyzedPiece[];
  totalPieces: number;
  completedPieces: number;
  inProgressPieces: number;
  pendingPieces: number;
  workstation: WorkstationRow | null;
  collaborators: StationCollaboratorRow[];
  defaultTeam: WorkstationTeamMember[];
  cncReasonsSummary: string[];
  skipCncCount: number;
}

type InspectorSelection =
  | { kind: "sheet"; sheetId: string }
  | { kind: "station"; stationCode: string }
  | { kind: "direct" }
  | null;

const STATION_ICON_MAP: Record<string, LucideIcon> = {
  Scissors,
  Layers,
  Spline: Ruler,
  Ruler,
  Cpu,
  CircleDot,
  Triangle,
  Sparkles,
  Droplets,
  Wind,
  Paintbrush,
  Square,
  Wrench,
  PackageCheck,
  Truck,
  Home,
};

const EMPTY_CUTTING_LIST: CuttingListItemRow[] = [];
const EMPTY_TREE_COLLABORATORS: StationCollaboratorRow[] = [];

function getStationVisual(code: string) {
  const norm = normalizeWorkshopStationCode(code);
  const meta = getCanonicalStationMeta(norm);
  const tone = STATION_TONE_CLASSES[meta.tone];
  const Icon = STATION_ICON_MAP[meta.icon] ?? Factory;
  return { code: norm || code, meta, tone, Icon };
}

const INTERMEDIATE_BRANCH_CODES = new Set([
  "VENEER_PRESS",
  "EDGE",
  "CNC",
  "DRILL",
  "MITER",
  "SANDING",
  "GLUE",
  "VACUUM",
  "PAINT",
  "GLASS",
]);

function extractEdgeLabels(item: CuttingListItemRow): string[] {
  const out: string[] = [];
  const candidates: Array<[string, string | null | undefined]> = [
    ["طول ۱", item.edgeL1],
    ["طول ۲", item.edgeL2],
    ["عرض ۱", item.edgeW1],
    ["عرض ۲", item.edgeW2],
  ];
  for (const [side, val] of candidates) {
    const clean = String(val ?? "").trim();
    if (
      clean &&
      !["0", "۰", "-", "*", "none", "ندارد", "بدون نوار", "بدون", "0mm"].includes(
        clean.toLowerCase(),
      )
    ) {
      out.push(`${side}: ${clean}`);
    }
  }
  return out;
}

function getPieceStatusAtStation(
  piece: AnalyzedPiece,
  stationCode: string,
): "DONE" | "IN_PROGRESS" | "PENDING" {
  const norm = normalizeWorkshopStationCode(stationCode);
  if (piece.completedSet.has(norm)) return "DONE";
  if (norm === "SAW" && piece.item.isCut) return "DONE";
  if (norm === "EDGE" && piece.item.isEdged) return "DONE";
  if (norm === "CNC" && piece.item.isCncDone) return "DONE";
  if (norm === "ASSM" && piece.item.isAssembled) return "DONE";

  const currentIdx = piece.route.indexOf(piece.currentStation);
  const targetIdx = piece.route.indexOf(norm);
  if (currentIdx >= 0 && targetIdx >= 0) {
    if (targetIdx < currentIdx) return "DONE";
    if (targetIdx === currentIdx) return "IN_PROGRESS";
  }
  if (piece.currentStation === norm) return "IN_PROGRESS";
  return "PENDING";
}

function isFiberMaterial(materialName: string, thicknessMm: number): boolean {
  if (thicknessMm > 0 && thicknessMm <= 6) return true;
  return /فیبر|پشت|hdf|3\s*میل|۳\s*میل/i.test(materialName);
}

function getLockedSheetWidth(sh: LockedNestingPlanSheet, fallback = 3660): number {
  const n = Number(sh.width ?? (sh as { widthMm?: number }).widthMm);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getLockedSheetHeight(sh: LockedNestingPlanSheet, fallback = 1830): number {
  const n = Number(sh.height ?? (sh as { heightMm?: number }).heightMm);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function getLockedSheetMaterialName(sh: LockedNestingPlanSheet, fallback: string): string {
  return (
    sh.materialName ||
    (sh as { materialLabel?: string }).materialLabel ||
    sh.materialId ||
    fallback
  );
}

function extractLockedPlanSheets(
  lockedPlan: LockedNestingPlanV1 | null | undefined,
): LockedNestingPlanSheet[] {
  if (!lockedPlan) return [];
  if (Array.isArray(lockedPlan.sheets) && lockedPlan.sheets.length > 0) {
    return lockedPlan.sheets;
  }
  const groups = lockedPlan.result?.groups;
  if (Array.isArray(groups) && groups.length > 0) {
    const out: LockedNestingPlanSheet[] = [];
    for (const grp of groups) {
      if (!Array.isArray(grp.sheets)) continue;
      const grpMeta = grp as typeof grp & { label?: string; materialLabel?: string };
      for (const sh of grp.sheets) {
        const shMeta = sh as typeof sh & {
          widthMm?: number;
          heightMm?: number;
          materialName?: string;
          materialLabel?: string;
          thicknessMm?: number;
        };
        out.push({
          sheetNumber: sh.sheetNumber,
          materialId: grp.materialId,
          materialName:
            grp.materialName ||
            grpMeta.materialLabel ||
            grpMeta.label ||
            shMeta.materialName ||
            shMeta.materialLabel,
          thicknessMm: shMeta.thicknessMm,
          width: Number(sh.width ?? shMeta.widthMm) || 0,
          height: Number(sh.height ?? shMeta.heightMm) || 0,
          parts: (sh.parts || []).map((p) => ({
            id: p.id,
            baseId: p.baseId,
            name: p.name,
            width: p.width,
            height: p.height,
            x: p.x,
            y: p.y,
            rotated: p.rotated,
            color: p.color,
            barcode: (p as { barcode?: string }).barcode,
          })),
          offcuts: sh.offcuts,
          reusableOffcuts: sh.reusableOffcuts,
          efficiency: sh.efficiency,
          usedArea: sh.usedArea,
          totalArea: sh.totalArea,
        });
      }
    }
    return out;
  }
  return [];
}

function buildSheetGroups(
  pieces: AnalyzedPiece[],
  lockedPlan: LockedNestingPlanV1 | null | undefined,
): SheetNodeGroup[] {
  const lockedSheets = extractLockedPlanSheets(lockedPlan);

  if (lockedSheets.length > 0) {
    const byMaterial = new Map<string, LockedNestingPlanSheet[]>();
    for (const sh of lockedSheets) {
      const mat = getLockedSheetMaterialName(sh, "ورق MDF");
      const thick = Number(sh.thicknessMm) || 16;
      const isFiber = isFiberMaterial(mat, thick);
      const sw = getLockedSheetWidth(sh, isFiber ? 2440 : 3660);
      const shH = getLockedSheetHeight(sh, isFiber ? 1220 : 1830);
      const key = `${mat}__${thick}__${sw}x${shH}`;
      const list = byMaterial.get(key) ?? [];
      list.push(sh);
      byMaterial.set(key, list);
    }

    const groups: SheetNodeGroup[] = [];
    let idx = 0;
    for (const [key, sheets] of byMaterial.entries()) {
      idx += 1;
      const first = sheets[0]!;
      const matName = getLockedSheetMaterialName(first, `ورق ${toFa(idx)}`);
      const thick = Number(first.thicknessMm) || 16;
      const placedIds = new Set<string>();
      const placedNames = new Set<string>();
      let totalPlacedParts = 0;
      let offcutsCount = 0;
      let effSum = 0;
      let effCount = 0;

      for (const sh of sheets) {
        const shParts = Array.isArray(sh.parts) ? sh.parts : [];
        totalPlacedParts += shParts.length;
        for (const p of shParts) {
          if (p.partId) placedIds.add(String(p.partId));
          if (p.baseId) placedIds.add(String(p.baseId));
          if (p.id) placedIds.add(String(p.id));
          if (p.barcode) placedIds.add(String(p.barcode));
          const pname = (p.partName || p.name || "").trim();
          if (pname) placedNames.add(pname);
        }
        offcutsCount +=
          (Array.isArray(sh.reusableOffcuts) ? sh.reusableOffcuts.length : 0) ||
          (Array.isArray(sh.offcuts) ? sh.offcuts.length : 0);
        if (typeof sh.efficiency === "number" && Number.isFinite(sh.efficiency)) {
          effSum += sh.efficiency <= 1 ? sh.efficiency * 100 : sh.efficiency;
          effCount += 1;
        }
      }

      const matchedPieces = pieces.filter((p) => {
        if (placedIds.has(p.item.id) || placedIds.has(p.item.barcode)) return true;
        if (placedNames.has(p.item.partName.trim())) return true;
        return (
          p.item.materialType.trim().toLowerCase() === matName.trim().toLowerCase() &&
          Number(p.item.thicknessMm) === thick
        );
      });

      const pieceCount =
        matchedPieces.reduce((sum, p) => sum + p.qty, 0) || totalPlacedParts;

      const isFiber = isFiberMaterial(matName, thick);
      groups.push({
        id: `locked-${idx}-${key}`,
        materialName: matName,
        thicknessMm: thick,
        sheetWidthMm: getLockedSheetWidth(first, isFiber ? 2440 : 3660),
        sheetHeightMm: getLockedSheetHeight(first, isFiber ? 1220 : 1830),
        sheetCount: sheets.length,
        pieceCount,
        yieldPercent: effCount > 0 ? Math.round(effSum / effCount) : null,
        offcutsCount,
        isFromLockedPlan: true,
        layouts: sheets,
        pieces: matchedPieces,
      });
    }
    return groups;
  }

  const byMat = new Map<string, AnalyzedPiece[]>();
  for (const p of pieces) {
    const mat = (p.item.materialType || "ورق ام‌دی‌اف").trim();
    const thick = Number(p.item.thicknessMm) || 16;
    const key = `${mat}__${thick}`;
    const list = byMat.get(key) ?? [];
    list.push(p);
    byMat.set(key, list);
  }

  const groups: SheetNodeGroup[] = [];
  let idx = 0;
  for (const [key, list] of byMat.entries()) {
    idx += 1;
    const first = list[0]!;
    const matName = (first.item.materialType || "ورق ام‌دی‌اف").trim();
    const thick = Number(first.item.thicknessMm) || 16;
    const isFiber = isFiberMaterial(matName, thick);
    const sheetW = isFiber ? 2440 : 3660;
    const sheetH = isFiber ? 1220 : 1830;
    const sheetArea = sheetW * sheetH;
    const totalArea = list.reduce(
      (sum, p) => sum + Math.max(1, p.item.lengthMm) * Math.max(1, p.item.widthMm) * p.qty,
      0,
    );
    const estimatedSheets = Math.max(1, Math.ceil(totalArea / (sheetArea * 0.82)));
    const yieldPct = Math.min(
      98,
      Math.max(1, Math.round((totalArea / (estimatedSheets * sheetArea)) * 100)),
    );

    groups.push({
      id: `est-${idx}-${key}`,
      materialName: matName,
      thicknessMm: thick,
      sheetWidthMm: sheetW,
      sheetHeightMm: sheetH,
      sheetCount: estimatedSheets,
      pieceCount: list.reduce((sum, p) => sum + p.qty, 0),
      yieldPercent: yieldPct,
      offcutsCount: 0,
      isFromLockedPlan: false,
      layouts: [],
      pieces: list,
    });
  }

  return groups;
}

/** پیش‌نمایش مینیاتوری SVG دوبعدی چیدمان ورق قفل‌شده */
function MiniSheetLayoutSvg({ sheet }: { sheet: LockedNestingPlanSheet }) {
  const matLabel = getLockedSheetMaterialName(sheet, "");
  const isFiber = isFiberMaterial(matLabel, Number(sheet.thicknessMm) || 16);
  const w = Math.max(100, getLockedSheetWidth(sheet, isFiber ? 2440 : 3660));
  const h = Math.max(100, getLockedSheetHeight(sheet, isFiber ? 1220 : 1830));
  const parts = Array.isArray(sheet.parts) ? sheet.parts : [];
  const offcuts =
    (Array.isArray(sheet.reusableOffcuts) && sheet.reusableOffcuts.length > 0
      ? sheet.reusableOffcuts
      : sheet.offcuts) ?? [];

  const palette = ["#007aff", "#7c3aed", "#248a3d", "#b25000", "#d70015", "#0284c7"];

  return (
    <div className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-2.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-40 w-full rounded-[10px] bg-white dark:bg-[#1c1c1e]"
        role="img"
        aria-label={`نقشه چیدمان ورق ${matLabel}`}
      >
        <rect
          x={0}
          y={0}
          width={w}
          height={h}
          fill="#f8fafc"
          stroke="#94a3b8"
          strokeWidth={Math.max(8, w * 0.004)}
        />
        {offcuts.map((off, i) => (
          <rect
            key={`off-${i}`}
            x={off.x}
            y={off.y}
            width={off.width}
            height={off.height}
            fill="#e2e8f0"
            fillOpacity={0.55}
            stroke="#94a3b8"
            strokeDasharray={`${Math.max(16, w * 0.008)} ${Math.max(10, w * 0.005)}`}
            strokeWidth={Math.max(4, w * 0.002)}
          />
        ))}
        {parts.map((part, idx) => {
          const fill = part.color || palette[idx % palette.length];
          const label = part.partName || part.name || `#${idx + 1}`;
          const showText = part.width >= w * 0.09 && part.height >= h * 0.09;
          return (
            <g key={part.id || `p-${idx}`}>
              <rect
                x={part.x}
                y={part.y}
                width={part.width}
                height={part.height}
                fill={fill}
                fillOpacity={0.22}
                stroke={fill}
                strokeWidth={Math.max(6, w * 0.003)}
                rx={Math.max(6, w * 0.003)}
              />
              {showText && (
                <text
                  x={part.x + part.width / 2}
                  y={part.y + part.height / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#1d1d1f"
                  fontSize={Math.max(42, Math.min(part.width, part.height) * 0.22)}
                  fontWeight="700"
                >
                  {label.slice(0, 14)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex items-center justify-between text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
        <span className="font-mono">
          {toFa(w)} × {toFa(h)} میلی‌متر
        </span>
        <span>
          {toFa(parts.length)} قطعه چیدمان‌شده
          {offcuts.length > 0 ? ` · ${toFa(offcuts.length)} پرتی قابل استفاده` : ""}
        </span>
      </div>
    </div>
  );
}

/** منحنی‌های SVG انشعاب از برش به شاخه‌های موازی یا همگرایی به مونتاژ */
function BranchCurvesSvg({
  branchCount,
  direction,
}: {
  branchCount: number;
  direction: "fanout" | "converge";
}) {
  const count = Math.max(1, branchCount);
  const width = 1000;
  const height = 52;
  const centerX = width / 2;
  const targets = Array.from({ length: count }, (_, idx) => {
    if (count === 1) return centerX;
    const step = width / count;
    return step * idx + step / 2;
  });

  return (
    <div className="pointer-events-none hidden w-full select-none md:block" aria-hidden="true">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="h-11 w-full overflow-visible"
      >
        {targets.map((tx, idx) => {
          const d =
            direction === "fanout"
              ? `M ${centerX} 2 C ${centerX} ${height * 0.55}, ${tx} ${height * 0.45}, ${tx} ${height - 2}`
              : `M ${tx} 2 C ${tx} ${height * 0.55}, ${centerX} ${height * 0.45}, ${centerX} ${height - 2}`;
          return (
            <path
              key={`${direction}-${idx}`}
              d={d}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              className="text-black/15 dark:text-white/20"
            />
          );
        })}
        <circle
          cx={centerX}
          cy={direction === "fanout" ? 3 : height - 3}
          r={4}
          className="fill-[#007aff]"
        />
      </svg>
    </div>
  );
}

function resolveOrderProgress(ord: TreeMapOrderSummary): number {
  if (ord.progressPercent != null && Number.isFinite(Number(ord.progressPercent))) {
    return Math.max(0, Math.min(100, Math.round(Number(ord.progressPercent))));
  }
  const total = Number(ord.piecesTotal ?? ord.totalParts) || 0;
  const done = Number(ord.piecesDone) || 0;
  if (total > 0 && ord.piecesDone != null) {
    return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  }
  return 0;
}

function readStationCountOverride(
  countsMap: Record<string, number | StationPieceCountEntry> | null | undefined,
  normalizedCode: string,
): { total: number; done: number; inProgress: number; pending: number } | null {
  if (!countsMap) return null;
  let matched: number | StationPieceCountEntry | undefined = countsMap[normalizedCode];
  if (matched === undefined) {
    for (const [k, v] of Object.entries(countsMap)) {
      if (normalizeWorkshopStationCode(k) === normalizedCode) {
        matched = v;
        break;
      }
    }
  }
  if (matched === undefined || matched === null) return null;
  if (typeof matched === "number") {
    const total = Math.max(0, Math.round(matched));
    return { total, done: 0, inProgress: 0, pending: total };
  }
  const total = Math.max(0, Math.round(Number(matched.total) || 0));
  const done = Math.max(0, Math.round(Number(matched.done ?? matched.completed) || 0));
  const inProgress = Math.max(0, Math.round(Number(matched.inProgress) || 0));
  const pending =
    matched.pending != null
      ? Math.max(0, Math.round(Number(matched.pending) || 0))
      : Math.max(0, total - done - inProgress);
  return { total, done, inProgress, pending };
}

export function OrderProductionTreeMap({
  orders,
  workstations,
  activeOrderId,
  onActiveOrderChange,
  onOpenNewOrder,
  onOpenKardoAi,
  onOpenWorkstations,
  onOpenDossier,
  stationWorkHref,
  onRefresh,
  isRefreshing = false,
}: OrderProductionTreeMapProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [internalOrderId, setInternalOrderId] = React.useState<string>("");
  const [orderSearch, setOrderSearch] = React.useState<string>("");
  const [showAllWorkshopStations, setShowAllWorkshopStations] = React.useState<boolean>(false);
  const [inspector, setInspector] = React.useState<InspectorSelection>(null);
  const [activeSheetLayoutIdx, setActiveSheetLayoutIdx] = React.useState(0);
  const [shortageDialogOpen, setShortageDialogOpen] = React.useState(false);

  // استیت مدیریت درصد مشارکت همکاران داخل بازرس ایستگاه
  const [shareDrafts, setShareDrafts] = React.useState<Record<string, number>>({});
  const [addHelperUserId, setAddHelperUserId] = React.useState<string>("");
  const [addHelperRole, setAddHelperRole] = React.useState<"HELPER" | "LEAD">("HELPER");

  const filteredOrders = React.useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter((ord) => {
      const hay = [
        ord.code,
        ord.customerName,
        ord.customer?.fullName,
        ord.projectTitle,
        ord.productName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [orders, orderSearch]);

  React.useEffect(() => {
    if (activeOrderId) {
      setInternalOrderId(activeOrderId);
    }
  }, [activeOrderId]);

  // انتخاب خودکار سفارش فعال
  const selectedOrder = React.useMemo(() => {
    if (orders.length === 0) return null;
    if (internalOrderId) {
      const found = orders.find((o) => o.id === internalOrderId || o.code === internalOrderId);
      if (found) return found;
    }
    if (activeOrderId) {
      const found = orders.find((o) => o.id === activeOrderId || o.code === activeOrderId);
      if (found) return found;
    }
    return orders[0] ?? null;
  }, [orders, activeOrderId, internalOrderId]);

  const selectedOrderId = selectedOrder?.id ?? "";

  const handleSelectOrder = (orderId: string) => {
    setInternalOrderId(orderId);
    setInspector(null);
    setActiveSheetLayoutIdx(0);
    onActiveOrderChange?.(orderId);
  };

  // واکشی زنده قطعات، جزئیات سفارش (برای نقشه قفل‌شده) و همکاران مشارکت‌کننده
  const cuttingListQuery = useQuery({
    queryKey: ["tree-map-cutting-list", selectedOrderId],
    queryFn: () => getCuttingList(selectedOrderId),
    enabled: !!selectedOrderId,
  });

  const orderDetailQuery = useQuery({
    queryKey: ["tree-map-wood-order", selectedOrderId],
    queryFn: () => getWoodOrder(selectedOrderId),
    enabled: !!selectedOrderId,
  });

  const collaboratorsQuery = useQuery({
    queryKey: ["tree-map-collaborators", selectedOrderId],
    queryFn: () => listOrderCollaborators(selectedOrderId),
    enabled: !!selectedOrderId,
  });

  const operatorsQuery = useQuery<CollaborationOperator[]>({
    queryKey: ["collaboration-operators"],
    queryFn: listCollaborationOperators,
    enabled: inspector?.kind === "station",
  });

  const shortageQuery = useQuery({
    queryKey: ["wood-order-shortage-procurement", selectedOrderId],
    queryFn: () => getOrderShortageProcurement(selectedOrderId),
    enabled: !!selectedOrderId,
    retry: false,
  });

  const hasOrderShortage =
    Boolean(shortageQuery.data?.hasShortage) ||
    (shortageQuery.data?.shortageCount ?? 0) > 0 ||
    (shortageQuery.data?.unmappedCount ?? 0) > 0;

  const cuttingItems = cuttingListQuery.data ?? EMPTY_CUTTING_LIST;
  const orderDetail = orderDetailQuery.data ?? null;
  const orderCollaborators = collaboratorsQuery.data ?? EMPTY_TREE_COLLABORATORS;

  const lockedNestingPlan: LockedNestingPlanV1 | null =
    orderDetail?.initialMaterials?.lockedNestingPlan ?? null;

  const orderRoute = React.useMemo(() => {
    const raw =
      (Array.isArray(orderDetail?.customRoute) && orderDetail.customRoute.length > 0
        ? orderDetail.customRoute
        : Array.isArray(selectedOrder?.customRoute) && selectedOrder.customRoute.length > 0
        ? selectedOrder.customRoute
        : ["SAW", "EDGE", "CNC", "ASSM", "QC_PACK", "LOAD"]) as string[];
    return raw.map((c) => normalizeWorkshopStationCode(c)).filter(Boolean);
  }, [orderDetail, selectedOrder]);

  // تحلیل مهندسی قطعی همهٔ قطعات سفارش
  const analyzedPieces = React.useMemo<AnalyzedPiece[]>(() => {
    return cuttingItems.map((item) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const hasEdge = hasAnyEdgeBanding(item);
      const edgeLabels = extractEdgeLabels(item);
      const cnc = analyzePieceCncRequirement(item);
      const route = resolvePieceRoute(orderRoute, item).map((s) =>
        normalizeWorkshopStationCode(s),
      );
      const completedSet = new Set<string>(
        (item.completedStations ?? []).map((c) => normalizeWorkshopStationCode(c)),
      );
      if (item.isCut) completedSet.add("SAW");
      if (item.isEdged) completedSet.add("EDGE");
      if (item.isCncDone) completedSet.add("CNC");
      if (item.isAssembled) completedSet.add("ASSM");

      const currentStation = normalizeWorkshopStationCode(
        item.currentStationCode ||
          route.find((st) => !completedSet.has(st)) ||
          route[route.length - 1] ||
          "SAW",
      );

      const hasIntermediateBranch = route.some((st) => INTERMEDIATE_BRANCH_CODES.has(st));
      const isDirectToAssm =
        route.includes("SAW") && route.includes("ASSM") && !hasIntermediateBranch;

      const edgeIdx = route.indexOf("EDGE");
      const nextAfterEdge = edgeIdx >= 0 ? route[edgeIdx + 1] : null;
      const skipsCncAfterEdge =
        edgeIdx >= 0 && !route.includes("CNC") && nextAfterEdge === "ASSM";

      return {
        item,
        qty,
        hasEdge,
        edgeLabels,
        requiresCnc: cnc.requiresCnc,
        cncReasons: cnc.reasons,
        route,
        currentStation,
        completedSet,
        isDirectToAssm,
        skipsCncAfterEdge,
      };
    });
  }, [cuttingItems, orderRoute]);

  const totalPieceCount = React.useMemo(() => {
    const sum = analyzedPieces.reduce((acc, p) => acc + p.qty, 0);
    if (sum > 0) return sum;
    return Number(selectedOrder?.piecesTotal ?? selectedOrder?.totalParts) || 0;
  }, [analyzedPieces, selectedOrder]);

  // سطح ۲: گروه‌های ورق برش
  const sheetGroups = React.useMemo(
    () => buildSheetGroups(analyzedPieces, lockedNestingPlan),
    [analyzedPieces, lockedNestingPlan],
  );

  const totalSheetCount = React.useMemo(() => {
    const sum = sheetGroups.reduce((acc, g) => acc + g.sheetCount, 0);
    return sum > 0 ? sum : Number(selectedOrder?.sheetCount) || 0;
  }, [sheetGroups, selectedOrder]);

  // نگاشت ایستگاه‌های کارگاه بر اساس کد نرمال‌شده
  const workstationByCode = React.useMemo(() => {
    const map = new Map<string, WorkstationRow>();
    for (const ws of workstations) {
      const norm = normalizeWorkshopStationCode(ws.code);
      if (norm && !map.has(norm)) {
        map.set(norm, ws);
      }
    }
    return map;
  }, [workstations]);

  // ساخت سبد داده‌های هر ایستگاه
  const buildStationBucket = React.useCallback(
    (rawCode: string): StationBucket => {
      const code = normalizeWorkshopStationCode(rawCode);
      const ws = workstationByCode.get(code) ?? null;
      const meta = getCanonicalStationMeta(code);

      const pieces = analyzedPieces.filter((p) => p.route.includes(code));

      let completedPieces = 0;
      let inProgressPieces = 0;
      let pendingPieces = 0;
      const reasonsSet = new Set<string>();
      let skipCncCount = 0;

      for (const p of pieces) {
        const status = getPieceStatusAtStation(p, code);
        if (status === "DONE") completedPieces += p.qty;
        else if (status === "IN_PROGRESS") inProgressPieces += p.qty;
        else pendingPieces += p.qty;

        if (code === "CNC" || code === "DRILL" || code === "MITER") {
          p.cncReasons.forEach((r) => reasonsSet.add(r));
        }
        if (code === "EDGE" && p.skipsCncAfterEdge) {
          skipCncCount += p.qty;
        }
      }

      let totalPieces = pieces.reduce((acc, p) => acc + p.qty, 0);
      if (totalPieces === 0) {
        const override = readStationCountOverride(
          selectedOrder?.stationPieceCounts,
          code,
        );
        if (override) {
          totalPieces = override.total;
          completedPieces = override.done;
          inProgressPieces = override.inProgress;
          pendingPieces = override.pending;
        }
      }

      const collaborators = orderCollaborators.filter(
        (c) => normalizeWorkshopStationCode(c.stationCode) === code,
      );

      const defaultTeam = Array.isArray(ws?.teamMembers)
        ? ws.teamMembers.filter((m) => m.isActive !== false)
        : [];

      return {
        code,
        title: ws?.name || meta.nameFa,
        helpFa: meta.helpFa,
        pieces,
        totalPieces,
        completedPieces,
        inProgressPieces,
        pendingPieces,
        workstation: ws,
        collaborators,
        defaultTeam,
        cncReasonsSummary: Array.from(reasonsSet).slice(0, 3),
        skipCncCount,
      };
    },
    [analyzedPieces, orderCollaborators, workstationByCode, selectedOrder?.stationPieceCounts],
  );

  const sawBucket = React.useMemo(() => buildStationBucket("SAW"), [buildStationBucket]);
  const veneerBucket = React.useMemo(() => buildStationBucket("VENEER_PRESS"), [buildStationBucket]);
  const edgeBucket = React.useMemo(() => buildStationBucket("EDGE"), [buildStationBucket]);
  const cncBucket = React.useMemo(() => buildStationBucket("CNC"), [buildStationBucket]);
  const drillBucket = React.useMemo(() => buildStationBucket("DRILL"), [buildStationBucket]);
  const miterBucket = React.useMemo(() => buildStationBucket("MITER"), [buildStationBucket]);
  const glueBucket = React.useMemo(() => buildStationBucket("GLUE"), [buildStationBucket]);
  const vacuumBucket = React.useMemo(() => buildStationBucket("VACUUM"), [buildStationBucket]);
  const sandingBucket = React.useMemo(() => buildStationBucket("SANDING"), [buildStationBucket]);
  const paintBucket = React.useMemo(() => buildStationBucket("PAINT"), [buildStationBucket]);
  const glassBucket = React.useMemo(() => buildStationBucket("GLASS"), [buildStationBucket]);
  const assmBucket = React.useMemo(() => buildStationBucket("ASSM"), [buildStationBucket]);
  const qcBucket = React.useMemo(() => buildStationBucket("QC_PACK"), [buildStationBucket]);
  const loadBucket = React.useMemo(() => buildStationBucket("LOAD"), [buildStationBucket]);
  const instBucket = React.useMemo(() => buildStationBucket("INST"), [buildStationBucket]);

  const directToAssmPieces = React.useMemo(
    () => analyzedPieces.filter((p) => p.isDirectToAssm),
    [analyzedPieces],
  );
  const directToAssmCount = React.useMemo(
    () => directToAssmPieces.reduce((sum, p) => sum + p.qty, 0),
    [directToAssmPieces],
  );

  // تعیین شاخه‌های فعال و نمایشی سطح ۳
  const visibleBranches = React.useMemo(() => {
    const branches: Array<{
      id: string;
      label: string;
      subtitle: string;
      kind: "stations" | "direct";
      stations?: StationBucket[];
    }> = [];

    const hasStationInOrder = (code: string, bucket: StationBucket) =>
      bucket.totalPieces > 0 || orderRoute.includes(code) || bucket.collaborators.length > 0;

    if (showAllWorkshopStations || hasStationInOrder("VENEER_PRESS", veneerBucket)) {
      branches.push({
        id: "veneer",
        label: "شاخه پرس روکش",
        subtitle: "چسباندن روکش طبیعی و گرم",
        kind: "stations",
        stations: [veneerBucket],
      });
    }

    if (showAllWorkshopStations || hasStationInOrder("EDGE", edgeBucket)) {
      branches.push({
        id: "edge",
        label: "شاخه بدنه و نوار لبه",
        subtitle:
          edgeBucket.skipCncCount > 0
            ? `${toFa(edgeBucket.skipCncCount)} قطعه مستقیم به مونتاژ`
            : "پوشش لبه‌ها با نوار",
        kind: "stations",
        stations: [edgeBucket],
      });
    }

    const cncGroupStations: StationBucket[] = [cncBucket];
    if (
      showAllWorkshopStations ||
      hasStationInOrder("DRILL", drillBucket) ||
      workstationByCode.has("DRILL")
    ) {
      if (showAllWorkshopStations || hasStationInOrder("DRILL", drillBucket)) {
        cncGroupStations.push(drillBucket);
      }
    }
    if (
      showAllWorkshopStations ||
      hasStationInOrder("MITER", miterBucket) ||
      workstationByCode.has("MITER")
    ) {
      if (showAllWorkshopStations || hasStationInOrder("MITER", miterBucket)) {
        cncGroupStations.push(miterBucket);
      }
    }
    if (
      showAllWorkshopStations ||
      cncGroupStations.some((b) => hasStationInOrder(b.code, b))
    ) {
      branches.push({
        id: "cnc",
        label: "شاخه ابزارزنی و سوراخ‌کاری",
        subtitle:
          cncBucket.totalPieces > 0
            ? `${toFa(cncBucket.totalPieces)} قطعه ابزار و قوس`
            : "حکاکی، سوراخ‌کاری و فارسی‌بر",
        kind: "stations",
        stations: cncGroupStations,
      });
    }

    if (
      showAllWorkshopStations ||
      hasStationInOrder("GLUE", glueBucket) ||
      hasStationInOrder("VACUUM", vacuumBucket)
    ) {
      branches.push({
        id: "vacuum",
        label: "شاخه چسب و پرس وکیوم",
        subtitle: "پاشش چسب و روکش وکیوم",
        kind: "stations",
        stations: [glueBucket, vacuumBucket],
      });
    }

    if (
      showAllWorkshopStations ||
      hasStationInOrder("SANDING", sandingBucket) ||
      hasStationInOrder("PAINT", paintBucket)
    ) {
      branches.push({
        id: "paint",
        label: "شاخه سنباده و رنگ‌کاری",
        subtitle: "صاف‌کاری و رنگ نهایی",
        kind: "stations",
        stations: [sandingBucket, paintBucket],
      });
    }

    if (showAllWorkshopStations || hasStationInOrder("GLASS", glassBucket)) {
      branches.push({
        id: "glass",
        label: "شاخه شیشه و آلومینیوم",
        subtitle: "ساخت قاب آلومینیومی و شیشه",
        kind: "stations",
        stations: [glassBucket],
      });
    }

    if (directToAssmCount > 0) {
      branches.push({
        id: "direct",
        label: "شاخه مسیر مستقیم",
        subtitle: "قطعات ساده بدون نوار و ابزار",
        kind: "direct",
      });
    }

    if (branches.length === 0) {
      branches.push(
        {
          id: "edge",
          label: "شاخه بدنه و نوار لبه",
          subtitle: "پوشش لبه‌ها با نوار",
          kind: "stations",
          stations: [edgeBucket],
        },
        {
          id: "cnc",
          label: "شاخه ابزارزنی و سوراخ‌کاری",
          subtitle: "حکاکی، سوراخ‌کاری و فارسی‌بر",
          kind: "stations",
          stations: [cncBucket],
        },
      );
    }

    return branches;
  }, [
    showAllWorkshopStations,
    orderRoute,
    veneerBucket,
    edgeBucket,
    cncBucket,
    drillBucket,
    miterBucket,
    glueBucket,
    vacuumBucket,
    sandingBucket,
    paintBucket,
    glassBucket,
    directToAssmCount,
    workstationByCode,
  ]);

  const showInstStation =
    showAllWorkshopStations ||
    orderRoute.includes("INST") ||
    instBucket.totalPieces > 0 ||
    instBucket.collaborators.length > 0;

  // همگام‌سازی مقادیر پیش‌نویس درصد مشارکت هنگام انتخاب ایستگاه در بازرس
  const inspectedStationCode =
    inspector?.kind === "station" ? inspector.stationCode : null;

  const inspectedStationBucket = React.useMemo(() => {
    if (!inspectedStationCode) return null;
    return buildStationBucket(inspectedStationCode);
  }, [inspectedStationCode, buildStationBucket]);

  React.useEffect(() => {
    if (!inspectedStationBucket) {
      setShareDrafts((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }
    const activeCollabs = inspectedStationBucket.collaborators.filter(
      (c) => c.status === "ACTIVE",
    );
    const next: Record<string, number> = {};
    for (const c of activeCollabs) {
      const val =
        typeof c.sharePercent === "number"
          ? c.sharePercent
          : typeof c.effectiveSharePercent === "number"
          ? c.effectiveSharePercent
          : Math.round((100 / Math.max(1, activeCollabs.length)) * 100) / 100;
      next[c.userId] = Math.round(val);
    }
    setShareDrafts((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
  }, [inspectedStationBucket]);

  // میوتیشن‌های مشارکت روی سفارش
  const invalidateCollaborators = () => {
    queryClient.invalidateQueries({
      queryKey: ["tree-map-collaborators", selectedOrderId],
    });
    queryClient.invalidateQueries({ queryKey: ["order-collaborators"] });
  };

  const applyTeamMutation = useMutation({
    mutationFn: ({ orderId, stationCode }: { orderId: string; stationCode: string }) =>
      applyStationTeamToOrder(orderId, stationCode),
    onSuccess: (res) => {
      invalidateCollaborators();
      toast({
        title: "تیم ایستگاه روی سفارش اعمال شد",
        description: `${toFa(res.collaborators?.length ?? 0)} نفر برای این ایستگاه فعال شدند.`,
      });
    },
    onError: (err: Error) =>
      toast({
        title: "اعمال تیم ایستگاه ناموفق بود",
        description: err.message,
        variant: "destructive",
      }),
  });

  const joinMutation = useMutation({
    mutationFn: (payload: {
      productionOrderId: string;
      stationCode: string;
      helperUserId: string;
      role: "LEAD" | "HELPER";
    }) => joinOrderCollaboration(payload),
    onSuccess: () => {
      invalidateCollaborators();
      setAddHelperUserId("");
      toast({ title: "همکار جدید به این ایستگاه اضافه شد" });
    },
    onError: (err: Error) =>
      toast({
        title: "افزودن همکار ناموفق بود",
        description: err.message,
        variant: "destructive",
      }),
  });

  const finishMutation = useMutation({
    mutationFn: (collabId: string) => finishOrderCollaboration(collabId),
    onSuccess: () => {
      invalidateCollaborators();
      toast({ title: "مشارکت همکار پایان یافت" });
    },
    onError: (err: Error) =>
      toast({
        title: "خطا در بستن مشارکت",
        description: err.message,
        variant: "destructive",
      }),
  });

  const saveSharesMutation = useMutation({
    mutationFn: (payload: {
      productionOrderId: string;
      stationCode: string;
      shares: Array<{ userId: string; sharePercent: number }>;
    }) => updateCollaborationShares(payload),
    onSuccess: () => {
      invalidateCollaborators();
      toast({
        title: "درصد مشارکت ذخیره شد",
        description: "سهم هر همکار در این ایستگاه با موفقیت ثبت گردید.",
      });
    },
    onError: (err: Error) =>
      toast({
        title: "ذخیره درصد مشارکت ناموفق بود",
        description: err.message,
        variant: "destructive",
      }),
  });

  const handleEqualSplit = () => {
    const userIds = Object.keys(shareDrafts);
    if (userIds.length === 0) return;
    const base = Math.floor(100 / userIds.length);
    const remainder = 100 - base * userIds.length;
    const next: Record<string, number> = {};
    userIds.forEach((uid, idx) => {
      next[uid] = base + (idx < remainder ? 1 : 0);
    });
    setShareDrafts(next);
  };

  const inspectedSheet = React.useMemo(() => {
    if (inspector?.kind !== "sheet") return null;
    return sheetGroups.find((g) => g.id === inspector.sheetId) ?? null;
  }, [inspector, sheetGroups]);

  const activeShareSum = Object.values(shareDrafts).reduce((a, b) => a + (Number(b) || 0), 0);

  const buildTabletHref = (stationCode: string) => {
    if (!selectedOrder) return `/admin/wood-industry/station?station=${encodeURIComponent(stationCode)}`;
    if (stationWorkHref) {
      return stationWorkHref({
        orderId: selectedOrder.id,
        orderCode: selectedOrder.code,
        stationCode,
      });
    }
    return `/admin/wood-industry/station?station=${encodeURIComponent(stationCode)}&order=${encodeURIComponent(selectedOrder.code)}`;
  };

  // ───────── حالت خالی وقتی هیچ سفارشی ثبت نشده ─────────
  if (orders.length === 0) {
    return (
      <div dir="rtl" className="space-y-4">
        <ProdCard padding="lg" className="text-center">
          <div className="mx-auto max-w-4xl space-y-5">
            <ProdEmptyState
              title="هنوز سفارش فعالی در خط تولید کارگاه نیست"
              description="وقتی اولین سفارش ساخت را ثبت کنید، مسیر کامل کارگاه از برش ورق تا پرس روکش، نوار لبه، حکاکی، وکیوم، رنگ‌کاری، مونتاژ و تحویل همین‌جا به شکل نقشه زنده نمایش داده می‌شود."
              className="border-0 py-4"
            />

            {/* پیش‌نمایش همه ۱۵ ایستگاه کارگاه */}
            <div className="rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-4 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
              <p className="mb-3 text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                پیش‌نمایش ایستگاه‌های کارگاه شما
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {WORKSHOP_STATION_REGISTRY.map((meta, idx) => {
                  const ws = workstationByCode.get(meta.code);
                  const staffCount = ws?.teamMembers?.filter((m) => m.isActive !== false).length ?? 0;
                  return (
                    <React.Fragment key={meta.code}>
                      <div className="inline-flex items-center gap-1.5 rounded-[12px] border border-black/[0.08] bg-white px-2.5 py-1.5 dark:border-white/[0.12] dark:bg-[#1c1c1e]">
                        <StationChip code={meta.code} size="sm" />
                        {staffCount > 0 && (
                          <span className="text-[12px] font-semibold text-[#6e6e73] dark:text-[#a1a1a6]">
                            {toFa(staffCount)} نفر
                          </span>
                        )}
                      </div>
                      {idx < WORKSHOP_STATION_REGISTRY.length - 1 && (
                        <ArrowLeft className="size-4 shrink-0 text-[#6e6e73]" />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {onOpenNewOrder && (
                <BigActionButton size="lg" onClick={onOpenNewOrder}>
                  <Plus className="size-4" />
                  ثبت اولین سفارش ساخت
                </BigActionButton>
              )}
              {onOpenWorkstations && (
                <BigActionButton
                  size="lg"
                  variant="secondary"
                  onClick={() => onOpenWorkstations()}
                >
                  <Users className="size-4" />
                  معرفی نیروی ایستگاه‌ها
                </BigActionButton>
              )}
            </div>
          </div>
        </ProdCard>
      </div>
    );
  }

  // رندر کارت هر ایستگاه داخل درخت تولید
  const renderStationCard = (bucket: StationBucket, compact = false) => {
    const { meta, tone, Icon } = getStationVisual(bucket.code);
    const isSelected =
      inspector?.kind === "station" && inspector.stationCode === bucket.code;
    const activeCollabs = bucket.collaborators.filter((c) => c.status === "ACTIVE");
    const pct =
      bucket.totalPieces > 0
        ? Math.round((bucket.completedPieces / bucket.totalPieces) * 100)
        : 0;

    return (
      <button
        key={bucket.code}
        type="button"
        data-testid={`station-node-${bucket.code}`}
        onClick={() =>
          setInspector(
            isSelected ? null : { kind: "station", stationCode: bucket.code },
          )
        }
        className={cn(
          "group min-h-[56px] w-full rounded-[16px] border text-right transition-colors",
          "bg-white hover:border-[#007aff]/50 dark:bg-[#1c1c1e]",
          compact ? "p-3.5" : "p-4",
          isSelected
            ? "border-[#007aff] ring-2 ring-[#007aff]/20"
            : bucket.totalPieces > 0
            ? cn("border-black/[0.08] dark:border-white/[0.12]", tone.border)
            : "border-dashed border-black/[0.12] opacity-85 hover:opacity-100 dark:border-white/[0.16]",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <div
              className={cn(
                "flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border",
                tone.badge,
              )}
            >
              <Icon className="size-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                  {bucket.title}
                </span>
                <StationChip code={bucket.code} short showIcon={false} size="sm" />
              </div>
              <p className="mt-1 text-[12px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
                {meta.helpFa}
              </p>
            </div>
          </div>

          <span
            className={cn(
              "shrink-0 rounded-[12px] border px-2.5 py-1 font-mono text-[12px] font-bold tabular-nums",
              bucket.totalPieces > 0
                ? tone.badge
                : "border-black/[0.08] bg-[#f5f5f7] text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]",
            )}
          >
            {toFa(bucket.totalPieces)} قطعه
          </span>
        </div>

        {/* آمار پیشرفت قطعات این ایستگاه */}
        {bucket.totalPieces > 0 && (
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[#6e6e73] dark:text-[#a1a1a6]">
                آماده‌شده:{" "}
                <strong className="font-mono text-[#248a3d] dark:text-[#4cd964]">
                  {toFa(bucket.completedPieces)}
                </strong>{" "}
                از <strong className="font-mono">{toFa(bucket.totalPieces)}</strong>
              </span>
              <span className="font-mono font-bold text-[#1d1d1f] dark:text-white">
                {toFa(pct)}٪
              </span>
            </div>
            <Progress value={pct} className="h-2 bg-black/[0.06] dark:bg-white/[0.1]" />
          </div>
        )}

        {/* نکته اختصاصی نوارکاری: قطعات مستقیم به مونتاژ */}
        {bucket.code === "EDGE" && bucket.skipCncCount > 0 && (
          <div className="mt-2.5 rounded-[12px] bg-[#007aff]/10 px-2.5 py-1.5 text-[12px] font-medium text-[#005ecb] dark:text-[#66b0ff]">
            {toFa(bucket.skipCncCount)} قطعه مستقیم به مونتاژ می‌رود
          </div>
        )}

        {/* دلایل ابزارزنی روی کارت CNC */}
        {bucket.code === "CNC" && bucket.cncReasonsSummary.length > 0 && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {bucket.cncReasonsSummary.map((reason) => (
              <span
                key={reason}
                className="rounded-[10px] border border-[#7c3aed]/20 bg-[#7c3aed]/10 px-2 py-0.5 text-[12px] font-medium text-[#6d28d9] dark:text-[#c4b5fd]"
              >
                {reason}
              </span>
            ))}
          </div>
        )}

        {/* نمایش زنده همکاران مشارکت‌کننده و درصد سهم */}
        {activeCollabs.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
            <Users className="size-3.5 text-[#6e6e73]" />
            {activeCollabs.map((c) => {
              const share = Math.round(
                typeof c.sharePercent === "number"
                  ? c.sharePercent
                  : c.effectiveSharePercent ?? 0,
              );
              return (
                <span
                  key={c.id}
                  className="inline-flex items-center gap-1 rounded-[12px] border border-[#248a3d]/20 bg-[#248a3d]/10 px-2.5 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]"
                >
                  <span>{c.operatorName}</span>
                  <span className="font-mono font-bold">{toFa(share)}٪</span>
                </span>
              );
            })}
          </div>
        ) : bucket.defaultTeam.length > 0 ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-black/[0.06] pt-2.5 dark:border-white/[0.08]">
            <UserCheck className="size-3.5 text-[#6e6e73]" />
            <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">تیم ایستگاه:</span>
            {bucket.defaultTeam.slice(0, 3).map((m) => (
              <span
                key={m.userId}
                className="rounded-[12px] bg-[#f5f5f7] px-2.5 py-0.5 text-[12px] font-medium text-[#1d1d1f] dark:bg-[#2c2c2e] dark:text-[#f5f5f7]"
              >
                {m.fullName}
                {m.defaultSharePercent != null ? ` (${toFa(m.defaultSharePercent)}٪)` : ""}
              </span>
            ))}
          </div>
        ) : bucket.workstation?.assignedUserName ? (
          <div className="mt-2.5 flex items-center gap-1.5 border-t border-black/[0.06] pt-2 text-[12px] text-[#6e6e73] dark:border-white/[0.08] dark:text-[#a1a1a6]">
            <UserCheck className="size-3.5" />
            <span>مسئول: {bucket.workstation.assignedUserName}</span>
          </div>
        ) : null}
      </button>
    );
  };

  const customerLabel =
    selectedOrder?.customerName ||
    selectedOrder?.customer?.fullName ||
    "مشتری کارگاه";
  const progressPct = selectedOrder ? resolveOrderProgress(selectedOrder) : 0;

  return (
    <div dir="rtl" className="space-y-4 font-sans">
      {/* ───────── نوار انتخاب سفارش با کارت‌های لمسی + فیلتر ایستگاه‌ها ───────── */}
      <ProdSection
        title="نقشه زنده کارگاه"
        helper="روی هر سفارش بزنید تا ورق‌ها، مسیر قطعات و همکاران هر ایستگاه را ببینید."
        actions={
          <>
            {onOpenWorkstations && (
              <BigActionButton
                variant="secondary"
                onClick={() => onOpenWorkstations()}
              >
                <Users className="size-4 text-[#248a3d]" />
                تیم ایستگاه‌ها
              </BigActionButton>
            )}
            {onOpenKardoAi && (
              <BigActionButton
                variant="secondary"
                onClick={() => onOpenKardoAi(selectedOrderId)}
              >
                <Sparkles className="size-4 text-[#007aff]" />
                استودیو برش
              </BigActionButton>
            )}
            {onOpenNewOrder && (
              <BigActionButton variant="primary" onClick={onOpenNewOrder}>
                <Plus className="size-4" />
                سفارش جدید
              </BigActionButton>
            )}
            {onRefresh && (
              <BigActionButton
                variant="secondary"
                onClick={() => {
                  onRefresh();
                  void cuttingListQuery.refetch();
                  void orderDetailQuery.refetch();
                  void collaboratorsQuery.refetch();
                }}
                disabled={isRefreshing}
                aria-label="بروزرسانی نقشه درختی"
                title="بروزرسانی"
                className="w-11 px-0"
              >
                <RefreshCw className={cn("size-4", isRefreshing && "animate-spin")} />
              </BigActionButton>
            )}
          </>
        }
      >
        <div className="space-y-3">
          {/* جستجو و سوییچ نمایش ایستگاه‌ها */}
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {orders.length > 1 ? (
              <div className="relative flex-1 lg:max-w-sm">
                <Search className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#6e6e73]" />
                <Input
                  aria-label="جستجوی سفارش"
                  placeholder="جستجوی سفارش با کد یا نام مشتری..."
                  value={orderSearch}
                  onChange={(e) => setOrderSearch(e.target.value)}
                  className="h-11 rounded-[12px] border-black/[0.1] bg-[#f5f5f7] pr-9 text-[13px] text-[#1d1d1f] placeholder:text-[#6e6e73] dark:border-white/[0.12] dark:bg-[#2c2c2e] dark:text-white"
                />
              </div>
            ) : (
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#1d1d1f] dark:text-white">
                <GitBranch className="size-4 text-[#007aff]" />
                <span>سفارش انتخابی کارگاه</span>
              </div>
            )}

            {/* سوییچ فیلتر ایستگاه‌های فعال در مقابل کل ۱۵ ایستگاه کارگاه */}
            <div
              role="group"
              aria-label="فیلتر نمایش ایستگاه‌ها"
              className="inline-flex flex-wrap rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-1 dark:border-white/[0.12] dark:bg-[#2c2c2e]"
            >
              <button
                type="button"
                aria-pressed={!showAllWorkshopStations}
                onClick={() => setShowAllWorkshopStations(false)}
                className={cn(
                  "min-h-[44px] rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors",
                  !showAllWorkshopStations
                    ? "bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                ایستگاه‌های فعال این سفارش
              </button>
              <button
                type="button"
                aria-pressed={showAllWorkshopStations}
                onClick={() => setShowAllWorkshopStations(true)}
                className={cn(
                  "min-h-[44px] rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors",
                  showAllWorkshopStations
                    ? "bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-white"
                    : "text-[#6e6e73] hover:text-[#1d1d1f] dark:text-[#a1a1a6] dark:hover:text-white",
                )}
              >
                همه ایستگاه‌های کارگاه (وکیوم، پرس روکش، رنگ، سی‌ان‌سی)
              </button>
            </div>
          </div>

          {/* کارت‌های لمسی انتخاب سفارش */}
          {filteredOrders.length === 0 ? (
            <ProdCard padding="md" className="bg-[#f5f5f7] text-center dark:bg-[#2c2c2e]">
              <p className="text-[13px] text-[#6e6e73] dark:text-[#a1a1a6]">
                سفارشی با این عبارت پیدا نشد.
              </p>
              <BigActionButton
                variant="secondary"
                onClick={() => setOrderSearch("")}
                className="mt-2"
              >
                نمایش همه سفارش‌ها
              </BigActionButton>
            </ProdCard>
          ) : (
            <div
              role="list"
              aria-label="فهرست سفارش‌های کارگاه"
              className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
            >
              {filteredOrders.map((ord) => {
                const isSelected = ord.id === selectedOrderId;
                const ordPct = resolveOrderProgress(ord);
                const ordCustomer =
                  ord.customerName || ord.customer?.fullName || "مشتری کارگاه";
                return (
                  <ProdCard
                    key={ord.id}
                    role="button"
                    tabIndex={0}
                    interactive
                    padding="sm"
                    data-testid={`order-picker-card-${ord.id}`}
                    aria-pressed={isSelected}
                    onClick={() => handleSelectOrder(ord.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectOrder(ord.id);
                      }
                    }}
                    className={cn(
                      "flex min-h-[56px] flex-col justify-between gap-2 text-right",
                      isSelected
                        ? "border-[#007aff] bg-[#007aff]/[0.06] ring-2 ring-[#007aff]/20 dark:bg-[#007aff]/15"
                        : "border-black/[0.08] bg-[#f5f5f7]/60 dark:border-white/[0.12] dark:bg-[#2c2c2e]/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                        {ord.code}
                      </span>
                      <span
                        className={cn(
                          "rounded-[10px] px-2 py-0.5 font-mono text-[12px] font-bold tabular-nums",
                          isSelected
                            ? "bg-[#007aff] text-white"
                            : "bg-white text-[#1d1d1f] dark:bg-[#1c1c1e] dark:text-white",
                        )}
                      >
                        {toFa(ordPct)}٪
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-medium text-[#6e6e73] dark:text-[#d1d1d6]">
                        {ordCustomer}
                      </span>
                      {ord.currentStage ? (
                        <StationChip code={ord.currentStage} short size="sm" />
                      ) : null}
                    </div>
                  </ProdCard>
                );
              })}
            </div>
          )}
        </div>
      </ProdSection>

      {/* ───────── بدنه اصلی: نقشه درختی + پنل بازرس جانبی ───────── */}
      <div
        className={cn(
          "grid grid-cols-1 gap-4",
          inspector ? "xl:grid-cols-[minmax(0,1fr)_420px]" : "grid-cols-1",
        )}
      >
        {/* ستون نقشه درختی ۴ سطحی */}
        <div className="space-y-4">
          {/* ═══ سطح ۱: گره ریشه سفارش ═══ */}
          <ProdCard
            data-testid="tree-root-order"
            padding="md"
            className="border-[#007aff]/30 bg-white dark:bg-[#1c1c1e]"
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-[12px] bg-[#007aff] px-3 py-1 font-mono text-[13px] font-bold text-white">
                    {selectedOrder?.code}
                  </span>
                  <h2 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                    {selectedOrder?.projectTitle ||
                      selectedOrder?.productName ||
                      "سفارش ساخت کارگاهی"}
                  </h2>
                  <span className="text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                    ({customerLabel})
                  </span>
                  {lockedNestingPlan && (
                    <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#248a3d]/25 bg-[#248a3d]/10 px-2.5 py-1 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                      <Lock className="size-3.5" />
                      نقشه برش قفل‌شده
                    </span>
                  )}
                  {selectedOrder?.isDelayed && (
                    <span className="inline-flex items-center gap-1 rounded-[12px] border border-[#b25000]/25 bg-[#b25000]/10 px-2.5 py-1 text-[12px] font-semibold text-[#9c4500] dark:text-[#ffb340]">
                      <AlertTriangle className="size-3.5" />
                      دارای تأخیر
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <StatPill
                    label="ورق برش"
                    value={`${toFa(totalSheetCount)} ورق`}
                    tone="amber"
                  />
                  <StatPill
                    label="تعداد قطعه"
                    value={
                      selectedOrder?.piecesDone != null
                        ? `${toFa(selectedOrder.piecesDone)} از ${toFa(totalPieceCount)}`
                        : `${toFa(totalPieceCount)} قطعه`
                    }
                    tone="primary"
                  />
                  {selectedOrder?.dueDate && (
                    <StatPill
                      label="موعد تحویل"
                      value={faDate(selectedOrder.dueDate)}
                      tone="neutral"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="w-40 space-y-1.5 text-left">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-[#6e6e73] dark:text-[#a1a1a6]">پیشرفت کل</span>
                    <span className="font-mono font-bold text-[#007aff]">
                      {toFa(progressPct)}٪
                    </span>
                  </div>
                  <Progress value={progressPct} className="h-2 bg-black/[0.06] dark:bg-white/[0.1]" />
                </div>
                {selectedOrder && (
                  <OrderWorkshopPdfButtons
                    orderId={selectedOrder.id}
                    orderCode={selectedOrder.code}
                    variant="light"
                    size="md"
                  />
                )}
                {selectedOrder && (
                  <BigActionButton
                    variant={hasOrderShortage ? "danger" : "secondary"}
                    onClick={() => setShortageDialogOpen(true)}
                  >
                    <PackagePlus className="size-4" />
                    وضعیت مواد و تأمین کسری
                  </BigActionButton>
                )}
                {onOpenDossier && selectedOrder && (
                  <BigActionButton
                    variant="secondary"
                    onClick={() => onOpenDossier(selectedOrder.id)}
                  >
                    <FileText className="size-4" />
                    پرونده سفارش
                  </BigActionButton>
                )}
              </div>
            </div>
          </ProdCard>

          <div className="flex justify-center" aria-hidden="true">
            <ArrowDown className="size-5 text-[#6e6e73]" />
          </div>

          {/* ═══ سطح ۲: ورق‌های برش قابل کلیک ═══ */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#b25000]/15 font-mono text-[13px] font-bold text-[#9c4500] dark:text-[#ffb340]">
                  ۱
                </span>
                <h3 className="text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                  ورق‌های برش این سفارش
                </h3>
                <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  (روی هر ورق بزنید تا نقشه و قطعات آن را ببینید)
                </span>
              </div>
              <StatPill
                label="جمع ورق‌ها"
                value={`${toFa(totalSheetCount)} ورق · ${toFa(totalPieceCount)} قطعه`}
                tone="neutral"
              />
            </div>

            {cuttingListQuery.isLoading ? (
              <ProdCard className="p-6 text-center text-[13px] text-[#6e6e73]">
                در حال خواندن ورق‌ها و قطعات سفارش...
              </ProdCard>
            ) : sheetGroups.length === 0 ? (
              <ProdCard className="border-dashed bg-[#f5f5f7] p-5 text-center text-[13px] text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#a1a1a6]">
                هنوز لیست قطعات یا نقشه برشی برای این سفارش ثبت نشده است.
              </ProdCard>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {sheetGroups.map((group) => {
                  const isSelected =
                    inspector?.kind === "sheet" && inspector.sheetId === group.id;
                  return (
                    <button
                      key={group.id}
                      type="button"
                      data-testid={`sheet-node-${group.id}`}
                      onClick={() => {
                        setActiveSheetLayoutIdx(0);
                        setInspector(
                          isSelected ? null : { kind: "sheet", sheetId: group.id },
                        );
                      }}
                      className={cn(
                        "min-h-[56px] rounded-[16px] border p-4 text-right transition-colors",
                        "bg-white hover:border-[#007aff]/50 dark:bg-[#1c1c1e]",
                        isSelected
                          ? "border-[#b25000] ring-2 ring-[#b25000]/20"
                          : "border-black/[0.08] dark:border-white/[0.12]",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Layers className="size-4 shrink-0 text-[#b25000]" />
                            <span className="truncate text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                              {group.materialName}
                            </span>
                          </div>
                          <p className="mt-1 font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                            ضخامت {toFa(group.thicknessMm)} میل · سایز{" "}
                            {toFa(group.sheetWidthMm)}×{toFa(group.sheetHeightMm)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-[12px] border border-[#b25000]/25 bg-[#b25000]/10 px-2.5 py-1 font-mono text-[12px] font-bold text-[#9c4500] dark:text-[#ffb340]">
                          {toFa(group.sheetCount)} ورق
                        </span>
                      </div>

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-2.5 text-[12px] dark:border-white/[0.08]">
                        <span className="font-semibold text-[#1d1d1f] dark:text-white">
                          {toFa(group.pieceCount)} قطعه
                        </span>
                        <div className="flex items-center gap-2">
                          {group.yieldPercent != null && (
                            <span className="rounded-[10px] bg-[#248a3d]/10 px-2 py-0.5 font-mono text-[12px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                              بهره‌وری {toFa(group.yieldPercent)}٪
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 font-semibold text-[#007aff]">
                            <Eye className="size-3.5" />
                            مشاهده
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          <div className="flex justify-center" aria-hidden="true">
            <ArrowDown className="size-5 text-[#6e6e73]" />
          </div>

          {/* ═══ سطح ۳: درخت چندشاخه هوشمند ایستگاه‌های تولید ═══ */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#007aff]/15 font-mono text-[13px] font-bold text-[#007aff]">
                  ۲
                </span>
                <h3 className="text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                  مسیر واقعی ایستگاه‌های کارگاه
                </h3>
                <span className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                  (روی هر ایستگاه بزنید تا قطعات و درصد مشارکت تیم آن را تنظیم کنید)
                </span>
              </div>
            </div>

            {/* گره مرکزی شروع: برش ورق */}
            <div className="mx-auto max-w-md">{renderStationCard(sawBucket)}</div>

            {/* منحنی‌های SVG انشعاب */}
            <BranchCurvesSvg branchCount={visibleBranches.length} direction="fanout" />

            {/* شاخه‌های موازی */}
            <div
              className={cn(
                "grid grid-cols-1 gap-3",
                visibleBranches.length === 2 && "md:grid-cols-2",
                visibleBranches.length === 3 && "md:grid-cols-3",
                visibleBranches.length >= 4 && "md:grid-cols-2 lg:grid-cols-4",
              )}
            >
              {visibleBranches.map((branch) => {
                if (branch.kind === "direct") {
                  const isDirectSelected = inspector?.kind === "direct";
                  return (
                    <div
                      key={branch.id}
                      className="flex flex-col gap-2 rounded-[16px] border border-dashed border-[#248a3d]/35 bg-[#248a3d]/[0.05] p-3"
                    >
                      <div className="px-1">
                        <div className="text-[13px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                          {branch.label}
                        </div>
                        <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {branch.subtitle}
                        </div>
                      </div>
                      <button
                        type="button"
                        data-testid="direct-branch-node"
                        onClick={() =>
                          setInspector(isDirectSelected ? null : { kind: "direct" })
                        }
                        className={cn(
                          "min-h-[56px] w-full rounded-[16px] border p-3.5 text-right transition-colors",
                          "bg-white hover:border-[#248a3d] dark:bg-[#1c1c1e]",
                          isDirectSelected
                            ? "border-[#248a3d] ring-2 ring-[#248a3d]/20"
                            : "border-black/[0.08] dark:border-white/[0.12]",
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[14px] font-semibold text-[#1d1d1f] dark:text-white">
                            مستقیم از برش به مونتاژ
                          </span>
                          <span className="rounded-[12px] bg-[#248a3d]/10 px-2.5 py-1 font-mono text-[12px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                            {toFa(directToAssmCount)} قطعه
                          </span>
                        </div>
                        <p className="mt-1.5 text-[12px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
                          این قطعات بدون نوار لبه و حکاکی هستند و مستقیم تحویل مونتاژ می‌شوند.
                        </p>
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={branch.id}
                    className="flex flex-col gap-2.5 rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-3 dark:border-white/[0.12] dark:bg-[#2c2c2e]/60"
                  >
                    <div className="px-1">
                      <div className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                        {branch.label}
                      </div>
                      <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {branch.subtitle}
                      </div>
                    </div>
                    <div className="space-y-2.5">
                      {(branch.stations ?? []).map((stBucket, stIdx) => (
                        <React.Fragment key={stBucket.code}>
                          {stIdx > 0 && (
                            <div className="flex justify-center" aria-hidden="true">
                              <ArrowDown className="size-4 text-[#6e6e73]" />
                            </div>
                          )}
                          {renderStationCard(stBucket, true)}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* منحنی‌های SVG همگرایی به مونتاژ */}
            <BranchCurvesSvg branchCount={visibleBranches.length} direction="converge" />
          </section>

          {/* ═══ سطح ۴: همگرایی نهایی (مونتاژ ← بسته‌بندی ← بارگیری ← نصب) ═══ */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 px-1">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#248a3d]/15 font-mono text-[13px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                ۳
              </span>
              <h3 className="text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                تجمع نهایی، بسته‌بندی و تحویل
              </h3>
            </div>

            <div
              className={cn(
                "grid grid-cols-1 items-stretch gap-3",
                showInstStation
                  ? "md:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr]"
                  : "md:grid-cols-[1fr_auto_1fr_auto_1fr]",
              )}
            >
              {renderStationCard(assmBucket)}
              <div className="hidden items-center justify-center md:flex" aria-hidden="true">
                <ArrowLeft className="size-5 text-[#6e6e73]" />
              </div>
              {renderStationCard(qcBucket)}
              <div className="hidden items-center justify-center md:flex" aria-hidden="true">
                <ArrowLeft className="size-5 text-[#6e6e73]" />
              </div>
              {renderStationCard(loadBucket)}
              {showInstStation && (
                <>
                  <div className="hidden items-center justify-center md:flex" aria-hidden="true">
                    <ArrowLeft className="size-5 text-[#6e6e73]" />
                  </div>
                  {renderStationCard(instBucket)}
                </>
              )}
            </div>
          </section>
        </div>

        {/* ───────── پنل بازرس هوشمند (ورق / ایستگاه / مسیر مستقیم) ───────── */}
        {inspector && (
          <ProdCard
            data-testid="tree-inspector-panel"
            padding="md"
            className="h-fit border-black/[0.12] xl:sticky xl:top-4 dark:border-white/[0.16]"
          >
            {/* بازرس ورق برش */}
            {inspector.kind === "sheet" && inspectedSheet && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-black/[0.08] pb-3 dark:border-white/[0.1]">
                  <div>
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#b25000] dark:text-[#ffb340]">
                      <Layers className="size-4" />
                      جزئیات ورق برش
                    </div>
                    <h4 className="mt-1 text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                      {inspectedSheet.materialName}
                    </h4>
                    <p className="mt-0.5 font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      {toFa(inspectedSheet.sheetCount)} ورق · سایز{" "}
                      {toFa(inspectedSheet.sheetWidthMm)}×{toFa(inspectedSheet.sheetHeightMm)} میلی‌متر ·
                      ضخامت {toFa(inspectedSheet.thicknessMm)} میل
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="بستن پنل جزئیات"
                    onClick={() => setInspector(null)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-black/[0.08] text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:text-white dark:hover:bg-[#2c2c2e]"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* آمار سریع ورق */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[12px] bg-[#f5f5f7] p-2.5 dark:bg-[#2c2c2e]">
                    <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">تعداد ورق</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                      {toFa(inspectedSheet.sheetCount)}
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[#f5f5f7] p-2.5 dark:bg-[#2c2c2e]">
                    <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">تعداد قطعه</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                      {toFa(inspectedSheet.pieceCount)}
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[#f5f5f7] p-2.5 dark:bg-[#2c2c2e]">
                    <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">بهره‌وری</div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#248a3d] dark:text-[#4cd964]">
                      {inspectedSheet.yieldPercent != null
                        ? `${toFa(inspectedSheet.yieldPercent)}٪`
                        : "—"}
                    </div>
                  </div>
                </div>

                {/* پیش‌نمایش مینیاتوری ۲D چیدمان قفل‌شده */}
                {inspectedSheet.layouts.length > 0 && (
                  <div className="space-y-2">
                    {inspectedSheet.layouts.length > 1 && (
                      <div className="flex flex-wrap gap-1.5">
                        {inspectedSheet.layouts.map((sh, i) => (
                          <button
                            key={`layout-tab-${i}`}
                            type="button"
                            onClick={() => setActiveSheetLayoutIdx(i)}
                            className={cn(
                              "min-h-[44px] rounded-[12px] px-3 text-[13px] font-semibold transition-colors",
                              activeSheetLayoutIdx === i
                                ? "bg-[#007aff] text-white"
                                : "bg-[#f5f5f7] text-[#1d1d1f] hover:bg-black/[0.08] dark:bg-[#2c2c2e] dark:text-white",
                            )}
                          >
                            ورق {toFa(sh.sheetNumber ?? i + 1)}
                          </button>
                        ))}
                      </div>
                    )}
                    <MiniSheetLayoutSvg
                      sheet={
                        inspectedSheet.layouts[activeSheetLayoutIdx] ??
                        inspectedSheet.layouts[0]!
                      }
                    />
                  </div>
                )}

                {/* لیست قطعات برش‌خورده از این ورق */}
                <div className="space-y-2">
                  <h5 className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                    قطعات برش‌خورده از این ورق ({toFa(inspectedSheet.pieces.length)} ردیف)
                  </h5>
                  <div className="max-h-[380px] space-y-2 overflow-y-auto pl-1">
                    {inspectedSheet.pieces.map((piece) => (
                      <div
                        key={piece.item.id}
                        className="rounded-[12px] border border-black/[0.08] bg-[#f5f5f7] p-3 text-[13px] dark:border-white/[0.12] dark:bg-[#2c2c2e]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[#1d1d1f] dark:text-white">
                              {piece.item.partName}
                              {piece.qty > 1 && (
                                <span className="ms-1.5 font-mono text-[#007aff]">
                                  ×{toFa(piece.qty)}
                                </span>
                              )}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                              <span className="inline-flex items-center gap-1">
                                <QrCode className="size-3.5" />
                                {piece.item.barcode}
                              </span>
                              <span>
                                {toFa(piece.item.lengthMm)} × {toFa(piece.item.widthMm)} میلی‌متر
                              </span>
                            </div>
                          </div>
                          <StationChip
                            code={piece.currentStation}
                            short
                            size="sm"
                            className="shrink-0"
                          />
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          {piece.hasEdge ? (
                            <span className="rounded-[10px] bg-[#007aff]/10 px-2 py-0.5 text-[12px] font-semibold text-[#005ecb] dark:text-[#66b0ff]">
                              نوار: {piece.edgeLabels.join("، ") || "دارد"}
                            </span>
                          ) : (
                            <span className="rounded-[10px] bg-black/[0.06] px-2 py-0.5 text-[12px] text-[#6e6e73] dark:bg-white/[0.1] dark:text-[#a1a1a6]">
                              بدون نوار
                            </span>
                          )}

                          {piece.requiresCnc ? (
                            <span className="rounded-[10px] bg-[#7c3aed]/10 px-2 py-0.5 text-[12px] font-semibold text-[#6d28d9] dark:text-[#c4b5fd]">
                              CNC: {piece.cncReasons[0] || "دارد"}
                            </span>
                          ) : (
                            <span className="rounded-[10px] bg-[#248a3d]/10 px-2 py-0.5 text-[12px] font-semibold text-[#1d7232] dark:text-[#4cd964]">
                              بدون CNC
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* بازرس شاخه مسیر مستقیم */}
            {inspector.kind === "direct" && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-black/[0.08] pb-3 dark:border-white/[0.1]">
                  <div>
                    <div className="text-[13px] font-semibold text-[#248a3d] dark:text-[#4cd964]">
                      مسیر مستقیم (برش ← مونتاژ)
                    </div>
                    <h4 className="mt-1 text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                      قطعات بدون نوار و ابزار ({toFa(directToAssmCount)} قطعه)
                    </h4>
                  </div>
                  <button
                    type="button"
                    aria-label="بستن پنل جزئیات"
                    onClick={() => setInspector(null)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-black/[0.08] text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:text-white dark:hover:bg-[#2c2c2e]"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <div className="max-h-[420px] space-y-2 overflow-y-auto">
                  {directToAssmPieces.map((piece) => (
                    <div
                      key={piece.item.id}
                      className="rounded-[12px] border border-[#248a3d]/25 bg-[#248a3d]/[0.06] p-3 text-[13px]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#1d1d1f] dark:text-white">
                          {piece.item.partName} (×{toFa(piece.qty)})
                        </span>
                        <span className="font-mono text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                          {piece.item.barcode}
                        </span>
                      </div>
                      <div className="mt-1 text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                        {piece.item.materialType} · {toFa(piece.item.lengthMm)} ×{" "}
                        {toFa(piece.item.widthMm)} × {toFa(piece.item.thicknessMm)} میلی‌متر
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* بازرس ایستگاه تولید + مدیریت تیم و مشارکت روی سفارش */}
            {inspector.kind === "station" && inspectedStationBucket && (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 border-b border-black/[0.08] pb-3 dark:border-white/[0.1]">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StationChip code={inspectedStationBucket.code} size="sm" />
                      <span className="text-[12px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">
                        جزئیات ایستگاه
                      </span>
                    </div>
                    <h4 className="text-[16px] font-bold text-[#1d1d1f] dark:text-white">
                      {inspectedStationBucket.title}
                    </h4>
                    <p className="text-[12px] leading-relaxed text-[#6e6e73] dark:text-[#a1a1a6]">
                      {inspectedStationBucket.helpFa}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="بستن پنل جزئیات"
                    onClick={() => setInspector(null)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-black/[0.08] text-[#1d1d1f] transition-colors hover:bg-[#f5f5f7] dark:border-white/[0.12] dark:text-white dark:hover:bg-[#2c2c2e]"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                {/* آمار قطعات ایستگاه */}
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-[12px] bg-[#248a3d]/10 p-2.5">
                    <div className="text-[12px] text-[#1d7232] dark:text-[#4cd964]">
                      آماده‌شده
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#1d7232] dark:text-[#4cd964]">
                      {toFa(inspectedStationBucket.completedPieces)}
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[#007aff]/10 p-2.5">
                    <div className="text-[12px] text-[#005ecb] dark:text-[#66b0ff]">
                      در حال انجام
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#005ecb] dark:text-[#66b0ff]">
                      {toFa(inspectedStationBucket.inProgressPieces)}
                    </div>
                  </div>
                  <div className="rounded-[12px] bg-[#f5f5f7] p-2.5 dark:bg-[#2c2c2e]">
                    <div className="text-[12px] text-[#6e6e73] dark:text-[#a1a1a6]">
                      کل قطعات
                    </div>
                    <div className="mt-0.5 font-mono text-[15px] font-bold text-[#1d1d1f] dark:text-white">
                      {toFa(inspectedStationBucket.totalPieces)}
                    </div>
                  </div>
                </div>

                {/* دکمه‌های اقدام سریع مدیر */}
                <div className="flex flex-wrap gap-2">
                  <Link
                    href={buildTabletHref(inspectedStationBucket.code)}
                    className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-[12px] bg-[#007aff] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#0066d6]"
                  >
                    <Tablet className="size-4" />
                    باز کردن تبلت این ایستگاه
                  </Link>
                  {onOpenWorkstations && (
                    <BigActionButton
                      variant="secondary"
                      onClick={() => onOpenWorkstations(inspectedStationBucket.code)}
                    >
                      <Users className="size-4" />
                      مدیریت تیم ایستگاه
                    </BigActionButton>
                  )}
                </div>

                {/* بخش تیم ایستگاه و مشارکت در تولید روی این سفارش */}
                <div className="space-y-3 rounded-[16px] border border-black/[0.08] bg-[#f5f5f7] p-3.5 dark:border-white/[0.12] dark:bg-[#2c2c2e]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="flex items-center gap-1.5 text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                      <Sliders className="size-4 text-[#248a3d]" />
                      تیم و مشارکت روی این سفارش
                    </h5>
                    <BigActionButton
                      variant="secondary"
                      disabled={applyTeamMutation.isPending || !selectedOrderId}
                      onClick={() =>
                        applyTeamMutation.mutate({
                          orderId: selectedOrderId,
                          stationCode: inspectedStationBucket.code,
                        })
                      }
                      className="px-3"
                    >
                      <UserCheck className="size-4 text-[#248a3d]" />
                      اعمال تیم پیش‌فرض ایستگاه
                    </BigActionButton>
                  </div>

                  {/* لیست همکاران فعال این ایستگاه روی سفارش */}
                  {inspectedStationBucket.collaborators.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-black/[0.12] bg-white p-3 text-center text-[13px] leading-relaxed text-[#6e6e73] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-[#a1a1a6]">
                      هنوز همکار یا تیمی روی این سفارش در ایستگاه «{inspectedStationBucket.title}»
                      ثبت نشده است. می‌توانید تیم پیش‌فرض را اعمال کنید یا همکار اضافه کنید.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {inspectedStationBucket.collaborators.map((collab) => {
                        const isActive = collab.status === "ACTIVE";
                        const draftVal = shareDrafts[collab.userId] ?? 0;
                        return (
                          <div
                            key={collab.id}
                            className="rounded-[12px] border border-black/[0.08] bg-white p-3 dark:border-white/[0.12] dark:bg-[#1c1c1e]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                                  {collab.operatorName}
                                </span>
                                <span className="rounded-[10px] bg-[#f5f5f7] px-2 py-0.5 text-[12px] font-medium text-[#6e6e73] dark:bg-[#2c2c2e] dark:text-[#d1d1d6]">
                                  {collab.role === "LEAD" ? "سرپرست" : "همکار"}
                                </span>
                                {!isActive && (
                                  <span className="rounded-[10px] border border-black/[0.08] px-2 py-0.5 text-[12px] text-[#6e6e73] dark:border-white/[0.12]">
                                    پایان‌یافته
                                  </span>
                                )}
                              </div>
                              {isActive && (
                                <button
                                  type="button"
                                  onClick={() => finishMutation.mutate(collab.id)}
                                  className="min-h-[44px] rounded-[10px] px-2.5 text-[13px] font-semibold text-[#d70015] transition-colors hover:bg-[#d70015]/10"
                                >
                                  اتمام کار
                                </button>
                              )}
                            </div>

                            {isActive && (
                              <div className="mt-2.5 flex items-center gap-2.5">
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  step={1}
                                  aria-label={`درصد مشارکت ${collab.operatorName}`}
                                  value={draftVal}
                                  onChange={(e) =>
                                    setShareDrafts((prev) => ({
                                      ...prev,
                                      [collab.userId]: Number(e.target.value),
                                    }))
                                  }
                                  className="h-2 flex-1 accent-[#007aff]"
                                />
                                <Input
                                  type="number"
                                  min={0}
                                  max={100}
                                  value={draftVal}
                                  onChange={(e) =>
                                    setShareDrafts((prev) => ({
                                      ...prev,
                                      [collab.userId]: Math.max(
                                        0,
                                        Math.min(100, Number(e.target.value) || 0),
                                      ),
                                    }))
                                  }
                                  className="h-11 w-20 rounded-[12px] text-center font-mono text-[13px] font-bold"
                                />
                                <span className="text-[13px] font-bold text-[#6e6e73]">٪</span>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* کنترل ذخیره درصد مشارکت */}
                      {Object.keys(shareDrafts).length > 0 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span
                            className={cn(
                              "font-mono text-[13px] font-bold",
                              Math.abs(activeShareSum - 100) <= 0.5
                                ? "text-[#248a3d] dark:text-[#4cd964]"
                                : "text-[#d70015] dark:text-[#ff6961]",
                            )}
                          >
                            جمع سهم: {toFa(activeShareSum)}٪
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <BigActionButton
                              variant="secondary"
                              onClick={handleEqualSplit}
                            >
                              توزیع مساوی
                            </BigActionButton>
                            <BigActionButton
                              variant="success"
                              disabled={
                                saveSharesMutation.isPending ||
                                Math.abs(activeShareSum - 100) > 0.5
                              }
                              onClick={() =>
                                saveSharesMutation.mutate({
                                  productionOrderId: selectedOrderId,
                                  stationCode: inspectedStationBucket.code,
                                  shares: Object.entries(shareDrafts).map(
                                    ([userId, sharePercent]) => ({
                                      userId,
                                      sharePercent,
                                    }),
                                  ),
                                })
                              }
                            >
                              ذخیره درصد مشارکت
                            </BigActionButton>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* افزودن سریع همکار جدید به این ایستگاه */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-black/[0.08] pt-3 dark:border-white/[0.12]">
                    <select
                      aria-label="انتخاب همکار برای افزودن به ایستگاه"
                      value={addHelperUserId}
                      onChange={(e) => setAddHelperUserId(e.target.value)}
                      className="h-11 min-w-[140px] flex-1 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                    >
                      <option value="">افزودن همکار...</option>
                      {(operatorsQuery.data ?? []).map((op) => (
                        <option key={op.id} value={op.id}>
                          {op.fullName || op.username}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="نقش همکار"
                      value={addHelperRole}
                      onChange={(e) =>
                        setAddHelperRole(e.target.value as "LEAD" | "HELPER")
                      }
                      className="h-11 rounded-[12px] border border-black/[0.12] bg-white px-3 text-[13px] text-[#1d1d1f] dark:border-white/[0.14] dark:bg-[#1c1c1e] dark:text-white"
                    >
                      <option value="HELPER">همکار</option>
                      <option value="LEAD">سرپرست</option>
                    </select>
                    <BigActionButton
                      variant="primary"
                      disabled={!addHelperUserId || joinMutation.isPending}
                      onClick={() =>
                        joinMutation.mutate({
                          productionOrderId: selectedOrderId,
                          stationCode: inspectedStationBucket.code,
                          helperUserId: addHelperUserId,
                          role: addHelperRole,
                        })
                      }
                    >
                      <UserPlus className="size-4" />
                      افزودن
                    </BigActionButton>
                  </div>
                </div>

                {/* لیست قطعات اختصاص‌یافته به این ایستگاه */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h5 className="text-[13px] font-bold text-[#1d1d1f] dark:text-white">
                      قطعات این ایستگاه ({toFa(inspectedStationBucket.pieces.length)} ردیف)
                    </h5>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1 rounded-[7px] border border-black/[0.15] bg-white px-2 py-0.5 text-[#1d1d1f] dark:border-white/20 dark:bg-[#1c1c1e] dark:text-white">
                        <span className="size-2 rounded-full border border-slate-400 bg-white" />
                        بدون کار
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[7px] border border-[#16a34a]/50 bg-[#ecfdf3] px-2 py-0.5 text-[#14532d] dark:border-emerald-500/50 dark:bg-emerald-950/60 dark:text-emerald-200">
                        <span className="size-2 rounded-full bg-[#16a34a]" />
                        انجام شد
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[7px] border border-[#d70015]/50 bg-[#fff1f2] px-2 py-0.5 text-[#881337] dark:border-rose-500/50 dark:bg-rose-950/60 dark:text-rose-200">
                        <span className="size-2 rounded-full bg-[#d70015]" />
                        دارای ایراد
                      </span>
                    </div>
                  </div>

                  {/* توضیح علت ورود سفارش به بخش سی‌ان‌سی */}
                  {inspectedStationBucket.code === "CNC" && inspectedStationBucket.pieces.length > 0 && (
                    <div
                      data-testid="tree-map-cnc-why-banner"
                      className="rounded-[12px] border border-violet-500/30 bg-violet-500/[0.06] p-3 text-[12px] space-y-1.5 dark:border-violet-400/30 dark:bg-violet-950/30"
                    >
                      <div className="font-bold text-violet-800 dark:text-violet-200">
                        چرا این سفارش وارد سی‌ان‌سی شده است؟
                      </div>
                      <p className="text-[11.5px] text-[#4b5563] dark:text-[#d1d5db]">
                        از {toFa(totalPieceCount)} قطعه کل سفارش، {toFa(inspectedStationBucket.totalPieces)} قطعه نیازمند ماشین‌کاری CNC است.
                      </p>
                      {inspectedStationBucket.cncReasonsSummary.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {inspectedStationBucket.cncReasonsSummary.map((reason) => (
                            <span
                              key={reason}
                              className="rounded-[7px] border border-violet-500/25 bg-white px-2 py-0.5 text-[11px] font-medium text-violet-950 dark:bg-[#1c1c1e] dark:text-violet-100"
                            >
                              {reason}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {inspectedStationBucket.pieces.length === 0 ? (
                    <p className="rounded-[12px] border border-dashed border-black/[0.12] p-3 text-center text-[13px] text-[#6e6e73] dark:border-white/[0.14]">
                      قطعه‌ای از این سفارش از ایستگاه «{inspectedStationBucket.title}» عبور نمی‌کند.
                    </p>
                  ) : (
                    <div className="max-h-[340px] space-y-2 overflow-y-auto pl-1">
                      {inspectedStationBucket.pieces.map((piece) => {
                        const status = getPieceStatusAtStation(
                          piece,
                          inspectedStationBucket.code,
                        );
                        const defectiveCopy = Array.isArray(piece.item.pieceStatuses)
                          ? piece.item.pieceStatuses.find((ps: any) =>
                              isPieceStatusDefective({
                                status: ps?.status,
                                disposition: ps?.disposition,
                                defectReason: ps?.defectReason,
                              }),
                            )
                          : null;
                        const rowHasDefect =
                          Boolean(defectiveCopy) ||
                          isPieceStatusDefective({
                            status: piece.item.status,
                            disposition: (piece.item as any).disposition,
                            defectReason: (piece.item as any).defectReason,
                          });
                        const workState: PieceWorkVisualState = rowHasDefect
                          ? "DEFECT"
                          : status === "DONE"
                            ? "DONE"
                            : "UNTOUCHED";
                        const defectReasonText =
                          defectiveCopy?.defectReason ?? (piece.item as any).defectReason ?? null;
                        const cncDetail =
                          inspectedStationBucket.code === "CNC"
                            ? buildDetailedCncPieceInfo({
                                id: piece.item.id,
                                name: piece.item.partName,
                                barcode: piece.item.barcode,
                                material: piece.item.materialType,
                                width: piece.item.widthMm,
                                height: piece.item.lengthMm,
                                thickness: piece.item.thicknessMm,
                                grainDirection: piece.item.grainDirection,
                                snapshot: piece.item.designSnapshot,
                                notes: piece.item.notes,
                                cncReasons: piece.cncReasons,
                                requiresCnc: piece.requiresCnc,
                                fullRoute: piece.route,
                                edges: {
                                  top: piece.item.edgeL1,
                                  bottom: piece.item.edgeL2,
                                  left: piece.item.edgeW1,
                                  right: piece.item.edgeW2,
                                },
                              })
                            : null;
                        return (
                          <div
                            key={piece.item.id}
                            data-piece-work-state={workState}
                            className={cn(
                              "rounded-[12px] p-3 text-[13px] transition-colors space-y-1.5",
                              getPieceWorkCardClasses(workState),
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold">
                                {piece.item.partName}
                                {piece.qty > 1 ? ` (×${toFa(piece.qty)})` : ""}
                              </span>
                              <span
                                className={cn(
                                  "rounded-[8px] px-2.5 py-0.5 text-[11.5px] font-bold inline-flex items-center gap-1 shrink-0",
                                  getPieceWorkBadgeClasses(workState),
                                )}
                              >
                                {workState === "DONE" && <CheckCircle2 className="size-3.5" />}
                                {workState === "DEFECT" && <AlertTriangle className="size-3.5" />}
                                <span>{getPieceWorkLabelFa(workState)}</span>
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[12px] opacity-80">
                              <span>{piece.item.barcode}</span>
                              <span>
                                {toFa(piece.item.lengthMm)} × {toFa(piece.item.widthMm)}
                                {piece.item.thicknessMm ? ` × ${toFa(piece.item.thicknessMm)}` : ""} میلی‌متر
                              </span>
                              {piece.item.materialType && (
                                <span className="font-sans">· {piece.item.materialType}</span>
                              )}
                            </div>
                            {workState === "DEFECT" && defectReasonText && (
                              <div className="rounded-[8px] bg-[#d70015]/10 px-2 py-1 text-[11.5px] font-semibold text-[#9f1239] dark:text-rose-200">
                                ایراد: {formatDefectReasonFa(defectReasonText)}
                              </div>
                            )}
                            {cncDetail ? (
                              <div className="space-y-1.5 rounded-[9px] border border-violet-500/20 bg-violet-500/[0.06] px-2.5 py-2 text-[11.5px] dark:border-violet-400/20 dark:bg-violet-950/30">
                                <div className="font-bold text-violet-800 dark:text-violet-200">
                                  علت ورود به CNC:
                                </div>
                                <ul className="space-y-0.5">
                                  {cncDetail.whyInCnc.slice(0, 3).map((r, idx) => (
                                    <li key={idx}>• {r}</li>
                                  ))}
                                </ul>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] opacity-85 pt-0.5">
                                  <span>سطح: {cncDetail.workFaceFa}</span>
                                  <span>·</span>
                                  <span>{cncDetail.grainFa}</span>
                                  {cncDetail.templateLabel && (
                                    <>
                                      <span>·</span>
                                      <span className="font-mono">طرح: {cncDetail.templateLabel}</span>
                                    </>
                                  )}
                                  {cncDetail.ops.length > 0 && (
                                    <>
                                      <span>·</span>
                                      <span>{toFa(cncDetail.ops.length)} عملیات CNC</span>
                                    </>
                                  )}
                                </div>
                              </div>
                            ) : piece.requiresCnc ? (
                              <div className="text-[11.5px] font-medium text-[#6d28d9] dark:text-[#c4b5fd]">
                                CNC: {piece.cncReasons[0]}
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </ProdCard>
        )}
      </div>

      <OrderShortageProcurementDialog
        open={shortageDialogOpen}
        onOpenChange={(nextOpen) => {
          setShortageDialogOpen(nextOpen);
          if (!nextOpen) {
            void shortageQuery.refetch();
            onRefresh?.();
          }
        }}
        orderId={selectedOrder?.id ?? null}
        orderCode={selectedOrder?.code}
        customerName={selectedOrder?.customerName || selectedOrder?.customer?.fullName}
        orderStatus={selectedOrder?.status ?? orderDetail?.status ?? undefined}
        onSuccess={() => {
          void shortageQuery.refetch();
          onRefresh?.();
        }}
      />
    </div>
  );
}
