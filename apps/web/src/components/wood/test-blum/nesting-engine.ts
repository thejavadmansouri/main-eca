/**
 * الگوریتم بهینه‌سازی چندالگوریتمی چیدمان برش ورق (Multi-Strategy Guillotine Cut / Bin Packing)
 * مناسب برای دستگاه‌های دورکن، پنل‌بر صنعتی و اره‌دیسکی/ریلی
 * شامل: ارزیابی چند کاندیدای چیدمان، کنترل مراحل برش (Stage)، دنباله گام‌به‌گام برش،
 * بازیافت خودکار پرتی‌های انبار، نواحی ممنوعه و مقایسه سایز ورق (Which sheet?)
 */

import { MATERIALS_CATALOG, STANDARD_SHEETS, getMaterialById, normalizeMaterialId, type SheetDimension } from './materials';
import { prepareWebPart, type RawPartItem } from './edge-deduction';
import type { BlockedDimensions } from '@warehouse-os/wood-engine/dimensions';
import {
  doesOffcutMatchMaterial as engineDoesOffcutMatchMaterial,
  type DoesOffcutMatchOptions,
  type MaterialRole,
  type OffcutCandidate,
} from '@warehouse-os/wood-engine';
import { generateDefaultWorkflow, type WorkflowStep } from './workflow-generator';
import {
  buildCuttingSequence,
  carveExclusionZones,
  type CuttingStep,
  type RawGuillotineCut,
  type Rect,
  type SawMode,
  type SheetExclusionZone,
  type TrackedFreeRect,
} from './guillotine-cut-tree';

export type { Rect, CuttingStep, SawMode, SheetExclusionZone } from './guillotine-cut-tree';

export type SearchMode = 'fast' | 'balanced' | 'densest';
export type FirstCutDirection = 'auto' | 'horizontal' | 'vertical';
export type OptimizationGoal = 'min_waste' | 'min_cost';

export type SortStrategy =
  | 'areaDesc'
  | 'maxSideDesc'
  | 'minSideDesc'
  | 'perimeterDesc'
  | 'widthDesc'
  | 'heightDesc';

export type PlacementHeuristic = 'bss' | 'bls' | 'baf' | 'topLeft';
export type SplitRule = 'shorterAxis' | 'longerAxis' | 'horizontalFirst' | 'verticalFirst' | 'maxArea';

export interface StrategyConfig {
  sort: SortStrategy;
  heuristic: PlacementHeuristic;
  splitRule: SplitRule;
}

export interface StockOffcutInput {
  id: string;
  barcode?: string;
  materialId?: string;
  materialType?: string;
  colorCode?: string | null;
  coreMaterial?: string | null;
  grainDirection?: string | null;
  lengthMm: number;
  widthMm: number;
  thicknessMm?: number | null;
  nominalThicknessMm?: number | null;
  measuredThicknessMm?: number | null;
  measurementStatus?: 'UNVERIFIED' | 'NOMINAL_ONLY' | 'CALIPER_VERIFIED' | string | null;
  isBendable?: boolean | null;
  shelfLocation?: string | null;
  estimatedValue?: number;
  status?: string;
}

export interface PlacedPart {
  id: string;             // شناسه پایدار قطعه فیزیکی
  baseId?: string;        // شناسه ردیف اصلی
  pieceIndex: number;     // شماره کپی فیزیکی (1 of N)
  name: string;
  width: number;          // عرض برش خورده
  height: number;         // طول برش خورده
  finishedWidth: number;
  finishedHeight: number;
  thickness: number;
  materialId: string;
  material: string;
  x: number;
  y: number;
  rotated: boolean;
  color: string;
  allowRotation: boolean;
  notes?: string;
  edges?: any;
  miter?: string;
  liner?: string;
  steelStrip?: string;
  isDoor?: boolean;
  isCnc?: boolean;
  workflow?: WorkflowStep[];
  designSnapshot?: any;
  barcode?: string;
}

export interface SheetResult {
  sheetNumber: number | string;
  isOffcut?: boolean;
  offcutId?: string;
  offcutBarcode?: string;
  shelfLocation?: string | null;
  width: number;
  height: number;
  usableWidth: number;
  usableHeight: number;
  kerf: number;
  trim: number;
  parts: PlacedPart[];
  offcuts: Rect[];
  reusableOffcuts?: Rect[];
  exclusionZones?: SheetExclusionZone[];
  cuttingSequence?: CuttingStep[];
  cutCount?: number;
  cutLengthMeters?: number;
  maxCuttingStage?: number;
  usedArea: number;
  totalArea: number;
  usableArea: number;
  efficiency: number;       // درصد راندمان
  unusableArea: number;     // سطح استفاده‌نشده / دورریز
}

export interface UnplacedPart {
  part: RawPartItem;
  reason: string;
  dimensions?: BlockedDimensions;
}

interface InternalFreeRect extends TrackedFreeRect {
  lastCutOrientation?: 'H' | 'V';
}

export class GuillotineSheet {
  public fullWidth: number;
  public fullHeight: number;
  public kerf: number;
  public trim: number;
  public usableWidth: number;
  public usableHeight: number;
  public placedParts: PlacedPart[] = [];
  public freeRects: Rect[] = [];
  public rawCuts: RawGuillotineCut[] = [];
  public exclusionZones: SheetExclusionZone[] = [];
  public maxStageUsed = 1;
  private internalFreeRects: InternalFreeRect[] = [];

  constructor(
    width: number,
    height: number,
    kerf = 4,
    trim = 10,
    exclusionZones: SheetExclusionZone[] = [],
  ) {
    this.fullWidth = width;
    this.fullHeight = height;
    this.kerf = kerf;
    this.trim = trim;
    this.usableWidth = Math.max(10, width - trim * 2);
    this.usableHeight = Math.max(10, height - trim * 2);
    this.exclusionZones = exclusionZones;

    const baseUsable: Rect = {
      x: trim,
      y: trim,
      width: this.usableWidth,
      height: this.usableHeight,
    };

    const carved = carveExclusionZones(baseUsable, exclusionZones, kerf);
    this.internalFreeRects = carved.map((r) => ({ ...r, lastCutOrientation: undefined }));
    this.syncPublicFreeRects();
  }

  private syncPublicFreeRects() {
    this.freeRects = this.internalFreeRects.map(({ x, y, width, height }) => ({
      x,
      y,
      width,
      height,
    }));
  }

