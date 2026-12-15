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
import { RealtimeEvent } from './realtime.events';
import { SessionRevocationRegistry } from './session-revocation.service';

interface SocketSessionInfo {
  userId: string;
  sid: string;
}

/**
 * کانال عمومیِ realtime برای پنل ادمین — «همین لحظه بدون رفرش».
 *
 * احراز هویت handshake دقیقاً هم‌ارز `JwtStrategy.validate` است: امضای JWT،
 * رد توکن مشتری/کیوسک، بررسی `isActive` و انطباق `activeSessionId === sid`.
 * هنگام خروج، غیرفعال‌سازی یا جایگزینی نشست، سوکت‌های باطل‌شده فوری قطع می‌شوند.
 */
@Injectable()
@WebSocketGateway({ path: '/events/ws' })
export class EventsGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(EventsGateway.name);

  /** نگه‌داشتن رفرنس سرور تا Nest listenerِ WS را روی همان پورت HTTP بوت کند. */
  @WebSocketServer()
  private readonly server!: WsServer;

  /** همه‌ی سوکت‌های زنده‌ی احرازشده. */
  private readonly clients = new Set<WebSocket>();
  /** نگاشت userId -> سوکت‌های فعال کاربر برای ارسال هدفمند (sendToUsers). */
  private readonly userClients = new Map<string, Set<WebSocket>>();
  /** نگاشت معکوس سوکت -> اطلاعات نشست برای پاک‌سازی و قطع هدفمند. */
  private readonly clientSessions = new Map<WebSocket, SocketSessionInfo>();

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
        `events socket auth check failed: ${(err as Error).message}`,
      );
      client.close(4003, 'auth check failed');
      return;
    }

    // اگر کلاینت در طول بررسی DB خودش بسته شده باشد، ثبت نکن.
    if (
      client.readyState === WebSocket.CLOSING ||
      client.readyState === WebSocket.CLOSED
    ) {
      return;
    }

    this.clients.add(client);
    this.clientSessions.set(client, { userId, sid });
    let sockets = this.userClients.get(userId);
    if (!sockets) {
      sockets = new Set<WebSocket>();
      this.userClients.set(userId, sockets);
    }
    sockets.add(client);

    client.once('error', () => this.removeClient(client));
    this.logger.log(`events socket connected (total=${this.clients.size})`);
  }

  handleDisconnect(client: WebSocket) {
    if (this.removeClient(client)) {
      this.logger.log(`events socket disconnected (total=${this.clients.size})`);
    }
  }

  /**
   * قطع فوری سوکت‌های بازِ یک کاربر (هنگام غیرفعال‌سازی، خروج یا ورود روی دستگاه دیگر).
   */
  disconnectUser(
    userId: string,
    options?: { exceptSessionId?: string | null; reason?: string },
  ) {
    const sockets = this.userClients.get(userId);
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

  private removeClient(client: WebSocket): boolean {
    const removed = this.clients.delete(client);
    const info = this.clientSessions.get(client);
    if (info) {
      this.clientSessions.delete(client);
      const sockets = this.userClients.get(info.userId);
      if (sockets) {
        sockets.delete(client);
        if (sockets.size === 0) {
          this.userClients.delete(info.userId);
        }
      }
    }
    return removed;
  }

  /** آیا حداقل یک شنونده‌ی زنده وجود دارد؟ (برای لاگ/تست) */
  get listenerCount(): number {
    return this.clients.size;
  }

  /**
   * ارسال هدفمند رویداد به کاربران مشخص (با حذف گیرنده‌های تکراری).
   */
  sendToUsers(userIds: string[], event: RealtimeEvent) {
    const uniqueUsers = new Set(userIds.filter(Boolean));
    if (uniqueUsers.size === 0) return;

    const targets = new Set<WebSocket>();
    for (const userId of uniqueUsers) {
      const sockets = this.userClients.get(userId);
      if (!sockets) continue;
      for (const ws of sockets) targets.add(ws);
    }
    if (targets.size === 0) return;

    const message = JSON.stringify({
      ...event,
      at: event.at ?? new Date().toISOString(),
    });
    for (const ws of targets) this.send(ws, message);
  }

  /**
   * یک رویداد را همان لحظه به همه‌ی سوکت‌های زنده push کن.
   *
   * push هیچ‌وقت نباید باعث شکستِ عملیاتِ اصلی شود — عملیات از قبل commit شده و
   * کلاینت به‌عنوان fallback خودش هم رفرش/poll دارد؛ پس خطاها فقط log می‌شوند.
   */
  broadcast(event: RealtimeEvent) {
    const message = JSON.stringify({
      ...event,
      at: event.at ?? new Date().toISOString(),
    });
    for (const ws of this.clients) this.send(ws, message);
  }

  private send(ws: WebSocket, message: string) {
    if (ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(message);
    } catch (err) {
      this.logger.warn(`events push failed: ${(err as Error).message}`);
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
