import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { STUDIO_TOOL_DEFINITIONS } from '@warehouse-os/studio-agent-core';
import { PrismaService } from '../prisma/prisma.service';
import { AgentTokenService } from './agent-token.service';
import { AiSettingsService } from './ai-settings.service';
import { AiUsageService } from './ai-usage.service';
import {
  STUDIO_AGENT_SYSTEM_PROMPT_DESIGN_FA,
  STUDIO_AGENT_SYSTEM_PROMPT_GENERAL_FA,
} from './prompts/system-fa';
import { AnthropicProvider } from './providers/anthropic.provider';
import { GeminiProvider } from './providers/gemini.provider';
import {
  LlmChatMessage,
  LlmProvider,
  LlmToolSchema,
  StudioAgentRuntimeConfig,
} from './providers/llm-provider.interface';
import { OpenAiCompatibleProvider } from './providers/openai.provider';
import { invokeWebhookAgent } from './providers/webhook.provider';
import {
  executeGeneralTool,
  GENERAL_TOOL_DEFINITIONS,
} from './quick-answers/general-tools';
import { QuickIntentRouterService } from './quick-answers/quick-intent-router.service';
import { extractToolErrorPayload } from './studio-agent.utils';
import { StudioToolActor, StudioToolsService } from './studio-tools.service';

export type StudioAgentSseEvent =
  | { type: 'session'; sessionId: string }
  | { type: 'message'; text: string }
  | {
      type: 'tool_start';
      tool: string;
      titleFa: string;
      arguments: Record<string, unknown>;
    }
  | { type: 'tool_result'; tool: string; ok: boolean; summary: unknown }
  | {
      type: 'draft_changed';
      draftId: string;
      revision: number;
      studioUrl: string;
      approvalStatus: string;
    }
  | {
      type: 'answer_meta';
      source: 'quick_answer' | 'ai' | 'webhook';
      intent?: string;
      provider?: string;
      model?: string;
      inputTokens?: number;
      outputTokens?: number;
      costUsd?: number;
      costToman?: number;
    }
  | { type: 'error'; message: string }
  | { type: 'done'; sessionId: string; reply: string };

const MAX_TOOL_ROUNDS = 8;

const GENERAL_TOOL_TITLES_FA: Record<string, string> = {
  erp_search_orders: 'جستجوی سفارش‌های کارگاه',
  erp_get_appointments: 'بررسی تقویم قرارها',
  erp_search_inventory: 'بررسی موجودی انبار',
  erp_get_customer_summary: 'بررسی اطلاعات مشتری',
  erp_get_shortages_summary: 'بررسی کسری‌های انبار',
};

