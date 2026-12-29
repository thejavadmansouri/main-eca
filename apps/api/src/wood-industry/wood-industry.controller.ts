import { RegisterAssetDto, AssetActionDto } from './fixed-assets';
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
import {
  AddCuttingItemDto,
  AddProfileGlassDto,
  CreateInstallationDto,
  UpdateInstallationStatusDto,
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
  CreateMachineDto,
  UpdateMachineDto,
  ToggleMachineWorkstationDto,
  CreateMachineServicePlanDto,
  UpdateMachineServicePlanDto,
  CompleteMachineServiceDto,
  CreateMachineEventDto,
  RecordMachineUsageDto,
  ServicePartDto,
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
  WorkshopServiceRateDto,
  SubmitOrderMeasurementDto,
  QuoteWoodOrderDto,
  ConfirmWoodOrderDto,
  MarkOrderLostDto,
  AuthorizeProductionDto,
  ApproveOrderCncDto,
  ResolveControlCenterQcDto,
  SaveLockedNestingPlanDto,
  SaveWoodOrderDraftDto,
  UpdateWoodOrderDraftMetaDto,
  LockWoodOrderDraftDto,
  DuplicateWoodOrderDraftDto,
  BulkWoodOrderDraftIdsDto,
  AssignCustomerToDraftDto,
  ConvertDraftToOrderDto,
  AnalyzeDesignPhotoDto,
  CheckOrderMaterialsStockDto,
  ProcureOrderShortagesDto,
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
} from './dto/wood-industry.dto';
import { DesignPhotoAnalyzerService } from './design-photo-analyzer.service';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopVeneerService } from './workshop-veneer.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { ReadNetworkScaleDto, RecalculatePaintRecipeDto } from './dto/workshop-paint.dto';
import {
  ConsumeVeneerStockDto,
  CreateVeneerStockDto,
  PlanVeneerLayoutDto,
  UpdateVeneerStockDto,
} from './dto/workshop-veneer.dto';
import {
  IssuePieceLabelDto,
  StartWorkSessionDto,
} from './dto/workshop-tracking.dto';
import {
  ApplyStationTeamCollaborationDto,
  FinishCollaborationDto,
  JoinCollaborationDto,
  UpdateCollaborationSharesDto,
} from './dto/workshop-collaboration.dto';
import {
  CreateShiftHandoverDto,
  CreateStationMemoryNoteDto,
  DefectDossierQueryDto,
  ReportDefectDossierDto,
  ReviewDefectDossierDto,
  StationMemoryQueryDto,
} from './dto/phase7-workshop.dto';
import { DefectDossierService } from './defect-dossier.service';
import { StationMemoryService } from './station-memory.service';
import { QualityKpiService } from './quality-kpi.service';
import { AfterSalesService } from '../crm/after-sales.service';
import { SubmitSatisfactionDto } from '../crm/dto/after-sales.dto';

@Controller('wood-industry')
@Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
export class WoodIndustryController {
  constructor(private readonly woodService: WoodIndustryService, private readonly sheetReceipts: SheetReceiptsService, private readonly sheetDeliveries: WorkshopSheetDeliveriesService, private readonly packing: WorkshopPackingService, private readonly tracking: WorkshopTrackingService, private readonly events: EventsGateway, private readonly reminders: MaintenanceReminderService, private readonly collaborations: WorkshopCollaborationService, private readonly workshopPaint: WorkshopPaintService, private readonly workshopVeneer: WorkshopVeneerService, @Optional() private readonly designPhotoAnalyzer?: DesignPhotoAnalyzerService, @Optional() private readonly defectDossiers?: DefectDossierService, @Optional() private readonly stationMemory?: StationMemoryService, @Optional() private readonly qualityKpis?: QualityKpiService, @Optional() private readonly afterSales?: AfterSalesService) {}

  private async publishWorkshopChange<T>(operation: Promise<T>) {
    const result = await operation;
    this.events.broadcast({ type: 'workshop.changed' });
    return result;
  }

  private extractActorUserId(req: any): string {
    const userId = String(req?.user?.userId ?? req?.user?.id ?? '').trim();
    if (!userId) {
      throw new UnauthorizedException('شناسه کاربر معتبر نیست.');
    }
    return userId;
  }

  private resolveAuthenticatedScanOperatorName(req?: any): string {
    if (req?.kioskOperator) {
      const kioskName =
        String(req.kioskOperator.fullName ?? '').trim() ||
        String(req.kioskOperator.personnelCode ?? '').trim();
      if (kioskName) {
        return kioskName;
      }
      throw new BadRequestException({
        error: 'OPERATOR_IDENTITY_REQUIRED',
        message:
          'هویت اپراتور معتبر برای ثبت اسکن مشخص نیست. لطفاً با حساب کاربری معتبر یا پین اپراتور وارد شوید.',
      });
    }

    const kioskRequired = String(
      req?.headers?.['x-kiosk-operator-required'] ?? '',
    )
      .trim()
      .toLowerCase();
    if (kioskRequired === '1' || kioskRequired === 'true') {
      throw new UnauthorizedException({
        error: 'OPERATOR_TOKEN_EXPIRED',
        message:
          'اعتبار پین اپراتور ایستگاه به پایان رسیده است — برای ثبت عملیات دوباره پین وارد کنید.',
      });
    }

    const userName =
      String(req?.user?.fullName ?? '').trim() ||
      String(req?.user?.username ?? '').trim();
    if (userName) {
      return userName;
    }

    throw new BadRequestException({
      error: 'OPERATOR_IDENTITY_REQUIRED',
      message:
        'هویت اپراتور معتبر برای ثبت اسکن مشخص نیست. لطفاً با حساب کاربری معتبر یا پین اپراتور وارد شوید.',
    });
  }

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
  lockOrderDraft(
    @Param('id') id: string,
    @Req() req: any,
    @Body() dto?: LockWoodOrderDraftDto,
  ) {
    const userId = this.extractActorUserId(req);
    return this.woodService.lockOrderDraft(id, userId, req?.user, dto);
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

  @Get('service-rates')
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES, Role.STAFF)
  listServiceRates() { return this.woodService.listServiceRates(); }

  @Post('service-rates')
  @Roles(Role.ADMIN, Role.MANAGER)
  saveServiceRate(@Body() dto: WorkshopServiceRateDto) { return this.woodService.saveServiceRate(dto); }

  @Get('orders/:id/sheets')
  listSheets(@Param('id') id: string) {
    return this.sheetReceipts.list(id);
  }

  @Post('orders/:id/sheets')
  issueSheets(@Param('id') id: string, @Body() data: IssueSheetsDto, @Req() req: { user: { userId: string } }) {
    return this.sheetReceipts.record(id, req.user.userId, { kind: 'issue', data });
  }

  @Post('orders/:id/sheets/:issueId/returns')
  returnSheets(@Param('id') id: string, @Param('issueId') issueId: string, @Body() data: ReturnSheetsDto, @Req() req: { user: { userId: string } }) {
    return this.sheetReceipts.record(id, req.user.userId, { kind: 'return', issueId, data });
  }

