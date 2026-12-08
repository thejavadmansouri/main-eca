import {
  ValidateNested,
  IsPositive,
  IsString,
  IsNumber,
  IsOptional,
  IsBoolean,
  IsArray,
  IsInt,
  IsUUID,
  IsIn,
  IsNotEmpty,
  IsObject,
  Matches,
  Max,
  MaxLength,
  Min,
  ArrayMaxSize,
} from 'class-validator';
import { Type } from 'class-transformer';

export class WorkshopServiceRateDto {
  @IsString() @Matches(/\S/) @MaxLength(120)
  name: string;
  @IsString() @Matches(/\S/) @MaxLength(30)
  unit: string;
  @IsNumber() @Min(0)
  amount: number;
}

class CuttingRowDto {
  @IsString()
  partName: string;

  @IsString()
  materialType: string;

  @IsPositive()
  lengthMm: number;

  @IsPositive()
  widthMm: number;

  @IsOptional()
  @IsString()
  grainDirection?: string;

  @IsOptional()
  @IsString()
  edgeL1?: string;

  @IsOptional()
  @IsString()
  edgeL2?: string;

  @IsOptional()
  @IsString()
  edgeW1?: string;

  @IsOptional()
  @IsString()
  edgeW2?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  /** نسخهٔ ثابت شناسنامهٔ طراحی و ساخت همین ردیف */
  @IsOptional()
  @IsObject()
  designSnapshot?: Record<string, unknown>;
}

export class OrderCuttingRowDto extends CuttingRowDto {
  @IsPositive() thicknessMm: number;
  @IsInt() @Min(1) quantity: number;
}

export class AddCuttingItemDto extends CuttingRowDto {
  @IsOptional() @IsPositive() thicknessMm?: number;
  @IsOptional() @IsInt() @Min(1) quantity?: number;
  @IsString()
  productionOrderId: string;
}

export class AddProfileGlassDto {
  @IsString()
  productionOrderId: string;

  @IsString()
  itemType: string; // PROFILE, GLASS, INFILL

  @IsString()
  title: string;

  @IsString()
  dimensions: string;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsOptional()
  @IsString()
  unit?: string;

  @IsOptional()
  @IsString()
  supplierName?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ProcessScanDto {
  @IsString()
  barcode: string;

  @IsString()
  stationCode: string; // SAW, EDGE, CNC, ASSM, PACK

  @IsString()
  operatorName: string;
}

export class CreateInstallationDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsString()
  projectAddress: string;

  @IsString()
  customerName: string;

  @IsString()
  contactPhone: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  installerLead?: string;

  @IsString()
  scheduledDate: string;
}

export class UpdateInstallationStatusDto {
  @IsString()
  status: string; // SCHEDULED, LOADED, IN_TRANSIT, PARTIALLY_DELIVERED, INSTALLING, COMPLETED, CANCELLED

  @IsOptional()
  @IsString()
  completionNotes?: string;

  @IsOptional()
  @IsBoolean()
  customerSignature?: boolean;

  @IsOptional()
  @IsString()
  destination?: string; // PROJECT_ADDRESS, WORKSHOP

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsBoolean()
  requiresInstallation?: boolean;

  @IsOptional()
  items?: {
    partId: string;
    partName: string;
    pieceIndex?: number;
    quantity: number;
    status: 'DELIVERED' | 'SHORTAGE' | 'REJECTED';
    defectReason?: string;
  }[];
}

