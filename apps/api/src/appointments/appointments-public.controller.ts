import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { AppointmentsService } from './appointments.service';
import { AppointmentsGoogleService } from './appointments-google.service';
import { Public } from '../auth/decorators/public.decorator';
import {
  PublicBookDto,
  PublicGuestResponseDto,
  PublicRescheduleDto,
} from './dto/appointments.dto';

/**
 * مسیرهای عمومی رزرو مشتری — بدون احراز هویت، فقط از طریق توکنِ یکتای لینک.
 *
 * قراردادِ مسیر با UI (apps/web/src/lib/appointments.ts) هماهنگ است:
 *   GET  /appointments/public/:token
 *   GET  /appointments/public/:token/availability?date=
 *   POST /appointments/public/:token/book
 *   POST /appointments/public/:token/confirm
 *   POST /appointments/public/:token/cancel
 *   POST /appointments/public/:token/reschedule
 *
 * `GET` هیچ وضعیتی را تغییر نمی‌دهد (بازشدن در پیش‌نمایش پیام‌رسان بی‌اثر است).
 */
@Controller('appointments/public')
export class AppointmentsPublicController {
  constructor(
    private readonly service: AppointmentsService,
    private readonly google: AppointmentsGoogleService,
  ) {}

  @Public()
  @Get(':token')
  resolve(@Param('token') token: string) {
    return this.service.resolveBookingLink(token);
  }

  @Public()
  @Get(':token/availability')
  availability(
    @Param('token') token: string,
    @Query('date') date?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const range =
      from && to
        ? { from, to }
        : this.dayRange(date ?? new Date().toISOString().slice(0, 10));
    return this.service
      .publicAvailability(token, range.from, range.to)
      .then((r) => ({
        date: date ?? null,
        timezone: 'Asia/Tehran',
        slots: r.free.map((f) => ({
          startTime: f.startTime,
          endTime: f.endTime,
          available: true,
        })),
      }));
  }

  @Public()
  @Post(':token/book')
  book(@Param('token') token: string, @Body() dto: PublicBookDto) {
    return this.service.publicBook(token, {
      startTime: dto.startTime,
      endTime: dto.endTime,
      name: dto.name,
      phone: dto.phone,
      email: dto.email,
      note: dto.note,
    });
  }

  @Public()
  @Post(':token/confirm')
  confirm(@Param('token') token: string) {
    return this.service.publicRespond(token, 'ACCEPTED');
  }

  @Public()
  @Post(':token/respond')
  respond(@Param('token') token: string, @Body() dto: PublicGuestResponseDto) {
    return this.service.publicRespond(token, dto.response);
  }

  @Public()
  @Post(':token/cancel')
  cancel(@Param('token') token: string, @Body() body: { reason?: string }) {
    return this.service.publicCancel(token);
  }

  @Public()
  @Post(':token/reschedule')
  reschedule(@Param('token') token: string, @Body() dto: PublicRescheduleDto) {
    return this.service.publicReschedule(token, {
      startTime: dto.startTime,
      endTime: dto.endTime,
    });
  }

  /** ورودِ webhook گوگل — عمومی است (گوگل بدون توکنِ ما صدا می‌زند). */
  @Public()
  @Post('google/webhook')
  googleWebhook(@Body() body: any, @Headers() headers: Record<string, string>) {
    return this.google.handleWebhook(headers ?? {}, body);
  }

  /** بازهٔ یک روزِ شمسی در منطقهٔ زمانی کارگاه. */
  private dayRange(dateKey: string): { from: string; to: string } {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
    if (!match) {
      throw new BadRequestException('فرمت تاریخ نامعتبر است (YYYY-MM-DD)');
    }
    const y = Number(match[1]);
    const m = Number(match[2]);
    const d = Number(match[3]);
    const probe = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
    const offset = this.tzOffsetMs('Asia/Tehran', probe);
    const from = new Date(Date.UTC(y, m - 1, d) - offset);
    if (!Number.isFinite(from.getTime())) {
      throw new BadRequestException('تاریخ نامعتبر است');
    }
    const to = new Date(from.getTime() + 86_400_000);
    return { from: from.toISOString(), to: to.toISOString() };
  }

  private tzOffsetMs(tz: string, date: Date): number {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts: Record<string, string> = {};
    for (const p of fmt.formatToParts(date)) parts[p.type] = p.value;
    const asUtc = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    return asUtc - date.getTime();
  }
}