  @Post('orders/:id/sheets/:issueId/offcuts')
  returnOffcut(@Param('id') id: string, @Param('issueId') issueId: string, @Body() data: ReturnOffcutDto, @Req() req: { user: { userId: string } }) {
    return this.sheetReceipts.record(id, req.user.userId, { kind: 'offcut', issueId, data });
  }

  @Get('purchases/:purchaseId/sheet-deliveries')
  @Roles(Role.ADMIN, Role.MANAGER)
  purchasedSheetDeliverySummary(@Param('purchaseId') purchaseId: string) {
    return this.sheetDeliveries.summary(purchaseId);
  }

  @Post('purchases/:purchaseId/sheet-deliveries')
  @Roles(Role.ADMIN, Role.MANAGER)
  deliverPurchasedSheets(@Param('purchaseId') purchaseId: string, @Body() data: DeliverPurchasedSheetsDto, @Req() req: { user: { userId: string } }) {
    return this.publishWorkshopChange(this.sheetDeliveries.deliver(purchaseId, data, req.user?.userId));
  }

  // ───────────────────────── ثبت و مدیریت سفارش صنایع چوب (B2B / B2C) ─────────────────────────
  @Get('management-report')
  @Roles(Role.ADMIN, Role.MANAGER)
  managementReport(@Query('startDate') start: string, @Query('endDate') end: string) {
    return this.woodService.managementReport(start, end);
  }

  @Get('daily-tracking')
  @Roles(Role.ADMIN, Role.MANAGER)
  dailyTracking(@Query('start') start: string, @Query('end') end: string) {
    return this.woodService.dailyTracking(start, end);
  }

  @Get('orders')
  async getOrders(
    @Req() req: any,
    @Query('customerName') customerName?: string,
    @Query('customerId') customerId?: string,
    @Query('referrerId') referrerId?: string,
    @Query('intakeStage') intakeStage?: string,
  ) {
    return this.woodService.getOrders({
      customerName,
      customerId,
      referrerId,
      intakeStage,
      currentUserId: req?.user?.userId ?? req?.user?.id,
    });
  }

  @Get('orders/pending-release')
  getPendingReleaseOrders(@Req() req: any) {
    return this.woodService.getOrders({
      pendingRelease: true,
      currentUserId: req?.user?.userId ?? req?.user?.id,
    });
  }

  @Get('orders/:id')
  async getOrderById(@Param('id') id: string, @Req() req: any) {
    return this.woodService.getOrderById(id, req?.user?.userId ?? req?.user?.id);
  }

  @Get('orders/:id/cnc-review')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  async getOrderCncReview(@Param('id') id: string) {
    return this.woodService.getOrderCncReview(id);
  }

  @Post('orders/:id/cnc-approval')
  @Roles(Role.ADMIN, Role.MANAGER)
  async approveOrderCnc(
    @Param('id') id: string,
    @Body() dto: ApproveOrderCncDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(this.woodService.approveOrderCnc(id, dto, req?.user));
  }

  @Post('orders')
  async createWoodProductionOrder(@Body() dto: CreateWoodOrderDto) {
    return this.publishWorkshopChange(this.woodService.createWoodProductionOrder(dto));
  }

  @Post('orders/:id/measurement')
  async recordOrderMeasurement(
    @Param('id') id: string,
    @Body() dto: SubmitOrderMeasurementDto,
  ) {
    return this.publishWorkshopChange(this.woodService.recordMeasurement(id, dto));
  }

  @Post('orders/:id/quote')
  async quoteWoodOrder(
    @Param('id') id: string,
    @Body() dto: QuoteWoodOrderDto,
  ) {
    return this.publishWorkshopChange(this.woodService.quoteOrder(id, dto));
  }

  @Post('orders/:id/confirm')
  async confirmWoodOrder(
    @Param('id') id: string,
    @Body() dto: ConfirmWoodOrderDto,
  ) {
    return this.publishWorkshopChange(this.woodService.confirmOrder(id, dto));
  }

  @Post('orders/:id/mark-lost')
  async markWoodOrderLost(
    @Param('id') id: string,
    @Body() dto: MarkOrderLostDto,
  ) {
    return this.publishWorkshopChange(this.woodService.markOrderLost(id, dto));
  }

  @Post('orders/:id/advance-stage')
  @Roles(Role.ADMIN, Role.MANAGER)
  async advanceOrderStage(
    @Param('id') id: string,
    @Body() dto: AdvanceStageDto,
    @Req() req?: any,
  ) {
    return this.publishWorkshopChange(this.woodService.advanceOrderStage(id, dto, req?.user));
  }

  @Post('orders/:id/accept-station')
  async acceptStationWork(
    @Param('id') id: string,
    @Body() dto: { operatorName?: string },
    @Req() req?: any,
  ) {
    const operatorName =
      req?.kioskOperator?.fullName ||
      req?.kioskOperator?.personnelCode ||
      req?.user?.fullName ||
      req?.user?.username ||
      dto?.operatorName;
    return this.publishWorkshopChange(
      this.woodService.acceptStationWork(id, operatorName, req?.user),
    );
  }

  @Get('orders/:id/station-batch-review')
  async getStationBatchReview(
    @Param('id') id: string,
    @Query('stationCode') stationCode: string,
  ) {
    return this.woodService.getStationBatchReview(id, stationCode);
  }

  @Post('orders/:id/station-batch-review')
  async processStationBatchReview(
    @Param('id') id: string,
    @Body() dto: StationBatchReviewDto,
    @Req() req: any,
  ) {
    const kioskOperatorName =
      String(req?.kioskOperator?.fullName ?? '').trim() ||
      String(req?.kioskOperator?.personnelCode ?? '').trim();
    const effectiveDto = kioskOperatorName
      ? { ...dto, operatorName: kioskOperatorName }
      : dto;
    return this.publishWorkshopChange(
      this.woodService.processStationBatchReview(id, effectiveDto, req?.user),
    );
  }

  @Post('orders/:id/authorize-production')
  @Roles(Role.ADMIN, Role.MANAGER)
  async authorizeProductionRelease(
    @Param('id') id: string,
    @Body() dto: AuthorizeProductionDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(this.woodService.authorizeProductionRelease(id, dto, req?.user));
  }

  @Post('orders/:id/project-group')
  @Roles(Role.ADMIN, Role.MANAGER)
  async ensureOrderProjectGroup(@Param('id') id: string, @Req() req: any) {
    return this.woodService.ensureOrderProjectGroup(id, req?.user);
  }

  @Public()
  @Post('public/designer-orders')
  async createDesignerOrder(@Body() dto: CreateDesignerOrderDto) {
    return this.woodService.createDesignerOrder(dto);
  }

  @Public()
  @Get('public/designer-orders/:code')
  async getDesignerOrder(@Param('code') code: string) {
    return this.woodService.getDesignerOrder(code);
  }