export class CreateWoodOrderDto {
  @IsOptional()
  @IsString()
  warehouseId?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderCuttingRowDto)
  cuttingRows?: OrderCuttingRowDto[];

  @IsOptional()
  @IsString()
  bomId?: string;

  @IsOptional()
  @IsString()
  crmLeadId?: string;

  @IsOptional()
  @IsString()
  id?: string;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  referrerId?: string;

  @IsOptional()
  @IsString()
  projectOrigin?: string; // DIRECT | COLLABORATOR_REFERRAL

  @IsOptional()
  @IsString()
  deliveryDestination?: string; // WORKSHOP | PROJECT_ADDRESS | NOT_SPECIFIED

  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  projectAddress?: string;

  @IsOptional()
  @IsArray()
  requiredServices?: string[];

  @IsOptional()
  initialMaterials?: any;

  @IsOptional()
  @IsString()
  customerType?: string; // B2B | B2C

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsString()
  endClientName?: string;

  @IsOptional()
  @IsString()
  projectTitle?: string;

  @IsOptional()
  @IsString()
  assignedInstaller?: string;

  @IsOptional()
  @IsString()
  installerPhone?: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  productId?: string;

  @IsOptional()
  @IsNumber()
  targetQuantity?: number;

  @IsOptional()
  @IsNumber()
  priority?: number;

  @IsOptional()
  @IsString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsBoolean()
  sendSms?: boolean;

  @IsOptional()
  @IsArray()
  customRoute?: string[];

  @IsOptional()
  @IsNumber()
  estimatedMinutes?: number;

  @IsOptional()
  @IsNumber()
  totalCost?: number;

  @IsOptional()
  @IsNumber()
  totalMaterialCost?: number;

  @IsOptional()
  @IsNumber()
  totalLaborCost?: number;

  @IsOptional()
  @IsString()
  status?: string; // DRAFT, IN_PROGRESS

  @IsOptional()
  @IsBoolean()
  isProforma?: boolean;
}

export class AdvanceStageDto {
  @IsString()
  stage: string;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateInboundReceiptDto {
  @IsString()
  supplierName: string;

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsString()
  truckPlate?: string;

  @IsOptional()
  @IsString()
  waybillNumber?: string;

  @IsString()
  warehouseId: string;

  @IsOptional()
  @IsNumber()
  itemCount?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  items?: Array<{
    name: string;
    quantity: number;
    unit?: string;
    thicknessMm?: number;
    dimensions?: string;
  }>;
}

export class VerifyInboundReceiptDto {
  @IsString()
  verifiedBy: string;

