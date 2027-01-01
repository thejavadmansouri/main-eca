import { registerAsset, postAsset, RegisterAssetDto, AssetActionDto } from './fixed-assets';
import { validDimensions } from '@warehouse-os/wood-engine/dimensions';
import {
  aggregateDfmIssues,
  CALIBRATION_KEYS,
  canonicalPayloadHash,
  columnChainSpecSchema,
  columnSpecSchema,
  compileStudioDraftToOrderPlan,
  computeBomTotalRawSheetAreaSqM,
  computeRowEngineeringHash,
  computeSlotCoupling,
  createOrderSnapshot,
  curveArchSpecSchema,
  emptyManufacturingSnapshot,
  evaluateDfm,
  faceCanvasSchema,
  initialWorkshopStandards,
  KARDO_BUILT_IN_SAMPLES,
  LEGACY_MATERIAL_MAP,
  linearTrimSpecSchema,
  optionValueSchema,
  parametricAssemblySpecSchema,
  partId as makeEnginePartId,
  pieceInstanceId as makeEnginePieceInstanceId,
  placeCurveSeams,
  previewStandardsDiff,
  readOrderSnapshot,
  rectFilletedSpecSchema,
  resolveLayerUsefulSheetSpan,
  resolveMaterialReference,
  revalidateSlotCouplings,
  reviseOrderSnapshot,
  roundToCutPrecisionMm,
  schemaVersion as ENGINE_SCHEMA_VERSION,
  solveColumnSpec,
  solveCurveArch,
  staveSurfaceSpecSchema,
  studioCompositeProjectSpecSchema,
  studioDraftSchema,
  studioRowSchema,
  validateMaterialThickness,
  validatePositiveCutDimensionMm,
  workshopStandardsSchema,
  type CanonicalBomItem,
  type CanonicalOrderPlan,
  type ColumnSpec,
  type CurveArchSpec,
  type DfmIssue,
  type DfmPartCheckInput,
  type DfmResult,
  type LayerSeamLimit,
  type ManufacturingSnapshot,
  type MaterialGrainDirection,
  type MaterialKind,
  type MaterialMappingStatus,
  type OrderSnapshot,
  type Part as EnginePart,
  type SlotAllocationUpdate,
  type SlotCouplingRecord,
  type StudioDraft,
  type SurfaceSummarySnapshotRecord,
  type Thickness,
  type WoodMaterialProfile as EngineWoodMaterialProfile,
  type WorkshopStandards,
} from '@warehouse-os/wood-engine';
import {
  workshopManagementReport,
  workshopOrderDrilldown,
} from './workshop-management-report';
import {
  computePieceAreaSqM,
  computePieceStationMeters,
  computeUsageDeltaForUnit,
  doesMachineMatchStation,
  resolveBaseStationCode,
  resolveEffectiveMetersPerHour,
  type PieceMeterInput,
} from './machine-usage-calculator';
import { computeEffectiveCollaboratorShares } from './workshop-collaboration.service';
import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { newDate } from 'date-fns-jalali/newDate';
import { getYear } from 'date-fns-jalali/getYear';
import { FixedAccount, IntakeStage, Prisma, ProductionOrderStatus, Role, VoucherSourceType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { isPreviewReadOnly } from '../common/preview-read-only';
import { PostingService } from '../vouchers/posting.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';
import { normalizePhone, phoneKind } from '../common/phone.util';
import { normalizePersian } from '../engine/utils/persian-normalize';
import { convertMoney, type CurrencyUnit } from '../common/money';
import { jalaliYearOf } from '../common/ticket-number';
import {
  cuttingRowBarcode,
  isNewOrderCode,
  nextOrderCode,
  orderAccessoryBarcode,
  orderCodePrefix,
  partLabelCode,
  resolveExplicitPieceBarcode,
  resolveOrderPieceSeq,
  resolvePieceBarcode,
} from './order-code';
import {
  VALID_INTAKE_STAGES,
  computeInitialIntakeState,
  computeQuoteValidUntil,
  describePaymentReleaseBlock,
  effectiveIntakeStage,
  isOrderDesignPending,
  isQuoteExpired,
  splitPersonName,
} from './order-intake';
import {
  evaluateOffcutFit,
  normalizeOffcutBarcode,
  requirementFromCuttingListItem,
  requirementFromOffcutDto,
  resolveOffcutThickness,
  type OffcutCandidate,
  type OffcutPartRequirement,
  type ResolvedOffcutThickness,
} from './offcut-matching';
import { EventsGateway } from '../realtime/events.gateway';
import { NotificationsService } from '../notifications/notifications.service';
import { SmsSender } from '../sms/sms-sender';
import { AfterSalesService } from '../crm/after-sales.service';
import {
  AddCuttingItemDto,
  AddProfileGlassDto,
  CreateInstallationDto,
  UpdateInstallationStatusDto,
  INSTALLATION_STATUSES,
  ProcessScanDto,
  CreateWoodOrderDto,
  AdvanceStageDto,
  CreateProjectContractDto,
  RecordProjectPaymentDto,
  CreateStageUpdateDto,
  ParametricBomDto,
  SaveCustomerSignatureDto,
  CreateProjectPostDto,
  AddPostCommentDto,
  CreateOffcutDto,
  ConsumeOffcutDto,
  ClaimOffcutDto,
  OffcutSuggestionQueryDto,
  UpdateOffcutMeasurementDto,
  CalculatePaintRecipeDto,
  CreatePaintBatchDto,
  CreateWorkshopToolDto,
  UpdateWorkshopToolDto,
  RecordToolUsageDto,
  SharpenToolDto,
  CreateToolEventDto,
  AssignToolDto,
  ReleaseToolDto,
  CreateToolMaintenanceDto,
  UpdateToolMaintenanceDto,
  ServicePartDto,
  CreateMachineDto,
  UpdateMachineDto,
  CreateMachineServicePlanDto,
  UpdateMachineServicePlanDto,
  CompleteMachineServiceDto,
  CreateMachineEventDto,
  RecordMachineUsageDto,
  CreateWorkOrderDto,
  UpdateWorkOrderDto,
  SmartMaterialEstimateDto,
  CreateWorkstationDto,
  UpdateWorkstationDto,
  UpdateWorkstationTeamDto,
  UpdateOrderRouteDto,
  StationHandoverDto,
  StationBatchReviewDto,
  ReprintPartBarcodeDto,
  CreateDesignerOrderDto,
  PromoteDesignerOrderDto,
  SubmitOrderMeasurementDto,
  QuoteWoodOrderDto,
  ConfirmWoodOrderDto,
  MarkOrderLostDto,
  AuthorizeProductionDto,
  ApproveOrderCncDto,
  SaveLockedNestingPlanDto,
  CheckOrderMaterialsStockDto,
  ProcureOrderShortagesDto,
  SaveWoodOrderDraftDto,
  UpdateWoodOrderDraftMetaDto,
  LockWoodOrderDraftDto,
  DuplicateWoodOrderDraftDto,
  AssignCustomerToDraftDto,
  ConvertDraftToOrderDto,
  BindPieceToAssemblyDto,
  PreAssemblyScrapRemakeDto,
  PostAssemblyDefectDto,
  ExpandPhase1SpecDto,
  CompileStudioDraftDto,
  ListStudioTemplatesQueryDto,
  CreateStudioTemplateDto,
  UpdateStudioTemplateDto,
  ListWoodMaterialsQueryDto,
  CreateWoodMaterialDto,
  UpdateWoodMaterialDto,
  ResolveWoodMaterialsDto,
  UpdateWorkshopEngineeringSettingsDto,
  CalibrateWorkshopEngineeringSettingsDto,
  PreviewStandardsUpgradeDto,
  StudioCompilePreviewDto,
  type StudioTemplateCategory,
} from './dto/wood-industry.dto';
import {
  CANONICAL_STATION_ORDER,
  aggregateOrderPieceMetrics,
  getStationAliases,
  getStationLabelFa,
  getStationOrder,
  normalizeStationCode as normalizeRegistryStationCode,
} from './station-registry';
import {
  buildStationHistory,
  type StationHistoryQuery,
  type StationHistoryResponse,
} from './station-history';
import {
  WORKSHOP_STATION_ORDER,
  analyzePieceCncRequirement,
  getNextPieceStation,
  getPieceInitialStation,
  getPreviousPieceStation,
  hasAnyEdgeBanding,
  hasPiecePassedStation,
  normalizePieceStationCode,
  orderWorkshopStations,
  resolvePieceRoute,
  stripCompletedStationsFromTarget,
} from './piece-routing';
import {
  WorkstationTeamMember,
  loadAllWorkstationTeamRosters,
  loadWorkstationTeamRoster,
  normalizeWorkstationTeamMembers,
  pickPrimaryWorkstationAssignee,
  resolveEffectiveWorkstationTeamMembers,
  saveWorkstationTeamRoster,
  validateTeamMemberShares,
} from './workstation-team.store';

export const DEFAULT_WORKSHOP_WORKSTATIONS = [
  {
    code: 'SAW',
    name: 'برش',
    description: 'برش مستقیم ورق‌های ام‌دی‌اف و روکش بر اساس نقشه بهینه‌ساز چیدمان',
    color: '#16a34a',
    icon: 'Scissors',
    sortOrder: 1,
  },
  {
    code: 'VENEER_PRESS',
    name: 'پرس روکش',
    description: 'پرس روکش طبیعی چوب، فلیس و چسباندن ورق‌های روکش روی MDF خام',
    color: '#b45309',
    icon: 'Layers',
    sortOrder: 2,
  },
  {
    code: 'EDGE',
    name: 'نوار لبه',
    description: 'چسباندن نوار ۱ و ۲ میلی‌متر روی اضلاع معین‌شده با کسر ضخامت دقیق',
    color: '#0284c7',
    icon: 'Ribbon',
    sortOrder: 3,
  },
  {
    code: 'CNC',
    name: 'سی ان سی',
    description: 'ابزارزنی طرح، جای کاسه لولا، شیار لاینر نوری و سوراخکاری عمودی',
    color: '#7c3aed',
    icon: 'Cpu',
    sortOrder: 4,
  },
  {
    code: 'DRILL',
    name: 'سوراخکاری',
    description: 'سوراخکاری افقی و عمودی اتصالات الیت (Minifix)، رولپلاک چوبی و طبقات',
    color: '#0d9488',
    icon: 'Drill',
    sortOrder: 5,
  },
  {
    code: 'MITER',
    name: 'فارسی‌بر',
    description: 'برش زاویه‌دار فارسی‌بر ۴۵ درجه، تاج، پاخور، زیرچراغ و فیتینگ‌ها',
    color: '#ea580c',
    icon: 'Triangle',
    sortOrder: 6,
  },
  {
    code: 'SANDING',
    name: 'سنباده',
    description: 'سنباده زبر و نرم، خواب چوب و آماده‌سازی زیرکار رنگ و وکیوم',
    color: '#db2777',
    icon: 'Sparkles',
    sortOrder: 6,
  },
  {
    code: 'GLUE',
    name: 'چسب وکیوم',
    description: 'پاشش چسب حرارتی پایه آب و آماده‌سازی زیرکار قطعات ممبران پیش از پرس وکیوم',
    color: '#0ea5e9',
    icon: 'Sparkles',
    sortOrder: 7,
  },
  {
    code: 'VACUUM',
    name: 'وکیوم',
    description: 'روکش‌کشی پی‌وی‌سی و ممبران با دستگاه پرس وکیوم',
    color: '#6366f1',
    icon: 'Shield',
    sortOrder: 8,
  },
  {
    code: 'TRIM',
    name: 'برش نهایی / تریم',
    description: 'برش نهایی، تریم لبه‌ها و اندازه‌گذاری دقیق پس از پرس وکیوم یا روکش',
    color: '#f59e0b',
    icon: 'Scissors',
    sortOrder: 9,
  },
  {
    code: 'PAINT',
    name: 'رنگ',
    description: 'پاشش رنگ پلی‌استر، پلی‌اورتان، بتونه‌کاری، سیلر و کیلر',
    color: '#d97706',
    icon: 'Paintbrush',
    sortOrder: 9,
  },
  {
    code: 'GLASS',
    name: 'شیشه و آلومینیوم',
    description: 'برش، ابزارزنی و مونتاژ شیشه، آینه و قاب‌های آلومینیومی درب و ویترین',
    color: '#06b6d4',
    icon: 'Layers',
    sortOrder: 9,
  },
  {
    code: 'ASSM',
    name: 'مونتاژ',
    description: 'مونتاژ یونیت‌های بدنه با پیچ/الیت، رگلاژ، جاانداختن ریل، جک، لولا و کشو',
    color: '#0891b2',
    icon: 'Wrench',
    sortOrder: 10,
  },
  {
    code: 'QC_PACK',
    name: 'کنترل کیفیت',
    description: 'بازرسی ابعاد نهایی، رگلاژ، عدم لب‌پریدگی، بسته‌بندی فوم و نایلون حباب‌دار',
    color: '#059669',
    icon: 'PackageCheck',
    sortOrder: 11,
  },
  {
    code: 'LOAD',
    name: 'بارگیری',
    description: 'بارچینی در ناوگان حمل، صدور حواله خروج و تحویل به سرپرست نصب پروژه',
    color: '#2563eb',
    icon: 'Truck',
    sortOrder: 12,
  },
] as const;

const PAUSED_ORDER_ERROR_MESSAGE =
  'این سفارش متوقف شده است؛ تا فعال‌سازی دوباره امکان ثبت کار نیست';

const CNC_OP_BLOCKER_CODES = new Set([
  'CNC_DEPTH_UNSET',
  'DEPTH_EXCEEDS_THICKNESS',
  'CNC_DEPTH_NOT_TECH_APPROVED',
  'CNC_TOOL_UNSET',
  'MACHINE_PROFILE_UNCONFIRMED',
  'CNC_APPROVER_MISSING',
  'CNC_VERSION_MISMATCH',
  'CNC_APPROVAL_STALE',
]);

export function normalizeStationCode(code?: string | null): string {
  return normalizeRegistryStationCode(code);
}

function mergeInitialMaterialsPreservingLockedNesting(
  existing: unknown,
  incoming: unknown,
): unknown {
  if (incoming === undefined) return existing;
  if (
    incoming &&
    typeof incoming === 'object' &&
    !Array.isArray(incoming) &&
    existing &&
    typeof existing === 'object' &&
    !Array.isArray(existing)
  ) {
    const incomingObj = incoming as Record<string, unknown>;
    const existingObj = existing as Record<string, unknown>;
    if (
      !Object.prototype.hasOwnProperty.call(incomingObj, 'lockedNestingPlan') &&
      existingObj.lockedNestingPlan !== undefined
    ) {
      return {
        ...incomingObj,
        lockedNestingPlan: existingObj.lockedNestingPlan,
      };
    }
  }
  return incoming;
}

export interface StationIncomingReviewState {
  id: string;
  orderId: string;
  stationCode: string;
  previousStationCode: string;
  action: 'APPROVE_ALL' | 'APPROVE_SELECTED' | 'REJECT_SELECTED';
  approvedPieceKeys: string[];
  rejectedPieceKeys: string[];
  totalPiecesAtReview: number;
  defectReason?: string | null;
  defectNotes?: string | null;
  operatorName: string;
  operatorUserId?: string | null;
  reviewedAt: string;
  isEdited: boolean;
  editCount: number;
}

@Injectable()
export class WoodIndustryService implements OnModuleInit {
  private readonly logger = new Logger(WoodIndustryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly posting: PostingService,
    private readonly events: EventsGateway,
    private readonly inventoryOperation: InventoryOperationService,
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly smsSender?: SmsSender,
    @Optional() private readonly afterSales?: AfterSalesService,
  ) {}

  async onModuleInit() {
    if (isPreviewReadOnly() || process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return;
    try {
      await this.ensureDefaultWorkstations();
      await this.ensureDefaultExperimentalMaterials();
      await this.ensureKardoBuiltInSampleTemplates();
    } catch (err) {
      this.logger.warn(
        `Could not ensure default workstations/materials/templates on startup: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  private async getOrderChatGroupsForUser(
    userId: string | undefined,
    orderIds: string[],
  ): Promise<Map<string, { id: string; channelId: string; name: string }>> {
    const map = new Map<string, { id: string; channelId: string; name: string }>();
    if (!userId || !orderIds.length || typeof (this.prisma as any).chatGroup?.findMany !== 'function') {
      return map;
    }
    const groups = await (this.prisma as any).chatGroup.findMany({
      where: {
        productionOrderId: { in: orderIds },
        members: { some: { userId } },
      },
      select: { id: true, name: true, productionOrderId: true },
    });
    for (const g of groups ?? []) {
      if (g?.productionOrderId) {
        map.set(g.productionOrderId, {
          id: g.id,
          channelId: `group:${g.id}`,
          name: g.name,
        });
      }
    }
    return map;
  }

  async ensureOrderProjectGroup(orderId: string, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      select: { id: true, status: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
    if (order.status === 'DRAFT') {
      throw new BadRequestException('گروه پروژه پس از ورود سفارش به خط تولید ساخته می‌شود.');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException('برای سفارش ابطال‌شده گروه پروژه ساخته نمی‌شود.');
    }
    if (!this.notifications) {
      throw new BadRequestException('سرویس پیام‌رسان در دسترس نیست.');
    }
    return this.notifications.ensureOrderProjectGroup(orderId, {
      actorUserId: currentUser?.userId ?? currentUser?.id ?? null,
    });
  }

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
  private runInTx<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    const p = this.prisma as any;
    return typeof p.$transaction === 'function' ? p.$transaction(fn) : fn(this.prisma);
  }

  async getCuttingList(productionOrderId: string) {
    const items = await this.prisma.cuttingListItem.findMany({
      where: { productionOrderId },
      orderBy: { createdAt: 'asc' },
      include: {
        productionOrder: {
          select: {
            id: true,
            code: true,
            customerName: true,
            projectTitle: true,
            lastPieceNumber: true,
            customRoute: true,
            product: { select: { name: true } },
          },
        },
      },
    });
    const sumQty = items.reduce((s, item) => s + Math.max(1, item.quantity || 1), 0);
    const lastPieceNumber = items[0]?.productionOrder?.lastPieceNumber ?? 0;
    const totalOrderPieces = lastPieceNumber > 0 ? lastPieceNumber : sumQty;
    return items.map((item) => {
      const resolved = resolvePieceRoute(item.productionOrder?.customRoute, item);
      return {
        ...item,
        totalOrderPieces,
        customWorkflowSteps: resolved.route,
        skippedStations: resolved.skippedStations,
        requiresCnc: resolved.cnc.requiresCnc,
        cncReasons: resolved.cnc.reasons,
        hasEdgeBanding: resolved.hasEdgeBanding,
      };
    });
  }

  private async allocatePartCodes(db: Pick<Prisma.TransactionClient, '$queryRaw'>, count: number) {
    if (!count) return [];
    const rows = await db.$queryRaw<{ code: string }[]>`SELECT nextval('workshop_piece_code_seq')::text AS code FROM generate_series(1, ${count}::integer)`;
    return rows.map(row => row.code);
  }

  /**
   * تخصیص اتمی شماره قطعات پیاپی در سطح سفارش (`001..N`) و کد ردیف (`-R01..`)
   * برای سفارش‌هایی که کد ۶کاراکتری جدید دارند.
   */
  private async allocateOrderPiecesAndRows(
    tx: Pick<Prisma.TransactionClient, '$queryRaw' | 'cuttingListItem'>,
    order: { id: string; code: string },
    rowQuantities: number[],
  ): Promise<
    Array<{
      rowBarcode: string;
      orderCode: string;
      pieceStartSeq: number;
      pieceEndSeq: number;
      pieceBarcodes: string[];
    }>
  > {
    if (!rowQuantities.length) return [];
    const totalPieces = rowQuantities.reduce((sum, q) => sum + Math.max(1, q), 0);
    const updatedRows = await tx.$queryRaw<{ lastPieceNumber: number }[]>`
      UPDATE "ProductionOrder"
      SET "lastPieceNumber" = "lastPieceNumber" + ${totalPieces}::integer
      WHERE id = ${order.id}
      RETURNING "lastPieceNumber"
    `;
    if (!updatedRows.length || updatedRows[0]?.lastPieceNumber == null) {
      throw new NotFoundException('سفارش تولید یافت نشد.');
    }
    const endSeq = Number(updatedRows[0].lastPieceNumber);
    let cursor = endSeq - totalPieces + 1;

    const existingItems = (tx as any).cuttingListItem?.findMany
      ? await tx.cuttingListItem.findMany({
          where: { productionOrderId: order.id },
          select: { barcode: true },
        })
      : [];
    let maxRowNo = 0;
    const escapedCode = order.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const rowRe = new RegExp(`^${escapedCode}-R(\\d+)$`, 'i');
    for (const item of existingItems) {
      const m = String(item?.barcode || '').match(rowRe);
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxRowNo) maxRowNo = n;
      }
    }
    let nextRowNo = Math.max(maxRowNo, existingItems.length) + 1;

    return rowQuantities.map((rawQty) => {
      const qty = Math.max(1, rawQty);
      const pieceStartSeq = cursor;
      const pieceEndSeq = cursor + qty - 1;
      cursor += qty;
      const pieceBarcodes = Array.from({ length: qty }, (_, idx) =>
        partLabelCode(order.code, pieceStartSeq + idx),
      );
      return {
        rowBarcode: cuttingRowBarcode(order.code, nextRowNo++),
        orderCode: order.code,
        pieceStartSeq,
        pieceEndSeq,
        pieceBarcodes,
      };
    });
  }

  async addCuttingItem(dto: AddCuttingItemDto) {
    const qty = dto.quantity ?? 1;
    if (!Number.isSafeInteger(qty) || qty < 1 || !(dto.lengthMm > 0 && dto.widthMm > 0)) {
      throw new BadRequestException('ابعاد قطعه باید مثبت و تعداد آن عدد صحیح مثبت باشد.');
    }

    const sanitizedDto: AddCuttingItemDto = dto.designSnapshot
      ? {
          ...dto,
          designSnapshot: this.sanitizeClientDesignSnapshot(dto.designSnapshot),
        }
      : dto;

    return this.runInTx(async (tx) => {
      const order = await tx.productionOrder.findUnique({ where: { id: sanitizedDto.productionOrderId } });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

      const hasOrderOrPieceRoute =
        (Array.isArray(order.customRoute) && order.customRoute.length > 0) ||
        this.hasExplicitPieceRoute(sanitizedDto);
      const initialStation = hasOrderOrPieceRoute
        ? getPieceInitialStation(order.customRoute, sanitizedDto)
        : null;

      if (isNewOrderCode(order.code)) {
        const [alloc] = await this.allocateOrderPiecesAndRows(tx, order, [qty]);
        const createdItem = await tx.cuttingListItem.create({
          data: {
            productionOrderId: sanitizedDto.productionOrderId,
            ...this.buildCuttingRow(sanitizedDto, alloc.rowBarcode, initialStation, alloc, order.customRoute),
          },
        });
        await this.seedInitialAssemblyBindingsInTx(tx, order.id, [createdItem]);
        return createdItem;
      }

      const [barcode] = await this.allocatePartCodes(tx, 1);
      const createdItem = await tx.cuttingListItem.create({ data: {
        productionOrderId: sanitizedDto.productionOrderId, ...this.buildCuttingRow(sanitizedDto, barcode, initialStation, undefined, order.customRoute),
      } });
      await this.seedInitialAssemblyBindingsInTx(tx, order.id, [createdItem]);
      return createdItem;
    });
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

    const isStudioSnapshot = Boolean(
      (snapshot.studioRowId || snapshot.studioRowEngineeringHash) &&
        !snapshot.templateCode &&
        !snapshot.templateVersion &&
        !snapshot.readiness,
    );
    if (
      isStudioSnapshot ||
      (!snapshot.templateCode &&
        !snapshot.templateVersion &&
        !snapshot.partKey &&
        !snapshot.cncOps &&
        !snapshot.readiness &&
        (snapshot.studioRowId ||
          snapshot.studioRowEngineeringHash ||
          snapshot.staveMeta ||
          snapshot.seamPartitionMeta ||
          snapshot.assemblySpec ||
          snapshot.slotCouplings))
    ) {
      return { isLibraryPart: false, ready: true, blockers: [] };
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
      const opId = this.resolveCncOpId(op);
      const opLabel = String(op?.label || opId);
      const depth = typeof op?.depthMm === 'number' ? op.depthMm : null;
      const isOperatorDefined =
        op?.operatorDefinedParams === true && op?.depthSource === 'TECH_APPROVED';

      if (depth !== null) {
        if (!Number.isFinite(depth) || !(depth > 0)) {
          pushBlocker('CNC_DEPTH_UNSET', `عمق «${opLabel}» تأیید نشده است.`, partKey, opId);
        } else if (thicknessMm > 0 && op?.type !== 'PROFILE' && depth >= thicknessMm) {
          pushBlocker(
            'DEPTH_EXCEEDS_THICKNESS',
            `عمق «${opLabel}» (${depth} mm) از ضخامت قطعه (${thicknessMm} mm) بیشتر یا مساوی است.`,
            partKey,
            opId,
          );
        }
      } else if (!isOperatorDefined) {
        pushBlocker('CNC_DEPTH_UNSET', `عمق «${opLabel}» تأیید نشده است.`, partKey, opId);
      }

      if (op?.depthSource !== 'TECH_APPROVED') {
        pushBlocker(
          'CNC_DEPTH_NOT_TECH_APPROVED',
          `منبع عمق «${opLabel}» توسط مسئول فنی تأیید نشده است (${String(op?.depthSource || 'UNSET')}).`,
          partKey,
          opId,
        );
      }

      if (!isOperatorDefined && (typeof op?.toolFamily !== 'string' || !op.toolFamily.trim())) {
        pushBlocker('CNC_TOOL_UNSET', `خانوادهٔ ابزار برای «${opLabel}» تعیین نشده است.`, partKey, opId);
      }

      const machineProfileOptional =
        op?.machineProfileOptional === true && op?.depthSource === 'TECH_APPROVED';
      if (
        !machineProfileOptional &&
        (typeof op?.machineProfileId !== 'string' || !op.machineProfileId.trim())
      ) {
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

  private resolveCncOpId(op: any, fallback = 'cnc-op'): string {
    const raw = op?.id ?? op?.opId;
    return typeof raw === 'string' && raw.trim() ? raw.trim() : fallback;
  }

  private hasNonEmptyCncOps(item: { designSnapshot?: unknown }): boolean {
    const snap = item?.designSnapshot as any;
    return Boolean(
      snap && typeof snap === 'object' && Array.isArray(snap.cncOps) && snap.cncOps.length > 0,
    );
  }

  private countCncPendingApprovalItems(
    items: Array<{ partName?: string; thicknessMm?: number; designSnapshot?: unknown }>,
  ): number {
    let count = 0;
    for (const item of items || []) {
      if (!this.hasNonEmptyCncOps(item)) continue;
      const check = this.evaluateCncSnapshotReadiness(item);
      if (!check.ready) count += 1;
    }
    return count;
  }

  private recomputeSnapshotReadiness(
    partName: string | undefined,
    thicknessMm: number,
    rawSnapshot: Record<string, unknown>,
    options?: { recomputeOpBlockers?: boolean },
  ) {
    const existingReadiness = (rawSnapshot as any).readiness || {};
    const existingIssues = Array.isArray(existingReadiness.issues) ? existingReadiness.issues : [];

    let snapshotForEval: Record<string, unknown> = rawSnapshot;
    let nextDesign: 'DESIGN_READY' | 'BLOCKED' =
      existingReadiness.design === 'BLOCKED' ? 'BLOCKED' : 'DESIGN_READY';

    if (options?.recomputeOpBlockers) {
      const preservedIssues = existingIssues.filter(
        (i: any) => !(i?.severity === 'blocker' && CNC_OP_BLOCKER_CODES.has(String(i?.code || ''))),
      );
      if (
        nextDesign === 'BLOCKED' &&
        existingIssues.some((i: any) => i?.code === 'DEPTH_EXCEEDS_THICKNESS') &&
        !preservedIssues.some((i: any) => i?.severity === 'blocker')
      ) {
        nextDesign = 'DESIGN_READY';
      }
      snapshotForEval = {
        ...rawSnapshot,
        readiness: {
          ...existingReadiness,
          design: nextDesign,
          issues: preservedIssues,
        },
      };
    }

    const check = this.evaluateCncSnapshotReadiness({
      partName,
      thicknessMm,
      designSnapshot: snapshotForEval,
    });

    const nonBlockerIssues = existingIssues.filter((i: any) => i?.severity !== 'blocker');
    const mergedIssues = [
      ...nonBlockerIssues,
      ...check.blockers.map((b) => ({ ...b, severity: 'blocker' })),
    ];

    return {
      check,
      snapshot: {
        ...rawSnapshot,
        readiness: {
          design: nextDesign,
          production: check.ready ? 'PRODUCTION_READY' : 'DESIGN_READY',
          issues: mergedIssues,
        },
      },
    };
  }

  /**
   * پاک‌سازی ضدجعل برای عملیات CNC ارسالی از سمت کلاینت:
   * هرگونه ادعای `TECH_APPROVED`، نام/زمان تأییدکننده، نسخه تأییدشده یا پروفایل دستگاه حذف می‌شود
   * تا فقط مسیر `approveOrderCnc` (مدیر/ادمین) مجاز به صدور تأیید فنی باشد.
   */
  private sanitizeClientCncOps(rawOps: unknown[]): unknown[] {
    return rawOps.map((op) => {
      if (!op || typeof op !== 'object' || Array.isArray(op)) {
        return op;
      }
      const nextOp: Record<string, unknown> = { ...(op as Record<string, unknown>) };
      const rawDepthSource = String(nextOp.depthSource ?? '').trim().toUpperCase();
      if (rawDepthSource === 'TECH_APPROVED' || rawDepthSource === 'PRODUCTION_READY') {
        const hasPositiveDepth =
          typeof nextOp.depthMm === 'number' &&
          Number.isFinite(nextOp.depthMm) &&
          nextOp.depthMm > 0;
        nextOp.depthSource = hasPositiveDepth ? 'SUGGESTED' : 'UNSET';
      }
      delete nextOp.approvedBy;
      delete nextOp.approvedAt;
      delete nextOp.approvedVersion;
      delete nextOp.machineProfileId;
      delete nextOp.machineProfileOptional;
      delete nextOp.operatorDefinedParams;
      delete nextOp.requiresApproval;
      return nextOp;
    });
  }

  private sanitizeClientDesignSnapshot(rawSnapshot: Record<string, unknown>): Record<string, unknown> {
    if (!rawSnapshot || typeof rawSnapshot !== 'object' || Array.isArray(rawSnapshot)) {
      return rawSnapshot;
    }
    const sanitized = JSON.parse(JSON.stringify(rawSnapshot)) as Record<string, unknown>;
    if (Array.isArray(sanitized.cncOps)) {
      sanitized.cncOps = this.sanitizeClientCncOps(sanitized.cncOps);
    }
    if (sanitized.readiness && typeof sanitized.readiness === 'object' && !Array.isArray(sanitized.readiness)) {
      const nextReadiness = { ...(sanitized.readiness as Record<string, unknown>) };
      const prodStatus = String(nextReadiness.production ?? '').trim().toUpperCase();
      if (prodStatus === 'PRODUCTION_READY' || prodStatus === 'TECH_APPROVED') {
        nextReadiness.production = 'DESIGN_READY';
      }
      sanitized.readiness = nextReadiness;
    }
    return sanitized;
  }

  private async getStoredCurrencyUnit(): Promise<CurrencyUnit> {
    try {
      const settings = await (this.prisma as any).shopSettings?.findUnique?.({
        where: { id: 'singleton' },
        select: { storedUnit: true },
      });
      return settings?.storedUnit === 'TOMAN' ? 'TOMAN' : 'RIAL';
    } catch {
      return 'RIAL';
    }
  }

  private resolveCuttingItemEdgePerimeterMm(item: {
    lengthMm: number;
    widthMm: number;
    edgeL1?: string | null;
    edgeL2?: string | null;
    edgeW1?: string | null;
    edgeW2?: string | null;
    designSnapshot?: unknown;
  }): number {
    const snap =
      item.designSnapshot &&
      typeof item.designSnapshot === 'object' &&
      !Array.isArray(item.designSnapshot)
        ? (item.designSnapshot as Record<string, any>)
        : null;

    if (
      snap &&
      typeof snap.totalEdgeBandLengthMm === 'number' &&
      Number.isFinite(snap.totalEdgeBandLengthMm) &&
      snap.totalEdgeBandLengthMm > 0
    ) {
      return snap.totalEdgeBandLengthMm;
    }

    if (snap && Array.isArray(snap.polygonEdgeSpecs) && snap.polygonEdgeSpecs.length > 0) {
      let polyTotal = 0;
      for (const edge of snap.polygonEdgeSpecs) {
        if (!edge || typeof edge !== 'object') continue;
        const thickness = Number((edge as any).edgeBandMm ?? (edge as any).edgeBandThicknessMm);
        const len = Number((edge as any).lengthMm);
        if (Number.isFinite(thickness) && thickness > 0 && Number.isFinite(len) && len > 0) {
          polyTotal += len;
        }
      }
      if (polyTotal > 0) {
        return polyTotal;
      }
      if (!item.edgeL1 && !item.edgeL2 && !item.edgeW1 && !item.edgeW2) {
        return 0;
      }
    }

    let edgePerimeter = 0;
    if (item.edgeL1 && item.edgeL1 !== 'بدون نوار') edgePerimeter += item.lengthMm;
    if (item.edgeL2 && item.edgeL2 !== 'بدون نوار') edgePerimeter += item.lengthMm;
    if (item.edgeW1 && item.edgeW1 !== 'بدون نوار') edgePerimeter += item.widthMm;
    if (item.edgeW2 && item.edgeW2 !== 'بدون نوار') edgePerimeter += item.widthMm;
    return edgePerimeter;
  }

  private formatCuttingItemEdgesLabel(part: {
    edgeL1?: string | null;
    edgeL2?: string | null;
    edgeW1?: string | null;
    edgeW2?: string | null;
    designSnapshot?: unknown;
  }): string {
    const hasRectEdges = Boolean(part.edgeL1 || part.edgeL2 || part.edgeW1 || part.edgeW2);
    const snap =
      part.designSnapshot &&
      typeof part.designSnapshot === 'object' &&
      !Array.isArray(part.designSnapshot)
        ? (part.designSnapshot as Record<string, any>)
        : null;

    if (!hasRectEdges && snap) {
      const specs = Array.isArray(snap.polygonEdgeSpecs) ? snap.polygonEdgeSpecs : [];
      const banded = specs.filter(
        (e) =>
          e &&
          typeof e === 'object' &&
          Number((e as any).edgeBandMm ?? (e as any).edgeBandThicknessMm) > 0,
      );
      const totalMm =
        typeof snap.totalEdgeBandLengthMm === 'number' &&
        Number.isFinite(snap.totalEdgeBandLengthMm) &&
        snap.totalEdgeBandLengthMm > 0
          ? snap.totalEdgeBandLengthMm
          : banded.reduce((s, e) => s + (Number((e as any).lengthMm) || 0), 0);
      if (banded.length > 0 || totalMm > 0) {
        const edgeCount = banded.length > 0 ? banded.length : specs.length;
        return `چندضلعی: ${edgeCount} لبه (${Math.round(totalMm)}mm)`;
      }
    }

    return `L1: ${part.edgeL1 || 'بدون نوار'} | L2: ${part.edgeL2 || 'بدون نوار'} | W1: ${part.edgeW1 || 'بدون نوار'} | W2: ${part.edgeW2 || 'بدون نوار'}`;
  }

  private hasExplicitPieceRoute(part: any): boolean {
    if (!part || typeof part !== 'object') return false;
    if (Array.isArray(part.customWorkflowSteps) && part.customWorkflowSteps.length > 0) return true;
    if (typeof part.routeProfile === 'string' && part.routeProfile.trim().length > 0) return true;
    if (part.route && typeof part.route === 'object') {
      if (Array.isArray(part.route.steps) && part.route.steps.length > 0) return true;
      if (Array.isArray(part.route.stations) && part.route.stations.length > 0) return true;
      if (typeof part.route.profile === 'string' && part.route.profile.trim().length > 0) return true;
    }
    const snap = part.designSnapshot;
    if (snap && typeof snap === 'object' && !Array.isArray(snap)) {
      if (Array.isArray(snap.customWorkflowSteps) && snap.customWorkflowSteps.length > 0) return true;
      if (snap.route && typeof snap.route === 'object') {
        if (Array.isArray(snap.route.steps) && snap.route.steps.length > 0) return true;
        if (Array.isArray(snap.route.stations) && snap.route.stations.length > 0) return true;
        if (typeof snap.route.profile === 'string' && snap.route.profile.trim().length > 0) return true;
      }
    }
    return false;
  }

  private buildCuttingRow(
    dto: Omit<AddCuttingItemDto, 'productionOrderId'>,
    barcode: string,
    initialStation: string | null,
    pieceAllocation?: {
      orderCode: string;
      pieceStartSeq: number;
      pieceEndSeq: number;
      pieceBarcodes: string[];
    },
    orderCustomRoute?: string[],
  ) {
    const totalQty = dto.quantity ?? 1;
    // Incoming cutting rows are already sized. Validate without applying allowances again.
    if (!Number.isSafeInteger(totalQty) || totalQty < 1 ||
        !validDimensions({ widthMm: Number(dto.widthMm), heightMm: Number(dto.lengthMm) })) {
      throw new BadRequestException('ابعاد قطعه باید مثبت و تعداد آن عدد صحیح مثبت باشد.');
    }

    let normalizedSnapshot: Record<string, unknown> | undefined = undefined;
    if (dto.designSnapshot && typeof dto.designSnapshot === 'object') {
      const sanitizedSnapshot = this.sanitizeClientDesignSnapshot(dto.designSnapshot);
      const isStudioSnapshot = Boolean(
        (sanitizedSnapshot.studioRowId || sanitizedSnapshot.studioRowEngineeringHash) &&
          !sanitizedSnapshot.templateCode &&
          !sanitizedSnapshot.templateVersion &&
          !sanitizedSnapshot.readiness,
      );
      const isLibrarySnapshot =
        !isStudioSnapshot &&
        Boolean(
          sanitizedSnapshot.templateCode ||
          sanitizedSnapshot.templateVersion ||
          sanitizedSnapshot.partKey ||
          sanitizedSnapshot.cncOps ||
          sanitizedSnapshot.readiness,
        );
      normalizedSnapshot = isLibrarySnapshot
        ? this.recomputeSnapshotReadiness(
            dto.partName,
            dto.thicknessMm ? Number(dto.thicknessMm) : 16,
            sanitizedSnapshot,
          ).snapshot
        : sanitizedSnapshot;
    }

    const dtoAny = dto as unknown as Record<string, unknown>;
    const doorMetaParams: Record<string, unknown> = {};
    const copyIfStr = (key: string) => {
      const v = dtoAny[key];
      if (typeof v === 'string' && v.trim()) doorMetaParams[key] = v.trim();
    };
    copyIfStr('itemKind');
    copyIfStr('doorModelCode');
    copyIfStr('ralCode');
    copyIfStr('ralNameFa');
    copyIfStr('colorHex');
    copyIfStr('colorAssignMode');
    copyIfStr('hingeSide');
    copyIfStr('steelStrip');
    copyIfStr('liner');
    copyIfStr('miter');
    if (typeof dtoAny.hingeCount === 'number' && Number.isFinite(dtoAny.hingeCount)) {
      doorMetaParams.hingeCount = dtoAny.hingeCount;
    }
    if (typeof dtoAny.hasHingeHoles === 'boolean') {
      doorMetaParams.hasHingeHoles = dtoAny.hasHingeHoles;
    }
    if (typeof dtoAny.cncOversizeMm === 'number' && Number.isFinite(dtoAny.cncOversizeMm)) {
      doorMetaParams.cncOversizeMm = dtoAny.cncOversizeMm;
    }
    if (dtoAny.doorControlSpecs && typeof dtoAny.doorControlSpecs === 'object' && !Array.isArray(dtoAny.doorControlSpecs)) {
      const specs = dtoAny.doorControlSpecs as Record<string, unknown>;
      for (const specKey of [
        'finishType',
        'glassPattern',
        'slatPattern',
        'columnFlower',
        'crownPlinth',
        'stripedPattern',
        'packaging',
      ]) {
        const sv = specs[specKey];
        if (typeof sv === 'string' && sv.trim()) {
          doorMetaParams[specKey] = sv.trim();
        }
      }
    }
    if (Object.keys(doorMetaParams).length > 0) {
      const baseSnap = normalizedSnapshot ?? {};
      const existingParams =
        baseSnap.params && typeof baseSnap.params === 'object' && !Array.isArray(baseSnap.params)
          ? (baseSnap.params as Record<string, unknown>)
          : {};
      const existingMat =
        baseSnap.material && typeof baseSnap.material === 'object' && !Array.isArray(baseSnap.material)
          ? (baseSnap.material as Record<string, unknown>)
          : undefined;
      normalizedSnapshot = {
        ...baseSnap,
        params: {
          ...existingParams,
          ...doorMetaParams,
        },
        ...(existingMat && typeof doorMetaParams.colorHex === 'string'
          ? {
              material: {
                ...existingMat,
                displayColor: doorMetaParams.colorHex,
              },
            }
          : {}),
      };
    }

    const edgeL1 = dto.edgeL1 ?? dto.edgeTop;
    const edgeL2 = dto.edgeL2 ?? dto.edgeBottom;
    const edgeW1 = dto.edgeW1 ?? dto.edgeLeft;
    const edgeW2 = dto.edgeW2 ?? dto.edgeRight;

    const resolvedRoute = resolvePieceRoute(orderCustomRoute, {
      ...dto,
      edgeL1,
      edgeL2,
      edgeW1,
      edgeW2,
      designSnapshot: normalizedSnapshot,
    });
    const hasExplicitRouteContext =
      (Array.isArray(orderCustomRoute) && orderCustomRoute.length > 0) ||
      this.hasExplicitPieceRoute({ ...dto, designSnapshot: normalizedSnapshot });
    const effectiveInitialStation = hasExplicitRouteContext
      ? (resolvedRoute.route[0] ?? initialStation ?? null)
      : initialStation;

    if (normalizedSnapshot) {
      normalizedSnapshot = {
        ...normalizedSnapshot,
        customWorkflowSteps: resolvedRoute.route,
      };
      const existingRoute = (normalizedSnapshot as any).route;
      if (existingRoute && typeof existingRoute === 'object' && !Array.isArray(existingRoute)) {
        const cleanedSteps = Array.isArray(existingRoute.steps)
          ? existingRoute.steps.filter((step: any) => {
              const code = normalizeStationCode(
                typeof step === 'string'
                  ? step
                  : (step?.stationCode ?? step?.station ?? step?.code ?? step?.stage),
              );
              if (code === 'EDGE' && !resolvedRoute.hasEdgeBanding) return false;
              if (code === 'CNC' && !resolvedRoute.cnc.requiresCnc) return false;
              return true;
            })
          : undefined;
        normalizedSnapshot = {
          ...normalizedSnapshot,
          route: {
            ...existingRoute,
            ...(cleanedSteps !== undefined ? { steps: cleanedSteps } : {}),
            resolvedSteps: resolvedRoute.route,
            skippedStations: resolvedRoute.skippedStations,
          },
        };
      }
    }

    if (dtoAny.assemblySpec && typeof dtoAny.assemblySpec === 'object' && !Array.isArray(dtoAny.assemblySpec)) {
      const baseSnap = normalizedSnapshot ?? {};
      normalizedSnapshot = {
        ...baseSnap,
        assemblySpec: dtoAny.assemblySpec as Record<string, unknown>,
      };
    }

    const partKind: 'COMPONENT' | 'SUB_ASSEMBLY' =
      dtoAny.partKind === 'SUB_ASSEMBLY' ? 'SUB_ASSEMBLY' : 'COMPONENT';
    const materialRole =
      dtoAny.materialRole === 'VISIBLE_FACADE' ||
      dtoAny.materialRole === 'HIDDEN_SUBSTRUCTURE' ||
      dtoAny.materialRole === 'LAMINATION_CORE'
        ? dtoAny.materialRole
        : null;
    const sheetNestable =
      typeof dtoAny.sheetNestable === 'boolean'
        ? dtoAny.sheetNestable
        : partKind !== 'SUB_ASSEMBLY';
    const materialCostExempt =
      typeof dtoAny.materialCostExempt === 'boolean'
        ? dtoAny.materialCostExempt
        : partKind === 'SUB_ASSEMBLY';
    const replacesPieceBarcode =
      typeof dtoAny.replacesPieceBarcode === 'string' && dtoAny.replacesPieceBarcode.trim()
        ? dtoAny.replacesPieceBarcode.trim()
        : null;
    const partIdKey =
      typeof dtoAny.partIdKey === 'string' && dtoAny.partIdKey.trim()
        ? dtoAny.partIdKey.trim()
        : null;
    const studioRowId =
      typeof dtoAny.studioRowId === 'string' && dtoAny.studioRowId.trim()
        ? dtoAny.studioRowId.trim()
        : null;
    const initialPieceStatus =
      partKind === 'SUB_ASSEMBLY' &&
      normalizeStationCode(effectiveInitialStation) === 'ASSM'
        ? 'WAITING_COMPONENTS'
        : 'PENDING';

    const pieces = [];
    for (let i = 1; i <= totalQty; i++) {
      const pieceBarcode = pieceAllocation
        ? pieceAllocation.pieceBarcodes[i - 1]
        : `${barcode}-${i}`;
      const orderPieceSeq = pieceAllocation
        ? pieceAllocation.pieceStartSeq + i - 1
        : undefined;
      pieces.push({
        index: i,
        ...(orderPieceSeq !== undefined ? { orderPieceSeq } : {}),
        pieceBarcode,
        currentStationCode: effectiveInitialStation,
        status: initialPieceStatus,
        completedStations: [],
        customWorkflowSteps: resolvedRoute.route,
        ...(resolvedRoute.preserveExplicitOrder ? { preserveExplicitOrder: true } : {}),
        ...(resolvedRoute.profile ? { routeProfile: resolvedRoute.profile } : {}),
        requiresCnc: resolvedRoute.cnc.requiresCnc,
        cncReasons: resolvedRoute.cnc.reasons,
        hasEdgeBanding: resolvedRoute.hasEdgeBanding,
        skippedStations: resolvedRoute.skippedStations,
        ...(replacesPieceBarcode ? { replacesPieceBarcode } : {}),
        defectReason: null,
        defectNotes: null,
        disposition: null,
        updatedAt: new Date().toISOString(),
      });
    }

    return {
        partName: dto.partName,
        materialType: dto.materialType,
        lengthMm: Number(dto.lengthMm),
        widthMm: Number(dto.widthMm),
        thicknessMm: dto.thicknessMm ? Number(dto.thicknessMm) : 16,
        quantity: totalQty,
        grainDirection: dto.grainDirection || 'NONE',
        edgeL1,
        edgeL2,
        edgeW1,
        edgeW2,
        barcode,
        ...(pieceAllocation
          ? {
              pieceStartSeq: pieceAllocation.pieceStartSeq,
              pieceEndSeq: pieceAllocation.pieceEndSeq,
              pieceBarcodes: pieceAllocation.pieceBarcodes,
            }
          : {}),
        notes: dto.notes,
        designSnapshot: (normalizedSnapshot ?? undefined) as Prisma.InputJsonValue | undefined,
        status: initialPieceStatus,
        currentStationCode: effectiveInitialStation,
        pieceStatuses: pieces as unknown as Prisma.InputJsonValue,
        partKind,
        materialRole,
        sheetNestable,
        materialCostExempt,
        replacesPieceBarcode,
        partIdKey,
        ...(studioRowId ? { studioRowId } : {}),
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
    return this.runInTx(async (tx) => {
      const order = await tx.productionOrder.findUnique({ where: { id: dto.productionOrderId } });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

      const normalizedType = (dto.itemType || 'PROFILE').trim().toUpperCase();
      const isGlass = normalizedType === 'GLASS';

      let barcode: string;
      if (isNewOrderCode(order.code)) {
        if ((tx as any).$queryRaw) {
          await tx.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${order.id} FOR UPDATE`;
        }
        const existingRows = (tx as any).woodOrderProfile?.findMany
          ? await tx.woodOrderProfile.findMany({
              where: { productionOrderId: order.id },
              select: { barcode: true, itemType: true },
            })
          : [];
        const sameTypeRows = existingRows.filter((row: { itemType?: string | null }) =>
          isGlass
            ? String(row.itemType || '').trim().toUpperCase() === 'GLASS'
            : String(row.itemType || '').trim().toUpperCase() !== 'GLASS',
        );
        const tag = isGlass ? 'G' : 'P';
        const escaped = order.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`^${escaped}-${tag}(\\d+)$`, 'i');
        let maxSeq = 0;
        for (const row of sameTypeRows) {
          const m = String(row.barcode || '').match(re);
          if (m) {
            const n = Number(m[1]);
            if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
          }
        }
        const fallbackCount =
          !existingRows.length && (tx as any).woodOrderProfile?.count
            ? await tx.woodOrderProfile.count({
                where: {
                  productionOrderId: order.id,
                  itemType: isGlass ? 'GLASS' : { not: 'GLASS' },
                },
              })
            : 0;
        const nextSeq = Math.max(maxSeq, sameTypeRows.length, fallbackCount) + 1;
        barcode = orderAccessoryBarcode(
          order.code,
          isGlass ? 'GLASS' : 'PROFILE',
          nextSeq,
        );
      } else {
        const prefix = isGlass ? 'GLS' : 'PRF';
        const count = await tx.woodOrderProfile.count();
        barcode = `${prefix}-${count + 1}`;
      }

      return tx.woodOrderProfile.create({
        data: {
          productionOrderId: dto.productionOrderId,
          itemType: dto.itemType,
          title: dto.title,
          dimensions: dto.dimensions,
          quantity: dto.quantity ? Number(dto.quantity) : 1,
          unit: dto.unit || (isGlass ? 'جام' : 'شاخه'),
          supplierName: dto.supplierName,
          barcode,
          status: 'ORDERED',
          notes: dto.notes,
        },
      });
    });
  }

  private normalizeScannedBarcode(raw: string) {
    let text = (raw || '').trim();
    if (text.startsWith('{')) {
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed.code === 'string' && parsed.code.trim()) {
          text = parsed.code.trim();
        }
      } catch {
        // در صورت JSON نامعتبر با متن خام ادامه می‌دهیم
      }
    }
    return text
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

  private findPieceIndexInPart(part: any, pieceCode: string, seq?: number): number {
    if (Array.isArray(part?.pieceStatuses)) {
      const found = (part.pieceStatuses as Array<{ index?: number; pieceBarcode?: string }>).find(
        (p) => String(p?.pieceBarcode || '').toUpperCase() === pieceCode.toUpperCase(),
      );
      if (found && Number(found.index) > 0) return Number(found.index);
    }
    if (Array.isArray(part?.pieceBarcodes)) {
      const idx = part.pieceBarcodes.findIndex(
        (b: unknown) => String(b || '').toUpperCase() === pieceCode.toUpperCase(),
      );
      if (idx !== -1) return idx + 1;
    }
    if (typeof part?.pieceStartSeq === 'number' && seq && seq >= part.pieceStartSeq) {
      return seq - part.pieceStartSeq + 1;
    }
    return 1;
  }

  private async resolveScannedCuttingPart(rawBarcode: string) {
    const scannedBarcode = this.normalizeScannedBarcode(rawBarcode);
    const upperBarcode = scannedBarcode.toUpperCase();

    const exact = await this.prisma.cuttingListItem.findUnique({
      where: { barcode: scannedBarcode },
      include: { productionOrder: true },
    });
    if (exact) return { part: exact, pieceIndex: null as number | null, scannedBarcode };

    // گام ۱ الف: بارکد ردیف کد جدید (`59C01K-R01`)
    const rowMatch = upperBarcode.match(/^([0-9A-Z]{6})-R0*(\d+)$/);
    if (rowMatch && Number(rowMatch[2]) > 0) {
      const normalizedRowCode = cuttingRowBarcode(rowMatch[1], Number(rowMatch[2]));
      for (const candidate of Array.from(new Set([upperBarcode, normalizedRowCode]))) {
        const rowPart = await this.prisma.cuttingListItem.findUnique({
          where: { barcode: candidate },
          include: { productionOrder: true },
        });
        if (rowPart && rowPart.barcode === candidate) {
          return { part: rowPart, pieceIndex: null as number | null, scannedBarcode: rowPart.barcode };
        }
      }
    }

    // گام ۱ ب: بارکد قطعه منفرد کد جدید (`59C01K-007`) — قبل از fallback به scanLookupVariants
    const newPieceMatch = upperBarcode.match(/^([0-9A-Z]{6})-(\d{3,4})$/);
    if (newPieceMatch && Number(newPieceMatch[2]) > 0) {
      const orderCode = newPieceMatch[1];
      const seq = Number(newPieceMatch[2]);
      const pieceCode = upperBarcode;

      const byArray = await this.prisma.cuttingListItem.findFirst({
        where: { pieceBarcodes: { has: pieceCode } },
        include: { productionOrder: true },
      });
      const hasInArray =
        byArray &&
        ((Array.isArray((byArray as any).pieceBarcodes) &&
          (byArray as any).pieceBarcodes.some(
            (b: unknown) => String(b || '').toUpperCase() === pieceCode,
          )) ||
          (Array.isArray(byArray.pieceStatuses) &&
            (byArray.pieceStatuses as any[]).some(
              (p) => String(p?.pieceBarcode || '').toUpperCase() === pieceCode,
            )));
      if (byArray && hasInArray) {
        return {
          part: byArray,
          pieceIndex: this.findPieceIndexInPart(byArray, pieceCode, seq),
          scannedBarcode: pieceCode,
        };
      }

      const byRange = await this.prisma.cuttingListItem.findFirst({
        where: {
          productionOrder: { code: orderCode },
          pieceStartSeq: { lte: seq },
          pieceEndSeq: { gte: seq },
        },
        include: { productionOrder: true },
      });
      if (
        byRange &&
        byRange.productionOrder?.code?.toUpperCase() === orderCode &&
        typeof (byRange as any).pieceStartSeq === 'number' &&
        seq >= (byRange as any).pieceStartSeq &&
        seq <= ((byRange as any).pieceEndSeq ?? (byRange as any).pieceStartSeq)
      ) {
        return {
          part: byRange,
          pieceIndex: seq - (byRange as any).pieceStartSeq + 1,
          scannedBarcode: pieceCode,
        };
      }
    }

    // گام ۲: حفظ کامل فرمت‌های قبلی (`600-7`, `600`, `CUT-00600-599`, ...)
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
    return WORKSHOP_STATION_ORDER.indexOf(normalizeStationCode(station));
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

  private resolveWorkshopActor(
    operatorUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role?: string;
      kioskOperator?: {
        employeeId?: string;
        linkedUserId?: string | null;
        stationUserId?: string;
        personnelCode?: string;
        fullName?: string;
      };
    },
    fallbackOperatorName?: string,
    allowUnrecordedIfNoActor = false,
  ) {
    if (operatorUser) {
      const kioskName =
        String(operatorUser.kioskOperator?.fullName ?? '').trim() ||
        String(operatorUser.kioskOperator?.personnelCode ?? '').trim();
      const userName =
        String(operatorUser.fullName ?? '').trim() ||
        String(operatorUser.username ?? '').trim();
      const operatorName = kioskName || userName || String(fallbackOperatorName ?? '').trim();
      if (!operatorName) {
        throw new BadRequestException({
          error: 'OPERATOR_IDENTITY_REQUIRED',
          message: 'هویت اپراتور معتبر برای ثبت عملیات کارگاهی مشخص نیست.',
        });
      }
      const authActorUserId = String(operatorUser.userId ?? operatorUser.id ?? '').trim() || null;
      const attributedUserId = operatorUser.kioskOperator
        ? (operatorUser.kioskOperator.linkedUserId ?? null)
        : authActorUserId;
      const kioskEmployeeId = operatorUser.kioskOperator?.employeeId ?? null;
      return {
        operatorName,
        authActorUserId,
        attributedUserId,
        kioskEmployeeId,
        isManagerActor: operatorUser.role === 'ADMIN' || operatorUser.role === 'MANAGER',
      };
    }

    const dtoName = String(fallbackOperatorName ?? '').trim();
    if (!dtoName) {
      if (allowUnrecordedIfNoActor) {
        return {
          operatorName: 'هویت ثبت‌نشده',
          authActorUserId: null,
          attributedUserId: null,
          kioskEmployeeId: null,
          isManagerActor: false,
        };
      }
      throw new BadRequestException({
        error: 'OPERATOR_IDENTITY_REQUIRED',
        message: 'هویت اپراتور معتبر برای ثبت اسکن مشخص نیست.',
      });
    }
    return {
      operatorName: dtoName,
      authActorUserId: null,
      attributedUserId: null,
      kioskEmployeeId: null,
      isManagerActor: false,
    };
  }

  private async assertOperatorAuthorizedForStation(
    client: any,
    stationCode: string,
    operatorUser: any,
    operatorName: string,
    orderId?: string | null,
  ): Promise<{ activeWorkstations: any[]; sourceWorkstation: any | null }> {
    const normStation = normalizeStationCode(stationCode);
    if (typeof client?.workstation?.findMany !== 'function') {
      return { activeWorkstations: [], sourceWorkstation: null };
    }
    const activeWorkstations = await client.workstation.findMany({
      where: { isActive: true },
      select: { id: true, code: true, name: true, assignedUserId: true },
    });
    const sourceWorkstation =
      activeWorkstations.find((w: any) => w.code === normStation) ??
      activeWorkstations.find((w: any) => normalizeStationCode(w.code) === normStation) ??
      null;

    if (operatorUser && operatorUser.role !== 'ADMIN' && operatorUser.role !== 'MANAGER') {
      const authActorUserId = String(operatorUser.userId ?? operatorUser.id ?? '').trim() || null;
      const stationRoster = sourceWorkstation
        ? await loadWorkstationTeamRoster(client, sourceWorkstation.code)
        : undefined;
      const hasActiveRoster = Boolean(
        stationRoster?.some((member) => member.isActive !== false),
      );
      const isTeamMemberAuthorized = Boolean(
        authActorUserId &&
          stationRoster?.some(
            (member) => member.userId === authActorUserId && member.isActive !== false,
          ),
      );
      const isCollaboratorAuthorized =
        authActorUserId &&
        sourceWorkstation &&
        orderId &&
        !isTeamMemberAuthorized &&
        client?.stationCollaborator?.findFirst
          ? Boolean(
              await client.stationCollaborator.findFirst({
                where: {
                  productionOrderId: orderId,
                  stationCode: normStation,
                  userId: authActorUserId,
                  status: 'ACTIVE',
                },
                select: { id: true },
              }),
            )
          : false;
      const isRestrictedStation = Boolean(sourceWorkstation?.assignedUserId || hasActiveRoster);
      const isAssignedOwner = Boolean(
        authActorUserId &&
          sourceWorkstation?.assignedUserId &&
          sourceWorkstation.assignedUserId === authActorUserId,
      );
      if (
        !authActorUserId ||
        !sourceWorkstation ||
        (isRestrictedStation &&
          !isAssignedOwner &&
          !isTeamMemberAuthorized &&
          !isCollaboratorAuthorized)
      ) {
        throw new ForbiddenException({
          error: 'OPERATOR_NOT_AUTHORIZED',
          message: `اپراتور ${operatorName} مجاز به ثبت عملیات در ایستگاه ${sourceWorkstation?.name ?? normStation} نیست.`,
        });
      }
    }

    return { activeWorkstations, sourceWorkstation };
  }

  private buildPieceScanUpdate(
    part: any,
    pieceIndex: number,
    station: string,
    actorMeta?: {
      operatorUserId?: string | null;
      operatorName?: string | null;
      kioskEmployeeId?: string | null;
      isManagerActor?: boolean;
    },
  ) {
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
          pieceBarcode: resolvePieceBarcode(part, i),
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

    const targetStatusUpper = String(targetPiece.status || '').trim().toUpperCase();
    const targetDispUpper = String(targetPiece.disposition || '').trim().toUpperCase();
    if (
      (targetStatusUpper === 'MANAGER_REVIEW' || targetDispUpper === 'ESCALATED_TO_MANAGER') &&
      !actorMeta?.isManagerActor
    ) {
      throw new BadRequestException({
        error: 'QC_ESCALATED_TO_MANAGER',
        message:
          'این قطعه به دلیل عدم تایید کیفی به مدیر ارجاع شده و تا زمان تعیین تکلیف در مرکز کنترل مدیریت قابل اسکن یا تغییر وضعیت نیست.',
      });
    }

    const previousStation = normalizeStationCode(targetPiece.currentStationCode || '');
    const pieceRoute =
      Array.isArray(targetPiece.customWorkflowSteps) && targetPiece.customWorkflowSteps.length > 0
        ? targetPiece.customWorkflowSteps
            .map((s: unknown) => normalizeStationCode(String(s ?? '')))
            .filter(Boolean)
        : resolvePieceRoute(part.productionOrder?.customRoute, part).route;
    const prevRouteIdx = previousStation ? pieceRoute.indexOf(previousStation) : -1;
    const nextRouteIdx = station ? pieceRoute.indexOf(station) : -1;
    const useRouteOrder = prevRouteIdx >= 0 && nextRouteIdx >= 0;
    const previousRank = useRouteOrder ? prevRouteIdx : this.scanStationRank(previousStation);
    const nextRank = useRouteOrder ? nextRouteIdx : this.scanStationRank(station);
    const isReturn = previousRank >= 0 && nextRank >= 0 && nextRank < previousRank;

    const targetScanStatus =
      targetPiece.status === 'DEFECT_REPORTED' || targetPiece.status === 'REWORK'
        ? 'REWORK'
        : this.scanStatusForStation(station);

    if (
      !isReturn &&
      previousStation === station &&
      targetStatusUpper === targetScanStatus &&
      targetStatusUpper !== 'PENDING'
    ) {
      return { pieceStatuses: pieces, noStateChange: true };
    }

    const nowIso = new Date().toISOString();
    targetPiece.currentStationCode = station;
    targetPiece.updatedAt = nowIso;
    if (actorMeta?.operatorName) {
      targetPiece.lastScannedByName = actorMeta.operatorName;
      targetPiece.lastScannedByUserId = actorMeta.operatorUserId ?? null;
      if (actorMeta.kioskEmployeeId) {
        targetPiece.lastScannedByKioskEmployeeId = actorMeta.kioskEmployeeId;
      }
      targetPiece.lastScannedAt = nowIso;
    }

    if (isReturn) {
      targetPiece.status = 'REWORK';
      targetPiece.disposition = 'REWORK_IN_PROGRESS';
      targetPiece.completedStations = stripCompletedStationsFromTarget(
        targetPiece.completedStations,
        pieceRoute,
        station,
      );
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

    const orderRoute = part.productionOrder?.customRoute || [];
    const activePieces = pieces.filter((p) => {
      const stKey = String(p?.status || '').trim().toUpperCase();
      return !(
        stKey === 'SCRAPPED' &&
        (p.supersededByRemake === true || Boolean(p.replacedByPieceBarcode))
      );
    });
    const effectivePieces = activePieces.length > 0 ? activePieces : pieces;
    const rowRouteInfo = resolvePieceRoute(orderRoute, part);
    const rowRouteOrder =
      rowRouteInfo.route.length > 0 ? rowRouteInfo.route : [...WORKSHOP_STATION_ORDER];
    const rowStationRank = (st: string | null | undefined) => {
      const norm = normalizeStationCode(st);
      const idx = rowRouteOrder.indexOf(norm);
      if (idx >= 0) return idx;
      const globalIdx = WORKSHOP_STATION_ORDER.indexOf(norm);
      return globalIdx >= 0 ? rowRouteOrder.length + globalIdx : Number.MAX_SAFE_INTEGER;
    };

    let earliestRowStation: string | null = null;
    let earliestRowRank = Number.MAX_SAFE_INTEGER;
    for (const p of effectivePieces) {
      const stKey = String(p?.status || '').trim().toUpperCase();
      if (stKey === 'CONSUMED_IN_ASSEMBLY') continue;
      const st = normalizeStationCode(p.currentStationCode);
      if (!st) continue;
      const rank = rowStationRank(st);
      if (rank < earliestRowRank) {
        earliestRowRank = rank;
        earliestRowStation = st;
      }
    }

    const allPassedSaw = effectivePieces.every(
      (p) =>
        !rowRouteInfo.route.includes('SAW') ||
        hasPiecePassedStation(orderRoute, part, p, 'SAW'),
    );
    const allPassedEdge = effectivePieces.every(
      (p) =>
        !rowRouteInfo.hasEdgeBanding ||
        hasPiecePassedStation(orderRoute, part, p, 'EDGE'),
    );
    const allPassedCnc = effectivePieces.every(
      (p) =>
        !rowRouteInfo.cnc.requiresCnc ||
        hasPiecePassedStation(orderRoute, part, p, 'CNC'),
    );
    const allPassedAssm = effectivePieces.every((p) =>
      hasPiecePassedStation(orderRoute, part, p, 'ASSM'),
    );

    const candidateRowStations = Array.from(
      new Set([
        ...rowRouteInfo.route,
        ...((part.completedStations || []) as string[])
          .map((st) => normalizeStationCode(st))
          .filter(Boolean),
        station,
      ]),
    );
    const updatedCompletedStations = candidateRowStations.filter((st) =>
      effectivePieces.every((p) => hasPiecePassedStation(orderRoute, part, p, st)),
    );

    const allPiecesAtTargetScanStatus = effectivePieces.every(
      (p) => String(p.status || '').trim().toUpperCase() === targetPiece.status,
    );
    const anyDefect = effectivePieces.some((p) => {
      const st = String(p.status || '').trim().toUpperCase();
      return st === 'DEFECT_REPORTED' || st === 'REWORK' || st === 'MANAGER_REVIEW';
    });

    return {
      pieceStatuses: pieces,
      currentStationCode: earliestRowStation ?? part.currentStationCode ?? station,
      completedStations: updatedCompletedStations,
      isCut: part.isCut || allPassedSaw,
      isEdged: part.isEdged || (rowRouteInfo.hasEdgeBanding ? allPassedEdge : false),
      isCncDone: part.isCncDone || (rowRouteInfo.cnc.requiresCnc ? allPassedCnc : false),
      isAssembled: part.isAssembled || allPassedAssm,
      status: anyDefect
        ? targetPiece.status === 'REWORK'
          ? 'REWORK'
          : 'DEFECT_REPORTED'
        : allPiecesAtTargetScanStatus
          ? targetPiece.status
          : part.status,
      noStateChange: false,
    };
  }

  private async recomputeOrderProgressFromScanInTx(
    tx: any,
    order: { id: string; customRoute?: string[] | null; currentStage?: string | null; progressPercent?: number | null },
  ) {
    if (
      typeof tx?.cuttingListItem?.findMany !== 'function' ||
      typeof tx?.productionOrder?.update !== 'function'
    ) {
      return;
    }
    const allParts: any[] = (await tx.cuttingListItem.findMany({
      where: { productionOrderId: order.id },
    })) || [];
    if (allParts.length === 0) return;

    const route = (order.customRoute || []).map(normalizeStationCode).filter(Boolean);
    const routeOrder = route.length > 0 ? route : [...WORKSHOP_STATION_ORDER];
    const stationRank = (st: string | null | undefined) => {
      const norm = normalizeStationCode(st);
      const idx = routeOrder.indexOf(norm);
      if (idx >= 0) return idx;
      const globalIdx = WORKSHOP_STATION_ORDER.indexOf(norm);
      return globalIdx >= 0 ? routeOrder.length + globalIdx : Number.MAX_SAFE_INTEGER;
    };

    let totalPieceSteps = 0;
    let completedPieceSteps = 0;
    let earliestActiveStation: string | null = null;
    let earliestRank = Number.MAX_SAFE_INTEGER;

    for (const pt of allParts) {
      const q = Math.max(1, pt.quantity || 1);
      const ptResolved = resolvePieceRoute(route, pt);
      const ptRoute = ptResolved.route.length > 0 ? ptResolved.route : routeOrder;
      if (Array.isArray(pt.pieceStatuses) && pt.pieceStatuses.length > 0) {
        for (const p of pt.pieceStatuses as any[]) {
          const stKey = String(p.status || '').trim().toUpperCase();
          if (stKey === 'SCRAPPED' && (p.supersededByRemake === true || p.replacedByPieceBarcode)) {
            continue;
          }
          totalPieceSteps += ptRoute.length;
          if (stKey === 'CONSUMED_IN_ASSEMBLY') {
            completedPieceSteps += ptRoute.length;
            continue;
          }
          const passedCount = ptRoute.filter((st) =>
            hasPiecePassedStation(route, pt, p, st),
          ).length;
          completedPieceSteps += passedCount;

          const st = normalizeStationCode(p.currentStationCode || pt.currentStationCode);
          if (st && st !== 'READY_FOR_DELIVERY' && st !== 'DELIVERED') {
            const rank = stationRank(st);
            if (rank < earliestRank) {
              earliestRank = rank;
              earliestActiveStation = st;
            }
          }
        }
      } else {
        totalPieceSteps += q * ptRoute.length;
        const passedCount = ptRoute.filter((st) =>
          hasPiecePassedStation(route, pt, pt, st),
        ).length;
        completedPieceSteps += passedCount * q;

        const st = normalizeStationCode(pt.currentStationCode);
        if (st && st !== 'READY_FOR_DELIVERY' && st !== 'DELIVERED') {
          const rank = stationRank(st);
          if (rank < earliestRank) {
            earliestRank = rank;
            earliestActiveStation = st;
          }
        }
      }
    }

    const realPieceProgress =
      totalPieceSteps > 0
        ? Math.min(100, Math.max(0, Math.round((completedPieceSteps / totalPieceSteps) * 100)))
        : Number(order.progressPercent || 0);

    await tx.productionOrder.update({
      where: { id: order.id },
      data: {
        ...(earliestActiveStation ? { currentStage: earliestActiveStation } : {}),
        progressPercent: realPieceProgress,
      },
    });
  }

  // ───────────────────────── کنسول اسکن بارکد کارگاهی (Scan Monitor Console) ─────────────────────────
  async processShopFloorScan(
    dto: ProcessScanDto,
    operatorUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role?: string;
      kioskOperator?: {
        employeeId?: string;
        linkedUserId?: string | null;
        stationUserId?: string;
        personnelCode?: string;
        fullName?: string;
      };
    },
  ) {
    const actor = this.resolveWorkshopActor(operatorUser, dto.operatorName, false);
    const resolvedOperatorName = actor.operatorName;
    const trimmedBarcode = this.normalizeScannedBarcode(dto.barcode);
    const upperBarcode = trimmedBarcode.toUpperCase();
    const station = normalizeStationCode(dto.stationCode);
    const requestTag = dto.requestId?.trim() ? `[req:${dto.requestId.trim()}]` : '';

    // ۱. بررسی قطعه برش (Cutting Part) شامل بارکد ردیف، قطعه فیزیکی، کدهای جدید و بارکدهای قدیمی
    const scanTarget = await this.resolveScannedCuttingPart(trimmedBarcode);

    if (scanTarget) {
      const cuttingPart = scanTarget.part;
      const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
        this.prisma,
        station,
        operatorUser,
        resolvedOperatorName,
        cuttingPart.productionOrderId,
      );

      if (cuttingPart.productionOrder?.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش این قطعه در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
        });
      }
      if ((cuttingPart.productionOrder as any)?.isPaused === true) {
        throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
      }
      if (station === 'CNC') this.assertCncDesignReady(cuttingPart);

      const logBarcode = scanTarget.scannedBarcode || trimmedBarcode;
      const anyPrisma = this.prisma as any;
      const runInTx =
        typeof anyPrisma.$transaction === 'function'
          ? (fn: (tx: Prisma.TransactionClient) => Promise<any>) => this.prisma.$transaction(fn)
          : (fn: (tx: Prisma.TransactionClient) => Promise<any>) => fn(this.prisma as any);

      return runInTx(async (tx: any) => {
        if (typeof tx?.$queryRaw === 'function') {
          const [lockedOrder] = await tx.$queryRaw<
            { id: string; status: string; isPaused?: boolean | null; customRoute?: string[] | null; currentStage?: string | null; progressPercent?: number | null }[]
          >`SELECT id, status, "isPaused", "customRoute", "currentStage", "progressPercent" FROM "ProductionOrder" WHERE id = ${cuttingPart.productionOrderId} FOR UPDATE`;
          if (lockedOrder?.status === 'DRAFT') {
            throw new BadRequestException({
              error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
              message: 'سفارش این قطعه در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
            });
          }
          if (lockedOrder?.isPaused === true) {
            throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
          }
        }

        let lockedPart: any = cuttingPart;
        if (typeof tx?.$queryRaw === 'function') {
          const lockedPartRows = await tx.$queryRaw<any[]>`SELECT * FROM "CuttingListItem" WHERE id = ${cuttingPart.id} FOR UPDATE`;
          if (Array.isArray(lockedPartRows) && lockedPartRows[0]) {
            lockedPart = {
              ...lockedPartRows[0],
              productionOrder: cuttingPart.productionOrder,
            };
          }
        } else if (typeof tx?.cuttingListItem?.findUnique === 'function') {
          const freshPart = await tx.cuttingListItem.findUnique({
            where: { id: cuttingPart.id },
            include: { productionOrder: true },
          });
          if (freshPart) lockedPart = freshPart;
        }

        if (requestTag && typeof tx?.productionScanLog?.findFirst === 'function') {
          const replayScan = await tx.productionScanLog.findFirst({
            where: {
              productionOrderId: lockedPart.productionOrderId,
              barcode: logBarcode,
              stationCode: station,
              isSuccess: true,
              message: { contains: requestTag },
            },
            orderBy: { scannedAt: 'desc' },
          });
          if (replayScan) {
            const resolvedPieceBarcode =
              scanTarget.pieceIndex !== null
                ? resolvePieceBarcode(lockedPart, scanTarget.pieceIndex)
                : undefined;
            const orderPieceSeq =
              scanTarget.pieceIndex !== null
                ? resolveOrderPieceSeq(
                    lockedPart,
                    scanTarget.pieceIndex,
                    lockedPart.productionOrder?.code,
                  ) ?? undefined
                : undefined;
            const totalOrderPieces =
              Number(lockedPart.productionOrder?.lastPieceNumber || 0) ||
              Math.max(1, Number(lockedPart.quantity) || 1);
            return {
              type: 'CUTTING_PART',
              message:
                scanTarget.pieceIndex !== null
                  ? `قطعهٔ ${scanTarget.pieceIndex} از «${lockedPart.partName}» (${lockedPart.lengthMm}x${lockedPart.widthMm} mm) در ایستگاه ${station} قبلاً ثبت شده است.`
                  : `قطعه «${lockedPart.partName}» (${lockedPart.lengthMm}x${lockedPart.widthMm} mm) در ایستگاه ${station} قبلاً ثبت شده است.`,
              part: lockedPart,
              pieceIndex: scanTarget.pieceIndex ?? undefined,
              pieceBarcode: resolvedPieceBarcode,
              orderPieceSeq,
              totalOrderPieces,
              orderCode: lockedPart.productionOrder?.code,
              isSuccess: true,
              idempotentReplay: true,
            };
          }
        }

        let newStatus = lockedPart.status;
        let updatedPart: any = lockedPart;
        let noStateChange = false;
        let wasAlreadyCompletedAtStation = false;

        if (scanTarget.pieceIndex !== null) {
          const prevPiece = Array.isArray(lockedPart.pieceStatuses)
            ? (lockedPart.pieceStatuses as any[]).find(
                (piece: any) => Number(piece?.index) === scanTarget.pieceIndex,
              )
            : null;
          const prevPieceCompleted = Array.isArray(prevPiece?.completedStations)
            ? prevPiece.completedStations
                .map((st: string) => normalizeStationCode(st))
                .filter(Boolean)
            : Array.isArray(lockedPart.completedStations)
              ? (lockedPart.completedStations as string[])
                  .map((st: string) => normalizeStationCode(st))
                  .filter(Boolean)
              : [];
          wasAlreadyCompletedAtStation = prevPieceCompleted.includes(station);

          const pieceUpdate = this.buildPieceScanUpdate(lockedPart, scanTarget.pieceIndex, station, {
            operatorUserId: actor.attributedUserId,
            operatorName: resolvedOperatorName,
            kioskEmployeeId: actor.kioskEmployeeId,
            isManagerActor: actor.isManagerActor,
          });
          noStateChange = pieceUpdate.noStateChange === true;
          if (!noStateChange) {
            const { noStateChange: _ignore, ...updateData } = pieceUpdate;
            updatedPart = await tx.cuttingListItem.update({
              where: { id: lockedPart.id },
              data: updateData,
            });
          }
          const scannedPiece = Array.isArray(updatedPart.pieceStatuses)
            ? updatedPart.pieceStatuses.find((piece: any) => piece.index === scanTarget.pieceIndex)
            : null;
          newStatus = scannedPiece?.status || newStatus;
        } else {
          wasAlreadyCompletedAtStation = (Array.isArray(lockedPart.completedStations)
            ? (lockedPart.completedStations as string[])
            : []
          )
            .map((st: string) => normalizeStationCode(st))
            .includes(station);
          const hasManagerReviewPiece =
            String(lockedPart.status || '').trim().toUpperCase() === 'MANAGER_REVIEW' ||
            (Array.isArray(lockedPart.pieceStatuses) &&
              (lockedPart.pieceStatuses as any[]).some((p) => {
                const st = String(p?.status || '').trim().toUpperCase();
                const disp = String(p?.disposition || '').trim().toUpperCase();
                return st === 'MANAGER_REVIEW' || disp === 'ESCALATED_TO_MANAGER';
              }));
          if (hasManagerReviewPiece && !actor.isManagerActor) {
            throw new BadRequestException({
              error: 'QC_ESCALATED_TO_MANAGER',
              message:
                'این قطعه یا یکی از نسخه‌های آن در وضعیت ارجاع به مدیر است و تا زمان تعیین تکلیف قابل تغییر نیست.',
            });
          }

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
          updates.completedStations = Array.from(
            new Set([...(Array.isArray(lockedPart.completedStations) ? lockedPart.completedStations : []), station]),
          );

          noStateChange =
            normalizeStationCode(lockedPart.currentStationCode) === station &&
            String(lockedPart.status || '').trim().toUpperCase() === newStatus;

          if (!noStateChange) {
            updatedPart = await tx.cuttingListItem.update({
              where: { id: lockedPart.id },
              data: updates,
            });
          }
        }

        if (!noStateChange && lockedPart.productionOrder) {
          await this.recomputeOrderProgressFromScanInTx(tx, lockedPart.productionOrder);
        }

        const resolvedPieceBarcode =
          scanTarget.pieceIndex !== null
            ? resolvePieceBarcode(updatedPart, scanTarget.pieceIndex)
            : undefined;
        const orderPieceSeq =
          scanTarget.pieceIndex !== null
            ? resolveOrderPieceSeq(
                updatedPart,
                scanTarget.pieceIndex,
                lockedPart.productionOrder?.code,
              ) ?? undefined
            : undefined;
        let totalOrderPieces = Number(lockedPart.productionOrder?.lastPieceNumber || 0);
        if (!(totalOrderPieces > 0) && typeof tx?.cuttingListItem?.findMany === 'function') {
          const orderRows = await tx.cuttingListItem.findMany({
            where: { productionOrderId: lockedPart.productionOrderId },
            select: { quantity: true },
          });
          if (Array.isArray(orderRows) && orderRows.length > 0) {
            totalOrderPieces = orderRows.reduce(
              (sum: number, row: any) => sum + Math.max(1, Number(row?.quantity) || 1),
              0,
            );
          }
        }
        if (!(totalOrderPieces > 0)) {
          totalOrderPieces = Math.max(1, Number(lockedPart.quantity) || 1);
        }

        const baseScanMessage =
          scanTarget.pieceIndex !== null
            ? `قطعهٔ ${scanTarget.pieceIndex} از «${lockedPart.partName}» (${lockedPart.lengthMm}x${lockedPart.widthMm} mm) در ایستگاه ${station} ${noStateChange ? 'مجدداً اسکن شد' : 'با موفقیت ثبت شد'}.`
            : `قطعه «${lockedPart.partName}» (${lockedPart.lengthMm}x${lockedPart.widthMm} mm) در ایستگاه ${station} ${noStateChange ? 'مجدداً اسکن شد' : 'با موفقیت ثبت شد'}.`;

        // ثبت لاگ اسکن
        const scanLog = await tx.productionScanLog.create({
          data: {
            productionOrderId: lockedPart.productionOrderId,
            ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
            barcode: logBarcode,
            operatorName: resolvedOperatorName,
            stationCode: station,
            action:
              noStateChange
                ? `اسکن تکراری/خواندنی در ایستگاه ${station} بدون تغییر وضعیت (${newStatus})`
                : scanTarget.pieceIndex !== null
                  ? `اسکن قطعهٔ فیزیکی ${scanTarget.pieceIndex} در ایستگاه ${station}: وضعیت به ${newStatus} تغییر یافت`
                  : `اسکن موفق در ایستگاه ${station}: وضعیت به ${newStatus} تغییر یافت`,
            ...(requestTag ? { message: `${baseScanMessage} ${requestTag}` } : {}),
            isSuccess: true,
          },
        });

        if (!noStateChange && !wasAlreadyCompletedAtStation) {
          await this.accrueStationMachineAndToolUsageInTx(tx, {
            stationCode: station,
            workstationId: sourceWorkstation?.id ?? null,
            machineId: dto.machineId ?? null,
            orderId: lockedPart.productionOrderId,
            orderCode: lockedPart.productionOrder?.code ?? null,
            part: lockedPart,
            pieceCount: scanTarget.pieceIndex !== null ? 1 : Math.max(1, Number(lockedPart.quantity) || 1),
            pieceIndex: scanTarget.pieceIndex,
            sourceEventKey: `SCAN:${scanLog?.id || `${lockedPart.id}:${scanTarget.pieceIndex ?? 'ALL'}:${station}`}`,
            userId: actor.attributedUserId,
          });
        }

        return {
          type: 'CUTTING_PART',
          message: baseScanMessage,
          part: updatedPart,
          pieceIndex: scanTarget.pieceIndex ?? undefined,
          pieceBarcode: resolvedPieceBarcode,
          orderPieceSeq,
          totalOrderPieces,
          orderCode: lockedPart.productionOrder?.code,
          operatorUserId: actor.attributedUserId,
          operatorName: resolvedOperatorName,
          isSuccess: true,
        };
      });
    }

    // ۲. بررسی لیبل پروفیل یا شیشه
    let profileItem = await this.prisma.woodOrderProfile.findUnique({
      where: { barcode: trimmedBarcode },
    });
    if (!profileItem && upperBarcode !== trimmedBarcode) {
      profileItem = await this.prisma.woodOrderProfile.findUnique({
        where: { barcode: upperBarcode },
      });
    }

    if (profileItem) {
      const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
        this.prisma,
        station,
        operatorUser,
        resolvedOperatorName,
        profileItem.productionOrderId,
      );
      if (
        profileItem.productionOrderId &&
        typeof this.prisma.productionOrder?.findUnique === 'function'
      ) {
        const profileOrder = await this.prisma.productionOrder.findUnique({
          where: { id: profileItem.productionOrderId },
          select: { isPaused: true },
        });
        if ((profileOrder as any)?.isPaused === true) {
          throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
        }
      }
      const updatedProfile = await this.prisma.woodOrderProfile.update({
        where: { id: profileItem.id },
        data: {
          status: station === 'ASSM' ? 'INSTALLED' : 'CUT',
        },
      });

      await this.prisma.productionScanLog.create({
        data: {
          productionOrderId: profileItem.productionOrderId,
          ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
          barcode: profileItem.barcode,
          operatorName: resolvedOperatorName,
          stationCode: station,
          action: `اسکن پروفیل/شیشه در ایستگاه ${station}`,
          ...(requestTag ? { message: requestTag } : {}),
          isSuccess: true,
        },
      });

      return {
        type: 'PROFILE_GLASS',
        message: `آیتم «${profileItem.title}» ثبت شد.`,
        profile: updatedProfile,
        operatorUserId: actor.attributedUserId,
        operatorName: resolvedOperatorName,
        isSuccess: true,
      };
    }

    // ۲.۵ بررسی لیبل پرتی مفید (Offcut)
    if ((this.prisma as any).woodOffcut?.findUnique) {
      let offcutItem = await this.prisma.woodOffcut.findUnique({
        where: { barcode: trimmedBarcode },
        include: { sourceOrder: { select: { id: true, code: true } } },
      });
      if (!offcutItem && upperBarcode !== trimmedBarcode) {
        offcutItem = await this.prisma.woodOffcut.findUnique({
          where: { barcode: upperBarcode },
          include: { sourceOrder: { select: { id: true, code: true } } },
        });
      }
      if (offcutItem) {
        const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
          this.prisma,
          station,
          operatorUser,
          resolvedOperatorName,
          offcutItem.sourceOrderId ?? offcutItem.consumedInOrderId ?? null,
        );
        await this.prisma.productionScanLog.create({
          data: {
            productionOrderId: offcutItem.sourceOrderId ?? offcutItem.consumedInOrderId ?? null,
            ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
            barcode: offcutItem.barcode,
            operatorName: resolvedOperatorName,
            stationCode: station,
            action: `اسکن لیبل پرتی ${offcutItem.barcode} در ایستگاه ${station}`,
            ...(requestTag ? { message: requestTag } : {}),
            isSuccess: true,
          },
        });
        return {
          type: 'OFFCUT',
          message: `پرتی «${offcutItem.materialType}» (${offcutItem.lengthMm}×${offcutItem.widthMm} mm) شناسایی شد.`,
          offcut: offcutItem,
          orderCode: offcutItem.sourceOrder?.code,
          operatorUserId: actor.attributedUserId,
          operatorName: resolvedOperatorName,
          isSuccess: true,
        };
      }
    }

    // ۳. بررسی سفارش تولید کل (Production Order Code)
    let prodOrder = await this.prisma.productionOrder.findFirst({
      where: { code: trimmedBarcode },
    });
    if (!prodOrder && upperBarcode !== trimmedBarcode) {
      prodOrder = await this.prisma.productionOrder.findFirst({
        where: { code: upperBarcode },
      });
    }

    if (prodOrder) {
      const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
        this.prisma,
        station,
        operatorUser,
        resolvedOperatorName,
        prodOrder.id,
      );
      if (prodOrder.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
        });
      }
      if ((prodOrder as any).isPaused === true) {
        throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
      }
      await this.prisma.productionScanLog.create({
        data: {
          productionOrderId: prodOrder.id,
          ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
          barcode: trimmedBarcode,
          operatorName: resolvedOperatorName,
          stationCode: station,
          action: `اسکن سربرگ سفارش تولید ${prodOrder.code}`,
          ...(requestTag ? { message: requestTag } : {}),
          isSuccess: true,
        },
      });

      return {
        type: 'PRODUCTION_ORDER',
        message: `برگه سفارش تولید ${prodOrder.code} ثبت شد.`,
        order: prodOrder,
        operatorUserId: actor.attributedUserId,
        operatorName: resolvedOperatorName,
        isSuccess: true,
      };
    }

    // بررسی مجوز ایستگاه پیش از ثبت خطای بارکد ناشناخته
    const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
      this.prisma,
      station,
      operatorUser,
      resolvedOperatorName,
      null,
    );

    // بارکد ناشناخته
    await this.prisma.productionScanLog.create({
      data: {
        ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
        barcode: trimmedBarcode,
        operatorName: resolvedOperatorName,
        stationCode: station,
        action: 'بارکد در سامانه یافت نشد',
        ...(requestTag ? { message: requestTag } : {}),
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
      const items = ord.cuttingListItems || [];
      const totalParts = items.length;
      const pieceMetrics = aggregateOrderPieceMetrics(
        items,
        ord.customRoute,
        ord.currentStage,
        ord.status,
      );
      const { cutCount, edgeCount, cncCount, assembledCount } = pieceMetrics.itemPassedCounts;

      const calculatedPartsProgress = totalParts > 0
        ? Math.round(((cutCount + edgeCount + cncCount + assembledCount) / (totalParts * 4)) * 100)
        : 0;
      const progressPercent =
        pieceMetrics.piecesTotal > 0
          ? pieceMetrics.progressPercent
          : Math.max(ord.progressPercent || 0, calculatedPartsProgress);

      return {
        id: ord.id,
        code: ord.code,
        orderCode: ord.code,
        productName: ord.product?.name || 'محصول سفارشی کارگاه',
        targetQuantity: ord.targetQuantity,
        priority: ord.priority,
        status: ord.status,
        customRoute: ord.customRoute,
        hardwareScope: (ord as any).hardwareScope || 'WORKSHOP',
        dueDate: ord.dueDate,
        customerId: ord.customerId || null,
        referrerId: ord.referrerId || null,
        projectOrigin: ord.projectOrigin || 'DIRECT',
        customerType: ord.customerType || 'B2C',
        customerName: ord.customerName || 'مشتری مستقیم',
        customerPhone: ord.customerPhone || null,
        endClientName: ord.endClientName || null,
        projectTitle: ord.projectTitle || 'پروژه کابینت / دکوراسیون',
        assignedInstaller: ord.assignedInstaller || null,
        installerPhone: ord.installerPhone || null,
        currentStage: ord.currentStage,
        totalParts,
        cutCount,
        edgeCount,
        cncCount,
        assembledCount,
        progressPercent,
        stationPieceCounts: pieceMetrics.stationPieceCounts,
        piecesTotal: pieceMetrics.piecesTotal,
        piecesDone: pieceMetrics.piecesDone,
        earliestActiveStation: pieceMetrics.earliestActiveStation,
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

  private readonly orderCreateInclude = {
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
  } as const;

  private async resolveOrCreatePersonInTx(
    tx: Prisma.TransactionClient,
    opts: {
      id?: string | null;
      name?: string | null;
      phone?: string | null;
      role: 'CUSTOMER' | 'REFERRER';
      address?: string | null;
    },
  ) {
    const trimmedId = opts.id?.trim();
    if (trimmedId) {
      const found = await tx.customer.findUnique({
        where: { id: trimmedId },
        include: { phones: true },
      });
      if (!found) {
        throw new BadRequestException(
          opts.role === 'REFERRER'
            ? { error: 'REFERRER_NOT_FOUND', message: 'همکار معرف انتخاب‌شده در سامانه یافت نشد.' }
            : { error: 'CUSTOMER_NOT_FOUND', message: 'مشتری نهایی انتخاب‌شده در سامانه یافت نشد.' },
        );
      }
      return found;
    }

    const trimmedName = opts.name?.trim() || '';
    const trimmedPhone = opts.phone?.trim() || '';
    if (!trimmedName || !trimmedPhone) {
      throw new BadRequestException(
        opts.role === 'REFERRER'
          ? { error: 'REFERRER_REQUIRED', message: 'در سفارش با معرفی همکار، انتخاب یا ثبت همکار معرف الزامی است.' }
          : { error: 'CUSTOMER_REQUIRED', message: 'انتخاب مشتری یا وارد کردن نام و شماره تماس مشتری الزامی است.' },
      );
    }

    const normalized = normalizePhone(trimmedPhone);
    if (!normalized) {
      throw new BadRequestException({
        error: 'INVALID_PHONE',
        phone: trimmedPhone,
        message:
          opts.role === 'REFERRER'
            ? 'شماره تماس همکار معرف معتبر نیست.'
            : 'شماره تماس مشتری معتبر نیست.',
      });
    }

    const existingPhone = (tx as any).customerPhone?.findFirst
      ? await tx.customerPhone.findFirst({
          where: { phone: normalized },
          include: { customer: { include: { phones: true } } },
        })
      : null;
    if (existingPhone?.customer) {
      return existingPhone.customer;
    }

    const { firstName, lastName } = splitPersonName(trimmedName);
    const searchName = normalizePersian(`${firstName} ${lastName === '—' ? '' : lastName}`).trim();
    return tx.customer.create({
      data: {
        firstName,
        lastName,
        searchName,
        ...(opts.address ? { address: opts.address } : {}),
        ...(opts.role === 'REFERRER'
          ? { note: 'ثبت‌شده به عنوان همکار معرف در سفارشات کارگاهی' }
          : {}),
        phones: {
          create: [
            {
              phone: normalized,
              kind: phoneKind(normalized),
              isPrimary: true,
              label: phoneKind(normalized) === 'MOBILE' ? 'موبایل' : 'تلفن',
            },
          ],
        },
      },
      include: { phones: true },
    });
  }

  // ───────────────────────── ثبت سفارش صنایع چوب دوگانه B2B/B2C ─────────────────────────
  private async prepareCreateWoodOrderContext(
    db: PrismaService | Prisma.TransactionClient,
    dto: CreateWoodOrderDto,
  ) {
    if (dto.cuttingRows?.length) {
      if (dto.id) throw new BadRequestException('قطعات سفارش ثبت‌شده را از لیست برش همان سفارش ویرایش کنید.');
      if (!['READY_DESIGN', 'COLLABORATOR_DIMENSIONS'].includes(dto.initialMaterials?.technicalReadinessStatus)) {
        throw new BadRequestException('برای ثبت لیست برش، مشخصات فنی سفارش باید تکمیل شده باشد.');
      }
      if (dto.cuttingRows.some(row => !row?.partName?.trim() || !row.materialType?.trim() || !(row.thicknessMm > 0) || !Number.isSafeInteger(row.quantity) || row.quantity < 1)) {
        throw new BadRequestException('نام، جنس، ضخامت و تعداد قطعات را بررسی کنید.');
      }
    }

    const clientRequestId = dto.clientRequestId?.trim() || null;
    if (clientRequestId && (db as any).productionOrder?.findUnique) {
      const existingByReq = await (db as any).productionOrder.findUnique({
        where: { clientRequestId },
        include: this.orderCreateInclude,
      });
      if (existingByReq) {
        return { kind: 'EXISTING' as const, existingOrder: existingByReq };
      }
    }

    const sourceLead = dto.crmLeadId
      ? await (db as any).crmLead.findUnique({ where: { id: dto.crmLeadId } })
      : null;
    if (dto.crmLeadId && !sourceLead) throw new BadRequestException("فرصت فروش پیدا نشد.");
    const leadMarker = sourceLead ? `[CRM:${sourceLead.id}]` : null;
    if (leadMarker) {
      const previous = await (db as any).productionOrder.findFirst({ where: { notes: { contains: leadMarker } } });
      if (previous) {
        const loaded = await (db as any).productionOrder.findUnique({
          where: { id: previous.id },
          include: this.orderCreateInclude,
        });
        return { kind: 'EXISTING' as const, existingOrder: loaded ?? previous };
      }
    }

    const intakeState = computeInitialIntakeState(dto);

    const selectedBom = dto.bomId ? await (db as any).billOfMaterials.findUnique({
      where: { id: dto.bomId },
      include: { operations: { orderBy: { step: 'asc' }, include: { workstation: true } } },
    }) : null;
    if (dto.bomId && (!selectedBom?.isActive || (dto.productId && dto.productId !== selectedBom.productId))) {
      throw new BadRequestException('فرمول انتخاب‌شده برای این محصول در دسترس نیست.');
    }
    const formulaRoute = selectedBom?.operations.map((op: any) => normalizeStationCode(op.workstation.code));
    if (selectedBom && (!formulaRoute?.length || selectedBom.operations.some((op: any) => !op.workstation.isActive)
      || new Set(formulaRoute).size !== formulaRoute.length)) {
      throw new BadRequestException('مسیر فرمول باید ایستگاه‌های فعال و غیرتکراری داشته باشد.');
    }
    if (formulaRoute && dto.customRoute && (formulaRoute.length !== dto.customRoute.length
      || dto.customRoute.some((code, index) => normalizeStationCode(code) !== formulaRoute[index]))) {
      throw new BadRequestException('مسیر فرمول تغییر کرده است. فرمول را دوباره بررسی کنید.');
    }
    if (!selectedBom && dto.customRoute?.length && !await this.hasConfiguredRoute(db, dto.customRoute)) {
      throw new BadRequestException('مسیر ساخت باید از ایستگاه‌های فعال و غیرتکراری کارگاه انتخاب شود.');
    }
    const formulaMinutes = selectedBom && Math.ceil(selectedBom.operations.reduce((sum: number, op: any) => sum + op.durationMinutes, 0));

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

    // تجمیع یادداشت‌ها و مشخصات راننده (بدون تکرار در صورت وجود در یادداشت کلاینت)
    let combinedNotes = [leadMarker, dto.notes].filter(Boolean).join('\n');
    if (dto.driverName?.trim() && !combinedNotes.includes('[راننده')) {
      combinedNotes = `[راننده و ناوگان: ${dto.driverName.trim()}]\n` + combinedNotes;
    }

    // ── اعتبارسنجی اولیه هویت مشتری نهایی و همکار معرف (مرحله ORD-01) ──
    const projectOrigin =
      dto.projectOrigin === 'COLLABORATOR_REFERRAL'
        ? 'COLLABORATOR_REFERRAL'
        : 'DIRECT';

    const hasCustomerId = Boolean(dto.customerId?.trim());
    const hasCustomerNamePhone = Boolean(dto.customerName?.trim() && dto.customerPhone?.trim());
    const hasReferrerId = Boolean(dto.referrerId?.trim());
    const hasReferrerNamePhone = Boolean(dto.referrerName?.trim() && dto.referrerPhone?.trim());

    if (!dto.id) {
      if (!hasCustomerId && !hasCustomerNamePhone) {
        throw new BadRequestException({
          error: 'CUSTOMER_REQUIRED',
          message: 'انتخاب مشتری یا وارد کردن نام و شماره تماس مشتری الزامی است.',
        });
      }
      if (!hasCustomerId && !normalizePhone(dto.customerPhone)) {
        throw new BadRequestException({
          error: 'INVALID_PHONE',
          phone: dto.customerPhone,
          message: 'شماره تماس مشتری معتبر نیست.',
        });
      }
    }

    if (projectOrigin === 'COLLABORATOR_REFERRAL') {
      if (!hasReferrerId && !hasReferrerNamePhone) {
        throw new BadRequestException({
          error: 'REFERRER_REQUIRED',
          message: 'در سفارش با معرفی همکار، انتخاب یا ثبت همکار معرف الزامی است.',
        });
      }
      if (!hasReferrerId && !normalizePhone(dto.referrerPhone)) {
        throw new BadRequestException({
          error: 'INVALID_PHONE',
          phone: dto.referrerPhone,
          message: 'شماره تماس همکار معرف معتبر نیست.',
        });
      }
      if (hasCustomerId && hasReferrerId && dto.customerId!.trim() === dto.referrerId!.trim()) {
        throw new BadRequestException({
          error: 'REFERRER_CANNOT_BE_CUSTOMER',
          message:
            'مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.',
        });
      }
      if (!hasCustomerId && !hasReferrerId) {
        const custNorm = normalizePhone(dto.customerPhone);
        const refNorm = normalizePhone(dto.referrerPhone);
        if (custNorm && refNorm && custNorm === refNorm) {
          throw new BadRequestException({
            error: 'REFERRER_CANNOT_BE_CUSTOMER',
            message:
              'مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.',
          });
        }
      }
    }

    const deliveryDestination =
      dto.deliveryDestination === 'WORKSHOP' || dto.deliveryDestination === 'PROJECT_ADDRESS'
        ? dto.deliveryDestination
        : 'NOT_SPECIFIED';

    const hardwareScope: 'NONE' | 'WORKSHOP' | 'ON_SITE' =
      dto.hardwareScope === 'NONE' || dto.hardwareScope === 'ON_SITE'
        ? dto.hardwareScope
        : 'WORKSHOP';
    const skipWorkshopAssembly = hardwareScope === 'NONE' || hardwareScope === 'ON_SITE';
    const effectiveFormulaRoute =
      formulaRoute && skipWorkshopAssembly
        ? formulaRoute.filter((code: string) => normalizeStationCode(code) !== 'ASSM')
        : formulaRoute;

    return {
      kind: 'NEW' as const,
      existingOrder: null,
      clientRequestId,
      sourceLead,
      intakeState,
      selectedBom,
      formulaRoute,
      formulaMinutes,
      parsedDueDate,
      combinedNotes,
      projectOrigin,
      hasCustomerId,
      hasCustomerNamePhone,
      deliveryDestination,
      hardwareScope,
      effectiveFormulaRoute,
    } as const;
  }

  async createWoodProductionOrderInTx(
    tx: Prisma.TransactionClient,
    dto: CreateWoodOrderDto,
    _currentUser?: any,
    opts?: {
      sourceDraftId?: string;
      trackingToken?: string;
      attemptedCodes?: string[];
      onAttemptedCode?: (code: string) => void;
      prepared?: Awaited<ReturnType<WoodIndustryService['prepareCreateWoodOrderContext']>>;
    },
  ) {
    const prepared = opts?.prepared ?? (await this.prepareCreateWoodOrderContext(tx, dto));
    if (prepared.kind === 'EXISTING') {
      return prepared.existingOrder;
    }

    const {
      clientRequestId,
      intakeState,
      selectedBom,
      formulaMinutes,
      parsedDueDate,
      combinedNotes,
      projectOrigin,
      deliveryDestination,
      hardwareScope,
      effectiveFormulaRoute,
    } = prepared;

    const resolvedProductType =
      dto.productType ?? dto.initialMaterials?.productType ?? null;
    const attemptedCodes = opts?.attemptedCodes ?? [];
    const trackingToken = opts?.trackingToken ?? randomUUID().replace(/-/g, '').slice(0, 12);

    const referrerRecord =
      projectOrigin === 'COLLABORATOR_REFERRAL'
        ? await this.resolveOrCreatePersonInTx(tx, {
            id: dto.referrerId,
            name: dto.referrerName,
            phone: dto.referrerPhone,
            role: 'REFERRER',
          })
        : null;

    const customerRecord = await this.resolveOrCreatePersonInTx(tx, {
      id: dto.customerId,
      name: dto.customerName,
      phone: dto.customerPhone,
      role: 'CUSTOMER',
      address: dto.deliveryAddress?.trim() || dto.projectAddress?.trim() || null,
    });

    if (referrerRecord && customerRecord && referrerRecord.id === customerRecord.id) {
      throw new BadRequestException({
        error: 'REFERRER_CANNOT_BE_CUSTOMER',
        message:
          'مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.',
      });
    }

    const resolvedCustomerName =
      dto.customerName?.trim() ||
      [customerRecord.firstName, customerRecord.lastName].filter(Boolean).join(' ') ||
      'مشتری مستقیم';
    const resolvedCustomerPhone =
      dto.customerPhone?.trim() || customerRecord?.phones?.[0]?.phone || null;
    const deliveryAddress =
      deliveryDestination === 'PROJECT_ADDRESS'
        ? (dto.deliveryAddress?.trim() || dto.projectAddress?.trim() || customerRecord?.address || null)
        : null;

    // سرور همیشه کد سفارش را می‌سازد و کد ارسالی کلاینت را برای سفارش جدید نادیده می‌گیرد
    const prefix = orderCodePrefix();
    const existingCodeRows = (tx as any).productionOrder?.findMany
      ? await tx.productionOrder.findMany({
          where: { code: { startsWith: prefix } },
          select: { code: true },
        })
      : [];
    const dbCodes = Array.isArray(existingCodeRows)
      ? existingCodeRows.map((row: { code: string }) => row.code)
      : [];
    const orderCode = nextOrderCode(
      [...dbCodes, ...attemptedCodes],
      resolvedProductType,
    );
    opts?.onAttemptedCode?.(orderCode);

    const pId = selectedBom?.productId || dto.productId || (await tx.product.create({
      data: { sku: `WOOD-${randomUUID()}`, name: dto.projectTitle || 'محصول سفارشی کارگاه', unit: 'دست' },
    })).id;
    const bom = selectedBom || (dto.productId && await tx.billOfMaterials.findFirst({
      where: { productId: pId, isActive: true }, orderBy: { version: 'desc' },
    })) || await (async () => {
      const baseBomCode = `BOM-${orderCode}`;
      const existingBomWithCode =
        typeof (tx as any).billOfMaterials?.findUnique === 'function'
          ? await tx.billOfMaterials.findUnique({
              where: { code: baseBomCode },
              select: { id: true },
            })
          : null;
      const bomCode = existingBomWithCode
        ? `${baseBomCode}-${randomUUID().slice(0, 6).toUpperCase()}`
        : baseBomCode;
      return tx.billOfMaterials.create({
        data: { code: bomCode, productId: pId, name: `ساختار محصول ${orderCode}`, quantity: 1 },
      });
    })();
    const skipWorkshopAssembly = hardwareScope === 'NONE' || hardwareScope === 'ON_SITE';
    const rawCustomRoute = effectiveFormulaRoute ?? (dto.customRoute ?? []).map(normalizeStationCode);
    const customRoute = skipWorkshopAssembly
      ? rawCustomRoute.filter((code: string) => normalizeStationCode(code) !== 'ASSM')
      : rawCustomRoute;
    const initialStage = customRoute[0] ?? null;
    // شروع خط تولید فقط پس از دریافت معتبر (بیعانه) یا صدور صریح مجوز اعتباری مدیر
    // ارسال مستقیم status=IN_PROGRESS از کلاینت نمی‌تواند این گیت را دور بزند
    const initialStatus = 'DRAFT';

    const cuttingRows = (dto.cuttingRows ?? []).map((row) =>
      row?.designSnapshot && typeof row.designSnapshot === 'object'
        ? {
            ...row,
            designSnapshot: this.sanitizeClientDesignSnapshot(row.designSnapshot),
          }
        : row,
    );
    const useNewPieceCodes = isNewOrderCode(orderCode);
    let cuttingCreateRows: ReturnType<WoodIndustryService['buildCuttingRow']>[] = [];
    let totalAllocatedPieces = 0;

    if (cuttingRows.length > 0) {
      if (useNewPieceCodes) {
        let pieceCursor = 1;
        cuttingCreateRows = cuttingRows.map((row, index) => {
          const qty = Math.max(1, row.quantity ?? 1);
          const pieceStartSeq = pieceCursor;
          const pieceEndSeq = pieceCursor + qty - 1;
          pieceCursor += qty;
          const pieceBarcodes = Array.from({ length: qty }, (_, k) =>
            partLabelCode(orderCode, pieceStartSeq + k),
          );
          const rowInitialStation =
            customRoute.length > 0 || this.hasExplicitPieceRoute(row)
              ? getPieceInitialStation(customRoute, row)
              : null;
          return this.buildCuttingRow(
            row,
            cuttingRowBarcode(orderCode, index + 1),
            rowInitialStation ?? initialStage,
            {
              orderCode,
              pieceStartSeq,
              pieceEndSeq,
              pieceBarcodes,
            },
            customRoute,
          );
        });
        totalAllocatedPieces = pieceCursor - 1;
      } else {
        const partCodes = await this.allocatePartCodes(tx, cuttingRows.length);
        cuttingCreateRows = cuttingRows.map((row, index) => {
          const rowInitialStation =
            customRoute.length > 0 || this.hasExplicitPieceRoute(row)
              ? getPieceInitialStation(customRoute, row)
              : null;
          return this.buildCuttingRow(row, partCodes[index], rowInitialStation ?? initialStage, undefined, customRoute);
        });
      }
    }

    const created = await tx.productionOrder.create({
      data: {
        code: orderCode,
        ...(totalAllocatedPieces > 0 ? { lastPieceNumber: totalAllocatedPieces } : {}),
        ...(opts?.sourceDraftId ? { sourceDraftId: opts.sourceDraftId } : {}),
        productId: pId,
        bomId: bom.id,
        ...(this.normalizeWarehouseScope(dto.warehouseId)
          ? { warehouseId: this.normalizeWarehouseScope(dto.warehouseId) }
          : {}),
        targetQuantity: dto.targetQuantity ? Number(dto.targetQuantity) : 1,
        priority: dto.priority || 1,
        dueDate: parsedDueDate,
        status: initialStatus,
        intakeStage: intakeState.intakeStage,
        isProforma: intakeState.isProforma,
        quoteValidUntil: intakeState.quoteValidUntil,
        salePrice: intakeState.salePrice,
        depositRequired: intakeState.depositRequired,
        clientRequestId,
        customerId: customerRecord.id,
        referrerId: referrerRecord?.id ?? null,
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
        hardwareScope,
        requiredServices: dto.requiredServices || [],
        initialMaterials: dto.initialMaterials || Prisma.JsonNull,
        ...(dto.engineSnapshot !== undefined
          ? (() => {
              const parsedSnap = readOrderSnapshot(dto.engineSnapshot);
              return {
                engineSnapshot: parsedSnap.snapshot as unknown as Prisma.InputJsonValue,
                engineSchemaVersion:
                  parsedSnap.kind === 'APPROVED'
                    ? parsedSnap.schemaVersion
                    : (dto.engineSchemaVersion ?? 0),
              };
            })()
          : {}),
        currentStage: initialStage,
        ...(cuttingCreateRows.length && { cuttingListItems: { create: cuttingCreateRows } }),
        trackingToken,
        customRoute,
        estimatedMinutes: formulaMinutes ?? (dto.estimatedMinutes ? Number(dto.estimatedMinutes) : customRoute.length * 35),
        totalCost: dto.totalCost ? Number(dto.totalCost) : 0,
        totalMaterialCost: dto.totalMaterialCost ? Number(dto.totalMaterialCost) : 0,
        totalLaborCost: dto.totalLaborCost ? Number(dto.totalLaborCost) : 0,
        notes: combinedNotes,
      },
      include: this.orderCreateInclude,
    });
    if (
      cuttingCreateRows.some((r: any) => r.partKind === 'SUB_ASSEMBLY') &&
      (tx as any).cuttingListItem?.findMany &&
      (tx as any).assemblyPieceBinding?.create
    ) {
      const subItems = await tx.cuttingListItem.findMany({
        where: { productionOrderId: created.id, partKind: 'SUB_ASSEMBLY' },
      });
      await this.seedInitialAssemblyBindingsInTx(tx, created.id, subItems);
    }
    if (!selectedBom && cuttingCreateRows.length > 0) {
      await this.syncAutoBomItemsFromOrder(tx, created);
    }
    await this.checkShortagesOnRegistration(tx, created);
    await this.notifyPlannedStations(tx, created);
    return created;
  }

  async createWoodProductionOrder(dto: CreateWoodOrderDto) {
    const prepared = await this.prepareCreateWoodOrderContext(this.prisma, dto);
    if (prepared.kind === 'EXISTING') {
      return prepared.existingOrder;
    }

    const {
      clientRequestId,
      sourceLead,
      intakeState,
      selectedBom,
      formulaRoute,
      formulaMinutes,
      parsedDueDate,
      combinedNotes,
      projectOrigin,
      hasCustomerId,
      hasCustomerNamePhone,
      deliveryDestination,
      effectiveFormulaRoute,
    } = prepared;

    // در صورت وجود شناسه سفارش، همان سفارش به‌روزرسانی گردد تا از ایجاد رکوردهای تکراری جلوگیری شود
    if (dto.id) {
      const existing = await this.prisma.productionOrder.findUnique({
        where: { id: dto.id },
      });
      if (existing) {
        if (selectedBom && existing.status !== 'DRAFT') throw new BadRequestException('برای سفارش فعال از مدیریت مسیر استفاده کنید.');
        if (!hasCustomerId && !hasCustomerNamePhone && !existing.customerId) {
          throw new BadRequestException({
            error: 'CUSTOMER_REQUIRED',
            message: 'انتخاب مشتری یا وارد کردن نام و شماره تماس مشتری الزامی است.',
          });
        }
        return this.prisma.$transaction(async tx => {
          const referrerRecord =
            projectOrigin === 'COLLABORATOR_REFERRAL'
              ? await this.resolveOrCreatePersonInTx(tx, {
                  id: dto.referrerId,
                  name: dto.referrerName,
                  phone: dto.referrerPhone,
                  role: 'REFERRER',
                })
              : null;
          const customerRecord =
            hasCustomerId || hasCustomerNamePhone
              ? await this.resolveOrCreatePersonInTx(tx, {
                  id: dto.customerId,
                  name: dto.customerName,
                  phone: dto.customerPhone,
                  role: 'CUSTOMER',
                  address: dto.deliveryAddress?.trim() || dto.projectAddress?.trim() || null,
                })
              : existing.customerId
                ? await tx.customer.findUnique({
                    where: { id: existing.customerId },
                    include: { phones: true },
                  })
                : null;
          if (referrerRecord && customerRecord && referrerRecord.id === customerRecord.id) {
            throw new BadRequestException({
              error: 'REFERRER_CANNOT_BE_CUSTOMER',
              message:
                'مشتری نهایی و همکار معرف نمی‌توانند یک شخص باشند. لطفاً شخص دیگری را به عنوان معرف انتخاب کنید یا پروژه را به صورت مراجعه مستقیم ثبت نمایید.',
            });
          }

          const resolvedCustomerName =
            dto.customerName?.trim() ||
            (customerRecord
              ? [customerRecord.firstName, customerRecord.lastName].filter(Boolean).join(' ')
              : existing.customerName || 'مشتری مستقیم');
          const resolvedCustomerPhone =
            dto.customerPhone?.trim() || customerRecord?.phones?.[0]?.phone || existing.customerPhone || null;
          const deliveryAddress =
            deliveryDestination === 'PROJECT_ADDRESS'
              ? (dto.deliveryAddress?.trim() || dto.projectAddress?.trim() || customerRecord?.address || null)
              : null;

          const updatedHardwareScope = dto.hardwareScope ?? (existing as any).hardwareScope ?? 'WORKSHOP';
          const updatedSkipWorkshopAssembly =
            updatedHardwareScope === 'NONE' || updatedHardwareScope === 'ON_SITE';
          const baseUpdateRoute =
            effectiveFormulaRoute ||
            (dto.customRoute ? dto.customRoute.map(normalizeStationCode) : existing.customRoute);
          const effectiveUpdateRoute = updatedSkipWorkshopAssembly
            ? baseUpdateRoute.filter((code: string) => normalizeStationCode(code) !== 'ASSM')
            : baseUpdateRoute;

          const updated = await tx.productionOrder.update({
            where: { id: dto.id },
            data: {
              customerId: customerRecord?.id ?? existing.customerId,
              referrerId: referrerRecord?.id ?? null,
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
              hardwareScope: updatedHardwareScope,
              requiredServices: dto.requiredServices || existing.requiredServices || [],
              initialMaterials: mergeInitialMaterialsPreservingLockedNesting(
                existing.initialMaterials,
                dto.initialMaterials,
              ) as Prisma.InputJsonValue,
              warehouseId:
                dto.warehouseId && dto.warehouseId.trim().toUpperCase() === 'ALL'
                  ? null
                  : (this.normalizeWarehouseScope(dto.warehouseId) || undefined),
              targetQuantity: dto.targetQuantity ? Number(dto.targetQuantity) : existing.targetQuantity,
              priority: dto.priority !== undefined ? dto.priority : existing.priority,
              dueDate: parsedDueDate || existing.dueDate,
              notes: combinedNotes || existing.notes,
              ...(selectedBom && { bomId: selectedBom.id, productId: selectedBom.productId, currentStage: (effectiveFormulaRoute ?? formulaRoute)![0] }),
              customRoute: effectiveUpdateRoute,
              estimatedMinutes: formulaMinutes ?? (dto.estimatedMinutes ? Number(dto.estimatedMinutes) : existing.estimatedMinutes),
              totalCost: dto.totalCost !== undefined ? Number(dto.totalCost) : existing.totalCost,
              totalMaterialCost: dto.totalMaterialCost !== undefined ? Number(dto.totalMaterialCost) : existing.totalMaterialCost,
              totalLaborCost: dto.totalLaborCost !== undefined ? Number(dto.totalLaborCost) : existing.totalLaborCost,
              ...(dto.salePrice !== undefined ? { salePrice: intakeState.salePrice } : {}),
              ...(dto.depositRequired !== undefined ? { depositRequired: intakeState.depositRequired } : {}),
              ...(dto.isProforma !== undefined ? { isProforma: intakeState.isProforma } : {}),
            },
            include: this.orderCreateInclude,
          });
          if (updated.status === 'DRAFT') {
            await this.checkShortagesOnRegistration(tx, updated);
            await this.notifyPlannedStations(tx, updated);
          }
          return updated;
        });
      }
    }

    const attemptedCodes: string[] = [];
    let trackingToken = randomUUID().replace(/-/g, '').slice(0, 12);
    let createdOrder: any;

    for (let attempt = 0; attempt <= 5; attempt++) {
      let lastAttemptedCode: string | null = null;
      try {
        createdOrder = await this.prisma.$transaction(async tx =>
          this.createWoodProductionOrderInTx(tx, dto, undefined, {
            prepared,
            trackingToken,
            attemptedCodes,
            onAttemptedCode: (code) => {
              lastAttemptedCode = code;
            },
          }),
        );
        break;
      } catch (err: any) {
        const isUniqueViolation =
          err?.code === 'P2002' ||
          (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002');
        if (!isUniqueViolation) throw err;

        const target = Array.isArray(err?.meta?.target)
          ? err.meta.target.join(',')
          : String(err?.meta?.target ?? '');

        if (clientRequestId && (target.includes('clientRequestId') || !target)) {
          const existingByReq = await this.prisma.productionOrder.findUnique({
            where: { clientRequestId },
            include: this.orderCreateInclude,
          });
          if (existingByReq) return existingByReq;
        }

        if (lastAttemptedCode) {
          attemptedCodes.push(lastAttemptedCode);
        }
        if (target.includes('trackingToken')) {
          trackingToken = randomUUID().replace(/-/g, '').slice(0, 12);
        }
        if (attempt >= 5) {
          throw err;
        }
      }
    }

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
  async advanceOrderStage(
    productionOrderId: string,
    dto: AdvanceStageDto,
    currentUser?: { userId?: string; id?: string; username?: string; fullName?: string },
  ) {
    const trimmedReason = typeof dto?.reason === 'string' ? dto.reason.trim() : '';
    if (!trimmedReason) {
      throw new BadRequestException('دلیل تغییر دستی مرحله الزامی است');
    }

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
    if ((order as any).isPaused === true) {
      throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
    }

    const rawStage = String(dto.stage ?? '').trim().toUpperCase();
    const isExplicitCompleted = rawStage === 'COMPLETED';
    const normalizedTarget = isExplicitCompleted ? 'INST' : normalizeStationCode(rawStage);
    const newStage = isExplicitCompleted ? 'COMPLETED' : (normalizedTarget || rawStage);
    const targetStation = isExplicitCompleted ? 'INST' : newStage;
    const isFinished = isExplicitCompleted || newStage === 'INST';

    const items = await this.prisma.cuttingListItem.findMany({
      where: { productionOrderId },
    });

    if (isFinished) {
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

    const now = new Date();
    const nowIso = now.toISOString();
    const normalizedRoute = (order.customRoute || [])
      .map((c) => normalizeStationCode(c))
      .filter((c) => CANONICAL_STATION_ORDER.includes(c));
    const effectiveRoute =
      normalizedRoute.length > 0 ? normalizedRoute : ['SAW', 'EDGE', 'CNC', 'ASSM', 'QC_PACK'];
    const targetCanonicalOrder = getStationOrder(targetStation);
    const targetRouteIdx = effectiveRoute.indexOf(targetStation);
    const priorStations =
      targetRouteIdx >= 0
        ? effectiveRoute.slice(0, targetRouteIdx)
        : targetCanonicalOrder > 0
          ? effectiveRoute.filter((st) => {
              const stOrder = getStationOrder(st);
              return stOrder >= 0 && stOrder < targetCanonicalOrder;
            })
          : [];
    const completedForTarget = isFinished
      ? Array.from(new Set([...effectiveRoute, targetStation]))
      : priorStations;

    const syncedItems: any[] = [];
    const autoUsageBuckets: Array<{ stationCode: string; item: any; pieceCount: number }> = [];
    for (const item of items) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const itemRoute = resolvePieceRoute(order.customRoute, item).route;
      const existingPieces =
        Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
          ? JSON.parse(JSON.stringify(item.pieceStatuses))
          : Array.from({ length: qty }, (_, idx) => ({
              index: idx + 1,
              pieceBarcode: resolvePieceBarcode(item, idx + 1),
              currentStationCode: item.currentStationCode || effectiveRoute[0] || 'SAW',
              status: item.status || 'PENDING',
              completedStations: Array.isArray(item.completedStations)
                ? [...item.completedStations]
                : [],
              defectReason: null,
              defectNotes: null,
              disposition: null,
              updatedAt: nowIso,
            }));

      const newlyCompletedByStation = new Map<string, number>();
      const updatedPieces = existingPieces.map((piece: any) => {
        const pStatus = String(piece?.status || '').trim().toUpperCase();
        if (pStatus === 'SCRAPPED') return piece;
        if (!isFinished && ['COMPLETED', 'DONE', 'INSTALLED', 'FINISHED'].includes(pStatus)) {
          return piece;
        }
        const existingCompleted = Array.isArray(piece?.completedStations)
          ? piece.completedStations
              .map((c: unknown) => normalizeStationCode(String(c || '')))
              .filter(Boolean)
          : [];
        const mergedCompleted = Array.from(
          new Set([
            ...existingCompleted.filter((st: string) => {
              const o = getStationOrder(st);
              return targetCanonicalOrder < 0 || o < 0 || o < targetCanonicalOrder || isFinished;
            }),
            ...completedForTarget,
          ]),
        );
        const existingSet = new Set(existingCompleted);
        for (const st of mergedCompleted) {
          if (existingSet.has(st)) continue;
          if (itemRoute.length > 0 && !itemRoute.includes(st)) continue;
          newlyCompletedByStation.set(st, (newlyCompletedByStation.get(st) ?? 0) + 1);
        }
        return {
          ...piece,
          currentStationCode: targetStation,
          status: isFinished ? 'COMPLETED' : 'ACCEPTED',
          completedStations: mergedCompleted,
          updatedAt: nowIso,
        };
      });
      for (const [st, count] of newlyCompletedByStation.entries()) {
        if (count > 0) autoUsageBuckets.push({ stationCode: st, item, pieceCount: count });
      }

      const itemCompleted = Array.from(
        new Set([
          ...(Array.isArray(item.completedStations)
            ? item.completedStations
                .map((c: unknown) => normalizeStationCode(String(c || '')))
                .filter((st: string) => {
                  const o = getStationOrder(st);
                  return targetCanonicalOrder < 0 || o < 0 || o < targetCanonicalOrder || isFinished;
                })
            : []),
          ...completedForTarget,
        ]),
      );

      const passedSaw =
        isFinished || itemCompleted.includes('SAW') || targetCanonicalOrder > getStationOrder('SAW');
      const passedEdge =
        isFinished || itemCompleted.includes('EDGE') || targetCanonicalOrder > getStationOrder('EDGE');
      const passedCnc =
        isFinished || itemCompleted.includes('CNC') || targetCanonicalOrder > getStationOrder('CNC');
      const passedAssm =
        isFinished || itemCompleted.includes('ASSM') || targetCanonicalOrder > getStationOrder('ASSM');

      const updateData = {
        currentStationCode: targetStation,
        status: isFinished ? 'COMPLETED' : 'ACCEPTED',
        completedStations: itemCompleted,
        pieceStatuses: updatedPieces as unknown as Prisma.InputJsonValue,
        isCut: passedSaw,
        isEdged: passedEdge,
        isCncDone: passedCnc,
        isAssembled: passedAssm,
      };

      await this.prisma.cuttingListItem.update({
        where: { id: item.id },
        data: updateData,
      });

      syncedItems.push({ ...item, ...updateData });
    }

    const pieceMetrics = aggregateOrderPieceMetrics(
      syncedItems,
      order.customRoute,
      newStage,
      isFinished ? 'COMPLETED' : 'IN_PROGRESS',
    );

    let progressPercent: number;
    if (isFinished) {
      progressPercent = 100;
    } else if (pieceMetrics.piecesTotal > 0) {
      progressPercent = pieceMetrics.progressPercent;
    } else if (targetRouteIdx >= 0) {
      progressPercent = Math.round((targetRouteIdx / effectiveRoute.length) * 100);
    } else if (targetCanonicalOrder >= 0) {
      progressPercent = Math.round(((targetCanonicalOrder + 1) / CANONICAL_STATION_ORDER.length) * 100);
    } else {
      progressPercent = order.progressPercent;
    }

    const prevStageStart = order.currentStationStartedAt ?? order.startDate;
    const stageElapsedMinutes = prevStageStart
      ? Math.max(0, (now.getTime() - new Date(prevStageStart).getTime()) / 60000)
      : 0;
    const nextStageActualMinutes =
      Math.round(((order.actualMinutes || 0) + stageElapsedMinutes) * 100) / 100;

    const updatedOrder = await this.prisma.productionOrder.update({
      where: { id: productionOrderId },
      data: {
        currentStage: newStage,
        progressPercent,
        status: isFinished ? 'COMPLETED' : 'IN_PROGRESS',
        currentStationStartedAt: now,
        ...(stageElapsedMinutes > 0 ? { actualMinutes: nextStageActualMinutes } : {}),
        actualEndDate: isFinished ? (order.actualEndDate ?? now) : undefined,
      },
    });

    const fromStation = normalizeStationCode(order.currentStage || effectiveRoute[0] || 'SAW') || 'SAW';
    const operatorName =
      dto.operatorName?.trim() ||
      currentUser?.fullName ||
      currentUser?.username ||
      'مدیر کارگاه';
    const operatorUserId = currentUser?.userId ?? currentUser?.id ?? null;

    const overrideLog = await this.prisma.stationHandoverLog.create({
      data: {
        productionOrderId,
        partId: null,
        fromStationCode: fromStation,
        toStationCode: targetStation,
        operatorName,
        operatorUserId,
        pieceIndex: 1,
        status: 'ACCEPTED',
        defectReason: null,
        defectNotes: `تغییر دستی مرحله (${fromStation} -> ${targetStation}): ${trimmedReason}${dto.notes?.trim() ? ` | ${dto.notes.trim()}` : ''}`,
        disposition: 'MANUAL_STAGE_OVERRIDE',
      },
    });

    for (const bucket of autoUsageBuckets) {
      await this.accrueStationMachineAndToolUsageInTx(this.prisma, {
        stationCode: bucket.stationCode,
        orderId: productionOrderId,
        orderCode: order.code,
        part: bucket.item,
        pieceCount: bucket.pieceCount,
        sourceEventKey: `ADVANCE:${overrideLog.id}:${bucket.stationCode}:${bucket.item.id}`,
        userId: operatorUserId,
      });
    }

    // ثبت لاگ ممیزی کارگاه
    await this.prisma.productionScanLog.create({
      data: {
        productionOrderId,
        barcode: order.code,
        operatorName,
        stationCode: newStage,
        action: `ارتقای وضعیت مرحله سفارش به ${newStage} توسط پرسنل`,
        isSuccess: true,
        message: dto.notes?.trim() ? `${trimmedReason} | ${dto.notes.trim()}` : trimmedReason,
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
  private normalizeWarehouseScope(warehouseId?: string | null): string | undefined {
    const trimmed = typeof warehouseId === 'string' ? warehouseId.trim() : '';
    if (!trimmed || trimmed.toUpperCase() === 'ALL') return undefined;
    return trimmed;
  }

  private normalizeMaterialLookupText(value?: string | null): string {
    if (!value) return '';
    return normalizePersian(String(value))
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[\u200c\u200b]/g, ' ')
      .replace(/[_\-/\\()[\]،,.:;]+/g, ' ')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extractThicknessHint(normalizedText: string): number | null {
    const match = normalizedText.match(/(?:^|\s)(3|6|8|12|16|18|25|32)(?:\s*(?:mm|میل|میلیمتر|میلی متر))?(?:\s|$)/i);
    return match ? Number(match[1]) : null;
  }

  private matchCatalogProductForMaterial(
    materialName: string,
    catalog: Array<{ id: string; name: string; sku: string; unit: string; thicknessMm?: number | null }>,
    thicknessHintMm?: number | null,
  ) {
    const queryNorm = this.normalizeMaterialLookupText(materialName);
    if (!queryNorm || catalog.length === 0) return null;

    const queryThickness =
      this.extractThicknessHint(queryNorm) ??
      (typeof thicknessHintMm === 'number' && Number.isFinite(thicknessHintMm) && thicknessHintMm > 0
        ? thicknessHintMm
        : null);
    const queryTokens = queryNorm
      .split(' ')
      .filter((t) => t.length >= 2 || /^\d+$/.test(t));

    // 1. Exact normalized match on name or SKU
    for (const product of catalog) {
      const nameNorm = this.normalizeMaterialLookupText(product.name);
      const skuNorm = this.normalizeMaterialLookupText(product.sku);
      if (nameNorm === queryNorm || (skuNorm && skuNorm === queryNorm)) {
        return product;
      }
    }

    // 2. Best substring / token overlap match
    let bestProduct: (typeof catalog)[number] | null = null;
    let bestScore = 0;

    for (const product of catalog) {
      const nameNorm = this.normalizeMaterialLookupText(product.name);
      const skuNorm = this.normalizeMaterialLookupText(product.sku);
      if (!nameNorm && !skuNorm) continue;

      const prodThickness = product.thicknessMm ?? this.extractThicknessHint(nameNorm);
      if (queryThickness != null && prodThickness != null && queryThickness !== prodThickness) {
        continue;
      }

      let score = 0;
      if (nameNorm && (nameNorm.includes(queryNorm) || queryNorm.includes(nameNorm))) {
        const lenRatio = Math.min(nameNorm.length, queryNorm.length) / Math.max(nameNorm.length, queryNorm.length);
        score = 80 + lenRatio * 20;
      } else if (skuNorm && (skuNorm.includes(queryNorm) || queryNorm.includes(skuNorm))) {
        score = 75;
      } else if (queryTokens.length > 0) {
        const prodTokens = new Set(
          `${nameNorm} ${skuNorm}`
            .split(' ')
            .filter((t) => t.length >= 2 || /^\d+$/.test(t)),
        );
        let matched = 0;
        for (const token of queryTokens) {
          if (prodTokens.has(token) || nameNorm.includes(token)) {
            matched += 1;
          }
        }
        const coverage = matched / queryTokens.length;
        if (matched >= 2 && coverage >= 0.6) {
          score = 50 + coverage * 25;
        } else if (queryTokens.length === 1 && matched === 1 && queryTokens[0].length >= 3) {
          score = 55;
        }
      }

      if (score > 0 && queryThickness != null && prodThickness === queryThickness) {
        score += 5;
      }

      if (score > bestScore) {
        bestScore = score;
        bestProduct = product;
      }
    }

    return bestProduct;
  }

  private async loadAggregatedInventoryByProduct(
    db: Prisma.TransactionClient,
    productIds: string[],
    scopedWarehouseId?: string,
  ): Promise<{
    totals: Map<string, number>;
    warehousesByProductId: Map<string, Array<{ warehouseId: string; warehouseName: string; qty: number }>>;
  }> {
    const totals = new Map<string, number>();
    const warehousesByProductId = new Map<string, Array<{ warehouseId: string; warehouseName: string; qty: number }>>();
    if (!productIds.length) return { totals, warehousesByProductId };

    const locationFilter: Prisma.LocationWhereInput = {
      isActive: true,
      deletedAt: null,
      warehouse: { isActive: true },
      ...(scopedWarehouseId ? { warehouseId: scopedWarehouseId } : {}),
    };

    const inventoryDelegate = (db as any).inventory;
    let hasGroupByTotals = false;

    if (typeof inventoryDelegate?.groupBy === 'function') {
      const stock = await db.inventory.groupBy({
        by: ['productId'],
        where: {
          productId: { in: productIds },
          location: locationFilter,
        },
        _sum: { quantity: true },
      });
      for (const row of stock) {
        totals.set(row.productId, row._sum.quantity ?? 0);
      }
      hasGroupByTotals = true;
    }

    if (typeof inventoryDelegate?.findMany === 'function') {
      const rows = await db.inventory.findMany({
        where: {
          productId: { in: productIds },
          quantity: { gt: 0 },
          location: locationFilter,
        },
        select: {
          productId: true,
          quantity: true,
          location: {
            select: {
              warehouseId: true,
              warehouse: { select: { id: true, name: true } },
            },
          },
        },
      });

      const perProductWarehouse = new Map<
        string,
        Map<string, { warehouseId: string; warehouseName: string; qty: number }>
      >();
      for (const row of rows) {
        const qty = Number(row.quantity) || 0;
        if (qty <= 0) continue;
        if (!hasGroupByTotals) {
          totals.set(row.productId, (totals.get(row.productId) ?? 0) + qty);
        }
        const whKey = row.location?.warehouse?.id ?? row.location?.warehouseId ?? 'default';
        const warehouseName = row.location?.warehouse?.name?.trim() || 'انبار';
        let whMap = perProductWarehouse.get(row.productId);
        if (!whMap) {
          whMap = new Map();
          perProductWarehouse.set(row.productId, whMap);
        }
        const existing = whMap.get(whKey);
        if (existing) {
          existing.qty += qty;
        } else {
          whMap.set(whKey, { warehouseId: whKey, warehouseName, qty });
        }
      }

      for (const [productId, whMap] of perProductWarehouse.entries()) {
        warehousesByProductId.set(
          productId,
          Array.from(whMap.values()).sort((a, b) => b.qty - a.qty),
        );
      }
    }

    return { totals, warehousesByProductId };
  }

  async checkOrderMaterialsStock(
    dto: CheckOrderMaterialsStockDto,
    db: Prisma.TransactionClient = this.prisma,
  ) {
    const scopedWarehouseId = this.normalizeWarehouseScope(dto?.warehouseId);
    const warehouseScope = scopedWarehouseId ?? 'ALL';
    const items = Array.isArray(dto?.materials) ? dto.materials : [];
    if (!items.length) {
      return { warehouseScope, hasShortage: false, materials: [] };
    }

    const explicitIds = Array.from(
      new Set(
        items
          .map((item) => (typeof item.productId === 'string' ? item.productId.trim() : ''))
          .filter(Boolean),
      ),
    );

    const productById = new Map<
      string,
      { id: string; name: string; sku: string; unit: string; thicknessMm?: number | null }
    >();
    let allActiveProducts: Array<{
      id: string;
      name: string;
      sku: string;
      unit: string;
      thicknessMm?: number | null;
    }> | null = null;

    if (explicitIds.length && typeof (db as any).product?.findMany === 'function') {
      const explicitProducts = await db.product.findMany({
        where: { id: { in: explicitIds }, isActive: true },
        select: { id: true, name: true, sku: true, unit: true, thicknessMm: true },
      });
      for (const prod of explicitProducts) {
        productById.set(prod.id, prod);
      }
    }

    const needsCatalogLookup = items.some((item) => {
      const pid = typeof item.productId === 'string' ? item.productId.trim() : '';
      return !pid || !productById.has(pid);
    });
    if (needsCatalogLookup && typeof (db as any).product?.findMany === 'function') {
      allActiveProducts = await db.product.findMany({
        where: { isActive: true },
        select: { id: true, name: true, sku: true, unit: true, thicknessMm: true },
      });
    }

    const resolvedItems = items.map((item) => {
      const trimmedId = typeof item.productId === 'string' ? item.productId.trim() : '';
      const matched =
        (trimmedId ? productById.get(trimmedId) : null) ??
        (allActiveProducts
          ? this.matchCatalogProductForMaterial(item.name, allActiveProducts, item.thicknessMm)
          : null);
      return {
        raw: item,
        matched,
      };
    });

    const matchedProductIds = Array.from(
      new Set(resolvedItems.map((entry) => entry.matched?.id).filter((id): id is string => Boolean(id))),
    );

    const { totals, warehousesByProductId } = await this.loadAggregatedInventoryByProduct(
      db,
      matchedProductIds,
      scopedWarehouseId,
    );

    const materials = resolvedItems.map(({ raw, matched }) => {
      const requiredQty = Number(Number(raw.quantity ?? 0).toPrecision(12));
      const unit = raw.unit?.trim() || matched?.unit?.trim() || 'عدد';
      if (!matched) {
        return {
          materialName: raw.name.trim(),
          productId: null as string | null,
          unit,
          requiredQty,
          stockQty: 0,
          shortageQty: 0,
          status: 'UNMAPPED' as const,
          warehouses: [] as Array<{ warehouseId: string; warehouseName: string; qty: number }>,
        };
      }

      const stockQty = totals.get(matched.id) ?? 0;
      const shortageQty = Math.max(0, Number((requiredQty - stockQty).toPrecision(12)));
      const status: 'OK' | 'SHORTAGE' = shortageQty > 0 ? 'SHORTAGE' : 'OK';
      return {
        materialName: raw.name.trim() || matched.name,
        productId: matched.id,
        unit,
        requiredQty,
        stockQty,
        shortageQty,
        status,
        warehouses: warehousesByProductId.get(matched.id) ?? [],
      };
    });

    const hasShortage = materials.some((row) => row.status === 'SHORTAGE');
    return {
      warehouseScope,
      hasShortage,
      materials,
    };
  }

  async checkOrderMaterialsFeasibility(productionOrderId: string, warehouseId?: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: productionOrderId },
      select: {
        id: true, code: true, bomId: true, targetQuantity: true, intakeStage: true, initialMaterials: true,
        warehouseId: true, priority: true, dueDate: true, createdAt: true,
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');
    const requestedScope = this.normalizeWarehouseScope(warehouseId !== undefined ? warehouseId : order.warehouseId) ?? 'ALL';
    const result = this.isDesignPending(order)
      ? { warehouseScope: requestedScope, feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] }
      : await this.orderStock(this.prisma, order, warehouseId);
    return { productionOrderId, orderCode: order.code, ...result };
  }

  /** آمادگی طراحی/اندازه‌گیری — اولویت با intakeStage و بازگشت به JSON قدیمی. */
  private isDesignPending(
    orderOrSpecs?: { intakeStage?: IntakeStage | string | null; initialMaterials?: Prisma.JsonValue | null } | Prisma.JsonObject | null,
  ) {
    return isOrderDesignPending(orderOrSpecs);
  }

  /**
   * صف تقاضای رقیب: سفارش‌های فعال همان انبار بر اساس اولویت، موعد تحویل و
   * زمان ثبت مرتب می‌شوند. سفارش جاری فقط بعد از سفارش‌های بالاتر، سهم موجودی
   * می‌گیرد؛ هیچ رزروی ساخته نمی‌شود. مقدار مصرف‌شدهٔ رقیب از تقاضای باقی‌مانده
   * کم می‌شود چون قبلاً از موجودی خارج شده است.
   */
  private releaseRank(order: { id: string; priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null }) {
    const time = (value?: Date | string | null) => value ? new Date(value).getTime() : Number.MAX_SAFE_INTEGER;
    return { due: time(order.dueDate), priority: order.priority ?? 1, created: time(order.createdAt) };
  }

  private competesBefore(
    candidate: { id: string; priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null },
    current: { id: string; priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null },
  ) {
    const a = this.releaseRank(candidate);
    const b = this.releaseRank(current);
    // اولویت اضطراری اول، بعد زودترین موعد تحویل، بعد قدیمی‌ترین ثبت.
    if (a.priority !== b.priority) return a.priority > b.priority;
    if (a.due !== b.due) return a.due < b.due;
    if (a.created !== b.created) return a.created < b.created;
    return candidate.id < current.id;
  }

  private async competingDemand(
    db: Prisma.TransactionClient,
    order: { id: string; priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null },
    warehouseId: string | null | undefined,
    materialIds: Set<string>,
  ) {
    if (!materialIds.size) return new Map<string, number>();
    if (!(db as any).productionOrder?.findMany) return new Map<string, number>();
    const candidates = await db.productionOrder.findMany({
      where: {
        id: { not: order.id },
        ...(warehouseId ? { warehouseId } : {}),
        status: { in: ['IN_PROGRESS', 'QUALITY_CHECK'] },
      },
      select: { id: true, priority: true, dueDate: true, createdAt: true, bomId: true, targetQuantity: true },
    });
    const higher = candidates.filter((candidate) => this.competesBefore(candidate, order));
    if (!higher.length) return new Map<string, number>();
    if (!(db as any).billOfMaterials?.findMany) return new Map<string, number>();

    const boms = await db.billOfMaterials.findMany({
      where: { id: { in: [...new Set(higher.map((candidate) => candidate.bomId))] } },
      select: { id: true, quantity: true, items: { select: { materialId: true, quantity: true, scrapPercentage: true } } },
    });
    const bomById = new Map(boms.map((bom) => [bom.id, bom]));
    const demand = new Map<string, number>();
    for (const candidate of higher) {
      const bom = bomById.get(candidate.bomId);
      if (!bom || bom.quantity <= 0) continue;
      const multiplier = candidate.targetQuantity / bom.quantity;
      for (const item of bom.items) {
        if (!materialIds.has(item.materialId) || item.quantity <= 0) continue;
        const quantity = item.quantity * multiplier * (1 + Math.max(0, item.scrapPercentage) / 100);
        demand.set(item.materialId, (demand.get(item.materialId) ?? 0) + quantity);
      }
    }

    if (!(db as any).productionMaterialIssue?.groupBy) return demand;
    const consumed = await db.productionMaterialIssue.groupBy({
      by: ['materialId'],
      where: {
        productionOrderId: { in: higher.map((candidate) => candidate.id) },
        materialId: { in: [...materialIds] },
        isReturned: false,
      },
      _sum: { issuedQuantity: true },
    });
    for (const row of consumed) {
      demand.set(row.materialId, Math.max(0, (demand.get(row.materialId) ?? 0) - (row._sum.issuedQuantity ?? 0)));
    }
    return demand;
  }

  private async orderStock(
    db: Prisma.TransactionClient,
    order: {
      id: string; bomId: string; targetQuantity: number; warehouseId: string | null;
      priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null;
    },
    overrideWarehouseId?: string,
  ): Promise<{
    warehouseId: string | null;
    warehouseScope?: string;
    feasibilityStatus: string;
    hasShortage: boolean;
    materials: any[];
  }> {
    const rawWarehouseId = overrideWarehouseId !== undefined ? overrideWarehouseId : order.warehouseId;
    const scopedWarehouseId = this.normalizeWarehouseScope(rawWarehouseId) ?? null;
    const warehouseScope = scopedWarehouseId ?? 'ALL';
    if (!order.bomId) {
      return { warehouseId: scopedWarehouseId, warehouseScope, feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] };
    }
    const stock = await this.checkBomStock(
      order.bomId,
      order.targetQuantity,
      scopedWarehouseId ?? undefined,
      db,
      { allowMissingBom: true },
    );
    if (stock.feasibilityStatus === 'PENDING_SPECIFICATIONS') {
      return { warehouseId: scopedWarehouseId, ...stock };
    }

    const materialIds = new Set(stock.materials.map((row) => row.productId));
    type IssuedAggregate = { materialId: string; _sum: { issuedQuantity: number | null } };
    const issuedAggregatesRaw = (db as any).productionMaterialIssue?.groupBy
      ? db.productionMaterialIssue.groupBy({
          by: ['materialId'],
          where: { productionOrderId: order.id, isReturned: false },
          _sum: { issuedQuantity: true },
        })
      : Promise.resolve([] as IssuedAggregate[]);
    const issuedAggregates: Promise<IssuedAggregate[]> = issuedAggregatesRaw;
    const [issues, competing] = await Promise.all([
      issuedAggregates,
      this.competingDemand(db, order, scopedWarehouseId, materialIds),
    ]);

    const materials = stock.materials.map((row) => {
      const issuedQty = issues.find((issue) => issue.materialId === row.productId)?._sum.issuedQuantity ?? 0;
      const competingDemandQty = Math.max(0, competing.get(row.productId) ?? 0);
      const availableQty = Math.max(0, row.stockQty - competingDemandQty);
      const shortageQty = Math.max(0, Math.ceil(row.requiredQty) - issuedQty - availableQty);
      return {
        ...row,
        totalStockQty: row.stockQty,
        stockQty: availableQty,
        competingDemandQty,
        issuedQty,
        shortageQty,
        status: shortageQty > 0 ? 'SHORTAGE' : 'AVAILABLE',
      };
    });
    const hasShortage = materials.some((row) => row.shortageQty > 0);
    return {
      ...stock,
      warehouseId: scopedWarehouseId,
      warehouseScope,
      materials,
      hasShortage,
      feasibilityStatus: hasShortage ? 'REQUIRES_PURCHASE' : 'READY_FOR_PRODUCTION',
    };
  }

  reconcileOrderShortages(id: string) {
    return this.prisma.$transaction(async db => {
      const order = await db.productionOrder.findUniqueOrThrow({ where: { id } });
      return this.syncOrderShortages(db, order);
    });
  }

  /**
   * بعد از رسید خرید، اصلاح مصرف یا تغییر سفارش، کسری همهٔ سفارش‌های باز دوباره
   * محاسبه می‌شود. این کار فقط گزارش/اعلان را تازه می‌کند و رزرو یا حواله نمی‌سازد.
   */
  async reconcileAllOrderShortages() {
    const orders = await this.prisma.productionOrder.findMany({
      where: { status: { in: ['DRAFT', 'IN_PROGRESS', 'QUALITY_CHECK'] } },
      select: { id: true, intakeStage: true, initialMaterials: true },
      take: 500,
    });
    let reconciled = 0;
    let skipped = 0;
    for (const candidate of orders) {
      if (this.isDesignPending(candidate)) {
        skipped++;
        continue;
      }
      try {
        await this.prisma.$transaction(async db => {
          const order = await db.productionOrder.findUnique({ where: { id: candidate.id } });
          if (!order) return;
          await this.syncOrderShortages(db, order);
        });
        reconciled++;
      } catch (error) {
        skipped++;
        this.logger.warn(`Shortage reconcile skipped for ${candidate.id}: ${(error as Error)?.message}`);
      }
    }
    return { checked: orders.length, reconciled, skipped };
  }

  /**
   * فقط بازرسی موجودی و به‌روزرسانی فهرست کسری. عمداً هیچ `ProductionMaterialIssue`
   * یا `InventoryLog` نمی‌سازد: آزادسازی سفارش نباید رزرو یا مصرف خودکار بسازد.
   * نام قدیمی برای سازگاری نگه داشته شده است.
   */
  async inspectOrderForRelease(
    db: Prisma.TransactionClient,
    order: {
      id: string; code: string; warehouseId: string | null; bomId: string; targetQuantity: number;
      priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null;
    },
  ) {
    // All release paths take this transaction lock before inspecting available stock.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(40712531)`;
    const result = await this.syncOrderShortages(db, order);
    if (result.warehouseId && result.warehouseId !== order.warehouseId) {
      await db.productionOrder.update({ where: { id: order.id }, data: { warehouseId: result.warehouseId } });
    }
    return result;
  }

  reserveForStart(
    db: Prisma.TransactionClient,
    order: {
      id: string; code: string; warehouseId: string | null; bomId: string; targetQuantity: number;
      priority?: number | null; dueDate?: Date | string | null; createdAt?: Date | string | null;
    },
  ) {
    return this.inspectOrderForRelease(db, order);
  }

  private async checkShortagesOnRegistration(db: Prisma.TransactionClient, order: {
    id: string; code: string; bomId: string; targetQuantity: number; warehouseId: string | null; intakeStage?: IntakeStage | null; initialMaterials: Prisma.JsonValue;
  }) {
    if (this.isDesignPending(order)) return;
    await this.syncOrderShortages(db, order);
  }

  /**
   * گیرندگان اعلان کسری: اول انتخاب ذخیره‌شده در تنظیمات، بعد لیست صریح محیط،
   * و در آخر نقش‌ها/مجوز خرید. نصب‌های قدیمی که هنوز انتخابی ذخیره نکرده‌اند
   * همان رفتار قبلی را می‌گیرند.
   */
  private async resolveShortageRecipients(db: Prisma.TransactionClient) {
    const settings = await db.shopSettings.findUnique({
      where: { id: 'singleton' },
      select: { shortageNotificationUserIds: true },
    });
    const savedIds = (settings?.shortageNotificationUserIds || [])
      .map((id) => id.trim()).filter(Boolean);
    if (savedIds.length) {
      const users = await db.user.findMany({
        where: { isActive: true, id: { in: savedIds } },
        select: { id: true },
      });
      if (users.length) return users;
    }
    const configuredIds = (process.env.SHORTAGE_NOTIFICATION_USER_IDS || '')
      .split(',').map((id) => id.trim()).filter(Boolean);
    if (configuredIds.length) {
      const users = await db.user.findMany({
        where: { isActive: true, id: { in: configuredIds } },
        select: { id: true },
      });
      if (users.length) return users;
    }
    const roles = (process.env.SHORTAGE_NOTIFICATION_ROLES || 'ADMIN,MANAGER')
      .split(',').map((role) => role.trim().toUpperCase()).filter(Boolean);
    return db.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: { in: roles as any } },
          { permissions: { has: 'purchases:manage' } },
        ],
      },
      select: { id: true },
    });
  }

  async syncOrderShortages(db: Prisma.TransactionClient, order: { id: string; code: string; bomId: string; targetQuantity: number; warehouseId: string | null }) {
    const result = await this.orderStock(db, order);
    if (result.feasibilityStatus === 'PENDING_SPECIFICATIONS') return result;
    const shortageWarehouseId =
      result.warehouseId ??
      ((db as any).warehouse?.findFirst
        ? (
            (await db.warehouse.findFirst({ where: { code: 'MDF-MAIN', isActive: true }, select: { id: true } })) ??
            (await db.warehouse.findFirst({ where: { isActive: true }, select: { id: true } }))
          )?.id ?? null
        : null);
    if (!shortageWarehouseId) return result;
    const note = 'کسری مواد سفارش ' + order.code;
    const activeIds: string[] = [];
    for (const row of result.materials.filter(item => item.shortageQty > 0)) {
      const id = 'wood:' + order.id + ':' + row.productId;
      activeIds.push(id);
      const data = { productName: row.materialName, warehouseId: shortageWarehouseId, quantity: Math.ceil(row.shortageQty), note };
      await db.productShortage.upsert({ where: { id }, create: { id, productId: row.productId, ...data }, update: data });
      await db.productShortage.updateMany({ where: { id, status: 'DISMISSED' }, data: { status: 'OPEN', resolvedAt: null } });
    }
    await db.productShortage.updateMany({ where: { id: { startsWith: 'wood:' + order.id + ':', notIn: activeIds }, status: { in: ['OPEN', 'ORDERED'] } }, data: { status: 'DISMISSED', resolvedAt: new Date() } });
    const prefix = 'wood-shortage:' + order.id + ':';
    if (!activeIds.length) {
      await db.staffNotification.updateMany({ where: { id: { startsWith: prefix }, type: 'URGENT' },
        data: { type: 'INFO', isRead: true, readAt: new Date(), message: 'کسری مواد سفارش ' + order.code + ' رفع شد.' } });
    } else {
      const recipients = await this.resolveShortageRecipients(db);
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

  async checkBomStock(
    bomId: string,
    quantity: number,
    warehouseId?: string,
    db: Prisma.TransactionClient = this.prisma,
    options?: { allowMissingBom?: boolean },
  ) {
    if (!Number.isFinite(quantity) || quantity <= 0) throw new BadRequestException('مقدار سفارش باید مثبت باشد.');
    const scopedWarehouseId = this.normalizeWarehouseScope(warehouseId);
    const warehouseScope = scopedWarehouseId ?? 'ALL';
    const pending = { warehouseScope, feasibilityStatus: 'PENDING_SPECIFICATIONS', hasShortage: false, materials: [] };
    const bom = await db.billOfMaterials.findUnique({
      where: { id: bomId },
      select: { quantity: true, items: { include: { material: { select: { name: true, unit: true } } } } },
    });
    if (!bom) {
      if (options?.allowMissingBom) return pending;
      throw new NotFoundException('فرمول ساخت پیدا نشد.');
    }
    if (!Array.isArray(bom.items) || !bom.items.length || !(bom.quantity > 0)) return pending;
    const needs = new Map<string, { materialName: string; unit: string; requiredQty: number }>();
    for (const item of bom.items) {
      const unit = item.unit?.trim() || item.material.unit;
      if (unit !== item.material.unit.trim() || item.quantity <= 0 || item.scrapPercentage < 0) return pending;
      const need = needs.get(item.materialId) || { materialName: item.material.name, unit, requiredQty: 0 };
      need.requiredQty += quantity / bom.quantity * item.quantity * (1 + item.scrapPercentage / 100);
      needs.set(item.materialId, need);
    }
    const { totals, warehousesByProductId } = await this.loadAggregatedInventoryByProduct(
      db,
      [...needs.keys()],
      scopedWarehouseId,
    );
    const materials = [...needs].map(([id, need]) => {
      const stockQty = totals.get(id) ?? 0;
      const requiredQty = Number(need.requiredQty.toPrecision(12));
      const shortageQty = Math.max(0, requiredQty - stockQty);
      return {
        productId: id,
        ...need,
        requiredQty,
        stockQty,
        shortageQty,
        status: shortageQty > 0 ? 'SHORTAGE' : 'AVAILABLE',
        warehouses: warehousesByProductId.get(id) ?? [],
      };
    });
    const hasShortage = materials.some(row => row.shortageQty > 0);
    return { warehouseScope, materials, hasShortage, feasibilityStatus: hasShortage ? 'REQUIRES_PURCHASE' : 'READY_FOR_PRODUCTION' };
  }

  private parseSheetDimensionsMm(raw?: string | null): { widthMm: number; heightMm: number } | null {
    if (!raw || typeof raw !== 'string') return null;
    const normalized = raw
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    const match = normalized.match(/(\d{3,4}(?:\.\d+)?)\s*[x×*]\s*(\d{3,4}(?:\.\d+)?)/i);
    if (!match) return null;
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 200 || b < 200) return null;
    return { widthMm: Math.max(a, b), heightMm: Math.min(a, b) };
  }

  private isSubAssemblyOrCostExemptRow(item: {
    partKind?: string | null;
    sheetNestable?: boolean | null;
    materialCostExempt?: boolean | null;
  }): boolean {
    return (
      item.partKind === 'SUB_ASSEMBLY' ||
      item.sheetNestable === false ||
      item.materialCostExempt === true
    );
  }

  private async extractOrderMaterialRequirements(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      initialMaterials?: Prisma.JsonValue | null;
      cuttingListItems?: Array<{
        partName?: string | null;
        materialType?: string | null;
        lengthMm?: number | null;
        widthMm?: number | null;
        thicknessMm?: number | null;
        quantity?: number | null;
        partKind?: string | null;
        sheetNestable?: boolean | null;
        materialCostExempt?: boolean | null;
        designSnapshot?: Prisma.JsonValue | null;
      }>;
    },
  ): Promise<
    Array<{
      key: string;
      materialName: string;
      normalizedName: string;
      thicknessMm: number | null;
      requiredQty: number;
      unit: string;
      product: {
        id: string;
        name: string;
        sku: string;
        unit: string;
        thicknessMm?: number | null;
        dimensions?: string | null;
      } | null;
    }>
  > {
    const anyTx = tx as any;
    const specs: Record<string, any> =
      order.initialMaterials &&
      typeof order.initialMaterials === 'object' &&
      !Array.isArray(order.initialMaterials)
        ? (order.initialMaterials as Record<string, any>)
        : {};

    const catalog: Array<{
      id: string;
      name: string;
      sku: string;
      unit: string;
      thicknessMm?: number | null;
      dimensions?: string | null;
    }> =
      typeof anyTx.product?.findMany === 'function'
        ? await tx.product.findMany({
            where: { isActive: true },
            select: {
              id: true,
              name: true,
              sku: true,
              unit: true,
              thicknessMm: true,
              dimensions: true,
            },
          })
        : [];
    const productById = new Map(catalog.map((p) => [p.id, p]));

    const rawMappings = Array.isArray(specs.materialMappings) ? specs.materialMappings : [];
    const mappingByNorm = new Map<string, Record<string, any>>();
    for (const m of rawMappings) {
      if (!m || typeof m !== 'object') continue;
      const aliases = [m.rawMaterial, m.materialType, m.materialName, m.productName];
      for (const alias of aliases) {
        const norm = this.normalizeMaterialLookupText(alias);
        if (norm && !mappingByNorm.has(norm)) {
          mappingByNorm.set(norm, m);
        }
      }
    }

    const resolveProductAndMapping = (
      rawName: string,
      explicitProductId?: string | null,
      thicknessMm?: number | null,
    ) => {
      const normName = this.normalizeMaterialLookupText(rawName);
      const mapping = normName ? mappingByNorm.get(normName) ?? null : null;
      const directId =
        (typeof explicitProductId === 'string' && explicitProductId.trim()) ||
        (typeof mapping?.productId === 'string' && mapping.productId.trim()) ||
        '';
      let product = directId ? productById.get(directId) ?? null : null;
      const effectiveThickness =
        (typeof thicknessMm === 'number' && Number.isFinite(thicknessMm) && thicknessMm > 0
          ? thicknessMm
          : null) ??
        (typeof mapping?.thicknessMm === 'number' &&
        Number.isFinite(mapping.thicknessMm) &&
        mapping.thicknessMm > 0
          ? mapping.thicknessMm
          : null) ??
        this.extractThicknessHint(normName);

      if (!product && typeof mapping?.productName === 'string' && mapping.productName.trim()) {
        product = this.matchCatalogProductForMaterial(
          mapping.productName,
          catalog,
          effectiveThickness,
        );
      }
      if (!product && rawName.trim()) {
        product = this.matchCatalogProductForMaterial(rawName, catalog, effectiveThickness);
      }
      return { product, mapping, effectiveThickness, normName };
    };

    const grouped = new Map<
      string,
      {
        materialName: string;
        normalizedName: string;
        thicknessMm: number | null;
        requiredQty: number;
        unit: string;
        product: (typeof catalog)[number] | null;
      }
    >();

    const addRequirement = (
      rawName: string,
      qty: number,
      explicitProductId?: string | null,
      thicknessMm?: number | null,
      unitHint?: string | null,
    ) => {
      const cleanName = String(rawName || '').trim();
      if (!cleanName || !(qty > 0)) return;
      const { product, mapping, effectiveThickness, normName } = resolveProductAndMapping(
        cleanName,
        explicitProductId,
        thicknessMm,
      );
      const mapKey = product ? `prod:${product.id}` : `raw:${normName || cleanName.toLowerCase()}`;
      const existing = grouped.get(mapKey);
      const resolvedUnit = (
        product?.unit?.trim() ||
        (typeof unitHint === 'string' && unitHint.trim()) ||
        (typeof mapping?.unit === 'string' && mapping.unit.trim()) ||
        'ورق'
      );
      if (existing) {
        existing.requiredQty += qty;
      } else {
        grouped.set(mapKey, {
          materialName: product?.name || cleanName,
          normalizedName: normName || cleanName.toLowerCase(),
          thicknessMm: effectiveThickness,
          requiredQty: qty,
          unit: resolvedUnit,
          product,
        });
      }
    };

    // Priority 1: lockedNestingPlan (exact nested sheet counts per material)
    const lockedPlan =
      specs.lockedNestingPlan && typeof specs.lockedNestingPlan === 'object'
        ? (specs.lockedNestingPlan as Record<string, any>)
        : null;
    if (lockedPlan) {
      const resultGroups = Array.isArray(lockedPlan.result?.groups)
        ? lockedPlan.result.groups
        : [];
      if (resultGroups.length > 0) {
        for (const grp of resultGroups) {
          if (!grp || typeof grp !== 'object') continue;
          const rawName = String(
            grp.materialName || grp.materialLabel || grp.materialType || grp.materialId || '',
          ).trim();
          if (!rawName) continue;
          const sheetsArr = Array.isArray(grp.sheets) ? grp.sheets : [];
          let sheetCount = 0;
          if (sheetsArr.length > 0) {
            sheetCount = sheetsArr.filter((s: any) => !s?.isOffcut).length;
          } else {
            sheetCount = Math.max(0, Math.ceil(Number(grp.totalSheetsCount) || 0));
          }
          if (sheetCount > 0) {
            addRequirement(
              rawName,
              sheetCount,
              typeof grp.productId === 'string' ? grp.productId : null,
              Number(grp.thicknessMm) || null,
              'ورق',
            );
          }
        }
      } else if (Array.isArray(lockedPlan.sheets) && lockedPlan.sheets.length > 0) {
        const sheetCounts = new Map<
          string,
          { name: string; productId?: string | null; thicknessMm?: number | null; count: number }
        >();
        for (const sh of lockedPlan.sheets) {
          if (!sh || typeof sh !== 'object' || sh.isOffcut === true) continue;
          const rawName = String(
            sh.materialName || sh.materialLabel || sh.materialType || sh.materialId || '',
          ).trim();
          if (!rawName) continue;
          const norm = this.normalizeMaterialLookupText(rawName) || rawName.toLowerCase();
          const prev = sheetCounts.get(norm);
          if (prev) {
            prev.count += 1;
          } else {
            sheetCounts.set(norm, {
              name: rawName,
              productId: typeof sh.productId === 'string' ? sh.productId : null,
              thicknessMm: Number(sh.thicknessMm) || null,
              count: 1,
            });
          }
        }
        for (const entry of sheetCounts.values()) {
          addRequirement(entry.name, entry.count, entry.productId, entry.thicknessMm, 'ورق');
        }
      }
    }

    const loadOrderCuttingItems = async () =>
      Array.isArray(order.cuttingListItems) && order.cuttingListItems.length > 0
        ? order.cuttingListItems
        : typeof anyTx.cuttingListItem?.findMany === 'function'
          ? await tx.cuttingListItem.findMany({
              where: { productionOrderId: order.id },
              select: {
                partName: true,
                materialType: true,
                lengthMm: true,
                widthMm: true,
                thicknessMm: true,
                quantity: true,
                partKind: true,
                sheetNestable: true,
                materialCostExempt: true,
                designSnapshot: true,
              },
            })
          : [];

    // Priority 2: cuttingListItems grouped by materialType (area / 0.82 yield)
    if (grouped.size === 0) {
      const cuttingItems = await loadOrderCuttingItems();

      if (cuttingItems.length > 0) {
        const byMat = new Map<
          string,
          { rawName: string; totalAreaMm2: number; thicknessMm: number | null }
        >();
        for (const item of cuttingItems) {
          if (this.isSubAssemblyOrCostExemptRow(item)) {
            continue;
          }
          const rawName = String(item.materialType || '').trim() || 'MDF ۱۶ میل';
          const norm = this.normalizeMaterialLookupText(rawName) || rawName.toLowerCase();
          const len = Math.max(0, Number(item.lengthMm) || 0);
          const wid = Math.max(0, Number(item.widthMm) || 0);
          const qty = Math.max(1, Number(item.quantity) || 1);
          const area = len * wid * qty;
          const th =
            typeof item.thicknessMm === 'number' &&
            Number.isFinite(item.thicknessMm) &&
            item.thicknessMm > 0
              ? item.thicknessMm
              : this.extractThicknessHint(norm);
          const prev = byMat.get(norm);
          if (prev) {
            prev.totalAreaMm2 += area;
            if (!prev.thicknessMm && th) prev.thicknessMm = th;
          } else {
            byMat.set(norm, { rawName, totalAreaMm2: area, thicknessMm: th });
          }
        }

        const sawState = lockedPlan?.sawState;
        const sawW = Number(sawState?.sheetWidthMm ?? sawState?.sheetWidth) || 0;
        const sawH = Number(sawState?.sheetHeightMm ?? sawState?.sheetHeight) || 0;

        for (const entry of byMat.values()) {
          const { product, mapping, effectiveThickness } = resolveProductAndMapping(
            entry.rawName,
            null,
            entry.thicknessMm,
          );
          const isThinFiber =
            effectiveThickness != null && effectiveThickness > 0 && effectiveThickness <= 5;
          let sheetAreaMm2 = isThinFiber ? 2440 * 1220 : 3660 * 1830;

          const mapW = Number(mapping?.sheetWidthMm ?? mapping?.sheetLengthMm ?? mapping?.widthMm ?? mapping?.lengthMm) || 0;
          const mapH = Number(mapping?.sheetHeightMm ?? mapping?.heightMm) || 0;
          if (mapW >= 200 && mapH >= 200) {
            sheetAreaMm2 = mapW * mapH;
          } else {
            const parsedDims = this.parseSheetDimensionsMm(product?.dimensions);
            if (parsedDims) {
              sheetAreaMm2 = parsedDims.widthMm * parsedDims.heightMm;
            } else if (!isThinFiber && sawW >= 200 && sawH >= 200) {
              sheetAreaMm2 = sawW * sawH;
            }
          }

          const requiredSheets = Math.max(
            1,
            Math.ceil(entry.totalAreaMm2 / (sheetAreaMm2 * 0.82)),
          );
          addRequirement(
            entry.rawName,
            requiredSheets,
            product?.id ?? null,
            effectiveThickness,
            product?.unit || 'ورق',
          );
        }
      }
    }

    // Priority 3: legacy effectiveBodySheets / effectiveDoorSheets fallback when no cutting list exists
    if (grouped.size === 0) {
      const bodySheets = Number(specs.effectiveBodySheets) || 0;
      const doorSheets = Number(specs.effectiveDoorSheets) || 0;
      let defaultRawMaterial: (typeof catalog)[number] | null =
        catalog.find(
          (p) =>
            p.sku === 'ABAN30-MDF16' ||
            p.name.includes('MDF') ||
            p.name.includes('ام‌دی‌اف'),
        ) ?? null;
      if (!defaultRawMaterial && typeof anyTx.product?.findFirst === 'function') {
        defaultRawMaterial = await anyTx.product.findFirst({
          where: {
            isActive: true,
            OR: [
              { sku: 'ABAN30-MDF16' },
              { name: { contains: 'MDF' } },
              { name: { contains: 'ام‌دی‌اف' } },
            ],
          },
          select: { id: true, name: true, sku: true, unit: true, thicknessMm: true, dimensions: true },
        });
      }
      if (defaultRawMaterial) {
        const neededSheets = Math.max(1, bodySheets + doorSheets);
        grouped.set(`prod:${defaultRawMaterial.id}`, {
          materialName: defaultRawMaterial.name || 'MDF ۱۶ میل',
          normalizedName: this.normalizeMaterialLookupText(defaultRawMaterial.name || 'MDF'),
          thicknessMm: defaultRawMaterial.thicknessMm ?? 16,
          requiredQty: neededSheets,
          unit: (defaultRawMaterial.unit || 'ورق').trim(),
          product: defaultRawMaterial,
        });
      }
    }

    // Surface consumables (LIGHT_LINER, STEEL_STRIP) & hardware accessories (CAPITAL, SHELF, STEMWARE_RACK)
    // flow into BOM/inventory requirements without ever entering sheet-panel counts.
    const cuttingItemsForExtras = await loadOrderCuttingItems();
    for (const item of cuttingItemsForExtras) {
      const snap =
        item.designSnapshot && typeof item.designSnapshot === 'object' && !Array.isArray(item.designSnapshot)
          ? (item.designSnapshot as Record<string, any>)
          : null;
      if (!snap) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      if (snap.bomKind === 'CONSUMABLE' && snap.consumableMeta && typeof snap.consumableMeta === 'object') {
        const meta = snap.consumableMeta as Record<string, any>;
        const linearMeters = Number(meta.linearMeters ?? 0) * qty;
        if (linearMeters > 0) {
          const kindLabel =
            meta.kind === 'LIGHT_LINER'
              ? 'لاینر نوری'
              : meta.kind === 'WATERPROOF_SEAL'
                ? 'نوار آب‌بند پاخور'
                : 'نوار استیل';
          const rawName =
            String(item.partName || '').trim() ||
            `${kindLabel} (${String(meta.variant || 'standard')})`;
          addRequirement(
            rawName,
            Math.round(linearMeters * 1000) / 1000,
            null,
            null,
            'متر',
          );
        }
      } else if (
        snap.bomKind === 'HARDWARE_ACCESSORY' &&
        snap.accessoryMeta &&
        typeof snap.accessoryMeta === 'object'
      ) {
        const meta = snap.accessoryMeta as Record<string, any>;
        const rawName =
          String(item.partName || '').trim() ||
          String(meta.sku || meta.kind || 'اکسسوری');
        addRequirement(rawName, qty, null, null, 'عدد');
      }
    }

    return Array.from(grouped.entries()).map(([key, item]) => ({
      key,
      ...item,
    }));
  }

  async syncAutoBomItemsFromOrder(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      bomId?: string | null;
      status?: string | null;
      targetQuantity?: number | null;
      initialMaterials?: Prisma.JsonValue | null;
      cuttingListItems?: Array<{
        partName?: string | null;
        materialType?: string | null;
        lengthMm?: number | null;
        widthMm?: number | null;
        thicknessMm?: number | null;
        quantity?: number | null;
        partKind?: string | null;
        sheetNestable?: boolean | null;
        materialCostExempt?: boolean | null;
        designSnapshot?: Prisma.JsonValue | null;
      }>;
    },
  ) {
    const anyTx = tx as any;
    if (
      !order.bomId ||
      typeof anyTx.bomItem?.findMany !== 'function' ||
      typeof anyTx.bomItem?.create !== 'function'
    ) {
      return { createdCount: 0, matchedCount: 0, unmappedCount: 0 };
    }

    const existingItems = await anyTx.bomItem.findMany({
      where: { bomId: order.bomId },
    });
    if (Array.isArray(existingItems) && existingItems.length > 0) {
      return { createdCount: 0, matchedCount: existingItems.length, unmappedCount: 0 };
    }

    const requirements = await this.extractOrderMaterialRequirements(tx, order);
    if (!requirements.length) {
      return { createdCount: 0, matchedCount: 0, unmappedCount: 0 };
    }

    const bomRecord =
      typeof anyTx.billOfMaterials?.findUnique === 'function'
        ? await tx.billOfMaterials.findUnique({
            where: { id: order.bomId },
            select: { quantity: true },
          })
        : null;
    const bomBaseQty = bomRecord?.quantity && bomRecord.quantity > 0 ? bomRecord.quantity : 1;
    const orderTargetQty =
      order.targetQuantity && order.targetQuantity > 0 ? order.targetQuantity : 1;
    const scaleDivisor = orderTargetQty / bomBaseQty;

    const dedupedByMaterialId = new Map<
      string,
      { materialId: string; quantity: number; unit: string }
    >();
    let unmappedCount = 0;

    for (const req of requirements) {
      if (!req.product) {
        unmappedCount += 1;
        continue;
      }
      const existing = dedupedByMaterialId.get(req.product.id);
      if (existing) {
        existing.quantity += req.requiredQty;
      } else {
        dedupedByMaterialId.set(req.product.id, {
          materialId: req.product.id,
          quantity: req.requiredQty,
          unit: (req.product.unit || req.unit || 'ورق').trim(),
        });
      }
    }

    let createdCount = 0;
    for (const item of dedupedByMaterialId.values()) {
      const quantity =
        scaleDivisor === 1
          ? item.quantity
          : Number((item.quantity / scaleDivisor).toPrecision(12));
      await anyTx.bomItem.create({
        data: {
          bomId: order.bomId,
          materialId: item.materialId,
          quantity,
          unit: item.unit,
        },
      });
      createdCount += 1;
    }

    return {
      createdCount,
      matchedCount: dedupedByMaterialId.size,
      unmappedCount,
    };
  }

  private async resolveWarehouseReceivingLocationId(
    tx: Prisma.TransactionClient,
    warehouseId: string,
  ): Promise<string> {
    const stageCode = `SYS-STAGE-${warehouseId.slice(0, 8)}`;
    const workshopCode = `SYS-WSHOP-${warehouseId.slice(0, 8)}`;

    if (typeof (tx as any).location?.findFirst === 'function') {
      const preferred = await tx.location.findFirst({
        where: {
          warehouseId,
          isActive: true,
          deletedAt: null,
          code: { in: [stageCode, workshopCode] },
        },
        select: { id: true },
      });
      if (preferred) return preferred.id;

      const anyActive = await tx.location.findFirst({
        where: {
          warehouseId,
          isActive: true,
          deletedAt: null,
        },
        orderBy: [{ depth: 'asc' }, { sortOrder: 'asc' }],
        select: { id: true },
      });
      if (anyActive) return anyActive.id;
    }

    const type = await tx.locationType.upsert({
      where: {
        warehouseId_depth: {
          warehouseId,
          depth: 99,
        },
      },
      create: {
        warehouseId,
        depth: 99,
        name: 'سیستمی',
      },
      update: {},
    });

    const created = await tx.location.create({
      data: {
        warehouseId,
        typeId: type.id,
        code: stageCode,
        barcode: stageCode,
        name: 'انبار موقت',
        path: 'انبار موقت',
        depth: 99,
        isActive: true,
      },
      select: { id: true },
    });
    return created.id;
  }

  async getOrderShortageProcurement(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        cuttingListItems: {
          select: {
            partName: true,
            materialType: true,
            lengthMm: true,
            widthMm: true,
            thicknessMm: true,
            quantity: true,
            partKind: true,
            sheetNestable: true,
            materialCostExempt: true,
            designSnapshot: true,
          },
        },
        bom: {
          select: {
            id: true,
            code: true,
            quantity: true,
            items: {
              include: {
                material: {
                  select: { id: true, name: true, sku: true, unit: true, thicknessMm: true },
                },
              },
            },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    let bomItems = order.bom?.items ?? [];
    if (order.bomId && bomItems.length === 0) {
      await this.syncAutoBomItemsFromOrder(this.prisma, order);
      if (typeof (this.prisma as any).bomItem?.findMany === 'function') {
        bomItems = await this.prisma.bomItem.findMany({
          where: { bomId: order.bomId },
          include: {
            material: {
              select: { id: true, name: true, sku: true, unit: true, thicknessMm: true },
            },
          },
        });
      }
    }

    const rawWarehouses =
      typeof (this.prisma as any).warehouse?.findMany === 'function'
        ? await this.prisma.warehouse.findMany({
            where: { isActive: true },
            select: { id: true, code: true, name: true },
            orderBy: { createdAt: 'asc' },
          })
        : [];
    const scopedOrderWarehouseId = this.normalizeWarehouseScope(order.warehouseId);
    let defaultWarehouse: { id: string; code: string; name: string } | null =
      (scopedOrderWarehouseId
        ? rawWarehouses.find((w) => w.id === scopedOrderWarehouseId)
        : undefined) ??
      rawWarehouses.find((w) => w.code === 'MDF-MAIN') ??
      rawWarehouses.find((w) => w.code !== 'WTS') ??
      rawWarehouses[0] ??
      null;
    if (
      !defaultWarehouse &&
      scopedOrderWarehouseId &&
      typeof (this.prisma as any).warehouse?.findFirst === 'function'
    ) {
      defaultWarehouse = await this.prisma.warehouse.findFirst({
        where: { id: scopedOrderWarehouseId },
        select: { id: true, code: true, name: true },
      });
    }
    const defaultWarehouseId = defaultWarehouse?.id ?? scopedOrderWarehouseId ?? null;
    const defaultWarehouseName = defaultWarehouse?.name ?? null;
    const warehouses =
      defaultWarehouse && rawWarehouses.some((w) => w.id === defaultWarehouse!.id)
        ? [defaultWarehouse, ...rawWarehouses.filter((w) => w.id !== defaultWarehouse!.id)]
        : rawWarehouses;

    const bomBaseQty = order.bom?.quantity && order.bom.quantity > 0 ? order.bom.quantity : 1;
    const orderTargetQty = order.targetQuantity && order.targetQuantity > 0 ? order.targetQuantity : 1;

    const mergedByProductId = new Map<
      string,
      {
        productId: string;
        materialName: string;
        sku: string | null;
        unit: string;
        requiredQty: number;
      }
    >();

    for (const item of bomItems) {
      if (!item.material || !(item.quantity > 0)) continue;
      const required =
        (orderTargetQty / bomBaseQty) *
        item.quantity *
        (1 + Math.max(0, item.scrapPercentage ?? 0) / 100);
      const existing = mergedByProductId.get(item.materialId);
      if (existing) {
        existing.requiredQty += required;
      } else {
        mergedByProductId.set(item.materialId, {
          productId: item.materialId,
          materialName: item.material.name,
          sku: item.material.sku ?? null,
          unit: item.unit?.trim() || item.material.unit?.trim() || 'ورق',
          requiredQty: required,
        });
      }
    }

    const extractedReqs = await this.extractOrderMaterialRequirements(this.prisma, order);
    const unmappedItems: Array<{
      key: string;
      productId: null;
      materialName: string;
      sku: null;
      unit: string;
      requiredQty: number;
      issuedQty: number;
      currentStockQty: number;
      shortageQty: number;
      status: 'UNMAPPED';
      warehouseBreakdown: Array<{ warehouseId: string; warehouseName: string; qty: number }>;
    }> = [];

    for (const req of extractedReqs) {
      if (req.product) {
        if (!mergedByProductId.has(req.product.id)) {
          mergedByProductId.set(req.product.id, {
            productId: req.product.id,
            materialName: req.product.name,
            sku: req.product.sku ?? null,
            unit: req.product.unit?.trim() || req.unit || 'ورق',
            requiredQty: req.requiredQty,
          });
        }
      } else {
        const requiredQty = Number(req.requiredQty.toPrecision(12));
        unmappedItems.push({
          key: req.key,
          productId: null,
          materialName: req.materialName,
          sku: null,
          unit: req.unit || 'ورق',
          requiredQty,
          issuedQty: 0,
          currentStockQty: 0,
          shortageQty: requiredQty,
          status: 'UNMAPPED',
          warehouseBreakdown: [],
        });
      }
    }

    const productIds = Array.from(mergedByProductId.keys());
    const scopedWarehouseId = this.normalizeWarehouseScope(order.warehouseId);

    const [allInventory, scopedInventory, issuedRows] = await Promise.all([
      this.loadAggregatedInventoryByProduct(this.prisma, productIds, undefined),
      scopedWarehouseId
        ? this.loadAggregatedInventoryByProduct(this.prisma, productIds, scopedWarehouseId)
        : Promise.resolve(null),
      productIds.length > 0 && typeof (this.prisma as any).productionMaterialIssue?.groupBy === 'function'
        ? this.prisma.productionMaterialIssue.groupBy({
            by: ['materialId'],
            where: { productionOrderId: order.id, isReturned: false },
            _sum: { issuedQuantity: true },
          })
        : Promise.resolve([] as Array<{ materialId: string; _sum: { issuedQuantity: number | null } }>),
    ]);

    const issuedByProductId = new Map(
      issuedRows.map((row) => [row.materialId, row._sum.issuedQuantity ?? 0]),
    );

    const mappedItems = Array.from(mergedByProductId.values()).map((entry) => {
      const requiredQty = Number(entry.requiredQty.toPrecision(12));
      const issuedQty = issuedByProductId.get(entry.productId) ?? 0;
      const currentStockQty =
        (scopedInventory ? scopedInventory.totals.get(entry.productId) : allInventory.totals.get(entry.productId)) ??
        0;
      const shortageQty = Math.max(
        0,
        Number((Math.ceil(requiredQty) - issuedQty - currentStockQty).toPrecision(12)),
      );
      const status: 'OK' | 'SHORTAGE' = shortageQty > 0 ? 'SHORTAGE' : 'OK';
      return {
        key: entry.productId,
        productId: entry.productId,
        materialName: entry.materialName,
        sku: entry.sku,
        unit: entry.unit,
        requiredQty,
        issuedQty,
        currentStockQty,
        shortageQty,
        status,
        warehouseBreakdown: allInventory.warehousesByProductId.get(entry.productId) ?? [],
      };
    });

    const items = [...mappedItems, ...unmappedItems];
    const unmappedCount = items.filter((i) => i.status === 'UNMAPPED').length;
    const shortageCount = items.filter((i) => i.status === 'SHORTAGE').length;
    const hasShortage = shortageCount > 0 || unmappedCount > 0;
    const canReleaseNow =
      order.status === 'DRAFT' &&
      !this.isDesignPending(order) &&
      items.length > 0 &&
      unmappedCount === 0 &&
      shortageCount === 0;

    return {
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customerName || 'مشتری مستقیم',
      status: order.status,
      intakeStage: order.intakeStage ?? null,
      defaultWarehouseId,
      defaultWarehouseName,
      warehouses,
      hasShortage,
      unmappedCount,
      shortageCount,
      canReleaseNow,
      items,
    };
  }

  async procureOrderShortages(
    orderId: string,
    dto: ProcureOrderShortagesDto,
    currentUser?: any,
  ) {
    const actorUserId = currentUser?.userId ?? currentUser?.id ?? null;

    const txResult = await this.prisma.$transaction(async (tx) => {
      const order = await tx.productionOrder.findUnique({
        where: { id: orderId },
      });
      if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

      const requestedWarehouseId =
        typeof dto.warehouseId === 'string' ? dto.warehouseId.trim() : '';
      let warehouse: { id: string; code: string; name: string } | null = null;
      if (requestedWarehouseId) {
        warehouse = await tx.warehouse.findFirst({
          where: { id: requestedWarehouseId, isActive: true },
          select: { id: true, code: true, name: true },
        });
      } else {
        const scopedOrderWarehouseId = this.normalizeWarehouseScope(order.warehouseId);
        if (scopedOrderWarehouseId) {
          warehouse = await tx.warehouse.findFirst({
            where: { id: scopedOrderWarehouseId, isActive: true },
            select: { id: true, code: true, name: true },
          });
        }
        if (!warehouse) {
          warehouse =
            (await tx.warehouse.findFirst({
              where: { code: 'MDF-MAIN', isActive: true },
              select: { id: true, code: true, name: true },
            })) ??
            (await tx.warehouse.findFirst({
              where: { isActive: true, code: { not: 'WTS' } },
              select: { id: true, code: true, name: true },
              orderBy: { createdAt: 'asc' },
            })) ??
            (await tx.warehouse.findFirst({
              where: { isActive: true },
              select: { id: true, code: true, name: true },
              orderBy: { createdAt: 'asc' },
            }));
        }
      }
      if (!warehouse) {
        throw new BadRequestException('انبار انتخاب‌شده یافت نشد یا غیرفعال است.');
      }

      const locationId = await this.resolveWarehouseReceivingLocationId(tx, warehouse.id);
      const existingBomItems = order.bomId
        ? await tx.bomItem.findMany({
            where: { bomId: order.bomId },
            select: { id: true, materialId: true },
          })
        : [];
      const bomMaterialIds = new Set(existingBomItems.map((bi) => bi.materialId));

      let receivedCount = 0;

      for (const item of dto.items) {
        const cleanName = item.materialName.trim();
        const qtyInt = Math.max(1, Math.ceil(Number(item.quantity)));
        let product: { id: string; name: string; unit: string } | null = null;

        if (item.productId?.trim()) {
          product = await tx.product.findFirst({
            where: { id: item.productId.trim(), isActive: true },
            select: { id: true, name: true, unit: true },
          });
        }
        if (!product) {
          product = await tx.product.findFirst({
            where: { name: cleanName, isActive: true },
            select: { id: true, name: true, unit: true },
          });
        }
        if (!product) {
          const sku = `WOOD-MAT-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
          product = await tx.product.create({
            data: {
              sku,
              name: cleanName,
              unit: item.unit?.trim() || 'ورق',
              isActive: true,
            },
            select: { id: true, name: true, unit: true },
          });
        }

        if (order.bomId && !bomMaterialIds.has(product.id)) {
          await tx.bomItem.create({
            data: {
              bomId: order.bomId,
              materialId: product.id,
              quantity: qtyInt,
              unit: (product.unit || item.unit || 'ورق').trim(),
            },
          });
          bomMaterialIds.add(product.id);
        }

        await tx.inventory.upsert({
          where: {
            productId_locationId: {
              productId: product.id,
              locationId,
            },
          },
          create: {
            productId: product.id,
            locationId,
            quantity: qtyInt,
          },
          update: {
            quantity: { increment: qtyInt },
          },
        });

        await tx.inventoryLog.create({
          data: {
            productId: product.id,
            locationId,
            quantity: qtyInt,
            action: 'IN',
            source: 'WOOD_SHORTAGE_PROCUREMENT',
            unitPrice: item.unitPrice !== undefined ? Number(item.unitPrice) : null,
            note: item.note?.trim()
              ? `تأمین کسری سفارش ${order.code} — ${item.note.trim()}`
              : `تأمین کسری سفارش ${order.code}`,
            userId: actorUserId,
          },
        });

        receivedCount += 1;
      }

      await this.syncOrderShortages(tx, order);

      return {
        wasDraft: order.status === 'DRAFT',
        receivedCount,
      };
    });

    this.events?.broadcast?.({ type: 'stock.changed' });

    let released = false;
    if (dto.autoRelease === true && txResult.wasDraft) {
      await this.authorizeProductionRelease(
        orderId,
        {
          authorizedBy: currentUser?.fullName || currentUser?.username || 'مدیر کارگاه',
          reason: 'تأمین کسری مواد و آزادسازی مستقیم',
        },
        currentUser,
      );
      released = true;
    }

    const refreshed = await this.getOrderShortageProcurement(orderId);
    return {
      ...refreshed,
      released,
      receivedCount: txResult.receivedCount,
    };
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
    if (!INSTALLATION_STATUSES.some(status => status === dto.status)) {
      throw new BadRequestException('وضعیت نصب معتبر نیست.');
    }
    let completedNow = false;
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "InstallationOrder" WHERE id = ${id} FOR UPDATE`;
      const inst = await tx.installationOrder.findUnique({
        where: { id },
        include: {
          productionOrder: {
            include: { finishedReceipt: { select: { id: true } } },
          },
        },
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
      if (inst.status === 'COMPLETED') {
        if (isFullyCompleted) return inst;
        throw new ConflictException('نصب تکمیل شده است.');
      }
      completedNow = isFullyCompleted;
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
            actualEndDate: inst.productionOrder?.actualEndDate ?? new Date(),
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
        // اگر رسید قطعی محصول نهایی قبلاً در انبار ثبت شده باشد، وضعیت تولید را به IN_PROGRESS برنگردان
        const hasFinishedGoodsReceipt =
          Boolean((inst.productionOrder as any)?.finishedReceipt) ||
          inst.productionOrder?.currentStage === 'READY_FOR_DELIVERY' ||
          inst.productionOrder?.status === 'COMPLETED';
        if (!hasFinishedGoodsReceipt) {
          await tx.productionOrder.update({
            where: { id: inst.productionOrderId },
            data: {
              currentStage: 'QC_PACK',
              status: 'IN_PROGRESS',
            },
          });
        }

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

    if (completedNow && this.afterSales) {
      const inst = result;
      await this.afterSales
        .onInstallationCompleted({
          customerId: inst.customerId ?? (inst.productionOrder as any)?.customerId,
          productionOrderId: inst.productionOrderId,
          installationOrderId: inst.id,
          orderNumber: inst.orderNumber,
        })
        .catch(() => {});
    }

    return result;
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
        customerId: true,
        createdAt: true,
        updatedAt: true,
        customer: {
          select: {
            clubStatus: true,
            clubJoinedAt: true,
            loyaltyPoints: true,
            loyaltyTier: {
              select: { name: true, color: true },
            },
          },
        },
        afterSalesFollowUps: {
          where: { type: 'POST_INSTALL_SATISFACTION' },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            status: true,
            satisfactionScore: true,
            qualityScore: true,
            installerScore: true,
            timelinessScore: true,
            wouldRecommend: true,
            feedbackComment: true,
            completedAt: true,
          },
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

    const latestSatisfaction = (order as any).afterSalesFollowUps?.[0] ?? null;
    const clubInfo = (order as any).customer
      ? {
          clubStatus: (order as any).customer.clubStatus,
          clubJoinedAt: (order as any).customer.clubJoinedAt,
          loyaltyPoints: (order as any).customer.loyaltyPoints,
          loyaltyTier: (order as any).customer.loyaltyTier,
        }
      : null;

    return {
      ...order,
      contract: contractWithSettlement,
      afterSalesSummary: {
        satisfaction: latestSatisfaction,
        club: clubInfo,
      },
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

  async getOrders(params?: { customerName?: string; customerId?: string; referrerId?: string; intakeStage?: string; limit?: number; createdAt?: { gte: Date; lt: Date }; pendingRelease?: boolean; currentUserId?: string }) {
    const where: Prisma.ProductionOrderWhereInput = {};
    if (params?.pendingRelease) {
      where.status = 'DRAFT';
      where.AND = [{ OR: [{ intakeStage: null }, { intakeStage: { not: IntakeStage.LOST } }] }];
    }
    if (params?.intakeStage?.trim()) {
      const stages = params.intakeStage
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const invalid = stages.find((s) => !VALID_INTAKE_STAGES.has(s));
      if (invalid) {
        throw new BadRequestException(`مرحله سفارش نامعتبر است: ${invalid}`);
      }
      if (stages.length === 1) {
        where.intakeStage = stages[0] as IntakeStage;
      } else if (stages.length > 1) {
        where.intakeStage = { in: stages as IntakeStage[] };
      }
    }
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
        cuttingListItems: {
          select: {
            partName: true,
            thicknessMm: true,
            designSnapshot: true,
          },
        },
      },
    });

    const openShortagesByOrder = new Map<string, { count: number; quantity: number }>();
    if (params?.pendingRelease) {
      const rows = await this.prisma.productShortage.findMany({
        where: { id: { startsWith: 'wood:' }, status: 'OPEN' },
        select: { id: true, quantity: true },
      });
      for (const row of rows) {
        const orderId = row.id.split(':')[1];
        if (!orderId) continue;
        const current = openShortagesByOrder.get(orderId) ?? { count: 0, quantity: 0 };
        openShortagesByOrder.set(orderId, { count: current.count + 1, quantity: current.quantity + row.quantity });
      }
    }

    const chatGroupsByOrder = await this.getOrderChatGroupsForUser(
      params?.currentUserId,
      orders.map((o) => o.id),
    );

    return orders.map((order) => {
      const { cuttingListItems, ...orderWithoutCuttingItems } = order as typeof order & {
        cuttingListItems?: Array<{ partName?: string; thicknessMm?: number; designSnapshot?: unknown }>;
      };
      return {
        ...orderWithoutCuttingItems,
        cncPendingApprovalCount: this.countCncPendingApprovalItems(cuttingListItems ?? []),
        designPending: this.isDesignPending(order),
        quoteExpired:
          effectiveIntakeStage(order) === IntakeStage.QUOTED &&
          isQuoteExpired(order.quoteValidUntil),
        openShortageCount: openShortagesByOrder.get(order.id)?.count ?? 0,
        openShortageQuantity: openShortagesByOrder.get(order.id)?.quantity ?? 0,
        ...(params?.currentUserId ? { chatGroup: chatGroupsByOrder.get(order.id) ?? null } : {}),
        contract: order.contract
          ? {
              ...order.contract,
              downPayment: order.contract.paidAmount,
              balanceDue: Math.max(0, order.contract.totalAmount - order.contract.paidAmount),
              isFullySettled: order.contract.paidAmount >= order.contract.totalAmount,
            }
          : null,
      };
    });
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

    const recipientMobile = (customMobile || order.customerPhone || '').trim();
    if (!recipientMobile) {
      throw new BadRequestException('شماره موبایل مشتری برای ارسال لینک رهگیری ثبت نشده است.');
    }
    const trackingUrl = `/track/${token}`;
    const smsMessage = `کارفرمای گرامی جناب ${order.customerName || 'مشتری'}\nسفارش شما با کد ${order.code} در کارگاه کاردو در حال آماده‌سازی است.\nجهت مشاهده پیشرفت لحظه‌ای و تصاویر تولید:\n${trackingUrl}\nکاردو OS`;

    if (!this.smsSender) {
      throw new BadRequestException('سرویس پیامک برای ارسال لینک رهگیری در دسترس نیست.');
    }
    const smsResult = await this.smsSender.sendText(recipientMobile, smsMessage, true);
    if (!smsResult.ok) {
      throw new BadRequestException(
        smsResult.detail || 'درگاه پیامک فعال یا پیکربندی نشده است؛ لینک رهگیری ارسال نشد.',
      );
    }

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
      provider: smsResult.provider,
      trackingUrl,
      token,
      message: smsMessage,
      sentAt: new Date().toISOString(),
    };
  }

  /** دریافت جزئیات یک سفارش تولید */
  async getOrderById(id: string, currentUserId?: string) {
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
        cuttingListItems: { orderBy: { createdAt: 'asc' } },
        scanLogs: { orderBy: { scannedAt: 'desc' } },
        stageUpdates: { orderBy: { createdAt: 'desc' } },
        installationOrders: true,
        contract: { include: { milestones: true, payments: true } },
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید مورد نظر یافت نشد.');
    const sumQuantities = (order.cuttingListItems || []).reduce(
      (sum, item) => sum + Math.max(1, item.quantity || 1),
      0,
    );
    const totalOrderPieces =
      (order.lastPieceNumber ?? 0) > 0 ? order.lastPieceNumber : sumQuantities;
    const cncPendingApprovalCount = this.countCncPendingApprovalItems(order.cuttingListItems || []);
    const enrichedCuttingListItems = (order.cuttingListItems || []).map((item) => {
      const resolved = resolvePieceRoute(order.customRoute, item);
      return {
        ...item,
        customWorkflowSteps: resolved.route,
        skippedStations: resolved.skippedStations,
        requiresCnc: resolved.cnc.requiresCnc,
        cncReasons: resolved.cnc.reasons,
        hasEdgeBanding: resolved.hasEdgeBanding,
      };
    });
    const chatGroupsByOrder = await this.getOrderChatGroupsForUser(currentUserId, [order.id]);

    return {
      ...order,
      cuttingListItems: enrichedCuttingListItems,
      totalOrderPieces,
      cncPendingApprovalCount,
      designPending: this.isDesignPending(order),
      quoteExpired:
        effectiveIntakeStage(order) === IntakeStage.QUOTED &&
        isQuoteExpired(order.quoteValidUntil),
      ...(currentUserId ? { chatGroup: chatGroupsByOrder.get(order.id) ?? null } : {}),
    };
  }

  private async getCncMachineProfiles(): Promise<
    Array<{
      id: string;
      name: string;
      code: string;
      source?: 'MACHINE' | 'WORKSTATION';
      operatorName?: string | null;
    }>
  > {
    const machines = this.prisma.machine?.findMany
      ? await this.prisma.machine.findMany({
          where: { deletedAt: null, status: { not: 'RETIRED' } },
          orderBy: { code: 'asc' },
          select: {
            id: true,
            name: true,
            code: true,
            stationCode: true,
            status: true,
          },
        })
      : [];
    const cncMachines = machines
      .filter((m) => m.status !== 'RETIRED')
      .filter((m) => !m.stationCode || normalizeStationCode(m.stationCode) === 'CNC')
      .map((m) => ({
        id: m.id,
        name: m.name,
        code: m.code,
      }));
    if (cncMachines.length > 0) return cncMachines;

    if (!this.prisma.workstation?.findMany) return [];
    const workstations = await this.prisma.workstation.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return (workstations || [])
      .filter((w: any) => w && w.isActive !== false && normalizeStationCode(w.code) === 'CNC')
      .map((w: any) => {
        const operatorName =
          (typeof w.assignedUserName === 'string' && w.assignedUserName.trim()) ||
          (typeof w.assignedUser?.fullName === 'string' && w.assignedUser.fullName.trim()) ||
          undefined;
        return {
          id: w.id,
          name: w.name,
          code: w.code,
          source: 'WORKSTATION' as const,
          ...(operatorName ? { operatorName } : {}),
        };
      });
  }

  private async resolveApproverDisplayName(currentUser?: {
    userId?: string;
    id?: string;
    username?: string;
    fullName?: string;
  }): Promise<string> {
    const directFullName = currentUser?.fullName?.trim();
    if (directFullName) return directFullName;

    const actorUserId = currentUser?.userId ?? currentUser?.id;
    if (actorUserId && this.prisma.user?.findUnique) {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: actorUserId },
        select: { fullName: true, username: true },
      });
      const dbName = dbUser?.fullName?.trim() || dbUser?.username?.trim();
      if (dbName) return dbName;
    }

    const username = currentUser?.username?.trim();
    if (username) return username;

    return 'مسئول فنی';
  }

  /** بررسی و لیست عملیات CNC یک سفارش به همراه موانع آزادسازی و دستگاه‌های مجاز */
  async getOrderCncReview(orderId: string) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        cuttingListItems: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const machines = await this.getCncMachineProfiles();
    const cncItems = (order.cuttingListItems || []).filter((item) => this.hasNonEmptyCncOps(item));

    const items = cncItems.map((item) => {
      const snapshot = (item.designSnapshot as any) || {};
      const rawOps = Array.isArray(snapshot.cncOps) ? snapshot.cncOps : [];
      const check = this.evaluateCncSnapshotReadiness(item);
      const pieceBarcodes =
        Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
          ? item.pieceBarcodes
          : Array.isArray(item.pieceStatuses)
            ? (item.pieceStatuses as any[])
                .map((p) => p?.pieceBarcode)
                .filter((v): v is string => typeof v === 'string' && v.length > 0)
            : [];

      return {
        cuttingItemId: item.id,
        partName: item.partName,
        pieceBarcodes,
        thicknessMm: item.thicknessMm,
        designSnapshot: item.designSnapshot,
        ops: rawOps.map((op: any) => ({
          opId: this.resolveCncOpId(op, ''),
          label: String(op?.label || this.resolveCncOpId(op, '')),
          type: String(op?.type || ''),
          depthMm: typeof op?.depthMm === 'number' ? op.depthMm : (op?.depthMm ?? null),
          depthSource: String(op?.depthSource || 'UNSET'),
          toolFamily: op?.toolFamily ?? null,
          machineProfileId: op?.machineProfileId ?? null,
          approvedBy: op?.approvedBy ?? null,
          approvedAt: op?.approvedAt ?? null,
        })),
        ready: check.ready,
        blockers: check.blockers.map((b) => b.label || b.code),
      };
    });

    const cncPendingApprovalCount = items.filter((item) => !item.ready).length;
    return {
      items,
      machines,
      cncPendingApprovalCount,
    };
  }

  /** تأیید فنی عمق، ابزار و پروفایل دستگاه برای عملیات CNC قطعات یک سفارش */
  async approveOrderCnc(
    orderId: string,
    dto: ApproveOrderCncDto,
    currentUser?: { userId?: string; id?: string; username?: string; fullName?: string; role?: string },
  ) {
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'MANAGER') {
      throw new ForbiddenException('فقط مدیر یا ادمین امکان تأیید فنی عملیات CNC را دارد.');
    }

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        cuttingListItems: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const orderItemsById = new Map((order.cuttingListItems || []).map((item) => [item.id, item]));
    const submittedItems = Array.isArray(dto?.items) ? dto.items : [];

    const groupedOpsByItem = new Map<
      string,
      Map<
        string,
        {
          opId: string;
          depthMm: number | null;
          toolFamily: string | null;
          machineProfileId: string | null;
        }
      >
    >();
    const machineIdsToLoad = new Set<string>();
    const totalMachineCount =
      typeof (this.prisma.machine as any)?.count === 'function'
        ? await (this.prisma.machine as any).count({where:{deletedAt:null}})
        : typeof this.prisma.machine?.findMany === 'function'
          ? (await this.prisma.machine.findMany({ where:{deletedAt:null}, select: { id: true } })).length
          : 0;

    for (const itemReq of submittedItems) {
      const cuttingItem = orderItemsById.get(itemReq.cuttingItemId);
      if (!cuttingItem) {
        throw new BadRequestException({
          error: 'CUTTING_ITEM_NOT_IN_ORDER',
          message: 'قطعهٔ انتخاب‌شده متعلق به این سفارش تولید نیست.',
        });
      }

      const snapshot = cuttingItem.designSnapshot as any;
      const cncOps =
        snapshot && typeof snapshot === 'object' && Array.isArray(snapshot.cncOps)
          ? snapshot.cncOps
          : null;
      if (!cncOps || cncOps.length === 0) {
        throw new BadRequestException({
          error: 'CNC_OPS_MISSING',
          message: `قطعه «${cuttingItem.partName}» فاقد عملیات CNC برای تأیید است.`,
        });
      }

      let opMap = groupedOpsByItem.get(cuttingItem.id);
      if (!opMap) {
        opMap = new Map();
        groupedOpsByItem.set(cuttingItem.id, opMap);
      }

      const thicknessMm = Number(cuttingItem.thicknessMm ?? snapshot?.material?.thicknessMm ?? 0);

      for (const opReq of itemReq.ops || []) {
        const requestedOpId = String(opReq?.opId || '').trim();
        const matchedOp = cncOps.find((op: any) => this.resolveCncOpId(op, '') === requestedOpId);
        if (!matchedOp) {
          throw new BadRequestException({
            error: 'CNC_OP_NOT_FOUND',
            message: `عملیات CNC «${requestedOpId}» در شناسنامهٔ قطعه «${cuttingItem.partName}» یافت نشد.`,
          });
        }

        const opLabel = String(matchedOp?.label || requestedOpId);
        const hasDepth =
          opReq.depthMm !== undefined &&
          opReq.depthMm !== null &&
          String(opReq.depthMm).trim() !== '';
        let depthMm: number | null = null;
        if (hasDepth) {
          const parsedDepth = Number(opReq.depthMm);
          if (!Number.isFinite(parsedDepth) || !(parsedDepth > 0)) {
            throw new BadRequestException({
              error: 'INVALID_CNC_DEPTH',
              message: `عمق عملیات «${opLabel}» باید بزرگ‌تر از صفر باشد.`,
            });
          }
          if (thicknessMm > 0 && matchedOp?.type !== 'PROFILE' && parsedDepth >= thicknessMm) {
            throw new BadRequestException({
              error: 'CNC_DEPTH_EXCEEDS_THICKNESS',
              message: `عمق عملیات «${opLabel}» (${parsedDepth} mm) برای قطعه با ضخامت ${thicknessMm} mm باید کمتر از ضخامت قطعه باشد.`,
            });
          }
          depthMm = parsedDepth;
        }

        const toolFamily =
          typeof opReq.toolFamily === 'string' && opReq.toolFamily.trim()
            ? opReq.toolFamily.trim()
            : null;

        const machineProfileId =
          typeof opReq.machineProfileId === 'string' ? opReq.machineProfileId.trim() : '';
        if (!machineProfileId && totalMachineCount > 0) {
          throw new BadRequestException({
            error: 'INVALID_CNC_MACHINE_PROFILE',
            message: `پروفایل دستگاه برای «${opLabel}» الزامی است.`,
          });
        }

        if (machineProfileId) {
          machineIdsToLoad.add(machineProfileId);
        }
        opMap.set(requestedOpId, {
          opId: requestedOpId,
          depthMm,
          toolFamily,
          machineProfileId: machineProfileId || null,
        });
      }
    }

    const machineIds = Array.from(machineIdsToLoad);
    const machines =
      machineIds.length > 0
        ? await this.prisma.machine.findMany({
            where: { deletedAt: null, id: { in: machineIds } },
            select: { id: true, status: true, name: true, code: true },
          })
        : [];
    const machineById = new Map(machines.map((m) => [m.id, m]));
    const unresolvedIds = machineIds.filter((id) => !machineById.has(id));
    const validCncWorkstationIds = new Set<string>();
    if (unresolvedIds.length > 0 && this.prisma.workstation?.findMany) {
      const workstations = await this.prisma.workstation.findMany({
        where: { isActive: true },
      });
      for (const ws of workstations || []) {
        if (
          ws &&
          ws.isActive !== false &&
          normalizeStationCode(ws.code) === 'CNC' &&
          unresolvedIds.includes(ws.id)
        ) {
          validCncWorkstationIds.add(ws.id);
        }
      }
    }
    for (const machineId of machineIds) {
      const machine = machineById.get(machineId);
      if (machine) {
        if (machine.status === 'RETIRED') {
          throw new BadRequestException({
            error: 'INVALID_CNC_MACHINE_PROFILE',
            message: 'پروفایل دستگاه انتخاب‌شده معتبر نیست یا بازنشسته شده است.',
          });
        }
        continue;
      }
      if (!validCncWorkstationIds.has(machineId)) {
        throw new BadRequestException({
          error: 'INVALID_CNC_MACHINE_PROFILE',
          message: 'پروفایل دستگاه انتخاب‌شده معتبر نیست یا بازنشسته شده است.',
        });
      }
    }

    const approverName = await this.resolveApproverDisplayName(currentUser);
    const approvedAt = new Date().toISOString();

    const updatedResultsById = new Map<
      string,
      { cuttingItemId: string; ready: boolean; blockers: string[] }
    >();
    const updatedSnapshotsById = new Map<string, Record<string, unknown>>();

    for (const [cuttingItemId, opUpdates] of groupedOpsByItem.entries()) {
      const cuttingItem = orderItemsById.get(cuttingItemId)!;
      const clonedSnapshot = JSON.parse(
        JSON.stringify(cuttingItem.designSnapshot),
      ) as Record<string, any>;
      const templateVersion =
        typeof clonedSnapshot.templateVersion === 'string' && clonedSnapshot.templateVersion.trim()
          ? clonedSnapshot.templateVersion.trim()
          : undefined;
      const paramsSignature =
        typeof clonedSnapshot.paramsSignature === 'string' && clonedSnapshot.paramsSignature.trim()
          ? clonedSnapshot.paramsSignature.trim()
          : undefined;

      clonedSnapshot.cncOps = (clonedSnapshot.cncOps as any[]).map((op: any) => {
        const opId = this.resolveCncOpId(op, '');
        const update = opUpdates.get(opId);
        if (!update) return op;
        const nextOp: Record<string, any> = {
          ...op,
          depthMm: update.depthMm,
          toolFamily: update.toolFamily,
          machineProfileId: update.machineProfileId ?? null,
          depthSource: 'TECH_APPROVED',
          approvedBy: approverName,
          approvedAt,
          requiresApproval: false,
        };
        if (!update.machineProfileId && totalMachineCount === 0) {
          nextOp.machineProfileOptional = true;
        } else {
          delete nextOp.machineProfileOptional;
        }
        if (update.depthMm === null || update.toolFamily === null) {
          nextOp.operatorDefinedParams = true;
        } else {
          delete nextOp.operatorDefinedParams;
        }
        if (templateVersion) {
          nextOp.approvedVersion = templateVersion;
        } else {
          delete nextOp.approvedVersion;
        }
        if (paramsSignature) {
          nextOp.paramsSignature = paramsSignature;
        } else {
          delete nextOp.paramsSignature;
        }
        return nextOp;
      });

      const thicknessMm = Number(
        cuttingItem.thicknessMm ?? clonedSnapshot?.material?.thicknessMm ?? 16,
      );
      const { check, snapshot: nextSnapshot } = this.recomputeSnapshotReadiness(
        cuttingItem.partName,
        thicknessMm,
        clonedSnapshot,
        { recomputeOpBlockers: true },
      );

      updatedSnapshotsById.set(cuttingItemId, nextSnapshot);
      updatedResultsById.set(cuttingItemId, {
        cuttingItemId,
        ready: check.ready,
        blockers: check.blockers.map((b) => b.label || b.code),
      });
    }

    if (updatedSnapshotsById.size > 0) {
      await this.runInTx(async (tx) => {
        for (const [cuttingItemId, nextSnapshot] of updatedSnapshotsById.entries()) {
          await tx.cuttingListItem.update({
            where: { id: cuttingItemId },
            data: { designSnapshot: nextSnapshot as Prisma.InputJsonValue },
          });
        }
        const rawEngineSnap = (order as any).engineSnapshot;
        if (rawEngineSnap && typeof (tx as any).productionOrder?.update === 'function') {
          try {
            const parsed = readOrderSnapshot(rawEngineSnap);
            if (parsed.kind === 'APPROVED') {
              const prevSnap = parsed.snapshot;
              const revised = reviseOrderSnapshot(prevSnap, {
                workshopStandardsSnapshot: JSON.parse(JSON.stringify(prevSnap.workshopStandardsSnapshot)),
                approvedPartsSnapshot: JSON.parse(JSON.stringify(prevSnap.approvedPartsSnapshot)),
                manufacturingSnapshot: JSON.parse(JSON.stringify(prevSnap.manufacturingSnapshot)),
              });
              const prevRevNum = Math.max(
                Number((order as any).currentRevisionNumber ?? 0),
                prevSnap.revision,
              );
              const nextRevNum = prevRevNum + 1;
              const actorId =
                currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;
              let nextActiveRevId: string | undefined;
              if (typeof (tx as any).productionOrderRevision?.create === 'function') {
                const createdRev = await (tx as any).productionOrderRevision.create({
                  data: {
                    productionOrderId: orderId,
                    revisionNumber: nextRevNum,
                    idempotencyKey: null,
                    payloadHash: canonicalPayloadHash({
                      reason: 'CNC_APPROVAL',
                      items: dto.items,
                    }),
                    engineSnapshot: revised as unknown as Prisma.InputJsonValue,
                    engineSchemaVersion: revised.schemaVersion,
                    engineVersion: revised.engineVersion,
                    workshopStandardsSnapshot:
                      revised.workshopStandardsSnapshot as unknown as Prisma.InputJsonValue,
                    dfmStatus: revised.manufacturingSnapshot.dfm.status,
                    changedBy: actorId ? String(actorId) : null,
                    reason: 'CNC_APPROVAL',
                    previousRevisionId: (order as any).activeRevisionId ?? null,
                  },
                });
                nextActiveRevId = createdRev?.id;
              }
              await (tx as any).productionOrder.update({
                where: { id: orderId },
                data: {
                  engineSnapshot: revised as unknown as Prisma.InputJsonValue,
                  engineSchemaVersion: revised.schemaVersion,
                  currentRevisionNumber: nextRevNum,
                  ...(nextActiveRevId ? { activeRevisionId: nextActiveRevId } : {}),
                },
              });
            }
          } catch {
            // حفظ سازگاری برای سفارش‌های قدیمی یا تست‌های بدون ستون engineSnapshot
          }
        }
      });
    }

    const updatedItemsForCount = (order.cuttingListItems || []).map((item) =>
      updatedSnapshotsById.has(item.id)
        ? { ...item, designSnapshot: updatedSnapshotsById.get(item.id) }
        : item,
    );
    const cncPendingApprovalCount = this.countCncPendingApprovalItems(updatedItemsForCount);

    return {
      items: Array.from(updatedResultsById.values()),
      cncPendingApprovalCount,
    };
  }

  // ───────────────────────── انتقال‌های چرخه پذیرش سفارش (Order Intake Lifecycle) ─────────────────────────
  async recordMeasurement(orderId: string, dto: SubmitOrderMeasurementDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const stage = effectiveIntakeStage(order);
    if (
      order.status !== 'DRAFT' ||
      (stage !== IntakeStage.AWAITING_MEASUREMENT && stage !== IntakeStage.ESTIMATE)
    ) {
      throw new BadRequestException({
        error: 'INVALID_INTAKE_STAGE_TRANSITION',
        message: 'ثبت نتیجه اندازه‌گیری فقط برای سفارش‌های در انتظار اندازه‌گیری یا برآورد اولیه مجاز است.',
      });
    }

    if (
      dto.cuttingRows?.length &&
      dto.cuttingRows.some(
        (row) =>
          !row?.partName?.trim() ||
          !row.materialType?.trim() ||
          !(row.thicknessMm > 0) ||
          !Number.isSafeInteger(row.quantity) ||
          row.quantity < 1,
      )
    ) {
      throw new BadRequestException('نام، جنس، ضخامت و تعداد قطعات را بررسی کنید.');
    }

    const baseMaterials: Record<string, unknown> =
      order.initialMaterials &&
      typeof order.initialMaterials === 'object' &&
      !Array.isArray(order.initialMaterials)
        ? { ...(order.initialMaterials as Record<string, unknown>) }
        : {};
    const mergedMaterials: Record<string, unknown> = {
      ...baseMaterials,
      ...(dto.initialMaterialsPatch ?? {}),
      technicalReadinessStatus: dto.technicalReadinessStatus,
    };
    if (mergedMaterials.pricingStatus === 'PENDING_MEASUREMENT') {
      delete mergedMaterials.pricingStatus;
    }

    const fallbackInitialStation =
      order.customRoute && order.customRoute.length > 0
        ? normalizeStationCode(order.customRoute[0])
        : null;

    return this.prisma.$transaction(async (tx) => {
      const rows = (dto.cuttingRows ?? []).map((row) =>
        row?.designSnapshot && typeof row.designSnapshot === 'object'
          ? {
              ...row,
              designSnapshot: this.sanitizeClientDesignSnapshot(row.designSnapshot),
            }
          : row,
      );
      let cuttingData: ReturnType<WoodIndustryService['buildCuttingRow']>[] = [];
      if (rows.length > 0) {
        if (isNewOrderCode(order.code)) {
          const allocs = await this.allocateOrderPiecesAndRows(
            tx,
            order,
            rows.map((r) => r.quantity ?? 1),
          );
          cuttingData = rows.map((row, index) => {
            const rowInitialStation =
              (order.customRoute && order.customRoute.length > 0) || this.hasExplicitPieceRoute(row)
                ? getPieceInitialStation(order.customRoute, row)
                : null;
            return this.buildCuttingRow(row, allocs[index].rowBarcode, rowInitialStation ?? fallbackInitialStation, allocs[index], order.customRoute);
          });
        } else {
          const partCodes = await this.allocatePartCodes(tx, rows.length);
          cuttingData = rows.map((row, index) => {
            const rowInitialStation =
              (order.customRoute && order.customRoute.length > 0) || this.hasExplicitPieceRoute(row)
                ? getPieceInitialStation(order.customRoute, row)
                : null;
            return this.buildCuttingRow(row, partCodes[index], rowInitialStation ?? fallbackInitialStation, undefined, order.customRoute);
          });
        }
      }

      const updated = await tx.productionOrder.update({
        where: { id: orderId },
        data: {
          initialMaterials: mergedMaterials as Prisma.InputJsonValue,
          intakeStage: IntakeStage.READY_TO_QUOTE,
          ...(cuttingData.length
            ? { cuttingListItems: { create: cuttingData } }
            : {}),
        },
        include: {
          ...this.orderCreateInclude,
          cuttingListItems: true,
          contract: true,
        },
      });
      await this.checkShortagesOnRegistration(tx, updated);
      return updated;
    });
  }

  async quoteOrder(orderId: string, dto: QuoteWoodOrderDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const stage = effectiveIntakeStage(order);
    if (
      order.status !== 'DRAFT' ||
      (stage !== IntakeStage.READY_TO_QUOTE && stage !== IntakeStage.QUOTED)
    ) {
      throw new BadRequestException({
        error: 'INVALID_INTAKE_STAGE_TRANSITION',
        message: 'صدور یا ویرایش پیش‌فاکتور فقط از مرحله آماده قیمت‌گذاری یا پیش‌فاکتور مجاز است.',
      });
    }

    const quoteValidUntil = computeQuoteValidUntil(dto.validityDays);
    const salePrice = Number(dto.salePrice);
    const depositRequired =
      dto.depositRequired !== undefined && dto.depositRequired !== null
        ? Number(dto.depositRequired)
        : undefined;

    let updatedInitialMaterials: Prisma.InputJsonValue | undefined;
    if (dto.priceLines !== undefined || dto.pricingSummary !== undefined) {
      const baseMaterials: Record<string, unknown> =
        order.initialMaterials &&
        typeof order.initialMaterials === 'object' &&
        !Array.isArray(order.initialMaterials)
          ? { ...(order.initialMaterials as Record<string, unknown>) }
          : {};
      if (dto.priceLines !== undefined) {
        baseMaterials.priceLines = dto.priceLines;
      }
      if (dto.pricingSummary !== undefined) {
        const prevSummary =
          baseMaterials.pricingSummary &&
          typeof baseMaterials.pricingSummary === 'object' &&
          !Array.isArray(baseMaterials.pricingSummary)
            ? (baseMaterials.pricingSummary as Record<string, unknown>)
            : {};
        baseMaterials.pricingSummary = {
          ...prevSummary,
          ...dto.pricingSummary,
          finalTotal: salePrice,
          ...(depositRequired !== undefined ? { depositAmount: depositRequired } : {}),
          validityDays: Math.max(1, Math.round(Number(dto.validityDays) || 7)),
        };
      }
      updatedInitialMaterials = baseMaterials as Prisma.InputJsonValue;
    }

    return this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        intakeStage: IntakeStage.QUOTED,
        isProforma: true,
        quoteValidUntil,
        salePrice,
        ...(depositRequired !== undefined ? { depositRequired } : {}),
        ...(updatedInitialMaterials !== undefined
          ? { initialMaterials: updatedInitialMaterials }
          : {}),
      },
      include: {
        ...this.orderCreateInclude,
        cuttingListItems: true,
        contract: true,
      },
    });
  }

  async confirmOrder(orderId: string, dto: ConfirmWoodOrderDto = {}) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const stage = effectiveIntakeStage(order);
    if (
      order.status !== 'DRAFT' ||
      this.isDesignPending(order) ||
      (stage !== IntakeStage.QUOTED && stage !== IntakeStage.READY_TO_QUOTE)
    ) {
      throw new BadRequestException({
        error: 'INVALID_INTAKE_STAGE_TRANSITION',
        message: 'تأیید نهایی سفارش فقط از مرحله پیش‌فاکتور یا آماده قیمت‌گذاری (با قیمت مشخص) مجاز است.',
      });
    }

    const finalSalePrice =
      dto?.salePrice !== undefined && dto?.salePrice !== null
        ? Number(dto.salePrice)
        : (order.salePrice ?? null);
    if (!(finalSalePrice !== null && Number.isFinite(finalSalePrice) && finalSalePrice > 0)) {
      throw new BadRequestException({
        error: 'SALE_PRICE_REQUIRED',
        message: 'برای تأیید نهایی سفارش، قیمت فروش (salePrice) باید ثبت شده باشد.',
      });
    }

    const quoteExpired = isQuoteExpired(order.quoteValidUntil);
    const updated = await this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        intakeStage: IntakeStage.CONFIRMED,
        isProforma: false,
        salePrice: finalSalePrice,
        ...(dto?.depositRequired !== undefined && dto?.depositRequired !== null
          ? { depositRequired: Number(dto.depositRequired) }
          : {}),
      },
      include: {
        ...this.orderCreateInclude,
        cuttingListItems: true,
        contract: true,
      },
    });

    return {
      ...updated,
      quoteExpired,
      ...(quoteExpired
        ? { quoteWarning: 'مهلت اعتبار این پیش‌فاکتور به پایان رسیده بود؛ تأیید سفارش با موفقیت انجام شد.' }
        : {}),
    };
  }

  async markOrderLost(orderId: string, dto: MarkOrderLostDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const stage = effectiveIntakeStage(order);
    if (stage === IntakeStage.RELEASED || (order.status !== 'DRAFT' && stage !== IntakeStage.LOST)) {
      throw new BadRequestException({
        error: 'CANNOT_MARK_RELEASED_ORDER_LOST',
        message: 'سفارش آزادسازی‌شده یا واردشده به خط تولید را نمی‌توان از دست رفته علامت‌گذاری کرد.',
      });
    }
    if (stage === IntakeStage.LOST) {
      throw new BadRequestException({
        error: 'ORDER_ALREADY_LOST',
        message: 'این سفارش قبلاً به عنوان از دست رفته ثبت شده است.',
      });
    }

    return this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        intakeStage: IntakeStage.LOST,
        lostReason: dto.reason.trim(),
        status: ProductionOrderStatus.CANCELLED,
      },
      include: {
        ...this.orderCreateInclude,
        cuttingListItems: true,
        contract: true,
      },
    });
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

      if (
        ['QC_PACKING', 'QC_PACK', 'READY_TO_INSTALL', 'READY_FOR_DELIVERY'].includes(
          stageKey,
        ) &&
        this.afterSales
      ) {
        await this.afterSales.ensureInstallSchedulingFollowUp(orderId).catch(() => {});
      }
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
        const contractResult = await this.getProjectContract(contract.productionOrderId);
        if (!contractResult) throw new NotFoundException('قرارداد پروژه پیدا نشد.');
        const blocked =
          order.status === 'DRAFT'
            ? describePaymentReleaseBlock(order, contract.paidAmount)
            : null;
        return { ...contractResult, releaseBlockedReason: blocked };
      }
    }

    const debtorId =
      order.projectOrigin === 'COLLABORATOR_REFERRAL' && order.referrerId
        ? order.referrerId
        : order.customerId;

    const verifiedBy =
      currentUser?.fullName || currentUser?.username || dto.verifiedBy || 'امور مالی کاردو';

    // اجرای اتمیک پرداخت در تراکنش دیتابیس (رول‌بک قطعی همه اثرها در صورت بروز خطا)
    let didAutoRelease = false;
    const releaseBlockedReason = await this.prisma.$transaction(async (tx) => {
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

      // ۶. شروع خط تولید با دریافت بیعانه فقط در مرحله CONFIRMED و تکمیل حداقل بیعانه مقرر
      let blockedReason: string | null = null;
      if (order.status === 'DRAFT') {
        blockedReason = describePaymentReleaseBlock(order, totalPaid);
        if (!blockedReason) {
          let currentOrderRoute = order.customRoute;
          if (!(await this.hasConfiguredRoute(tx, currentOrderRoute))) {
            currentOrderRoute = await this.resolveKardoAiRouteForOrder(tx, order.id);
            if (await this.hasConfiguredRoute(tx, currentOrderRoute)) {
              await tx.productionOrder.update({
                where: { id: order.id },
                data: { customRoute: currentOrderRoute },
              });
              order.customRoute = currentOrderRoute;
            }
          }
          if (!(await this.hasConfiguredRoute(tx, order.customRoute))) {
            blockedReason =
              'مسیر ایستگاه‌های تولید سفارش هنوز تعیین نشده است؛ پرداخت ثبت شد ولی وارد خط تولید نشد.';
          } else {
            await this.ensureOrderBomAndWarehouse(tx, order);
            const stock = await this.reserveForStart(tx, order);
            if (stock.feasibilityStatus === 'PENDING_SPECIFICATIONS') {
              blockedReason =
                'فرمول ساخت یا انبار مبدأ سفارش هنوز تکمیل نشده است؛ پرداخت ثبت شد ولی وارد خط تولید نشد.';
            } else {
              const released = await tx.productionOrder.updateMany({
                where: { id: order.id, status: 'DRAFT' },
                data: {
                  status: 'IN_PROGRESS',
                  intakeStage: IntakeStage.RELEASED,
                  startDate: new Date(),
                  currentStationStartedAt: new Date(),
                  currentStage: normalizeStationCode(order.customRoute[0]),
                },
              });
              if (released.count) {
                didAutoRelease = true;
                await this.dispatchDraftPieces(tx, order);
              }
            }
          }
        }
      }
      return blockedReason;
    });

    if (didAutoRelease) {
      try {
        await this.notifications?.ensureOrderProjectGroup(order.id, {
          actorUserId: currentUser?.userId ?? currentUser?.id ?? null,
        });
      } catch (err) {
        this.logger.warn(
          `Failed to create project chat group on contract payment for order ${order.id}: ${(err as Error)?.message}`,
        );
      }
    }

    const contractResult = await this.getProjectContract(contract.productionOrderId);
    if (!contractResult) throw new NotFoundException('قرارداد پروژه پیدا نشد.');
    return { ...contractResult, releaseBlockedReason };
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

    const orderMeta = (db as any).productionOrder?.findUnique
      ? await (db as any).productionOrder.findUnique({
          where: { id: orderId },
          select: { hardwareScope: true },
        })
      : null;
    const skipWorkshopAssembly =
      orderMeta?.hardwareScope === 'NONE' || orderMeta?.hardwareScope === 'ON_SITE';

    const routeSet = new Set<string>();
    if (activeStationCodes.has('SAW')) routeSet.add('SAW');

    let hasVeneerPress = false;
    let hasEdge = false;
    let hasCnc = false;
    let hasDrill = false;
    let hasMiter = false;
    let hasSanding = false;
    let hasGlue = false;
    let hasVacuum = false;
    let hasPaint = false;
    let hasGlass = false;

    for (const part of cuttingParts) {
      const name = (part.partName || '').toLowerCase();
      const notes = (part.notes || '').toLowerCase();
      const mat = (part.materialType || '').toLowerCase();

      if (
        name.includes('روکش طبیعی') ||
        mat.includes('روکش طبیعی') ||
        mat.includes('روکش چوب') ||
        mat.includes('چوب طبیعی') ||
        mat.includes('veneer') ||
        notes.includes('پرس روکش') ||
        notes.includes('روکش طبیعی')
      ) {
        hasVeneerPress = true;
      }

      if (
        hasAnyEdgeBanding(part) ||
        notes.includes('pvc') ||
        notes.includes('نوار')
      ) {
        hasEdge = true;
      }

      if (
        analyzePieceCncRequirement(part).requiresCnc ||
        part.isCncDone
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
        hasGlue = true;
        hasSanding = true;
      }

      if (notes.includes('چسب وکیوم') || notes.includes('زیرسازی وکیوم')) {
        hasGlue = true;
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

      if (name.includes('شیشه') || mat.includes('شیشه') || notes.includes('شیشه و آلومینیوم')) {
        hasGlass = true;
      }
    }

    if (hasVeneerPress && activeStationCodes.has('VENEER_PRESS')) routeSet.add('VENEER_PRESS');
    if (hasEdge && activeStationCodes.has('EDGE')) routeSet.add('EDGE');
    if (hasCnc && activeStationCodes.has('CNC')) routeSet.add('CNC');
    if (hasDrill && activeStationCodes.has('DRILL')) routeSet.add('DRILL');
    if (hasMiter && activeStationCodes.has('MITER')) routeSet.add('MITER');
    if (hasSanding && activeStationCodes.has('SANDING')) routeSet.add('SANDING');
    if (hasGlue && activeStationCodes.has('GLUE')) routeSet.add('GLUE');
    if (hasVacuum && activeStationCodes.has('VACUUM')) routeSet.add('VACUUM');
    if (hasPaint && activeStationCodes.has('PAINT')) routeSet.add('PAINT');
    if (hasGlass && activeStationCodes.has('GLASS')) routeSet.add('GLASS');

    if (!skipWorkshopAssembly && activeStationCodes.has('ASSM')) routeSet.add('ASSM');
    if (activeStationCodes.has('QC_PACK')) routeSet.add('QC_PACK');

    if (routeSet.size < 2) {
      const fallbackDefaults = skipWorkshopAssembly
        ? ['SAW', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'QC_PACK']
        : ['SAW', 'EDGE', 'CNC', 'DRILL', 'SANDING', 'ASSM', 'QC_PACK'];
      for (const f of fallbackDefaults) {
        if (activeStationCodes.has(f)) routeSet.add(f);
      }
    }

    return Array.from(routeSet);
  }

  private async ensureOrderBomAndWarehouse(
    tx: Prisma.TransactionClient,
    order: {
      id: string;
      bomId?: string | null;
      warehouseId?: string | null;
      status?: string | null;
      targetQuantity?: number | null;
      initialMaterials?: Prisma.JsonValue;
    },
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
      await this.syncAutoBomItemsFromOrder(tx, order);
    }
  }

  private recomputePieceRouteForOrderRoute(newOrderRoute: string[], part: any) {
    const cleanSnapshot =
      part?.designSnapshot &&
      typeof part.designSnapshot === 'object' &&
      !Array.isArray(part.designSnapshot)
        ? {
            ...(part.designSnapshot as Record<string, unknown>),
            customWorkflowSteps: undefined,
            route: undefined,
          }
        : part?.designSnapshot;
    const cleanPieceStatuses = Array.isArray(part?.pieceStatuses)
      ? (part.pieceStatuses as any[]).map((p) => {
          if (!p || typeof p !== 'object') return p;
          const { customWorkflowSteps: _stale, ...rest } = p;
          return rest;
        })
      : part?.pieceStatuses;
    return resolvePieceRoute(newOrderRoute, {
      ...part,
      customWorkflowSteps: undefined,
      designSnapshot: cleanSnapshot,
      pieceStatuses: cleanPieceStatuses,
    });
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
    });
    for (const row of rows) {
      const pieces = Array.isArray(row.pieceStatuses) ? row.pieceStatuses as Prisma.JsonObject[] : [];
      if (pieces.some(p => p.status !== 'PENDING' || (Array.isArray(p.completedStations) && p.completedStations.length))) continue;
      const resolved = this.recomputePieceRouteForOrderRoute(order.customRoute, row);
      const nextRouteKey = JSON.stringify(resolved.route);
      const alreadyAligned =
        normalizeStationCode(row.currentStationCode) === station &&
        pieces.every(
          (p) =>
            normalizeStationCode(String(p.currentStationCode)) === station &&
            JSON.stringify(Array.isArray(p.customWorkflowSteps) ? p.customWorkflowSteps : []) ===
              nextRouteKey,
        );
      if (alreadyAligned) continue;
      await tx.cuttingListItem.update({
        where: { id: row.id },
        data: {
          currentStationCode: station,
          ...(pieces.length && {
            pieceStatuses: pieces.map((p) => ({
              ...p,
              currentStationCode: station,
              customWorkflowSteps: resolved.route,
              skippedStations: resolved.skippedStations,
            })) as unknown as Prisma.InputJsonValue,
          }),
        },
      });
    }
    const stations = await tx.workstation.findMany({where: {isActive: true}, select: {code: true, name: true}});
    const path = order.customRoute.map(code => stations.find(st => normalizeStationCode(st.code) === normalizeStationCode(code))?.name || code);
    await tx.productionStageUpdate.create({data: {productionOrderId: order.id, stationCode: first,
      title: 'مسیر مصوب هنگام شروع تولید', notes: path.join(' ← '), photos: []}});
    await this.notifyStationAssignment(tx, order, first);
  }

  // ───────────────────────── صدور مجوز اعتباری شروع تولید توسط مدیریت ─────────────────────────
  async authorizeProductionRelease(orderId: string, dto: AuthorizeProductionDto, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    // بررسی دسترسی: فقط مدیر یا نماینده مجاز
    if (currentUser && currentUser.role !== 'ADMIN' && currentUser.role !== 'MANAGER') {
      throw new ForbiddenException('فقط مدیر یا نماینده مجاز امکان صدور مجوز اعتباری شروع تولید را دارد.');
    }

    const stage = effectiveIntakeStage(order);
    if (stage === IntakeStage.LOST) {
      throw new BadRequestException({
        error: 'ORDER_LOST',
        message: 'سفارش از دست رفته قابل آزادسازی برای تولید نیست.',
      });
    }
    if (this.isDesignPending(order)) {
      throw new BadRequestException('پیش از شروع ساخت، اندازه‌ها و مشخصات قطعات این سفارش را تکمیل و تأیید کنید.');
    }
    if (order.status === 'CANCELLED') {
      throw new BadRequestException({
        error: 'ORDER_CANCELLED',
        message: 'سفارش ابطال‌شده قابل آزادسازی برای تولید نیست.',
      });
    }

    if (order.status !== 'DRAFT') return order;

    const cuttingItemsForCnc = Array.isArray((order as any).cuttingListItems)
      ? (order as any).cuttingListItems
      : typeof this.prisma.cuttingListItem?.findMany === 'function'
        ? await this.prisma.cuttingListItem.findMany({ where: { productionOrderId: orderId } })
        : [];
    const cncPendingApprovalCount = this.countCncPendingApprovalItems(cuttingItemsForCnc);
    if (cncPendingApprovalCount > 0) {
      throw new BadRequestException({
        error: 'CNC_APPROVAL_REQUIRED_FOR_RELEASE',
        message: `${cncPendingApprovalCount} قطعه CNC هنوز تأیید فنی نشده؛ ابتدا تأیید CNC را انجام دهید.`,
        cncPendingApprovalCount,
      });
    }

    const rawEngineSnapForRelease = (order as any).engineSnapshot;
    if (rawEngineSnapForRelease) {
      try {
        const parsedSnap = readOrderSnapshot(rawEngineSnapForRelease);
        if (parsedSnap.kind === 'APPROVED') {
          const dfm = parsedSnap.snapshot.manufacturingSnapshot.dfm;
          if (dfm.status === 'BLOCKED') {
            throw new BadRequestException({
              error: 'DFM_BLOCKED_FOR_PRODUCTION',
              message: 'سفارش دارای خطای مهندسی مسدودکننده (DFM BLOCKED) است و قابل آزادسازی نیست.',
              issues: dfm.issues,
            });
          }
          if (dfm.status === 'WARNING' && dto.acknowledgeDfmWarnings !== true) {
            throw new BadRequestException({
              error: 'DFM_WARNING_ACKNOWLEDGMENT_REQUIRED',
              message: 'سفارش دارای هشدار مهندسی DFM است؛ برای آزادسازی باید هشدارها صراحتاً تأیید شوند.',
              issues: dfm.issues,
            });
          }
        }
      } catch (err) {
        if (err instanceof BadRequestException || err instanceof ForbiddenException) {
          throw err;
        }
      }
    }
    const authorizerName = currentUser?.fullName || currentUser?.username || dto.authorizedBy || 'مدیریت کارگاه';
    const reasonText = dto.reason ? ` - دلیل: ${dto.reason}` : 'آغاز فرآیند تولید با تایید اعتباری مدیریت';
    const authNote = `[مجوز شروع تولید اعتباری: تاییدشده توسط ${authorizerName} در ${new Date().toLocaleDateString('fa-IR')} (${reasonText})]`;

    let didRelease = false;
    const outcome = await this.prisma.$transaction(async (tx) => {
      if (dto.hardwareScope) {
        await tx.productionOrder.update({
          where: { id: order.id },
          data: { hardwareScope: dto.hardwareScope },
        });
        (order as any).hardwareScope = dto.hardwareScope;
      }
      let currentOrderRoute = dto.customRoute?.length
        ? dto.customRoute.map(normalizeStationCode)
        : order.customRoute;
      if (dto.customRoute?.length) {
        if (!(await this.hasConfiguredRoute(tx, currentOrderRoute))) {
          throw new BadRequestException('مسیر ساخت باید از ایستگاه‌های فعال و غیرتکراری کارگاه انتخاب شود.');
        }
        await tx.productionOrder.update({
          where: { id: order.id },
          data: { customRoute: currentOrderRoute },
        });
        order.customRoute = currentOrderRoute;
      } else if (!(await this.hasConfiguredRoute(tx, currentOrderRoute))) {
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
      // بازرسی فقط-خواندنی: کسری گزارش می‌شود ولی رزرو/حواله/مصرف خودکار ساخته نمی‌شود.
      const stock = await this.reserveForStart(tx, order);
      if (stock.feasibilityStatus === 'PENDING_SPECIFICATIONS') {
        return { blocked: stock };
      }
      const shortages = ((stock as any).materials ?? [])
        .filter((row: any) => (row.shortageQty ?? 0) > 0)
        .map((row: any) => ({ productId: row.productId, materialName: row.materialName, unit: row.unit, requiredQty: row.requiredQty, stockQty: row.stockQty, shortageQty: row.shortageQty }));
      let nextNotes = order.notes ? `${order.notes}\n${authNote}` : authNote;
      if (dto.driverName?.trim() && !nextNotes.includes('[راننده')) {
        nextNotes = `[راننده و ناوگان: ${dto.driverName.trim()}]\n${nextNotes}`;
      }
      const released = await tx.productionOrder.updateMany({
        where: { id: orderId, status: 'DRAFT' },
        data: {
          status: 'IN_PROGRESS',
          intakeStage: IntakeStage.RELEASED,
          startDate: new Date(),
          currentStationStartedAt: new Date(),
          currentStage: normalizeStationCode(currentOrderRoute[0]),
          ...(dto.assignedInstaller !== undefined ? { assignedInstaller: dto.assignedInstaller.trim() || null } : {}),
          ...(dto.installerPhone !== undefined ? { installerPhone: dto.installerPhone.trim() || null } : {}),
          notes: nextNotes,
        },
      });
      if (released.count) {
        didRelease = true;
        await this.dispatchDraftPieces(tx, order);
      }
      const releasedOrder = await tx.productionOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: {
          product: true,
          customer: true,
          referrer: true,
          cuttingListItems: true,
        },
      });
      const cutlistPending = tx.cuttingListItem?.count
        ? (await tx.cuttingListItem.count({ where: { productionOrderId: orderId } })) === 0
        : false;
      return {
        ...releasedOrder,
        shortageReport: {
          hasShortage: stock.hasShortage,
          feasibilityStatus: stock.feasibilityStatus,
          warehouseId: stock.warehouseId,
          cutlistPending,
          materials: shortages,
        },
      };
    });
    if ("blocked" in outcome && outcome.blocked) {
      if (!outcome.blocked.warehouseId && outcome.blocked.warehouseScope !== 'ALL') {
        throw new BadRequestException("انبار مبدأ سفارش را تعیین کنید.");
      }
      throw new BadRequestException({
        error: "ORDER_BOM_ITEMS_REQUIRED",
        message: "اقلام و مقدار مصرف هر جنس را در فرمول ساخت سفارش ثبت کنید.",
        bomId: order.bomId,
      });
    }
    if (didRelease) {
      let projectChatGroup: {
        id: string;
        channelId: string;
        name: string;
        memberCount: number;
        created: boolean;
      } | null = null;
      try {
        projectChatGroup =
          (await this.notifications?.ensureOrderProjectGroup(orderId, {
            actorUserId: currentUser?.userId ?? currentUser?.id ?? null,
            extraMemberIds: dto.projectGroupMemberIds,
          })) ?? null;
      } catch (err) {
        this.logger.warn(
          `Failed to create project chat group for order ${orderId}: ${(err as Error)?.message}`,
        );
      }
      if (projectChatGroup) {
        return { ...outcome, projectChatGroup };
      }
    }
    return outcome;
  }

  // ───────────────────────── موتور محاسبات BOM پارامتریک و فرموله ─────────────────────────
  calculateParametricBom(dto: ParametricBomDto) {
    const W = Number(dto.widthMm) || 900;
    const H = Number(dto.heightMm) || 720;
    const D = Number(dto.depthMm) || 550;
    const qty = Number(dto.quantity) || 1;
    const parseOptCount = (v: unknown, fallback: number): number => {
      if (v === undefined || v === null || v === '') return fallback;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : fallback;
    };
    const shelves = parseOptCount(dto.shelfCount, 1);
    const doors = parseOptCount(dto.doorCount, 2);
    const drawers = parseOptCount(dto.drawerCount, 0);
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
    const calculated = this.calculateParametricBom(dto);
    const partRows = calculated.parts.map((p) => ({
      partName: p.partName,
      materialType: p.material,
      lengthMm: p.lengthMm,
      widthMm: p.widthMm,
      thicknessMm: p.thicknessMm,
      quantity: p.quantity,
      grainDirection: p.grainDirection,
      edgeL1: p.edgeL1 ? 'PVC_2MM' : undefined,
      edgeL2: p.edgeL2 ? 'PVC_2MM' : undefined,
      edgeW1: p.edgeW1 ? 'PVC_2MM' : undefined,
      edgeW2: p.edgeW2 ? 'PVC_2MM' : undefined,
    }));

    await this.runInTx(async (tx) => {
      const order = await tx.productionOrder.findUnique({ where: { id: orderId } });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
      const fallbackInitialStation =
        order.customRoute && order.customRoute.length > 0
          ? normalizeStationCode(order.customRoute[0])
          : null;

      if (isNewOrderCode(order.code)) {
        const allocs = await this.allocateOrderPiecesAndRows(
          tx,
          order,
          partRows.map((p) => p.quantity),
        );
        for (const [index, row] of partRows.entries()) {
          const rowInitialStation =
            order.customRoute && order.customRoute.length > 0
              ? getPieceInitialStation(order.customRoute, row)
              : null;
          await tx.cuttingListItem.create({
            data: {
              productionOrderId: orderId,
              ...this.buildCuttingRow(row, allocs[index].rowBarcode, rowInitialStation ?? fallbackInitialStation, allocs[index], order.customRoute),
            },
          });
        }
      } else {
        const codes = await this.allocatePartCodes(tx, partRows.length);
        for (const [index, row] of partRows.entries()) {
          const rowInitialStation =
            order.customRoute && order.customRoute.length > 0
              ? getPieceInitialStation(order.customRoute, row)
              : null;
          await tx.cuttingListItem.create({
            data: {
              productionOrderId: orderId,
              ...this.buildCuttingRow(row, codes[index], rowInitialStation ?? fallbackInitialStation, undefined, order.customRoute),
            },
          });
        }
      }
    });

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

    if (this.afterSales) {
      await this.afterSales
        .onInstallationCompleted({
          customerId: order.customerId,
          productionOrderId: orderId,
          orderNumber: order.code,
        })
        .catch(() => {});
    }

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
  async getOffcuts(params?: { materialType?: string; status?: string; barcode?: string }) {
    const where: any = {};
    if (params?.materialType) where.materialType = { contains: params.materialType, mode: 'insensitive' };
    if (params?.status) where.status = params.status;
    if (params?.barcode) {
      where.barcode = { equals: normalizeOffcutBarcode(params.barcode), mode: 'insensitive' };
    }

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

    const execute = async (conn: Prisma.TransactionClient) => {
      const areaSqM = Number(((dto.lengthMm * dto.widthMm) / 1000000).toFixed(4));
      let barcode = dto.barcode?.trim() || '';

      if (!barcode && dto.sourceOrderId && (conn as any).productionOrder?.findUnique) {
        const sourceOrder = await conn.productionOrder.findUnique({
          where: { id: dto.sourceOrderId },
          select: { id: true, code: true },
        });
        if (sourceOrder && isNewOrderCode(sourceOrder.code)) {
          if ((conn as any).$queryRaw) {
            await conn.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${sourceOrder.id} FOR UPDATE`;
          }
          const existing = (conn as any).woodOffcut?.findMany
            ? await conn.woodOffcut.findMany({
                where: { sourceOrderId: sourceOrder.id },
                select: { barcode: true },
              })
            : [];
          const escaped = sourceOrder.code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const re = new RegExp(`^${escaped}-F(\\d+)$`, 'i');
          let maxSeq = 0;
          for (const row of existing) {
            const m = String(row?.barcode || '').match(re);
            if (m) {
              const n = Number(m[1]);
              if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
            }
          }
          const fallbackCount =
            !existing.length && (conn as any).woodOffcut?.count
              ? await conn.woodOffcut.count({ where: { sourceOrderId: sourceOrder.id } })
              : 0;
          const nextSeq = Math.max(maxSeq, existing.length, fallbackCount) + 1;
          barcode = orderAccessoryBarcode(sourceOrder.code, 'OFFCUT', nextSeq);
        }
      }

      if (!barcode) {
        const randomHex = Math.random().toString(36).substring(2, 6).toUpperCase();
        barcode = `OFC-${Math.round(dto.lengthMm)}x${Math.round(dto.widthMm)}-${randomHex}-${Date.now().toString(36).slice(-3).toUpperCase()}`;
      }
      let estimatedValue = dto.estimatedValue;
      if (estimatedValue === undefined || estimatedValue === null) {
        let derivedValue = 0;
        const matchedProd = (conn as any).product?.findFirst
          ? await conn.product
              .findFirst({
                where: {
                  isActive: true,
                  OR: [
                    ...(dto.materialType
                      ? [{ name: { contains: dto.materialType } }]
                      : []),
                    { category: { name: { contains: 'ورق' } } },
                  ],
                },
                include: {
                  prices: { orderBy: { createdAt: 'desc' }, take: 1 },
                },
              })
              .catch(() => null)
          : null;
        const purchasePrice = Number(matchedProd?.prices?.[0]?.purchasePrice ?? 0);
        if (purchasePrice > 0) {
          derivedValue = Math.round((purchasePrice / 3.416) * areaSqM);
        }
        estimatedValue = derivedValue;
      }

      const resolvedThickness = resolveOffcutThickness({
        measurementStatus: dto.measurementStatus,
        nominalThicknessMm: dto.nominalThicknessMm,
        measuredThicknessMm: dto.measuredThicknessMm,
        thicknessMm: dto.thicknessMm,
      });

      return conn.woodOffcut.create({
        data: {
          barcode,
          materialType: dto.materialType,
          colorCode: dto.colorCode || null,
          coreMaterial: dto.coreMaterial || null,
          grainDirection: dto.grainDirection || 'NONE',
          lengthMm: dto.lengthMm,
          widthMm: dto.widthMm,
          thicknessMm: resolvedThickness.effectiveThicknessMm,
          nominalThicknessMm: resolvedThickness.nominalThicknessMm,
          measuredThicknessMm: resolvedThickness.measuredThicknessMm,
          measurementStatus: resolvedThickness.measurementStatus,
          isBendable: dto.isBendable ?? false,
          areaSqM,
          estimatedValue,
          shelfLocation: dto.shelfLocation || 'انبار پرتی - پالت P1',
          sourceOrderId: dto.sourceOrderId || null,
          notes: dto.notes || null,
          status: 'AVAILABLE',
        },
      });
    };

    if (
      db === this.prisma &&
      dto.sourceOrderId &&
      !dto.barcode?.trim() &&
      typeof (this.prisma as any).$transaction === 'function'
    ) {
      return this.prisma.$transaction((tx) => execute(tx));
    }
    return execute(db);
  }

  private toEngineSlotThickness(resolved: ResolvedOffcutThickness): Thickness {
    if (resolved.measurementStatus === 'CALIPER_VERIFIED' && resolved.measuredThicknessMm !== null) {
      return {
        measurementStatus: 'CALIPER_VERIFIED',
        nominalThicknessMm: resolved.nominalThicknessMm,
        measuredThicknessMm: resolved.measuredThicknessMm,
      };
    }
    if (resolved.measurementStatus === 'NOMINAL_ONLY' && resolved.nominalThicknessMm !== null) {
      return {
        measurementStatus: 'NOMINAL_ONLY',
        nominalThicknessMm: resolved.nominalThicknessMm,
        measuredThicknessMm: null,
      };
    }
    return {
      measurementStatus: 'UNVERIFIED',
      nominalThicknessMm: resolved.nominalThicknessMm,
      measuredThicknessMm: null,
    };
  }

  private async revalidateOrderCouplingsForOffcut(
    tx: Prisma.TransactionClient,
    orderId: string,
    offcutId: string,
    resolved: ResolvedOffcutThickness,
    targetCuttingListItemId?: string | null,
    changedBy?: string | null,
  ): Promise<{ invalidatedJointIds: string[]; affectedPartIds: string[]; issues: DfmIssue[] }> {
    const anyTx = tx as any;
    if (!anyTx.productionOrder?.findUnique) {
      return { invalidatedJointIds: [], affectedPartIds: [], issues: [] };
    }
    const order = await anyTx.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) {
      return { invalidatedJointIds: [], affectedPartIds: [], issues: [] };
    }

    const thicknessPayload = this.toEngineSlotThickness(resolved);
    const invalidatedJointIds: string[] = [];
    const affectedPartIds: string[] = [];
    const issues: DfmIssue[] = [];

    const runRevalidationOnList = (couplings: SlotCouplingRecord[], matchByOffcutOnly: boolean) => {
      const matching = couplings.filter((c) =>
        matchByOffcutOnly
          ? c.allocatedOffcutId === offcutId
          : c.allocatedOffcutId === offcutId || Boolean(targetCuttingListItemId),
      );
      if (matching.length === 0) return null;
      const updates: SlotAllocationUpdate[] = matching.map((c) => ({
        jointId: c.jointId,
        partId: c.partId,
        allocatedMaterialId: c.allocatedMaterialId,
        allocatedOffcutId: offcutId,
        slotClearanceMm: c.slotClearanceMm,
        thickness: thicknessPayload,
      }));
      return revalidateSlotCouplings(couplings, updates);
    };

    for (const item of order.cuttingListItems || []) {
      const snap =
        item.designSnapshot && typeof item.designSnapshot === 'object' && !Array.isArray(item.designSnapshot)
          ? (item.designSnapshot as Record<string, any>)
          : null;
      const itemCouplings = Array.isArray(snap?.slotCouplings)
        ? (snap.slotCouplings as SlotCouplingRecord[])
        : null;
      if (!itemCouplings || itemCouplings.length === 0) continue;

      const matchByOffcutOnly = item.id !== targetCuttingListItemId;
      const res = runRevalidationOnList(itemCouplings, matchByOffcutOnly);
      if (!res || res.invalidatedJointIds.length === 0) continue;

      invalidatedJointIds.push(...res.invalidatedJointIds);
      affectedPartIds.push(item.id);
      issues.push(...res.issues);

      if (anyTx.cuttingListItem?.update) {
        const existingIssues = Array.isArray(snap?.dfmIssues) ? snap.dfmIssues : [];
        const mergedIssues = [
          ...existingIssues.filter((iss: any) => iss?.code !== 'SLOT_REVALIDATION_REQUIRED'),
          ...res.issues,
        ];
        await anyTx.cuttingListItem.update({
          where: { id: item.id },
          data: {
            designSnapshot: {
              ...snap,
              slotCouplings: res.slotCouplings,
              slotRevalidationRequired: true,
              dfmIssues: mergedIssues,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      }
    }

    const initMat =
      order.initialMaterials && typeof order.initialMaterials === 'object' && !Array.isArray(order.initialMaterials)
        ? (order.initialMaterials as Record<string, any>)
        : null;
    const directEngineSnap =
      (order as any).engineSnapshot && typeof (order as any).engineSnapshot === 'object'
        ? ((order as any).engineSnapshot as Record<string, any>)
        : null;
    const directOrderCouplings = Array.isArray(directEngineSnap?.manufacturingSnapshot?.slotCouplings)
      ? (directEngineSnap.manufacturingSnapshot.slotCouplings as SlotCouplingRecord[])
      : null;

    if (directEngineSnap && directOrderCouplings && directOrderCouplings.length > 0) {
      const res = runRevalidationOnList(directOrderCouplings, true);
      if (res && res.invalidatedJointIds.length > 0) {
        invalidatedJointIds.push(...res.invalidatedJointIds);
        issues.push(...res.issues);
        if (anyTx.productionOrder?.update) {
          const prevIssues = Array.isArray(directEngineSnap?.manufacturingSnapshot?.dfm?.issues)
            ? (directEngineSnap.manufacturingSnapshot.dfm.issues as DfmIssue[])
            : [];
          const mergedDfmIssues = [
            ...prevIssues.filter((iss) => iss?.code !== 'SLOT_REVALIDATION_REQUIRED'),
            ...res.issues,
          ];
          const nextDfm = aggregateDfmIssues(mergedDfmIssues);
          let nextEngineSnap: Record<string, any>;
          let nextRevisionNumber = Math.max(
            Number((order as any).currentRevisionNumber ?? 0),
            Number(directEngineSnap.revision ?? 0),
          ) + 1;

          try {
            const parsedPrev = readOrderSnapshot(directEngineSnap);
            if (parsedPrev.kind === 'APPROVED') {
              const prevSnap = parsedPrev.snapshot;
              const nextMfg = {
                ...JSON.parse(JSON.stringify(prevSnap.manufacturingSnapshot)),
                slotCouplings: res.slotCouplings,
                dfm: nextDfm,
              };
              const revised = reviseOrderSnapshot(prevSnap, {
                workshopStandardsSnapshot: JSON.parse(JSON.stringify(prevSnap.workshopStandardsSnapshot)),
                approvedPartsSnapshot: JSON.parse(JSON.stringify(prevSnap.approvedPartsSnapshot)),
                manufacturingSnapshot: nextMfg,
              });
              nextEngineSnap = revised as unknown as Record<string, any>;
              nextRevisionNumber = Math.max(
                Number((order as any).currentRevisionNumber ?? 0) + 1,
                revised.revision,
              );
            } else {
              nextEngineSnap = {
                ...directEngineSnap,
                revision: nextRevisionNumber,
                manufacturingSnapshot: {
                  ...directEngineSnap.manufacturingSnapshot,
                  slotCouplings: res.slotCouplings,
                  dfm: nextDfm,
                },
              };
            }
          } catch {
            nextEngineSnap = {
              ...directEngineSnap,
              revision: nextRevisionNumber,
              manufacturingSnapshot: {
                ...directEngineSnap.manufacturingSnapshot,
                slotCouplings: res.slotCouplings,
                dfm: nextDfm,
              },
            };
          }

          let newRevisionId: string | undefined;
          const nextSchemaVer = Number(nextEngineSnap.schemaVersion ?? ENGINE_SCHEMA_VERSION);
          if (typeof anyTx.productionOrderRevision?.create === 'function') {
            const createdRev = await anyTx.productionOrderRevision.create({
              data: {
                productionOrderId: orderId,
                revisionNumber: nextRevisionNumber,
                idempotencyKey: null,
                payloadHash: canonicalPayloadHash({
                  reason: 'OFFCUT_REVALIDATION',
                  offcutId,
                  invalidatedJointIds: res.invalidatedJointIds,
                  resolved,
                }),
                engineSnapshot: nextEngineSnap as unknown as Prisma.InputJsonValue,
                engineSchemaVersion: nextSchemaVer,
                engineVersion: String(nextEngineSnap.engineVersion ?? '0.1.0'),
                workshopStandardsSnapshot: (nextEngineSnap.workshopStandardsSnapshot ??
                  initialWorkshopStandards()) as unknown as Prisma.InputJsonValue,
                dfmStatus: nextDfm.status,
                changedBy: changedBy ?? null,
                reason: 'OFFCUT_REVALIDATION',
                previousRevisionId: (order as any).activeRevisionId ?? null,
              },
            });
            newRevisionId = createdRev?.id;
          }

          await anyTx.productionOrder.update({
            where: { id: orderId },
            data: {
              engineSnapshot: nextEngineSnap as unknown as Prisma.InputJsonValue,
              engineSchemaVersion: nextSchemaVer,
              currentRevisionNumber: nextRevisionNumber,
              ...(newRevisionId ? { activeRevisionId: newRevisionId } : {}),
            },
          });
        }
      }
    }

    const orderCouplings = Array.isArray(initMat?.slotCouplings)
      ? (initMat.slotCouplings as SlotCouplingRecord[])
      : Array.isArray(initMat?.engineSnapshot?.manufacturingSnapshot?.slotCouplings)
        ? (initMat.engineSnapshot.manufacturingSnapshot.slotCouplings as SlotCouplingRecord[])
        : null;
    if (orderCouplings && orderCouplings.length > 0) {
      const res = runRevalidationOnList(orderCouplings, true);
      if (res && res.invalidatedJointIds.length > 0) {
        invalidatedJointIds.push(...res.invalidatedJointIds);
        issues.push(...res.issues);
        if (anyTx.productionOrder?.update) {
          const nextInit = { ...initMat };
          if (Array.isArray(initMat?.slotCouplings)) {
            nextInit.slotCouplings = res.slotCouplings;
            nextInit.slotRevalidationRequired = true;
          }
          if (Array.isArray(initMat?.engineSnapshot?.manufacturingSnapshot?.slotCouplings)) {
            nextInit.engineSnapshot = {
              ...initMat.engineSnapshot,
              manufacturingSnapshot: {
                ...initMat.engineSnapshot.manufacturingSnapshot,
                slotCouplings: res.slotCouplings,
              },
            };
          }
          await anyTx.productionOrder.update({
            where: { id: orderId },
            data: { initialMaterials: nextInit as Prisma.InputJsonValue },
          });
        }
      }
    }

    return {
      invalidatedJointIds: Array.from(new Set(invalidatedJointIds)),
      affectedPartIds: Array.from(new Set(affectedPartIds)),
      issues,
    };
  }

  async updateOffcutMeasurement(
    id: string,
    dto: UpdateOffcutMeasurementDto,
    currentUser?: { userId?: string; id?: string; username?: string },
  ) {
    const offcut = await this.prisma.woodOffcut.findUnique({ where: { id } });
    if (!offcut) throw new NotFoundException('قطعه پرتی پیدا نشد.');

    const resolved = resolveOffcutThickness({
      measurementStatus: dto.measurementStatus,
      nominalThicknessMm:
        dto.nominalThicknessMm !== undefined
          ? dto.nominalThicknessMm
          : ((offcut as any).nominalThicknessMm ?? offcut.thicknessMm),
      measuredThicknessMm:
        dto.measuredThicknessMm !== undefined
          ? dto.measuredThicknessMm
          : dto.measurementStatus === 'NOMINAL_ONLY' || dto.measurementStatus === 'UNVERIFIED'
            ? null
            : (offcut as any).measuredThicknessMm,
      thicknessMm:
        dto.measuredThicknessMm !== undefined || dto.nominalThicknessMm !== undefined || dto.measurementStatus !== undefined
          ? undefined
          : offcut.thicknessMm,
    });

    return this.runInTx(async (tx) => {
      const updatedOffcut = await tx.woodOffcut.update({
        where: { id },
        data: {
          nominalThicknessMm: resolved.nominalThicknessMm,
          measuredThicknessMm: resolved.measuredThicknessMm,
          measurementStatus: resolved.measurementStatus,
          thicknessMm: resolved.effectiveThicknessMm,
          ...(dto.isBendable !== undefined ? { isBendable: dto.isBendable } : {}),
          ...(dto.coreMaterial !== undefined ? { coreMaterial: dto.coreMaterial || null } : {}),
          ...(dto.notes !== undefined
            ? { notes: offcut.notes ? `${offcut.notes} | ${dto.notes}` : dto.notes }
            : {}),
        },
      });

      const linkedOrderId = offcut.consumedInOrderId ?? offcut.reservedForOrderId ?? null;
      const actorId = currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;
      const revalidation = linkedOrderId
        ? await this.revalidateOrderCouplingsForOffcut(
            tx,
            linkedOrderId,
            id,
            resolved,
            undefined,
            actorId ? String(actorId) : null,
          )
        : { invalidatedJointIds: [], affectedPartIds: [], issues: [] };

      return {
        offcut: updatedOffcut,
        revalidation,
      };
    });
  }

  private async resolveOffcutRequirement(
    dto: ConsumeOffcutDto,
    orderId: string,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ): Promise<OffcutPartRequirement | null> {
    const requirement = requirementFromOffcutDto(dto);
    const cuttingListItemId = dto.cuttingListItemId || dto.part?.cuttingListItemId;

    if (!cuttingListItemId) return requirement;

    const item = await (db as any).cuttingListItem.findUnique({ where: { id: cuttingListItemId } });
    if (!item) throw new NotFoundException('ردیف لیست برش موردنظر پیدا نشد.');
    if (item.productionOrderId !== orderId) {
      throw new BadRequestException({
        error: 'OFFCUT_PART_ORDER_MISMATCH',
        message: 'ردیف لیست برش به سفارش مقصد تعلق ندارد.',
      });
    }

    // مشخصات صریح ارسالی کلاینت اولویت دارد؛ در غیر این صورت از ردیف برش استفاده می‌شود.
    const fromItem = requirementFromCuttingListItem(item);
    return {
      ...fromItem,
      ...Object.fromEntries(
        Object.entries(requirement ?? {}).filter(([, value]) => value !== null && value !== undefined && value !== ''),
      ),
      cuttingListItemId,
    } as OffcutPartRequirement;
  }

  private assertOffcutBarcode(offcut: { barcode: string }, suppliedBarcode: string) {
    const expected = normalizeOffcutBarcode(offcut.barcode);
    const supplied = normalizeOffcutBarcode(suppliedBarcode);
    if (!supplied) {
      throw new BadRequestException({
        error: 'OFFCUT_BARCODE_REQUIRED',
        message: 'بارکد فیزیکی قطعه پرتی باید اسکن یا وارد شود.',
      });
    }
    if (expected !== supplied && expected.toUpperCase() !== supplied.toUpperCase()) {
      throw new BadRequestException({
        error: 'OFFCUT_BARCODE_MISMATCH',
        message: `بارکد واردشده با لیبل فیزیکی قطعه مطابقت ندارد. بارکد صحیح روی لیبل: ${expected}`,
      });
    }
  }

  private assertOffcutFitsRequirement(
    offcut: OffcutCandidate,
    requirement: OffcutPartRequirement | null,
    clearanceMm?: number,
  ) {
    if (!requirement) return null;
    const fit = evaluateOffcutFit(offcut, requirement, { clearanceMm });
    if (!fit.ok) {
      throw new BadRequestException({
        error: 'OFFCUT_DOES_NOT_FIT',
        message: 'قطعه پرتی انتخاب‌شده با مشخصات جنس، مغز، رنگ، رگه، ضخامت، ابعاد یا کلیرنس قطعه سفارش سازگار نیست.',
        failedChecks: fit.failedChecks,
        checks: fit.checks,
      });
    }
    return fit;
  }

  /**
   * رزرو اتمیک قطعه برای سفارش. مصرف نهایی جداست و همچنان تک‌باره/قابل‌تکرار است.
   */
  async claimOffcut(id: string, dto: ClaimOffcutDto, actor?: string) {
    const offcut = await this.prisma.woodOffcut.findUnique({ where: { id } });
    if (!offcut) throw new NotFoundException('قطعه پرتی پیدا نشد.');

    this.assertOffcutBarcode(offcut, dto.barcode);

    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.consumedInOrderId } });
    if (!order) throw new NotFoundException('سفارش مقصد پیدا نشد.');

    if (offcut.status === 'CONSUMED' && offcut.consumedInOrderId === dto.consumedInOrderId) {
      return offcut;
    }
    if (offcut.status === 'RESERVED' && offcut.reservedForOrderId === dto.consumedInOrderId) {
      return offcut;
    }
    if (offcut.status !== 'AVAILABLE' && offcut.status !== 'RESERVED') {
      throw new BadRequestException({
        error: 'OFFCUT_NOT_CLAIMABLE',
        message: 'این قطعه قابل رزرو نیست و قبلاً مصرف یا اسقاط شده است.',
      });
    }

    const now = new Date();
    const claimedBy = dto.claimedBy || actor || null;
    const auditNote = `رزرو ${now.toISOString()} توسط ${claimedBy || 'سیستم'}${dto.notes ? ` | ${dto.notes}` : ''}`;

    return this.prisma.$transaction(async (tx) => {
      const updateResult = await tx.woodOffcut.updateMany({
        where: {
          id,
          barcode: offcut.barcode,
          OR: [
            { status: 'AVAILABLE' },
            { status: 'RESERVED', reservedForOrderId: dto.consumedInOrderId },
          ],
        },
        data: {
          status: 'RESERVED',
          reservedForOrderId: dto.consumedInOrderId,
          reservedAt: now,
          notes: offcut.notes ? `${offcut.notes} | ${auditNote}` : auditNote,
        },
      });

      if (updateResult.count === 0) {
        const current = await tx.woodOffcut.findUnique({ where: { id } });
        if (current?.status === 'CONSUMED' && current.consumedInOrderId === dto.consumedInOrderId) {
          return current;
        }
        if (current?.status === 'RESERVED' && current.reservedForOrderId === dto.consumedInOrderId) {
          return current;
        }
        throw new ConflictException({
          error: 'OFFCUT_CLAIM_CONFLICT',
          message: 'این قطعه پرتی هم‌زمان توسط سفارش دیگری رزرو شد و در دسترس نیست.',
        });
      }

      return tx.woodOffcut.findUniqueOrThrow({ where: { id } });
    });
  }

  async consumeOffcut(id: string, dto: ConsumeOffcutDto, actor?: string) {
    const requestId = dto.requestId?.trim() || null;
    const suppliedBarcode = normalizeOffcutBarcode(dto.barcode);

    if (requestId) {
      const replay = await this.prisma.woodOffcut.findUnique({ where: { consumptionRequestId: requestId } });
      if (replay) {
        this.assertOffcutBarcode(replay, suppliedBarcode);
        if (replay.consumedInOrderId !== dto.consumedInOrderId || replay.id !== id) {
          throw new ConflictException({
            error: 'OFFCUT_REQUEST_ID_REUSED',
            message: 'کلید درخواست قبلاً برای مصرف قطعه دیگری به کار رفته است.',
          });
        }
        return replay;
      }
    }

    const offcut = await this.prisma.woodOffcut.findUnique({ where: { id } });
    if (!offcut) throw new NotFoundException('قطعه پرتی پیدا نشد.');

    this.assertOffcutBarcode(offcut, suppliedBarcode);

    // تضمین عاری از خطا و جلوگیری از کسر مجدد هزینه در اسکن/درخواست‌های تکراری (Idempotent)
    if (offcut.status === 'CONSUMED' && offcut.consumedInOrderId === dto.consumedInOrderId) {
      return offcut;
    }

    if (offcut.status === 'RESERVED' && offcut.reservedForOrderId !== dto.consumedInOrderId) {
      throw new BadRequestException({
        error: 'OFFCUT_RESERVED_FOR_ANOTHER_ORDER',
        message: 'این قطعه برای سفارش دیگری رزرو شده است.',
      });
    }

    if (offcut.status !== 'AVAILABLE' && offcut.status !== 'RESERVED') {
      throw new BadRequestException('این قطعه قبلاً مصرف یا اسقاط شده است.');
    }

    const order = await this.prisma.productionOrder.findUnique({ where: { id: dto.consumedInOrderId } });
    if (!order) throw new NotFoundException('سفارش مقصد پیدا نشد.');

    const requirement = await this.resolveOffcutRequirement(dto, dto.consumedInOrderId);
    this.assertOffcutFitsRequirement(offcut as OffcutCandidate, requirement, dto.clearanceMm);

    const consumedBy = dto.consumedBy || actor || null;
    const now = new Date();
    const auditNote = `مصرف ${now.toISOString()} با تایید بارکد ${suppliedBarcode} توسط ${consumedBy || 'سیستم'}${dto.notes ? ` | ${dto.notes}` : ''}`;
    const nextNotes = offcut.notes ? `${offcut.notes} | ${auditNote}` : auditNote;

    try {
      return await this.prisma.$transaction(async (tx) => {
        if (requestId) {
          const replay = await tx.woodOffcut.findUnique({ where: { consumptionRequestId: requestId } });
          if (replay) {
            this.assertOffcutBarcode(replay, suppliedBarcode);
            if (replay.consumedInOrderId !== dto.consumedInOrderId || replay.id !== id) {
              throw new ConflictException({
                error: 'OFFCUT_REQUEST_ID_REUSED',
                message: 'کلید درخواست قبلاً برای مصرف قطعه دیگری به کار رفته است.',
              });
            }
            return replay;
          }
        }

        // به‌روزرسانی شرطی اتمیک: فقط قطعه‌ای که هنوز آزاد یا رزرو همین سفارش است claim می‌شود.
        const updateResult = await tx.woodOffcut.updateMany({
          where: {
            id,
            barcode: offcut.barcode,
            OR: [
              { status: 'AVAILABLE' },
              { status: 'RESERVED', reservedForOrderId: dto.consumedInOrderId },
            ],
          },
          data: {
            status: 'CONSUMED',
            consumedInOrderId: dto.consumedInOrderId,
            consumedAt: now,
            consumedBy,
            consumptionRequestId: requestId,
            reservedForOrderId: null,
            reservedAt: null,
            notes: nextNotes,
          },
        });

        if (updateResult.count === 0) {
          const current = await tx.woodOffcut.findUnique({ where: { id } });
          if (current?.status === 'CONSUMED' && current.consumedInOrderId === dto.consumedInOrderId) {
            return current;
          }
          // یعنی در همان لحظه توسط تراکنش همزمان دیگری مصرف شده است
          throw new BadRequestException({
            error: 'OFFCUT_ALREADY_CONSUMED',
            message: 'این قطعه پرتی هم‌زمان توسط سفارش دیگری مصرف شد و در دسترس نیست.',
          });
        }

        // کسر ارزش پرتی مصرف‌شده از هزینه متریال و بهای کل سفارش مقصد در همان تراکنش
        if (offcut.estimatedValue > 0) {
          const target = await tx.productionOrder.findUnique({ where: { id: dto.consumedInOrderId } });
          if (target) {
            await tx.productionOrder.update({
              where: { id: dto.consumedInOrderId },
              data: {
                totalMaterialCost: Math.max(0, target.totalMaterialCost - offcut.estimatedValue),
                totalCost: Math.max(0, target.totalCost - offcut.estimatedValue),
              },
            });
          }
        }

        if (dto.cuttingListItemId) {
          const offcutResolvedThickness = resolveOffcutThickness(offcut as OffcutCandidate);
          await this.revalidateOrderCouplingsForOffcut(
            tx,
            dto.consumedInOrderId,
            id,
            offcutResolvedThickness,
            dto.cuttingListItemId,
          );
        }

        return tx.woodOffcut.findUniqueOrThrow({ where: { id } });
      });
    } catch (error: any) {
      if (error?.code === 'P2002' && requestId) {
        const replay = await this.prisma.woodOffcut.findUnique({ where: { consumptionRequestId: requestId } });
        if (replay) {
          this.assertOffcutBarcode(replay, suppliedBarcode);
          if (replay.consumedInOrderId === dto.consumedInOrderId && replay.id === id) return replay;
        }
      }
      throw error;
    }
  }

  /**
   * پیشنهادهای فقط‌خواندنی برای ردیف‌های لیست برش یک سفارش.
   * هیچ تغییری در دیتابیس ایجاد نمی‌کند و claim/مصرف فقط پس از تایید بارکد فیزیکی انجام می‌شود.
   */
  async suggestOffcutsForOrder(
    orderId: string,
    options: OffcutSuggestionQueryDto | { clearanceMm?: number; maxSuggestions?: number } = {},
  ) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: { orderBy: { createdAt: 'asc' } } },
    });
    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    const clearanceMm = Math.max(0, Number((options as any)?.clearanceMm ?? 0) || 0);
    const maxSuggestions = Math.max(1, Number((options as any)?.maxSuggestions ?? 100) || 100);
    const queryRole = (options as any)?.role;
    const queryRequireCaliper = (options as any)?.requireCaliperVerified;

    const availableOffcuts = await this.prisma.woodOffcut.findMany({
      where: { status: 'AVAILABLE', consumedInOrderId: null },
      orderBy: { areaSqM: 'asc' },
    });

    const usedOffcutIds = new Set<string>();
    const suggestions: any[] = [];
    const unmatched: any[] = [];

    for (const item of order.cuttingListItems) {
      const baseRequirement = requirementFromCuttingListItem(item);
      const requirement: OffcutPartRequirement = {
        ...baseRequirement,
        ...(queryRole && !baseRequirement.role ? { role: queryRole } : {}),
        ...(queryRequireCaliper !== undefined && baseRequirement.requireCaliperVerified == null
          ? { requireCaliperVerified: queryRequireCaliper }
          : {}),
      };
      const quantity = Math.max(1, Number(item.quantity) || 1);

      for (let index = 0; index < quantity; index++) {
        let best: { offcut: any; fit: ReturnType<typeof evaluateOffcutFit> } | null = null;

        for (const offcut of availableOffcuts) {
          if (usedOffcutIds.has(offcut.id)) continue;
          const fit = evaluateOffcutFit(offcut as OffcutCandidate, requirement, { clearanceMm });
          if (!fit.ok) continue;

          const offcutArea = offcut.lengthMm * offcut.widthMm;
          const bestArea = best ? best.offcut.lengthMm * best.offcut.widthMm : Number.POSITIVE_INFINITY;
          if (!best || fit.score > best.fit.score || (fit.score === best.fit.score && offcutArea < bestArea)) {
            best = { offcut, fit };
          }
        }

        if (best) {
          usedOffcutIds.add(best.offcut.id);
          suggestions.push({
            cuttingListItemId: item.id,
            pieceIndex: index + 1,
            pieceCount: quantity,
            partName: item.partName,
            materialType: item.materialType,
            required: requirement,
            role: best.fit.role,
            checks: best.fit.checks,
            failedChecks: best.fit.failedChecks,
            matchScore: best.fit.score,
            rotated: best.fit.rotated,
            clearanceMm: best.fit.clearanceMm,
            remainingRemnantMm: best.fit.remainingRemnantMm,
            offcut: {
              id: best.offcut.id,
              barcode: best.offcut.barcode,
              materialType: best.offcut.materialType,
              coreMaterial: best.offcut.coreMaterial,
              colorCode: best.offcut.colorCode,
              grainDirection: best.offcut.grainDirection,
              thicknessMm: best.offcut.thicknessMm,
              nominalThicknessMm: best.offcut.nominalThicknessMm ?? null,
              measuredThicknessMm: best.offcut.measuredThicknessMm ?? null,
              measurementStatus: best.offcut.measurementStatus ?? best.fit.resolvedThickness.measurementStatus,
              isBendable: Boolean(best.offcut.isBendable),
              lengthMm: best.offcut.lengthMm,
              widthMm: best.offcut.widthMm,
              areaSqM: best.offcut.areaSqM,
              estimatedValue: best.offcut.estimatedValue,
              shelfLocation: best.offcut.shelfLocation,
            },
            requiresBarcodeConfirmation: true,
          });
        } else {
          unmatched.push({
            cuttingListItemId: item.id,
            pieceIndex: index + 1,
            pieceCount: quantity,
            partName: item.partName,
            materialType: item.materialType,
            required: requirement,
            reason: 'NO_FITTING_AVAILABLE_OFFCUT',
          });
        }
      }
    }

    const limited = suggestions.slice(0, maxSuggestions);
    return {
      readOnly: true,
      orderId: order.id,
      orderCode: order.code,
      generatedAt: new Date().toISOString(),
      clearanceMm,
      suggestions: limited,
      unmatched,
      summary: {
        suggestionsCount: limited.length,
        unmatchedCount: unmatched.length,
        uniqueOffcutsCount: new Set(limited.map((s) => s.offcut.id)).size,
        totalPotentialSaving: limited.reduce((sum, s) => sum + (Number(s.offcut.estimatedValue) || 0), 0),
      },
    };
  }

  async getOffcutSuggestions(orderId: string, options?: OffcutSuggestionQueryDto) {
    return this.suggestOffcutsForOrder(orderId, options);
  }

  async suggestOffcuts(orderId: string, options?: OffcutSuggestionQueryDto) {
    return this.suggestOffcutsForOrder(orderId, options);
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

  // ───────────────────────── ابزارآلات و تیغه‌ها — پایش استهلاک + پرونده ─────────────────────────

  /** محاسبهٔ درصد مصرف و وضعیت سلامت — در یک نقطه تا فرانت و سرور یکی باشند. */
  private withToolHealth<T extends {
    currentUsage: number;
    maxThreshold: number;
    status: string;
  }>(t: T) {
    const usagePercent = Math.min(100, Math.round((t.currentUsage / t.maxThreshold) * 100));
    let healthStatus = 'GOOD';
    if (usagePercent >= 100 || t.status === 'NEEDS_SHARPENING') healthStatus = 'CRITICAL_SHARPEN';
    else if (usagePercent >= 80) healthStatus = 'WARNING_80';
    return { ...t, usagePercent, healthStatus };
  }

  private toolIncludeForList = {
    assets: {
      // آخرین عکس برای تامب‌نیل کارت — کاملش در پرونده (detail) می‌آید.
      where: { type: 'TOOL_IMAGE' as const },
      orderBy: { createdAt: 'desc' as const },
      take: 1,
      select: { id: true, thumbnailPath: true, path: true },
    },
    maintenances: {
      where: { active: true },
      select: {
        id: true,
        title: true,
        intervalType: true,
        intervalAmount: true,
        createdAt: true,
        lastDoneAt: true,
        lastDoneUsage: true,
      },
    },
  };

  /**
   * نگهداری پیشگیرانهٔ سررسید: USAGE بر اساس کنتور، DAYS بر اساس روز تقویمی.
   * برای هر برنامه درصد پیشروی و فلگ سررسید حساب می‌شود.
   */
  private withMaintenanceDue(
    schedules: Array<{
      id: string;
      title: string;
      intervalType: string;
      intervalAmount: number;
      note?: string | null;
      createdAt?: Date | string;
      lastDoneAt?: Date | null;
      lastDoneUsage?: number | null;
    }>,
    currentUsage: number,
  ) {
    const now = Date.now();
    return schedules.map((s) => {
      let duePercent: number;
      let due: boolean;
      if (s.intervalType === 'USAGE') {
        const base = s.lastDoneUsage ?? 0;
        const progress = Math.max(0, currentUsage - base);
        duePercent = Math.min(100, Math.round((progress / s.intervalAmount) * 100));
        due = progress >= s.intervalAmount;
      } else {
        // پایهٔ شمارش: آخرین انجام، و اگر هرگز انجام نشده، تاریخ تعریف برنامه
        const base =
          (s.lastDoneAt ? new Date(s.lastDoneAt) : null)?.getTime() ??
          (s.createdAt ? new Date(s.createdAt) : null)?.getTime() ??
          now;
        const daysPassed = Math.floor((now - base) / 86_400_000);
        duePercent = Math.min(100, Math.round((daysPassed / s.intervalAmount) * 100));
        due = daysPassed >= s.intervalAmount;
      }
      return { ...s, duePercent, due };
    });
  }

  /** push سبک realtime — هیچ‌وقت نباید عملیاتِ اصلی را بشکند. */
  private notifyTool(toolId: string) {
    try {
      this.events.broadcast({ type: 'tool.changed', toolId });
    } catch (e) {
      Logger.warn(`tool.changed broadcast failed: ${e}`);
    }
  }

  /**
   * رزولوشن نتیجهٔ اسکن به ابزار — سه شکل پشتیبانی می‌شود:
   * ① URL کامل برچسب QR (`.../admin/wood-industry/tools/{uuid}`)
   * ② بارکد/QR ذخیره‌شده روی ابزار (WorkshopTool.barcode)
   * ③ کد ابزار (BLD-01) — با حروف بزرگ/کوچک و فاصلهٔ اضافه هم می‌پذیرد.
   */
  async resolveWorkshopToolByScan(scan: string) {
    const raw = (scan || '').trim();
    if (!raw) throw new BadRequestException('متن اسکن خالی است.');

    // ① اگر QR آدرس پرونده را اسکن کرده باشد، شناسه از انتهای مسیر در می‌آید.
    const urlMatch = raw.match(/\/tools\/([0-9a-fA-F-]{36})\/?$/);
    if (urlMatch) {
      const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id: urlMatch[1] } });
      if (tool) return this.getWorkshopTool(tool.id);
    }

    // ② بارکد ذخیره‌شده روی ابزار
    const byBarcode = await this.prisma.workshopTool.findFirst({
      where: { deletedAt: null, barcode: raw },
    });
    if (byBarcode) return this.getWorkshopTool(byBarcode.id);

    // ③ کد ابزار
    const byCode = await this.prisma.workshopTool.findUnique({
      where: { deletedAt: null, code: raw.toUpperCase() },
    });
    if (byCode) return this.getWorkshopTool(byCode.id);

    throw new NotFoundException('هیچ ابزاری با این بارکد/کد پیدا نشد.');
  }

  /**
   * لیست ابزارها + شاخص استهلاک. دیتای دمو خودکار ساخته نمی‌شود (سیدِ دستی
   * مسئولِ ادمین است، نه side-effect یک متدِ خواندنی در محیط production).
   */
  listAssets() {
    return this.prisma.fixedAsset.findMany({orderBy:{number:'desc'}});
  }

  registerAsset(userId:string,dto:RegisterAssetDto) {
    return this.prisma.$transaction(tx=>registerAsset(tx,userId,dto));
  }

  postAsset(userId:string,id:string,dto:AssetActionDto) {
    return this.prisma.$transaction(tx=>postAsset(tx,userId,id,dto));
  }

  async getWorkshopTools() {
    const tools = await this.prisma.workshopTool.findMany({
      where: { deletedAt: null },
      orderBy: { code: 'asc' },
      include: this.toolIncludeForList,
    });

    return tools.map((t) => {
      const withHealth = this.withToolHealth(t);
      const maintenances = this.withMaintenanceDue(t.maintenances ?? [], t.currentUsage);
      return {
        ...withHealth,
        maintenances,
        dueMaintenanceCount: maintenances.filter((m) => m.due).length,
      };
    });
  }

  /** پروندهٔ کامل یک ابزار: شناسنامه + عکس‌ها + تاریخچه + نگهداری پیشگیرانه. */
  async getWorkshopTool(id: string) {
    const tool = await this.prisma.workshopTool.findUnique({
      where: { deletedAt: null, id },
      include: {
        assets: {
          where: { type: 'TOOL_IMAGE' },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            path: true,
            thumbnailPath: true,
            fileName: true,
            bytes: true,
            width: true,
            height: true,
            createdAt: true,
          },
        },
        events: {
          orderBy: { createdAt: 'desc' },
          take: 200,
        },
        maintenances: {
          orderBy: { createdAt: 'asc' },
        },
        assignedEmployee: {
          select: { id: true, personnelCode: true, firstName: true, lastName: true, jobTitle: true },
        },
      },
    });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    const withHealth = this.withToolHealth(tool);
    const maintenances = this.withMaintenanceDue(tool.maintenances, tool.currentUsage);
    // هزینهٔ چرخهٔ عمر: جمع هزینهٔ رویدادهای مالی (تعمیر، قطعه، سرویس)
    const lifetimeCost = tool.events.reduce((sum, ev) => sum + (ev.cost ?? 0), 0);

    return {
      ...withHealth,
      maintenances,
      dueMaintenanceCount: maintenances.filter((m) => m.due).length,
      lifetimeCost,
    };
  }

  private async toolMachine(machineId?: string | null, name?: string) {
    if (!machineId) return { machineId: null, machineName: name?.trim() || null };
    const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id: machineId } });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');
    return { machineId, machineName: machine.name };
  }

  async createWorkshopTool(dto: CreateWorkshopToolDto, userId?: string) {
    const code = dto.code.toUpperCase().trim();
    const existing = await this.prisma.workshopTool.findUnique({ where: { code } });
    if (existing) throw new ConflictException(`کد ابزار ${code} قبلاً ثبت شده است.`);

    if (dto.assignedToEmployeeId) {
      const emp = await this.prisma.employee.findUnique({
        where: { id: dto.assignedToEmployeeId },
        select: { id: true },
      });
      if (!emp) throw new BadRequestException('پرسنل تحویل‌گیرنده پیدا نشد.');
    }

    const tool = await this.prisma.workshopTool.create({
      data: {
        code,
        name: dto.name,
        toolType: dto.toolType,
        ...(await this.toolMachine(dto.machineId, dto.machineName)),
        maxThreshold: dto.maxThreshold ?? 1500,
        notes: dto.notes || null,
        unit: dto.unit || 'METERS',
        serialNumber: dto.serialNumber || null,
        barcode: dto.barcode || null,
        brand: dto.brand || null,
        category: dto.category || null,
        location: dto.location || null,
        supplier: dto.supplier || null,
        purchasePrice: dto.purchasePrice ?? null,
        purchaseDate: dto.purchaseDate ? new Date(dto.purchaseDate) : null,
        assignedToEmployeeId: dto.assignedToEmployeeId || null,
        status: 'ACTIVE',
      },
    });

    // اولین سطر تاریخچهٔ پرونده
    await this.prisma.toolEvent.create({
      data: {
        toolId: tool.id,
        type: 'CREATED',
        note: 'ابزار در سیستم ثبت و پروندهٔ آن افتتاح شد.',
        userId: userId ?? null,
      },
    });

    this.notifyTool(tool.id);
    return tool;
  }

  async updateWorkshopTool(id: string, dto: UpdateWorkshopToolDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    if (dto.code && dto.code.toUpperCase().trim() !== tool.code) {
      const dupe = await this.prisma.workshopTool.findUnique({
        where: { code: dto.code.toUpperCase().trim() },
      });
      if (dupe) throw new ConflictException(`کد ابزار ${dto.code} قبلاً ثبت شده است.`);
    }

    if (dto.assignedToEmployeeId) {
      const emp = await this.prisma.employee.findUnique({
        where: { id: dto.assignedToEmployeeId },
        select: { id: true },
      });
      if (!emp) throw new BadRequestException('پرسنل تحویل‌گیرنده پیدا نشد.');
    }

    const data: Prisma.WorkshopToolUpdateInput = {};
    if (dto.code !== undefined) data.code = dto.code.toUpperCase().trim();
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.toolType !== undefined) data.toolType = dto.toolType;
    if (dto.machineId !== undefined) Object.assign(data, await this.toolMachine(dto.machineId, dto.machineName));
    else if (dto.machineName !== undefined) data.machineName = dto.machineName || null;
    if (dto.maxThreshold !== undefined) data.maxThreshold = dto.maxThreshold;
    if (dto.notes !== undefined) data.notes = dto.notes || null;
    if (dto.unit !== undefined) data.unit = dto.unit;
    if (dto.serialNumber !== undefined) data.serialNumber = dto.serialNumber || null;
    if (dto.barcode !== undefined) data.barcode = dto.barcode || null;
    if (dto.brand !== undefined) data.brand = dto.brand || null;
    if (dto.category !== undefined) data.category = dto.category || null;
    if (dto.location !== undefined) data.location = dto.location || null;
    if (dto.supplier !== undefined) data.supplier = dto.supplier || null;
    if (dto.purchasePrice !== undefined) data.purchasePrice = dto.purchasePrice;
    if (dto.purchaseDate !== undefined)
      data.purchaseDate = dto.purchaseDate ? new Date(dto.purchaseDate) : null;

    if (dto.releaseAssignment) {
      data.assignedEmployee = { disconnect: true };
    } else if (dto.assignedToEmployeeId !== undefined) {
      data.assignedEmployee = { connect: { id: dto.assignedToEmployeeId } };
    }

    // وضعیت: اگر صریحاً آمد همان؛ در غیر این صورت اگر کنتور زیر آستانه رفت و
    // ابزار در وضعیت هشدار گیر کرده بود، آزاد می‌شود (رفع باگ «وضعیت قفل‌شده»).
    let statusChanged = false;
    if (dto.status !== undefined && dto.status !== tool.status) {
      data.status = dto.status;
      statusChanged = true;
    }

    const updated = await this.prisma.workshopTool.update({ where: { id }, data });
    if (statusChanged) {
      await this.prisma.toolEvent.create({
        data: {
          toolId: id,
          type: 'STATUS_CHANGE',
          note: `وضعیت از ${tool.status} به ${data.status} تغییر کرد.`,
          userId: userId ?? null,
        },
      });
    }

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  /** بایگانی ابزار با حفظ عکس‌ها و سوابق */
  async deleteWorkshopTool(id: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    await this.prisma.$transaction([
      this.prisma.workshopTool.update({ where: { id }, data: { deletedAt: new Date() } }),
    ]);
    this.notifyTool(id);
    return { deleted: true, id };
  }

  /**
   * ثبت کارکرد جدید — کنتور فقط جلو می‌رود (DTO مقدار منفی/صفر را رد می‌کند)
   * و هر ثبت، یک رویداد USAGE در تاریخچهٔ پرونده می‌گذارد.
   */
  async recordToolUsage(id: string, dto: RecordToolUsageDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');
    if (tool.status === 'IN_SHARPENING')
      throw new BadRequestException('ابزار در تیزکاری است — کارکرد ثبت نمی‌شود.');
    if (tool.status === 'RETIRED')
      throw new BadRequestException('ابزار بازنشسته است — ابتدا وضعیت را تغییر دهید.');

    // اگر از خط تولید/سفارش ثبت شده، کد سفارش در تاریخچه می‌ماند.
    let orderContext = '';
    if (dto.productionOrderId) {
      const order = await this.prisma.productionOrder.findUnique({
        where: { id: dto.productionOrderId },
        select: { code: true, id: true },
      });
      if (order) orderContext = ` — سفارش ${order.code}`;
    }

    const newUsage = tool.currentUsage + dto.addedMetersOrHours;
    const shouldSharpen = newUsage >= tool.maxThreshold;

    const updated = await this.prisma.workshopTool.update({
      where: { id },
      data: {
        currentUsage: newUsage,
        status: shouldSharpen ? 'NEEDS_SHARPENING' : tool.status,
      },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'USAGE',
        amount: dto.addedMetersOrHours,
        note: `کنتور کارکرد: ${Math.round(tool.currentUsage)} ← ${Math.round(newUsage)} (${
          tool.unit === 'HOURS' ? 'ساعت' : 'متر'
        })${orderContext}`,
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  async sendToolToSharpening(id: string, dto: SharpenToolDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');
    if (tool.status === 'IN_SHARPENING')
      throw new BadRequestException('ابزار قبلاً به تیزکاری ارسال شده است.');
    if (tool.status === 'RETIRED')
      throw new BadRequestException('ابزار بازنشسته است.');

    const updated = await this.prisma.workshopTool.update({
      where: { id },
      data: { status: 'IN_SHARPENING' },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'SENT_TO_SHARPENING',
        note: dto?.notes || 'ارسال به کارگاه تیزکاری.',
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  async returnToolFromSharpening(id: string, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');
    if (tool.status !== 'IN_SHARPENING')
      throw new BadRequestException('ابزار در تیزکاری نیست — ابتدا آن را ارسال کنید.');

    const updated = await this.prisma.workshopTool.update({
      where: { id },
      data: {
        status: 'ACTIVE',
        currentUsage: 0,
        sharpeningCount: { increment: 1 },
        lastSharpenedAt: new Date(),
      },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'RETURNED_FROM_SHARPENING',
        note: 'تیغه تیز شد؛ کنتور کارکرد صفر و دورهٔ جدید شروع شد.',
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  /** افزودن دستی رویداد به پرونده: خرابی، تعمیر، یادداشت و… */
  async addToolEvent(id: string, dto: CreateToolEventDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    const event = await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: dto.type,
        amount: dto.amount,
        cost: dto.cost,
        note: dto.note || null,
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return event;
  }

  /**
   * تحویل ابزار به پرسنل (Check-out) — مسئولیت انتقال می‌یابد و در پرونده ثبت می‌شود.
   */
  async assignTool(id: string, dto: AssignToolDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');
    if (tool.status === 'RETIRED')
      throw new BadRequestException('ابزار بازنشسته است — ابتدا آن را به سرویس برگردانید.');
    if (tool.assignedToEmployeeId)
      throw new ConflictException('این ابزار قبلاً به پرسنل دیگری تحویل شده — ابتدا پس بگیرید.');

    const emp = await this.prisma.employee.findUnique({
      where: { id: dto.employeeId },
      select: { id: true, firstName: true, lastName: true, personnelCode: true },
    });
    if (!emp) throw new BadRequestException('پرسنل پیدا نشد.');

    const updated = await this.prisma.workshopTool.update({
      where: { id },
      data: { assignedToEmployeeId: dto.employeeId },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'ASSIGNED',
        note: dto.note || `تحویل به ${emp.firstName} ${emp.lastName} (${emp.personnelCode}).`,
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  /** پس‌گرفتن ابزار از پرسنل (Check-in). */
  async releaseTool(id: string, dto: ReleaseToolDto, userId?: string) {
    const tool = await this.prisma.workshopTool.findUnique({ where: { deletedAt: null, id } });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');
    if (!tool.assignedToEmployeeId)
      throw new BadRequestException('این ابزار به کسی تحویل نشده است.');

    const updated = await this.prisma.workshopTool.update({
      where: { id },
      data: { assignedToEmployeeId: null },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'RELEASED',
        note: dto.note || 'ابزار به انبار ابزار بازگشت.',
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return this.withToolHealth(updated);
  }

  /** افزودن برنامهٔ نگهداری پیشگیرانه (PM) به پروندهٔ ابزار. */
  async createToolMaintenance(id: string, dto: CreateToolMaintenanceDto, userId?: string) {    const tool = await this.prisma.workshopTool.findUnique({
      where: { deletedAt: null, id },
      select: { id: true },
    });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    const schedule = await this.prisma.toolMaintenance.create({
      data: {
        toolId: id,
        title: dto.title,
        intervalType: dto.intervalType,
        intervalAmount: dto.intervalAmount,
        note: dto.note || null,
      },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: id,
        type: 'NOTE',
        note: `برنامهٔ نگهداری «${dto.title}» (${
          dto.intervalType === 'USAGE' ? `هر ${dto.intervalAmount} متر/ساعت کارکرد` : `هر ${dto.intervalAmount} روز`
        }) تعریف شد.`,
        userId: userId ?? null,
      },
    });

    this.notifyTool(id);
    return schedule;
  }

  async updateToolMaintenance(maintenanceId: string, dto: UpdateToolMaintenanceDto) {
    const schedule = await this.prisma.toolMaintenance.findUnique({
      where: { tool: { deletedAt: null }, id: maintenanceId },
    });
    if (!schedule) throw new NotFoundException('برنامهٔ نگهداری پیدا نشد.');

    return this.prisma.toolMaintenance.update({
      where: { id: maintenanceId },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.intervalType !== undefined ? { intervalType: dto.intervalType } : {}),
        ...(dto.intervalAmount !== undefined ? { intervalAmount: dto.intervalAmount } : {}),
        ...(dto.note !== undefined ? { note: dto.note || null } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
      },
    });
  }

  async deleteToolMaintenance(maintenanceId: string) {
    const schedule = await this.prisma.toolMaintenance.findUnique({
      where: { tool: { deletedAt: null }, id: maintenanceId },
    });
    if (!schedule) throw new NotFoundException('برنامهٔ نگهداری پیدا نشد.');

    await this.prisma.toolMaintenance.delete({ where: { id: maintenanceId } });
    this.notifyTool(schedule.toolId);
    return { deleted: true, id: maintenanceId };
  }

  /** ثبت انجام شدنِ نگهداری پیشگیرانه — کنتور/تاریخ مرجع از این لحظه دوباره شمرده می‌شود. */
  async completeToolMaintenance(maintenanceId: string, userId?: string) {
    const schedule = await this.prisma.toolMaintenance.findUnique({
      where: { tool: { deletedAt: null }, id: maintenanceId },
      include: { tool: { select: { id: true, currentUsage: true } } },
    });
    if (!schedule) throw new NotFoundException('برنامهٔ نگهداری پیدا نشد.');

    const done = await this.prisma.toolMaintenance.update({
      where: { id: maintenanceId },
      data: {
        lastDoneAt: new Date(),
        lastDoneUsage: schedule.tool.currentUsage,
      },
    });

    await this.prisma.toolEvent.create({
      data: {
        toolId: schedule.toolId,
        type: 'NOTE',
        note: `نگهداری پیشگیرانهٔ «${schedule.title}» انجام شد.`,
        userId: userId ?? null,
      },
    });

    this.notifyTool(schedule.toolId);
    return done;
  }

  async listToolEvents(id: string, limit = 100) {
    const tool = await this.prisma.workshopTool.findUnique({
      where: { deletedAt: null, id },
      select: { id: true },
    });
    if (!tool) throw new NotFoundException('ابزار پیدا نشد.');

    return this.prisma.toolEvent.findMany({
      where: { toolId: id },
      orderBy: { createdAt: 'desc' },
      take: Math.min(500, Math.max(1, limit)),
    });
  }

  // ───────────────────────── دستگاه‌ها و ماشین‌آلات کارگاهی — پرونده + سرویس دوره‌ای ─────────────────────────

  /** محاسبهٔ سررسید برنامهٔ سرویس دستگاه (USAGE بر کنتور دستگاه، DAYS بر روز تقویمی) */
  private withMachineServiceDue(
    plans: Array<{
      id: string;
      title: string;
      kind: string;
      intervalType: string;
      intervalAmount: number;
      checklist?: Prisma.JsonValue | null;
      oilSpec?: string | null;
      partsToReplace?: Prisma.JsonValue | null;
      note?: string | null;
      responsibleId?: string | null;
      responsible?: { id: string; firstName: string; lastName: string; mobile?: string | null } | null;
      createdAt?: Date | string;
      lastDoneAt?: Date | null;
      lastDoneUsage?: number | null;
      active?: boolean;
    }>,
    currentUsage: number,
  ) {
    const now = Date.now();
    return plans.map((p) => {
      let duePercent: number;
      let due: boolean;
      if (p.intervalType === 'USAGE') {
        const base = p.lastDoneUsage ?? 0;
        const progress = Math.max(0, currentUsage - base);
        duePercent = Math.min(100, Math.round((progress / p.intervalAmount) * 100));
        due = progress >= p.intervalAmount;
      } else {
        const base =
          (p.lastDoneAt ? new Date(p.lastDoneAt) : null)?.getTime() ??
          (p.createdAt ? new Date(p.createdAt) : null)?.getTime() ??
          now;
        const daysPassed = Math.floor((now - base) / 86_400_000);
        duePercent = Math.min(100, Math.round((daysPassed / p.intervalAmount) * 100));
        due = daysPassed >= p.intervalAmount;
      }
      const dueStatus: 'OVERDUE' | 'DUE_SOON' | 'OK' =
        due ? 'OVERDUE' : duePercent >= 80 ? 'DUE_SOON' : 'OK';
      return {
        ...p,
        duePercent,
        due,
        dueStatus,
        checklist: Array.isArray(p.checklist) ? p.checklist : [],
        partsToReplace: Array.isArray(p.partsToReplace) ? p.partsToReplace : [],
      };
    });
  }

  private dedicatedStationCodeFor(machineCode: string): string {
    const clean = machineCode.toUpperCase().replace(/[^A-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '');
    return clean.startsWith('MCH-') ? clean : `MCH-${clean}`;
  }

  private stationVisualsFor(stationCode?: string | null): { color: string; icon: string } {
    const code = (stationCode || '').toUpperCase();
    if (code === 'SAW' || code === 'CUT' || code === 'CUTTING') return { color: '#f59e0b', icon: 'Scissors' };
    if (code === 'EDGE' || code === 'PVC') return { color: '#3b82f6', icon: 'Layers' };
    if (code === 'CNC' || code === 'DRILL') return { color: '#8b5cf6', icon: 'Wrench' };
    if (code === 'PAINT' || code === 'COLOR') return { color: '#ec4899', icon: 'Sparkles' };
    if (code === 'ASSM' || code === 'ASSEMBLY') return { color: '#10b981', icon: 'Factory' };
    if (code === 'PACK' || code === 'QC_PACK') return { color: '#6366f1', icon: 'Package' };
    return { color: '#06b6d4', icon: 'Wrench' };
  }

  private async ensureDedicatedWorkstation(
    db: Prisma.TransactionClient | PrismaService,
    machine: {
      id: string;
      code: string;
      name: string;
      stationCode: string | null;
      location: string | null;
      status: string;
      workstationId?: string | null;
      hasOwnWorkstation?: boolean;
    },
  ) {
    if (machine.workstationId) {
      const existingWs = await db.workstation.findUnique({ where: { id: machine.workstationId } });
      if (existingWs) {
        if (!machine.hasOwnWorkstation) {
          await db.machine.update({
            where: { id: machine.id },
            data: { hasOwnWorkstation: true },
          });
        }
        return db.workstation.update({
          where: { id: existingWs.id },
          data: {
            isActive: machine.status !== 'RETIRED',
            isDedicatedMachineStation: true,
            status: machine.status === 'DOWN' || machine.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'IDLE',
          },
        });
      }
    }

    const baseCode = this.dedicatedStationCodeFor(machine.code);
    let candidateCode = baseCode;
    let suffix = 1;
    while (await db.workstation.findUnique({ where: { code: candidateCode } })) {
      candidateCode = `${baseCode}-${suffix++}`;
    }

    const visuals = this.stationVisualsFor(machine.stationCode);
    const agg = typeof db.workstation.aggregate === 'function'
      ? await db.workstation.aggregate({ _max: { sortOrder: true } })
      : null;
    const nextSortOrder = (agg?._max?.sortOrder ?? 0) + 10;

    const ws = await db.workstation.create({
      data: {
        code: candidateCode,
        name: `${machine.name} (${machine.code})`,
        description: `ایستگاه کاری مستقل اختصاصی دستگاه ${machine.name}`,
        location: machine.location ?? null,
        color: visuals.color,
        icon: visuals.icon,
        sortOrder: nextSortOrder,
        isDedicatedMachineStation: true,
        isActive: machine.status !== 'RETIRED',
        status: machine.status === 'DOWN' || machine.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'IDLE',
      },
    });

    await db.machine.update({
      where: { id: machine.id },
      data: { workstationId: ws.id, hasOwnWorkstation: true },
    });

    return ws;
  }

  /** push سبک realtime برای دستگاه */
  private notifyMachine(machineId: string) {
    try {
      this.events.broadcast({ type: 'machine.changed', machineId } as never);
    } catch (e) {
      Logger.warn(`machine.changed broadcast failed: ${e}`);
    }
  }

  private normalizeMachineStationCode(raw?: string | null): string | null {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return null;
    const normalized = normalizeStationCode(trimmed);
    return normalized || trimmed.toUpperCase();
  }

  /**
   * ثبت خودکار متراژ یا ساعت کارکرد ماشین‌آلات فعال متصل به ایستگاه
   * و ابزارهای (تیغ/مته) نصب‌شده روی همان دستگاه‌ها — با کلید یکتای `sourceKey`.
   */
  private async accrueStationMachineAndToolUsageInTx(
    db: any,
    params: {
      stationCode: string;
      workstationId?: string | null;
      machineId?: string | null;
      orderId: string;
      orderCode?: string | null;
      part: PieceMeterInput & { id?: string; partName?: string | null };
      pieceCount: number;
      pieceIndex?: number | null;
      sourceEventKey: string;
      userId?: string | null;
    },
  ): Promise<{ accruedMachines: string[]; accruedTools: string[]; totalMeters: number }> {
    if (
      typeof db?.machine?.findMany !== 'function' ||
      typeof db?.machine?.update !== 'function'
    ) {
      return { accruedMachines: [], accruedTools: [], totalMeters: 0 };
    }

    const pieceCount = Math.max(1, Number(params.pieceCount) || 1);
    const allActiveMachines: any[] = await db.machine.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      include: {
        workstation: { select: { id: true, code: true } },
      },
    });
    if (!Array.isArray(allActiveMachines) || allActiveMachines.length === 0) {
      return { accruedMachines: [], accruedTools: [], totalMeters: 0 };
    }

    let matchedMachines: any[] = [];
    if (params.machineId) {
      const explicit = allActiveMachines.find((m) => m.id === params.machineId);
      if (explicit) matchedMachines = [explicit];
    }
    if (matchedMachines.length === 0) {
      matchedMachines = allActiveMachines.filter((m) =>
        doesMachineMatchStation(m, params.stationCode, params.workstationId),
      );
    }
    if (matchedMachines.length === 0) {
      return { accruedMachines: [], accruedTools: [], totalMeters: 0 };
    }

    const round3 = (v: number) => Math.round(v * 1000) / 1000;
    const round4 = (v: number) => Math.round(v * 10000) / 10000;
    const sourceKey = `AUTO:${params.sourceEventKey}`;
    const accruedMachines: string[] = [];
    const accruedTools: string[] = [];
    const primaryBaseCode = resolveBaseStationCode(params.stationCode, matchedMachines[0]?.stationCode);
    const totalMeters = round3(computePieceStationMeters(primaryBaseCode, params.part) * pieceCount);
    if (!(totalMeters > 0)) {
      return { accruedMachines: [], accruedTools: [], totalMeters: 0 };
    }

    const shareCount = matchedMachines.length;
    const shareMeters = round3(totalMeters / shareCount);
    const orderLabel = params.orderCode ? `سفارش ${params.orderCode}` : `سفارش ${params.orderId}`;
    const partLabel = params.part.partName ? `«${params.part.partName}»` : 'قطعه';
    const pieceLabel = params.pieceIndex
      ? `نسخه #${params.pieceIndex}`
      : `${pieceCount} عدد`;
    const shareSuffix = shareCount > 1 ? ` (سهم ۱/${shareCount})` : '';

    for (const machine of matchedMachines) {
      const baseCode = resolveBaseStationCode(params.stationCode, machine.stationCode);
      const mTotalMeters = round3(computePieceStationMeters(baseCode, params.part) * pieceCount);
      const mShareMeters = round3(mTotalMeters / shareCount);
      if (!(mShareMeters > 0)) continue;

      if (typeof db?.machineEvent?.findFirst === 'function') {
        const exists = await db.machineEvent.findFirst({
          where: { machineId: machine.id, sourceKey },
          select: { id: true },
        });
        if (exists) continue;
      }

      const rate = resolveEffectiveMetersPerHour(baseCode, machine.metersPerHour, machine.stationCode);
      const delta = computeUsageDeltaForUnit(mShareMeters, machine.usageUnit, rate.metersPerHour);
      const eqHours = round4(mShareMeters / Math.max(0.1, rate.metersPerHour));
      if (!(delta > 0)) continue;

      await db.machine.update({
        where: { id: machine.id },
        data: { currentUsage: { increment: delta } },
      });

      if (typeof db?.machineEvent?.create === 'function') {
        await db.machineEvent.create({
          data: {
            machineId: machine.id,
            type: 'USAGE',
            amount: delta,
            sourceKey,
            note: `محاسبه خودکار ایستگاه ${baseCode} — ${orderLabel}، ${partLabel} (${pieceLabel}): ${mShareMeters} متر ≈ ${eqHours} ساعت${shareSuffix}`,
            userId: params.userId ?? null,
          },
        });
      }
      accruedMachines.push(machine.id);

      if (
        typeof db?.workshopTool?.findMany === 'function' &&
        typeof db?.workshopTool?.update === 'function'
      ) {
        const mountedTools: any[] = await db.workshopTool.findMany({
          where: { deletedAt: null,
            machineId: machine.id,
            status: { in: ['ACTIVE', 'NEEDS_SHARPENING'] },
          },
        });
        for (const tool of mountedTools) {
          if (typeof db?.toolEvent?.findFirst === 'function') {
            const toolExists = await db.toolEvent.findFirst({
              where: { toolId: tool.id, sourceKey },
              select: { id: true },
            });
            if (toolExists) continue;
          }
          const toolDelta = computeUsageDeltaForUnit(mShareMeters, tool.unit, rate.metersPerHour);
          if (!(toolDelta > 0)) continue;
          const nextUsage = Number(tool.currentUsage || 0) + toolDelta;
          const shouldSharpen =
            Number(tool.maxThreshold || 0) > 0 &&
            nextUsage >= Number(tool.maxThreshold) &&
            tool.status !== 'NEEDS_SHARPENING';

          await db.workshopTool.update({
            where: { id: tool.id },
            data: {
              currentUsage: { increment: toolDelta },
              ...(shouldSharpen ? { status: 'NEEDS_SHARPENING' } : {}),
            },
          });

          if (typeof db?.toolEvent?.create === 'function') {
            await db.toolEvent.create({
              data: {
                toolId: tool.id,
                type: 'USAGE',
                amount: toolDelta,
                sourceKey,
                note: `کارکرد خودکار روی ${machine.code} (ایستگاه ${baseCode}) — ${orderLabel}، ${partLabel} (${pieceLabel}): ${mShareMeters} متر ≈ ${eqHours} ساعت${shareSuffix}`,
                userId: params.userId ?? null,
              },
            });
          }
          accruedTools.push(tool.id);
        }
      }
    }

    for (const machineId of accruedMachines) {
      this.notifyMachine(machineId);
    }
    for (const toolId of accruedTools) {
      this.notifyTool(toolId);
    }

    return { accruedMachines, accruedTools, totalMeters: shareMeters > 0 ? totalMeters : 0 };
  }

  /**
   * محاسبه بار کاری زنده (صف ورودی ایستگاه متصل) و تفکیک کارکرد خودکار از دستی برای هر دستگاه.
   */
  private async computeMachineStationWorkloads(
    machines: Array<{
      id: string;
      code: string;
      status: string;
      stationCode?: string | null;
      workstationId?: string | null;
      workstation?: { id: string; code: string } | null;
      currentUsage: number;
      usageUnit?: string | null;
      metersPerHour?: number | null;
    }>,
  ) {
    const emptyMap = new Map<string, any>();
    if (
      machines.length === 0 ||
      typeof this.prisma?.productionOrder?.findMany !== 'function'
    ) {
      return emptyMap;
    }

    const machineIds = machines.map((m) => m.id);
    const [activeOrders, autoUsageGroups, allActiveMachines] = await Promise.all([
      this.prisma.productionOrder.findMany({
        where: {
          status: { in: ['IN_PROGRESS', 'PLANNED'] },
          isPaused: false,
        },
        select: {
          id: true,
          cuttingListItems: {
            select: {
              id: true,
              lengthMm: true,
              widthMm: true,
              quantity: true,
              status: true,
              currentStationCode: true,
              edgeL1: true,
              edgeL2: true,
              edgeW1: true,
              edgeW2: true,
              pieceStatuses: true,
              designSnapshot: true,
            },
          },
        },
      }),
      typeof this.prisma?.machineEvent?.groupBy === 'function'
        ? this.prisma.machineEvent.groupBy({
            by: ['machineId'],
            where: {
              machineId: { in: machineIds },
              type: 'USAGE',
              sourceKey: { not: null },
            },
            _sum: { amount: true },
          })
        : Promise.resolve([]),
      machines.length > 1
        ? Promise.resolve(machines.filter((m) => m.status === 'ACTIVE'))
        : typeof this.prisma?.machine?.findMany === 'function'
          ? this.prisma.machine.findMany({
              where: { deletedAt: null, status: 'ACTIVE' },
              select: {
                id: true,
                code: true,
                status: true,
                stationCode: true,
                workstationId: true,
                workstation: { select: { id: true, code: true } },
              },
            })
          : Promise.resolve(machines.filter((m) => m.status === 'ACTIVE')),
    ]);

    const autoMap = new Map<string, number>(
      (autoUsageGroups as any[]).map((row) => [row.machineId, Number(row._sum?.amount ?? 0)]),
    );
    const round2 = (v: number) => Math.round(v * 100) / 100;
    const round3 = (v: number) => Math.round(v * 1000) / 1000;
    const skipStatuses = new Set(['SCRAPPED', 'COMPLETED', 'CONSUMED_IN_ASSEMBLY', 'DELIVERED']);

    // پیش‌تجمیع صف هر ایستگاه (نرمال‌شده)
    const stationStats = new Map<
      string,
      { orderIds: Set<string>; pieces: number; areaSqM: number; parts: Array<{ part: any; count: number }> }
    >();

    for (const order of activeOrders || []) {
      for (const part of order.cuttingListItems || []) {
        const pushPiece = (rawStation: string | null | undefined, statusStr: string | null | undefined, count: number) => {
          const stKey = String(statusStr || '').trim().toUpperCase();
          if (skipStatuses.has(stKey)) return;
          const norm = normalizeStationCode(String(rawStation || ''));
          if (!norm) return;
          let bucket = stationStats.get(norm);
          if (!bucket) {
            bucket = { orderIds: new Set<string>(), pieces: 0, areaSqM: 0, parts: [] };
            stationStats.set(norm, bucket);
          }
          bucket.orderIds.add(order.id);
          bucket.pieces += count;
          bucket.areaSqM += computePieceAreaSqM(part) * count;
          bucket.parts.push({ part, count });
        };

        if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
          const countsByStation = new Map<string, number>();
          for (const piece of part.pieceStatuses as any[]) {
            const stKey = String(piece?.status || '').trim().toUpperCase();
            if (skipStatuses.has(stKey)) continue;
            const norm = normalizeStationCode(String(piece?.currentStationCode || part.currentStationCode || ''));
            if (!norm) continue;
            countsByStation.set(norm, (countsByStation.get(norm) ?? 0) + 1);
          }
          for (const [norm, count] of countsByStation.entries()) {
            pushPiece(norm, 'PENDING', count);
          }
        } else {
          pushPiece(part.currentStationCode, part.status, Math.max(1, Number(part.quantity) || 1));
        }
      }
    }

    for (const m of machines) {
      const targetCodes = new Set<string>();
      const normStation = normalizeStationCode(m.stationCode || '');
      const normWs = normalizeStationCode(m.workstation?.code || '');
      if (normStation) targetCodes.add(normStation);
      if (normWs) targetCodes.add(normWs);

      const baseCode = resolveBaseStationCode(m.stationCode || m.workstation?.code, m.stationCode);
      const rate = resolveEffectiveMetersPerHour(baseCode, m.metersPerHour, m.stationCode);

      const matchedOrderIds = new Set<string>();
      let queuedPiecesCount = 0;
      let queuedMeters = 0;
      let queuedAreaSqM = 0;

      for (const code of targetCodes) {
        const bucket = stationStats.get(code);
        if (!bucket) continue;
        for (const oid of bucket.orderIds) matchedOrderIds.add(oid);
        queuedPiecesCount += bucket.pieces;
        queuedAreaSqM += bucket.areaSqM;
        for (const entry of bucket.parts) {
          queuedMeters += computePieceStationMeters(baseCode, entry.part) * entry.count;
        }
      }

      const activeMachinesInStation =
        targetCodes.size > 0
          ? (allActiveMachines as any[]).filter((am) =>
              Array.from(targetCodes).some((code) =>
                doesMachineMatchStation(am, code, am.workstationId === m.workstationId ? m.workstationId : null),
              ),
            ).length
          : 0;

      const sharePercent =
        m.status !== 'ACTIVE'
          ? 0
          : activeMachinesInStation > 0
            ? Math.round((100 / activeMachinesInStation) * 10) / 10
            : 100;

      const roundedMeters = round3(queuedMeters);
      const estimatedHours = round2(roundedMeters / Math.max(0.1, rate.metersPerHour));
      const autoAccruedUsage = round3(autoMap.get(m.id) ?? 0);
      const manualUsage = round3(Math.max(0, Number(m.currentUsage || 0) - autoAccruedUsage));

      emptyMap.set(m.id, {
        stationCode: baseCode || null,
        effectiveMetersPerHour: rate.metersPerHour,
        isDefaultRate: rate.isDefault,
        activeMachinesInStation,
        sharePercent,
        queuedOrdersCount: matchedOrderIds.size,
        queuedPiecesCount,
        queuedMeters: roundedMeters,
        queuedAreaSqM: round2(queuedAreaSqM),
        estimatedHours,
        autoAccruedUsage,
        manualUsage,
      });
    }

    return emptyMap;
  }

  async getMachines(stationCode?: string) {
    const [machines, costGroups] = await Promise.all([
      this.prisma.machine.findMany({
        where: { deletedAt: null, ...(stationCode ? { stationCode } : {}) },
        orderBy: { code: 'asc' },
        include: {
          workstation: {
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
              capacityMinutesPerDay: true,
              hourlyRate: true,
              assignedUserName: true,
              isDedicatedMachineStation: true,
              isActive: true,
            },
          },
          servicePlans: {
            where: { active: true },
            select: {
              id: true,
              title: true,
              kind: true,
              intervalType: true,
              intervalAmount: true,
              oilSpec: true,
              partsToReplace: true,
              responsibleId: true,
              responsible: {
                select: { id: true, firstName: true, lastName: true, mobile: true },
              },
              createdAt: true,
              lastDoneAt: true,
              lastDoneUsage: true,
            },
          },
          tools: {
            where: { deletedAt: null },
            select: {
              id: true,
              code: true,
              name: true,
              toolType: true,
              status: true,
              currentUsage: true,
              maxThreshold: true,
              unit: true,
            },
          },
          assets: {
            where: { type: 'MACHINE_IMAGE' },
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { id: true, thumbnailPath: true, path: true },
          },
        },
      }),
      this.prisma.machineServiceRun.groupBy({ by: ['machineId'], _sum: { cost: true } }),
    ]);
    const costMap = new Map(costGroups.map((c) => [c.machineId, c._sum.cost ?? 0]));
    const workloadMap = await this.computeMachineStationWorkloads(machines as any[]);

    return machines.map((m) => {
      const plans = this.withMachineServiceDue(m.servicePlans, m.currentUsage);
      const dueServiceCount = plans.filter((p) => p.due).length;
      const dueSoonCount = plans.filter((p) => !p.due && p.dueStatus === 'DUE_SOON').length;
      return {
        ...m,
        servicePlans: plans,
        dueServiceCount,
        dueSoonCount,
        overdueCount: dueServiceCount,
        lifetimeCost: costMap.get(m.id) ?? 0,
        stationWorkload: workloadMap.get(m.id) ?? null,
      };
    });
  }

  /** پروندهٔ کامل دستگاه: شناسنامه + تیغ‌ها + برنامه‌ها + سابقهٔ سرویس + عکس‌ها + رویدادها */
  async getMachine(id: string) {
    const machine = await this.prisma.machine.findUnique({
      where: { deletedAt: null, id },
      include: {
        workstation: {
          select: {
            id: true,
            code: true,
            name: true,
            status: true,
            capacityMinutesPerDay: true,
            hourlyRate: true,
            assignedUserName: true,
            isDedicatedMachineStation: true,
            isActive: true,
          },
        },
        servicePlans: {
          orderBy: { createdAt: 'asc' },
          include: {
            responsible: {
              select: { id: true, firstName: true, lastName: true, mobile: true },
            },
          },
        },
        serviceRuns: {
          orderBy: { doneAt: 'desc' },
          take: 100,
          include: {
            photoAsset: { select: { id: true, thumbnailPath: true, path: true } },
          },
        },
        tools: {
          where: { deletedAt: null },
          orderBy: { code: 'asc' },
          select: {
            id: true, code: true, name: true, toolType: true, status: true,
            currentUsage: true, maxThreshold: true,
          },
        },
        assets: {
          where: { type: 'MACHINE_IMAGE' },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, path: true, thumbnailPath: true, fileName: true,
            bytes: true, width: true, height: true, createdAt: true,
          },
        },
        events: { orderBy: { createdAt: 'desc' }, take: 200 },
      },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    const plans = this.withMachineServiceDue(machine.servicePlans, machine.currentUsage);
    const lifetimeCost = machine.serviceRuns.reduce((sum, r) => sum + (r.cost ?? 0), 0);
    const dueServiceCount = plans.filter((p) => p.due).length;
    const dueSoonCount = plans.filter((p) => !p.due && p.dueStatus === 'DUE_SOON').length;
    const workloadMap = await this.computeMachineStationWorkloads([machine as any]);

    return {
      ...machine,
      servicePlans: plans,
      dueServiceCount,
      dueSoonCount,
      overdueCount: dueServiceCount,
      lifetimeCost,
      stationWorkload: workloadMap.get(machine.id) ?? null,
    };
  }

  async resolveMachineByScan(scan: string) {
    const raw = (scan || '').trim();
    if (!raw) throw new BadRequestException('متن اسکن خالی است.');

    const urlMatch = raw.match(/\/machines\/([0-9a-fA-F-]{36})\/?$/);
    if (urlMatch) {
      const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id: urlMatch[1] } });
      if (machine) return this.getMachine(machine.id);
    }

    const bySerial = await this.prisma.machine.findFirst({ where: { deletedAt: null, serialNumber: raw } });
    if (bySerial) return this.getMachine(bySerial.id);

    const byCode = await this.prisma.machine.findUnique({ where: { deletedAt: null, code: raw.toUpperCase() } });
    if (byCode) return this.getMachine(byCode.id);

    throw new NotFoundException('هیچ دستگاهی با این بارکد/کد پیدا نشد.');
  }

  async createMachine(dto: CreateMachineDto, userId?: string) {
    const code = dto.code.toUpperCase().trim();
    const existing = await this.prisma.machine.findUnique({ where: { code } });
    if (existing) throw new ConflictException(`کد دستگاه ${code} قبلاً ثبت شده است.`);

    const hasOwnWorkstation = dto.hasOwnWorkstation ?? true;

    let machine = await this.prisma.machine.create({
      data: {
        code,
        name: dto.name,
        stationCode: this.normalizeMachineStationCode(dto.stationCode),
        workstationId: dto.workstationId || null,
        hasOwnWorkstation,
        status: dto.status || 'ACTIVE',
        brand: dto.brand || null,
        serialNumber: dto.serialNumber || null,
        location: dto.location || null,
        supplier: dto.supplier || null,
        purchasePrice: dto.purchasePrice ?? null,
        purchaseDate: dto.purchaseDate ? new Date(dto.purchaseDate) : null,
        currentUsage: dto.currentUsage ?? 0,
        usageUnit: dto.usageUnit || 'HOURS',
        metersPerHour: dto.metersPerHour ?? null,
        notes: dto.notes || null,
      },
    });

    if (hasOwnWorkstation && !dto.workstationId && this.prisma.workstation) {
      const ws = await this.ensureDedicatedWorkstation(this.prisma, machine);
      machine = { ...machine, workstationId: ws.id, hasOwnWorkstation: true };
    }

    if (dto.toolIds?.length) {
      // تیغ‌های انتخابی روی دستگاه نصب می‌شوند (اختیاری در فرم تعریف)
      await this.prisma.workshopTool.updateMany({
        where: { id: { in: dto.toolIds } },
        data: { machineId: machine.id },
      });
    }

    await this.prisma.machineEvent.create({
      data: {
        machineId: machine.id,
        type: 'CREATED',
        note: 'دستگاه در سیستم ثبت و پروندهٔ آن افتتاح شد.',
        userId: userId ?? null,
      },
    });

    this.notifyMachine(machine.id);
    return machine;
  }

  async updateMachine(id: string, dto: UpdateMachineDto, userId?: string) {
    const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id } });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    if (dto.code && dto.code.toUpperCase().trim() !== machine.code) {
      const dupe = await this.prisma.machine.findUnique({
        where: { code: dto.code.toUpperCase().trim() },
      });
      if (dupe) throw new ConflictException(`کد دستگاه ${dto.code} قبلاً ثبت شده است.`);
    }

    const data: Prisma.MachineUpdateInput = {};
    if (dto.code !== undefined) data.code = dto.code.toUpperCase().trim();
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.stationCode !== undefined) data.stationCode = this.normalizeMachineStationCode(dto.stationCode);
    if (dto.hasOwnWorkstation !== undefined) data.hasOwnWorkstation = dto.hasOwnWorkstation;
    if (dto.workstationId !== undefined) {
      data.workstation = dto.workstationId
        ? { connect: { id: dto.workstationId } }
        : { disconnect: true };
    }
    if (dto.brand !== undefined) data.brand = dto.brand || null;
    if (dto.serialNumber !== undefined) data.serialNumber = dto.serialNumber || null;
    if (dto.location !== undefined) data.location = dto.location || null;
    if (dto.supplier !== undefined) data.supplier = dto.supplier || null;
    if (dto.purchasePrice !== undefined) data.purchasePrice = dto.purchasePrice;
    if (dto.purchaseDate !== undefined)
      data.purchaseDate = dto.purchaseDate ? new Date(dto.purchaseDate) : null;
    if (dto.usageUnit !== undefined) data.usageUnit = dto.usageUnit;
    if (dto.metersPerHour !== undefined) data.metersPerHour = dto.metersPerHour;
    if (dto.notes !== undefined) data.notes = dto.notes || null;

    // کارکرد: فقط جلو می‌رود — به‌صورت افزودنی
    if (dto.addUsage !== undefined && dto.addUsage > 0) {
      data.currentUsage = machine.currentUsage + dto.addUsage;
    }

    let statusChanged = false;
    if (dto.status !== undefined && dto.status !== machine.status) {
      data.status = dto.status;
      statusChanged = true;
    }

    const updated = await this.prisma.machine.update({ where: { id }, data });

    if (updated.workstationId && this.prisma.workstation) {
      const ws = await this.prisma.workstation.findUnique({ where: { id: updated.workstationId } });
      if (ws?.isDedicatedMachineStation) {
        await this.prisma.workstation.update({
          where: { id: ws.id },
          data: {
            name: `${updated.name} (${updated.code})`,
            location: updated.location ?? null,
            isActive: updated.hasOwnWorkstation && updated.status !== 'RETIRED',
            status: updated.status === 'DOWN' || updated.status === 'MAINTENANCE' ? 'MAINTENANCE' : 'IDLE',
          },
        });
      }
    } else if (dto.hasOwnWorkstation === true && !updated.workstationId && this.prisma.workstation) {
      await this.ensureDedicatedWorkstation(this.prisma, updated);
    }

    const events: Prisma.MachineEventCreateManyInput[] = [];
    if (dto.addUsage !== undefined && dto.addUsage > 0) {
      events.push({
        machineId: id,
        type: 'USAGE',
        amount: dto.addUsage,
        note: `کنتور کارکرد دستگاه: ${Math.round(machine.currentUsage)} ← ${Math.round(
          machine.currentUsage + dto.addUsage,
        )} (${machine.usageUnit === 'HOURS' ? 'ساعت' : 'متر'})`,
        userId: userId ?? null,
      });
    }
    if (statusChanged) {
      events.push({
        machineId: id,
        type: dto.status === 'DOWN' || dto.status === 'MAINTENANCE' ? 'BREAKDOWN' : 'STATUS_CHANGE',
        note: `وضعیت دستگاه از ${machine.status} به ${dto.status} تغییر کرد.`,
        userId: userId ?? null,
      });
    }
    if (events.length) {
      await this.prisma.machineEvent.createMany({ data: events });
    }

    this.notifyMachine(id);
    return updated;
  }

  /** فعال یا غیرفعال‌کردن ایستگاه کاری مستقلِ اختصاصی برای یک دستگاه */
  async toggleMachineWorkstation(machineId: string, enabled: boolean) {
    const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id: machineId } });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    if (enabled) {
      await this.ensureDedicatedWorkstation(this.prisma, machine);
    } else {
      await this.prisma.machine.update({
        where: { id: machineId },
        data: { hasOwnWorkstation: false },
      });
      if (machine.workstationId) {
        const ws = await this.prisma.workstation.findUnique({ where: { id: machine.workstationId } });
        if (ws?.isDedicatedMachineStation) {
          await this.prisma.workstation.update({
            where: { id: ws.id },
            data: { isActive: false },
          });
        }
      }
    }

    this.notifyMachine(machineId);
    return this.getMachine(machineId);
  }

  /** ایجاد و همگام‌سازی ایستگاه کاری مستقل برای تمام دستگاه‌های تولیدی موجود فاقد ایستگاه */
  async backfillDedicatedMachineWorkstations() {
    const machines = await this.prisma.machine.findMany({
      where: { deletedAt: null, hasOwnWorkstation: true, workstationId: null, status: { not: 'RETIRED' } },
      orderBy: { code: 'asc' },
    });

    const provisioned: Array<{ machineId: string; machineCode: string; workstationId: string; workstationCode: string }> = [];
    for (const m of machines) {
      const ws = await this.ensureDedicatedWorkstation(this.prisma, m);
      provisioned.push({
        machineId: m.id,
        machineCode: m.code,
        workstationId: ws.id,
        workstationCode: ws.code,
      });
    }

    return {
      syncedCount: provisioned.length,
      provisioned,
    };
  }

  async deleteMachine(id: string) {
    const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id } });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    const txOps: any[] = [
      // تیغ‌ها عزل می‌شوند ولی حذف نمی‌شوند — فقط رابطه پاک می‌شود
      this.prisma.workshopTool.updateMany({ where: { machineId: id }, data: { machineId: null, machineName: null } }),
      this.prisma.machine.update({ where: { id }, data: { deletedAt: new Date() } }),
    ];
    if (machine.workstationId && this.prisma.workstation) {
      txOps.unshift(
        this.prisma.workstation.updateMany({
          where: { id: machine.workstationId, isDedicatedMachineStation: true },
          data: { isActive: false },
        }),
      );
    }
    await this.prisma.$transaction(txOps);
    this.notifyMachine(id);
    return { deleted: true, id };
  }

  /** ثبت کارکرد دستگاه (ساعت/متر) — کنتور فقط جلو می‌رود */
  async recordMachineUsage(id: string, dto: RecordMachineUsageDto, userId?: string) {
    const updated = await this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "Machine" WHERE id = ${id} FOR UPDATE`;
      const machine = await tx.machine.findUnique({ where: { deletedAt: null, id } });
      if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');
      if (machine.status === 'RETIRED')
        throw new BadRequestException('دستگاه بازنشسته است.');

      const updated = await tx.machine.update({
        where: { id },
        data: { currentUsage: { increment: dto.addedHoursOrMeters } },
      });

      await tx.machineEvent.create({
        data: {
          machineId: id,
          type: 'USAGE',
          amount: dto.addedHoursOrMeters,
          note: dto.note || `کنتور کارکرد: ${Math.round(machine.currentUsage)} ← ${Math.round(
            machine.currentUsage + dto.addedHoursOrMeters,
          )} (${machine.usageUnit === 'HOURS' ? 'ساعت' : 'متر'})`,
          userId: userId ?? null,
        },
      });
      return updated;
    });
    this.notifyMachine(id);
    return updated;
  }

  /** افزودن برنامهٔ سرویس دوره‌ای به دستگاه */
  async createMachineServicePlan(machineId: string, dto: CreateMachineServicePlanDto, userId?: string) {
    const machine = await this.prisma.machine.findUnique({
      where: { deletedAt: null, id: machineId },
      select: { id: true },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    const plan = await this.prisma.machineServicePlan.create({
      data: {
        machineId,
        title: dto.title,
        kind: dto.kind,
        intervalType: dto.intervalType,
        intervalAmount: dto.intervalAmount,
        checklist: dto.checklist?.length
          ? (dto.checklist.map((text) => ({ text })) as Prisma.InputJsonValue[])
          : undefined,
        oilSpec: dto.oilSpec?.trim() || null,
        partsToReplace: dto.partsToReplace?.length
          ? (dto.partsToReplace.map((p) => ({
              name: p.name.trim(),
              ...(p.partCode?.trim() ? { partCode: p.partCode.trim() } : {}),
              quantity: p.quantity,
            })) as unknown as Prisma.InputJsonValue[])
          : undefined,
        responsibleId: dto.responsibleId || null,
        note: dto.note || null,
      },
    });

    await this.prisma.machineEvent.create({
      data: {
        machineId,
        type: 'NOTE',
        note: `برنامهٔ سرویس «${dto.title}» (${
          dto.intervalType === 'USAGE'
            ? `هر ${dto.intervalAmount} ساعت/متر کارکرد`
            : `هر ${dto.intervalAmount} روز`
        }) تعریف شد.`,
        userId: userId ?? null,
      },
    });

    this.notifyMachine(machineId);
    return plan;
  }

  /** فقط شناسه و دستگاهِ برنامهٔ سرویس — برای کامل‌کردن سرویس از کنترلر */
  async getMachineServicePlan(planId: string) {
    const plan = await this.prisma.machineServicePlan.findUnique({
      where: { machine: { deletedAt: null }, id: planId },
      select: { id: true, machineId: true },
    });
    if (!plan) throw new NotFoundException('برنامهٔ سرویس پیدا نشد.');
    return plan;
  }

  async updateMachineServicePlan(planId: string, dto: UpdateMachineServicePlanDto) {
    const plan = await this.prisma.machineServicePlan.findUnique({ where: { machine: { deletedAt: null }, id: planId } });
    if (!plan) throw new NotFoundException('برنامهٔ سرویس پیدا نشد.');

    const data: Prisma.MachineServicePlanUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.kind !== undefined) data.kind = dto.kind;
    if (dto.intervalType !== undefined) data.intervalType = dto.intervalType;
    if (dto.intervalAmount !== undefined) data.intervalAmount = dto.intervalAmount;
    if (dto.checklist !== undefined)
      data.checklist = dto.checklist.map((text) => ({ text })) as Prisma.InputJsonValue[];
    if (dto.oilSpec !== undefined) data.oilSpec = dto.oilSpec?.trim() || null;
    if (dto.partsToReplace !== undefined)
      data.partsToReplace = dto.partsToReplace?.length
        ? (dto.partsToReplace.map((p) => ({
            name: p.name.trim(),
            ...(p.partCode?.trim() ? { partCode: p.partCode.trim() } : {}),
            quantity: p.quantity,
          })) as unknown as Prisma.InputJsonValue[])
        : Prisma.JsonNull;
    if (dto.responsibleId !== undefined)
      data.responsible = dto.responsibleId
        ? { connect: { id: dto.responsibleId } }
        : { disconnect: true };
    if (dto.note !== undefined) data.note = dto.note || null;
    if (dto.active !== undefined) data.active = dto.active;

    const updated = await this.prisma.machineServicePlan.update({
      where: { id: planId },
      data,
    });

    this.notifyMachine(plan.machineId);
    return updated;
  }

  async deleteMachineServicePlan(planId: string) {
    const plan = await this.prisma.machineServicePlan.findUnique({ where: { machine: { deletedAt: null }, id: planId } });
    if (!plan) throw new NotFoundException('برنامهٔ سرویس پیدا نشد.');

    await this.prisma.machineServicePlan.delete({ where: { id: planId } });
    this.notifyMachine(plan.machineId);
    return { deleted: true, id: planId };
  }

  /**
   * قطعات/مواد مصرفی سرویس — از انبار کم می‌شود (بزرگ‌ترین موجودی محصول)
   * و در سابقهٔ سرویس ثبت می‌گردد. عملیات انبار از همان تراکنشِ سرویس عبور
   * می‌کند تا اگر سرویس شکست خورد، کسر موجودی هم برگردد.
   */
  private async consumeServiceParts(
    tx: Prisma.TransactionClient,
    parts: ServicePartDto[] | undefined,
  ) {
    if (!parts?.length) return { executed: [] as Array<Record<string, unknown>>, partsCost: 0 };

    const executed: Array<Record<string, unknown>> = [];
    let partsCost = 0;

    for (const part of parts) {
      const product = await tx.product.findUnique({
        where: { id: part.productId },
        select: { id: true, name: true },
      });
      if (!product) throw new NotFoundException('قطعه در کاتالوگ پیدا نشد.');

      // قفسه‌ای که بیشترین موجودیِ این قطعه را دارد — کسر از همان‌جا
      const inv = await tx.inventory.findFirst({
        where: { productId: part.productId, quantity: { gt: 0 } },
        orderBy: { quantity: 'desc' },
        include: { location: { select: { name: true } } },
      });
      if (!inv || inv.quantity < part.quantity) {
        throw new BadRequestException(
          `موجودی «${product.name}» در انبار کافی نیست${inv ? ` (موجود: ${inv.quantity})` : ''}.`,
        );
      }

      await this.inventoryOperation.execute(
        {
          type: 'OUT',
          source: 'MANUAL',
          productId: part.productId,
          locationId: inv.locationId,
          quantity: part.quantity,
          note: 'مصرف در سرویس دستگاه',
        },
        tx,
      );

      const cost = part.cost ?? 0;
      partsCost += cost;
      executed.push({
        productId: part.productId,
        productName: product.name,
        quantity: part.quantity,
        cost,
        fromLocation: inv.location?.name ?? null,
      });
    }

    return { executed, partsCost };
  }

  /**
   * ثبت انجام شدن سرویس دستگاه — چک‌لیست تیک می‌خورد، هزینه/تکنسین/عکس ثبت و
   * دورهٔ بعدی از همین لحظه شروع می‌شود. اگر سرویس حاصل خرابی باشد BREAKDOWN ثبت می‌شود.
   */
  async completeMachineService(planId: string | null, machineId: string, dto: CompleteMachineServiceDto, userId?: string) {
    const machine = await this.prisma.machine.findUnique({ where: { deletedAt: null, id: machineId } });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    let plan: { id: string; title: string; kind: string; checklist: Prisma.JsonValue | null } | null = null;
    if (planId) {
      const p = await this.prisma.machineServicePlan.findUnique({ where: { machine: { deletedAt: null }, id: planId } });
      if (!p) throw new NotFoundException('برنامهٔ سرویس پیدا نشد.');
      if (p.machineId !== machineId) throw new BadRequestException('این برنامه متعلق به این دستگاه نیست.');
      plan = { id: p.id, title: p.title, kind: p.kind, checklist: p.checklist };
    }

    const kind = dto.isBreakdown ? 'OTHER' : (plan?.kind ?? 'OTHER');
    const title = plan?.title ?? (dto.isBreakdown ? 'رفع خرابی / تعمیر اضطراری' : 'سرویس موردی');
    const baseChecklist = (Array.isArray(plan?.checklist) ? plan.checklist : []) as Array<{ text: string }>;
    const checkedSet = new Set(dto.checkedSteps ?? baseChecklist.map((_, i) => i));
    const executedChecklist = baseChecklist.map((item, i) => ({
      text: item.text ?? String(item),
      done: checkedSet.has(i),
    }));

    const run = await this.prisma.$transaction(async (tx) => {
      // قطعات مصرفی — از انبار کم می‌شوند (داخل همان تراکنش)
      const { executed: executedParts, partsCost } = await this.consumeServiceParts(tx, dto.parts);
      const totalCost = (dto.cost ?? 0) + partsCost;

      const created = await tx.machineServiceRun.create({
        data: {
          machineId,
          planId: plan?.id ?? null,
          kind: dto.isBreakdown ? 'OTHER' : kind,
          title,
          note: dto.note || null,
          cost: totalCost > 0 ? totalCost : null,
          parts: executedParts.length
            ? (executedParts as unknown as Prisma.InputJsonValue[])
            : undefined,
          checklist: executedChecklist.length
            ? (executedChecklist as unknown as Prisma.InputJsonValue[])
            : undefined,
          photoAssetId: dto.photoAssetId ?? null,
          technician: dto.technician || null,
          userId: userId ?? null,
        },
        include: { photoAsset: { select: { id: true, thumbnailPath: true, path: true } } },
      });

      if (plan) {
        await tx.machineServicePlan.update({
          where: { id: plan.id },
          data: { lastDoneAt: new Date(), lastDoneUsage: machine.currentUsage },
        });
      }

      const partsSummary = executedParts.length
        ? ` — قطعات: ${executedParts
            .map((p) => `${p.productName} ×${p.quantity}`)
            .join('، ')}`
        : '';
      await tx.machineEvent.create({
        data: {
          machineId,
          type: dto.isBreakdown ? 'BREAKDOWN' : 'SERVICE_DONE',
          cost: totalCost > 0 ? totalCost : null,
          note: `سرویس «${title}» ${
            dto.technician ? `توسط ${dto.technician} ` : ''
          }انجام شد${totalCost > 0 ? ` — هزینه: ${Math.round(totalCost).toLocaleString('fa-IR')} ریال` : ''}${partsSummary}.`,
          userId: userId ?? null,
        },
      });

      return created;
    });

    this.notifyMachine(machineId);
    return run;
  }

  /** ثبت رویداد دستی روی پروندهٔ دستگاه: خرابی، یادداشت و… */
  async addMachineEvent(machineId: string, dto: CreateMachineEventDto, userId?: string) {
    const machine = await this.prisma.machine.findUnique({
      where: { deletedAt: null, id: machineId },
      select: { id: true },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    const event = await this.prisma.machineEvent.create({
      data: {
        machineId,
        type: dto.type,
        amount: dto.amount,
        cost: dto.cost,
        note: dto.note || null,
        userId: userId ?? null,
      },
    });

    this.notifyMachine(machineId);
    return event;
  }

  /**
   * گزارش ماهانهٔ نگهداری — هزینه و تعداد سرویس هر دستگاه/هر ایستگاه در بازه.
   * پیش‌فرض: ۳۰ روز گذشته. برای ماشین‌آلات + کارکرد/تعمیر ابزار.
   */
  async getMaintenanceReport(fromIso?: string, toIso?: string) {
    const to = toIso ? new Date(toIso) : new Date();
    const from = fromIso ? new Date(fromIso) : new Date(to.getTime() - 30 * 86_400_000);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      throw new BadRequestException('بازهٔ تاریخ نامعتبر است (ISO-8601).');
    }

    const runs = await this.prisma.machineServiceRun.findMany({
      where: { doneAt: { gte: from, lte: to } },
      orderBy: { doneAt: 'desc' },
      include: {
        machine: { select: { id: true, code: true, name: true, stationCode: true } },
      },
    });

    // گروه‌بندی به‌تفکیک دستگاه
    const byMachineMap = new Map<
      string,
      { machineId: string; code: string; name: string; stationCode: string | null; runs: number; cost: number }
    >();
    const byStationMap = new Map<string, { stationCode: string; runs: number; cost: number }>();
    let totalCost = 0;

    for (const r of runs) {
      const cost = r.cost ?? 0;
      totalCost += cost;

      const mKey = r.machine.id;
      const mRow = byMachineMap.get(mKey) ?? {
        machineId: r.machine.id,
        code: r.machine.code,
        name: r.machine.name,
        stationCode: r.machine.stationCode,
        runs: 0,
        cost: 0,
      };
      mRow.runs += 1;
      mRow.cost += cost;
      byMachineMap.set(mKey, mRow);

      const sKey = r.machine.stationCode ?? 'NONE';
      const sRow = byStationMap.get(sKey) ?? { stationCode: sKey, runs: 0, cost: 0 };
      sRow.runs += 1;
      sRow.cost += cost;
      byStationMap.set(sKey, sRow);
    }

    // هزینهٔ نگهداری/تعمیر ابزار (تیغ‌ها) در همان بازه
    const toolEvents = await this.prisma.toolEvent.findMany({
      where: { cost: { not: null }, createdAt: { gte: from, lte: to } },
      include: { tool: { select: { id: true, code: true, name: true } } },
    });
    const toolCostMap = new Map<string, { toolId: string; code: string; name: string; events: number; cost: number }>();
    let toolTotalCost = 0;
    for (const ev of toolEvents) {
      const cost = ev.cost ?? 0;
      toolTotalCost += cost;
      const row = toolCostMap.get(ev.tool.id) ?? {
        toolId: ev.tool.id,
        code: ev.tool.code,
        name: ev.tool.name,
        events: 0,
        cost: 0,
      };
      row.events += 1;
      row.cost += cost;
      toolCostMap.set(ev.tool.id, row);
    }

    return {
      from: from.toISOString(),
      to: to.toISOString(),
      totalCost,
      serviceCount: runs.length,
      byMachine: [...byMachineMap.values()].sort((a, b) => b.cost - a.cost),
      byStation: [...byStationMap.values()].sort((a, b) => b.cost - a.cost),
      toolCosts: {
        totalCost: toolTotalCost,
        byTool: [...toolCostMap.values()].sort((a, b) => b.cost - a.cost),
      },
    };
  }

  // ───────────────────────── دستور کار تعمیرات (Work Order) ─────────────────────────

  /** دستور کارهای باز (برای لیست و داشبورد) */
  async listWorkOrders(statuses?: string[], machineId?: string) {
    const where = statuses?.length
      ? { status: { in: statuses } }
      : { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } };

    return this.prisma.machineWorkOrder.findMany({
      where: { ...where, ...(machineId ? { machineId } : {}), machine: { deletedAt: null } },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        machine: { select: { id: true, code: true, name: true, stationCode: true } },
        assignee: {
          select: { id: true, personnelCode: true, firstName: true, lastName: true },
        },
      },
    });
  }

  async createWorkOrder(machineId: string, dto: CreateWorkOrderDto, userId?: string) {
    const machine = await this.prisma.machine.findUnique({
      where: { deletedAt: null, id: machineId },
      select: { id: true, code: true, name: true },
    });
    if (!machine) throw new NotFoundException('دستگاه پیدا نشد.');

    if (dto.assigneeId) {
      const emp = await this.prisma.employee.findUnique({
        where: { id: dto.assigneeId },
        select: { id: true },
      });
      if (!emp) throw new BadRequestException('پرسنل موظف پیدا نشد.');
    }

    const wo = await this.prisma.machineWorkOrder.create({
      data: {
        machineId,
        title: dto.title,
        priority: dto.priority || 'MEDIUM',
        sourceType: dto.sourceType || 'MANUAL',
        description: dto.description || null,
        assigneeId: dto.assigneeId || null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        downtimeMinutes: dto.downtimeMinutes,
        status: 'OPEN',
      },
      include: {
        machine: { select: { id: true, code: true, name: true, stationCode: true } },
        assignee: {
          select: { id: true, personnelCode: true, firstName: true, lastName: true },
        },
      },
    });

    await this.prisma.machineEvent.create({
      data: {
        machineId,
        type: 'WORK_ORDER',
        note: `دستور کار «${dto.title}» با اولویت ${wo.priority} باز شد.`,
        userId: userId ?? null,
      },
    });

    this.notifyMachine(machineId);
    return wo;
  }

  /**
   * تغییر وضعیت دستور کار — START/RESUME/BLOCK/UNBLOCK/CLOSE/CANCEL.
   * DONE: بسته شدن با هزینه و زمان توقف؛ رویداد + هزینهٔ چرخهٔ عمر دستگاه.
   */
  async updateWorkOrder(id: string, dto: UpdateWorkOrderDto, userId?: string) {
    const wo = await this.prisma.machineWorkOrder.findUnique({
      where: { machine: { deletedAt: null }, id },
      include: { machine: { select: { id: true, code: true, name: true } } },
    });
    if (!wo) throw new NotFoundException('دستور کار پیدا نشد.');

    if (dto.assigneeId) {
      const emp = await this.prisma.employee.findUnique({
        where: { id: dto.assigneeId },
        select: { id: true },
      });
      if (!emp) throw new BadRequestException('پرسنل موظف پیدا نشد.');
    }

    const data: Prisma.MachineWorkOrderUpdateInput = {};
    if (dto.title !== undefined) data.title = dto.title;
    if (dto.priority !== undefined) data.priority = dto.priority;
    if (dto.description !== undefined) data.description = dto.description || null;
    if (dto.dueDate !== undefined) data.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    if (dto.assigneeId !== undefined)
      data.assignee = dto.assigneeId ? { connect: { id: dto.assigneeId } } : { disconnect: true };

    let closing = false;
    if (dto.status !== undefined && dto.status !== wo.status) {
      data.status = dto.status;
      if (dto.status === 'DONE' || dto.status === 'CANCELED') {
        closing = true;
        data.closedAt = new Date();
        data.closedById = userId ?? null;
        if (dto.downtimeMinutes !== undefined) data.downtimeMinutes = dto.downtimeMinutes;
        if (dto.cost !== undefined) data.cost = dto.cost;
        if (dto.closingNote !== undefined) data.closingNote = dto.closingNote || null;
      } else {
        data.closedAt = null;
        data.closedById = null;
      }
    }

    const updated = await this.prisma.machineWorkOrder.update({
      where: { id },
      data,
      include: {
        machine: { select: { id: true, code: true, name: true, stationCode: true } },
        assignee: {
          select: { id: true, personnelCode: true, firstName: true, lastName: true },
        },
      },
    });

    await this.prisma.machineEvent.create({
      data: {
        machineId: wo.machine.id,
        type: 'WORK_ORDER',
        cost: closing ? (dto.cost ?? wo.cost ?? null) : null,
        note: closing
          ? dto.status === 'DONE'
            ? `دستور کار «${wo.title}» بسته شد${
                dto.downtimeMinutes ? ` — توقف: ${dto.downtimeMinutes} دقیقه` : ''
              }${dto.cost ? ` — هزینه: ${Math.round(dto.cost).toLocaleString('fa-IR')} ریال` : ''}${
                dto.closingNote ? ` — ${dto.closingNote}` : ''
              }.`
            : `دستور کار «${wo.title}» لغو شد.`
          : `وضعیت دستور کار «${wo.title}»: ${wo.status} ← ${data.status ?? wo.status}${
              dto.assigneeId ? ' (موظف‌شدن تکنسین)' : ''
            }.`,
        userId: userId ?? null,
      },
    });

    this.notifyMachine(wo.machine.id);
    return updated;
  }

  /** شمارش دستور کارهای باز هر دستگاه — برای نشان‌ها */
  private async openWorkOrderCounts() {
    const groups = await this.prisma.machineWorkOrder.groupBy({
      by: ['machineId'],
      where: { status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] } },
      _count: { id: true },
    });
    return new Map(groups.map((g) => [g.machineId, g._count.id]));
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
        veneerConsumptions: true,
      },
    });

    if (!order) throw new NotFoundException('سفارش تولید پیدا نشد.');

    // محاسبه مترمربع کل قطعات و متراژ نوار PVC (با حذف ردیف‌های SUB_ASSEMBLY و اقلام معاف از هزینه متریال)
    const billableItems = (order.cuttingListItems || []).filter(
      (item) => !this.isSubAssemblyOrCostExemptRow(item),
    );
    let totalAreaSqM = 0;
    let totalEdgeMeters = 0;

    billableItems.forEach((item) => {
      const area = (item.lengthMm * item.widthMm * item.quantity) / 1000000;
      totalAreaSqM += area;

      const edgePerimeter = this.resolveCuttingItemEdgePerimeterMm(item);

      totalEdgeMeters += (edgePerimeter * item.quantity) / 1000;
    });

    // محاسبه ارزش پرتی‌های مفید صرفه‌جویی‌شده
    const offcutSavings = order.consumedOffcuts.reduce((sum, o) => sum + (o.estimatedValue || 0), 0);

    // خواندن نرخ‌های واقعی مصوب کارگاه و بهای خرید کالا از دیتابیس (بدون هیچ نرخ ثابت جعلی)
    const rawRates: Array<{ name: string; unit: string; amount: number }> =
      (this.prisma as any).workshopServiceRate?.findMany
        ? await (this.prisma as any).workshopServiceRate.findMany()
        : [];
    const rateLookup = new Map<string, number>();
    for (const r of rawRates) {
      if (r && typeof r.name === 'string' && Number.isFinite(Number(r.amount)) && Number(r.amount) > 0) {
        rateLookup.set(r.name.trim().toUpperCase(), Number(r.amount));
      }
    }
    const resolveRate = (...aliases: string[]): number | null => {
      for (const alias of aliases) {
        const val = rateLookup.get(alias.trim().toUpperCase());
        if (val !== undefined && val > 0) return val;
      }
      return null;
    };

    const missingCostItems: string[] = [];

    // نرخ ورق خام: ابتدا آخرین قیمت خرید کالای متریال هر قطعه، و در نبود آن نرخ مصوب کارگاه
    const materialProductIds = Array.from(
      new Set(
        billableItems
          .map((item: any) => item.materialProductId)
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0),
      ),
    );
    const productPriceById = new Map<string, number>();
    if (materialProductIds.length > 0 && (this.prisma as any).productPrice?.findMany) {
      const prices: Array<{ productId: string; purchasePrice: number | null }> =
        await (this.prisma as any).productPrice
          .findMany({
            where: { productId: { in: materialProductIds }, purchasePrice: { gt: 0 } },
            orderBy: { createdAt: 'desc' },
          })
          .catch(() => []);
      for (const p of prices) {
        if (!productPriceById.has(p.productId) && (p.purchasePrice ?? 0) > 0) {
          productPriceById.set(p.productId, Number(p.purchasePrice));
        }
      }
    }

    const fallbackRawSheetRatePerSqM = resolveRate(
      'RAW_SHEET_SQM',
      'ورق خام',
      'شیت خام',
      'RAW_SHEET',
    );
    let estimatedRawSheetsCost = 0;
    let hasMissingRawSheetRate = false;
    for (const item of billableItems as any[]) {
      const area = (item.lengthMm * item.widthMm * item.quantity) / 1000000;
      if (area <= 0) continue;
      const prodPurchase = item.materialProductId
        ? productPriceById.get(item.materialProductId)
        : undefined;
      if (prodPurchase && prodPurchase > 0) {
        estimatedRawSheetsCost += (area / 3.416) * prodPurchase;
      } else if (fallbackRawSheetRatePerSqM !== null) {
        estimatedRawSheetsCost += area * fallbackRawSheetRatePerSqM;
      } else {
        hasMissingRawSheetRate = true;
      }
    }
    estimatedRawSheetsCost = Math.round(estimatedRawSheetsCost);
    if (totalAreaSqM > 0 && hasMissingRawSheetRate) {
      missingCostItems.push('نرخ ورق خام (مترمربع) یا قیمت خرید کالا');
    }

    const pvcRatePerMeter = resolveRate('PVC_EDGE_METER', 'نوار لبه', 'نوار PVC');
    let estimatedPvcCost = 0;
    if (totalEdgeMeters > 0) {
      if (pvcRatePerMeter !== null) {
        estimatedPvcCost = Math.round(totalEdgeMeters * pvcRatePerMeter);
      } else {
        missingCostItems.push('نرخ نوار لبه PVC (متر)');
      }
    }

    const glueWeightGrams = Math.round(totalEdgeMeters * 25); // ۲۵ گرم چسب گرانول در هر متر
    const glueRatePerKg = resolveRate('GLUE_KG', 'چسب گرانول');
    let estimatedGlueCost = 0;
    if (glueWeightGrams > 0) {
      if (glueRatePerKg !== null) {
        estimatedGlueCost = Math.round((glueWeightGrams / 1000) * glueRatePerKg);
      } else {
        missingCostItems.push('نرخ چسب گرانول (کیلوگرم)');
      }
    }

    // هزینه رنگ مصرف‌شده (ابتدا بهای واقعی بچ رنگ، در نبود آن نرخ مصوب رنگ)
    const paintRatePerKg = resolveRate('PAINT_KG', 'رنگ');
    let missingPaintRate = false;
    const estimatedPaintCost = Math.round(
      order.paintBatches.reduce((sum, b: any) => {
        if ((b.materialCostRials || 0) > 0) return sum + b.materialCostRials;
        if ((b.actualWeightGrams || 0) > 0) {
          if (paintRatePerKg !== null) {
            return sum + ((b.actualWeightGrams || 0) / 1000) * paintRatePerKg;
          }
          missingPaintRate = true;
        }
        return sum;
      }, 0),
    );
    if (missingPaintRate) {
      missingCostItems.push('بهای رنگ مصرفی (کیلوگرم)');
    }

    // هزینه روکش و ممبران مصرف‌شده از انبار روکش
    const veneerConsumptions: any[] = (order as any).veneerConsumptions || [];
    const veneerMeters = Number(
      (veneerConsumptions.reduce((sum: number, c: any) => sum + (c.usedLengthMm || 0), 0) / 1000).toFixed(2),
    );
    const veneerRatePerMeter = resolveRate('VENEER_METER', 'روکش');
    let missingVeneerRate = false;
    const estimatedVeneerCost = Math.round(
      veneerConsumptions.reduce((sum: number, c: any) => {
        if ((c.costAmount || 0) > 0) return sum + c.costAmount;
        if ((c.usedLengthMm || 0) > 0) {
          if (veneerRatePerMeter !== null) {
            return sum + (c.usedLengthMm / 1000) * veneerRatePerMeter;
          }
          missingVeneerRate = true;
        }
        return sum;
      }, 0),
    );
    if (missingVeneerRate) {
      missingCostItems.push('بهای روکش مصرفی');
    }

    // مصرفی‌های سطح (لاینر نوری، نوار استیل) و یراق‌آلات / متعلقات مستقل
    const lightLinerRate = resolveRate('CONSUMABLE_LIGHT_LINER', 'لاینر نوری');
    const consumableMeterRate = resolveRate('CONSUMABLE_METER', 'مصرفی متری', 'نوار استیل');
    const capitalRate = resolveRate('ACCESSORY_CAPITAL', 'سرستون');
    const stemwareRate = resolveRate('ACCESSORY_STEMWARE_RACK', 'جاگیلاسی');
    const accessoryUnitRate = resolveRate('ACCESSORY_UNIT', 'متعلقات', 'یراق');

    let consumablesLinearMeters = 0;
    let estimatedConsumablesCost = 0;
    let missingConsumableRate = false;
    let accessoriesCount = 0;
    let estimatedAccessoriesCost = 0;
    let missingAccessoryRate = false;

    for (const item of order.cuttingListItems || []) {
      const snap =
        item.designSnapshot && typeof item.designSnapshot === 'object' && !Array.isArray(item.designSnapshot)
          ? (item.designSnapshot as Record<string, any>)
          : null;
      if (!snap) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      if (snap.bomKind === 'CONSUMABLE' && snap.consumableMeta && typeof snap.consumableMeta === 'object') {
        const meta = snap.consumableMeta as Record<string, any>;
        const meters = Math.max(0, Number(meta.linearMeters ?? 0)) * qty;
        consumablesLinearMeters += meters;
        const ratePerMeter =
          meta.kind === 'LIGHT_LINER'
            ? lightLinerRate ?? consumableMeterRate
            : consumableMeterRate;
        if (meters > 0) {
          if (ratePerMeter !== null) {
            estimatedConsumablesCost += Math.round(meters * ratePerMeter);
          } else {
            missingConsumableRate = true;
          }
        }
      } else if (snap.bomKind === 'HARDWARE_ACCESSORY' && snap.accessoryMeta && typeof snap.accessoryMeta === 'object') {
        const meta = snap.accessoryMeta as Record<string, any>;
        accessoriesCount += qty;
        const unitRate =
          meta.kind === 'CAPITAL'
            ? capitalRate ?? accessoryUnitRate
            : meta.kind === 'STEMWARE_RACK'
              ? stemwareRate ?? accessoryUnitRate
              : accessoryUnitRate;
        if (unitRate !== null) {
          estimatedAccessoriesCost += Math.round(qty * unitRate);
        } else {
          missingAccessoryRate = true;
        }
      } else if (snap.bomKind === 'INDEPENDENT_PART' && snap.accessoryMeta) {
        accessoriesCount += qty;
      }
    }
    consumablesLinearMeters = Math.round(consumablesLinearMeters * 1000) / 1000;
    if (missingConsumableRate) {
      missingCostItems.push('نرخ متری مصرفی‌ها');
    }
    if (missingAccessoryRate) {
      missingCostItems.push('نرخ متعلقات و یراق');
    }

    const netMaterialCost = Math.max(
      0,
      (estimatedRawSheetsCost +
        estimatedPvcCost +
        estimatedGlueCost +
        estimatedPaintCost +
        estimatedVeneerCost +
        estimatedConsumablesCost +
        estimatedAccessoriesCost) -
        offcutSavings,
    );

    // دستمزد مستقیم (برش و نوار و مونتاژ) از نرخ مصوب
    const laborSqmRate = resolveRate('LABOR_SQM', 'دستمزد برش و مونتاژ', 'دستمزد ساخت');
    const laborEdgeRate = resolveRate('LABOR_EDGE_METER', 'دستمزد نوار لبه');
    let directLaborCost = 0;
    if (totalAreaSqM > 0 || totalEdgeMeters > 0) {
      const sqLabor = totalAreaSqM > 0 && laborSqmRate !== null ? totalAreaSqM * laborSqmRate : 0;
      const edgeLabor = totalEdgeMeters > 0 && laborEdgeRate !== null ? totalEdgeMeters * laborEdgeRate : 0;
      directLaborCost = Math.round(sqLabor + edgeLabor);
      if ((totalAreaSqM > 0 && laborSqmRate === null) || (totalEdgeMeters > 0 && laborEdgeRate === null)) {
        missingCostItems.push('نرخ دستمزد برش و نوار');
      }
    }

    // سربار دستگاه و استهلاک ابزار از نرخ مصوب
    const overheadSqmRate = resolveRate('OVERHEAD_SQM', 'استهلاک و سربار', 'سربار کارگاه');
    const overheadEdgeRate = resolveRate('OVERHEAD_EDGE_METER', 'سربار نوار');
    let machineDepreciationCost = 0;
    if (totalAreaSqM > 0 || totalEdgeMeters > 0) {
      const sqOver = totalAreaSqM > 0 && overheadSqmRate !== null ? totalAreaSqM * overheadSqmRate : 0;
      const edgeOver = totalEdgeMeters > 0 && overheadEdgeRate !== null ? totalEdgeMeters * overheadEdgeRate : 0;
      machineDepreciationCost = Math.round(sqOver + edgeOver);
      if ((totalAreaSqM > 0 && overheadSqmRate === null) || (totalEdgeMeters > 0 && overheadEdgeRate === null)) {
        missingCostItems.push('نرخ سربار و استهلاک دستگاه');
      }
    }

    // هزینه خرابی‌های تأییدشده و برطرف‌شده ثبت‌شده روی سفارش (تنها موارد تأییدشده)
    const confirmedDefects: Array<{
      totalDefectCost: number;
      materialScrapCost: number;
      reworkLaborCost: number;
      overheadCost: number;
    }> = (this.prisma as any).defectDossier?.findMany
      ? await (this.prisma as any).defectDossier
          .findMany({
            where: {
              productionOrderId: orderId,
              status: { in: ['CONFIRMED', 'RESOLVED'] },
            },
            select: {
              totalDefectCost: true,
              materialScrapCost: true,
              reworkLaborCost: true,
              overheadCost: true,
            },
          })
          .catch(() => [])
      : [];
    const confirmedDefectCost = Math.round(
      confirmedDefects.reduce((sum, d) => {
        const sub = (d.materialScrapCost || 0) + (d.reworkLaborCost || 0) + (d.overheadCost || 0);
        const eff = (d.totalDefectCost || 0) > 0 ? d.totalDefectCost : sub;
        return sum + eff;
      }, 0),
    );

    const totalCost = netMaterialCost + directLaborCost + machineDepreciationCost + confirmedDefectCost;
    const revenue = order.contract?.totalAmount ?? null;
    const isComplete = missingCostItems.length === 0;
    const costStatus: 'COMPLETE' | 'PARTIAL' | 'NO_RATES' = isComplete
      ? 'COMPLETE'
      : totalCost > 0
        ? 'PARTIAL'
        : 'NO_RATES';
    // در صورت ناقص بودن نرخ‌ها، سود صوری ۱۰۰٪ محاسبه نمی‌شود.
    const grossProfit = isComplete && revenue !== null ? revenue - totalCost : null;
    const profitMarginPercent =
      isComplete && revenue !== null && revenue > 0 && grossProfit !== null
        ? Number(((grossProfit / revenue) * 100).toFixed(1))
        : null;

    return {
      orderId: order.id,
      orderCode: order.code,
      customerName: order.customerName,
      projectTitle: order.projectTitle,
      partsCount: billableItems.reduce((sum, item) => sum + item.quantity, 0),
      totalAreaSqM: Number(totalAreaSqM.toFixed(2)),
      totalEdgeMeters: Number(totalEdgeMeters.toFixed(1)),
      glueWeightGrams,
      consumablesLinearMeters,
      accessoriesCount,
      costStatus,
      isComplete,
      missingCostItems,
      breakdown: {
        rawSheetsCost: estimatedRawSheetsCost,
        pvcCost: estimatedPvcCost,
        glueCost: estimatedGlueCost,
        paintCost: estimatedPaintCost,
        veneerCost: estimatedVeneerCost,
        veneerMeters,
        consumablesCost: estimatedConsumablesCost,
        accessoriesCost: estimatedAccessoriesCost,
        confirmedDefectCost,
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
      if (this.isSubAssemblyOrCostExemptRow(part)) {
        continue;
      }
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
        let bestFit: ReturnType<typeof evaluateOffcutFit> | null = null;

        const requirement: OffcutPartRequirement = {
          partName: part.name,
          materialType: part.materialType,
          colorCode: part.colorCode,
          coreMaterial: (part as any).coreMaterial,
          grainDirection: part.grainDirection,
          thicknessMm: thickness,
          lengthMm: length,
          widthMm: width,
          clearanceMm: dto.clearanceMm,
        };

        for (const off of availableOffcuts) {
          if (usedOffcutIds.has(off.id)) continue;

          // اعتبارسنجی مشترک جنس، مغز، رنگ، رگه، ضخامت، ابعاد و کلیرنس
          const fit = evaluateOffcutFit(off as OffcutCandidate, requirement, { clearanceMm: dto.clearanceMm });
          if (!fit.ok) continue;

          const offcutArea = off.lengthMm * off.widthMm;
          const bestArea = matchedOffcut ? matchedOffcut.lengthMm * matchedOffcut.widthMm : Number.POSITIVE_INFINITY;
          if (!matchedOffcut || fit.score > (bestFit?.score ?? 0) || (fit.score === bestFit?.score && offcutArea < bestArea)) {
            matchedOffcut = off;
            bestFit = fit;
          }
        }

        if (matchedOffcut) usedOffcutIds.add(matchedOffcut.id);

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

    const physicalStockSum: number | null = matchingProduct
      ? matchingProduct.inventories.reduce((acc: number, inv: { quantity: number }) => acc + inv.quantity, 0)
      : null;
    const minStockThreshold: number | null = matchingProduct ? (matchingProduct.minStock ?? 0) : null;
    const projectedStockAfterOrder: number | null =
      physicalStockSum !== null ? physicalStockSum - requiredFullSheets : null;
    const isBelowMinStock =
      projectedStockAfterOrder !== null && minStockThreshold !== null
        ? projectedStockAfterOrder < minStockThreshold
        : false;

    const fullSheetsGrossCost = requiredFullSheets * sheetPrice;
    const totalServicesCost = (requiredFullSheets * cutPricePerSheet) + Math.round(totalPvcMeters * pvcPricePerMeter);
    const totalNetEstimatedCost = fullSheetsGrossCost + totalServicesCost;

    const partsFromOffcutsCount = allocatedParts.filter((p) => p.source === 'OFFCUT').length;
    const offcutCoveragePercent = totalPiecesCount > 0 ? Math.round((partsFromOffcutsCount / totalPiecesCount) * 100) : 0;
    const wasteReductionScore = offcutCoveragePercent;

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
        productName: matchingProduct?.name || primaryMaterialName || 'نامشخص (بدون کالای انبار)',
        productSku: matchingProduct?.sku ?? null,
        currentStockQty: physicalStockSum,
        minStockThreshold,
        projectedStockAfterOrder,
        isBelowMinStock,
        statusLevel: !matchingProduct
          ? 'UNMATCHED_PRODUCT'
          : isBelowMinStock
            ? 'CRITICAL_SHORTAGE'
            : 'SAFE',
        alertMessage: !matchingProduct
          ? 'کالای متناظر در انبار یافت نشد — موجودی واقعی برای بررسی کسری ثبت نشده است.'
          : isBelowMinStock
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
  async ensureDefaultWorkstations() {
    if (!this.prisma.workstation?.upsert) return;
    for (const def of DEFAULT_WORKSHOP_WORKSTATIONS) {
      await this.prisma.workstation.upsert({
        where: { code: def.code },
        update: {},
        create: {
          code: def.code,
          name: def.name,
          description: def.description,
          color: def.color,
          icon: def.icon,
          sortOrder: def.sortOrder,
          hourlyRate: 0,
          capacityMinutesPerDay: 480,
          status: 'IDLE',
          isActive: true,
          requiresInspection: true,
          isDedicatedMachineStation: false,
        },
      });
    }
  }

  private async resolveTeamMembersInput(
    rawMembers: Array<Partial<WorkstationTeamMember>>,
  ): Promise<WorkstationTeamMember[]> {
    const userIds = Array.from(
      new Set(
        (rawMembers ?? [])
          .map((m) => String(m?.userId ?? '').trim())
          .filter(Boolean),
      ),
    );
    const usersById = new Map<string, { id: string; fullName?: string | null; username?: string | null }>();
    if (userIds.length > 0 && typeof this.prisma.user?.findMany === 'function') {
      const users = await this.prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, fullName: true, username: true },
      });
      for (const u of users) {
        usersById.set(u.id, u);
      }
      const missingIds = userIds.filter((uid) => !usersById.has(uid));
      if (missingIds.length > 0) {
        throw new BadRequestException(
          `کاربر(ان) انتخاب‌شده برای تیم ایستگاه یافت نشدند: ${missingIds.join(', ')}`,
        );
      }
    }
    const normalized = normalizeWorkstationTeamMembers(rawMembers, usersById);
    validateTeamMemberShares(normalized);
    return normalized;
  }

  async getWorkstations() {
    const [stations, orders, parts, teamRosters, allMachines] = await Promise.all([
      this.prisma.workstation.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
        include: {
          assignedUser: {
            select: { id: true, username: true, fullName: true, role: true },
          },
          machines: {
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
              stationCode: true,
              workstationId: true,
              currentUsage: true,
              usageUnit: true,
              metersPerHour: true,
            },
          },
        },
      }),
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
      loadAllWorkstationTeamRosters(this.prisma),
      typeof (this.prisma as any).machine?.findMany === 'function'
        ? this.prisma.machine.findMany({
            where: { deletedAt: null, status: { not: 'RETIRED' } },
            select: {
              id: true,
              code: true,
              name: true,
              status: true,
              stationCode: true,
              workstationId: true,
              currentUsage: true,
              usageUnit: true,
              metersPerHour: true,
            },
            orderBy: { code: 'asc' },
          })
        : Promise.resolve([]),
    ]);
    const orderCounts = new Map(orders.map(row => [row.currentStage, row._count._all]));
    const partCounts = new Map(parts.map(row => [row.currentStationCode, row._count._all]));
    return stations.map(station => {
      const normStationCode = normalizeStationCode(station.code);
      const persisted = teamRosters.get(normStationCode);
      const teamMembers = resolveEffectiveWorkstationTeamMembers(station, persisted);
      const linkedMachines = (allMachines as any[]).filter(
        (m) =>
          m.workstationId === station.id ||
          (Boolean(m.stationCode) && normalizeStationCode(m.stationCode) === normStationCode),
      );
      return {
        ...station,
        teamMembers,
        linkedMachines,
        queuedOrdersCount: orderCounts.get(station.code) ?? 0,
        queuedPartsCount: partCounts.get(station.code) ?? 0,
      };
    });
  }

  async createWorkstation(dto: CreateWorkstationDto) {
    const normalizedCode = normalizeStationCode(dto.code) || dto.code.trim().toUpperCase();
    const existing = await this.prisma.workstation.findUnique({
      where: { code: normalizedCode },
    });
    if (existing) {
      throw new BadRequestException(`ایستگاهی با کد «${dto.code}» قبلاً ثبت شده است.`);
    }

    let resolvedTeamMembers: WorkstationTeamMember[] | undefined;
    let assignedUserId: string | null = dto.assignedUserId || null;
    let assignedUserName: string | null = dto.assignedUserName || null;

    if (dto.teamMembers !== undefined) {
      resolvedTeamMembers = await this.resolveTeamMembersInput(dto.teamMembers);
      const primary = pickPrimaryWorkstationAssignee(resolvedTeamMembers);
      assignedUserId = primary.assignedUserId;
      assignedUserName = primary.assignedUserName;
    } else if (assignedUserId && !assignedUserName) {
      const user = await this.prisma.user.findUnique({ where: { id: assignedUserId } });
      if (user) assignedUserName = user.fullName;
    }

    const created = await this.prisma.workstation.create({
      data: {
        code: normalizedCode,
        name: dto.name,
        description: dto.description || null,
        hourlyRate: dto.hourlyRate ?? 0,
        capacityMinutesPerDay: dto.capacityMinutesPerDay ?? 480,
        assignedUserId,
        assignedUserName,
        color: dto.color || '#3b82f6',
        icon: dto.icon || 'Scissors',
        sortOrder: dto.sortOrder ?? 0,
        requiresInspection: dto.requiresInspection ?? true,
        isDedicatedMachineStation: dto.isDedicatedMachineStation ?? false,
        status: 'IDLE',
        isActive: true,
      },
    });

    if (resolvedTeamMembers !== undefined) {
      resolvedTeamMembers = await saveWorkstationTeamRoster(
        this.prisma,
        created.code,
        resolvedTeamMembers,
      );
    }

    return {
      ...created,
      teamMembers: resolveEffectiveWorkstationTeamMembers(created, resolvedTeamMembers),
    };
  }

  async updateWorkstation(id: string, dto: UpdateWorkstationDto) {
    const station = await this.prisma.workstation.findUnique({ where: { id } });
    if (!station) throw new NotFoundException('ایستگاه کاری یافت نشد.');

    let resolvedTeamMembers: WorkstationTeamMember[] | undefined;
    let assignedUserId = dto.assignedUserId;
    let assignedUserName = dto.assignedUserId === null ? null : dto.assignedUserName;

    if (dto.teamMembers !== undefined) {
      resolvedTeamMembers = await this.resolveTeamMembersInput(dto.teamMembers);
      const primary = pickPrimaryWorkstationAssignee(resolvedTeamMembers);
      assignedUserId = primary.assignedUserId;
      assignedUserName = primary.assignedUserName ?? undefined;
    } else if (assignedUserId && !assignedUserName) {
      const user = await this.prisma.user.findUnique({ where: { id: assignedUserId } });
      if (user) assignedUserName = user.fullName;
    }

    const updated = await this.prisma.workstation.update({
      where: { id },
      data: {
        ...(dto.name && { name: dto.name }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.hourlyRate !== undefined && { hourlyRate: dto.hourlyRate }),
        ...(dto.capacityMinutesPerDay !== undefined && { capacityMinutesPerDay: dto.capacityMinutesPerDay }),
        ...(assignedUserId !== undefined && { assignedUserId }),
        ...(dto.teamMembers !== undefined
          ? { assignedUserName: assignedUserName ?? null }
          : assignedUserName !== undefined
            ? { assignedUserName }
            : {}),
        ...(dto.color && { color: dto.color }),
        ...(dto.icon && { icon: dto.icon }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
        ...(dto.requiresInspection !== undefined && { requiresInspection: dto.requiresInspection }),
        ...(dto.isDedicatedMachineStation !== undefined && { isDedicatedMachineStation: dto.isDedicatedMachineStation }),
        ...(dto.status && { status: dto.status as any }),
      },
    });

    if (resolvedTeamMembers !== undefined) {
      resolvedTeamMembers = await saveWorkstationTeamRoster(
        this.prisma,
        updated.code,
        resolvedTeamMembers,
      );
    } else {
      resolvedTeamMembers = await loadWorkstationTeamRoster(this.prisma, updated.code);
    }

    return {
      ...updated,
      teamMembers: resolveEffectiveWorkstationTeamMembers(updated, resolvedTeamMembers),
    };
  }

  async updateWorkstationTeam(codeOrId: string, dto: UpdateWorkstationTeamDto) {
    const rawKey = String(codeOrId ?? '').trim();
    const normalizedCode = normalizeStationCode(rawKey);
    const station =
      (await this.prisma.workstation.findFirst({
        where: {
          OR: [
            { code: normalizedCode },
            { code: rawKey.toUpperCase() },
            { id: rawKey },
          ],
        },
      })) ?? null;

    if (!station) {
      throw new NotFoundException(`ایستگاه کاری «${codeOrId}» یافت نشد.`);
    }

    const resolvedTeamMembers = await this.resolveTeamMembersInput(dto.teamMembers ?? []);
    const savedMembers = await saveWorkstationTeamRoster(
      this.prisma,
      station.code,
      resolvedTeamMembers,
    );
    const primary = pickPrimaryWorkstationAssignee(savedMembers);

    const updated = await this.prisma.workstation.update({
      where: { id: station.id },
      data: {
        assignedUserId: primary.assignedUserId,
        assignedUserName: primary.assignedUserName,
      },
      include: {
        assignedUser: {
          select: { id: true, username: true, fullName: true, role: true },
        },
      },
    });

    return {
      ...updated,
      teamMembers: savedMembers,
    };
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

    const isDraftOrder = order.status === 'DRAFT';

    if (piecesAtRemovedStations.length > 0 && !isDraftOrder) {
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

    const updated = await this.prisma.$transaction(async (tx) => {
      const authorizerName = currentUser?.fullName || currentUser?.username || 'مدیریت کارگاه';
      const now = new Date();
      const transferDestNorm = dto.transferDestinationStationCode
        ? normalizeStationCode(dto.transferDestinationStationCode)
        : null;
      const removedPartIds = new Set(piecesAtRemovedStations.map((p) => p.partId));

      for (const part of order.cuttingListItems) {
        const resolved = this.recomputePieceRouteForOrderRoute(newRouteNorm, part);
        const isAffectedByRemoval = removedPartIds.has(part.id);
        let pieceStatuses: any[] = [];
        let changed = false;

        if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
          pieceStatuses = JSON.parse(JSON.stringify(part.pieceStatuses));
        } else if (isAffectedByRemoval) {
          const qty = Math.max(1, part.quantity || 1);
          for (let i = 1; i <= qty; i++) {
            pieceStatuses.push({
              index: i,
              pieceBarcode: resolvePieceBarcode(part, i),
              currentStationCode: part.currentStationCode || newRouteNorm[0] || 'SAW',
              status: part.status || 'PENDING',
              completedStations: part.completedStations || [],
              customWorkflowSteps: resolved.route,
              skippedStations: resolved.skippedStations,
              updatedAt: now.toISOString(),
            });
          }
          changed = true;
        }

        for (const piece of pieceStatuses) {
          const currentPStation = normalizeStationCode(piece.currentStationCode);
          const completedNorm = Array.isArray(piece.completedStations)
            ? piece.completedStations.map((st: string) => normalizeStationCode(st))
            : [];
          const prevSteps = Array.isArray(piece.customWorkflowSteps)
            ? piece.customWorkflowSteps.map((st: string) => normalizeStationCode(st))
            : [];
          const prevLastStation = prevSteps.length > 0 ? prevSteps[prevSteps.length - 1] : null;
          const isPieceFinished = Boolean(prevLastStation && completedNorm.includes(prevLastStation));

          if (isAffectedByRemoval && removedStations.includes(currentPStation)) {
            const targetSt =
              transferDestNorm ??
              (isDraftOrder ? resolved.route[0] ?? newRouteNorm[0] : currentPStation);
            if (targetSt && targetSt !== currentPStation) {
              piece.currentStationCode = targetSt;
              piece.updatedAt = now.toISOString();
              changed = true;
            }
          } else if (
            isDraftOrder &&
            piece.status === 'PENDING' &&
            completedNorm.length === 0 &&
            newRouteNorm[0] &&
            currentPStation !== newRouteNorm[0]
          ) {
            piece.currentStationCode = newRouteNorm[0];
            piece.updatedAt = now.toISOString();
            changed = true;
          }

          if (isDraftOrder || piece.status === 'PENDING' || !isPieceFinished) {
            if (JSON.stringify(prevSteps) !== JSON.stringify(resolved.route)) {
              piece.customWorkflowSteps = resolved.route;
              piece.skippedStations = resolved.skippedStations;
              piece.updatedAt = now.toISOString();
              changed = true;
            }
          }
        }

        let updatedSnapshot: Record<string, unknown> | undefined = undefined;
        if (
          part.designSnapshot &&
          typeof part.designSnapshot === 'object' &&
          !Array.isArray(part.designSnapshot)
        ) {
          const snap = part.designSnapshot as Record<string, any>;
          if (snap.customWorkflowSteps !== undefined || snap.route !== undefined) {
            const nextSnap: Record<string, any> = {
              ...snap,
              customWorkflowSteps: resolved.route,
            };
            if (snap.route && typeof snap.route === 'object' && !Array.isArray(snap.route)) {
              nextSnap.route = {
                ...snap.route,
                steps: resolved.route,
                resolvedSteps: resolved.route,
                skippedStations: resolved.skippedStations,
              };
            }
            updatedSnapshot = nextSnap;
            changed = true;
          }
        }

        const nextPartStation =
          isAffectedByRemoval && transferDestNorm
            ? transferDestNorm
            : isDraftOrder && part.status === 'PENDING' && (!part.completedStations || part.completedStations.length === 0)
              ? (newRouteNorm[0] || part.currentStationCode)
              : part.currentStationCode;
        if (normalizeStationCode(nextPartStation) !== normalizeStationCode(part.currentStationCode)) {
          changed = true;
        }

        if (changed) {
          await tx.cuttingListItem.update({
            where: { id: part.id },
            data: {
              ...(pieceStatuses.length > 0 ? { pieceStatuses } : {}),
              currentStationCode: nextPartStation,
              ...(updatedSnapshot ? { designSnapshot: updatedSnapshot as Prisma.InputJsonValue } : {}),
            },
          });
        }
      }

      if (piecesAtRemovedStations.length > 0 && transferDestNorm) {
        const reason = dto.transferReason || 'انتقال قطعات به دلیل حذف ایستگاه از خط سیر توسط مدیریت';
        await tx.productionScanLog.create({
          data: {
            productionOrderId: order.id,
            barcode: order.code,
            operatorName: authorizerName,
            stationCode: transferDestNorm,
            action: `انتقال سیستمی ${piecesAtRemovedStations.length} قطعه به ایستگاه ${transferDestNorm} به دلیل ویرایش خط سیر`,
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

    if (order.status === 'IN_PROGRESS' && this.notifications) {
      try {
        const involvedIds = await this.notifications.resolveOrderInvolvedUserIds(orderId, {
          actorUserId: currentUser?.userId ?? currentUser?.id ?? null,
        });
        const routeLabels = newRouteNorm.map((code) => getStationLabelFa(code)).join(' ← ');
        const routeChanged = JSON.stringify(currentRouteNorm) !== JSON.stringify(newRouteNorm);
        await this.notifications.syncOrderProjectGroupMembers(
          orderId,
          involvedIds,
          routeChanged ? `🔄 مسیر تولید سفارش به‌روزرسانی شد: ${routeLabels}` : undefined,
          currentUser?.userId ?? currentUser?.id ?? null,
        );
      } catch (err) {
        this.logger.warn(
          `Failed to sync project chat group route for order ${orderId}: ${(err as Error)?.message}`,
        );
      }
    }

    return updated;
  }

  // ───────────────────────── ذخیره/به‌روزرسانی نقشه برش قفل‌شده (lockedNestingPlan) ─────────────────────────
  async saveOrderLockedNestingPlan(orderId: string, dto: SaveLockedNestingPlanDto) {
    const order = await this.prisma.productionOrder.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const baseMaterials: Record<string, unknown> =
      order.initialMaterials &&
      typeof order.initialMaterials === 'object' &&
      !Array.isArray(order.initialMaterials)
        ? { ...(order.initialMaterials as Record<string, unknown>) }
        : {};

    if (dto.lockedNestingPlan === null) {
      delete baseMaterials.lockedNestingPlan;
    } else if (dto.lockedNestingPlan !== undefined) {
      baseMaterials.lockedNestingPlan = dto.lockedNestingPlan;
    }

    return this.prisma.productionOrder.update({
      where: { id: orderId },
      data: {
        initialMaterials: baseMaterials as Prisma.InputJsonValue,
      },
      include: {
        ...this.orderCreateInclude,
        cuttingListItems: true,
      },
    });
  }

  // ───────────────────────── گیت کنترل کیفیت و تحویل بین‌ایستگاهی ─────────────────────────
  async processStationHandover(
    dto: StationHandoverDto,
    operatorUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role: string;
      kioskOperator?: {
        employeeId?: string;
        linkedUserId?: string | null;
        stationUserId?: string;
        personnelCode?: string;
        fullName?: string;
      };
    },
    internalOptions?: {
      controlCenterDecision?: 'RETURN_TO_PREVIOUS' | 'APPROVE_TO_NEXT' | 'SCRAP_REMAKE';
      skipOrderLockInTx?: boolean;
      incomingBatchReviewRestoreForStation?: string;
      skipAuthCheck?: boolean;
    },
  ) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: dto.productionOrderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

    const prepared = await this.prepareStationHandover(
      this.prisma,
      order,
      dto,
      operatorUser,
      internalOptions,
    );

    return this.runInTx((tx) =>
      this.executeStationHandoverInTx(tx, order, dto, prepared, operatorUser, internalOptions),
    );
  }

  private async prepareStationHandover(
    client: any,
    order: any,
    dto: StationHandoverDto,
    operatorUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role: string;
      kioskOperator?: {
        employeeId?: string;
        linkedUserId?: string | null;
        stationUserId?: string;
        personnelCode?: string;
        fullName?: string;
      };
    },
    internalOptions?: {
      controlCenterDecision?: 'RETURN_TO_PREVIOUS' | 'APPROVE_TO_NEXT' | 'SCRAP_REMAKE';
      skipOrderLockInTx?: boolean;
      incomingBatchReviewRestoreForStation?: string;
      skipAuthCheck?: boolean;
    },
  ) {
    // گیت آزادسازی خط تولید: سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) بدون بیعانه یا مجوز اعتباری مدیر امکان تحویل بین‌ایستگاهی ندارد
    if (order.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message:
          'سفارش در وضعیت پیش‌فاکتور است و هنوز برای تولید آزادسازی نشده است. ثبت تحویل ایستگاهی فقط پس از دریافت بیعانه یا مجوز اعتباری مدیر مجاز است.',
      });
    }
    if ((order as any).isPaused === true) {
      throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
    }

    const actor = this.resolveWorkshopActor(operatorUser, dto.operatorName, true);
    const operatorName = actor.operatorName;
    const operatorUserId = actor.attributedUserId;
    const fromStation = normalizeStationCode(dto.fromStationCode);
    const rawToStation = normalizeStationCode(dto.toStationCode);
    const pieceIndex = dto.pieceIndex && dto.pieceIndex > 0 ? dto.pieceIndex : 1;
    const disposition =
      dto.disposition || (dto.status && dto.status !== 'ACCEPTED' ? 'REWORK_IN_PROGRESS' : 'ACCEPTED');
    const effectiveStatus =
      disposition === 'REWORK_ACCEPTED' || dto.status === 'REWORK_ACCEPTED'
        ? 'ACCEPTED'
        : dto.status || 'ACCEPTED';
    const isForwardHandover =
      effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED';
    const authStation = normalizeStationCode(
      internalOptions?.incomingBatchReviewRestoreForStation || fromStation,
    );

    const { activeWorkstations } = internalOptions?.skipAuthCheck
      ? {
          activeWorkstations: await client.workstation.findMany({
            where: { isActive: true },
            select: { id: true, code: true, name: true, assignedUserId: true },
          }),
        }
      : await this.assertOperatorAuthorizedForStation(
          client,
          authStation,
          operatorUser,
          operatorName,
          order.id,
        );

    const validStationCodes = new Set([
      ...activeWorkstations.map((w: any) => normalizeStationCode(w.code)),
      ...(order.customRoute || []).map(normalizeStationCode),
      ...WORKSHOP_STATION_ORDER,
    ]);

    let part: any = null;
    if (dto.partId) {
      part = await client.cuttingListItem.findUnique({ where: { id: dto.partId } });
      if (!part) {
        const cleanPartId = dto.partId.replace(/-\d+$/, '');
        part = await client.cuttingListItem.findFirst({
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

      if (part.productionOrderId !== dto.productionOrderId) {
        throw new BadRequestException({
          error: 'PART_NOT_BELONG_TO_ORDER',
          message: 'قطعه ارسالی متعلق به این سفارش تولید نیست.',
        });
      }

      const maxPieces = Math.max(1, part.quantity || 1);
      if (pieceIndex < 1 || pieceIndex > maxPieces) {
        throw new BadRequestException({
          error: 'INVALID_PIECE_INDEX',
          message: `شماره قطعه خارج از بازه مجاز این ردیف است (تعداد کل: ${maxPieces} قطعه، درخواست: قطعهٔ ${pieceIndex}).`,
        });
      }
    }

    const currentOrderRoute = (order.customRoute || []).map(normalizeStationCode);
    let toStation = rawToStation;

    if (part && isForwardHandover) {
      const pieceResolved = resolvePieceRoute(order.customRoute, part);
      const suggestedNext = getNextPieceStation(order.customRoute, part, fromStation);

      if (!rawToStation || rawToStation === 'AUTO') {
        if (!suggestedNext) {
          throw new BadRequestException({
            error: 'PIECE_AT_FINAL_STATION',
            message: `قطعه «${part.partName}» در آخرین ایستگاه مسیر تولید خود قرار دارد و ایستگاه بعدی ندارد.`,
            pieceRoute: pieceResolved.route,
          });
        }
        toStation = suggestedNext;
      } else if (rawToStation === 'CNC' && !pieceResolved.cnc.requiresCnc) {
        if (dto.autoRoute === true && suggestedNext) {
          toStation = suggestedNext;
        } else {
          throw new BadRequestException({
            error: 'STATION_NOT_APPLICABLE_FOR_PIECE',
            message: `قطعه «${part.partName}» فاقد عملیات CNC است و نباید به ایستگاه CNC ارسال شود.${suggestedNext ? ` ایستگاه بعدی مجاز: ${suggestedNext}` : ''}`,
            suggestedNextStation: suggestedNext ?? null,
            pieceRoute: pieceResolved.route,
          });
        }
      } else if (rawToStation === 'EDGE' && !pieceResolved.hasEdgeBanding) {
        if (dto.autoRoute === true && suggestedNext) {
          toStation = suggestedNext;
        } else {
          throw new BadRequestException({
            error: 'STATION_NOT_APPLICABLE_FOR_PIECE',
            message: `قطعه «${part.partName}» بدون نوار PVC است و نباید به ایستگاه نوارکاری (EDGE) ارسال شود.${suggestedNext ? ` ایستگاه بعدی مجاز: ${suggestedNext}` : ''}`,
            suggestedNextStation: suggestedNext ?? null,
            pieceRoute: pieceResolved.route,
          });
        }
      } else if (
        rawToStation === 'PAINT' &&
        (pieceResolved.route.includes('VENEER_PRESS') ||
          pieceResolved.route.includes('VACUUM') ||
          fromStation === 'VENEER_PRESS' ||
          fromStation === 'VACUUM')
      ) {
        if (dto.autoRoute === true && suggestedNext) {
          toStation = suggestedNext;
        } else {
          throw new BadRequestException({
            error: 'STATION_NOT_APPLICABLE_FOR_PIECE',
            message: `قطعه «${part.partName}» دارای مرحله روکش است و نباید به ایستگاه رنگ (PAINT) ارسال شود.${suggestedNext ? ` ایستگاه بعدی مجاز: ${suggestedNext}` : ''}`,
            suggestedNextStation: suggestedNext ?? null,
            pieceRoute: pieceResolved.route,
          });
        }
      }
    } else if (!rawToStation || rawToStation === 'AUTO') {
      if (isForwardHandover) {
        const idx = currentOrderRoute.indexOf(fromStation);
        toStation = idx >= 0 && idx + 1 < currentOrderRoute.length ? currentOrderRoute[idx + 1] : '';
      } else if (
        effectiveStatus === 'MANAGER_REVIEW' ||
        disposition === 'ESCALATED_TO_MANAGER'
      ) {
        toStation = fromStation;
      } else if (part) {
        toStation = getPreviousPieceStation(order.customRoute, part, fromStation) || fromStation;
      } else {
        const idx = currentOrderRoute.indexOf(fromStation);
        toStation = idx > 0 ? currentOrderRoute[idx - 1] : fromStation;
      }
    }

    if (!validStationCodes.has(toStation)) {
      throw new BadRequestException({
        error: 'INVALID_DESTINATION_STATION',
        message: `ایستگاه مقصد ${toStation} در خط تولید کارگاه فعال یا تعریف‌شده نمی‌باشد.`,
      });
    }

    if (part && isForwardHandover && (toStation === 'CNC' || fromStation === 'CNC')) {
      this.assertCncDesignReady(part);
    }

    const route = currentOrderRoute.includes(toStation)
      ? currentOrderRoute
      : orderWorkshopStations([...currentOrderRoute, toStation]);

    return {
      operatorName,
      operatorUserId,
      fromStation,
      toStation,
      pieceIndex,
      effectiveStatus,
      disposition,
      isForwardHandover,
      activeWorkstations,
      part,
      currentOrderRoute,
      route,
    };
  }

  private async executeStationHandoverInTx(
    tx: any,
    order: any,
    dto: StationHandoverDto,
    prepared: {
      operatorName: string;
      operatorUserId: string | null;
      fromStation: string;
      toStation: string;
      pieceIndex: number;
      effectiveStatus: string;
      disposition: string;
      isForwardHandover: boolean;
      activeWorkstations: any[];
      part: any;
      currentOrderRoute: string[];
      route: string[];
    },
    operatorUser?: { userId?: string; id?: string; username?: string; fullName?: string; role: string },
    internalOptions?: {
      controlCenterDecision?: 'RETURN_TO_PREVIOUS' | 'APPROVE_TO_NEXT' | 'SCRAP_REMAKE';
      skipOrderLockInTx?: boolean;
      incomingBatchReviewRestoreForStation?: string;
    },
  ) {
    const {
      operatorName,
      operatorUserId,
      fromStation,
      toStation,
      pieceIndex,
      effectiveStatus,
      disposition,
      isForwardHandover,
      activeWorkstations,
      part,
      currentOrderRoute,
      route,
    } = prepared;
    const normRequestId = String(dto.requestId ?? '').trim();

    let state: {
      status: string;
      isPaused?: boolean | null;
      actualMinutes?: number | null;
      currentStationStartedAt?: Date | null;
      startDate?: Date | null;
      currentStage?: string | null;
    } | undefined;

    if (internalOptions?.skipOrderLockInTx) {
      state = {
        status: order.status,
        isPaused: (order as any).isPaused,
        actualMinutes: order.actualMinutes,
        currentStationStartedAt: order.currentStationStartedAt,
        startDate: order.startDate,
        currentStage: order.currentStage,
      };
    } else {
      const [lockedState] = await tx.$queryRaw<
        {
          status: string;
          isPaused?: boolean | null;
          actualMinutes?: number | null;
          currentStationStartedAt?: Date | null;
          startDate?: Date | null;
          currentStage?: string | null;
        }[]
      >`SELECT status, "actualMinutes", "currentStationStartedAt", "startDate", "currentStage", "isPaused" FROM "ProductionOrder" WHERE id = ${dto.productionOrderId} FOR UPDATE`;
      state = lockedState;
    }

    if (!state || ['COMPLETED', 'CANCELLED'].includes(state.status)) {
      throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
    }
    if ((state as any).isPaused === true) {
      throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
    }

    if (normRequestId && typeof (tx as any).stationHandoverLog?.findMany === 'function') {
      const recentForReq = await (tx as any).stationHandoverLog.findMany({
        where: {
          productionOrderId: dto.productionOrderId,
          partId: dto.partId || null,
          ...(dto.partId ? { pieceIndex } : {}),
          fromStationCode: fromStation,
          toStationCode: toStation,
        },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      const existingByReq = (recentForReq || []).find((log: any) => {
        const snap = log?.collaboratorsSnapshot;
        if (Array.isArray(snap)) {
          return snap.some((entry: any) => entry?.requestId === normRequestId);
        }
        if (snap && typeof snap === 'object') {
          return (snap as any).requestId === normRequestId;
        }
        return false;
      });
      if (existingByReq) {
        return existingByReq;
      }
    }

    let lockedPart: any = null;
    if (dto.partId) {
      const rows = await tx.$queryRaw<any[]>`SELECT * FROM "CuttingListItem" WHERE id = ${dto.partId} FOR UPDATE`;
      lockedPart = rows[0];
      if (!lockedPart) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

      const targetPieceInfo = Array.isArray(lockedPart.pieceStatuses)
        ? (lockedPart.pieceStatuses as any[]).find((p) => Number(p.index) === pieceIndex)
        : undefined;
      const lockedCurStation = normalizeStationCode(
        String(targetPieceInfo?.currentStationCode || lockedPart.currentStationCode || ''),
      );
      const lockedPieceStatus = String(targetPieceInfo?.status || lockedPart.status || '')
        .trim()
        .toUpperCase();
      const lockedPieceDisp = String(targetPieceInfo?.disposition || '')
        .trim()
        .toUpperCase();
      const isRemakeAlreadyOrdered =
        targetPieceInfo?.remakeRequested === true ||
        targetPieceInfo?.qcResolvedDisposition === 'SCRAP_REMAKE' ||
        lockedPieceDisp === 'SCRAP_REMAKE_ORDERED';
      const isActivelyFlaggedForQc =
        !isRemakeAlreadyOrdered &&
        (lockedPieceStatus === 'MANAGER_REVIEW' ||
          lockedPieceStatus === 'DEFECT_REPORTED' ||
          lockedPieceStatus === 'REWORK' ||
          lockedPieceDisp === 'ESCALATED_TO_MANAGER' ||
          lockedPieceDisp === 'RETURNED_TO_PREVIOUS_STAGE');

      if (internalOptions?.controlCenterDecision) {
        const decision = internalOptions.controlCenterDecision;
        if (decision === 'SCRAP_REMAKE') {
          if (isRemakeAlreadyOrdered || !isActivelyFlaggedForQc) {
            throw new BadRequestException({
              error: 'QC_DECISION_ALREADY_APPLIED',
              message: 'دستور برش و ساخت مجدد قبلاً ثبت شده یا این قطعه دیگر در صف بررسی کیفی نیست.',
            });
          }
        } else if (decision === 'APPROVE_TO_NEXT') {
          if (!isActivelyFlaggedForQc) {
            throw new BadRequestException({
              error: 'QC_DECISION_ALREADY_APPLIED',
              message: 'این قطعه قبلاً تعیین تکلیف شده و دیگر در صف بررسی کیفی نیست.',
            });
          }
        } else if (decision === 'RETURN_TO_PREVIOUS') {
          if (!isActivelyFlaggedForQc) {
            throw new BadRequestException({
              error: 'QC_DECISION_ALREADY_APPLIED',
              message: 'این قطعه قبلاً تعیین تکلیف شده و دیگر در صف بررسی کیفی نیست.',
            });
          }
          const lockedPieceContext =
            Array.isArray(targetPieceInfo?.customWorkflowSteps) &&
            targetPieceInfo.customWorkflowSteps.length > 0
              ? { ...lockedPart, customWorkflowSteps: targetPieceInfo.customWorkflowSteps }
              : lockedPart;
          const lockedActualPrev = getPreviousPieceStation(
            route,
            lockedPieceContext,
            lockedCurStation || fromStation,
          );
          if (lockedCurStation && toStation === lockedCurStation) {
            if (
              lockedPieceDisp === 'RETURNED_TO_PREVIOUS_STAGE' &&
              targetPieceInfo?.qcResolvedDisposition === 'RETURN_TO_PREVIOUS'
            ) {
              throw new BadRequestException({
                error: 'QC_DECISION_ALREADY_APPLIED',
                message: 'برگشت این قطعه به مرحلهٔ قبل قبلاً ثبت شده است.',
              });
            }
            throw new BadRequestException({
              error: 'NO_PREVIOUS_STATION_AVAILABLE',
              message:
                'این قطعه هم‌اکنون در اولین ایستگاه مسیر تولید قرار دارد و مرحلهٔ قبلی برای برگشت وجود ندارد.',
            });
          }
          if (!lockedActualPrev) {
            throw new BadRequestException({
              error: 'NO_PREVIOUS_STATION_AVAILABLE',
              message:
                'این قطعه هم‌اکنون در اولین ایستگاه مسیر تولید قرار دارد و مرحلهٔ قبلی برای برگشت وجود ندارد.',
            });
          }
        }
      }

      if (!isForwardHandover && disposition === 'RETURNED_TO_PREVIOUS_STAGE') {
        if (toStation === fromStation || (lockedCurStation && toStation === lockedCurStation)) {
          if (lockedPieceDisp === 'RETURNED_TO_PREVIOUS_STAGE' && lockedCurStation === toStation) {
            throw new BadRequestException({
              error: 'QC_DECISION_ALREADY_APPLIED',
              message: 'این قطعه هم‌اکنون به همین ایستگاه برگشت داده شده است.',
            });
          }
          throw new BadRequestException({
            error: 'NO_PREVIOUS_STATION_AVAILABLE',
            message: 'ایستگاه مقصد برگشت نمی‌تواند با ایستگاه فعلی قطعه یکسان باشد.',
          });
        }
      }
      if (!isForwardHandover && disposition === 'SCRAP_REMAKE_ORDERED' && isRemakeAlreadyOrdered) {
        throw new BadRequestException({
          error: 'QC_DECISION_ALREADY_APPLIED',
          message: 'دستور برش و ساخت مجدد قبلاً برای این قطعه ثبت شده است.',
        });
      }

      if (Array.isArray(lockedPart.pieceStatuses)) {
        const isManagerActor =
          operatorUser?.role === 'ADMIN' || operatorUser?.role === 'MANAGER';
        if (
          targetPieceInfo &&
          (targetPieceInfo.status === 'MANAGER_REVIEW' ||
            targetPieceInfo.disposition === 'ESCALATED_TO_MANAGER') &&
          (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') &&
          !isManagerActor
        ) {
          throw new BadRequestException({
            error: 'QC_ESCALATED_TO_MANAGER',
            message:
              'این قطعه به دلیل عدم تایید کیفی به مدیر ارجاع شده و تا زمان تعیین تکلیف در مرکز کنترل مدیریت قابل انتقال به مرحله بعد نیست.',
          });
        }
        if (
          isForwardHandover &&
          targetPieceInfo &&
          String(targetPieceInfo.status || '').trim().toUpperCase() === 'ACCEPTED' &&
          normalizeStationCode(String(targetPieceInfo.currentStationCode || '')) === toStation
        ) {
          const existingLog = await tx.stationHandoverLog.findFirst({
            where: {
              productionOrderId: dto.productionOrderId,
              partId: dto.partId,
              pieceIndex,
              toStationCode: toStation,
              OR: [
                { status: 'ACCEPTED' },
                { disposition: 'REWORK_ACCEPTED' },
              ],
            },
            orderBy: { createdAt: 'desc' },
          });
          if (existingLog) return existingLog;
        }

        if (
          isForwardHandover &&
          fromStation === 'ASSM' &&
          lockedPart.partKind === 'SUB_ASSEMBLY'
        ) {
          const readiness = await this.evaluateAssemblyReadinessInTx(
            tx,
            lockedPart,
            targetPieceInfo?.pieceBarcode || resolvePieceBarcode(lockedPart, pieceIndex),
          );
          if (targetPieceInfo?.status === 'WAITING_COMPONENTS' || !readiness.ready) {
            throw new BadRequestException({
              error: 'ASSEMBLY_WAITING_COMPONENTS',
              message:
                'این زیرمجموعه هنوز در انتظار تکمیل و اسکن تمام قطعات تشکیل‌دهنده در ایستگاه مونتاژ است و نمی‌تواند از ایستگاه ASSM خارج شود.',
              boundChildrenCount: readiness.consumedCount,
              requiredChildrenCount: readiness.requiredCount,
            });
          }
        }
      }
    }

    if (!currentOrderRoute.includes(toStation)) {
      await tx.productionOrder.update({ where: { id: order.id }, data: { customRoute: route } });
    }

    let collaboratorsSnapshot: any = normRequestId
      ? { kind: 'HANDOVER_IDEMPOTENCY', requestId: normRequestId }
      : undefined;
    if (
      (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') &&
      (tx as any).stationCollaborator?.findMany
    ) {
      const activeCollabs = await (tx as any).stationCollaborator.findMany({
        where: {
          productionOrderId: dto.productionOrderId,
          stationCode: fromStation,
          status: 'ACTIVE',
        },
      });
      if (activeCollabs.length > 0) {
        const shareMap = computeEffectiveCollaboratorShares(activeCollabs);
        collaboratorsSnapshot = activeCollabs.map((c: any) => ({
          userId: c.userId,
          operatorName: c.operatorName,
          role: c.role,
          sharePercent: shareMap.get(c.userId) ?? 0,
          ...(normRequestId ? { requestId: normRequestId } : {}),
        }));
        for (const c of activeCollabs) {
          const share = shareMap.get(c.userId) ?? 0;
          await (tx as any).stationCollaborator.update({
            where: { id: c.id },
            data: {
              rawPiecesCount: { increment: 1 },
              weightedPieces: Math.round(((c.weightedPieces || 0) + share / 100) * 1000) / 1000,
            },
          });
        }
      }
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
        status: effectiveStatus,
        defectReason: dto.defectReason || null,
        defectNotes: dto.defectNotes || null,
        disposition,
        photoUrl: dto.photoUrl || null,
        ...(collaboratorsSnapshot ? { collaboratorsSnapshot } : {}),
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
              pieceBarcode: resolvePieceBarcode(lockedPart, i),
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
            pieceBarcode: resolvePieceBarcode(lockedPart, pieceIndex),
            currentStationCode: fromStation || 'SAW',
            status: 'PENDING',
            completedStations: [],
            updatedAt: new Date().toISOString(),
          };
          pieces.push(targetPiece);
        }

        const targetPieceSteps =
          Array.isArray(targetPiece.customWorkflowSteps) &&
          targetPiece.customWorkflowSteps.length > 0
            ? targetPiece.customWorkflowSteps
            : undefined;
        const targetPieceRoute = resolvePieceRoute(
          route,
          targetPieceSteps
            ? { ...lockedPart, customWorkflowSteps: targetPieceSteps }
            : lockedPart,
        ).route;

        if (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') {
          const prevPieceCompleted = Array.isArray(targetPiece.completedStations)
            ? targetPiece.completedStations
                .map((st: string) => normalizeStationCode(st))
                .filter(Boolean)
            : [];
          const wasAlreadyCompletedAtFromStation = prevPieceCompleted.includes(fromStation);
          targetPiece.status = 'ACCEPTED';
          targetPiece.currentStationCode = toStation;
          targetPiece.defectReason = null;
          targetPiece.defectNotes = null;
          targetPiece.photoUrl = null;
          targetPiece.disposition = disposition || 'ACCEPTED';
          targetPiece.remakeRequested = false;
          targetPiece.qcResolvedDisposition = null;
          const nextCompleted = Array.from(
            new Set([...(targetPiece.completedStations || []), fromStation]),
          );
          targetPiece.completedStations =
            toStation && toStation !== fromStation
              ? stripCompletedStationsFromTarget(nextCompleted, targetPieceRoute, toStation)
              : nextCompleted;
          targetPiece.updatedAt = new Date().toISOString();

          if (!wasAlreadyCompletedAtFromStation) {
            await this.accrueStationMachineAndToolUsageInTx(tx, {
              stationCode: fromStation,
              workstationId: handoverLog.fromStationId ?? null,
              machineId: dto.machineId ?? null,
              orderId: dto.productionOrderId,
              orderCode: order.code,
              part: lockedPart,
              pieceCount: 1,
              pieceIndex,
              sourceEventKey: `HANDOVER:${handoverLog.id}`,
              userId: operatorUserId,
            });
          }
        } else if (
          effectiveStatus === 'MANAGER_REVIEW' ||
          disposition === 'ESCALATED_TO_MANAGER'
        ) {
          targetPiece.status = 'MANAGER_REVIEW';
          targetPiece.currentStationCode = fromStation;
          targetPiece.defectReason = dto.defectReason || 'OTHER';
          targetPiece.defectNotes = dto.defectNotes || null;
          targetPiece.photoUrl = dto.photoUrl || targetPiece.photoUrl || null;
          targetPiece.disposition = 'ESCALATED_TO_MANAGER';
          targetPiece.remakeRequested = false;
          targetPiece.qcResolvedDisposition = null;
          targetPiece.completedStations = stripCompletedStationsFromTarget(
            targetPiece.completedStations,
            targetPieceRoute,
            fromStation,
          );
          targetPiece.reportedBy = operatorName;
          targetPiece.updatedAt = new Date().toISOString();
        } else {
          const returnDestination = toStation || fromStation;
          targetPiece.status = effectiveStatus || 'DEFECT_REPORTED';
          targetPiece.currentStationCode = returnDestination;
          targetPiece.defectReason = dto.defectReason || 'SAW_CHIP';
          targetPiece.defectNotes = dto.defectNotes || null;
          targetPiece.photoUrl = dto.photoUrl || targetPiece.photoUrl || null;
          targetPiece.disposition = disposition || 'REWORK_IN_PROGRESS';
          targetPiece.completedStations = stripCompletedStationsFromTarget(
            targetPiece.completedStations,
            targetPieceRoute,
            returnDestination,
          );
          if (disposition === 'SCRAP_REMAKE_ORDERED') {
            targetPiece.remakeRequested = true;
            targetPiece.qcResolvedDisposition = 'SCRAP_REMAKE';
          } else if (disposition === 'RETURNED_TO_PREVIOUS_STAGE') {
            targetPiece.remakeRequested = false;
            targetPiece.qcResolvedDisposition = 'RETURN_TO_PREVIOUS';
          } else {
            targetPiece.remakeRequested = false;
            targetPiece.qcResolvedDisposition = null;
          }
          targetPiece.reportedFromStation = fromStation;
          targetPiece.reportedBy = operatorName;
          targetPiece.updatedAt = new Date().toISOString();
        }

        const activeRowPieces = pieces.filter((p) => {
          const stKey = String(p?.status || '').trim().toUpperCase();
          return !(
            stKey === 'SCRAPPED' &&
            (p.supersededByRemake === true || Boolean(p.replacedByPieceBarcode))
          );
        });
        const effectiveRowPieces = activeRowPieces.length > 0 ? activeRowPieces : pieces;

        const anyDefectInPieces = effectiveRowPieces.some(
          (p) =>
            p.status === 'DEFECT_REPORTED' ||
            p.status === 'REWORK' ||
            p.status === 'MANAGER_REVIEW',
        );
        const allPiecesCompletedFromStation =
          !anyDefectInPieces &&
          isForwardHandover &&
          effectiveRowPieces.every(
            (p) =>
              Array.isArray(p.completedStations) &&
              p.completedStations
                .map((st: string) => normalizeStationCode(st))
                .includes(fromStation),
          );

        const lockedRouteInfo = resolvePieceRoute(order.customRoute, lockedPart);
        const rowRouteOrder =
          lockedRouteInfo.route.length > 0
            ? lockedRouteInfo.route
            : route.length > 0
              ? route
              : [...WORKSHOP_STATION_ORDER];
        const rowStationRank = (st: string | null | undefined) => {
          const norm = normalizeStationCode(st);
          const idx = rowRouteOrder.indexOf(norm);
          if (idx >= 0) return idx;
          const globalIdx = WORKSHOP_STATION_ORDER.indexOf(norm);
          return globalIdx >= 0 ? rowRouteOrder.length + globalIdx : Number.MAX_SAFE_INTEGER;
        };

        let earliestRowStation: string | null = null;
        let earliestRowRank = Number.MAX_SAFE_INTEGER;
        for (const p of effectiveRowPieces) {
          const stKey = String(p?.status || '').trim().toUpperCase();
          if (stKey === 'CONSUMED_IN_ASSEMBLY') continue;
          const st = normalizeStationCode(p.currentStationCode);
          if (!st) continue;
          const rank = rowStationRank(st);
          if (rank < earliestRowRank) {
            earliestRowRank = rank;
            earliestRowStation = st;
          }
        }

        const hasPvcRequirement = lockedRouteInfo.hasEdgeBanding;
        const hasCncRequirement = lockedRouteInfo.cnc.requiresCnc;

        const allPassedSaw = effectiveRowPieces.every(
          (p) =>
            !lockedRouteInfo.route.includes('SAW') ||
            hasPiecePassedStation(order.customRoute, lockedPart, p, 'SAW'),
        );
        const allPassedEdge = effectiveRowPieces.every(
          (p) =>
            !hasPvcRequirement ||
            hasPiecePassedStation(order.customRoute, lockedPart, p, 'EDGE'),
        );
        const allPassedCnc = effectiveRowPieces.every(
          (p) =>
            !hasCncRequirement ||
            hasPiecePassedStation(order.customRoute, lockedPart, p, 'CNC'),
        );
        const allPassedAssm = effectiveRowPieces.every(
          (p) => hasPiecePassedStation(order.customRoute, lockedPart, p, 'ASSM'),
        );

        const candidateRowStations = Array.from(
          new Set([
            ...lockedRouteInfo.route,
            ...((lockedPart.completedStations || []) as string[])
              .map((st) => normalizeStationCode(st))
              .filter(Boolean),
            fromStation,
          ]),
        );
        const updatedCompletedStations = candidateRowStations.filter((st) =>
          effectiveRowPieces.every((p) =>
            hasPiecePassedStation(order.customRoute, lockedPart, p, st),
          ),
        );

        await tx.cuttingListItem.update({
          where: { id: dto.partId },
          data: {
            pieceStatuses: pieces,
            status: anyDefectInPieces
              ? 'DEFECT_REPORTED'
              : allPiecesCompletedFromStation
                ? 'ACCEPTED'
                : lockedPart.status,
            currentStationCode:
              earliestRowStation ??
              (anyDefectInPieces
                ? toStation || fromStation
                : allPiecesCompletedFromStation
                  ? toStation
                  : lockedPart.currentStationCode),
            completedStations: updatedCompletedStations,
            isCut: allPassedSaw,
            isEdged: allPassedEdge,
            isCncDone: allPassedCnc,
            isAssembled: allPassedAssm,
          },
        });
      }

      if (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') {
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
      } else {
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

      const fetchedParts =
        typeof (tx as any).cuttingListItem?.findMany === 'function'
          ? await tx.cuttingListItem.findMany({
              where: { productionOrderId: dto.productionOrderId },
            })
          : undefined;
      const allParts: any[] = Array.isArray(fetchedParts) ? fetchedParts : [];

      const hasAnyDefect = allParts.some((pt) => {
        if (Array.isArray(pt.pieceStatuses) && pt.pieceStatuses.length > 0) {
          return (pt.pieceStatuses as any[]).some(
            (p) =>
              p.status === 'DEFECT_REPORTED' ||
              p.status === 'REWORK' ||
              p.status === 'MANAGER_REVIEW',
          );
        }
        return (
          pt.status === 'DEFECT_REPORTED' ||
          pt.status === 'REWORK' ||
          pt.status === 'MANAGER_REVIEW'
        );
      });

      const routeOrder = route.length > 0 ? route : [...WORKSHOP_STATION_ORDER];
      const stationRank = (st: string | null | undefined) => {
        const norm = normalizeStationCode(st);
        const idx = routeOrder.indexOf(norm);
        if (idx >= 0) return idx;
        const globalIdx = WORKSHOP_STATION_ORDER.indexOf(norm);
        return globalIdx >= 0 ? routeOrder.length + globalIdx : Number.MAX_SAFE_INTEGER;
      };

      let totalPieceSteps = 0;
      let completedPieceSteps = 0;
      let earliestActiveStation: string | null = null;
      let earliestRank = Number.MAX_SAFE_INTEGER;

      for (const pt of allParts) {
        const q = Math.max(1, pt.quantity || 1);
        const ptResolved = resolvePieceRoute(route, pt);
        const ptRoute = ptResolved.route.length > 0 ? ptResolved.route : routeOrder;
        if (Array.isArray(pt.pieceStatuses) && pt.pieceStatuses.length > 0) {
          for (const p of pt.pieceStatuses as any[]) {
            const stKey = String(p.status || '').trim().toUpperCase();
            if (stKey === 'SCRAPPED' && (p.supersededByRemake === true || p.replacedByPieceBarcode)) {
              continue;
            }
            totalPieceSteps += ptRoute.length;
            if (stKey === 'CONSUMED_IN_ASSEMBLY') {
              completedPieceSteps += ptRoute.length;
              continue;
            }
            const passedCount = ptRoute.filter((st) =>
              hasPiecePassedStation(route, pt, p, st),
            ).length;
            completedPieceSteps += passedCount;

            const st = normalizeStationCode(p.currentStationCode || pt.currentStationCode);
            if (st && st !== 'READY_FOR_DELIVERY' && st !== 'DELIVERED') {
              const rank = stationRank(st);
              if (rank < earliestRank) {
                earliestRank = rank;
                earliestActiveStation = st;
              }
            }
          }
        } else {
          totalPieceSteps += q * ptRoute.length;
          const passedCount = ptRoute.filter((st) =>
            hasPiecePassedStation(route, pt, pt, st),
          ).length;
          completedPieceSteps += passedCount * q;

          const st = normalizeStationCode(pt.currentStationCode);
          if (st && st !== 'READY_FOR_DELIVERY' && st !== 'DELIVERED') {
            const rank = stationRank(st);
            if (rank < earliestRank) {
              earliestRank = rank;
              earliestActiveStation = st;
            }
          }
        }
      }

      const realPieceProgress =
        totalPieceSteps > 0
          ? Math.min(100, Math.max(0, Math.round((completedPieceSteps / totalPieceSteps) * 100)))
          : Number(order.progressPercent || 0);

      if (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED') {
        const anyRemainingAtFromStation = allParts.some((pt) => {
          if (Array.isArray(pt.pieceStatuses) && pt.pieceStatuses.length > 0) {
            return (pt.pieceStatuses as any[]).some((p) => {
              const stKey = String(p.status || '').trim().toUpperCase();
              if (stKey === 'SCRAPPED' && (p.supersededByRemake === true || p.replacedByPieceBarcode)) {
                return false;
              }
              return normalizeStationCode(p.currentStationCode) === fromStation;
            });
          }
          return normalizeStationCode(pt.currentStationCode) === fromStation;
        });
        const now = new Date();
        const baseActual = Number(state.actualMinutes ?? order.actualMinutes ?? 0) || 0;
        const prevStart =
          state.currentStationStartedAt ??
          order.currentStationStartedAt ??
          state.startDate ??
          order.startDate;
        const elapsedMinutes =
          !hasAnyDefect && !anyRemainingAtFromStation && prevStart
            ? Math.max(0, (now.getTime() - new Date(prevStart).getTime()) / 60000)
            : 0;
        const nextActualMinutes = Math.round((baseActual + elapsedMinutes) * 100) / 100;

        const nextOrderStage = anyRemainingAtFromStation
          ? (earliestActiveStation ??
              normalizeStationCode(state.currentStage || order.currentStage) ??
              fromStation)
          : (earliestActiveStation ?? toStation);

        await tx.productionOrder.update({
          where: { id: dto.productionOrderId },
          data: {
            currentStage: nextOrderStage,
            progressPercent:
              allParts.length > 0
                ? realPieceProgress
                : Math.max(order.progressPercent, realPieceProgress),
            ...(!hasAnyDefect &&
            !anyRemainingAtFromStation &&
            !(
              disposition === 'REWORK_ACCEPTED' &&
              Boolean(state.currentStationStartedAt ?? order.currentStationStartedAt)
            )
              ? { currentStationStartedAt: now }
              : {}),
            ...(elapsedMinutes > 0 ? { actualMinutes: nextActualMinutes } : {}),
            isDelayed: hasAnyDefect,
          },
        });
      } else {
        const fallbackStage = normalizeStationCode(state.currentStage || order.currentStage);
        const rolledBackStage =
          earliestActiveStation ??
          (toStation && fallbackStage && stationRank(toStation) < stationRank(fallbackStage)
            ? toStation
            : fallbackStage) ??
          toStation ??
          fromStation;

        await tx.productionOrder.update({
          where: { id: dto.productionOrderId },
          data: {
            currentStage: rolledBackStage,
            ...(allParts.length > 0 ? { progressPercent: realPieceProgress } : {}),
            isDelayed: true,
          },
        });
      }

      if (effectiveStatus === "ACCEPTED" || disposition === "REWORK_ACCEPTED") {
        await this.notifyStationAssignment(tx, order, toStation);
      } else {
        // اطلاع‌رسانی فوری به مدیران یا ایستگاه مرحله قبل در صورت ارجاع کیفی یا برگشت قطعه
        try {
          if ((tx as any).user?.findMany && (tx as any).staffNotification?.createMany) {
            const managers = await tx.user.findMany({
              where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
              select: { id: true },
            });
            const recipients = new Set<string>(managers.map((m: any) => String(m.id)));
            if (toStation && toStation !== fromStation) {
              const targetWs = activeWorkstations.find(
                (w) => normalizeStationCode(w.code) === toStation,
              );
              if (targetWs?.assignedUserId) recipients.add(targetWs.assignedUserId);
            }
            if (recipients.size > 0) {
              const isEscalation =
                effectiveStatus === 'MANAGER_REVIEW' ||
                disposition === 'ESCALATED_TO_MANAGER';
              await (tx as any).staffNotification.createMany({
                data: Array.from(recipients).map((uid) => ({
                  recipientId: uid,
                  type: 'ALERT',
                  title: isEscalation
                    ? `ارجاع کنترل کیفی به مدیر • سفارش ${order.code}`
                    : `برگشت قطعه به مرحله ${toStation} • سفارش ${order.code}`,
                  message: `${part?.partName || 'قطعه'} (نسخه ${pieceIndex}) توسط ${operatorName}: ${dto.defectReason || 'نقص کیفی'}${dto.defectNotes ? ` — ${dto.defectNotes}` : ''}`,
                  linkUrl: '/admin/control-center',
                })),
              });
            }
          }
        } catch {
          // Best-effort notification
        }
      }

      if (
        dto.parentPieceBarcode &&
        dto.partId &&
        lockedPart &&
        lockedPart.partKind !== 'SUB_ASSEMBLY' &&
        fromStation === 'ASSM' &&
        (effectiveStatus === 'ACCEPTED' || disposition === 'REWORK_ACCEPTED')
      ) {
        const childBarcode = resolvePieceBarcode(lockedPart, pieceIndex);
        await this.bindChildPieceInTx(tx, {
          productionOrderId: dto.productionOrderId,
          parentPieceBarcode: dto.parentPieceBarcode,
          childPieceBarcode: childBarcode,
          slotId: dto.slotId,
          bindingMode: dto.bindingMode,
          operatorName,
        });
      }

      return handoverLog;
  }

  // ───────────────────────── زیرمجموعه فیزیکی (SUB_ASSEMBLY)، همزمانی اسکن و ضایعات پیش/پس از مونتاژ ─────────────────────────
  private getAssemblySpec(item: { designSnapshot?: unknown }): {
    bindingMode: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
    requiredChildrenCount?: number;
    allowedChildItemIds?: string[];
    allowedPartNames?: string[];
    slots: Array<{
      slotId: string;
      bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
      expectedChildBarcode?: string | null;
      expectedChildItemId?: string | null;
      partName?: string | null;
    }>;
  } {
    const snap =
      item.designSnapshot && typeof item.designSnapshot === 'object' && !Array.isArray(item.designSnapshot)
        ? (item.designSnapshot as Record<string, unknown>)
        : {};
    const raw =
      snap.assemblySpec && typeof snap.assemblySpec === 'object' && !Array.isArray(snap.assemblySpec)
        ? (snap.assemblySpec as Record<string, unknown>)
        : {};
    const bindingMode =
      raw.bindingMode === 'DYNAMIC_POOL_BINDING'
        ? 'DYNAMIC_POOL_BINDING'
        : 'STRICT_SLOT_BINDING';
    const slots = Array.isArray(raw.slots)
      ? raw.slots
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s) => ({
            slotId: String(s.slotId || '').trim(),
            bindingMode:
              s.bindingMode === 'DYNAMIC_POOL_BINDING'
                ? ('DYNAMIC_POOL_BINDING' as const)
                : s.bindingMode === 'STRICT_SLOT_BINDING'
                  ? ('STRICT_SLOT_BINDING' as const)
                  : undefined,
            expectedChildBarcode:
              typeof s.expectedChildBarcode === 'string' && s.expectedChildBarcode.trim()
                ? s.expectedChildBarcode.trim()
                : typeof s.childPieceBarcode === 'string' && s.childPieceBarcode.trim()
                  ? s.childPieceBarcode.trim()
                  : null,
            expectedChildItemId:
              typeof s.expectedChildItemId === 'string' && s.expectedChildItemId.trim()
                ? s.expectedChildItemId.trim()
                : null,
            partName:
              typeof s.partName === 'string' && s.partName.trim() ? s.partName.trim() : null,
          }))
          .filter((s) => Boolean(s.slotId))
      : [];
    const requiredChildrenCount =
      typeof raw.requiredChildrenCount === 'number' && Number.isFinite(raw.requiredChildrenCount) && raw.requiredChildrenCount > 0
        ? Math.floor(raw.requiredChildrenCount)
        : undefined;
    const allowedChildItemIds = Array.isArray(raw.allowedChildItemIds)
      ? raw.allowedChildItemIds.map((v) => String(v || '').trim()).filter(Boolean)
      : undefined;
    const allowedPartNames = Array.isArray(raw.allowedPartNames)
      ? raw.allowedPartNames.map((v) => String(v || '').trim()).filter(Boolean)
      : undefined;

    return {
      bindingMode,
      requiredChildrenCount,
      allowedChildItemIds,
      allowedPartNames,
      slots,
    };
  }

  private async seedInitialAssemblyBindingsInTx(
    tx: Prisma.TransactionClient,
    productionOrderId: string,
    items: any[],
  ) {
    const anyTx = tx as any;
    if (!anyTx.assemblyPieceBinding?.create) return;
    for (const item of items || []) {
      if (!item || item.partKind !== 'SUB_ASSEMBLY') continue;
      const spec = this.getAssemblySpec(item);
      if (spec.slots.length === 0) continue;
      const qty = Math.max(1, Number(item.quantity) || 1);
      const pieceEntries = Array.isArray(item.pieceStatuses) && item.pieceStatuses.length > 0
        ? (item.pieceStatuses as any[])
        : Array.from({ length: qty }, (_, idx) => ({
            index: idx + 1,
            pieceBarcode: resolvePieceBarcode(item, idx + 1),
          }));

      for (const piece of pieceEntries) {
        const parentIndex = Number(piece.index) || 1;
        const parentBarcode = String(
          piece.pieceBarcode || resolvePieceBarcode(item, parentIndex),
        );
        for (const slot of spec.slots) {
          await anyTx.assemblyPieceBinding.create({
            data: {
              productionOrderId,
              parentItemId: item.id,
              parentPieceIndex: parentIndex,
              parentPieceBarcode: parentBarcode,
              childPieceBarcode: slot.expectedChildBarcode ?? null,
              bindingMode: slot.bindingMode ?? spec.bindingMode,
              slotId: slot.slotId,
              status: 'RESERVED',
            },
          });
        }
      }
    }
  }

  private normalizePieceStatusesForItem(item: any): any[] {
    if (Array.isArray(item?.pieceStatuses) && item.pieceStatuses.length > 0) {
      return JSON.parse(JSON.stringify(item.pieceStatuses));
    }
    const qty = Math.max(1, Number(item?.quantity) || 1);
    return Array.from({ length: qty }, (_, idx) => ({
      index: idx + 1,
      pieceBarcode: resolvePieceBarcode(item, idx + 1),
      currentStationCode: item?.currentStationCode || 'SAW',
      status: item?.status || 'PENDING',
      completedStations: Array.isArray(item?.completedStations) ? [...item.completedStations] : [],
      updatedAt: new Date().toISOString(),
    }));
  }

  private findPieceMatchInItems(
    items: any[],
    pieceBarcode: string,
  ): { item: any; pieceIndex: number; pieces: any[]; piece: any } | null {
    const normalizedTarget = String(pieceBarcode || '').trim();
    if (!normalizedTarget) return null;
    for (const item of items) {
      const pieces = this.normalizePieceStatusesForItem(item);
      for (const piece of pieces) {
        const candidate = String(
          piece?.pieceBarcode || resolvePieceBarcode(item, Number(piece?.index) || 1),
        ).trim();
        if (candidate === normalizedTarget) {
          return {
            item,
            pieceIndex: Number(piece?.index) || 1,
            pieces,
            piece,
          };
        }
      }
    }
    return null;
  }

  private async lockCuttingItemsForUpdateInTx(
    tx: Prisma.TransactionClient,
    itemIds: string[],
  ): Promise<Map<string, any>> {
    const uniqueIds = Array.from(new Set(itemIds.filter(Boolean))).sort();
    const lockedMap = new Map<string, any>();
    for (const id of uniqueIds) {
      if (typeof (tx as any).$queryRaw === 'function') {
        const rows = await tx.$queryRaw<any[]>`SELECT * FROM "CuttingListItem" WHERE id = ${id} FOR UPDATE`;
        if (Array.isArray(rows) && rows[0]) {
          lockedMap.set(id, rows[0]);
          continue;
        }
      }
      const fallback = await tx.cuttingListItem.findUnique({ where: { id } });
      if (fallback) lockedMap.set(id, fallback);
    }
    return lockedMap;
  }

  private async evaluateAssemblyReadinessInTx(
    tx: Prisma.TransactionClient,
    parentItem: any,
    parentPieceBarcode: string,
  ): Promise<{
    ready: boolean;
    consumedCount: number;
    reservedCount: number;
    requiredCount: number;
  }> {
    const anyTx = tx as any;
    const spec = this.getAssemblySpec(parentItem);
    const activeBindings: any[] = anyTx.assemblyPieceBinding?.findMany
      ? await anyTx.assemblyPieceBinding.findMany({
          where: {
            parentPieceBarcode,
            status: { in: ['RESERVED', 'CONSUMED_IN_ASSEMBLY'] },
          },
        })
      : [];

    const consumedBindings = activeBindings.filter(
      (b) => b.status === 'CONSUMED_IN_ASSEMBLY',
    );
    const reservedBindings = activeBindings.filter((b) => b.status === 'RESERVED');
    const consumedCount = consumedBindings.length;
    const reservedCount = reservedBindings.length;

    if (spec.slots.length > 0) {
      const consumedSlotIds = new Set(
        consumedBindings.map((b) => String(b.slotId || '').trim()).filter(Boolean),
      );
      const allSlotsConsumed = spec.slots.every((s) => consumedSlotIds.has(s.slotId));
      return {
        ready: allSlotsConsumed && reservedCount === 0,
        consumedCount,
        reservedCount,
        requiredCount: spec.slots.length,
      };
    }

    const requiredCount = spec.requiredChildrenCount ?? Math.max(1, activeBindings.length);
    return {
      ready: consumedCount >= requiredCount && reservedCount === 0,
      consumedCount,
      reservedCount,
      requiredCount,
    };
  }

  private async spawnReplacementCuttingItemInTx(
    tx: Prisma.TransactionClient,
    order: { id: string; code: string; customRoute?: string[] | null },
    sourceItem: any,
    oldPieceBarcode: string,
    opts?: {
      replacesPieceBarcode?: string;
      overrideAssemblySpec?: Record<string, unknown>;
    },
  ): Promise<{ item: any; pieceBarcode: string; initialStation: string }> {
    let alloc:
      | {
          rowBarcode: string;
          orderCode: string;
          pieceStartSeq: number;
          pieceEndSeq: number;
          pieceBarcodes: string[];
        }
      | undefined;
    let rowBarcode: string;

    if (isNewOrderCode(order.code)) {
      const [allocated] = await this.allocateOrderPiecesAndRows(tx, order, [1]);
      alloc = allocated;
      rowBarcode = allocated.rowBarcode;
    } else {
      const [partCode] = await this.allocatePartCodes(tx, 1);
      rowBarcode = partCode;
    }

    const piecesArr = Array.isArray(sourceItem.pieceStatuses) ? sourceItem.pieceStatuses : [];
    const firstPieceMeta = piecesArr.find((p: any) => p?.pieceBarcode === oldPieceBarcode) || piecesArr[0] || {};
    const inheritedCustomWorkflowSteps =
      Array.isArray(sourceItem.customWorkflowSteps) && sourceItem.customWorkflowSteps.length > 0
        ? sourceItem.customWorkflowSteps
        : Array.isArray(firstPieceMeta.customWorkflowSteps) && firstPieceMeta.customWorkflowSteps.length > 0
          ? firstPieceMeta.customWorkflowSteps
          : undefined;
    const inheritedRequiresCnc =
      typeof sourceItem.requiresCnc === 'boolean'
        ? sourceItem.requiresCnc
        : typeof firstPieceMeta.requiresCnc === 'boolean'
          ? firstPieceMeta.requiresCnc
          : undefined;
    const inheritedPreserveOrder =
      typeof sourceItem.preserveExplicitOrder === 'boolean'
        ? sourceItem.preserveExplicitOrder
        : typeof firstPieceMeta.preserveExplicitOrder === 'boolean'
          ? firstPieceMeta.preserveExplicitOrder
          : undefined;

    const baseSnapshot =
      sourceItem.designSnapshot &&
      typeof sourceItem.designSnapshot === 'object' &&
      !Array.isArray(sourceItem.designSnapshot)
        ? JSON.parse(JSON.stringify(sourceItem.designSnapshot))
        : undefined;

    const routeInput = {
      ...sourceItem,
      ...(inheritedCustomWorkflowSteps ? { customWorkflowSteps: inheritedCustomWorkflowSteps } : {}),
      ...(inheritedRequiresCnc !== undefined ? { requiresCnc: inheritedRequiresCnc } : {}),
      ...(inheritedPreserveOrder !== undefined
        ? { preserveExplicitOrder: inheritedPreserveOrder }
        : {}),
      ...(firstPieceMeta.routeProfile ? { routeProfile: firstPieceMeta.routeProfile } : {}),
      designSnapshot: baseSnapshot,
    };

    const initialStation = getPieceInitialStation(order.customRoute || [], routeInput);

    const rowData = this.buildCuttingRow(
      {
        partName: sourceItem.partName,
        materialType: sourceItem.materialType,
        lengthMm: Number(sourceItem.lengthMm),
        widthMm: Number(sourceItem.widthMm),
        thicknessMm: sourceItem.thicknessMm ? Number(sourceItem.thicknessMm) : 16,
        quantity: 1,
        grainDirection: sourceItem.grainDirection || 'NONE',
        edgeL1: sourceItem.edgeL1 ?? undefined,
        edgeL2: sourceItem.edgeL2 ?? undefined,
        edgeW1: sourceItem.edgeW1 ?? undefined,
        edgeW2: sourceItem.edgeW2 ?? undefined,
        notes: sourceItem.notes ?? undefined,
        designSnapshot: baseSnapshot,
        ...(inheritedCustomWorkflowSteps ? { customWorkflowSteps: inheritedCustomWorkflowSteps } : {}),
        ...(inheritedRequiresCnc !== undefined ? { requiresCnc: inheritedRequiresCnc } : {}),
        ...(inheritedPreserveOrder !== undefined
          ? { preserveExplicitOrder: inheritedPreserveOrder }
          : {}),
        ...(firstPieceMeta.routeProfile ? { routeProfile: firstPieceMeta.routeProfile } : {}),
        partKind: sourceItem.partKind === 'SUB_ASSEMBLY' ? 'SUB_ASSEMBLY' : 'COMPONENT',
        materialRole: sourceItem.materialRole ?? undefined,
        sheetNestable:
          typeof sourceItem.sheetNestable === 'boolean' ? sourceItem.sheetNestable : undefined,
        materialCostExempt:
          typeof sourceItem.materialCostExempt === 'boolean'
            ? sourceItem.materialCostExempt
            : undefined,
        replacesPieceBarcode: opts?.replacesPieceBarcode ?? oldPieceBarcode,
        ...(opts?.overrideAssemblySpec ? { assemblySpec: opts.overrideAssemblySpec } : {}),
      } as any,
      rowBarcode,
      initialStation,
      alloc,
      order.customRoute || [],
    );

    const createdItem = await tx.cuttingListItem.create({
      data: {
        productionOrderId: order.id,
        ...rowData,
      },
    });
    const pieceStatuses = this.normalizePieceStatusesForItem(createdItem);
    const replacementPieceBarcode = String(
      pieceStatuses[0]?.pieceBarcode || resolvePieceBarcode(createdItem, 1),
    );
    return {
      item: createdItem,
      pieceBarcode: replacementPieceBarcode,
      initialStation: initialStation || 'SAW',
    };
  }

  private async bindChildPieceInTx(
    tx: Prisma.TransactionClient,
    params: {
      productionOrderId?: string;
      parentPieceBarcode: string;
      childPieceBarcode: string;
      slotId?: string;
      bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
      operatorName?: string;
    },
  ) {
    const anyTx = tx as any;
    const parentBarcode = String(params.parentPieceBarcode || '').trim();
    const childBarcode = String(params.childPieceBarcode || '').trim();
    if (!parentBarcode || !childBarcode) {
      throw new BadRequestException('بارکد قطعه والد و قطعه فرزند الزامی است.');
    }
    if (parentBarcode === childBarcode) {
      throw new BadRequestException('قطعه نمی‌تواند به خودش متصل شود.');
    }

    const candidateItems = await tx.cuttingListItem.findMany({
      where: params.productionOrderId
        ? { productionOrderId: params.productionOrderId }
        : undefined,
    });

    const parentMatchInit = this.findPieceMatchInItems(candidateItems, parentBarcode);
    if (!parentMatchInit) {
      throw new NotFoundException(`زیرمجموعه با بارکد «${parentBarcode}» یافت نشد.`);
    }
    const orderItems = candidateItems.filter(
      (it) => it.productionOrderId === parentMatchInit.item.productionOrderId,
    );
    const childMatchInit = this.findPieceMatchInItems(orderItems, childBarcode);
    if (!childMatchInit) {
      throw new NotFoundException(`قطعه فرزند با بارکد «${childBarcode}» در این سفارش یافت نشد.`);
    }

    // قفل ردیف‌های والد و فرزند به ترتیب یکنواخت شناسه برای جلوگیری از بن‌بست (Deadlock)
    const lockedMap = await this.lockCuttingItemsForUpdateInTx(tx, [
      parentMatchInit.item.id,
      childMatchInit.item.id,
    ]);
    const lockedParentItem = lockedMap.get(parentMatchInit.item.id) ?? parentMatchInit.item;
    const lockedChildItem = lockedMap.get(childMatchInit.item.id) ?? childMatchInit.item;

    if (lockedParentItem.partKind !== 'SUB_ASSEMBLY') {
      throw new BadRequestException({
        error: 'PARENT_NOT_SUB_ASSEMBLY',
        message: 'قطعه مقصد از نوع زیرمجموعه (SUB_ASSEMBLY) نیست.',
      });
    }

    const parentPieces = this.normalizePieceStatusesForItem(lockedParentItem);
    const parentPiece = parentPieces.find((p) => p.index === parentMatchInit.pieceIndex) ?? parentPieces[0];
    const childPieces = this.normalizePieceStatusesForItem(lockedChildItem);
    const childPiece = childPieces.find((p) => p.index === childMatchInit.pieceIndex) ?? childPieces[0];

    const childStatusUpper = String(childPiece?.status || '').trim().toUpperCase();
    if (childStatusUpper === 'SCRAPPED' || childPiece?.supersededByRemake) {
      throw new BadRequestException({
        error: 'SCRAPPED_PIECE_CANNOT_BE_BOUND',
        message: 'قطعه اسقاط‌شده نمی‌تواند در مونتاژ مصرف شود.',
      });
    }

    const activeChildBindings: any[] = anyTx.assemblyPieceBinding?.findMany
      ? await anyTx.assemblyPieceBinding.findMany({
          where: {
            childPieceBarcode: childBarcode,
            status: { in: ['RESERVED', 'CONSUMED_IN_ASSEMBLY'] },
          },
        })
      : [];

    const existingConsumedChild = activeChildBindings.find(
      (b) => b.status === 'CONSUMED_IN_ASSEMBLY',
    );
    if (existingConsumedChild) {
      if (
        existingConsumedChild.parentPieceBarcode === parentBarcode &&
        (!params.slotId || !existingConsumedChild.slotId || existingConsumedChild.slotId === params.slotId)
      ) {
        const readiness = await this.evaluateAssemblyReadinessInTx(tx, lockedParentItem, parentBarcode);
        return {
          idempotent: true,
          binding: existingConsumedChild,
          parentPieceBarcode: parentBarcode,
          parentStatus: parentPiece.status,
          childPieceBarcode: childBarcode,
          childStatus: childPiece.status,
          parentAssemblyBarcode: childPiece.parentAssemblyBarcode ?? parentBarcode,
          consumedCount: readiness.consumedCount,
          requiredCount: readiness.requiredCount,
        };
      }
      throw new ConflictException({
        error: 'PIECE_ALREADY_BOUND_TO_ASSEMBLY',
        message: 'این قطعه فیزیکی قبلاً در یک زیرمجموعه دیگر مصرف شده است.',
      });
    }

    if (childStatusUpper === 'CONSUMED_IN_ASSEMBLY') {
      if (childPiece.parentAssemblyBarcode === parentBarcode) {
        const readiness = await this.evaluateAssemblyReadinessInTx(tx, lockedParentItem, parentBarcode);
        return {
          idempotent: true,
          binding: activeChildBindings[0] ?? null,
          parentPieceBarcode: parentBarcode,
          parentStatus: parentPiece.status,
          childPieceBarcode: childBarcode,
          childStatus: childPiece.status,
          parentAssemblyBarcode: parentBarcode,
          consumedCount: readiness.consumedCount,
          requiredCount: readiness.requiredCount,
        };
      }
      throw new ConflictException({
        error: 'PIECE_ALREADY_BOUND_TO_ASSEMBLY',
        message: 'این قطعه فیزیکی قبلاً در یک زیرمجموعه دیگر مصرف شده است.',
      });
    }

    const spec = this.getAssemblySpec(lockedParentItem);
    const bindingMode = params.bindingMode ?? spec.bindingMode;
    const now = new Date();
    const nowIso = now.toISOString();
    let savedBinding: any = null;

    const handleBindingWrite = async (fn: () => Promise<any>) => {
      try {
        return await fn();
      } catch (err: any) {
        const code = err?.code || err?.meta?.code;
        if (code === 'P2002' || /unique constraint/i.test(String(err?.message || ''))) {
          throw new ConflictException({
            error: 'PIECE_ALREADY_BOUND_TO_ASSEMBLY',
            message: 'این قطعه فیزیکی یا اسلات در تراکنش همزمان به زیرمجموعه دیگری اختصاص یافته است.',
          });
        }
        throw err;
      }
    };

    const parentBindings: any[] = anyTx.assemblyPieceBinding?.findMany
      ? await anyTx.assemblyPieceBinding.findMany({
          where: {
            parentPieceBarcode: parentBarcode,
            status: { in: ['RESERVED', 'CONSUMED_IN_ASSEMBLY'] },
          },
        })
      : [];

    if (bindingMode === 'STRICT_SLOT_BINDING') {
      let targetSlotId = params.slotId ? String(params.slotId).trim() : '';
      let matchedReserved = parentBindings.find(
        (b) =>
          b.status === 'RESERVED' &&
          (!targetSlotId || b.slotId === targetSlotId) &&
          (b.childPieceBarcode === childBarcode || !b.childPieceBarcode),
      );

      if (!targetSlotId && !matchedReserved && spec.slots.length > 0) {
        const consumedSlots = new Set(
          parentBindings.filter((b) => b.status === 'CONSUMED_IN_ASSEMBLY').map((b) => b.slotId),
        );
        const freeSpecSlot = spec.slots.find(
          (s) =>
            !consumedSlots.has(s.slotId) &&
            (s.expectedChildBarcode === childBarcode ||
              (!s.expectedChildBarcode &&
                (!s.expectedChildItemId || s.expectedChildItemId === lockedChildItem.id) &&
                (!s.partName || s.partName === lockedChildItem.partName))),
        );
        if (freeSpecSlot) targetSlotId = freeSpecSlot.slotId;
      } else if (matchedReserved?.slotId && !targetSlotId) {
        targetSlotId = matchedReserved.slotId;
      }

      if (targetSlotId) {
        const slotConflict = parentBindings.find(
          (b) => b.slotId === targetSlotId && b.status === 'CONSUMED_IN_ASSEMBLY',
        );
        if (slotConflict) {
          if (slotConflict.childPieceBarcode === childBarcode) {
            const readiness = await this.evaluateAssemblyReadinessInTx(tx, lockedParentItem, parentBarcode);
            return {
              idempotent: true,
              binding: slotConflict,
              parentPieceBarcode: parentBarcode,
              parentStatus: parentPiece.status,
              childPieceBarcode: childBarcode,
              childStatus: childPiece.status,
              parentAssemblyBarcode: parentBarcode,
              consumedCount: readiness.consumedCount,
              requiredCount: readiness.requiredCount,
            };
          }
          throw new ConflictException({
            error: 'ASSEMBLY_SLOT_ALREADY_OCCUPIED',
            message: `اسلات «${targetSlotId}» قبلاً با قطعه دیگری پر شده است.`,
          });
        }
        const reservedOnSlot = parentBindings.find(
          (b) => b.slotId === targetSlotId && b.status === 'RESERVED',
        );
        if (reservedOnSlot?.childPieceBarcode && reservedOnSlot.childPieceBarcode !== childBarcode) {
          throw new BadRequestException({
            error: 'STRICT_SLOT_BARCODE_MISMATCH',
            message: `اسلات «${targetSlotId}» به بارکد «${reservedOnSlot.childPieceBarcode}» اختصاص دارد، نه «${childBarcode}».`,
          });
        }
        matchedReserved = reservedOnSlot ?? matchedReserved;
      }

      if (!matchedReserved && spec.slots.length > 0 && !targetSlotId) {
        throw new BadRequestException({
          error: 'STRICT_SLOT_REQUIRED_OR_MISMATCH',
          message: 'قطعه با هیچ‌یک از اسلات‌های باز زیرمجموعه منطبق نیست.',
        });
      }

      const reservedElsewhere = activeChildBindings.find(
        (b) => b.status === 'RESERVED' && b.parentPieceBarcode !== parentBarcode,
      );
      if (reservedElsewhere) {
        throw new ConflictException({
          error: 'PIECE_ALREADY_BOUND_TO_ASSEMBLY',
          message: 'این قطعه قبلاً برای زیرمجموعه دیگری رزرو شده است.',
        });
      }

      if (matchedReserved && anyTx.assemblyPieceBinding?.update) {
        savedBinding = await handleBindingWrite(() =>
          anyTx.assemblyPieceBinding.update({
            where: { id: matchedReserved.id },
            data: {
              childItemId: lockedChildItem.id,
              childPieceIndex: childMatchInit.pieceIndex,
              childPieceBarcode: childBarcode,
              bindingMode: 'STRICT_SLOT_BINDING',
              status: 'CONSUMED_IN_ASSEMBLY',
              boundAt: now,
            },
          }),
        );
      } else if (anyTx.assemblyPieceBinding?.create) {
        savedBinding = await handleBindingWrite(() =>
          anyTx.assemblyPieceBinding.create({
            data: {
              productionOrderId: lockedParentItem.productionOrderId,
              parentItemId: lockedParentItem.id,
              parentPieceIndex: parentMatchInit.pieceIndex,
              parentPieceBarcode: parentBarcode,
              childItemId: lockedChildItem.id,
              childPieceIndex: childMatchInit.pieceIndex,
              childPieceBarcode: childBarcode,
              bindingMode: 'STRICT_SLOT_BINDING',
              slotId: targetSlotId || null,
              status: 'CONSUMED_IN_ASSEMBLY',
              boundAt: now,
            },
          }),
        );
      }
    } else {
      // DYNAMIC_POOL_BINDING
      const reservedForOther = activeChildBindings.find(
        (b) => b.status === 'RESERVED' && b.parentPieceBarcode !== parentBarcode,
      );
      if (reservedForOther) {
        throw new ConflictException({
          error: 'PIECE_ALREADY_BOUND_TO_ASSEMBLY',
          message: 'این قطعه قبلاً برای زیرمجموعه دیگری رزرو شده است.',
        });
      }
      if (
        spec.allowedChildItemIds &&
        spec.allowedChildItemIds.length > 0 &&
        !spec.allowedChildItemIds.includes(lockedChildItem.id)
      ) {
        throw new BadRequestException({
          error: 'CHILD_NOT_IN_ASSEMBLY_POOL',
          message: 'این قطعه جزو قطعات مجاز این زیرمجموعه نیست.',
        });
      }
      if (
        spec.allowedPartNames &&
        spec.allowedPartNames.length > 0 &&
        !spec.allowedPartNames.includes(lockedChildItem.partName)
      ) {
        throw new BadRequestException({
          error: 'CHILD_NOT_IN_ASSEMBLY_POOL',
          message: 'نام قطعه با مشخصات استخر مونتاژ این زیرمجموعه مطابقت ندارد.',
        });
      }

      const matchedReservedForParent = activeChildBindings.find(
        (b) => b.status === 'RESERVED' && b.parentPieceBarcode === parentBarcode,
      );
      if (matchedReservedForParent && anyTx.assemblyPieceBinding?.update) {
        savedBinding = await handleBindingWrite(() =>
          anyTx.assemblyPieceBinding.update({
            where: { id: matchedReservedForParent.id },
            data: {
              childItemId: lockedChildItem.id,
              childPieceIndex: childMatchInit.pieceIndex,
              childPieceBarcode: childBarcode,
              bindingMode: 'DYNAMIC_POOL_BINDING',
              ...(params.slotId ? { slotId: params.slotId } : {}),
              status: 'CONSUMED_IN_ASSEMBLY',
              boundAt: now,
            },
          }),
        );
      } else if (anyTx.assemblyPieceBinding?.create) {
        savedBinding = await handleBindingWrite(() =>
          anyTx.assemblyPieceBinding.create({
            data: {
              productionOrderId: lockedParentItem.productionOrderId,
              parentItemId: lockedParentItem.id,
              parentPieceIndex: parentMatchInit.pieceIndex,
              parentPieceBarcode: parentBarcode,
              childItemId: lockedChildItem.id,
              childPieceIndex: childMatchInit.pieceIndex,
              childPieceBarcode: childBarcode,
              bindingMode: 'DYNAMIC_POOL_BINDING',
              slotId: params.slotId || null,
              status: 'CONSUMED_IN_ASSEMBLY',
              boundAt: now,
            },
          }),
        );
      }
    }

    // قطعه فرزند به وضعیت پایانی CONSUMED_IN_ASSEMBLY و ثبت دائمی بارکد والد می‌رود
    childPiece.status = 'CONSUMED_IN_ASSEMBLY';
    childPiece.currentStationCode = 'ASSM';
    childPiece.parentAssemblyBarcode = parentBarcode;
    childPiece.completedStations = Array.from(
      new Set([...(Array.isArray(childPiece.completedStations) ? childPiece.completedStations : []), 'ASSM']),
    );
    childPiece.updatedAt = nowIso;

    const allNonScrappedChildrenConsumed = childPieces.every((p) => {
      const s = String(p.status || '').toUpperCase();
      return s === 'CONSUMED_IN_ASSEMBLY' || s === 'SCRAPPED';
    });

    await tx.cuttingListItem.update({
      where: { id: lockedChildItem.id },
      data: {
        pieceStatuses: childPieces,
        ...(allNonScrappedChildrenConsumed
          ? {
              status: 'CONSUMED_IN_ASSEMBLY',
              currentStationCode: 'ASSM',
              isAssembled: true,
              completedStations: Array.from(
                new Set([
                  ...(Array.isArray(lockedChildItem.completedStations)
                    ? lockedChildItem.completedStations
                    : []),
                  'ASSM',
                ]),
              ),
            }
          : {}),
      },
    });

    const readiness = await this.evaluateAssemblyReadinessInTx(tx, lockedParentItem, parentBarcode);
    if (readiness.ready) {
      parentPiece.status = 'ASSEMBLED';
      parentPiece.currentStationCode = 'ASSM';
      parentPiece.completedStations = Array.from(
        new Set([...(Array.isArray(parentPiece.completedStations) ? parentPiece.completedStations : []), 'ASSM']),
      );
      parentPiece.updatedAt = nowIso;

      const allParentPiecesAssembled = parentPieces.every((p) => {
        const s = String(p.status || '').toUpperCase();
        return s === 'ASSEMBLED' || s === 'ACCEPTED' || s === 'COMPLETED';
      });
      await tx.cuttingListItem.update({
        where: { id: lockedParentItem.id },
        data: {
          pieceStatuses: parentPieces,
          ...(allParentPiecesAssembled
            ? {
                status: 'ASSEMBLED',
                currentStationCode: 'ASSM',
                isAssembled: true,
                completedStations: Array.from(
                  new Set([
                    ...(Array.isArray(lockedParentItem.completedStations)
                      ? lockedParentItem.completedStations
                      : []),
                    'ASSM',
                  ]),
                ),
              }
            : {}),
        },
      });
    }

    if (anyTx.productionScanLog?.create) {
      await anyTx.productionScanLog.create({
        data: {
          productionOrderId: lockedParentItem.productionOrderId,
          stationCode: 'ASSM',
          operatorName: params.operatorName || 'هویت ثبت‌نشده',
          barcode: childBarcode,
          action: 'ASSEMBLY_PIECE_BOUND',
          isSuccess: true,
          message: `قطعه ${childBarcode} به زیرمجموعه ${parentBarcode} متصل و مصرف شد (${readiness.consumedCount}/${readiness.requiredCount}).`,
        },
      });
    }

    return {
      idempotent: false,
      binding: savedBinding,
      parentPieceBarcode: parentBarcode,
      parentStatus: parentPiece.status,
      childPieceBarcode: childBarcode,
      childStatus: childPiece.status,
      parentAssemblyBarcode: parentBarcode,
      consumedCount: readiness.consumedCount,
      requiredCount: readiness.requiredCount,
      assemblyReady: readiness.ready,
    };
  }

  async bindChildPieceToAssembly(
    dto: BindPieceToAssemblyDto,
    operatorUser?: { userId?: string; id?: string; username?: string; fullName?: string; role?: string },
  ) {
    const actor = this.resolveWorkshopActor(operatorUser, dto.operatorName, true);
    const operatorName = actor.operatorName;
    return this.prisma.$transaction(async (tx) => {
      return this.bindChildPieceInTx(tx, {
        productionOrderId: dto.productionOrderId,
        parentPieceBarcode: dto.parentPieceBarcode,
        childPieceBarcode: dto.childPieceBarcode,
        slotId: dto.slotId,
        bindingMode: dto.bindingMode,
        operatorName,
      });
    });
  }

  async processPreAssemblyScrapRemake(
    dto: PreAssemblyScrapRemakeDto,
    operatorUser?: { userId?: string; id?: string; username?: string; fullName?: string; role?: string },
  ) {
    const operatorName =
      operatorUser?.fullName ||
      operatorUser?.username ||
      dto.operatorName?.trim() ||
      'اپراتور/کنترل کیفی';
    const anyPrisma = this.prisma as any;
    const run = typeof anyPrisma.$transaction === 'function'
      ? (fn: (tx: Prisma.TransactionClient) => Promise<any>) => this.prisma.$transaction(fn)
      : (fn: (tx: Prisma.TransactionClient) => Promise<any>) => fn(this.prisma as any);

    return run(async (tx) => {
      const anyTx = tx as any;
      const order = await tx.productionOrder.findUnique({
        where: { id: dto.productionOrderId },
        select: { id: true, code: true, customRoute: true },
      });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

      const lockedMap = await this.lockCuttingItemsForUpdateInTx(tx, [dto.partId]);
      const lockedPart = lockedMap.get(dto.partId);
      if (!lockedPart || lockedPart.productionOrderId !== dto.productionOrderId) {
        throw new NotFoundException('قطعه مورد نظر در این سفارش یافت نشد.');
      }

      const pieces = this.normalizePieceStatusesForItem(lockedPart);
      const targetPiece = pieces.find((p) => p.index === dto.pieceIndex);
      if (!targetPiece) {
        throw new BadRequestException('شماره قطعه در این ردیف یافت نشد.');
      }
      if (String(targetPiece.status || '').toUpperCase() === 'CONSUMED_IN_ASSEMBLY') {
        throw new BadRequestException({
          error: 'USE_POST_ASSEMBLY_DEFECT',
          message: 'این قطعه قبلاً در زیرمجموعه مصرف شده است؛ برای جایگزینی از ثبت نقص پس از مونتاژ (REPLACE_CHILD_PIECE) استفاده کنید.',
        });
      }

      const oldBarcode = String(
        targetPiece.pieceBarcode || resolvePieceBarcode(lockedPart, dto.pieceIndex),
      );
      const replacement = await this.spawnReplacementCuttingItemInTx(
        tx,
        order,
        lockedPart,
        oldBarcode,
        { replacesPieceBarcode: oldBarcode },
      );

      const nowIso = new Date().toISOString();
      targetPiece.status = 'SCRAPPED';
      targetPiece.disposition = 'SCRAP_REMAKE_ORDERED';
      targetPiece.qcResolvedDisposition = 'SCRAP_REMAKE';
      targetPiece.remakeRequested = true;
      targetPiece.supersededByRemake = true;
      targetPiece.replacedByPieceBarcode = replacement.pieceBarcode;
      targetPiece.defectReason = dto.defectReason || targetPiece.defectReason || 'OTHER';
      targetPiece.defectNotes = dto.defectNotes || targetPiece.defectNotes || null;
      targetPiece.photoUrl = dto.photoUrl || targetPiece.photoUrl || null;
      targetPiece.reportedBy = operatorName;
      targetPiece.updatedAt = nowIso;

      const allPiecesScrapped = pieces.every(
        (p) => String(p.status || '').toUpperCase() === 'SCRAPPED',
      );
      await tx.cuttingListItem.update({
        where: { id: lockedPart.id },
        data: {
          pieceStatuses: pieces,
          ...(allPiecesScrapped ? { status: 'SCRAPPED' } : {}),
        },
      });

      if (anyTx.assemblyPieceBinding?.findMany) {
        const reservedBindings = await anyTx.assemblyPieceBinding.findMany({
          where: {
            childPieceBarcode: oldBarcode,
            status: 'RESERVED',
          },
        });
        for (const rb of reservedBindings) {
          await anyTx.assemblyPieceBinding.update({
            where: { id: rb.id },
            data: { status: 'REPLACED' },
          });
          await anyTx.assemblyPieceBinding.create({
            data: {
              productionOrderId: rb.productionOrderId,
              parentItemId: rb.parentItemId,
              parentPieceIndex: rb.parentPieceIndex,
              parentPieceBarcode: rb.parentPieceBarcode,
              childItemId: replacement.item.id,
              childPieceIndex: 1,
              childPieceBarcode: replacement.pieceBarcode,
              bindingMode: rb.bindingMode,
              slotId: rb.slotId,
              status: 'RESERVED',
              replacesPieceBarcode: oldBarcode,
            },
          });
        }
      }

      if (anyTx.productionScanLog?.create) {
        await anyTx.productionScanLog.create({
          data: {
            productionOrderId: dto.productionOrderId,
            stationCode: replacement.initialStation,
            operatorName,
            barcode: oldBarcode,
            action: 'PRE_ASSEMBLY_SCRAP_REMAKE',
            isSuccess: true,
            message: `قطعه ${oldBarcode} اسقاط و ردیف جایگزین ${replacement.pieceBarcode} از ایستگاه ${replacement.initialStation} صادر شد.`,
          },
        });
      }

      return {
        originalPieceBarcode: oldBarcode,
        originalStatus: targetPiece.status,
        replacementItem: replacement.item,
        replacementPieceBarcode: replacement.pieceBarcode,
        replacementInitialStation: replacement.initialStation,
      };
    });
  }

  async processPostAssemblyDefect(
    dto: PostAssemblyDefectDto,
    operatorUser?: { userId?: string; id?: string; username?: string; fullName?: string; role?: string },
  ) {
    const operatorName =
      operatorUser?.fullName ||
      operatorUser?.username ||
      dto.operatorName?.trim() ||
      'کنترل کیفی / مدیر';

    return this.prisma.$transaction(async (tx) => {
      const anyTx = tx as any;
      const order = await tx.productionOrder.findUnique({
        where: { id: dto.productionOrderId },
        select: { id: true, code: true, customRoute: true },
      });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

      const lockedMap = await this.lockCuttingItemsForUpdateInTx(tx, [dto.assemblyItemId]);
      const lockedAssembly = lockedMap.get(dto.assemblyItemId);
      if (!lockedAssembly || lockedAssembly.productionOrderId !== dto.productionOrderId) {
        throw new NotFoundException('زیرمجموعه مورد نظر یافت نشد.');
      }
      if (lockedAssembly.partKind !== 'SUB_ASSEMBLY') {
        throw new BadRequestException('آیتم انتخاب‌شده زیرمجموعه (SUB_ASSEMBLY) نیست.');
      }

      const assemblyPieces = this.normalizePieceStatusesForItem(lockedAssembly);
      const assemblyPiece = assemblyPieces.find((p) => p.index === dto.assemblyPieceIndex);
      if (!assemblyPiece) {
        throw new BadRequestException('شماره قطعه زیرمجموعه یافت نشد.');
      }
      const assemblyBarcode = String(
        assemblyPiece.pieceBarcode || resolvePieceBarcode(lockedAssembly, dto.assemblyPieceIndex),
      );
      const nowIso = new Date().toISOString();

      if (dto.disposition === 'REPAIR_ASSEMBLY') {
        const targetStation = normalizeStationCode(
          dto.targetStationCode || assemblyPiece.currentStationCode || 'VENEER_PRESS',
        ) || 'VENEER_PRESS';
        assemblyPiece.status = 'REWORK';
        assemblyPiece.currentStationCode = targetStation;
        assemblyPiece.disposition = 'REPAIR_ASSEMBLY';
        assemblyPiece.defectReason = dto.defectReason || 'OTHER';
        assemblyPiece.defectNotes = dto.defectNotes || null;
        assemblyPiece.photoUrl = dto.photoUrl || assemblyPiece.photoUrl || null;
        assemblyPiece.updatedAt = nowIso;

        await tx.cuttingListItem.update({
          where: { id: lockedAssembly.id },
          data: {
            pieceStatuses: assemblyPieces,
            status: 'REWORK',
            currentStationCode: targetStation,
          },
        });

        const keptBindings = anyTx.assemblyPieceBinding?.findMany
          ? await anyTx.assemblyPieceBinding.findMany({
              where: {
                parentPieceBarcode: assemblyBarcode,
                status: 'CONSUMED_IN_ASSEMBLY',
              },
            })
          : [];

        return {
          disposition: 'REPAIR_ASSEMBLY',
          assemblyPieceBarcode: assemblyBarcode,
          targetStationCode: targetStation,
          assemblyStatus: assemblyPiece.status,
          keptBindingsCount: keptBindings.length,
        };
      }

      if (dto.disposition === 'REPLACE_CHILD_PIECE') {
        const childBarcode = String(dto.childPieceBarcode || '').trim();
        if (!childBarcode) {
          throw new BadRequestException('برای تعویض قطعه آسیب‌دیده، بارکد قطعه فرزند الزامی است.');
        }
        const existingBinding = anyTx.assemblyPieceBinding?.findFirst
          ? await anyTx.assemblyPieceBinding.findFirst({
              where: {
                parentPieceBarcode: assemblyBarcode,
                childPieceBarcode: childBarcode,
                status: 'CONSUMED_IN_ASSEMBLY',
              },
            })
          : null;
        if (!existingBinding || !existingBinding.childItemId) {
          throw new NotFoundException(
            `اتصال فعال برای قطعه «${childBarcode}» در زیرمجموعه «${assemblyBarcode}» یافت نشد.`,
          );
        }

        const childLockedMap = await this.lockCuttingItemsForUpdateInTx(tx, [
          existingBinding.childItemId,
        ]);
        const lockedChild = childLockedMap.get(existingBinding.childItemId);
        if (!lockedChild) {
          throw new NotFoundException('رکورد قطعه فرزند یافت نشد.');
        }

        const childPieces = this.normalizePieceStatusesForItem(lockedChild);
        const targetChildPiece =
          childPieces.find((p) => p.pieceBarcode === childBarcode) ??
          childPieces.find((p) => p.index === existingBinding.childPieceIndex) ??
          childPieces[0];

        const replacementChild = await this.spawnReplacementCuttingItemInTx(
          tx,
          order,
          lockedChild,
          childBarcode,
          { replacesPieceBarcode: childBarcode },
        );

        targetChildPiece.status = 'SCRAPPED';
        targetChildPiece.disposition = 'REPLACE_CHILD_PIECE';
        targetChildPiece.qcResolvedDisposition = 'SCRAP_REMAKE';
        targetChildPiece.remakeRequested = true;
        targetChildPiece.supersededByRemake = true;
        targetChildPiece.replacedByPieceBarcode = replacementChild.pieceBarcode;
        targetChildPiece.defectReason = dto.defectReason || 'OTHER';
        targetChildPiece.defectNotes = dto.defectNotes || null;
        targetChildPiece.updatedAt = nowIso;

        await tx.cuttingListItem.update({
          where: { id: lockedChild.id },
          data: {
            pieceStatuses: childPieces,
            ...(childPieces.every((p) => String(p.status || '').toUpperCase() === 'SCRAPPED')
              ? { status: 'SCRAPPED' }
              : {}),
          },
        });

        await anyTx.assemblyPieceBinding.update({
          where: { id: existingBinding.id },
          data: { status: 'REPLACED' },
        });
        const newReservedBinding = await anyTx.assemblyPieceBinding.create({
          data: {
            productionOrderId: dto.productionOrderId,
            parentItemId: lockedAssembly.id,
            parentPieceIndex: dto.assemblyPieceIndex,
            parentPieceBarcode: assemblyBarcode,
            childItemId: replacementChild.item.id,
            childPieceIndex: 1,
            childPieceBarcode: replacementChild.pieceBarcode,
            bindingMode: existingBinding.bindingMode,
            slotId: existingBinding.slotId,
            status: 'RESERVED',
            replacesPieceBarcode: childBarcode,
          },
        });

        // بازگرداندن زیرمجموعه به انتظار قطعات در ASSM و پاک کردن تکمیل مراحل پس از ASSM
        const assemblyRoute = resolvePieceRoute(order.customRoute, lockedAssembly).route;
        const assmIdx = assemblyRoute.indexOf('ASSM');
        const keptCompleted = Array.isArray(assemblyPiece.completedStations)
          ? assemblyPiece.completedStations.filter((st: string) => {
              const norm = normalizeStationCode(st);
              if (norm === 'ASSM') return false;
              const idx = assemblyRoute.indexOf(norm);
              return assmIdx >= 0 && idx >= 0 ? idx < assmIdx : false;
            })
          : [];

        assemblyPiece.status = 'WAITING_COMPONENTS';
        assemblyPiece.currentStationCode = 'ASSM';
        assemblyPiece.completedStations = keptCompleted;
        assemblyPiece.disposition = 'REPLACE_CHILD_PIECE';
        assemblyPiece.defectReason = dto.defectReason || null;
        assemblyPiece.defectNotes = dto.defectNotes || null;
        assemblyPiece.updatedAt = nowIso;

        await tx.cuttingListItem.update({
          where: { id: lockedAssembly.id },
          data: {
            pieceStatuses: assemblyPieces,
            status: 'WAITING_COMPONENTS',
            currentStationCode: 'ASSM',
            isAssembled: false,
            completedStations: keptCompleted,
          },
        });

        return {
          disposition: 'REPLACE_CHILD_PIECE',
          assemblyPieceBarcode: assemblyBarcode,
          assemblyStatus: 'WAITING_COMPONENTS',
          replacedChildBarcode: childBarcode,
          replacementChildItem: replacementChild.item,
          replacementChildBarcode: replacementChild.pieceBarcode,
          replacementInitialStation: replacementChild.initialStation,
          reservedBinding: newReservedBinding,
        };
      }

      // SCRAP_REMAKE_ASSEMBLY: اسقاط زیرمجموعه و قطعات مصرف‌شده آن و صدور یک زیرمجموعه + قطعات تازه
      const activeBindings: any[] = anyTx.assemblyPieceBinding?.findMany
        ? await anyTx.assemblyPieceBinding.findMany({
            where: {
              parentPieceBarcode: assemblyBarcode,
              status: { in: ['RESERVED', 'CONSUMED_IN_ASSEMBLY'] },
            },
          })
        : [];

      const childItemIds = activeBindings
        .map((b) => b.childItemId)
        .filter((id): id is string => Boolean(id));
      const childLockedMap = await this.lockCuttingItemsForUpdateInTx(tx, childItemIds);

      const replacementChildren: Array<{
        slotId: string | null;
        bindingMode: string;
        oldChildBarcode: string | null;
        item: any;
        pieceBarcode: string;
        initialStation: string;
      }> = [];

      for (const binding of activeBindings) {
        const oldChildBarcode = binding.childPieceBarcode || null;
        if (binding.childItemId && childLockedMap.has(binding.childItemId)) {
          const lockedChild = childLockedMap.get(binding.childItemId);
          const childPieces = this.normalizePieceStatusesForItem(lockedChild);
          const targetChildPiece =
            (oldChildBarcode && childPieces.find((p) => p.pieceBarcode === oldChildBarcode)) ||
            childPieces.find((p) => p.index === binding.childPieceIndex) ||
            childPieces[0];

          const freshChild = await this.spawnReplacementCuttingItemInTx(
            tx,
            order,
            lockedChild,
            oldChildBarcode || resolvePieceBarcode(lockedChild, targetChildPiece.index),
            { replacesPieceBarcode: oldChildBarcode || undefined },
          );

          targetChildPiece.status = 'SCRAPPED';
          targetChildPiece.disposition = 'SCRAP_REMAKE_ASSEMBLY';
          targetChildPiece.qcResolvedDisposition = 'SCRAP_REMAKE';
          targetChildPiece.remakeRequested = true;
          targetChildPiece.supersededByRemake = true;
          targetChildPiece.replacedByPieceBarcode = freshChild.pieceBarcode;
          targetChildPiece.updatedAt = nowIso;

          await tx.cuttingListItem.update({
            where: { id: lockedChild.id },
            data: {
              pieceStatuses: childPieces,
              ...(childPieces.every((p) => String(p.status || '').toUpperCase() === 'SCRAPPED')
                ? { status: 'SCRAPPED' }
                : {}),
            },
          });

          replacementChildren.push({
            slotId: binding.slotId ?? null,
            bindingMode: binding.bindingMode,
            oldChildBarcode,
            item: freshChild.item,
            pieceBarcode: freshChild.pieceBarcode,
            initialStation: freshChild.initialStation,
          });
        }

        await anyTx.assemblyPieceBinding.update({
          where: { id: binding.id },
          data: { status: 'REPLACED' },
        });
      }

      const oldSpec = this.getAssemblySpec(lockedAssembly);
      const freshSlots =
        replacementChildren.some((c) => Boolean(c.slotId))
          ? replacementChildren
              .filter((c) => Boolean(c.slotId))
              .map((c) => ({
                slotId: c.slotId as string,
                bindingMode:
                  c.bindingMode === 'DYNAMIC_POOL_BINDING'
                    ? 'DYNAMIC_POOL_BINDING'
                    : 'STRICT_SLOT_BINDING',
                expectedChildBarcode: c.pieceBarcode,
              }))
          : oldSpec.slots;

      const overrideSpec: Record<string, unknown> = {
        bindingMode: oldSpec.bindingMode,
        ...(oldSpec.requiredChildrenCount !== undefined
          ? { requiredChildrenCount: oldSpec.requiredChildrenCount }
          : {}),
        ...(freshSlots.length > 0 ? { slots: freshSlots } : {}),
      };

      const replacementAssembly = await this.spawnReplacementCuttingItemInTx(
        tx,
        order,
        lockedAssembly,
        assemblyBarcode,
        {
          replacesPieceBarcode: assemblyBarcode,
          overrideAssemblySpec: overrideSpec,
        },
      );

      if (anyTx.assemblyPieceBinding?.create) {
        for (const rc of replacementChildren) {
          if (rc.slotId || rc.bindingMode === 'STRICT_SLOT_BINDING') {
            await anyTx.assemblyPieceBinding.create({
              data: {
                productionOrderId: dto.productionOrderId,
                parentItemId: replacementAssembly.item.id,
                parentPieceIndex: 1,
                parentPieceBarcode: replacementAssembly.pieceBarcode,
                childItemId: rc.item.id,
                childPieceIndex: 1,
                childPieceBarcode: rc.pieceBarcode,
                bindingMode: rc.bindingMode || oldSpec.bindingMode,
                slotId: rc.slotId,
                status: 'RESERVED',
                replacesPieceBarcode: rc.oldChildBarcode,
              },
            });
          }
        }
      }

      assemblyPiece.status = 'SCRAPPED';
      assemblyPiece.disposition = 'SCRAP_REMAKE_ASSEMBLY';
      assemblyPiece.qcResolvedDisposition = 'SCRAP_REMAKE';
      assemblyPiece.remakeRequested = true;
      assemblyPiece.supersededByRemake = true;
      assemblyPiece.replacedByPieceBarcode = replacementAssembly.pieceBarcode;
      assemblyPiece.defectReason = dto.defectReason || 'OTHER';
      assemblyPiece.defectNotes = dto.defectNotes || null;
      assemblyPiece.updatedAt = nowIso;

      await tx.cuttingListItem.update({
        where: { id: lockedAssembly.id },
        data: {
          pieceStatuses: assemblyPieces,
          ...(assemblyPieces.every((p) => String(p.status || '').toUpperCase() === 'SCRAPPED')
            ? { status: 'SCRAPPED' }
            : {}),
        },
      });

      return {
        disposition: 'SCRAP_REMAKE_ASSEMBLY',
        scrappedAssemblyBarcode: assemblyBarcode,
        replacementAssemblyItem: replacementAssembly.item,
        replacementAssemblyBarcode: replacementAssembly.pieceBarcode,
        replacementChildren,
      };
    });
  }

  // ───────────────────────── فاز ۱ یکپارچه (1C): Snapshot v2 و پل تبدیل مشخصات مهندسی به لیست برش ─────────────────────────
  private async assertStudioOrderAccess(
    order: { id: string; sourceDraftId?: string | null; initialMaterials?: unknown },
    currentUser?: any,
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const initMat =
      order.initialMaterials &&
      typeof order.initialMaterials === 'object' &&
      !Array.isArray(order.initialMaterials)
        ? (order.initialMaterials as Record<string, unknown>)
        : null;
    const sourceDraftId =
      (typeof order.sourceDraftId === 'string' && order.sourceDraftId.trim()
        ? order.sourceDraftId.trim()
        : null) ||
      (typeof initMat?.sourceDraftId === 'string' && initMat.sourceDraftId.trim()
        ? initMat.sourceDraftId.trim()
        : null);
    const createdById =
      typeof initMat?.createdById === 'string' && initMat.createdById.trim()
        ? initMat.createdById.trim()
        : null;

    const actorUserId = String(currentUser?.userId ?? currentUser?.id ?? '').trim();
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    if (role === Role.ADMIN || role === Role.MANAGER) {
      return;
    }

    const anyDb = db as any;
    if (sourceDraftId && typeof anyDb.woodOrderDraft?.findUnique === 'function') {
      const sourceDraft = await anyDb.woodOrderDraft.findUnique({
        where: { id: sourceDraftId },
        select: {
          createdById: true,
          isFreeEntry: true,
          payload: true,
        },
      });
      if (sourceDraft) {
        this.assertDraftAccess(sourceDraft, actorUserId, currentUser);
        return;
      }
    }

    if (createdById) {
      if (!actorUserId || actorUserId !== createdById) {
        throw new ForbiddenException('شما مجاز به دسترسی یا ویرایش این سفارش نیستید.');
      }
      return;
    }

    if (currentUser !== undefined && !actorUserId) {
      throw new ForbiddenException('شناسه کاربر برای دسترسی به سفارش معتبر نیست.');
    }
  }

  private requireExpectedOrderRevision(expectedRevision: number | undefined | null): number {
    if (
      expectedRevision === undefined ||
      expectedRevision === null ||
      typeof expectedRevision !== 'number' ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 0
    ) {
      throw new BadRequestException({
        code: 'EXPECTED_REVISION_REQUIRED',
        error: 'EXPECTED_REVISION_REQUIRED',
        message: 'ارسال نسخه مورد انتظار سفارش (expectedRevision) الزامی است.',
      });
    }
    return expectedRevision;
  }

  private async validateAndPrepareStudioDraftForOrderInTx(
    tx: Prisma.TransactionClient,
    rawStudioDraft: unknown,
    opts?: { allowExperimentalMaterials?: boolean },
  ): Promise<StudioDraft> {
    const parsedDraftResult = studioDraftSchema.safeParse(rawStudioDraft);
    if (!parsedDraftResult.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft معتبر نیست.',
        issues: parsedDraftResult.error.issues,
      });
    }

    const activeSettings = await this.getActiveWorkshopSettingsEntity(tx);
    const activeStandardsParsed = workshopStandardsSchema.safeParse(activeSettings.settingsJson);
    const fallbackStandards = activeStandardsParsed.success
      ? activeStandardsParsed.data
      : (activeSettings.settingsJson as unknown as WorkshopStandards);

    const studioDraftForCompile: StudioDraft = {
      ...parsedDraftResult.data,
      workshopStandards: parsedDraftResult.data.workshopStandards ?? fallbackStandards,
    };

    const catalog = await this.loadMaterialProfileCatalog(tx);
    const stdMatLimits = (studioDraftForCompile.workshopStandards?.materialLimits ?? {}) as Record<
      string,
      { verificationStatus?: string } | undefined
    >;
    const stdSheetEntries = Object.values(
      (studioDraftForCompile.workshopStandards?.sheetLimits ?? {}) as Record<
        string,
        { materialIds?: readonly string[]; verificationStatus?: string } | undefined
      >,
    );
    const referencedMaterials = this.collectReferencedMaterialRefs(studioDraftForCompile);
    for (const ref of referencedMaterials) {
      const resolved = this.resolveSingleMaterialReference(ref.materialId, catalog);
      const stdLimit = stdMatLimits[ref.materialId];
      const matchingSheets = stdSheetEntries.filter(
        (sh) => Array.isArray(sh?.materialIds) && sh.materialIds.includes(ref.materialId),
      );
      const isDeclaredInStandards = Boolean(stdLimit) || matchingSheets.length > 0;
      const isVerifiedInStandards =
        stdLimit?.verificationStatus === 'MATERIAL_VERIFIED' ||
        stdLimit?.verificationStatus === 'WORKSHOP_VERIFIED' ||
        matchingSheets.some(
          (sh) =>
            sh?.verificationStatus === 'MATERIAL_VERIFIED' ||
            sh?.verificationStatus === 'WORKSHOP_VERIFIED',
        );
      const isCatalogDirect =
        catalog.some(
          (p) =>
            p.id === ref.materialId ||
            p.code === ref.materialId ||
            (resolved.profile && (p.id === resolved.profile.id || p.code === resolved.profile.code)),
        );

      if (resolved.mappingStatus === 'NEEDS_MAPPING' && !isDeclaredInStandards) {
        throw new BadRequestException({
          error: 'MATERIAL_NEEDS_MAPPING',
          materialId: ref.materialId,
          message: `متریال «${ref.materialId}» در بانک متریال تعریف یا تطبیق نشده است.`,
        });
      }

      const effectiveExperimental =
        resolved.mappingStatus === 'EXPERIMENTAL'
          ? isCatalogDirect || !isVerifiedInStandards
          : resolved.mappingStatus === 'NEEDS_MAPPING' && isDeclaredInStandards && !isVerifiedInStandards;

      if (effectiveExperimental && opts?.allowExperimentalMaterials !== true) {
        throw new BadRequestException({
          error: 'MATERIAL_REQUIRES_PRODUCT_MAPPING',
          materialId: ref.materialId,
          message: `برای ثبت یا کامپایل قطعی سفارش، متریال «${resolved.profile?.nameFa ?? ref.materialId}» باید به کالای انبار متصل شود.`,
        });
      }
      if (ref.thicknessMm !== undefined && resolved.profile) {
        const thickIssue = validateMaterialThickness(resolved.profile, ref.thicknessMm, {
          partId: ref.partId,
          materialId: ref.materialId,
        });
        if (thickIssue) {
          throw new BadRequestException({
            error: thickIssue.code,
            message: thickIssue.message,
            issues: [thickIssue],
          });
        }
      }
    }

    return studioDraftForCompile;
  }

  async getOrderEngineSnapshot(orderId: string, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
    await this.assertStudioOrderAccess(order as any, currentUser, this.prisma);

    const rawDirect = (order as any).engineSnapshot;
    if (rawDirect) {
      return readOrderSnapshot(rawDirect);
    }

    const initMat =
      order.initialMaterials && typeof order.initialMaterials === 'object' && !Array.isArray(order.initialMaterials)
        ? (order.initialMaterials as Record<string, any>)
        : null;
    if (initMat?.engineSnapshot) {
      return readOrderSnapshot(initMat.engineSnapshot);
    }

    const legacyItemSnap = (order.cuttingListItems || []).find((i) => i.designSnapshot)?.designSnapshot;
    if (legacyItemSnap && typeof legacyItemSnap === 'object') {
      return readOrderSnapshot(legacyItemSnap);
    }
    if (initMat) {
      return readOrderSnapshot(initMat);
    }
    return readOrderSnapshot({ orderId: order.id, legacy: true });
  }

  private collectFaceCanvasIdsFromItems(items: any[]): Set<string> {
    const faceIds = new Set<string>();
    for (const item of items) {
      const snap = item?.designSnapshot as Record<string, any> | undefined;
      if (!snap || typeof snap !== 'object') continue;
      if (Array.isArray(snap.faceCanvasIds)) {
        for (const fid of snap.faceCanvasIds) {
          if (typeof fid === 'string' && fid.trim()) faceIds.add(fid.trim());
        }
      }
      if (typeof snap.faceCanvas?.faceId === 'string' && snap.faceCanvas.faceId.trim()) {
        faceIds.add(snap.faceCanvas.faceId.trim());
      }
    }
    return faceIds;
  }

  private buildEdgeBandTag(mm: number | undefined): string | undefined {
    if (typeof mm !== 'number' || !Number.isFinite(mm) || mm <= 0) return undefined;
    return `${mm}mm`;
  }

  private omitIdempotencyKey<T extends Record<string, unknown>>(payload: T): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(payload)) {
      if (k === 'idempotencyKey') continue;
      out[k] = v;
    }
    return out;
  }

  private enforceStage2DfmGate(
    dfm: DfmResult,
    opts: {
      acknowledgeDfmWarnings?: boolean;
      warningAcknowledgmentNote?: string;
      currentUser?: any;
      allowUnacknowledgedWarning?: boolean;
    },
  ): {
    warningAcknowledged: boolean;
    warningAcknowledgedBy: string | null;
    warningAcknowledgmentNote: string | null;
    acknowledgedWarningCodes: string[];
  } {
    if (dfm.status === 'BLOCKED') {
      throw new BadRequestException({
        error: 'ORDER_DFM_BLOCKED',
        message: 'طراحی دارای خطای مهندسی مسدودکننده (BLOCKED) است و قابل ثبت در تولید نیست.',
        issues: dfm.issues,
      });
    }

    if (dfm.status === 'WARNING') {
      if (opts.acknowledgeDfmWarnings === true) {
        if (
          opts.currentUser &&
          opts.currentUser.role !== 'ADMIN' &&
          opts.currentUser.role !== 'MANAGER'
        ) {
          throw new ForbiddenException(
            'فقط مدیر یا ادمین می‌تواند هشدارهای مهندسی DFM را تأیید کند.',
          );
        }
        const actorId =
          opts.currentUser?.userId ??
          opts.currentUser?.id ??
          opts.currentUser?.username ??
          null;
        return {
          warningAcknowledged: true,
          warningAcknowledgedBy: actorId ? String(actorId) : null,
          warningAcknowledgmentNote: opts.warningAcknowledgmentNote?.trim() || null,
          acknowledgedWarningCodes: dfm.issues
            .filter((i) => i.severity === 'WARNING')
            .map((i) => i.code),
        };
      }

      if (!opts.allowUnacknowledgedWarning || opts.acknowledgeDfmWarnings === false) {
        throw new BadRequestException({
          error: 'DFM_WARNING_ACKNOWLEDGMENT_REQUIRED',
          message: 'سفارش دارای هشدار مهندسی DFM است و نیازمند تأیید صریح است.',
          issues: dfm.issues,
        });
      }
    }

    return {
      warningAcknowledged: false,
      warningAcknowledgedBy: null,
      warningAcknowledgmentNote: null,
      acknowledgedWarningCodes: [],
    };
  }

  private assertStudioRowNotInProduction(studioRowId: string, items: any[]) {
    for (const item of items) {
      const topCompleted = Array.isArray(item.completedStations) && item.completedStations.length > 0;
      const topFlags = Boolean(item.isCut || item.isEdged || item.isCncDone || item.isAssembled);
      const topStatus = String(item.status || 'PENDING').toUpperCase();
      const topProgressed = topStatus !== 'PENDING' && topStatus !== 'WAITING_COMPONENTS';
      const pieces = Array.isArray(item.pieceStatuses) ? (item.pieceStatuses as any[]) : [];
      const pieceProgressed = pieces.some((p) => {
        const pStatus = String(p?.status || 'PENDING').toUpperCase();
        const pCompleted = Array.isArray(p?.completedStations) && p.completedStations.length > 0;
        return pCompleted || (pStatus !== 'PENDING' && pStatus !== 'WAITING_COMPONENTS');
      });
      if (topCompleted || topFlags || topProgressed || pieceProgressed) {
        throw new ConflictException({
          error: 'ROW_IN_PRODUCTION',
          message: `ردیف «${studioRowId}» وارد خط تولید شده و قابل ویرایش یا حذف نیست.`,
          studioRowId,
        });
      }
    }
  }

  private async deleteItemsAndBindingsInTx(tx: Prisma.TransactionClient, itemIds: string[]) {
    if (!itemIds.length) return 0;
    const anyTx = tx as any;
    const idSet = new Set(itemIds);
    let deletedBindingsCount = 0;

    if (anyTx.assemblyPieceBinding) {
      if (typeof anyTx.assemblyPieceBinding.deleteMany === 'function') {
        const res = await anyTx.assemblyPieceBinding.deleteMany({
          where: {
            OR: [{ parentItemId: { in: itemIds } }, { childItemId: { in: itemIds } }],
          },
        });
        deletedBindingsCount = Number(res?.count ?? 0);
      } else if (
        typeof anyTx.assemblyPieceBinding.findMany === 'function' &&
        typeof anyTx.assemblyPieceBinding.delete === 'function'
      ) {
        const allBindings: any[] = await anyTx.assemblyPieceBinding.findMany({});
        for (const b of allBindings) {
          if (idSet.has(b.parentItemId) || (b.childItemId && idSet.has(b.childItemId))) {
            await anyTx.assemblyPieceBinding.delete({ where: { id: b.id } });
            deletedBindingsCount += 1;
          }
        }
      }
    }

    if (anyTx.cuttingListItem) {
      if (typeof anyTx.cuttingListItem.deleteMany === 'function') {
        await anyTx.cuttingListItem.deleteMany({ where: { id: { in: itemIds } } });
      } else if (typeof anyTx.cuttingListItem.delete === 'function') {
        for (const id of itemIds) {
          await anyTx.cuttingListItem.delete({ where: { id } });
        }
      }
    }

    return deletedBindingsCount;
  }

  private async findRevisionByIdempotencyKeyInTx(
    tx: Prisma.TransactionClient,
    orderId: string,
    idempotencyKey: string,
  ) {
    const anyTx = tx as any;
    if (!anyTx.productionOrderRevision) return null;
    if (typeof anyTx.productionOrderRevision.findUnique === 'function') {
      try {
        const found = await anyTx.productionOrderRevision.findUnique({
          where: {
            productionOrderId_idempotencyKey: {
              productionOrderId: orderId,
              idempotencyKey,
            },
          },
        });
        if (found) return found;
      } catch {
        // fallback to findFirst
      }
    }
    if (typeof anyTx.productionOrderRevision.findFirst === 'function') {
      return anyTx.productionOrderRevision.findFirst({
        where: { productionOrderId: orderId, idempotencyKey },
      });
    }
    return null;
  }

  private async lockAndLoadOrderForStage2InTx(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    const anyTx = tx as any;
    if (typeof anyTx.$queryRaw === 'function') {
      await anyTx.$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE`;
    }
    const order = await tx.productionOrder.findUnique({
      where: { id: orderId },
      include: { cuttingListItems: true },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
    return order;
  }

  async listOrderRevisions(orderId: string, currentUser?: any) {
    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');
    await this.assertStudioOrderAccess(order as any, currentUser, this.prisma);

    const anyPrisma = this.prisma as any;
    const revisions =
      typeof anyPrisma.productionOrderRevision?.findMany === 'function'
        ? await anyPrisma.productionOrderRevision.findMany({
            where: { productionOrderId: orderId },
            orderBy: { revisionNumber: 'asc' },
          })
        : [];

    return {
      orderId: order.id,
      orderCode: order.code,
      currentRevisionNumber: Number((order as any).currentRevisionNumber ?? 0),
      activeRevisionId: (order as any).activeRevisionId ?? null,
      revisions,
    };
  }

  async compileAndSyncStudioOrder(
    orderId: string,
    dto: CompileStudioDraftDto,
    currentUser?: any,
  ) {
    const expectedRevision = this.requireExpectedOrderRevision(dto.expectedRevision);
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const payloadHash = canonicalPayloadHash(this.omitIdempotencyKey(dto as unknown as Record<string, unknown>));
    const actorId =
      currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const order = await this.lockAndLoadOrderForStage2InTx(tx, orderId);
      await this.assertStudioOrderAccess(order as any, currentUser, tx);

      if (idempotencyKey) {
        const existingRev = await this.findRevisionByIdempotencyKeyInTx(tx, orderId, idempotencyKey);
        if (existingRev) {
          if (existingRev.payloadHash === payloadHash) {
            return existingRev.responsePayload;
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'کلید یکتای ارسال‌شده قبلاً با محتوای متفاوت ثبت شده است.',
          });
        }
      }

      const currentRevision = Number((order as any).currentRevisionNumber ?? 0);
      if (expectedRevision !== currentRevision) {
        throw new ConflictException({
          error: 'REVISION_CONFLICT',
          message: `نسخه سفارش (${currentRevision}) با نسخه مورد انتظار (${expectedRevision}) مطابقت ندارد.`,
          expectedRevision,
          currentRevision,
        });
      }

      const studioDraft = await this.validateAndPrepareStudioDraftForOrderInTx(
        tx,
        dto.studioDraft,
        { allowExperimentalMaterials: dto.allowExperimentalMaterials },
      );
      const plan: CanonicalOrderPlan = compileStudioDraftToOrderPlan(studioDraft, { orderId });
      const warnAudit = this.enforceStage2DfmGate(plan.dfm, {
        acknowledgeDfmWarnings: dto.acknowledgeDfmWarnings,
        warningAcknowledgmentNote: dto.warningAcknowledgmentNote,
        currentUser,
        allowUnacknowledgedWarning: false,
      });

      const existingItems = Array.isArray((order as any).cuttingListItems)
        ? ((order as any).cuttingListItems as any[])
        : [];
      const existingByRowId = new Map<string, any[]>();
      for (const item of existingItems) {
        const rId =
          (item as any).studioRowId ||
          ((item.designSnapshot as any)?.studioRowId as string | undefined);
        if (rId) {
          const arr = existingByRowId.get(rId) ?? [];
          arr.push(item);
          existingByRowId.set(rId, arr);
        }
      }

      const incomingRowIds = new Set(plan.rows.map((r) => r.studioRowId));
      const idsToDelete: string[] = [];

      // Check deleted studio rows
      for (const [rId, rowItems] of existingByRowId.entries()) {
        if (!incomingRowIds.has(rId)) {
          this.assertStudioRowNotInProduction(rId, rowItems);
          idsToDelete.push(...rowItems.map((i) => i.id));
        }
      }

      // Partition incoming rows into unchanged (keep barcodes/IDs) vs new/edited
      const keptItems: any[] = [];
      const rowsToCreate: Array<{
        row: (typeof plan.rows)[number];
        replacedOldIds: string[];
      }> = [];

      for (const cRow of plan.rows) {
        const rowExisting = existingByRowId.get(cRow.studioRowId) ?? [];
        const allSameHash =
          rowExisting.length === cRow.bomItems.length &&
          rowExisting.length > 0 &&
          rowExisting.every(
            (it) =>
              (it.designSnapshot as any)?.studioRowEngineeringHash === cRow.rowEngineeringHash,
          );

        if (allSameHash) {
          keptItems.push(...rowExisting);
        } else {
          if (rowExisting.length > 0) {
            this.assertStudioRowNotInProduction(cRow.studioRowId, rowExisting);
            idsToDelete.push(...rowExisting.map((i) => i.id));
          }
          rowsToCreate.push({
            row: cRow,
            replacedOldIds: rowExisting.map((i) => i.id),
          });
        }
      }

      if (idsToDelete.length > 0) {
        await this.deleteItemsAndBindingsInTx(tx, idsToDelete);
      }

      // Compute effective order customRoute from canonical plan + existing order route
      const nextOrderRoute =
        Array.isArray(order.customRoute) && order.customRoute.length > 0
          ? Array.from(new Set([...order.customRoute, ...plan.orderRoute]))
          : [...plan.orderRoute];

      const barcodeByLogicalPieceId = new Map<string, string>();
      const partIdByLogicalPieceId = new Map<string, string>();
      for (const lp of plan.logicalPieces) {
        partIdByLogicalPieceId.set(lp.pieceInstanceId, lp.partId);
      }

      // Register kept rows' existing barcodes
      for (const item of keptItems) {
        const matchingBom = plan.bomItems.find((b) => b.partId === item.partIdKey);
        if (!matchingBom) continue;
        const rowPieces = plan.logicalPieces.filter((lp) => lp.partId === matchingBom.partId);
        const barcodes = Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
          ? (item.pieceBarcodes as string[])
          : Array.from({ length: Math.max(1, item.quantity || 1) }, (_, idx) =>
              resolvePieceBarcode(item, idx + 1),
            );
        for (let idx = 0; idx < rowPieces.length; idx++) {
          const bc = barcodes[idx] ?? resolvePieceBarcode(item, idx + 1);
          barcodeByLogicalPieceId.set(rowPieces[idx]!.pieceInstanceId, bc);
        }
      }

      const studioRowById = new Map(studioDraft.rows.map((r) => [r.studioRowId, r]));
      const createdItems: any[] = [];
      const createdBindings: any[] = [];

      for (const { row: cRow } of rowsToCreate) {
        const sourceStudioRow = studioRowById.get(cRow.studioRowId);
        const bomItems = cRow.bomItems;
        const allocations = isNewOrderCode(order.code)
          ? await this.allocateOrderPiecesAndRows(
              tx,
              order,
              bomItems.map((b) => b.quantity),
            )
          : null;
        const legacyCodes = allocations
          ? null
          : await this.allocatePartCodes(tx, bomItems.length);

        const createdByPartId = new Map<
          string,
          { item: any; barcodes: string[]; bom: CanonicalBomItem }
        >();

        for (let i = 0; i < bomItems.length; i++) {
          const bom = bomItems[i]!;
          const alloc = allocations ? allocations[i]! : undefined;
          const rowBarcode = alloc ? alloc.rowBarcode : legacyCodes![i]!;
          const effectiveRoute = bom.route.stations;
          const initialStation = getPieceInitialStation(effectiveRoute, {
            partKind: bom.partKind,
            requiresCnc: bom.requiresCnc,
            customWorkflowSteps: effectiveRoute,
            preserveExplicitOrder: bom.route.preserveExplicitOrder,
            edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
            edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
            edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
            edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
            ...(bom.polygonEdgeSpecs?.length ? { polygonEdgeSpecs: bom.polygonEdgeSpecs } : {}),
            ...(typeof bom.totalEdgeBandLengthMm === 'number' && bom.totalEdgeBandLengthMm > 0
              ? { totalEdgeBandLengthMm: bom.totalEdgeBandLengthMm }
              : {}),
          });

          const designSnapshotPayload: Record<string, unknown> = {
            studioRowId: cRow.studioRowId,
            studioRowEngineeringHash: cRow.rowEngineeringHash,
            ...(sourceStudioRow?.appliedTemplateSnapshot
              ? { appliedTemplateSnapshot: sourceStudioRow.appliedTemplateSnapshot }
              : {}),
            ...(cRow.resolvedFaceCanvases.length > 0
              ? { faceCanvasIds: cRow.resolvedFaceCanvases.map((fc) => fc.faceId) }
              : {}),
            ...(bom.assemblyGroupId !== undefined ? { assemblyGroupId: bom.assemblyGroupId } : {}),
            ...(bom.integrityMode !== undefined ? { integrityMode: bom.integrityMode } : {}),
            ...(bom.miterTiming !== undefined ? { miterTiming: bom.miterTiming } : {}),
            ...(bom.blankId ? { blankId: bom.blankId } : {}),
            ...(bom.parentBlankId ? { parentBlankId: bom.parentBlankId } : {}),
            ...(bom.splitStage ? { splitStage: bom.splitStage } : {}),
            ...(bom.bomKind ? { bomKind: bom.bomKind } : {}),
            ...(bom.consumableMeta ? { consumableMeta: bom.consumableMeta } : {}),
            ...(bom.accessoryMeta ? { accessoryMeta: bom.accessoryMeta } : {}),
            ...(bom.polygonEdgeSpecs?.length ? { polygonEdgeSpecs: bom.polygonEdgeSpecs } : {}),
            ...(typeof bom.totalEdgeBandLengthMm === 'number' && bom.totalEdgeBandLengthMm > 0
              ? { totalEdgeBandLengthMm: bom.totalEdgeBandLengthMm }
              : {}),
            ...(typeof bom.allowOffcut === 'boolean' ? { allowOffcut: bom.allowOffcut } : {}),
            ...(bom.plateKind ? { plateKind: bom.plateKind } : {}),
            ...(bom.finish ? { finish: bom.finish } : {}),
            ...(() => {
              const matchedSummary = bom.faceId
                ? cRow.surfaceSummaries.find(
                    (ss) => ss.faceId === bom.faceId || ss.partId === bom.partId,
                  )
                : undefined;
              if (matchedSummary) return { surfaceSummary: matchedSummary };
              if (bom.partKind === 'SUB_ASSEMBLY' && cRow.surfaceSummaries.length > 0) {
                return {
                  surfaceSummary:
                    cRow.surfaceSummaries.length === 1
                      ? cRow.surfaceSummaries[0]
                      : cRow.surfaceSummaries,
                };
              }
              return {};
            })(),
            ...(bom.cncOps.length > 0 ? { cncOps: bom.cncOps } : {}),
            route: bom.route,
            ...(bom.staveMeta ? { staveMeta: bom.staveMeta } : {}),
            ...(bom.seamPartitionMeta ? { seamPartitionMeta: bom.seamPartitionMeta } : {}),
            ...(bom.partKind === 'SUB_ASSEMBLY' && cRow.slotCouplings.length > 0
              ? { slotCouplings: cRow.slotCouplings }
              : {}),
          };

          const rowDto: Record<string, unknown> = {
            partName: bom.partName,
            materialType: bom.materialType,
            lengthMm: bom.cutDims.heightMm,
            widthMm: bom.cutDims.widthMm,
            thicknessMm: bom.thicknessMm,
            quantity: bom.quantity,
            grainDirection: bom.grainDirection,
            edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
            edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
            edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
            edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
            partKind: bom.partKind,
            materialRole: bom.materialRole,
            sheetNestable: bom.sheetNestable,
            materialCostExempt: bom.materialCostExempt,
            partIdKey: bom.partId,
            studioRowId: cRow.studioRowId,
            requiresCnc: bom.requiresCnc,
            hasMiter45: bom.hasMiter45,
            customWorkflowSteps: effectiveRoute,
            preserveExplicitOrder: true,
            designSnapshot: designSnapshotPayload,
          };

          const built = this.buildCuttingRow(
            rowDto as any,
            rowBarcode,
            initialStation,
            alloc,
            effectiveRoute,
          );
          const item = await tx.cuttingListItem.create({
            data: {
              productionOrderId: order.id,
              ...built,
            },
          });
          createdItems.push(item);

          const barcodes =
            Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
              ? (item.pieceBarcodes as string[])
              : Array.from({ length: bom.quantity }, (_, idx) =>
                  resolvePieceBarcode(item, idx + 1),
                );
          createdByPartId.set(bom.partId, { item, barcodes, bom });

          const matchingPieces = cRow.logicalPieces.filter((lp) => lp.partId === bom.partId);
          for (let q = 0; q < matchingPieces.length; q++) {
            barcodeByLogicalPieceId.set(
              matchingPieces[q]!.pieceInstanceId,
              barcodes[q] ?? resolvePieceBarcode(item, q + 1),
            );
          }
        }

        // Create AssemblyPieceBindings and populate parent assemblySpec slots
        const logicalPieceIndexById = new Map<string, number>();
        for (const lp of cRow.logicalPieces) {
          logicalPieceIndexById.set(lp.pieceInstanceId, lp.pieceIndex);
        }

        const slotsByParentItemPiece = new Map<string, any[]>();
        for (const binding of cRow.assemblyBindings) {
          const parentEntry = createdByPartId.get(binding.parentPartId);
          const childEntry = createdByPartId.get(binding.childPartId);
          if (!parentEntry || !childEntry) continue;

          const parentPieceIdx = logicalPieceIndexById.get(binding.parentPieceInstanceId) ?? 1;
          const childPieceIdx = logicalPieceIndexById.get(binding.childPieceInstanceId) ?? 1;
          const parentBarcode =
            parentEntry.barcodes[parentPieceIdx - 1] ??
            resolvePieceBarcode(parentEntry.item, parentPieceIdx);
          const childBarcode =
            childEntry.barcodes[childPieceIdx - 1] ??
            resolvePieceBarcode(childEntry.item, childPieceIdx);

          if (anyTx.assemblyPieceBinding?.create) {
            const createdBinding = await anyTx.assemblyPieceBinding.create({
              data: {
                productionOrderId: order.id,
                parentItemId: parentEntry.item.id,
                parentPieceIndex: parentPieceIdx,
                parentPieceBarcode: parentBarcode,
                childItemId: childEntry.item.id,
                childPieceIndex: childPieceIdx,
                childPieceBarcode: childBarcode,
                bindingMode: binding.bindingMode,
                slotId: binding.slotId,
                status: 'RESERVED',
              },
            });
            createdBindings.push(createdBinding);
          }

          const slotKey = `${parentEntry.item.id}#${parentPieceIdx}`;
          const arr = slotsByParentItemPiece.get(slotKey) ?? [];
          arr.push({
            slotId: binding.slotId,
            bindingMode: binding.bindingMode,
            expectedChildBarcode: childBarcode,
            expectedChildItemId: childEntry.item.id,
          });
          slotsByParentItemPiece.set(slotKey, arr);
        }

        // Update SUB_ASSEMBLY cutting items' assemblySpec
        for (const { item, bom } of createdByPartId.values()) {
          if (bom.partKind !== 'SUB_ASSEMBLY') continue;
          const piece1Slots = slotsByParentItemPiece.get(`${item.id}#1`) ?? [];
          const allSlots: any[] = [];
          for (let q = 1; q <= bom.quantity; q++) {
            allSlots.push(...(slotsByParentItemPiece.get(`${item.id}#${q}`) ?? []));
          }
          const bindingMode =
            cRow.assemblyBindings[0]?.bindingMode ?? 'STRICT_SLOT_BINDING';
          const prevSnap = (item.designSnapshot as Record<string, unknown>) ?? {};
          await tx.cuttingListItem.update({
            where: { id: item.id },
            data: {
              designSnapshot: {
                ...prevSnap,
                assemblySpec: {
                  bindingMode,
                  requiredChildrenCount: piece1Slots.length,
                  slots: allSlots,
                },
              } as Prisma.InputJsonValue,
            },
          });
          item.designSnapshot = {
            ...prevSnap,
            assemblySpec: {
              bindingMode,
              requiredChildrenCount: piece1Slots.length,
              slots: allSlots,
            },
          };
        }
      }

      // Build approvedPartsSnapshot with real piece barcodes + always populated part.route
      const updatedApprovedParts: EnginePart[] = plan.approvedPartsSnapshot.map((part) => ({
        ...part,
        pieces: part.pieces.map((p) => {
          const realBarcode = barcodeByLogicalPieceId.get(p.pieceInstanceId);
          const nextPieceId = realBarcode
            ? makeEnginePieceInstanceId(part.partId, realBarcode)
            : p.pieceInstanceId;
          if (!p.binding) {
            return { pieceInstanceId: nextPieceId };
          }
          const parentLogicalId = p.binding.parentPieceId;
          const parentPartId = parentLogicalId ? partIdByLogicalPieceId.get(parentLogicalId) : undefined;
          const parentRealBarcode = parentLogicalId
            ? barcodeByLogicalPieceId.get(parentLogicalId)
            : undefined;
          const nextParentPieceId =
            parentPartId && parentRealBarcode
              ? makeEnginePieceInstanceId(parentPartId, parentRealBarcode)
              : parentLogicalId;
          return {
            pieceInstanceId: nextPieceId,
            binding:
              p.binding.mode === 'STRICT_SLOT_BINDING'
                ? {
                    mode: 'STRICT_SLOT_BINDING',
                    parentPieceId: nextParentPieceId!,
                    slotId: p.binding.slotId,
                  }
                : {
                    mode: 'DYNAMIC_POOL_BINDING',
                    poolId: p.binding.poolId,
                    ...(nextParentPieceId ? { parentPieceId: nextParentPieceId } : {}),
                  },
          };
        }),
      }));

      const prevSnapRaw = (order as any).engineSnapshot;
      let nextSnapshot: OrderSnapshot;
      if (prevSnapRaw) {
        const parsedPrev = readOrderSnapshot(prevSnapRaw);
        if (parsedPrev.kind === 'APPROVED') {
          nextSnapshot = reviseOrderSnapshot(parsedPrev.snapshot, {
            workshopStandardsSnapshot: plan.workshopStandards,
            approvedPartsSnapshot: updatedApprovedParts as any,
            manufacturingSnapshot: plan.manufacturingSnapshot,
          });
        } else {
          nextSnapshot = createOrderSnapshot(order.id, {
            workshopStandardsSnapshot: plan.workshopStandards,
            approvedPartsSnapshot: updatedApprovedParts as any,
            manufacturingSnapshot: plan.manufacturingSnapshot,
          });
        }
      } else {
        nextSnapshot = createOrderSnapshot(order.id, {
          workshopStandardsSnapshot: plan.workshopStandards,
          approvedPartsSnapshot: updatedApprovedParts as any,
          manufacturingSnapshot: plan.manufacturingSnapshot,
        });
      }

      const nextRevisionNumber = Math.max(currentRevision + 1, nextSnapshot.revision);
      const allActiveItems = [...keptItems, ...createdItems];
      const allActiveBindings =
        anyTx.assemblyPieceBinding?.findMany
          ? await anyTx.assemblyPieceBinding.findMany({
              where: { productionOrderId: order.id },
            })
          : createdBindings;

      const responsePayload: Record<string, unknown> = {
        orderId: order.id,
        orderCode: order.code,
        revisionNumber: nextRevisionNumber,
        engineSchemaVersion: plan.schemaVersion,
        engineSnapshot: nextSnapshot,
        dfm: plan.dfm,
        rowsCount: plan.rows.length,
        createdItemsCount: createdItems.length,
        createdItems,
        createdBindingsCount: createdBindings.length,
        createdBindings,
        items: allActiveItems,
        bindings: allActiveBindings,
        cutlist: plan.cutlist,
        bomSummary: plan.bomSummary,
        summary: {
          componentPiecesCount: allActiveItems
            .filter((i) => i.partKind !== 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          sheetPanelCount: plan.bomSummary.totalSheetNestableCount,
          subAssemblyCount: allActiveItems
            .filter((i) => i.partKind === 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          consumablesCount: plan.bomSummary.consumables.length,
          consumableLinearMeters: plan.bomSummary.totalConsumableLinearMeters,
          accessoriesCount: plan.bomSummary.independentAccessories.length,
          dfmStatus: plan.dfm.status,
        },
      };

      let activeRevisionId: string | null = (order as any).activeRevisionId ?? null;
      if (typeof anyTx.productionOrderRevision?.create === 'function') {
        const createdRev = await anyTx.productionOrderRevision.create({
          data: {
            productionOrderId: order.id,
            revisionNumber: nextRevisionNumber,
            idempotencyKey,
            payloadHash,
            engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
            engineSchemaVersion: plan.schemaVersion,
            engineVersion: plan.engineVersion,
            workshopStandardsSnapshot:
              plan.workshopStandards as unknown as Prisma.InputJsonValue,
            responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            dfmStatus: plan.dfm.status,
            warningAcknowledged: warnAudit.warningAcknowledged,
            warningAcknowledgedBy: warnAudit.warningAcknowledgedBy,
            warningAcknowledgmentNote: warnAudit.warningAcknowledgmentNote,
            acknowledgedWarningCodes: warnAudit.acknowledgedWarningCodes,
            changedBy: actorId ? String(actorId) : null,
            reason: dto.reason?.trim() || 'STUDIO_COMPILE',
            previousRevisionId: (order as any).activeRevisionId ?? null,
          },
        });
        activeRevisionId = createdRev?.id ?? activeRevisionId;
        responsePayload.activeRevisionId = activeRevisionId;
        if (typeof anyTx.productionOrderRevision?.update === 'function' && createdRev?.id) {
          await anyTx.productionOrderRevision.update({
            where: { id: createdRev.id },
            data: {
              responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          customRoute: nextOrderRoute,
          engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
          engineSchemaVersion: plan.schemaVersion,
          currentRevisionNumber: nextRevisionNumber,
          ...(activeRevisionId ? { activeRevisionId } : {}),
        },
      });

      return responsePayload;
    });
  }

  async deleteStudioRow(
    orderId: string,
    studioRowId: string,
    options?: { expectedRevision?: number; idempotencyKey?: string; reason?: string },
    currentUser?: any,
  ) {
    const cleanRowId = studioRowId.trim();
    if (!cleanRowId) {
      throw new BadRequestException('شناسه ردیف (studioRowId) الزامی است.');
    }
    const expectedRevision = this.requireExpectedOrderRevision(options?.expectedRevision);
    const idempotencyKey = options?.idempotencyKey?.trim() || null;
    const payloadHash = canonicalPayloadHash({
      action: 'DELETE_STUDIO_ROW',
      studioRowId: cleanRowId,
      expectedRevision,
    });
    const actorId =
      currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const order = await this.lockAndLoadOrderForStage2InTx(tx, orderId);
      await this.assertStudioOrderAccess(order as any, currentUser, tx);

      if (idempotencyKey) {
        const existingRev = await this.findRevisionByIdempotencyKeyInTx(tx, orderId, idempotencyKey);
        if (existingRev) {
          if (existingRev.payloadHash === payloadHash) {
            return existingRev.responsePayload;
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'کلید یکتا با محتوای متفاوت قبلاً ثبت شده است.',
          });
        }
      }

      const currentRevision = Number((order as any).currentRevisionNumber ?? 0);
      if (expectedRevision !== currentRevision) {
        throw new ConflictException({
          error: 'REVISION_CONFLICT',
          message: `نسخه سفارش (${currentRevision}) با نسخه مورد انتظار (${expectedRevision}) مطابقت ندارد.`,
          expectedRevision,
          currentRevision,
        });
      }

      const allItems = Array.isArray((order as any).cuttingListItems)
        ? ((order as any).cuttingListItems as any[])
        : [];
      const targetItems = allItems.filter(
        (it) =>
          (it as any).studioRowId === cleanRowId ||
          (it.designSnapshot as any)?.studioRowId === cleanRowId,
      );
      if (targetItems.length === 0) {
        throw new NotFoundException(`ردیف «${cleanRowId}» در این سفارش یافت نشد.`);
      }

      this.assertStudioRowNotInProduction(cleanRowId, targetItems);

      const targetItemIds = targetItems.map((i) => i.id);
      const deletedPartIds = new Set<string>(
        targetItems
          .map((i) => i.partIdKey as string | undefined)
          .filter((p): p is string => Boolean(p)),
      );
      const deletedBindingsCount = await this.deleteItemsAndBindingsInTx(tx, targetItemIds);

      const remainingItems = allItems.filter((i) => !targetItemIds.includes(i.id));
      const nextRevisionNumber = currentRevision + 1;
      let nextSnapshot: OrderSnapshot | null = null;
      let snapForRevision: Record<string, unknown> = {
        schemaVersion: ENGINE_SCHEMA_VERSION,
        engineVersion: '0.1.0',
        orderId: order.id,
        revision: nextRevisionNumber,
        workshopStandardsSnapshot: initialWorkshopStandards(),
        approvedPartsSnapshot: [],
        manufacturingSnapshot: emptyManufacturingSnapshot(),
      };
      let standardsForRevision: Record<string, unknown> = initialWorkshopStandards() as unknown as Record<string, unknown>;
      let dfmStatus = 'OK';

      if ((order as any).engineSnapshot) {
        try {
          const parsed = readOrderSnapshot((order as any).engineSnapshot);
          if (parsed.kind === 'APPROVED') {
            const prevSnap = parsed.snapshot;
            standardsForRevision = JSON.parse(JSON.stringify(prevSnap.workshopStandardsSnapshot));
            const remainingParts = prevSnap.approvedPartsSnapshot.filter(
              (p) => (p as any).studioRowId !== cleanRowId && !deletedPartIds.has(p.partId),
            );
            const remainingPartIds = new Set(remainingParts.map((p) => p.partId));
            const deletedFaceIds = new Set<string>([
              ...deletedPartIds,
              ...this.collectFaceCanvasIdsFromItems(targetItems),
            ]);
            const keptFaceIds = this.collectFaceCanvasIdsFromItems(remainingItems);
            const rowPartPrefix = `${order.id}/${cleanRowId}/`;
            const prevMfg = JSON.parse(JSON.stringify(prevSnap.manufacturingSnapshot)) as ManufacturingSnapshot;
            const filteredDfmIssues = prevMfg.dfm.issues.filter((iss) => {
              const pid = iss.anchor?.partId;
              if (pid && (deletedPartIds.has(pid) || pid.startsWith(rowPartPrefix))) {
                return false;
              }
              return true;
            });
            const keptPlacements = (prevMfg.placements3D ?? []).filter(
              (p) => p.studioRowId !== cleanRowId && !deletedPartIds.has(p.partId),
            );
            const keptAssemblyGroups = (prevMfg.assemblyGroups ?? []).filter(
              (ag) => ag.studioRowId !== cleanRowId,
            );
            const keptManufacturingBlanks = (prevMfg.manufacturingBlanks ?? []).filter(
              (mb) => mb.studioRowId !== cleanRowId,
            );
            const keptFinishedPieces = (prevMfg.finishedPieces ?? []).filter(
              (fp) => fp.studioRowId !== cleanRowId,
            );
            const keptSurfaceSummary = (prevMfg.surfaceSummary ?? []).filter(
              (ss) => ss.studioRowId !== cleanRowId && (!ss.partId || !deletedPartIds.has(ss.partId)),
            );
            const filteredMfg: ManufacturingSnapshot = {
              resolvedFaceCanvases:
                remainingParts.length === 0
                  ? []
                  : prevMfg.resolvedFaceCanvases.filter(
                      (fc) => keptFaceIds.has(fc.faceId) || !deletedFaceIds.has(fc.faceId),
                    ),
              columnGeometries:
                remainingParts.length === 0
                  ? []
                  : prevMfg.columnGeometries.filter((cg) => !deletedPartIds.has(cg.partId)),
              curveDevelopments:
                remainingParts.length === 0
                  ? []
                  : prevMfg.curveDevelopments.filter((cd) => !deletedPartIds.has(cd.partId)),
              seamPlacements:
                remainingParts.length === 0
                  ? []
                  : prevMfg.seamPlacements.filter((sp) => !deletedPartIds.has(sp.partId)),
              slotCouplings:
                remainingParts.length === 0
                  ? []
                  : prevMfg.slotCouplings.filter((sc) => !deletedPartIds.has(sc.partId)),
              dfm:
                remainingParts.length === 0
                  ? { status: 'OK', issues: [] }
                  : aggregateDfmIssues(filteredDfmIssues),
              ...(remainingParts.length > 0 && keptPlacements.length > 0 ? { placements3D: keptPlacements } : {}),
              ...(remainingParts.length > 0 && keptAssemblyGroups.length > 0 ? { assemblyGroups: keptAssemblyGroups } : {}),
              ...(remainingParts.length > 0 && keptManufacturingBlanks.length > 0 ? { manufacturingBlanks: keptManufacturingBlanks } : {}),
              ...(remainingParts.length > 0 && keptFinishedPieces.length > 0 ? { finishedPieces: keptFinishedPieces } : {}),
              ...(remainingParts.length > 0 && keptSurfaceSummary.length > 0 ? { surfaceSummary: keptSurfaceSummary } : {}),
            };
            dfmStatus = filteredMfg.dfm.status;
            if (remainingParts.length > 0) {
              nextSnapshot = reviseOrderSnapshot(prevSnap, {
                workshopStandardsSnapshot: standardsForRevision as any,
                approvedPartsSnapshot: JSON.parse(JSON.stringify(remainingParts)),
                manufacturingSnapshot: filteredMfg,
              });
              snapForRevision = nextSnapshot as unknown as Record<string, unknown>;
            } else {
              snapForRevision = {
                schemaVersion: prevSnap.schemaVersion,
                engineVersion: prevSnap.engineVersion,
                orderId: order.id,
                revision: nextRevisionNumber,
                workshopStandardsSnapshot: standardsForRevision,
                approvedPartsSnapshot: [],
                manufacturingSnapshot: filteredMfg,
              };
            }
          }
        } catch {
          // keep empty fallback
        }
      }

      const responsePayload: Record<string, unknown> = {
        orderId: order.id,
        studioRowId: cleanRowId,
        deletedItemsCount: targetItemIds.length,
        deletedBindingsCount,
        remainingItemsCount: remainingItems.length,
        revisionNumber: nextRevisionNumber,
      };

      const revisionSchemaVersion = Number(
        (snapForRevision as any).schemaVersion ?? ENGINE_SCHEMA_VERSION,
      );
      let activeRevisionId: string | null = (order as any).activeRevisionId ?? null;
      if (typeof anyTx.productionOrderRevision?.create === 'function') {
        const createdRev = await anyTx.productionOrderRevision.create({
          data: {
            productionOrderId: order.id,
            revisionNumber: nextRevisionNumber,
            idempotencyKey,
            payloadHash,
            engineSnapshot: snapForRevision as Prisma.InputJsonValue,
            engineSchemaVersion: revisionSchemaVersion,
            engineVersion: String((snapForRevision as any).engineVersion ?? '0.1.0'),
            workshopStandardsSnapshot: standardsForRevision as Prisma.InputJsonValue,
            responsePayload: responsePayload as Prisma.InputJsonValue,
            dfmStatus,
            changedBy: actorId ? String(actorId) : null,
            reason: options?.reason?.trim() || 'DELETE_STUDIO_ROW',
            previousRevisionId: (order as any).activeRevisionId ?? null,
          },
        });
        activeRevisionId = createdRev?.id ?? activeRevisionId;
        responsePayload.activeRevisionId = activeRevisionId;
        if (typeof anyTx.productionOrderRevision?.update === 'function' && createdRev?.id) {
          await anyTx.productionOrderRevision.update({
            where: { id: createdRev.id },
            data: {
              responsePayload: responsePayload as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          engineSnapshot: nextSnapshot
            ? (nextSnapshot as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          engineSchemaVersion: nextSnapshot ? nextSnapshot.schemaVersion : null,
          currentRevisionNumber: nextRevisionNumber,
          ...(activeRevisionId ? { activeRevisionId } : {}),
        },
      });

      return responsePayload;
    });
  }

  async expandPhase1Spec(orderId: string, dto: ExpandPhase1SpecDto, currentUser?: any) {
    if (dto.studioDraft) {
      return this.compileAndSyncStudioOrder(
        orderId,
        {
          studioDraft: dto.studioDraft,
          idempotencyKey: dto.idempotencyKey,
          expectedRevision: dto.expectedRevision as number,
          acknowledgeDfmWarnings: dto.acknowledgeDfmWarnings,
          warningAcknowledgmentNote: dto.warningAcknowledgmentNote,
          allowExperimentalMaterials: dto.allowExperimentalMaterials,
          reason: dto.reason,
        },
        currentUser,
      );
    }

    if (!dto.columnSpec && !dto.curveArchSpec) {
      throw new BadRequestException('ارائه یکی از مشخصات ColumnSpec یا CurveArchSpec الزامی است.');
    }

    const stdParsed = workshopStandardsSchema.safeParse(
      dto.workshopStandards ?? initialWorkshopStandards(),
    );
    if (!stdParsed.success) {
      throw new BadRequestException({
        error: 'INVALID_WORKSHOP_STANDARDS',
        message: 'استانداردهای کارگاه نامعتبر است.',
        issues: stdParsed.error.issues,
      });
    }
    const standards: WorkshopStandards = stdParsed.data;

    const bindingMode: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING' =
      dto.bindingMode === 'DYNAMIC_POOL_BINDING'
        ? 'DYNAMIC_POOL_BINDING'
        : 'STRICT_SLOT_BINDING';
    const baseMaterialType = dto.materialType?.trim() || 'ام‌دی‌اف خام ۱۶ میل';
    const baseMaterialId = dto.materialId?.trim() || 'raw_mdf_16';
    const subMaterialType = dto.substructureMaterialType?.trim() || 'زیرساخت ام‌دی‌اف ۱۶ میل';
    const subMaterialId = dto.substructureMaterialId?.trim() || 'sub_mdf_16';
    const studioRowId = dto.studioRowId?.trim() || null;

    // Step 1: Compute and validate the ENTIRE expansion IN MEMORY before any DB writes!
    type PlannedChildBinding = {
      parentPartKey: string;
      parentPieceIndex: number;
      childPartKey: string;
      childPieceIndex: number;
      slotId: string;
    };
    type PlannedRowSpec = {
      partKey: string;
      partName: string;
      materialType: string;
      materialId: string;
      lengthMm: number;
      widthMm: number;
      thicknessMm: number;
      quantity: number;
      grainDirection: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';
      materialRole: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';
      partKind: 'COMPONENT' | 'SUB_ASSEMBLY';
      sheetNestable: boolean;
      materialCostExempt: boolean;
      requiresCnc: boolean;
      hasMiter45: boolean;
      routeStations: string[];
      preserveExplicitOrder: boolean;
      cncOps: Record<string, unknown>[];
      staveMeta?: unknown;
      seamPartitionMeta?: unknown;
      sheetId?: string;
      finishedRadiusMm?: number;
      skipSheetLimitCheck?: boolean;
      slotIdPrefix?: string;
    };

    const plannedItems: PlannedRowSpec[] = [];
    const plannedBindings: PlannedChildBinding[] = [];
    const manufacturing: ManufacturingSnapshot = emptyManufacturingSnapshot();
    const allIssues: DfmIssue[] = [];
    const dfmParts: DfmPartCheckInput[] = [];
    const requiredRouteStations: string[] = [];

    const makeScopedPartId = (legacyScope: string, suffix: string) =>
      studioRowId
        ? makeEnginePartId(orderId, studioRowId, suffix)
        : makeEnginePartId(orderId, legacyScope, suffix);

    const validateCutPair = (rawWidthMm: number, rawHeightMm: number, pId: string) => {
      const wCheck = validatePositiveCutDimensionMm(rawWidthMm, 'widthMm', pId);
      const hCheck = validatePositiveCutDimensionMm(rawHeightMm, 'heightMm', pId);
      if (!wCheck.ok) allIssues.push(wCheck.issue);
      if (!hCheck.ok) allIssues.push(hCheck.issue);
      if (!wCheck.ok || !hCheck.ok) return null;
      return { widthMm: wCheck.valueMm, heightMm: hCheck.valueMm };
    };

    if (dto.columnSpec) {
      const colCountRaw = dto.quantity !== undefined ? Number(dto.quantity) : 1;
      if (!Number.isInteger(colCountRaw) || colCountRaw < 1) {
        throw new BadRequestException({
          error: 'INVALID_DIMENSIONS',
          issues: [
            {
              code: 'INVALID_DIMENSIONS',
              severity: 'BLOCKED',
              message: 'تعداد ستون باید عدد صحیح مثبت باشد.',
              anchor: { field: 'quantity' },
            },
          ],
        });
      }
      const colCount = colCountRaw;

      const solvedCol = solveColumnSpec(dto.columnSpec as unknown as ColumnSpec, {
        columnCount: colCount,
        bulkheadSpacingMm: standards.bulkheadSpacingMm,
        bulkheadClearanceMm: standards.bulkheadClearanceMm,
      });
      if (solvedCol.status === 'BLOCKED') {
        throw new BadRequestException({
          error: 'COLUMN_SPEC_BLOCKED',
          issues: solvedCol.issues,
        });
      }
      allIssues.push(...(solvedCol.issues || []));

      const defaultAssmRoute =
        dto.assemblyRoute && dto.assemblyRoute.length > 0
          ? dto.assemblyRoute
          : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
      requiredRouteStations.push(...defaultAssmRoute);

      if (solvedCol.kind === 'COMPOSITE_STRIPS') {
        for (const bom of solvedCol.bomParts) {
          const totalQty = bom.quantity * colCount;
          const role =
            (bom.role as string) === 'HIDDEN_SUBSTRUCTURE' ||
            (bom.role as string) === 'HIDDEN_WALL'
              ? 'HIDDEN_SUBSTRUCTURE'
              : 'VISIBLE_FACADE';
          const hasBevel = Object.values(bom.edgeBevelsDeg || {}).some(
            (v) => typeof v === 'number' && Math.abs(v) > 0.1,
          );
          const pKey = makeScopedPartId('col-strip', bom.partKey);
          const dims = validateCutPair(bom.widthMm, bom.heightMm, pKey);
          if (!dims) continue;
          const thkCheck = validatePositiveCutDimensionMm(bom.thicknessMm, 'thicknessMm', pKey);
          if (!thkCheck.ok) {
            allIssues.push(thkCheck.issue);
            continue;
          }
          const routeStations = hasBevel ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'];
          plannedItems.push({
            partKey: pKey,
            partName: `ستون — ${bom.stripId}`,
            materialType: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : baseMaterialType,
            materialId: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : baseMaterialId,
            lengthMm: dims.heightMm,
            widthMm: dims.widthMm,
            thicknessMm: thkCheck.valueMm,
            quantity: totalQty,
            grainDirection: 'NONE',
            materialRole: role,
            partKind: 'COMPONENT',
            sheetNestable: true,
            materialCostExempt: false,
            requiresCnc: hasBevel,
            hasMiter45: hasBevel,
            routeStations,
            preserveExplicitOrder: true,
            cncOps: hasBevel ? [{ type: 'EDGE_BEVEL', edgeBevelsDeg: bom.edgeBevelsDeg }] : [],
            sheetId: dto.sheetId,
          });
          dfmParts.push({
            partId: pKey,
            cutDims: dims,
            materialId: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : baseMaterialId,
            sheetId: dto.sheetId,
            cncBedId: dto.cncBedId,
            requiresCnc: hasBevel,
            thicknessMm: thkCheck.valueMm,
          });
        }

        const bhKey = makeScopedPartId('col-bh', 'bulkhead');
        if (solvedCol.bulkheads.length > 0) {
          const firstBh = solvedCol.bulkheads[0]!;
          const totalBh = solvedCol.bulkheads.length * colCount;
          const dims = validateCutPair(firstBh.widthMm ?? 0, firstBh.depthMm ?? 0, bhKey);
          if (dims) {
            plannedItems.push({
              partKey: bhKey,
              partName: 'بک‌هد داخلی ستون (Bulkhead)',
              materialType: subMaterialType,
              materialId: subMaterialId,
              lengthMm: dims.heightMm,
              widthMm: dims.widthMm,
              thicknessMm: 16,
              quantity: totalBh,
              grainDirection: 'NONE',
              materialRole: 'HIDDEN_SUBSTRUCTURE',
              partKind: 'COMPONENT',
              sheetNestable: true,
              materialCostExempt: false,
              requiresCnc: true,
              hasMiter45: false,
              routeStations: ['CNC', 'ASSM'],
              preserveExplicitOrder: true,
              cncOps: [{ type: 'BULKHEAD_PROFILE', bulkheadCount: solvedCol.bulkheads.length }],
              sheetId: dto.sheetId,
            });
            dfmParts.push({
              partId: bhKey,
              cutDims: dims,
              materialId: subMaterialId,
              sheetId: dto.sheetId,
              cncBedId: dto.cncBedId,
              requiresCnc: true,
              thicknessMm: 16,
            });
          }
        }

        const subAsmPartKey = makeScopedPartId('col-asm', 'subassembly');
        const subDims = validateCutPair(
          solvedCol.boundingDims?.widthMm ?? solvedCol.bomParts[0]?.widthMm ?? 0,
          solvedCol.heightMm,
          subAsmPartKey,
        );
        if (subDims) {
          const stripCursors = new Map<string, number>();
          let bhCursor = 0;

          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            const colPieces = solvedCol.componentPieces.filter(
              (cp) => cp.columnIndex === colIdx,
            );
            const colAsmPartIdKey = makeScopedPartId('col-asm', `col-${colIdx + 1}`);
            plannedItems.push({
              partKey: colAsmPartIdKey,
              partName: `ستون مونتاژشده #${colIdx + 1}`,
              materialType: baseMaterialType,
              materialId: baseMaterialId,
              lengthMm: subDims.heightMm,
              widthMm: subDims.widthMm,
              thicknessMm: solvedCol.bomParts[0]?.thicknessMm ?? 16,
              quantity: 1,
              grainDirection: 'NONE',
              materialRole: 'VISIBLE_FACADE',
              partKind: 'SUB_ASSEMBLY',
              sheetNestable: false,
              materialCostExempt: true,
              requiresCnc: false,
              hasMiter45: false,
              routeStations: defaultAssmRoute,
              preserveExplicitOrder: dto.preserveExplicitOrder ?? true,
              cncOps: [],
            });

            for (const cp of colPieces) {
              const childKey = makeScopedPartId('col-strip', cp.stripId);
              const cursor = (stripCursors.get(cp.stripId) ?? 0) + 1;
              stripCursors.set(cp.stripId, cursor);
              plannedBindings.push({
                parentPartKey: colAsmPartIdKey,
                parentPieceIndex: 1,
                childPartKey: childKey,
                childPieceIndex: cursor,
                slotId: `col-${colIdx + 1}-${cp.partKey}`,
              });
            }

            for (const bh of solvedCol.bulkheads) {
              bhCursor += 1;
              plannedBindings.push({
                parentPartKey: colAsmPartIdKey,
                parentPieceIndex: 1,
                childPartKey: bhKey,
                childPieceIndex: bhCursor,
                slotId: `col-${colIdx + 1}-${bh.bulkheadId}`,
              });
            }
          }
        }
      } else {
        // REGULAR / RECT_CHAMFERED / CUSTOM_POLYGON / RECT_FILLETED
        const colAsmPartIdKey = makeScopedPartId('poly-col', 'subassembly');
        const polyStaves =
          solvedCol.kind === 'RECT_FILLETED' ? solvedCol.flatStaves : solvedCol.staves;
        for (const stave of polyStaves) {
          const pKey = makeScopedPartId('stave', stave.partKey);
          const dims = validateCutPair(stave.widthMm, stave.heightMm, pKey);
          if (!dims) continue;
          const thkCheck = validatePositiveCutDimensionMm(stave.thicknessMm, 'thicknessMm', pKey);
          if (!thkCheck.ok) {
            allIssues.push(thkCheck.issue);
            continue;
          }
          const role =
            (stave.role as string) === 'HIDDEN_SUBSTRUCTURE' ||
            (stave.role as string) === 'HIDDEN_WALL'
              ? 'HIDDEN_SUBSTRUCTURE'
              : 'VISIBLE_FACADE';
          plannedItems.push({
            partKey: pKey,
            partName: `لت ستون ${stave.faceId}`,
            materialType: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialType : baseMaterialType,
            materialId: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : baseMaterialId,
            lengthMm: dims.heightMm,
            widthMm: dims.widthMm,
            thicknessMm: thkCheck.valueMm,
            quantity: colCount,
            grainDirection: 'NONE',
            materialRole: role,
            partKind: 'COMPONENT',
            sheetNestable: true,
            materialCostExempt: false,
            requiresCnc: true,
            hasMiter45: true,
            routeStations: ['SAW', 'CNC', 'ASSM'],
            preserveExplicitOrder: true,
            cncOps: [
              {
                type: 'MITER_STAVE',
                leftBevelDeg: stave.leftBevelDeg,
                rightBevelDeg: stave.rightBevelDeg,
              },
            ],
            sheetId: dto.sheetId,
          });
          dfmParts.push({
            partId: pKey,
            cutDims: dims,
            materialId: role === 'HIDDEN_SUBSTRUCTURE' ? subMaterialId : baseMaterialId,
            sheetId: dto.sheetId,
            cncBedId: dto.cncBedId,
            requiresCnc: true,
            thicknessMm: thkCheck.valueMm,
          });
          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            plannedBindings.push({
              parentPartKey: `${colAsmPartIdKey}#${colIdx + 1}`,
              parentPieceIndex: 1,
              childPartKey: pKey,
              childPieceIndex: colIdx + 1,
              slotId: `col-${colIdx + 1}-${stave.partKey}`,
            });
          }
        }

        for (const bh of solvedCol.bulkheads) {
          const pKey = makeScopedPartId('bh', bh.bulkheadId);
          const dims = validateCutPair(bh.widthMm ?? 0, bh.depthMm ?? 0, pKey);
          if (!dims) continue;
          plannedItems.push({
            partKey: pKey,
            partName: `بک‌هد ستون ${bh.bulkheadId}`,
            materialType: subMaterialType,
            materialId: subMaterialId,
            lengthMm: dims.heightMm,
            widthMm: dims.widthMm,
            thicknessMm: 16,
            quantity: colCount,
            grainDirection: 'NONE',
            materialRole: 'HIDDEN_SUBSTRUCTURE',
            partKind: 'COMPONENT',
            sheetNestable: true,
            materialCostExempt: false,
            requiresCnc: true,
            hasMiter45: false,
            routeStations: ['CNC', 'ASSM'],
            preserveExplicitOrder: true,
            cncOps: [{ type: 'POLYGON_BULKHEAD', bulkheadId: bh.bulkheadId }],
            sheetId: dto.sheetId,
          });
          dfmParts.push({
            partId: pKey,
            cutDims: dims,
            materialId: subMaterialId,
            sheetId: dto.sheetId,
            cncBedId: dto.cncBedId,
            requiresCnc: true,
            thicknessMm: 16,
          });
          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            plannedBindings.push({
              parentPartKey: `${colAsmPartIdKey}#${colIdx + 1}`,
              parentPieceIndex: 1,
              childPartKey: pKey,
              childPieceIndex: colIdx + 1,
              slotId: `col-${colIdx + 1}-${bh.bulkheadId}`,
            });
          }
        }

        const polySubDims = validateCutPair(
          polyStaves[0]?.widthMm ?? (solvedCol.kind === 'RECT_FILLETED' ? solvedCol.widthMm : 0),
          solvedCol.heightMm,
          colAsmPartIdKey,
        );
        if (polySubDims) {
          for (let colIdx = 0; colIdx < colCount; colIdx++) {
            plannedItems.push({
              partKey: `${colAsmPartIdKey}#${colIdx + 1}`,
              partName: `ستون ${solvedCol.kind} #${colIdx + 1}`,
              materialType: baseMaterialType,
              materialId: baseMaterialId,
              lengthMm: polySubDims.heightMm,
              widthMm: polySubDims.widthMm,
              thicknessMm: solvedCol.thicknessMm || 16,
              quantity: 1,
              grainDirection: 'NONE',
              materialRole: 'VISIBLE_FACADE',
              partKind: 'SUB_ASSEMBLY',
              sheetNestable: false,
              materialCostExempt: true,
              requiresCnc: false,
              hasMiter45: false,
              routeStations: defaultAssmRoute,
              preserveExplicitOrder: dto.preserveExplicitOrder ?? true,
              cncOps: [],
            });
          }
        }

        manufacturing.columnGeometries.push({
          partId: colAsmPartIdKey,
          kind: solvedCol.kind,
          heightMm: solvedCol.heightMm,
          outerVertices: solvedCol.outerVertices,
          ...(solvedCol.innerVertices ? { innerVertices: solvedCol.innerVertices } : {}),
          edges: solvedCol.edges.map((e) => ({
            edgeIndex: e.edgeIndex,
            faceId: e.faceId,
            lengthMm: e.lengthMm,
            interiorAngleDeg: e.interiorAngleDeg,
            edgeBevelDeg: e.edgeBevelDeg,
            role: e.role,
          })),
          bulkheads: solvedCol.bulkheads.map((b) => ({
            bulkheadId: b.bulkheadId,
            zMm: b.zMm,
            role: 'HIDDEN_SUBSTRUCTURE' as const,
            sheetNestable: true as const,
            materialCostExempt: false as const,
            ...(b.vertices ? { vertices: b.vertices } : {}),
            ...(b.widthMm ? { widthMm: b.widthMm } : {}),
            ...(b.depthMm ? { depthMm: b.depthMm } : {}),
            clearanceMm: b.clearanceMm,
          })),
        });
      }
    }

    if (dto.curveArchSpec) {
      const parsedSpec = dto.curveArchSpec as unknown as CurveArchSpec;
      const matLimit = standards.materialLimits[baseMaterialId];
      const arcSolveOverrides: Record<number, { adhesiveMm?: number; veneerMm?: number }> = {};
      if (dto.arcOverrides) {
        for (const [idxStr, ov] of Object.entries(dto.arcOverrides)) {
          const idx = Number(idxStr);
          const ovObj = (ov ?? {}) as Record<string, any>;
          const ovMatLimit =
            typeof ovObj.materialId === 'string'
              ? standards.materialLimits[ovObj.materialId]
              : undefined;
          arcSolveOverrides[idx] = {
            adhesiveMm:
              typeof ovObj.adhesiveMm === 'number'
                ? ovObj.adhesiveMm
                : (ovMatLimit?.adhesiveMm ?? matLimit?.adhesiveMm ?? 0),
            veneerMm:
              typeof ovObj.veneerMm === 'number'
                ? ovObj.veneerMm
                : (ovMatLimit?.veneerMm ?? matLimit?.veneerMm ?? 0),
          };
        }
      }

      const solvedCurve = solveCurveArch(parsedSpec, {
        ribSpacingMm: standards.ribSpacingMm,
        studSpacingMm: standards.studSpacingMm,
        standardStudWidthMm: standards.standardStudWidthMm ?? 18,
        minEdgeBearingMm: standards.minEdgeBearingMm ?? 18,
        adhesiveMm: matLimit?.adhesiveMm ?? 0,
        veneerMm: matLimit?.veneerMm ?? 0,
        trimAllowanceStartMm: dto.trimAllowanceStartMm ?? 0,
        trimAllowanceEndMm: dto.trimAllowanceEndMm ?? 0,
        ...(Object.keys(arcSolveOverrides).length > 0 ? { arcOverrides: arcSolveOverrides } : {}),
      });
      if (solvedCurve.status === 'BLOCKED') {
        throw new BadRequestException({
          error: 'CURVE_SPEC_BLOCKED',
          issues: solvedCurve.issues,
        });
      }
      allIssues.push(...(solvedCurve.issues || []));

      const defaultArchRoute =
        dto.assemblyRoute && dto.assemblyRoute.length > 0
          ? dto.assemblyRoute
          : ['ASSM', 'VENEER_PRESS', 'TRIM', 'QC_PACK'];
      requiredRouteStations.push('CNC', ...defaultArchRoute);

      const curvePartIdKey = makeScopedPartId('curve-arch', 'subassembly');
      const scopeArcs = Boolean(studioRowId) || parsedSpec.kind === 'DOUBLE_EDGE';
      const subDims = validateCutPair(
        solvedCurve.finishedRadiusMm * 2,
        solvedCurve.heightMm,
        curvePartIdKey,
      );
      if (subDims) {
        plannedItems.push({
          partKey: curvePartIdKey,
          partName: `قوس منحنی ${solvedCurve.kind} (R=${solvedCurve.finishedRadiusMm})`,
          materialType: baseMaterialType,
          materialId: baseMaterialId,
          lengthMm: subDims.heightMm,
          widthMm: subDims.widthMm,
          thicknessMm: 16,
          quantity: 1,
          grainDirection: 'NONE',
          materialRole: 'VISIBLE_FACADE',
          partKind: 'SUB_ASSEMBLY',
          sheetNestable: false,
          materialCostExempt: true,
          requiresCnc: false,
          hasMiter45: false,
          routeStations: defaultArchRoute,
          preserveExplicitOrder: dto.preserveExplicitOrder ?? true,
          cncOps: [],
        });
      }

      const seamJointAllowancePerSideMm = dto.seamJointAllowancePerSideMm ?? 0;

      for (const arc of solvedCurve.arcs) {
        const arcOv = (dto.arcOverrides?.[String(arc.arcIndex)] ?? {}) as Record<string, any>;
        const arcMatId =
          typeof arcOv.materialId === 'string' && arcOv.materialId.trim()
            ? arcOv.materialId.trim()
            : baseMaterialId;
        const arcMatType =
          typeof arcOv.materialType === 'string' && arcOv.materialType.trim()
            ? arcOv.materialType.trim()
            : baseMaterialType;
        const arcSheetId =
          typeof arcOv.sheetId === 'string' && arcOv.sheetId.trim()
            ? arcOv.sheetId.trim()
            : dto.sheetId;

        // Ribs for this arc
        for (const rib of arc.ribs) {
          const suffix = scopeArcs
            ? rib.ribId.startsWith(`arc${arc.arcIndex}-`)
              ? rib.ribId
              : `arc${arc.arcIndex}-rib-${rib.ribId}`
            : `rib-${rib.ribId}`;
          const pKey = makeScopedPartId('curve-child', suffix);
          const dims = validateCutPair(rib.outerRadiusMm, rib.outerRadiusMm * 2, pKey);
          if (!dims) continue;
          plannedItems.push({
            partKey: pKey,
            partName: `دنده قوس ${rib.ribId}`,
            materialType: subMaterialType,
            materialId: subMaterialId,
            lengthMm: dims.heightMm,
            widthMm: dims.widthMm,
            thicknessMm: 16,
            quantity: 1,
            grainDirection: 'NONE',
            materialRole: 'HIDDEN_SUBSTRUCTURE',
            partKind: 'COMPONENT',
            sheetNestable: true,
            materialCostExempt: false,
            requiresCnc: true,
            hasMiter45: false,
            routeStations: ['CNC', 'ASSM'],
            preserveExplicitOrder: true,
            cncOps: [
              {
                type: 'CURVED_RIB_CONTOUR',
                ribId: rib.ribId,
                outerRadiusMm: rib.outerRadiusMm,
                zMm: rib.zMm,
              },
            ],
            sheetId: arcSheetId,
          });
          dfmParts.push({
            partId: pKey,
            cutDims: dims,
            materialId: subMaterialId,
            sheetId: arcSheetId,
            cncBedId: dto.cncBedId,
            requiresCnc: true,
            thicknessMm: 16,
          });
          plannedBindings.push({
            parentPartKey: curvePartIdKey,
            parentPieceIndex: 1,
            childPartKey: pKey,
            childPieceIndex: 1,
            slotId: scopeArcs ? `arc${arc.arcIndex}-${rib.ribId}` : `curve-${rib.ribId}`,
          });
        }

        // Studs for this arc (no hardcoded 18mm clamping!)
        for (let sIdx = 0; sIdx < arc.studs.length; sIdx++) {
          const stud = arc.studs[sIdx]!;
          const suffix = scopeArcs
            ? `arc${arc.arcIndex}-stud-${sIdx}-${stud.studId}`
            : `stud-${sIdx}-${stud.studId}`;
          const pKey = makeScopedPartId('curve-child', suffix);
          const dims = validateCutPair(stud.widthMm, solvedCurve.heightMm, pKey);
          if (!dims) continue;
          plannedItems.push({
            partKey: pKey,
            partName: `استاد قوس ${stud.studId}`,
            materialType: subMaterialType,
            materialId: subMaterialId,
            lengthMm: dims.heightMm,
            widthMm: dims.widthMm,
            thicknessMm: 16,
            quantity: 1,
            grainDirection: 'NONE',
            materialRole: 'HIDDEN_SUBSTRUCTURE',
            partKind: 'COMPONENT',
            sheetNestable: true,
            materialCostExempt: false,
            requiresCnc: true,
            hasMiter45: false,
            routeStations: ['CNC', 'ASSM'],
            preserveExplicitOrder: true,
            cncOps: [
              {
                type: 'VERTICAL_SLOTTED_STUD',
                studId: stud.studId,
                thetaRad: stud.thetaRad,
              },
            ],
            sheetId: arcSheetId,
          });
          dfmParts.push({
            partId: pKey,
            cutDims: dims,
            materialId: subMaterialId,
            sheetId: arcSheetId,
            cncBedId: dto.cncBedId,
            requiresCnc: true,
            thicknessMm: 16,
          });
          plannedBindings.push({
            parentPartKey: curvePartIdKey,
            parentPieceIndex: 1,
            childPartKey: pKey,
            childPieceIndex: 1,
            slotId: scopeArcs
              ? `arc${arc.arcIndex}-stud-${sIdx}-${stud.studId}`
              : `curve-stud-${sIdx}-${stud.studId}`,
          });
        }

        if (arc.method === 'SEGMENTED_FACETED' && arc.segmented) {
          // D2 & S6: SEGMENTED_FACETED bypasses placeCurveSeams and emits discrete staves
          const staveLayer = arc.layers[0];
          const staveMatId =
            arcOv.layerMaterialIds?.[0] ??
            arc.layerMaterialIds?.['0'] ??
            dto.layerMaterialIds?.['0'] ??
            arcMatId;
          const staveMatType =
            arcOv.layerMaterialTypes?.[0] ??
            dto.layerMaterialTypes?.['0'] ??
            arcMatType;
          const staveSheetId =
            arcOv.layerSheetIds?.[0] ??
            arc.layerSheetIds?.['0'] ??
            dto.layerSheetIds?.['0'] ??
            arcSheetId;

          for (const stave of arc.segmented.staves) {
            const suffix = scopeArcs
              ? `arc${arc.arcIndex}-stave-${stave.staveIndex}`
              : `stave-${stave.staveIndex}`;
            const pKey = makeScopedPartId('curve-child', suffix);
            const dims = validateCutPair(stave.rawCutBlankWidthMm, solvedCurve.heightMm, pKey);
            if (!dims) continue;
            plannedItems.push({
              partKey: pKey,
              partName: `لت قوس ${arc.arcIndex + 1}-${stave.staveIndex + 1}`,
              materialType: staveMatType,
              materialId: staveMatId,
              lengthMm: dims.heightMm,
              widthMm: dims.widthMm,
              thicknessMm: arc.segmented.segmentThicknessMm,
              quantity: 1,
              grainDirection: stave.grainDirection,
              materialRole: staveLayer?.role ?? 'VISIBLE_FACADE',
              partKind: 'COMPONENT',
              sheetNestable: true,
              materialCostExempt: false,
              requiresCnc: true,
              hasMiter45: true,
              routeStations: ['SAW', 'CNC', 'MITER', 'ASSM'],
              preserveExplicitOrder: true,
              cncOps: [
                {
                  type: 'STAVE_BEVEL',
                  arcIndex: arc.arcIndex,
                  staveIndex: stave.staveIndex,
                  leftBevelDeg: stave.leftBevelDeg,
                  rightBevelDeg: stave.rightBevelDeg,
                  assemblySequenceIndex: stave.assemblySequenceIndex,
                },
              ],
              staveMeta: stave,
              sheetId: staveSheetId,
            });
            dfmParts.push({
              partId: pKey,
              cutDims: dims,
              materialId: staveMatId,
              sheetId: staveSheetId,
              cncBedId: dto.cncBedId,
              requiresCnc: true,
              grainLocked: stave.grainDirection !== 'NONE',
              thicknessMm: arc.segmented.segmentThicknessMm,
            });
            plannedBindings.push({
              parentPartKey: curvePartIdKey,
              parentPieceIndex: 1,
              childPartKey: pKey,
              childPieceIndex: 1,
              slotId: suffix,
            });
          }
        } else {
          // Continuous curved skins: resolve independent per-layer sheet limits (NO 750mm default!)
          const layerSheetLimits: Record<number, LayerSeamLimit> = {};
          const resolvedSheetIdsByLayer = new Map<number, string>();
          let layerLimitBlocked = false;

          for (const layer of arc.layers) {
            const lMatId =
              arcOv.layerMaterialIds?.[layer.layerIndex] ??
              layer.materialId ??
              dto.layerMaterialIds?.[String(layer.layerIndex)] ??
              arcMatId;
            const lSheetId =
              arcOv.layerSheetIds?.[layer.layerIndex] ??
              layer.sheetId ??
              dto.layerSheetIds?.[String(layer.layerIndex)] ??
              arcSheetId;
            const lGrain = layer.grainDirection ?? arc.grainDirection ?? 'NONE';

            const resolvedSpan = resolveLayerUsefulSheetSpan(standards, {
              sheetId: lSheetId,
              materialId: lMatId,
              thicknessMm: layer.thicknessMm,
              curvatureDirection: arc.curvatureDirection,
              grainDirection: lGrain,
              partHeightMm: solvedCurve.heightMm,
              partId: curvePartIdKey,
            });

            if (!resolvedSpan.ok) {
              if (
                resolvedSpan.issue.code === 'SHEET_LIMIT_MISSING' &&
                dto.maxSheetSpanMm !== undefined
              ) {
                layerSheetLimits[layer.layerIndex] = {
                  usefulSheetSpanMm: dto.maxSheetSpanMm,
                };
              } else {
                allIssues.push(resolvedSpan.issue);
                layerLimitBlocked = true;
              }
            } else {
              layerSheetLimits[layer.layerIndex] = {
                usefulSheetSpanMm: resolvedSpan.value.usefulSpanMm,
                sheetId: resolvedSpan.value.sheetId,
              };
              resolvedSheetIdsByLayer.set(layer.layerIndex, resolvedSpan.value.sheetId);
            }
          }

          if (!layerLimitBlocked) {
            const seamResult = placeCurveSeams({
              partId: curvePartIdKey,
              ...(scopeArcs ? { arcIndex: arc.arcIndex } : {}),
              layers: arc.layers,
              studs: arc.studs,
              layerSheetLimits,
              policy: parsedSpec.seams,
              standardStudWidthMm: standards.standardStudWidthMm ?? 18,
              minEdgeBearingMm: standards.minEdgeBearingMm ?? 18,
              seamJointAllowancePerSideMm,
            });

            allIssues.push(...(seamResult.issues || []));
            if (seamResult.status !== 'BLOCKED') {
              const minStagger = seamResult.minAchievedStaggerMm;
              for (const lp of seamResult.layerPlacements) {
                manufacturing.seamPlacements.push({
                  partId: curvePartIdKey,
                  ...(scopeArcs ? { arcIndex: arc.arcIndex } : {}),
                  layerIndex: lp.layerIndex,
                  ...(lp.usefulSheetSpanMm !== undefined
                    ? { usefulSheetSpanMm: lp.usefulSheetSpanMm }
                    : {}),
                  ...(lp.seamJointAllowancePerSideMm !== undefined
                    ? { seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm }
                    : {}),
                  seams: lp.seams.map((sm) => ({
                    seamId: sm.seamId,
                    studId: sm.studId,
                    thetaRad: sm.thetaRad,
                    arcPositionMm: sm.arcPositionMm,
                    support: sm.support,
                    supportStudWidthMm: sm.supportStudWidthMm,
                    auxiliaryDoubleStudInserted: sm.auxiliaryDoubleStudInserted,
                  })),
                  ...(minStagger !== undefined ? { minAchievedStaggerMm: minStagger } : {}),
                  ...(lp.rawPieceLengthsMm ? { rawPieceLengthsMm: [...lp.rawPieceLengthsMm] } : {}),
                  ...(lp.pieceLengthsMm ? { pieceLengthsMm: [...lp.pieceLengthsMm] } : {}),
                  ...(lp.auxiliaryStuds.length
                    ? {
                        auxiliaryStuds: lp.auxiliaryStuds.map((st) => ({
                          studId: st.studId,
                          thetaRad: st.thetaRad,
                          arcPositionMm: st.arcPositionMm,
                          widthMm: st.widthMm,
                          role: 'HIDDEN_SUBSTRUCTURE' as const,
                          sheetNestable: true as const,
                        })),
                      }
                    : {}),
                });
              }

              // Emit auxiliary double studs for this arc
              for (let aIdx = 0; aIdx < seamResult.auxiliaryStuds.length; aIdx++) {
                const auxStud = seamResult.auxiliaryStuds[aIdx]!;
                const suffix = scopeArcs
                  ? `arc${arc.arcIndex}-aux-stud-${aIdx}-${auxStud.studId}`
                  : `aux-stud-${aIdx}-${auxStud.studId}`;
                const pKey = makeScopedPartId('curve-child', suffix);
                const dims = validateCutPair(auxStud.widthMm, auxStud.heightMm, pKey);
                if (!dims) continue;
                plannedItems.push({
                  partKey: pKey,
                  partName: `استاد دوبل کمکی درز ${auxStud.studId}`,
                  materialType: subMaterialType,
                  materialId: subMaterialId,
                  lengthMm: dims.heightMm,
                  widthMm: dims.widthMm,
                  thicknessMm: 16,
                  quantity: 1,
                  grainDirection: 'NONE',
                  materialRole: 'HIDDEN_SUBSTRUCTURE',
                  partKind: 'COMPONENT',
                  sheetNestable: true,
                  materialCostExempt: false,
                  requiresCnc: true,
                  hasMiter45: false,
                  routeStations: ['CNC', 'ASSM'],
                  preserveExplicitOrder: true,
                  cncOps: [{ type: 'AUX_DOUBLE_STUD', studId: auxStud.studId, arcIndex: arc.arcIndex }],
                  sheetId: arcSheetId,
                });
                dfmParts.push({
                  partId: pKey,
                  cutDims: dims,
                  materialId: subMaterialId,
                  sheetId: arcSheetId,
                  cncBedId: dto.cncBedId,
                  requiresCnc: true,
                  thicknessMm: 16,
                });
                plannedBindings.push({
                  parentPartKey: curvePartIdKey,
                  parentPieceIndex: 1,
                  childPartKey: pKey,
                  childPieceIndex: 1,
                  slotId: scopeArcs
                    ? `arc${arc.arcIndex}-aux-${aIdx}-${auxStud.studId}`
                    : `curve-aux-${aIdx}-${auxStud.studId}`,
                });
              }

              // D1: Emit real partitioned cutting list pieces (pieceLengthsMm)
              for (const layer of arc.layers) {
                const lp = seamResult.layerPlacements.find(
                  (p) => p.layerIndex === layer.layerIndex,
                );
                const lMatId =
                  arcOv.layerMaterialIds?.[layer.layerIndex] ??
                  layer.materialId ??
                  dto.layerMaterialIds?.[String(layer.layerIndex)] ??
                  arcMatId;
                const lMatType =
                  arcOv.layerMaterialTypes?.[layer.layerIndex] ??
                  dto.layerMaterialTypes?.[String(layer.layerIndex)] ??
                  arcMatType;
                const lGrain = layer.grainDirection ?? arc.grainDirection ?? 'NONE';
                const lSheetId = resolvedSheetIdsByLayer.get(layer.layerIndex);
                const isKerfCore = arc.method === 'Kerf 16+3' && layer.thicknessMm === 16;
                const requiresCnc = isKerfCore;
                const routeStations = requiresCnc ? ['SAW', 'CNC', 'ASSM'] : ['SAW', 'ASSM'];
                const cncOps =
                  isKerfCore && arc.kerf
                    ? [
                        {
                          type: 'KERF_GROOVE',
                          arcIndex: arc.arcIndex,
                          grooveCount: arc.kerf.grooveCount,
                          groovePitchMm: arc.kerf.groovePitchMm,
                          grooveDepthMm: arc.kerf.grooveDepthMm,
                          kerfWidthMm: arc.kerf.kerfWidthMm,
                        },
                      ]
                    : [];

                const rawPieces =
                  lp && lp.rawPieceLengthsMm && lp.rawPieceLengthsMm.length > 0
                    ? lp.rawPieceLengthsMm
                    : lp && lp.pieceLengthsMm.length > 0
                      ? lp.pieceLengthsMm
                      : [layer.rawCutLengthMm ?? layer.cutLengthMm];

                for (let pieceIdx = 0; pieceIdx < rawPieces.length; pieceIdx++) {
                  const rawLenMm = rawPieces[pieceIdx]!;
                  const suffix = scopeArcs
                    ? `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-${pieceIdx}`
                    : rawPieces.length > 1
                      ? `layer-${layer.layerIndex}-piece-${pieceIdx}`
                      : `layer-${layer.layerIndex}`;
                  const pKey = makeScopedPartId('curve-child', suffix);
                  const dims = validateCutPair(rawLenMm, solvedCurve.heightMm, pKey);
                  if (!dims) continue;

                  const adjacentSeamIds: string[] = [];
                  if (lp) {
                    if (pieceIdx > 0 && lp.seams[pieceIdx - 1]) {
                      adjacentSeamIds.push(lp.seams[pieceIdx - 1]!.seamId);
                    }
                    if (pieceIdx < lp.seams.length && lp.seams[pieceIdx]) {
                      adjacentSeamIds.push(lp.seams[pieceIdx]!.seamId);
                    }
                  }

                  plannedItems.push({
                    partKey: pKey,
                    partName:
                      rawPieces.length > 1
                        ? `پوسته خم لایه ${layer.layerIndex + 1} قطعه ${pieceIdx + 1}/${rawPieces.length} (${arc.method})`
                        : `پوسته خم لایه ${layer.layerIndex + 1} (${arc.method})`,
                    materialType: lMatType,
                    materialId: lMatId,
                    lengthMm: dims.heightMm,
                    widthMm: dims.widthMm,
                    thicknessMm: layer.thicknessMm,
                    quantity: 1,
                    grainDirection: lGrain,
                    materialRole: layer.role,
                    partKind: 'COMPONENT',
                    sheetNestable: true,
                    materialCostExempt: false,
                    requiresCnc,
                    hasMiter45: false,
                    routeStations,
                    preserveExplicitOrder: true,
                    cncOps,
                    ...(lp
                      ? {
                          seamPartitionMeta: {
                            arcIndex: arc.arcIndex,
                            layerIndex: layer.layerIndex,
                            pieceIndex: pieceIdx,
                            pieceCount: rawPieces.length,
                            seamIds: adjacentSeamIds,
                            usefulSheetSpanMm: lp.usefulSheetSpanMm,
                            seamJointAllowancePerSideMm: lp.seamJointAllowancePerSideMm,
                            rawPieceLengthMm: rawLenMm,
                          },
                        }
                      : {}),
                    sheetId: lSheetId,
                    finishedRadiusMm: arc.finishedRadiusMm,
                    skipSheetLimitCheck: true,
                  });
                  dfmParts.push({
                    partId: pKey,
                    cutDims: dims,
                    materialId: lMatId,
                    cncBedId: dto.cncBedId,
                    requiresCnc,
                    grainLocked: lGrain !== 'NONE',
                    finishedRadiusMm: arc.finishedRadiusMm,
                    thicknessMm: layer.thicknessMm,
                  });
                  plannedBindings.push({
                    parentPartKey: curvePartIdKey,
                    parentPieceIndex: 1,
                    childPartKey: pKey,
                    childPieceIndex: 1,
                    slotId: scopeArcs
                      ? `arc${arc.arcIndex}-layer-${layer.layerIndex}-piece-${pieceIdx}`
                      : rawPieces.length > 1
                        ? `curve-layer-${layer.layerIndex}-piece-${pieceIdx}`
                        : `curve-layer-${layer.layerIndex}`,
                  });
                }
              }
            }
          }
        }
      }

      const primaryArc = solvedCurve.arcs[0];
      manufacturing.curveDevelopments.push({
        partId: curvePartIdKey,
        kind: solvedCurve.kind,
        method: solvedCurve.method,
        curvatureDirection: solvedCurve.curvatureDirection,
        finishedRadiusMm: solvedCurve.finishedRadiusMm,
        sweepDeg: solvedCurve.sweepDeg,
        ribRadiusMm: solvedCurve.ribRadiusMm,
        layers: solvedCurve.layers.map((l) => ({
          layerIndex: l.layerIndex,
          role: l.role,
          thicknessMm: l.thicknessMm,
          neutralAxisRadiusMm: l.neutralAxisRadiusMm,
          ...(l.rawDevelopedArcMm !== undefined ? { rawDevelopedArcMm: l.rawDevelopedArcMm } : {}),
          developedArcMm: l.developedArcMm,
          ...(l.straightStartMm !== undefined ? { straightStartMm: l.straightStartMm } : {}),
          ...(l.straightEndMm !== undefined ? { straightEndMm: l.straightEndMm } : {}),
          ...(l.trimAllowanceStartMm !== undefined
            ? { trimAllowanceStartMm: l.trimAllowanceStartMm }
            : {}),
          ...(l.trimAllowanceEndMm !== undefined
            ? { trimAllowanceEndMm: l.trimAllowanceEndMm }
            : {}),
          ...(l.rawCutLengthMm !== undefined ? { rawCutLengthMm: l.rawCutLengthMm } : {}),
          cutLengthMm: l.cutLengthMm,
          ...(primaryArc?.layers[l.layerIndex]?.bookmatchGroup
            ? { bookmatchGroup: primaryArc.layers[l.layerIndex].bookmatchGroup }
            : {}),
          ...(primaryArc?.layers[l.layerIndex]?.grainSequence !== undefined
            ? { grainSequence: primaryArc.layers[l.layerIndex].grainSequence }
            : {}),
        })),
        ...(solvedCurve.kerf ? { kerf: solvedCurve.kerf } : {}),
        ...(solvedCurve.segmented ? { segmented: solvedCurve.segmented } : {}),
        ...(solvedCurve.ribs?.length
          ? {
              ribs: solvedCurve.ribs.map((r) => ({
                ribId: r.ribId,
                zMm: r.zMm,
                outerRadiusMm: r.outerRadiusMm,
                role: 'HIDDEN_SUBSTRUCTURE' as const,
                sheetNestable: true as const,
              })),
            }
          : {}),
        ...(solvedCurve.studs?.length
          ? {
              studs: solvedCurve.studs.map((st) => ({
                studId: st.studId,
                thetaRad: st.thetaRad,
                arcPositionMm: st.arcPositionMm,
                widthMm: st.widthMm,
                role: 'HIDDEN_SUBSTRUCTURE' as const,
                sheetNestable: true as const,
              })),
            }
          : {}),
        arcs: solvedCurve.arcs.map((a) => ({
          arcIndex: a.arcIndex,
          method: a.method,
          curvatureDirection: a.curvatureDirection,
          finishedRadiusMm: a.finishedRadiusMm,
          sweepDeg: a.sweepDeg,
          ribRadiusMm: a.ribRadiusMm,
          leadingStraightMm: a.leadingStraightMm,
          trailingStraightMm: a.trailingStraightMm,
          ...(a.trimAllowanceStartMm !== undefined
            ? { trimAllowanceStartMm: a.trimAllowanceStartMm }
            : {}),
          ...(a.trimAllowanceEndMm !== undefined ? { trimAllowanceEndMm: a.trimAllowanceEndMm } : {}),
          ...(a.grainDirection !== undefined ? { grainDirection: a.grainDirection } : {}),
          layers: a.layers.map((l) => ({
            layerIndex: l.layerIndex,
            role: l.role,
            thicknessMm: l.thicknessMm,
            neutralAxisRadiusMm: l.neutralAxisRadiusMm,
            ...(l.rawDevelopedArcMm !== undefined ? { rawDevelopedArcMm: l.rawDevelopedArcMm } : {}),
            developedArcMm: l.developedArcMm,
            ...(l.straightStartMm !== undefined ? { straightStartMm: l.straightStartMm } : {}),
            ...(l.straightEndMm !== undefined ? { straightEndMm: l.straightEndMm } : {}),
            ...(l.trimAllowanceStartMm !== undefined
              ? { trimAllowanceStartMm: l.trimAllowanceStartMm }
              : {}),
            ...(l.trimAllowanceEndMm !== undefined
              ? { trimAllowanceEndMm: l.trimAllowanceEndMm }
              : {}),
            ...(l.rawCutLengthMm !== undefined ? { rawCutLengthMm: l.rawCutLengthMm } : {}),
            cutLengthMm: l.cutLengthMm,
            ...(l.bookmatchGroup ? { bookmatchGroup: l.bookmatchGroup } : {}),
            ...(l.grainSequence !== undefined ? { grainSequence: l.grainSequence } : {}),
          })),
          ...(a.kerf ? { kerf: a.kerf } : {}),
          ...(a.segmented ? { segmented: a.segmented } : {}),
          ...(a.ribs.length
            ? {
                ribs: a.ribs.map((r) => ({
                  ribId: r.ribId,
                  zMm: r.zMm,
                  outerRadiusMm: r.outerRadiusMm,
                  role: 'HIDDEN_SUBSTRUCTURE' as const,
                  sheetNestable: true as const,
                })),
              }
            : {}),
          ...(a.studs.length
            ? {
                studs: a.studs.map((st) => ({
                  studId: st.studId,
                  thetaRad: st.thetaRad,
                  arcPositionMm: st.arcPositionMm,
                  widthMm: st.widthMm,
                  role: 'HIDDEN_SUBSTRUCTURE' as const,
                  sheetNestable: true as const,
                })),
              }
            : {}),
        })),
      });
    }

    if (Array.isArray(dto.slotCouplings)) {
      for (const rawSc of dto.slotCouplings) {
        const sc = rawSc as Record<string, any>;
        const computed = computeSlotCoupling({
          jointId: String(sc.jointId || 'joint-1'),
          partId: String(sc.partId || plannedItems[0]?.partKey || 'part-1'),
          allocatedMaterialId: String(sc.allocatedMaterialId || subMaterialId),
          ...(sc.allocatedOffcutId ? { allocatedOffcutId: String(sc.allocatedOffcutId) } : {}),
          slotClearanceMm: Number(sc.slotClearanceMm ?? standards.slotClearanceMm),
          requireCaliperVerified: Boolean(sc.requireCaliperVerified),
          thickness: (sc.thickness ?? {
            measurementStatus: 'NOMINAL_ONLY',
            nominalThicknessMm: 16,
            measuredThicknessMm: null,
          }) as Thickness,
        });
        manufacturing.slotCouplings.push(computed.coupling);
        allIssues.push(...computed.issues);
      }
    }

    manufacturing.dfm = evaluateDfm({
      workshopStandards: standards,
      parts: dfmParts,
      slotCouplings: manufacturing.slotCouplings.filter(
        (c) => c.thicknessStatus !== 'NOMINAL_ONLY',
      ),
      priorIssues: allIssues,
    });

    // Enforce S1 DFM gate BEFORE opening/mutating DB rows
    const warnAudit = this.enforceStage2DfmGate(manufacturing.dfm, {
      acknowledgeDfmWarnings: dto.acknowledgeDfmWarnings,
      warningAcknowledgmentNote: dto.warningAcknowledgmentNote,
      currentUser,
      allowUnacknowledgedWarning: dto.acknowledgeDfmWarnings !== false,
    });

    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    const payloadHash = canonicalPayloadHash(this.omitIdempotencyKey(dto as unknown as Record<string, unknown>));
    const actorId =
      currentUser?.userId ?? currentUser?.id ?? currentUser?.username ?? null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      const order = await this.lockAndLoadOrderForStage2InTx(tx, orderId);

      if (idempotencyKey) {
        const existingRev = await this.findRevisionByIdempotencyKeyInTx(tx, orderId, idempotencyKey);
        if (existingRev) {
          if (existingRev.payloadHash === payloadHash) {
            return existingRev.responsePayload;
          }
          throw new ConflictException({
            error: 'IDEMPOTENCY_PAYLOAD_MISMATCH',
            message: 'کلید یکتا با محتوای متفاوت قبلاً ثبت شده است.',
          });
        }
      }

      const currentRevision = Number((order as any).currentRevisionNumber ?? 0);
      if (dto.expectedRevision !== undefined && dto.expectedRevision !== currentRevision) {
        throw new ConflictException({
          error: 'REVISION_CONFLICT',
          message: `نسخه سفارش (${currentRevision}) با نسخه مورد انتظار (${dto.expectedRevision}) مطابقت ندارد.`,
          expectedRevision: dto.expectedRevision,
          currentRevision,
        });
      }

      const existingOrderItems = Array.isArray((order as any).cuttingListItems)
        ? ((order as any).cuttingListItems as any[])
        : [];
      const replacedPartIds = new Set<string>();
      const replacedItemIds = new Set<string>();
      let replacedRowItems: any[] = [];
      if (studioRowId && dto.replaceRow !== false) {
        const rowExisting = existingOrderItems.filter(
          (it) =>
            (it as any).studioRowId === studioRowId ||
            (it.designSnapshot as any)?.studioRowId === studioRowId,
        );
        if (rowExisting.length > 0) {
          this.assertStudioRowNotInProduction(studioRowId, rowExisting);
          replacedRowItems = rowExisting;
          for (const ex of rowExisting) {
            replacedItemIds.add(ex.id);
            if (ex.partIdKey) replacedPartIds.add(ex.partIdKey);
          }
          await this.deleteItemsAndBindingsInTx(
            tx,
            rowExisting.map((i) => i.id),
          );
        }
      }

      const nextOrderRoute = Array.from(
        new Set([...(order.customRoute || []), ...requiredRouteStations]),
      );

      const createdItems: any[] = [];
      const createdBindings: any[] = [];
      const createdByPlannedKey = new Map<
        string,
        { item: any; barcodes: string[]; spec: PlannedRowSpec }
      >();

      for (const spec of plannedItems) {
        let alloc:
          | {
              rowBarcode: string;
              orderCode: string;
              pieceStartSeq: number;
              pieceEndSeq: number;
              pieceBarcodes: string[];
            }
          | undefined;
        let rowBarcode: string;
        if (isNewOrderCode(order.code)) {
          const [allocated] = await this.allocateOrderPiecesAndRows(tx, order, [spec.quantity]);
          alloc = allocated;
          rowBarcode = allocated.rowBarcode;
        } else {
          const [code] = await this.allocatePartCodes(tx, 1);
          rowBarcode = code;
        }

        const effectiveRoute = spec.partKind === 'SUB_ASSEMBLY'
          ? spec.routeStations
          : (spec.routeStations.length ? spec.routeStations : nextOrderRoute);
        const initialStation = getPieceInitialStation(effectiveRoute, {
          partKind: spec.partKind,
          requiresCnc: spec.requiresCnc,
          customWorkflowSteps: spec.routeStations,
          preserveExplicitOrder: spec.preserveExplicitOrder,
        });

        const basePartIdKey = spec.partKey.replace(/#\d+$/, '');
        const designSnapshotPayload: Record<string, unknown> | undefined =
          studioRowId ||
          spec.staveMeta ||
          spec.seamPartitionMeta ||
          spec.partKind === 'SUB_ASSEMBLY' ||
          manufacturing.resolvedFaceCanvases.length > 0
            ? {
                ...(studioRowId ? { studioRowId } : {}),
                ...(manufacturing.resolvedFaceCanvases.length > 0
                  ? {
                      faceCanvasIds: manufacturing.resolvedFaceCanvases.map(
                        (fc) => fc.faceId,
                      ),
                    }
                  : {}),
                ...(spec.staveMeta ? { staveMeta: spec.staveMeta } : {}),
                ...(spec.seamPartitionMeta ? { seamPartitionMeta: spec.seamPartitionMeta } : {}),
                ...(spec.partKind === 'SUB_ASSEMBLY'
                  ? { assemblySpec: { bindingMode, slots: [] } }
                  : {}),
              }
            : undefined;

        const built = this.buildCuttingRow(
          {
            partName: spec.partName,
            materialType: spec.materialType,
            lengthMm: spec.lengthMm,
            widthMm: spec.widthMm,
            thicknessMm: spec.thicknessMm,
            quantity: spec.quantity,
            grainDirection: spec.grainDirection,
            materialRole: spec.materialRole,
            partKind: spec.partKind,
            sheetNestable: spec.sheetNestable,
            materialCostExempt: spec.materialCostExempt,
            partIdKey: basePartIdKey,
            ...(studioRowId ? { studioRowId } : {}),
            requiresCnc: spec.requiresCnc,
            hasMiter45: spec.hasMiter45,
            customWorkflowSteps: spec.routeStations,
            preserveExplicitOrder: spec.preserveExplicitOrder,
            ...(designSnapshotPayload ? { designSnapshot: designSnapshotPayload } : {}),
          } as any,
          rowBarcode,
          initialStation,
          alloc,
          effectiveRoute,
        );

        const item = await tx.cuttingListItem.create({
          data: {
            productionOrderId: order.id,
            ...built,
          },
        });
        createdItems.push(item);

        const barcodes =
          Array.isArray(item.pieceBarcodes) && item.pieceBarcodes.length > 0
            ? (item.pieceBarcodes as string[])
            : Array.from({ length: spec.quantity }, (_, idx) =>
                resolvePieceBarcode(item, idx + 1),
              );
        createdByPlannedKey.set(spec.partKey, { item, barcodes, spec });
      }

      // Create AssemblyPieceBindings
      const slotsByParentKey = new Map<string, any[]>();
      const pieceBindingsByChildItemId = new Map<string, Array<{ pieceInstanceId: string; binding: any }>>();

      for (const b of plannedBindings) {
        const parentEntry = createdByPlannedKey.get(b.parentPartKey);
        const childEntry = createdByPlannedKey.get(b.childPartKey);
        if (!parentEntry || !childEntry) continue;

        const parentBarcode =
          parentEntry.barcodes[b.parentPieceIndex - 1] ??
          resolvePieceBarcode(parentEntry.item, b.parentPieceIndex);
        const childBarcode =
          childEntry.barcodes[b.childPieceIndex - 1] ??
          resolvePieceBarcode(childEntry.item, b.childPieceIndex);

        if (anyTx.assemblyPieceBinding?.create) {
          const createdBinding = await anyTx.assemblyPieceBinding.create({
            data: {
              productionOrderId: order.id,
              parentItemId: parentEntry.item.id,
              parentPieceIndex: b.parentPieceIndex,
              parentPieceBarcode: parentBarcode,
              childItemId: childEntry.item.id,
              childPieceIndex: b.childPieceIndex,
              childPieceBarcode: childBarcode,
              bindingMode,
              slotId: bindingMode === 'STRICT_SLOT_BINDING' ? b.slotId : null,
              status: 'RESERVED',
            },
          });
          createdBindings.push(createdBinding);
        }

        const arrSlots = slotsByParentKey.get(b.parentPartKey) ?? [];
        arrSlots.push({
          slotId: b.slotId,
          bindingMode,
          expectedChildBarcode: childBarcode,
          expectedChildItemId: childEntry.item.id,
        });
        slotsByParentKey.set(b.parentPartKey, arrSlots);

        const parentBasePartId = parentEntry.spec.partKey.replace(/#\d+$/, '');
        const parentPieceId = makeEnginePieceInstanceId(parentBasePartId, parentBarcode);
        const childBasePartId = childEntry.spec.partKey.replace(/#\d+$/, '');
        const childPieceId = makeEnginePieceInstanceId(childBasePartId, childBarcode);

        const childBindings = pieceBindingsByChildItemId.get(childEntry.item.id) ?? [];
        childBindings.push({
          pieceInstanceId: childPieceId,
          binding:
            bindingMode === 'STRICT_SLOT_BINDING'
              ? { mode: 'STRICT_SLOT_BINDING', parentPieceId, slotId: b.slotId }
              : {
                  mode: 'DYNAMIC_POOL_BINDING',
                  poolId: studioRowId ? `pool-${order.id}-${studioRowId}` : `pool-${order.id}`,
                  parentPieceId,
                },
        });
        pieceBindingsByChildItemId.set(childEntry.item.id, childBindings);
      }

      // Update SUB_ASSEMBLY cutting items' assemblySpec.slots
      for (const [pKey, entry] of createdByPlannedKey.entries()) {
        if (entry.spec.partKind !== 'SUB_ASSEMBLY') continue;
        const slots = slotsByParentKey.get(pKey) ?? [];
        const prevSnap = (entry.item.designSnapshot as Record<string, unknown>) ?? {};
        const nextSnap = {
          ...prevSnap,
          assemblySpec: {
            bindingMode,
            requiredChildrenCount: slots.length,
            slots,
          },
        };
        await tx.cuttingListItem.update({
          where: { id: entry.item.id },
          data: { designSnapshot: nextSnap as Prisma.InputJsonValue },
        });
        entry.item.designSnapshot = nextSnap;
      }

      // Build EnginePart[] for this expansion (always populating part.route!)
      const engineParts: EnginePart[] = [];
      const subAssemblyByBasePartId = new Map<
        string,
        {
          partId: string;
          spec: PlannedRowSpec;
          pieces: Array<{ pieceInstanceId: string }>;
        }
      >();

      for (const entry of createdByPlannedKey.values()) {
        const basePartId = entry.spec.partKey.replace(/#\d+$/, '');
        if (entry.spec.partKind === 'SUB_ASSEMBLY') {
          const existingSub = subAssemblyByBasePartId.get(basePartId);
          const newPieces = entry.barcodes.map((bc) => ({
            pieceInstanceId: makeEnginePieceInstanceId(basePartId, bc),
          }));
          if (existingSub) {
            existingSub.pieces.push(...newPieces);
          } else {
            subAssemblyByBasePartId.set(basePartId, {
              partId: basePartId,
              spec: entry.spec,
              pieces: newPieces,
            });
          }
          continue;
        }

        const boundPieces = pieceBindingsByChildItemId.get(entry.item.id);
        const pieces =
          boundPieces && boundPieces.length > 0
            ? boundPieces
            : entry.barcodes.map((bc) => ({
                pieceInstanceId: makeEnginePieceInstanceId(basePartId, bc),
              }));

        engineParts.push({
          kind: 'COMPONENT',
          partId: basePartId,
          ...(studioRowId ? { studioRowId } : {}),
          pieces,
          finishedDims: { widthMm: entry.spec.widthMm, heightMm: entry.spec.lengthMm },
          cutDims: { widthMm: entry.spec.widthMm, heightMm: entry.spec.lengthMm },
          sheetNestable: true,
          materialCostExempt: false,
          materialId: entry.spec.materialId,
          role: entry.spec.materialRole,
          grainDirection: entry.spec.grainDirection,
          cncOps: entry.spec.cncOps,
          route: {
            profile: null,
            preserveExplicitOrder: entry.spec.preserveExplicitOrder,
            stations: entry.spec.routeStations as any,
          },
          thickness: {
            measurementStatus: 'NOMINAL_ONLY',
            nominalThicknessMm: entry.spec.thicknessMm,
            measuredThicknessMm: null,
          },
        });
      }

      for (const sub of subAssemblyByBasePartId.values()) {
        engineParts.unshift({
          kind: 'SUB_ASSEMBLY',
          partId: sub.partId,
          ...(studioRowId ? { studioRowId } : {}),
          pieces: sub.pieces,
          finishedDims: { widthMm: sub.spec.widthMm, heightMm: sub.spec.lengthMm },
          grainDirection: sub.spec.grainDirection,
          cncOps: sub.spec.cncOps,
          route: {
            profile: null,
            preserveExplicitOrder: sub.spec.preserveExplicitOrder,
            stations: sub.spec.routeStations as any,
          },
          sheetNestable: false,
          materialCostExempt: true,
        });
      }

      // Merge into existing multi-row OrderSnapshot v3 when studioRowId is supplied
      const existingSnapRaw = (order as any).engineSnapshot;
      let nextSnapshot: OrderSnapshot;
      if (existingSnapRaw) {
        const parsedPrev = readOrderSnapshot(existingSnapRaw);
        if (parsedPrev.kind === 'APPROVED') {
          const prevSnap = parsedPrev.snapshot;
          if (studioRowId) {
            const preservedParts = prevSnap.approvedPartsSnapshot.filter(
              (p) => (p as any).studioRowId !== studioRowId && !replacedPartIds.has(p.partId),
            );
            const preservedPartIds = new Set(preservedParts.map((p) => p.partId));
            const mergedParts = [...preservedParts, ...engineParts];
            const prevMfg = JSON.parse(
              JSON.stringify(prevSnap.manufacturingSnapshot),
            ) as ManufacturingSnapshot;
            const replacedFaceIds = new Set<string>([
              ...replacedPartIds,
              ...this.collectFaceCanvasIdsFromItems(replacedRowItems),
            ]);
            const keptOrderItems = existingOrderItems.filter(
              (it) => !replacedItemIds.has(it.id),
            );
            const keptFaceIds = this.collectFaceCanvasIdsFromItems(keptOrderItems);
            const rowPartPrefix = `${order.id}/${studioRowId}/`;
            const preservedDfmIssues = prevMfg.dfm.issues.filter((iss) => {
              if (
                iss.code === 'UNVERIFIED_WORKSHOP_STANDARDS' ||
                iss.code === 'SEAM_STAGGER_BELOW_WORKSHOP_MIN'
              ) {
                return false;
              }
              const pid = iss.anchor?.partId;
              if (pid && (replacedPartIds.has(pid) || pid.startsWith(rowPartPrefix))) {
                return false;
              }
              return true;
            });
            const keptPlacements = (prevMfg.placements3D ?? []).filter(
              (p) => p.studioRowId !== studioRowId && !replacedPartIds.has(p.partId),
            );
            const keptAssemblyGroups = (prevMfg.assemblyGroups ?? []).filter(
              (ag) => ag.studioRowId !== studioRowId,
            );
            const keptManufacturingBlanks = (prevMfg.manufacturingBlanks ?? []).filter(
              (mb) => mb.studioRowId !== studioRowId,
            );
            const keptFinishedPieces = (prevMfg.finishedPieces ?? []).filter(
              (fp) => fp.studioRowId !== studioRowId,
            );
            const keptSurfaceSummary = (prevMfg.surfaceSummary ?? []).filter(
              (ss) => ss.studioRowId !== studioRowId && (!ss.partId || !replacedPartIds.has(ss.partId)),
            );
            const mergedMfg: ManufacturingSnapshot = {
              resolvedFaceCanvases: [
                ...prevMfg.resolvedFaceCanvases.filter(
                  (fc) => keptFaceIds.has(fc.faceId) || !replacedFaceIds.has(fc.faceId),
                ),
                ...manufacturing.resolvedFaceCanvases,
              ],
              columnGeometries: [
                ...prevMfg.columnGeometries.filter(
                  (cg) => !replacedPartIds.has(cg.partId),
                ),
                ...manufacturing.columnGeometries,
              ],
              curveDevelopments: [
                ...prevMfg.curveDevelopments.filter(
                  (cd) => !replacedPartIds.has(cd.partId),
                ),
                ...manufacturing.curveDevelopments,
              ],
              seamPlacements: [
                ...prevMfg.seamPlacements.filter(
                  (sp) => !replacedPartIds.has(sp.partId),
                ),
                ...manufacturing.seamPlacements,
              ],
              slotCouplings: [
                ...prevMfg.slotCouplings.filter(
                  (sc) => !replacedPartIds.has(sc.partId),
                ),
                ...manufacturing.slotCouplings,
              ],
              dfm: aggregateDfmIssues([
                ...preservedDfmIssues,
                ...manufacturing.dfm.issues,
              ]),
              ...(keptPlacements.length > 0 ? { placements3D: keptPlacements } : {}),
              ...(keptAssemblyGroups.length > 0 ? { assemblyGroups: keptAssemblyGroups } : {}),
              ...(keptManufacturingBlanks.length > 0 ? { manufacturingBlanks: keptManufacturingBlanks } : {}),
              ...(keptFinishedPieces.length > 0 ? { finishedPieces: keptFinishedPieces } : {}),
              ...(keptSurfaceSummary.length > 0 ? { surfaceSummary: keptSurfaceSummary } : {}),
            };
            nextSnapshot = reviseOrderSnapshot(prevSnap, {
              workshopStandardsSnapshot: standards,
              approvedPartsSnapshot: JSON.parse(JSON.stringify(mergedParts)),
              manufacturingSnapshot: JSON.parse(JSON.stringify(mergedMfg)),
            });
          } else {
            nextSnapshot = reviseOrderSnapshot(prevSnap, {
              workshopStandardsSnapshot: standards,
              approvedPartsSnapshot: engineParts as any,
              manufacturingSnapshot: manufacturing,
            });
          }
        } else {
          nextSnapshot = createOrderSnapshot(order.id, {
            workshopStandardsSnapshot: standards,
            approvedPartsSnapshot: engineParts as any,
            manufacturingSnapshot: manufacturing,
          });
        }
      } else {
        nextSnapshot = createOrderSnapshot(order.id, {
          workshopStandardsSnapshot: standards,
          approvedPartsSnapshot: engineParts as any,
          manufacturingSnapshot: manufacturing,
        });
      }

      const nextRevisionNumber = Math.max(currentRevision + 1, nextSnapshot.revision);
      const responsePayload: Record<string, unknown> = {
        orderId: order.id,
        orderCode: order.code,
        revisionNumber: nextRevisionNumber,
        engineSchemaVersion: nextSnapshot.schemaVersion,
        engineSnapshot: nextSnapshot,
        createdItemsCount: createdItems.length,
        createdItems,
        createdBindingsCount: createdBindings.length,
        createdBindings,
        summary: {
          componentPiecesCount: createdItems
            .filter((i) => i.partKind !== 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          subAssemblyCount: createdItems
            .filter((i) => i.partKind === 'SUB_ASSEMBLY')
            .reduce((s, i) => s + Math.max(1, Number(i.quantity) || 1), 0),
          dfmStatus: manufacturing.dfm.status,
        },
      };

      let activeRevisionId: string | null = (order as any).activeRevisionId ?? null;
      if (typeof anyTx.productionOrderRevision?.create === 'function') {
        const createdRev = await anyTx.productionOrderRevision.create({
          data: {
            productionOrderId: order.id,
            revisionNumber: nextRevisionNumber,
            idempotencyKey,
            payloadHash,
            engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
            engineSchemaVersion: nextSnapshot.schemaVersion,
            engineVersion: nextSnapshot.engineVersion,
            workshopStandardsSnapshot: standards as unknown as Prisma.InputJsonValue,
            responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            dfmStatus: manufacturing.dfm.status,
            warningAcknowledged: warnAudit.warningAcknowledged,
            warningAcknowledgedBy: warnAudit.warningAcknowledgedBy,
            warningAcknowledgmentNote: warnAudit.warningAcknowledgmentNote,
            acknowledgedWarningCodes: warnAudit.acknowledgedWarningCodes,
            changedBy: actorId ? String(actorId) : null,
            reason: dto.reason?.trim() || (studioRowId ? `ROW_EXPAND_${studioRowId}` : 'PHASE1_EXPAND'),
            previousRevisionId: (order as any).activeRevisionId ?? null,
          },
        });
        activeRevisionId = createdRev?.id ?? activeRevisionId;
        responsePayload.activeRevisionId = activeRevisionId;
        if (typeof anyTx.productionOrderRevision?.update === 'function' && createdRev?.id) {
          await anyTx.productionOrderRevision.update({
            where: { id: createdRev.id },
            data: {
              responsePayload: responsePayload as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      await tx.productionOrder.update({
        where: { id: order.id },
        data: {
          customRoute: nextOrderRoute,
          engineSnapshot: nextSnapshot as unknown as Prisma.InputJsonValue,
          engineSchemaVersion: nextSnapshot.schemaVersion,
          currentRevisionNumber: nextRevisionNumber,
          ...(activeRevisionId ? { activeRevisionId } : {}),
        },
      });

      return responsePayload;
    });
  }

  private parseIncomingBatchReviewLog(log: any): StationIncomingReviewState | null {
    if (!log) return null;
    const disp = String(log.disposition || '').toUpperCase();
    if (disp !== 'INCOMING_BATCH_ACCEPTED' && disp !== 'INCOMING_BATCH_REVIEWED') {
      return null;
    }
    const meta =
      log.collaboratorsSnapshot &&
      typeof log.collaboratorsSnapshot === 'object' &&
      !Array.isArray(log.collaboratorsSnapshot) &&
      (log.collaboratorsSnapshot as any).kind === 'INCOMING_BATCH_REVIEW'
        ? (log.collaboratorsSnapshot as Record<string, any>)
        : null;

    const actionRaw = String(meta?.action || (disp === 'INCOMING_BATCH_ACCEPTED' ? 'APPROVE_ALL' : 'REJECT_SELECTED'));
    const action: StationIncomingReviewState['action'] =
      actionRaw === 'APPROVE_SELECTED' || actionRaw === 'REJECT_SELECTED'
        ? actionRaw
        : 'APPROVE_ALL';

    return {
      id: String(log.id || ''),
      orderId: String(log.productionOrderId || ''),
      stationCode: normalizeStationCode(String(log.toStationCode || '')),
      previousStationCode: normalizeStationCode(
        String(meta?.targetPreviousStationCode || log.fromStationCode || ''),
      ),
      action,
      approvedPieceKeys: Array.isArray(meta?.approvedPieceKeys)
        ? meta.approvedPieceKeys.map(String)
        : [],
      rejectedPieceKeys: Array.isArray(meta?.rejectedPieceKeys)
        ? meta.rejectedPieceKeys.map(String)
        : [],
      totalPiecesAtReview: Number(meta?.totalPiecesAtReview || 0) || 0,
      defectReason: meta?.defectReason ?? log.defectReason ?? null,
      defectNotes: meta?.defectNotes ?? log.defectNotes ?? null,
      operatorName: String(log.operatorName || 'هویت ثبت‌نشده'),
      operatorUserId: log.operatorUserId ?? null,
      reviewedAt:
        typeof meta?.reviewedAt === 'string'
          ? meta.reviewedAt
          : log.createdAt
            ? new Date(log.createdAt).toISOString()
            : new Date().toISOString(),
      isEdited: Boolean(meta?.isEdited),
      editCount: Number(meta?.editCount || 0) || 0,
    };
  }

  async getStationBatchReview(orderId: string, stationCode: string) {
    const normalizedStation = normalizeStationCode(stationCode);
    if (!normalizedStation) {
      return { review: null };
    }
    const latestLog = (this.prisma as any).stationHandoverLog?.findFirst
      ? await (this.prisma as any).stationHandoverLog.findFirst({
          where: {
            productionOrderId: orderId,
            toStationCode: normalizedStation,
            partId: null,
            disposition: { in: ['INCOMING_BATCH_ACCEPTED', 'INCOMING_BATCH_REVIEWED'] },
          },
          orderBy: { createdAt: 'desc' },
        })
      : null;
    return {
      review: this.parseIncomingBatchReviewLog(latestLog),
    };
  }

  // ───────────────────────── تایید کلی ورودی ایستگاه و برگشت انتخابی قطعات معیوب به ایستگاه قبلی ─────────────────────────
  async processStationBatchReview(
    orderId: string,
    dto: StationBatchReviewDto,
    operatorUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role: string;
      kioskOperator?: {
        employeeId?: string;
        linkedUserId?: string | null;
        stationUserId?: string;
        personnelCode?: string;
        fullName?: string;
      };
    },
  ) {
    const currentStationCode = normalizeStationCode(dto.currentStationCode);
    const actor = this.resolveWorkshopActor(operatorUser, dto.operatorName, true);
    const operatorName = actor.operatorName;
    const operatorUserId = actor.attributedUserId;

    await this.assertOperatorAuthorizedForStation(
      this.prisma,
      currentStationCode,
      operatorUser,
      operatorName,
      orderId,
    );

    if (
      dto.action === 'REJECT_SELECTED' &&
      (!Array.isArray(dto.pieces) || dto.pieces.length === 0)
    ) {
      throw new BadRequestException({
        error: 'REJECT_PIECES_REQUIRED',
        message: 'برای برگشت انتخابی، حداقل یک قطعه باید انتخاب شود.',
      });
    }

    const preOrder = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!preOrder) throw new NotFoundException('سفارش تولید یافت نشد.');
    if (preOrder.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message:
          'سفارش در وضعیت پیش‌فاکتور است و هنوز برای تولید آزادسازی نشده است. ثبت بررسی ایستگاهی فقط پس از آزادسازی مجاز است.',
      });
    }
    if ((preOrder as any).isPaused === true) {
      throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
    }
    if (['COMPLETED', 'CANCELLED'].includes(preOrder.status)) {
      throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
    }

    return this.runInTx(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        const rawLockRows = await (tx as any).$queryRaw<
          { status: string; isPaused?: boolean | null }[]
        >`SELECT status, "isPaused" FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE`;
        if (Array.isArray(rawLockRows)) {
          const [lockedState] = rawLockRows;
          if (!lockedState) {
            throw new NotFoundException('سفارش تولید یافت نشد.');
          }
          if (lockedState.status === 'DRAFT') {
            throw new BadRequestException({
              error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
              message:
                'سفارش در وضعیت پیش‌فاکتور است و هنوز برای تولید آزادسازی نشده است. ثبت بررسی ایستگاهی فقط پس از آزادسازی مجاز است.',
            });
          }
          if ((lockedState as any).isPaused === true) {
            throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
          }
          if (['COMPLETED', 'CANCELLED'].includes(lockedState.status)) {
            throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
          }
        }
      }

      const order = await tx.productionOrder.findUnique({
        where: { id: orderId },
        include: { cuttingListItems: true },
      });
      if (!order) throw new NotFoundException('سفارش تولید یافت نشد.');

      if (order.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message:
            'سفارش در وضعیت پیش‌فاکتور است و هنوز برای تولید آزادسازی نشده است. ثبت بررسی ایستگاهی فقط پس از آزادسازی مجاز است.',
        });
      }
      if ((order as any).isPaused === true) {
        throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
      }
      if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
        throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
      }

      const normRequestId = String(dto.requestId ?? '').trim();
      if (normRequestId && typeof (tx as any).stationHandoverLog?.findMany === 'function') {
        const recentBatchLogs = await (tx as any).stationHandoverLog.findMany({
          where: {
            productionOrderId: order.id,
            toStationCode: currentStationCode,
            partId: null,
            disposition: { in: ['INCOMING_BATCH_ACCEPTED', 'INCOMING_BATCH_REVIEWED'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 25,
        });
        const existingByRequest = (recentBatchLogs || []).find(
          (log: any) =>
            log?.collaboratorsSnapshot &&
            typeof log.collaboratorsSnapshot === 'object' &&
            !Array.isArray(log.collaboratorsSnapshot) &&
            (log.collaboratorsSnapshot as any).requestId === normRequestId,
        );
        if (existingByRequest) {
          const existingParsed = this.parseIncomingBatchReviewLog(existingByRequest)!;
          return {
            success: true,
            idempotent: true,
            action: existingParsed.action,
            orderId: order.id,
            currentStationCode,
            targetPreviousStationCode: existingParsed.previousStationCode,
            affectedCount:
              existingParsed.action === 'REJECT_SELECTED'
                ? existingParsed.rejectedPieceKeys.length
                : existingParsed.approvedPieceKeys.length,
            message: 'این نتیجه بررسی ورودی قبلاً ثبت شده است.',
            review: existingParsed,
          };
        }
      }

      const DEFAULT_STATION_ORDER = [...WORKSHOP_STATION_ORDER];
      const normalizedRoute = (order.customRoute || []).map(normalizeStationCode);

      let prevStation: string;
      if (dto.targetPreviousStationCode?.trim()) {
        prevStation = normalizeStationCode(dto.targetPreviousStationCode);
      } else {
        const routeIdx = normalizedRoute.indexOf(currentStationCode);
        if (routeIdx > 0) {
          prevStation = normalizedRoute[routeIdx - 1];
        } else {
          const defaultIdx = DEFAULT_STATION_ORDER.indexOf(currentStationCode);
          if (defaultIdx > 0) {
            prevStation = DEFAULT_STATION_ORDER[defaultIdx - 1];
          } else {
            prevStation = normalizedRoute[0] || 'SAW';
          }
        }
      }

      const existingReviewLog = (tx as any).stationHandoverLog?.findFirst
        ? await (tx as any).stationHandoverLog.findFirst({
            where: {
              productionOrderId: order.id,
              toStationCode: currentStationCode,
              partId: null,
              disposition: { in: ['INCOMING_BATCH_ACCEPTED', 'INCOMING_BATCH_REVIEWED'] },
            },
            orderBy: { createdAt: 'desc' },
          })
        : null;
      const previousReview = this.parseIncomingBatchReviewLog(existingReviewLog);

      if (previousReview && dto.isEdit !== true) {
        throw new BadRequestException({
          error: 'INCOMING_REVIEW_ALREADY_SUBMITTED',
          message:
            'بررسی ورودی این ایستگاه قبلاً ثبت شده است. برای تغییر وضعیت از گزینه «ویرایش» استفاده کنید.',
          existingReview: previousReview,
        });
      }

      const allOrderPieceEntries: Array<{ part: any; partId: string; pieceIndex: number; key: string; currentStation: string; status: string; disposition: string }> = [];
      const stationPieceKeys: string[] = [];
      for (const item of order.cuttingListItems || []) {
        const qty = Math.max(1, item.quantity || 1);
        const statuses = Array.isArray(item.pieceStatuses) ? (item.pieceStatuses as any[]) : [];
        if (statuses.length > 0) {
          for (const ps of statuses) {
            const idx = Math.max(1, Number(ps?.index) || 1);
            const curSt = normalizeStationCode(String(ps?.currentStationCode || item.currentStationCode || ''));
            const key = `${item.id}:${idx}`;
            allOrderPieceEntries.push({
              part: item,
              partId: item.id,
              pieceIndex: idx,
              key,
              currentStation: curSt,
              status: String(ps?.status || item.status || ''),
              disposition: String(ps?.disposition || ''),
            });
            if (curSt === currentStationCode) {
              stationPieceKeys.push(key);
            }
          }
        } else {
          const curSt = normalizeStationCode(String(item.currentStationCode || ''));
          for (let idx = 1; idx <= qty; idx++) {
            const key = `${item.id}:${idx}`;
            allOrderPieceEntries.push({
              part: item,
              partId: item.id,
              pieceIndex: idx,
              key,
              currentStation: curSt,
              status: String(item.status || ''),
              disposition: '',
            });
            if (curSt === currentStationCode) {
              stationPieceKeys.push(key);
            }
          }
        }
      }
      const effectiveStationPieceKeys =
        stationPieceKeys.length > 0
          ? stationPieceKeys
          : allOrderPieceEntries.map((entry) => entry.key);
      const totalPieces = effectiveStationPieceKeys.length;
      const prevRejectedSet = new Set(previousReview?.rejectedPieceKeys ?? []);
      const isEdited = Boolean(previousReview);
      const editCount = isEdited ? (previousReview?.editCount ?? 0) + 1 : 0;
      const reviewedAt = new Date().toISOString();

      const runInternalHandoverInTx = async (handoverDto: StationHandoverDto) => {
        const internalOpts = {
          skipOrderLockInTx: true,
          incomingBatchReviewRestoreForStation: currentStationCode,
          skipAuthCheck: true,
        };
        const prepared = await this.prepareStationHandover(
          tx,
          order,
          handoverDto,
          operatorUser,
          internalOpts,
        );
        return this.executeStationHandoverInTx(
          tx,
          order,
          handoverDto,
          prepared,
          operatorUser,
          internalOpts,
        );
      };

      const restorePreviouslyRejectedPieces = async (keysToRestore: string[]) => {
        if (!isEdited || keysToRestore.length === 0) return;
        const entryByKey = new Map(allOrderPieceEntries.map((e) => [e.key, e]));
        for (const key of keysToRestore) {
          const entry = entryByKey.get(key);
          if (!entry) continue;
          const stUpper = entry.status.toUpperCase();
          const dispUpper = entry.disposition.toUpperCase();
          const isDefectiveAtEarlierStation =
            entry.currentStation &&
            entry.currentStation !== currentStationCode &&
            (stUpper === 'DEFECT_REPORTED' ||
              stUpper === 'REWORK' ||
              dispUpper === 'REWORK_IN_PROGRESS' ||
              dispUpper === 'RETURNED_TO_PREVIOUS_STAGE');
          if (!isDefectiveAtEarlierStation) continue;
          await runInternalHandoverInTx({
            productionOrderId: order.id,
            partId: entry.partId,
            pieceIndex: entry.pieceIndex,
            fromStationCode: entry.currentStation,
            toStationCode: currentStationCode,
            operatorName,
            status: 'ACCEPTED',
            disposition: 'REWORK_ACCEPTED',
            defectNotes: 'اصلاح نتیجه بررسی ورودی (ویرایش اپراتور)',
          });
        }
      };

      if (dto.action === 'APPROVE_ALL') {
        await restorePreviouslyRejectedPieces(Array.from(prevRejectedSet));
        const approvedPieceKeys = Array.from(
          new Set([...effectiveStationPieceKeys, ...Array.from(prevRejectedSet)]),
        );

        const createdLog = await (tx as any).stationHandoverLog.create({
          data: {
            productionOrderId: order.id,
            partId: null,
            fromStationCode: prevStation,
            toStationCode: currentStationCode,
            operatorName,
            operatorUserId,
            pieceIndex: 1,
            status: 'ACCEPTED',
            defectReason: null,
            defectNotes:
              dto.defectNotes?.trim() ||
              `تایید کلی ورودی سفارش (${approvedPieceKeys.length} قطعه) در ایستگاه ${currentStationCode}`,
            disposition: 'INCOMING_BATCH_ACCEPTED',
            collaboratorsSnapshot: {
              kind: 'INCOMING_BATCH_REVIEW',
              action: 'APPROVE_ALL',
              approvedPieceKeys,
              rejectedPieceKeys: [],
              totalPiecesAtReview: approvedPieceKeys.length,
              targetPreviousStationCode: prevStation,
              defectReason: null,
              defectNotes: dto.defectNotes?.trim() || null,
              isEdited,
              editCount,
              reviewedAt,
              ...(normRequestId ? { requestId: normRequestId } : {}),
            },
          },
        });

        if ((tx as any).productionScanLog?.create) {
          await (tx as any).productionScanLog.create({
            data: {
              productionOrderId: order.id,
              stationCode: currentStationCode,
              operatorName,
              barcode: order.code,
              action: `BATCH_INCOMING_APPROVED_FROM_${prevStation}`,
              isSuccess: true,
              message: `تایید کلی ورودی ${approvedPieceKeys.length} قطعه سفارش ${order.code} در ایستگاه ${currentStationCode} (تحویل از ${prevStation}).`,
            },
          });
        }

        const review = this.parseIncomingBatchReviewLog(createdLog)!;
        return {
          success: true,
          action: 'APPROVE_ALL' as const,
          orderId: order.id,
          currentStationCode,
          targetPreviousStationCode: prevStation,
          affectedCount: approvedPieceKeys.length,
          message: `کل قطعات سفارش (${approvedPieceKeys.length} قطعه) در ورودی ایستگاه ${currentStationCode} از ${prevStation} تایید شد.`,
          review,
        };
      }

      const itemsById = new Map<string, any>();
      const itemsByBarcode = new Map<string, any>();
      for (const item of order.cuttingListItems || []) {
        itemsById.set(item.id, item);
        if (item.barcode) itemsByBarcode.set(item.barcode, item);
      }

      const resolvePieceArray = (list?: StationBatchReviewDto['pieces']) => {
        const seenKeys = new Set<string>();
        const resolved: Array<{ partId: string; pieceIndex: number; key: string }> = [];
        for (const piece of list || []) {
          const rawId = String(piece?.partId || '').trim();
          const cleanId = rawId.replace(/-\d+$/, '');
          const part =
            itemsById.get(rawId) ||
            itemsById.get(cleanId) ||
            itemsByBarcode.get(rawId) ||
            itemsByBarcode.get(cleanId);
          if (!part) {
            throw new NotFoundException(`قطعه «${rawId}» در این سفارش یافت نشد.`);
          }
          const maxPieces = Math.max(1, part.quantity || 1);
          const pIdx = Math.floor(Number(piece?.pieceIndex));
          if (!Number.isFinite(pIdx) || pIdx < 1 || pIdx > maxPieces) {
            throw new BadRequestException({
              error: 'INVALID_PIECE_INDEX',
              message: `شماره قطعه (${piece?.pieceIndex}) برای «${part.partName}» خارج از بازه مجاز است (۱ تا ${maxPieces}).`,
            });
          }
          const key = `${part.id}:${pIdx}`;
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            resolved.push({ partId: part.id, pieceIndex: pIdx, key });
          }
        }
        return resolved;
      };

      if (dto.action === 'APPROVE_SELECTED') {
        const rawApproved =
          Array.isArray(dto.approvedPieces) && dto.approvedPieces.length > 0
            ? dto.approvedPieces
            : Array.isArray(dto.pieces)
              ? dto.pieces
              : [];
        const rawRejected =
          Array.isArray(dto.approvedPieces) && dto.approvedPieces.length > 0 && Array.isArray(dto.pieces)
            ? dto.pieces
            : [];

        const resolvedApproved = resolvePieceArray(rawApproved);
        const resolvedRejected = resolvePieceArray(rawRejected);

        if (resolvedApproved.length === 0 && resolvedRejected.length === 0) {
          throw new BadRequestException({
            error: 'REVIEW_PIECES_REQUIRED',
            message: 'حداقل یک قطعه را برای ثبت نتیجه بررسی انتخاب کنید.',
          });
        }

        const rejectedKeySet = new Set(resolvedRejected.map((p) => p.key));
        const approvedPieceKeys = resolvedApproved
          .map((p) => p.key)
          .filter((key) => !rejectedKeySet.has(key));
        const rejectedPieceKeys = resolvedRejected.map((p) => p.key);

        await restorePreviouslyRejectedPieces(
          approvedPieceKeys.filter((key) => prevRejectedSet.has(key)),
        );

        for (const piece of resolvedRejected) {
          if (prevRejectedSet.has(piece.key)) continue;
          await runInternalHandoverInTx({
            productionOrderId: order.id,
            partId: piece.partId,
            pieceIndex: piece.pieceIndex,
            fromStationCode: currentStationCode,
            toStationCode: prevStation,
            operatorName,
            status: 'DEFECT_REPORTED',
            defectReason: dto.defectReason || 'SAW_CHIP',
            defectNotes: dto.defectNotes,
            disposition: 'REWORK_IN_PROGRESS',
          });
        }

        const allReviewedPoolCount = Array.from(
          new Set([...effectiveStationPieceKeys, ...approvedPieceKeys, ...rejectedPieceKeys]),
        ).length;
        const allClean =
          rejectedPieceKeys.length === 0 && approvedPieceKeys.length >= totalPieces;

        const createdLog = await (tx as any).stationHandoverLog.create({
          data: {
            productionOrderId: order.id,
            partId: null,
            fromStationCode: prevStation,
            toStationCode: currentStationCode,
            operatorName,
            operatorUserId,
            pieceIndex: 1,
            status: 'ACCEPTED',
            defectReason: rejectedPieceKeys.length > 0 ? dto.defectReason || 'SAW_CHIP' : null,
            defectNotes:
              dto.defectNotes?.trim() ||
              `بررسی انتخابی ورودی ایستگاه ${currentStationCode}: ${approvedPieceKeys.length} قطعه تأیید و ${rejectedPieceKeys.length} قطعه ارجاع شد.`,
            disposition: allClean ? 'INCOMING_BATCH_ACCEPTED' : 'INCOMING_BATCH_REVIEWED',
            collaboratorsSnapshot: {
              kind: 'INCOMING_BATCH_REVIEW',
              action: 'APPROVE_SELECTED',
              approvedPieceKeys,
              rejectedPieceKeys,
              totalPiecesAtReview: allReviewedPoolCount,
              targetPreviousStationCode: prevStation,
              defectReason: rejectedPieceKeys.length > 0 ? dto.defectReason || 'SAW_CHIP' : null,
              defectNotes: dto.defectNotes?.trim() || null,
              isEdited,
              editCount,
              reviewedAt,
              ...(normRequestId ? { requestId: normRequestId } : {}),
            },
          },
        });

        const review = this.parseIncomingBatchReviewLog(createdLog)!;
        return {
          success: true,
          action: 'APPROVE_SELECTED' as const,
          orderId: order.id,
          currentStationCode,
          targetPreviousStationCode: prevStation,
          affectedCount: approvedPieceKeys.length,
          message: `${approvedPieceKeys.length} قطعه انتخابی در ورودی ایستگاه ${currentStationCode} تأیید شد${rejectedPieceKeys.length > 0 ? ` و ${rejectedPieceKeys.length} قطعه به ${prevStation} ارجاع شد` : ''}.`,
          review,
        };
      }

      const resolvedPieces = resolvePieceArray(dto.pieces);
      const rejectedPieceKeys = resolvedPieces.map((p) => p.key);
      const rejectedSet = new Set(rejectedPieceKeys);

      if (isEdited) {
        const removedFromReject = Array.from(prevRejectedSet).filter(
          (key) => !rejectedSet.has(key),
        );
        await restorePreviouslyRejectedPieces(removedFromReject);
      }

      for (const piece of resolvedPieces) {
        if (isEdited && prevRejectedSet.has(piece.key)) continue;
        await runInternalHandoverInTx({
          productionOrderId: order.id,
          partId: piece.partId,
          pieceIndex: piece.pieceIndex,
          fromStationCode: currentStationCode,
          toStationCode: prevStation,
          operatorName,
          status: 'DEFECT_REPORTED',
          defectReason: dto.defectReason || 'SAW_CHIP',
          defectNotes: dto.defectNotes,
          disposition: 'REWORK_IN_PROGRESS',
        });
      }

      const resolvedApprovedExplicit = Array.isArray(dto.approvedPieces)
        ? resolvePieceArray(dto.approvedPieces).map((p) => p.key)
        : [];
      const poolKeys = Array.from(
        new Set([...effectiveStationPieceKeys, ...Array.from(prevRejectedSet), ...rejectedPieceKeys]),
      );
      const approvedPieceKeys =
        resolvedApprovedExplicit.length > 0
          ? resolvedApprovedExplicit.filter((k) => !rejectedSet.has(k))
          : poolKeys.filter((k) => !rejectedSet.has(k));

      const createdLog = await (tx as any).stationHandoverLog.create({
        data: {
          productionOrderId: order.id,
          partId: null,
          fromStationCode: prevStation,
          toStationCode: currentStationCode,
          operatorName,
          operatorUserId,
          pieceIndex: 1,
          status: 'ACCEPTED',
          defectReason: dto.defectReason || 'SAW_CHIP',
          defectNotes:
            dto.defectNotes?.trim() ||
            `بررسی ورودی ایستگاه ${currentStationCode}: ${rejectedPieceKeys.length} قطعه معیوب به ${prevStation} برگشت داده شد.`,
          disposition: 'INCOMING_BATCH_REVIEWED',
          collaboratorsSnapshot: {
            kind: 'INCOMING_BATCH_REVIEW',
            action: 'REJECT_SELECTED',
            approvedPieceKeys,
            rejectedPieceKeys,
            totalPiecesAtReview: poolKeys.length,
            targetPreviousStationCode: prevStation,
            defectReason: dto.defectReason || 'SAW_CHIP',
            defectNotes: dto.defectNotes?.trim() || null,
            isEdited,
            editCount,
            reviewedAt,
            ...(normRequestId ? { requestId: normRequestId } : {}),
          },
        },
      });

      const review = this.parseIncomingBatchReviewLog(createdLog)!;
      return {
        success: true,
        action: 'REJECT_SELECTED' as const,
        orderId: order.id,
        currentStationCode,
        targetPreviousStationCode: prevStation,
        affectedCount: resolvedPieces.length,
        message: `${resolvedPieces.length} قطعه انتخابی از ایستگاه ${currentStationCode} جهت اصلاح به ایستگاه ${prevStation} برگشت داده شد.`,
        review,
      };
    });
  }

  // ───────────────────────── چاپ مجدد و پیگیری بارکد قطعات ─────────────────────────
  async reprintPartBarcode(partId: string, dto: ReprintPartBarcodeDto, user?: any) {
    const part = await this.prisma.cuttingListItem.findUnique({
      where: { id: partId },
      include: { productionOrder: true },
    });
    if (!part) throw new NotFoundException('قطعه مورد نظر یافت نشد.');

    const pieceIndex = Math.max(1, Math.min(part.quantity || 1, Number(dto.pieceIndex) || 1));
    const action = dto.action === 'ISSUE' ? 'ISSUE' : 'REPRINT';
    const explicitPieceBarcode = resolveExplicitPieceBarcode(part, pieceIndex);
    const targetBarcode =
      explicitPieceBarcode ??
      (dto.pieceIndex || (part.quantity || 1) > 1
        ? `${part.barcode}-${pieceIndex}`
        : part.barcode);
    const orderPieceSeq = resolveOrderPieceSeq(
      part,
      pieceIndex,
      part.productionOrder?.code,
    );
    const totalOrderPieces =
      part.productionOrder?.lastPieceNumber &&
      part.productionOrder.lastPieceNumber > 0
        ? part.productionOrder.lastPieceNumber
        : undefined;
    const printedBy = dto.printedBy || user?.fullName || user?.username || 'اپراتور چاپ لیبل';

    if (dto.requestId && (this.prisma as any).partBarcodePrintLog?.findUnique) {
      const existing = await this.prisma.partBarcodePrintLog.findUnique({
        where: { requestId: dto.requestId },
      });
      if (existing) {
        return {
          success: true,
          idempotent: true,
          message: `برچسب قطعه ${part.partName} قبلاً با همین شناسه ثبت شده است.`,
          part,
          printData: {
            barcode: existing.barcode,
            partName: part.partName,
            pieceIndex: existing.pieceIndex,
            orderPieceSeq: orderPieceSeq ?? undefined,
            totalOrderPieces,
            orderCode: part.productionOrder?.code || 'ORD',
            dimensions: `${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm}`,
            edges: this.formatCuttingItemEdgesLabel(part),
            unitName: (part.designSnapshot as any)?.installMeta?.unitName || (part.designSnapshot as any)?.nameFa || null,
            leafSide: (part.designSnapshot as any)?.installMeta?.leafSide || null,
            installPosition:
              (part.designSnapshot as any)?.installMeta?.installPosition ||
              (part.designSnapshot as any)?.installMeta?.installLabelText ||
              null,
            templateCode: (part.designSnapshot as any)?.templateCode || null,
            templateVersion: (part.designSnapshot as any)?.templateVersion || null,
            printCount: part.printCount || 1,
            reprintReason: existing.reason,
          },
          orderCode: part.productionOrder?.code,
          customerName: part.productionOrder?.customerName,
        };
      }
    }

    const newCount = action === 'REPRINT' ? (part.printCount || 1) + 1 : (part.printCount || 1);

    await this.prisma.partBarcodePrintLog.create({
      data: {
        partId,
        barcode: targetBarcode,
        pieceIndex,
        action,
        requestId: dto.requestId || null,
        printedBy,
        userId: user?.id || null,
        reason: dto.reason || (action === 'ISSUE' ? 'INITIAL' : 'REPLACEMENT'),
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
        barcode: targetBarcode,
        partName: part.partName,
        pieceIndex,
        orderPieceSeq: orderPieceSeq ?? undefined,
        totalOrderPieces,
        orderCode: part.productionOrder?.code || 'ORD',
        dimensions: `${part.lengthMm} × ${part.widthMm} × ${part.thicknessMm}`,
        edges: this.formatCuttingItemEdgesLabel(part),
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
        isPaused: false,
      },
      include: {
        cuttingListItems: true,
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'asc' }],
    });

    const queuedOrders = orders
      .filter((order) => (order as any).isPaused !== true)
      .map((order) => {
      const orderQtySum = (order.cuttingListItems || []).reduce(
        (sum, part) => sum + Math.max(1, part.quantity || 1),
        0,
      );
      const lastPieceNumber = Number((order as any).lastPieceNumber || 0);
      const totalOrderPieces = lastPieceNumber > 0 ? lastPieceNumber : orderQtySum;
      const enrichedSheetPlanItems = order.cuttingListItems.map((part) => {
        const resolved = resolvePieceRoute(order.customRoute, part);
        return {
          ...part,
          customWorkflowSteps: resolved.route,
          skippedStations: resolved.skippedStations,
          requiresCnc: resolved.cnc.requiresCnc,
          hasEdgeBanding: resolved.hasEdgeBanding,
        };
      });
      return {
        ...order,
        totalOrderPieces,
        sheetPlanItems: enrichedSheetPlanItems,
        cuttingListItems: enrichedSheetPlanItems.flatMap((part) => {
          if (Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0) {
            const pieces = (part.pieceStatuses as Prisma.JsonObject[]).filter(
              (piece) => normalizeStationCode(String(piece.currentStationCode || part.currentStationCode || "")) === code,
            );
            return pieces.length > 0 ? [{ ...part, quantity: pieces.length, pieceStatuses: pieces }] : [];
          }
          return normalizeStationCode(part.currentStationCode) === code ? [part] : [];
        }),
      };
    }).filter((order) => order.cuttingListItems.length > 0 || normalizeStationCode(order.currentStage) === code ||
      ((order.id === requestedOrder || order.code === requestedOrder) && normalizeStationCode(order.customRoute.at(-1)) === code));

    const orderIds = queuedOrders.map((o) => o.id);
    const [allCollabs, incomingReviewLogs] = await Promise.all([
      orderIds.length > 0 && (this.prisma as any).stationCollaborator?.findMany
        ? (this.prisma as any).stationCollaborator.findMany({
            where: { productionOrderId: { in: orderIds }, stationCode: code },
            orderBy: [{ status: 'asc' }, { role: 'desc' }, { createdAt: 'asc' }],
          })
        : Promise.resolve([]),
      orderIds.length > 0 && (this.prisma as any).stationHandoverLog?.findMany
        ? (this.prisma as any).stationHandoverLog.findMany({
            where: {
              productionOrderId: { in: orderIds },
              toStationCode: code,
              partId: null,
              disposition: { in: ['INCOMING_BATCH_ACCEPTED', 'INCOMING_BATCH_REVIEWED'] },
            },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
    ]);

    const reviewByOrderId = new Map<string, StationIncomingReviewState>();
    for (const log of incomingReviewLogs as any[]) {
      if (!log?.productionOrderId || reviewByOrderId.has(log.productionOrderId)) continue;
      const parsed = this.parseIncomingBatchReviewLog(log);
      if (parsed) reviewByOrderId.set(log.productionOrderId, parsed);
    }

    const enrichedOrders = queuedOrders.map((o) => {
      const now = new Date().getTime();
      const started = o.currentStationStartedAt ? new Date(o.currentStationStartedAt).getTime() : new Date(o.createdAt).getTime();
      const spentMinutes = Math.round((now - started) / 60000);
      const allocatedMinutes = Math.round((o.estimatedMinutes || 240) / (o.customRoute?.length || 5));
      const isStationDelayed = spentMinutes > allocatedMinutes;
      const orderCollabs = (allCollabs as any[]).filter((c) => c.productionOrderId === o.id);
      const shareMap = computeEffectiveCollaboratorShares(orderCollabs);
      const collaborators = orderCollabs.map((c) => {
        const activeElapsed =
          c.status === 'ACTIVE' && c.startedAt
            ? Math.max(0, (now - new Date(c.startedAt).getTime()) / 60000)
            : 0;
        return {
          ...c,
          liveMinutes: Math.round(((c.accumulatedMinutes || 0) + activeElapsed) * 100) / 100,
          effectiveSharePercent:
            c.status === 'ACTIVE' ? (shareMap.get(c.userId) ?? 0) : (c.sharePercent ?? 0),
        };
      });
      return {
        ...o,
        spentMinutes,
        allocatedMinutes,
        isStationDelayed,
        collaborators,
        incomingReview: reviewByOrderId.get(o.id) ?? null,
      };
    });

    return {
      station: workstation,
      ordersCount: enrichedOrders.length,
      orders: enrichedOrders,
    };
  }

  // ───────────────────────── تاریخچه سفارش‌ها و قطعات عبورکرده از هر ایستگاه کاری ─────────────────────────
  async getStationHistory(
    stationCode: string,
    query: StationHistoryQuery = {},
  ): Promise<StationHistoryResponse> {
    const code = normalizeStationCode(stationCode);
    if (!code) {
      throw new BadRequestException('کد ایستگاه کاری معتبر نیست.');
    }
    const aliases = getStationAliases(stationCode);

    let resolvedOrderId: string | undefined;
    const rawOrderFilter = query.orderId?.trim();
    if (rawOrderFilter) {
      const matchedOrder = await this.prisma.productionOrder.findFirst({
        where: {
          OR: [{ id: rawOrderFilter }, { code: rawOrderFilter }],
        },
        select: { id: true },
      });
      if (!matchedOrder) {
        const ws = await this.prisma.workstation.findFirst({
          where: { code: { in: aliases } },
        });
        return buildStationHistory({
          stationCode: code,
          station: ws,
          workstations: ws ? [{ code: ws.code, name: ws.name }] : [],
          orders: [],
          handoverLogs: [],
          scanLogs: [],
          query,
        });
      }
      resolvedOrderId = matchedOrder.id;
    }

    const parseBound = (raw: string | undefined, endOfDay: boolean): Date | undefined => {
      if (!raw || !raw.trim()) return undefined;
      const trimmed = raw.trim();
      const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(trimmed);
      const parsed = new Date(
        isDateOnly ? `${trimmed}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z` : trimmed,
      );
      return Number.isNaN(parsed.getTime()) ? undefined : parsed;
    };
    const fromDate = parseBound(query.from, false);
    const toDate = parseBound(query.to, true);
    const dateRangeFilter =
      fromDate || toDate
        ? {
            ...(fromDate ? { gte: fromDate } : {}),
            ...(toDate ? { lte: toDate } : {}),
          }
        : undefined;

    const orderSelect = {
      id: true,
      code: true,
      customerName: true,
      projectTitle: true,
      status: true,
      currentStage: true,
      progressPercent: true,
      customRoute: true,
      actualEndDate: true,
      createdAt: true,
      updatedAt: true,
      cuttingListItems: {
        select: {
          id: true,
          productionOrderId: true,
          partName: true,
          materialType: true,
          lengthMm: true,
          widthMm: true,
          thicknessMm: true,
          quantity: true,
          barcode: true,
          pieceStartSeq: true,
          pieceEndSeq: true,
          pieceBarcodes: true,
          status: true,
          isCut: true,
          isEdged: true,
          isCncDone: true,
          isAssembled: true,
          edgeL1: true,
          edgeL2: true,
          edgeW1: true,
          edgeW2: true,
          partKind: true,
          materialRole: true,
          currentStationCode: true,
          completedStations: true,
          pieceStatuses: true,
          designSnapshot: true,
          notes: true,
          createdAt: true,
          updatedAt: true,
        },
      },
      stageUpdates: {
        where: {
          stationCode: { in: Array.from(new Set([...aliases, 'READY_FOR_DELIVERY'])) },
        },
        orderBy: { createdAt: 'desc' as const },
        select: {
          id: true,
          productionOrderId: true,
          stationCode: true,
          title: true,
          notes: true,
          operatorName: true,
          createdAt: true,
        },
      },
    };

    const [workstations, handoverLogs, scanLogs, recentOrders] = await Promise.all([
      this.prisma.workstation.findMany({
        select: {
          id: true,
          code: true,
          name: true,
          description: true,
          color: true,
          icon: true,
          assignedUserId: true,
          assignedUserName: true,
          isActive: true,
          isDedicatedMachineStation: true,
        },
      }),
      this.prisma.stationHandoverLog.findMany({
        where: {
          ...(resolvedOrderId ? { productionOrderId: resolvedOrderId } : {}),
          ...(dateRangeFilter ? { createdAt: dateRangeFilter } : {}),
          OR: [
            { fromStationCode: { in: aliases } },
            {
              toStationCode: { in: aliases },
              status: { in: ['DEFECT_REPORTED', 'REWORK', 'MANAGER_REVIEW', 'SCRAPPED'] },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 1500,
        include: {
          productionOrder: {
            select: {
              id: true,
              code: true,
              customerName: true,
              projectTitle: true,
              status: true,
              currentStage: true,
              progressPercent: true,
              customRoute: true,
              updatedAt: true,
            },
          },
          part: {
            select: {
              id: true,
              partName: true,
              materialType: true,
              lengthMm: true,
              widthMm: true,
              thicknessMm: true,
              quantity: true,
              barcode: true,
              pieceStartSeq: true,
              pieceBarcodes: true,
            },
          },
        },
      }),
      this.prisma.productionScanLog.findMany({
        where: {
          stationCode: { in: aliases },
          isSuccess: true,
          ...(resolvedOrderId ? { productionOrderId: resolvedOrderId } : {}),
          ...(dateRangeFilter ? { scannedAt: dateRangeFilter } : {}),
        },
        orderBy: { scannedAt: 'desc' },
        take: 800,
        include: {
          productionOrder: {
            select: {
              id: true,
              code: true,
              customerName: true,
              projectTitle: true,
              status: true,
              currentStage: true,
              progressPercent: true,
            },
          },
        },
      }),
      this.prisma.productionOrder.findMany({
        where: {
          status: { notIn: ['DRAFT', 'CANCELLED'] },
          ...(resolvedOrderId ? { id: resolvedOrderId } : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: resolvedOrderId ? 1 : 300,
        select: orderSelect,
      }),
    ]);

    const loadedOrderIds = new Set(recentOrders.map((o) => o.id));
    const missingOrderIds = Array.from(
      new Set([
        ...handoverLogs.map((l) => l.productionOrderId),
        ...scanLogs.map((s) => s.productionOrderId).filter((id): id is string => Boolean(id)),
      ]),
    ).filter((id) => !loadedOrderIds.has(id));

    const extraOrders =
      missingOrderIds.length > 0
        ? await this.prisma.productionOrder.findMany({
            where: {
              id: { in: missingOrderIds },
              status: { notIn: ['DRAFT', 'CANCELLED'] },
            },
            select: orderSelect,
          })
        : [];

    const station =
      workstations.find((w) => w.code.trim().toUpperCase() === code) ??
      workstations.find((w) => normalizeStationCode(w.code) === code) ??
      null;

    return buildStationHistory({
      stationCode: code,
      station,
      workstations: workstations.map((w) => ({ code: w.code, name: w.name })),
      orders: [...recentOrders, ...extraOrders],
      handoverLogs,
      scanLogs,
      query,
    });
  }

  // ───────────────────────── ماتریس جامع مانیتورینگ کارگاه (Shopfloor Control Tower) ─────────────────────────
  async getShopfloorMatrix(currentUserId?: string) {
    const workstations = await this.prisma.workstation.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });

    const activeOrders = await this.prisma.productionOrder.findMany({
      where: { status: { in: ['IN_PROGRESS', 'PLANNED'] } },
      include: {
        cuttingListItems: {
          select: {
            id: true,
            partName: true,
            barcode: true,
            quantity: true,
            currentStationCode: true,
            completedStations: true,
            pieceStatuses: true,
            status: true,
            isCut: true,
            isEdged: true,
            isCncDone: true,
            isAssembled: true,
          },
        },
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }],
      take: 40,
    });

    const chatGroupsByOrder = await this.getOrderChatGroupsForUser(
      currentUserId,
      activeOrders.map((o) => o.id),
    );

    const matrix = activeOrders.map((order) => {
      const route = order.customRoute;
      const pieceMetrics = aggregateOrderPieceMetrics(
        order.cuttingListItems || [],
        order.customRoute,
        order.currentStage,
        order.status,
      );
      const progressPercent =
        pieceMetrics.piecesTotal > 0 ? pieceMetrics.progressPercent : order.progressPercent;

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
        hardwareScope: (order as any).hardwareScope || 'WORKSHOP',
        customerName: order.customerName || 'کارفرما',
        projectTitle: order.projectTitle || 'پروژه چوب',
        progressPercent,
        currentStage: order.currentStage,
        priority: order.priority,
        dueDate: order.dueDate,
        isDelayed: order.isDelayed,
        totalParts: (order as any).cuttingListItems?.length || 0,
        stationPieceCounts: pieceMetrics.stationPieceCounts,
        piecesTotal: pieceMetrics.piecesTotal,
        piecesDone: pieceMetrics.piecesDone,
        earliestActiveStation: pieceMetrics.earliestActiveStation,
        stationStatuses,
        ...(currentUserId ? { chatGroup: chatGroupsByOrder.get(order.id) ?? null } : {}),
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
    const code = `DSGN-${jalaliYearOf(new Date())}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const storedUnit = await this.getStoredCurrencyUnit();
    const sourceCurrency: CurrencyUnit = dto.currencyUnit ?? storedUnit;

    const normalizedEstimatedBudget =
      dto.budgetTomans !== undefined && dto.budgetTomans !== null && Number(dto.budgetTomans) > 0
        ? convertMoney(Number(dto.budgetTomans), 'TOMAN', storedUnit)
        : dto.estimatedBudget !== undefined && dto.estimatedBudget !== null && Number(dto.estimatedBudget) > 0
          ? convertMoney(Number(dto.estimatedBudget), sourceCurrency, storedUnit)
          : 0;
    const normalizedSalePrice =
      dto.salePrice !== undefined && dto.salePrice !== null
        ? convertMoney(Number(dto.salePrice), sourceCurrency, storedUnit)
        : undefined;
    const normalizedDepositRequired =
      dto.depositRequired !== undefined && dto.depositRequired !== null
        ? convertMoney(Number(dto.depositRequired), sourceCurrency, storedUnit)
        : undefined;

    const sanitizedParts = (dto.parts || []).map((p: any) => {
      if (!p || typeof p !== 'object') return p;
      const nextPart: Record<string, unknown> = { ...p };
      if (p.designSnapshot && typeof p.designSnapshot === 'object' && !Array.isArray(p.designSnapshot)) {
        nextPart.designSnapshot = this.sanitizeClientDesignSnapshot(p.designSnapshot);
      }
      if (Array.isArray(p.cncOps)) {
        nextPart.cncOps = this.sanitizeClientCncOps(p.cncOps);
      }
      return nextPart;
    });

    const leadNotes = JSON.stringify({
      code,
      designerName: dto.designerName || 'طراح مهمان',
      productType: dto.productType || 'CABINET',
      address: dto.address || '',
      units: dto.units || [],
      parts: sanitizedParts,
      renderUrl: dto.renderUrl || '',
      specialNotes: dto.notes || '',
      storedUnit,
      currencyUnit: storedUnit,
      ...(normalizedSalePrice !== undefined ? { salePrice: normalizedSalePrice } : {}),
      ...(normalizedDepositRequired !== undefined ? { depositRequired: normalizedDepositRequired } : {}),
      ...(dto.isProforma !== undefined ? { isProforma: dto.isProforma } : {}),
      ...(dto.clientRequestId ? { clientRequestId: dto.clientRequestId } : {}),
      ...(dto.budgetTomans !== undefined ? { budgetTomans: dto.budgetTomans } : {}),
      ...(dto.lockedNestingPlan !== undefined ? { lockedNestingPlan: dto.lockedNestingPlan } : {}),
    });

    const lead = await this.prisma.crmLead.create({
      data: {
        title: dto.projectTitle || `پروژه طراحی آنلاین ${code}`,
        contactName: dto.clientName || dto.designerName || 'کارفرما',
        contactPhone: dto.clientPhone?.trim() || '',
        stage: 'DESIGN_3D',
        estimatedValue: normalizedEstimatedBudget,
        notes: leadNotes,
      },
    });

    // اطلاع‌رسانی به مدیران و سرپرستان — تا سفارش طراحی آنلاین در CRM گم نشود.
    // best-effort است: شکست اعلان نباید ثبت سفارش را خراب کند.
    try {
      const managers = await this.prisma.user.findMany({
        where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
        select: { id: true },
      });
      if (managers.length) {
        const partsCount = Array.isArray(dto.parts) ? dto.parts.length : 0;
        const unitsCount = Array.isArray(dto.units) ? dto.units.length : 0;
        const summary = [
          dto.designerName ? `طراح: ${dto.designerName}` : null,
          dto.clientName ? `مشتری: ${dto.clientName}` : null,
          partsCount ? `${partsCount} قطعه` : unitsCount ? `${unitsCount} یونیت` : null,
          `کد: ${code}`,
        ]
          .filter(Boolean)
          .join(' | ');

        await this.prisma.staffNotification.createMany({
          skipDuplicates: true,
          data: managers.map((manager) => ({
            id: `designer-order:${lead.id}:${manager.id}`,
            recipientId: manager.id,
            senderId: null,
            type: 'TASK',
            title: `سفارش طراحی جدید · ${lead.title}`,
            message: summary,
            linkUrl: '/admin/crm',
          })),
        });
      }
    } catch (e) {
      this.logger.warn(`designer order notification failed: ${(e as Error).message}`);
    }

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
      parts: parsedNotes.parts || [],
      renderUrl: parsedNotes.renderUrl || '',
      notes: parsedNotes.specialNotes || '',
      estimatedBudget: lead.estimatedValue,
    };
  }

  /**
   * تبدیل سفارش طراحی آنلاین (CrmLead) به سفارش تولید رسمی (ProductionOrder)
   *
   * - قطعات طراحی → لیست برش رسمی کارگاه
   * - لینک دوطرفه با [CRM:leadId] در notes سفارش تولید (idempotent — دوباره اجرا شود سفارش تکراری نمی‌سازد)
   * - استَیج لید روی WON تنظیم می‌شود
   */
  async promoteDesignerOrderToProduction(code: string, dto: PromoteDesignerOrderDto = {}) {
    if (!code?.trim()) throw new BadRequestException('کد پیگیری سفارش طراحی الزامی است.');

    const lead = await this.prisma.crmLead.findFirst({
      where: {
        OR: [{ notes: { contains: code.trim() } }, { title: { contains: code.trim() } }],
      },
    });
    if (!lead) throw new NotFoundException(`سفارش طراحی با کد ${code} یافت نشد.`);

    let parsedNotes: any = {};
    try {
      parsedNotes = JSON.parse(lead.notes || '{}');
    } catch {
      parsedNotes = { specialNotes: lead.notes };
    }

    // Idempotency: اگر قبلاً سفارش تولید برای این لید ساخته شده، همان را برگردان
    const existingOrder = await this.prisma.productionOrder.findFirst({
      where: { notes: { contains: `[CRM:${lead.id}]` } },
      select: {
        id: true,
        code: true,
        intakeStage: true,
        salePrice: true,
        depositRequired: true,
      },
    });
    if (existingOrder) {
      return {
        success: true,
        alreadyPromoted: true,
        leadId: lead.id,
        orderId: existingOrder.id,
        orderCode: existingOrder.code,
        intakeStage: existingOrder.intakeStage ?? null,
        salePrice: existingOrder.salePrice ?? null,
        depositRequired: existingOrder.depositRequired ?? null,
        message: 'این سفارش طراحی قبلاً به تولید تبدیل شده است.',
      };
    }

    const storedUnit = await this.getStoredCurrencyUnit();
    const materialType = dto.materialType?.trim() || 'MDF';
    const thicknessMm = Number(dto.thicknessMm) || 18;
    const units: any[] = Array.isArray(parsedNotes.units) ? parsedNotes.units : [];
    const parts: any[] = Array.isArray(parsedNotes.parts) ? parsedNotes.parts : [];

    type PromotedCuttingRow = {
      partName: string;
      materialType: string;
      lengthMm: number;
      widthMm: number;
      thicknessMm: number;
      quantity: number;
      grainDirection?: string;
      edgeL1?: string;
      edgeL2?: string;
      edgeW1?: string;
      edgeW2?: string;
      notes?: string;
      customWorkflowSteps?: string[];
      isCnc?: boolean;
      designSnapshot?: Record<string, unknown>;
    };

    // یادداشت خوانا برای کارگاه: یونیت، یراق، مسیر تولید و بارکد طراحی
    const buildWorkshopNote = (p: any): string | undefined => {
      const bits: string[] = [];
      if (p?.unitName) bits.push(`یونیت: ${p.unitName}`);
      const hw = p?.hardware || {};
      const hwBits: string[] = [];
      if (Number(hw?.hingeCount) > 0) hwBits.push(`${Number(hw.hingeCount)} لولا`);
      if (Number(hw?.holes) > 0) hwBits.push(`${Number(hw.holes)} سوراخ`);
      if (Number(hw?.grooves) > 0) hwBits.push(`${Number(hw.grooves)} شیار`);
      if (hw?.isCnc) hwBits.push('CNC');
      if (hwBits.length) bits.push(`یراق: ${hwBits.join('، ')}`);
      if (Array.isArray(p?.productionRoute) && p.productionRoute.length) {
        bits.push(`مسیر: ${p.productionRoute.join(' ← ')}`);
      }
      if (hw?.barcode) bits.push(`بارکد طراحی: ${hw.barcode}`);
      if (p?.notes) bits.push(String(p.notes));
      return bits.length ? bits.join(' | ') : undefined;
    };

    // اولویت ۱: لیست برش کامل قطعه‌به‌قطعه (نوار لبه، رگه، یراق، مسیر تولید، designSnapshot/cncOps پاک‌سازی‌شده)
    const partRows = parts
      .map((p: any): PromotedCuttingRow | null => {
        const lengthMm = Number(p?.lengthMm);
        const widthMm = Number(p?.widthMm);
        if (!(lengthMm > 0) || !(widthMm > 0)) return null;
        const resolvedPartName = String(p?.name || 'قطعه طراحی').trim() || 'قطعه طراحی';
        const resolvedThickness = Number(p?.thicknessMm) > 0 ? Number(p.thicknessMm) : thicknessMm;

        let sanitizedDesignSnapshot: Record<string, unknown> | undefined;
        if (p?.designSnapshot && typeof p.designSnapshot === 'object' && !Array.isArray(p.designSnapshot)) {
          const baseSnap = { ...(p.designSnapshot as Record<string, unknown>) };
          if (
            (!Array.isArray(baseSnap.cncOps) || baseSnap.cncOps.length === 0) &&
            Array.isArray(p?.cncOps) &&
            p.cncOps.length > 0
          ) {
            baseSnap.cncOps = p.cncOps;
          }
          sanitizedDesignSnapshot = this.sanitizeClientDesignSnapshot(baseSnap);
        } else if (Array.isArray(p?.cncOps) && p.cncOps.length > 0) {
          sanitizedDesignSnapshot = this.sanitizeClientDesignSnapshot({
            templateCode:
              typeof p?.templateCode === 'string' && p.templateCode.trim()
                ? p.templateCode.trim()
                : 'DESIGNER-PART',
            templateVersion:
              typeof p?.templateVersion === 'string' && p.templateVersion.trim()
                ? p.templateVersion.trim()
                : '1.0.0',
            partKey:
              typeof p?.partKey === 'string' && p.partKey.trim()
                ? p.partKey.trim()
                : resolvedPartName,
            partName: resolvedPartName,
            geometry: { widthMm, heightMm: lengthMm },
            material: { thicknessMm: resolvedThickness },
            cncOps: p.cncOps,
          });
        }

        const row: PromotedCuttingRow = {
          partName: resolvedPartName,
          materialType: String(p?.materialType || materialType).trim() || materialType,
          lengthMm,
          widthMm,
          thicknessMm: resolvedThickness,
          quantity: Math.max(1, Math.round(Number(p?.quantity) || 1)),
          grainDirection: p?.grainDirection || undefined,
          edgeL1: p?.edgeL1 || undefined,
          edgeL2: p?.edgeL2 || undefined,
          edgeW1: p?.edgeW1 || undefined,
          edgeW2: p?.edgeW2 || undefined,
          notes: buildWorkshopNote(p),
          ...(Array.isArray(p?.productionRoute) && p.productionRoute.length > 0
            ? { customWorkflowSteps: p.productionRoute }
            : {}),
          ...(p?.hardware?.isCnc === true ? { isCnc: true } : {}),
          ...(sanitizedDesignSnapshot ? { designSnapshot: sanitizedDesignSnapshot } : {}),
        };
        return row;
      })
      .filter((row): row is PromotedCuttingRow => row !== null);

    // اولویت ۲ (سازگاری با سفارش‌های قدیمی): یونیت‌های ساده بدون جزئیات قطعه
    const unitRows = units
      .map((u: any): PromotedCuttingRow | null => {
        const lengthMm = Number(u?.lengthMm);
        const widthMm = Number(u?.widthMm);
        const quantity = Math.max(1, Math.round(Number(u?.count) || 1));
        if (!(lengthMm > 0) || !(widthMm > 0)) return null;
        return {
          partName: String(u?.name || 'قطعه طراحی').trim() || 'قطعه طراحی',
          materialType,
          lengthMm,
          widthMm,
          thicknessMm,
          quantity,
          notes: 'تبدیل‌شده از یونیت طراحی (بدون جزئیات قطعه)',
        };
      })
      .filter((row): row is PromotedCuttingRow => row !== null);

    const cuttingRows = partRows.length ? partRows : unitRows;

    if (!cuttingRows.length) {
      throw new BadRequestException('این سفارش طراحی قطعهٔ معتبری برای تولید ندارد (ابعاد طول/عرض خالی است).');
    }

    const parsedSourceUnit: CurrencyUnit =
      parsedNotes.storedUnit === 'TOMAN' || parsedNotes.currencyUnit === 'TOMAN'
        ? 'TOMAN'
        : parsedNotes.storedUnit === 'RIAL' || parsedNotes.currencyUnit === 'RIAL'
          ? 'RIAL'
          : storedUnit;

    const normalizedSalePrice =
      dto.salePrice !== undefined && dto.salePrice !== null
        ? convertMoney(Number(dto.salePrice), dto.currencyUnit ?? storedUnit, storedUnit)
        : parsedNotes.salePrice !== undefined && parsedNotes.salePrice !== null && Number(parsedNotes.salePrice) > 0
          ? convertMoney(Number(parsedNotes.salePrice), parsedSourceUnit, storedUnit)
          : Number(parsedNotes.budgetTomans) > 0
            ? convertMoney(Number(parsedNotes.budgetTomans), 'TOMAN', storedUnit)
            : Number(lead.estimatedValue) > 0
              ? convertMoney(Number(lead.estimatedValue), dto.currencyUnit ?? parsedSourceUnit, storedUnit)
              : undefined;

    const normalizedDepositRequired =
      dto.depositRequired !== undefined && dto.depositRequired !== null
        ? convertMoney(Number(dto.depositRequired), dto.currencyUnit ?? storedUnit, storedUnit)
        : parsedNotes.depositRequired !== undefined && parsedNotes.depositRequired !== null
          ? convertMoney(Number(parsedNotes.depositRequired), parsedSourceUnit, storedUnit)
          : undefined;

    const resolvedIsProforma =
      dto.isProforma !== undefined
        ? dto.isProforma
        : typeof parsedNotes.isProforma === 'boolean'
          ? parsedNotes.isProforma
          : normalizedSalePrice !== undefined && normalizedSalePrice > 0
            ? true
            : undefined;

    const order = await this.createWoodProductionOrder({
      crmLeadId: lead.id,
      cuttingRows,
      projectTitle: dto.projectTitle?.trim() || lead.title || undefined,
      clientRequestId: dto.clientRequestId || parsedNotes.clientRequestId || undefined,
      customRoute: dto.customRoute?.length ? dto.customRoute : undefined,
      hardwareScope: dto.hardwareScope,
      salePrice: normalizedSalePrice,
      depositRequired: normalizedDepositRequired,
      isProforma: resolvedIsProforma,
      totalCost: normalizedSalePrice,
      initialMaterials: {
        technicalReadinessStatus: 'READY_DESIGN',
        currencyUnit: storedUnit,
        ...(parsedNotes.productType ? { productType: parsedNotes.productType } : {}),
        ...((dto.lockedNestingPlan ?? parsedNotes.lockedNestingPlan) !== undefined
          ? { lockedNestingPlan: dto.lockedNestingPlan ?? parsedNotes.lockedNestingPlan }
          : {}),
      },
      customerId: dto.customerId?.trim() || (lead as any).customerId || undefined,
      customerName: dto.customerName?.trim() || lead.contactName || undefined,
      customerPhone: dto.customerPhone?.trim() || lead.contactPhone || undefined,
      projectAddress: parsedNotes.address || undefined,
    });

    if (lead.stage !== 'WON') {
      await this.prisma.crmLead.update({
        where: { id: lead.id },
        data: { stage: 'WON' },
      });
    }

    return {
      success: true,
      alreadyPromoted: false,
      leadId: lead.id,
      orderId: (order as any)?.id || null,
      orderCode: (order as any)?.code || null,
      intakeStage: (order as any)?.intakeStage ?? null,
      salePrice: (order as any)?.salePrice ?? normalizedSalePrice ?? null,
      depositRequired: (order as any)?.depositRequired ?? normalizedDepositRequired ?? null,
      storedUnit,
      cuttingRowsCount: cuttingRows.length,
      cuttingRowsSource: partRows.length ? 'parts' : 'units',
      totalPieces: cuttingRows.reduce((sum, row) => sum + row.quantity, 0),
      message: 'سفارش طراحی با موفقیت به سفارش تولید تبدیل شد.',
    };
  }

  // ───────────────────────── تایید دریافت سفارش توسط اپراتور ایستگاه ─────────────────────────
  async acceptStationWork(orderId: string, operatorName?: string, operatorUser?: any) {
    const actor = this.resolveWorkshopActor(operatorUser, operatorName, true);
    const preOrder = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
    });
    if (!preOrder) throw new NotFoundException('سفارش یافت نشد.');
    if (preOrder.status === 'DRAFT') {
      throw new BadRequestException({
        error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
        message: 'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
      });
    }
    if ((preOrder as any).isPaused === true) {
      throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
    }
    if (['COMPLETED', 'CANCELLED'].includes(preOrder.status)) {
      throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
    }

    return this.runInTx(async (tx) => {
      if (typeof (tx as any).$queryRaw === 'function') {
        await (tx as any).$queryRaw`SELECT id FROM "ProductionOrder" WHERE id = ${orderId} FOR UPDATE`;
      }
      const order =
        (await tx.productionOrder.findUnique({
          where: { id: orderId },
        })) ?? preOrder;
      if (!order) throw new NotFoundException('سفارش یافت نشد.');

      if (order.status === 'DRAFT') {
        throw new BadRequestException({
          error: 'ORDER_NOT_RELEASED_FOR_PRODUCTION',
          message: 'سفارش در وضعیت پیش‌فاکتور (پیش‌نویس) است و هنوز برای تولید آزادسازی نشده است.',
        });
      }
      if ((order as any).isPaused === true) {
        throw new BadRequestException(PAUSED_ORDER_ERROR_MESSAGE);
      }
      if (['COMPLETED', 'CANCELLED'].includes(order.status)) {
        throw new BadRequestException('این سفارش دیگر در صف تولید نیست.');
      }

      const targetStation = normalizeStationCode(order.currentStage || 'CUTTING') || 'CUTTING';
      const { sourceWorkstation } = await this.assertOperatorAuthorizedForStation(
        tx,
        targetStation,
        operatorUser,
        actor.operatorName,
        orderId,
      );

      const now = new Date();
      const updated = await tx.productionOrder.update({
        where: { id: orderId },
        data: {
          status: 'IN_PROGRESS',
          currentStationStartedAt: order.currentStationStartedAt ?? now,
        },
      });

      await tx.productionScanLog.create({
        data: {
          productionOrderId: orderId,
          ...(sourceWorkstation?.id ? { workstationId: sourceWorkstation.id } : {}),
          barcode: order.code,
          operatorName: actor.operatorName,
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
    });
  }

  /** ایجاد یا بازگرداندن کار جمع‌آوری یراق‌آلات و متریال BOM سفارش برای اپ انبار (WorkTask PICK با idempotencyKey) */
  async createHardwarePickTask(orderId: string, actorUserId?: string) {
    const idempotencyKey = `wood-hw-pick:${orderId}`;
    const existing = await this.prisma.workTask.findUnique({
      where: { idempotencyKey },
      include: { items: true },
    });
    if (existing && existing.status !== 'CANCELLED') {
      return { ...existing, idempotent: true };
    }

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        bom: {
          include: {
            items: {
              include: {
                material: {
                  include: {
                    inventories: {
                      where: { quantity: { gt: 0 }, location: { isActive: true, deletedAt: null } },
                      orderBy: { quantity: 'desc' },
                      include: { location: { select: { id: true, warehouseId: true } } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!order) {
      throw new NotFoundException('سفارش تولید پیدا نشد.');
    }

    const bomItems = order.bom?.items ?? [];
    if (bomItems.length === 0) {
      throw new BadRequestException('برای فرمول ساخت (BOM) این سفارش قلم یراق‌آلات یا مصرفی ثبت نشده است.');
    }

    let warehouseId: string | null = order.warehouseId || null;
    if (!warehouseId) {
      for (const bi of bomItems) {
        const locWh = bi.material?.inventories?.[0]?.location?.warehouseId;
        if (locWh) {
          warehouseId = locWh;
          break;
        }
      }
    }
    if (!warehouseId) {
      const firstWh = await this.prisma.warehouse.findFirst({
        where: { isActive: true },
        select: { id: true },
      });
      warehouseId = firstWh?.id ?? null;
    }
    if (!warehouseId) {
      throw new BadRequestException('انبار فعالی برای ثبت کار جمع‌آوری پیدا نشد.');
    }

    if (existing && existing.status === 'CANCELLED') {
      await this.prisma.workTask.update({
        where: { id: existing.id },
        data: { idempotencyKey: null },
      });
    }

    const bomDivisor = order.bom?.quantity || 1;
    const multiplier = (order.targetQuantity || 1) / bomDivisor;

    const task = await this.prisma.workTask.create({
      data: {
        kind: 'PICK',
        priority: order.priority >= 2 ? 'URGENT' : 'NORMAL',
        warehouseId,
        requestedById: actorUserId ?? null,
        idempotencyKey,
        note: `جمع‌آوری یراق‌آلات و متریال سفارش ${order.code}${order.customerName ? ` (${order.customerName})` : ''}`,
        items: {
          create: bomItems.map((bi) => {
            const whInv = (bi.material?.inventories ?? []).find(
              (inv) => inv.location?.warehouseId === warehouseId,
            );
            const scrapFactor = 1 + (bi.scrapPercentage || 0) / 100;
            const quantity = Math.max(
              1,
              Math.ceil((bi.quantity || 1) * multiplier * scrapFactor),
            );
            return {
              productId: bi.materialId,
              locationId: whInv?.location?.id ?? null,
              quantity,
            };
          }),
        },
      },
      include: { items: true },
    });

    return { ...task, idempotent: false };
  }

  // ───────────────────────── مرکز کنترل یکپارچه مدیریت (کنترل کیفی، مرخصی و مساعده) ─────────────────────────
  async getWorkshopControlCenter(actor?: {
    userId?: string;
    id?: string;
    role?: string;
    permissions?: string[];
  }) {
    const perms = Array.isArray(actor?.permissions) ? actor!.permissions! : [];
    const roleUpper = String(actor?.role ?? '').toUpperCase();
    const isAdmin = !actor || roleUpper === 'ADMIN' || perms.includes('*');
    const canViewHr = isAdmin || perms.includes('hr:view') || perms.includes('hr:manage');
    const canApproveHr = isAdmin || perms.includes('hr:manage') || perms.includes('hr:approve');
    const canPayTreasury = isAdmin || perms.includes('treasury:payroll_pay') || perms.includes('treasury:manage');
    const canReadLeaves = canViewHr || canApproveHr;
    const canReadAdvances = canViewHr || canApproveHr || canPayTreasury;

    const defaultPipeline = [
      'SAW',
      'VENEER_PRESS',
      'EDGE',
      'CNC',
      'SANDING',
      'GLUE',
      'VACUUM',
      'TRIM',
      'PAINT',
      'GLASS',
      'ASSM',
      'QC_PACK',
    ];

    const [activeOrders, recentDefectLogs, rawPendingLeaves, rawPendingAdvances] =
      await Promise.all([
        this.prisma.productionOrder.findMany({
          where: { status: { in: ['IN_PROGRESS', 'PLANNED'] } },
          include: { cuttingListItems: true },
          orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }],
        }),
        this.prisma.stationHandoverLog.findMany({
          where: {
            status: { not: 'ACCEPTED' },
          },
          include: {
            productionOrder: {
              select: {
                id: true,
                code: true,
                projectTitle: true,
                customerName: true,
                customRoute: true,
              },
            },
            part: {
              select: {
                id: true,
                partName: true,
                barcode: true,
                lengthMm: true,
                widthMm: true,
                thicknessMm: true,
                materialType: true,
                currentStationCode: true,
                status: true,
                pieceStatuses: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 60,
        }),
        canReadLeaves && (this.prisma as any).employeeLeave?.findMany
          ? (this.prisma as any).employeeLeave.findMany({
              where: { status: 'PENDING' },
              include: {
                employee: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    personnelCode: true,
                    jobTitle: true,
                    department: { select: { id: true, name: true } },
                  },
                },
              },
              orderBy: { createdAt: 'desc' },
              take: 50,
            })
          : Promise.resolve([]),
        canReadAdvances && (this.prisma as any).salaryAdvance?.findMany
          ? (this.prisma as any).salaryAdvance.findMany({
              where: { status: { in: ['PENDING', 'APPROVED'] } },
              include: {
                employee: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    personnelCode: true,
                    jobTitle: true,
                    bankAccount: canPayTreasury || isAdmin || perms.includes('hr:manage'),
                    iban: canPayTreasury || isAdmin || perms.includes('hr:manage'),
                    department: { select: { id: true, name: true } },
                  },
                },
              },
              orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
              take: 60,
            })
          : Promise.resolve([]),
      ]);

    const pendingLeaves = (rawPendingLeaves as any[]).map((leave) => {
      if (canViewHr) return leave;
      const { medicalCertUrl: _omitCert, ...safeLeave } = leave;
      return safeLeave;
    });
    const pendingAdvances = (rawPendingAdvances as any[]).map((adv) => {
      if (canPayTreasury || isAdmin || perms.includes('hr:manage')) return adv;
      if (!adv?.employee) return adv;
      const { bankAccount: _omitAcc, iban: _omitIban, ...safeEmp } = adv.employee;
      return { ...adv, employee: safeEmp };
    });

    const latestLogByPiece = new Map<string, (typeof recentDefectLogs)[number]>();
    for (const log of recentDefectLogs) {
      const key = `${log.productionOrderId}:${log.partId ?? 'order'}:${log.pieceIndex ?? 1}`;
      if (!latestLogByPiece.has(key)) {
        latestLogByPiece.set(key, log);
      }
    }

    const activeQcItems: any[] = [];
    let scrapRemakeOrderedCount = 0;
    for (const order of activeOrders) {
      const route = (order.customRoute || []).map(normalizeStationCode);
      const effectiveRoute = route.length > 0 ? route : defaultPipeline;
      for (const part of order.cuttingListItems || []) {
        const partInitialStation =
          getPieceInitialStation(effectiveRoute, part) ?? effectiveRoute[0] ?? 'SAW';
        const rawPieces =
          Array.isArray(part.pieceStatuses) && part.pieceStatuses.length > 0
            ? (part.pieceStatuses as any[])
            : [
                {
                  index: 1,
                  pieceBarcode: part.barcode,
                  currentStationCode: part.currentStationCode || partInitialStation,
                  status: part.status,
                },
              ];
        for (const piece of rawPieces) {
          const pieceStatus = String(piece.status || '');
          const pieceDisposition = String(piece.disposition || '');
          const isRemakeResolved =
            piece.remakeRequested === true ||
            piece.qcResolvedDisposition === 'SCRAP_REMAKE' ||
            pieceDisposition === 'SCRAP_REMAKE_ORDERED';
          if (isRemakeResolved) {
            scrapRemakeOrderedCount += 1;
            continue;
          }
          const isEscalated =
            pieceStatus === 'MANAGER_REVIEW' ||
            pieceDisposition === 'ESCALATED_TO_MANAGER';
          const isReturnedToPrev =
            !isEscalated &&
            (pieceStatus === 'DEFECT_REPORTED' ||
              pieceStatus === 'REWORK' ||
              pieceDisposition === 'RETURNED_TO_PREVIOUS_STAGE');
          if (!isEscalated && !isReturnedToPrev) continue;

          const pIdx = Number(piece.index) || 1;
          const logKey = `${order.id}:${part.id}:${pIdx}`;
          const matchedLog = latestLogByPiece.get(logKey);
          const piecePartContext =
            Array.isArray(piece.customWorkflowSteps) && piece.customWorkflowSteps.length > 0
              ? { ...part, customWorkflowSteps: piece.customWorkflowSteps }
              : part;
          const pieceResolved = resolvePieceRoute(effectiveRoute, piecePartContext);
          const pieceInitial =
            getPieceInitialStation(effectiveRoute, piecePartContext) ??
            pieceResolved.route[0] ??
            partInitialStation;
          const curStation = normalizeStationCode(
            String(piece.currentStationCode || part.currentStationCode || pieceInitial),
          );
          const actualPrevStation =
            getPreviousPieceStation(effectiveRoute, piecePartContext, curStation) ?? null;
          const prevStation = actualPrevStation ?? pieceInitial;
          const canReturnToPrevious = Boolean(
            actualPrevStation && actualPrevStation !== curStation,
          );
          const nextStation =
            getNextPieceStation(effectiveRoute, piecePartContext, curStation) ??
            pieceResolved.route.at(-1) ??
            effectiveRoute.at(-1) ??
            curStation;

          activeQcItems.push({
            handoverLogId: matchedLog?.id ?? `${order.id}__${part.id}__${pIdx}`,
            orderId: order.id,
            orderCode: order.code,
            projectTitle: order.projectTitle,
            customerName: order.customerName,
            customRoute: effectiveRoute,
            pieceRoute: pieceResolved.route,
            partId: part.id,
            partName: part.partName,
            partBarcode: part.barcode,
            pieceBarcode:
              piece.pieceBarcode ||
              (part.quantity > 1 ? `${part.barcode}-${pIdx}` : part.barcode),
            pieceIndex: pIdx,
            lengthMm: part.lengthMm,
            widthMm: part.widthMm,
            thicknessMm: part.thicknessMm,
            materialType: part.materialType,
            currentStationCode: curStation,
            fromStationCode:
              matchedLog?.fromStationCode ||
              piece.reportedFromStation ||
              curStation,
            toStationCode: matchedLog?.toStationCode || curStation,
            previousStationCode: prevStation,
            canReturnToPrevious,
            nextStationCode: nextStation,
            status: pieceStatus,
            disposition:
              pieceDisposition || matchedLog?.disposition || 'REWORK_IN_PROGRESS',
            qcState: isEscalated ? 'ESCALATED_TO_MANAGER' : 'RETURNED_TO_PREVIOUS_STAGE',
            isEscalatedToManager: isEscalated,
            defectReason:
              piece.defectReason || matchedLog?.defectReason || 'OTHER',
            defectNotes:
              piece.defectNotes || matchedLog?.defectNotes || null,
            photoUrl: piece.photoUrl || matchedLog?.photoUrl || null,
            operatorName:
              piece.reportedBy || matchedLog?.operatorName || 'هویت ثبت‌نشده',
            createdAt:
              matchedLog?.createdAt?.toISOString?.() ||
              piece.updatedAt ||
              new Date().toISOString(),
          });
        }
      }
    }

    // Sort: manager escalations first, then newest
    activeQcItems.sort((a, b) => {
      if (a.isEscalatedToManager !== b.isEscalatedToManager) {
        return a.isEscalatedToManager ? -1 : 1;
      }
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });

    const escalatedQcCount = activeQcItems.filter(
      (i) => i.qcState === 'ESCALATED_TO_MANAGER',
    ).length;
    const returnedToPrevQcCount = activeQcItems.filter(
      (i) => i.qcState === 'RETURNED_TO_PREVIOUS_STAGE',
    ).length;

    return {
      summary: {
        escalatedQcCount,
        returnedToPrevQcCount,
        scrapRemakeOrderedCount,
        totalActiveQcCount: activeQcItems.length,
        pendingLeavesCount: pendingLeaves.length,
        pendingAdvancesCount: pendingAdvances.length,
        awaitingPayoutAdvancesCount: pendingAdvances.filter((a: any) => a.status === 'APPROVED').length,
        totalActionableCount:
          activeQcItems.length + pendingLeaves.length + pendingAdvances.length,
      },
      capabilities: {
        canViewHr,
        canApproveHr,
        canPayTreasury,
        hrAccessDenied: !canReadLeaves && !canReadAdvances,
      },
      qcItems: activeQcItems,
      recentQcHistory: recentDefectLogs.slice(0, 25).map((l) => ({
        id: l.id,
        orderId: l.productionOrderId,
        orderCode: l.productionOrder?.code || '',
        projectTitle: l.productionOrder?.projectTitle || null,
        customerName: l.productionOrder?.customerName || null,
        partId: l.partId,
        partName: l.part?.partName || 'قطعه سفارش',
        pieceIndex: l.pieceIndex || 1,
        fromStationCode: l.fromStationCode,
        toStationCode: l.toStationCode,
        status: l.status,
        disposition: l.disposition,
        defectReason: l.defectReason,
        defectNotes: l.defectNotes,
        photoUrl: l.photoUrl,
        operatorName: l.operatorName,
        createdAt: l.createdAt,
      })),
      pendingLeaves,
      pendingAdvances,
    };
  }

  async resolveControlCenterQc(
    logIdOrComposite: string,
    dto: {
      decision: 'RETURN_TO_PREVIOUS' | 'APPROVE_TO_NEXT' | 'SCRAP_REMAKE';
      targetStationCode?: string;
      managerNotes?: string;
    },
    managerUser?: {
      userId?: string;
      id?: string;
      username?: string;
      fullName?: string;
      role: string;
    },
  ) {
    const defaultPipeline = [
      'SAW',
      'VENEER_PRESS',
      'EDGE',
      'CNC',
      'SANDING',
      'GLUE',
      'VACUUM',
      'TRIM',
      'PAINT',
      'GLASS',
      'ASSM',
      'QC_PACK',
    ];

    let orderId = '';
    let partId = '';
    let pieceIndex = 1;
    let existingPhotoUrl: string | null = null;
    let existingReason: string | null = null;

    if (logIdOrComposite.includes('__')) {
      const [oId, pId, pIdx] = logIdOrComposite.split('__');
      orderId = oId;
      partId = pId;
      pieceIndex = Number(pIdx) || 1;
    } else {
      const log = await this.prisma.stationHandoverLog.findUnique({
        where: { id: logIdOrComposite },
      });
      if (!log || !log.partId) {
        throw new NotFoundException('رکورد ارجاع کنترل کیفی یافت نشد.');
      }
      orderId = log.productionOrderId;
      partId = log.partId;
      pieceIndex = log.pieceIndex || 1;
      existingPhotoUrl = log.photoUrl;
      existingReason = log.defectReason;
    }

    const [order, part] = await Promise.all([
      this.prisma.productionOrder.findUnique({ where: { id: orderId } }),
      this.prisma.cuttingListItem.findUnique({ where: { id: partId } }),
    ]);
    if (!order || !part) {
      throw new NotFoundException('سفارش یا قطعه مرتبط با ارجاع کیفی یافت نشد.');
    }

    const route = (order.customRoute || []).map(normalizeStationCode);
    const effectiveRoute = route.length > 0 ? route : defaultPipeline;
    const pieces = Array.isArray(part.pieceStatuses)
      ? (part.pieceStatuses as any[])
      : [];
    const targetPiece = pieces.find((p) => Number(p.index) === pieceIndex);
    const piecePartContext =
      Array.isArray(targetPiece?.customWorkflowSteps) && targetPiece.customWorkflowSteps.length > 0
        ? { ...part, customWorkflowSteps: targetPiece.customWorkflowSteps }
        : part;
    const pieceResolved = resolvePieceRoute(effectiveRoute, piecePartContext);
    const pieceInitialStation =
      getPieceInitialStation(effectiveRoute, piecePartContext) ??
      pieceResolved.route[0] ??
      effectiveRoute[0] ??
      'SAW';
    const currentStation = normalizeStationCode(
      String(
        targetPiece?.currentStationCode || part.currentStationCode || pieceInitialStation,
      ),
    );
    const actualPrevStation =
      getPreviousPieceStation(effectiveRoute, piecePartContext, currentStation) ?? null;
    const nextStation =
      getNextPieceStation(effectiveRoute, piecePartContext, currentStation) ??
      pieceResolved.route.at(-1) ??
      effectiveRoute.at(-1) ??
      currentStation;

    if (dto.decision === 'APPROVE_TO_NEXT') {
      const dest = dto.targetStationCode
        ? normalizeStationCode(dto.targetStationCode)
        : nextStation;
      return this.processStationHandover(
        {
          productionOrderId: orderId,
          partId,
          pieceIndex,
          fromStationCode: currentStation,
          toStationCode: dest,
          status: 'ACCEPTED',
          disposition: 'REWORK_ACCEPTED',
          defectNotes:
            dto.managerNotes || 'تایید و آزادسازی در مرکز کنترل مدیریت',
        },
        managerUser,
        { controlCenterDecision: 'APPROVE_TO_NEXT' },
      );
    }

    if (dto.decision === 'SCRAP_REMAKE') {
      return this.processStationHandover(
        {
          productionOrderId: orderId,
          partId,
          pieceIndex,
          fromStationCode: currentStation,
          toStationCode: pieceInitialStation,
          status: 'REWORK',
          disposition: 'SCRAP_REMAKE_ORDERED',
          defectReason: existingReason || targetPiece?.defectReason || 'OTHER',
          defectNotes:
            dto.managerNotes || 'دستور برش و ساخت مجدد توسط مدیر در مرکز کنترل',
          photoUrl: existingPhotoUrl || targetPiece?.photoUrl || undefined,
        },
        managerUser,
        { controlCenterDecision: 'SCRAP_REMAKE' },
      );
    }

    // RETURN_TO_PREVIOUS
    const dest = dto.targetStationCode
      ? normalizeStationCode(dto.targetStationCode)
      : actualPrevStation;
    if (!dest || dest === currentStation) {
      throw new BadRequestException({
        error: 'NO_PREVIOUS_STATION_AVAILABLE',
        message:
          'این قطعه هم‌اکنون در اولین ایستگاه مسیر تولید قرار دارد و مرحلهٔ قبلی برای برگشت وجود ندارد. در صورت نیاز از «برش و ساخت مجدد» یا «تایید و عبور» استفاده کنید.',
      });
    }
    return this.processStationHandover(
      {
        productionOrderId: orderId,
        partId,
        pieceIndex,
        fromStationCode: currentStation,
        toStationCode: dest,
        status: 'REWORK',
        disposition: 'RETURNED_TO_PREVIOUS_STAGE',
        defectReason: existingReason || targetPiece?.defectReason || 'OTHER',
        defectNotes:
          dto.managerNotes || `برگشت به مرحله ${dest} با دستور مدیر`,
        photoUrl: existingPhotoUrl || targetPiece?.photoUrl || undefined,
      },
      managerUser,
      { controlCenterDecision: 'RETURN_TO_PREVIOUS' },
    );
  }

  // ───────────────────────── پیش‌نویس‌های ویزارد ثبت سفارش ─────────────────────────
  private static readonly DRAFT_EDIT_LOCK_TTL_MS = 2 * 60 * 1000;

  private static readonly DRAFT_AUTHOR_SELECT = {
    id: true,
    username: true,
    fullName: true,
    role: true,
  } as const;

  private static readonly DRAFT_SUMMARY_SELECT = {
    id: true,
    title: true,
    currentStep: true,
    customerId: true,
    customerName: true,
    customerPhone: true,
    projectTitle: true,
    productType: true,
    partsCount: true,
    handoverNote: true,
    estimatedTotal: true,
    hasCustomerInfo: true,
    hasSpecsInfo: true,
    hasPricingInfo: true,
    isAutoSave: true,
    isFreeEntry: true,
    scopeKey: true,
    revision: true,
    convertedOrderId: true,
    convertedAt: true,
    approvalStatus: true,
    createdByAgent: true,
    clientApprovedName: true,
    clientApprovedAt: true,
    clientNote: true,
    managerApprovedAt: true,
    managerNote: true,
    createdById: true,
    updatedById: true,
    editingById: true,
    editingAt: true,
    createdAt: true,
    updatedAt: true,
    createdBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
    updatedBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
    editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
  } as const;

  private assertDraftAccess(
    draft: { createdById: string; isFreeEntry?: boolean; payload?: unknown },
    userId: string,
    currentUser?: any,
  ): void {
    const cleanUserId = String(userId ?? '').trim();
    if (!cleanUserId) {
      throw new ForbiddenException('شما مجاز به دسترسی یا ویرایش این پیش‌نویس نیستید.');
    }
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    if (role === Role.ADMIN || role === Role.MANAGER) return;
    if (draft.createdById && draft.createdById === cleanUserId) return;
    const sharedUserIds =
      draft.payload &&
      typeof draft.payload === 'object' &&
      !Array.isArray(draft.payload) &&
      Array.isArray((draft.payload as Record<string, unknown>).sharedWithUserIds)
        ? ((draft.payload as Record<string, unknown>).sharedWithUserIds as unknown[]).map((v) => String(v))
        : [];
    if (sharedUserIds.includes(cleanUserId)) return;
    throw new ForbiddenException('شما مجاز به دسترسی یا ویرایش این پیش‌نویس نیستید.');
  }

  private requireExpectedDraftRevision(expectedRevision: number | undefined | null): number {
    if (
      expectedRevision === undefined ||
      expectedRevision === null ||
      typeof expectedRevision !== 'number' ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 1
    ) {
      throw new BadRequestException({
        code: 'EXPECTED_REVISION_REQUIRED',
        error: 'EXPECTED_REVISION_REQUIRED',
        message: 'ارسال شماره نسخه پیش‌نویس (expectedRevision) الزامی است.',
      });
    }
    return expectedRevision;
  }

  private buildDraftRevisionConflictException(existing: { revision?: number | null; updatedAt?: Date | string | null }) {
    return new ConflictException({
      code: 'DRAFT_REVISION_CONFLICT',
      error: 'DRAFT_REVISION_CONFLICT',
      message: 'این پیش‌نویس در نشست دیگری تغییر کرده است. لطفاً پیش‌نویس را بازخوانی کنید.',
      serverRevision: existing.revision ?? 1,
      serverUpdatedAt: existing.updatedAt ?? null,
    });
  }

  private buildDraftLockedConflictException(
    conflictEditor: { id: string; username?: string; fullName?: string; role?: string },
    editingSince?: Date | string | null,
  ) {
    const editorName = conflictEditor.fullName || conflictEditor.username || conflictEditor.id;
    return new ConflictException({
      code: 'DRAFT_LOCKED',
      error: 'DRAFT_LOCKED',
      message: `این پیش‌نویس هم‌اکنون در قفل ویرایش «${editorName}» است.`,
      conflictEditor,
      editingSince: editingSince ?? null,
    });
  }

  private resolveLiveConflictingEditor(
    draft: {
      isAutoSave?: boolean | null;
      editingById?: string | null;
      editingAt?: Date | string | null;
      editingBy?: { id: string; username: string; fullName: string; role: string } | null;
    },
    userId: string,
  ): { id: string; username?: string; fullName?: string; role?: string } | null {
    if (draft.isAutoSave) return null;
    const holderId = draft.editingBy?.id ?? draft.editingById ?? null;
    if (!holderId || holderId === userId) return null;
    const editingTime = draft.editingAt ? new Date(draft.editingAt).getTime() : 0;
    const isFresh =
      Number.isFinite(editingTime) &&
      editingTime > 0 &&
      Date.now() - editingTime < WoodIndustryService.DRAFT_EDIT_LOCK_TTL_MS;
    if (!isFresh) return null;
    return draft.editingBy ?? { id: holderId };
  }

  private assertDraftNotLockedByOther(
    draft: {
      isAutoSave?: boolean | null;
      editingById?: string | null;
      editingAt?: Date | string | null;
      editingBy?: { id: string; username: string; fullName: string; role: string } | null;
    },
    userId: string,
  ): void {
    const conflictEditor = this.resolveLiveConflictingEditor(draft, userId);
    if (conflictEditor) {
      throw this.buildDraftLockedConflictException(conflictEditor, draft.editingAt);
    }
  }

  private buildDraftUnlockedOrMineWhere(userId: string) {
    const cutoff = new Date(Date.now() - WoodIndustryService.DRAFT_EDIT_LOCK_TTL_MS);
    return {
      OR: [
        { editingById: null },
        { editingById: userId },
        { editingAt: null },
        { editingAt: { lte: cutoff } },
      ],
    };
  }

  private serializeDraftSummary<
    T extends {
      editingBy?: { id: string; username: string; fullName: string; role: string } | null;
      editingAt?: Date | string | null;
    },
  >(row: T) {
    const editingTime = row.editingAt ? new Date(row.editingAt).getTime() : 0;
    const isFreshLock =
      Boolean(row.editingBy) &&
      Number.isFinite(editingTime) &&
      editingTime > 0 &&
      Date.now() - editingTime < WoodIndustryService.DRAFT_EDIT_LOCK_TTL_MS;
    return {
      ...row,
      activeEditor: isFreshLock ? row.editingBy ?? null : null,
      editingSince: isFreshLock ? row.editingAt ?? null : null,
    };
  }

  private resolveDraftTitle(dto: SaveWoodOrderDraftDto): string {
    const explicit = dto.title?.trim();
    if (explicit) return explicit;
    const autoTitle = [dto.projectTitle?.trim(), dto.customerName?.trim()]
      .filter(Boolean)
      .join(' — ');
    if (autoTitle) return autoTitle;
    const step = Math.min(5, Math.max(1, Number(dto.currentStep) || 1));
    return `پیش‌نویس سفارش (مرحله ${step})`;
  }

  private normalizeDraftMetadata(dto: SaveWoodOrderDraftDto) {
    const currentStep = Math.min(5, Math.max(1, Number(dto.currentStep) || 1));
    const partsCount = Math.max(0, Math.trunc(Number(dto.partsCount) || 0));
    const scopeKey = dto.scopeKey?.trim() || 'new';
    const estimatedTotal =
      dto.estimatedTotal !== undefined &&
      dto.estimatedTotal !== null &&
      Number.isFinite(Number(dto.estimatedTotal)) &&
      Number(dto.estimatedTotal) >= 0
        ? Number(dto.estimatedTotal)
        : null;
    return {
      currentStep,
      customerName: dto.customerName?.trim() || null,
      customerPhone: dto.customerPhone?.trim() || null,
      projectTitle: dto.projectTitle?.trim() || null,
      productType: dto.productType?.trim() || null,
      partsCount,
      handoverNote:
        dto.handoverNote !== undefined ? dto.handoverNote.trim() || null : undefined,
      estimatedTotal,
      hasCustomerInfo: Boolean(dto.hasCustomerInfo),
      hasSpecsInfo: Boolean(dto.hasSpecsInfo),
      hasPricingInfo: Boolean(dto.hasPricingInfo),
      scopeKey,
      ...(dto.isFreeEntry !== undefined ? { isFreeEntry: Boolean(dto.isFreeEntry) } : {}),
      ...(dto.customerId !== undefined
        ? { customerId: dto.customerId ? dto.customerId.trim() : null }
        : {}),
      payload: (dto.payload ?? {}) as Prisma.InputJsonValue,
      ...(dto.engineSnapshot !== undefined
        ? {
            engineSnapshot: dto.engineSnapshot as Prisma.InputJsonValue,
            engineSchemaVersion: dto.engineSchemaVersion ?? ENGINE_SCHEMA_VERSION,
          }
        : {}),
    };
  }

  async listOrderDrafts(
    userId: string,
    opts?: { mineOnly?: boolean; scopeKey?: string; isFreeEntry?: boolean },
    currentUser?: any,
  ) {
    const scopeFilter = opts?.scopeKey?.trim()
      ? { scopeKey: opts.scopeKey.trim() }
      : {};
    const freeEntryFilter =
      opts?.isFreeEntry !== undefined ? { isFreeEntry: opts.isFreeEntry } : {};
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    const isManagerOrAdmin = role === Role.ADMIN || role === Role.MANAGER;
    const ownerFilter =
      opts?.mineOnly || !isManagerOrAdmin
        ? { createdById: userId }
        : {};

    const [autoSaves, manualDrafts] = await Promise.all([
      this.prisma.woodOrderDraft.findMany({
        where: {
          isAutoSave: true,
          deletedAt: null,
          createdById: userId,
          ...scopeFilter,
          ...freeEntryFilter,
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'desc' },
      }),
      this.prisma.woodOrderDraft.findMany({
        where: {
          isAutoSave: false,
          deletedAt: null,
          ...ownerFilter,
          ...freeEntryFilter,
        },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return [...autoSaves, ...manualDrafts].map((row) =>
      this.serializeDraftSummary(row),
    );
  }

  async getOrderDraftById(id: string, userId: string, currentUser?: any) {
    const draft = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        ...WoodIndustryService.DRAFT_SUMMARY_SELECT,
        deletedAt: true,
        payload: true,
        engineSnapshot: true,
        engineSchemaVersion: true,
      },
    });
    if (
      !draft ||
      draft.deletedAt ||
      (draft.isAutoSave && draft.createdById !== userId)
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(draft, userId, currentUser);
    return this.serializeDraftSummary(draft);
  }

  private static readonly RESET_DRAFT_APPROVAL = {
    approvalStatus: 'DRAFT',
    approvalTokenHash: null,
    approvalTokenExpiresAt: null,
    clientApprovedAt: null,
    clientApprovedName: null,
    clientSignature: null,
    clientNote: null,
    managerApprovedPlanHash: null,
    managerApprovedAt: null,
    managerApprovedById: null,
    managerNote: null,
  } as const;

  async createOrderDraft(userId: string, dto: SaveWoodOrderDraftDto, createdByAgent = false) {
    const meta = this.normalizeDraftMetadata(dto);
    const title = this.resolveDraftTitle(dto);
    const created = await this.prisma.woodOrderDraft.create({
      data: {
        title,
        isAutoSave: false,
        ...meta,
        createdByAgent,
        handoverNote: meta.handoverNote ?? null,
        createdById: userId,
        updatedById: userId,
        editingById: userId,
        editingAt: new Date(),
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(created);
  }

  async updateOrderDraft(
    id: string,
    userId: string,
    dto: SaveWoodOrderDraftDto,
    currentUser?: any,
  ) {
    const expectedRevision = this.requireExpectedDraftRevision(dto.expectedRevision);

    return this.runInTx(async (tx) => {
      const existing = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: {
          id: true,
          isAutoSave: true,
          isFreeEntry: true,
          createdById: true,
          title: true,
          deletedAt: true,
          revision: true,
          approvalStatus: true,
          updatedAt: true,
          payload: true,
          editingById: true,
          editingAt: true,
          editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
        },
      });
      if (
        !existing ||
        existing.deletedAt ||
        (existing.isAutoSave && existing.createdById !== userId)
      ) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(existing, userId, currentUser);
      this.assertDraftNotLockedByOther(existing, userId);
      if (
        existing.approvalStatus === 'CLIENT_APPROVED' ||
        existing.approvalStatus === 'MANAGER_APPROVED'
      ) {
        throw new ConflictException({
          code: 'DRAFT_LOCKED',
          message:
            'این پیش‌نویس تأیید و قفل شده است. برای ویرایش ابتدا باید توسط مدیر بازگشایی شود.',
        });
      }

      const currentRev = existing.revision ?? 1;
      if (expectedRevision !== currentRev) {
        throw this.buildDraftRevisionConflictException(existing);
      }

      const meta = this.normalizeDraftMetadata(dto);
      const nextTitle = dto.title?.trim() || existing.title;
      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id,
          deletedAt: null,
          revision: expectedRevision,
          approvalStatus: existing.approvalStatus,
          convertedOrderId: null,
          ...(!existing.isAutoSave ? this.buildDraftUnlockedOrMineWhere(userId) : {}),
        },
        data: {
          title: nextTitle,
          ...meta,
          ...WoodIndustryService.RESET_DRAFT_APPROVAL,
          revision: { increment: 1 },
          updatedById: userId,
          ...(!existing.isAutoSave
            ? { editingById: userId, editingAt: new Date() }
            : {}),
        },
      });

      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findUnique({
          where: { id },
          select: {
            id: true,
            isAutoSave: true,
            deletedAt: true,
            revision: true,
            updatedAt: true,
            editingById: true,
            editingAt: true,
            editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
          },
        });
        if (!latest || latest.deletedAt) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        this.assertDraftNotLockedByOther(latest, userId);
        throw this.buildDraftRevisionConflictException(latest);
      }

      const updated = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updated) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      return this.serializeDraftSummary(updated);
    });
  }

  async updateOrderDraftMeta(
    id: string,
    userId: string,
    dto: UpdateWoodOrderDraftMetaDto,
    currentUser?: any,
  ) {
    const expectedRevision = this.requireExpectedDraftRevision(dto.expectedRevision);

    const data: Record<string, unknown> = {
      updatedById: userId,
      revision: { increment: 1 },
    };
    if (dto.title !== undefined) {
      const trimmedTitle = dto.title.trim();
      if (!trimmedTitle) {
        throw new BadRequestException({
          error: 'INVALID_DRAFT_TITLE',
          message: 'عنوان پروژه نمی‌تواند خالی باشد.',
        });
      }
      data.title = trimmedTitle;
      data.projectTitle = trimmedTitle;
    }
    if (dto.handoverNote !== undefined) {
      data.handoverNote = dto.handoverNote.trim() || null;
    }

    return this.runInTx(async (tx) => {
      const existing = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: {
          id: true,
          isAutoSave: true,
          isFreeEntry: true,
          createdById: true,
          title: true,
          deletedAt: true,
          revision: true,
          approvalStatus: true,
          updatedAt: true,
          payload: true,
          editingById: true,
          editingAt: true,
          editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
        },
      });
      if (!existing || existing.deletedAt || existing.isAutoSave) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(existing, userId, currentUser);
      this.assertDraftNotLockedByOther(existing, userId);
      if (
        existing.approvalStatus === 'CLIENT_APPROVED' ||
        existing.approvalStatus === 'MANAGER_APPROVED'
      ) {
        throw new ConflictException({
          code: 'DRAFT_LOCKED',
          message:
            'این پیش‌نویس تأیید و قفل شده است. برای ویرایش ابتدا باید توسط مدیر بازگشایی شود.',
        });
      }

      const currentRev = existing.revision ?? 1;
      if (expectedRevision !== currentRev) {
        throw this.buildDraftRevisionConflictException(existing);
      }

      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id,
          deletedAt: null,
          isAutoSave: false,
          revision: expectedRevision,
          approvalStatus: existing.approvalStatus,
          convertedOrderId: null,
          ...this.buildDraftUnlockedOrMineWhere(userId),
        },
        data: { ...data, ...WoodIndustryService.RESET_DRAFT_APPROVAL },
      });

      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findUnique({
          where: { id },
          select: {
            id: true,
            isAutoSave: true,
            deletedAt: true,
            revision: true,
            updatedAt: true,
            editingById: true,
            editingAt: true,
            editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
          },
        });
        if (!latest || latest.deletedAt || latest.isAutoSave) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        this.assertDraftNotLockedByOther(latest, userId);
        throw this.buildDraftRevisionConflictException(latest);
      }

      const updated = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updated) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      return this.serializeDraftSummary(updated);
    });
  }

  async duplicateOrderDraft(
    id: string,
    userId: string,
    dto?: DuplicateWoodOrderDraftDto,
    currentUser?: any,
  ) {
    const source = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        currentStep: true,
        customerId: true,
        customerName: true,
        customerPhone: true,
        projectTitle: true,
        productType: true,
        partsCount: true,
        handoverNote: true,
        estimatedTotal: true,
        hasCustomerInfo: true,
        hasSpecsInfo: true,
        hasPricingInfo: true,
        isAutoSave: true,
        isFreeEntry: true,
        scopeKey: true,
        deletedAt: true,
        createdById: true,
        payload: true,
      },
    });
    if (!source || source.deletedAt || source.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر برای کپی یافت نشد.');
    }
    this.assertDraftAccess(source, userId, currentUser);

    const nextTitle = (
      dto?.title?.trim() || `کپی از ${source.title}`
    ).slice(0, 200);

    const created = await this.prisma.woodOrderDraft.create({
      data: {
        title: nextTitle,
        currentStep: source.currentStep,
        ...(source.customerId !== undefined ? { customerId: source.customerId } : {}),
        customerName: source.customerName,
        customerPhone: source.customerPhone,
        projectTitle: source.projectTitle,
        productType: source.productType,
        partsCount: source.partsCount,
        handoverNote: source.handoverNote,
        estimatedTotal: source.estimatedTotal,
        hasCustomerInfo: source.hasCustomerInfo,
        hasSpecsInfo: source.hasSpecsInfo,
        hasPricingInfo: source.hasPricingInfo,
        isAutoSave: false,
        ...(source.isFreeEntry !== undefined ? { isFreeEntry: source.isFreeEntry } : {}),
        scopeKey: source.isFreeEntry ? `free:${randomUUID()}` : source.scopeKey,
        payload: (source.payload ?? {}) as Prisma.InputJsonValue,
        createdById: userId,
        updatedById: userId,
      },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(created);
  }

  async upsertOrderAutoSaveDraft(userId: string, dto: SaveWoodOrderDraftDto) {
    const meta = this.normalizeDraftMetadata(dto);
    const title = dto.title?.trim() || 'ذخیره خودکار اضطراری';

    const updateExistingSlot = async (
      tx: Prisma.TransactionClient,
      existing: { id: string; revision?: number | null; updatedAt?: Date | string | null },
    ) => {
      if (
        dto.expectedRevision !== undefined &&
        existing.revision !== undefined &&
        existing.revision !== null &&
        dto.expectedRevision !== existing.revision
      ) {
        throw this.buildDraftRevisionConflictException(existing);
      }

      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id: existing.id,
          createdById: userId,
          isAutoSave: true,
          deletedAt: null,
          ...(dto.expectedRevision !== undefined ? { revision: dto.expectedRevision } : {}),
        },
        data: {
          title,
          ...meta,
          revision: { increment: 1 },
          updatedById: userId,
        },
      });

      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findFirst({
          where: {
            createdById: userId,
            isAutoSave: true,
            scopeKey: meta.scopeKey,
            deletedAt: null,
          },
          select: { id: true, revision: true, updatedAt: true },
        });
        if (latest) {
          throw this.buildDraftRevisionConflictException(latest);
        }
        throw new NotFoundException('پیش‌نویس ذخیره خودکار یافت نشد.');
      }

      const updated = await tx.woodOrderDraft.findUnique({
        where: { id: existing.id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updated) {
        throw new NotFoundException('پیش‌نویس ذخیره خودکار یافت نشد.');
      }
      return this.serializeDraftSummary(updated);
    };

    return this.runInTx(async (tx) => {
      const existing = await tx.woodOrderDraft.findFirst({
        where: {
          createdById: userId,
          isAutoSave: true,
          scopeKey: meta.scopeKey,
          deletedAt: null,
        },
        select: { id: true, revision: true, updatedAt: true },
      });

      if (existing) {
        return updateExistingSlot(tx, existing);
      }

      try {
        const created = await tx.woodOrderDraft.create({
          data: {
            title,
            isAutoSave: true,
            ...meta,
            handoverNote: meta.handoverNote ?? null,
            createdById: userId,
            updatedById: userId,
          },
          select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        });
        return this.serializeDraftSummary(created);
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const raced = await tx.woodOrderDraft.findFirst({
            where: {
              createdById: userId,
              isAutoSave: true,
              scopeKey: meta.scopeKey,
              deletedAt: null,
            },
            select: { id: true, revision: true, updatedAt: true },
          });
          if (raced) {
            return updateExistingSlot(tx, raced);
          }
        }
        throw err;
      }
    });
  }

  async deleteOrderDraft(id: string, userId: string, currentUser?: any) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: { id: true, isAutoSave: true, isFreeEntry: true, createdById: true, deletedAt: true, payload: true },
    });
    if (
      !existing ||
      existing.deletedAt ||
      (existing.isAutoSave && existing.createdById !== userId)
    ) {
      throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);

    if (existing.isAutoSave) {
      await this.prisma.woodOrderDraft.delete({ where: { id } });
      return { deleted: true, id };
    }

    await this.prisma.woodOrderDraft.update({
      where: { id },
      data: { deletedAt: new Date(), editingById: null, editingAt: null },
    });
    // پاکسازی خودکار پیش‌نویس‌های حذف‌شده قدیمی‌تر از ۲۴ ساعت
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    void this.prisma.woodOrderDraft
      .deleteMany({ where: { deletedAt: { lt: cutoff } } })
      .catch(() => {});

    return { deleted: true, id };
  }

  async assignCustomerToOrderDraft(
    id: string,
    userId: string,
    dto: AssignCustomerToDraftDto,
    currentUser?: any,
  ) {
    const expectedRevision = this.requireExpectedDraftRevision(dto.expectedRevision);

    return this.runInTx(async (tx) => {
      const existing = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: {
          id: true,
          isAutoSave: true,
          isFreeEntry: true,
          createdById: true,
          deletedAt: true,
          revision: true,
          approvalStatus: true,
          updatedAt: true,
          payload: true,
          editingById: true,
          editingAt: true,
          editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
        },
      });
      if (!existing || existing.deletedAt || existing.isAutoSave) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(existing, userId, currentUser);
      this.assertDraftNotLockedByOther(existing, userId);
      if (
        existing.approvalStatus === 'CLIENT_APPROVED' ||
        existing.approvalStatus === 'MANAGER_APPROVED'
      ) {
        throw new ConflictException({
          code: 'DRAFT_LOCKED',
          message:
            'این پیش‌نویس تأیید و قفل شده است. برای ویرایش ابتدا باید توسط مدیر بازگشایی شود.',
        });
      }

      const currentRev = existing.revision ?? 1;
      if (expectedRevision !== currentRev) {
        throw this.buildDraftRevisionConflictException(existing);
      }

      const targetCustomerId = dto.customerId?.trim();
      let customer: any;
      if (targetCustomerId) {
        customer = await tx.customer.findUnique({
          where: { id: targetCustomerId },
          include: { phones: true },
        });
        if (!customer || (customer as any).isActive === false) {
          throw new NotFoundException({
            error: 'CUSTOMER_NOT_FOUND',
            message: 'مشتری انتخاب‌شده در سامانه یافت نشد.',
          });
        }
      } else if (dto.newCustomer) {
        customer = await this.resolveOrCreatePersonInTx(tx, {
          name: dto.newCustomer.fullName,
          phone: dto.newCustomer.phone,
          role: 'CUSTOMER',
        });
      } else {
        throw new BadRequestException({
          error: 'CUSTOMER_REQUIRED',
          message: 'انتخاب مشتری یا ثبت مشخصات مشتری جدید الزامی است.',
        });
      }

      const customerName =
        [customer.firstName, customer.lastName].filter(Boolean).join(' ').trim() ||
        'مشتری';
      const customerPhone =
        customer.phones?.[0]?.phone ?? dto.newCustomer?.phone?.trim() ?? null;

      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id,
          deletedAt: null,
          isAutoSave: false,
          revision: expectedRevision,
          approvalStatus: existing.approvalStatus,
          convertedOrderId: null,
          ...this.buildDraftUnlockedOrMineWhere(userId),
        },
        data: {
          ...WoodIndustryService.RESET_DRAFT_APPROVAL,
          customerId: customer.id,
          customerName,
          customerPhone,
          hasCustomerInfo: true,
          updatedById: userId,
          revision: { increment: 1 },
        },
      });

      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findUnique({
          where: { id },
          select: {
            id: true,
            isAutoSave: true,
            deletedAt: true,
            revision: true,
            updatedAt: true,
            editingById: true,
            editingAt: true,
            editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
          },
        });
        if (!latest || latest.deletedAt || latest.isAutoSave) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        this.assertDraftNotLockedByOther(latest, userId);
        throw this.buildDraftRevisionConflictException(latest);
      }

      const updated = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updated) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      return this.serializeDraftSummary(updated);
    });
  }

  private extractStudioDraftFromDraftPayload(
    draftPayload: unknown,
  ): Record<string, unknown> | null {
    if (!draftPayload || typeof draftPayload !== 'object' || Array.isArray(draftPayload)) {
      return null;
    }
    const p = draftPayload as Record<string, unknown>;
    if (p.studioDraft && typeof p.studioDraft === 'object' && !Array.isArray(p.studioDraft)) {
      return p.studioDraft as Record<string, unknown>;
    }
    if (
      p.doorFacadeStudioDraft &&
      typeof p.doorFacadeStudioDraft === 'object' &&
      !Array.isArray(p.doorFacadeStudioDraft)
    ) {
      return p.doorFacadeStudioDraft as Record<string, unknown>;
    }
    if (p.draft && typeof p.draft === 'object' && !Array.isArray(p.draft)) {
      return p.draft as Record<string, unknown>;
    }
    if (p.draftVersion === 2 && Array.isArray(p.rows)) {
      return p;
    }
    return null;
  }

  private collectReferencedMaterialRefs(studioDraft: StudioDraft): Array<{
    partId?: string;
    materialId: string;
    thicknessMm?: number;
  }> {
    const refs: Array<{ partId?: string; materialId: string; thicknessMm?: number }> = [];
    if (studioDraft.projectDefaults?.materialId) {
      refs.push({
        materialId: studioDraft.projectDefaults.materialId,
        thicknessMm: studioDraft.projectDefaults.thicknessMm,
      });
    }
    if (studioDraft.projectDefaults?.substructureMaterialId) {
      refs.push({ materialId: studioDraft.projectDefaults.substructureMaterialId });
    }
    if (studioDraft.projectSettings?.concealedParts?.materialId) {
      refs.push({
        materialId: studioDraft.projectSettings.concealedParts.materialId,
        thicknessMm: studioDraft.projectSettings.concealedParts.thicknessMm,
      });
    }
    for (const row of studioDraft.rows) {
      const sp = (row.spec ?? {}) as Record<string, unknown>;
      if (typeof sp.materialId === 'string' && sp.materialId.trim()) {
        refs.push({
          partId: row.studioRowId,
          materialId: sp.materialId.trim(),
          thicknessMm: typeof sp.thicknessMm === 'number' ? sp.thicknessMm : undefined,
        });
      }
      if (typeof sp.substructureMaterialId === 'string' && sp.substructureMaterialId.trim()) {
        refs.push({
          partId: row.studioRowId,
          materialId: sp.substructureMaterialId.trim(),
        });
      }
      if (row.kind === 'PARAMETRIC_ASSEMBLY' && Array.isArray(sp.parts)) {
        for (const p of sp.parts as Array<Record<string, unknown>>) {
          if (typeof p?.materialId === 'string' && p.materialId.trim()) {
            const dims = p.dimsMm as Record<string, unknown> | undefined;
            refs.push({
              partId: typeof p.partId === 'string' ? p.partId : row.studioRowId,
              materialId: p.materialId.trim(),
              thicknessMm: typeof dims?.thicknessMm === 'number' ? dims.thicknessMm : undefined,
            });
          }
        }
      }
      if (row.kind === 'COMPOSITE_PROJECT' && Array.isArray(sp.subItems)) {
        for (const sub of sp.subItems as Array<Record<string, unknown>>) {
          const subSp = (sub?.spec ?? {}) as Record<string, unknown>;
          if (typeof subSp.materialId === 'string' && subSp.materialId.trim()) {
            refs.push({
              partId: typeof sub.subItemId === 'string' ? sub.subItemId : row.studioRowId,
              materialId: subSp.materialId.trim(),
              thicknessMm: typeof subSp.thicknessMm === 'number' ? subSp.thicknessMm : undefined,
            });
          }
        }
      }
    }
    return refs;
  }

  private approvalDigest(plan: CanonicalOrderPlan, revision: number) {
    // Exclude timestamps and presentation state. Only the server computes this baseline.
    return canonicalPayloadHash({
      revision, draftId: plan.orderId, engine: plan.engineVersion,
      standards: plan.workshopStandards, parts: plan.approvedPartsSnapshot,
      bom: plan.bomItems, nesting: plan.nestingParts, route: plan.orderRoute,
      bindings: plan.assemblyBindings, placements: plan.placements3D, cutlist: plan.cutlist,
    });
  }

  async computeDraftApprovalDigest(id: string, revision: number, payload: unknown) {
    const raw = this.extractStudioDraftFromDraftPayload(payload);
    if (!raw) throw new BadRequestException('طرح مهندسی موجود نیست.');
    const draft = await this.validateAndPrepareStudioDraftForOrderInTx(
      this.prisma, raw, { allowExperimentalMaterials: true },
    );
    const plan = compileStudioDraftToOrderPlan(draft, { orderId: id });
    if (plan.dfm.status === 'BLOCKED') {
      throw new BadRequestException({ error: 'DFM_BLOCKED', issues: plan.dfm.issues });
    }
    return this.approvalDigest(plan, revision);
  }

  async convertOrderDraftToOrder(
    id: string,
    userId: string,
    dto: ConvertDraftToOrderDto = {} as ConvertDraftToOrderDto,
    currentUser?: any,
  ) {
    const expectedRevision = this.requireExpectedDraftRevision(dto.expectedRevision);
    const idempotencyKey = dto.idempotencyKey?.trim() || null;

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      if (typeof anyTx.$queryRaw === 'function') {
        await anyTx.$queryRaw`SELECT id FROM "WoodOrderDraft" WHERE id = ${id} FOR UPDATE`;
      }

      const draft = await tx.woodOrderDraft.findUnique({
        where: { id },
        include: {
          editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
        },
      });
      if (!draft || draft.deletedAt || draft.isAutoSave) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(draft, userId, currentUser);

      // Idempotency check 1: draft already converted -> return exact same ProductionOrder
      if (draft.convertedOrderId) {
        const existingOrder = await tx.productionOrder.findUnique({
          where: { id: draft.convertedOrderId },
          include: this.orderCreateInclude,
        });
        if (existingOrder) {
          return {
            orderId: existingOrder.id,
            orderCode: existingOrder.code,
            order: existingOrder,
            draft: this.serializeDraftSummary(draft as any),
            idempotentReplay: true,
          };
        }
      }

      // Idempotency check 2: clientRequestId on ProductionOrder
      const clientRequestId = idempotencyKey || `draft-convert:${draft.id}`;
      if (anyTx.productionOrder?.findUnique) {
        const existingByReq = await tx.productionOrder.findUnique({
          where: { clientRequestId },
          include: this.orderCreateInclude,
        });
        if (existingByReq) {
          if (existingByReq.sourceDraftId !== draft.id) {
            throw new ConflictException('شناسه درخواست به پیش‌نویس دیگری تعلق دارد.');
          }
          return {
            orderId: existingByReq.id,
            orderCode: existingByReq.code,
            order: existingByReq,
            draft: this.serializeDraftSummary(draft as any),
            idempotentReplay: true,
          };
        }
      }

      this.assertDraftNotLockedByOther(draft, userId);

      const currentRev = draft.revision ?? 1;
      if (expectedRevision !== currentRev) {
        throw this.buildDraftRevisionConflictException(draft);
      }

      const customerId = dto.customerId?.trim() || draft.customerId || undefined;
      const customerName = dto.customerName?.trim() || draft.customerName || undefined;
      const customerPhone = dto.customerPhone?.trim() || draft.customerPhone || undefined;

      if (!customerId && !(customerName && customerPhone)) {
        throw new BadRequestException({
          error: 'CUSTOMER_REQUIRED',
          message: 'برای تبدیل پیش‌نویس به سفارش، نسبت دادن مشتری الزامی است.',
        });
      }

      const rawStudioDraft = this.extractStudioDraftFromDraftPayload(draft.payload);
      if (!rawStudioDraft) {
        throw new BadRequestException({
          code: 'STUDIO_DRAFT_REQUIRED',
          error: 'STUDIO_DRAFT_REQUIRED',
          message:
            'پیش‌نویس فاقد طرح مهندسی استودیو (studioDraft) است و نمی‌تواند بدون کامپایل و کنترل DFM به سفارش تبدیل شود.',
        });
      }

      const studioDraftForCompile = await this.validateAndPrepareStudioDraftForOrderInTx(
        tx,
        rawStudioDraft,
        { allowExperimentalMaterials: dto.allowExperimentalMaterials },
      );

      const compiledPlan = compileStudioDraftToOrderPlan(studioDraftForCompile, {
        orderId: draft.id,
      });

      if (draft.createdByAgent && draft.approvalStatus !== 'MANAGER_APPROVED') {
        throw new ConflictException('تبدیل طرح دستیار به سفارش به تأیید مدیر نیاز دارد.');
      }
      if (draft.approvalStatus === 'MANAGER_APPROVED' &&
          draft.managerApprovedPlanHash !== this.approvalDigest(compiledPlan, currentRev)) {
        throw new ConflictException('نسخه یا خروجی مهندسی با تأیید ثبت‌شده تطابق ندارد. طرح را بازگشایی و دوباره تأیید کنید.');
      }

      if (compiledPlan.dfm.status === 'BLOCKED') {
        const firstBlocked = compiledPlan.dfm.issues.find((i) => i.severity === 'BLOCKED');
        throw new BadRequestException({
          error: 'DFM_BLOCKED',
          message: firstBlocked?.message || 'طرح دارای خطای فنی مسدودکننده است.',
          issues: compiledPlan.dfm.issues,
        });
      }

      const customRoute = compiledPlan.orderRoute;
      const cuttingRows = compiledPlan.bomItems.map((bom) => ({
        partName: bom.partName,
        materialType: bom.materialType,
        lengthMm: bom.cutDims.heightMm,
        widthMm: bom.cutDims.widthMm,
        thicknessMm: bom.thicknessMm,
        quantity: bom.quantity,
        grainDirection: bom.grainDirection,
        edgeL1: this.buildEdgeBandTag(bom.edgeBandsMm.L1),
        edgeL2: this.buildEdgeBandTag(bom.edgeBandsMm.L2),
        edgeW1: this.buildEdgeBandTag(bom.edgeBandsMm.W1),
        edgeW2: this.buildEdgeBandTag(bom.edgeBandsMm.W2),
        partKind: bom.partKind,
        materialRole: bom.materialRole,
        sheetNestable: bom.sheetNestable,
        materialCostExempt: bom.materialCostExempt,
        partIdKey: bom.partId,
        studioRowId: bom.studioRowId,
        requiresCnc: bom.requiresCnc,
        hasMiter45: bom.hasMiter45,
        customWorkflowSteps: bom.route.stations,
        preserveExplicitOrder: true,
        designSnapshot: {
          studioRowId: bom.studioRowId,
          ...(bom.bomKind ? { bomKind: bom.bomKind } : {}),
          ...(bom.cncOps.length > 0 ? { cncOps: bom.cncOps } : {}),
          route: bom.route,
        },
      }));
      const engineSnapshot = createOrderSnapshot(draft.id, {
        workshopStandardsSnapshot: compiledPlan.workshopStandards,
        approvedPartsSnapshot: compiledPlan.approvedPartsSnapshot as any,
        manufacturingSnapshot: compiledPlan.manufacturingSnapshot,
      }) as unknown as Record<string, unknown>;
      const estimatedTotal = draft.estimatedTotal ?? 0;

      const overrideProjectTitle = dto.projectTitle?.trim() || undefined;
      const orderDto: CreateWoodOrderDto = {
        customerId,
        customerName,
        customerPhone,
        projectTitle: overrideProjectTitle || draft.projectTitle || draft.title,
        projectOrigin: dto.projectOrigin,
        referrerId: dto.referrerId,
        referrerName: dto.referrerName,
        referrerPhone: dto.referrerPhone,
        deliveryDestination: dto.deliveryDestination,
        deliveryAddress: dto.deliveryAddress,
        warehouseId: dto.warehouseId,
        notes: dto.notes ?? draft.handoverNote ?? undefined,
        clientRequestId,
        customRoute,
        totalCost: estimatedTotal || undefined,
        initialMaterials: {
          technicalReadinessStatus: 'READY_DESIGN',
          productType: draft.productType ?? undefined,
          sourceDraftId: draft.id,
          createdById: draft.createdById || userId,
        },
        cuttingRows: cuttingRows as any,
        engineSnapshot,
        engineSchemaVersion: ENGINE_SCHEMA_VERSION,
      };

      const createdOrder = await this.createWoodProductionOrderInTx(
        tx,
        orderDto,
        currentUser,
        { sourceDraftId: draft.id },
      );

      const convertedAt = new Date();
      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id: draft.id,
          deletedAt: null,
          isAutoSave: false,
          revision: expectedRevision,
        },
        data: {
          ...(overrideProjectTitle
            ? { title: overrideProjectTitle, projectTitle: overrideProjectTitle }
            : {}),
          convertedOrderId: createdOrder.id,
          convertedAt,
          updatedById: userId,
          revision: { increment: 1 },
        },
      });
      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findUnique({
          where: { id: draft.id },
          select: { id: true, revision: true, updatedAt: true },
        });
        throw this.buildDraftRevisionConflictException(latest ?? draft);
      }

      const updatedDraft = await tx.woodOrderDraft.findUnique({
        where: { id: draft.id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updatedDraft) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }

      return {
        orderId: createdOrder.id,
        orderCode: createdOrder.code,
        order: createdOrder,
        draft: this.serializeDraftSummary(updatedDraft),
        compiledPlan,
        idempotentReplay: false,
      };
    });
  }

  async restoreOrderDraft(id: string, userId: string, currentUser?: any) {
    const existing = await this.prisma.woodOrderDraft.findUnique({
      where: { id },
      select: {
        id: true,
        isAutoSave: true,
        isFreeEntry: true,
        createdById: true,
        payload: true,
      },
    });
    if (!existing || existing.isAutoSave) {
      throw new NotFoundException('پیش‌نویس مورد نظر برای بازگردانی یافت نشد.');
    }
    this.assertDraftAccess(existing, userId, currentUser);
    const restored = await this.prisma.woodOrderDraft.update({
      where: { id },
      data: { deletedAt: null },
      select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
    });
    return this.serializeDraftSummary(restored);
  }

  async bulkDeleteOrderDrafts(ids: string[], userId: string, currentUser?: any) {
    const cleanIds = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { deletedIds: [], deletedCount: 0 };
    const rows = await this.prisma.woodOrderDraft.findMany({
      where: {
        id: { in: cleanIds },
        isAutoSave: false,
        deletedAt: null,
      },
      select: {
        id: true,
        createdById: true,
        isFreeEntry: true,
        payload: true,
      },
    });
    for (const row of rows) {
      this.assertDraftAccess(row, userId, currentUser);
    }
    const targetIds = rows.map((r) => r.id);
    if (targetIds.length > 0) {
      await this.prisma.woodOrderDraft.updateMany({
        where: { id: { in: targetIds } },
        data: { deletedAt: new Date(), editingById: null, editingAt: null },
      });
    }
    return { deletedIds: targetIds, deletedCount: targetIds.length };
  }

  async bulkRestoreOrderDrafts(ids: string[], userId: string, currentUser?: any) {
    const cleanIds = Array.from(new Set(ids.map((s) => s.trim()).filter(Boolean)));
    if (cleanIds.length === 0) return { restoredCount: 0 };
    const rows = await this.prisma.woodOrderDraft.findMany({
      where: {
        id: { in: cleanIds },
        isAutoSave: false,
      },
      select: {
        id: true,
        createdById: true,
        isFreeEntry: true,
        payload: true,
      },
    });
    for (const row of rows) {
      this.assertDraftAccess(row, userId, currentUser);
    }
    const targetIds = rows.map((r) => r.id);
    if (targetIds.length === 0) return { restoredCount: 0 };
    const result = await this.prisma.woodOrderDraft.updateMany({
      where: {
        id: { in: targetIds },
        isAutoSave: false,
      },
      data: { deletedAt: null },
    });
    return { restoredCount: result.count };
  }

  async lockOrderDraft(
    id: string,
    userId: string,
    currentUser?: any,
    dto?: LockWoodOrderDraftDto,
  ) {
    const force = Boolean(dto?.force);
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    const isManagerOrAdmin = role === Role.ADMIN || role === Role.MANAGER;

    return this.runInTx(async (tx) => {
      const existing = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: {
          id: true,
          isAutoSave: true,
          isFreeEntry: true,
          createdById: true,
          payload: true,
          deletedAt: true,
          editingById: true,
          editingAt: true,
          editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
        },
      });
      if (!existing || existing.deletedAt || existing.isAutoSave) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }
      this.assertDraftAccess(existing, userId, currentUser);

      const conflictEditor = this.resolveLiveConflictingEditor(existing, userId);
      if (conflictEditor) {
        if (!force) {
          throw this.buildDraftLockedConflictException(conflictEditor, existing.editingAt);
        }
        if (!isManagerOrAdmin) {
          throw new ForbiddenException('شکستن اجباری قفل ویرایش فقط برای مدیران مجاز است.');
        }
      }

      if (force && isManagerOrAdmin) {
        const updated = await tx.woodOrderDraft.update({
          where: { id },
          data: { editingById: userId, editingAt: new Date() },
          select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
        });
        return {
          draft: this.serializeDraftSummary(updated),
          conflictEditor,
        };
      }

      const casResult = await tx.woodOrderDraft.updateMany({
        where: {
          id,
          deletedAt: null,
          isAutoSave: false,
          ...this.buildDraftUnlockedOrMineWhere(userId),
        },
        data: { editingById: userId, editingAt: new Date() },
      });

      if (casResult.count === 0) {
        const latest = await tx.woodOrderDraft.findUnique({
          where: { id },
          select: {
            id: true,
            isAutoSave: true,
            deletedAt: true,
            editingById: true,
            editingAt: true,
            editingBy: { select: WoodIndustryService.DRAFT_AUTHOR_SELECT },
          },
        });
        if (!latest || latest.deletedAt || latest.isAutoSave) {
          throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
        }
        this.assertDraftNotLockedByOther(latest, userId);
      }

      const updated = await tx.woodOrderDraft.findUnique({
        where: { id },
        select: WoodIndustryService.DRAFT_SUMMARY_SELECT,
      });
      if (!updated) {
        throw new NotFoundException('پیش‌نویس مورد نظر یافت نشد.');
      }

      return {
        draft: this.serializeDraftSummary(updated),
        conflictEditor: null,
      };
    });
  }

  async unlockOrderDraft(id: string, userId: string) {
    await this.prisma.woodOrderDraft.updateMany({
      where: { id, editingById: userId },
      data: { editingById: null, editingAt: null },
    });
    return { released: true };
  }

  async clearOrderAutoSaveDraft(userId: string, scopeKey = 'new') {
    const normalizedScope = scopeKey.trim() || 'new';
    const result = await this.prisma.woodOrderDraft.deleteMany({
      where: {
        createdById: userId,
        isAutoSave: true,
        scopeKey: normalizedScope,
      },
    });
    return { deletedCount: result.count };
  }

  // ───────────────────────── قالب‌ها و پیش‌تنظیم‌های ۳ سطحی استودیو ─────────────────────────
  private static readonly TEMPLATE_PII_KEYS = new Set([
    'customerId',
    'customerName',
    'customerPhone',
    'deliveryAddress',
    'customerLink',
    'endClientName',
    'referrerId',
    'referrerName',
    'referrerPhone',
    'projectAddress',
    'projectTitle',
    'notes',
    'orderNotes',
    'handoverNote',
    'customerNote',
    'customerNotes',
    'clientName',
    'clientPhone',
    'nationalId',
    'assignedInstaller',
    'installerPhone',
  ]);

  private static readonly TEMPLATE_FREE_TEXT_SCRUB_KEYS = new Set([
    'label',
    'title',
    'description',
    'descriptionFa',
    'partName',
    'note',
  ]);

  private scrubFreeTextTemplatePii(raw: string): string {
    if (!raw || !raw.trim()) return raw;
    let cleaned = raw;
    // 1. Strip Iranian mobile/landline phone numbers in Latin, Persian (۰-۹), and Arabic (٠-٩) digits
    cleaned = cleaned.replace(
      /(?:\+98|\+۹۸|\+٩٨|0098|۰۰۹۸|٠٠٩٨|0|۰|٠)?[9۹٩][0-9۰-۹٠-٩]{2}[\s\-_]*[0-9۰-۹٠-٩]{3}[\s\-_]*[0-9۰-۹٠-٩]{4}/g,
      ' ',
    );
    cleaned = cleaned.replace(
      /(?:0|۰|٠)[1-8۱-۸١-٨][0-9۰-۹٠-٩][\s\-_]*[0-9۰-۹٠-٩]{7,8}/g,
      ' ',
    );
    // 2. Strip explicit Persian customer / honorific attributions ("آقای رضایی", "سفارش خانم محمدی", "مشتری کریمی", "کارفرما ...")
    cleaned = cleaned.replace(
      /(?:(?:سفارش|مربوط\s+به|برای)\s+)?(?:سرکار\s+خانم|جناب\s+آقای|آقای|خانم|کارفرما|مشتری)\s+[\u0600-\u06FF]{2,}(?:\s+[\u0600-\u06FF]{2,}){0,2}/g,
      ' ',
    );
    // 3. Clean up dangling separators and collapse whitespace
    cleaned = cleaned
      .replace(/\s*[-—–:|،/]+\s*$/g, '')
      .replace(/^\s*[-—–:|،/]+\s*/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();

    return cleaned || 'قالب بدون نام';
  }

  private stripCustomerPiiFromTemplatePayload(value: unknown, parentKey?: string): unknown {
    if (typeof value === 'string') {
      if (parentKey && WoodIndustryService.TEMPLATE_FREE_TEXT_SCRUB_KEYS.has(parentKey)) {
        return this.scrubFreeTextTemplatePii(value);
      }
      return value;
    }
    if (Array.isArray(value)) {
      return value.map((item) => this.stripCustomerPiiFromTemplatePayload(item, parentKey));
    }
    if (value !== null && typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (WoodIndustryService.TEMPLATE_PII_KEYS.has(k)) continue;
        out[k] = this.stripCustomerPiiFromTemplatePayload(v, k);
      }
      return out;
    }
    return value;
  }

  private extractStudioTemplateActor(currentUser: any): {
    userId: string;
    role: string;
  } {
    const userId = String(currentUser?.userId ?? currentUser?.id ?? '').trim();
    const role = String(currentUser?.role ?? '').trim().toUpperCase();
    if (!userId) {
      throw new ForbiddenException('شناسه کاربر برای دسترسی به قالب‌های استودیو معتبر نیست.');
    }
    return { userId, role };
  }

  private assertCanMutateStudioTemplate(
    template: { level: string; ownerUserId: string | null },
    actor: { userId: string; role: string },
  ): void {
    if (template.level === 'KARDO_DEFAULT') {
      throw new ForbiddenException(
        'قالب‌های پیش‌فرض کاردو فقط‌خواندنی هستند و قابل تغییر یا حذف نیستند.',
      );
    }
    if (template.level === 'WORKSHOP_SHARED') {
      if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
        throw new ForbiddenException(
          'ایجاد، ویرایش یا حذف قالب‌های اشتراکی کارگاه فقط برای مدیران مجاز است.',
        );
      }
      return;
    }
    if (template.level === 'USER_PERSONAL') {
      if (template.ownerUserId !== actor.userId && actor.role !== Role.ADMIN) {
        throw new ForbiddenException(
          'فقط مالک قالب یا مدیر سیستم مجاز به تغییر یا حذف این قالب شخصی است.',
        );
      }
      return;
    }
    throw new ForbiddenException('سطح قالب استودیو معتبر نیست.');
  }

  private validateStudioRowTemplateWrapper(
    category: StudioTemplateCategory,
    raw: Record<string, unknown>,
  ): Record<string, unknown> {
    const inner = raw.studioRow;
    if (!inner || typeof inner !== 'object' || Array.isArray(inner)) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'ساختار ردیف استودیو (studioRow) در قالب معتبر نیست.',
      });
    }
    const rowObj = inner as Record<string, unknown>;
    const expectedKind =
      category === 'FACE_CANVAS' || category === 'DOOR_STYLE'
        ? 'FLAT_PANEL'
        : category === 'COLUMN_PRESET'
          ? 'COLUMN'
          : category === 'CURVE_PRESET'
            ? 'CURVE_ARCH'
            : category === 'COMPOSITE_PROJECT'
              ? 'COMPOSITE_PROJECT'
              : category === 'PARAMETRIC_ASSEMBLY'
                ? 'PARAMETRIC_ASSEMBLY'
                : category === 'TRIM_STYLE'
                  ? 'LINEAR_TRIM'
                  : null;

    if (!expectedKind) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: `دسته‌بندی ${category} از ساختار studioRow پشتیبانی نمی‌کند.`,
      });
    }

    const candidateRow =
      rowObj.studioRowId !== undefined
        ? rowObj
        : { studioRowId: 'template-row', ...rowObj };
    const parsedRow = studioRowSchema.safeParse(candidateRow);
    if (!parsedRow.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'ساختار ردیف استودیو (studioRow) در قالب معتبر نیست.',
        issues: parsedRow.error.issues,
      });
    }
    if (parsedRow.data.kind !== expectedKind) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: `نوع ردیف (${parsedRow.data.kind}) با دسته‌بندی قالب (${category}) مطابقت ندارد.`,
      });
    }

    const validatedInner = this.validateStudioTemplatePayload(
      category === 'FACE_CANVAS' ? 'DOOR_STYLE' : category,
      rowObj,
    );
    return {
      ...raw,
      studioRow: validatedInner,
    };
  }

  private validateStudioTemplatePayload(
    category: StudioTemplateCategory,
    payload: unknown,
  ): Record<string, unknown> {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
        message: 'محتوای قالب استودیو باید یک آبجکت معتبر JSON باشد.',
      });
    }

    const raw = this.stripCustomerPiiFromTemplatePayload(payload) as Record<string, unknown>;

    if ('studioRow' in raw && category !== 'OPTION_BUNDLE') {
      return this.validateStudioRowTemplateWrapper(category, raw);
    }

    if (category === 'FACE_CANVAS') {
      if (raw.kind === 'FLAT_PANEL' && raw.spec && typeof raw.spec === 'object') {
        return this.validateStudioTemplatePayload('DOOR_STYLE', raw);
      }
      const parsed = faceCanvasSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب بوم وجه (FaceCanvas) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'COLUMN_PRESET') {
      if (raw.kind === 'COLUMN' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-column-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب ردیف ستون معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const innerCol = (raw.spec as Record<string, unknown>).columnSpec as
          | Record<string, unknown>
          | undefined;
        if (!innerCol || typeof innerCol !== 'object') {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'قالب ستون باید دارای columnSpec معتبر باشد.',
          });
        }
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        return raw;
      }
      if (raw.templateFormat === 'PARAMETRIC_COLUMN_V1') {
        if (!raw.columnSpec || typeof raw.columnSpec !== 'object' || Array.isArray(raw.columnSpec)) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'قالب پارامتریک ستون باید دارای فیلد columnSpec معتبر باشد.',
          });
        }
        const innerCol = raw.columnSpec as Record<string, unknown>;
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب پارامتریک ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        if (raw.options !== undefined) {
          const parsedOpts = studioRowSchema.shape.options.safeParse(raw.options);
          if (!parsedOpts.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'گزینه‌های قالب پارامتریک ستون معتبر نیست.',
              issues: parsedOpts.error.issues,
            });
          }
        }
        if (
          raw.miterTiming !== undefined &&
          raw.miterTiming !== 'BEFORE_COATING' &&
          raw.miterTiming !== 'AFTER_COATING'
        ) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مقدار miterTiming در قالب پارامتریک ستون معتبر نیست.',
          });
        }
        return raw;
      }
      if (raw.columnSpec && typeof raw.columnSpec === 'object' && !Array.isArray(raw.columnSpec)) {
        const innerCol = raw.columnSpec as Record<string, unknown>;
        const innerParsed =
          innerCol.kind === 'RECT_FILLETED'
            ? rectFilletedSpecSchema.safeParse(innerCol)
            : innerCol.kind === 'STAVE_CHAIN' || Array.isArray(innerCol.staves)
              ? columnChainSpecSchema.safeParse(innerCol)
              : columnSpecSchema.safeParse(innerCol);
        if (!innerParsed.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار columnSpec درون قالب ستون معتبر نیست.',
            issues: innerParsed.error.issues,
          });
        }
        return {
          ...raw,
          columnSpec: innerParsed.data as unknown as Record<string, unknown>,
        };
      }

      const parsed =
        raw.kind === 'RECT_FILLETED'
          ? rectFilletedSpecSchema.safeParse(raw)
          : raw.kind === 'STAVE_CHAIN' || Array.isArray(raw.staves)
            ? columnChainSpecSchema.safeParse(raw)
            : columnSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب ستون (ColumnSpec) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'COMPOSITE_PROJECT') {
      if (raw.draftVersion === 2 && Array.isArray(raw.rows)) {
        const parsedDraft = studioDraftSchema.safeParse(raw);
        if (!parsedDraft.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار پیش‌نویس پروژه ترکیبی معتبر نیست.',
            issues: parsedDraft.error.issues,
          });
        }
        return parsedDraft.data as unknown as Record<string, unknown>;
      }
      if (raw.kind === 'COMPOSITE_PROJECT' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-composite-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف پروژه ترکیبی معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = studioCompositeProjectSpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب پروژه ترکیبی (COMPOSITE_PROJECT) معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsed = studioCompositeProjectSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب پروژه ترکیبی (COMPOSITE_PROJECT) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'PARAMETRIC_ASSEMBLY') {
      if (raw.draftVersion === 2 && Array.isArray(raw.rows)) {
        const parsedDraft = studioDraftSchema.safeParse(raw);
        if (!parsedDraft.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار پروژه پارامتریک (StudioDraft) معتبر نیست.',
            issues: parsedDraft.error.issues,
          });
        }
        return parsedDraft.data as unknown as Record<string, unknown>;
      }
      if (raw.kind === 'PARAMETRIC_ASSEMBLY' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow = raw.studioRowId !== undefined ? raw : { studioRowId: 'template-parametric-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف مجموعه پارامتریک معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = parametricAssemblySpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار مجموعه پارامتریک (PARAMETRIC_ASSEMBLY) معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsedSpec = parametricAssemblySpecSchema.safeParse(raw);
      if (!parsedSpec.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب مجموعه پارامتریک (PARAMETRIC_ASSEMBLY) معتبر نیست.',
          issues: parsedSpec.error.issues,
        });
      }
      return parsedSpec.data as unknown as Record<string, unknown>;
    }

    if (category === 'TRIM_STYLE') {
      if (raw.kind === 'LINEAR_TRIM' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-trim-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف قطعه خطی (LINEAR_TRIM) معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const parsedSpec = linearTrimSpecSchema.safeParse(raw.spec);
        if (!parsedSpec.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مشخصات قطعه خطی (LINEAR_TRIM) در قالب معتبر نیست.',
            issues: parsedSpec.error.issues,
          });
        }
        return {
          ...raw,
          spec: parsedSpec.data as unknown as Record<string, unknown>,
        };
      }
      const parsedSpec = linearTrimSpecSchema.safeParse(raw);
      if (!parsedSpec.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب تاج، پاخور و زیرچراغی (TRIM_STYLE) معتبر نیست.',
          issues: parsedSpec.error.issues,
        });
      }
      return parsedSpec.data as unknown as Record<string, unknown>;
    }

    if (category === 'CURVE_PRESET') {
      if (raw.kind === 'CURVE_ARCH' && raw.spec && typeof raw.spec === 'object') {
        const candidateRow =
          raw.studioRowId !== undefined ? raw : { studioRowId: 'template-curve-row', ...raw };
        const parsedRow = studioRowSchema.safeParse(candidateRow);
        if (!parsedRow.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار ردیف قوس و منحنی معتبر نیست.',
            issues: parsedRow.error.issues,
          });
        }
        const rawSpec = raw.spec as Record<string, unknown>;
        const curveCandidate =
          rawSpec.curveArchSpec && typeof rawSpec.curveArchSpec === 'object'
            ? rawSpec.curveArchSpec
            : rawSpec;
        const parsedCurve = curveArchSpecSchema.safeParse(curveCandidate);
        if (!parsedCurve.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
            issues: parsedCurve.error.issues,
          });
        }
        return rawSpec.curveArchSpec
          ? {
              ...raw,
              spec: {
                ...rawSpec,
                curveArchSpec: parsedCurve.data as unknown as Record<string, unknown>,
              },
            }
          : {
              ...raw,
              spec: parsedCurve.data as unknown as Record<string, unknown>,
            };
      }
      if (
        raw.curveArchSpec &&
        typeof raw.curveArchSpec === 'object' &&
        !Array.isArray(raw.curveArchSpec)
      ) {
        const parsedCurve = curveArchSpecSchema.safeParse(raw.curveArchSpec);
        if (!parsedCurve.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
            issues: parsedCurve.error.issues,
          });
        }
        return {
          ...raw,
          curveArchSpec: parsedCurve.data as unknown as Record<string, unknown>,
        };
      }
      const parsed = curveArchSpecSchema.safeParse(raw);
      if (!parsed.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب قوس و منحنی (CurveArchSpec) معتبر نیست.',
          issues: parsed.error.issues,
        });
      }
      return parsed.data as unknown as Record<string, unknown>;
    }

    if (category === 'DOOR_STYLE') {
      const hasExplicitRowId = raw.studioRowId !== undefined;
      const candidate = hasExplicitRowId ? raw : { studioRowId: 'template-row', ...raw };
      const parsedRow = studioRowSchema.safeParse(candidate);
      if (!parsedRow.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار قالب سبک درب (StudioRow) معتبر نیست.',
          issues: parsedRow.error.issues,
        });
      }

      const spec = parsedRow.data.spec;
      if (spec.canvas !== undefined) {
        const parsedCanvas = faceCanvasSchema.safeParse(spec.canvas);
        if (!parsedCanvas.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'بوم وجه درون قالب سبک درب معتبر نیست.',
            issues: parsedCanvas.error.issues,
          });
        }
      }
      if (spec.surface !== undefined) {
        const parsedSurface = staveSurfaceSpecSchema.safeParse(spec.surface);
        if (!parsedSurface.success) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'مشخصات سطح (StaveSurfaceSpec) درون قالب سبک درب معتبر نیست.',
            issues: parsedSurface.error.issues,
          });
        }
      }

      const genericOptionValueSchema = optionValueSchema(
        studioRowSchema.shape.spec.valueType,
      );
      for (const optField of [
        'edgeBandsMm',
        'pressOversizePerSideMm',
        'cncTrimOversizePerSideMm',
        'ignoreUnderMm',
      ] as const) {
        if (spec[optField] !== undefined) {
          const parsedOpt = genericOptionValueSchema.safeParse(spec[optField]);
          if (!parsedOpt.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: `مقدار گزینه ${optField} در قالب سبک درب معتبر نیست.`,
              issues: parsedOpt.error.issues,
            });
          }
        }
      }

      if (parsedRow.data.kind === 'FLAT_PANEL') {
        for (const dimField of ['widthMm', 'heightMm', 'thicknessMm'] as const) {
          const val = spec[dimField];
          if (
            val !== undefined &&
            (typeof val !== 'number' || !Number.isFinite(val) || val <= 0)
          ) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: `مقدار ${dimField} در قالب سبک درب باید عدد مثبت معتبر باشد.`,
            });
          }
        }
      }

      return raw;
    }

    if (category === 'OPTION_BUNDLE') {
      const optionsRecordSchema = studioRowSchema.shape.options;
      const partEdgesSchema = studioRowSchema.shape.partEdges;

      const isOptionValueLiteral = (val: unknown): boolean =>
        Boolean(
          val &&
            typeof val === 'object' &&
            !Array.isArray(val) &&
            typeof (val as Record<string, unknown>).state === 'string' &&
            ['INHERITED', 'EXPLICIT_ZERO', 'DISABLED', 'VALUE'].includes(
              String((val as Record<string, unknown>).state),
            ),
        );

      const isBundleWrapper =
        ('options' in raw && !isOptionValueLiteral(raw.options)) ||
        'partEdges' in raw;

      if (isBundleWrapper) {
        const unknownKeys = Object.keys(raw).filter(
          (k) => k !== 'options' && k !== 'partEdges',
        );
        if (unknownKeys.length > 0) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: `فیلدهای غیرمجاز در بسته گزینه‌ها: ${unknownKeys.join(', ')}`,
          });
        }
        const optObj = raw.options;
        const edgeObj = raw.partEdges;
        const optCount =
          optObj && typeof optObj === 'object' && !Array.isArray(optObj)
            ? Object.keys(optObj).length
            : 0;
        const edgeCount =
          edgeObj && typeof edgeObj === 'object' && !Array.isArray(edgeObj)
            ? Object.keys(edgeObj).length
            : 0;
        if (optCount === 0 && edgeCount === 0) {
          throw new BadRequestException({
            error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
            message: 'بسته گزینه‌ها باید حداقل یک گزینه یا تنظیم لبه داشته باشد.',
          });
        }
        if (optObj !== undefined) {
          if (
            !optObj ||
            typeof optObj !== 'object' ||
            Array.isArray(optObj) ||
            Object.keys(optObj).some((k) => !k.trim())
          ) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'ساختار گزینه‌ها در OPTION_BUNDLE معتبر نیست.',
            });
          }
          const parsedOpts = optionsRecordSchema.safeParse(optObj);
          if (!parsedOpts.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'مقادیر گزینه‌ها در بسته گزینه‌ها با OptionValue مطابقت ندارد.',
              issues: parsedOpts.error.issues,
            });
          }
        }
        if (edgeObj !== undefined) {
          const parsedEdges = partEdgesSchema.safeParse(edgeObj);
          if (!parsedEdges.success) {
            throw new BadRequestException({
              error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
              message: 'تنظیمات لبه‌ها در بسته گزینه‌ها معتبر نیست.',
              issues: parsedEdges.error.issues,
            });
          }
        }
        return raw;
      }

      const keys = Object.keys(raw);
      if (keys.length === 0 || keys.some((k) => !k.trim())) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'بسته گزینه‌ها نمی‌تواند خالی باشد یا کلید نامعتبر داشته باشد.',
        });
      }
      const parsedFlat = optionsRecordSchema.safeParse(raw);
      if (!parsedFlat.success) {
        throw new BadRequestException({
          error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
          message: 'ساختار بسته گزینه‌ها با OptionValue مطابقت ندارد.',
          issues: parsedFlat.error.issues,
        });
      }
      return raw;
    }

    throw new BadRequestException({
      error: 'INVALID_STUDIO_TEMPLATE_PAYLOAD',
      message: `دسته‌بندی قالب استودیو معتبر نیست: ${String(category)}`,
    });
  }

  async listStudioTemplates(
    currentUser: any,
    query?: ListStudioTemplatesQueryDto,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const search = query?.search?.trim();
    const andFilters: Prisma.StudioTemplateWhereInput[] = [
      {
        OR: [
          { level: 'KARDO_DEFAULT' },
          { level: 'WORKSHOP_SHARED' },
          { level: 'USER_PERSONAL', ownerUserId: actor.userId },
        ],
      },
    ];

    if (query?.level) {
      andFilters.push({ level: query.level });
    }
    if (query?.category) {
      andFilters.push({ category: query.category });
    }
    if (query?.templateType) {
      andFilters.push({
        OR: [
          { templateType: query.templateType },
          { templateType: null, category: query.templateType },
        ],
      });
    }
    if (query?.displayCategory) {
      andFilters.push({ displayCategory: query.displayCategory.trim() });
    }
    if (query?.folderName) {
      andFilters.push({ folderName: query.folderName.trim() });
    }
    if (query?.tag) {
      andFilters.push({ tags: { has: query.tag.trim() } });
    }
    if (query?.includeExperimental === false) {
      andFilters.push({ isExperimental: false });
    }
    if (search) {
      andFilters.push({
        OR: [
          { nameFa: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          { descriptionFa: { contains: search, mode: 'insensitive' } },
        ],
      });
    }

    return this.prisma.studioTemplate.findMany({
      where: {
        isActive: true,
        AND: andFilters,
      },
      orderBy: [{ level: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  async createStudioTemplate(dto: CreateStudioTemplateDto, currentUser: any) {
    const actor = this.extractStudioTemplateActor(currentUser);

    if (dto.level === 'KARDO_DEFAULT') {
      throw new ForbiddenException(
        'قالب‌های پیش‌فرض کاردو فقط‌خواندنی هستند و امکان ساخت دستی در این سطح وجود ندارد.',
      );
    }
    if (
      dto.level === 'WORKSHOP_SHARED' &&
      actor.role !== Role.ADMIN &&
      actor.role !== Role.MANAGER
    ) {
      throw new ForbiddenException(
        'ساخت قالب اشتراکی کارگاه فقط برای مدیران مجاز است.',
      );
    }

    const validatedPayload = this.validateStudioTemplatePayload(
      dto.category,
      dto.payload,
    );
    const code = dto.code.trim();
    const nameFa = dto.nameFa.trim();
    const descriptionFa = dto.descriptionFa?.trim() || null;

    const existingCode = await this.prisma.studioTemplate.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existingCode) {
      throw new ConflictException({
        error: 'STUDIO_TEMPLATE_CODE_EXISTS',
        message: `کد قالب «${code}» قبلاً ثبت شده است.`,
      });
    }

    const ownerUserId = dto.level === 'USER_PERSONAL' ? actor.userId : null;
    const cleanTags = Array.isArray(dto.tags)
      ? Array.from(new Set(dto.tags.map((t) => t.trim()).filter(Boolean)))
      : undefined;

    try {
      return await this.prisma.studioTemplate.create({
        data: {
          code,
          nameFa,
          descriptionFa,
          level: dto.level,
          category: dto.category,
          ...(dto.templateType !== undefined ? { templateType: dto.templateType } : {}),
          ...(dto.displayCategory !== undefined ? { displayCategory: dto.displayCategory.trim() || null } : {}),
          ...(dto.folderName !== undefined ? { folderName: dto.folderName.trim() || null } : {}),
          ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
          ...(dto.isExperimental !== undefined ? { isExperimental: dto.isExperimental } : {}),
          schemaVersion: dto.schemaVersion ?? 1,
          payload: validatedPayload as Prisma.InputJsonValue,
          ownerUserId,
          isActive: dto.isActive ?? true,
        },
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException({
          error: 'STUDIO_TEMPLATE_CODE_EXISTS',
          message: `کد قالب «${code}» قبلاً ثبت شده است.`,
        });
      }
      throw error;
    }
  }

  async updateStudioTemplate(
    id: string,
    dto: UpdateStudioTemplateDto,
    currentUser: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const existing = await this.prisma.studioTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('قالب استودیو مورد نظر یافت نشد.');
    }

    this.assertCanMutateStudioTemplate(existing, actor);

    const data: Prisma.StudioTemplateUpdateInput = {};
    if (dto.nameFa !== undefined) {
      data.nameFa = dto.nameFa.trim();
    }
    if (dto.descriptionFa !== undefined) {
      data.descriptionFa = dto.descriptionFa ? dto.descriptionFa.trim() : null;
    }
    if (dto.templateType !== undefined) {
      data.templateType = dto.templateType;
    }
    if (dto.displayCategory !== undefined) {
      data.displayCategory = dto.displayCategory ? dto.displayCategory.trim() : null;
    }
    if (dto.folderName !== undefined) {
      data.folderName = dto.folderName ? dto.folderName.trim() : null;
    }
    if (dto.tags !== undefined) {
      data.tags = Array.from(new Set(dto.tags.map((t) => t.trim()).filter(Boolean)));
    }
    if (dto.isExperimental !== undefined) {
      data.isExperimental = dto.isExperimental;
    }
    if (dto.schemaVersion !== undefined) {
      data.schemaVersion = dto.schemaVersion;
    }
    if (dto.payload !== undefined) {
      const validated = this.validateStudioTemplatePayload(
        existing.category as StudioTemplateCategory,
        dto.payload,
      );
      data.payload = validated as Prisma.InputJsonValue;
    }
    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }

    return this.prisma.studioTemplate.update({
      where: { id },
      data,
    });
  }

  async deleteStudioTemplate(id: string, currentUser: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    const existing = await this.prisma.studioTemplate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('قالب استودیو مورد نظر یافت نشد.');
    }

    this.assertCanMutateStudioTemplate(existing, actor);

    const updated = await this.prisma.studioTemplate.update({
      where: { id },
      data: { isActive: false },
    });
    return {
      deleted: true,
      id: updated.id,
      isActive: updated.isActive,
    };
  }

  async ensureKardoBuiltInSampleTemplates() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.studioTemplate?.findUnique !== 'function') {
      return { seeded: 0, skipped: 0, templates: [] };
    }

    let createdCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;
    const templates: any[] = [];

    for (const def of KARDO_BUILT_IN_SAMPLES) {
      const rowPayload = this.stripCustomerPiiFromTemplatePayload(
        def.buildRow(),
      ) as Record<string, unknown>;
      const canonicalPayload = this.validateStudioTemplatePayload(
        def.templateType,
        { studioRow: rowPayload },
      );
      const existing = await this.prisma.studioTemplate.findUnique({
        where: { code: def.code },
      });

      if (!existing) {
        const created = await this.prisma.studioTemplate.create({
          data: {
            code: def.code,
            nameFa: def.nameFa,
            descriptionFa: def.descriptionFa,
            level: 'KARDO_DEFAULT',
            category: def.templateType,
            templateType: def.templateType,
            displayCategory: def.displayCategory,
            folderName: def.folderName,
            tags: [...def.tags],
            isExperimental: true,
            schemaVersion: 1,
            payload: canonicalPayload as Prisma.InputJsonValue,
            ownerUserId: null,
            isActive: true,
          },
        });
        createdCount++;
        templates.push(created);
        continue;
      }

      if (existing.level !== 'KARDO_DEFAULT') {
        skippedCount++;
        templates.push(existing);
        continue;
      }

      const updated = await this.prisma.studioTemplate.update({
        where: { id: existing.id },
        data: {
          nameFa: def.nameFa,
          descriptionFa: def.descriptionFa,
          category: def.templateType,
          templateType: def.templateType,
          displayCategory: def.displayCategory,
          folderName: def.folderName,
          tags: [...def.tags],
          isExperimental: true,
          payload: canonicalPayload as Prisma.InputJsonValue,
          isActive: true,
        },
      });
      updatedCount++;
      templates.push(updated);
    }

    return {
      total: KARDO_BUILT_IN_SAMPLES.length,
      created: createdCount,
      updated: updatedCount,
      skipped: skippedCount,
      templates,
    };
  }

  // ───────────────────────── بانک متریال (WoodMaterialProfile) ─────────────────────────
  private toEngineMaterialProfile(row: any): EngineWoodMaterialProfile {
    const legacyByCode = Object.values(LEGACY_MATERIAL_MAP).find(
      (p) => p.code === row.code || p.id === row.code,
    );
    return {
      id: row.id,
      code: row.code,
      nameFa: row.nameFa,
      productId: row.productId ?? null,
      mappingStatus: (row.mappingStatus || 'EXPERIMENTAL') as MaterialMappingStatus,
      materialKind: (row.materialKind || 'MDF') as MaterialKind,
      nominalThicknessMm: Number(row.nominalThicknessMm),
      actualThicknessMm: row.actualThicknessMm !== null && row.actualThicknessMm !== undefined ? Number(row.actualThicknessMm) : null,
      allowedThicknessesMm: legacyByCode?.allowedThicknessesMm ?? [Number(row.nominalThicknessMm)],
      allowedSheetSizes: Array.isArray(row.allowedSheetSizes) ? row.allowedSheetSizes : [],
      hasGrain: Boolean(row.hasGrain),
      grainDirection: (row.defaultGrain || 'NONE') as MaterialGrainDirection,
      allowRotation: row.allowRotation !== false,
      veneerType: row.veneerType ?? null,
      colorCode: row.colorCode ?? null,
      finishType: legacyByCode?.finishType ?? null,
      bendable: Boolean(row.bendable),
      minBendRadiusMm: row.minBendRadiusMm !== null && row.minBendRadiusMm !== undefined ? Number(row.minBendRadiusMm) : null,
      curveMethodLimits: (row.curveMethodLimits as Record<string, unknown> | null) ?? null,
      isExperimental: Boolean(row.isExperimental),
    };
  }

  private async loadMaterialProfileCatalog(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ): Promise<EngineWoodMaterialProfile[]> {
    const anyDb = db as any;
    if (typeof anyDb.woodMaterialProfile?.findMany !== 'function') {
      return [];
    }
    const rows = await anyDb.woodMaterialProfile.findMany({
      where: { isActive: true },
      orderBy: { code: 'asc' },
    });
    return rows.map((row: any) => this.toEngineMaterialProfile(row));
  }

  private resolveSingleMaterialReference(
    materialId: string | undefined,
    catalog: readonly EngineWoodMaterialProfile[],
  ) {
    const id = (materialId ?? '').trim();
    if (!id) {
      return resolveMaterialReference(id, catalog);
    }
    const directCatalogMatch = catalog.find((p) => p.id === id || p.code === id);
    if (directCatalogMatch) {
      return resolveMaterialReference(directCatalogMatch.id, catalog);
    }
    const legacy = LEGACY_MATERIAL_MAP[id];
    if (legacy) {
      const catalogByLegacyCode = catalog.find((p) => p.code === legacy.code || p.id === legacy.id);
      if (catalogByLegacyCode) {
        return resolveMaterialReference(catalogByLegacyCode.id, catalog);
      }
      return resolveMaterialReference(id, catalog);
    }
    return resolveMaterialReference(id, catalog);
  }

  async ensureDefaultExperimentalMaterials() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.woodMaterialProfile?.findUnique !== 'function') {
      return { seeded: 0, skipped: 0 };
    }

    const seenCodes = new Set<string>();
    let seeded = 0;
    let skipped = 0;

    for (const profile of Object.values(LEGACY_MATERIAL_MAP)) {
      if (seenCodes.has(profile.code)) continue;
      seenCodes.add(profile.code);

      const existing = await anyPrisma.woodMaterialProfile.findUnique({
        where: { code: profile.code },
      });
      if (existing) {
        skipped++;
        continue;
      }

      await anyPrisma.woodMaterialProfile.create({
        data: {
          code: profile.code,
          nameFa: profile.nameFa,
          productId: null,
          mappingStatus: 'EXPERIMENTAL',
          materialKind: profile.materialKind,
          nominalThicknessMm: profile.nominalThicknessMm,
          actualThicknessMm: profile.actualThicknessMm ?? null,
          allowedSheetSizes: profile.allowedSheetSizes as unknown as Prisma.InputJsonValue,
          hasGrain: profile.hasGrain,
          defaultGrain: profile.grainDirection,
          allowRotation: profile.allowRotation,
          veneerType: profile.veneerType ?? null,
          colorCode: profile.colorCode ?? null,
          bendable: profile.bendable,
          minBendRadiusMm: profile.minBendRadiusMm ?? null,
          curveMethodLimits: (profile.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          isExperimental: true,
          isActive: true,
        },
      });
      seeded++;
    }

    return { seeded, skipped };
  }

  private serializeWoodMaterialRow(row: any) {
    const product = row.product
      ? {
          id: row.product.id,
          sku: row.product.sku,
          name: row.product.name,
          unit: row.product.unit,
          isActive: row.product.isActive,
          latestPrice:
            Array.isArray(row.product.prices) && row.product.prices.length > 0
              ? row.product.prices[0]
              : null,
          inventorySummary: {
            totalQuantity: Array.isArray(row.product.inventories)
              ? row.product.inventories.reduce(
                  (sum: number, inv: any) => sum + Number(inv?.quantity ?? 0),
                  0,
                )
              : 0,
            locationCount: Array.isArray(row.product.inventories)
              ? row.product.inventories.length
              : 0,
          },
        }
      : null;

    return {
      ...row,
      grainDirection: row.defaultGrain ?? 'NONE',
      product,
    };
  }

  async listWoodMaterials(query?: ListWoodMaterialsQueryDto) {
    const anyPrisma = this.prisma as any;
    const andFilters: Record<string, unknown>[] = [{ isActive: true }];

    if (query?.materialKind) {
      andFilters.push({ materialKind: query.materialKind });
    }
    if (query?.thicknessMm !== undefined) {
      andFilters.push({ nominalThicknessMm: Number(query.thicknessMm) });
    }
    if (query?.mappingStatus) {
      andFilters.push({ mappingStatus: query.mappingStatus });
    }
    if (query?.includeExperimental === false) {
      andFilters.push({ isExperimental: false });
    }
    const search = query?.search?.trim();
    if (search) {
      andFilters.push({
        OR: [
          { nameFa: { contains: search, mode: 'insensitive' } },
          { code: { contains: search, mode: 'insensitive' } },
          { veneerType: { contains: search, mode: 'insensitive' } },
          { product: { name: { contains: search, mode: 'insensitive' } } },
          { product: { sku: { contains: search, mode: 'insensitive' } } },
        ],
      });
    }

    const rows = await anyPrisma.woodMaterialProfile.findMany({
      where: { AND: andFilters },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            isActive: true,
            prices: {
              orderBy: { createdAt: 'desc' },
              take: 1,
            },
            inventories: {
              select: {
                locationId: true,
                quantity: true,
              },
            },
          },
        },
      },
      orderBy: [{ mappingStatus: 'asc' }, { nominalThicknessMm: 'asc' }, { code: 'asc' }],
    });

    const items = rows.map((row: any) => this.serializeWoodMaterialRow(row));
    return {
      items,
      total: items.length,
    };
  }

  async createWoodMaterialProfile(dto: CreateWoodMaterialDto, currentUser?: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException('ثبت متریال جدید فقط برای مدیران مجاز است.');
    }

    const anyPrisma = this.prisma as any;
    const code = dto.code.trim();
    const productId = dto.productId?.trim() || null;

    if (productId) {
      const product = await this.prisma.product.findUnique({ where: { id: productId } });
      if (!product) {
        throw new NotFoundException({
          error: 'PRODUCT_NOT_FOUND',
          message: 'کالای انبار انتخاب‌شده برای اتصال به متریال یافت نشد.',
        });
      }
    }

    const mappingStatus =
      dto.mappingStatus ?? (productId ? 'MAPPED' : 'EXPERIMENTAL');
    const isExperimental =
      dto.isExperimental ?? (mappingStatus !== 'MAPPED');

    try {
      const created = await anyPrisma.woodMaterialProfile.create({
        data: {
          code,
          nameFa: dto.nameFa.trim(),
          productId,
          mappingStatus,
          materialKind: dto.materialKind,
          nominalThicknessMm: dto.nominalThicknessMm,
          actualThicknessMm: dto.actualThicknessMm ?? null,
          allowedSheetSizes: (dto.allowedSheetSizes ?? []) as unknown as Prisma.InputJsonValue,
          hasGrain: dto.hasGrain ?? false,
          defaultGrain: dto.defaultGrain ?? 'NONE',
          allowRotation: dto.allowRotation ?? true,
          veneerType: dto.veneerType?.trim() || null,
          colorCode: dto.colorCode?.trim() || null,
          bendable: dto.bendable ?? false,
          minBendRadiusMm: dto.minBendRadiusMm ?? null,
          curveMethodLimits: (dto.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue,
          isExperimental,
          isActive: dto.isActive ?? true,
        },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              unit: true,
              isActive: true,
              prices: { orderBy: { createdAt: 'desc' }, take: 1 },
              inventories: { select: { locationId: true, quantity: true } },
            },
          },
        },
      });
      return this.serializeWoodMaterialRow(created);
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new ConflictException({
          error: 'WOOD_MATERIAL_CONFLICT',
          message: 'کد متریال یا کالای متصل تکراری است.',
        });
      }
      throw error;
    }
  }

  async updateWoodMaterialProfile(id: string, dto: UpdateWoodMaterialDto, currentUser?: any) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException('ویرایش متریال فقط برای مدیران مجاز است.');
    }

    const anyPrisma = this.prisma as any;
    const existing = await anyPrisma.woodMaterialProfile.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('پروفیل متریال مورد نظر یافت نشد.');
    }

    const data: Record<string, unknown> = {};
    if (dto.nameFa !== undefined) data.nameFa = dto.nameFa.trim();
    if (dto.materialKind !== undefined) data.materialKind = dto.materialKind;
    if (dto.nominalThicknessMm !== undefined) data.nominalThicknessMm = dto.nominalThicknessMm;
    if (dto.actualThicknessMm !== undefined) data.actualThicknessMm = dto.actualThicknessMm;
    if (dto.allowedSheetSizes !== undefined) {
      data.allowedSheetSizes = dto.allowedSheetSizes as unknown as Prisma.InputJsonValue;
    }
    if (dto.hasGrain !== undefined) data.hasGrain = dto.hasGrain;
    if (dto.defaultGrain !== undefined) data.defaultGrain = dto.defaultGrain;
    if (dto.allowRotation !== undefined) data.allowRotation = dto.allowRotation;
    if (dto.veneerType !== undefined) data.veneerType = dto.veneerType ? dto.veneerType.trim() : null;
    if (dto.colorCode !== undefined) data.colorCode = dto.colorCode ? dto.colorCode.trim() : null;
    if (dto.bendable !== undefined) data.bendable = dto.bendable;
    if (dto.minBendRadiusMm !== undefined) data.minBendRadiusMm = dto.minBendRadiusMm;
    if (dto.curveMethodLimits !== undefined) {
      data.curveMethodLimits = (dto.curveMethodLimits ?? Prisma.JsonNull) as Prisma.InputJsonValue;
    }
    if (dto.isActive !== undefined) data.isActive = dto.isActive;

    if (dto.productId !== undefined) {
      const nextProductId = dto.productId ? dto.productId.trim() : null;
      if (nextProductId) {
        const product = await this.prisma.product.findUnique({ where: { id: nextProductId } });
        if (!product) {
          throw new NotFoundException({
            error: 'PRODUCT_NOT_FOUND',
            message: 'کالای انبار انتخاب‌شده برای اتصال به متریال یافت نشد.',
          });
        }
        data.productId = nextProductId;
        if (dto.mappingStatus === undefined) data.mappingStatus = 'MAPPED';
        if (dto.isExperimental === undefined) data.isExperimental = false;
      } else {
        data.productId = null;
        if (dto.mappingStatus === undefined) data.mappingStatus = 'NEEDS_MAPPING';
        if (dto.isExperimental === undefined) data.isExperimental = true;
      }
    }
    if (dto.mappingStatus !== undefined) data.mappingStatus = dto.mappingStatus;
    if (dto.isExperimental !== undefined) data.isExperimental = dto.isExperimental;

    const updated = await anyPrisma.woodMaterialProfile.update({
      where: { id },
      data,
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            isActive: true,
            prices: { orderBy: { createdAt: 'desc' }, take: 1 },
            inventories: { select: { locationId: true, quantity: true } },
          },
        },
      },
    });
    return this.serializeWoodMaterialRow(updated);
  }

  async resolveWoodMaterials(dto: ResolveWoodMaterialsDto) {
    const ids = [
      ...(dto.materialId ? [dto.materialId] : []),
      ...(Array.isArray(dto.materialIds) ? dto.materialIds : []),
    ];
    const catalog = await this.loadMaterialProfileCatalog(this.prisma);
    const items = ids.map((rawId) => this.resolveSingleMaterialReference(rawId, catalog));
    return {
      items,
      ...(items.length === 1 ? { resolved: items[0] } : {}),
    };
  }

  // ───────────────────────── تنظیمات مهندسی کارگاه و کالیبراسیون ─────────────────────────
  private buildDefaultWorkshopSettingsPayload() {
    return {
      id: null,
      version: 0,
      isActive: false,
      isExperimental: true,
      calibrationStatus: 'DEFAULT' as const,
      calibratedAt: null,
      calibratedById: null,
      calibrationNote: null,
      settingsJson: {
        ...initialWorkshopStandards(),
        isExperimental: true,
      },
      updatedById: null,
      createdAt: null,
      updatedAt: null,
    };
  }

  private async getActiveWorkshopSettingsEntity(
    db: PrismaService | Prisma.TransactionClient = this.prisma,
  ) {
    const anyDb = db as any;
    if (typeof anyDb.workshopEngineeringSettings?.findMany !== 'function') {
      return this.buildDefaultWorkshopSettingsPayload();
    }
    const active = await anyDb.workshopEngineeringSettings.findFirst({
      where: { isActive: true },
      orderBy: { version: 'desc' },
    });
    if (active) return active;
    const latest = await anyDb.workshopEngineeringSettings.findFirst({
      orderBy: { version: 'desc' },
    });
    return latest ?? this.buildDefaultWorkshopSettingsPayload();
  }

  async getWorkshopEngineeringSettings() {
    const anyPrisma = this.prisma as any;
    if (typeof anyPrisma.workshopEngineeringSettings?.findMany !== 'function') {
      return {
        active: this.buildDefaultWorkshopSettingsPayload(),
        versions: [],
      };
    }
    const versions = await anyPrisma.workshopEngineeringSettings.findMany({
      orderBy: { version: 'desc' },
      include: {
        calibratedBy: {
          select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
        },
      },
    });
    const active =
      versions.find((v: any) => v.isActive) ??
      versions[0] ??
      this.buildDefaultWorkshopSettingsPayload();

    return {
      active,
      versions,
    };
  }

  private resetWorkshopStandardsCalibration(standards: WorkshopStandards): Record<string, unknown> {
    const resetRecordStatus = (recordObj: unknown): Record<string, unknown> | undefined => {
      if (!recordObj || typeof recordObj !== 'object') return undefined;
      const next: Record<string, unknown> = {};
      for (const [entryKey, entryVal] of Object.entries(recordObj as Record<string, unknown>)) {
        next[entryKey] =
          entryVal && typeof entryVal === 'object'
            ? { ...(entryVal as Record<string, unknown>), verificationStatus: 'DEFAULT' }
            : entryVal;
      }
      return next;
    };

    const defaultCalStandards: Record<string, { status: 'DEFAULT' }> = {};
    for (const k of CALIBRATION_KEYS) {
      defaultCalStandards[k] = { status: 'DEFAULT' };
    }

    return {
      ...standards,
      ...(standards.sheetLimits ? { sheetLimits: resetRecordStatus(standards.sheetLimits) } : {}),
      ...(standards.cncBedLimits ? { cncBedLimits: resetRecordStatus(standards.cncBedLimits) } : {}),
      ...(standards.vacuumBedLimits
        ? { vacuumBedLimits: resetRecordStatus(standards.vacuumBedLimits) }
        : {}),
      ...(standards.veneerPressLimits
        ? { veneerPressLimits: resetRecordStatus(standards.veneerPressLimits) }
        : {}),
      ...(standards.paintBoothLimits
        ? { paintBoothLimits: resetRecordStatus(standards.paintBoothLimits) }
        : {}),
      ...(standards.materialLimits
        ? { materialLimits: resetRecordStatus(standards.materialLimits) }
        : {}),
      calibration: {
        standards: defaultCalStandards,
      },
    };
  }

  async updateWorkshopEngineeringSettings(
    dto: UpdateWorkshopEngineeringSettingsDto,
    currentUser?: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException(
        'تغییر تنظیمات مهندسی کارگاه فقط برای مدیران مجاز است.',
      );
    }

    if (
      dto.expectedVersion === undefined ||
      dto.expectedVersion === null ||
      typeof dto.expectedVersion !== 'number' ||
      !Number.isInteger(dto.expectedVersion) ||
      dto.expectedVersion < 0
    ) {
      throw new BadRequestException({
        code: 'EXPECTED_VERSION_REQUIRED',
        error: 'EXPECTED_VERSION_REQUIRED',
        message: 'ارسال نسخه مورد انتظار تنظیمات کارگاه (expectedVersion) الزامی است.',
      });
    }

    const parsed = workshopStandardsSchema.safeParse(dto.settingsJson);
    if (!parsed.success) {
      throw new BadRequestException({
        error: 'INVALID_WORKSHOP_STANDARDS',
        message: 'ساختار تنظیمات مهندسی کارگاه معتبر نیست.',
        issues: parsed.error.issues,
      });
    }

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      if (typeof anyTx.$queryRaw === 'function') {
        await anyTx.$queryRaw`SELECT pg_advisory_xact_lock(948271)`;
      }

      const latest = await anyTx.workshopEngineeringSettings.findFirst({
        orderBy: { version: 'desc' },
      });
      const currentVersion = latest?.version ?? 0;
      if (currentVersion !== dto.expectedVersion) {
        throw new ConflictException({
          code: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
          error: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
          message: 'تنظیمات مهندسی کارگاه توسط کاربر دیگری به‌روزرسانی شده است. لطفاً دوباره بارگذاری کنید.',
          currentVersion,
        });
      }
      const nextVersion = currentVersion + 1;

      await anyTx.workshopEngineeringSettings.updateMany({
        where: { isActive: true },
        data: { isActive: false },
      });

      // Saving a new standards version always invalidates physical calibration until re-calibrated.
      const calibrationStatus = 'DEFAULT' as const;
      const isExperimental = true;
      const cleanSettings = this.resetWorkshopStandardsCalibration(parsed.data);

      let created: any;
      try {
        created = await anyTx.workshopEngineeringSettings.create({
          data: {
            version: nextVersion,
            isActive: true,
            isExperimental,
            calibrationStatus,
            calibratedAt: null,
            calibratedById: null,
            calibrationNote: dto.note?.trim() || null,
            settingsJson: {
              ...cleanSettings,
              isExperimental,
              standardsVersion: nextVersion,
            } as unknown as Prisma.InputJsonValue,
            updatedById: actor.userId,
          },
        });
      } catch (err: any) {
        if (err?.code === 'P2002') {
          const racedLatest = await anyTx.workshopEngineeringSettings.findFirst({
            orderBy: { version: 'desc' },
          });
          throw new ConflictException({
            code: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
            error: 'WORKSHOP_SETTINGS_VERSION_CONFLICT',
            message: 'تنظیمات مهندسی کارگاه به صورت هم‌زمان تغییر کرده است. لطفاً دوباره بارگذاری کنید.',
            currentVersion: racedLatest?.version ?? nextVersion,
          });
        }
        throw err;
      }

      const versions = await anyTx.workshopEngineeringSettings.findMany({
        orderBy: { version: 'desc' },
        include: {
          calibratedBy: {
            select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
          },
        },
      });

      return {
        active: created,
        versions,
      };
    });
  }

  private applyCalibrationToSettingsJson(
    rawJson: Record<string, unknown>,
    params: {
      calibrationStatus: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED';
      calibrationNote: string;
      caliperReadingMm?: number;
      target?: string;
      verifiedBy?: string;
      verifiedAtIso: string;
      version: number;
    },
  ): Record<string, unknown> {
    const validKeySet = new Set<string>(CALIBRATION_KEYS);
    const targetKeys =
      params.target && params.target !== 'all' && validKeySet.has(params.target)
        ? [params.target]
        : [...CALIBRATION_KEYS];

    const noteText =
      typeof params.caliperReadingMm === 'number' && Number.isFinite(params.caliperReadingMm)
        ? `${params.calibrationNote} (کولیس: ${params.caliperReadingMm}mm)`
        : params.calibrationNote;

    const meta = {
      status: params.calibrationStatus,
      ...(params.verifiedBy ? { verifiedBy: params.verifiedBy } : {}),
      verifiedAt: params.verifiedAtIso,
      ...(noteText ? { note: noteText } : {}),
    };

    const existingCal =
      rawJson.calibration && typeof rawJson.calibration === 'object'
        ? (rawJson.calibration as { standards?: Record<string, unknown> })
        : {};
    const nextStandards: Record<string, unknown> = {
      ...(existingCal.standards && typeof existingCal.standards === 'object'
        ? existingCal.standards
        : {}),
    };
    for (const k of targetKeys) {
      nextStandards[k] = meta;
    }

    const propagateStatus = (
      recordObj: unknown,
      enabled: boolean,
    ): Record<string, unknown> | undefined => {
      if (!recordObj || typeof recordObj !== 'object') return undefined;
      if (!enabled) return recordObj as Record<string, unknown>;
      const next: Record<string, unknown> = {};
      for (const [entryKey, entryVal] of Object.entries(
        recordObj as Record<string, unknown>,
      )) {
        next[entryKey] =
          entryVal && typeof entryVal === 'object'
            ? { ...(entryVal as Record<string, unknown>), verificationStatus: params.calibrationStatus }
            : entryVal;
      }
      return next;
    };

    const targetSet = new Set(targetKeys);
    const nextSheetLimits = propagateStatus(rawJson.sheetLimits, targetSet.has('sheetLimits'));
    const nextCncBedLimits = propagateStatus(rawJson.cncBedLimits, targetSet.has('cncBedLimits'));
    const nextMaterialLimits = propagateStatus(rawJson.materialLimits, targetSet.has('materialLimits'));

    return {
      ...rawJson,
      ...(nextSheetLimits ? { sheetLimits: nextSheetLimits } : {}),
      ...(nextCncBedLimits ? { cncBedLimits: nextCncBedLimits } : {}),
      ...(nextMaterialLimits ? { materialLimits: nextMaterialLimits } : {}),
      calibration: {
        standards: nextStandards,
      },
      isExperimental: false,
      standardsVersion: params.version,
    };
  }

  async calibrateWorkshopEngineeringSettings(
    dto: CalibrateWorkshopEngineeringSettingsDto,
    currentUser?: any,
  ) {
    const actor = this.extractStudioTemplateActor(currentUser);
    if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
      throw new ForbiddenException(
        'تأیید کالیبراسیون کارگاه فقط برای مدیران مجاز است.',
      );
    }

    const calibrationNote = dto.calibrationNote?.trim();
    if (!calibrationNote) {
      throw new BadRequestException({
        error: 'CALIBRATION_NOTE_REQUIRED',
        message: 'ذکر یادداشت/اندازه‌گیری برای تأیید کالیبراسیون الزامی است.',
      });
    }

    return this.runInTx(async (tx) => {
      const anyTx = tx as any;
      let target = dto.version
        ? await anyTx.workshopEngineeringSettings.findUnique({
            where: { version: dto.version },
          })
        : await anyTx.workshopEngineeringSettings.findFirst({
            where: { isActive: true },
            orderBy: { version: 'desc' },
          });

      if (!target && dto.version) {
        throw new NotFoundException('نسخه تنظیمات کارگاه برای کالیبراسیون یافت نشد.');
      }

      const now = new Date();
      const verifiedAtIso = now.toISOString();
      if (!target) {
        const baseStandards = initialWorkshopStandards() as unknown as Record<string, unknown>;
        const nextJson = this.applyCalibrationToSettingsJson(baseStandards, {
          calibrationStatus: dto.calibrationStatus,
          calibrationNote,
          caliperReadingMm: dto.caliperReadingMm,
          target: dto.target,
          verifiedBy: actor.userId ?? undefined,
          verifiedAtIso,
          version: 1,
        });
        target = await anyTx.workshopEngineeringSettings.create({
          data: {
            version: 1,
            isActive: true,
            isExperimental: false,
            calibrationStatus: dto.calibrationStatus,
            calibratedAt: now,
            calibratedById: actor.userId,
            calibrationNote,
            settingsJson: nextJson as unknown as Prisma.InputJsonValue,
            updatedById: actor.userId,
          },
          include: {
            calibratedBy: {
              select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
            },
          },
        });
        return target;
      }

      const currentJson =
        target.settingsJson && typeof target.settingsJson === 'object'
          ? (target.settingsJson as Record<string, unknown>)
          : (initialWorkshopStandards() as unknown as Record<string, unknown>);
      const nextJson = this.applyCalibrationToSettingsJson(currentJson, {
        calibrationStatus: dto.calibrationStatus,
        calibrationNote,
        caliperReadingMm: dto.caliperReadingMm,
        target: dto.target,
        verifiedBy: actor.userId ?? undefined,
        verifiedAtIso,
        version: target.version,
      });

      const updated = await anyTx.workshopEngineeringSettings.update({
        where: { id: target.id },
        data: {
          calibrationStatus: dto.calibrationStatus,
          calibratedAt: now,
          calibratedById: actor.userId,
          calibrationNote,
          isExperimental: false,
          settingsJson: nextJson as unknown as Prisma.InputJsonValue,
          updatedById: actor.userId,
        },
        include: {
          calibratedBy: {
            select: WoodIndustryService.DRAFT_AUTHOR_SELECT,
          },
        },
      });
      return updated;
    });
  }

  async previewEngineeringSettingsUpgrade(dto: PreviewStandardsUpgradeDto) {
    const parsedDraft = studioDraftSchema.safeParse(dto.studioDraft);
    if (!parsedDraft.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft برای پیش‌نمایش استاندارد معتبر نیست.',
        issues: parsedDraft.error.issues,
      });
    }

    const currentStandards: WorkshopStandards =
      parsedDraft.data.workshopStandards ?? initialWorkshopStandards();

    let targetStandards: WorkshopStandards;
    let targetVersion: number | null = null;
    if (dto.targetStandards) {
      const parsedTarget = workshopStandardsSchema.safeParse(dto.targetStandards);
      if (!parsedTarget.success) {
        throw new BadRequestException({
          error: 'INVALID_WORKSHOP_STANDARDS',
          message: 'استاندارد هدف معتبر نیست.',
          issues: parsedTarget.error.issues,
        });
      }
      targetStandards = parsedTarget.data;
    } else if (dto.targetVersion !== undefined) {
      const anyPrisma = this.prisma as any;
      const row = await anyPrisma.workshopEngineeringSettings.findUnique({
        where: { version: dto.targetVersion },
      });
      if (!row) {
        throw new NotFoundException('نسخه تنظیمات کارگاه یافت نشد.');
      }
      targetVersion = row.version;
      targetStandards = workshopStandardsSchema.parse(row.settingsJson);
    } else {
      const active = await this.getActiveWorkshopSettingsEntity(this.prisma);
      targetVersion = active.version ?? 0;
      targetStandards = workshopStandardsSchema.parse(active.settingsJson);
    }

    const diffs = previewStandardsDiff(currentStandards, targetStandards);
    return {
      currentVersion: currentStandards.standardsVersion ?? 0,
      targetVersion,
      hasChanges: diffs.length > 0,
      diffs,
      targetStandards,
    };
  }

  // ───────────────────────── کامپایل پیش‌نمایش استودیو در سرور (E07) ─────────────────────────
  async compileStudioDraftPreview(dto: StudioCompilePreviewDto) {
    const parsedDraft = studioDraftSchema.safeParse(dto.studioDraft);
    if (!parsedDraft.success) {
      throw new BadRequestException({
        error: 'INVALID_STUDIO_DRAFT',
        message: 'ساختار StudioDraft معتبر نیست.',
        issues: parsedDraft.error.issues,
      });
    }

    const activeSettings = await this.getActiveWorkshopSettingsEntity(this.prisma);
    const shouldUseActive =
      dto.useActiveWorkshopSettings !== false && !parsedDraft.data.workshopStandards;
    const effectiveDraft: StudioDraft = {
      ...parsedDraft.data,
      workshopStandards: shouldUseActive
        ? workshopStandardsSchema.parse(activeSettings.settingsJson)
        : (parsedDraft.data.workshopStandards ?? initialWorkshopStandards()),
    };

    const orderId =
      dto.orderId?.trim() ||
      effectiveDraft.orderId ||
      effectiveDraft.draftId ||
      'studio-preview';

    const plan = compileStudioDraftToOrderPlan(effectiveDraft, {
      orderId,
      revision: dto.revision,
    });

    const catalog = await this.loadMaterialProfileCatalog(this.prisma);
    const materialResolution = plan.bomItems.map((bom) => {
      const res = this.resolveSingleMaterialReference(bom.materialId, catalog);
      return {
        partId: bom.partId,
        partName: bom.partName,
        materialId: bom.materialId,
        mappingStatus: res.mappingStatus,
        resolvedBy: res.resolvedBy,
        productId: res.profile?.productId ?? null,
        isExperimental: res.isExperimental,
      };
    });

    const totalRawSheetAreaSqM = computeBomTotalRawSheetAreaSqM(plan.bomItems);
    const ratePerSqM = dto.experimentalRatePerSqM ?? 0;
    const sheetCostRials = Math.round(totalRawSheetAreaSqM * ratePerSqM);

    return {
      plan,
      materialResolution,
      calibrationStatus: activeSettings.calibrationStatus ?? 'DEFAULT',
      isExperimental: Boolean(activeSettings.isExperimental ?? true),
      pricing: {
        currency: 'IRR',
        ratePerSqM,
        totalRawSheetAreaSqM,
        estimatedMaterialTotal: sheetCostRials,
        isExperimental: true,
      },
    };
  }
}
