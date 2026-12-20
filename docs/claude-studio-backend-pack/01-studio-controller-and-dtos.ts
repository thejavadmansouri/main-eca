// Kardo Design Studio — NestJS Controller Endpoints & Validation DTOs
// Extracted cleanly from apps/api/src/wood-industry/ for Claude Studio UI Redesign.

// ─── PART A: CONTROLLER ROUTES (@Controller(wood-industry)) ───
// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.controller.ts (lines 1-27 of 1913)
// ============================================================================
import { randomUUID } from 'node:crypto';
import { EventsGateway } from '../realtime/events.gateway';
import { FinishPackingDto } from './dto/wood-industry.dto';
import { WorkshopPackingService } from './workshop-packing.service';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Optional,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { SheetReceiptsService } from './sheet-receipts.service';
import { IssueSheetsDto, ReturnOffcutDto, ReturnSheetsDto } from './dto/sheet-receipts.dto';
import { DeliverPurchasedSheetsDto } from './dto/workshop-sheet-delivery.dto';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';

import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';

// ... (controller class & constructor omitted; base path is @Controller(wood-industry)) ...

// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.controller.ts (lines 212-361 of 1913)
// ============================================================================
  // ───────────────────────── پیش‌نویس‌های ویزارد ثبت سفارش ─────────────────────────
  @Get('order-drafts')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  listOrderDrafts(
    @Req() req: any,
    @Query('mineOnly') mineOnly?: string,
    @Query('scopeKey') scopeKey?: string,
    @Query('isFreeEntry') isFreeEntry?: string,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.listOrderDrafts(
      userId,
      {
        mineOnly: mineOnly === 'true' || mineOnly === '1',
        scopeKey: scopeKey?.trim() || undefined,
        ...(isFreeEntry !== undefined
          ? { isFreeEntry: isFreeEntry === 'true' || isFreeEntry === '1' }
          : {}),
      },
      req?.user,
    );
  }

  @Put('order-drafts/autosave')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  upsertOrderAutoSaveDraft(@Req() req: any, @Body() dto: SaveWoodOrderDraftDto) {
    const userId = this.extractActorUserId(req);
    return this.woodService.upsertOrderAutoSaveDraft(userId, dto);
  }

  @Delete('order-drafts/autosave')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  clearOrderAutoSaveDraft(@Req() req: any, @Query('scopeKey') scopeKey?: string) {
    const userId = this.extractActorUserId(req);
    return this.woodService.clearOrderAutoSaveDraft(userId, scopeKey?.trim() || 'new');
  }

  @Post('order-drafts/bulk-delete')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  bulkDeleteOrderDrafts(@Req() req: any, @Body() dto: BulkWoodOrderDraftIdsDto) {
    const userId = this.extractActorUserId(req);
    return this.woodService.bulkDeleteOrderDrafts(dto.ids, userId, req?.user);
  }

  @Post('order-drafts/bulk-restore')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  bulkRestoreOrderDrafts(@Req() req: any, @Body() dto: BulkWoodOrderDraftIdsDto) {
    const userId = this.extractActorUserId(req);
    return this.woodService.bulkRestoreOrderDrafts(dto.ids, userId, req?.user);
  }

  @Get('order-drafts/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  getOrderDraftById(@Param('id') id: string, @Req() req: any) {
    const userId = this.extractActorUserId(req);
    return this.woodService.getOrderDraftById(id, userId, req?.user);
  }

  @Post('order-drafts')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  createOrderDraft(@Req() req: any, @Body() dto: SaveWoodOrderDraftDto) {
    const userId = this.extractActorUserId(req);
    return this.woodService.createOrderDraft(userId, dto);
  }

  @Patch('order-drafts/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  updateOrderDraft(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: SaveWoodOrderDraftDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.updateOrderDraft(id, userId, dto, req?.user);
  }

  @Patch('order-drafts/:id/meta')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  updateOrderDraftMeta(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateWoodOrderDraftMetaDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.updateOrderDraftMeta(id, userId, dto, req?.user);
  }

  @Post('order-drafts/:id/assign-customer')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  assignCustomerToOrderDraft(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: AssignCustomerToDraftDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.assignCustomerToOrderDraft(id, userId, dto, req?.user);
  }

  @Post('order-drafts/:id/convert-to-order')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  convertOrderDraftToOrder(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: ConvertDraftToOrderDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.convertOrderDraftToOrder(id, userId, dto, req?.user),
    );
  }

  @Post('order-drafts/:id/duplicate')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  duplicateOrderDraft(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: DuplicateWoodOrderDraftDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.duplicateOrderDraft(id, userId, dto, req?.user);
  }

  @Post('order-drafts/:id/restore')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  restoreOrderDraft(@Param('id') id: string, @Req() req: any) {
    const userId = this.extractActorUserId(req);
    return this.woodService.restoreOrderDraft(id, userId, req?.user);
  }

  @Post('order-drafts/:id/lock')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  lockOrderDraft(@Param('id') id: string, @Req() req: any) {
    const userId = this.extractActorUserId(req);
    return this.woodService.lockOrderDraft(id, userId, req?.user);
  }

  @Delete('order-drafts/:id/lock')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  unlockOrderDraft(@Param('id') id: string, @Req() req: any) {
    const userId = this.extractActorUserId(req);
    return this.woodService.unlockOrderDraft(id, userId);
  }

  @Delete('order-drafts/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  deleteOrderDraft(@Param('id') id: string, @Req() req: any) {
    const userId = this.extractActorUserId(req);
    return this.woodService.deleteOrderDraft(id, userId, req?.user);
  }


