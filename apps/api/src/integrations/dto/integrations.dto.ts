import { IsArray, IsBoolean, IsOptional, IsString } from 'class-validator';

export class SaveIntegrationDto {
  @IsString()
  type: string;

  @IsString()
  name: string;

  @IsString()
  apiUrl: string;

  @IsOptional()
  @IsString()
  apiKey?: string;

  @IsOptional()
  @IsString()
  apiSecret?: string;

  @IsOptional()
  @IsBoolean()
  syncInventory?: boolean;

  @IsOptional()
  @IsBoolean()
  syncPrices?: boolean;

  @IsOptional()
  @IsBoolean()
  autoCreateInvoice?: boolean;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateWebhookDto {
  @IsString()
  name: string;

  @IsString()
  targetUrl: string;

  @IsString()
  secret: string;

  @IsArray()
  @IsString({ each: true })
  events: string[];
}

export class TriggerWebhookTestDto {
  @IsString()
  endpointId: string;

  @IsString()
  event: string;

  @IsOptional()
  payload?: any;
}