  /** تبدیل سفارش طراحی آنلاین به سفارش تولید — نیازمند احراز هویت (عملیات تولید) */
  @Post('designer-orders/:code/promote')
  async promoteDesignerOrder(
    @Param('code') code: string,
    @Body() dto: PromoteDesignerOrderDto,
  ) {
    return this.publishWorkshopChange(this.woodService.promoteDesignerOrderToProduction(code, dto));
  }

  @Post('orders/:id/tracking-token')
  async generateTrackingToken(@Param('id') id: string) {
    return this.woodService.generateTrackingToken(id);
  }

  @Patch('orders/:id/progress')
  async updateOrderProgress(
    @Param('id') id: string,
    @Body() dto: { progressPercent: number; estimatedCompletionDate?: string },
  ) {
    return this.woodService.updateOrderProgress(id, dto);
  }

  @Post('orders/:id/finish-packing')
  finishPacking(@Param('id') id: string, @Body() dto: FinishPackingDto, @Req() req: any) {
    return this.publishWorkshopChange(this.packing.finish(id, dto, req.user));
  }

  @Post('orders/:id/close')
  async closeOrder(
    @Param('id') id: string,
    @Body() dto: { notes?: string },
  ) {
    return this.woodService.closeOrder(id, dto?.notes);
  }

  @Post('orders/:id/reopen')
  async reopenOrder(@Param('id') id: string) {
    return this.woodService.reopenOrder(id);
  }

  @Post('orders/:id/pause')
  async togglePauseOrder(
    @Param('id') id: string,
    @Body() dto: { isPaused?: boolean; reason?: string },
  ) {
    return this.woodService.togglePauseOrder(id, dto);
  }

  @Delete('orders/:id')
  async deleteOrCancelOrder(
    @Param('id') id: string,
    @Query('hardDelete') hardDelete?: string,
    @Query('reason') reason?: string,
  ) {
    return this.woodService.deleteOrCancelOrder(id, hardDelete === 'true', reason);
  }

  @Get('orders/:id/stage-updates')
  async getStageUpdates(@Param('id') orderId: string) {
    return this.woodService.getStageUpdates(orderId);
  }

  @Post('orders/:id/stage-updates')
  async addStageUpdate(
    @Param('id') orderId: string,
    @Body() dto: CreateStageUpdateDto,
  ) {
    return this.woodService.addStageUpdate(orderId, dto);
  }

  @Post('orders/:id/send-tracking-sms')
  async sendTrackingLinkSms(
    @Param('id') id: string,
    @Body() dto: { mobile?: string },
  ) {
    return this.woodService.sendTrackingLinkSms(id, dto?.mobile);
  }

  @Public()
  @Get('public/track/:token')
  async getPublicTracking(@Param('token') token: string) {
    return this.woodService.getPublicTracking(token);
  }

  @Public()
  @Post('public/track/:token/satisfaction')
  async submitPublicSatisfaction(
    @Param('token') token: string,
    @Body() dto: SubmitSatisfactionDto,
  ) {
    if (!this.afterSales) {
      throw new BadRequestException('سرویس ثبت رضایت در حال حاضر در دسترس نیست.');
    }
    return this.afterSales.submitPublicSatisfactionByToken(token, dto);
  }

  @Get('formulas/:id/stock')
  checkFormulaStock(@Param('id') id: string, @Query('quantity') quantity: string, @Query('warehouseId') warehouseId?: string) {
    return this.woodService.checkBomStock(id, Number(quantity), warehouseId);
  }

  @Post('stock/check-materials')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  checkOrderMaterialsStock(@Body() dto: CheckOrderMaterialsStockDto) {
    return this.woodService.checkOrderMaterialsStock(dto);
  }

  @Get('orders/:id/shortage-procurement')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  getOrderShortageProcurement(@Param('id') id: string) {
    return this.woodService.getOrderShortageProcurement(id);
  }

  @Post('orders/:id/procure-shortages')
  @Roles(Role.ADMIN, Role.MANAGER)
  procureOrderShortages(
    @Param('id') id: string,
    @Body() dto: ProcureOrderShortagesDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(
      this.woodService.procureOrderShortages(id, dto, req?.user),
    );
  }

  @Post('orders/:id/reconcile-shortages')
  @Roles(Role.ADMIN, Role.MANAGER)
  reconcileOrderShortages(@Param('id') id: string) {
    return this.woodService.reconcileOrderShortages(id);
  }

  /** ارسال لیست اقلام یراق‌آلات / متریال BOM سفارش به عنوان کار جمع‌آوری (PICK) در اپ انبار */
  @Post('orders/:id/hardware-pick-task')
  createHardwarePickTask(
    @Param('id') id: string,
    @Req() req?: { user?: { userId?: string; id?: string } },
  ) {
    return this.woodService.createHardwarePickTask(
      id,
      req?.user?.userId ?? req?.user?.id,
    );
  }

  /** محاسبهٔ دوبارهٔ کسری همهٔ سفارش‌های باز — بعد از رسید خرید یا تغییر مصرف. */
  @Post('shortages/reconcile-all')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  reconcileAllOrderShortages() {
    return this.woodService.reconcileAllOrderShortages();
  }

  @Get('orders/:id/feasibility')
  async checkOrderMaterialsFeasibility(
    @Param('id') id: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.woodService.checkOrderMaterialsFeasibility(id, warehouseId);
  }

  // ───────────────────────── لیست برش قطعات ─────────────────────────
  @Get('orders/:id/cutting-list')
  async getCuttingList(@Param('id') orderId: string) {
    return this.woodService.getCuttingList(orderId);
  }

  @Post('cutting-list')
  async addCuttingItem(@Body() dto: AddCuttingItemDto) {
    return this.woodService.addCuttingItem(dto);
  }

  // ───────────────────────── پروفیل و شیشه ─────────────────────────
  @Get('orders/:id/profiles')
  async getWoodProfiles(@Param('id') orderId: string) {
    return this.woodService.getWoodProfiles(orderId);
  }

  @Post('profiles')
  async addWoodProfile(@Body() dto: AddProfileGlassDto) {
    return this.woodService.addWoodProfile(dto);
  }

  // ───────────────────────── اسکن بارکد کارگاهی (Scan Monitor) ─────────────────────────
  @Post('scan')
  async processShopFloorScan(@Body() dto: ProcessScanDto, @Req() req?: any) {
    const operatorName = this.resolveAuthenticatedScanOperatorName(req);
    return this.publishWorkshopChange(
      this.woodService.processShopFloorScan({ ...dto, operatorName }, req?.user),
    );
  }

  @Get('scans/recent')
  async getRecentScanLogs(@Query('limit') limit?: string) {
    return this.woodService.getRecentScanLogs(limit ? parseInt(limit, 10) : 20);
  }

  // ───────────────────────── گزارش جامع تولید (FlexERP Matrix Overview) ─────────────────────────
  @Get('matrix-report')
  async getComprehensiveProductionMatrix() {
    return this.woodService.getComprehensiveProductionMatrix();
  }

