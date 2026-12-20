import { createHash, randomBytes } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export type AgentTokenScope = 'studio:read' | 'studio:write';

export interface AuthenticatedAgentToken {
  tokenId: string;
  userId: string;
  scopes: AgentTokenScope[];
  user: {
    id: string;
    userId: string;
    username: string;
    fullName: string;
    role: string;
  };
}

export function hashAgentToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

@Injectable()
export class AgentTokenService {
  constructor(private readonly prisma: PrismaService) {}

  async createToken(params: {
    userId: string;
    name: string;
    scopes?: AgentTokenScope[];
    expiresInDays?: number;
  }) {
    const prefixHex = randomBytes(4).toString('hex');
    const secretHex = randomBytes(24).toString('hex');
    const rawToken = `kardo_pat_${prefixHex}_${secretHex}`;
    const tokenHash = hashAgentToken(rawToken);
    const scopes: AgentTokenScope[] =
      params.scopes && params.scopes.length > 0
        ? Array.from(new Set(params.scopes))
        : ['studio:read', 'studio:write'];
    const expiresAt =
      params.expiresInDays && params.expiresInDays > 0
        ? new Date(Date.now() + params.expiresInDays * 86_400_000)
        : null;

    const record = await this.prisma.agentAccessToken.create({
      data: {
        userId: params.userId,
        name: params.name.trim() || 'توکن MCP',
        tokenHash,
        prefix: `kardo_pat_${prefixHex}`,
        scopes,
        expiresAt,
      },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return {
      ...record,
      token: rawToken,
    };
  }

  async createEphemeralWebhookToken(userId: string): Promise<string> {
    const prefixHex = randomBytes(4).toString('hex');
    const secretHex = randomBytes(20).toString('hex');
    const rawToken = `kardo_pat_${prefixHex}_${secretHex}`;
    await this.prisma.agentAccessToken.create({
      data: {
        userId,
        name: 'نشست موقت وب‌هوک',
        tokenHash: hashAgentToken(rawToken),
        prefix: `kardo_pat_${prefixHex}`,
        scopes: ['studio:read', 'studio:write'],
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    return rawToken;
  }

  async listTokens(userId: string) {
    return this.prisma.agentAccessToken.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        name: true,
        prefix: true,
        scopes: true,
        lastUsedAt: true,
        expiresAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
  }

  async revokeToken(userId: string, tokenId: string) {
    const existing = await this.prisma.agentAccessToken.findUnique({
      where: { id: tokenId },
      select: { id: true, userId: true, revokedAt: true },
    });
    if (!existing || existing.userId !== userId) {
      throw new NotFoundException('توکن مورد نظر یافت نشد.');
    }
    if (existing.revokedAt) {
      return { id: existing.id, revokedAt: existing.revokedAt };
    }
    return this.prisma.agentAccessToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
      select: { id: true, revokedAt: true },
    });
  }

  async verifyRawToken(rawToken: string): Promise<AuthenticatedAgentToken> {
    const trimmed = String(rawToken ?? '').trim();
    if (!trimmed.startsWith('kardo_pat_')) {
      throw new UnauthorizedException('فرمت توکن دسترسی ایجنت معتبر نیست.');
    }
    const tokenHash = hashAgentToken(trimmed);
    const record = await this.prisma.agentAccessToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isActive: true,
          },
        },
      },
    });

    if (!record || record.revokedAt) {
      throw new UnauthorizedException(
        'توکن دسترسی نامعتبر است یا ابطال شده است.',
      );
    }
    if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) {
      throw new UnauthorizedException('توکن دسترسی منقضی شده است.');
    }
    if (!record.user || !record.user.isActive) {
      throw new UnauthorizedException('حساب کاربری مرتبط با توکن غیرفعال است.');
    }

    // Best-effort lastUsedAt update without blocking tool call
    void this.prisma.agentAccessToken
      .update({
        where: { id: record.id },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => {});

    return {
      tokenId: record.id,
      userId: record.user.id,
      scopes: (record.scopes as AgentTokenScope[]) ?? ['studio:read'],
      user: {
        id: record.user.id,
        userId: record.user.id,
        username: record.user.username,
        fullName: record.user.fullName,
        role: record.user.role,
      },
    };
  }
}
