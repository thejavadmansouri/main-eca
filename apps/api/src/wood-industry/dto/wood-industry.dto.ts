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
  ArrayMinSize,
  ArrayMaxSize,
} from 'class-validator';
import { ValidateIf } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CALIBRATION_KEYS } from '@warehouse-os/wood-engine';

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

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customWorkflowSteps?: string[];

  @IsOptional()
  @IsBoolean()
  isCnc?: boolean;

  @IsOptional()
  @IsBoolean()
  requiresCnc?: boolean;

  @IsOptional()
  @IsBoolean()
  cncBoring?: boolean;

  @IsOptional()
  @IsString()
  doorPattern?: string;

  @IsOptional()
  @IsString()
  styleId?: string;

  @IsOptional()
  @IsString()
  patternId?: string;

  @IsOptional()
  @IsBoolean()
  hasBackGroove?: boolean;

  @IsOptional()
  @IsBoolean()
  hasGlassRebate?: boolean;

  @IsOptional()
  @IsBoolean()
  hasMiter45?: boolean;

  @IsOptional()
  @IsBoolean()
  isCurved?: boolean;

  @IsOptional()
  @IsArray()
  cncOps?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  holes?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  grooves?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  pockets?: Record<string, unknown>[];

  @IsOptional()
  @IsArray()
  cutouts?: Record<string, unknown>[];

  @IsOptional()
  @IsString()
  edgeTop?: string;

  @IsOptional()
  @IsString()
  edgeBottom?: string;

  @IsOptional()
  @IsString()
  edgeLeft?: string;

  @IsOptional()
  @IsString()
  edgeRight?: string;

  @IsOptional()
  edges?: unknown;

  @IsOptional()
  pvc?: unknown;

  @IsOptional()
  @IsString()
  itemKind?: string;

  @IsOptional()
  @IsString()
  doorModelCode?: string;

  @IsOptional()
  @IsString()
  ralCode?: string;

  @IsOptional()
  @IsString()
  ralNameFa?: string;

  @IsOptional()
  @IsString()
  colorHex?: string;

  @IsOptional()
  @IsString()
  colorAssignMode?: string;

  @IsOptional()
  @IsString()
  hingeSide?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  hingeCount?: number;

  @IsOptional()
  @IsBoolean()
  hasHingeHoles?: boolean;

  @IsOptional()
  @IsString()
  steelStrip?: string;

  @IsOptional()
  @IsString()
  liner?: string;

  @IsOptional()
  @IsString()
  miter?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  cncOversizeMm?: number;

  @IsOptional()
  @IsObject()
  doorControlSpecs?: Record<string, unknown>;

  @IsOptional()
  @IsIn(['COMPONENT', 'SUB_ASSEMBLY'])
  partKind?: 'COMPONENT' | 'SUB_ASSEMBLY';

  @IsOptional()
  @IsIn(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE'])
  materialRole?: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';

  @IsOptional()
  @IsBoolean()
  sheetNestable?: boolean;

  @IsOptional()
  @IsBoolean()
  materialCostExempt?: boolean;

  @IsOptional()
  @IsString()
  replacesPieceBarcode?: string;

  @IsOptional()
  @IsObject()
  assemblySpec?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  partIdKey?: string;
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
  @IsOptional()
  @IsString()
  requestId?: string;
  @IsString()
  barcode: string;

  @IsString()
  stationCode: string; // SAW, EDGE, CNC, ASSM, PACK

  @IsOptional()
  @IsString()
  operatorName?: string;

  /** دستگاه مشخصی که این اسکن روی آن انجام شده است (اختیاری؛ در غیر این صورت روی دستگاه‌های فعال ایستگاه تقسیم می‌شود) */
  @IsOptional()
  @IsUUID()
  machineId?: string;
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

export const INSTALLATION_STATUSES = [
  'SCHEDULED', 'LOADED', 'IN_TRANSIT', 'PARTIALLY_DELIVERED', 'INSTALLING',
  'DISPATCHED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED',
] as const;
export class UpdateInstallationStatusDto {
  @IsIn(INSTALLATION_STATUSES)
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

  @IsOptional()
  @IsUUID()
  clientRequestId?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  salePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositRequired?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  validityDays?: number;

  @IsOptional()
  @IsString()
  referrerName?: string;

  @IsOptional()
  @IsString()
  referrerPhone?: string;

  @IsOptional()
  @IsString()
  productType?: string;

  @IsOptional()
  @IsIn(['NONE', 'WORKSHOP', 'ON_SITE'])
  hardwareScope?: 'NONE' | 'WORKSHOP' | 'ON_SITE';

  @IsOptional()
  @IsObject()
  engineSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  engineSchemaVersion?: number;
}

export class AdvanceStageDto {
  @IsString()
  stage: string;

  @IsOptional()
  @IsString()
  reason?: string;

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
  @IsNumber()
  @Min(0)
  nominalThicknessMm?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  measuredThicknessMm?: number;

  @IsOptional()
  @IsIn(['UNVERIFIED', 'NOMINAL_ONLY', 'CALIPER_VERIFIED'])
  measurementStatus?: 'UNVERIFIED' | 'NOMINAL_ONLY' | 'CALIPER_VERIFIED';

  @IsOptional()
  @IsBoolean()
  isBendable?: boolean;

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
  @IsIn(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE'])
  role?: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';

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
  thicknessToleranceMm?: number;

  @IsOptional()
  @IsBoolean()
  requireCaliperVerified?: boolean;

  @IsOptional()
  @IsBoolean()
  requireBendable?: boolean;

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

  @IsOptional()
  @IsIn(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE'])
  role?: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';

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
  thicknessToleranceMm?: number;

  @IsOptional()
  @IsBoolean()
  requireCaliperVerified?: boolean;

  @IsOptional()
  @IsBoolean()
  requireBendable?: boolean;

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

  @IsOptional()
  @IsIn(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE'])
  role?: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';

  @IsOptional()
  @IsBoolean()
  requireCaliperVerified?: boolean;
}

export class UpdateOffcutMeasurementDto {
  @IsOptional()
  @IsNumber()
  @Min(0)
  nominalThicknessMm?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  measuredThicknessMm?: number | null;

  @IsOptional()
  @IsIn(['UNVERIFIED', 'NOMINAL_ONLY', 'CALIPER_VERIFIED'])
  measurementStatus?: 'UNVERIFIED' | 'NOMINAL_ONLY' | 'CALIPER_VERIFIED';

  @IsOptional()
  @IsBoolean()
  isBendable?: boolean;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsOptional()
  @IsString()
  notes?: string;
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

  @IsOptional()
  @IsBoolean()
  autoPrintLabel?: boolean;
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
  @IsString()
  machineId?: string | null;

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
  @IsString()
  machineId?: string | null;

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

  /** نرخ کارکرد دستگاه (متر بر ساعت) برای تبدیل خودکار متراژ ایستگاه به ساعت کاری */
  @IsOptional()
  @IsNumber() @Min(0.1) @Max(10000)
  metersPerHour?: number;

  @IsOptional()
  @IsString() @MaxLength(2000)
  notes?: string;

  /** تیغ‌های موجود که می‌خواهی روی همین دستگاه نصب شوند */
  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  toolIds?: string[];

  @IsOptional()
  @IsUUID()
  workstationId?: string;

  @IsOptional()
  @IsBoolean()
  hasOwnWorkstation?: boolean;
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
  @IsUUID()
  workstationId?: string | null;

  @IsOptional()
  @IsBoolean()
  hasOwnWorkstation?: boolean;

  @IsOptional()
  @IsIn(MACHINE_USAGE_UNITS)
  usageUnit?: 'HOURS' | 'METERS';

  /** نرخ کارکرد دستگاه (متر بر ساعت) — ارسال null نرخ را به پیش‌فرض ایستگاه برمی‌گرداند */
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsNumber() @Min(0.1) @Max(10000)
  metersPerHour?: number | null;

  @IsOptional()
  @IsString() @MaxLength(2000)
  notes?: string;
}

export class PartToReplaceDto {
  @IsString() @Matches(/\S/) @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString() @MaxLength(80)
  partCode?: string;

  @IsNumber() @Min(1)
  quantity: number;
}

export class ToggleMachineWorkstationDto {
  @IsBoolean()
  enabled: boolean;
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
  @IsString() @MaxLength(300)
  oilSpec?: string;

  @IsOptional()
  @IsArray() @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PartToReplaceDto)
  partsToReplace?: PartToReplaceDto[];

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
  @IsString() @MaxLength(300)
  oilSpec?: string;

  @IsOptional()
  @IsArray() @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PartToReplaceDto)
  partsToReplace?: PartToReplaceDto[];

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

  @IsOptional()
  @IsIn(['COMPONENT', 'SUB_ASSEMBLY'])
  partKind?: 'COMPONENT' | 'SUB_ASSEMBLY';

  @IsOptional()
  @IsIn(['VISIBLE_FACADE', 'HIDDEN_SUBSTRUCTURE', 'LAMINATION_CORE'])
  materialRole?: 'VISIBLE_FACADE' | 'HIDDEN_SUBSTRUCTURE' | 'LAMINATION_CORE';

  @IsOptional()
  @IsBoolean()
  sheetNestable?: boolean;

  @IsOptional()
  @IsBoolean()
  materialCostExempt?: boolean;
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

export class WorkstationTeamMemberDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(80)
  userId: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  roleTitle?: string;

  @IsOptional()
  @IsIn(['LEAD', 'HELPER'])
  role?: 'LEAD' | 'HELPER';

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  defaultSharePercent?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateWorkstationTeamDto {
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkstationTeamMemberDto)
  teamMembers: WorkstationTeamMemberDto[];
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
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkstationTeamMemberDto)
  teamMembers?: WorkstationTeamMemberDto[];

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

  @IsOptional()
  @IsBoolean()
  isDedicatedMachineStation?: boolean;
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
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkstationTeamMemberDto)
  teamMembers?: WorkstationTeamMemberDto[];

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
  @IsBoolean()
  isDedicatedMachineStation?: boolean;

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
  @IsOptional()
  @IsString()
  requestId?: string;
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

  @IsOptional()
  @IsString()
  toStationCode?: string;

  @IsOptional()
  @IsBoolean()
  autoRoute?: boolean;

  @IsOptional()
  @IsString()
  operatorName?: string;

  /** دستگاه مشخصی که این قطعه روی آن پردازش شده است */
  @IsOptional()
  @IsUUID()
  machineId?: string;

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

  @IsOptional()
  @IsString()
  parentPieceBarcode?: string;

  @IsOptional()
  @IsString()
  slotId?: string;

  @IsOptional()
  @IsIn(['STRICT_SLOT_BINDING', 'DYNAMIC_POOL_BINDING'])
  bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';
}

