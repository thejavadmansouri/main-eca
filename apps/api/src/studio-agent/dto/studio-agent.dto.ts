import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class StudioAgentChatContextDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  pathname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  draftId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  revision?: number;

  @IsOptional()
  @IsIn(['general', 'design', 'project_brief'])
  mode?: 'general' | 'design' | 'project_brief';

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedRowIds?: string[];
}

export class StudioAgentChatDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  sessionId?: string;

  @IsString()
  message!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => StudioAgentChatContextDto)
  context?: StudioAgentChatContextDto;
}

export class CreateAgentTokenDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsArray()
  @IsIn(['studio:read', 'studio:write'], { each: true })
  scopes?: Array<'studio:read' | 'studio:write'>;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(3650)
  expiresInDays?: number;
}

export class CreateApprovalLinkDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRevision?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(30)
  expiresInDays?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class RespondDraftApprovalDto {
  @IsIn(['approve', 'changes'])
  decision!: 'approve' | 'changes';

  @IsString()
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500_000)
  signature?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

export class ManagerApproveDraftDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRevision?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note?: string;
}

const VALID_PROVIDERS = [
  'openai',
  'openai-compatible',
  'gemini',
  'anthropic',
  'webhook',
  'disabled',
] as const;

export class UpsertAiSettingsDto {
  @IsIn(VALID_PROVIDERS)
  provider!: (typeof VALID_PROVIDERS)[number];

  @IsString()
  @MaxLength(120)
  model!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  designModel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;

  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  webhookUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  webhookSecret?: string;

  @IsOptional()
  @IsBoolean()
  clearWebhookSecret?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  @Max(10_000_000)
  usdToTomanRate?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1_000_000_000)
  monthlyBudgetToman?: number | null;
}

export class TestAiConnectionDto {
  @IsOptional()
  @IsIn(VALID_PROVIDERS)
  provider?: (typeof VALID_PROVIDERS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  webhookUrl?: string;
}

export class FetchProviderModelsDto {
  @IsOptional()
  @IsIn(VALID_PROVIDERS)
  provider?: (typeof VALID_PROVIDERS)[number];

  @IsOptional()
  @IsString()
  @MaxLength(400)
  baseUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  apiKey?: string;
}

export class UpsertAiModelPriceDto {
  @IsString()
  @MaxLength(40)
  provider!: string;

  @IsString()
  @MaxLength(120)
  model!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  displayName?: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  inputPer1mUsd!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(1000)
  outputPer1mUsd!: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isEstimated?: boolean;
}

export class ListAiUsageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  draftId?: string;

  @IsOptional()
  @IsIn(['ai', 'quick_answer', 'webhook'])
  source?: 'ai' | 'quick_answer' | 'webhook';

  @IsOptional()
  @IsIn(['general', 'design', 'project_brief', 'quick_answer'])
  purpose?: 'general' | 'design' | 'project_brief' | 'quick_answer';

  @IsOptional()
  @IsString()
  @MaxLength(40)
  from?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  to?: string;
}

export class TranscribeVoiceDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  draftId?: string;
}

export class UpdateExchangeRateDto {
  @Type(() => Number)
  @IsNumber()
  @Min(1000)
  @Max(100_000_000)
  usdToTomanRate!: number;
}
