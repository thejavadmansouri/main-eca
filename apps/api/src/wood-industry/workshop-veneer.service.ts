import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LabelsService } from '../labels/labels.service';
import { PrismaService } from '../prisma/prisma.service';
import { resolvePieceRoute } from './piece-routing';
import { normalizeStationCode } from './station-registry';
import {
  ConsumeVeneerStockDto,
  CreateVeneerStockDto,
  PlanVeneerLayoutDto,
  UpdateVeneerStockDto,
} from './dto/workshop-veneer.dto';

export interface VeneerPlacement {
  partId?: string;
  partName: string;
  pieceIndex: number;
  bedIndex: number;
  xMm: number;
  yMm: number;
  yInBedMm: number;
  placedWidthMm: number;
  placedLengthMm: number;
  rawWidthMm: number;
  rawLengthMm: number;
  rotated: boolean;
  splicedLeavesAcross?: number;
}

export interface VeneerPressBed {
  bedIndex: number;
  widthMm: number;
  usedLengthMm: number;
  piecesCount: number;
  placements: VeneerPlacement[];
}

export interface VeneerExcludedPart {
  partId?: string;
  partName: string;
  reason: 'STATION_MISMATCH' | 'COLOR_MISMATCH';
  detail: string;
}

export interface VeneerLayoutFilteringSummary {
  targetStation: 'VACUUM' | 'VENEER_PRESS' | null;
  targetColorCode: string | null;
  targetColorName: string | null;
  totalOrderRows: number;
  includedRows: number;
  excludedByStationCount: number;
  excludedByColorCount: number;
  untaggedColorRows: number;
  excludedParts: VeneerExcludedPart[];
}

const RAW_CORE_BOARD_RE =
  /^\s*(?:mdf|hdf|ام[\u200c\s]?دی[\u200c\s]?اف|نئوپان|تخته|چوب)?[\s\-_/]*(?:خام|raw)(?=$|[\s,،.\-_/()\d])|raw[\s\-_]*mdf/i;
const BOARD_ONLY_NOISE_RE =
  /(?:^|[\s,،.\-_/()])(?:mdf|hdf|plywood|melamine|ام[\u200c\s]?دی[\u200c\s]?اف|نئوپان|خام|ملامینه|میل|mm)(?=$|[\s,،.\-_/()])|\d+(?:\.\d+)?[\s\u200c]*(?:mm|میل)/gi;