export class StationBatchReviewPieceDto {
  @IsString()
  @IsNotEmpty()
  partId: string;

  @IsInt()
  @Min(1)
  pieceIndex: number;
}

export class StationBatchReviewDto {
  @IsOptional()
  @IsString()
  requestId?: string;
  @IsString()
  @IsNotEmpty()
  currentStationCode: string;

  @IsIn(['APPROVE_ALL', 'APPROVE_SELECTED', 'REJECT_SELECTED'])
  action: 'APPROVE_ALL' | 'APPROVE_SELECTED' | 'REJECT_SELECTED';

  @IsOptional()
  @IsString()
  targetPreviousStationCode?: string;

  @IsOptional()
  @IsString()
  defectReason?: string;

  @IsOptional()
  @IsString()
  defectNotes?: string;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsBoolean()
  isEdit?: boolean;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StationBatchReviewPieceDto)
  approvedPieces?: StationBatchReviewPieceDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StationBatchReviewPieceDto)
  pieces?: StationBatchReviewPieceDto[];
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
    designSnapshot?: Record<string, unknown>;
    cncOps?: Array<Record<string, unknown>>;
    templateCode?: string;
    templateVersion?: string;
    partKey?: string;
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

  @IsOptional()
  @IsIn(['RIAL', 'TOMAN'])
  currencyUnit?: 'RIAL' | 'TOMAN';

  @IsOptional()
  @IsNumber()
  @Min(0)
  salePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositRequired?: number;

  @IsOptional()
  @IsBoolean()
  isProforma?: boolean;

  @IsOptional()
  @IsUUID()
  clientRequestId?: string;

  @IsOptional()
  @IsObject()
  lockedNestingPlan?: Record<string, unknown>;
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

  @IsOptional()
  @IsNumber()
  @Min(0)
  salePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositRequired?: number;

  @IsOptional()
  @IsBoolean()
  isProforma?: boolean;

  @IsOptional()
  @IsIn(['RIAL', 'TOMAN'])
  currencyUnit?: 'RIAL' | 'TOMAN';

  @IsOptional()
  @IsUUID()
  clientRequestId?: string;

  @IsOptional()
  @IsString()
  projectTitle?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customRoute?: string[];

  @IsOptional()
  @IsIn(['NONE', 'WORKSHOP', 'ON_SITE'])
  hardwareScope?: 'NONE' | 'WORKSHOP' | 'ON_SITE';

  @IsOptional()
  @IsString()
  customerId?: string;

  @IsOptional()
  @IsString()
  customerName?: string;

  @IsOptional()
  @IsString()
  customerPhone?: string;

  @IsOptional()
  @IsObject()
  lockedNestingPlan?: Record<string, unknown>;
}

