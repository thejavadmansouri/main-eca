import { randomUUID } from 'node:crypto';
import { EventsGateway } from '../realtime/events.gateway';
import { FinishPackingDto } from './dto/wood-industry.dto';
import { WorkshopPackingService } from './workshop-packing.service';
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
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
  CreateInboundReceiptDto,
  VerifyInboundReceiptDto,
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
  UpdateOrderRouteDto,
  StationHandoverDto,
  ReprintPartBarcodeDto,
  CreateDesignerOrderDto,
  PromoteDesignerOrderDto,
  WorkshopServiceRateDto,
} from './dto/wood-industry.dto';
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
  FinishCollaborationDto,
  JoinCollaborationDto,
  UpdateCollaborationSharesDto,
} from './dto/workshop-collaboration.dto';

@Controller('wood-industry')
@Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
export class WoodIndustryController {
  constructor(private readonly woodService: WoodIndustryService, private readonly sheetReceipts: SheetReceiptsService, private readonly sheetDeliveries: WorkshopSheetDeliveriesService, private readonly packing: WorkshopPackingService, private readonly tracking: WorkshopTrackingService, private readonly events: EventsGateway, private readonly reminders: MaintenanceReminderService, private readonly collaborations: WorkshopCollaborationService, private readonly workshopPaint: WorkshopPaintService, private readonly workshopVeneer: WorkshopVeneerService) {}

  private async publishWorkshopChange<T>(operation: Promise<T>) {
    const result = await operation;
    this.events.broadcast({ type: 'workshop.changed' });
    return result;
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
    @Query('customerName') customerName?: string,
    @Query('customerId') customerId?: string,
    @Query('referrerId') referrerId?: string,
  ) {
    return this.woodService.getOrders({ customerName, customerId, referrerId });
  }

  @Get('orders/pending-release')
  getPendingReleaseOrders() {
    return this.woodService.getOrders({ pendingRelease: true });
  }

  @Get('orders/:id')
  async getOrderById(@Param('id') id: string) {
    return this.woodService.getOrderById(id);
  }

  @Post('orders')
  async createWoodProductionOrder(@Body() dto: CreateWoodOrderDto) {
    return this.publishWorkshopChange(this.woodService.createWoodProductionOrder(dto));
  }

  @Post('orders/:id/advance-stage')
  async advanceOrderStage(
    @Param('id') id: string,
    @Body() dto: AdvanceStageDto,
  ) {
    return this.publishWorkshopChange(this.woodService.advanceOrderStage(id, dto));
  }

  @Post('orders/:id/accept-station')
  async acceptStationWork(
    @Param('id') id: string,
    @Body() dto: { operatorName?: string },
  ) {
    return this.woodService.acceptStationWork(id, dto?.operatorName);
  }

