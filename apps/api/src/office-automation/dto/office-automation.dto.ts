import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export const WORKFLOW_CATEGORIES = [
  'GENERAL',
  'HR_LEAVE',
  'HR_ADVANCE',
  'PURCHASE',
  'MAINTENANCE',
  'CORRESPONDENCE',
] as const;
export type WorkflowCategory = (typeof WORKFLOW_CATEGORIES)[number];

export const CONFIDENTIALITY_LEVELS = ['NORMAL', 'RESTRICTED', 'CONFIDENTIAL'] as const;
export type ConfidentialityLevel = (typeof CONFIDENTIALITY_LEVELS)[number];

export const PRIORITY_LEVELS = ['NORMAL', 'HIGH', 'URGENT'] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

export const APPROVER_KINDS = [
  'SUPERVISOR',
  'DEPARTMENT_MANAGER',
  'ROLE',
  'PERMISSION',
  'USER',
] as const;
export type ApproverKind = (typeof APPROVER_KINDS)[number];

export const WORKFLOW_FIELD_TYPES = ['text', 'textarea', 'number', 'date', 'select'] as const;
export type WorkflowFieldType = (typeof WORKFLOW_FIELD_TYPES)[number];

export const ADMIN_REQUEST_DECISIONS = ['APPROVE', 'REJECT', 'RETURN'] as const;
export type AdminRequestDecision = (typeof ADMIN_REQUEST_DECISIONS)[number];

export const CORRESPONDENCE_DIRECTIONS = ['INTERNAL', 'INCOMING', 'OUTGOING'] as const;
export type CorrespondenceDirection = (typeof CORRESPONDENCE_DIRECTIONS)[number];

export const REFERRAL_RESPONSE_STATUSES = ['SEEN', 'DONE'] as const;
export type ReferralResponseStatus = (typeof REFERRAL_RESPONSE_STATUSES)[number];

export class WorkflowFieldSchemaDto {
  @IsString()
  @IsNotEmpty({ message: 'کلید فیلد فرم لازم است.' })
  @MaxLength(60)
  key: string;

  @IsString()
  @IsNotEmpty({ message: 'عنوان فیلد فرم لازم است.' })
  @MaxLength(120)
  label: string;

  @IsIn(WORKFLOW_FIELD_TYPES, { message: 'نوع فیلد فرم معتبر نیست.' })
  type: WorkflowFieldType;

  @IsOptional()
  @IsBoolean()
  required?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  options?: string[];
}

export class WorkflowStepTemplateDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  stepOrder: number;

  @IsString()
  @IsNotEmpty({ message: 'عنوان مرحلهٔ تأیید لازم است.' })
  @MaxLength(120)
  title: string;

  @IsIn(APPROVER_KINDS, { message: 'نوع تأییدکنندهٔ مرحله معتبر نیست.' })
  approverKind: ApproverKind;

  @IsOptional()
  @IsIn(['ADMIN', 'MANAGER', 'STAFF', 'SALES'], { message: 'نقش تأییدکننده معتبر نیست.' })
  approverRole?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  approverPermission?: string;

  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ کاربر تأییدکننده معتبر نیست.' })
  approverUserId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(720)
  slaHours?: number;

  @IsOptional()
  @IsBoolean()
  allowDelegate?: boolean;
}

export class CreateWorkflowTemplateDto {
  @IsString()
  @IsNotEmpty({ message: 'کد یکتای قالب فرم لازم است.' })
  @MaxLength(60)
  code: string;

  @IsString()
  @IsNotEmpty({ message: 'نام قالب فرم لازم است.' })
  @MaxLength(150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsIn(WORKFLOW_CATEGORIES, { message: 'دستهٔ قالب فرم معتبر نیست.' })
  category?: WorkflowCategory;

  @IsOptional()
  @IsIn(CONFIDENTIALITY_LEVELS, { message: 'سطح محرمانگی معتبر نیست.' })
  confidentiality?: ConfidentialityLevel;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowFieldSchemaDto)
  fieldSchema?: WorkflowFieldSchemaDto[];

  @IsArray({ message: 'مراحل زنجیرهٔ تأیید باید آرایه باشد.' })
  @ArrayMaxSize(10, { message: 'حداکثر ۱۰ مرحلهٔ تأیید برای هر قالب مجاز است.' })
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepTemplateDto)
  steps: WorkflowStepTemplateDto[];
}

export class UpdateWorkflowTemplateDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsOptional()
  @IsIn(WORKFLOW_CATEGORIES)
  category?: WorkflowCategory;

  @IsOptional()
  @IsIn(CONFIDENTIALITY_LEVELS)
  confidentiality?: ConfidentialityLevel;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => WorkflowFieldSchemaDto)
  fieldSchema?: WorkflowFieldSchemaDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => WorkflowStepTemplateDto)
  steps?: WorkflowStepTemplateDto[];
}

export class CreateAdminRequestDto {
  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ قالب فرم معتبر نیست.' })
  templateId?: string;