export function normalizeColorToken(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function compactColorCode(value: string): string {
  return value.replace(/[\s\-_/]+/g, '');
}

export function extractPartColorSignals(item: any): string[] {
  const snapshot = item?.designSnapshot && typeof item.designSnapshot === 'object' ? item.designSnapshot : {};
  const material = snapshot?.material && typeof snapshot.material === 'object' ? snapshot.material : {};
  const doorSpec = snapshot?.doorSpec && typeof snapshot.doorSpec === 'object' ? snapshot.doorSpec : {};

  const candidates: string[] = [];
  const push = (val: unknown) => {
    const str = typeof val === 'string' ? val.trim() : '';
    if (str) candidates.push(str);
  };

  push(item?.colorCode);
  push(material?.realSampleCode);
  push(material?.colorSlot);
  push(material?.displayColor);
  push(doorSpec?.ralCode);
  push(snapshot?.ralCode);
  push(snapshot?.colorCode);
  push(snapshot?.membraneCode);
  push(snapshot?.veneerCode);

  if (typeof item?.notes === 'string' && item.notes.trim()) {
    const noteMatch = item.notes.match(/(?:کد\s*رنگ|رنگ|color|code)\s*[:：]\s*([^\n،,;]+)/i);
    if (noteMatch?.[1]) push(noteMatch[1]);
  }

  const matType = typeof item?.materialType === 'string' ? item.materialType.trim() : '';
  if (matType && !RAW_CORE_BOARD_RE.test(matType)) {
    const codeMatches = matType.match(/\b[A-Za-z]{2,5}[-\s]?\d{2,5}\b/g);
    if (codeMatches) {
      for (const m of codeMatches) push(m);
    }
    const stripped = matType.replace(BOARD_ONLY_NOISE_RE, ' ').replace(/\s+/g, ' ').trim();
    if (stripped.length >= 2) {
      push(matType);
    }
  }

  const seen = new Set<string>();
  const unique: string[] = [];
  for (const raw of candidates) {
    const norm = normalizeColorToken(raw);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    unique.push(raw);
  }
  return unique;
}

interface ExpandablePiece {
  partId?: string;
  partName: string;
  pieceIndex: number;
  rawLengthMm: number;
  rawWidthMm: number;
  grainDirection: string;
}

const DEFAULT_PACKING_PARAMS: Record<
  string,
  { edgeAllowanceMm: number; partGapMm: number; maxBedLengthMm: number }
> = {
  PVC_MEMBRANE_ROLL: {
    edgeAllowanceMm: 30,
    partGapMm: 50,
    maxBedLengthMm: 2800,
  },
  FLEECE_VENEER_ROLL: {
    edgeAllowanceMm: 15,
    partGapMm: 15,
    maxBedLengthMm: 2800,
  },
  NATURAL_VENEER_BUNDLE: {
    edgeAllowanceMm: 15,
    partGapMm: 10,
    maxBedLengthMm: 2500,
  },
};

@Injectable()
export class WorkshopVeneerService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly labelsService?: LabelsService,
  ) {}

  private computeStatus(
    remainingLengthMm: number,
    lowStockThresholdMm: number,
  ): 'AVAILABLE' | 'LOW' | 'DEPLETED' {
    if (remainingLengthMm <= 50) return 'DEPLETED';
    if (remainingLengthMm <= lowStockThresholdMm) return 'LOW';
    return 'AVAILABLE';
  }

  private generateBarcode(): string {
    const ym = new Date().toISOString().slice(2, 7).replace('-', '');
    const rnd = Math.floor(1000 + Math.random() * 9000);
    return `VNR-${ym}-${rnd}`;
  }

  async listStock(filters?: {
    stockKind?: string;
    colorCode?: string;
    status?: string;
    q?: string;
  }) {
    const where: any = {};
    if (filters?.stockKind) where.stockKind = filters.stockKind;
    if (filters?.colorCode) {
      where.colorCode = { contains: filters.colorCode, mode: 'insensitive' };
    }
    if (filters?.status) where.status = filters.status;
    if (filters?.q?.trim()) {
      const q = filters.q.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { barcode: { contains: q, mode: 'insensitive' } },
        { colorCode: { contains: q, mode: 'insensitive' } },
        { colorName: { contains: q, mode: 'insensitive' } },
        { shelfLocation: { contains: q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.veneerStockItem.findMany({
      where,
      orderBy: [{ status: 'asc' }, { colorCode: 'asc' }, { updatedAt: 'desc' }],
      include: {
        _count: { select: { consumptions: true } },
      },
    });
  }

  async resolveByScan(scan: string) {
    const clean = decodeURIComponent(scan || '').trim();
    if (!clean) {
      throw new BadRequestException('کد یا بارکد رول روکش الزامی است.');
    }
    const item = await this.prisma.veneerStockItem.findFirst({
      where: { OR: [{ barcode: clean }, { id: clean }] },
      include: {
        consumptions: {
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: {
            productionOrder: { select: { code: true, projectTitle: true, customerName: true } },
          },
        },
      },
    });
    if (!item) {
      throw new NotFoundException('رول یا بسته روکش با این بارکد پیدا نشد.');
    }
    return item;
  }

  async createStock(dto: CreateVeneerStockDto) {
    const barcode = dto.barcode?.trim() || this.generateBarcode();
    const existing = await this.prisma.veneerStockItem.findUnique({
      where: { barcode },
    });
    if (existing) {
      throw new BadRequestException(`بارکد «${barcode}» قبلاً برای رول دیگری ثبت شده است.`);
    }

    const remaining = dto.remainingLengthMm ?? dto.initialLengthMm;
    const threshold = dto.lowStockThresholdMm ?? 5000;
    const stockKind = dto.stockKind ?? 'PVC_MEMBRANE_ROLL';

    return this.prisma.veneerStockItem.create({
      data: {
        barcode,
        name: dto.name.trim(),
        stockKind,
        colorCode: dto.colorCode.trim(),
        colorName: dto.colorName?.trim() || null,
        finishType: dto.finishType?.trim() || null,
        widthMm: dto.widthMm,
        initialLengthMm: dto.initialLengthMm,
        remainingLengthMm: remaining,
        thicknessMm: dto.thicknessMm ?? 0.4,
        leafCount: dto.leafCount ?? null,
        remainingLeaves: dto.leafCount ?? null,
        grainDirection: dto.grainDirection ?? 'LENGTHWISE',
        warehouseId: dto.warehouseId || null,
        shelfLocation: dto.shelfLocation?.trim() || null,
        lotNumber: dto.lotNumber?.trim() || null,
        unitPricePerSqM: dto.unitPricePerSqM ?? 0,
        lowStockThresholdMm: threshold,
        status: this.computeStatus(remaining, threshold),
        notes: dto.notes?.trim() || null,
      },
    });
  }

  async updateStock(id: string, dto: UpdateVeneerStockDto) {
    const existing = await this.prisma.veneerStockItem.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('رول روکش مورد نظر یافت نشد.');
    }

    const nextRemaining = dto.remainingLengthMm ?? existing.remainingLengthMm;
    const nextStatus =
      dto.status ??
      this.computeStatus(nextRemaining, existing.lowStockThresholdMm);

    return this.prisma.veneerStockItem.update({
      where: { id },
      data: {
        name: dto.name !== undefined ? dto.name.trim() : existing.name,
        colorCode:
          dto.colorCode !== undefined ? dto.colorCode.trim() : existing.colorCode,
        colorName:
          dto.colorName !== undefined ? dto.colorName?.trim() || null : existing.colorName,
        finishType:
          dto.finishType !== undefined ? dto.finishType?.trim() || null : existing.finishType,
        remainingLengthMm: nextRemaining,
        remainingLeaves:
          dto.remainingLeaves !== undefined ? dto.remainingLeaves : existing.remainingLeaves,
        shelfLocation:
          dto.shelfLocation !== undefined ? dto.shelfLocation?.trim() || null : existing.shelfLocation,
        unitPricePerSqM:
          dto.unitPricePerSqM !== undefined ? dto.unitPricePerSqM : existing.unitPricePerSqM,
        status: nextStatus,
        notes: dto.notes !== undefined ? dto.notes?.trim() || null : existing.notes,
      },
    });
  }

  /**
   * گزارش تجمیعی موجودی و مصرف واقعی بر اساس کد رنگ و نوع روکش (ممبران / فلیس / بندل طبیعی).
   */
  async getColorAndStockSummary() {
    const [stocks, logs] = await Promise.all([
      this.prisma.veneerStockItem.findMany(),
      this.prisma.veneerConsumptionLog.findMany({
        include: {
          veneerStock: { select: { colorCode: true, colorName: true, stockKind: true } },
        },
      }),
    ]);

    const map = new Map<
      string,
      {
        colorCode: string;
        colorName: string | null;
        stockKind: string;
        rollsCount: number;
        activeRollsCount: number;
        lowRollsCount: number;
        totalInitialMeters: number;
        totalRemainingMeters: number;
        totalConsumedMeters: number;
        totalConsumedAreaSqM: number;
        totalConsumedCostRials: number;
      }
    >();

    for (const item of stocks) {
      const key = `${item.colorCode}::${item.stockKind}`;
      const entry = map.get(key) ?? {
        colorCode: item.colorCode,
        colorName: item.colorName ?? null,
        stockKind: item.stockKind,
        rollsCount: 0,
        activeRollsCount: 0,
        lowRollsCount: 0,
        totalInitialMeters: 0,
        totalRemainingMeters: 0,
        totalConsumedMeters: 0,
        totalConsumedAreaSqM: 0,
        totalConsumedCostRials: 0,
      };
      entry.rollsCount += 1;
      if (item.status !== 'DEPLETED') entry.activeRollsCount += 1;
      if (item.status === 'LOW') entry.lowRollsCount += 1;
      entry.totalInitialMeters += item.initialLengthMm / 1000;
      entry.totalRemainingMeters += item.remainingLengthMm / 1000;
      if (!entry.colorName && item.colorName) entry.colorName = item.colorName;
      map.set(key, entry);
    }

    for (const log of logs) {
      const colorCode = log.veneerStock?.colorCode ?? 'نامشخص';
      const stockKind = log.veneerStock?.stockKind ?? 'PVC_MEMBRANE_ROLL';
      const key = `${colorCode}::${stockKind}`;
      const entry = map.get(key) ?? {
        colorCode,
        colorName: log.veneerStock?.colorName ?? null,
        stockKind,
        rollsCount: 0,
        activeRollsCount: 0,
        lowRollsCount: 0,
        totalInitialMeters: 0,
        totalRemainingMeters: 0,
        totalConsumedMeters: 0,
        totalConsumedAreaSqM: 0,
        totalConsumedCostRials: 0,
      };
      entry.totalConsumedMeters += (log.usedLengthMm || 0) / 1000;
      entry.totalConsumedAreaSqM += log.grossConsumedAreaSqM || 0;
      entry.totalConsumedCostRials += log.costAmount || 0;
      map.set(key, entry);
    }

    const byColor = Array.from(map.values())
      .map((row) => ({
        ...row,
        totalInitialMeters: Number(row.totalInitialMeters.toFixed(2)),
        totalRemainingMeters: Number(row.totalRemainingMeters.toFixed(2)),
        totalConsumedMeters: Number(row.totalConsumedMeters.toFixed(2)),
        totalConsumedAreaSqM: Number(row.totalConsumedAreaSqM.toFixed(2)),
        totalConsumedCostRials: Math.round(row.totalConsumedCostRials),
      }))
      .sort((a, b) => b.totalRemainingMeters - a.totalRemainingMeters);

    return {
      totals: {
        totalRolls: stocks.length,
        activeRolls: stocks.filter((s) => s.status !== 'DEPLETED').length,
        lowStockRolls: stocks.filter((s) => s.status === 'LOW').length,
        totalRemainingMeters: Number(
          (stocks.reduce((s, r) => s + r.remainingLengthMm, 0) / 1000).toFixed(2),
        ),
        totalConsumedMeters: Number(
          (logs.reduce((s, l) => s + l.usedLengthMm, 0) / 1000).toFixed(2),
        ),
        totalConsumedCostRials: Math.round(
          logs.reduce((s, l) => s + (l.costAmount || 0), 0),
        ),
      },
      byColor,
      lowStockItems: stocks.filter((s) => s.status === 'LOW').slice(0, 12),
    };
  }

  /**
   * موتور هوشمند چیدمان قطعات روی عرض رول ممبران/وکیوم/فلیس برای کمینه‌کردن متراژ مصرفی.
   */
  async planVeneerRollLayout(dto: PlanVeneerLayoutDto) {
    let stock: any = null;
    if (dto.veneerStockId) {
      stock = await this.prisma.veneerStockItem.findUnique({
        where: { id: dto.veneerStockId },
      });
      if (!stock) {
        throw new NotFoundException('رول روکش انتخاب‌شده پیدا نشد.');
      }
    }

    const stockKind = dto.stockKind ?? stock?.stockKind ?? 'PVC_MEMBRANE_ROLL';
    const rollWidthMm = dto.rollWidthMm ?? stock?.widthMm ?? 1400;
    const remainingLengthMm = dto.remainingLengthMm ?? stock?.remainingLengthMm ?? 50000;
    const rollGrain = dto.grainDirection ?? stock?.grainDirection ?? 'LENGTHWISE';

    const defaults =
      DEFAULT_PACKING_PARAMS[stockKind] ?? DEFAULT_PACKING_PARAMS.PVC_MEMBRANE_ROLL;
    const edgeAllowanceMm = dto.edgeAllowanceMm ?? defaults.edgeAllowanceMm;
    const partGapMm = dto.partGapMm ?? defaults.partGapMm;
    const maxBedLengthMm = dto.maxBedLengthMm ?? defaults.maxBedLengthMm;
    const sideMarginMm = 15;
    const usableWidthMm = Math.max(40, rollWidthMm - sideMarginMm * 2);

    const targetStation = this.resolveTargetStation(dto, stockKind);
    const effectiveColorCode = (dto.colorCode ?? stock?.colorCode ?? '').trim();
    const effectiveColorName = (stock?.colorName ?? '').trim();
    let filteringSummary: VeneerLayoutFilteringSummary | null = null;

    let sourceParts = dto.parts ?? [];
    if (sourceParts.length === 0 && dto.productionOrderId) {
      const orderParts = await this.prisma.cuttingListItem.findMany({
        where: { productionOrderId: dto.productionOrderId },
        orderBy: { createdAt: 'asc' },
        include: {
          productionOrder: { select: { customRoute: true } },
        },
      });
      if (orderParts.length === 0) {
        throw new BadRequestException('حداقل یک قطعه یا سفارش دارای لیست برش لازم است.');
      }

      const orderCustomRoute = Array.isArray((orderParts[0] as any)?.productionOrder?.customRoute)
        ? ((orderParts[0] as any).productionOrder.customRoute as string[])
        : null;
      const shouldFilterByStation = dto.filterByStation !== false;
      const shouldFilterByColor =
        dto.filterByColor !== false && Boolean(effectiveColorCode || effectiveColorName);

      const excludedParts: VeneerExcludedPart[] = [];
      let excludedByStationCount = 0;
      let excludedByColorCount = 0;
      let untaggedColorRows = 0;

      const eligible = orderParts.filter((p) => {
        if (shouldFilterByStation) {
          const stationCheck = this.matchesTargetStation(p, orderCustomRoute, targetStation);
          if (!stationCheck.matched) {
            excludedByStationCount += 1;
            const targetLabel = targetStation === 'VACUUM' ? 'پرس وکیوم' : 'پرس روکش';
            excludedParts.push({
              partId: p.id,
              partName: p.partName,
              reason: 'STATION_MISMATCH',
              detail: `مسیر قطعه (${stationCheck.route.join(' ← ') || 'نامشخص'}) شامل ایستگاه ${targetLabel} نیست`,
            });
            return false;
          }
        }

        if (shouldFilterByColor) {
          const colorCheck = this.matchesTargetColor(p, effectiveColorCode, effectiveColorName);
          if (colorCheck.untagged) {
            untaggedColorRows += 1;
          } else if (!colorCheck.matched) {
            excludedByColorCount += 1;
            excludedParts.push({
              partId: p.id,
              partName: p.partName,
              reason: 'COLOR_MISMATCH',
              detail: `رنگ قطعه (${colorCheck.detectedColor ?? 'نامشخص'}) با رول (${effectiveColorCode || effectiveColorName}) مطابقت ندارد`,
            });
            return false;
          }
        }

        return true;
      });

      filteringSummary = {
        targetStation: shouldFilterByStation ? targetStation : null,
        targetColorCode: effectiveColorCode || null,
        targetColorName: effectiveColorName || null,
        totalOrderRows: orderParts.length,
        includedRows: eligible.length,
        excludedByStationCount,
        excludedByColorCount,
        untaggedColorRows,
        excludedParts,
      };

      sourceParts = eligible.map((p) => ({
        partId: p.id,
        partName: p.partName,
        lengthMm: p.lengthMm,
        widthMm: p.widthMm,
        thicknessMm: p.thicknessMm,
        quantity: p.quantity,
        grainDirection: p.grainDirection,
      }));

      if (sourceParts.length === 0) {
        return {
          productionOrderId: dto.productionOrderId,
          veneerStock: stock,
          stockKind,
          rollWidthMm,
          usableWidthMm,
          remainingLengthMm,
          requiredLengthMm: 0,
          requiredMeters: 0,
          remainingAfterMm: Math.round(remainingLengthMm),
          isEnoughInRoll: true,
          shortageMm: 0,
          leavesNeeded: stockKind === 'NATURAL_VENEER_BUNDLE' ? 0 : null,
          edgeAllowanceMm,
          partGapMm,
          maxBedLengthMm,
          placedPiecesCount: 0,
          totalPiecesRequested: 0,
          unplacedParts: [],
          netPiecesAreaSqM: 0,
          grossRollAreaSqM: 0,
          wastePercent: 0,
          estimatedCostRials: 0,
          bedsCount: 0,
          beds: [],
          sameColorAlternatives: [],
          filteringSummary,
        };
      }
    }

    if (sourceParts.length === 0) {
      throw new BadRequestException('حداقل یک قطعه یا سفارش دارای لیست برش لازم است.');
    }

    const expanded: ExpandablePiece[] = [];
    for (const p of sourceParts) {
      const qty = Math.max(1, Math.min(200, Math.floor(p.quantity ?? 1) || 1));
      for (let i = 1; i <= qty; i++) {
        expanded.push({
          partId: p.partId,
          partName: p.partName,
          pieceIndex: i,
          rawLengthMm: p.lengthMm,
          rawWidthMm: p.widthMm,
          grainDirection: p.grainDirection || 'NONE',
        });
      }
    }

    // ترتیب نزولی بر اساس مساحت و بیشترین بعد (First-Fit / Best-Shelf Decreasing)
    expanded.sort((a, b) => {
      const areaDiff = b.rawLengthMm * b.rawWidthMm - a.rawLengthMm * a.rawWidthMm;
      if (areaDiff !== 0) return areaDiff;
      return Math.max(b.rawLengthMm, b.rawWidthMm) - Math.max(a.rawLengthMm, a.rawWidthMm);
    });

    interface Shelf {
      yStartMm: number;
      heightMm: number;
      usedWidthMm: number;
      isSpliced?: boolean;
      items: Array<VeneerPlacement & { occWidth: number; occLength: number }>;
    }

    const shelves: Shelf[] = [];
    const unplacedParts: Array<{ partName: string; reason: string }> = [];
    let leavesNeeded = 0;

    for (const piece of expanded) {
      const canRotate =
        dto.allowGrainRotation === true ||
        rollGrain === 'NONE' ||
        piece.grainDirection === 'NONE';

      const normalW = piece.rawWidthMm + edgeAllowanceMm * 2;
      const normalL = piece.rawLengthMm + edgeAllowanceMm * 2;
      const rotW = piece.rawLengthMm + edgeAllowanceMm * 2;
      const rotL = piece.rawWidthMm + edgeAllowanceMm * 2;

      const candidates: Array<{ w: number; l: number; rotated: boolean }> = [];
      if (normalW <= usableWidthMm) {
        candidates.push({ w: normalW, l: normalL, rotated: false });
      }
      if (canRotate && rotW <= usableWidthMm && (rotW !== normalW || rotL !== normalL)) {
        candidates.push({ w: rotW, l: rotL, rotated: true });
      }

      // حالت وصاله‌زنی برگ‌های روکش طبیعی وقتی عرض برگ از عرض قطعه کوچک‌تر است
      if (candidates.length === 0 && stockKind === 'NATURAL_VENEER_BUNDLE') {
        const across = Math.max(1, Math.ceil(normalW / usableWidthMm));
        const totalStripLen = normalL;
        const lastShelf = shelves[shelves.length - 1];
        const yStart = lastShelf ? lastShelf.yStartMm + lastShelf.heightMm + partGapMm : 0;
        const placed: VeneerPlacement & { occWidth: number; occLength: number } = {
          partId: piece.partId,
          partName: piece.partName,
          pieceIndex: piece.pieceIndex,
          bedIndex: 1,
          xMm: sideMarginMm,
          yMm: yStart,
          yInBedMm: yStart,
          placedWidthMm: Math.min(usableWidthMm, normalW),
          placedLengthMm: totalStripLen,
          rawWidthMm: piece.rawWidthMm,
          rawLengthMm: piece.rawLengthMm,
          rotated: false,
          splicedLeavesAcross: across,
          occWidth: usableWidthMm,
          occLength: totalStripLen,
        };
        shelves.push({
          yStartMm: yStart,
          heightMm: totalStripLen,
          usedWidthMm: usableWidthMm,
          isSpliced: true,
          items: [placed],
        });
        leavesNeeded += across * Math.max(1, Math.ceil(totalStripLen / (stock?.initialLengthMm || 2500)));
        continue;
      }

      if (candidates.length === 0) {
        unplacedParts.push({
          partName: `${piece.partName} (${Math.round(piece.rawLengthMm)}×${Math.round(piece.rawWidthMm)})`,
          reason: canRotate
            ? `حتی با چرخش از عرض مفید رول (${Math.round(usableWidthMm)} mm) بزرگ‌تر است`
            : `بدون چرخش (قفل رگه) در عرض مفید رول (${Math.round(usableWidthMm)} mm) جا نمی‌شود`,
        });
        continue;
      }

      // اول تلاش می‌کنیم داخل قفسه‌های باز فعلی جا بدهیم با کمترین اتلاف طول و عرض
      let bestExisting: {
        shelf: Shelf;
        cand: { w: number; l: number; rotated: boolean };
        score: number;
      } | null = null;

      for (const shelf of shelves) {
        for (const cand of candidates) {
          const xNeeded = shelf.usedWidthMm === 0 ? cand.w : shelf.usedWidthMm + partGapMm + cand.w;
          if (xNeeded <= usableWidthMm) {
            const heightGrowth = Math.max(0, cand.l - shelf.heightMm);
            const leftoverWidth = usableWidthMm - xNeeded;
            const score = heightGrowth * 10000 + leftoverWidth;
            if (!bestExisting || score < bestExisting.score) {
              bestExisting = { shelf, cand, score };
            }
          }
        }
      }

      if (bestExisting) {
        const { shelf, cand } = bestExisting;
        const xMm =
          sideMarginMm + (shelf.usedWidthMm === 0 ? 0 : shelf.usedWidthMm + partGapMm);
        shelf.usedWidthMm = xMm - sideMarginMm + cand.w;
        shelf.heightMm = Math.max(shelf.heightMm, cand.l);
        shelf.items.push({
          partId: piece.partId,
          partName: piece.partName,
          pieceIndex: piece.pieceIndex,
          bedIndex: 1,
          xMm,
          yMm: shelf.yStartMm,
          yInBedMm: shelf.yStartMm,
          placedWidthMm: cand.w,
          placedLengthMm: cand.l,
          rawWidthMm: piece.rawWidthMm,
          rawLengthMm: piece.rawLengthMm,
          rotated: cand.rotated,
          occWidth: cand.w,
          occLength: cand.l,
        });
      } else {
        // ردیف جدید: جهتی را می‌گیریم که کوتاه‌ترین طول مصرفی از رول را بسازد
        candidates.sort((a, b) => a.l - b.l || usableWidthMm - a.w - (usableWidthMm - b.w));
        const chosen = candidates[0]!;
        const lastShelf = shelves[shelves.length - 1];
        const yStart = lastShelf ? lastShelf.yStartMm + lastShelf.heightMm + partGapMm : 0;
        const shelf: Shelf = {
          yStartMm: yStart,
          heightMm: chosen.l,
          usedWidthMm: chosen.w,
          items: [
            {
              partId: piece.partId,
              partName: piece.partName,
              pieceIndex: piece.pieceIndex,
              bedIndex: 1,
              xMm: sideMarginMm,
              yMm: yStart,
              yInBedMm: yStart,
              placedWidthMm: chosen.w,
              placedLengthMm: chosen.l,
              rawWidthMm: piece.rawWidthMm,
              rawLengthMm: piece.rawLengthMm,
              rotated: chosen.rotated,
              occWidth: chosen.w,
              occLength: chosen.l,
            },
          ],
        };
        shelves.push(shelf);
      }
    }

    if (stockKind === 'NATURAL_VENEER_BUNDLE') {
      const leafLengthMm = stock?.initialLengthMm || 2500;
      const nonSplicedShelves = shelves.filter((s) => !s.isSpliced);
      let currentLeafUsedMm = 0;
      for (const s of nonSplicedShelves) {
        if (s.heightMm > leafLengthMm) {
          leavesNeeded += Math.ceil(s.heightMm / leafLengthMm);
          currentLeafUsedMm = 0;
        } else if (
          currentLeafUsedMm === 0 ||
          currentLeafUsedMm + partGapMm + s.heightMm > leafLengthMm
        ) {
          leavesNeeded += 1;
          currentLeafUsedMm = s.heightMm;
        } else {
          currentLeafUsedMm += partGapMm + s.heightMm;
        }
      }
    }

    // تقسیم ردیف‌ها روی میزهای پرس وکیوم (`maxBedLengthMm`)
    const beds: VeneerPressBed[] = [];
    let currentBedIndex = 1;
    let bedOriginY = 0;
    let currentBedUsedLen = 0;
    let currentBedPlacements: VeneerPlacement[] = [];
    let totalRollLengthMm = 0;

    for (const shelf of shelves) {
      if (
        currentBedPlacements.length > 0 &&
        shelf.yStartMm + shelf.heightMm - bedOriginY > maxBedLengthMm
      ) {
        beds.push({
          bedIndex: currentBedIndex,
          widthMm: rollWidthMm,
          usedLengthMm: Math.round(currentBedUsedLen),
          piecesCount: currentBedPlacements.length,
          placements: currentBedPlacements,
        });
        currentBedIndex += 1;
        bedOriginY = shelf.yStartMm;
        currentBedPlacements = [];
        currentBedUsedLen = 0;
      }

      const shelfYInBed = shelf.yStartMm - bedOriginY;
      currentBedUsedLen = Math.max(currentBedUsedLen, shelfYInBed + shelf.heightMm);
      totalRollLengthMm = Math.max(totalRollLengthMm, shelf.yStartMm + shelf.heightMm);

      for (const item of shelf.items) {
        const { occWidth: _w, occLength: _l, ...clean } = item;
        currentBedPlacements.push({
          ...clean,
          bedIndex: currentBedIndex,
          yInBedMm: Math.round(shelfYInBed),
        });
      }
    }

    if (currentBedPlacements.length > 0) {
      beds.push({
        bedIndex: currentBedIndex,
        widthMm: rollWidthMm,
        usedLengthMm: Math.round(currentBedUsedLen),
        piecesCount: currentBedPlacements.length,
        placements: currentBedPlacements,
      });
    }

    const requiredLengthMm = Math.round(totalRollLengthMm);
    const requiredMeters = Number((requiredLengthMm / 1000).toFixed(2));
    const placedCount = beds.reduce((s, b) => s + b.piecesCount, 0);
    const netPiecesAreaSqM = Number(
      beds
        .reduce(
          (sum, b) =>
            sum +
            b.placements.reduce(
              (bs, p) => bs + (p.rawLengthMm * p.rawWidthMm) / 1_000_000,
              0,
            ),
          0,
        )
        .toFixed(3),
    );
    const grossRollAreaSqM = Number(
      ((rollWidthMm * requiredLengthMm) / 1_000_000).toFixed(3),
    );
    const wastePercent =
      grossRollAreaSqM > 0
        ? Number(
            (
              Math.max(0, (grossRollAreaSqM - netPiecesAreaSqM) / grossRollAreaSqM) *
              100
            ).toFixed(1),
          )
        : 0;
    const isEnoughInRoll = remainingLengthMm >= requiredLengthMm;

    let sameColorAlternatives: any[] = [];
    if (!isEnoughInRoll && stock?.colorCode) {
      sameColorAlternatives = await this.prisma.veneerStockItem.findMany({
        where: {
          id: { not: stock.id },
          colorCode: stock.colorCode,
          status: { in: ['AVAILABLE', 'LOW'] },
          remainingLengthMm: { gt: 0 },
        },
        orderBy: { remainingLengthMm: 'desc' },
        take: 5,
      });
    }

    const estimatedCostRials = Math.round(
      grossRollAreaSqM * (stock?.unitPricePerSqM ?? 0),
    );

    return {
      productionOrderId: dto.productionOrderId ?? null,
      veneerStock: stock,
      stockKind,
      rollWidthMm,
      usableWidthMm,
      remainingLengthMm,
      requiredLengthMm,
      requiredMeters,
      remainingAfterMm: Math.max(0, Math.round(remainingLengthMm - requiredLengthMm)),
      isEnoughInRoll,
      shortageMm: isEnoughInRoll ? 0 : Math.round(requiredLengthMm - remainingLengthMm),
      leavesNeeded: stockKind === 'NATURAL_VENEER_BUNDLE' ? leavesNeeded : null,
      edgeAllowanceMm,
      partGapMm,
      maxBedLengthMm,
      placedPiecesCount: placedCount,
      totalPiecesRequested: expanded.length,
      unplacedParts,
      netPiecesAreaSqM,
      grossRollAreaSqM,
      wastePercent,
      estimatedCostRials,
      bedsCount: beds.length,
      beds,
      sameColorAlternatives,
      filteringSummary,
    };
  }

  private resolveTargetStation(
    dto: PlanVeneerLayoutDto,
    stockKind: string,
  ): 'VACUUM' | 'VENEER_PRESS' {
    if (dto.stationCode === 'VACUUM' || dto.stationCode === 'VENEER_PRESS') {
      return dto.stationCode;
    }
    return stockKind === 'PVC_MEMBRANE_ROLL' ? 'VACUUM' : 'VENEER_PRESS';
  }

  private matchesTargetStation(
    item: any,
    orderCustomRoute: string[] | null,
    targetStation: 'VACUUM' | 'VENEER_PRESS',
  ): { matched: boolean; route: string[] } {
    const route = resolvePieceRoute(orderCustomRoute, item).route;
    const coatingType = String(item?.designSnapshot?.material?.coatingType ?? '')
      .trim()
      .toUpperCase();
    const currentStation = normalizeStationCode(item?.currentStationCode);

    if (targetStation === 'VACUUM') {
      const matched =
        route.includes('VACUUM') ||
        (!route.includes('VENEER_PRESS') && coatingType === 'PVC_MEMBRANE') ||
        (!route.includes('VENEER_PRESS') &&
          !route.includes('PAINT') &&
          currentStation === 'VACUUM');
      return { matched, route };
    }

    const matched =
      route.includes('VENEER_PRESS') ||
      (!route.includes('VACUUM') && coatingType === 'WOOD_VENEER') ||
      (!route.includes('VACUUM') &&
        !route.includes('PAINT') &&
        currentStation === 'VENEER_PRESS');
    return { matched, route };
  }

  private matchesTargetColor(
    item: any,
    targetColorCode: string,
    targetColorName: string,
  ): { matched: boolean; untagged: boolean; detectedColor: string | null } {
    const normCode = normalizeColorToken(targetColorCode);
    const compactTarget = compactColorCode(normCode);
    const normName = normalizeColorToken(targetColorName);
    if (!normCode && !normName) {
      return { matched: true, untagged: false, detectedColor: null };
    }

    const signals = extractPartColorSignals(item);
    if (signals.length === 0) {
      return { matched: true, untagged: true, detectedColor: null };
    }

    const matched = signals.some((raw) => {
      const normSig = normalizeColorToken(raw);
      const compactSig = compactColorCode(normSig);
      if (normCode) {
        if (
          normSig === normCode ||
          normSig.includes(normCode) ||
          compactSig === compactTarget ||
          (compactTarget.length >= 3 && compactSig.includes(compactTarget))
        ) {
          return true;
        }
      }
      if (normName.length >= 2 && (normSig.includes(normName) || normName.includes(normSig))) {
        return true;
      }
      return false;
    });

    return {
      matched,
      untagged: false,
      detectedColor: signals[0] ?? null,
    };
  }

  /**
   * ثبت مصرف رول/برگ روکش با idempotency، کاهش متراژ رول، به‌روزرسانی وضعیت کمبود و ثبت هزینه سفارش.
   */
  async consumeVeneer(
    dto: ConsumeVeneerStockDto,
    actor?: { userId?: string; id?: string; fullName?: string; username?: string },
  ) {
    const cleanRequestId = dto.requestId?.trim() || null;
    if (cleanRequestId) {
      const existing = await this.prisma.veneerConsumptionLog.findUnique({
        where: { requestId: cleanRequestId },
        include: {
          veneerStock: true,
          productionOrder: { select: { code: true, projectTitle: true } },
        },
      });
      if (existing) {
        return {
          ...existing,
          autoLabelPrinted: false,
          labelPrintError: null as string | null,
        };
      }
    }

    const actorUserId = actor?.userId ?? actor?.id ?? null;
    const operatorName =
      dto.operatorName?.trim() ||
      actor?.fullName?.trim() ||
      actor?.username?.trim() ||
      'اپراتور بخش روکش';

    const consumptionResult = await this.prisma.$transaction(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`
          SELECT "id" FROM "VeneerStockItem" WHERE "id" = ${dto.veneerStockId} FOR UPDATE
        `;
      }
      const stock = await tx.veneerStockItem.findUnique({
        where: { id: dto.veneerStockId },
      });
      if (!stock) {
        throw new NotFoundException('رول یا بسته روکش پیدا نشد.');
      }
      if (dto.usedLengthMm <= 0) {
        throw new BadRequestException('متراژ مصرفی باید بزرگ‌تر از صفر باشد.');
      }
      if (stock.remainingLengthMm + 1 < dto.usedLengthMm) {
        throw new BadRequestException({
          error: 'INSUFFICIENT_VENEER_ROLL',
          availableMm: stock.remainingLengthMm,
          message: `موجودی باقی‌مانده رول «${stock.name}» (${(stock.remainingLengthMm / 1000).toFixed(2)} متر) از مقدار مصرف کمتر است.`,
        });
      }

      const remainingAfterMm = Math.max(
        0,
        Math.round(stock.remainingLengthMm - dto.usedLengthMm),
      );
      const nextRemainingLeaves =
        stock.remainingLeaves != null && dto.usedLeaves != null
          ? Math.max(0, stock.remainingLeaves - Math.round(dto.usedLeaves))
          : stock.remainingLeaves;
      const nextStatus = this.computeStatus(
        remainingAfterMm,
        stock.lowStockThresholdMm,
      );

      const grossConsumedAreaSqM = Number(
        ((stock.widthMm * dto.usedLengthMm) / 1_000_000).toFixed(3),
      );
      const netArea = Number((dto.netPiecesAreaSqM ?? 0).toFixed(3));
      const wastePercent =
        grossConsumedAreaSqM > 0 && netArea > 0
          ? Number(
              (
                Math.max(
                  0,
                  (grossConsumedAreaSqM - netArea) / grossConsumedAreaSqM,
                ) * 100
              ).toFixed(1),
            )
          : 0;
      const costAmount = Math.round(
        grossConsumedAreaSqM * (stock.unitPricePerSqM || 0),
      );

      let updatedStock: any;
      if (typeof (tx.veneerStockItem as any).updateMany === 'function') {
        const claimed = await (tx.veneerStockItem as any).updateMany({
          where: {
            id: stock.id,
            remainingLengthMm: { gte: Math.max(0, dto.usedLengthMm - 1) },
          },
          data: {
            remainingLengthMm: remainingAfterMm,
            remainingLeaves: nextRemainingLeaves,
            status: nextStatus,
          },
        });
        if (claimed.count === 0) {
          throw new ConflictException(
            'موجودی رول هم‌زمان تغییر کرده یا برای این برش کافی نیست.',
          );
        }
        updatedStock = await tx.veneerStockItem.findUnique({
          where: { id: stock.id },
        });
      } else {
        updatedStock = await tx.veneerStockItem.update({
          where: { id: stock.id },
          data: {
            remainingLengthMm: remainingAfterMm,
            remainingLeaves: nextRemainingLeaves,
            status: nextStatus,
          },
        });
      }

      const log = await tx.veneerConsumptionLog.create({
        data: {
          requestId: cleanRequestId,
          veneerStockId: stock.id,
          productionOrderId: dto.productionOrderId || null,
          operatorUserId: actorUserId,
          operatorName,
          usedLengthMm: dto.usedLengthMm,
          usedLeaves: dto.usedLeaves != null ? Math.round(dto.usedLeaves) : null,
          remainingAfterMm,
          partsCount: dto.partsCount ?? 0,
          netPiecesAreaSqM: netArea,
          grossConsumedAreaSqM,
          wastePercent,
          costAmount,
          layoutSnapshot: (dto.layoutSnapshot as any) ?? undefined,
          notes: dto.notes?.trim() || null,
        },
        include: {
          veneerStock: true,
          productionOrder: { select: { code: true, projectTitle: true } },
        },
      });

      if (dto.productionOrderId) {
        const stageStation =
          stock.stockKind === 'FLEECE_VENEER_ROLL' ||
          stock.stockKind === 'NATURAL_VENEER_BUNDLE'
            ? 'VENEER_PRESS'
            : 'VACUUM';
        await tx.productionStageUpdate.create({
          data: {
            productionOrderId: dto.productionOrderId,
            stationCode: stageStation,
            title: `مصرف روکش ${stock.colorCode} (${(dto.usedLengthMm / 1000).toFixed(2)} متر)`,
            notes: `رول ${stock.barcode} (${stock.name}) — مانده رول: ${(remainingAfterMm / 1000).toFixed(2)} متر • پرت چیدمان: ${wastePercent}%`,
            operatorName,
          },
        });

        if (costAmount > 0) {
          await tx.productionOrder.update({
            where: { id: dto.productionOrderId },
            data: {
              totalMaterialCost: { increment: costAmount },
              totalCost: { increment: costAmount },
            },
          });
        }
      }

      return { ...log, veneerStock: updatedStock };
    });

    let autoLabelPrinted = false;
    let labelPrintError: string | null = null;
    if (dto.autoPrintLabel !== false && this.labelsService) {
      try {
        const widthMm = Math.round(
          consumptionResult.veneerStock?.widthMm ?? 1400,
        );
        const consumedMeters = Number((dto.usedLengthMm / 1000).toFixed(2));
        const remainingMeters = (
          (consumptionResult.veneerStock?.remainingLengthMm ?? 0) / 1000
        ).toFixed(1);
        const subtitle = `عرض ${widthMm}mm • مصرف: ${consumedMeters}م • مانده: ${remainingMeters} متر`;
        await this.labelsService.printWorkshopLabelDirect(
          {
            kind: 'VENEER_ROLL',
            veneerRollId: dto.veneerStockId,
            subtitle,
          },
          actor,
        );
        autoLabelPrinted = true;
      } catch (err: any) {
        labelPrintError =
          err?.response?.message ||
          err?.message ||
          'خطا در چاپ خودکار لیبل رول روکش';
      }
    }

    return {
      ...consumptionResult,
      autoLabelPrinted,
      labelPrintError,
    };
  }

  async listConsumptions(filters?: {
    productionOrderId?: string;
    veneerStockId?: string;
    colorCode?: string;
  }) {
    const where: any = {};
    if (filters?.productionOrderId) {
      where.productionOrderId = filters.productionOrderId;
    }
    if (filters?.veneerStockId) {
      where.veneerStockId = filters.veneerStockId;
    }
    if (filters?.colorCode) {
      where.veneerStock = {
        colorCode: { contains: filters.colorCode, mode: 'insensitive' },
      };
    }

    return this.prisma.veneerConsumptionLog.findMany({
      where,
      take: 60,
      orderBy: { createdAt: 'desc' },
      include: {
        veneerStock: {
          select: {
            id: true,
            barcode: true,
            name: true,
            colorCode: true,
            colorName: true,
            stockKind: true,
            widthMm: true,
          },
        },
        productionOrder: {
          select: { id: true, code: true, customerName: true, projectTitle: true },
        },
      },
    });
  }
}
