import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Optional,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'fs';
import type { Response } from 'express';
import { AppointmentsService } from './appointments.service';
import { AppointmentsPermission } from './appointments-permission.decorator';
import { AppointmentsPermissionGuard } from './appointments-permission.guard';
import { AppointmentsGoogleService } from './appointments-google.service';
import { AppointmentsEmailService } from './appointments-email.service';
import { VoiceAppointmentsService } from './voice-appointments.service';
import {
  CancelAppointmentDto,
  CreateAppointmentDto,
  CreateAppointmentResourceDto,
  CreateAppointmentTypeDto,
  CreateBookingLinkDto,
  CreateReminderConfigDto,
  OutcomeAppointmentDto,
  RescheduleAppointmentDto,
  UpdateAppointmentDto,
  UpdateAppointmentResourceDto,
  UpdateAppointmentSettingsDto,
  UpdateAppointmentTypeDto,
  UpdateReminderConfigDto,
  VoiceAppointmentIntakeDto,
} from './dto/appointments.dto';

@Controller('appointments')
@UseGuards(AppointmentsPermissionGuard)
export class AppointmentsController {
  constructor(
    private readonly service: AppointmentsService,
    private readonly google: AppointmentsGoogleService,
    private readonly email: AppointmentsEmailService,
    @Optional() private readonly voice?: VoiceAppointmentsService,
  ) {}

  // ───────────────────────── انواع قرار ─────────────────────────

  @Get('types')
  @AppointmentsPermission('view')
  listTypes() {
    return this.service.listTypes();
  }

  @Post('types')
  @AppointmentsPermission('manage')
  createType(@Body() dto: CreateAppointmentTypeDto) {
    return this.service.createType(dto);
  }

  @Patch('types/:id')
  @AppointmentsPermission('manage')
  updateType(@Param('id') id: string, @Body() dto: UpdateAppointmentTypeDto) {
    return this.service.updateType(id, dto);
  }

  // ───────────────────────── منابع مشترک ─────────────────────────

  @Get('resources')
  @AppointmentsPermission('view')
  listResources(@Query('kind') kind?: string) {
    return this.service.listResources(kind);
  }

  @Post('resources')
  @AppointmentsPermission('manage')
  createResource(@Body() dto: CreateAppointmentResourceDto) {
    return this.service.createResource(dto);
  }

  @Patch('resources/:id')
  @AppointmentsPermission('manage')
  updateResource(@Param('id') id: string, @Body() dto: UpdateAppointmentResourceDto) {
    return this.service.updateResource(id, dto);
  }

  // ───────────────────────── تنظیمات و یادآوری ─────────────────────────

  @Get('settings')
  @AppointmentsPermission('view')
  getSettings() {
    return this.service.getSettings();
  }

  @Patch('settings')
  @AppointmentsPermission('manage')
  updateSettings(@Body() dto: UpdateAppointmentSettingsDto) {
    return this.service.updateSettings(dto);
  }

  @Get('reminder-configs')
  @AppointmentsPermission('view')
  listReminderConfigs(@Query('typeId') typeId?: string) {
    return this.service.listReminderConfigs(typeId);
  }

  @Post('reminder-configs')
  @AppointmentsPermission('manage')
  createReminderConfig(@Body() dto: CreateReminderConfigDto) {
    return this.service.createReminderConfig(dto);
  }

  @Patch('reminder-configs/:id')
  @AppointmentsPermission('manage')
  updateReminderConfig(@Param('id') id: string, @Body() dto: UpdateReminderConfigDto) {
    return this.service.updateReminderConfig(id, dto);
  }

  /** تطبیق رسیدهای تحویلِ پیامک/ایمیل — فقط خواندن، بدون ارسال دوباره. */
  @Post('reminders/reconcile')
  @AppointmentsPermission('manage')
  reconcileReminderReceipts(@Body() dto?: { limit?: number }) {
    return this.service.reconcileReminderReceipts(dto?.limit);
  }

