import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Role } from '@prisma/client';
import type { Response } from 'express';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/roles.decorator';
import {
  AgentRunnerService,
  StudioAgentSseEvent,
} from './agent-runner.service';
import { AgentTokenService } from './agent-token.service';
import { AiSettingsService } from './ai-settings.service';
import { AiUsageService } from './ai-usage.service';
import { TelegramChannelAdapter } from './channels/telegram.adapter';
import {
  CreateAgentTokenDto,
  FetchProviderModelsDto,
  ListAiUsageQueryDto,
  StudioAgentChatDto,
  TestAiConnectionDto,
  TranscribeVoiceDto,
  UpdateExchangeRateDto,
  UpsertAiModelPriceDto,
  UpsertAiSettingsDto,
} from './dto/studio-agent.dto';
import { StudioVoiceService } from './studio-voice.service';
import {
  type AuthenticatedRequest,
  extractActorFromRequest,
} from './studio-agent.utils';

@Controller('studio-agent')
export class StudioAgentController {
  constructor(
    private readonly runner: AgentRunnerService,
    private readonly tokenService: AgentTokenService,
    private readonly telegramAdapter: TelegramChannelAdapter,
    private readonly aiSettings: AiSettingsService,
    private readonly aiUsage: AiUsageService,
    private readonly studioVoice: StudioVoiceService,
  ) {}

  @Get('status')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  getStatus() {
    return this.runner.getPublicStatus();
  }

  private parseOptionalDate(raw?: string): Date | undefined {
    if (!raw) return undefined;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? undefined : d;
  }

  @Get('settings')
  @Roles(Role.ADMIN, Role.MANAGER)
  getAiSettings() {
    return this.aiSettings.getMaskedSettings();
  }

  @Put('settings')
  @Roles(Role.ADMIN)
  saveAiSettings(
    @Body() dto: UpsertAiSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actor = extractActorFromRequest(req);
    return this.aiSettings.saveSettings(dto, actor.userId);
  }

  @Patch('settings/exchange-rate')
  @Roles(Role.ADMIN)
  updateExchangeRate(
    @Body() dto: UpdateExchangeRateDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actor = extractActorFromRequest(req);
    return this.aiSettings.updateExchangeRate(dto.usdToTomanRate, actor.userId);
  }

  @Post('settings/test')
  @Roles(Role.ADMIN, Role.MANAGER)
  testAiConnection(@Body() dto: TestAiConnectionDto) {
    return this.aiSettings.testConnection(dto);
  }

  @Post('settings/models')
  @Roles(Role.ADMIN, Role.MANAGER)
  listProviderModels(@Body() dto: FetchProviderModelsDto) {
    return this.aiSettings.listProviderModels(dto);
  }

  @Get('pricing')
  @Roles(Role.ADMIN, Role.MANAGER)
  listModelPricing() {
    return this.aiSettings.listPrices();
  }

  @Put('pricing')
  @Roles(Role.ADMIN)
  upsertModelPricing(@Body() dto: UpsertAiModelPriceDto) {
    return this.aiSettings.upsertPrice(dto);
  }

  @Get('usage/summary')
  @Roles(Role.ADMIN, Role.MANAGER)
  getUsageSummary(@Query() query: ListAiUsageQueryDto) {
    return this.aiUsage.getSummary({
      from: this.parseOptionalDate(query.from),
      to: this.parseOptionalDate(query.to),
    });
  }

  @Get('usage/draft/:draftId')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  getDraftUsage(@Param('draftId') draftId: string) {
    return this.aiUsage.getDraftUsage(draftId);
  }

  @Get('usage')
  @Roles(Role.ADMIN, Role.MANAGER)
  listUsage(@Query() query: ListAiUsageQueryDto) {
    return this.aiUsage.listLogs({
      page: query.page,
      pageSize: query.pageSize,
      draftId: query.draftId,
      source: query.source,
      purpose: query.purpose,
      from: this.parseOptionalDate(query.from),
      to: this.parseOptionalDate(query.to),
    });
  }

  @Post('chat')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  async chatSse(
    @Body() dto: StudioAgentChatDto,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const actor = extractActorFromRequest(req);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on('close', () => {
      abortController.abort();
    });

    const writeEvent = (ev: StudioAgentSseEvent) => {
      if (res.writableEnded) return;
      res.write(`event: ${ev.type}\n`);
      res.write(`data: ${JSON.stringify(ev)}\n\n`);
    };

    try {
      const protocol = req.protocol || 'http';
      const host = req.get('host') || 'localhost:3000';
      await this.runner.runChat({
        actor,
        channel: 'web',
        sessionId: dto.sessionId,
        message: dto.message,
        context: dto.context,
        onEvent: writeEvent,
        signal: abortController.signal,
        apiBaseUrl: `${protocol}://${host}`,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'خطای غیرمنتظره در دستیار طراحی رخ داد.';
      writeEvent({
        type: 'error',
        message: msg,
      });
      writeEvent({
        type: 'done',
        sessionId: dto.sessionId ?? '',
        reply: msg,
      });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  }

  @Get('sessions/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  getSession(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const actor = extractActorFromRequest(req);
    return this.runner.getSession(id, actor.userId);
  }

  @Delete('sessions/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  deleteSession(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const actor = extractActorFromRequest(req);
    return this.runner.deleteSession(id, actor.userId);
  }

  @Get('tokens')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  listTokens(@Req() req: AuthenticatedRequest) {
    const actor = extractActorFromRequest(req);
    return this.tokenService.listTokens(actor.userId);
  }

  @Post('tokens')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  createToken(
    @Body() dto: CreateAgentTokenDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actor = extractActorFromRequest(req);
    return this.tokenService.createToken({
      userId: actor.userId,
      name: dto.name,
      scopes: dto.scopes,
      expiresInDays: dto.expiresInDays,
    });
  }

  @Delete('tokens/:id')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  revokeToken(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    const actor = extractActorFromRequest(req);
    return this.tokenService.revokeToken(actor.userId, id);
  }

  @Post('telegram/link-code')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  createTelegramLinkCode(@Req() req: AuthenticatedRequest) {
    const actor = extractActorFromRequest(req);
    return this.telegramAdapter.createLinkCode(actor.userId);
  }

  @Post('transcribe')
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }),
  )
  transcribeVoice(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() dto: TranscribeVoiceDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actor = extractActorFromRequest(req);
    return this.studioVoice.transcribeAudio(file, actor, dto?.draftId);
  }

  @Public()
  @Post('channels/telegram/webhook')
  @HttpCode(200)
  handleTelegramWebhook(
    @Body() body: unknown,
    @Headers('x-telegram-bot-api-secret-token') secretHeader?: string,
  ) {
    return this.telegramAdapter.handleInbound(body, secretHeader);
  }
}