  private computeCandidateScore(
    rect: InternalFreeRect,
    w: number,
    h: number,
    rotated: boolean,
    heuristic: PlacementHeuristic,
    minimizeRotation: boolean,
  ): number {
    const leftoverHoriz = Math.abs(rect.width - w);
    const leftoverVert = Math.abs(rect.height - h);
    let baseScore: number;

    switch (heuristic) {
      case 'bls':
        baseScore = Math.max(leftoverHoriz, leftoverVert);
        break;
      case 'baf':
        baseScore = rect.width * rect.height - w * h;
        break;
      case 'topLeft':
        baseScore = rect.y * 100_000 + rect.x;
        break;
      case 'bss':
      default:
        baseScore = Math.min(leftoverHoriz, leftoverVert);
        break;
    }

    if (minimizeRotation && rotated) {
      baseScore += 25;
    }
    return baseScore;
  }

  findBestRect(
    part: { width: number; height: number; sheetW?: number; sheetH?: number; allowRotation?: boolean },
    heuristic: PlacementHeuristic = 'bss',
    minimizeRotation = false,
  ) {
    let bestScore = Infinity;
    let bestRectIndex = -1;
    let bestRotated = false;
    const baseW = part.sheetW ?? part.width;
    const baseH = part.sheetH ?? part.height;

    for (let i = 0; i < this.internalFreeRects.length; i++) {
      const rect = this.internalFreeRects[i];

      // حالت ۱: بدون چرخش (منطبق بر جهت پایه / رگه)
      if (baseW <= rect.width && baseH <= rect.height) {
        const score = this.computeCandidateScore(
          rect,
          baseW,
          baseH,
          false,
          heuristic,
          minimizeRotation,
        );
        if (score < bestScore) {
          bestScore = score;
          bestRectIndex = i;
          bestRotated = false;
        }
      }

      // حالت ۲: با چرخش ۹۰ درجه (فقط در صورتی که چرخش مجاز باشد)
      if (part.allowRotation && baseH <= rect.width && baseW <= rect.height) {
        const score = this.computeCandidateScore(
          rect,
          baseH,
          baseW,
          true,
          heuristic,
          minimizeRotation,
        );
        if (score < bestScore) {
          bestScore = score;
          bestRectIndex = i;
          bestRotated = true;
        }
      }
    }

    return bestRectIndex !== -1 ? { rectIndex: bestRectIndex, rotated: bestRotated } : null;
  }

  placePart(
    part: any,
    splitRule: SplitRule = 'shorterAxis',
    heuristic: PlacementHeuristic = 'bss',
    minimizeRotation = false,
    maxStages?: number,
  ): PlacedPart | null {
    const match = this.findBestRect(part, heuristic, minimizeRotation);
    if (!match) return null;

    const { rectIndex, rotated: sheetRotated } = match;
    const rect = this.internalFreeRects[rectIndex];

    const baseW = part.sheetW ?? part.width;
    const baseH = part.sheetH ?? part.height;
    const placedW = sheetRotated ? baseH : baseW;
    const placedH = sheetRotated ? baseW : baseH;
    const finalRotated =
      part.width === part.height ? false : Boolean(part.baseRotated) !== sheetRotated;

    const wExcess = rect.width - placedW;
    const hExcess = rect.height - placedH;
    const wRemain = wExcess - this.kerf;
    const hRemain = hExcess - this.kerf;

    // تعیین جهت برش اول داخل مستطیل آزاد
    let cutHorizontalFirst: boolean;
    switch (splitRule) {
      case 'horizontalFirst':
        cutHorizontalFirst = true;
        break;
      case 'verticalFirst':
        cutHorizontalFirst = false;
        break;
      case 'longerAxis':
        cutHorizontalFirst = placedW > placedH;
        break;
      case 'maxArea':
        cutHorizontalFirst = rect.width * Math.max(0, hRemain) >= Math.max(0, wRemain) * rect.height;
        break;
      case 'shorterAxis':
      default:
        cutHorizontalFirst = placedW <= placedH;
        break;
    }

    const firstOrientation: 'H' | 'V' = cutHorizontalFirst ? 'H' : 'V';
    const secondOrientation: 'H' | 'V' = cutHorizontalFirst ? 'V' : 'H';

    const stageAfterFirst =
      rect.lastCutOrientation && rect.lastCutOrientation !== firstOrientation
        ? rect.stage + 1
        : rect.stage;
    const stageAfterSecond = stageAfterFirst + 1;

    const CUT_EPS = 1e-6;
    const hasWTrim = wExcess > CUT_EPS;
    const hasHTrim = hExcess > CUT_EPS;
    const needsFirstCut = cutHorizontalFirst ? hasHTrim : hasWTrim;
    const needsSecondCut = cutHorizontalFirst ? hasWTrim : hasHTrim;
    const projectedStage = needsSecondCut ? stageAfterSecond : needsFirstCut ? stageAfterFirst : rect.stage;

    if (maxStages && maxStages > 0 && projectedStage > maxStages) {
      return null;
    }

    const { sheetW: _sw, sheetH: _sh, baseRotated: _br, ...cleanPart } = part;
    const placedPart: PlacedPart = {
      ...cleanPart,
      x: rect.x,
      y: rect.y,
      width: placedW,
      height: placedH,
      rotated: finalRotated,
    };

    this.placedParts.push(placedPart);
    this.maxStageUsed = Math.max(this.maxStageUsed, projectedStage);

    // حذف مستطیل استفاده‌شده
    this.internalFreeRects.splice(rectIndex, 1);

    // ثبت برش‌های گیوتینی در تاریخچه اره (شامل تریم لبه حتی کمتر از kerf)
    if (cutHorizontalFirst) {
      if (hasHTrim) {
        const cutY = rect.y + placedH + Math.min(this.kerf / 2, hExcess / 2);
        this.rawCuts.push({
          stage: stageAfterFirst,
          orientation: 'H',
          coordinate: cutY,
          x1: rect.x,
          y1: cutY,
          x2: rect.x + rect.width,
          y2: cutY,
          cutLengthMm: rect.width,
          fenceSettingMm: placedH,
          partName: part.name,
        });
      }
      if (hasWTrim) {
        const cutX = rect.x + placedW + Math.min(this.kerf / 2, wExcess / 2);
        this.rawCuts.push({
          stage: needsFirstCut ? stageAfterSecond : stageAfterFirst,
          orientation: 'V',
          coordinate: cutX,
          x1: cutX,
          y1: rect.y,
          x2: cutX,
          y2: rect.y + placedH,
          cutLengthMm: placedH,
          fenceSettingMm: placedW,
          partName: part.name,
        });
      }

      // تقسیم فضای باقیمانده
      if (wRemain > 0) {
        this.internalFreeRects.push({
          x: rect.x + placedW + this.kerf,
          y: rect.y,
          width: wRemain,
          height: placedH,
          stage: needsFirstCut ? stageAfterSecond : stageAfterFirst,
          lastCutOrientation: secondOrientation,
        });
      }
      if (hRemain > 0) {
        this.internalFreeRects.push({
          x: rect.x,
          y: rect.y + placedH + this.kerf,
          width: rect.width,
          height: hRemain,
          stage: stageAfterFirst,
          lastCutOrientation: firstOrientation,
        });
      }
    } else {
      if (hasWTrim) {
        const cutX = rect.x + placedW + Math.min(this.kerf / 2, wExcess / 2);
        this.rawCuts.push({
          stage: stageAfterFirst,
          orientation: 'V',
          coordinate: cutX,
          x1: cutX,
          y1: rect.y,
          x2: cutX,
          y2: rect.y + rect.height,
          cutLengthMm: rect.height,
          fenceSettingMm: placedW,
          partName: part.name,
        });
      }
      if (hasHTrim) {
        const cutY = rect.y + placedH + Math.min(this.kerf / 2, hExcess / 2);
        this.rawCuts.push({
          stage: needsFirstCut ? stageAfterSecond : stageAfterFirst,
          orientation: 'H',
          coordinate: cutY,
          x1: rect.x,
          y1: cutY,
          x2: rect.x + placedW,
          y2: cutY,
          cutLengthMm: placedW,
          fenceSettingMm: placedH,
          partName: part.name,
        });
      }

      if (hRemain > 0) {
        this.internalFreeRects.push({
          x: rect.x,
          y: rect.y + placedH + this.kerf,
          width: placedW,
          height: hRemain,
          stage: needsFirstCut ? stageAfterSecond : stageAfterFirst,
          lastCutOrientation: secondOrientation,
        });
      }
      if (wRemain > 0) {
        this.internalFreeRects.push({
          x: rect.x + placedW + this.kerf,
          y: rect.y,
          width: wRemain,
          height: rect.height,
          stage: stageAfterFirst,
          lastCutOrientation: firstOrientation,
        });
      }
    }

    // پاکسازی فضاهای خالی با مساحت صفر یا خیلی کوچک
    this.internalFreeRects = this.internalFreeRects.filter((r) => r.width >= 10 && r.height >= 10);
    this.syncPublicFreeRects();

    return placedPart;
  }
}

