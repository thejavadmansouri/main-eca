import { randomInt } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AgentRunnerService } from '../agent-runner.service';
import { ChatChannelAdapter } from './channel-adapter.interface';

@Injectable()
export class TelegramChannelAdapter implements ChatChannelAdapter {
  readonly channel = 'telegram';

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: AgentRunnerService,
  ) {}

  isEnabled(): boolean {
    return process.env.TELEGRAM_BOT_ENABLED === 'true';
  }

  async createLinkCode(userId: string) {
    const code = String(randomInt(100000, 999999));
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await this.prisma.telegramLinkCode.create({
      data: {
        code,
        userId,
        expiresAt,
      },
    });
    const existingLink = await this.prisma.telegramAccountLink.findUnique({
      where: { userId },
      select: { telegramUserId: true, linkedAt: true },
    });
    return {
      code,
      expiresAt: expiresAt.toISOString(),
      telegramEnabled: this.isEnabled(),
      linked: Boolean(existingLink),
      linkedAt: existingLink?.linkedAt ?? null,
    };
  }

  async sendMessage(chatId: string, text: string): Promise<void> {
    const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim();
    if (!this.isEnabled() || !botToken) return;
    await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
        }),
      },
    ).catch(() => {});
  }

  async handleInbound(
    payload: unknown,
    secretHeader?: string,
  ): Promise<{ ok: boolean; handled?: boolean }> {
    if (!this.isEnabled()) {
      throw new NotFoundException('کانال تلگرام غیرفعال است.');
    }

    const expectedSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (expectedSecret && secretHeader !== expectedSecret) {
      throw new UnauthorizedException('توکن وب‌هوک تلگرام نامعتبر است.');
    }

    const payloadObj =
      payload && typeof payload === 'object'
        ? (payload as Record<string, unknown>)
        : {};
    const message =
      payloadObj.message && typeof payloadObj.message === 'object'
        ? (payloadObj.message as Record<string, unknown>)
        : null;
    const fromObj =
      message?.from && typeof message.from === 'object'
        ? (message.from as Record<string, unknown>)
        : null;
    const chatObj =
      message?.chat && typeof message.chat === 'object'
        ? (message.chat as Record<string, unknown>)
        : null;

    const text = typeof message?.text === 'string' ? message.text.trim() : '';
    const telegramUserId =
      typeof fromObj?.id === 'string' || typeof fromObj?.id === 'number'
        ? String(fromObj.id)
        : '';
    const chatId =
      typeof chatObj?.id === 'string' || typeof chatObj?.id === 'number'
        ? String(chatObj.id)
        : '';

    if (!text || !telegramUserId || !chatId) {
      return { ok: true, handled: false };
    }

    const linkMatch = text.match(/^\/link\s+(\d{6})$/);
    if (linkMatch?.[1]) {
      const codeRow = await this.prisma.telegramLinkCode.findUnique({
        where: { code: linkMatch[1] },
      });
      if (
        !codeRow ||
        codeRow.usedAt ||
        codeRow.expiresAt.getTime() <= Date.now()
      ) {
        await this.sendMessage(chatId, 'کد اتصال معتبر نیست یا منقضی شده است.');
        return { ok: true, handled: true };
      }

      await this.prisma.$transaction([
        this.prisma.telegramLinkCode.update({
          where: { id: codeRow.id },
          data: { usedAt: new Date() },
        }),
        this.prisma.telegramAccountLink.upsert({
          where: { userId: codeRow.userId },
          create: { userId: codeRow.userId, telegramUserId, chatId },
          update: { telegramUserId, chatId, linkedAt: new Date() },
        }),
      ]);
      await this.sendMessage(
        chatId,
        'حساب کاردو شما با موفقیت به تلگرام متصل شد.',
      );
      return { ok: true, handled: true };
    }

    const linked = await this.prisma.telegramAccountLink.findUnique({
      where: { telegramUserId },
      include: {
        user: {
          select: {
            id: true,
            role: true,
            username: true,
            fullName: true,
            isActive: true,
          },
        },
      },
    });
    if (!linked || !linked.user?.isActive) {
      await this.sendMessage(
        chatId,
        'حساب شما هنوز به کاردو متصل نیست. از پنل کاردو کد اتصال بگیرید و دستور /link CODE را بفرستید.',
      );
      return { ok: true, handled: true };
    }

    const runRes = await this.runner.runChat({
      actor: {
        userId: linked.user.id,
        role: linked.user.role,
        username: linked.user.username,
        fullName: linked.user.fullName,
      },
      channel: 'telegram',
      message: text,
    });

    await this.sendMessage(chatId, runRes.reply);
    return { ok: true, handled: true };
  }
}
