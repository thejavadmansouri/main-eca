import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  encryptAiSecret,
  extractKeyLast4,
  safeDecryptAiSecret,
} from './ai-secret';
import {
  StudioAgentProviderKind,
  StudioAgentRuntimeConfig,
} from './providers/llm-provider.interface';
import { safeParseJsonRecord } from './studio-agent.utils';

export interface EffectiveAiRuntimeConfig extends StudioAgentRuntimeConfig {
  settingId?: string;
  source: 'db' | 'env';
  usdToTomanRate: number;
  monthlyBudgetToman?: number;
  apiKeyLast4?: string;
  hasApiKey: boolean;
  hasWebhookSecret: boolean;
  lastTestedAt?: string | null;
  lastTestOk?: boolean | null;
  lastTestMessage?: string | null;
}

export interface UpsertAiSettingsInput {
  provider: StudioAgentProviderKind;
  model: string;
  designModel?: string;
  baseUrl?: string;
  apiKey?: string;
  clearApiKey?: boolean;
  webhookUrl?: string;
  webhookSecret?: string;
  clearWebhookSecret?: boolean;
  usdToTomanRate?: number;
  monthlyBudgetToman?: number | null;
}

export interface TestAiConnectionInput {
  provider?: StudioAgentProviderKind;
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  webhookUrl?: string;
}

export interface UpsertAiModelPriceInput {
  provider: string;
  model: string;
  displayName?: string;
  inputPer1mUsd: number;
  outputPer1mUsd: number;
  notes?: string;
  isEstimated?: boolean;
}

const VALID_PROVIDERS = new Set<StudioAgentProviderKind>([
  'openai',
  'openai-compatible',
  'gemini',
  'anthropic',
  'webhook',
  'disabled',
]);

const DEFAULT_USD_TO_TOMAN = 100000;
const CACHE_TTL_MS = 30_000;

@Injectable()
export class AiSettingsService {
  private readonly logger = new Logger(AiSettingsService.name);
  private cachedConfig: EffectiveAiRuntimeConfig | null = null;
  private cacheExpiresAt = 0;

  constructor(private readonly prisma: PrismaService) {}

  invalidateCache() {
    this.cachedConfig = null;
    this.cacheExpiresAt = 0;
  }

  getEnvFallbackConfig(): StudioAgentRuntimeConfig {
    const rawProvider = String(process.env.STUDIO_AGENT_PROVIDER || '')
      .trim()
      .toLowerCase();
    const geminiFallback = process.env.GEMINI_API_KEY?.trim();
    const openaiFallback = process.env.OPENAI_API_KEY?.trim();
    const anthropicFallback = process.env.ANTHROPIC_API_KEY?.trim();

    let provider: StudioAgentProviderKind = 'disabled';
    if (VALID_PROVIDERS.has(rawProvider as StudioAgentProviderKind)) {
      provider = rawProvider as StudioAgentProviderKind;
    } else if (!rawProvider) {
      if (openaiFallback) provider = 'openai';
      else if (geminiFallback) provider = 'gemini';
      else if (anthropicFallback) provider = 'anthropic';
      else provider = 'disabled';
    }

    const explicitKey = process.env.STUDIO_AGENT_API_KEY?.trim();
    const apiKey =
      explicitKey ||
      (provider === 'gemini'
        ? geminiFallback
        : provider === 'anthropic'
          ? anthropicFallback
          : openaiFallback);

    const defaultModel = this.getDefaultModel(provider);
    const model = process.env.STUDIO_AGENT_MODEL?.trim() || defaultModel;

    return {
      provider,
      model,
      designModel:
        process.env.STUDIO_AGENT_DESIGN_MODEL?.trim() ||
        this.getDefaultDesignModel(provider, model),
      baseUrl: process.env.STUDIO_AGENT_BASE_URL?.trim() || undefined,
      apiKey,
      webhookUrl: process.env.STUDIO_AGENT_WEBHOOK_URL?.trim() || undefined,
      webhookSecret:
        process.env.STUDIO_AGENT_WEBHOOK_SECRET?.trim() || undefined,
      webPublicUrl: (
        process.env.WEB_PUBLIC_URL || 'http://localhost:3001'
      ).replace(/\/+$/, ''),
      telegramEnabled: process.env.TELEGRAM_BOT_ENABLED === 'true',
    };
  }