export interface NestingOptions {
  sheetWidth?: number;
  sheetHeight?: number;
  kerf?: number;
  trim?: number;
  offcutTrim?: number;
  deductPvc?: boolean;
  pvcThickness?: number;
  rotationMode?: 'smart' | 'free' | 'lock';
  /** شدت جستجوی چندالگوریتمی */
  searchMode?: SearchMode;
  /** اولویت جهت اولین برش گیوتینی */
  firstCutDirection?: FirstCutDirection;
  /** حالت دستگاه برش: پنل‌بر / دورکن یا اره‌دیسکی/ریلی */
  sawMode?: SawMode;
  /** حداکثر مراحل برش مجاز (مثلاً ۲ یا ۳ برای پنل‌بر) */
  maxStages?: number;
  /** به حداقل رساندن چرخش قطعات حتی وقتی چرخش مجاز است */
  minimizeRotation?: boolean;
  /** هدف بهینه‌سازی: کمترین پرتی یا کمترین هزینه کل */
  goal?: OptimizationGoal;
  /** قیمت واحد یک ورق استاندارد (برای هدف کمترین هزینه و برآورد صرفه‌جویی) */
  sheetPrice?: number;
  /** هزینه تقریبی هر پاس برش اره */
  cutCostPerCut?: number;
  /** حداقل ابعاد پرتی قابل استفاده مجدد (میلی‌متر) */
  minOffcutWidthMm?: number;
  minOffcutHeightMm?: number;
  /** نواحی ممنوعه روی ورق (عیب ورق، گره، محل گیره) */
  exclusionZones?: SheetExclusionZone[];
  /** موجودی پرتی‌های انبار برای بازیافت خودکار قبل از باز کردن ورق نو */
  availableOffcuts?: StockOffcutInput[];
  /** فعال‌سازی استفاده خودکار از پرتی‌های انبار پیش از ورق نو */
  useOffcutsFirst?: boolean;
  /** برش بدون فاصله تیغه (فقط در صورت درخواست صریح true) */
  zeroGap?: boolean;
  /** محدودیت میز پرس وکیوم (فقط برای قطعاتی که نیاز به وکیوم دارند بررسی می‌شود) */
  vacuumBed?: { usefulWidthMm: number; usefulHeightMm: number; allowRotation?: boolean } | null;
}

export interface WinningStrategySummary {
  sort: SortStrategy;
  heuristic: PlacementHeuristic;
  splitRule: SplitRule;
  maxStageUsed: number;
  totalCutsCount: number;
  rotatedCount: number;
}

export interface MaterialNestingGroup {
  groupKey: string;
  materialId: string;
  materialName: string;
  sheets: SheetResult[];
  unplacedParts: UnplacedPart[];
  totalPartsCount: number;
  placedPartsCount: number;
  totalSheetsCount: number;
  newSheetsCount: number;
  reusedOffcutsCount: number;
  reusedOffcutsAreaM2: number;
  reusedOffcutIds: string[];
  totalAreaM2: number;
  usedAreaM2: number;
  wasteAreaM2: number;
  reusableOffcutsAreaM2: number;
  totalCutsCount: number;
  totalCutLengthMeters: number;
  averageEfficiency: number;
  candidateEvaluationsCount: number;
  winningStrategy?: WinningStrategySummary;
}

export interface MultiMaterialNestingResult {
  groups: MaterialNestingGroup[];
  grandTotalSheets: number;
  grandNewSheets: number;
  grandReusedOffcuts: number;
  grandReusedOffcutsAreaM2: number;
  grandReusedOffcutIds: string[];
  grandEstimatedSavedSheets: number;
  grandEstimatedSavings: number;
  grandTotalParts: number;
  grandTotalAreaM2: number;
  grandUsedAreaM2: number;
  grandTotalCuts: number;
  grandTotalCutMeters: number;
  overallEfficiency: number;
  totalCandidatesEvaluated: number;
}

export interface SheetSizeComparisonItem {
  id: string;
  name: string;
  width: number;
  height: number;
  totalSheets: number;
  newSheets: number;
  reusedOffcuts: number;
  overallEfficiency: number;
  wasteAreaM2: number;
  reusableOffcutsAreaM2: number;
  totalCuts: number;
  totalCutMeters: number;
  unplacedCount: number;
  estimatedMaterialCost: number;
  isRecommended: boolean;
}

export type { DoesOffcutMatchOptions, MaterialRole };