  @IsString()
  status: 'VERIFIED' | 'REJECTED';

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateProjectMilestoneDto {
  @IsNumber()
  stepNumber: number;

  @IsString()
  title: string;

  @IsNumber()
  percentage: number;

  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  dueStage?: string;

  @IsOptional()
  @IsString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateProjectContractDto {
  @IsString()
  productionOrderId: string;

  @IsNumber()
  totalAmount: number;

  @IsOptional()
  @IsNumber()
  discount?: number;

  @IsOptional()
  @IsNumber()
  tax?: number;

  @IsOptional()
  @IsString()
  terms?: string;

  @IsOptional()
  @IsNumber()
  warrantyMonths?: number;

  @IsOptional()
  @IsArray()
  milestones?: CreateProjectMilestoneDto[];
}

export class RecordProjectPaymentDto {
  @IsString()
  contractId: string;

  @IsOptional()
  @IsString()
  milestoneId?: string;

  @IsNumber()
  amount: number;

  @IsOptional()
  @IsString()
  method?: string; // CASH, CARD_READER, TRANSFER, CHEQUE

  @IsOptional()
  @IsString()
  trackingCode?: string;

  @IsOptional()
  @IsString()
  chequeNumber?: string;

  @IsOptional()
  @IsString()
  chequeDueDate?: string;

  @IsOptional()
  @IsString()
  chequeBank?: string;

  @IsOptional()
  @IsString()
  verifiedBy?: string;

  @IsOptional()
  @IsString()
  targetAccountId?: string;

  @IsOptional()
  @IsString()
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateStageUpdateDto {
  @IsString()
  stationCode: string;

  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsArray()
  photos?: string[];

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsBoolean()
  advanceStage?: boolean;
}

export class ParametricBomDto {
  @IsString()
  unitType: 'BASE_CABINET' | 'WALL_CABINET' | 'TALL_CABINET' | 'WARDROBE' | 'DRAWER_BOX';

  @IsNumber()
  widthMm: number;

  @IsNumber()
  heightMm: number;

  @IsNumber()
  depthMm: number;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsOptional()
  @IsNumber()
  shelfCount?: number;

  @IsOptional()
  @IsNumber()
  doorCount?: number;

  @IsOptional()
  @IsNumber()
  drawerCount?: number;

  @IsOptional()
  @IsString()
  bodyMaterial?: string;

  @IsOptional()
  @IsString()
  doorMaterial?: string;

  @IsOptional()
  @IsNumber()
  edgeThicknessMm?: number;

  @IsOptional()
  @IsNumber()
  unitPriceEstimate?: number;
}

export class SaveCustomerSignatureDto {
  @IsString()
  signatureData: string; // Base64

  @IsOptional()
  @IsString()
  signerName?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateProjectPostDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsString()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  installerName?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsArray()
  photos: string[];
}

export class AddPostCommentDto {
  @IsString()
  author: string;

  @IsOptional()
  @IsString()
  role?: string;

  @IsString()
  text: string;
}

// ───────────────────────── پرتی‌های مفید (Offcuts) ─────────────────────────
export class CreateOffcutDto {
  @IsString()
  @Matches(/\S/)
  materialType: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsOptional()
  @IsIn(['NONE', 'LENGTHWISE', 'WIDTHWISE'])
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

  @IsNumber()
  @Min(0)
  lengthMm: number;

  @IsNumber()
  @Min(0)
  widthMm: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  thicknessMm?: number;

  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @IsOptional()
  @IsString()
  sourceOrderId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  estimatedValue?: number;

  @IsOptional()
  @IsString()
  barcode?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

/**
 * مشخصات قطعه‌ای که پرتی برای آن پیشنهاد/تایید می‌شود.
 * سرور همین مشخصات را هنگام مصرف دوباره اعتبارسنجی می‌کند تا صرفاً
 * اتکا به پیشنهاد خواندنی کلاینت کافی نباشد.
 */
export class OffcutPartRequirementDto {
  @IsOptional()
  @IsString()
  cuttingListItemId?: string;

  @IsOptional()
  @IsString()
  partName?: string;

  @IsOptional()
  @IsString()
  materialType?: string;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsIn(['NONE', 'LENGTHWISE', 'WIDTHWISE'])
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

  @IsOptional()
  @IsNumber()
  @Min(0)
  thicknessMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lengthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  clearanceMm?: number;
}

export class ConsumeOffcutDto {
  /** بارکد دقیق چاپ‌شده روی لیبل فیزیکی؛ اسکن یا تایپ دستی اجباری است. */
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  barcode: string;

  @IsString()
  @IsNotEmpty()
  consumedInOrderId: string;

  /** شناسه ردیف لیست برش برای اعتبارسنجی جنس/رنگ/رگه/ضخامت/ابعاد/کلیرنس. */
  @IsOptional()
  @IsString()
  cuttingListItemId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => OffcutPartRequirementDto)
  part?: OffcutPartRequirementDto;

  // فیلدهای مسطح برای کلاینت‌های ساده‌تر/آفلاین
  @IsOptional()
  @IsString()
  materialType?: string;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsIn(['NONE', 'LENGTHWISE', 'WIDTHWISE'])
  grainDirection?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

  @IsOptional()
  @IsNumber()
  @Min(0)
  thicknessMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  lengthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  widthMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  clearanceMm?: number;

  /** کلید idempotency برای retry امن؛ تکرار همان کلید هزینه را دوباره کسر نمی‌کند. */
  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  consumedBy?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ClaimOffcutDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/\S/)
  barcode: string;

  @IsString()
  @IsNotEmpty()
  consumedInOrderId: string;

  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  claimedBy?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class OffcutSuggestionQueryDto {
  @IsOptional()
  @IsString()
  orderId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  clearanceMm?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxSuggestions?: number;
}

// ───────────────────────── اتاق رنگ و فرمول ترکیب (Paint Mixing) ─────────────────────────
export class CalculatePaintRecipeDto {
  @IsString()
  coatingType: 'POLYURETHANE' | 'POLYESTER' | 'SEALER_CLEAR' | 'STAIN';

  @IsNumber()
  surfaceAreaSqM: number;

  @IsOptional()
  @IsNumber()
  coatsCount?: number;
}

export class CreatePaintBatchDto {
  @IsString()
  productionOrderId: string;

  @IsString()
  coatingType: string;

  @IsString()
  colorCode: string;

  @IsNumber()
  surfaceAreaSqM: number;

  @IsOptional()
  @IsNumber()
  coatsCount?: number;

  @IsNumber()
  baseWeightGrams: number;

  @IsNumber()
  hardenerWeightGrams: number;

  @IsNumber()
  thinnerWeightGrams: number;

  @IsOptional()
  @IsNumber()
  actualWeightGrams?: number;

  @IsOptional()
  @IsNumber()
  curingMinutes?: number;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  requestId?: string;

  @IsOptional()
  @IsString()
  warehouseId?: string;

  @IsOptional()
  @IsString()
  baseProductId?: string;

  @IsOptional()
  @IsString()
  baseLocationId?: string;

  @IsOptional()
  @IsString()
  baseLotId?: string;

  @IsOptional()
  @IsString()
  hardenerProductId?: string;

  @IsOptional()
  @IsString()
  hardenerLocationId?: string;

  @IsOptional()
  @IsString()
  hardenerLotId?: string;

  @IsOptional()
  @IsString()
  thinnerProductId?: string;

  @IsOptional()
  @IsString()
  thinnerLocationId?: string;

  @IsOptional()
  @IsString()
  thinnerLotId?: string;

  @IsOptional()
  @IsNumber()
  actualBaseGrams?: number;

  @IsOptional()
  @IsNumber()
  actualHardenerGrams?: number;

  @IsOptional()
  @IsNumber()
  actualThinnerGrams?: number;

  @IsOptional()
  @IsString()
  scaleSource?: string;

  @IsOptional()
  @IsNumber()
  potLifeMinutes?: number;
}

// ───────────────────────── ابزارآلات و تیغه‌ها / پرونده (Tool Wear & Dossier) ─────────────────────────
export const WORKSHOP_TOOL_TYPES = [
  'MAIN_SAW',
  'SCORER_SAW',
  'CNC_BIT',
  'ROUTER_BIT',
] as const;
export const WORKSHOP_TOOL_UNITS = ['METERS', 'HOURS'] as const;
export const WORKSHOP_TOOL_STATUSES = [
  'ACTIVE',
  'NEEDS_SHARPENING',
  'IN_SHARPENING',
  'RETIRED',
] as const;
export const TOOL_EVENT_TYPES = [
  'CREATED',
  'USAGE',
  'SENT_TO_SHARPENING',
  'RETURNED_FROM_SHARPENING',
  'REPAIR',
  'BREAKDOWN',
  'ASSIGNED',
  'RELEASED',
  'STATUS_CHANGE',
  'NOTE',
] as const;

export class CreateWorkshopToolDto {
  @IsString() @Matches(/\S/) @MaxLength(60)
  code: string;

  @IsString() @Matches(/\S/) @MaxLength(200)
  name: string;

  @IsIn(WORKSHOP_TOOL_TYPES)
  toolType: 'MAIN_SAW' | 'SCORER_SAW' | 'CNC_BIT' | 'ROUTER_BIT';

  @IsOptional()
  @IsString() @MaxLength(120)
  machineName?: string;

  @IsOptional()
  @IsNumber() @Min(0.01)
  maxThreshold?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  // ── پرونده (شناسنامه) ──
  @IsOptional()
  @IsIn(WORKSHOP_TOOL_UNITS)
  unit?: 'METERS' | 'HOURS';

  @IsOptional()
  @IsString() @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  barcode?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  brand?: string;

  @IsOptional()
  @IsString() @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  supplier?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  purchasePrice?: number;

  /** ISO-8601 تاریخ خرید */
  @IsOptional()
  @IsString()
  purchaseDate?: string;

  @IsOptional()
  @IsUUID()
  assignedToEmployeeId?: string;
}

export class UpdateWorkshopToolDto {
  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(60)
  code?: string;

  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsIn(WORKSHOP_TOOL_TYPES)
  toolType?: 'MAIN_SAW' | 'SCORER_SAW' | 'CNC_BIT' | 'ROUTER_BIT';

  @IsOptional()
  @IsString() @MaxLength(120)
  machineName?: string;

  @IsOptional()
  @IsNumber() @Min(0.01)
  maxThreshold?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsIn(WORKSHOP_TOOL_STATUSES)
  status?: 'ACTIVE' | 'NEEDS_SHARPENING' | 'IN_SHARPENING' | 'RETIRED';

  @IsOptional()
  @IsIn(WORKSHOP_TOOL_UNITS)
  unit?: 'METERS' | 'HOURS';

  @IsOptional()
  @IsString() @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  barcode?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  brand?: string;

  @IsOptional()
  @IsString() @MaxLength(60)
  category?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  supplier?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  purchasePrice?: number;

  @IsOptional()
  @IsString()
  purchaseDate?: string;

  @IsOptional()
  @IsUUID()
  assignedToEmployeeId?: string;

  /** با true، تحویل ابزار به پرسنل آزاد می‌شود (RELEASED) */
  @IsOptional()
  @IsBoolean()
  releaseAssignment?: boolean;
}

export class RecordToolUsageDto {
  // کنتور کارکرد فقط جلو می‌رود — مقدار منفی/صفر سمت سرور هم رد می‌شود.
  @IsNumber() @Min(0.01)
  addedMetersOrHours: number;

  /**
   * سفارشِ مرتبط (وقتی کارکرد از خط تولید برای یک سفارش ثبت می‌شود) —
   * کد سفارش در تاریخچهٔ رویداد ثبت می‌شود.
   */
  @IsOptional()
  @IsUUID()
  productionOrderId?: string;
}

export class SharpenToolDto {
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CreateToolEventDto {
  @IsIn(TOOL_EVENT_TYPES)
  type:
    | 'CREATED'
    | 'USAGE'
    | 'SENT_TO_SHARPENING'
    | 'RETURNED_FROM_SHARPENING'
    | 'REPAIR'
    | 'BREAKDOWN'
    | 'ASSIGNED'
    | 'RELEASED'
    | 'STATUS_CHANGE'
    | 'NOTE';

  @IsOptional()
  @IsNumber() @Min(0)
  amount?: number;

  /** هزینهٔ مالی رویداد (قطعه، تعمیر، سرویس) — ریال */
  @IsOptional()
  @IsNumber() @Min(0)
  cost?: number;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

// ── دستگاه‌ها و ماشین‌آلات کارگاهی + سرویس دوره‌ای (Machine Dossier) ──
export const MACHINE_STATUSES = ['ACTIVE', 'DOWN', 'MAINTENANCE', 'RETIRED'] as const;
export const MACHINE_USAGE_UNITS = ['HOURS', 'METERS'] as const;
export const MACHINE_SERVICE_INTERVALS = ['USAGE', 'DAYS'] as const;
export const MACHINE_SERVICE_KINDS = [
  'LUBRICATION',
  'INSPECTION',
  'CALIBRATION',
  'PARTS',
  'CLEANING',
  'OTHER',
] as const;
export const MACHINE_EVENT_TYPES = [
  'CREATED',
  'USAGE',
  'SERVICE_DONE',
  'STATUS_CHANGE',
  'BREAKDOWN',
  'WORK_ORDER',
  'NOTE',
] as const;

export class CreateMachineDto {
  @IsString() @Matches(/\S/) @MaxLength(60)
  code: string;

  @IsString() @Matches(/\S/) @MaxLength(200)
  name: string;

  /** ایستگاه مستقر: SAW | EDGE | CNC | ASSM | PACK | PAINT | INST | ... */
  @IsOptional()
  @IsString() @MaxLength(30)
  stationCode?: string;

  @IsOptional()
  @IsIn(MACHINE_STATUSES)
  status?: 'ACTIVE' | 'DOWN' | 'MAINTENANCE' | 'RETIRED';

  @IsOptional()
  @IsString() @MaxLength(120)
  brand?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  supplier?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  purchasePrice?: number;

  /** ISO-8601 */
  @IsOptional()
  @IsString()
  purchaseDate?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  currentUsage?: number;

  @IsOptional()
  @IsIn(MACHINE_USAGE_UNITS)
  usageUnit?: 'HOURS' | 'METERS';

  @IsOptional()
  @IsString() @MaxLength(2000)
  notes?: string;

  /** تیغ‌های موجود که می‌خواهی روی همین دستگاه نصب شوند */
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  toolIds?: string[];
}

export class UpdateMachineDto {
  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(60)
  code?: string;

  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString() @MaxLength(30)
  stationCode?: string;

  @IsOptional()
  @IsIn(MACHINE_STATUSES)
  status?: 'ACTIVE' | 'DOWN' | 'MAINTENANCE' | 'RETIRED';

  @IsOptional()
  @IsString() @MaxLength(120)
  brand?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  serialNumber?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  location?: string;

  @IsOptional()
  @IsString() @MaxLength(120)
  supplier?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  purchasePrice?: number;

  @IsOptional()
  @IsString()
  purchaseDate?: string;

  @IsOptional()
  @IsNumber() @Min(0.01)
  addUsage?: number;

  @IsOptional()
  @IsIn(MACHINE_USAGE_UNITS)
  usageUnit?: 'HOURS' | 'METERS';

  @IsOptional()
  @IsString() @MaxLength(2000)
  notes?: string;
}

export class CreateMachineServicePlanDto {
  @IsString() @Matches(/\S/) @MaxLength(200)
  title: string;

  @IsIn(MACHINE_SERVICE_KINDS)
  kind:
    | 'LUBRICATION'
    | 'INSPECTION'
    | 'CALIBRATION'
    | 'PARTS'
    | 'CLEANING'
    | 'OTHER';

  @IsIn(MACHINE_SERVICE_INTERVALS)
  intervalType: 'USAGE' | 'DAYS';

  @IsNumber() @Min(0.01)
  intervalAmount: number;

  /** مراحل چک‌لیست سرویس — حداکثر ۲۰ مرحله */
  @IsOptional()
  @IsArray() @ArrayMaxSize(20)
  @IsString({ each: true })
  checklist?: string[];

  @IsOptional()
  @IsUUID()
  responsibleId?: string;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

export class UpdateMachineServicePlanDto {
  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsIn(MACHINE_SERVICE_KINDS)
  kind?:
    | 'LUBRICATION'
    | 'INSPECTION'
    | 'CALIBRATION'
    | 'PARTS'
    | 'CLEANING'
    | 'OTHER';

  @IsOptional()
  @IsIn(MACHINE_SERVICE_INTERVALS)
  intervalType?: 'USAGE' | 'DAYS';

  @IsOptional()
  @IsNumber() @Min(0.01)
  intervalAmount?: number;

  @IsOptional()
  @IsArray() @ArrayMaxSize(20)
  @IsString({ each: true })
  checklist?: string[];

  @IsOptional()
  @IsUUID()
  responsibleId?: string;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CompleteMachineServiceDto {
  @IsOptional()
  @IsNumber() @Min(0)
  cost?: number;

  @IsOptional()
  @IsString() @MaxLength(200)
  technician?: string;

  @IsOptional()
  @IsString() @MaxLength(2000)
  note?: string;

  /** ایندکس‌های تیک‌خوردهٔ چک‌لیست (۰ مبنا) — اگر ندهید همه تیک می‌خورد */
  @IsOptional()
  @IsArray() @ArrayMaxSize(20)
  @IsInt({ each: true }) @Min(0, { each: true })
  checkedSteps?: number[];

  /** شناسهٔ عکس آپلودشدهٔ لحظهٔ سرویس (اختیاری) */
  @IsOptional()
  @IsUUID()
  photoAssetId?: string;

  /** ثبت رویداد خرابی همزمان با سرویس (BREAKDOWN) */
  @IsOptional()
  @IsBoolean()
  isBreakdown?: boolean;

  /** روغن/قطعات مصرفی از انبار — از موجودی کم و در سابقهٔ سرویس ثبت می‌شود */
  @IsOptional()
  @IsArray() @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ServicePartDto)
  parts?: ServicePartDto[];
}

export class ServicePartDto {
  @IsUUID()
  productId: string;

  @IsInt() @Min(1)
  quantity: number;

  /** هزینهٔ کل این قلم (ریال) — اگر ندهید صفر ثبت می‌شود */
  @IsOptional()
  @IsNumber() @Min(0)
  cost?: number;
}

export class CreateMachineEventDto {
  @IsIn(MACHINE_EVENT_TYPES)
  type: 'CREATED' | 'USAGE' | 'SERVICE_DONE' | 'STATUS_CHANGE' | 'BREAKDOWN' | 'WORK_ORDER' | 'NOTE';

  @IsOptional()
  @IsNumber() @Min(0)
  amount?: number;

  @IsOptional()
  @IsNumber() @Min(0)
  cost?: number;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

// ── دستور کار تعمیرات (Work Order) ──
export const WORK_ORDER_STATUSES = ['OPEN', 'IN_PROGRESS', 'BLOCKED', 'DONE', 'CANCELED'] as const;
export const WORK_ORDER_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export const WORK_ORDER_SOURCES = ['BREAKDOWN', 'PM_DUE', 'MANUAL', 'INSPECTION'] as const;

export class CreateWorkOrderDto {
  @IsString() @Matches(/\S/) @MaxLength(200)
  title: string;

  @IsOptional()
  @IsIn(WORK_ORDER_PRIORITIES)
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

  @IsOptional()
  @IsIn(WORK_ORDER_SOURCES)
  sourceType?: 'BREAKDOWN' | 'PM_DUE' | 'MANUAL' | 'INSPECTION';

  @IsOptional()
  @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  /** ISO-8601 مهلت انجام */
  @IsOptional()
  @IsString()
  dueDate?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  downtimeMinutes?: number;
}

export class UpdateWorkOrderDto {
  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsIn(WORK_ORDER_STATUSES)
  status?: 'OPEN' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE' | 'CANCELED';

  @IsOptional()
  @IsIn(WORK_ORDER_PRIORITIES)
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

  @IsOptional()
  @IsString() @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsUUID()
  assigneeId?: string;

  @IsOptional()
  @IsString()
  dueDate?: string;

  /** هنگام بستن: زمان توقف دستگاه (دقیقه) */
  @IsOptional()
  @IsNumber() @Min(0)
  downtimeMinutes?: number;

  /** هنگام بستن: هزینهٔ نهایی (ریال) */
  @IsOptional()
  @IsNumber() @Min(0)
  cost?: number;

  @IsOptional()
  @IsString() @MaxLength(2000)
  closingNote?: string;
}

export class RecordMachineUsageDto {
  @IsNumber() @Min(0.01)
  addedHoursOrMeters: number;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

// ── تحویل / پس‌گرفتن ابزار از پرسنل (Check-out / Check-in) ──
export class AssignToolDto {
  @IsUUID()
  employeeId: string;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

export class ReleaseToolDto {
  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

// ── نگهداری پیشگیرانهٔ ابزار (Preventive Maintenance) ──
export const TOOL_MAINTENANCE_INTERVALS = ['USAGE', 'DAYS'] as const;

export class CreateToolMaintenanceDto {
  @IsString() @Matches(/\S/) @MaxLength(200)
  title: string;

  @IsIn(MACHINE_SERVICE_INTERVALS)
  intervalType: 'USAGE' | 'DAYS';

  @IsNumber() @Min(0.01)
  intervalAmount: number;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

export class UpdateToolMaintenanceDto {
  @IsOptional()
  @IsString() @Matches(/\S/) @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsIn(MACHINE_SERVICE_INTERVALS)
  intervalType?: 'USAGE' | 'DAYS';

  @IsOptional()
  @IsNumber() @Min(0.01)
  intervalAmount?: number;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

// ───────────────────────── تخمین هوشمند، تطبیق پرتی و بهینه‌سازی متریال ─────────────────────────
export class EstimatorPartItemDto {
  @IsOptional()
  @IsString()
  id?: string;

  @IsString()
  name: string;

  @IsString()
  materialType: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsNumber()
  lengthMm: number;

  @IsNumber()
  widthMm: number;

  @IsOptional()
  @IsNumber()
  thicknessMm?: number;

  @IsOptional()
  @IsNumber()
  quantity?: number;

  @IsOptional()
  @IsNumber()
  pvcEdgesCount?: number;

  @IsOptional()
  @IsString()
  grainDirection?: string; // LENGTHWISE, WIDTHWISE, NONE
}

export class SmartMaterialEstimateDto {
  @IsArray()
  parts: EstimatorPartItemDto[];

  @IsOptional()
  @IsNumber()
  sheetLengthMm?: number;

  @IsOptional()
  @IsNumber()
  sheetWidthMm?: number;

  @IsOptional()
  @IsNumber()
  sheetPriceRials?: number;

  @IsOptional()
  @IsNumber()
  cutPricePerSheet?: number;

  @IsOptional()
  @IsNumber()
  pvcPricePerMeter?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  clearanceMm?: number;

  @IsOptional()
  @IsString()
  customerId?: string;
}

export class CreateWorkstationDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  hourlyRate?: number;

  @IsOptional()
  @IsNumber()
  capacityMinutesPerDay?: number;

  @IsOptional()
  @IsString()
  assignedUserId?: string | null;

  @IsOptional()
  @IsString()
  assignedUserName?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  requiresInspection?: boolean;
}

export class UpdateWorkstationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsNumber()
  hourlyRate?: number;

  @IsOptional()
  @IsNumber()
  capacityMinutesPerDay?: number;

  @IsOptional()
  @IsString()
  assignedUserId?: string | null;

  @IsOptional()
  @IsString()
  assignedUserName?: string;

  @IsOptional()
  @IsString()
  color?: string;

  @IsOptional()
  @IsString()
  icon?: string;

  @IsOptional()
  @IsNumber()
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresInspection?: boolean;

  @IsOptional()
  @IsString()
  status?: string;
}

export class UpdateOrderRouteDto {
  @IsArray()
  customRoute: string[];

  @IsOptional()
  @IsNumber()
  estimatedMinutes?: number;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  expectedUpdatedAt?: string;

  @IsOptional()
  @IsArray()
  expectedRoute?: string[];

  @IsOptional()
  @IsString()
  transferDestinationStationCode?: string;

  @IsOptional()
  @IsString()
  transferReason?: string;
}

export class StationHandoverDto {
  @IsString()
  productionOrderId: string;

  @IsOptional()
  @IsString()
  partId?: string;

  @IsOptional()
  @IsNumber()
  pieceIndex?: number;

  @IsString()
  fromStationCode: string;

  @IsString()
  toStationCode: string;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  defectReason?: string;

  @IsOptional()
  @IsString()
  defectNotes?: string;

  @IsOptional()
  @IsString()
  disposition?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;
}

export class ReprintPartBarcodeDto {
  @IsOptional()
  @IsUUID()
  requestId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  pieceIndex?: number;

  @IsOptional()
  @IsIn(['ISSUE', 'REPRINT'])
  action?: 'ISSUE' | 'REPRINT';

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  printedBy?: string;
}

export class CreateDesignerOrderDto {
  @IsOptional()
  @IsString()
  designerName?: string;

  @IsOptional()
  @IsString()
  designerPhone?: string;

  @IsOptional()
  @IsString()
  designerStudio?: string;

  @IsOptional()
  @IsString()
  clientName?: string;

  @IsOptional()
  @IsString()
  clientPhone?: string;

  @IsOptional()
  @IsString()
  projectTitle?: string;

  @IsOptional()
  @IsString()
  productType?: string; // CABINET, DOOR, CLOSET, DESK, CUSTOM

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsArray()
  units?: Array<{
    name: string;
    lengthMm: number;
    widthMm: number;
    count: number;
  }>;

  /** لیست برش کامل قطعه‌به‌قطعه (نوار لبه، رگه، ضخامت، یراق، مسیر تولید) */
  @IsOptional()
  @IsArray()
  parts?: Array<{
    name: string;
    unitName?: string;
    lengthMm: number;
    widthMm: number;
    thicknessMm?: number;
    quantity?: number;
    materialType?: string;
    grainDirection?: string;
    edgeL1?: string;
    edgeL2?: string;
    edgeW1?: string;
    edgeW2?: string;
    notes?: string;
    hardware?: Record<string, unknown>;
    productionRoute?: string[];
  }>;

  @IsOptional()
  @IsString()
  notes?: string;

  @IsOptional()
  @IsString()
  renderUrl?: string;

  @IsOptional()
  @IsNumber()
  estimatedBudget?: number;

  @IsOptional()
  @IsNumber()
  budgetTomans?: number;
}

export class PromoteDesignerOrderDto {
  /** جنس پیش‌فرض قطعات (طراحی آنلاین جنس ندارد) */
  @IsOptional()
  @IsString()
  materialType?: string;

  /** ضخامت پیش‌فرض قطعات به میلی‌متر */
  @IsOptional()
  @IsNumber()
  @Min(1)
  thicknessMm?: number;
}

export class FinishPackingDto {
  @IsString() stationCode: string;
  @IsArray() @IsString({ each: true }) packedPieces: string[];
}