  // ───────────────────────── قرارها ─────────────────────────

  @Get()
  @AppointmentsPermission('view')
  list(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('resourceId') resourceId?: string,
    @Query('status') status?: string,
    @Query('source') source?: string,
    @Query('ownerId') ownerId?: string,
    @Query('responsibleUserId') responsibleUserId?: string,
    @Query('teamId') teamId?: string,
    @Query('typeId') typeId?: string,
    @Query('customerId') customerId?: string,
    @Query('crmLeadId') crmLeadId?: string,
    @Query('search') search?: string,
    @Req() req?: any,
  ) {
    return this.service.list(
      {
        from,
        to,
        resourceId,
        status,
        source,
        responsibleUserId: ownerId ?? responsibleUserId,
        teamId,
        typeId,
        customerId,
        crmLeadId,
        search,
      },
      req?.user,
    );
  }

  @Post()
  @AppointmentsPermission('manage')
  create(@Body() dto: CreateAppointmentDto, @Req() req: any) {
    return this.service.create(dto, req?.user);
  }

  @Post('check-conflicts')
  @AppointmentsPermission('view')
  checkConflicts(
    @Body()
    dto: {
      startTime: string;
      endTime: string;
      resourceIds: string[];
      typeId: string;
      excludeId?: string;
    },
  ) {
    return this.service.checkConflicts(dto);
  }

  @Get('availability')
  @AppointmentsPermission('view')
  availability(
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('typeId') typeId?: string,
    @Query('resourceId') resourceId?: string,
  ) {
    const resourceIds = resourceId ? [resourceId] : [];
    return this.service.availability({
      from,
      to,
      resourceIds,
      durationMinutes: undefined,
    }).then((r) => ({
      timezone: 'Asia/Tehran',
      slots: r.free.map((f) => ({ startTime: f.startTime, endTime: f.endTime })),
    }));
  }

  @Get('booking-links')
  @AppointmentsPermission('view')
  listBookingLinks(@Query('appointmentId') appointmentId?: string, @Query('standalone') standalone?: string) {
    return this.service.listBookingLinks(appointmentId, standalone === '1');
  }