export function doesOffcutMatchMaterial(
  offcut: StockOffcutInput,
  matId: string,
  matLabel: string,
  thickness: number,
  options?: DoesOffcutMatchOptions,
): boolean {
  const candidate: OffcutCandidate = {
    id: offcut.id,
    barcode: offcut.barcode,
    materialId: offcut.materialId ?? null,
    materialType: offcut.materialType ?? '',
    colorCode: offcut.colorCode ?? null,
    coreMaterial: offcut.coreMaterial ?? null,
    grainDirection: offcut.grainDirection ?? null,
    isBendable: offcut.isBendable ?? null,
    lengthMm: offcut.lengthMm,
    widthMm: offcut.widthMm,
    thicknessMm: offcut.thicknessMm ?? null,
    nominalThicknessMm: offcut.nominalThicknessMm ?? null,
    measuredThicknessMm: offcut.measuredThicknessMm ?? null,
    measurementStatus: offcut.measurementStatus ?? null,
    estimatedValue: offcut.estimatedValue ?? null,
    shelfLocation: offcut.shelfLocation ?? null,
    status: offcut.status ?? null,
  };
  return engineDoesOffcutMatchMaterial(candidate, matId, matLabel, thickness, options);
}

function buildStrategySpace(
  searchMode: SearchMode,
  firstCutDirection: FirstCutDirection,
): StrategyConfig[] {
  const splitRules: SplitRule[] =
    firstCutDirection === 'horizontal'
      ? ['horizontalFirst']
      : firstCutDirection === 'vertical'
      ? ['verticalFirst']
      : searchMode === 'fast'
      ? ['shorterAxis', 'maxArea']
      : ['shorterAxis', 'longerAxis', 'horizontalFirst', 'verticalFirst', 'maxArea'];

  const sorts: SortStrategy[] =
    searchMode === 'fast'
      ? ['areaDesc', 'maxSideDesc']
      : searchMode === 'balanced'
      ? ['areaDesc', 'maxSideDesc', 'minSideDesc', 'perimeterDesc']
      : ['areaDesc', 'maxSideDesc', 'minSideDesc', 'perimeterDesc', 'widthDesc', 'heightDesc'];

  const heuristics: PlacementHeuristic[] =
    searchMode === 'fast'
      ? ['bss']
      : searchMode === 'balanced'
      ? ['bss', 'baf']
      : ['bss', 'bls', 'baf', 'topLeft'];

  const strategies: StrategyConfig[] = [];
  for (const sort of sorts) {
    for (const heuristic of heuristics) {
      for (const splitRule of splitRules) {
        strategies.push({ sort, heuristic, splitRule });
      }
    }
  }
  return strategies;
}

function sortExpandedParts(parts: any[], sort: SortStrategy): any[] {
  const copy = [...parts];
  copy.sort((a, b) => {
    switch (sort) {
      case 'maxSideDesc':
        return Math.max(b.width, b.height) - Math.max(a.width, a.height) || b.width * b.height - a.width * a.height;
      case 'minSideDesc':
        return Math.min(b.width, b.height) - Math.min(a.width, a.height) || b.width * b.height - a.width * a.height;
      case 'perimeterDesc':
        return b.width + b.height - (a.width + a.height) || b.width * b.height - a.width * a.height;
      case 'widthDesc': {
        const aw = a.sheetW ?? a.width;
        const bw = b.sheetW ?? b.width;
        const ah = a.sheetH ?? a.height;
        const bh = b.sheetH ?? b.height;
        return bw - aw || bh - ah;
      }
      case 'heightDesc': {
        const aw = a.sheetW ?? a.width;
        const bw = b.sheetW ?? b.width;
        const ah = a.sheetH ?? a.height;
        const bh = b.sheetH ?? b.height;
        return bh - ah || bw - aw;
      }
      case 'areaDesc':
      default:
        return b.width * b.height - a.width * a.height;
    }
  });
  return copy;
}

interface CandidateRunOutcome {
  strategy: StrategyConfig;
  layouts: Array<{
    sheet: GuillotineSheet;
    isOffcut: boolean;
    offcut?: StockOffcutInput;
  }>;
  unplaced: UnplacedPart[];
  newSheetsCount: number;
  reusedOffcutsCount: number;
  totalUsedAreaMm2: number;
  totalSheetAreaMm2: number;
  reusableOffcutAreaMm2: number;
  totalCutsCount: number;
  maxStageUsed: number;
  rotatedCount: number;
  estimatedCost: number;
}

function isReusableRect(r: Rect, minW: number, minH: number): boolean {
  return Math.min(r.width, r.height) >= Math.min(minW, minH) && Math.max(r.width, r.height) >= Math.max(minW, minH);
}