export class SaveLockedNestingPlanDto {
  @IsOptional()
  @IsObject()
  lockedNestingPlan?: Record<string, unknown> | null;
}

export class FinishPackingDto {
  @IsString() stationCode: string;
  @IsArray() @IsString({ each: true }) packedPieces: string[];
}

export class SubmitOrderMeasurementDto {
  @IsIn(['READY_DESIGN', 'COLLABORATOR_DIMENSIONS'])
  technicalReadinessStatus: 'READY_DESIGN' | 'COLLABORATOR_DIMENSIONS';

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => OrderCuttingRowDto)
  cuttingRows: OrderCuttingRowDto[];

  @IsOptional()
  @IsObject()
  initialMaterialsPatch?: Record<string, unknown>;
}

export class QuoteWoodOrderDto {
  @IsNumber()
  @IsPositive()
  salePrice: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositRequired?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  validityDays?: number;

  @IsOptional()
  @IsArray()
  priceLines?: Record<string, unknown>[];

  @IsOptional()
  @IsObject()
  pricingSummary?: Record<string, unknown>;
}

export class ConfirmWoodOrderDto {
  @IsOptional()
  @IsNumber()
  @IsPositive()
  salePrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  depositRequired?: number;
}

export class MarkOrderLostDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  reason: string;
}