  @Post('orders/:id/authorize-production')
  async authorizeProductionRelease(
    @Param('id') id: string,
    @Body() dto: { authorizedBy: string; reason?: string },
    @Req() req: any,
  ) {
    return this.publishWorkshopChange(this.woodService.authorizeProductionRelease(id, dto, req?.user));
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

  @Get('formulas/:id/stock')
  checkFormulaStock(@Param('id') id: string, @Query('quantity') quantity: string, @Query('warehouseId') warehouseId?: string) {
    return this.woodService.checkBomStock(id, Number(quantity), warehouseId);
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
  async checkOrderMaterialsFeasibility(@Param('id') id: string) {
    return this.woodService.checkOrderMaterialsFeasibility(id);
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
  async processShopFloorScan(@Body() dto: ProcessScanDto) {
    return this.publishWorkshopChange(this.woodService.processShopFloorScan(dto));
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

  // ───────────────────────── رسید ورود و بازرسی بار انبار (Inbound Goods Receipt) ─────────────────────────
  @Get('inbound-receipts')
  async getInboundReceipts(@Query('warehouseId') warehouseId?: string) {
    return this.woodService.getInboundReceipts(warehouseId);
  }

  @Post('inbound-receipts')
  async createInboundReceipt(@Body() dto: CreateInboundReceiptDto) {
    return this.woodService.createInboundReceipt(dto);
  }

  @Post('inbound-receipts/:id/verify')
  async verifyInboundReceipt(
    @Param('id') id: string,
    @Body() dto: VerifyInboundReceiptDto,
  ) {
    return this.woodService.verifyInboundReceipt(id, dto);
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
  ) {
    return this.woodService.suggestOffcutsForOrder(orderId, {
      clearanceMm: clearanceMm == null ? undefined : Number(clearanceMm),
      maxSuggestions: maxSuggestions == null ? undefined : Number(maxSuggestions),
    });
  }

  @Get('orders/:id/offcut-suggestions')
  async getOrderOffcutSuggestions(
    @Param('id') id: string,
    @Query('clearanceMm') clearanceMm?: string,
    @Query('maxSuggestions') maxSuggestions?: string,
  ) {
    return this.woodService.suggestOffcutsForOrder(id, {
      clearanceMm: clearanceMm == null ? undefined : Number(clearanceMm),
      maxSuggestions: maxSuggestions == null ? undefined : Number(maxSuggestions),
    });
  }

  @Post('offcuts')
  async createOffcut(@Body() dto: CreateOffcutDto) {
    return this.woodService.createOffcut(dto);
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
  @Get('tools')
  async getWorkshopTools() {
    return this.woodService.getWorkshopTools();
  }

  /** رزولوشن نتیجهٔ اسکن (URL برچسب QR، بارکد ابزار یا کد) → پروندهٔ ابزار */
  @Get('tools/barcode/:scan')
  async resolveToolByScan(@Param('scan') scan: string) {
    return this.woodService.resolveWorkshopToolByScan(decodeURIComponent(scan));
  }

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

  @Patch('tools/:id')
  async updateWorkshopTool(
    @Param('id') id: string,
    @Body() dto: UpdateWorkshopToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.updateWorkshopTool(id, dto, req.user?.userId);
  }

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

  @Post('tools/:id/sharpen')
  async sendToolToSharpening(
    @Param('id') id: string,
    @Body() dto: SharpenToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.sendToolToSharpening(id, dto, req.user?.userId);
  }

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
  @Post('tools/:id/assign')
  async assignTool(
    @Param('id') id: string,
    @Body() dto: AssignToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.assignTool(id, dto, req.user?.userId);
  }

  @Post('tools/:id/release')
  async releaseTool(
    @Param('id') id: string,
    @Body() dto: ReleaseToolDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.releaseTool(id, dto, req.user?.userId);
  }

  // ───────────────────────── نگهداری پیشگیرانهٔ ابزار (PM) ─────────────────────────
  @Post('tools/:id/maintenance')
  async createToolMaintenance(
    @Param('id') id: string,
    @Body() dto: CreateToolMaintenanceDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createToolMaintenance(id, dto, req.user?.userId);
  }

  @Patch('tools/maintenance/:maintenanceId')
  async updateToolMaintenance(
    @Param('maintenanceId') maintenanceId: string,
    @Body() dto: UpdateToolMaintenanceDto,
  ) {
    return this.woodService.updateToolMaintenance(maintenanceId, dto);
  }

  @Delete('tools/maintenance/:maintenanceId')
  async deleteToolMaintenance(@Param('maintenanceId') maintenanceId: string) {
    return this.woodService.deleteToolMaintenance(maintenanceId);
  }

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
  @Post('machines/reminders/run')
  async runMaintenanceReminders() {
    return this.reminders.runReminderCycle();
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

  @Post('machines')
  async createMachine(
    @Body() dto: CreateMachineDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createMachine(dto, req.user?.userId);
  }

  @Patch('machines/:id')
  async updateMachine(
    @Param('id') id: string,
    @Body() dto: UpdateMachineDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.updateMachine(id, dto, req.user?.userId);
  }

  @Delete('machines/:id')
  async deleteMachine(@Param('id') id: string) {
    return this.woodService.deleteMachine(id);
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
  @Post('machines/:id/service-plans')
  async createMachineServicePlan(
    @Param('id') id: string,
    @Body() dto: CreateMachineServicePlanDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createMachineServicePlan(id, dto, req.user?.userId);
  }

  @Patch('machines/service-plans/:planId')
  async updateMachineServicePlan(
    @Param('planId') planId: string,
    @Body() dto: UpdateMachineServicePlanDto,
  ) {
    return this.woodService.updateMachineServicePlan(planId, dto);
  }

  @Delete('machines/service-plans/:planId')
  async deleteMachineServicePlan(@Param('planId') planId: string) {
    return this.woodService.deleteMachineServicePlan(planId);
  }

  /** ثبت انجام شدن سرویس — چک‌لیست + هزینه + عکس + تکنسین */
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
  async listWorkOrders(@Query('status') status?: string) {
    const statuses = status
      ? status.split(',').map((s) => s.toUpperCase().trim())
      : undefined;
    return this.woodService.listWorkOrders(statuses);
  }

  @Post('machines/:id/work-orders')
  async createWorkOrder(
    @Param('id') id: string,
    @Body() dto: CreateWorkOrderDto,
    @Req() req: { user: { userId: string } },
  ) {
    return this.woodService.createWorkOrder(id, dto, req.user?.userId);
  }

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
    return this.woodService.updateWorkstation(id, dto);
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

  // ───────────────────────── گیت کنترل کیفیت و تحویل بین‌ایستگاهی ─────────────────────────
  @Post('handover')
  async processStationHandover(@Body() dto: StationHandoverDto, @Req() req: any) {
    return this.publishWorkshopChange(this.woodService.processStationHandover(dto, req.user));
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
  async getShopfloorMatrix() {
    return this.woodService.getShopfloorMatrix();
  }
}