function runSinglePackingCandidate(
  expandedParts: any[],
  strategy: StrategyConfig,
  params: {
    sWidth: number;
    sHeight: number;
    kerf: number;
    trim: number;
    offcutTrim: number;
    maxStages?: number;
    minimizeRotation: boolean;
    minOffcutW: number;
    minOffcutH: number;
    sheetPrice: number;
    cutCostPerCut: number;
    matchedOffcuts: StockOffcutInput[];
    exclusionZones: SheetExclusionZone[];
  },
): CandidateRunOutcome {
  const ordered = sortExpandedParts(expandedParts, strategy.sort);
  const usableW = Math.max(10, params.sWidth - params.trim * 2);
  const usableH = Math.max(10, params.sHeight - params.trim * 2);

  // پرتی‌های در دسترس (مرتب از کوچک به بزرگ تا پرتی بزرگ بیهوده مصرف نشود)
  const offcutPool = [...params.matchedOffcuts].sort(
    (a, b) => a.lengthMm * a.widthMm - b.lengthMm * b.widthMm,
  );
  const usedOffcutIds = new Set<string>();

  const layouts: CandidateRunOutcome['layouts'] = [];
  const unplaced: UnplacedPart[] = [];

  for (const part of ordered) {
    const baseW = part.sheetW ?? part.width;
    const baseH = part.sheetH ?? part.height;
    const fitsNewNormal = baseW <= usableW && baseH <= usableH;
    const fitsNewRotated = part.allowRotation && baseH <= usableW && baseW <= usableH;

    // بررسی جای‌گیری در یکی از ورق‌ها یا پرتی‌های بازشده فعلی
    let placed = false;
    for (const entry of layouts) {
      if (
        entry.sheet.placePart(
          part,
          strategy.splitRule,
          strategy.heuristic,
          params.minimizeRotation,
          params.maxStages,
        )
      ) {
        placed = true;
        break;
      }
    }
    if (placed) continue;

    // پیش از باز کردن ورق نو، پرتی‌های استفاده‌نشده انبار را امتحان کن
    for (const off of offcutPool) {
      if (usedOffcutIds.has(off.id)) continue;
      const offW = Math.max(off.lengthMm, off.widthMm);
      const offH = Math.min(off.lengthMm, off.widthMm);
      const candidateSheet = new GuillotineSheet(offW, offH, params.kerf, params.offcutTrim);
      if (
        candidateSheet.placePart(
          part,
          strategy.splitRule,
          strategy.heuristic,
          params.minimizeRotation,
          params.maxStages,
        )
      ) {
        usedOffcutIds.add(off.id);
        layouts.push({ sheet: candidateSheet, isOffcut: true, offcut: off });
        placed = true;
        break;
      }
    }
    if (placed) continue;

    if (!fitsNewNormal && !fitsNewRotated) {
      const { sheetW: _sw, sheetH: _sh, baseRotated: _br, ...cleanPart } = part;
      unplaced.push({
        part: cleanPart,
        reason: `ابعاد قطعه (${part.width}×${part.height} mm) بزرگتر از ابعاد مفید ورق (${usableW}×${usableH} mm) است.`,
      });
      continue;
    }

    const nextSheetNumber = layouts.length + 1;
    const sheetZones = params.exclusionZones.filter(
      (z) => z.sheetIndex == null || z.sheetIndex === nextSheetNumber,
    );
    const newSheet = new GuillotineSheet(
      params.sWidth,
      params.sHeight,
      params.kerf,
      params.trim,
      sheetZones,
    );

    if (
      newSheet.placePart(
        part,
        strategy.splitRule,
        strategy.heuristic,
        params.minimizeRotation,
        params.maxStages,
      )
    ) {
      layouts.push({ sheet: newSheet, isOffcut: false });
    } else if (params.maxStages) {
      const { sheetW: _sw, sheetH: _sh, baseRotated: _br, ...cleanPart } = part;
      // اگر محدودیت stage مانع شد، بررسی کن بدون محدودیت stage چیدمان ممکن است یا خیر
      unplaced.push({
        part: cleanPart,
        reason: `با محدودیت حداکثر ${params.maxStages} مرحله برش، جاگذاری ممکن نشد.`,
      });
    } else {
      const { sheetW: _sw, sheetH: _sh, baseRotated: _br, ...cleanPart } = part;
      unplaced.push({
        part: cleanPart,
        reason: 'عدم امکان جای‌گذاری روی ورق با نواحی ممنوعه یا تنظیمات فعلی برش.',
      });
    }
  }

  let newSheetsCount = 0;
  let reusedOffcutsCount = 0;
  let totalUsedAreaMm2 = 0;
  let totalSheetAreaMm2 = 0;
  let reusableOffcutAreaMm2 = 0;
  let totalCutsCount = 0;
  let maxStageUsed = 1;
  let rotatedCount = 0;

  for (const entry of layouts) {
    if (entry.isOffcut) reusedOffcutsCount++;
    else newSheetsCount++;

    totalSheetAreaMm2 += entry.sheet.fullWidth * entry.sheet.fullHeight;
    for (const p of entry.sheet.placedParts) {
      totalUsedAreaMm2 += p.width * p.height;
      if (p.rotated) rotatedCount++;
    }
    for (const r of entry.sheet.freeRects) {
      if (isReusableRect(r, params.minOffcutW, params.minOffcutH)) {
        reusableOffcutAreaMm2 += r.width * r.height;
      }
    }
    totalCutsCount += entry.sheet.rawCuts.length;
    maxStageUsed = Math.max(maxStageUsed, entry.sheet.maxStageUsed);
  }

  const estimatedCost =
    newSheetsCount * params.sheetPrice + totalCutsCount * params.cutCostPerCut;

  return {
    strategy,
    layouts,
    unplaced,
    newSheetsCount,
    reusedOffcutsCount,
    totalUsedAreaMm2,
    totalSheetAreaMm2,
    reusableOffcutAreaMm2,
    totalCutsCount,
    maxStageUsed,
    rotatedCount,
    estimatedCost,
  };
}

function isBetterCandidate(
  candidate: CandidateRunOutcome,
  best: CandidateRunOutcome,
  goal: OptimizationGoal,
  minimizeRotation: boolean,
): boolean {
  // ۱. همیشه قطعات جانشده کمتر ارجح است
  if (candidate.unplaced.length !== best.unplaced.length) {
    return candidate.unplaced.length < best.unplaced.length;
  }

  if (goal === 'min_cost') {
    if (Math.abs(candidate.estimatedCost - best.estimatedCost) > 1) {
      return candidate.estimatedCost < best.estimatedCost;
    }
  }

  // ۲. تعداد ورق نو کمتر
  if (candidate.newSheetsCount !== best.newSheetsCount) {
    return candidate.newSheetsCount < best.newSheetsCount;
  }

  // ۳. اگر پرتی بازیافتی در یکی کمتر یا راندمان کل بالاتر است
  const candEff = candidate.totalSheetAreaMm2 > 0 ? candidate.totalUsedAreaMm2 / candidate.totalSheetAreaMm2 : 0;
  const bestEff = best.totalSheetAreaMm2 > 0 ? best.totalUsedAreaMm2 / best.totalSheetAreaMm2 : 0;
  if (Math.abs(candEff - bestEff) > 0.002) {
    return candEff > bestEff;
  }

  // ۴. پرتی قابل استفاده مجدد بیشتر (تکه‌های بزرگ‌تر به جای خرده‌پرت)
  if (Math.abs(candidate.reusableOffcutAreaMm2 - best.reusableOffcutAreaMm2) > 5000) {
    return candidate.reusableOffcutAreaMm2 > best.reusableOffcutAreaMm2;
  }

  // ۵. چرخش کمتر در صورت فعال بودن گزینه
  if (minimizeRotation && candidate.rotatedCount !== best.rotatedCount) {
    return candidate.rotatedCount < best.rotatedCount;
  }

  // ۶. مراحل برش یا پاس‌های برش کمتر
  if (candidate.maxStageUsed !== best.maxStageUsed) {
    return candidate.maxStageUsed < best.maxStageUsed;
  }
  if (candidate.totalCutsCount !== best.totalCutsCount) {
    return candidate.totalCutsCount < best.totalCutsCount;
  }

  return false;
}

function normalizePartGrain(value?: string | null): 'VERTICAL' | 'HORIZONTAL' | 'NONE' {
  const v = String(value ?? '').trim().toUpperCase();
  if (!v || v === 'NONE' || v === 'بدون رگه' || v === '-') return 'NONE';
  if (v === 'VERTICAL' || v === 'LENGTHWISE' || v === 'UP_DOWN' || v === 'طولی') return 'VERTICAL';
  if (v === 'HORIZONTAL' || v === 'WIDTHWISE' || v === 'LEFT_RIGHT' || v === 'عرضی') return 'HORIZONTAL';
  return 'NONE';
}

