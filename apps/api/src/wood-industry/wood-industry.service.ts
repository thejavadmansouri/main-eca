import {
  workshopManagementReport,
  workshopOrderDrilldown,
} from './workshop-management-report';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { newDate } from 'date-fns-jalali/newDate';
import { getYear } from 'date-fns-jalali/getYear';
import { FixedAccount, Prisma, ProductionOrderStatus, VoucherSourceType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PostingService } from '../vouchers/posting.service';
import {
  AddCuttingItemDto,
  AddProfileGlassDto,
  CreateInstallationDto,
  UpdateInstallationStatusDto,
  ProcessScanDto,
  CreateWoodOrderDto,
  AdvanceStageDto,
  CreateInboundReceiptDto,
  VerifyInboundReceiptDto,
  CreateProjectContractDto,
  RecordProjectPaymentDto,
  CreateStageUpdateDto,
  ParametricBomDto,
  SaveCustomerSignatureDto,
  CreateProjectPostDto,
  AddPostCommentDto,
  CreateOffcutDto,
  ConsumeOffcutDto,
  CalculatePaintRecipeDto,
  CreatePaintBatchDto,
  CreateWorkshopToolDto,
  RecordToolUsageDto,
  SharpenToolDto,
  SmartMaterialEstimateDto,
  CreateWorkstationDto,
  UpdateWorkstationDto,
  UpdateOrderRouteDto,
  StationHandoverDto,
  ReprintPartBarcodeDto,
  CreateDesignerOrderDto,
} from './dto/wood-industry.dto';

export function normalizeStationCode(code?: string | null): string {
  const c = (code || '').toUpperCase().trim();
  const map: Record<string, string> = {
    CUTTING: 'SAW',
    SAW: 'SAW',
    EDGE_BANDING: 'EDGE',
    EDGE: 'EDGE',
    CNC_DRILLING: 'CNC',
    CNC: 'CNC',
    ASSEMBLY: 'ASSM',
    ASSM: 'ASSM',
    SAND: 'SANDING',
    PACK: 'QC_PACK',
    QC_PACKING: 'QC_PACK',
    PACKING: 'QC_PACK',
    QC_PACK: 'QC_PACK',
    INSTALLATION: 'INST',
    INSTALLED: 'INST',
    INST: 'INST',
    FINISHING: 'PAINT',
    PAINT: 'PAINT',
  };
  return map[c] || c;
}

@Injectable()
export class WoodIndustryService {
  private readonly logger = new Logger(WoodIndustryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: PostingService,
  ) {}

  managementReport(start: string, end: string) {
    return workshopManagementReport(this.prisma, start, end);
  }

  managementReportOrder(orderId: string) {
    return workshopOrderDrilldown(this.prisma, orderId);
  }

  listServiceRates() {
    return this.prisma.workshopServiceRate.findMany({ orderBy: [{ name: 'asc' }, { unit: 'asc' }] });
  }

  saveServiceRate(dto: { name: string; unit: string; amount: number }) {
    const name = dto.name.trim();
    const unit = dto.unit.trim();
    return this.prisma.workshopServiceRate.upsert({
      where: { name_unit: { name, unit } }, create: { name, unit, amount: dto.amount }, update: { amount: dto.amount },
    });
  }

  private async notifyPlannedStations(tx: Prisma.TransactionClient, order: { id: string; code: string; customRoute: string[] }, waitingForStock = false) {
    const route = (order.customRoute ?? []).map(normalizeStationCode);
    const codes = waitingForStock ? route.slice(0, 1) : route.filter((code, i) => i === 0 || code === 'SAW');
    if (!codes.length) return;
    const stations = await tx.workstation.findMany({where: {isActive: true, assignedUserId: {not: null}, code: {in: [...codes, ...(codes.includes('SAW') ? ['CUTTING'] : [])]}}});
    for (const station of stations) {
      if (!station.assignedUserId) continue;
      const title = waitingForStock ? 'در انتظار تأمین مواد' : 'کار پیش‌رو · در انتظار مجوز تولید';
      await tx.staffNotification.createMany({skipDuplicates: true, data: [{
        id: ['wood-plan', order.id, station.id, station.assignedUserId, waitingForStock ? 'stock' : 'new'].join(':'),
        recipientId: station.assignedUserId, type: 'INFO', title: title + ' · ' + order.code,
        message: station.name + ' · ' + (waitingForStock ? 'شرط مالی تأیید شده است؛ تا تأمین مواد کار را شروع نکنید.' : 'این سفارش در مسیر ایستگاه شماست. دستور شروع جداگانه می‌رسد.'),
        linkUrl: '/worker/production',
      }]});
    }
  }

  private async notifyStationAssignment(
    tx: Prisma.TransactionClient,
    order: { id: string; code: string; projectTitle: string | null },
    stationCode: string,
  ) {
    const code = normalizeStationCode(stationCode);
    const station = await tx.workstation.findFirst({
      where: { isActive: true, code: { in: [stationCode, code] } },
    });
    if (!station?.assignedUserId) return;
    await tx.staffNotification.create({
      data: {
        recipientId: station.assignedUserId,
        title: `کار جدید در ${station.name}: ${order.code}`,
        message: `سفارش «${order.projectTitle || order.code}» برای انجام عملیات در ایستگاه شما آماده است.`,
        type: 'TASK',
        linkUrl: '/worker/production',
      },
    });
  }

