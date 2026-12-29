import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  UseInterceptors,
  UploadedFile,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CrmService } from './crm.service';
import { VoiceCrmService } from './voice-crm.service';
import { AfterSalesService } from './after-sales.service';
import {
  CreateCrmLeadDto,
  UpdateCrmLeadDto,
  UpdateLeadStageDto,
  AddLeadActivityDto,
  CreateTicketDto,
  ReplyTicketDto,
  UpdateTicketStatusDto,
  UpdateTicketDto,
  VoiceCrmIntakeDto,
} from './dto/crm.dto';
import {
  CreateAfterSalesFollowUpDto,
  RecordInstallSchedulingDto,
  SubmitSatisfactionDto,
  RecordReactivationOutcomeDto,
} from './dto/after-sales.dto';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CrmPermission } from './crm-permission.decorator';
import { CrmPermissionGuard } from './crm-permission.guard';

/** اطلاعات کاربرِ احراز‌شده که برای نامِ اپراتور لازم است. */
interface CrmOperator {
  fullName?: string | null;
  username?: string;
}

@UseGuards(JwtAuthGuard, CrmPermissionGuard)
@Controller('crm')
export class CrmController {
  constructor(
    private readonly crmService: CrmService,
    private readonly voiceCrmService: VoiceCrmService,
    private readonly afterSalesService: AfterSalesService,
  ) {}

  @Get('analytics')
  @CrmPermission('view')
  async getAnalytics() {
    return this.crmService.getAnalytics();
  }

  @Post('voice-intake')
  @CrmPermission('manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }),
  )
  async voiceIntake(
    @Body() dto: VoiceCrmIntakeDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @CurrentUser() user: CrmOperator,
  ) {
    const autoCreate =
      dto?.autoCreate === true || dto?.autoCreate === 'true';
    return this.voiceCrmService.processIntake({
      transcript: dto?.transcript,
      file,
      autoCreate,
      assignedUserId: dto?.assignedUserId,
      operatorName: user?.fullName || user?.username,
    });
  }

  @Get('assignees')
  @CrmPermission('view')
  async listAssignees() {
    return this.crmService.listAssignees();
  }

  @Get('leads')
  @CrmPermission('view')
  async getLeads(
    @Query('stage') stage?: string,
    @Query('customerId') customerId?: string,
    @Query('assignedUserId') assignedUserId?: string,
    @Query('priority') priority?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('includeArchived') includeArchived?: string,
  ) {
    return this.crmService.getLeads({
      page: Number(page), pageSize: Number(pageSize),
      stage,
      customerId,
      assignedUserId,
      priority,
      search,
      includeArchived: includeArchived === '1' || includeArchived === 'true',
    });
  }

  @Get('leads/:id')
  @CrmPermission('view')
  async getLeadById(@Param('id') id: string) {
    return this.crmService.getLeadById(id);
  }

  @Post('leads')
  @CrmPermission('manage')
  async createLead(
    @Body() dto: CreateCrmLeadDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.crmService.createLead(dto, user?.fullName || user?.username);
  }

  @Patch('leads/:id')
  @CrmPermission('manage')
  async updateLead(
    @Param('id') id: string,
    @Body() dto: UpdateCrmLeadDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.crmService.updateLead(
      id,
      dto,
      user?.fullName || user?.username,
    );
  }

  @Patch('leads/:id/stage')
  @CrmPermission('manage')
  async updateLeadStage(
    @Param('id') id: string,
    @Body() dto: UpdateLeadStageDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.crmService.updateLeadStage(id, {
      ...dto,
      operatorName: user?.fullName || user?.username,
    });
  }

  @Post('leads/:id/activities')
  @CrmPermission('manage')
  async addLeadActivity(
    @Param('id') id: string,
    @Body() dto: AddLeadActivityDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.crmService.addLeadActivity(id, {
      ...dto,
      operatorName: user?.fullName || user?.username,
    });
  }

  /** بایگانی نرم — داده حذف نمی‌شود و با restore برمی‌گردد. */
  @Delete('leads/:id')
  @CrmPermission('manage')
  async archiveLead(@Param('id') id: string, @CurrentUser() user: CrmOperator) {
    return this.crmService.archiveLead(id, user?.fullName || user?.username);
  }