/**
 * بهینه‌سازی چیدمان چندمتریاله با تفکیک دقیق متریال‌ها، ضخامت‌ها، کسر نوار،
 * چندالگوریتمی اره و بازیافت خودکار پرتی‌های انبار
 */
export function optimizeMultiMaterial(
  rawParts: RawPartItem[],
  options: NestingOptions = {},
): MultiMaterialNestingResult {
  const {
    deductPvc = true,
    pvcThickness = 2,
    rotationMode = 'smart',
    sheetWidth,
    sheetHeight,
    kerf: customKerf,
    trim: customTrim,
    offcutTrim = 0,
    searchMode = 'balanced',
    firstCutDirection = 'auto',
    sawMode = 'panel_saw',
    maxStages,
    minimizeRotation = false,
    goal = 'min_waste',
    sheetPrice = 1_000_000,
    cutCostPerCut = 10_000,
    minOffcutWidthMm = 200,
    minOffcutHeightMm = 400,
    exclusionZones = [],
    availableOffcuts = [],
    useOffcutsFirst = true,
    zeroGap = false,
    vacuumBed = null,
  } = options;

  // Keep invalid rows in their material group so the operator can correct them.
  const groupsMap = new Map<string, RawPartItem[]>();

  (rawParts || []).forEach((part) => {
    if (
      part.sheetNestable === false ||
      part.partKind === 'SUB_ASSEMBLY' ||
      part.materialCostExempt === true
    ) {
      return;
    }
    const normalizedMaterialId = normalizeMaterialId(part.materialId || 'white_16');
    const thickness = part.thickness ?? getMaterialById(normalizedMaterialId).thickness;
    const key = JSON.stringify([
      normalizedMaterialId,
      (part.materialProductId || part.material || '').trim().toLowerCase(),
      thickness,
    ]);
    if (!groupsMap.has(key)) groupsMap.set(key, []);
    groupsMap.get(key)!.push({ ...part, materialId: normalizedMaterialId, thickness });
  });

  const strategies = buildStrategySpace(searchMode, firstCutDirection);
  const materialGroups: MaterialNestingGroup[] = [];
  const consumedOffcutPool = new Set<string>();

  let grandTotalSheets = 0;
  let grandNewSheets = 0;
  let grandReusedOffcuts = 0;
  let grandReusedOffcutsAreaM2 = 0;
  const grandReusedOffcutIds: string[] = [];
  let grandTotalParts = 0;
  let grandTotalArea = 0;
  let grandUsedArea = 0;
  let grandTotalCuts = 0;
  let grandTotalCutMeters = 0;
  let totalCandidatesEvaluated = 0;

  groupsMap.forEach((partsList, groupKey) => {
    const matId = partsList[0].materialId!;
    const thickness = partsList[0].thickness!;
    const matConfig = getMaterialById(matId);
    const explicitMaterial = String(
      (partsList[0] as { materialProductName?: string }).materialProductName ||
        partsList[0].material ||
        '',
    ).trim();
    const matDisplayName =
      explicitMaterial && explicitMaterial !== matId
        ? explicitMaterial
        : MATERIALS_CATALOG[matId] && thickness === matConfig.thickness
          ? matConfig.label
          : `${matConfig.label || matId} · ضخامت قطعه ${thickness} میلی‌متر`;

    const sWidth = sheetWidth || matConfig.sheetWidth || 2440;
    const sHeight = sheetHeight || matConfig.sheetHeight || 1220;
    const kerf = zeroGap ? 0 : (customKerf ?? matConfig.kerf ?? 4);
    const trim = customTrim ?? matConfig.trim ?? 10;
    const usableW = Math.max(0, sWidth - 2 * trim);
    const usableH = Math.max(0, sHeight - 2 * trim);

    // باز کردن تعداد به ردیف‌های منفرد با شناسه فیزیکی یکتا و جهت‌دهی رگه چوب
    const expandedParts: any[] = [];
    const blocked: UnplacedPart[] = [];
    partsList.forEach((raw, rowIdx) => {
      const count = Math.max(1, raw.count || 1);
      const prepared = prepareWebPart(raw, { enabled: deductPvc, defaultThickness: pvcThickness });
      if (prepared.status === 'BLOCKED') {
        const reason = prepared.issues.map(issue => issue.message).join('، ');
        for (let i = 0; i < count; i++) {
          blocked.push({ part: { ...raw, count: 1 }, reason, dimensions: prepared });
        }
        return;
      }
      const p = prepared.part;
      const wf = p.customWorkflowSteps?.length
        ? p.customWorkflowSteps
        : generateDefaultWorkflow(p);
      const requiresVacuum =
        Boolean((raw as { requiresVacuum?: boolean }).requiresVacuum) ||
        String((raw as { finish?: string }).finish ?? '').toUpperCase().includes('MEMBRANE') ||
        wf.some(step => /VACUUM|MEMBRANE/i.test(String(step.stationCode ?? '')));
      if (requiresVacuum && vacuumBed) {
        const fitsVacNormal =
          p.width <= vacuumBed.usefulWidthMm && p.height <= vacuumBed.usefulHeightMm;
        const fitsVacRot =
          Boolean(vacuumBed.allowRotation) &&
          p.height <= vacuumBed.usefulWidthMm &&
          p.width <= vacuumBed.usefulHeightMm;
        if (!fitsVacNormal && !fitsVacRot) {
          for (let i = 0; i < count; i++) {
            blocked.push({
              part: { ...raw, count: 1 },
              reason: `EXCEEDS_VACUUM_BED_LIMIT: ابعاد قطعه از محدودیت میز پرس وکیوم (${vacuumBed.usefulWidthMm}×${vacuumBed.usefulHeightMm}mm) بیشتر است`,
            });
          }
          return;
        }
      }
      const rawGrain =
        p.grain ??
        (p as { grainDirection?: string | null }).grainDirection ??
        p.designSnapshot?.material?.grain;
      const grain = normalizePartGrain(rawGrain);
      const hasDirectionalGrain = grain === 'VERTICAL' || grain === 'HORIZONTAL';
      const allowRot =
        rotationMode === 'free'
          ? true
          : rotationMode === 'lock'
          ? false
          : p.allowRotation !== undefined
          ? p.allowRotation
          : hasDirectionalGrain
          ? false
          : matConfig.defaultAllowRotation;

      const explicitNoGrain =
        typeof rawGrain === 'string' &&
        ['NONE', 'NO_GRAIN', 'بدون رگه', '-'].includes(rawGrain.trim().toUpperCase());

      // محور X ورق (۲۴۴۰ / ۳۶۶۰) جهت رگه است؛ در صورتی که صریحاً بدون رگه نباشد و چرخش قفل باشد طول روی X قرار می‌گیرد.
      const hasLockedGrain =
        grain === 'VERTICAL' ||
        (grain !== 'HORIZONTAL' &&
          !explicitNoGrain &&
          (p.allowRotation === false ||
            (p.allowRotation === undefined && !matConfig.defaultAllowRotation)));

      const sheetW = hasLockedGrain ? p.height : p.width;
      const sheetH = hasLockedGrain ? p.width : p.height;
      const baseRotated = hasLockedGrain && p.width !== p.height;

      for (let i = 1; i <= count; i++) {
        const pieceIndex = p.pieceIndices?.[i - 1] ?? i;
        const physicalId = p.id ? `${p.id}-${pieceIndex}` : `part-${matId}-${thickness}-${rowIdx + 1}-${i}`;
        const statusMatch = Array.isArray(p.pieceStatuses)
          ? p.pieceStatuses.find((s) => Number(s?.index) === pieceIndex) ?? p.pieceStatuses[i - 1]
          : undefined;
        const resolvedBarcode =
          p.pieceBarcodes?.[i - 1]?.trim() ||
          statusMatch?.pieceBarcode?.trim() ||
          (p.barcode ? `${p.barcode}-${pieceIndex}` : undefined);
        expandedParts.push({
          ...p,
          id: physicalId,
          baseId: p.baseId || p.id,
          barcode: resolvedBarcode,
          pieceIndex,
          count: 1,
          allowRotation: allowRot,
          sheetW,
          sheetH,
          baseRotated,
          workflow: p.customWorkflowSteps?.length
            ? p.customWorkflowSteps.map(step => ({ ...step }))
            : generateDefaultWorkflow(p),
        });
      }
    });

    const groupRole = ((partsList[0] as any)?.materialRole ?? (partsList[0] as any)?.role) as MaterialRole | undefined;
    const groupCore = (partsList[0] as any)?.coreMaterial as string | undefined;
    const requireCaliper = Boolean((partsList[0] as any)?.requireCaliperVerified);
    const matchedOffcuts = useOffcutsFirst
      ? availableOffcuts.filter(
          (o) =>
            !consumedOffcutPool.has(o.id) &&
            doesOffcutMatchMaterial(o, matId, matDisplayName, thickness, {
              ...(groupRole ? { role: groupRole } : {}),
              ...(groupCore ? { coreMaterial: groupCore } : {}),
              ...(requireCaliper ? { requireCaliperVerified: true } : {}),
            }),
        )
      : [];

    let bestOutcome: CandidateRunOutcome | null = null;
    for (const strategy of strategies) {
      const outcome = runSinglePackingCandidate(expandedParts, strategy, {
        sWidth,
        sHeight,
        kerf,
        trim,
        offcutTrim,
        maxStages,
        minimizeRotation,
        minOffcutW: minOffcutWidthMm,
        minOffcutH: minOffcutHeightMm,
        sheetPrice,
        cutCostPerCut,
        matchedOffcuts,
        exclusionZones,
      });
      totalCandidatesEvaluated++;
      if (!bestOutcome || isBetterCandidate(outcome, bestOutcome, goal, minimizeRotation)) {
        bestOutcome = outcome;
      }
    }

    const winner = bestOutcome!;
    const sheets: SheetResult[] = [];
    let groupUsedArea = 0;
    let groupTotalArea = 0;
    let groupReusedOffcutsArea = 0;
    let groupReusableOffcutsArea = 0;
    let groupCutsCount = 0;
    let groupCutMeters = 0;
    const groupReusedOffcutIds: string[] = [];

    let newSheetSerial = 0;
    let offcutSerial = 0;

    winner.layouts.forEach((entry, idx) => {
      const sheet = entry.sheet;
      const usedArea = Number(
        (sheet.placedParts.reduce((sum, p) => sum + p.width * p.height, 0) / 1_000_000).toFixed(3),
      );
      const totalArea = Number(((sheet.fullWidth * sheet.fullHeight) / 1_000_000).toFixed(3));
      const cuttingSequence = buildCuttingSequence(sheet.rawCuts, sawMode);
      const sheetCutLengthMeters = Number(
        (cuttingSequence.reduce((sum, c) => sum + c.cutLengthMm, 0) / 1000).toFixed(2),
      );
      const reusable = sheet.freeRects.filter((r) =>
        isReusableRect(r, minOffcutWidthMm, minOffcutHeightMm),
      );

      for (const r of reusable) {
        groupReusableOffcutsArea += (r.width * r.height) / 1_000_000;
      }

      let sheetNumberLabel: number | string;
      if (entry.isOffcut && entry.offcut) {
        offcutSerial++;
        consumedOffcutPool.add(entry.offcut.id);
        groupReusedOffcutIds.push(entry.offcut.id);
        grandReusedOffcutIds.push(entry.offcut.id);
        groupReusedOffcutsArea += totalArea;
        sheetNumberLabel = entry.offcut.barcode
          ? `پرتی ${entry.offcut.barcode}`
          : `پرتی #${offcutSerial}`;
      } else {
        newSheetSerial++;
        sheetNumberLabel = offcutSerial > 0 ? idx + 1 : newSheetSerial;
      }

      sheets.push({
        sheetNumber: sheetNumberLabel,
        isOffcut: entry.isOffcut,
        offcutId: entry.offcut?.id,
        offcutBarcode: entry.offcut?.barcode,
        shelfLocation: entry.offcut?.shelfLocation,
        width: sheet.fullWidth,
        height: sheet.fullHeight,
        usableWidth: sheet.usableWidth,
        usableHeight: sheet.usableHeight,
        kerf: sheet.kerf,
        trim: sheet.trim,
        parts: sheet.placedParts,
        offcuts: sheet.freeRects,
        reusableOffcuts: reusable,
        exclusionZones: sheet.exclusionZones,
        cuttingSequence,
        cutCount: cuttingSequence.length,
        cutLengthMeters: sheetCutLengthMeters,
        maxCuttingStage: sheet.maxStageUsed,
        usedArea,
        totalArea,
        usableArea: (sheet.usableWidth * sheet.usableHeight) / 1_000_000,
        efficiency: totalArea > 0 ? Number(((usedArea / totalArea) * 100).toFixed(1)) : 0,
        unusableArea: Number(Math.max(0, totalArea - usedArea).toFixed(3)),
      });

      groupUsedArea += usedArea;
      groupTotalArea += totalArea;
      groupCutsCount += cuttingSequence.length;
      groupCutMeters += sheetCutLengthMeters;
    });

    const groupPlacedCount = sheets.reduce((sum, s) => sum + s.parts.length, 0);
    const avgEff = groupTotalArea > 0 ? Number(((groupUsedArea / groupTotalArea) * 100).toFixed(1)) : 0;

    materialGroups.push({
      materialId: matId,
      groupKey,
      materialName: matDisplayName,
      sheets,
      unplacedParts: [...blocked, ...winner.unplaced],
      totalPartsCount: expandedParts.length + blocked.length,
      placedPartsCount: groupPlacedCount,
      totalSheetsCount: sheets.length,
      newSheetsCount: winner.newSheetsCount,
      reusedOffcutsCount: winner.reusedOffcutsCount,
      reusedOffcutsAreaM2: Number(groupReusedOffcutsArea.toFixed(3)),
      reusedOffcutIds: groupReusedOffcutIds,
      totalAreaM2: Number(groupTotalArea.toFixed(3)),
      usedAreaM2: Number(groupUsedArea.toFixed(3)),
      wasteAreaM2: Number(Math.max(0, groupTotalArea - groupUsedArea).toFixed(3)),
      reusableOffcutsAreaM2: Number(groupReusableOffcutsArea.toFixed(3)),
      totalCutsCount: groupCutsCount,
      totalCutLengthMeters: Number(groupCutMeters.toFixed(2)),
      averageEfficiency: avgEff,
      candidateEvaluationsCount: strategies.length,
      winningStrategy: {
        sort: winner.strategy.sort,
        heuristic: winner.strategy.heuristic,
        splitRule: winner.strategy.splitRule,
        maxStageUsed: winner.maxStageUsed,
        totalCutsCount: groupCutsCount,
        rotatedCount: winner.rotatedCount,
      },
    });

    grandTotalSheets += sheets.length;
    grandNewSheets += winner.newSheetsCount;
    grandReusedOffcuts += winner.reusedOffcutsCount;
    grandReusedOffcutsAreaM2 += groupReusedOffcutsArea;
    grandTotalParts += groupPlacedCount;
    grandTotalArea += groupTotalArea;
    grandUsedArea += groupUsedArea;
    grandTotalCuts += groupCutsCount;
    grandTotalCutMeters += groupCutMeters;
  });

  const overallEff = grandTotalArea > 0 ? Number(((grandUsedArea / grandTotalArea) * 100).toFixed(1)) : 0;
  const refAreaM2 = ((sheetWidth || 2440) * (sheetHeight || 1220)) / 1_000_000;
  const grandEstimatedSavedSheets =
    refAreaM2 > 0 ? Math.floor(grandReusedOffcutsAreaM2 / refAreaM2 + (grandReusedOffcuts > 0 ? 0.35 : 0)) : 0;

  return {
    groups: materialGroups,
    grandTotalSheets,
    grandNewSheets,
    grandReusedOffcuts,
    grandReusedOffcutsAreaM2: Number(grandReusedOffcutsAreaM2.toFixed(3)),
    grandReusedOffcutIds,
    grandEstimatedSavedSheets,
    grandEstimatedSavings: Math.round(grandEstimatedSavedSheets * sheetPrice),
    grandTotalParts,
    grandTotalAreaM2: Number(grandTotalArea.toFixed(3)),
    grandUsedAreaM2: Number(grandUsedArea.toFixed(3)),
    grandTotalCuts,
    grandTotalCutMeters: Number(grandTotalCutMeters.toFixed(2)),
    overallEfficiency: overallEff,
    totalCandidatesEvaluated,
  };
}