  // ───────────────────────── بارگیری، اعزام و نصب ─────────────────────────
  @Get('installations')
  async getInstallationOrders(@Query('customerId') customerId?: string) {
    return this.woodService.getInstallationOrders(customerId);
  }

  @Post('installations')
  async createInstallationOrder(@Body() dto: CreateInstallationDto) {
    return this.woodService.createInstallationOrder(dto);
  }

  @Patch('installations/:id/status')
  async updateInstallationStatus(
    @Param('id') id: string,
    @Body() dto: UpdateInstallationStatusDto,
  ) {
    return this.woodService.updateInstallationStatus(id, dto);
  }

  // ───────────────────────── قرارداد پروژه‌ها و پرداخت‌های مرحله‌ای ─────────────────────────
  @Get('contracts')
  async getAllProjectContracts() {
    return this.woodService.getAllProjectContracts();
  }

  @Get('orders/:id/contract')
  async getProjectContract(@Param('id') orderId: string) {
    return this.woodService.getProjectContract(orderId);
  }

  @Post('contracts')
  async createOrUpdateProjectContract(@Body() dto: CreateProjectContractDto) {
    return this.woodService.createOrUpdateProjectContract(dto);
  }

  @Post('contracts/payments')
  async recordProjectPayment(
    @Body() dto: RecordProjectPaymentDto,
    @Req() req: any,
  ) {
    return this.woodService.recordProjectPayment(dto, req?.user);
  }

  // ───────────────────────── موتور BOM پارامتریک و خروجی Cut Rite ─────────────────────────
  @Post('parametric-bom/calculate')
  async calculateParametricBom(@Body() dto: ParametricBomDto) {
    return this.woodService.calculateParametricBom(dto);
  }

  @Post('orders/:id/apply-parametric-bom')
  async applyParametricBomToOrder(
    @Param('id') orderId: string,
    @Body() dto: ParametricBomDto,
  ) {
    return this.woodService.applyParametricBomToOrder(orderId, dto);
  }

  @Get('orders/:id/export-cut-rite')
  async exportCutRiteCsv(@Param('id') orderId: string) {
    const csv = await this.woodService.exportCutRiteCsv(orderId);
    return { csv, filename: `CutRite_${orderId}.csv` };
  }

  // ───────────────────────── امضای دیجیتال لمسی کارفرما ─────────────────────────
  @Post('orders/:id/signature')
  async saveCustomerSignature(
    @Param('id') orderId: string,
    @Body() dto: SaveCustomerSignatureDto,
  ) {
    return this.woodService.saveCustomerSignature(orderId, dto);
  }

  @Public()
  @Post('public/track/:token/signature')
  async savePublicSignature(
    @Param('token') token: string,
    @Body() dto: SaveCustomerSignatureDto,
  ) {
    return this.woodService.savePublicSignature(token, dto);
  }

  // ───────────────────────── پوستر کاردو (نمایشگاه پروژه‌ها) ─────────────────────────
  @Get('posters')
  async getProjectPosts() {
    return this.woodService.getProjectPosts();
  }

  @Post('posters')
  async createProjectPost(@Body() dto: CreateProjectPostDto) {
    return this.woodService.createProjectPost(dto);
  }

  @Post('posters/:id/like')
  async likeProjectPost(@Param('id') id: string) {
    return this.woodService.likeProjectPost(id);
  }

  @Post('posters/:id/comments')
  async addPostComment(
    @Param('id') id: string,
    @Body() dto: AddPostCommentDto,
  ) {
    return this.woodService.addPostComment(id, dto);
  }

  // ───────────────────────── انبار پرتی‌های مفید (Offcuts) ─────────────────────────
  @Get('offcuts')
  async getOffcuts(
    @Query('materialType') materialType?: string,
    @Query('status') status?: string,
    @Query('barcode') barcode?: string,
  ) {
    return this.woodService.getOffcuts({ materialType, status, barcode });
  }

  /** پیشنهادهای فقط‌خواندنی؛ هیچ رزرو/مصرفی انجام نمی‌شود. */
  @Get('offcuts/suggestions')
  async getOffcutSuggestions(
    @Query('orderId') orderId: string,
    @Query('clearanceMm') clearanceMm?: string,
    @Query('maxSuggestions') maxSuggestions?: string,
    @Query('role') role?: string,
    @Query('requireCaliperVerified') requireCaliperVerified?: string,
  ) {
    return this.woodService.suggestOffcutsForOrder(orderId, {
      clearanceMm: clearanceMm == null ? undefined : Number(clearanceMm),
      maxSuggestions: maxSuggestions == null ? undefined : Number(maxSuggestions),
      ...(role === 'VISIBLE_FACADE' || role === 'HIDDEN_SUBSTRUCTURE' || role === 'LAMINATION_CORE'
        ? { role }
        : {}),
      ...(requireCaliperVerified !== undefined
        ? { requireCaliperVerified: requireCaliperVerified === 'true' || requireCaliperVerified === '1' }
        : {}),
    });
  }

  @Get('orders/:id/offcut-suggestions')
  async getOrderOffcutSuggestions(
    @Param('id') id: string,
    @Query('clearanceMm') clearanceMm?: string,
    @Query('maxSuggestions') maxSuggestions?: string,
    @Query('role') role?: string,
    @Query('requireCaliperVerified') requireCaliperVerified?: string,
  ) {
    return this.woodService.suggestOffcutsForOrder(id, {
      clearanceMm: clearanceMm == null ? undefined : Number(clearanceMm),
      maxSuggestions: maxSuggestions == null ? undefined : Number(maxSuggestions),
      ...(role === 'VISIBLE_FACADE' || role === 'HIDDEN_SUBSTRUCTURE' || role === 'LAMINATION_CORE'
        ? { role }
        : {}),
      ...(requireCaliperVerified !== undefined
        ? { requireCaliperVerified: requireCaliperVerified === 'true' || requireCaliperVerified === '1' }
        : {}),
    });
  }

  @Post('offcuts')
  async createOffcut(@Body() dto: CreateOffcutDto) {
    return this.woodService.createOffcut(dto);
  }

  @Patch('offcuts/:id/measurement')
  async updateOffcutMeasurement(
    @Param('id') id: string,
    @Body() dto: UpdateOffcutMeasurementDto,
    @Req() req?: any,
  ) {
    return this.woodService.updateOffcutMeasurement(id, dto, req?.user);
  }

  @Post('offcuts/:id/claim')
  async claimOffcut(
    @Param('id') id: string,
    @Body() dto: ClaimOffcutDto,
    @Req() req: { user?: { userId?: string } },
  ) {
    return this.woodService.claimOffcut(id, dto, req.user?.userId);
  }

  @Post('offcuts/:id/consume')
  async consumeOffcut(
    @Param('id') id: string,
    @Body() dto: ConsumeOffcutDto,
    @Req() req: { user?: { userId?: string } },
  ) {
    return this.woodService.consumeOffcut(id, dto, req.user?.userId);
  }