  /** پردازش صوت یا متن قرار (پیشنهاد هوشمند + کنترل تداخل — ذخیره اختیاری صدا). */
  @Post('voice-intake')
  @AppointmentsPermission('manage')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 15 * 1024 * 1024 } }),
  )
  voiceIntake(
    @Body() dto: VoiceAppointmentIntakeDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req?: any,
  ) {
    if (!this.voice) {
      throw new BadRequestException('سرویس ثبت صوتی در دسترس نیست.');
    }
    const saveAudio =
      dto?.saveAudio === true || (dto?.saveAudio as any) === 'true';
    return this.voice.processIntake({
      transcript: dto?.transcript,
      file,
      saveAudio,
      user: req?.user,
    });
  }

  @Get(':id')
  @AppointmentsPermission('view')
  getById(@Param('id') id: string, @Req() req?: any) {
    return this.service.getById(id, req?.user);
  }

  @Patch(':id')
  @AppointmentsPermission('manage')
  update(@Param('id') id: string, @Body() dto: UpdateAppointmentDto, @Req() req: any) {
    return this.service.update(id, dto, req?.user);
  }

  @Post(':id/reschedule')
  @AppointmentsPermission('manage')
  reschedule(
    @Param('id') id: string,
    @Body() dto: RescheduleAppointmentDto,
    @Req() req: any,
  ) {
    return this.service.reschedule(id, dto, req?.user);
  }

  @Post(':id/cancel')
  @AppointmentsPermission('manage')
  cancel(@Param('id') id: string, @Body() dto: CancelAppointmentDto, @Req() req: any) {
    return this.service.cancel(id, dto, req?.user);
  }

  @Post(':id/outcome')
  @AppointmentsPermission('manage')
  setOutcome(@Param('id') id: string, @Body() dto: OutcomeAppointmentDto, @Req() req: any) {
    return this.service.setOutcome(id, dto, req?.user);
  }

  @Get(':id/history')
  @AppointmentsPermission('view')
  history(@Param('id') id: string, @Req() req?: any) {
    return this.service.history(id, req?.user);
  }

  @Get(':id/reminders')
  @AppointmentsPermission('view')
  reminders(@Param('id') id: string) {
    return this.service.listReminders(id);
  }

  @Get(':id/voice-audio')
  @AppointmentsPermission('view')
  async voiceAudio(
    @Param('id') id: string,
    @Req() req: any,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    if (!this.voice) {
      throw new BadRequestException('سرویس ثبت صوتی در دسترس نیست.');
    }
    const { absolute, mimeType } = await this.voice.getVoiceAudioStream(id, req?.user);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(createReadStream(absolute));
  }

  // ───────────────────────── لینک رزرو ─────────────────────────

  @Post('booking-links')
  @AppointmentsPermission('manage')
  createBookingLink(@Body() dto: CreateBookingLinkDto) {
    return this.service.createBookingLink(dto);
  }

  /** لینک رزرو برای یک قرار مشخص — قرارداد UI: POST /appointments/:id/booking-links */
  @Post(':id/booking-links')
  @AppointmentsPermission('manage')
  createBookingLinkForAppointment(
    @Param('id') id: string,
    @Body() dto: { guestId?: string; purpose: string; expiresAt?: string },
  ) {
    return this.service.createBookingLink({ ...dto, appointmentId: id });
  }

  @Post('booking-links/:id/revoke')
  @AppointmentsPermission('manage')
  revokeBookingLink(@Param('id') id: string) {
    return this.service.revokeBookingLink(id);
  }

  // ───────────────────────── گوگل ─────────────────────────

  @Get('google/auth-url')
  @AppointmentsPermission('manage')
  googleAuthUrl(@Query('calendarId') calendarId?: string, @Query('calendarName') calendarName?: string, @Req() req?: any) {
    return this.google.buildAuthUrl(req?.user?.userId ?? req?.user?.id ?? null, { calendarId, calendarName });
  }

  @Get('google/connect-url')
  @AppointmentsPermission('manage')
  googleConnectUrl(@Query('calendarId') calendarId?: string, @Req() req?: any) {
    return this.google.buildAuthUrl(req?.user?.userId ?? req?.user?.id ?? null, { calendarId });
  }

  @Post('google/connect')
  @AppointmentsPermission('manage')
  googleConnect(
    @Body() dto: { code: string; state: string; calendarId: string; calendarName?: string },
  ) {
    return this.google.handleCallback(dto);
  }

  @Get('google/connections')
  @AppointmentsPermission('view')
  googleConnections() {
    return this.google.listConnections();
  }

  @Post('google/connections/:id/disconnect')
  @AppointmentsPermission('manage')
  googleDisconnect(@Param('id') id: string) {
    return this.google.disconnect(id);
  }

  @Post('google/connections/:id/sync')
  @AppointmentsPermission('manage')
  googleSync(@Param('id') id: string) {
    return this.google.pullFromGoogle(id);
  }

  @Post(':id/google/push')
  @AppointmentsPermission('manage')
  googlePush(@Param('id') id: string) {
    return this.google.pushAppointment(id);
  }

  // ───────────────────────── ایمیل ─────────────────────────

  @Get('email/config')
  @AppointmentsPermission('manage')
  emailConfig() {
    return this.email.getConfig();
  }

  @Post('email/config')
  @AppointmentsPermission('manage')
  saveEmailConfig(
    @Body()
    dto: {
      host?: string;
      port?: number;
      username?: string;
      password?: string;
      fromAddress?: string;
      fromName?: string;
      secure?: boolean;
      isActive?: boolean;
    },
  ) {
    return this.email.saveConfig(dto);
  }
}