  private getDefaultModel(provider: StudioAgentProviderKind): string {
    if (provider === 'gemini') return 'gemini-3.5-flash-lite';
    if (provider === 'anthropic') return 'claude-sonnet-4-20250514';
    if (provider === 'openai' || provider === 'openai-compatible') {
      return 'gpt-4o-mini';
    }
    return '';
  }

  private getDefaultDesignModel(
    provider: StudioAgentProviderKind,
    generalModel: string,
  ): string {
    if (provider === 'gemini') return 'gemini-3.5-flash';
    return generalModel;
  }

  async getEffectiveRuntimeConfig(): Promise<EffectiveAiRuntimeConfig> {
    const now = Date.now();
    if (this.cachedConfig && now < this.cacheExpiresAt) {
      return this.cachedConfig;
    }

    const envCfg = this.getEnvFallbackConfig();
    const active = await this.prisma.aiProviderSetting.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (!active) {
      const resolved: EffectiveAiRuntimeConfig = {
        ...envCfg,
        source: 'env',
        usdToTomanRate: DEFAULT_USD_TO_TOMAN,
        hasApiKey: Boolean(envCfg.apiKey),
        apiKeyLast4: envCfg.apiKey ? extractKeyLast4(envCfg.apiKey) : undefined,
        hasWebhookSecret: Boolean(envCfg.webhookSecret),
      };
      this.cachedConfig = resolved;
      this.cacheExpiresAt = now + CACHE_TTL_MS;
      return resolved;
    }

    const provider = VALID_PROVIDERS.has(
      active.provider as StudioAgentProviderKind,
    )
      ? (active.provider as StudioAgentProviderKind)
      : envCfg.provider;

    const decryptedKey = safeDecryptAiSecret(active.apiKeyEnc);
    const decryptedWebhookSecret = safeDecryptAiSecret(active.webhookSecretEnc);
    const apiKey =
      decryptedKey ||
      (provider === envCfg.provider ? envCfg.apiKey : undefined);
    const webhookSecret =
      decryptedWebhookSecret || envCfg.webhookSecret || undefined;

    const model = active.model?.trim() || this.getDefaultModel(provider);
    const designModel =
      active.designModel?.trim() || this.getDefaultDesignModel(provider, model);

    const resolved: EffectiveAiRuntimeConfig = {
      settingId: active.id,
      source: 'db',
      provider,
      model,
      designModel,
      baseUrl: active.baseUrl?.trim() || undefined,
      apiKey,
      webhookUrl: active.webhookUrl?.trim() || undefined,
      webhookSecret,
      webPublicUrl: envCfg.webPublicUrl,
      telegramEnabled: envCfg.telegramEnabled,
      usdToTomanRate:
        Number.isFinite(active.usdToTomanRate) && active.usdToTomanRate > 0
          ? active.usdToTomanRate
          : DEFAULT_USD_TO_TOMAN,
      monthlyBudgetToman:
        typeof active.monthlyBudgetToman === 'number' &&
        active.monthlyBudgetToman > 0
          ? active.monthlyBudgetToman
          : undefined,
      hasApiKey: Boolean(apiKey),
      apiKeyLast4:
        active.apiKeyLast4 || (apiKey ? extractKeyLast4(apiKey) : undefined),
      hasWebhookSecret: Boolean(webhookSecret),
      lastTestedAt: active.lastTestedAt
        ? active.lastTestedAt.toISOString()
        : null,
      lastTestOk: active.lastTestOk,
      lastTestMessage: active.lastTestMessage,
    };

    this.cachedConfig = resolved;
    this.cacheExpiresAt = now + CACHE_TTL_MS;
    return resolved;
  }

  async getMaskedSettings() {
    const cfg = await this.getEffectiveRuntimeConfig();
    const prices = await this.listPrices();
    return {
      source: cfg.source,
      settingId: cfg.settingId ?? null,
      provider: cfg.provider,
      model: cfg.model,
      designModel: cfg.designModel || cfg.model,
      baseUrl: cfg.baseUrl ?? '',
      webhookUrl: cfg.webhookUrl ?? '',
      hasApiKey: cfg.hasApiKey,
      apiKeyLast4: cfg.apiKeyLast4 ?? null,
      hasWebhookSecret: cfg.hasWebhookSecret,
      usdToTomanRate: cfg.usdToTomanRate,
      monthlyBudgetToman: cfg.monthlyBudgetToman ?? null,
      lastTestedAt: cfg.lastTestedAt ?? null,
      lastTestOk: cfg.lastTestOk ?? null,
      lastTestMessage: cfg.lastTestMessage ?? null,
      prices,
    };
  }

