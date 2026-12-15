import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { OfficeAutomationService } from './office-automation.service';
import {
  AdminRequestQueryDto,
  ArchiveCorrespondenceDto,
  CancelAdminRequestDto,
  CorrespondenceQueryDto,
  CreateAdminRequestDto,
  CreateCorrespondenceDto,
  CreateReferralDto,
  CreateWorkflowTemplateDto,
  DecideAdminRequestDto,
  DelegateAdminRequestStepDto,
  RespondReferralDto,
  ResubmitAdminRequestDto,
  UpdateWorkflowTemplateDto,
} from './dto/office-automation.dto';

@UseGuards(JwtAuthGuard)
@Controller('office')
export class OfficeAutomationController {
  constructor(private readonly service: OfficeAutomationService) {}

  private actorFromRequest(req: any) {
    return {
      userId: req.user.userId,
      role: req.user.role,
      permissions: req.user.permissions,
      canManageSite: req.user.canManageSite,
    };
  }

  // ── کارتابل یکپارچه اداری ────────────────────────────────────────────────
  @Get('kartabl')
  getKartabl(@Req() req: any) {
    return this.service.getKartabl(this.actorFromRequest(req));
  }

  // ── قالب‌های قابل تنظیم فرم و گردش تأیید ─────────────────────────────────
  @Get('templates')
  listTemplates(@Req() req: any, @Query('includeInactive') includeInactive?: string) {
    return this.service.listWorkflowTemplates(
      this.actorFromRequest(req),
      includeInactive === 'true' || includeInactive === '1',
    );
  }

  @Post('templates')
  createTemplate(@Req() req: any, @Body() dto: CreateWorkflowTemplateDto) {
    return this.service.createWorkflowTemplate(this.actorFromRequest(req), dto);
  }

  @Patch('templates/:id')
  updateTemplate(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateWorkflowTemplateDto,
  ) {
    return this.service.updateWorkflowTemplate(this.actorFromRequest(req), id, dto);
  }

  // ── درخواست‌های اداری ───────────────────────────────────────────────────
  @Get('requests')
  listRequests(@Req() req: any, @Query() query: AdminRequestQueryDto) {
    return this.service.listRequests(this.actorFromRequest(req), query);
  }

  @Post('requests')
  createRequest(@Req() req: any, @Body() dto: CreateAdminRequestDto) {
    return this.service.createRequest(this.actorFromRequest(req), dto);
  }

  @Get('requests/:id')
  getRequestDetail(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getRequestDetail(this.actorFromRequest(req), id);
  }

  @Post('requests/:id/decide')
  decideRequest(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DecideAdminRequestDto,
  ) {
    return this.service.decideRequest(this.actorFromRequest(req), id, dto);
  }

  @Post('requests/:id/resubmit')
  resubmitRequest(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResubmitAdminRequestDto,
  ) {
    return this.service.resubmitRequest(this.actorFromRequest(req), id, dto);
  }

  @Post('requests/:id/delegate')
  delegateRequestStep(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DelegateAdminRequestStepDto,
  ) {
    return this.service.delegateRequestStep(this.actorFromRequest(req), id, dto);
  }

  @Post('requests/:id/cancel')
  cancelRequest(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelAdminRequestDto,
  ) {
    return this.service.cancelRequest(this.actorFromRequest(req), id, dto);
  }

  // ── دبیرخانه و مکاتبات رسمی ─────────────────────────────────────────────
  @Get('correspondence')
  listCorrespondences(@Req() req: any, @Query() query: CorrespondenceQueryDto) {
    return this.service.listCorrespondences(this.actorFromRequest(req), query);
  }

  @Post('correspondence')
  createCorrespondence(@Req() req: any, @Body() dto: CreateCorrespondenceDto) {
    return this.service.createCorrespondence(this.actorFromRequest(req), dto);
  }

  @Get('correspondence/:id')
  getCorrespondenceDetail(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getCorrespondenceDetail(this.actorFromRequest(req), id);
  }

  @Post('correspondence/:id/refer')
  referCorrespondence(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateReferralDto,
  ) {
    return this.service.referCorrespondence(this.actorFromRequest(req), id, dto);
  }

  @Patch('correspondence/referrals/:referralId')
  respondToReferral(
    @Req() req: any,
    @Param('referralId', ParseUUIDPipe) referralId: string,
    @Body() dto: RespondReferralDto,
  ) {
    return this.service.respondToReferral(this.actorFromRequest(req), referralId, dto);
  }

  @Post('correspondence/:id/archive')
  archiveCorrespondence(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ArchiveCorrespondenceDto,
  ) {
    return this.service.archiveCorrespondence(this.actorFromRequest(req), id, dto);
  }
}