export class ApproveCncOpDto {
  @IsString({ message: 'شناسهٔ عملیات CNC معتبر نیست.' })
  @Matches(/\S/, { message: 'شناسهٔ عملیات CNC نمی‌تواند خالی باشد.' })
  @MaxLength(120, { message: 'شناسهٔ عملیات CNC بیش از حد طولانی است.' })
  opId: string;

  @IsOptional()
  @IsNumber({}, { message: 'عمق برش (mm) باید عدد معتبر باشد.' })
  @IsPositive({ message: 'عمق برش (mm) باید عددی بزرگ‌تر از صفر باشد.' })
  depthMm?: number | null;

  @IsOptional()
  @IsString({ message: 'خانوادهٔ ابزار باید متن معتبر باشد.' })
  @MaxLength(120, { message: 'نام خانوادهٔ ابزار بیش از حد طولانی است.' })
  toolFamily?: string | null;

  @IsOptional()
  @IsString({ message: 'شناسهٔ دستگاه CNC معتبر نیست.' })
  @MaxLength(120, { message: 'شناسهٔ دستگاه CNC بیش از حد طولانی است.' })
  machineProfileId?: string | null;
}

export class ApproveCncItemDto {
  @IsString({ message: 'شناسهٔ قطعه معتبر نیست.' })
  @Matches(/\S/, { message: 'شناسهٔ قطعه نمی‌تواند خالی باشد.' })
  @MaxLength(120, { message: 'شناسهٔ قطعه بیش از حد طولانی است.' })
  cuttingItemId: string;

  @IsArray({ message: 'فهرست عملیات CNC نامعتبر است.' })
  @IsObject({ each: true, message: 'ساختار عملیات CNC نامعتبر است.' })
  @ValidateNested({ each: true })
  @Type(() => ApproveCncOpDto)
  ops: ApproveCncOpDto[];
}

export class ApproveOrderCncDto {
  @IsArray({ message: 'فهرست قطعات برای تأیید CNC نامعتبر است.' })
  @IsObject({ each: true, message: 'ساختار قطعه برای تأیید CNC نامعتبر است.' })
  @ValidateNested({ each: true })
  @Type(() => ApproveCncItemDto)
  items: ApproveCncItemDto[];
}

