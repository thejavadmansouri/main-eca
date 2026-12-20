import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { startOfDay, startOfMonth } from 'date-fns-jalali';
import { PrismaService } from '../prisma/prisma.service';
import { AiSettingsService } from './ai-settings.service';

export interface RecordAiUsageInput {
  userId: string;
  sessionId?: string | null;
  draftId?: string | null;
  source: 'ai' | 'quick_answer' | 'webhook';
  purpose: 'general' | 'design' | 'project_brief' | 'quick_answer';
  intent?: string | null;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  thoughtsTokens?: number;
  totalTokens?: number;
  costUsd?: number;
  costToman?: number;
  exchangeRate?: number;
  durationMs?: number;
  ok?: boolean;
  errorMessage?: string | null;
}

@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiSettings: AiSettingsService,
  ) {}

  async computeCost(params: {
    provider: string;
    model: string;
    inputTokens: number;
    outputTokens: number;
    exchangeRate: number;
  }): Promise<{ costUsd: number; costToman: number; isEstimated: boolean }> {
    const provider = params.provider.trim().toLowerCase();
    const model = params.model.trim();
    if (!model || provider === 'quick_answer' || provider === 'disabled') {
      return { costUsd: 0, costToman: 0, isEstimated: false };
    }

    let price = await this.prisma.aiModelPrice.findUnique({
      where: { provider_model: { provider, model } },
    });

    if (!price) {
      const candidates = await this.prisma.aiModelPrice.findMany({
        where: { provider },
      });
      price =
        candidates.find(
          (c) =>
            model.startsWith(c.model) ||
            c.model.startsWith(model.replace(/-\d{3,}$/, '')),
        ) ?? null;
    }

    if (!price) {
      return { costUsd: 0, costToman: 0, isEstimated: true };
    }

    const costUsd =
      (Math.max(0, params.inputTokens) * price.inputPer1mUsd +
        Math.max(0, params.outputTokens) * price.outputPer1mUsd) /
      1_000_000;
    const costToman = Math.round(costUsd * params.exchangeRate * 100) / 100;
    return {
      costUsd: Math.round(costUsd * 1_000_000) / 1_000_000,
      costToman,
      isEstimated: price.isEstimated,
    };
  }

  async record(entry: RecordAiUsageInput): Promise<void> {
    try {
      const inputTokens = Math.max(0, Math.round(entry.inputTokens ?? 0));
      const outputTokens = Math.max(0, Math.round(entry.outputTokens ?? 0));
      const thoughtsTokens = Math.max(0, Math.round(entry.thoughtsTokens ?? 0));
      const totalTokens = Math.max(
        0,
        Math.round(entry.totalTokens ?? inputTokens + outputTokens),
      );
      const cfg = await this.aiSettings.getEffectiveRuntimeConfig();
      const exchangeRate = entry.exchangeRate ?? cfg.usdToTomanRate;

      let costUsd = entry.costUsd;
      let costToman = entry.costToman;
      if (costUsd === undefined || costToman === undefined) {
        if (entry.source === 'quick_answer') {
          costUsd = 0;
          costToman = 0;
        } else {
          const calc = await this.computeCost({
            provider: entry.provider,
            model: entry.model,
            inputTokens,
            outputTokens,
            exchangeRate,
          });
          costUsd = calc.costUsd;
          costToman = calc.costToman;
        }
      }

      await this.prisma.aiUsageLog.create({
        data: {
          userId: entry.userId,
          sessionId: entry.sessionId ?? null,
          draftId: entry.draftId ?? null,
          source: entry.source,
          purpose: entry.purpose,
          intent: entry.intent ?? null,
          provider: entry.provider,
          model: entry.model,
          inputTokens,
          outputTokens,
          thoughtsTokens,
          totalTokens,
          costUsd,
          costToman,
          exchangeRate,
          durationMs: entry.durationMs ?? null,
          ok: entry.ok ?? true,
          errorMessage: entry.errorMessage
            ? entry.errorMessage.slice(0, 300)
            : null,
        },
      });
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to write AiUsageLog: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }
  }

  async attachDraftToSession(sessionId: string, draftId: string) {
    try {
      await this.prisma.aiUsageLog.updateMany({
        where: { sessionId, draftId: null },
        data: { draftId },
      });
    } catch (err: unknown) {
      this.logger.warn(
        `Failed to attach draftId to AiUsageLog: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    }
  }

  async getMonthSpentToman(): Promise<number> {
    const monthStart = startOfMonth(new Date());
    const agg = await this.prisma.aiUsageLog.aggregate({
      where: { createdAt: { gte: monthStart } },
      _sum: { costToman: true },
    });
    return Number(agg._sum.costToman ?? 0);
  }

  async isOverBudget(monthlyBudgetToman?: number | null): Promise<{
    over: boolean;
    spentToman: number;
    budgetToman: number | null;
  }> {
    if (!monthlyBudgetToman || monthlyBudgetToman <= 0) {
      return { over: false, spentToman: 0, budgetToman: null };
    }
    const spentToman = await this.getMonthSpentToman();
    return {
      over: spentToman >= monthlyBudgetToman,
      spentToman,
      budgetToman: monthlyBudgetToman,
    };
  }

  async getSummary(params?: { from?: Date; to?: Date }) {
    const cfg = await this.aiSettings.getEffectiveRuntimeConfig();
    const now = new Date();
    const todayStart = startOfDay(now);
    const monthStart = startOfMonth(now);

    const rangeWhere: Prisma.AiUsageLogWhereInput =
      params?.from || params?.to
        ? {
            createdAt: {
              ...(params.from ? { gte: params.from } : {}),
              ...(params.to ? { lte: params.to } : {}),
            },
          }
        : {};

    const [todayAgg, monthAgg, allAgg, quickCount, aiCount, byModelRaw] =
      await Promise.all([
        this.prisma.aiUsageLog.aggregate({
          where: { createdAt: { gte: todayStart } },
          _sum: { costToman: true, costUsd: true, totalTokens: true },
          _count: { _all: true },
        }),
        this.prisma.aiUsageLog.aggregate({
          where: { createdAt: { gte: monthStart } },
          _sum: { costToman: true, costUsd: true, totalTokens: true },
          _count: { _all: true },
        }),
        this.prisma.aiUsageLog.aggregate({
          where: rangeWhere,
          _sum: {
            costToman: true,
            costUsd: true,
            inputTokens: true,
            outputTokens: true,
            totalTokens: true,
          },
          _count: { _all: true },
        }),
        this.prisma.aiUsageLog.count({
          where: { ...rangeWhere, source: 'quick_answer' },
        }),
        this.prisma.aiUsageLog.count({
          where: { ...rangeWhere, source: 'ai' },
        }),
        this.prisma.aiUsageLog.groupBy({
          by: ['provider', 'model'],
          where: { ...rangeWhere, source: 'ai' },
          _sum: {
            costToman: true,
            costUsd: true,
            inputTokens: true,
            outputTokens: true,
            totalTokens: true,
          },
          _count: { _all: true },
          orderBy: { _sum: { costToman: 'desc' } },
        }),
      ]);

    const byDraftRows = await this.getDraftCostRows({
      from: params?.from,
      to: params?.to,
      limit: 50,
    });

    return {
      exchangeRate: cfg.usdToTomanRate,
      monthlyBudgetToman: cfg.monthlyBudgetToman ?? null,
      today: {
        costToman: Number(todayAgg._sum.costToman ?? 0),
        costUsd: Number(todayAgg._sum.costUsd ?? 0),
        totalTokens: Number(todayAgg._sum.totalTokens ?? 0),
        calls: todayAgg._count._all,
      },
      month: {
        costToman: Number(monthAgg._sum.costToman ?? 0),
        costUsd: Number(monthAgg._sum.costUsd ?? 0),
        totalTokens: Number(monthAgg._sum.totalTokens ?? 0),
        calls: monthAgg._count._all,
      },
      total: {
        costToman: Number(allAgg._sum.costToman ?? 0),
        costUsd: Number(allAgg._sum.costUsd ?? 0),
        inputTokens: Number(allAgg._sum.inputTokens ?? 0),
        outputTokens: Number(allAgg._sum.outputTokens ?? 0),
        totalTokens: Number(allAgg._sum.totalTokens ?? 0),
        calls: allAgg._count._all,
        aiCalls: aiCount,
        quickAnswers: quickCount,
      },
      byModel: byModelRaw.map((m) => ({
        provider: m.provider,
        model: m.model,
        calls: m._count._all,
        inputTokens: Number(m._sum.inputTokens ?? 0),
        outputTokens: Number(m._sum.outputTokens ?? 0),
        totalTokens: Number(m._sum.totalTokens ?? 0),
        costUsd: Number(m._sum.costUsd ?? 0),
        costToman: Number(m._sum.costToman ?? 0),
      })),
      byDraft: byDraftRows,
    };
  }

  async getDraftCostRows(params?: { from?: Date; to?: Date; limit?: number }) {
    const grouped = await this.prisma.aiUsageLog.groupBy({
      by: ['draftId'],
      where: {
        draftId: { not: null },
        ...(params?.from || params?.to
          ? {
              createdAt: {
                ...(params.from ? { gte: params.from } : {}),
                ...(params.to ? { lte: params.to } : {}),
              },
            }
          : {}),
      },
      _sum: {
        costToman: true,
        costUsd: true,
        inputTokens: true,
        outputTokens: true,
        totalTokens: true,
      },
      _count: { _all: true },
      _max: { createdAt: true },
      orderBy: { _sum: { costToman: 'desc' } },
      take: params?.limit ?? 50,
    });

    const draftIds = grouped
      .map((g) => g.draftId)
      .filter((id): id is string => Boolean(id));
    if (draftIds.length === 0) return [];

    const drafts = await this.prisma.woodOrderDraft.findMany({
      where: { id: { in: draftIds } },
      select: {
        id: true,
        title: true,
        customerName: true,
        approvalStatus: true,
        revision: true,
        updatedAt: true,
      },
    });
    const draftMap = new Map(drafts.map((d) => [d.id, d]));

    return grouped.map((g) => {
      const d = g.draftId ? draftMap.get(g.draftId) : undefined;
      return {
        draftId: g.draftId!,
        title: d?.title ?? 'پیش‌نویس حذف‌شده',
        customerName: d?.customerName ?? null,
        approvalStatus: d?.approvalStatus ?? null,
        revision: d?.revision ?? null,
        callsCount: g._count._all,
        inputTokens: Number(g._sum.inputTokens ?? 0),
        outputTokens: Number(g._sum.outputTokens ?? 0),
        totalTokens: Number(g._sum.totalTokens ?? 0),
        costUsd: Number(g._sum.costUsd ?? 0),
        costToman: Number(g._sum.costToman ?? 0),
        lastUsedAt: g._max.createdAt?.toISOString() ?? null,
      };
    });
  }

  async getDraftUsage(draftId: string) {
    const [aiAgg, quickCount] = await Promise.all([
      this.prisma.aiUsageLog.aggregate({
        where: { draftId, source: { in: ['ai', 'webhook'] } },
        _sum: {
          costToman: true,
          costUsd: true,
          inputTokens: true,
          outputTokens: true,
          totalTokens: true,
        },
        _count: { _all: true },
      }),
      this.prisma.aiUsageLog.count({
        where: { draftId, source: 'quick_answer' },
      }),
    ]);

    return {
      draftId,
      aiCallsCount: aiAgg._count._all,
      quickCallsCount: quickCount,
      inputTokens: Number(aiAgg._sum.inputTokens ?? 0),
      outputTokens: Number(aiAgg._sum.outputTokens ?? 0),
      totalTokens: Number(aiAgg._sum.totalTokens ?? 0),
      costUsd: Number(aiAgg._sum.costUsd ?? 0),
      costToman: Number(aiAgg._sum.costToman ?? 0),
    };
  }

  async listLogs(params: {
    page?: number;
    pageSize?: number;
    draftId?: string;
    userId?: string;
    source?: string;
    purpose?: string;
    from?: Date;
    to?: Date;
  }) {
    const page = Math.max(1, params.page ?? 1);
    const pageSize = Math.min(100, Math.max(1, params.pageSize ?? 25));

    const where: Prisma.AiUsageLogWhereInput = {
      ...(params.draftId ? { draftId: params.draftId } : {}),
      ...(params.userId ? { userId: params.userId } : {}),
      ...(params.source ? { source: params.source } : {}),
      ...(params.purpose ? { purpose: params.purpose } : {}),
      ...(params.from || params.to
        ? {
            createdAt: {
              ...(params.from ? { gte: params.from } : {}),
              ...(params.to ? { lte: params.to } : {}),
            },
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.aiUsageLog.count({ where }),
      this.prisma.aiUsageLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: { select: { id: true, fullName: true, username: true } },
          draft: { select: { id: true, title: true, customerName: true } },
        },
      }),
    ]);

    return {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      items: items.map((item) => ({
        id: item.id,
        createdAt: item.createdAt.toISOString(),
        source: item.source,
        purpose: item.purpose,
        intent: item.intent,
        provider: item.provider,
        model: item.model,
        inputTokens: item.inputTokens,
        outputTokens: item.outputTokens,
        thoughtsTokens: item.thoughtsTokens,
        totalTokens: item.totalTokens,
        costUsd: item.costUsd,
        costToman: item.costToman,
        exchangeRate: item.exchangeRate,
        durationMs: item.durationMs,
        ok: item.ok,
        errorMessage: item.errorMessage,
        user: item.user,
        draft: item.draft,
      })),
    };
  }
}