  // ───────────────────────── لیست برش و ابعاد قطعات MDF ─────────────────────────
  async getCuttingList(productionOrderId: string) {
    return this.prisma.cuttingListItem.findMany({
      where: { productionOrderId },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async allocatePartCodes(db: Pick<Prisma.TransactionClient, '$queryRaw'>, count: number) {
    if (!count) return [];
    const rows = await db.$queryRaw<{ code: string }[]>`SELECT nextval('workshop_piece_code_seq')::text AS code FROM generate_series(1, ${count}::integer)`;
    return rows.map(row => row.code);
  }

  async addCuttingItem(dto: AddCuttingItemDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.productionOrderId } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const [barcode] = await this.allocatePartCodes(this.prisma, 1);
    const initialStation = (order.customRoute && order.customRoute.length > 0)
      ? normalizeStationCode(order.customRoute[0])
      : null;

    return this.prisma.cuttingListItem.create({ data: {
      productionOrderId: dto.productionOrderId, ...this.buildCuttingRow(dto, barcode, initialStation),
    } });
  }

  /**
   * ارزیابی سمت سرور برای شناسنامهٔ طراحی و عملیات CNC قطعه.
   * به وضعیت ادعایی کلاینت (`readiness.production === 'PRODUCTION_READY'`) اعتماد نمی‌کند؛
   * نسخهٔ طرح، کامل‌بودن شناسنامه، عمق، ابزار، پروفایل دستگاه، تأییدکننده و عدم تغییر هندسه
   * پس از تأیید را مستقل بررسی می‌کند. سفارش‌های قدیمی بدون `designSnapshot` آزاد می‌مانند.
   */
  private evaluateCncSnapshotReadiness(part: {
    partName?: string;
    thicknessMm?: number;
    designSnapshot?: unknown;
  }): { isLibraryPart: boolean; ready: boolean; blockers: Array<{ code: string; label: string; partKey?: string; opId?: string }> } {
    if (part.designSnapshot === null || part.designSnapshot === undefined) {
      return { isLibraryPart: false, ready: true, blockers: [] };
    }
    const snapshot = part.designSnapshot as any;
    const blockers: Array<{ code: string; label: string; partKey?: string; opId?: string }> = [];
    const pushBlocker = (code: string, label: string, partKey?: string, opId?: string) => {
      if (!blockers.some((b) => b.code === code && b.opId === opId && b.partKey === partKey)) {
        blockers.push({ code, label, partKey, opId });
      }
    };

    if (typeof snapshot !== 'object' || Array.isArray(snapshot)) {
      pushBlocker('SNAPSHOT_INVALID', 'ساختار شناسنامهٔ طراحی قطعه معتبر نیست.');
      return { isLibraryPart: true, ready: false, blockers };
    }

    const templateCode = typeof snapshot.templateCode === 'string' ? snapshot.templateCode.trim() : '';
    const templateVersion = typeof snapshot.templateVersion === 'string' ? snapshot.templateVersion.trim() : '';
    const partKey = typeof snapshot.partKey === 'string' ? snapshot.partKey.trim() : '';

    if (!templateCode || !templateVersion || !partKey) {
      pushBlocker(
        'SNAPSHOT_INCOMPLETE',
        'شناسنامهٔ طراحی قطعه ناقص است؛ کد طرح، نسخه یا شناسهٔ قطعه ثبت نشده است.',
        partKey || undefined,
      );
    }

    if (
      !snapshot.geometry ||
      typeof snapshot.geometry !== 'object' ||
      !(Number(snapshot.geometry.widthMm) > 0 && Number(snapshot.geometry.heightMm) > 0)
    ) {
      pushBlocker('SNAPSHOT_GEOMETRY_INVALID', 'هندسه یا ابعاد قطعه در شناسنامهٔ طراحی معتبر نیست.', partKey || undefined);
    }

    if (Array.isArray(snapshot.readiness?.issues)) {
      for (const issue of snapshot.readiness.issues) {
        if (issue && issue.severity === 'blocker') {
          pushBlocker(
            String(issue.code || 'DESIGN_BLOCKER'),
            String(issue.label || 'مانع فنی در شناسنامهٔ قطعه ثبت شده است.'),
            issue.partKey,
            issue.opId,
          );
        }
      }
    }
    if (snapshot.readiness?.design === 'BLOCKED') {
      pushBlocker('DESIGN_BLOCKED', 'وضعیت طراحی قطعه دارای خطای هندسی یا تداخل است.', partKey || undefined);
    }

    if (!Array.isArray(snapshot.cncOps)) {
      pushBlocker('SNAPSHOT_OPS_MISSING', 'فهرست عملیات CNC در شناسنامهٔ قطعه وجود ندارد.', partKey || undefined);
      return { isLibraryPart: true, ready: false, blockers };
    }

    const thicknessMm = Number(part.thicknessMm ?? snapshot.material?.thicknessMm ?? 0);

    for (const op of snapshot.cncOps) {
      const opId = String(op?.id || 'cnc-op');
      const opLabel = String(op?.label || opId);
      const depth = typeof op?.depthMm === 'number' ? op.depthMm : null;

      if (depth === null || !Number.isFinite(depth) || !(depth > 0)) {
        pushBlocker('CNC_DEPTH_UNSET', `عمق «${opLabel}» تأیید نشده است.`, partKey, opId);
      } else if (thicknessMm > 0 && op?.type !== 'PROFILE' && depth >= thicknessMm) {
        pushBlocker(
          'DEPTH_EXCEEDS_THICKNESS',
          `عمق «${opLabel}» (${depth} mm) از ضخامت قطعه (${thicknessMm} mm) بیشتر یا مساوی است.`,
          partKey,
          opId,
        );
      }

      if (op?.depthSource !== 'TECH_APPROVED') {
        pushBlocker(
          'CNC_DEPTH_NOT_TECH_APPROVED',
          `منبع عمق «${opLabel}» توسط مسئول فنی تأیید نشده است (${String(op?.depthSource || 'UNSET')}).`,
          partKey,
          opId,
        );
      }

      if (typeof op?.toolFamily !== 'string' || !op.toolFamily.trim()) {
        pushBlocker('CNC_TOOL_UNSET', `خانوادهٔ ابزار برای «${opLabel}» تعیین نشده است.`, partKey, opId);
      }

      if (typeof op?.machineProfileId !== 'string' || !op.machineProfileId.trim()) {
        pushBlocker('MACHINE_PROFILE_UNCONFIRMED', `پروفایل دستگاه برای «${opLabel}» تأیید نشده است.`, partKey, opId);
      }

      if (
        typeof op?.approvedBy !== 'string' ||
        !op.approvedBy.trim() ||
        typeof op?.approvedAt !== 'string' ||
        !op.approvedAt.trim()
      ) {
        pushBlocker('CNC_APPROVER_MISSING', `نام مسئول فنی یا زمان تأیید برای «${opLabel}» ثبت نشده است.`, partKey, opId);
      }

      if (op?.approvedVersion && templateVersion && String(op.approvedVersion) !== templateVersion) {
        pushBlocker(
          'CNC_VERSION_MISMATCH',
          `تأیید فنی «${opLabel}» مربوط به نسخهٔ ${op.approvedVersion} است و با نسخهٔ جاری (${templateVersion}) مطابقت ندارد.`,
          partKey,
          opId,
        );
      }

      if (
        op?.paramsSignature &&
        snapshot.paramsSignature &&
        String(op.paramsSignature) !== String(snapshot.paramsSignature)
      ) {
        pushBlocker(
          'CNC_APPROVAL_STALE',
          `مشخصات هندسی یا ضخامت قطعه پس از تأیید فنی «${opLabel}» تغییر کرده است و نیاز به بازبینی دارد.`,
          partKey,
          opId,
        );
      }
    }

    return {
      isLibraryPart: true,
      ready: blockers.length === 0,
      blockers,
    };
  }

  /**
   * گیت آزادسازی CNC بر اساس شناسنامهٔ طراحی همان قطعه.
   * اگر عمق شیار/ابزار/پروفایل دستگاه تأیید نشده باشد یا شناسنامه ناقص باشد،
   * ورود به ایستگاه CNC با دلیل روشن متوقف می‌شود؛ برش و نوار لبه آزاد می‌مانند.
   */
  private assertCncDesignReady(part: { partName?: string; thicknessMm?: number; designSnapshot?: unknown }) {
    const check = this.evaluateCncSnapshotReadiness(part);
    if (!check.isLibraryPart || check.ready) return;
    const snapshot = (part.designSnapshot as any) || {};
    throw new BadRequestException({
      error: 'CNC_PROFILE_NOT_APPROVED',
      message: `آزادسازی CNC برای قطعه «${part.partName || snapshot.partName || '—'}» متوقف است: ${
        check.blockers[0]?.label || 'پروفایل فنی تأیید نشده است.'
      }`,
      blockers: check.blockers,
    });
  }

  private buildCuttingRow(dto: Omit<AddCuttingItemDto, 'productionOrderId'>, barcode: string, initialStation: string | null) {    const totalQty = dto.quantity ?? 1;
    if (!Number.isSafeInteger(totalQty) || totalQty < 1 || !(dto.lengthMm > 0 && dto.widthMm > 0)) {
      throw new BadRequestException('ابعاد قطعه باید مثبت و تعداد آن عدد صحیح مثبت باشد.');
    }
    const pieces = [];
    for (let i = 1; i <= totalQty; i++) {
      pieces.push({
        index: i,
        pieceBarcode: `${barcode}-${i}`,
        currentStationCode: initialStation,
        status: 'PENDING',
        completedStations: [],
        defectReason: null,
        defectNotes: null,
        disposition: null,
        updatedAt: new Date().toISOString(),
      });
    }

    let normalizedSnapshot: Record<string, unknown> | undefined = undefined;
    if (dto.designSnapshot && typeof dto.designSnapshot === 'object') {
      const check = this.evaluateCncSnapshotReadiness({
        partName: dto.partName,
        thicknessMm: dto.thicknessMm ? Number(dto.thicknessMm) : 16,
        designSnapshot: dto.designSnapshot,
      });
      const existingReadiness = (dto.designSnapshot as any).readiness || {};
      const existingIssues = Array.isArray(existingReadiness.issues) ? existingReadiness.issues : [];
      const mergedIssues = [
        ...existingIssues.filter((i: any) => i?.severity !== 'blocker'),
        ...check.blockers.map((b) => ({ ...b, severity: 'blocker' })),
      ];
      normalizedSnapshot = {
        ...dto.designSnapshot,
        readiness: {
          design: existingReadiness.design === 'BLOCKED' ? 'BLOCKED' : 'DESIGN_READY',
          production: check.ready ? 'PRODUCTION_READY' : 'DESIGN_READY',
          issues: mergedIssues,
        },
      };
    }

    return {
        partName: dto.partName,
        materialType: dto.materialType,
        lengthMm: Number(dto.lengthMm),
        widthMm: Number(dto.widthMm),
        thicknessMm: dto.thicknessMm ? Number(dto.thicknessMm) : 16,
        quantity: totalQty,
        grainDirection: dto.grainDirection || 'NONE',
        edgeL1: dto.edgeL1,
        edgeL2: dto.edgeL2,
        edgeW1: dto.edgeW1,
        edgeW2: dto.edgeW2,
        barcode,
        notes: dto.notes,
        designSnapshot: (normalizedSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
        status: 'PENDING',
        currentStationCode: initialStation,
        pieceStatuses: pieces,
    };
  }

  // ───────────────────────── لیبل پروفیل و شیشه ─────────────────────────
  async getWoodProfiles(productionOrderId: string) {
    return this.prisma.woodOrderProfile.findMany({
      where: { productionOrderId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addWoodProfile(dto: AddProfileGlassDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.productionOrderId } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const prefix = dto.itemType === 'GLASS' ? 'GLS' : 'PRF';
    const count = await this.prisma.woodOrderProfile.count();
    const barcode = `${prefix}-${count + 1}`;

    return this.prisma.woodOrderProfile.create({
      data: {
        productionOrderId: dto.productionOrderId,
        itemType: dto.itemType,
        title: dto.title,
        dimensions: dto.dimensions,
        quantity: dto.quantity ? Number(dto.quantity) : 1,
        unit: dto.unit || (dto.itemType === 'GLASS' ? 'جام' : 'شاخه'),
        supplierName: dto.supplierName,
        barcode,
        status: 'ORDERED',
        notes: dto.notes,
      },
    });
  }

  private normalizeScannedBarcode(raw: string) {
    return (raw || '')
      .trim()
      .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
      .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
  }

  private scanLookupVariants(ref: string) {
    const variants = new Set<string>();
    const add = (value: string) => {
      if (value) variants.add(value);
    };
    add(ref);
    add(ref.toUpperCase());
    const cut = ref.match(/^CUT-(.+)$/i);
    if (cut) {
      add(cut[1]);
      add(`CUT-${cut[1]}`);
    } else {
      add(`CUT-${ref}`);
    }
    const numeric = ref.match(/^(?:CUT-)?0*(\d{1,18})$/i);
    if (numeric) {
      const digits = numeric[1];
      add(digits);
      add(`CUT-${digits}`);
      add(digits.padStart(5, '0'));
      add(`CUT-${digits.padStart(5, '0')}`);
    }
    return Array.from(variants);
  }

  private scanPartWhere(refs: string[]) {
    return { OR: refs.flatMap((ref) => [{ id: ref }, { barcode: ref }]) };
  }

  private async resolveScannedCuttingPart(rawBarcode: string) {
    const scannedBarcode = this.normalizeScannedBarcode(rawBarcode);
    const exact = await this.prisma.cuttingListItem.findUnique({
      where: { barcode: scannedBarcode },
      include: { productionOrder: true },
    });
    if (exact) return { part: exact, pieceIndex: null as number | null, scannedBarcode };

    const suffix = scannedBarcode.match(/^(.*)-(\d{1,9})$/);
    if (suffix && Number(suffix[2]) > 0) {
      const refs = this.scanLookupVariants(suffix[1]);
      if (refs.length) {
        const part = await this.prisma.cuttingListItem.findFirst({
          where: this.scanPartWhere(refs),
          include: { productionOrder: true },
        });
        if (part) return { part, pieceIndex: Number(suffix[2]), scannedBarcode };
      }
    }

    const refs = this.scanLookupVariants(scannedBarcode);
    if (refs.length) {
      const part = await this.prisma.cuttingListItem.findFirst({
        where: this.scanPartWhere(refs),
        include: { productionOrder: true },
      });
      if (part) return { part, pieceIndex: null as number | null, scannedBarcode };
    }
    return null;
  }

  private scanStationRank(station: string) {
    return ['SAW', 'EDGE', 'CNC', 'DRILL', 'MITER', 'SANDING', 'PAINT', 'VACUUM', 'ASSM', 'QC_PACK', 'LOAD', 'INST'].indexOf(
      normalizeStationCode(station),
    );
  }

  private scanStatusForStation(station: string) {
    const map: Record<string, string> = {
      SAW: 'CUT',
      EDGE: 'EDGED',
      CNC: 'CNC_DONE',
      ASSM: 'ASSEMBLED',
      QC_PACK: 'PACKED',
    };
    return map[station] || 'IN_PROGRESS';
  }

  private buildPieceScanUpdate(part: any, pieceIndex: number, station: string) {
    const totalPieces = Math.max(1, part.quantity || 1);
    if (pieceIndex < 1 || pieceIndex > totalPieces) {
      throw new BadRequestException({
        error: 'INVALID_PIECE_INDEX',
        message: `شماره قطعه خارج از بازه مجاز این ردیف است (تعداد کل: ${totalPieces} قطعه، درخواست: قطعهٔ ${pieceIndex}).`,
      });
    }

    let pieces: any[] = [];
    if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
      pieces = JSON.parse(JSON.stringify(part.pieceStatuses));
    } else {
      for (let i = 1; i <= totalPieces; i++) {
        pieces.push({
          index: i,
          pieceBarcode: `${part.barcode}-${i}`,
          currentStationCode: part.currentStationCode || null,
          status: 'PENDING',
          completedStations: Array.isArray(part.completedStations) ? part.completedStations : [],
          defectReason: null,
          defectNotes: null,
          disposition: null,
          updatedAt: new Date().toISOString(),
        });
      }
    }

    const targetPiece = pieces.find((piece) => piece.index === pieceIndex);
    if (!targetPiece) {
      throw new NotFoundException(`قطعهٔ شماره ${pieceIndex} در این ردیف یافت نشد.`);
    }

    const previousStation = normalizeStationCode(targetPiece.currentStationCode || '');
    const previousRank = this.scanStationRank(previousStation);
    const nextRank = this.scanStationRank(station);
    const isReturn = previousRank >= 0 && nextRank >= 0 && nextRank < previousRank;

    targetPiece.currentStationCode = station;
    targetPiece.updatedAt = new Date().toISOString();

    if (isReturn) {
      targetPiece.status = 'REWORK';
      targetPiece.disposition = 'REWORK_IN_PROGRESS';
    } else {
      if (targetPiece.status === 'DEFECT_REPORTED' || targetPiece.status === 'REWORK') {
        targetPiece.status = 'REWORK';
        targetPiece.disposition = targetPiece.disposition || 'REWORK_IN_PROGRESS';
      } else {
        targetPiece.status = this.scanStatusForStation(station);
        targetPiece.disposition = targetPiece.disposition || 'ACCEPTED';
      }
      if (previousStation && previousRank >= 0 && previousRank < nextRank) {
        targetPiece.completedStations = Array.from(
          new Set([...(targetPiece.completedStations || []), previousStation]),
        );
      }
    }

    return { pieceStatuses: pieces };
  }

  // ───────────────────────── کنسول اسکن بارکد کارگاهی (Scan Monitor Console) ─────────────────────────
  async processShopFloorScan(dto: ProcessScanDto) {
    const trimmedBarcode = this.normalizeScannedBarcode(dto.barcode);
    const station = normalizeStationCode(dto.stationCode);

    // ۱. بررسی قطعه برش (Cutting Part) شامل بارکد ردیف، قطعه فیزیکی و بارکدهای قدیمی
    const scanTarget = await this.resolveScannedCuttingPart(trimmedBarcode);

    if (scanTarget) {
      const cuttingPart = scanTarget.part;
      if (cuttingPart.productionOrder?.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش این قطعه در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
        });
      }
      if (station === 'CNC') this.assertCncDesignReady(cuttingPart);
      let newStatus = cuttingPart.status;
      let updatedPart: any;

      if (scanTarget.pieceIndex !== null) {
        updatedPart = await this.prisma.cuttingListItem.update({
          where: { id: cuttingPart.id },
          data: this.buildPieceScanUpdate(cuttingPart, scanTarget.pieceIndex, station),
        });
        const scannedPiece = Array.isArray(updatedPart.pieceStatuses)
          ? updatedPart.pieceStatuses.find((piece: any) => piece.index === scanTarget.pieceIndex)
          : null;
        newStatus = scannedPiece?.status || newStatus;
      } else {
        const updates: any = { currentStationCode: station };

        if (station === 'SAW') {
          updates.isCut = true;
          newStatus = 'CUT';
        } else if (station === 'EDGE') {
          updates.isEdged = true;
          newStatus = 'EDGED';
        } else if (station === 'CNC') {
          updates.isCncDone = true;
          newStatus = 'CNC_DONE';
        } else if (station === 'ASSM') {
          updates.isAssembled = true;
          newStatus = 'ASSEMBLED';
        }

        updates.status = newStatus;

        updatedPart = await this.prisma.cuttingListItem.update({
          where: { id: cuttingPart.id },
          data: updates,
        });
      }

      // ثبت لاگ اسکن
      await this.prisma.productionScanLog.create({
        data: {
          productionOrderId: cuttingPart.productionOrderId,
          barcode: trimmedBarcode,
          operatorName: dto.operatorName,
          stationCode: station,
          action:
            scanTarget.pieceIndex !== null
              ? `اسکن قطعهٔ فیزیکی ${scanTarget.pieceIndex} در ایستگاه ${station}: وضعیت به ${newStatus} تغییر یافت`
              : `اسکن موفق در ایستگاه ${station}: وضعیت به ${newStatus} تغییر یافت`,
          isSuccess: true,
        },
      });

      return {
        type: 'CUTTING_PART',
        message:
          scanTarget.pieceIndex !== null
            ? `قطعهٔ ${scanTarget.pieceIndex} از «${cuttingPart.partName}» (${cuttingPart.lengthMm}x${cuttingPart.widthMm} mm) در ایستگاه ${station} با موفقیت ثبت شد.`
            : `قطعه «${cuttingPart.partName}» (${cuttingPart.lengthMm}x${cuttingPart.widthMm} mm) در ایستگاه ${station} با موفقیت ثبت شد.`,
        part: updatedPart,
        pieceIndex: scanTarget.pieceIndex ?? undefined,
        pieceBarcode:
          scanTarget.pieceIndex !== null ? `${cuttingPart.barcode}-${scanTarget.pieceIndex}` : undefined,
        orderCode: cuttingPart.productionOrder?.code,
        isSuccess: true,
      };
    }

    // ۲. بررسی لیبل پروفیل یا شیشه
    const profileItem = await this.prisma.woodOrderProfile.findUnique({
      where: { barcode: trimmedBarcode },
    });

    if (profileItem) {
      const updatedProfile = await this.prisma.woodOrderProfile.update({
        where: { id: profileItem.id },
        data: {
          status: station === 'ASSM' ? 'INSTALLED' : 'CUT',
        },
      });

      await this.prisma.productionScanLog.create({
        data: {
          productionOrderId: profileItem.productionOrderId,
          barcode: trimmedBarcode,
          operatorName: dto.operatorName,
          stationCode: station,
          action: `اسکن پروفیل/شیشه در ایستگاه ${station}`,
          isSuccess: true,
        },
      });

      return {
        type: 'PROFILE_GLASS',
        message: `آیتم «${profileItem.title}» ثبت شد.`,
        profile: updatedProfile,
        isSuccess: true,
      };
    }

    // ۳. بررسی سفارش تولید کل (Production Order Code)
    const prodOrder = await this.prisma.productionOrder.findFirst({
      where: { code: trimmedBarcode },
    });

    if (prodOrder) {
      if (prodOrder.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
        });
      }
      await this.prisma.productionScanLog.create({
        data: {
          productionOrderId: prodOrder.id,
          barcode: trimmedBarcode,
          operatorName: dto.operatorName,
          stationCode: station,
          action: `اسکن سربرگ سفارش تولید ${prodOrder.code}`,
          isSuccess: true,
        },
      });

      return {
        type: 'PRODUCTION_ORDER',
        message: `برگه سفارش تولید ${prodOrder.code} ثبت شد.`,
        order: prodOrder,
        isSuccess: true,
      };
    }

    // بارکد ناشناخته
    await this.prisma.productionScanLog.create({
      data: {
        barcode: trimmedBarcode,
        operatorName: dto.operatorName,
        stationCode: station,
        action: 'بارکد در سامانه یافت نشد',
        isSuccess: false,
      },
    });

    throw new NotFoundException(`بارکد «${trimmedBarcode}» در سیستم یافت نشد.`);
  }

  async getRecentScanLogs(limit = 20) {
    return this.prisma.productionScanLog.findMany({
      orderBy: { scannedAt: 'desc' },
      take: limit,
      include: {
        productionOrder: { select: { code: true } },
      },
    });
  }

  // ───────────────────────── گزارش جامع تولید (FlexERP Matrix Overview) ─────────────────────────
  async getComprehensiveProductionMatrix() {
    const orders = await this.prisma.productionOrder.findMany({
      where: { status: { not: 'COMPLETED' } },
      include: {
        product: { select: { name: true, sku: true } },
        cuttingListItems: true,
        customer: { select: { id: true, firstName: true, lastName: true } },
        referrer: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { priority: 'desc' },
    });

    return orders.map((ord) => {
      const items = ord.cuttingListItems;
      const totalParts = items.length;
      const cutCount = items.filter((i) => i.isCut).length;
      const edgeCount = items.filter((i) => i.isEdged).length;
      const cncCount = items.filter((i) => i.isCncDone).length;
      const assembledCount = items.filter((i) => i.isAssembled).length;

      const calculatedPartsProgress = totalParts > 0
        ? Math.round(((cutCount + edgeCount + cncCount + assembledCount) / (totalParts * 4)) * 100)
        : 0;
      const progressPercent = Math.max(ord.progressPercent || 0, calculatedPartsProgress);

      return {
        id: ord.id,
        code: ord.code,
        orderCode: ord.code,
        productName: ord.product?.name || 'محصول سفارشی کارگاه',
        targetQuantity: ord.targetQuantity,
        priority: ord.priority,
        status: ord.status,
        customRoute: ord.customRoute,
        dueDate: ord.dueDate,
        customerId: ord.customerId || null,
        referrerId: ord.referrerId || null,
        projectOrigin: ord.projectOrigin || 'DIRECT',
        customerType: ord.customerType || 'B2C',
        customerName: ord.customerName || 'مشتری مستقیم',
        customerPhone: ord.customerPhone || null,
        endClientName: ord.endClientName || null,
        projectTitle: ord.projectTitle || 'پروژه کابینت / دکوراسیون',
        assignedInstaller: ord.assignedInstaller || 'نصاب تخصیص‌نیافته',
        installerPhone: ord.installerPhone || null,
        currentStage: ord.currentStage,
        totalParts,
        cutCount,
        edgeCount,
        cncCount,
        assembledCount,
        progressPercent,
        customer: ord.customer
          ? {
              id: ord.customer.id,
              firstName: ord.customer.firstName,
              lastName: ord.customer.lastName,
              fullName: `${ord.customer.firstName} ${ord.customer.lastName || ''}`.trim(),
            }
          : null,
        referrer: ord.referrer
          ? {
              id: ord.referrer.id,
              firstName: ord.referrer.firstName,
              lastName: ord.referrer.lastName,
              fullName: `${ord.referrer.firstName} ${ord.referrer.lastName || ''}`.trim(),
            }
          : null,
      };
    });
  }

  // ───────────────────────── ثبت سفارش صنایع چوب دوگانه B2B/B2C ─────────────────────────
  async createWoodProductionOrder(dto: CreateWoodOrderDto) {
    if (dto.cuttingRows?.length) {
      if (dto.id) throw new BadRequestException('قطعات سفارش ثبت‌شده را از لیست برش همان سفارش ویرایش کنید.');
      if (!['READY_DESIGN', 'COLLABORATOR_DIMENSIONS'].includes(dto.initialMaterials?.technicalReadinessStatus)) {
        throw new BadRequestException('برای ثبت لیست برش، مشخصات فنی سفارش باید تکمیل شده باشد.');
      }
      if (dto.cuttingRows.some(row => !row?.partName?.trim() || !row.materialType?.trim() || !(row.thicknessMm > 0) || !Number.isSafeInteger(row.quantity) || row.quantity < 1)) {
        throw new BadRequestException('نام، جنس، ضخامت و تعداد قطعات را بررسی کنید.');
      }
    }
    const sourceLead = dto.crmLeadId
      ? await this.prisma.crmLead.findUnique({ where: { id: dto.crmLeadId } })
      : null;
    if (dto.crmLeadId && !sourceLead) throw new BadRequestException("فرصت فروش پیدا نشد.");
    const leadMarker = sourceLead ? `[CRM:${sourceLead.id}]` : null;
    if (leadMarker) {
      const previous = await this.prisma.productionOrder.findFirst({ where: { notes: { contains: leadMarker } } });
      if (previous) return this.getOrderById(previous.id);
    }
    const count = await this.prisma.productionOrder.count();
    let orderCode = dto.code?.trim() || `WOOD-1405-${String(count + 1).padStart(4, '0')}`;

    // تضمین عدم تکراری بودن کد سفارش
    const existingOrderWithCode = await this.prisma.productionOrder.findUnique({
      where: { code: orderCode },
      select: { id: true },
    });
    if (existingOrderWithCode) {
      orderCode = `${orderCode}-${Date.now().toString().slice(-4)}`;
    }

    const selectedBom = dto.bomId ? await this.prisma.billOfMaterials.findUnique({
      where: { id: dto.bomId },
      include: { operations: { orderBy: { step: 'asc' }, include: { workstation: true } } },
    }) : null;
    if (dto.bomId && (!selectedBom?.isActive || (dto.productId && dto.productId !== selectedBom.productId))) {
      throw new BadRequestException('فرمول انتخاب‌شده برای این محصول در دسترس نیست.');
    }
    const formulaRoute = selectedBom?.operations.map(op => normalizeStationCode(op.workstation.code));
    if (selectedBom && (!formulaRoute?.length || selectedBom.operations.some(op => !op.workstation.isActive)
      || new Set(formulaRoute).size !== formulaRoute.length)) {
      throw new BadRequestException('مسیر فرمول باید ایستگاه‌های فعال و غیرتکراری داشته باشد.');
    }
    if (formulaRoute && dto.customRoute && (formulaRoute.length !== dto.customRoute.length
      || dto.customRoute.some((code, index) => normalizeStationCode(code) !== formulaRoute[index]))) {
      throw new BadRequestException('مسیر فرمول تغییر کرده است. فرمول را دوباره بررسی کنید.');
    }
    if (!selectedBom && dto.customRoute?.length && !await this.hasConfiguredRoute(this.prisma, dto.customRoute)) {
      throw new BadRequestException('مسیر ساخت باید از ایستگاه‌های فعال و غیرتکراری کارگاه انتخاب شود.');
    }
    const formulaMinutes = selectedBom && Math.ceil(selectedBom.operations.reduce((sum, op) => sum + op.durationMinutes, 0));

    // تبدیل ایمن تاریخ سررسید (پشتیبانی از شمسی 1405 و اعداد فارسی)
    let parsedDueDate: Date | undefined = undefined;
    if (dto.dueDate) {
      try {
        const normalized = String(dto.dueDate)
          .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
          .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
          .trim();
        if (/^14\d{2}[-/.]\d{1,2}[-/.]\d{1,2}/.test(normalized)) {
          const parts = normalized.split(/[-/.]/).map(Number);
          const jYear = parts[0];
          const jMonth = parts[1];
          const jDay = parts[2];
          const date = newDate(jYear, jMonth - 1, jDay);
          parsedDueDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
        } else {
          const testDate = new Date(normalized);
          if (!isNaN(testDate.getTime())) {
            parsedDueDate = testDate;
          }
        }
      } catch {
        parsedDueDate = new Date(Date.now() + 14 * 24 * 3600 * 1000);
      }
    }

    // تولید خودکار توکن رهگیری یکتا
    const trackingToken = randomUUID().replace(/-/g, '').slice(0, 12);

    // تجمیع یادداشت‌ها و مشخصات راننده
    let combinedNotes = [leadMarker, dto.notes].filter(Boolean).join('\n');
    if (dto.driverName) {
      combinedNotes = `[راننده و ناوگان: ${dto.driverName}]\n` + combinedNotes;
    }

    // ── اعتبارسنجی و تطبیق هویت مشتری نهایی و همکار معرف (مرحله ORD-01) ──
    const projectOrigin =
      dto.projectOrigin === 'COLLABORATOR_REFERRAL'
        ? 'COLLABORATOR_REFERRAL'
        : 'DIRECT';

    let validatedReferrerId: string | null = null;
    let validatedCustomerId: string | null = dto.customerId?.trim() || null;
    let customerRecord: any = null;
    let referrerRecord: any = null;

    if (projectOrigin === 'COLLABORATOR_REFERRAL') {
      if (!dto.referrerId?.trim()) {
        throw new BadRequestException({
          error: 'REFERRER_REQUIRED',
          message: 'در سفارش با معرفی همکار، انتخاب یا ثبت همکار معرف الزامی است.',
        });
      }
      if (validatedCustomerId && validatedCustomerId === dto.referrerId.trim()) {
        throw new BadRequestException({
          error: 'REFERRER_CANNOT_BE_CUSTOMER',
          message:
            'مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.',
        });
      }
      referrerRecord = await this.prisma.customer.findUnique({
        where: { id: dto.referrerId.trim() },
        include: { phones: true },
      });
      if (!referrerRecord) {
        throw new BadRequestException({
          error: 'REFERRER_NOT_FOUND',
          message: 'همکار معرف انتخاب‌شده در سامانه یافت نشد.',
        });
      }
      validatedReferrerId = referrerRecord.id;
    } else {
      // در مراجعه مستقیم، شناسه معرف باید هم در فرم و هم در رکورد ذخیره‌شده خالی باشد
      validatedReferrerId = null;
    }

    if (validatedCustomerId) {
      customerRecord = await this.prisma.customer.findUnique({
        where: { id: validatedCustomerId },
        include: { phones: true },
      });
      if (!customerRecord) {
        throw new BadRequestException({
          error: 'CUSTOMER_NOT_FOUND',
          message: 'مشتری نهایی انتخاب‌شده در سامانه یافت نشد.',
        });
      }
    }

    // همگام‌سازی نام و شماره برای نمایش و سازگاری تاریخی
    const resolvedCustomerName =
      dto.customerName?.trim() ||
      (customerRecord
        ? [customerRecord.firstName, customerRecord.lastName].filter(Boolean).join(' ')
        : 'مشتری مستقیم');

    const resolvedCustomerPhone =
      dto.customerPhone?.trim() || customerRecord?.phones?.[0]?.phone || null;

    const deliveryDestination =
      dto.deliveryDestination === 'WORKSHOP' || dto.deliveryDestination === 'PROJECT_ADDRESS'
        ? dto.deliveryDestination
        : 'NOT_SPECIFIED';

    const deliveryAddress =
      deliveryDestination === 'PROJECT_ADDRESS'
        ? (dto.deliveryAddress?.trim() || dto.projectAddress?.trim() || customerRecord?.address || null)
        : null;

    // در صورت وجود شناسه سفارش، همان سفارش به‌روزرسانی گردد تا از ایجاد رکوردهای تکراری جلوگیری شود
    if (dto.id) {
      const existing = await this.prisma.productionOrder.findUnique({
        where: { id: dto.id },
      });
      if (existing) {
        if (selectedBom && existing.status !== 'DRAFT') throw new BadRequestException('برای سفارش فعال از مدیریت مسیر استفاده کنید.');
        return this.prisma.$transaction(async tx => {
          const updated = await tx.productionOrder.update({
          where: { id: dto.id },
          data: {
            customerId: validatedCustomerId,
            referrerId: validatedReferrerId,
            projectOrigin,
            customerType: projectOrigin === 'COLLABORATOR_REFERRAL' ? 'B2B' : (dto.customerType || 'B2C'),
            customerName: resolvedCustomerName,
            customerPhone: resolvedCustomerPhone,
            endClientName: projectOrigin === 'COLLABORATOR_REFERRAL' ? (dto.endClientName || resolvedCustomerName) : null,
            projectTitle: dto.projectTitle || existing.projectTitle,
            assignedInstaller: dto.assignedInstaller !== undefined ? dto.assignedInstaller : existing.assignedInstaller,
            installerPhone: dto.installerPhone !== undefined ? dto.installerPhone : existing.installerPhone,
            deliveryDestination,
            deliveryAddress,
            requiredServices: dto.requiredServices || existing.requiredServices || [],
            initialMaterials: dto.initialMaterials !== undefined ? dto.initialMaterials : existing.initialMaterials,
            warehouseId: dto.warehouseId || undefined,
          targetQuantity: dto.targetQuantity ? Number(dto.targetQuantity) : existing.targetQuantity,
            priority: dto.priority !== undefined ? dto.priority : existing.priority,
            dueDate: parsedDueDate || existing.dueDate,
            notes: combinedNotes || existing.notes,
            ...(selectedBom && { bomId: selectedBom.id, productId: selectedBom.productId, currentStage: formulaRoute![0] }),
            customRoute: formulaRoute || dto.customRoute || existing.customRoute,
            estimatedMinutes: formulaMinutes ?? (dto.estimatedMinutes ? Number(dto.estimatedMinutes) : existing.estimatedMinutes),
            totalCost: dto.totalCost !== undefined ? Number(dto.totalCost) : existing.totalCost,
            totalMaterialCost: dto.totalMaterialCost !== undefined ? Number(dto.totalMaterialCost) : existing.totalMaterialCost,
            totalLaborCost: dto.totalLaborCost !== undefined ? Number(dto.totalLaborCost) : existing.totalLaborCost,
          },
          include: {
            product: true,
            customer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phones: true,
                address: true,
                nationalId: true,
              },
            },
            referrer: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phones: true,
              },
            },
          },
          });
          if (updated.status === "DRAFT") {
            await this.checkShortagesOnRegistration(tx, updated);
            await this.notifyPlannedStations(tx, updated);
          }
          return updated;
        });
      }
    }

    const createdOrder = await this.prisma.$transaction(async tx => {
      const pId = selectedBom?.productId || dto.productId || (await tx.product.create({
        data: { sku: `WOOD-${randomUUID()}`, name: dto.projectTitle || 'محصول سفارشی کارگاه', unit: 'دست' },
      })).id;
      const bom = selectedBom || (dto.productId && await tx.billOfMaterials.findFirst({
        where: { productId: pId, isActive: true }, orderBy: { version: 'desc' },
      })) || await tx.billOfMaterials.create({
        data: { code: `BOM-${orderCode}`, productId: pId, name: `ساختار محصول ${orderCode}`, quantity: 1 },
      });
      const customRoute = formulaRoute ?? (dto.customRoute ?? []).map(normalizeStationCode);
      const initialStage = customRoute[0] ?? null;
      // شروع خط تولید فقط پس از دریافت معتبر (بیعانه) یا صدور صریح مجوز اعتباری مدیر
      // ارسال مستقیم status=IN_PROGRESS از کلاینت نمی‌تواند این گیت را دور بزند
      const initialStatus = 'DRAFT';

      const partCodes = await this.allocatePartCodes(tx, dto.cuttingRows?.length ?? 0);
      const created = await tx.productionOrder.create({
        data: {
          code: orderCode,
          productId: pId,
          bomId: bom.id,
          targetQuantity: dto.targetQuantity ? Number(dto.targetQuantity) : 1,
          priority: dto.priority || 1,
          dueDate: parsedDueDate,
          status: initialStatus,
          customerId: validatedCustomerId,
          referrerId: validatedReferrerId,
          projectOrigin,
          customerType: projectOrigin === 'COLLABORATOR_REFERRAL' ? 'B2B' : (dto.customerType || 'B2C'),
          customerName: resolvedCustomerName,
          customerPhone: resolvedCustomerPhone,
          endClientName: projectOrigin === 'COLLABORATOR_REFERRAL' ? (dto.endClientName || resolvedCustomerName) : null,
          projectTitle: dto.projectTitle || null,
          assignedInstaller: dto.assignedInstaller || null,
          installerPhone: dto.installerPhone || null,
          deliveryDestination,
          deliveryAddress,
          requiredServices: dto.requiredServices || [],
          initialMaterials: dto.initialMaterials || Prisma.JsonNull,
          currentStage: initialStage,
          ...(dto.cuttingRows?.length && { cuttingListItems: { create: dto.cuttingRows.map((row, index) =>
            this.buildCuttingRow(row, partCodes[index], initialStage),
          ) } }),
          trackingToken,
          customRoute,
          estimatedMinutes: formulaMinutes ?? (dto.estimatedMinutes ? Number(dto.estimatedMinutes) : customRoute.length * 35),
          totalCost: dto.totalCost ? Number(dto.totalCost) : 0,
          totalMaterialCost: dto.totalMaterialCost ? Number(dto.totalMaterialCost) : 0,
          totalLaborCost: dto.totalLaborCost ? Number(dto.totalLaborCost) : 0,
          notes: combinedNotes,
        },
        include: {
          product: true,
          customer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phones: true,
              address: true,
              nationalId: true,
            },
          },
          referrer: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phones: true,
            },
          },
        },
      });
      await this.checkShortagesOnRegistration(tx, created);
      await this.notifyPlannedStations(tx, created);
      return created;
    });

    // در صورت فعال بودن چک‌باکس پیامک، ارسال پیامک رهگیری بلافاصله انجام گیرد
    if (dto.sendSms && (dto.customerPhone || createdOrder.customerPhone)) {
      try {
        await this.sendTrackingLinkSms(createdOrder.id, dto.customerPhone || createdOrder.customerPhone || undefined);
        this.logger.log(`📱 SMS Sent successfully for created order ${createdOrder.code}`);
      } catch (smsErr: any) {
        this.logger.warn(`Failed to dispatch automatic SMS for order ${createdOrder.code}: ${smsErr?.message}`);
      }
    }

    if (sourceLead) {
      await this.prisma.crmLeadActivity.create({
        data: {
          leadId: sourceLead.id,
          activityType: "NOTE",
          title: `ثبت سفارش ساخت ${createdOrder.code}`,
          description: `شناسه سفارش: ${createdOrder.id}`,
          operatorName: "ثبت سفارش کارگاه",
        },
      });
    }
    return createdOrder;
  }

  // ───────────────────────── ارتقای مرحله کارگاهی پرسنل (Shop-Floor Advance Stage) ─────────────────────────
  async advanceOrderStage(productionOrderId: string, dto: AdvanceStageDto) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: productionOrderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    // گیت آزادسازی خط تولید: سفارش در وضعیت پیش‌فاکتور بدون بیعانه یا مجوز اعتباری حق پیشروی ندارد
    if (order.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message:
          'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و بدون پرداخت بیعانه یا مجوز اعتباری مدیر امکان ارتقای مرحله یا ورود به خط تولید را ندارد.',
      });
    }

    const newStage = dto.stage.toUpperCase();
    const isFinished = newStage === 'COMPLETED' || newStage === 'INSTALLED' || newStage === 'INST';

    if (isFinished) {
      const items = await this.prisma.cuttingListItem.findMany({
        where: { productionOrderId },
      });
      const hasDefect = items.some((item) => {
        if (item.status === 'DEFECT_REPORTED' || item.status === 'REWORK') return true;
        if (Array.isArray(item.pieceStatuses)) {
          return (item.pieceStatuses as any[]).some(
            (p) => p.status === 'DEFECT_REPORTED' || p.status === 'REWORK'
          );
        }
        return false;
      });
      if (hasDefect) {
        throw new BadRequestException({
          error: 'UNRESOLVED_DEFECTS_EXIST',
          message:
            'امکان تکمیل سفارش یا ثبت تحویل نهایی وجود ندارد؛ برخی قطعات دارای نقص کیفی یا نیازمند بازسازی (Rework) هستند.',
        });
      }
    }

    const STAGE_PROGRESS_MAP: Record<string, number> = {
      CUTTING: 15,
      EDGE_BANDING: 30,
      CNC: 45,
      ASSEMBLY: 60,
      FINISHING: 75,
      QC_PACKING: 85,
      READY_TO_INSTALL: 90,
      INSTALLED: 100,
      COMPLETED: 100,
    };
    const defaultProgress = STAGE_PROGRESS_MAP[newStage] ?? order.progressPercent;
    const progressPercent = isFinished ? 100 : Math.max(order.progressPercent, defaultProgress);

    const updatedOrder = await this.prisma.productionOrder.update({
      where: { id: productionOrderId },
      data: {
        currentStage: newStage,
        progressPercent,
        status: isFinished ? 'COMPLETED' : 'IN_PROGRESS',
        actualEndDate: isFinished ? new Date() : undefined,
      },
    });

    // ثبت لاگ ممیزی کارگاه
    await this.prisma.productionScanLog.create({
      data: {
        productionOrderId,
        barcode: order.code,
        operatorName: dto.operatorName || 'اپراتور خط تولید',
        stationCode: newStage,
        action: `ارتقای وضعیت مرحله سفارش به ${newStage} توسط پرسنل`,
        isSuccess: true,
        message: dto.notes,
      },
    });

    // ارسال خودکار نوتیفیکیشن سیستمی به مسئول ایستگاه مقصد
    try {
      await this.prisma.$transaction((tx) => this.notifyStationAssignment(tx, order, newStage));
    } catch (notifErr: any) {
      this.logger.warn(`Could not send station handover notification: ${notifErr?.message}`);
    }

    return updatedOrder;
  }

  // ───────────────────────── استعلام آنی موجودی متریال و کسری (MTO Feasibility) ─────────────────────────
  async checkOrderMaterialsFeasibility(productionOrderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: productionOrderId },
      select: { id: true, code: true, bomId: true, targetQuantity: true, initialMaterials: true, warehouseId: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');
    const specs = order.initialMaterials as Prisma.JsonObject | null;
    const result = specs?.technicalReadinessStatus === 'NEEDS_MEASUREMENT' || specs?.pricingStatus === 'PENDING_MEASUREMENT'
      ? { feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] }
      : await this.orderStock(this.prisma, order);
    return { productionOrderId, orderCode: order.code, ...result };
  }

  private async orderStock(db: Prisma.TransactionClient, order: { id: string; bomId: string; targetQuantity: number; warehouseId: string | null }) {
    const warehouseId = order.warehouseId ?? (await db.warehouse.findFirst({ where: { code: 'MDF-MAIN', isActive: true }, select: { id: true } }))?.id;
    if (!warehouseId) return { warehouseId: null, feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] };
    const stock = await this.checkBomStock(order.bomId, order.targetQuantity, warehouseId, db);
    const issues = await db.productionMaterialIssue.groupBy({ by: ['materialId'], where: { productionOrderId: order.id, isReturned: false }, _sum: { issuedQuantity: true } });
    const reservations = await db.productionMaterialIssue.findMany({
      where: { productionOrderId: { not: order.id }, isReturned: false,
        materialId: { in: stock.materials.map(row => row.productId) },
        productionOrder: { warehouseId, status: { in: ['IN_PROGRESS', 'QUALITY_CHECK'] } } },
      select: { materialId: true, plannedQuantity: true, issuedQuantity: true },
    });
    const reserved = new Map<string, number>();
    for (const line of reservations) {
      reserved.set(line.materialId, (reserved.get(line.materialId) ?? 0) + Math.max(0, line.plannedQuantity - line.issuedQuantity));
    }
    for (const row of stock.materials) {
      row.stockQty = Math.max(0, row.stockQty - (reserved.get(row.productId) ?? 0));
      const issued = issues.find(issue => issue.materialId === row.productId)?._sum.issuedQuantity ?? 0;
      row.shortageQty = Math.max(0, Math.ceil(row.requiredQty) - issued - row.stockQty);
      row.status = row.shortageQty > 0 ? 'SHORTAGE' : 'AVAILABLE';
    }
    stock.hasShortage = stock.materials.some(row => row.shortageQty > 0);
    if (stock.materials.length) stock.feasibilityStatus = stock.hasShortage ? 'REQUIRES_PURCHASE' : 'READY_FOR_PRODUCTION';
    return { warehouseId, ...stock };
  }

  reconcileOrderShortages(id: string) {
    return this.prisma.$transaction(async db => {
      const order = await db.productionOrder.findUniqueOrThrow({ where: { id } });
      return this.syncOrderShortages(db, order);
    });
  }

  async reserveForStart(db: Prisma.TransactionClient, order: { id: string; code: string; warehouseId: string | null; bomId: string; targetQuantity: number }) {
    // All release paths take this transaction lock before inspecting available stock.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(40712531)`;
    const result = await this.syncOrderShortages(db, order);
    if (result.feasibilityStatus !== 'READY_FOR_PRODUCTION' || !result.warehouseId) return result;
    await db.productionOrder.update({ where: { id: order.id }, data: { warehouseId: result.warehouseId } });
    const existing = await db.productionMaterialIssue.findMany({where: { productionOrderId: order.id, isReturned: false }});
    for (const row of result.materials) {
      const lines = existing.filter(line => line.materialId === row.productId);
      if (!lines.length) {
        await db.productionMaterialIssue.create({data: { productionOrderId: order.id, materialId: row.productId, plannedQuantity: Math.ceil(row.requiredQty) }});
      } else {
        const remaining = lines.slice(1).reduce((sum, line) => sum + line.plannedQuantity, 0);
        await db.productionMaterialIssue.update({where: {id: lines[0].id}, data: {plannedQuantity: Math.max(lines[0].issuedQuantity, Math.ceil(row.requiredQty) - remaining)}});
      }
    }
    return result;
  }

  private async checkShortagesOnRegistration(db: Prisma.TransactionClient, order: {
    id: string; code: string; bomId: string; targetQuantity: number; warehouseId: string | null; initialMaterials: Prisma.JsonValue;
  }) {
    const specs = order.initialMaterials as Prisma.JsonObject | null;
    if (specs?.technicalReadinessStatus === 'NEEDS_MEASUREMENT' ||
        specs?.technicalReadinessStatus === 'PRELIMINARY_ESTIMATE' ||
        specs?.pricingStatus === 'PENDING_MEASUREMENT') return;
    await this.syncOrderShortages(db, order);
  }

  async syncOrderShortages(db: Prisma.TransactionClient, order: { id: string; code: string; bomId: string; targetQuantity: number; warehouseId: string | null }) {
    const result = await this.orderStock(db, order);
    if (!result.warehouseId || result.feasibilityStatus === 'PENDING_SPECIFICATIONS') return result;
    const note = 'کسری مواد سفارش ' + order.code;
    const activeIds: string[] = [];
    for (const row of result.materials.filter(item => item.shortageQty > 0)) {
      const id = 'wood:' + order.id + ':' + row.productId;
      activeIds.push(id);
      const data = { productName: row.materialName, warehouseId: result.warehouseId, quantity: Math.ceil(row.shortageQty), note };
      await db.productShortage.upsert({ where: { id }, create: { id, productId: row.productId, ...data }, update: data });
      await db.productShortage.updateMany({ where: { id, status: 'DISMISSED' }, data: { status: 'OPEN', resolvedAt: null } });
    }
    await db.productShortage.updateMany({ where: { id: { startsWith: 'wood:' + order.id + ':', notIn: activeIds }, status: { in: ['OPEN', 'ORDERED'] } }, data: { status: 'DISMISSED', resolvedAt: new Date() } });
    const prefix = 'wood-shortage:' + order.id + ':';
    if (!activeIds.length) {
      await db.staffNotification.updateMany({ where: { id: { startsWith: prefix }, type: 'URGENT' },
        data: { type: 'INFO', isRead: true, readAt: new Date(), message: 'کسری مواد سفارش ' + order.code + ' رفع شد.' } });
    } else {
      const recipients = await db.user.findMany({ where: { isActive: true, OR: [
        { role: { in: ['ADMIN', 'MANAGER'] } }, { permissions: { has: 'purchases:manage' } },
      ] }, select: { id: true } });
      const items = result.materials.filter(row => row.shortageQty > 0).sort((a, b) => a.productId.localeCompare(b.productId));
      const message = items.map(row => row.materialName + '، ' + row.shortageQty.toLocaleString('fa-IR') + ' ' + row.unit).join('؛ ');
      const notices = recipients.map(user => ({ id: prefix + user.id, recipientId: user.id, type: 'URGENT',
        title: 'کسری مواد سفارش ' + order.code, message, linkUrl: '/admin/shortages' }));
      if (notices.length) {
        await db.staffNotification.createMany({ data: notices, skipDuplicates: true });
        await db.staffNotification.updateMany({ where: { id: { in: notices.map(n => n.id) }, OR: [{ message: { not: message } }, { type: { not: 'URGENT' } }] },
          data: { type: 'URGENT', message, isRead: false, readAt: null, createdAt: new Date() } });
      }
    }
    return result;
  }

  async checkBomStock(bomId: string, quantity: number, warehouseId?: string, db: Prisma.TransactionClient = this.prisma) {
    if (!Number.isFinite(quantity) || quantity <= 0) throw new BadRequestException('مقدار سفارش باید مثبت باشد.');
    const bom = await db.billOfMaterials.findUnique({
      where: { id: bomId },
      select: { quantity: true, items: { include: { material: { select: { name: true, unit: true } } } } },
    });
    if (!bom) throw new NotFoundException('فرمول ساخت پیدا نشد.');
    const pending = { feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] };
    if (!bom.items.length || bom.quantity <= 0) return pending;
    const needs = new Map<string, { materialName: string; unit: string; requiredQty: number }>();
    for (const item of bom.items) {
      const unit = item.unit?.trim() || item.material.unit;
      if (unit !== item.material.unit.trim() || item.quantity <= 0 || item.scrapPercentage < 0) return pending;
      const need = needs.get(item.materialId) || { materialName: item.material.name, unit, requiredQty: 0 };
      need.requiredQty += quantity / bom.quantity * item.quantity * (1 + item.scrapPercentage / 100);
      needs.set(item.materialId, need);
    }
    const stock = await db.inventory.groupBy({
      by: ['productId'], where: { productId: { in: [...needs.keys()] },
        location: { isActive: true, deletedAt: null, warehouse: { isActive: true }, warehouseId } },
      _sum: { quantity: true },
    });
    const totals = new Map(stock.map(row => [row.productId, row._sum.quantity ?? 0]));
    const materials = [...needs].map(([id, need]) => {
      const stockQty = totals.get(id) ?? 0;
      const requiredQty = Number(need.requiredQty.toPrecision(12));
      const shortageQty = Math.max(0, requiredQty - stockQty);
      return { productId: id, ...need, requiredQty, stockQty, shortageQty, status: shortageQty > 0 ? 'SHORTAGE' : 'AVAILABLE' };
    });
    const hasShortage = materials.some(row => row.shortageQty > 0);
    return { materials, hasShortage, feasibilityStatus: hasShortage ? 'REQUIRES_PURCHASE' : 'READY_FOR_PRODUCTION' };
  }

  // ───────────────────────── رسید ورود و بازرسی بار انبار (Inbound Goods Receipt) ─────────────────────────
  async getInboundReceipts(warehouseId?: string) {
    const where: any = {};
    if (warehouseId) where.warehouseId = warehouseId;

    return this.prisma.inboundReceipt.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        warehouse: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async createInboundReceipt(dto: CreateInboundReceiptDto) {
    const count = await this.prisma.inboundReceipt.count();
    const receiptNumber = `GRN-1404-${String(count + 1).padStart(4, '0')}`;

    return this.prisma.inboundReceipt.create({
      data: {
        receiptNumber,
        supplierName: dto.supplierName,
        driverName: dto.driverName,
        truckPlate: dto.truckPlate,
        waybillNumber: dto.waybillNumber,
        warehouseId: dto.warehouseId,
        status: 'PENDING_VERIFICATION',
        itemCount: dto.itemCount || (dto.items?.length ?? 0),
        itemsJson: dto.items as any,
        notes: dto.notes,
      },
      include: {
        warehouse: true,
      },
    });
  }

  async verifyInboundReceipt(id: string, dto: VerifyInboundReceiptDto) {
    const receipt = await this.prisma.inboundReceipt.findUnique({ where: { id } });
    if (!receipt) throw new NotFoundException('رسید ورود بار یافت نشد.');

    return this.prisma.inboundReceipt.update({
      where: { id },
      data: {
        status: dto.status,
        verifiedBy: dto.verifiedBy,
        verifiedAt: new Date(),
        notes: dto.notes ? `${receipt.notes || ''}\n${dto.notes}`.trim() : receipt.notes,
      },
      include: {
        warehouse: true,
      },
    });
  }

  // ───────────────────────── بارگیری، اعزام و نصب ─────────────────────────
  async getInstallationOrders(customerId?: string) {
    const where: any = {};
    if (customerId) where.customerId = customerId;
    return this.prisma.installationOrder.findMany({
      where,
      orderBy: { scheduledDate: 'desc' },
      include: { productionOrder: true },
    });
  }

  async createInstallationOrder(dto: CreateInstallationDto) {
    const count = await this.prisma.installationOrder.count();
    const year = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', {
      year: 'numeric', timeZone: 'Asia/Tehran',
    }).formatToParts(new Date()).find((part) => part.type === 'year')!.value;
    const orderNumber = `INST-${year}-${String(count + 1).padStart(4, '0')}`;

    return this.prisma.installationOrder.create({
      data: {
        orderNumber,
        productionOrderId: dto.productionOrderId || null,
        customerId: dto.customerId || null,
        projectAddress: dto.projectAddress,
        customerName: dto.customerName,
        contactPhone: dto.contactPhone,
        driverName: dto.driverName,
        installerLead: dto.installerLead,
        scheduledDate: new Date(dto.scheduledDate),
        status: 'SCHEDULED',
      },
    });
  }

  async updateInstallationStatus(id: string, dto: UpdateInstallationStatusDto) {
    const inst = await this.prisma.installationOrder.findUnique({
      where: { id },
      include: { productionOrder: true },
    });
    if (!inst) throw new NotFoundException('سفارش نصب مورد نظر یافت نشد.');

    const hasShortageOrRejection = dto.items?.some(
      (item) => item.status === 'SHORTAGE' || item.status === 'REJECTED',
    );
    const isPartial = dto.status === 'PARTIALLY_DELIVERED' || hasShortageOrRejection;
    const finalStatus = isPartial ? 'PARTIALLY_DELIVERED' : dto.status;
    const isFullyCompleted = finalStatus === 'COMPLETED';

    const itemsSummary = dto.items
      ? JSON.stringify({
          destination: dto.destination || 'PROJECT_ADDRESS',
          driverName: dto.driverName || inst.driverName,
          requiresInstallation: dto.requiresInstallation ?? true,
          items: dto.items,
          summary: {
            totalPieces: dto.items.reduce((s, i) => s + (i.quantity || 1), 0),
            deliveredPieces: dto.items
              .filter((i) => i.status === 'DELIVERED')
              .reduce((s, i) => s + (i.quantity || 1), 0),
            shortagePieces: dto.items
              .filter((i) => i.status === 'SHORTAGE')
              .reduce((s, i) => s + (i.quantity || 1), 0),
            rejectedPieces: dto.items
              .filter((i) => i.status === 'REJECTED')
              .reduce((s, i) => s + (i.quantity || 1), 0),
          },
        })
      : undefined;

    return await this.prisma.$transaction(async (tx) => {
      const updated = await tx.installationOrder.update({
        where: { id },
        data: {
          status: finalStatus,
          driverName: dto.driverName || inst.driverName,
          completionNotes: itemsSummary || dto.completionNotes,
          ...(dto.customerSignature !== undefined && {
            customerSignature: dto.customerSignature,
          }),
          ...(isFullyCompleted && { actualCompletedDate: new Date() }),
        },
        include: { productionOrder: true },
      });

      // در صورت تکمیل کامل، سفارش تولید مختومه می‌شود
      if (isFullyCompleted && inst.productionOrderId) {
        await tx.productionOrder.update({
          where: { id: inst.productionOrderId },
          data: {
            currentStage: 'INSTALLED',
            progressPercent: 100,
            status: 'COMPLETED',
            actualEndDate: new Date(),
          },
        });

        await tx.productionScanLog.create({
          data: {
            productionOrderId: inst.productionOrderId,
            barcode: inst.orderNumber,
            operatorName:
              inst.installerLead || dto.driverName || 'تیم اعزام و نصب کاردو',
            stationCode: 'INSTALL',
            action: 'اتمام نصب و تحویل قطعی پروژه به کارفرما',
            message:
              dto.completionNotes || 'تحویل و نصب کامل بدون نقص و کسری انجام گردید.',
          },
        });

        await tx.productionStageUpdate.create({
          data: {
            productionOrderId: inst.productionOrderId,
            stationCode: 'INSTALLED',
            title: 'تحویل قطعی و اتمام پروژه',
            notes:
              dto.completionNotes ||
              'کلیه اقلام سفارش با موفقیت تحویل و نصب گردیدند.',
            operatorName:
              inst.installerLead || dto.driverName || 'تیم اعزام و نصب کاردو',
          },
        });
      } else if (isPartial && inst.productionOrderId) {
        // تحویل ناقص/دارای کسری: سفارش تولید بسته نمی‌شود و در وضعیت IN_PROGRESS باقی می‌ماند
        await tx.productionOrder.update({
          where: { id: inst.productionOrderId },
          data: {
            currentStage: 'QC_PACK',
            status: 'IN_PROGRESS',
          },
        });

        const shortages =
          dto.items?.filter((i) => i.status === 'SHORTAGE').length || 0;
        const rejections =
          dto.items?.filter((i) => i.status === 'REJECTED').length || 0;

        await tx.productionScanLog.create({
          data: {
            productionOrderId: inst.productionOrderId,
            barcode: inst.orderNumber,
            operatorName:
              inst.installerLead || dto.driverName || 'راننده / سرپرست بارگیری',
            stationCode: 'DELIVERY_PARTIAL',
            action: 'تحویل جزئی با کسری یا قطعه مردود',
            isSuccess: false,
            message: `تحویل ناقص ثبت شد (${shortages} قلم کسری بار، ${rejections} قلم مردود). سفارش در جریان باقی ماند.`,
          },
        });
      }

      return updated;
    });
  }

  /** تولید و دریافت توکن رهگیری اختصاصی برای مشتری/کارفرما */
  async generateTrackingToken(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید مورد نظر یافت نشد.');

    let token = order.trackingToken;
    if (!token) {
      token = 'tr_' + Math.random().toString(36).substring(2, 9) + Date.now().toString(36);
      await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: { trackingToken: token },
      });
    }

    return { trackingToken: token, url: `/track/${token}` };
  }

  /** دریافت اطلاعات عمومی پیشرفت سفارش جهت نمایش به کارفرما */
  async getPublicTracking(token: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { trackingToken: token },
      select: {
        id: true,
        code: true,
        projectTitle: true,
        customerName: true,
        customerPhone: true,
        currentStage: true,
        progressPercent: true,
        assignedInstaller: true,
        installerPhone: true,
        estimatedCompletionDate: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        contract: {
          select: {
            id: true,
            contractNumber: true,
            totalAmount: true,
            paidAmount: true,
            warrantyMonths: true,
            status: true,
          },
        },
        scanLogs: {
          orderBy: { scannedAt: 'asc' },
          select: {
            stationCode: true,
            action: true,
            scannedAt: true,
          },
        },
        installationOrders: {
          select: {
            orderNumber: true,
            status: true,
            scheduledDate: true,
            actualCompletedDate: true,
            installerLead: true,
            driverName: true,
          },
        },
        stageUpdates: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            stationCode: true,
            title: true,
            notes: true,
            photos: true,
            operatorName: true,
            createdAt: true,
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('سفارش یا لینک رهگیری نامعتبر است.');
    }

    const contractWithSettlement = order.contract
      ? {
          ...order.contract,
          downPayment: order.contract.paidAmount,
          balanceDue: Math.max(0, order.contract.totalAmount - order.contract.paidAmount),
          isFullySettled: order.contract.paidAmount >= order.contract.totalAmount,
        }
      : null;

    return {
      ...order,
      contract: contractWithSettlement,
    };
  }

  /** به‌روزرسانی نوار پیشرفت و تاریخ تخمینی اتمام توسط مدیر/سرپرست */
  async updateOrderProgress(orderId: string, dto: { progressPercent: number; estimatedCompletionDate?: string }) {
    return this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        progressPercent: Math.min(100, Math.max(0, dto.progressPercent)),
        ...(dto.estimatedCompletionDate && { estimatedCompletionDate: new Date(dto.estimatedCompletionDate) }),
      },
    });
  }

  /** بستن سفارش: تکمیل فرآیند ساخت و آماده‌سازی نهایی تحویل */
  async closeOrder(orderId: string, notes?: string) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید چوب یافت نشد.');

    if (order.customRoute.length && await this.prisma.cuttingListItem.count({ where: { productionOrderId: orderId } })) {
      throw new BadRequestException('تکمیل این سفارش را از تبلت ایستگاه آخر و پس از تأیید قطعات ثبت کنید.');
    }

    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        status: ProductionOrderStatus.COMPLETED,
        currentStage: 'COMPLETED',
        actualEndDate: new Date(),
        progressPercent: 100,
        notes: notes ? `${order.notes || ''}\n[بستن و تکمیل سفارش: ${notes}]`.trim() : order.notes,
      } as any,
    });

    try {
      await this.addStageUpdate(orderId, {
        stationCode: 'QC_PACKING',
        title: 'تکمیل نهایی و بستن پرونده ساخت',
        notes: notes || 'فرآیند ساخت با موفقیت تکمیل شد و سفارش بسته شد.',
        operatorName: 'مدیر کارگاه',
      });
    } catch {}

    return updated;
  }

  /** بازگشایی مجدد سفارش تکمیل‌شده */
  async reopenOrder(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید چوب یافت نشد.');

    if (order.currentStage === 'READY_FOR_DELIVERY' || await this.prisma.productionStageUpdate.findFirst({ where: { productionOrderId: orderId, stationCode: 'READY_FOR_DELIVERY' } })) {
      throw new BadRequestException('این سفارش رسید محصول نهایی دارد و در انبار آمادهٔ تحویل است.');
    }

    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        status: ProductionOrderStatus.IN_PROGRESS,
        actualEndDate: null,
        notes: `${order.notes || ''}\n[بازگشایی مجدد سفارش در خط تولید]`.trim(),
      } as any,
    });

    return updated;
  }

  /** استپ کردن (توقف) و ادامه فرآیند سفارش در خط تولید */
  async togglePauseOrder(orderId: string, dto?: { isPaused?: boolean; reason?: string }) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید چوب یافت نشد.');

    const currentPaused = (order as any).isPaused ?? false;
    const nextPaused = dto?.isPaused !== undefined ? dto.isPaused : !currentPaused;

    const noteAppend = nextPaused
      ? `[توقف و تعلیق در خط تولید: ${dto?.reason || 'توقف موقت توسط سرپرست'}]`
      : `[ادامه و از سرگیری فرآیند ساخت در کارگاه]`;

    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        isPaused: nextPaused,
        pauseReason: nextPaused ? (dto?.reason || 'توقف موقت') : null,
        pausedAt: nextPaused ? new Date() : null,
        notes: `${order.notes || ''}\n${noteAppend}`.trim(),
      } as any,
    });

    try {
      await this.addStageUpdate(orderId, {
        stationCode: order.currentStage || 'CUTTING',
        title: nextPaused ? 'توقف و تعلیق خط تولید (استپ سفارش)' : 'ادامه فرآیند ساخت در خط',
        notes: nextPaused
          ? (dto?.reason || 'سفارش در خط کارگاهی موقتاً متوقف گردید.')
          : 'فرآیند ساخت این سفارش از سر گرفته شد.',
        operatorName: 'سرپرست کارگاه',
      });
    } catch {}

    return updated;
  }

  /** حذف سفارش: ابطال رسمی (CANCELLED) یا حذف فیزیکی از دیتابیس */
  async deleteOrCancelOrder(orderId: string, hardDelete: boolean = false, reason?: string) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید چوب یافت نشد.');

    if (hardDelete) {
      await this.prisma.cuttingListItem.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.productionMaterialIssue.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.productionOrderOperation.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.productionStageUpdate.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.stationHandoverLog.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.productionScanLog.deleteMany({ where: { productionOrderId: orderId } });
      await this.prisma.workshopSheetReceipt.deleteMany({ where: { orderId: orderId } });
      await this.prisma.productionOrder.delete({ where: { id: orderId } });
      return { success: true, message: 'سفارش و داده‌های وابسته با موفقیت از دیتابیس پاک شدند.' };
    } else {
      const updated = await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: {
          status: ProductionOrderStatus.CANCELLED,
          notes: `${order.notes || ''}\n[ابطال رسمی سفارش: ${reason || 'ابطال توسط مدیر'}]`.trim(),
        } as any,
      });
      return { success: true, message: 'سفارش با موفقیت ابطال شد.', order: updated };
    }
  }

  /** لیست سفارشات تولید با امکان فیلتر بر اساس مشتری و معرف (مرحله ORD-01) */
  async dailyTracking(start: string, end: string) {
    const from = new Date(start);
    const until = new Date(end);
    const hours = (until.getTime() - from.getTime()) / 3600000;
    if (!(hours >= 23 && hours <= 25)) throw new BadRequestException('بازهٔ روز نامعتبر است');
    const createdAt = { gte: from, lt: until };
    const [orders, staff] = await Promise.all([
      this.getOrders({ createdAt }),
      this.prisma.stationHandoverLog.groupBy({
        by: ['operatorUserId', 'operatorName'], where: { createdAt, status: 'ACCEPTED' },
        _count: { _all: true }, orderBy: { _count: { operatorName: 'desc' } },
      }),
    ]);
    return { orders, staff: staff.map(row => ({ id: row.operatorUserId, name: row.operatorName, count: row._count._all })) };
  }

  async getOrders(params?: { customerName?: string; customerId?: string; referrerId?: string; limit?: number; createdAt?: { gte: Date; lt: Date }; pendingRelease?: boolean }) {
    const where: Prisma.ProductionOrderWhereInput = params?.pendingRelease ? { status: 'DRAFT' } : {};
    if (params?.createdAt) where.createdAt = params.createdAt;
    if (params?.customerId) {
      where.customerId = params.customerId;
    } else if (params?.referrerId) {
      where.referrerId = params.referrerId;
    } else if (params?.customerName) {
      where.OR = [
        { customerName: { contains: params.customerName, mode: 'insensitive' } },
        { endClientName: { contains: params.customerName, mode: 'insensitive' } },
      ];
    }
    const orders = await this.prisma.productionOrder.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: params?.createdAt || params?.pendingRelease ? undefined : params?.limit || 50,
      include: {
        product: { select: { name: true, sku: true } },
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phones: true,
          },
        },
        referrer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phones: true,
          },
        },
        installationOrders: true,
        stageUpdates: {
          select: {
            id: true,
            stationCode: true,
            title: true,
            notes: true,
            photos: true,
            operatorName: true,
            createdAt: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        contract: {
          select: {
            id: true,
            contractNumber: true,
            totalAmount: true,
            paidAmount: true,
            warrantyMonths: true,
            status: true,
          },
        },
      },
    });

    return orders.map((order) => ({
      ...order,
      contract: order.contract
        ? {
            ...order.contract,
            downPayment: order.contract.paidAmount,
            balanceDue: Math.max(0, order.contract.totalAmount - order.contract.paidAmount),
            isFullySettled: order.contract.paidAmount >= order.contract.totalAmount,
          }
        : null,
    }));
  }

  /** ارسال پیامک حاوی لینک رهگیری زنده به مشتری */
  async sendTrackingLinkSms(orderId: string, customMobile?: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { product: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    // ساخت توکن در صورتی که هنوز توکن نداشته باشد
    let token = order.trackingToken;
    if (!token) {
      token = randomUUID().replace(/-/g, '').slice(0, 12);
      await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: { trackingToken: token },
      });
    }

    const recipientMobile = customMobile || order.customerPhone || '09120000000';
    const trackingUrl = `/track/${token}`;
    const smsMessage = `کارفرمای گرامی جناب ${order.customerName || 'مشتری'}\nسفارش شما با کد ${order.code} در کارگاه کاردو در حال آماده‌سازی است.\nجهت مشاهده پیشرفت لحظه‌ای و تصاویر تولید:\n${trackingUrl}\nکاردو OS`;

    this.logger.log(`📱 SMS Sent to ${recipientMobile}: ${smsMessage}`);

    await this.prisma.productionScanLog.create({
      data: {
        productionOrderId: order.id,
        barcode: order.code,
        operatorName: 'مدیریت پیگیری',
        stationCode: 'SMS_DISPATCH',
        action: 'ارسال لینک رهگیری به مشتری',
        message: `ارسال پیامک لینک رهگیری به شماره ${recipientMobile}`,
        isSuccess: true,
      },
    });

    return {
      success: true,
      mobile: recipientMobile,
      trackingUrl,
      token,
      message: smsMessage,
      sentAt: new Date().toISOString(),
    };
  }

  /** دریافت جزئیات یک سفارش تولید */
  async getOrderById(id: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id },
      include: {
        product: true,
        customer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phones: true,
            address: true,
            nationalId: true,
          },
        },
        referrer: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phones: true,
          },
        },
        cuttingListItems: true,
        scanLogs: { orderBy: { scannedAt: 'desc' } },
        stageUpdates: { orderBy: { createdAt: 'desc' } },
        installationOrders: true,
        contract: { include: { milestones: true, payments: true } },
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید مورد نظر یافت نشد.');
    return order;
  }

  /** ثبت عکس‌ها و یادداشت‌های مرحله پیشرفت تولید */
  async addStageUpdate(orderId: string, dto: {
    stationCode: string;
    title: string;
    notes?: string;
    photos?: string[];
    operatorName?: string;
    advanceStage?: boolean;
  }) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید مورد نظر یافت نشد.');

    const update = await this.prisma.productionStageUpdate.create({
      data: {
        productionOrderId: orderId,
        stationCode: dto.stationCode,
        title: dto.title,
        notes: dto.notes,
        photos: dto.photos || [],
        operatorName: dto.operatorName || 'سرپرست کارگاه',
      },
    });

    // ثبت در لاگ اسکن خط جهت همگامی تاریخچه
    await this.prisma.productionScanLog.create({
      data: {
        productionOrderId: orderId,
        barcode: order.code,
        operatorName: dto.operatorName || 'سرپرست خط',
        stationCode: dto.stationCode,
        action: dto.title,
        message: dto.notes,
        isSuccess: true,
      },
    });

    // در صورت انتخاب ارتقای خودکار مرحله
    if (dto.advanceStage) {
      if (order.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش در وضعیت پیش‌نویس است و امکان جلو بردن مرحله خط تولید را ندارد.',
        });
      }
      const stageKey = dto.stationCode.toUpperCase();
      const STAGE_PROGRESS_MAP: Record<string, number> = {
        CUTTING: 15,
        EDGE_BANDING: 30,
        CNC: 45,
        ASSEMBLY: 60,
        FINISHING: 75,
        QC_PACKING: 85,
        READY_TO_INSTALL: 90,
        INSTALLED: 100,
        COMPLETED: 100,
      };
      const defaultProgress = STAGE_PROGRESS_MAP[stageKey] ?? order.progressPercent;
      await this.prisma.productionOrder.update({
        where: { id: orderId },
        data: {
          currentStage: stageKey,
          progressPercent: Math.max(order.progressPercent, defaultProgress),
        },
      });
    }

    return update;
  }

  /** دریافت تمام یادداشت‌ها و عکس‌های مراحل یک سفارش */
  async getStageUpdates(orderId: string) {
    return this.prisma.productionStageUpdate.findMany({
      where: { productionOrderId: orderId },
      orderBy: { createdAt: 'asc' },
    });
  }

  // ───────────────────────── قرارداد پروژه‌ها و پرداخت‌های مرحله‌ای (Project Contracts & Milestones) ─────────────────────────
  async getProjectContract(idOrOrderId: string) {
    let contract = await this.prisma.projectContract.findUnique({
      where: { productionOrderId: idOrOrderId },
      include: {
        productionOrder: {
          include: { product: true },
        },
        milestones: {
          orderBy: { stepNumber: 'asc' },
          include: { payments: true },
        },
        payments: {
          orderBy: { paidAt: 'desc' },
        },
      },
    });

    if (!contract) {
      contract = await this.prisma.projectContract.findUnique({
        where: { id: idOrOrderId },
        include: {
          productionOrder: {
            include: { product: true },
          },
          milestones: {
            orderBy: { stepNumber: 'asc' },
            include: { payments: true },
          },
          payments: {
            orderBy: { paidAt: 'desc' },
          },
        },
      });
    }

    if (!contract) return null;

    // بررسی سررسید اقساط بر اساس مرحله جاری خط تولید
    const currentStage = contract.productionOrder.currentStage || 'CUTTING';
    const stageRank: Record<string, number> = {
      CUTTING: 1,
      EDGE_BANDING: 2,
      CNC: 3,
      ASSEMBLY: 4,
      PAINTING: 5,
      QC_PACKING: 6,
      INSTALLATION: 7,
      COMPLETED: 8,
    };
    const currentRank = stageRank[currentStage] || 1;

    let hasStageBlock = false;
    let blockReason: string | null = null;

    for (const ms of contract.milestones) {
      if (ms.dueStage) {
        const msRank = stageRank[ms.dueStage] || 1;
        if (currentRank >= msRank && ms.status !== 'PAID') {
          hasStageBlock = true;
          blockReason = `سفارش در مرحله ${currentStage} است اما قسط «${ms.title}» هنوز تسویه نشده است.`;
          break;
        }
      }
    }

    return {
      ...contract,
      hasStageBlock,
      blockReason,
      remainingAmount: Math.max(0, contract.totalAmount - contract.paidAmount - contract.discount),
    };
  }

  async getAllProjectContracts() {
    return this.prisma.projectContract.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        productionOrder: {
          include: { product: true },
        },
        milestones: {
          orderBy: { stepNumber: 'asc' },
        },
      },
    });
  }

  async createOrUpdateProjectContract(dto: CreateProjectContractDto) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: dto.productionOrderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const totalAmount = Number(dto.totalAmount) || 0;
    const discount = Number(dto.discount) || 0;
    const tax = Number(dto.tax) || 0;
    const payableTotal = Math.max(0, totalAmount - discount + tax);

    // اقساط پیش‌فرض سه مرحله‌ای استاندارد: ۳۰٪ پیش‌پرداخت، ۴۰٪ مونتاژ، ۳۰٪ نصب و تحویل
    const milestonesData = (dto.milestones && dto.milestones.length > 0)
      ? dto.milestones
      : [
          {
            stepNumber: 1,
            title: 'قسط اول: پیش‌پرداخت عقد قرارداد و شروع برش‌کاری',
            percentage: 30,
            amount: Math.round(payableTotal * 0.3),
            dueStage: 'CUTTING',
            notes: 'پیش‌پرداخت جهت خرید ورق و شروع خط اره',
          },
          {
            stepNumber: 2,
            title: 'قسط دوم: اتمام ماشین‌کاری CNC و مونتاژ یونیت‌ها',
            percentage: 40,
            amount: Math.round(payableTotal * 0.4),
            dueStage: 'ASSEMBLY',
            notes: 'تسویه قبل از خروج یونیت‌ها از کارگاه و اعزام',
          },
          {
            stepNumber: 3,
            title: 'قسط سوم: تسویه نهایی، تحویل پروژه و نصب کامل',
            percentage: 30,
            amount: Math.round(payableTotal * 0.3),
            dueStage: 'INSTALLATION',
            notes: 'تسویه کامل همزمان با رضایت‌نامه تحویل کلید',
          },
        ];

    const existingContract = await this.prisma.projectContract.findUnique({
      where: { productionOrderId: dto.productionOrderId },
    });

    const debtorId =
      order.projectOrigin === 'COLLABORATOR_REFERRAL' && order.referrerId
        ? order.referrerId
        : order.customerId;

    await this.prisma.$transaction(async (tx) => {
      let contract;
      if (existingContract) {
        // ویرایش قرارداد موجود
        contract = await tx.projectContract.update({
          where: { id: existingContract.id },
          data: {
            totalAmount,
            discount,
            tax,
            terms: dto.terms,
            warrantyMonths: dto.warrantyMonths || 12,
          },
        });

        // بازتعریف اقساط در صورتی که پرداختی نداشته باشند
        const paidMilestones = await tx.projectMilestone.count({
          where: { contractId: contract.id, paidAmount: { gt: 0 } },
        });
        if (paidMilestones === 0) {
          await tx.projectMilestone.deleteMany({
            where: { contractId: contract.id },
          });
          for (const ms of milestonesData) {
            await tx.projectMilestone.create({
              data: {
                contractId: contract.id,
                stepNumber: ms.stepNumber,
                title: ms.title,
                percentage: ms.percentage,
                amount: ms.amount,
                dueStage: ms.dueStage || null,
                notes: ms.notes || null,
                dueDate: ms.dueDate ? new Date(ms.dueDate) : null,
                status: 'PENDING',
              },
            });
          }
        }
      } else {
        // ایجاد قرارداد جدید — شماره از سکانس یکتا تا تداخل هم‌زمانی رخ ندهد.
        const seqRows = await tx.$queryRaw<Array<{ nextval: bigint }>>`
          SELECT nextval('project_contract_seq') AS nextval
        `;
        const seq = Number(seqRows[0]?.nextval ?? 0);
        const contractNumber = `CONT-${getYear(new Date())}-${String(seq).padStart(4, '0')}`;

        contract = await tx.projectContract.create({
          data: {
            contractNumber,
            productionOrderId: dto.productionOrderId,
            totalAmount,
            discount,
            tax,
            terms:
              dto.terms ||
              'تعهدات ساخت طبق نقشه و مشخصات تأییدشده. گارانتی شامل یراق‌آلات و نوارهای PVC.',
            warrantyMonths: dto.warrantyMonths || 12,
            signedAt: new Date(),
            status: 'ACTIVE',
            milestones: {
              create: milestonesData.map((ms) => ({
                stepNumber: ms.stepNumber,
                title: ms.title,
                percentage: ms.percentage,
                amount: ms.amount,
                dueStage: ms.dueStage || null,
                notes: ms.notes || null,
                dueDate: ms.dueDate ? new Date(ms.dueDate) : null,
                status: 'PENDING',
              })),
            },
          },
        });
      }

      // ثبت یا به‌روزرسانی بدهی قرارداد در دفتر معین اشخاص (CustomerLedger)
      const existingLedger = debtorId
        ? await tx.customerLedger.findFirst({
            where: {
              customerId: debtorId,
              type: 'INVOICE',
              note: { contains: order.code },
            },
          })
        : null;

      if (debtorId) {
        if (existingLedger) {
          await tx.customerLedger.update({
            where: { id: existingLedger.id },
            data: {
              amount: payableTotal,
              note: `قرارداد پروژه ${order.code} - ${contract.contractNumber}`,
            },
          });
        } else if (payableTotal > 0) {
          await tx.customerLedger.create({
            data: {
              customerId: debtorId,
              type: 'INVOICE',
              amount: payableTotal,
              note: `قرارداد پروژه ${order.code} - ${contract.contractNumber}`,
            },
          });
        }
      }

      // سند درآمد/بدهی قرارداد — فقط اختلاف با مقدار قبلی ثبت می‌شود تا ویرایش
      // قرارداد سندِ تکراری نسازد و دفتر روزنامه با دفتر مشتری هم‌خوان بماند.
      // قراردادِ قدیمیِ بدون سند (ledgerVersion=0) بار اول به‌طور کامل ثبت می‌شود.
      const previousRecognized =
        contract.ledgerVersion > 0 ? (existingLedger?.amount ?? 0) : 0;
      const delta = Math.round(payableTotal - previousRecognized);
      if (debtorId && delta !== 0) {
        const version = (contract.ledgerVersion ?? 0) + 1;
        contract = await tx.projectContract.update({
          where: { id: contract.id },
          data: { ledgerVersion: version },
        });

        await this.posting.post(tx, {
          sourceType: VoucherSourceType.PROJECT_CONTRACT,
          sourceId: contract.id,
          idempotencyKey: `project-contract:${contract.id}:v${version}`,
          lines: [
            {
              account: FixedAccount.CUSTOMERS,
              amount: delta,
              customerId: debtorId,
              note: `بدهی قرارداد ${contract.contractNumber}`,
            },
            {
              account: FixedAccount.SALES,
              amount: -delta,
              note: `درآمد قرارداد ${contract.contractNumber}`,
            },
          ],
          note: `سند قرارداد پروژه ${contract.contractNumber}`,
        });
      }
    });

    return this.getProjectContract(dto.productionOrderId);
  }

  async recordProjectPayment(dto: RecordProjectPaymentDto, currentUser?: any) {
    const contract = await this.prisma.projectContract.findUnique({
      where: { id: dto.contractId },
      include: {
        milestones: { orderBy: { stepNumber: 'asc' } },
        productionOrder: true,
      },
    });
    if (!contract) throw new NotFoundException('قرارداد پروژه پیدا نشد.');
    const order = contract.productionOrder;

    const paymentAmount = Number(dto.amount) || 0;
    if (paymentAmount <= 0) throw new BadRequestException('مبلغ پرداخت باید بزرگ‌تر از صفر باشد.');

    // قاعده ۲: دریافت وجه فقط در حساب مقصد معتبر و فعال (عدم استفاده از پیش‌فرض‌های ضمنی یا پنهان)
    if (!dto.targetAccountId || !dto.targetAccountId.trim()) {
      throw new BadRequestException({
        error: 'TARGET_ACCOUNT_REQUIRED',
        message: 'انتخاب حساب یا صندوق مقصد خزانه‌داری الزامی است. لطفاً یک حساب مشخص انتخاب نمایید.',
      });
    }

    const targetAccount = await this.prisma.treasuryAccount.findUnique({
      where: { id: dto.targetAccountId.trim() },
    });
    if (!targetAccount || !targetAccount.isActive) {
      throw new BadRequestException({
        error: 'INVALID_TARGET_ACCOUNT',
        message: 'حساب خزانه‌داری انتخاب‌شده نامعتبر یا غیرفعال است. لطفاً یک حساب معتبر و فعال انتخاب کنید.',
      });
    }

    // تضمین رفتار تک‌اثره در برابر دوبار کلیک یا درخواست تکراری هم‌زمان (Idempotent Payment)
    const idempotencyToken = dto.idempotencyKey?.trim() || dto.trackingCode?.trim();
    if (idempotencyToken) {
      const existingPayment = await this.prisma.projectPayment.findFirst({
        where: {
          contractId: dto.contractId,
          OR: [
            { trackingCode: idempotencyToken },
            { notes: { contains: `[idempotency:${idempotencyToken}]` } },
          ],
        },
      });
      if (existingPayment) {
        return this.getProjectContract(contract.productionOrderId);
      }
    }

    const debtorId =
      order.projectOrigin === 'COLLABORATOR_REFERRAL' && order.referrerId
        ? order.referrerId
        : order.customerId;

    const verifiedBy =
      currentUser?.fullName || currentUser?.username || dto.verifiedBy || 'امور مالی کاردو';

    // اجرای اتمیک پرداخت در تراکنش دیتابیس (رول‌بک قطعی همه اثرها در صورت بروز خطا)
    await this.prisma.$transaction(async (tx) => {
      // ۱. ثبت پرداخت در قرارداد
      const payment = await tx.projectPayment.create({
        data: {
          contractId: dto.contractId,
          milestoneId: dto.milestoneId || null,
          amount: paymentAmount,
          method: dto.method || 'TRANSFER',
          trackingCode: dto.trackingCode || null,
          chequeNumber: dto.chequeNumber || null,
          chequeDueDate: dto.chequeDueDate ? new Date(dto.chequeDueDate) : null,
          chequeBank: dto.chequeBank || null,
          verifiedBy,
          notes: dto.idempotencyKey
            ? `${dto.notes || ''} [idempotency:${dto.idempotencyKey}]`.trim()
            : (dto.notes || null),
        },
      });

      // ۲. تخصیص مبلغ به قسط مشخص یا تسویه ترتیبی اقساط
      let targetMilestoneId = dto.milestoneId;
      if (!targetMilestoneId) {
        const openMilestone = contract.milestones.find((m) => m.status !== 'PAID');
        if (openMilestone) targetMilestoneId = openMilestone.id;
      }

      if (targetMilestoneId) {
        const ms = await tx.projectMilestone.findUnique({ where: { id: targetMilestoneId } });
        if (ms) {
          const newPaid = ms.paidAmount + paymentAmount;
          const isFullyPaid = newPaid >= ms.amount;
          await tx.projectMilestone.update({
            where: { id: targetMilestoneId },
            data: {
              paidAmount: newPaid,
              status: isFullyPaid ? 'PAID' : 'DUE',
              paidAt: isFullyPaid ? new Date() : ms.paidAt,
            },
          });
        }
      }

      // ۳. به‌روزرسانی جمع کل پرداختی قرارداد
      const allPayments = await tx.projectPayment.findMany({
        where: { contractId: dto.contractId },
      });
      const totalPaid = allPayments.reduce((sum, p) => sum + p.amount, 0);
      const isContractDone = totalPaid >= (contract.totalAmount - contract.discount);

      await tx.projectContract.update({
        where: { id: dto.contractId },
        data: {
          paidAmount: totalPaid,
          status: isContractDone ? 'COMPLETED' : 'ACTIVE',
        },
      });

      // ۴. ثبت دریافت در دفتر معین اشخاص (CustomerLedger) برای بدهکار قرارداد (همکار معرف در B2B یا مشتری مستقیم)
      if (debtorId) {
        await tx.customerLedger.create({
          data: {
            customerId: debtorId,
            type: 'RECEIPT',
            amount: -paymentAmount, // بستانکاری شخص و کاهش مانده بدهی
            note: `دریافت بیعانه قرارداد ${contract.contractNumber} پروژه ${order.code} (${dto.method || 'TRANSFER'}) - پیگیری: ${dto.trackingCode || '—'}`,
            userId: currentUser?.id || null,
          },
        });
      }

      // ۵. ثبت افزایش موجودی در خزانه‌داری (TreasuryAccount & TreasuryTransaction) با حساب معتبر صریح
      await tx.treasuryAccount.update({
        where: { id: targetAccount.id },
        data: { balance: { increment: paymentAmount } },
      });

      const trRows = await tx.$queryRaw<Array<{ nextval: bigint }>>`
        SELECT nextval('treasury_transaction_seq') AS nextval
      `;
      const trSeq = Number(trRows[0]?.nextval ?? 0);
      const transactionNumber = `TR-${getYear(new Date())}-${String(trSeq).padStart(4, '0')}`;
      const treasuryTx = await tx.treasuryTransaction.create({
        data: {
          transactionNumber,
          type: 'DEPOSIT',
          targetAccountId: targetAccount.id,
          amount: paymentAmount,
          trackingCode: dto.trackingCode || null,
          description: `دریافت بابت قرارداد ${contract.contractNumber} (${order.code})`,
        },
      });

      // ۵.۱ سند خودکار دریافت قرارداد: صندوق/بانک بدهکار، بدهی مشتری (یا درآمد) بستانکار.
      const receiptAccount =
        targetAccount.type === 'BANK' ? FixedAccount.BANK : FixedAccount.CASH;
      const voucherAmount = Math.round(paymentAmount);
      const voucher =
        voucherAmount > 0
          ? await this.posting.post(tx, {
              sourceType: VoucherSourceType.PROJECT_PAYMENT,
              sourceId: payment.id,
              idempotencyKey: `project-payment:${payment.id}`,
              lines: debtorId
                ? [
                    {
                      account: receiptAccount,
                      amount: voucherAmount,
                      treasuryAccountId: targetAccount.id,
                      note: 'دریافت وجه قرارداد پروژه',
                    },
                    {
                      account: FixedAccount.CUSTOMERS,
                      amount: -voucherAmount,
                      customerId: debtorId,
                      note: `کاهش بدهی بابت قرارداد ${contract.contractNumber}`,
                    },
                  ]
                : [
                    {
                      account: receiptAccount,
                      amount: voucherAmount,
                      treasuryAccountId: targetAccount.id,
                      note: 'دریافت وجه قرارداد پروژه',
                    },
                    {
                      account: FixedAccount.SALES,
                      amount: -voucherAmount,
                      note: `درآمد قرارداد ${contract.contractNumber}`,
                    },
                  ],
              note: `دریافت وجه قرارداد ${contract.contractNumber} (${order.code})`,
              userId: currentUser?.id ?? null,
            })
          : null;

      if (voucher) {
        await tx.treasuryTransaction.update({
          where: { id: treasuryTx.id },
          data: { voucherId: voucher.id },
        });
      }

      // ۶. شروع خط تولید با دریافت بیعانه در صورت وضعیت DRAFT
      const materials = order.initialMaterials as Prisma.JsonObject | null;
      const needsMeasurement = materials?.technicalReadinessStatus === "NEEDS_MEASUREMENT"
        || materials?.technicalReadinessStatus === "PRELIMINARY_ESTIMATE"
        || materials?.pricingStatus === "PENDING_MEASUREMENT";
      if (order.status === 'DRAFT' && !needsMeasurement) {
        let currentOrderRoute = order.customRoute;
        if (!await this.hasConfiguredRoute(tx, currentOrderRoute)) {
          currentOrderRoute = await this.resolveKardoAiRouteForOrder(tx, order.id);
          if (await this.hasConfiguredRoute(tx, currentOrderRoute)) {
            await tx.productionOrder.update({
              where: { id: order.id },
              data: { customRoute: currentOrderRoute },
            });
            order.customRoute = currentOrderRoute;
          }
        }
        if (await this.hasConfiguredRoute(tx, order.customRoute)) {
          await this.ensureOrderBomAndWarehouse(tx, order);
          const stock = await this.reserveForStart(tx, order);
          if (stock.feasibilityStatus !== 'READY_FOR_PRODUCTION') {
            if (stock.hasShortage) await this.notifyPlannedStations(tx, order, true);
            return;
          }
          const released = await tx.productionOrder.updateMany({
            where: { id: order.id, status: 'DRAFT' },
            data: {
              status: 'IN_PROGRESS',
              startDate: new Date(),
              currentStationStartedAt: new Date(),
              currentStage: normalizeStationCode(order.customRoute[0]),
            },
          });
          if (released.count) await this.dispatchDraftPieces(tx, order);
        }
      }
    });

    return this.getProjectContract(contract.productionOrderId);
  }

  /**
   * موتور هوش مصنوعی کاردو (Kardo AI Router) — استخراج و تعیین خودکار ایستگاه‌های مسیر تولید بر اساس مشخصات قطعات سفارش
   */
  async resolveKardoAiRouteForOrder(db: Prisma.TransactionClient, orderId: string): Promise<string[]> {
    const stations = await db.workstation.findMany({
      where: { isActive: true },
      select: { code: true },
    });
    if (!stations.length) return [];
    const activeStationCodes = new Set(stations.map((s) => normalizeStationCode(s.code)));

    const cuttingParts = await db.cuttingListItem.findMany({
      where: { productionOrderId: orderId },
    });

    const routeSet = new Set<string>();
    if (activeStationCodes.has('SAW')) routeSet.add('SAW');

    let hasEdge = false;
    let hasCnc = false;
    let hasDrill = false;
    let hasMiter = false;
    let hasSanding = false;
    let hasVacuum = false;
    let hasPaint = false;

    for (const part of cuttingParts) {
      const name = (part.partName || '').toLowerCase();
      const notes = (part.notes || '').toLowerCase();
      const mat = (part.materialType || '').toLowerCase();

      const anyPart = part as any;
      if (
        part.edgeL1 ||
        part.edgeL2 ||
        part.edgeW1 ||
        part.edgeW2 ||
        anyPart.edgeTop ||
        anyPart.edgeBottom ||
        anyPart.edgeLeft ||
        anyPart.edgeRight ||
        notes.includes('pvc') ||
        notes.includes('نوار') ||
        name.includes('دیواره') ||
        name.includes('کف') ||
        name.includes('قید') ||
        name.includes('طبقه')
      ) {
        hasEdge = true;
      }

      if (
        anyPart.isCnc ||
        part.isCncDone ||
        name.includes('cnc') ||
        name.includes('درب') ||
        name.includes('نما') ||
        notes.includes('cnc') ||
        notes.includes('طرح') ||
        notes.includes('ابزار') ||
        notes.includes('لاینر')
      ) {
        hasCnc = true;
        hasSanding = true;
      }

      if (
        name.includes('دیواره') ||
        name.includes('شیار') ||
        name.includes('الیت') ||
        name.includes('کف') ||
        notes.includes('شیار') ||
        notes.includes('سوراخ')
      ) {
        hasDrill = true;
      }

      if (notes.includes('فارسی') || notes.includes('miter') || notes.includes('45')) {
        hasMiter = true;
      }

      if (
        name.includes('ممبران') ||
        mat.includes('ممبران') ||
        mat.includes('وکیوم') ||
        notes.includes('وکیوم') ||
        notes.includes('ممبران')
      ) {
        hasVacuum = true;
        hasSanding = true;
      }

      if (
        mat.includes('رنگ') ||
        mat.includes('پلی') ||
        mat.includes('پلی‌اورتان') ||
        notes.includes('رنگ') ||
        notes.includes('سیلر')
      ) {
        hasPaint = true;
        hasSanding = true;
      }
    }

    if (hasEdge && activeStationCodes.has('EDGE')) routeSet.add('EDGE');
    if (hasCnc && activeStationCodes.has('CNC')) routeSet.add('CNC');
    if (hasDrill && activeStationCodes.has('DRILL')) routeSet.add('DRILL');
    if (hasMiter && activeStationCodes.has('MITER')) routeSet.add('MITER');
    if (hasSanding && activeStationCodes.has('SANDING')) routeSet.add('SANDING');
    if (hasVacuum && activeStationCodes.has('VACUUM')) routeSet.add('VACUUM');
    if (hasPaint && activeStationCodes.has('PAINT')) routeSet.add('PAINT');

    if (activeStationCodes.has('ASSM')) routeSet.add('ASSM');
    if (activeStationCodes.has('QC_PACK')) routeSet.add('QC_PACK');

    if (routeSet.size < 2) {
      const fallbackDefaults = ['SAW', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'ASSM', 'QC_PACK'];
      for (const f of fallbackDefaults) {
        if (activeStationCodes.has(f)) routeSet.add(f);
      }
    }

    return Array.from(routeSet);
  }

  private async ensureOrderBomAndWarehouse(
    tx: Prisma.TransactionClient,
    order: { id: string; bomId?: string | null; warehouseId?: string | null; initialMaterials?: Prisma.JsonValue }
  ) {
    const anyTx = tx as any;
    if (!order.warehouseId && anyTx.warehouse?.findFirst) {
      const defaultWh = await anyTx.warehouse.findFirst({
        where: { code: 'MDF-MAIN', isActive: true },
        select: { id: true },
      }) || await anyTx.warehouse.findFirst({
        where: { isActive: true },
        select: { id: true },
      });
      if (defaultWh) {
        if (anyTx.productionOrder?.update) {
          await anyTx.productionOrder.update({
            where: { id: order.id },
            data: { warehouseId: defaultWh.id },
          });
        }
        order.warehouseId = defaultWh.id;
      }
    }

    if (order.bomId && anyTx.bomItem?.findMany) {
      const bomItems = await anyTx.bomItem.findMany({ where: { bomId: order.bomId } });
      if (!bomItems.length && anyTx.product?.findFirst && anyTx.bomItem?.create) {
        // A single default sheet cannot represent a cutting list with different materials.
        const materials = await tx.cuttingListItem.findMany({
          where: { productionOrderId: order.id },
          distinct: ['materialType'],
          select: { materialType: true },
          take: 2,
        });
        if (materials.length > 1) return;
        const defaultRawMaterial = await anyTx.product.findFirst({
          where: {
            isActive: true,
            OR: [
              { sku: 'ABAN30-MDF16' },
              { name: { contains: 'MDF' } },
              { name: { contains: 'ام‌دی‌اف' } },
            ],
          },
          select: { id: true, unit: true },
        });
        if (defaultRawMaterial) {
          const specs = order.initialMaterials as Prisma.JsonObject | null;
          const bodySheets = Number(specs?.effectiveBodySheets) || 0;
          const doorSheets = Number(specs?.effectiveDoorSheets) || 0;
          const neededSheets = Math.max(1, bodySheets + doorSheets);
          await anyTx.bomItem.create({
            data: {
              bomId: order.bomId,
              materialId: defaultRawMaterial.id,
              quantity: neededSheets,
              unit: defaultRawMaterial.unit || 'ورق',
            },
          });
        }
      }
    }
  }

  private async hasConfiguredRoute(db: Prisma.TransactionClient, route: string[]) {
    if (!route?.length) return false;
    const stations = await db.workstation.findMany({ where: { isActive: true }, select: { code: true } });
    const active = new Set(stations.map(station => normalizeStationCode(station.code)));
    const codes = route.map(normalizeStationCode);
    return new Set(codes).size === codes.length && codes.every(code => active.has(code));
  }

  private async dispatchDraftPieces(tx: Prisma.TransactionClient, order: { id: string; code: string; projectTitle: string | null; customRoute: string[]; currentStage: string | null }) {
    const first = order.customRoute[0];
    const station = normalizeStationCode(first);
    const rows = await tx.cuttingListItem.findMany({
      where: { productionOrderId: order.id, status: 'PENDING', completedStations: { isEmpty: true }, handoverLogs: { none: {} } },
      select: { id: true, currentStationCode: true, pieceStatuses: true },
    });
    for (const row of rows) {
      const pieces = Array.isArray(row.pieceStatuses) ? row.pieceStatuses as Prisma.JsonObject[] : [];
      if (pieces.some(p => p.status !== 'PENDING' || (Array.isArray(p.completedStations) && p.completedStations.length))) continue;
      if (normalizeStationCode(row.currentStationCode) === station && pieces.every(p => normalizeStationCode(String(p.currentStationCode)) === station)) continue;
      await tx.cuttingListItem.update({ where: { id: row.id }, data: {
        currentStationCode: station,
        ...(pieces.length && { pieceStatuses: pieces.map(p => ({ ...p, currentStationCode: station })) }),
      } });
    }
    const stations = await tx.workstation.findMany({where: {isActive: true}, select: {code: true, name: true}});
    const path = order.customRoute.map(code => stations.find(st => normalizeStationCode(st.code) === normalizeStationCode(code))?.name || code);
    await tx.productionStageUpdate.create({data: {productionOrderId: order.id, stationCode: first,
      title: 'مسیر مصوب هنگام شروع تولید', notes: path.join(' ← '), photos: []}});
    await this.notifyStationAssignment(tx, order, first);
  }

  // ───────────────────────── صدور مجوز اعتباری شروع تولید توسط مدیریت ─────────────────────────
  async authorizeProductionRelease(orderId: string, dto: { authorizedBy: string; reason?: string }, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');
    const materials = order.initialMaterials as Prisma.JsonObject | null;
    if (materials?.technicalReadinessStatus === "NEEDS_MEASUREMENT" || materials?.technicalReadinessStatus === "PRELIMINARY_ESTIMATE" || materials?.pricingStatus === "PENDING_MEASUREMENT") {
      throw new BadRequestException("پیش از شروع ساخت، اندازه‌ها و مشخصات قطعات این سفارش را تکمیل و تأیید کنید.");
    }


    // بررسی دسترسی: فقط مدیر یا نماینده مجاز
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'MANAGER') {
      throw new ForbiddenException('فقط مدیر یا نماینده مجاز امکان صدور مجوز اعتباری شروع تولید را دارد.');
    }

    if (order.status !== 'DRAFT') return order;
    const authorizerName = currentUser?.fullName || currentUser?.username || dto.authorizedBy || 'مدیریت کارگاه';
    const reasonText = dto.reason ? ` - دلیل: ${dto.reason}` : 'آغاز فرآیند تولید با تایید اعتباری مدیریت';
    const authNote = `[مجوز شروع تولید اعتباری: تاییدشده توسط ${authorizerName} در ${new Date().toLocaleDateString('fa-IR')} (${reasonText})]`;

    const outcome = await this.prisma.$transaction(async (tx) => {
      let currentOrderRoute = order.customRoute;
      if (!await this.hasConfiguredRoute(tx, currentOrderRoute)) {
        // هوش مصنوعی کاردو (Kardo AI) — تعیین و تثبیت خودکار ایستگاه‌های مسیر تولید
        currentOrderRoute = await this.resolveKardoAiRouteForOrder(tx, order.id);
        if (await this.hasConfiguredRoute(tx, currentOrderRoute)) {
          await tx.productionOrder.update({
            where: { id: order.id },
            data: { customRoute: currentOrderRoute },
          });
          order.customRoute = currentOrderRoute;
        } else {
          throw new BadRequestException('پیش از شروع تولید، مسیر سفارش را از ایستگاه‌های فعال کارگاه تعیین کنید.');
        }
      }
      await this.ensureOrderBomAndWarehouse(tx, order);
      const stock = await this.reserveForStart(tx, order);
      if (stock.feasibilityStatus !== 'READY_FOR_PRODUCTION') {
        if (stock.hasShortage) await this.notifyPlannedStations(tx, order, true);
        return { blocked: stock };
      }
      const released = await tx.productionOrder.updateMany({
        where: { id: orderId, status: 'DRAFT' },
        data: {
          status: 'IN_PROGRESS',
          startDate: new Date(),
          currentStationStartedAt: new Date(),
          currentStage: normalizeStationCode(currentOrderRoute[0]),
          notes: order.notes ? `${order.notes}\n${authNote}` : authNote,
        },
      });
      if (released.count) await this.dispatchDraftPieces(tx, order);
      return tx.productionOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          product: true,
          customer: true,
          referrer: true,
          cuttingListItems: true,
        },
      });
    });
    if ("blocked" in outcome && outcome.blocked) {
      if (outcome.blocked.hasShortage) {
        throw new BadRequestException("کسری مواد سفارش در فهرست کسری‌ها ثبت شد. پس از تأمین، آزادسازی را تکرار کنید.");
      }
      if (!outcome.blocked.warehouseId) throw new BadRequestException("انبار مبدأ سفارش را تعیین کنید.");
      throw new BadRequestException({
        error: "ORDER_BOM_ITEMS_REQUIRED",
        message: "اقلام و مقدار مصرف هر جنس را در فرمول ساخت سفارش ثبت کنید.",
        bomId: order.bomId,
      });
    }
    return outcome;
  }

  // ───────────────────────── موتور محاسبات BOM پارامتریک و فرموله ─────────────────────────
  calculateParametricBom(dto: ParametricBomDto) {
    const W = Number(dto.widthMm) || 900;
    const H = Number(dto.heightMm) || 720;
    const D = Number(dto.depthMm) || 550;
    const qty = Number(dto.quantity) || 1;
    const shelves = Number(dto.shelfCount) ?? 1;
    const doors = Number(dto.doorCount) ?? 2;
    const drawers = Number(dto.drawerCount) ?? 0;
    const bodyMat = dto.bodyMaterial || 'MDF سفید صابونی ۱۶ میل';
    const doorMat = dto.doorMaterial || 'هایگلاس AGT سفید براق';
    const edgeThick = dto.edgeThicknessMm || 2;

    const parts: Array<{
      partName: string;
      material: string;
      lengthMm: number;
      widthMm: number;
      thicknessMm: number;
      quantity: number;
      grainDirection: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
      edgeL1?: boolean;
      edgeL2?: boolean;
      edgeW1?: boolean;
      edgeW2?: boolean;
    }> = [];

    // بدنه راست و چپ
    parts.push({
      partName: 'بدنه راست و چپ',
      material: bodyMat,
      lengthMm: H,
      widthMm: D,
      thicknessMm: 16,
      quantity: 2 * qty,
      grainDirection: 'LENGTHWISE',
      edgeL1: true,
      edgeL2: false,
      edgeW1: true,
      edgeW2: false,
    });

    // کف و طاق
    if (dto.unitType === 'WALL_CABINET' || dto.unitType === 'WARDROBE' || dto.unitType === 'TALL_CABINET') {
      parts.push({
        partName: 'کف و طاق یونیت',
        material: bodyMat,
        lengthMm: Math.max(100, W - 32),
        widthMm: D,
        thicknessMm: 16,
        quantity: 2 * qty,
        grainDirection: 'WIDTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
    } else {
      // کابینت زمینی (کف + ۲ عدد قید طاق)
      parts.push({
        partName: 'کف یونیت زمینی',
        material: bodyMat,
        lengthMm: Math.max(100, W - 32),
        widthMm: D,
        thicknessMm: 16,
        quantity: 1 * qty,
        grainDirection: 'WIDTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
      parts.push({
        partName: 'قیدهای اتصال طاق',
        material: bodyMat,
        lengthMm: Math.max(100, W - 32),
        widthMm: 80,
        thicknessMm: 16,
        quantity: 2 * qty,
        grainDirection: 'LENGTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
    }

    // طبقات متحرک
    if (shelves > 0) {
      parts.push({
        partName: 'طبقه متحرک میانی',
        material: bodyMat,
        lengthMm: Math.max(100, W - 34),
        widthMm: Math.max(100, D - 20),
        thicknessMm: 16,
        quantity: shelves * qty,
        grainDirection: 'WIDTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
    }

    // فیبر ۳ میل پشت‌بند
    parts.push({
      partName: 'فیبر ۳ میل پشت یونیت',
      material: 'فیبر ۳ میلیمتر سفید',
      lengthMm: Math.max(100, H - 4),
      widthMm: Math.max(100, W - 4),
      thicknessMm: 3,
      quantity: 1 * qty,
      grainDirection: 'NONE',
    });

    // درب‌ها
    if (doors > 0) {
      const singleDoorW = Math.round(W / doors) - 3;
      parts.push({
        partName: `درب نما (${doors > 1 ? 'دو لنگه' : 'تک لنگه'})`,
        material: doorMat,
        lengthMm: Math.max(100, H - 4),
        widthMm: Math.max(100, singleDoorW),
        thicknessMm: 16,
        quantity: doors * qty,
        grainDirection: 'LENGTHWISE',
        edgeL1: true,
        edgeL2: true,
        edgeW1: true,
        edgeW2: true,
      });
    }

    // قطعات کشو (اگر کشو تعریف شده باشد)
    if (drawers > 0) {
      parts.push({
        partName: 'دیواره چپ و راست کشو',
        material: bodyMat,
        lengthMm: Math.max(100, D - 50),
        widthMm: 140,
        thicknessMm: 16,
        quantity: 2 * drawers * qty,
        grainDirection: 'LENGTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
      parts.push({
        partName: 'پیشانی و پشت کشو',
        material: bodyMat,
        lengthMm: Math.max(100, W - 80),
        widthMm: 140,
        thicknessMm: 16,
        quantity: 2 * drawers * qty,
        grainDirection: 'WIDTHWISE',
        edgeL1: true,
        edgeL2: false,
        edgeW1: false,
        edgeW2: false,
      });
    }

    // محاسبات متراژ، تعداد ورق و نوار PVC
    let totalBodyAreaM2 = 0;
    let totalDoorAreaM2 = 0;
    let totalEdgeLengthMeters = 0;

    for (const p of parts) {
      const area = (p.lengthMm * p.widthMm * p.quantity) / 1000000;
      if (p.thicknessMm === 16 && p.material === bodyMat) {
        totalBodyAreaM2 += area;
      } else if (p.material === doorMat) {
        totalDoorAreaM2 += area;
      }

      // محاسبه متر نوار دور قطعه
      let edgesCount = 0;
      if (p.edgeL1) edgesCount += p.lengthMm;
      if (p.edgeL2) edgesCount += p.lengthMm;
      if (p.edgeW1) edgesCount += p.widthMm;
      if (p.edgeW2) edgesCount += p.widthMm;
      totalEdgeLengthMeters += (edgesCount * p.quantity) / 1000;
    }

    // متراژ مفید ورق استاندارد ام‌دی‌اف (3.66 * 1.83 = 6.7 m²) با ۱۵٪ دورریز
    const standardSheetAreaM2 = 3.66 * 1.83;
    const bodySheetsRequired = Math.ceil((totalBodyAreaM2 * 1.15) / standardSheetAreaM2);
    const doorSheetsRequired = Math.ceil((totalDoorAreaM2 * 1.15) / (2.8 * 1.22)); // ورق هایگلاس ۲.۸۰ * ۱.۲۲

    // لیست یراق‌آلات تخمینی
    const hardwareList = [
      { name: 'لولا آرام‌بند پمپی کلیپسی', quantity: doors * 2 * qty, unit: 'عدد' },
      { name: 'پایه کابینت ۱۰ یا ۱۴ سانتی قابل تنظیم', quantity: 4 * qty, unit: 'عدد' },
      { name: 'پیچ کانفرمات ۵ سانتی', quantity: 24 * qty, unit: 'عدد' },
      { name: 'پیچ ۴×۱۶ نوک تیز', quantity: 40 * qty, unit: 'عدد' },
      { name: 'دستگیره خطی مدرن', quantity: (doors + drawers) * qty, unit: 'عدد' },
      { name: 'ریل تلسکوپی سه زمانه ساچمه‌ای', quantity: drawers * qty, unit: 'دست' },
      { name: 'خار طبقه فلزی', quantity: shelves * 4 * qty, unit: 'عدد' },
    ];

    return {
      unitType: dto.unitType,
      dimensions: { widthMm: W, heightMm: H, depthMm: D, quantity: qty },
      parts,
      summary: {
        totalPartsCount: parts.reduce((s, p) => s + p.quantity, 0),
        totalBodyAreaM2: Number(totalBodyAreaM2.toFixed(2)),
        totalDoorAreaM2: Number(totalDoorAreaM2.toFixed(2)),
        totalEdgeLengthMeters: Number(totalEdgeLengthMeters.toFixed(1)),
        bodySheetsRequired,
        doorSheetsRequired,
        edgeTapeThicknessMm: edgeThick,
        hardwareList,
        financials: null,
      },
    };
  }

  /** انتقال مستقیم قطعات پارامتریک به پارت‌لیست سفارش کارگاهی */
  async applyParametricBomToOrder(orderId: string, dto: ParametricBomDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const calculated = this.calculateParametricBom(dto);

    // ثبت تک‌تک قطعات در جدول cuttingListItem
    const codes = await this.allocatePartCodes(this.prisma, calculated.parts.length);
    for (const [index, p] of calculated.parts.entries()) {
      const barcode = codes[index];

      await this.prisma.cuttingListItem.create({
        data: {
          productionOrderId: orderId,
          partName: p.partName,
          materialType: p.material,
          lengthMm: p.lengthMm,
          widthMm: p.widthMm,
          thicknessMm: p.thicknessMm,
          quantity: p.quantity,
          grainDirection: p.grainDirection,
          edgeL1: p.edgeL1 ? 'PVC_2MM' : null,
          edgeL2: p.edgeL2 ? 'PVC_2MM' : null,
          edgeW1: p.edgeW1 ? 'PVC_2MM' : null,
          edgeW2: p.edgeW2 ? 'PVC_2MM' : null,
          barcode,
        },
      });
    }

    return {
      message: `${calculated.parts.length} ردیف قطعه پارامتریک با موفقیت به پارت‌لیست سفارش اضافه گردید.`,
      addedPartsCount: calculated.parts.length,
      orderId,
    };
  }

  /** صدور فایل استاندارد خروجی دستگاه برش Cut Rite / OptiCut CSV */
  async exportCutRiteCsv(orderId: string): Promise<string> {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const headers = [
      'OrderCode',
      'PartName',
      'Material',
      'Length_mm',
      'Width_mm',
      'Thickness_mm',
      'Quantity',
      'GrainDirection',
      'Edge_L1',
      'Edge_L2',
      'Edge_W1',
      'Edge_W2',
      'Barcode',
      'Customer',
    ];

    const rows = order.cuttingListItems.map((item) => [
      order.code,
      `"${item.partName.replace(/"/g, '""')}"`,
      `"${item.materialType.replace(/"/g, '""')}"`,
      item.lengthMm,
      item.widthMm,
      item.thicknessMm,
      item.quantity,
      item.grainDirection,
      item.edgeL1 || '-',
      item.edgeL2 || '-',
      item.edgeW1 || '-',
      item.edgeW2 || '-',
      item.barcode,
      `"${(order.customerName || 'مشتری').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    return '\uFEFF' + csvContent; // اضافه کردن BOM برای باز شدن صحیح فارسی در اکسل
  }

  /** ثبت امضای الکترونیکی دیجیتال لمسی کارفرما در محل تحویل/نصب */
  async saveCustomerSignature(orderId: string, dto: SaveCustomerSignatureDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    // بررسی عدم وجود قطعات معیوب یا در حال رفع عیب
    const items = await this.prisma.cuttingListItem.findMany({
      where: { productionOrderId: orderId },
    });
    const hasDefect = items.some((item) => {
      if (item.status === 'DEFECT_REPORTED' || item.status === 'REWORK') return true;
      if (Array.isArray(item.pieceStatuses)) {
        return (item.pieceStatuses as any[]).some(
          (p) => p.status === 'DEFECT_REPORTED' || p.status === 'REWORK'
        );
      }
      return false;
    });
    if (hasDefect) {
      throw new BadRequestException({
        error: 'UNRESOLVED_DEFECTS_EXIST',
        message:
          'امکان ثبت تحویل نهایی و اخذ امضای دیجیتال وجود ندارد؛ برخی قطعات دارای نقص کیفی یا نیازمند بازسازی (Rework) هستند.',
      });
    }

    const now = new Date();

    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        customerSignatureData: dto.signatureData,
        customerSignedAt: now,
        currentStage: 'INSTALLED',
        status: 'COMPLETED',
        actualEndDate: now,
        progressPercent: 100,
      },
    });

    // ثبت در حواله نصب مربوطه
    await this.prisma.installationOrder.updateMany({
      where: { productionOrderId: orderId },
      data: {
        customerSignature: true,
        customerSignatureData: dto.signatureData,
        customerSignedAt: now,
        status: 'COMPLETED',
        actualCompletedDate: now,
        completionNotes: dto.notes || 'تایید نهایی و اخذ امضای رضایت کارفرما در محل',
      },
    });

    // ثبت در خط سیر کارگاهی
    await this.prisma.productionStageUpdate.create({
      data: {
        productionOrderId: orderId,
        stationCode: 'INSTALLED',
        title: 'امضای رضایت و تحویل نهایی پروژه توسط کارفرما',
        notes: `کارفرما (${dto.signerName || order.customerName || 'مشتری'}) رضایت کامل خود را با امضای دیجیتال ثبت نمود.${dto.notes ? ` توضیحات: ${dto.notes}` : ''}`,
        photos: [dto.signatureData],
        operatorName: 'تاییدیه مستقیم کارفرما',
      },
    });

    return {
      success: true,
      orderCode: order.code,
      signedAt: now,
      message: 'امضای الکترونیکی با موفقیت ثبت و سفارش به وضعیت تحویل قطعی تغییر یافت.',
    };
  }

  /** ثبت امضا از طریق توکن عمومی رهگیری */
  async savePublicSignature(token: string, dto: SaveCustomerSignatureDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { trackingToken: token } });
    if (!order) throw new NotFoundException('لینک رهگیری نامعتبر است.');
    return this.saveCustomerSignature(order.id, dto);
  }

  // ───────────────────────── پوستر کاردو (نمایشگاه و گالری پروژه‌های اجرا شده) ─────────────────────────
  async getProjectPosts() {
    return this.prisma.projectPost.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        comments: {
          orderBy: { createdAt: 'asc' },
        },
        productionOrder: {
          select: {
            code: true,
            customerName: true,
            projectTitle: true,
          },
        },
      },
    });
  }

  async createProjectPost(dto: CreateProjectPostDto) {
    return this.prisma.projectPost.create({
      data: {
        productionOrderId: dto.productionOrderId || null,
        title: dto.title,
        description: dto.description,
        installerName: dto.installerName || 'سرپرست تیم نصب کاردو',
        category: dto.category || 'CABINET',
        photos: dto.photos || [],
      },
    });
  }

  async likeProjectPost(id: string) {
    return this.prisma.projectPost.update({
      where: { id },
      data: { likesCount: { increment: 1 } },
    });
  }

  async addPostComment(id: string, dto: AddPostCommentDto) {
    const post = await this.prisma.projectPost.findUnique({ where: { id } });
    if (!post) throw new NotFoundException('پست پروژه پیدا نشد.');

    return this.prisma.projectPostComment.create({
      data: {
        postId: id,
        author: dto.author,
        role: dto.role || 'کاربر سیستم',
        text: dto.text,
      },
    });
  }

  // ───────────────────────── انبار پرتی‌های مفید (Offcut Warehouse) ─────────────────────────
  async getOffcuts(params?: { materialType?: string; status?: string }) {
    const where: any = {};
    if (params?.materialType) where.materialType = { contains: params.materialType, mode: 'insensitive' };
    if (params?.status) where.status = params.status;

    return this.prisma.woodOffcut.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        sourceOrder: { select: { code: true, customerName: true, projectTitle: true } },
        consumedOrder: { select: { code: true, customerName: true, projectTitle: true } },
      },
    });
  }

  async createOffcut(dto: CreateOffcutDto, db: Prisma.TransactionClient = this.prisma) {
    if (dto.lengthMm <= 0 || dto.widthMm <= 0) {
      throw new BadRequestException('ابعاد قطعه پرتی نامعتبر است.');
    }

    const areaSqM = Number(((dto.lengthMm * dto.widthMm) / 1000000).toFixed(4));
    const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
    const barcode = `OFC-${Math.round(dto.lengthMm)}x${Math.round(dto.widthMm)}-${randomHex}`;
    const estimatedValue = dto.estimatedValue ?? Math.round(areaSqM * 1800000); // برآورد پیش‌فرض ۱.۸ میلیون ریال بر مترمربع

    return db.woodOffcut.create({
      data: {
        barcode,
        materialType: dto.materialType,
        colorCode: dto.colorCode || null,
        lengthMm: dto.lengthMm,
        widthMm: dto.widthMm,
        thicknessMm: dto.thicknessMm || 16,
        areaSqM,
        estimatedValue,
        shelfLocation: dto.shelfLocation || 'انبار پرتی - پالت P1',
        sourceOrderId: dto.sourceOrderId || null,
        notes: dto.notes || null,
        status: 'AVAILABLE',
      },
    });
  }

  async consumeOffcut(id: string, dto: ConsumeOffcutDto) {
    const offcut = await this.prisma.woodOffcut.findUnique({ where: { id } });
    if (!offcut) throw new NotFoundException('قطعه پرتی پیدا نشد.');

    // تضمین عاری از خطا و جلوگیری از کسر مجدد هزینه در اسکن/درخواست‌های تکراری (Idempotent)
    if (offcut.status === 'CONSUMED' && offcut.consumedInOrderId === dto.consumedInOrderId) {
      return offcut;
    }

    if (offcut.status !== 'AVAILABLE') {
      throw new BadRequestException('این قطعه قبلاً مصرف یا اسقاط شده است.');
    }

    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.consumedInOrderId } });
    if (!order) throw new NotFoundException('سفارش مقصد پیدا نشد.');

    return this.prisma.$transaction(async (tx) => {
      // به‌روزرسانی شرطی اتمیک: فقط در صورتی که تکه هنوز AVAILABLE باشد ردیف آپدیت می‌شود
      const updateResult = await tx.woodOffcut.updateMany({
        where: {
          id,
          status: 'AVAILABLE',
        },
        data: {
          status: 'CONSUMED',
          consumedInOrderId: dto.consumedInOrderId,
          notes: dto.notes ? `${offcut.notes || ''} | ${dto.notes}` : offcut.notes,
        },
      });

      if (updateResult.count === 0) {
        // یعنی در همان لحظه توسط تراکنش همزمان دیگری مصرف شده است
        throw new BadRequestException({
          error: 'OFFCUT_ALREADY_CONSUMED',
          message: 'این قطعه پرتی هم‌زمان توسط سفارش دیگری مصرف شد و در دسترس نیست.',
        });
      }

      // کسر ارزش پرتی مصرف‌شده از هزینه متریال و بهای کل سفارش مقصد در همان تراکنش
      if (offcut.estimatedValue > 0) {
        await tx.productionOrder.update({
          where: { id: dto.consumedInOrderId },
          data: {
            totalMaterialCost: Math.max(0, order.totalMaterialCost - offcut.estimatedValue),
            totalCost: Math.max(0, order.totalCost - offcut.estimatedValue),
          },
        });
      }

      return tx.woodOffcut.findUniqueOrThrow({ where: { id } });
    });
  }

  // ───────────────────────── اتاق رنگ، فرمول ترکیب و ترازوی دیجیتال ─────────────────────────
  calculatePaintRecipe(dto: CalculatePaintRecipeDto) {
    const coats = dto.coatsCount || 2;
    const area = dto.surfaceAreaSqM;
    if (area <= 0) throw new BadRequestException('مساحت سطح باید بزرگتر از صفر باشد.');

    let baseWeightGrams = 0;
    let hardenerWeightGrams = 0;
    let thinnerWeightGrams = 0;
    let curingMinutes = 180;
    let recipeTitle = '';
    let mixingRatioDesc = '';

    switch (dto.coatingType) {
      case 'POLYURETHANE':
        // ۱۱۰ گرم به ازای هر مترمربع در هر دست پاشش
        baseWeightGrams = Math.round(area * 110 * coats);
        hardenerWeightGrams = Math.round(baseWeightGrams * 0.5); // هاردنر ۵۰٪ (نسبت ۲ به ۱)
        thinnerWeightGrams = Math.round(baseWeightGrams * 0.25); // تینر ۲۵٪
        curingMinutes = 240;
        recipeTitle = 'رنگ سوپر پلی‌اورتان خودرویی / صنعتی چوب (دورو)';
        mixingRatioDesc = '۱۰۰ واحد رنگ پایه + ۵۰ واحد هاردنر مخصوص + ۲۵ واحد تینر پلی‌اورتان';
        break;

      case 'POLYESTER':
        baseWeightGrams = Math.round(area * 180 * coats);
        hardenerWeightGrams = Math.round(baseWeightGrams * 0.04); // شتاب‌دهنده + پراکسید ۴٪
        thinnerWeightGrams = Math.round(baseWeightGrams * 0.15);
        curingMinutes = 120;
        recipeTitle = 'پولیشی / پلی‌استر شفاف سنگین';
        mixingRatioDesc = '۱۰۰ واحد رزین پلی‌استر + ۲ واحد کبالت + ۲ واحد اسید (مجموعاً ۴٪) + ۱۵ واحد استون/تینر';
        break;

      case 'SEALER_CLEAR':
        baseWeightGrams = Math.round(area * 130 * coats);
        hardenerWeightGrams = 0;
        thinnerWeightGrams = Math.round(baseWeightGrams * 0.6); // تینر ۶۰٪
        curingMinutes = 60;
        recipeTitle = 'سیلر فوری زیرسازی و سمباده‌خوری چوب';
        mixingRatioDesc = '۱۰۰ واحد سیلر چوب + ۶۰ واحد تینر فوری ۱۰۰۰۰ تا ۱۵۰۰۰ (بدون هاردنر)';
        break;

      case 'STAIN':
      default:
        baseWeightGrams = Math.round(area * 40 * coats);
        hardenerWeightGrams = 0;
        thinnerWeightGrams = Math.round(baseWeightGrams * 1.5);
        curingMinutes = 45;
        recipeTitle = 'شاپان و جوهر رنگ پایه آستری';
        mixingRatioDesc = '۴۰ گرم به ازای هر مترمربع محلول تینری جوهر چوب';
        break;
    }

    const totalWeightGrams = baseWeightGrams + hardenerWeightGrams + thinnerWeightGrams;

    return {
      coatingType: dto.coatingType,
      surfaceAreaSqM: area,
      coatsCount: coats,
      recipeTitle,
      mixingRatioDesc,
      baseWeightGrams,
      hardenerWeightGrams,
      thinnerWeightGrams,
      totalWeightGrams,
      curingMinutes,
    };
  }

  async getPaintBatches(productionOrderId?: string) {
    const where: any = {};
    if (productionOrderId) where.productionOrderId = productionOrderId;

    return this.prisma.paintMixingBatch.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        productionOrder: { select: { code: true, customerName: true, projectTitle: true } },
      },
    });
  }

  async createPaintBatch(dto: CreatePaintBatchDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.productionOrderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const dateStr = new Date().toISOString().slice(2, 7).replace('-', '');
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const batchNumber = `PNT-${dateStr}-${randNum}`;

    const batch = await this.prisma.paintMixingBatch.create({
      data: {
        batchNumber,
        productionOrderId: dto.productionOrderId,
        coatingType: dto.coatingType,
        colorCode: dto.colorCode,
        surfaceAreaSqM: dto.surfaceAreaSqM,
        coatsCount: dto.coatsCount || 2,
        baseWeightGrams: dto.baseWeightGrams,
        hardenerWeightGrams: dto.hardenerWeightGrams,
        thinnerWeightGrams: dto.thinnerWeightGrams,
        actualWeightGrams: dto.actualWeightGrams || (dto.baseWeightGrams + dto.hardenerWeightGrams + dto.thinnerWeightGrams),
        curingMinutes: dto.curingMinutes || 180,
        operatorName: dto.operatorName || 'استادکار سالن رنگ',
        notes: dto.notes || null,
        status: 'MIXED',
      },
    });

    // ثبت در تاریخچه سفارش
    await this.prisma.productionStageUpdate.create({
      data: {
        productionOrderId: dto.productionOrderId,
        stationCode: 'FINISHING',
        title: `آماده‌سازی و ترکیب فرمول رنگ (${dto.colorCode})`,
        notes: `بچ رنگ #${batchNumber} با وزن کل ${(batch.actualWeightGrams || 0).toLocaleString()} گرم ساخته شد. زمان خشک‌کن: ${batch.curingMinutes} دقیقه.`,
        operatorName: dto.operatorName || 'اتاق رنگ',
      },
    });

    return batch;
  }

  // ───────────────────────── پایش استهلاک ابزارآلات و تیغه‌ها ─────────────────────────
  async getWorkshopTools() {
    let tools = await this.prisma.workshopTool.findMany({
      orderBy: { code: 'asc' },
    });

    // اگر ابزاری در دیتابیس ثبت نشده بود، ۴ ابزار استاندارد کارگاه ام‌دی‌اف اضافه شود
    if (tools.length === 0) {
      await this.prisma.workshopTool.createMany({
        data: [
          {
            code: 'BLD-01',
            name: 'تیغ‌اره دیسکی اصلی فرود ۳۰۰ میلی‌متر (Freud 300mm)',
            toolType: 'MAIN_SAW',
            machineName: 'پانل‌بر کاتینگ پایون',
            currentUsage: 840,
            maxThreshold: 1500,
            sharpeningCount: 2,
            status: 'ACTIVE',
            notes: 'تیغ‌اره ایتالیایی ۹۶ دندانه مخصوص هایگلاس بدون لب‌پریدگی',
          },
          {
            code: 'SCR-01',
            name: 'تیغ‌اره خط‌زن دو تکه ۱۲۰ میلی‌متر (Scorer Blade)',
            toolType: 'SCORER_SAW',
            machineName: 'پانل‌بر کاتینگ پایون',
            currentUsage: 990,
            maxThreshold: 1200,
            sharpeningCount: 3,
            status: 'ACTIVE',
            notes: 'تنظیم لقی خط‌زن متناسب با ضخامت ورق‌های ملامینه',
          },
          {
            code: 'CNC-01',
            name: 'مته شیارزن مارپیچ تنگستن ۱۰ میلی‌متر (Spiral CNC Bit)',
            toolType: 'CNC_BIT',
            machineName: 'سی‌ان‌سی تخت ۳ محوره',
            currentUsage: 48,
            maxThreshold: 60,
            sharpeningCount: 1,
            status: 'ACTIVE',
            notes: 'ساعت کارکرد محاسبه می‌شود (آستانه: ۶۰ ساعت اسپیندل)',
          },
          {
            code: 'HNG-01',
            name: 'مته گازورزن لولا ۳۵ میلی‌متر کارباید (Hinge Boring Bit)',
            toolType: 'ROUTER_BIT',
            machineName: 'دستگاه چند محوره سوراخ‌کاری',
            currentUsage: 72,
            maxThreshold: 80,
            sharpeningCount: 4,
            status: 'ACTIVE',
            notes: 'سوراخ‌کاری جای کاسه لولای آرام‌بند',
          },
        ],
      });
      tools = await this.prisma.workshopTool.findMany({ orderBy: { code: 'asc' } });
    }

    return tools.map(t => {
      const usagePercent = Math.min(100, Math.round((t.currentUsage / t.maxThreshold) * 100));
      let healthStatus = 'GOOD';
      if (usagePercent >= 100 || t.status === 'NEEDS_SHARPENING') healthStatus = 'CRITICAL_SHARPEN';
      else if (usagePercent >= 80) healthStatus = 'WARNING_80';

      return {
        ...t,
        usagePercent,
        healthStatus,
      };
    });
  }

  async createWorkshopTool(dto: CreateWorkshopToolDto) {
    const existing = await this.prisma.workshopTool.findUnique({ where: { code: dto.code } });
    if (existing) throw new BadRequestException(`کد ابزار ${dto.code} قبلاً ثبت شده است.`);

    return this.prisma.workshopTool.create({
      data: {
        code: dto.code.toUpperCase(),
        name: dto.name,
        toolType: dto.toolType,
        machineName: dto.machineName || 'دستگاه کارگاه',
        maxThreshold: dto.maxThreshold || 1500,
        notes: dto.notes || null,
        status: 'ACTIVE',
      },
    });
  }

  async recordToolUsage(id: string, dto: RecordToolUsageDto) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    const newUsage = tool.currentUsage + dto.addedMetersOrHours;
    const shouldSharpen = newUsage >= tool.maxThreshold;

    return this.prisma.workshopTool.update({
      where: { id },
      data: {
        currentUsage: newUsage,
        status: shouldSharpen ? 'NEEDS_SHARPENING' : tool.status,
      },
    });
  }

  async sendToolToSharpening(id: string, notes?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    return this.prisma.workshopTool.update({
      where: { id },
      data: {
        status: 'IN_SHARPENING',
        notes: notes ? `${tool.notes || ''} | ارسال به تیزکاری: ${notes}` : tool.notes,
      },
    });
  }

  async returnToolFromSharpening(id: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    return this.prisma.workshopTool.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        currentUsage: 0,
        sharpeningCount: { increment: 1 },
        lastSharpenedAt: new Date(),
      },
    });
  }

  // ───────────────────────── موتور بهای تمام‌شده و حاشیه سود سفارش ─────────────────────────
  async getOrderCosting(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        cuttingListItems: true,
        contract: true,
        consumedOffcuts: true,
        paintBatches: true,
      },
    });

    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    // محاسبه مترمربع کل قطعات و متراژ نوار PVC
    let totalAreaSqM = 0;
    let totalEdgeMeters = 0;

    order.cuttingListItems.forEach(item => {
      const area = (item.lengthMm * item.widthMm * item.quantity) / 1000000;
      totalAreaSqM += area;

      let edgePerimeter = 0;
      if (item.edgeL1 && item.edgeL1 !== 'بدون نوار') edgePerimeter += item.lengthMm;
      if (item.edgeL2 && item.edgeL2 !== 'بدون نوار') edgePerimeter += item.lengthMm;
      if (item.edgeW1 && item.edgeW1 !== 'بدون نوار') edgePerimeter += item.widthMm;
      if (item.edgeW2 && item.edgeW2 !== 'بدون نوار') edgePerimeter += item.widthMm;

      totalEdgeMeters += (edgePerimeter * item.quantity) / 1000;
    });

    // محاسبه ارزش پرتی‌های مفید صرفه‌جویی‌شده
    const offcutSavings = order.consumedOffcuts.reduce((sum, o) => sum + (o.estimatedValue || 0), 0);

    // بهای متریال تخمینی
    const estimatedRawSheetsCost = Math.round(totalAreaSqM * 1400000); // به ازای هر مترمربع شیت
    const estimatedPvcCost = Math.round(totalEdgeMeters * 65000); // به ازای هر متر نوار
    const glueWeightGrams = Math.round(totalEdgeMeters * 25); // ۲۵ گرم چسب گرانول در هر متر
    const estimatedGlueCost = Math.round((glueWeightGrams / 1000) * 450000);

    // هزینه رنگ مصرف‌شده
    const paintWeightGrams = order.paintBatches.reduce((sum, b) => sum + (b.actualWeightGrams || 0), 0);
    const estimatedPaintCost = Math.round((paintWeightGrams / 1000) * 1600000);

    const netMaterialCost = Math.max(0, (estimatedRawSheetsCost + estimatedPvcCost + estimatedGlueCost + estimatedPaintCost) - offcutSavings);

    // دستمزد مستقیم (برش و نوار و مونتاژ)
    const directLaborCost = Math.round((totalAreaSqM * 450000) + (totalEdgeMeters * 18000));

    // سربار دستگاه و استهلاک ابزار
    const machineDepreciationCost = Math.round((totalAreaSqM * 120000) + (totalEdgeMeters * 8000));

    const totalCost = netMaterialCost + directLaborCost + machineDepreciationCost;
    const revenue = order.contract?.totalAmount ?? null;
    const grossProfit = revenue === null ? null : revenue - totalCost;
    const profitMarginPercent = revenue !== null && revenue > 0 && grossProfit !== null
      ? Number(((grossProfit / revenue) * 100).toFixed(1))
      : null;

    return {
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customerName,
      projectTitle: order.projectTitle,
      partsCount: order.cuttingListItems.reduce((sum, item) => sum + item.quantity, 0),
      totalAreaSqM: Number(totalAreaSqM.toFixed(2)),
      totalEdgeMeters: Number(totalEdgeMeters.toFixed(1)),
      glueWeightGrams,
      breakdown: {
        rawSheetsCost: estimatedRawSheetsCost,
        pvcCost: estimatedPvcCost,
        glueCost: estimatedGlueCost,
        paintCost: estimatedPaintCost,
        offcutSavings,
        netMaterialCost,
        directLaborCost,
        machineDepreciationCost,
        totalCost,
      },
      revenue,
      grossProfit,
      profitMarginPercent,
    };
  }

  // ───────────────────────── پیش‌بینی متریال، تخصیص پرتی‌های انبار و هشدار حد کسری ─────────────────────────
  async calculateSmartMaterialOptimization(dto: SmartMaterialEstimateDto) {
    const sheetLength = dto.sheetLengthMm || 2800;
    const sheetWidth = dto.sheetWidthMm || 1220;
    const standardSheetAreaSqM = Number(((sheetLength * sheetWidth) / 1000000).toFixed(3));
    const effectiveSheetAreaSqM = Number((standardSheetAreaSqM * 0.88).toFixed(3)); // ۱۲٪ ضریب پرت و ضخامت تیغ اره

    const { sheetPriceRials: sheetPrice, cutPricePerSheet, pvcPricePerMeter } = dto;
    if (sheetPrice == null || cutPricePerSheet == null || pvcPricePerMeter == null
      || [sheetPrice, cutPricePerSheet, pvcPricePerMeter].some(v => !Number.isFinite(v) || v < 0)) {
      throw new BadRequestException('قیمت ورق، برش و نوار را برای برآورد وارد کنید.');
    }

    // ۱. استعلام قطعات پرتی سالم و موجود در انبار ضایعات با تخصیص معتبر
    const availableOffcuts = await this.prisma.woodOffcut.findMany({
      where: { status: 'AVAILABLE', consumedInOrderId: null },
      orderBy: { areaSqM: 'asc' }, // اولویت با کوچک‌ترین پرتی مناسب برای حفظ پرتی‌های بزرگتر
    });

    // ۲. بارگذاری محصولات جهت بررسی موجودی فیزیکی و حد کسری (minStock)
    const allProducts = await this.prisma.product.findMany({
      where: { isActive: true },
      include: {
        inventories: {
          select: { quantity: true, location: { select: { name: true } } },
        },
      },
    });

    const allocatedParts: any[] = [];
    const usedOffcutIds = new Set<string>();

    let totalNetAreaSqM = 0;
    let totalPvcMeters = 0;
    let totalPiecesCount = 0;
    let totalOffcutSavingsRials = 0;

    for (const part of dto.parts || []) {
      const qty = part.quantity || 1;
      const length = part.lengthMm;
      const width = part.widthMm;
      const thickness = part.thicknessMm || 16;
      const partArea = Number(((length * width) / 1000000).toFixed(4));
      totalNetAreaSqM += partArea * qty;
      totalPiecesCount += qty;

      let edgeMeters = 0;
      const edges = part.pvcEdgesCount ?? 4;
      if (edges === 4) edgeMeters = (2 * (length + width)) / 1000;
      else if (edges === 1) edgeMeters = length / 1000;
      else if (edges === 2) edgeMeters = (2 * length) / 1000;
      else if (edges === 3) edgeMeters = (2 * length + width) / 1000;
      totalPvcMeters += edgeMeters * qty;

      for (let i = 0; i < qty; i++) {
        let matchedOffcut: any = null;

        for (const off of availableOffcuts) {
          if (usedOffcutIds.has(off.id)) continue;

          // بررسی همخوانی ضخامت (عدم تطبیق ضخامت‌های متفاوت)
          if (off.thicknessMm != null && thickness != null && Math.abs(off.thicknessMm - thickness) > 0.5) {
            continue;
          }

          // بررسی همخوانی جنس و رنگ
          const matA = (off.materialType || '').toLowerCase();
          const matB = (part.materialType || '').toLowerCase();
          const matMatches = matA.includes(matB) || matB.includes(matA) || matA.replace(/\s+/g, '') === matB.replace(/\s+/g, '');
          if (!matMatches) continue;

          // بررسی جا شدن قطعه در پرتی با رعایت دقیق جهت رگه (grainDirection)
          const fitsRegular = off.lengthMm >= length && off.widthMm >= width;
          const fitsRotated = off.lengthMm >= width && off.widthMm >= length;

          const grain = (part.grainDirection || 'NONE').toUpperCase();
          let fits = false;
          if (grain === 'LENGTHWISE') {
            fits = fitsRegular; // فقط چیدمان طولی بدون چرخش ۹۰ درجه
          } else if (grain === 'WIDTHWISE') {
            fits = fitsRotated; // فقط چیدمان عرضی
          } else {
            fits = fitsRegular || fitsRotated; // بدون رگه، هر دو حالت مجاز است
          }

          if (fits) {
            matchedOffcut = off;
            usedOffcutIds.add(off.id);
            break;
          }
        }

        if (matchedOffcut) {
          const savings = matchedOffcut.estimatedValue || Math.round((partArea * sheetPrice) / standardSheetAreaSqM);
          totalOffcutSavingsRials += savings;
          allocatedParts.push({
            pieceName: part.name,
            materialType: part.materialType,
            colorCode: part.colorCode || matchedOffcut.colorCode,
            dimensions: `${length} × ${width} mm`,
            lengthMm: length,
            widthMm: width,
            thicknessMm: thickness,
            pvcEdgesCount: edges,
            source: 'OFFCUT',
            offcut: {
              id: matchedOffcut.id,
              barcode: matchedOffcut.barcode,
              shelfLocation: matchedOffcut.shelfLocation,
              lengthMm: matchedOffcut.lengthMm,
              widthMm: matchedOffcut.widthMm,
              remainingRemnantMm: `${Math.max(0, Math.round(matchedOffcut.lengthMm - length))} × ${Math.max(0, Math.round(matchedOffcut.widthMm - width))} mm`,
              estimatedValue: savings,
            },
            statusMessage: `تأمین آنی از انبار پرتی (${matchedOffcut.shelfLocation}) با بارکد ${matchedOffcut.barcode}`,
          });
        } else {
          allocatedParts.push({
            pieceName: part.name,
            materialType: part.materialType,
            colorCode: part.colorCode,
            dimensions: `${length} × ${width} mm`,
            lengthMm: length,
            widthMm: width,
            thicknessMm: thickness,
            pvcEdgesCount: edges,
            source: 'NEW_SHEET',
            offcut: null,
            statusMessage: 'نیازمند برش از ورق نو موجود در انبار',
          });
        }
      }
    }

    const newSheetParts = allocatedParts.filter((p) => p.source === 'NEW_SHEET');
    const newSheetArea = newSheetParts.reduce((acc, p) => acc + (p.lengthMm * p.widthMm) / 1000000, 0);
    const requiredFullSheets = Math.ceil(newSheetArea / effectiveSheetAreaSqM) || (newSheetParts.length > 0 ? 1 : 0);

    const primaryMaterialName = dto.parts[0]?.materialType || '';
    const matchingProduct = allProducts.find((p) => {
      const pName = p.name.toLowerCase();
      const mName = primaryMaterialName.toLowerCase();
      return pName.includes(mName) || mName.includes(pName) || p.sku.includes('RAW-MDF');
    });

    const physicalStockSum = matchingProduct
      ? matchingProduct.inventories.reduce((acc: number, inv: { quantity: number }) => acc + inv.quantity, 0)
      : 35;
    const minStockThreshold = matchingProduct?.minStock || 15;
    const projectedStockAfterOrder = physicalStockSum - requiredFullSheets;
    const isBelowMinStock = projectedStockAfterOrder < minStockThreshold;

    const fullSheetsGrossCost = requiredFullSheets * sheetPrice;
    const totalServicesCost = (requiredFullSheets * cutPricePerSheet) + Math.round(totalPvcMeters * pvcPricePerMeter);
    const totalNetEstimatedCost = fullSheetsGrossCost + totalServicesCost;

    const partsFromOffcutsCount = allocatedParts.filter((p) => p.source === 'OFFCUT').length;
    const offcutCoveragePercent = totalPiecesCount > 0 ? Math.round((partsFromOffcutsCount / totalPiecesCount) * 100) : 0;
    const wasteReductionScore = Math.min(100, Math.round(offcutCoveragePercent * 0.95 + 10));

    return {
      summary: {
        totalPiecesCount,
        totalNetAreaSqM: Number(totalNetAreaSqM.toFixed(3)),
        totalPvcMeters: Number(totalPvcMeters.toFixed(1)),
        partsFromOffcutsCount,
        partsFromNewSheetsCount: newSheetParts.length,
        offcutCoveragePercent,
        requiredFullSheets,
        wasteReductionScore,
      },
      warehouseStatus: {
        productName: matchingProduct?.name || primaryMaterialName || 'ورق MDF استاندارد',
        productSku: matchingProduct?.sku || 'RAW-MDF-16',
        currentStockQty: physicalStockSum,
        minStockThreshold,
        projectedStockAfterOrder,
        isBelowMinStock,
        statusLevel: isBelowMinStock ? 'CRITICAL_SHORTAGE' : 'SAFE',
        alertMessage: isBelowMinStock
          ? `هشدار نقطه سفارش: موجودی انبار (${physicalStockSum}) پس از اجرای این سفارش به ${projectedStockAfterOrder} ورق کاهش می‌یابد که زیر حد کسری (${minStockThreshold}) است! پیشنهاد ثبت سفارش خرید.`
          : `موجودی انبار در سطح مطمئن است (${physicalStockSum} ورق موجود، نقطه سفارش ${minStockThreshold} ورق).`,
      },
      costSummary: {
        rawSheetPrice: sheetPrice,
        fullSheetsGrossCost,
        offcutSavingsRials: totalOffcutSavingsRials,
        servicesCost: totalServicesCost,
        totalNetEstimatedCost,
      },
      partsAllocation: allocatedParts,
      offcutsUsed: Array.from(usedOffcutIds).map((id) => {
        const off = availableOffcuts.find((o) => o.id === id);
        return {
          id: off?.id,
          barcode: off?.barcode,
          materialType: off?.materialType,
          shelfLocation: off?.shelfLocation,
          lengthMm: off?.lengthMm,
          widthMm: off?.widthMm,
          areaSqM: off?.areaSqM,
          estimatedValue: off?.estimatedValue,
        };
      }),
    };
  }

  // ───────────────────────── مدیریت ایستگاه‌های کاری سفارشی ─────────────────────────
  async getWorkstations() {
    const stations = await this.prisma.workstation.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        assignedUser: {
          select: { id: true, username: true, fullName: true, role: true },
        },
      },
    });

    const [orders, parts] = await Promise.all([
      this.prisma.productionOrder.groupBy({
        by: ['currentStage'],
        where: { status: { in: ['IN_PROGRESS', 'PLANNED'] } },
        _count: { _all: true },
      }),
      this.prisma.cuttingListItem.groupBy({
        by: ['currentStationCode'],
        where: { status: { not: 'ASSEMBLED' } },
        _count: { _all: true },
      }),
    ]);
    const orderCounts = new Map(orders.map(row => [row.currentStage, row._count._all]));
    const partCounts = new Map(parts.map(row => [row.currentStationCode, row._count._all]));
    return stations.map(station => ({
      ...station,
      queuedOrdersCount: orderCounts.get(station.code) ?? 0,
      queuedPartsCount: partCounts.get(station.code) ?? 0,
    }));
  }

  async createWorkstation(dto: CreateWorkstationDto) {
    const existing = await this.prisma.workstation.findUnique({
      where: { code: dto.code.trim().toUpperCase() },
    });
    if (existing) {
      throw new BadRequestException(`ایستگاهی با کد «${dto.code}» قبلاً ثبت شده است.`);
    }

    let assignedUserName = dto.assignedUserName;
    if (dto.assignedUserId && !assignedUserName) {
      const user = await this.prisma.user.findUnique({ where: { id: dto.assignedUserId } });
      if (user) assignedUserName = user.fullName;
    }

    return this.prisma.workstation.create({
      data: {
        code: dto.code.trim().toUpperCase(),
        name: dto.name,
        description: dto.description || null,
        hourlyRate: dto.hourlyRate ?? 0,
        capacityMinutesPerDay: dto.capacityMinutesPerDay ?? 480,
        assignedUserId: dto.assignedUserId || null,
        assignedUserName: assignedUserName || null,
        color: dto.color || '#3b82f6',
        icon: dto.icon || 'Scissors',
        sortOrder: dto.sortOrder ?? 0,
        requiresInspection: dto.requiresInspection ?? true,
        status: 'IDLE',
        isActive: true,
      },
    });
  }

  async updateWorkstation(id: string, dto: UpdateWorkstationDto) {
    const station = await this.prisma.workstation.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('ایستگاه کاری یافت نشد.');

    let assignedUserName = dto.assignedUserId === null ? null : dto.assignedUserName;
    if (dto.assignedUserId && !assignedUserName) {
      const user = await this.prisma.user.findUnique({ where: { id: dto.assignedUserId } });
      if (user) assignedUserName = user.fullName;
    }

    return this.prisma.workstation.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.hourlyRate !== undefined && { hourlyRate: dto.hourlyRate }),
        ...(dto.capacityMinutesPerDay !== undefined && { capacityMinutesPerDay: dto.capacityMinutesPerDay }),
        ...(dto.assignedUserId !== undefined && { assignedUserId: dto.assignedUserId }),
        ...(assignedUserName !== undefined && { assignedUserName }),
        ...(dto.color && { color: dto.color }),
        ...(dto.icon && { icon: dto.icon }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.requiresInspection !== undefined && { requiresInspection: dto.requiresInspection }),
        ...(dto.status && { status: dto.status as any }),
      },
    });
  }

  async deleteWorkstation(id: string) {
    const station = await this.prisma.workstation.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('ایستگاه کاری یافت نشد.');

    return this.prisma.workstation.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // ───────────────────────── تنظیم مسیر سفارشی تولید و تخمین زمان ─────────────────────────
  async updateOrderCustomRoute(orderId: string, dto: UpdateOrderRouteDto, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید چوب یافت نشد.');

    // دسترسی: اپراتور از وب یا اندروید حق تغییر خط سیر تعریف‌شده را ندارد
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'MANAGER') {
      throw new ForbiddenException('فقط مدیران امکان ویرایش خط سیر تولید سفارش را دارند.');
    }

    // هم‌زمانی خوش‌بینانه (Optimistic Concurrency Control)
    if (dto.expectedUpdatedAt) {
      const orderUpdatedAt = new Date(order.updatedAt).getTime();
      const clientExpectedUpdatedAt = new Date(dto.expectedUpdatedAt).getTime();
      if (Math.abs(orderUpdatedAt - clientExpectedUpdatedAt) > 1000) {
        throw new ConflictException({
          error: 'ROUTE_STALE_CONFLICT',
          message:
            'مسیر یا اطلاعات سفارش هم‌زمان توسط کاربر دیگری تغییر یافته است. لطفاً آخرین وضعیت را بررسی نمایید.',
          latestRoute: order.customRoute,
          latestUpdatedAt: order.updatedAt,
          currentStage: order.currentStage,
        });
      }
    }
    if (dto.expectedRoute && Array.isArray(dto.expectedRoute)) {
      const currentRouteCodes = (order.customRoute || []).map(normalizeStationCode);
      const expectedRouteCodes = dto.expectedRoute.map(normalizeStationCode);
      if (JSON.stringify(currentRouteCodes) !== JSON.stringify(expectedRouteCodes)) {
        throw new ConflictException({
          error: 'ROUTE_STALE_CONFLICT',
          message:
            'مسیر ایستگاه‌های سفارش هم‌زمان توسط مدیر دیگری تغییر کرده است. صفحه با آخرین اطلاعات به‌روزرسانی شد.',
          latestRoute: order.customRoute,
          latestUpdatedAt: order.updatedAt,
          currentStage: order.currentStage,
        });
      }
    }

    const currentRouteNorm = order.customRoute.map(normalizeStationCode);

    const newRouteNorm = dto.customRoute.map(normalizeStationCode);
    if (!await this.hasConfiguredRoute(this.prisma, newRouteNorm)) {
      throw new BadRequestException('مسیر ساخت باید از ایستگاه‌های فعال و غیرتکراری کارگاه انتخاب شود.');
    }
    const removedStations = currentRouteNorm.filter((st) => !newRouteNorm.includes(st));

    // جمع‌آوری قطعات فعال حاضر در ایستگاه‌های حذف‌شده
    const piecesAtRemovedStations: Array<{
      partId: string;
      partName: string;
      pieceIndex: number;
      stationCode: string;
      status: string;
      disposition?: string | null;
      defectReason?: string | null;
      defectNotes?: string | null;
    }> = [];

    for (const item of order.cuttingListItems) {
      if (Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0) {
        for (const p of item.pieceStatuses as any[]) {
          const st = normalizeStationCode(p.currentStationCode || item.currentStationCode);
          if (removedStations.includes(st)) {
            piecesAtRemovedStations.push({
              partId: item.id,
              partName: item.partName,
              pieceIndex: p.index || 1,
              stationCode: st,
              status: p.status || 'PENDING',
              disposition: p.disposition || null,
              defectReason: p.defectReason || null,
              defectNotes: p.defectNotes || null,
            });
          }
        }
      } else if (item.currentStationCode) {
        const itemSt = normalizeStationCode(item.currentStationCode);
        if (removedStations.includes(itemSt)) {
          const qty = Math.max(1, item.quantity || 1);
          for (let i = 1; i <= qty; i++) {
            piecesAtRemovedStations.push({
              partId: item.id,
              partName: item.partName,
              pieceIndex: i,
              stationCode: itemSt,
              status: item.status || 'PENDING',
            });
          }
        }
      }
    }

    if (piecesAtRemovedStations.length > 0) {
      if (!dto.transferDestinationStationCode) {
        const removedWorkstations = await this.prisma.workstation.findMany({
          where: { code: { in: removedStations } },
          select: { code: true, name: true },
        });
        throw new BadRequestException({
          error: 'ACTIVE_PIECES_AT_REMOVED_STATION',
          message: `ایستگاه‌های حذف‌شده دارای ${piecesAtRemovedStations.length} قطعه فعال هستند. حذف ایستگاه تنها با انتقال صریح قطعات به یک ایستگاه مجاز امکان‌پذیر است.`,
          activePiecesCount: piecesAtRemovedStations.length,
          removedStations: removedWorkstations.map((w) => ({ code: w.code, name: w.name })),
          validDestinations: dto.customRoute,
        });
      }

      const destNorm = normalizeStationCode(dto.transferDestinationStationCode);
      if (!newRouteNorm.includes(destNorm)) {
        throw new BadRequestException({
          error: 'INVALID_TRANSFER_DESTINATION',
          message: 'ایستگاه مقصد انتقال قطعات باید عضوی از مسیر جدید سفارش باشد.',
        });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const authorizerName = currentUser?.fullName || currentUser?.username || 'مدیریت کارگاه';
      const now = new Date();

      if (piecesAtRemovedStations.length > 0 && dto.transferDestinationStationCode) {
        const destNorm = normalizeStationCode(dto.transferDestinationStationCode);
        const reason = dto.transferReason || 'انتقال قطعات به دلیل حذف ایستگاه از خط سیر توسط مدیریت';

        const partIds = Array.from(new Set(piecesAtRemovedStations.map((p) => p.partId)));
        for (const pId of partIds) {
          const part = order.cuttingListItems.find((i) => i.id === pId);
          if (!part) continue;

          let pieceStatuses: any[] = [];
          if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
            pieceStatuses = JSON.parse(JSON.stringify(part.pieceStatuses));
          } else {
            const qty = Math.max(1, part.quantity || 1);
            for (let i = 1; i <= qty; i++) {
              pieceStatuses.push({
                index: i,
                pieceBarcode: `${part.barcode}-${i}`,
                currentStationCode: part.currentStationCode || 'SAW',
                status: part.status || 'PENDING',
                completedStations: part.completedStations || [],
                updatedAt: now.toISOString(),
              });
            }
          }

          for (const piece of pieceStatuses) {
            const currentPStation = normalizeStationCode(piece.currentStationCode);
            if (removedStations.includes(currentPStation)) {
              piece.currentStationCode = destNorm;
              piece.updatedAt = now.toISOString();
            }
          }

          await tx.cuttingListItem.update({
            where: { id: pId },
            data: {
              pieceStatuses,
              currentStationCode: destNorm,
            },
          });
        }

        await tx.productionScanLog.create({
          data: {
            productionOrderId: order.id,
            barcode: order.code,
            operatorName: authorizerName,
            stationCode: destNorm,
            action: `انتقال سیستمی ${piecesAtRemovedStations.length} قطعه به ایستگاه ${destNorm} به دلیل ویرایش خط سیر`,
            message: reason,
            isSuccess: true,
          },
        });
      }

      let nextStage = order.currentStage;
      let nextStationStartedAt = order.currentStationStartedAt || now;
      const normalizedCurrentStage = normalizeStationCode(order.currentStage);

      if (!newRouteNorm.includes(normalizedCurrentStage)) {
        nextStage = dto.transferDestinationStationCode
          ? normalizeStationCode(dto.transferDestinationStationCode)
          : (dto.customRoute[0] || 'SAW');
        nextStationStartedAt = now;
      }

      const estimatedMinutes = dto.estimatedMinutes || (dto.customRoute.length * 35);
      const auditNote = `[ویرایش خط سیر تولید توسط ${authorizerName} در ${now.toLocaleDateString('fa-IR')}${dto.notes ? ` - یادداشت: ${dto.notes}` : ''}]`;

      const affected = [...new Set([...currentRouteNorm, ...newRouteNorm])].filter(code => {
        const a = currentRouteNorm.indexOf(code), b = newRouteNorm.indexOf(code);
        return a !== b || currentRouteNorm[a - 1] !== newRouteNorm[b - 1] || currentRouteNorm[a + 1] !== newRouteNorm[b + 1];
      });
      if (affected.length) {
        const stations = await tx.workstation.findMany({where: {isActive: true, code: {in: affected}, assignedUserId: {not: null}}});
        const recipients = [...new Set(stations.flatMap(st => st.assignedUserId ? [st.assignedUserId] : []))];
        if (recipients.length) await tx.staffNotification.createMany({data: recipients.map(recipientId => ({
          recipientId, title: 'تغییر مسیر سفارش ' + order.code, type: 'INFO', linkUrl: '/worker/production',
          message: 'مسیر جدید: ' + newRouteNorm.join(' ← '),
        }))});
        await tx.productionStageUpdate.create({data: {productionOrderId: order.id, stationCode: nextStage || newRouteNorm[0],
          title: 'ویرایش مسیر تولید', notes: newRouteNorm.join(' ← '), operatorName: authorizerName, photos: []}});
      }
      return tx.productionOrder.update({
        where: { id: orderId },
        data: {
          customRoute: dto.customRoute,
          estimatedMinutes,
          currentStage: nextStage,
          currentStationStartedAt: nextStationStartedAt,
          notes: order.notes ? `${order.notes}\n${auditNote}` : auditNote,
        },
        include: {
          product: true,
          customer: true,
          referrer: true,
          cuttingListItems: true,
        },
      });
    });
  }

  // ───────────────────────── گیت کنترل کیفیت و تحویل بین‌ایستگاهی ─────────────────────────
  async processStationHandover(dto: StationHandoverDto, operatorUser?: { userId?: string; id?: string; username?: string; fullName?: string; role: string }) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: dto.productionOrderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    // گیت آزادسازی خط تولید: سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) بدون بیعانه یا مجوز اعتباری مدیر امکان تحویل بین‌ایستگاهی ندارد
    if (order.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message:
          'سفارش در وضعیت پیش‌فاکتور است و هنوز برای تولید آزادسازی نشده است. ثبت تحویل ایستگاهی فقط پس از دریافت بیعانه یا مجوز اعتباری مدیر مجاز است.',
      });
    }

    const operatorName = operatorUser?.fullName || operatorUser?.username || dto.operatorName || 'اپراتور ایستگاه';
    const operatorUserId = operatorUser?.userId ?? operatorUser?.id ?? null;
    const fromStation = normalizeStationCode(dto.fromStationCode);
    const toStation = normalizeStationCode(dto.toStationCode);
    const pieceIndex = dto.pieceIndex && dto.pieceIndex > 0 ? dto.pieceIndex : 1;
    const disposition = dto.disposition || (dto.status === 'ACCEPTED' ? 'ACCEPTED' : 'REWORK_IN_PROGRESS');

    // اعتبارسنجی ۱: بررسی مجاز بودن ایستگاه مقصد در کارگاه و گردش کار خوشه‌ای
    const activeWorkstations = await this.prisma.workstation.findMany({
      where: { isActive: true },
      select: { code: true, name: true, assignedUserId: true },
    });
    const validStationCodes = new Set([
      ...activeWorkstations.map(w => normalizeStationCode(w.code)),
      ...(order.customRoute || []).map(normalizeStationCode),
      'SAW', 'EDGE', 'CNC', 'DRILL', 'MITER', 'SANDING', 'PAINT', 'VACUUM', 'ASSM', 'QC_PACK', 'LOAD', 'INST'
    ]);

    if (!validStationCodes.has(toStation)) {
      throw new BadRequestException({
        error: 'INVALID_DESTINATION_STATION',
        message: `ایستگاه مقصد ${toStation} در خط تولید کارگاه فعال یا تعریف‌شده نمی‌باشد.`,
      });
    }

    // به‌روزرسانی پویای مسیر کلی سفارش در صورتی که ایستگاه مقصد جدید باشد (گردش کار خوشه‌ای)
    const currentOrderRoute = (order.customRoute || []).map(normalizeStationCode);
    const route = Array.from(new Set([...currentOrderRoute, toStation]));
    if (operatorUser && operatorUser.role !== 'ADMIN' && operatorUser.role !== 'MANAGER') {
      const source = activeWorkstations.find(station => station.code === fromStation)
        ?? activeWorkstations.find(station => normalizeStationCode(station.code) === fromStation);
      if (!operatorUserId || !source || (source.assignedUserId && source.assignedUserId !== operatorUserId)) {
        throw new ForbiddenException({
          error: 'OPERATOR_NOT_AUTHORIZED',
          message: `اپراتور ${operatorName} مجاز به ثبت عملیات در ایستگاه ${source?.name ?? fromStation} نیست.`,
        });
      }
    }

    let part: any = null;
    if (dto.partId) {
      part = await this.prisma.cuttingListItem.findUnique({ where: { id: dto.partId } });
      if (!part) {
        // در صورتی که شناسه قطعه دارای پسوند شماره کپی فیزیکی باشد یا بارکد قطعه ارسال شده باشد
        const cleanPartId = dto.partId.replace(/-\d+$/, '');
        part = await this.prisma.cuttingListItem.findFirst({
          where: {
            productionOrderId: dto.productionOrderId,
            OR: [
              { id: cleanPartId },
              { barcode: dto.partId },
              { barcode: cleanPartId },
            ],
          },
        });
      }
      if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

      dto.partId = part.id;

      // اعتبارسنجی ۲: تعلق قطعه به سفارش
      if (part.productionOrderId !== dto.productionOrderId) {
        throw new BadRequestException({
          error: 'PART_NOT_BELONG_TO_ORDER',
          message: 'قطعه ارسالی متعلق به این سفارش تولید نیست.',
        });
      }

      // اعتبارسنجی ۳: بازه شماره قطعه (بازه ۱ تا تعداد کل در ردیف)
      const maxPieces = Math.max(1, part.quantity || 1);
      if (pieceIndex < 1 || pieceIndex > maxPieces) {
        throw new BadRequestException({
          error: 'INVALID_PIECE_INDEX',
          message: `شماره قطعه خارج از بازه مجاز این ردیف است (تعداد کل: ${maxPieces} قطعه، درخواست: قطعهٔ ${pieceIndex}).`,
        });
      }

      // گیت CNC: پیش از ورود یا خروج از ایستگاه ماشین‌کاری، پروفایل فنی معتبر همان نسخهٔ قطعه تأیید شده باشد.
      if (toStation === 'CNC' || fromStation === 'CNC') this.assertCncDesignReady(part);
    }

    // اجرای اتمیک تغییر وضعیت و ثبت سوابق درون تراکنش دیتابیس با قفل ردیف (FOR UPDATE)
    return this.prisma.$transaction(async (tx) => {
      const [state] = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM "ProductionOrder" WHERE id = ${dto.productionOrderId} FOR UPDATE`;
      if (!state || ['COMPLETED', 'CANCELLED'].includes(state.status)) {
        throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
      }
      let lockedPart: any = null;
      if (dto.partId) {
        const rows = await tx.$queryRaw<any[]>`SELECT * FROM "CuttingListItem" WHERE id = ${dto.partId} FOR UPDATE`;
        lockedPart = rows[0];
        if (!lockedPart) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

        // تضمین اتمیک Idempotency درون تراکنش: اگر قطعه قبلاً تحویل این ایستگاه شده لاگ تکراری نساز
        if (Array.isArray(lockedPart.pieceStatuses)) {
          const targetPieceInfo = (lockedPart.pieceStatuses as any[]).find((p) => p.index === pieceIndex);
          if (
            dto.status === 'ACCEPTED' &&
            targetPieceInfo &&
            targetPieceInfo.status === 'ACCEPTED' &&
            targetPieceInfo.currentStationCode === toStation
          ) {
            const existingLog = await tx.stationHandoverLog.findFirst({
              where: {
                productionOrderId: dto.productionOrderId,
                partId: dto.partId,
                pieceIndex,
                toStationCode: toStation,
                status: 'ACCEPTED',
              },
              orderBy: { createdAt: 'desc' },
            });
            if (existingLog) return existingLog;
          }
        }
      }

      if (!currentOrderRoute.includes(toStation)) {
        await tx.productionOrder.update({ where: { id: order.id }, data: { customRoute: route } });
      }

      const handoverLog = await tx.stationHandoverLog.create({
        data: {
          productionOrderId: dto.productionOrderId,
          partId: dto.partId || null,
          fromStationCode: fromStation,
          toStationCode: toStation,
          operatorName,
          operatorUserId,
          pieceIndex,
          status: dto.status || 'ACCEPTED',
          defectReason: dto.defectReason || null,
          defectNotes: dto.defectNotes || null,
          disposition,
          photoUrl: dto.photoUrl || null,
        },
      });

      if (dto.partId && lockedPart) {
        const totalPieces = Math.max(1, lockedPart.quantity || 1);
        let pieces: any[] = [];
        if (Array.isArray(lockedPart.pieceStatuses) && lockedPart.pieceStatuses.length > 0) {
          pieces = JSON.parse(JSON.stringify(lockedPart.pieceStatuses));
        } else {
          for (let i = 1; i <= totalPieces; i++) {
            pieces.push({
              index: i,
              pieceBarcode: `${lockedPart.barcode}-${i}`,
              currentStationCode: lockedPart.currentStationCode || fromStation || 'SAW',
              status: 'PENDING',
              completedStations: lockedPart.completedStations || [],
              defectReason: null,
              defectNotes: null,
              disposition: null,
              updatedAt: new Date().toISOString(),
            });
          }
        }

        let targetPiece = pieces.find((p) => p.index === pieceIndex);
        if (!targetPiece) {
          targetPiece = {
            index: pieceIndex,
            pieceBarcode: `${lockedPart.barcode}-${pieceIndex}`,
            currentStationCode: fromStation || 'SAW',
            status: 'PENDING',
            completedStations: [],
            updatedAt: new Date().toISOString(),
          };
          pieces.push(targetPiece);
        }

        if (dto.status === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') {
          targetPiece.status = 'ACCEPTED';
          targetPiece.currentStationCode = toStation;
          targetPiece.defectReason = null;
          targetPiece.defectNotes = null;
          targetPiece.disposition = disposition || 'ACCEPTED';
          targetPiece.completedStations = Array.from(
            new Set([...(targetPiece.completedStations || []), fromStation])
          );
          targetPiece.updatedAt = new Date().toISOString();
        } else {
          targetPiece.status = dto.status || 'DEFECT_REPORTED';
          targetPiece.currentStationCode = fromStation;
          targetPiece.defectReason = dto.defectReason || 'SAW_CHIP';
          targetPiece.defectNotes = dto.defectNotes || null;
          targetPiece.disposition = disposition || 'REWORK_IN_PROGRESS';
          targetPiece.updatedAt = new Date().toISOString();
        }

        const anyDefectInPieces = pieces.some(
          (p) => p.status === 'DEFECT_REPORTED' || p.status === 'REWORK'
        );
        const allPiecesAccepted = pieces.every((p) => p.status === 'ACCEPTED');

        const hasPvcRequirement = Boolean(lockedPart.edgeL1 || lockedPart.edgeL2 || lockedPart.edgeW1 || lockedPart.edgeW2);
        const hasCncRequirement = Boolean(lockedPart.isCnc || lockedPart.partName?.includes('درب') || lockedPart.partName?.includes('CNC'));

        const allPassedSaw = pieces.every(
          (p) =>
            (p.completedStations || []).includes('SAW') ||
            p.currentStationCode !== 'SAW'
        );
        const allPassedEdge = pieces.every(
          (p) =>
            !hasPvcRequirement ||
            (p.completedStations || []).includes('EDGE') ||
            !['SAW', 'EDGE'].includes(p.currentStationCode)
        );
        const allPassedCnc = pieces.every(
          (p) =>
            !hasCncRequirement ||
            (p.completedStations || []).includes('CNC') ||
            !['SAW', 'EDGE', 'CNC', 'DRILL'].includes(p.currentStationCode)
        );
        const allPassedAssm = pieces.every(
          (p) =>
            (p.completedStations || []).includes('ASSM') ||
            ['QC_PACK', 'LOAD', 'INST'].includes(p.currentStationCode)
        );

        const updatedCompletedStations = Array.from(
          new Set([
            ...(lockedPart.completedStations || []),
            ...(allPiecesAccepted ? [fromStation] : []),
          ])
        );

        await tx.cuttingListItem.update({
          where: { id: dto.partId },
          data: {
            pieceStatuses: pieces,
            status: anyDefectInPieces ? 'DEFECT_REPORTED' : allPiecesAccepted ? 'ACCEPTED' : lockedPart.status,
            currentStationCode: anyDefectInPieces ? fromStation : allPiecesAccepted ? toStation : lockedPart.currentStationCode,
            completedStations: updatedCompletedStations,
            isCut: allPassedSaw,
            isEdged: allPassedEdge,
            isCncDone: allPassedCnc,
            isAssembled: allPassedAssm,
          },
        });
      }

      if (dto.status === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') {
        await tx.productionScanLog.create({
          data: {
            productionOrderId: dto.productionOrderId,
            stationCode: toStation,
            operatorName,
            barcode: dto.partId ? `${dto.partId}#P${pieceIndex}` : order.code,
            action: `HANDOVER_ACCEPTED_FROM_${fromStation}`,
            isSuccess: true,
            message: `قطعه (اندیس ${pieceIndex}) با تایید سلامت کیفی از ${fromStation} تحویل ایستگاه ${toStation} شد.`,
          },
        });

        const allParts = await tx.cuttingListItem.findMany({
          where: { productionOrderId: dto.productionOrderId },
        });
        const hasAnyDefect = allParts.some((pt) => {
          if (pt.status === 'DEFECT_REPORTED' || pt.status === 'REWORK') return true;
          if (Array.isArray(pt.pieceStatuses)) {
            return (pt.pieceStatuses as any[]).some(
              (p) => p.status === 'DEFECT_REPORTED' || p.status === 'REWORK'
            );
          }
          return false;
        });

        if (!hasAnyDefect) {
          let totalPieceSteps = 0;
          let completedPieceSteps = 0;
          for (const pt of allParts) {
            const q = Math.max(1, pt.quantity || 1);
            totalPieceSteps += q * route.length;
            if (Array.isArray(pt.pieceStatuses) && pt.pieceStatuses.length > 0) {
              for (const p of pt.pieceStatuses as any[]) {
                const stIdx = route.indexOf(normalizeStationCode(p.currentStationCode));
                completedPieceSteps += stIdx >= 0 ? stIdx : 0;
              }
            } else {
              const stIdx = route.indexOf(normalizeStationCode(pt.currentStationCode));
              completedPieceSteps += (stIdx >= 0 ? stIdx : 0) * q;
            }
          }
          const realPieceProgress =
            totalPieceSteps > 0
              ? Math.round((completedPieceSteps / totalPieceSteps) * 100)
              : 0;

          await tx.productionOrder.update({
            where: { id: dto.productionOrderId },
            data: {
              currentStage: toStation,
              progressPercent: Math.max(order.progressPercent, realPieceProgress),
              currentStationStartedAt: new Date(),
              isDelayed: false,
            },
          });
        }
      } else {
        await tx.productionOrder.update({
          where: { id: dto.productionOrderId },
          data: {
            isDelayed: true,
          },
        });

        await tx.productionScanLog.create({
          data: {
            productionOrderId: dto.productionOrderId,
            stationCode: fromStation,
            operatorName,
            barcode: dto.partId ? `${dto.partId}#P${pieceIndex}` : order.code,
            action: 'DEFECT_REPORTED',
            isSuccess: false,
            message: `هشدار نقص کیفی قطعه ${pieceIndex} در تحویل: ${dto.defectReason || 'نقص در ساخت'} - ${dto.defectNotes || ''}`,
          },
        });
      }

      if (dto.status === "ACCEPTED" || disposition === "REWORK_ACCEPTED") {
        await this.notifyStationAssignment(tx, order, toStation);
      }
      return handoverLog;
    });
  }

  // ───────────────────────── چاپ مجدد و پیگیری بارکد قطعات ─────────────────────────
  async reprintPartBarcode(partId: string, dto: ReprintPartBarcodeDto, user?: any) {
    const part = await this.prisma.cuttingListItem.findUnique({
      where: { id: partId },
      include: { productionOrder: true },
    });
    if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

    const printedBy = user?.fullName || user?.username || 'اپراتور چاپ لیبل';
    const newCount = (part.printCount || 1) + 1;

    await this.prisma.partBarcodePrintLog.create({
      data: {
        partId,
        barcode: part.barcode,
        printedBy,
        userId: user?.id || null,
        reason: dto.reason || 'REPLACEMENT',
        notes: dto.notes || null,
      },
    });

    const updated = await this.prisma.cuttingListItem.update({
      where: { id: partId },
      data: {
        printCount: newCount,
        lastPrintedAt: new Date(),
        reprintReason: dto.reason || null,
      },
    });

    return {
      success: true,
      message: `بارکد قطعه ${part.partName} مجدداً صادر شد (نوبت چاپ: ${newCount}).`,
      part: updated,
      printData: {
        barcode: part.barcode,
        partName: part.partName,
        orderCode: part.productionOrder?.code || 'ORD',
        dimensions: `${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm}`,
        edges: `L1: ${part.edgeL1 || 'بدون نوار'} | L2: ${part.edgeL2 || 'بدون نوار'} | W1: ${part.edgeW1 || 'بدون نوار'} | W2: ${part.edgeW2 || 'بدون نوار'}`,
        unitName: (part.designSnapshot as any)?.installMeta?.unitName || (part.designSnapshot as any)?.nameFa || null,
        leafSide: (part.designSnapshot as any)?.installMeta?.leafSide || null,
        installPosition:
          (part.designSnapshot as any)?.installMeta?.installPosition ||
          (part.designSnapshot as any)?.installMeta?.installLabelText ||
          null,
        templateCode: (part.designSnapshot as any)?.templateCode || null,
        templateVersion: (part.designSnapshot as any)?.templateVersion || null,
        printCount: newCount,
        reprintReason: dto.reason || 'DAMAGED_LABEL',
      },
      orderCode: part.productionOrder?.code,
      customerName: part.productionOrder?.customerName,
    };
  }

  // ───────────────────────── صف کارهای اختصاصی یک ایستگاه (Operator Queue) ─────────────────────────
  async getStationQueue(stationCode: string, requestedOrder?: string) {
    const code = normalizeStationCode(stationCode);
    const workstation = await this.prisma.workstation.findUnique({ where: { code } });

    const orders = await this.prisma.productionOrder.findMany({
      where: {
        status: { in: ['IN_PROGRESS', 'PLANNED'] },
      },
      include: {
        cuttingListItems: true,
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    const queuedOrders = orders.map((order) => ({
      ...order,
      cuttingListItems: order.cuttingListItems.flatMap((part) => {
        if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
          const pieces = (part.pieceStatuses as Prisma.JsonObject[]).filter(
            (piece) => normalizeStationCode(String(piece.currentStationCode || part.currentStationCode || "")) === code,
          );
          return pieces.length > 0 ? [{ ...part, quantity: pieces.length, pieceStatuses: pieces }] : [];
        }
        return normalizeStationCode(part.currentStationCode) === code ? [part] : [];
      }),
    })).filter((order) => order.cuttingListItems.length > 0 || normalizeStationCode(order.currentStage) === code ||
      ((order.id === requestedOrder || order.code === requestedOrder) && normalizeStationCode(order.customRoute.at(-1)) === code));

    const enrichedOrders = queuedOrders.map((o) => {
      const now = new Date().getTime();
      const started = o.currentStationStartedAt ? new Date(o.currentStationStartedAt).getTime() : new Date(o.createdAt).getTime();
      const spentMinutes = Math.round((now - started) / 60000);
      const allocatedMinutes = Math.round((o.estimatedMinutes || 240) / (o.customRoute?.length || 5));
      const isStationDelayed = spentMinutes > allocatedMinutes;
      return {
        ...o,
        spentMinutes,
        allocatedMinutes,
        isStationDelayed,
      };
    });

    return {
      station: workstation,
      ordersCount: enrichedOrders.length,
      orders: enrichedOrders,
    };
  }

  // ───────────────────────── ماتریس جامع مانیتورینگ کارگاه (Shopfloor Control Tower) ─────────────────────────
  async getShopfloorMatrix() {
    const workstations = await this.prisma.workstation.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const activeOrders = await this.prisma.productionOrder.findMany({
      where: { status: { in: ['IN_PROGRESS', 'PLANNED'] } },
      include: {
        cuttingListItems: {
          select: { id: true, partName: true, barcode: true, currentStationCode: true, status: true },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 40,
    });

    const matrix = activeOrders.map((order) => {
      const route = order.customRoute;

      const stationStatuses = route.map(code => {
        const st = workstations.find(station => normalizeStationCode(station.code) === normalizeStationCode(code)) ?? { code, name: code, color: null, icon: null };
        const inRoute = route.includes(st.code);
        const isCurrent = order.currentStage === st.code;
        const currentIdx = route.indexOf(order.currentStage || '');
        const thisIdx = route.indexOf(st.code);
        const isCompleted = inRoute && thisIdx < currentIdx;
        const isPending = inRoute && thisIdx > currentIdx;

        return {
          stationCode: st.code,
          stationName: st.name,
          color: st.color,
          icon: st.icon,
          inRoute,
          isCurrent,
          isCompleted,
          isPending,
        };
      });

      return {
        orderId: order.id,
        orderCode: order.code,
        customRoute: order.customRoute,
        customerName: order.customerName || 'کارفرما',
        projectTitle: order.projectTitle || 'پروژه چوب',
        progressPercent: order.progressPercent,
        currentStage: order.currentStage,
        priority: order.priority,
        dueDate: order.dueDate,
        isDelayed: order.isDelayed,
        totalParts: (order as any).cuttingListItems?.length || 0,
        stationStatuses,
      };
    });

    return {
      workstations,
      totalActiveOrders: activeOrders.length,
      matrix,
    };
  }

  // ───────────────────────── فرم آنلاین طراح و مشتریان ─────────────────────────
  async createDesignerOrder(dto: CreateDesignerOrderDto) {
    const code = `DSGN-1405-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const leadNotes = JSON.stringify({
      code,
      designerName: dto.designerName || 'طراح مهمان',
      productType: dto.productType || 'CABINET',
      address: dto.address || '',
      units: dto.units || [],
      renderUrl: dto.renderUrl || '',
      specialNotes: dto.notes || '',
    });

    const lead = await this.prisma.crmLead.create({
      data: {
        title: dto.projectTitle || `پروژه طراحی آنلاین ${code}`,
        contactName: dto.clientName || dto.designerName || 'کارفرما',
        contactPhone: dto.clientPhone || '09120000000',
        stage: 'DESIGN_3D',
        estimatedValue: dto.estimatedBudget || 0,
        notes: leadNotes,
      },
    });

    return {
      success: true,
      code,
      leadId: lead.id,
      title: lead.title,
      message: 'مشخصات طراحی با موفقیت ثبت و کد پیگیری صادر شد.',
    };
  }

  async getDesignerOrder(code: string) {
    const lead = await this.prisma.crmLead.findFirst({
      where: {
        OR: [
          { notes: { contains: code } },
          { title: { contains: code } },
        ],
      },
    });

    if (!lead) {
      throw new NotFoundException(`سفارش طراحی با کد ${code} یافت نشد.`);
    }

    let parsedNotes: any = {};
    try {
      parsedNotes = JSON.parse(lead.notes || '{}');
    } catch {
      parsedNotes = { specialNotes: lead.notes };
    }

    return {
      code,
      leadId: lead.id,
      projectTitle: lead.title,
      clientName: lead.contactName,
      clientPhone: lead.contactPhone,
      designerName: parsedNotes.designerName || '',
      productType: parsedNotes.productType || 'CABINET',
      address: parsedNotes.address || '',
      units: parsedNotes.units || [],
      renderUrl: parsedNotes.renderUrl || '',
      notes: parsedNotes.specialNotes || '',
      estimatedBudget: lead.estimatedValue,
    };
  }

  // ───────────────────────── تایید دریافت سفارش توسط اپراتور ایستگاه ─────────────────────────
  async acceptStationWork(orderId: string, operatorName?: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('سفارش یافت نشد.');

    if (order.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message: 'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
      });
    }

    const now = new Date();
    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        status: 'IN_PROGRESS',
        currentStationStartedAt: now,
      },
    });

    await this.prisma.productionScanLog.create({
      data: {
        productionOrderId: orderId,
        barcode: order.code,
        operatorName: operatorName || 'اپراتور ایستگاه',
        stationCode: order.currentStage || 'CUTTING',
        action: `تایید دریافت سفارش و شروع رسمی عملیات در ایستگاه ${order.currentStage}`,
        isSuccess: true,
      },
    });

    return {
      success: true,
      order: updated,
      message: `سفارش ${order.code} در ایستگاه ${order.currentStage} آغاز به کار کرد.`,
    };
  }
}