  // ───────────────────────── اتاق رنگ، فرمول ترکیب و ترازوی دیجیتال ─────────────────────────
  @Get('paint/inventory')
  getPaintWarehouseInventory(
    @Query('warehouseId') warehouseId?: string,
    @Query('q') q?: string,
  ) {
    return this.workshopPaint.listPaintWarehouseStock(warehouseId, q);
  }

  @Post('paint/read-scale')
  readNetworkScale(@Body() dto: ReadNetworkScaleDto) {
    return this.workshopPaint.readNetworkScale(dto);
  }

  @Post('paint/recalculate')
  recalculatePaintRecipe(@Body() dto: RecalculatePaintRecipeDto) {
    return this.workshopPaint.calculateAndAdjustRecipe(dto);
  }

  @Post('paint/calculate')
  calculatePaintRecipe(@Body() dto: CalculatePaintRecipeDto) {
    return this.woodService.calculatePaintRecipe(dto);
  }

  @Get('paint/batches')
  async getPaintBatches(@Query('productionOrderId') productionOrderId?: string) {
    return this.woodService.getPaintBatches(productionOrderId);
  }

  @Post('paint/batches')
  async createPaintBatch(
    @Body() dto: CreatePaintBatchDto,
    @Req() req?: { user?: { userId?: string; id?: string; fullName?: string; username?: string } },
  ) {
    return this.publishWorkshopChange(
      this.workshopPaint.createPaintBatchWithStock(dto, req?.user),
    );
  }

  // ───────────────────────── انبار رول روکش / ممبران وکیوم و چیدمان قطعات ─────────────────────────
  @Get('veneer/stock')
  listVeneerStock(
    @Query('stockKind') stockKind?: string,
    @Query('colorCode') colorCode?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
  ) {
    return this.workshopVeneer.listStock({ stockKind, colorCode, status, q });
  }

  @Get('veneer/summary')
  getVeneerSummary() {
    return this.workshopVeneer.getColorAndStockSummary();
  }

  @Get('veneer/stock/resolve/:scan')
  resolveVeneerStock(@Param('scan') scan: string) {
    return this.workshopVeneer.resolveByScan(scan);
  }

  @Post('veneer/stock')
  createVeneerStock(@Body() dto: CreateVeneerStockDto) {
    return this.publishWorkshopChange(this.workshopVeneer.createStock(dto));
  }

  @Patch('veneer/stock/:id')
  updateVeneerStock(@Param('id') id: string, @Body() dto: UpdateVeneerStockDto) {
    return this.publishWorkshopChange(this.workshopVeneer.updateStock(id, dto));
  }

  @Post('veneer/plan-layout')
  planVeneerRollLayout(@Body() dto: PlanVeneerLayoutDto) {
    return this.workshopVeneer.planVeneerRollLayout(dto);
  }

  @Post('veneer/consume')
  consumeVeneerStock(
    @Body() dto: ConsumeVeneerStockDto,
    @Req() req?: { user?: { userId?: string; id?: string; fullName?: string; username?: string } },
  ) {
    return this.publishWorkshopChange(this.workshopVeneer.consumeVeneer(dto, req?.user));
  }

  @Get('veneer/consumptions')
  listVeneerConsumptions(
    @Query('productionOrderId') productionOrderId?: string,
    @Query('veneerStockId') veneerStockId?: string,
    @Query('colorCode') colorCode?: string,
  ) {
    return this.workshopVeneer.listConsumptions({
      productionOrderId,
      veneerStockId,
      colorCode,
    });
  }

  // ───────────────────────── ابزارآلات — پایش استهلاک + پرونده ─────────────────────────
  @Roles(Role.ADMIN)
  @Get('fixed-assets')
  listAssets(){ return this.woodService.listAssets(); }

  @Roles(Role.ADMIN)
  @Post('fixed-assets')
  registerAsset(@Body() dto:RegisterAssetDto,@Req() req:{user:{userId:string}}){
    return this.woodService.registerAsset(req.user.userId,dto);
  }

  @Roles(Role.ADMIN)
  @Post('fixed-assets/:id/actions')
  postAsset(@Param('id') id:string,@Body() dto:AssetActionDto,@Req() req:{user:{userId:string}}){
    return this.woodService.postAsset(req.user.userId,id,dto);
  }

  @Get('tools')
  async getWorkshopTools() {
    return this.woodService.getWorkshopTools();
  }