export class AuthorizeProductionDto {
  @IsOptional()
  @IsString()
  authorizedBy?: string;

  @IsOptional()
  @IsString()
  reason?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  customRoute?: string[];

  @IsOptional()
  @IsIn(['NONE', 'WORKSHOP', 'ON_SITE'])
  hardwareScope?: 'NONE' | 'WORKSHOP' | 'ON_SITE';

  @IsOptional()
  @IsString()
  assignedInstaller?: string;

  @IsOptional()
  @IsString()
  installerPhone?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  projectGroupMemberIds?: string[];

  @IsOptional()
  @IsString()
  driverName?: string;

  @IsOptional()
  @IsBoolean()
  acknowledgeDfmWarnings?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  warningAcknowledgmentNote?: string;
}

export class ResolveControlCenterQcDto {
  @IsIn(['RETURN_TO_PREVIOUS', 'APPROVE_TO_NEXT', 'SCRAP_REMAKE'])
  decision: 'RETURN_TO_PREVIOUS' | 'APPROVE_TO_NEXT' | 'SCRAP_REMAKE';

  @IsOptional()
  @IsString()
  targetStationCode?: string;

  @IsOptional()
  @IsString()
  managerNotes?: string;
}

export class DesignPhotoVisualHintsDto {
  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20000)
  widthPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(1)
  @Max(20000)
  heightPx?: number;

  @IsOptional()
  @IsNumber()
  @Min(0.05)
  @Max(20)
  aspectRatio?: number;

  @IsOptional()
  @IsBoolean()
  isDarkDominant?: boolean;

  @IsOptional()
  @IsBoolean()
  hasWarmWood?: boolean;

  @IsOptional()
  @IsBoolean()
  isWhiteDominant?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  dominantHex?: string;
}

export class AnalyzeDesignPhotoDto {
  /** Data URL (`data:image/...;base64,...`) or raw base64 image payload (max ~9MB decoded). */
  @IsOptional()
  @IsString()
  @MaxLength(12_000_000)
  imageBase64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  mimeType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  hint?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => DesignPhotoVisualHintsDto)
  visualHints?: DesignPhotoVisualHintsDto;
}

export class CheckMaterialStockItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  productId?: string;

  @IsNumber()
  @Min(0)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  thicknessMm?: number;
}

export class CheckOrderMaterialsStockDto {
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CheckMaterialStockItemDto)
  materials: CheckMaterialStockItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(100)
  warehouseId?: string;
}

export class ProcureShortageItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  productId?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  materialName: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  quantity: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  unit?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class ProcureOrderShortagesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  warehouseId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ProcureShortageItemDto)
  items: ProcureShortageItemDto[];

  @IsOptional()
  @IsBoolean()
  autoRelease?: boolean;
}

export class SaveWoodOrderDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(5)
  currentStep?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  projectTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  productType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  partsCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  scopeKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  handoverNote?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  estimatedTotal?: number;

  @IsOptional()
  @IsBoolean()
  hasCustomerInfo?: boolean;

  @IsOptional()
  @IsBoolean()
  hasSpecsInfo?: boolean;

  @IsOptional()
  @IsBoolean()
  hasPricingInfo?: boolean;

  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  engineSnapshot?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  engineSchemaVersion?: number;

  @IsOptional()
  @IsBoolean()
  isFreeEntry?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  customerId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision?: number;
}

export class UpdateWoodOrderDraftMetaDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/, { message: 'عنوان پروژه نمی‌تواند خالی باشد.' })
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  handoverNote?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision!: number;
}

export class LockWoodOrderDraftDto {
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class AssignNewCustomerInputDto {
  @IsString()
  @Matches(/\S/, { message: 'نام مشتری الزامی است.' })
  @MaxLength(200)
  fullName!: string;

  @IsString()
  @Matches(/\S/, { message: 'شماره تماس مشتری الزامی است.' })
  @MaxLength(60)
  phone!: string;
}

export class AssignCustomerToDraftDto {
  @ValidateIf((obj) => !obj.newCustomer || obj.customerId !== undefined)
  @IsString()
  @Matches(/\S/, { message: 'شناسه مشتری الزامی است.' })
  @MaxLength(80)
  customerId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AssignNewCustomerInputDto)
  newCustomer?: AssignNewCustomerInputDto;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision!: number;
}

