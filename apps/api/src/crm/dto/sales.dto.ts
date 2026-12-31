import {
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { CRM_STAGES } from './crm.dto';

export class TaskInput {
  @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @MaxLength(100) ownerId!: string;
  @IsDateString({ strict: true })
  @Matches(/T.*(Z|[+-]\d\d:\d\d)$/)
  dueAt!: string;
  @IsIn(['NORMAL', 'HIGH', 'URGENT']) priority!: string;
  @IsInt() @Min(1) @Max(1440) duration!: number;
  @IsInt() @Min(0) @Max(365) repeatDays!: number;
  @IsInt() @Min(0) @Max(10080) remindMinutes!: number;
}
export class FinishInput {
  @Matches(/\S/) @MaxLength(1000) result!: string;
  @IsDateString() updatedAt!: string;
}
export class PipelineInput {
  @Matches(/\S/) @MaxLength(80) name!: string;
}
export class StepInput extends PipelineInput {
  @IsIn(CRM_STAGES) stage!: string;
  @Matches(/^#[0-9A-Fa-f]{6}$/) color!: string;
  @IsInt() @Min(0) @Max(100) probability!: number;
  @IsInt() @Min(1) @Max(365) maxDays!: number;
  @IsString() @MaxLength(80) requiredField!: string;
}
export class MoveInput {
  @IsString() stepId!: string;
  @IsDateString() updatedAt!: string;
  @IsString() @MaxLength(500) value!: string;
  @IsString() @MaxLength(500) reason!: string;
}
export class ContactInput extends PipelineInput {
  @IsString() @MaxLength(120) company!: string;
  @IsString() @MaxLength(80) position!: string;
  @Matches(/^\+?\d{7,15}$/) phone!: string;
  @ValidateIf((_, value) => !!value) @IsEmail() @MaxLength(254) email?: string;
}
export class GoalInput {
  @IsString() ownerId!: string;
  @Matches(/^\d{4}-(0[1-9]|1[012])$/) period!: string;
  @Matches(/\S/) @MaxLength(80) team!: string;
  @IsInt() @Min(1) @Max(Number.MAX_SAFE_INTEGER) amount!: number;
  @IsInt() @Min(0) @Max(1000000) calls!: number;
  @IsInt() @Min(0) @Max(1000000) deals!: number;
  @IsNumber() @Min(0) @Max(100) commission!: number;
}
export class RuleInput {
  @Matches(/\S/) @MaxLength(160) title!: string;
  @IsIn(CRM_STAGES) stage!: string;
  @IsInt() @Min(0) @Max(8760) delayHours!: number;
  @IsIn(['TASK', 'ASSIGN', 'BALANCE', 'ROTATE', 'NO_CALL']) action!: string;
  @IsOptional() @IsString() ownerId?: string;
}
export class ToggleInput {
  @IsBoolean() active!: boolean;
}
export class CampaignInput extends PipelineInput {
  @IsInt() @Min(0) @Max(Number.MAX_SAFE_INTEGER) cost!: number;
  @IsString() @MaxLength(80) field!: string;
}
export class InquiryInput extends PipelineInput {
  @Matches(/^09\d{9}$/) phone!: string;
  @IsString() @MaxLength(500) answer!: string;
}
export class CoachInput {
  @IsIn(['LEAD', 'TEAM']) scope!: string;
  @IsString() @MaxLength(100) leadId!: string;
  @Matches(/\S/) @MaxLength(1500) question!: string;
}