@Injectable()
export class AgentRunnerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly toolsService: StudioToolsService,
    private readonly tokenService: AgentTokenService,
    private readonly aiSettings: AiSettingsService,
    private readonly aiUsage: AiUsageService,
    private readonly quickRouter: QuickIntentRouterService,
  ) {}

  async getRuntimeConfig() {
    return this.aiSettings.getEffectiveRuntimeConfig();
  }

  async getPublicStatus() {
    const cfg = await this.getRuntimeConfig();
    const configured =
      cfg.provider === 'webhook'
        ? Boolean(cfg.webhookUrl)
        : cfg.provider === 'openai-compatible'
          ? Boolean(cfg.baseUrl)
          : cfg.provider !== 'disabled' && Boolean(cfg.apiKey);

    return {
      enabled: cfg.provider !== 'disabled' && configured,
      provider: cfg.provider,
      model: cfg.provider === 'disabled' ? null : cfg.model,
      designModel:
        cfg.provider === 'disabled' ? null : cfg.designModel || cfg.model,
      source: cfg.source,
      configured,
      telegramEnabled: cfg.telegramEnabled,
      mcpEndpointPath: '/mcp',
      quickAnswersEnabled: true,
    };
  }

  private buildProvider(
    cfg: StudioAgentRuntimeConfig,
    modelOverride?: string,
  ): LlmProvider | null {
    const model = modelOverride || cfg.model;
    if (cfg.provider === 'disabled') return null;
    if (cfg.provider === 'openai') {
      if (!cfg.apiKey) return null;
      return new OpenAiCompatibleProvider({
        id: 'openai',
        baseUrl: cfg.baseUrl || 'https://api.openai.com/v1',
        apiKey: cfg.apiKey,
        model,
      });
    }
    if (cfg.provider === 'openai-compatible') {
      if (!cfg.baseUrl) return null;
      return new OpenAiCompatibleProvider({
        id: 'openai-compatible',
        baseUrl: cfg.baseUrl,
        apiKey: cfg.apiKey,
        model,
      });
    }
    if (cfg.provider === 'gemini') {
      if (!cfg.apiKey) return null;
      return new GeminiProvider({
        apiKey: cfg.apiKey,
        model,
        fallbackModel:
          modelOverride && modelOverride !== cfg.model ? cfg.model : undefined,
        baseUrl: cfg.baseUrl,
      });
    }
    if (cfg.provider === 'anthropic') {
      if (!cfg.apiKey) return null;
      return new AnthropicProvider({
        apiKey: cfg.apiKey,
        model,
        baseUrl: cfg.baseUrl,
      });
    }
    return null;
  }

  private async buildSystemPrompt(params: {
    purpose: 'general' | 'design' | 'project_brief';
    pathname?: string;
    draftId?: string;
    revision?: number;
    selectedRowIds?: string[];
  }): Promise<string> {
    if (params.purpose === 'general') {
      const lines = [STUDIO_AGENT_SYSTEM_PROMPT_GENERAL_FA];
      if (params.pathname) {
        lines.push(`\nمسیر فعلی کاربر در پنل: ${params.pathname}`);
      }
      return lines.join('\n');
    }

    const lines = [STUDIO_AGENT_SYSTEM_PROMPT_DESIGN_FA];
    const ctxLines: string[] = ['\n\nوضعیت فعلی استودیوی کاربر:'];
    if (params.pathname) ctxLines.push(`- مسیر صفحه: ${params.pathname}`);
    if (params.draftId) {
      ctxLines.push(
        `- شناسه پیش‌نویس باز در استودیو (draftId): ${params.draftId}`,
      );
    }
    if (params.revision) {
      ctxLines.push(`- شماره نسخه فعلی (revision): ${params.revision}`);
    }
    if (params.selectedRowIds?.length) {
      ctxLines.push(
        `- ردیف‌های انتخاب‌شده توسط کاربر: ${params.selectedRowIds.join(', ')}`,
      );
    }
    lines.push(ctxLines.join('\n'));

    const snapshotJson = await this.toolsService.buildDraftPromptSnapshot(
      params.draftId,
      params.selectedRowIds,
    );
    if (snapshotJson) {
      lines.push(`\nاسنپ‌شات فعلی استودیو و کاتالوگ (JSON):\n${snapshotJson}`);
    }

    return lines.join('\n');
  }

  async getSession(sessionId: string, userId: string) {
    const session = await this.prisma.studioAgentSession.findUnique({
      where: { id: sessionId },
    });
    if (!session || session.userId !== userId) {
      throw new NotFoundException('نشست گفتگو یافت نشد.');
    }
    return session;
  }

  async deleteSession(sessionId: string, userId: string) {
    const session = await this.prisma.studioAgentSession.findUnique({
      where: { id: sessionId },
      select: { id: true, userId: true },
    });
    if (!session || session.userId !== userId) {
      throw new NotFoundException('نشست گفتگو یافت نشد.');
    }
    await this.prisma.studioAgentSession.delete({ where: { id: sessionId } });
    return { deleted: true, id: sessionId };
  }

  async runChat(params: {
    actor: StudioToolActor;
    channel: 'web' | 'telegram' | 'webhook';
    sessionId?: string;
    message: string;
    context?: {
      pathname?: string;
      draftId?: string;
      revision?: number;
      mode?: 'general' | 'design' | 'project_brief';
      selectedRowIds?: string[];
    };
    onEvent?: (ev: StudioAgentSseEvent) => void;
    signal?: AbortSignal;
    apiBaseUrl?: string;
  }): Promise<{ sessionId: string; reply: string; draftId?: string | null }> {
    const emit = params.onEvent ?? (() => {});
    const startedAt = Date.now();
    const cfg = await this.getRuntimeConfig();

    let session = params.sessionId
      ? await this.prisma.studioAgentSession.findUnique({
          where: { id: params.sessionId },
        })
      : null;
    if (session && session.userId !== params.actor.userId) {
      session = null;
    }
    if (!session) {
      session = await this.prisma.studioAgentSession.create({
        data: {
          userId: params.actor.userId,
          channel: params.channel,
          draftId: params.context?.draftId ?? null,
          messages: [],
        },
      });
    }

    emit({ type: 'session', sessionId: session.id });

    const trimmedMsg = params.message.trim();
    const initialDraftId = params.context?.draftId ?? session.draftId ?? null;
    const purpose: 'general' | 'design' | 'project_brief' =
      trimmedMsg.startsWith('[PROJECT_BRIEF]')
        ? 'project_brief'
        : params.context?.mode === 'project_brief'
          ? 'project_brief'
          : params.context?.mode === 'design' ||
              Boolean(initialDraftId) ||
              this.quickRouter.isDesignOrProjectPrompt(trimmedMsg)
            ? 'design'
            : 'general';

    const history: LlmChatMessage[] = Array.isArray(session.messages)
      ? (session.messages as unknown as LlmChatMessage[]).slice(-24)
      : [];
    history.push({ role: 'user', content: trimmedMsg });

    // 1) Deterministic free Quick Answers first — works even when AI is disabled or webhook
    const quick = await this.quickRouter.tryHandle({
      message: trimmedMsg,
      actor: params.actor,
      mode: params.context?.mode ?? purpose,
      draftId: initialDraftId,
    });
    if (quick) {
      history.push({ role: 'assistant', content: quick.reply });
      const activeDraftId = quick.draftId ?? initialDraftId;
      await this.prisma.studioAgentSession.update({
        where: { id: session.id },
        data: {
          draftId: activeDraftId,
          messages: history.slice(-40) as unknown as Prisma.InputJsonValue,
        },
      });
      await this.aiUsage.record({
        userId: params.actor.userId,
        sessionId: session.id,
        draftId: activeDraftId,
        source: 'quick_answer',
        purpose: 'quick_answer',
        intent: quick.intent,
        provider: 'quick_answer',
        model: 'deterministic',
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        costToman: 0,
        exchangeRate: cfg.usdToTomanRate,
        durationMs: Date.now() - startedAt,
        ok: true,
      });
      emit({ type: 'message', text: quick.reply });
      emit({
        type: 'answer_meta',
        source: 'quick_answer',
        intent: quick.intent,
        provider: 'quick_answer',
        model: 'deterministic',
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        costToman: 0,
      });
      emit({ type: 'done', sessionId: session.id, reply: quick.reply });
      return {
        sessionId: session.id,
        reply: quick.reply,
        draftId: activeDraftId,
      };
    }

    const studioToolSchemas: LlmToolSchema[] = STUDIO_TOOL_DEFINITIONS.map(
      (t) => ({
        name: t.name,
        description: t.description,
        parameters: t.jsonSchema,
      }),
    );
    const toolSchemas: LlmToolSchema[] =
      purpose === 'design'
        ? studioToolSchemas
        : [...studioToolSchemas, ...GENERAL_TOOL_DEFINITIONS];

    // 2) Webhook external agent mode
    if (cfg.provider === 'webhook') {
      if (!cfg.webhookUrl) {
        const msg =
          'آدرس وب‌هوک ایجنت (STUDIO_AGENT_WEBHOOK_URL) تنظیم نشده است.';
        emit({ type: 'error', message: msg });
        emit({ type: 'done', sessionId: session.id, reply: msg });
        return { sessionId: session.id, reply: msg, draftId: session.draftId };
      }
      const mcpToken = await this.tokenService.createEphemeralWebhookToken(
        params.actor.userId,
      );
      const mcpUrl = `${(params.apiBaseUrl || 'http://localhost:3000').replace(/\/+$/, '')}/mcp`;
      const sanitizeHistoryForWebhook = (items: LlmChatMessage[]) =>
        items.map((m) =>
          m.role === 'assistant' && m.toolCalls?.length
            ? {
                ...m,
                toolCalls: m.toolCalls.map(({ id, name, arguments: args }) => ({
                  id,
                  name,
                  arguments: args,
                })),
              }
            : m,
        );
      const webhookRes = await invokeWebhookAgent({
        webhookUrl: cfg.webhookUrl,
        webhookSecret: cfg.webhookSecret,
        signal: params.signal,
        payload: {
          sessionId: session.id,
          userId: params.actor.userId,
          message: trimmedMsg,
          history: sanitizeHistoryForWebhook(history),
          context: params.context ?? {},
          mcpUrl,
          sessionMcpToken: mcpToken,
          tools: studioToolSchemas,
        },
      });
      history.push({ role: 'assistant', content: webhookRes.reply });
      const activeDraftId = webhookRes.draftId ?? session.draftId ?? null;
      await this.prisma.studioAgentSession.update({
        where: { id: session.id },
        data: {
          draftId: activeDraftId,
          messages: history.slice(-40) as unknown as Prisma.InputJsonValue,
        },
      });
      if (webhookRes.draftId) {
        await this.aiUsage.attachDraftToSession(session.id, webhookRes.draftId);
        emit({
          type: 'draft_changed',
          draftId: webhookRes.draftId,
          revision: webhookRes.revision ?? 1,
          studioUrl: this.toolsService.buildStudioDraftUrl(webhookRes.draftId),
          approvalStatus: 'DRAFT',
        });
      }
      await this.aiUsage.record({
        userId: params.actor.userId,
        sessionId: session.id,
        draftId: activeDraftId,
        source: 'webhook',
        purpose,
        provider: 'webhook',
        model: 'webhook',
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        costToman: 0,
        exchangeRate: cfg.usdToTomanRate,
        durationMs: Date.now() - startedAt,
        ok: true,
      });
      emit({ type: 'message', text: webhookRes.reply });
      emit({
        type: 'answer_meta',
        source: 'webhook',
        provider: 'webhook',
        model: 'webhook',
        costUsd: 0,
        costToman: 0,
      });
      emit({ type: 'done', sessionId: session.id, reply: webhookRes.reply });
      return {
        sessionId: session.id,
        reply: webhookRes.reply,
        draftId: activeDraftId,
      };
    }

    // 3) Budget check before calling external LLM
    const budget = await this.aiUsage.isOverBudget(cfg.monthlyBudgetToman);
    if (budget.over && budget.budgetToman) {
      const msg = `سقف بودجه ماهانه هوش مصنوعی (${Math.round(budget.budgetToman).toLocaleString('fa-IR')} تومان) تکمیل شده است (مصرف فعلی: ${Math.round(budget.spentToman).toLocaleString('fa-IR')} تومان). همچنان می‌توانید از سوالات آماده (رایگان) استفاده کنید یا سقف را از تنظیمات افزایش دهید.`;
      emit({ type: 'message', text: msg });
      emit({ type: 'done', sessionId: session.id, reply: msg });
      return { sessionId: session.id, reply: msg, draftId: initialDraftId };
    }

    const activeModel =
      purpose === 'design' || purpose === 'project_brief'
        ? cfg.designModel || cfg.model
        : cfg.model;

    const provider = this.buildProvider(cfg, activeModel);
    if (!provider) {
      const msg =
        cfg.provider === 'disabled'
          ? 'دستیار هوش مصنوعی در حال حاضر غیرفعال است؛ فقط سوالات آماده (رایگان) پاسخ داده می‌شوند.'
          : `پیکربندی ارائه‌دهنده «${cfg.provider}» کامل نیست (کلید API یا آدرس سرویس در تنظیمات وارد نشده است).`;
      emit({ type: 'error', message: msg });
      emit({ type: 'done', sessionId: session.id, reply: msg });
      return { sessionId: session.id, reply: msg, draftId: session.draftId };
    }

    const system = await this.buildSystemPrompt({
      purpose,
      pathname: params.context?.pathname,
      draftId: initialDraftId ?? undefined,
      revision: params.context?.revision,
      selectedRowIds: params.context?.selectedRowIds,
    });

    let activeDraftId: string | null = initialDraftId;
    let finalReply = '';
    let usedModel = activeModel;
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalThoughtsTokens = 0;

    try {
      for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
        const resp = await provider.chat({
          system,
          messages: history,
          tools: toolSchemas,
          signal: params.signal,
        });

        if (resp.model) {
          usedModel = resp.model;
        }
        if (resp.usage) {
          totalInputTokens += resp.usage.inputTokens;
          totalOutputTokens += resp.usage.outputTokens;
          totalThoughtsTokens += resp.usage.thoughtsTokens ?? 0;
        }

        if (!resp.toolCalls || resp.toolCalls.length === 0) {
          finalReply = resp.text.trim() || 'انجام شد.';
          history.push({ role: 'assistant', content: finalReply });
          emit({ type: 'message', text: finalReply });
          break;
        }

        history.push({
          role: 'assistant',
          content: resp.text || '',
          toolCalls: resp.toolCalls,
        });

        for (const tc of resp.toolCalls) {
          const isGeneralTool = tc.name.startsWith('erp_');
          const studioDef = STUDIO_TOOL_DEFINITIONS.find(
            (d) => d.name === tc.name,
          );
          const titleFa =
            (isGeneralTool
              ? GENERAL_TOOL_TITLES_FA[tc.name]
              : studioDef?.titleFa) ?? tc.name;

          emit({
            type: 'tool_start',
            tool: tc.name,
            titleFa,
            arguments: tc.arguments,
          });

          try {
            if (isGeneralTool) {
              const data = await executeGeneralTool(
                tc.name,
                tc.arguments,
                this.prisma,
                params.actor,
              );
              emit({
                type: 'tool_result',
                tool: tc.name,
                ok: true,
                summary: data,
              });
              history.push({
                role: 'tool',
                toolCallId: tc.id,
                name: tc.name,
                content: JSON.stringify(data),
              });
            } else {
              if (!studioDef) {
                throw new Error(`ابزار ناشناخته: ${tc.name}`);
              }
              const execRes = await this.toolsService.executeTool(
                studioDef.name,
                tc.arguments,
                params.actor,
                session.id,
              );
              if (execRes.draftChanged) {
                activeDraftId = execRes.draftChanged.draftId;
                await this.aiUsage.attachDraftToSession(
                  session.id,
                  activeDraftId,
                );
                emit({
                  type: 'draft_changed',
                  ...execRes.draftChanged,
                });
              }
              emit({
                type: 'tool_result',
                tool: tc.name,
                ok: true,
                summary: execRes.data,
              });
              history.push({
                role: 'tool',
                toolCallId: tc.id,
                name: tc.name,
                content: JSON.stringify(execRes.data),
              });
            }
          } catch (err: unknown) {
            const errPayload = extractToolErrorPayload(err);
            emit({
              type: 'tool_result',
              tool: tc.name,
              ok: false,
              summary: errPayload,
            });
            history.push({
              role: 'tool',
              toolCallId: tc.id,
              name: tc.name,
              content: JSON.stringify(errPayload),
            });
          }
        }
      }
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'خطا در ارتباط با سرویس هوش مصنوعی.';
      const partialCost = await this.aiUsage.computeCost({
        provider: cfg.provider,
        model: usedModel,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        exchangeRate: cfg.usdToTomanRate,
      });
      await this.aiUsage.record({
        userId: params.actor.userId,
        sessionId: session.id,
        draftId: activeDraftId,
        source: 'ai',
        purpose,
        provider: cfg.provider,
        model: usedModel,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
        thoughtsTokens: totalThoughtsTokens,
        costUsd: partialCost.costUsd,
        costToman: partialCost.costToman,
        exchangeRate: cfg.usdToTomanRate,
        durationMs: Date.now() - startedAt,
        ok: false,
        errorMessage: errMsg,
      });
      emit({ type: 'error', message: errMsg });
      emit({ type: 'done', sessionId: session.id, reply: errMsg });
      return { sessionId: session.id, reply: errMsg, draftId: activeDraftId };
    }

    if (!finalReply) {
      finalReply =
        'پردازش ابزارها به حداکثر تعداد مرحله رسید. لطفاً نتیجه را در استودیو بررسی کنید یا ادامه دستور را بفرستید.';
      history.push({ role: 'assistant', content: finalReply });
      emit({ type: 'message', text: finalReply });
    }

    await this.prisma.studioAgentSession.update({
      where: { id: session.id },
      data: {
        draftId: activeDraftId,
        messages: history.slice(-40) as unknown as Prisma.InputJsonValue,
      },
    });

    const cost = await this.aiUsage.computeCost({
      provider: cfg.provider,
      model: usedModel,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      exchangeRate: cfg.usdToTomanRate,
    });

    await this.aiUsage.record({
      userId: params.actor.userId,
      sessionId: session.id,
      draftId: activeDraftId,
      source: 'ai',
      purpose,
      provider: cfg.provider,
      model: usedModel,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      thoughtsTokens: totalThoughtsTokens,
      costUsd: cost.costUsd,
      costToman: cost.costToman,
      exchangeRate: cfg.usdToTomanRate,
      durationMs: Date.now() - startedAt,
      ok: true,
    });

    emit({
      type: 'answer_meta',
      source: 'ai',
      provider: cfg.provider,
      model: usedModel,
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      costUsd: cost.costUsd,
      costToman: cost.costToman,
    });
    emit({ type: 'done', sessionId: session.id, reply: finalReply });
    return { sessionId: session.id, reply: finalReply, draftId: activeDraftId };
  }
}