export class ConvertDraftToOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  customerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  projectTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  projectOrigin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  referrerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  referrerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  referrerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  deliveryDestination?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  deliveryAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  warehouseId?: string;

  @IsOptional()
  @IsBoolean()
  acknowledgeDfmWarnings?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  warningAcknowledgmentNote?: string;

  @IsOptional()
  @IsBoolean()
  allowExperimentalMaterials?: boolean;
}

export class DuplicateWoodOrderDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class BulkWoodOrderDraftIdsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  ids!: string[];
}

export class BindPieceToAssemblyDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsString()
  @IsNotEmpty()
  parentPieceBarcode!: string;

  @IsString()
  @IsNotEmpty()
  childPieceBarcode!: string;

  @IsOptional()
  @IsString()
  slotId?: string;

  @IsOptional()
  @IsIn(['STRICT_SLOT_BINDING', 'DYNAMIC_POOL_BINDING'])
  bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsBoolean()
  isEdit?: boolean;
}

export class PreAssemblyScrapRemakeDto {
  @IsString()
  @IsNotEmpty()
  productionOrderId!: string;

  @IsString()
  @IsNotEmpty()
  partId!: string;

  @IsInt()
  @Min(1)
  pieceIndex!: number;

  @IsOptional()
  @IsString()
  defectReason?: string;

  @IsOptional()
  @IsString()
  defectNotes?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsBoolean()
  isEdit?: boolean;
}

export class PostAssemblyDefectDto {
  @IsString()
  @IsNotEmpty()
  productionOrderId!: string;

  @IsString()
  @IsNotEmpty()
  assemblyItemId!: string;

  @IsInt()
  @Min(1)
  assemblyPieceIndex!: number;

  @IsIn(['REPAIR_ASSEMBLY', 'REPLACE_CHILD_PIECE', 'SCRAP_REMAKE_ASSEMBLY'])
  disposition!: 'REPAIR_ASSEMBLY' | 'REPLACE_CHILD_PIECE' | 'SCRAP_REMAKE_ASSEMBLY';

  @IsOptional()
  @IsString()
  targetStationCode?: string;

  @IsOptional()
  @IsString()
  childPieceBarcode?: string;

  @IsOptional()
  @IsString()
  defectReason?: string;

  @IsOptional()
  @IsString()
  defectNotes?: string;

  @IsOptional()
  @IsString()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  operatorName?: string;

  @IsOptional()
  @IsBoolean()
  isEdit?: boolean;
}

export class CompileStudioDraftDto {
  @IsObject()
  studioDraft!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedRevision!: number;

  @IsOptional()
  @IsBoolean()
  acknowledgeDfmWarnings?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  warningAcknowledgmentNote?: string;