  /** رزولوشن نتیجهٔ اسکن (URL برچسب QR، بارکد ابزار یا کد) → پروندهٔ ابزار */
  @Get('tools/barcode/:scan')
  async resolveToolByScan(@Param('scan') scan: string) {
    return this.woodService.resolveWorkshopToolByScan(decodeURIComponent(scan));
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools')
  async createWorkshopTool(
    @Body() dto: CreateWorkshopToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createWorkshopTool(dto, req.user?.userId);
  }

  /** پروندهٔ کامل یک ابزار: شناسنامه + عکس‌ها + تاریخچهٔ رویدادها */
  @Get('tools/:id')
  async getWorkshopTool(@Param('id') id: string) {
    return this.woodService.getWorkshopTool(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('tools/:id')
  async updateWorkshopTool(
    @Param('id') id: string,
    @Body() dto: UpdateWorkshopToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.updateWorkshopTool(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('tools/:id')
  async deleteWorkshopTool(@Param('id') id: string) {
    return this.woodService.deleteWorkshopTool(id);
  }

  @Post('tools/:id/usage')
  async recordToolUsage(
    @Param('id') id: string,
    @Body() dto: RecordToolUsageDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.recordToolUsage(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/:id/sharpen')
  async sendToolToSharpening(
    @Param('id') id: string,
    @Body() dto: SharpenToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.sendToolToSharpening(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/:id/return')
  async returnToolFromSharpening(
    @Param('id') id: string,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.returnToolFromSharpening(id, req.user?.userId);
  }

  /** تاریخچهٔ رویدادهای پروندهٔ ابزار (تیزکاری، کارکرد، خرابی و…) */
  @Get('tools/:id/events')
  async listToolEvents(@Param('id') id: string, @Query('limit') limit?: string) {
    return this.woodService.listToolEvents(id, limit ? Number(limit) : 100);
  }

  /** افزودن دستی رویداد به پرونده: خرابی، تعمیر، یادداشت و… */
  @Post('tools/:id/events')
  async addToolEvent(
    @Param('id') id: string,
    @Body() dto: CreateToolEventDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.addToolEvent(id, dto, req.user?.userId);
  }

  // ───────────────────────── تحویل / پس‌گرفتن ابزار (Check-out / Check-in) ─────────────────────────
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/:id/assign')
  async assignTool(
    @Param('id') id: string,
    @Body() dto: AssignToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.assignTool(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/:id/release')
  async releaseTool(
    @Param('id') id: string,
    @Body() dto: ReleaseToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.releaseTool(id, dto, req.user?.userId);
  }

  // ───────────────────────── نگهداری پیشگیرانهٔ ابزار (PM) ─────────────────────────
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/:id/maintenance')
  async createToolMaintenance(
    @Param('id') id: string,
    @Body() dto: CreateToolMaintenanceDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createToolMaintenance(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('tools/maintenance/:maintenanceId')
  async updateToolMaintenance(
    @Param('maintenanceId') maintenanceId: string,
    @Body() dto: UpdateToolMaintenanceDto,
  ) {
    return this.woodService.updateToolMaintenance(maintenanceId, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('tools/maintenance/:maintenanceId')
  async deleteToolMaintenance(@Param('maintenanceId') maintenanceId: string) {
    return this.woodService.deleteToolMaintenance(maintenanceId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('tools/maintenance/:maintenanceId/complete')
  async completeToolMaintenance(
    @Param('maintenanceId') maintenanceId: string,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.completeToolMaintenance(maintenanceId, req.user?.userId);
  }

  // ───────────────────────── دستگاه‌ها و ماشین‌آلات کارگاهی — پرونده + سرویس دوره‌ای ─────────────────────────
  @Get('machines')
  async getMachines(@Query('stationCode') stationCode?: string) {
    return this.woodService.getMachines(stationCode?.toUpperCase());
  }

  /** گزارش ماهانهٔ نگهداری — هزینه و تعداد سرویس به‌تفکیک دستگاه/ایستگاه */
  @Get('machines/maintenance-report')
  async getMaintenanceReport(@Query('from') from?: string, @Query('to') to?: string) {
    return this.woodService.getMaintenanceReport(from, to);
  }

  /** اجرای دستی چرخهٔ یادآور سررسید (تست و دکمهٔ مدیر) */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines/reminders/run')
  async runMaintenanceReminders() {
    return this.reminders.runReminderCycle();
  }

  /** همگام‌سازی و ایجاد ایستگاه کاری مستقل برای دستگاه‌های موجود */
  @Post('machines/sync-workstations')
  @Roles(Role.ADMIN, Role.MANAGER)
  async syncMachineWorkstations() {
    return this.woodService.backfillDedicatedMachineWorkstations();
  }

  /** رزولوشن نتیجهٔ اسکن (URL برچسب QR، شمارهٔ سریال یا کد) → پروندهٔ دستگاه */
  @Get('machines/barcode/:scan')
  async resolveMachineByScan(@Param('scan') scan: string) {
    return this.woodService.resolveMachineByScan(decodeURIComponent(scan));
  }

  /** پروندهٔ کامل دستگاه */
  @Get('machines/:id')
  async getMachine(@Param('id') id: string) {
    return this.woodService.getMachine(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines')
  async createMachine(
    @Body() dto: CreateMachineDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createMachine(dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('machines/:id')
  async updateMachine(
    @Param('id') id: string,
    @Body() dto: UpdateMachineDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.updateMachine(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('machines/:id')
  async deleteMachine(@Param('id') id: string) {
    return this.woodService.deleteMachine(id);
  }

  /** فعال یا غیرفعال کردن ایستگاه کاری مستقلِ اختصاصی برای یک دستگاه */
  @Patch('machines/:id/workstation')
  @Roles(Role.ADMIN, Role.MANAGER)
  async toggleMachineWorkstation(
    @Param('id') id: string,
    @Body() dto: ToggleMachineWorkstationDto,
  ) {
    return this.woodService.toggleMachineWorkstation(id, dto.enabled);
  }

  /** ثبت کارکرد دستگاه (ساعت/متر) */
  @Post('machines/:id/usage')
  async recordMachineUsage(
    @Param('id') id: string,
    @Body() dto: RecordMachineUsageDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.recordMachineUsage(id, dto, req.user?.userId);
  }

  /** افزودن برنامهٔ سرویس دوره‌ای */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines/:id/service-plans')
  async createMachineServicePlan(
    @Param('id') id: string,
    @Body() dto: CreateMachineServicePlanDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createMachineServicePlan(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('machines/service-plans/:planId')
  async updateMachineServicePlan(
    @Param('planId') planId: string,
    @Body() dto: UpdateMachineServicePlanDto,
  ) {
    return this.woodService.updateMachineServicePlan(planId, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete('machines/service-plans/:planId')
  async deleteMachineServicePlan(@Param('planId') planId: string) {
    return this.woodService.deleteMachineServicePlan(planId);
  }

  /** ثبت انجام شدن سرویس — چک‌لیست + هزینه + عکس + تکنسین */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines/service-plans/:planId/complete')
  async completeMachineService(
    @Param('planId') planId: string,
    @Body() dto: CompleteMachineServiceDto,
    @Req() req: { user: { userId: string } },
  ) {
    const plan = await this.woodService.getMachineServicePlan(planId);
    return this.woodService.completeMachineService(planId, plan.machineId, dto, req.user?.userId);
  }

  /** سرویس موردی/رفع خرابی بدون برنامهٔ دوره‌ای */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines/:id/service-runs')
  async completeAdHocMachineService(
    @Param('id') id: string,
    @Body() dto: CompleteMachineServiceDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.completeMachineService(null, id, dto, req.user?.userId);
  }

  /** رویداد دستی: خرابی، یادداشت و… */
  @Post('machines/:id/events')
  async addMachineEvent(
    @Param('id') id: string,
    @Body() dto: CreateMachineEventDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.addMachineEvent(id, dto, req.user?.userId);
  }

  // ───────────────────────── دستور کار تعمیرات (Work Order) ─────────────────────────
  /** دستور کارهای باز — لیست و داشبورد */
  @Get('work-orders')
  async listWorkOrders(@Query('status') status?: string, @Query('machineId') machineId?: string) {
    const statuses = status
      ? status.split(',').map((s) => s.toUpperCase().trim())
      : undefined;
    return this.woodService.listWorkOrders(statuses, machineId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('machines/:id/work-orders')
  async createWorkOrder(
    @Param('id') id: string,
    @Body() dto: CreateWorkOrderDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createWorkOrder(id, dto, req.user?.userId);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch('machines/work-orders/:workOrderId')
  async updateWorkOrder(
    @Param('workOrderId') workOrderId: string,
    @Body() dto: UpdateWorkOrderDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.updateWorkOrder(workOrderId, dto, req.user?.userId);
  }

  // ───────────────────────── بهای تمام‌شده و سود واقعی سفارش ─────────────────────────
  @Get('orders/:id/costing')
  @Roles(Role.ADMIN, Role.MANAGER)
  async getOrderCosting(@Param('id') id: string) {
    return this.woodService.getOrderCosting(id);
  }

  // ───────────────────────── پیش‌بینی هوشمند متریال، تخصیص پرتی و انبارداری در لحظه ─────────────────────────
  @Public()
  @Post('smart-estimator')
  async calculateSmartMaterialOptimization(@Body() dto: SmartMaterialEstimateDto) {
    return this.woodService.calculateSmartMaterialOptimization(dto);
  }

  // ───────────────────────── مدیریت ایستگاه‌های کاری سفارشی ─────────────────────────
  @Get('workstations')
  async getWorkstations() {
    return this.woodService.getWorkstations();
  }

  @Post('workstations')
  @Roles(Role.ADMIN, Role.MANAGER)
  async createWorkstation(@Body() dto: CreateWorkstationDto) {
    return this.woodService.createWorkstation(dto);
  }

  @Patch('workstations/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateWorkstation(@Param('id') id: string, @Body() dto: UpdateWorkstationDto) {
    return this.publishWorkshopChange(this.woodService.updateWorkstation(id, dto));
  }

  @Put('workstations/:code/team')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateWorkstationTeam(
    @Param('code') code: string,
    @Body() dto: UpdateWorkstationTeamDto,
  ) {
    return this.publishWorkshopChange(this.woodService.updateWorkstationTeam(code, dto));
  }

  @Delete('workstations/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  async deleteWorkstation(@Param('id') id: string) {
    return this.woodService.deleteWorkstation(id);
  }

  // ───────────────────────── تنظیم مسیر سفارشی سفارش ─────────────────────────
  @Patch('orders/:id/custom-route')
  @Roles(Role.ADMIN, Role.MANAGER)
  async updateOrderCustomRoute(
    @Param('id') id: string,
    @Body() dto: UpdateOrderRouteDto,
    @Req() req: any,
  ) {
    return this.woodService.updateOrderCustomRoute(id, dto, req?.user);
  }

  // ───────────────────────── ذخیره/به‌روزرسانی نقشه برش قفل‌شده (lockedNestingPlan) ─────────────────────────
  @Patch('orders/:id/locked-nesting-plan')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  async saveOrderLockedNestingPlan(
    @Param('id') id: string,
    @Body() dto: SaveLockedNestingPlanDto,
  ) {
    return this.publishWorkshopChange(
      this.woodService.saveOrderLockedNestingPlan(id, dto),
    );
  }

  // ───────────────────────── گیت کنترل کیفیت و تحویل بین‌ایستگاهی ─────────────────────────
  @Post('handover')
  async processStationHandover(@Body() dto: StationHandoverDto, @Req() req: any) {
    return this.publishWorkshopChange(this.woodService.processStationHandover(dto, req.user));
  }

  @Post('assemblies/bind-piece')
  async bindChildPieceToAssembly(@Body() dto: BindPieceToAssemblyDto, @Req() req: any) {
    return this.publishWorkshopChange(this.woodService.bindChildPieceToAssembly(dto, req?.user));
  }

  @Post('assemblies/pre-scrap-remake')
  async processPreAssemblyScrapRemake(@Body() dto: PreAssemblyScrapRemakeDto, @Req() req: any) {
    return this.publishWorkshopChange(this.woodService.processPreAssemblyScrapRemake(dto, req?.user));
  }

  @Post('assemblies/post-defect')
  async processPostAssemblyDefect(@Body() dto: PostAssemblyDefectDto, @Req() req: any) {
    return this.publishWorkshopChange(this.woodService.processPostAssemblyDefect(dto, req?.user));
  }

  @Post('orders/:id/expand-phase1-spec')
  async expandPhase1Spec(
    @Param('id') id: string,
    @Body() dto: ExpandPhase1SpecDto,
    @Req() req?: any,
  ) {
    return this.publishWorkshopChange(this.woodService.expandPhase1Spec(id, dto, req?.user));
  }

  @Post('orders/:id/compile-studio-draft')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async compileStudioDraft(
    @Param('id') id: string,
    @Body() dto: CompileStudioDraftDto,
    @Req() req: any,
  ) {
    this.extractActorUserId(req);
    return this.publishWorkshopChange(
      this.woodService.compileAndSyncStudioOrder(id, dto, req?.user),
    );
  }

  @Get('orders/:id/revisions')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async listOrderRevisions(@Param('id') id: string, @Req() req: any) {
    this.extractActorUserId(req);
    return this.woodService.listOrderRevisions(id, req?.user);
  }

  @Delete('orders/:id/studio-rows/:studioRowId')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async deleteStudioRow(
    @Param('id') id: string,
    @Param('studioRowId') studioRowId: string,
    @Query('expectedRevision') expectedRevision?: string,
    @Query('idempotencyKey') idempotencyKey?: string,
    @Query('reason') reason?: string,
    @Req() req?: any,
  ) {
    this.extractActorUserId(req);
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
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async getOrderEngineSnapshot(@Param('id') id: string, @Req() req: any) {
    this.extractActorUserId(req);
    return this.woodService.getOrderEngineSnapshot(id, req?.user);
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

  // ───────────────────────── صدور و چاپ مجدد برچسب هر نسخهٔ فیزیکی ─────────────────────────
  @Get('parts/:id/labels')
  async partLabels(@Param('id') id: string) {
    return this.tracking.partLabels(id);
  }

  @Post('parts/:id/labels')
  async issuePartLabel(
    @Param('id') id: string,
    @Body() dto: IssuePieceLabelDto,
    @Req() req: any,
  ) {
    return this.tracking.issuePieceLabel(id, dto, req.user);
  }

  @Post('parts/:id/reprint-barcode')
  async reprintPartBarcode(
    @Param('id') id: string,
    @Body() dto: ReprintPartBarcodeDto,
    @Req() req: any,
  ) {
    return this.tracking.issuePieceLabel(
      id,
      {
        requestId: dto.requestId ?? randomUUID(),
        pieceIndex: dto.pieceIndex ?? 1,
        action: dto.action ?? 'REPRINT',
        reason: dto.reason,
        notes: dto.notes,
        printedBy: dto.printedBy,
      },
      req.user,
    );
  }

  // ───────────────────────── جلسهٔ کار پایدار اپراتور ─────────────────────────
  @Get('work-sessions/active')
  activeWorkSessions(@Req() req: any, @Query('orderId') orderId?: string) {
    return this.tracking.activeWorkSessions(req.user, orderId);
  }

  @Post('work-sessions')
  startWorkSession(@Body() dto: StartWorkSessionDto, @Req() req: any) {
    return this.publishWorkshopChange(
      this.tracking.startWorkSession(dto, req.user),
    );
  }

  @Post('work-sessions/:id/finish')
  finishWorkSession(@Param('id') id: string, @Req() req: any) {
    return this.publishWorkshopChange(
      this.tracking.finishWorkSession(id, req.user),
    );
  }

  @Get('management-report/orders/:id')
  @Roles(Role.ADMIN, Role.MANAGER)
  managementReportOrder(@Param('id') id: string) {
    return this.woodService.managementReportOrder(id);
  }

  // ───────────────────────── صف کار اختصاصی ایستگاه (برای اپراتور) ─────────────────────────
  @Get('stations/:code/queue')
  async getStationQueue(@Param('code') code: string, @Query('order') requestedOrder?: string) {
    return this.woodService.getStationQueue(code, requestedOrder);
  }

  // ───────────────────────── تاریخچه سفارش‌ها و قطعات عبورکرده از ایستگاه ─────────────────────────
  @Get('stations/:code/history')
  async getStationHistory(
    @Param('code') code: string,
    @Query('q') q?: string,
    @Query('orderId') orderId?: string,
    @Query('status') status?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limit?: string,
  ) {
    const normalizedStatus = status ? status.trim().toUpperCase() : undefined;
    const parsedLimit = limit !== undefined && limit.trim() !== '' ? Number(limit) : undefined;
    return this.woodService.getStationHistory(code, {
      q,
      orderId,
      status:
        normalizedStatus === 'PASSED' ||
        normalizedStatus === 'DEFECT' ||
        normalizedStatus === 'SCAN' ||
        normalizedStatus === 'ALL'
          ? normalizedStatus
          : undefined,
      from,
      to,
      limit: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
    });
  }

  // ───────────────────────── مشارکت همکاران در ایستگاه‌ها (Collaborator Tracking) ─────────────────────────
  @Get('collaborations/operators')
  listCollaborationOperators() {
    return this.collaborations.listWorkshopOperators();
  }

  @Get('collaborations/report')
  collaborationReport(
    @Query('start') start?: string,
    @Query('end') end?: string,
    @Query('stationCode') stationCode?: string,
    @Query('userId') userId?: string,
    @Query('orderId') orderId?: string,
  ) {
    return this.collaborations.getCollaborationReport({ start, end, stationCode, userId, orderId });
  }

  @Get('collaborations')
  listOrderCollaborators(
    @Query('orderId') orderId: string,
    @Query('stationCode') stationCode?: string,
  ) {
    return this.collaborations.listOrderCollaborators(orderId, stationCode);
  }

  @Post('collaborations/join')
  joinCollaboration(@Body() dto: JoinCollaborationDto, @Req() req: any) {
    return this.publishWorkshopChange(this.collaborations.joinCollaborator(dto, req.user));
  }

  @Post('collaborations/apply-station-team')
  applyStationTeamCollaboration(
    @Body() dto: ApplyStationTeamCollaborationDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(this.collaborations.applyStationTeam(dto, req.user));
  }

  @Post('collaborations/:id/finish')
  finishCollaboration(
    @Param('id') id: string,
    @Body() dto: FinishCollaborationDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(this.collaborations.finishCollaborator(id, dto, req.user));
  }

  @Patch('collaborations/shares')
  updateCollaborationShares(@Body() dto: UpdateCollaborationSharesDto, @Req() req: any) {
    return this.publishWorkshopChange(this.collaborations.updateShares(dto, req.user));
  }

  // ───────────────────────── ماتریس جامع مانیتورینگ کارگاه (Control Tower) ─────────────────────────
  @Get('shopfloor-matrix')
  async getShopfloorMatrix(@Req() req: any) {
    return this.woodService.getShopfloorMatrix(req?.user?.userId ?? req?.user?.id);
  }

  // ───────────────────────── مرکز کنترل یکپارچه مدیریت (کنترل کیفی، مرخصی و مساعده) ─────────────────────────
  @Get('control-center')
  @Roles(Role.ADMIN, Role.MANAGER)
  async getWorkshopControlCenter(@Req() req: any) {
    return this.woodService.getWorkshopControlCenter(req?.user);
  }

  @Post('control-center/qc/:logId/resolve')
  @Roles(Role.ADMIN, Role.MANAGER)
  async resolveControlCenterQc(
    @Param('logId') logId: string,
    @Body() dto: ResolveControlCenterQcDto,
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(
      this.woodService.resolveControlCenterQc(logId, dto, req?.user),
    );
  }

  // ───────────────────────── تحلیل هوشمند عکس طرح (AI Design Photo Analyzer) ─────────────────────────
  @Post('ai/analyze-design-photo')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async analyzeDesignPhoto(@Body() dto: AnalyzeDesignPhotoDto) {
    const analyzer = this.designPhotoAnalyzer ?? new DesignPhotoAnalyzerService();
    return analyzer.analyzeDesignPhoto(dto);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // فاز ۷ و ۸: پروندهٔ مشترک خرابی، شناسنامه قطعه، تحویل شیفت، حافظه ایستگاه و KPI کیفیت
  // ══════════════════════════════════════════════════════════════════════════

  @Post('defects')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  reportDefectDossier(@Req() req: any, @Body() dto: ReportDefectDossierDto) {
    return this.defectDossiers!.reportDefect(req.user, dto);
  }

  @Get('defects')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  listDefectDossiers(@Req() req: any, @Query() query: DefectDossierQueryDto) {
    return this.defectDossiers!.listDefects(req.user, query);
  }

  @Get('defects/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  getDefectDossierDetail(@Req() req: any, @Param('id') id: string) {
    return this.defectDossiers!.getDefectDetail(req.user, id);
  }

  @Patch('defects/:id/review')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  reviewDefectDossier(
    @Req() req: any,
    @Param('id') id: string,
    @Body() dto: ReviewDefectDossierDto,
  ) {
    return this.defectDossiers!.reviewOrReviseDefect(req.user, id, dto);
  }

  @Get('pieces/:barcode/timeline')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  getPieceTimeline(@Req() req: any, @Param('barcode') barcode: string) {
    return this.defectDossiers!.getPieceTimeline(req.user, barcode);
  }

  @Post('shift-handovers')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  createShiftHandover(@Req() req: any, @Body() dto: CreateShiftHandoverDto) {
    return this.stationMemory!.createShiftHandover(req.user, dto);
  }

  @Get('shift-handovers')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  listShiftHandovers(@Req() req: any, @Query() query: StationMemoryQueryDto) {
    return this.stationMemory!.listShiftHandovers(req.user, query);
  }

  @Patch('shift-handovers/:id/acknowledge')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  acknowledgeShiftHandover(@Req() req: any, @Param('id') id: string) {
    return this.stationMemory!.acknowledgeShiftHandover(req.user, id);
  }

  @Post('station-memory')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  createStationMemoryNote(@Req() req: any, @Body() dto: CreateStationMemoryNoteDto) {
    return this.stationMemory!.createMemoryNote(req.user, dto);
  }

  @Patch('station-memory/:id/pin')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  togglePinStationMemoryNote(@Req() req: any, @Param('id') id: string) {
    return this.stationMemory!.togglePinMemoryNote(req.user, id);
  }

  @Get('station-memory/search')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  searchStationMemory(@Req() req: any, @Query() query: StationMemoryQueryDto) {
    return this.stationMemory!.searchStationMemory(req.user, query);
  }

  @Get('quality-kpis')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  getWorkshopQualityKpis(
    @Req() req: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('stationCode') stationCode?: string,
    @Query('userId') userId?: string,
  ) {
    return this.qualityKpis!.getWorkshopQualityKpis(req.user, {
      from,
      to,
      stationCode,
      userId,
    });
  }

  @Get('orders/:id/defect-cost-breakdown')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  getOrderDefectCostBreakdown(@Req() req: any, @Param('id') id: string) {
    return this.qualityKpis!.getOrderDefectCostBreakdown(req.user, id);
  }
}