// ============================================================================
// SOURCE: apps/api/src/wood-industry/wood-industry.controller.ts (lines 1443-1634 of 1913)
// ============================================================================
  @Post('orders/:id/compile-studio-draft')
  async compileStudioDraft(
    @Param('id') id: string,
    @Body() dto: CompileStudioDraftDto,
    @Req() req?: any,
  ) {
    return this.publishWorkshopChange(
      this.woodService.compileAndSyncStudioOrder(id, dto, req?.user),
    );
  }

  @Get('orders/:id/revisions')
  async listOrderRevisions(@Param('id') id: string) {
    return this.woodService.listOrderRevisions(id);
  }

  @Delete('orders/:id/studio-rows/:studioRowId')
  async deleteStudioRow(
    @Param('id') id: string,
    @Param('studioRowId') studioRowId: string,
    @Query('expectedRevision') expectedRevision?: string,
    @Query('idempotencyKey') idempotencyKey?: string,
    @Query('reason') reason?: string,
    @Req() req?: any,
  ) {
    const parsedExpected =
      expectedRevision !== undefined && expectedRevision.trim() !== ''
        ? Number(expectedRevision)
        : undefined;
    return this.publishWorkshopChange(
      this.woodService.deleteStudioRow(
        id,
        studioRowId,
        {
          ...(parsedExpected !== undefined && Number.isFinite(parsedExpected)
            ? { expectedRevision: parsedExpected }
            : {}),
          ...(idempotencyKey?.trim() ? { idempotencyKey: idempotencyKey.trim() } : {}),
          ...(reason?.trim() ? { reason: reason.trim() } : {}),
        },
        req?.user,
      ),
    );
  }

  @Get('orders/:id/engine-snapshot')
  async getOrderEngineSnapshot(@Param('id') id: string) {
    return this.woodService.getOrderEngineSnapshot(id);
  }

  // ───────────────────────── قالب‌ها و پیش‌تنظیم‌های ۳ سطحی استودیو ─────────────────────────
  @Get('studio-templates')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async listStudioTemplates(
    @Req() req: any,
    @Query() query: ListStudioTemplatesQueryDto,
  ) {
    this.extractActorUserId(req);
    return this.woodService.listStudioTemplates(req?.user, query);
  }

  @Post('studio-templates')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async createStudioTemplate(
    @Req() req: any,
    @Body() dto: CreateStudioTemplateDto,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.createStudioTemplate(dto, req?.user),
    );
  }

  @Patch('studio-templates/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async updateStudioTemplate(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto: UpdateStudioTemplateDto,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.updateStudioTemplate(id, dto, req?.user),
    );
  }

  @Delete('studio-templates/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async deleteStudioTemplate(@Param('id') id: string, @Req() req: any) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.deleteStudioTemplate(id, req?.user),
    );
  }

  @Post('studio-templates/seed-kardo-samples')
  @Roles(Role.ADMIN, Role.MANAGER)
  async seedKardoBuiltInSamples(@Req() req: any) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.ensureKardoBuiltInSampleTemplates(),
    );
  }

  // ───────────────────────── بانک متریال (WoodMaterialProfile) ─────────────────────────
  @Get('materials')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async listWoodMaterials(@Query() query: ListWoodMaterialsQueryDto) {
    return this.woodService.listWoodMaterials(query);
  }

  @Post('materials')
  @Roles(Role.ADMIN, Role.MANAGER)
  async createWoodMaterial(@Body() dto: CreateWoodMaterialDto, @Req() req: any) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.createWoodMaterialProfile(dto, req?.user),
    );
  }

  @Patch('materials/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateWoodMaterial(
    @Param('id') id: string,
    @Body() dto: UpdateWoodMaterialDto,
    @Req() req: any,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.updateWoodMaterialProfile(id, dto, req?.user),
    );
  }

  @Post('materials/resolve')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async resolveWoodMaterials(@Body() dto: ResolveWoodMaterialsDto) {
    return this.woodService.resolveWoodMaterials(dto);
  }

  @Post('materials/seed-defaults')
  @Roles(Role.ADMIN, Role.MANAGER)
  async seedDefaultWoodMaterials(@Req() req: any) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.ensureDefaultExperimentalMaterials(),
    );
  }

  // ───────────────────────── تنظیمات مهندسی کارگاه و کالیبراسیون ─────────────────────────
  @Get('engineering-settings')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getWorkshopEngineeringSettings() {
    return this.woodService.getWorkshopEngineeringSettings();
  }

  @Put('engineering-settings')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateWorkshopEngineeringSettings(
    @Body() dto: UpdateWorkshopEngineeringSettingsDto,
    @Req() req: any,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.updateWorkshopEngineeringSettings(dto, req?.user),
    );
  }

  @Post('engineering-settings/calibrate')
  @Roles(Role.ADMIN, Role.MANAGER)
  async calibrateWorkshopEngineeringSettings(
    @Body() dto: CalibrateWorkshopEngineeringSettingsDto,
    @Req() req: any,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.calibrateWorkshopEngineeringSettings(dto, req?.user),
    );
  }

  @Post('engineering-settings/preview-upgrade')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async previewEngineeringSettingsUpgrade(@Body() dto: PreviewStandardsUpgradeDto) {
    return this.woodService.previewEngineeringSettingsUpgrade(dto);
  }

  // ───────────────────────── کامپایل سرور استودیو ─────────────────────────
  @Post('studio-compile')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async compileStudioDraftPreview(@Body() dto: StudioCompilePreviewDto) {
    return this.woodService.compileStudioDraftPreview(dto);
  }



// ─── PART B: VALIDATION DTOs ───
// ============================================================================
// SOURCE: apps/api/src/wood-industry/dto/wood-industry.dto.ts (lines 1-24 of 3926)
// ============================================================================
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


// ============================================================================
// SOURCE: apps/api/src/wood-industry/dto/wood-industry.dto.ts (lines 2877-3125 of 3926)
// ============================================================================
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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision?: number;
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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision?: number;
}

export class ConvertDraftToOrderDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  idempotencyKey?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision?: number;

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

  @IsOptional()
  @IsObject()
  studioDraft?: Record<string, unknown>;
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

// ============================================================================
// SOURCE: apps/api/src/wood-industry/dto/wood-industry.dto.ts (lines 3236-3926 of 3926)
// ============================================================================
export class CompileStudioDraftDto {
  @IsObject()
  studioDraft!: Record<string, unknown>;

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

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  expectedVersion?: number;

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