  @IsOptional()
  @IsBoolean()
  allowExperimentalMaterials?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class ExpandPhase1SpecDto {
  @IsOptional()
  @IsObject()
  studioDraft?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  studioRowId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedRevision?: number;

  @IsOptional()
  @IsBoolean()
  acknowledgeDfmWarnings?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  warningAcknowledgmentNote?: string;

  @IsOptional()
  @IsBoolean()
  allowExperimentalMaterials?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  seamJointAllowancePerSideMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  trimAllowanceStartMm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  trimAllowanceEndMm?: number;

  @IsOptional()
  @IsBoolean()
  replaceRow?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  sheetId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  cncBedId?: string;

  @IsOptional()
  @IsObject()
  layerMaterialIds?: Record<string, string>;

  @IsOptional()
  @IsObject()
  layerMaterialTypes?: Record<string, string>;

  @IsOptional()
  @IsObject()
  layerSheetIds?: Record<string, string>;

  @IsOptional()
  @IsObject()
  arcOverrides?: Record<string, Record<string, unknown>>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity?: number;

  @IsOptional()
  @IsObject()
  columnSpec?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  curveArchSpec?: Record<string, unknown>;

  @IsOptional()
  @IsIn(['STRICT_SLOT_BINDING', 'DYNAMIC_POOL_BINDING'])
  bindingMode?: 'STRICT_SLOT_BINDING' | 'DYNAMIC_POOL_BINDING';

  @IsOptional()
  @IsString()
  materialType?: string;

  @IsOptional()
  @IsString()
  materialId?: string;

  @IsOptional()
  @IsString()
  coreMaterial?: string;

  @IsOptional()
  @IsString()
  substructureMaterialType?: string;

  @IsOptional()
  @IsString()
  substructureMaterialId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  assemblyRoute?: string[];

  @IsOptional()
  @IsBoolean()
  preserveExplicitOrder?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(100)
  maxSheetSpanMm?: number;

  @IsOptional()
  @IsArray()
  slotCouplings?: Array<Record<string, unknown>>;

  @IsOptional()
  @IsObject()
  workshopStandards?: Record<string, unknown>;
}

export const STUDIO_TEMPLATE_LEVELS = [
  'KARDO_DEFAULT',
  'WORKSHOP_SHARED',
  'USER_PERSONAL',
] as const;
export type StudioTemplateLevel = (typeof STUDIO_TEMPLATE_LEVELS)[number];

export const STUDIO_TEMPLATE_CATEGORIES = [
  'FACE_CANVAS',
  'DOOR_STYLE',
  'COLUMN_PRESET',
  'CURVE_PRESET',
  'OPTION_BUNDLE',
  'COMPOSITE_PROJECT',
  'PARAMETRIC_ASSEMBLY',
  'TRIM_STYLE',
] as const;
export type StudioTemplateCategory = (typeof STUDIO_TEMPLATE_CATEGORIES)[number];

export class ListStudioTemplatesQueryDto {
  @IsOptional()
  @IsIn(STUDIO_TEMPLATE_LEVELS)
  level?: StudioTemplateLevel;

  @IsOptional()
  @IsIn(STUDIO_TEMPLATE_CATEGORIES)
  category?: StudioTemplateCategory;

  @IsOptional()
  @IsIn(STUDIO_TEMPLATE_CATEGORIES)
  templateType?: StudioTemplateCategory;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayCategory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  folderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  tag?: string;

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined ? undefined : value === true || value === 'true' || value === '1',
  )
  @IsBoolean()
  includeExperimental?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class CreateStudioTemplateDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(120)
  code!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  nameFa!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descriptionFa?: string;

  @IsIn(STUDIO_TEMPLATE_LEVELS)
  level!: StudioTemplateLevel;

  @IsIn(STUDIO_TEMPLATE_CATEGORIES)
  category!: StudioTemplateCategory;

  @IsOptional()
  @IsIn(STUDIO_TEMPLATE_CATEGORIES)
  templateType?: StudioTemplateCategory;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  displayCategory?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  folderName?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isExperimental?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  schemaVersion?: number;

  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateStudioTemplateDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  nameFa?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  descriptionFa?: string | null;

  @IsOptional()
  @IsIn(STUDIO_TEMPLATE_CATEGORIES)
  templateType?: StudioTemplateCategory;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  displayCategory?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(120)
  folderName?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isExperimental?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  schemaVersion?: number;

  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

// ───────────────────────── بانک متریال (WoodMaterialProfile) ─────────────────────────
export const WOOD_MATERIAL_KINDS = [
  'MDF',
  'PARTICLEBOARD',
  'PLYWOOD',
  'HDF',
  'SOLID_WOOD',
  'PVC_FOAM',
  'GLASS',
  'METAL_PROFILE',
  'OTHER',
] as const;

export const WOOD_MATERIAL_MAPPING_STATUSES = [
  'MAPPED',
  'EXPERIMENTAL',
  'NEEDS_MAPPING',
] as const;

export class ListWoodMaterialsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(WOOD_MATERIAL_KINDS)
  materialKind?: (typeof WOOD_MATERIAL_KINDS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  thicknessMm?: number;

  @IsOptional()
  @IsIn(WOOD_MATERIAL_MAPPING_STATUSES)
  mappingStatus?: (typeof WOOD_MATERIAL_MAPPING_STATUSES)[number];

  @IsOptional()
  @Transform(({ value }) =>
    value === undefined ? undefined : value === true || value === 'true' || value === '1',
  )
  @IsBoolean()
  includeExperimental?: boolean;
}

export class WoodMaterialSheetSizeDto {
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  widthMm!: number;

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  heightMm!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  trimMm?: number;
}

export class CreateWoodMaterialDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(80)
  code!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  nameFa!: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  productId?: string | null;