export interface SheetSizeCandidate extends SheetDimension {
  id: string;
  price?: number;
}

export const DEFAULT_SHEET_CANDIDATES: SheetSizeCandidate[] = [
  { id: '2440x1220', ...STANDARD_SHEETS['2440x1220'] },
  { id: '3660x1830', ...STANDARD_SHEETS['3660x1830'] },
  { id: '2800x2070', ...STANDARD_SHEETS['2800x2070'] },
  { id: '2800x1220', name: 'ورق ۲۸۰ × ۱۲۲ سانتی‌متر (چینی/ترک)', width: 2800, height: 1220 },
];

/**
 * مقایسه هوشمند سایزهای مختلف ورق خام (Which sheet?) برای انتخاب کم‌مصرف‌ترین ابعاد
 */
export function compareSheetSizes(
  rawParts: RawPartItem[],
  candidates: SheetSizeCandidate[] = DEFAULT_SHEET_CANDIDATES,
  baseOptions: Omit<NestingOptions, 'sheetWidth' | 'sheetHeight'> = {},
): SheetSizeComparisonItem[] {
  const results = candidates.map((cand) => {
    const res = optimizeMultiMaterial(rawParts, {
      ...baseOptions,
      sheetWidth: cand.width,
      sheetHeight: cand.height,
      sheetPrice: cand.price ?? baseOptions.sheetPrice ?? 1_000_000,
    });

    const unplacedCount = res.groups.reduce((sum, g) => sum + g.unplacedParts.length, 0);
    const reusableOffcutsAreaM2 = Number(
      res.groups.reduce((sum, g) => sum + g.reusableOffcutsAreaM2, 0).toFixed(3),
    );
    const wasteAreaM2 = Number(Math.max(0, res.grandTotalAreaM2 - res.grandUsedAreaM2).toFixed(3));
    const unitPrice = cand.price ?? baseOptions.sheetPrice ?? 0;

    return {
      id: cand.id,
      name: cand.name,
      width: cand.width,
      height: cand.height,
      totalSheets: res.grandTotalSheets,
      newSheets: res.grandNewSheets,
      reusedOffcuts: res.grandReusedOffcuts,
      overallEfficiency: res.overallEfficiency,
      wasteAreaM2,
      reusableOffcutsAreaM2,
      totalCuts: res.grandTotalCuts,
      totalCutMeters: res.grandTotalCutMeters,
      unplacedCount,
      estimatedMaterialCost: res.grandNewSheets * unitPrice,
      isRecommended: false,
    };
  });

  if (results.length > 0) {
    const sorted = [...results].sort((a, b) => {
      if (a.unplacedCount !== b.unplacedCount) return a.unplacedCount - b.unplacedCount;
      if (baseOptions.goal === 'min_cost' && a.estimatedMaterialCost !== b.estimatedMaterialCost) {
        return a.estimatedMaterialCost - b.estimatedMaterialCost;
      }
      if (Math.abs(a.wasteAreaM2 - b.wasteAreaM2) > 0.05) return a.wasteAreaM2 - b.wasteAreaM2;
      if (a.overallEfficiency !== b.overallEfficiency) return b.overallEfficiency - a.overallEfficiency;
      return a.newSheets - b.newSheets;
    });
    sorted[0].isRecommended = true;
  }

  return results;
}