  private assertOptionalHttpUrl(raw?: string | null, label = 'آدرس سرویس') {
    const clean = raw?.trim();
    if (!clean) return undefined;
    try {
      const parsed = new URL(clean);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('protocol');
      }
      return clean.replace(/\/+$/, '');
    } catch {
      throw new BadRequestException(
        `${label} باید با http:// یا https:// شروع شود.`,
      );
    }
  }

  async saveSettings(input: UpsertAiSettingsInput, actorUserId: string) {
    if (!VALID_PROVIDERS.has(input.provider)) {
      throw new BadRequestException('نوع ارائه‌دهنده نامعتبر است.');
    }

    const baseUrl = this.assertOptionalHttpUrl(input.baseUrl, 'آدرس Base URL');
    const webhookUrl = this.assertOptionalHttpUrl(
      input.webhookUrl,
      'آدرس وب‌هوک',
    );
    const model =
      input.model?.trim() || this.getDefaultModel(input.provider) || 'custom';
    const designModel =
      input.designModel?.trim() ||
      this.getDefaultDesignModel(input.provider, model);
    const rate =
      typeof input.usdToTomanRate === 'number' && input.usdToTomanRate > 0
        ? input.usdToTomanRate
        : DEFAULT_USD_TO_TOMAN;
    const budget =
      typeof input.monthlyBudgetToman === 'number' &&
      input.monthlyBudgetToman > 0
        ? input.monthlyBudgetToman
        : null;

    const existing = await this.prisma.aiProviderSetting.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });

    let apiKeyEnc = existing?.apiKeyEnc ?? null;
    let apiKeyLast4 = existing?.apiKeyLast4 ?? null;
    if (input.clearApiKey) {
      apiKeyEnc = null;
      apiKeyLast4 = null;
    } else if (input.apiKey && input.apiKey.trim()) {
      const clean = input.apiKey.trim();
      apiKeyEnc = encryptAiSecret(clean);
      apiKeyLast4 = extractKeyLast4(clean);
    }

    let webhookSecretEnc = existing?.webhookSecretEnc ?? null;
    if (input.clearWebhookSecret) {
      webhookSecretEnc = null;
    } else if (input.webhookSecret && input.webhookSecret.trim()) {
      webhookSecretEnc = encryptAiSecret(input.webhookSecret.trim());
    }

    const data = {
      provider: input.provider,
      model,
      designModel,
      baseUrl: baseUrl ?? null,
      apiKeyEnc,
      apiKeyLast4,
      webhookUrl: webhookUrl ?? null,
      webhookSecretEnc,
      usdToTomanRate: rate,
      monthlyBudgetToman: budget,
      isActive: true,
      updatedById: actorUserId,
    };

    if (existing) {
      await this.prisma.aiProviderSetting.update({
        where: { id: existing.id },
        data,
      });
    } else {
      await this.prisma.aiProviderSetting.create({ data });
    }

    this.invalidateCache();
    return this.getMaskedSettings();
  }

  async updateExchangeRate(usdToTomanRate: number, actorUserId: string) {
    if (!Number.isFinite(usdToTomanRate) || usdToTomanRate < 1000) {
      throw new BadRequestException('نرخ دلار باید حداقل ۱,۰۰۰ تومان باشد.');
    }
    const existing = await this.prisma.aiProviderSetting.findFirst({
      where: { isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (existing) {
      await this.prisma.aiProviderSetting.update({
        where: { id: existing.id },
        data: {
          usdToTomanRate: Math.round(usdToTomanRate),
          updatedById: actorUserId,
        },
      });
    } else {
      const cfg = await this.getEffectiveRuntimeConfig();
      await this.prisma.aiProviderSetting.create({
        data: {
          provider: cfg.provider,
          model: cfg.model,
          designModel: cfg.designModel || cfg.model,
          baseUrl: cfg.baseUrl ?? null,
          webhookUrl: cfg.webhookUrl ?? null,
          usdToTomanRate: Math.round(usdToTomanRate),
          monthlyBudgetToman: cfg.monthlyBudgetToman ?? null,
          isActive: true,
          updatedById: actorUserId,
        },
      });
    }
    this.invalidateCache();
    return this.getMaskedSettings();
  }

  private scrubSecret(message: string, secret?: string): string {
    if (!secret || secret.length < 6) return message;
    return message.split(secret).join('***');
  }

  async testConnection(input?: TestAiConnectionInput) {
    const effective = await this.getEffectiveRuntimeConfig();
    const provider =
      input?.provider && VALID_PROVIDERS.has(input.provider)
        ? input.provider
        : effective.provider;
    const model =
      input?.model?.trim() ||
      (provider === effective.provider
        ? effective.model
        : this.getDefaultModel(provider));
    const baseUrl =
      this.assertOptionalHttpUrl(input?.baseUrl, 'آدرس Base URL') ??
      (provider === effective.provider ? effective.baseUrl : undefined);
    const apiKey =
      input?.apiKey?.trim() ||
      (provider === effective.provider ? effective.apiKey : undefined);
    const webhookUrl =
      this.assertOptionalHttpUrl(input?.webhookUrl, 'آدرس وب‌هوک') ??
      effective.webhookUrl;

    const started = Date.now();
    let ok = false;
    let message = '';

    try {
      if (provider === 'disabled') {
        message = 'ارائه‌دهنده هوش مصنوعی در حالت غیرفعال است.';
      } else if (provider === 'gemini') {
        if (!apiKey) {
          throw new Error('کلید API جمینی وارد نشده است.');
        }
        const base = (
          baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
        ).replace(/\/+$/, '');
        const res = await fetch(
          `${base}/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: 'سلام' }] }],
              generationConfig: { maxOutputTokens: 16, temperature: 0 },
            }),
            signal: AbortSignal.timeout(12_000),
          },
        );
        const raw = await res.text();
        const parsed = safeParseJsonRecord(raw);
        if (!res.ok) {
          const errObj = parsed?.error as { message?: string } | undefined;
          throw new Error(
            errObj?.message || raw.slice(0, 220) || `HTTP ${res.status}`,
          );
        }
        ok = true;
        message = `اتصال به Gemini (${model}) برقرار شد.`;
      } else if (provider === 'openai' || provider === 'openai-compatible') {
        if (provider === 'openai' && !apiKey) {
          throw new Error('کلید API وارد نشده است.');
        }
        if (provider === 'openai-compatible' && !baseUrl) {
          throw new Error('آدرس Base URL وارد نشده است.');
        }
        const base = (baseUrl || 'https://api.openai.com/v1').replace(
          /\/+$/,
          '',
        );
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await fetch(`${base}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model,
            messages: [{ role: 'user', content: 'ping' }],
            max_tokens: 5,
          }),
          signal: AbortSignal.timeout(12_000),
        });
        const raw = await res.text();
        const parsed = safeParseJsonRecord(raw);
        if (!res.ok) {
          const errObj = parsed?.error as { message?: string } | undefined;
          throw new Error(
            errObj?.message || raw.slice(0, 220) || `HTTP ${res.status}`,
          );
        }
        ok = true;
        message = `اتصال به سرویس (${model}) برقرار شد.`;
      } else if (provider === 'anthropic') {
        if (!apiKey) {
          throw new Error('کلید API کلود وارد نشده است.');
        }
        const base = (baseUrl || 'https://api.anthropic.com').replace(
          /\/+$/,
          '',
        );
        const res = await fetch(`${base}/v1/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 8,
            messages: [{ role: 'user', content: 'ping' }],
          }),
          signal: AbortSignal.timeout(12_000),
        });
        const raw = await res.text();
        const parsed = safeParseJsonRecord(raw);
        if (!res.ok) {
          const errObj = parsed?.error as { message?: string } | undefined;
          throw new Error(
            errObj?.message || raw.slice(0, 220) || `HTTP ${res.status}`,
          );
        }
        ok = true;
        message = `اتصال به Anthropic (${model}) برقرار شد.`;
      } else if (provider === 'webhook') {
        if (!webhookUrl) {
          throw new Error('آدرس وب‌هوک وارد نشده است.');
        }
        ok = true;
        message = 'ساختار آدرس وب‌هوک معتبر است.';
      }
    } catch (err: unknown) {
      ok = false;
      const rawMsg =
        err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرویس';
      message = this.scrubSecret(rawMsg, apiKey);
      this.logger.warn(`AI connection test failed (${provider}): ${message}`);
    }

    const latencyMs = Date.now() - started;

    if (
      effective.settingId &&
      !input?.apiKey &&
      provider === effective.provider
    ) {
      await this.prisma.aiProviderSetting.update({
        where: { id: effective.settingId },
        data: {
          lastTestedAt: new Date(),
          lastTestOk: ok,
          lastTestMessage: message.slice(0, 300),
        },
      });
      this.invalidateCache();
    }

    return { ok, provider, model, latencyMs, message };
  }

  async listProviderModels(input?: {
    provider?: StudioAgentProviderKind;
    apiKey?: string;
    baseUrl?: string;
  }): Promise<Array<{ id: string; displayName: string }>> {
    const effective = await this.getEffectiveRuntimeConfig();
    const provider =
      input?.provider && VALID_PROVIDERS.has(input.provider)
        ? input.provider
        : effective.provider;
    const apiKey =
      input?.apiKey?.trim() ||
      (provider === effective.provider ? effective.apiKey : undefined);
    const baseUrl =
      this.assertOptionalHttpUrl(input?.baseUrl, 'آدرس Base URL') ??
      (provider === effective.provider ? effective.baseUrl : undefined);

    try {
      if (provider === 'gemini' && apiKey) {
        const base = (
          baseUrl || 'https://generativelanguage.googleapis.com/v1beta'
        ).replace(/\/+$/, '');
        const res = await fetch(`${base}/models?pageSize=100`, {
          headers: { 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            models?: Array<{
              name?: string;
              displayName?: string;
              supportedGenerationMethods?: string[];
            }>;
          };
          const list = (json.models ?? [])
            .filter(
              (m) =>
                Array.isArray(m.supportedGenerationMethods) &&
                m.supportedGenerationMethods.includes('generateContent'),
            )
            .map((m) => {
              const id = String(m.name || '').replace(/^models\//, '');
              return { id, displayName: m.displayName || id };
            })
            .filter((m) => m.id);
          if (list.length > 0) return list;
        }
      }

      if (
        (provider === 'openai' || provider === 'openai-compatible') &&
        (apiKey || baseUrl)
      ) {
        const base = (baseUrl || 'https://api.openai.com/v1').replace(
          /\/+$/,
          '',
        );
        const headers: Record<string, string> = {};
        if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
        const res = await fetch(`${base}/models`, {
          headers,
          signal: AbortSignal.timeout(10_000),
        });
        if (res.ok) {
          const json = (await res.json()) as {
            data?: Array<{ id?: string }>;
          };
          const list = (json.data ?? [])
            .map((m) => ({
              id: String(m.id || ''),
              displayName: String(m.id || ''),
            }))
            .filter((m) => m.id)
            .slice(0, 80);
          if (list.length > 0) return list;
        }
      }
    } catch (err: unknown) {
      this.logger.warn(
        `Could not list remote models (${provider}): ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }

    const prices = await this.prisma.aiModelPrice.findMany({
      where: { provider },
      orderBy: { model: 'asc' },
    });
    return prices.map((p) => ({ id: p.model, displayName: p.displayName }));
  }

  async listPrices() {
    return this.prisma.aiModelPrice.findMany({
      orderBy: [{ provider: 'asc' }, { inputPer1mUsd: 'asc' }],
    });
  }

  async upsertPrice(input: UpsertAiModelPriceInput) {
    const provider = input.provider.trim().toLowerCase();
    const model = input.model.trim();
    if (!provider || !model) {
      throw new BadRequestException('نام ارائه‌دهنده و مدل الزامی است.');
    }
    return this.prisma.aiModelPrice.upsert({
      where: { provider_model: { provider, model } },
      update: {
        displayName: input.displayName?.trim() || model,
        inputPer1mUsd: input.inputPer1mUsd,
        outputPer1mUsd: input.outputPer1mUsd,
        notes: input.notes?.trim() || null,
        isEstimated: input.isEstimated ?? false,
      },
      create: {
        provider,
        model,
        displayName: input.displayName?.trim() || model,
        inputPer1mUsd: input.inputPer1mUsd,
        outputPer1mUsd: input.outputPer1mUsd,
        notes: input.notes?.trim() || null,
        isEstimated: input.isEstimated ?? false,
      },
    });
  }
}