  @IsOptional()
  @IsIn(WOOD_MATERIAL_MAPPING_STATUSES)
  mappingStatus?: (typeof WOOD_MATERIAL_MAPPING_STATUSES)[number];

  @IsIn(WOOD_MATERIAL_KINDS)
  materialKind!: (typeof WOOD_MATERIAL_KINDS)[number];

  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  nominalThicknessMm!: number;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  actualThicknessMm?: number | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WoodMaterialSheetSizeDto)
  allowedSheetSizes!: WoodMaterialSheetSizeDto[];

  @IsOptional()
  @IsBoolean()
  hasGrain?: boolean;

  @IsOptional()
  @IsIn(['NONE', 'LENGTHWISE', 'WIDTHWISE'])
  defaultGrain?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

  @IsOptional()
  @IsBoolean()
  allowRotation?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  veneerType?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(40)
  colorCode?: string | null;

  @IsOptional()
  @IsBoolean()
  bendable?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  minBendRadiusMm?: number | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsObject()
  curveMethodLimits?: Record<string, unknown> | null;

  @IsOptional()
  @IsBoolean()
  isExperimental?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateWoodMaterialDto {
  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(160)
  nameFa?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  productId?: string | null;

  @IsOptional()
  @IsIn(WOOD_MATERIAL_MAPPING_STATUSES)
  mappingStatus?: (typeof WOOD_MATERIAL_MAPPING_STATUSES)[number];

  @IsOptional()
  @IsIn(WOOD_MATERIAL_KINDS)
  materialKind?: (typeof WOOD_MATERIAL_KINDS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  nominalThicknessMm?: number;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  actualThicknessMm?: number | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => WoodMaterialSheetSizeDto)
  allowedSheetSizes?: WoodMaterialSheetSizeDto[];

  @IsOptional()
  @IsBoolean()
  hasGrain?: boolean;

  @IsOptional()
  @IsIn(['NONE', 'LENGTHWISE', 'WIDTHWISE'])
  defaultGrain?: 'NONE' | 'LENGTHWISE' | 'WIDTHWISE';

  @IsOptional()
  @IsBoolean()
  allowRotation?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(80)
  veneerType?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString()
  @MaxLength(40)
  colorCode?: string | null;

  @IsOptional()
  @IsBoolean()
  bendable?: boolean;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @Type(() => Number)
  @IsNumber()
  @IsPositive()
  minBendRadiusMm?: number | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsObject()
  curveMethodLimits?: Record<string, unknown> | null;

  @IsOptional()
  @IsBoolean()
  isExperimental?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ResolveWoodMaterialsDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  materialId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  materialIds?: string[];
}

// ───────────────────────── تنظیمات مهندسی کارگاه و کالیبراسیون ─────────────────────────
export class UpdateWorkshopEngineeringSettingsDto {
  @IsObject()
  settingsJson!: Record<string, unknown>;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedVersion!: number;

  @IsOptional()
  @IsBoolean()
  isExperimental?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CalibrateWorkshopEngineeringSettingsDto {
  @IsIn(['WORKSHOP_VERIFIED', 'MATERIAL_VERIFIED'])
  calibrationStatus!: 'WORKSHOP_VERIFIED' | 'MATERIAL_VERIFIED';

  @IsString()
  @Matches(/\S/, { message: 'توضیح کالیبراسیون الزامی است.' })
  @MaxLength(500)
  calibrationNote!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;

  @IsOptional()
  @IsIn(['all', ...CALIBRATION_KEYS])
  target?: 'all' | (typeof CALIBRATION_KEYS)[number];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.01)
  caliperReadingMm?: number;
}

export class PreviewStandardsUpgradeDto {
  @IsObject()
  studioDraft!: Record<string, unknown>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  targetVersion?: number;

  @IsOptional()
  @IsObject()
  targetStandards?: Record<string, unknown>;
}

// ───────────────────────── پیش‌نمایش و کامپایل استودیو در سرور ─────────────────────────
export class StudioCompilePreviewDto {
  @IsObject()
  studioDraft!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  orderId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  revision?: number;

  @IsOptional()
  @IsBoolean()
  useActiveWorkshopSettings?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  experimentalRatePerSqM?: number;
}
