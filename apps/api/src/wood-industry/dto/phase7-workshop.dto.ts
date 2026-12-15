import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const DEFECT_SYMPTOM_CODES = [
  'SAW_CHIP',
  'DIMENSION_ERROR',
  'PVC_DEFECT',
  'CNC_OFFSET',
  'PAINT_DEFECT',
  'SCRATCH_WARP',
  'GRAIN_WRONG',
  'ASSEMBLY_FIT',
  'OTHER',
] as const;

export type DefectSymptomCode = (typeof DEFECT_SYMPTOM_CODES)[number];

export const DEFECT_ROOT_CAUSES = [
  'WORKMANSHIP',
  'MACHINE',
  'DESIGN',
  'MATERIAL',
  'TOOL_WEAR',
  'HANDLING',
  'SUPPLIER',
  'UNKNOWN',
] as const;

export type DefectRootCause = (typeof DEFECT_ROOT_CAUSES)[number];

/** عللی که ذاتاً سیستمی/غیراپراتوری هستند و انتساب مسئولیت قطعی فردی روی آن‌ها مجاز نیست. */
export const NON_INDIVIDUAL_DEFECT_ROOT_CAUSES = [
  'MACHINE',
  'DESIGN',
  'MATERIAL',
  'SUPPLIER',
  'UNKNOWN',
] as const;

export type NonIndividualDefectRootCause =
  (typeof NON_INDIVIDUAL_DEFECT_ROOT_CAUSES)[number];

export const DEFECT_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;

export type DefectSeverity = (typeof DEFECT_SEVERITIES)[number];

export const DEFECT_DISPOSITIONS = [
  'REWORK',
  'SCRAP_REMAKE',
  'ACCEPT_AS_IS',
  'DISMISSED',
] as const;

export type DefectDisposition = (typeof DEFECT_DISPOSITIONS)[number];

export const DEFECT_ATTRIBUTION_STATUSES = [
  'UNCONFIRMED',
  'CONFIRMED',
  'NO_INDIVIDUAL_FAULT',
] as const;

export type DefectAttributionStatus = (typeof DEFECT_ATTRIBUTION_STATUSES)[number];

export const DEFECT_STATUSES = [
  'REPORTED',
  'UNDER_REVIEW',
  'CONFIRMED',
  'DISMISSED',
  'RESOLVED',
  'CLOSED',
] as const;

export type DefectStatus = (typeof DEFECT_STATUSES)[number];

export const DEFECT_REVIEW_STATUSES = [
  'UNDER_REVIEW',
  'CONFIRMED',
  'DISMISSED',
  'RESOLVED',
  'CLOSED',
] as const;

export type DefectReviewStatus = (typeof DEFECT_REVIEW_STATUSES)[number];

export const SHIFT_CODES = ['MORNING', 'EVENING', 'NIGHT', 'CUSTOM'] as const;

export type ShiftCode = (typeof SHIFT_CODES)[number];

export const STATION_MEMORY_ENTRY_TYPES = [
  'EXPERIENCE',
  'SOLUTION',
  'DOWNTIME',
  'MACHINE_TIP',
  'SAFETY',
] as const;

export type StationMemoryEntryType = (typeof STATION_MEMORY_ENTRY_TYPES)[number];

export class ReportDefectDossierDto {
  @IsString()
  @IsNotEmpty()
  productionOrderId: string;

  @IsOptional()
  @IsString()
  partId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pieceIndex?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  pieceBarcode?: string;

  /** ایستگاه محل کشف خرابی */
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  discoveryStationCode: string;

  /** ایستگاه احتمالی محل ایجاد عیب (صرفاً سرنخ اولیه، نه مقصر قطعی) */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  originStationCode?: string;

  @IsString()
  @IsIn(DEFECT_SYMPTOM_CODES)
  symptomCode: DefectSymptomCode;

  @IsOptional()
  @IsString()
  @IsIn(DEFECT_SEVERITIES)
  severity?: DefectSeverity;

  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  description: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  evidencePhotos?: string[];

  @IsOptional()
  @IsString()
  linkedHandoverLogId?: string;
}

export class ReviewDefectDossierDto {
  @IsString()
  @IsIn(DEFECT_REVIEW_STATUSES)
  status: DefectReviewStatus;

  @IsString()
  @IsIn(DEFECT_ROOT_CAUSES)
  rootCause: DefectRootCause;

  @IsString()
  @IsIn(DEFECT_ATTRIBUTION_STATUSES)
  attributionStatus: DefectAttributionStatus;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  originStationCode?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  reworkTargetStationCode?: string | null;

  @IsOptional()
  @IsString()
  responsibleUserId?: string | null;

  @IsOptional()
  @IsString()
  @IsIn(DEFECT_DISPOSITIONS)
  disposition?: DefectDisposition | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  evidenceSummary?: string | null;

  @IsOptional()
  @IsBoolean()
  hasEvidence?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  evidencePhotos?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  resolutionNote?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  reworkMinutes?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  materialScrapCost?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  reworkLaborCost?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  overheadCost?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class DefectDossierQueryDto {
  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  discoveryStationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  originStationCode?: string;

  @IsOptional()
  @IsString()
  responsibleUserId?: string;

  @IsOptional()
  @IsString()
  @IsIn(DEFECT_STATUSES)
  status?: DefectStatus;

  @IsOptional()
  @IsString()
  @IsIn(DEFECT_ROOT_CAUSES)
  rootCause?: DefectRootCause;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  pieceBarcode?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CreateShiftHandoverDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  stationCode: string;

  @IsDateString()
  shiftDate: string;

  @IsString()
  @IsIn(SHIFT_CODES)
  shiftCode: ShiftCode;

  @IsOptional()
  @IsString()
  incomingUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  wipSummary?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1440)
  downtimeMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  downtimeReason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  issuesNote?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3000)
  solutionNote?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  mediaUrls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  tags?: string[];
}

export class CreateStationMemoryNoteDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  stationCode: string;

  @IsString()
  @IsIn(STATION_MEMORY_ENTRY_TYPES)
  entryType: StationMemoryEntryType;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(4000)
  content: string;

  @IsOptional()
  @IsString()
  productionOrderId?: string;

  @IsOptional()
  @IsString()
  machineId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  downtimeMinutes?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  mediaUrls?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

export class StationMemoryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  stationCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  entryType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  status?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