  @Post('leads/:id/restore')
  @CrmPermission('manage')
  async restoreLead(@Param('id') id: string, @CurrentUser() user: CrmOperator) {
    return this.crmService.restoreLead(id, user?.fullName || user?.username);
  }

  // ───────────────────────── تیکت‌ها ─────────────────────────
  @Get('tickets')
  @CrmPermission('view')
  async getTickets(
    @Query('customerId') customerId?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('assignedUserId') assignedUserId?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.crmService.getTickets({
      page: Number(page), pageSize: Number(pageSize),
      customerId,
      status,
      priority,
      category,
      assignedUserId,
      search,
    });
  }

  @Post('tickets')
  @CrmPermission('manage')
  async createTicket(
    @Body() dto: CreateTicketDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.crmService.createTicket(dto, user?.fullName || user?.username);
  }

  @Post('tickets/:id/reply')
  @CrmPermission('manage')
  async replyTicket(@Param('id') id: string, @Body() dto: ReplyTicketDto) {
    return this.crmService.replyTicket(id, dto);
  }

  @Patch('tickets/:id')
  @CrmPermission('manage')
  async updateTicket(@Param('id') id: string, @Body() dto: UpdateTicketDto) {
    return this.crmService.updateTicket(id, dto);
  }

  @Patch('tickets/:id/status')
  @CrmPermission('manage')
  async updateTicketStatus(
    @Param('id') id: string,
    @Body() dto: UpdateTicketStatusDto,
  ) {
    return this.crmService.updateTicketStatus(id, dto.status);
  }

  // ───────────────────────── خدمات پس از فروش، نصب و احیای راکدها ─────────────────────────

  @Get('after-sales/summary')
  @CrmPermission('view')
  async getAfterSalesSummary() {
    return this.afterSalesService.getSummary();
  }

  @Get('after-sales/follow-ups')
  @CrmPermission('view')
  async getAfterSalesFollowUps(
    @Query('type') type?: string,
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('assignedUserId') assignedUserId?: string,
    @Query('customerId') customerId?: string,
    @Query('search') search?: string,
    @Query('includeCompleted') includeCompleted?: string,
  ) {
    return this.afterSalesService.listFollowUps({
      type,
      status,
      priority,
      assignedUserId,
      customerId,
      search,
      includeCompleted: includeCompleted === '1' || includeCompleted === 'true',
    });
  }

  @Post('after-sales/follow-ups')
  @CrmPermission('manage')
  async createAfterSalesFollowUp(@Body() dto: CreateAfterSalesFollowUpDto) {
    return this.afterSalesService.createFollowUp(dto);
  }

  @Post('after-sales/follow-ups/:id/schedule-install')
  @CrmPermission('manage')
  async recordInstallScheduling(
    @Param('id') id: string,
    @Body() dto: RecordInstallSchedulingDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.afterSalesService.recordInstallScheduling(
      id,
      dto,
      user?.fullName || user?.username,
    );
  }

  @Post('after-sales/follow-ups/:id/satisfaction')
  @CrmPermission('manage')
  async submitAfterSalesSatisfaction(
    @Param('id') id: string,
    @Body() dto: SubmitSatisfactionDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.afterSalesService.submitSatisfaction(
      id,
      dto,
      'CRM_CALL',
      user?.fullName || user?.username,
    );
  }

  @Post('after-sales/follow-ups/:id/reactivation')
  @CrmPermission('manage')
  async recordReactivationOutcome(
    @Param('id') id: string,
    @Body() dto: RecordReactivationOutcomeDto,
    @CurrentUser() user: CrmOperator,
  ) {
    return this.afterSalesService.recordReactivationOutcome(
      id,
      dto,
      user?.fullName || user?.username,
    );
  }

  @Post('after-sales/scan')
  @CrmPermission('manage')
  async scanAfterSalesFollowUps() {
    return this.afterSalesService.scanAndGenerateAutoFollowUps();
  }
}
