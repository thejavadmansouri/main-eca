import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { GoogleSyncStatus } from '@prisma/client';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsTokenCipher } from './appointments-token-cipher';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
}

/**
 * اتصال تقویم گوگل (فردی یا مشترکِ شرکت).
 *
 * - OAuth با بررسی `state` (امضای HMAC) برای جلوگیری از CSRF.
 * - توکن‌ها رمزگذاری‌شده نگه‌داری می‌شوند.
 * - همگام‌سازی دوطرفه با شناسهٔ رویداد و نسخه (etag) و جلوگیری از حلقه.
 * - webhook تکراری، انقضای اشتراک و نامعتبرشدن توکن پوشش داده می‌شود.
 *
 * ⚠️ فراخوانی واقعی گوگل فقط وقتی انجام می‌شود که `GOOGLE_CLIENT_ID` /
 * `GOOGLE_CLIENT_SECRET` ست شده باشد؛ بدون آن، مسیرها پاسخ صریحِ «اتصال موجود
 * نیست» می‌دهند و هیچ اعتباری خوانده یا ارسال نمی‌شود.
 */
@Injectable()
export class AppointmentsGoogleService {
  private readonly log = new Logger('AppointmentsGoogleService');

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: AppointmentsTokenCipher,
  ) {}

  private get oauthConfigured() {
    return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
  }

  private get redirectUri() {
    return process.env.GOOGLE_REDIRECT_URI ?? '';
  }

  // ───────────────────────── OAuth ─────────────────────────

  buildAuthUrl(userId: string | null, opts: { calendarId?: string; calendarName?: string }) {
    if (!this.oauthConfigured) {
      throw new BadRequestException({
        error: 'GOOGLE_NOT_CONFIGURED',
        message: 'اتصال گوگل برای این نصب پیکربندی نشده است',
      });
    }
    const nonce = randomBytes(16).toString('hex');
    const payload = `${userId ?? ''}.${opts.calendarId ?? ''}.${opts.calendarName ?? ''}.${nonce}`;
    const state = `${payload}.${this.sign(payload)}`;

    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: 'https://www.googleapis.com/auth/calendar',
      access_type: 'offline',
      prompt: 'consent',
      state,
    });
    return { url: `${GOOGLE_AUTH}?${params.toString()}`, state };
  }

  async handleCallback(input: {
    code: string;
    state: string;
    calendarId: string;
    calendarName?: string;
  }) {
    this.verifyState(input.state);
    if (!this.oauthConfigured) {
      throw new BadRequestException('اتصال گوگل پیکربندی نشده است');
    }

    const tokens = await this.exchangeCode(input.code);
    const [userIdInState, calendarIdInState] = this.decodeState(input.state);

    const now = Date.now();
    const expiresAt = tokens.expires_in
      ? new Date(now + tokens.expires_in * 1000)
      : null;

    return this.prisma.googleCalendarConnection.create({
      data: {
        userId: userIdInState || null,
        googleEmail: '',
        calendarId: input.calendarId || calendarIdInState || 'primary',
        calendarName: input.calendarName,
        accessToken: this.cipher.encrypt(tokens.access_token),
        refreshToken: tokens.refresh_token
          ? this.cipher.encrypt(tokens.refresh_token)
          : null,
        tokenExpiresAt: expiresAt,
        scope: tokens.scope ?? '',
        syncStatus: GoogleSyncStatus.SYNCED,
      },
    });
  }

  listConnections() {
    return this.prisma.googleCalendarConnection.findMany({
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        userId: true,
        googleEmail: true,
        calendarId: true,
        calendarName: true,
        isActive: true,
        syncEnabled: true,
        syncStatus: true,
        lastSyncAt: true,
        lastError: true,
        channelExpiresAt: true,
        createdAt: true,
      },
    });
  }

  async disconnect(id: string) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { id },
    });
    if (!conn) throw new NotFoundException('اتصال یافت نشد');

    if (conn.channelId && conn.resourceId) {
      await this.stopChannel(conn).catch(() => undefined);
    }

    await this.prisma.googleCalendarConnection.update({
      where: { id },
      data: {
        isActive: false,
        syncEnabled: false,
        syncStatus: GoogleSyncStatus.DISCONNECTED,
        channelId: null,
        resourceId: null,
      },
    });
    return { id };
  }

  // ───────────────────────── همگام‌سازی دوطرفه ─────────────────────────

  /**
   * قرارِ داخلی → گوگل. اگر قرار از سمت گوگل آمده باشد (source=GOOGLE)، برای
   * جلوگیری از حلقه کاری انجام نمی‌شود.
   */
  async pushAppointment(appointmentId: string) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id: appointmentId },
      include: { type: true, participants: { select: { userId: true } } },
    });
    if (!appointment) throw new NotFoundException('قرار یافت نشد');
    if (appointment.source === 'GOOGLE') return { skipped: true, reason: 'SOURCE_GOOGLE' };

    const connections = await this.prisma.googleCalendarConnection.findMany({
      where: {
        isActive: true, syncEnabled: true,
        OR: [{ userId: null }, { userId: { in: [appointment.responsibleUserId, ...appointment.participants.map(p => p.userId)].filter((id): id is string => !!id) } }],
      },
    });

    const results = [];
    for (const conn of connections) {
      results.push(await this.pushToConnection(appointment, conn));
    }
    return results;
  }

  private async pushToConnection(appointment: any, conn: any) {
    const sync = await this.prisma.appointmentGoogleSync.upsert({
      where: { appointmentId_connectionId: { appointmentId: appointment.id, connectionId: conn.id } },
      create: { appointmentId: appointment.id, connectionId: conn.id },
      update: {},
    });

    try {
      const accessToken = await this.ensureFreshToken(conn);
      const existing = sync.googleEventId
        ? await this.getGoogleEvent(accessToken, conn.calendarId, sync.googleEventId)
        : null;

      const payload = this.toGoogleEvent(appointment);

      let eventId = sync.googleEventId;
      let version: string | undefined;

      if (existing) {
        const updated = await this.updateGoogleEvent(
          accessToken,
          conn.calendarId,
          existing.id,
          payload,
          existing.etag,
        );
        eventId = updated.id;
        version = updated.etag;
      } else {
        const created = await this.createGoogleEvent(
          accessToken,
          conn.calendarId,
          payload,
        );
        eventId = created.id;
        version = created.etag;
      }

      await this.prisma.appointmentGoogleSync.update({
        where: { id: sync.id },
        data: {
          googleEventId: eventId,
          googleEventVersion: version ?? null,
          syncStatus: GoogleSyncStatus.SYNCED,
          lastSyncedAt: new Date(),
          lastError: null,
        },
      });
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: { syncStatus: GoogleSyncStatus.SYNCED, lastError: null },
      });
      return { connectionId: conn.id, eventId, status: 'SYNCED' };
    } catch (e: any) {
      await this.prisma.appointmentGoogleSync.update({
        where: { id: sync.id },
        data: {
          syncStatus: GoogleSyncStatus.ERROR,
          lastError: String(e?.message ?? e),
        },
      });
      return { connectionId: conn.id, status: 'ERROR', error: String(e?.message ?? e) };
    }
  }

  /** گوگل → داخلی: رویدادهای تغییرکرده را می‌خواند و قرارها را به‌روز می‌کند. */
  async pullFromGoogle(connectionId: string) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn) throw new NotFoundException('اتصال یافت نشد');
    if (!this.oauthConfigured) {
      return { skipped: true, reason: 'GOOGLE_NOT_CONFIGURED' };
    }

    let accessToken: string;
    try {
      accessToken = await this.ensureFreshToken(conn);
    } catch (e: any) {
      await this.prisma.googleCalendarConnection.update({
        where: { id: connectionId },
        data: { syncStatus: GoogleSyncStatus.ERROR, lastError: String(e?.message ?? e) },
      });
      return { status: 'ERROR', error: String(e?.message ?? e) };
    }

    // Keep updates made during the scan eligible for the next incremental pull.
    // Persist this checkpoint only after all fetched events have been applied.
    const scanStartedAt = new Date();

    const events = await this.listGoogleEvents(accessToken, conn.calendarId, conn.lastSyncAt ?? undefined);

    let created = 0;
    let updated = 0;
    let conflicts = 0;

    for (const ev of events) {
      const result = await this.upsertGoogleEvent(connectionId, conn, ev);
      if (result === 'created') created++;
      else if (result === 'updated') updated++;
      else if (result === 'conflict') conflicts++;
    }

    await this.prisma.googleCalendarConnection.update({
      where: { id: connectionId },
      data: { lastSyncAt: scanStartedAt, syncStatus: GoogleSyncStatus.SYNCED, lastError: null },
    });

    return { created, updated, conflicts };
  }

  private async upsertGoogleEvent(
    connectionId: string,
    conn: any,
    ev: any,
  ): Promise<'created' | 'updated' | 'conflict' | 'ignored'> {
    // رویدادهای حذف‌شده.
    if (ev.status === 'cancelled') {
      const sync = await this.prisma.appointmentGoogleSync.findFirst({
        where: { connectionId, googleEventId: ev.id },
      });
      if (sync) {
        await this.prisma.appointment.update({
          where: { id: sync.appointmentId },
          data: { status: 'CANCELLED' as any },
        });
        return 'updated';
      }
      return 'ignored';
    }

    const start = ev.start?.dateTime ? new Date(ev.start.dateTime) : null;
    const end = ev.end?.dateTime ? new Date(ev.end.dateTime) : null;
    if (!start || !end) return 'ignored';

    const existingSync = await this.prisma.appointmentGoogleSync.findFirst({
      where: { connectionId, googleEventId: ev.id },
      include: { appointment: true },
    });

    const type = await this.defaultType();

    if (existingSync) {
      if (ev.etag && existingSync.googleEventVersion === ev.etag) return 'ignored';
      const appointmentId = existingSync.appointmentId;

      // تشخیص تداخل با رزروِ منابعِ داخلی (مثلاً شوروم).
      const conflict = await this.detectInternalConflict(appointmentId, start, end);
      if (conflict) {
        await this.prisma.appointment.update({
          where: { id: appointmentId },
          data: { status: 'NEEDS_ATTENTION' as any, startTime: start, endTime: end },
        });
        await this.prisma.appointmentGoogleSync.update({
          where: { id: existingSync.id },
          data: { googleEventVersion: ev.etag ?? null, syncStatus: GoogleSyncStatus.NEEDS_ATTENTION, lastSyncedAt: new Date() },
        });
        return 'conflict';
      }

      await this.prisma.appointment.update({
        where: { id: appointmentId },
        data: { startTime: start, endTime: end, version: { increment: 1 } },
      });
      await this.prisma.appointmentGoogleSync.update({
        where: { id: existingSync.id },
        data: { googleEventVersion: ev.etag ?? null, syncStatus: GoogleSyncStatus.SYNCED, lastSyncedAt: new Date() },
      });
      return 'updated';
    }

    // رویداد تازه از گوگل — قرار جدید.
    const appointment = await this.prisma.appointment.create({
      data: {
        typeId: type.id,
        title: conn.userId ? 'زمان مشغول' : (ev.summary ?? 'رویداد گوگل'),
        responsibleUserId: conn.userId,
        startTime: start,
        endTime: end,
        timezone: 'Asia/Tehran',
        source: 'GOOGLE' as any,
      },
    });
    await this.prisma.appointmentGoogleSync.create({
      data: {
        appointmentId: appointment.id,
        connectionId,
        googleEventId: ev.id,
        googleEventVersion: ev.etag ?? null,
        syncStatus: GoogleSyncStatus.SYNCED,
        lastSyncedAt: new Date(),
      },
    });
    return 'created';
  }

  private async detectInternalConflict(
    appointmentId: string,
    start: Date,
    end: Date,
  ): Promise<boolean> {
    const assignments = await this.prisma.appointmentResourceAssignment.findMany({
      where: { appointmentId },
      select: { resourceId: true },
    });
    if (!assignments.length) return false;
    const resourceIds = assignments.map((a) => a.resourceId);

    const overlapping = await this.prisma.appointmentResourceAssignment.findMany({
      where: {
        resourceId: { in: resourceIds },
        appointment: {
          id: { not: appointmentId },
          status: { not: 'CANCELLED' as any },
        },
      },
      include: { appointment: true },
    });
    return overlapping.some(
      (a) => a.appointment.startTime < end && a.appointment.endTime > start,
    );
  }

  // ───────────────────────── webhook ─────────────────────────

  /** هندلر webhook گوگل — تکراری‌زدایی و انقضای اشتراک. */
  async handleWebhook(headers: Record<string, string>, body: any) {
    const channelId = headers['x-goog-channel-id'];
    const resourceId = headers['x-goog-resource-id'];
    const resourceState = headers['x-goog-resource-state'];

    if (!channelId) return { ignored: true };

    const conn = await this.prisma.googleCalendarConnection.findFirst({
      where: { channelId, resourceId: resourceId ?? null },
    });
    if (!conn) return { ignored: true, reason: 'UNKNOWN_CHANNEL' };

    if (resourceState === 'sync') {
      // پاسخِ اولیه‌ی watch — نه رویدادِ واقعی.
      await this.prisma.googleCalendarConnection.update({
        where: { id: conn.id },
        data: { channelExpiresAt: this.parseExpiry(headers['x-goog-channel-expiration']) },
      });
      return { ack: true };
    }

    if (resourceState === 'exists') {
      // رویدادِ واقعی — فقط همگام‌سازی، بدون تکرار.
      return this.pullFromGoogle(conn.id);
    }

    // resourceState = not_exists → اشتراک از کار افتاده؛ تمدید لازم است.
    await this.prisma.googleCalendarConnection.update({
      where: { id: conn.id },
      data: { syncStatus: GoogleSyncStatus.ERROR, lastError: 'WEBHOOK_NOT_EXISTS' },
    });
    return { renew: true };
  }

  /** تمدید اشتراکِ رو به انقضا. */
  @Cron('0 */20 * * * *')
  async maintainWatches() {
    // Refresh subscriptions independently of scheduled pulls.
    if (this.oauthConfigured && process.env.GOOGLE_WEBHOOK_URL) await this.renewWatches();
  }

  @Cron('0 */15 * * * *', { waitForCompletion: true })
  async pullActiveCalendars() {
    if (!this.oauthConfigured || process.env.GOOGLE_CALENDAR_AUTO_SYNC !== 'true') return;
    const active = await this.prisma.googleCalendarConnection.findMany({
      where: { isActive: true, syncEnabled: true }, select: { id: true },
    });
    for (const { id } of active) {
      await this.pullFromGoogle(id).catch(() => this.log.warn('Google calendar pull failed'));
    }
  }

  async renewWatches() {
    const expiring = await this.prisma.googleCalendarConnection.findMany({
      where: {
        isActive: true,
        syncEnabled: true,
        channelExpiresAt: { lte: new Date(Date.now() + 60 * 60_000) },
      },
    });
    for (const conn of expiring) {
      await this.watchCalendar(conn.id).catch(() => undefined);
    }
    return { renewed: expiring.length };
  }

  async watchCalendar(connectionId: string) {
    const conn = await this.prisma.googleCalendarConnection.findUnique({
      where: { id: connectionId },
    });
    if (!conn) throw new NotFoundException('اتصال یافت نشد');
    if (!this.oauthConfigured) return { skipped: true };

    const token = await this.ensureFreshToken(conn);
    const channelId = randomBytes(16).toString('hex');
    const res = await fetch(`${CALENDAR_API}/calendars/${encodeURIComponent(conn.calendarId)}/events/watch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: channelId,
        type: 'web_hook',
        address: `${process.env.GOOGLE_WEBHOOK_URL ?? this.redirectUri}/appointments/public/google/webhook`,
      }),
    });
    const data = (await res.json().catch(() => null)) as any;
    const expiration = Number(data?.expiration ?? 0);

    await this.prisma.googleCalendarConnection.update({
      where: { id: connectionId },
      data: {
        channelId,
        resourceId: data?.resourceId ?? null,
        channelExpiresAt: expiration ? new Date(expiration) : null,
      },
    });
    return { channelId };
  }

  // ───────────────────────── helpers ─────────────────────────

  private async ensureFreshToken(conn: any): Promise<string> {
    if (conn.tokenExpiresAt && conn.tokenExpiresAt.getTime() > Date.now() + 60_000) {
      return this.cipher.decrypt(conn.accessToken)!;
    }
    if (!conn.refreshToken) {
      throw new Error('TOKEN_INVALID');
    }
    const refreshed = await this.refreshToken(this.cipher.decrypt(conn.refreshToken)!);
    await this.prisma.googleCalendarConnection.update({
      where: { id: conn.id },
      data: {
        accessToken: this.cipher.encrypt(refreshed.access_token),
        refreshToken: refreshed.refresh_token
          ? this.cipher.encrypt(refreshed.refresh_token)
          : undefined,
        tokenExpiresAt: refreshed.expires_in
          ? new Date(Date.now() + refreshed.expires_in * 1000)
          : null,
      },
    });
    return refreshed.access_token;
  }

  private async exchangeCode(code: string): Promise<TokenResponse> {
    const res = await fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        redirect_uri: this.redirectUri,
        grant_type: 'authorization_code',
      }).toString(),
    });
    if (!res.ok) throw new Error('GOOGLE_TOKEN_EXCHANGE_FAILED');
    return (await res.json()) as TokenResponse;
  }

  private async refreshToken(refreshToken: string): Promise<TokenResponse> {
    const res = await fetch(GOOGLE_TOKEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        grant_type: 'refresh_token',
      }).toString(),
    });
    if (!res.ok) throw new Error('TOKEN_INVALID');
    return (await res.json()) as TokenResponse;
  }

  private async getGoogleEvent(token: string, calendarId: string, eventId: string) {
    const res = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('GOOGLE_GET_EVENT_FAILED');
    const data = (await res.json()) as any;
    return { id: data.id, etag: data.etag };
  }

  private async createGoogleEvent(token: string, calendarId: string, payload: any) {
    const res = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) throw new Error('GOOGLE_CREATE_EVENT_FAILED');
    return (await res.json()) as any;
  }

  private async updateGoogleEvent(
    token: string,
    calendarId: string,
    eventId: string,
    payload: any,
    etag?: string,
  ) {
    const res = await fetch(
      `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          ...(etag ? { 'If-Match': etag } : {}),
        },
        body: JSON.stringify(payload),
      },
    );
    if (!res.ok) throw new Error('GOOGLE_UPDATE_EVENT_FAILED');
    return (await res.json()) as any;
  }

  private async listGoogleEvents(token: string, calendarId: string, updatedSince?: Date) {
    const params = new URLSearchParams();
    if (updatedSince) params.set('updatedMin', updatedSince.toISOString());
    const events: any[] = [];
    const seenPageTokens = new Set<string>();

    for (;;) {
      const res = await fetch(
        `${CALENDAR_API}/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      if (!res.ok) throw new Error('GOOGLE_LIST_EVENTS_FAILED');
      const data = (await res.json()) as { items?: any[]; nextPageToken?: string };
      events.push(...(data.items ?? []));

      // A page can be empty even when Google has returned a continuation token.
      const nextPageToken = data.nextPageToken;
      if (!nextPageToken) return events;
      if (seenPageTokens.has(nextPageToken)) {
        throw new Error('GOOGLE_LIST_EVENTS_REPEATED_PAGE_TOKEN');
      }
      seenPageTokens.add(nextPageToken);
      params.set('pageToken', nextPageToken);
    }
  }

  private async stopChannel(conn: any) {
    const token = await this.ensureFreshToken(conn).catch(() => null);
    if (!token) return;
    await fetch(`${CALENDAR_API}/channels/stop`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: conn.channelId, resourceId: conn.resourceId }),
    }).catch(() => undefined);
  }

  private toGoogleEvent(appointment: any) {
    return {
      summary: appointment.title,
      status: appointment.status === 'CANCELLED' ? 'cancelled' : 'confirmed',
      start: { dateTime: appointment.startTime.toISOString() },
      end: { dateTime: appointment.endTime.toISOString() },
    };
  }

  private async defaultType() {
    const type = await this.prisma.appointmentType.findFirst({
      where: { code: 'SHOWROOM_MEETING' },
    });
    if (type) return type;
    return this.prisma.appointmentType.findFirstOrThrow();
  }

  private sign(payload: string): string {
    const key = process.env.APPOINTMENT_TOKEN_KEY || 'kardo-dev-only-token-key';
    return createHmac('sha256', key).update(payload).digest('hex');
  }

  private verifyState(state: string) {
    const idx = state.lastIndexOf('.');
    if (idx < 0) throw new BadRequestException('state نامعتبر است');
    const payload = state.slice(0, idx);
    const sig = state.slice(idx + 1);
    const expected = this.sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new BadRequestException('state نامعتبر است');
    }
  }

  private decodeState(state: string): [string, string] {
    const idx = state.lastIndexOf('.');
    const payload = state.slice(0, idx);
    const parts = payload.split('.');
    return [parts[0] ?? '', parts[1] ?? ''];
  }

  private parseExpiry(value?: string): Date | null {
    if (!value) return null;
    const ms = Number(value);
    return Number.isFinite(ms) ? new Date(ms) : null;
  }
}