  @IsOptional()
  @IsIn(WORKFLOW_CATEGORIES, { message: 'دستهٔ درخواست معتبر نیست.' })
  category?: WorkflowCategory;

  @IsString()
  @IsNotEmpty({ message: 'عنوان درخواست لازم است.' })
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsObject()
  formData?: Record<string, unknown>;

  @IsOptional()
  @IsIn(CONFIDENTIALITY_LEVELS, { message: 'سطح محرمانگی معتبر نیست.' })
  confidentiality?: ConfidentialityLevel;

  @IsOptional()
  @IsIn(PRIORITY_LEVELS, { message: 'اولویت درخواست معتبر نیست.' })
  priority?: PriorityLevel;

  @IsOptional()
  @IsUUID('4')
  subjectEmployeeId?: string;

  @IsOptional()
  @IsUUID('4')
  departmentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sourceType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sourceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  idempotencyKey?: string;
}

export class AdminRequestQueryDto {
  @IsOptional()
  @IsIn(['all', 'mine', 'approvals'], { message: 'دامنهٔ جستجو معتبر نیست.' })
  scope?: 'all' | 'mine' | 'approvals';

  @IsOptional()
  @IsIn(['PENDING', 'IN_REVIEW', 'APPROVED', 'REJECTED', 'RETURNED', 'CANCELLED', 'all'])
  status?: string;

  @IsOptional()
  @IsIn(WORKFLOW_CATEGORIES)
  category?: WorkflowCategory;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class DecideAdminRequestDto {
  @IsIn(ADMIN_REQUEST_DECISIONS, { message: 'اقدام تصمیم باید APPROVE، REJECT یا RETURN باشد.' })
  action: AdminRequestDecision;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  comment?: string;

  /** نسخهٔ مورد انتظار جهت کنترل هم‌زمانی و جلوگیری از اعمال دوگانه */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class DelegateAdminRequestStepDto {
  @IsUUID('4', { message: 'شناسهٔ کاربر جانشین معتبر نیست.' })
  toUserId: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

export class ResubmitAdminRequestDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  description?: string;

  @IsOptional()
  @IsObject()
  formData?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  comment?: string;
}

export class CancelAdminRequestDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class CreateCorrespondenceDto {
  @IsOptional()
  @IsIn(CORRESPONDENCE_DIRECTIONS, { message: 'نوع مکاتبه باید INTERNAL، INCOMING یا OUTGOING باشد.' })
  direction?: CorrespondenceDirection;

  @IsString()
  @IsNotEmpty({ message: 'موضوع مکاتبه لازم است.' })
  @MaxLength(200)
  subject: string;

  @IsString()
  @IsNotEmpty({ message: 'متن مکاتبه لازم است.' })
  @MaxLength(8000)
  body: string;

  @IsOptional()
  @IsIn(CONFIDENTIALITY_LEVELS, { message: 'سطح محرمانگی معتبر نیست.' })
  confidentiality?: ConfidentialityLevel;

  @IsOptional()
  @IsIn(PRIORITY_LEVELS, { message: 'اولویت معتبر نیست.' })
  priority?: PriorityLevel;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  senderName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  recipientName?: string;

  @IsOptional()
  @IsUUID('4')
  departmentId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ مکاتبهٔ مبدأ معتبر نیست.' })
  parentId?: string;

  @IsOptional()
  @IsUUID('4')
  linkedRequestId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sourceType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sourceId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('4', { each: true })
  initialReferToUserIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(600)
  initialInstruction?: string;
}

export class CorrespondenceQueryDto {
  @IsOptional()
  @IsIn([...CORRESPONDENCE_DIRECTIONS, 'all'])
  direction?: string;

  @IsOptional()
  @IsIn(['REGISTERED', 'IN_PROGRESS', 'ANSWERED', 'ARCHIVED', 'all'])
  status?: string;

  @IsOptional()
  @IsIn([...CONFIDENTIALITY_LEVELS, 'all'])
  confidentiality?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeArchived?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CreateReferralDto {
  @IsArray({ message: 'لیست گیرندگان ارجاع باید آرایه باشد.' })
  @ArrayMaxSize(30)
  @IsUUID('4', { each: true, message: 'شناسهٔ کاربر گیرنده معتبر نیست.' })
  toUserIds: string[];

  @IsString()
  @IsNotEmpty({ message: 'متن هامش / دستور ارجاع لازم است.' })
  @MaxLength(1000)
  instruction: string;

  @IsOptional()
  @IsISO8601({}, { message: 'مهلت ارجاع باید تاریخ معتبر ISO باشد.' })
  dueAt?: string;
}

export class RespondReferralDto {
  @IsIn(REFERRAL_RESPONSE_STATUSES, { message: 'وضعیت ارجاع باید SEEN یا DONE باشد.' })
  status: ReferralResponseStatus;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  responseNote?: string;
}

export class ArchiveCorrespondenceDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  archiveCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}
