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
  IsObject,
  Matches,
  Max,
  MaxLength,
  Min,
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
  materialType: string;

  @IsOptional()
  @IsString()
  colorCode?: string;

  @IsNumber()
  lengthMm: number;

  @IsNumber()
  widthMm: number;

  @IsOptional()
  @IsNumber()
  thicknessMm?: number;

  @IsOptional()
  @IsString()
  shelfLocation?: string;

  @IsOptional()
  @IsString()
  sourceOrderId?: string;

  @IsOptional()
  @IsNumber()
  estimatedValue?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class ConsumeOffcutDto {
  @IsString()
  consumedInOrderId: string;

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
}

// ───────────────────────── استهلاک ابزارآلات و تیغه‌ها (Tool Wear) ─────────────────────────
export class CreateWorkshopToolDto {
  @IsString()
  code: string;

  @IsString()
  name: string;

  @IsString()
  toolType: 'MAIN_SAW' | 'SCORER_SAW' | 'CNC_BIT' | 'ROUTER_BIT';

  @IsOptional()
  @IsString()
  machineName?: string;

  @IsOptional()
  @IsNumber()
  maxThreshold?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class RecordToolUsageDto {
  @IsNumber()
  addedMetersOrHours: number;
}

export class SharpenToolDto {
  @IsOptional()
  @IsString()
  notes?: string;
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

export class FinishPackingDto {
  @IsString() stationCode: string;
  @IsArray() @IsString({ each: true }) packedPieces: string[];
}
