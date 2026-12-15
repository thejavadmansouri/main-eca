import { Injectable, Logger, Optional } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { IncomingMessage } from 'http';
import { WebSocket, WebSocketServer as WsServer } from 'ws';
import { PrismaService } from '../prisma/prisma.service';
import { SessionRevocationRegistry } from '../realtime/session-revocation.service';

export interface WorkTaskPushPayload {
  type: 'work-task-created' | 'work-task-cancelled';
  /** فقط شناسه‌ها — کلاینت جزئیات را از REST (guard‌شده) می‌گیرد. */
  taskIds: string[];
}

interface WorkTaskSocketSession {
  userId: string;
  sid: string;
}

/**
 * کانالِ push برای کارهای کارگر (WorkTask).
 *
 * احراز هویت handshake با JWT + بررسی DB (`isActive`, `activeSessionId === sid`,
 * و رد توکن customer/kiosk_operator) انجام می‌شود و هنگام خروج/غیرفعال‌سازی
 * سوکت‌های باطل‌شده فوراً بسته می‌شوند.
 */
@Injectable()
@WebSocketGateway({ path: '/work-tasks/ws' })
export class WorkTasksGateway
  implements OnGatewayConnection, OnGatewayDisconnect
{
  private readonly logger = new Logger(WorkTasksGateway.name);

  @WebSocketServer()
  private readonly server!: WsServer;

  /** userId → سوکت‌های زنده‌ی همان کارگر. */
  private readonly byUser = new Map<string, Set<WebSocket>>();
  private readonly clientSessions = new Map<WebSocket, WorkTaskSocketSession>();

  constructor(
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
    @Optional() sessionRevocation?: SessionRevocationRegistry,
  ) {
    sessionRevocation?.register((userId, opts) =>
      this.disconnectUser(userId, opts),
    );
  }

  async handleConnection(client: WebSocket, request?: IncomingMessage) {
    const token = this.extractToken(request?.url);
    if (!token) {
      client.close(4001, 'missing token');
      return;
    }

    let userId: string;
    let sid: string;
    try {
      const payload = this.jwtService.verify<{
        sub?: string;
        sid?: string;
        typ?: string;
      }>(token);
      if (
        payload?.typ === 'customer' ||
        payload?.typ === 'kiosk_operator' ||
        !payload?.sub ||
        !payload?.sid
      ) {
        throw new Error('invalid token payload');
      }
      userId = String(payload.sub);
      sid = String(payload.sid);
    } catch {
      client.close(4003, 'invalid token');
      return;
    }

    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, isActive: true, activeSessionId: true },
      });
      if (!user || user.isActive === false) {
        client.close(4003, 'user inactive');
        return;
      }
      if (!user.activeSessionId || user.activeSessionId !== sid) {
        client.close(4003, 'session replaced');
        return;
      }
    } catch (err) {
      this.logger.warn(
        `work-task socket auth check failed: ${(err as Error).message}`,
      );
      client.close(4003, 'auth check failed');
      return;
    }

    if (
      client.readyState === WebSocket.CLOSING ||
      client.readyState === WebSocket.CLOSED
    ) {
      return;
    }

    this.clientSessions.set(client, { userId, sid });
    const set = this.byUser.get(userId) ?? new Set<WebSocket>();
    set.add(client);
    this.byUser.set(userId, set);
    client.once('error', () => this.removeClient(client));
    this.logger.log(`work-task socket connected: user=${userId}`);
  }

  handleDisconnect(client: WebSocket) {
    const userId = this.removeClient(client);
    if (userId) {
      this.logger.log(`work-task socket disconnected: user=${userId}`);
    }
  }

  disconnectUser(
    userId: string,
    options?: { exceptSessionId?: string | null; reason?: string },
  ) {
    const sockets = this.byUser.get(userId);
    if (!sockets || sockets.size === 0) return;

    const reason = options?.reason ?? 'session revoked';
    const exceptSid = options?.exceptSessionId ?? null;
    for (const ws of [...sockets]) {
      const info = this.clientSessions.get(ws);
      if (exceptSid && info?.sid === exceptSid) continue;
      this.removeClient(ws);
      try {
        if (
          ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING
        ) {
          ws.close(4003, reason);
        }
      } catch {
        /* ignore close errors on stale socket */
      }
    }
  }

  private removeClient(client: WebSocket): string | null {
    const info = this.clientSessions.get(client);
    if (!info) return null;
    this.clientSessions.delete(client);
    const set = this.byUser.get(info.userId);
    set?.delete(client);
    if (set?.size === 0) this.byUser.delete(info.userId);
    return info.userId;
  }

  /** کارگرِ مشخص حداقل یک اتصال زنده دارد؟ (برای لاگ/تست) */
  isConnected(userId: string): boolean {
    return (this.byUser.get(userId)?.size ?? 0) > 0;
  }

  /**
   * Task تازه ساخت → همان لحظه push کن.
   * forUserIds خالی/undefined یعنی «هر کارگری» → برای همه‌ی اتصال‌های زنده.
   * چند id یعنی فقط همان گیرنده‌ها (فاکتور خرید با چند کارگر).
   */
  emitCreated(taskIds: string[], forUserIds?: string[] | null) {
    this.push({ type: 'work-task-created', taskIds }, forUserIds);
  }

  emitCancelled(taskIds: string[], forUserIds?: string[] | null) {
    this.push({ type: 'work-task-cancelled', taskIds }, forUserIds);
  }

  private push(payload: WorkTaskPushPayload, forUserIds?: string[] | null) {
    const message = JSON.stringify(payload);
    const targets = forUserIds?.filter(Boolean) ?? [];
    if (targets.length) {
      for (const userId of targets) {
        this.byUser.get(userId)?.forEach((ws) => this.send(ws, message));
      }
    } else {
      for (const sockets of this.byUser.values()) {
        sockets.forEach((ws) => this.send(ws, message));
      }
    }
  }

  private send(ws: WebSocket, message: string) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(message);
    } catch (err) {
      this.logger.warn(`work-task push failed: ${(err as Error).message}`);
    }
  }

  private extractToken(url?: string): string | null {
    if (!url) return null;
    try {
      return new URL(url, 'ws://localhost').searchParams.get('token');
    } catch {
      return null;
    }
  }
}
