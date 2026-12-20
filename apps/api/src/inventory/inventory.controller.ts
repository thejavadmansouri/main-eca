import {
  Controller,
  Get,
  Headers,
  Post,
  Body,
  Param,
  Req,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';

import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';

import { ScanBarcodeDto } from './dto/scan-barcode.dto';
import { ScanOutDto } from './dto/scan-out.dto';
import { VoiceInventoryDto } from './dto/voice-inventory.dto';
import { VoiceConfirmDto } from './dto/voice-confirm.dto';
import { QueryInventoryLogsDto } from './dto/query-inventory-logs.dto';
import { AdjustInventoryDto } from './dto/adjust-inventory.dto';
import { CreateInventoryLogDto } from './dto/create-inventory-log.dto';
import { OutInventoryDto } from './dto/out-inventory.dto';

import { InventoryService } from './inventory.service';
import { VoiceInventoryService } from './voice-inventory.service';
import { ReservationService } from './reservation.service';
import { applyXlsxResponseHeaders } from './kardex-excel.helper';

@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly service: InventoryService,
    private readonly voiceService: VoiceInventoryService,
    private readonly reservations: ReservationService,
  ) {}

  // اسکن بارکد کالا
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('scan')
  scan(@Body() dto: ScanBarcodeDto, @Req() req: any) {
    return this.service.scan(dto.barcode, req.user);
  }

  // موجودی کل
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get('current-stock')
  getCurrentStock(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('search') search?: string,
    @Query('stockFilter') stockFilter?: string,
  ) {
    const p = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const l = Math.min(200, Math.max(1, parseInt(limit ?? '50', 10) || 50));
    return this.service.getStock(p, l, warehouseId, search, req.user, stockFilter);
  }

  // خلاصه ارزش و تجمیع انبار
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get('valuation-summary')
  getValuationSummary(
    @Req() req: any,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.service.getValuationSummary(req.user, warehouseId);
  }

  // لیست موجودی
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get('stock')
  stock(
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('search') search?: string,
    @Query('stockFilter') stockFilter?: string,
  ) {
    const p = Math.max(1, parseInt(page ?? '1', 10) || 1);
    const l = Math.min(200, Math.max(1, parseInt(limit ?? '50', 10) || 50));
    return this.service.getStock(p, l, warehouseId, search, req.user, stockFilter);
  }

  // لاگ‌های یک موقعیت (مطابق قرارداد api.ts آرایه خام InventoryLogRow[] برمی‌گرداند)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get('location/:locationId')
  findByLocation(
    @Param('locationId') locationId: string,
    @Req() req: any,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.findByLocation(locationId, req.user, { page, limit });
  }

  // لاگ‌ها
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('logs')
  logs(@Query() query: QueryInventoryLogsDto, @Req() req: any) {
    return this.service.getLogs(query, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('logs/:id')
  log(@Param('id') id: string, @Req() req: any) {
    return this.service.getLog(id, req.user);
  }

  // کاردکس کالا — گردش ورود/خروج با مانده‌ی متحرک.
  // مسیرِ literal-first است تا با catch-allِ `:productId/:locationId` تداخل نکند،
  // پس باید پیش از آن اعلام شود.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('kardex/:productId')
  async kardex(
    @Param('productId') productId: string,
    @Query()
    q: {
      startDate?: string;
      endDate?: string;
      page?: number;
      limit?: number;
      action?: string;
      warehouseId?: string;
      locationId?: string;
      format?: string;
    },
    @Res({ passthrough: true }) res: Response,
    @Req() req: any,
  ) {
    if (q.format === 'excel') {
      const { buffer, truncated, limit, sku } =
        await this.service.kardexExcelWithMeta(productId, q, req.user);
      applyXlsxResponseHeaders(res, `kardex-${sku}.xlsx`, truncated, limit);
      return new StreamableFile(buffer);
    }
    return this.service.kardex(productId, q, req.user);
  }

  // موجودی یک کالا در یک مکان
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get(':productId/:locationId')
  findOne(
    @Param('productId') productId: string,
    @Param('locationId') locationId: string,
    @Req() req: any,
  ) {
    return this.service.findOne(productId, locationId, req.user);
  }

  // ورود کالا
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post()
  create(
    @Body() dto: CreateInventoryLogDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    return this.service.create(
      {
        ...dto,
        userId: req.user.userId,
        idempotencyKeyHeader,
      },
      req.user,
    );
  }

  // ثبت صوتی
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('voice')
  voice(
    @Body() dto: VoiceInventoryDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    const userId = req.user?.userId;
    return this.voiceService.process(
      dto.locationBarcode,
      dto.text,
      dto.sessionId,
      userId,
      req.user,
      {
        idempotencyKey: dto.idempotencyKey,
        idempotencyKeyHeader,
      },
    );
  }

  // پیش‌نمایش صوتی: parse + match بدون ثبت (propose، نه auto-commit)
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('voice/preview')
  voicePreview(@Body() dto: VoiceInventoryDto, @Req() req: any) {
    return this.voiceService.preview(
      dto.locationBarcode,
      dto.text,
      dto.sessionId,
      req.user,
    );
  }

  // تعدیل دستی موجودی (ADJUST)
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('adjust')
  adjust(
    @Body() dto: AdjustInventoryDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    return this.service.adjust(
      {
        ...dto,
        userId: req.user.userId,
        idempotencyKeyHeader,
      },
      req.user,
    );
  }

  // تایید انتخاب دستی محصول بعد از needSelection
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('voice/confirm')
  voiceConfirm(
    @Body() dto: VoiceConfirmDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    return this.voiceService.confirm(
      {
        ...dto,
        userId: req.user.userId,
        idempotencyKeyHeader,
      },
      req.user,
    );
  }

  // اسکن بارکد برای فروش: کالا + موجودی در یک درخواست
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('sale/resolve/:barcode')
  resolveForSale(@Param('barcode') barcode: string, @Req() req: any) {
    return this.service.resolveForSale(barcode, req.user);
  }

  /**
   * «چرا این تعداد رزرو شده» — تفکیک به کار برداشت، پیش‌فاکتور و سفارش سایت.
   *
   * بدون این، عددِ رزرو یک دیوارِ بی‌توضیح است و فروشنده یا بی‌خیال می‌شود یا
   * زنگ می‌زند به مدیر.
   */
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('product/:productId/reserved')
  reservedBreakdown(@Param('productId') productId: string) {
    return this.reservations.explain(productId);
  }

  // موجودیِ یک کالا به تفکیک مکان (برای صفحه‌ی فروش)
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Get('product/:productId/stock')
  productStock(@Param('productId') productId: string, @Req() req: any) {
    return this.service.stockByProduct(productId, req.user);
  }

  // خروج/فروش کالا — مدیر/ادمین/فروشنده (کاهش موجودی = حرکت پولی)
  @Roles(Role.ADMIN, Role.MANAGER, Role.SALES)
  @Post('out')
  out(
    @Body() dto: OutInventoryDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    return this.service.out(
      {
        ...dto,
        userId: req.user.userId,
        idempotencyKeyHeader,
      },
      req.user,
    );
  }

  // خروج با اسکن
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post('scan-out')
  scanOut(
    @Body() dto: ScanOutDto,
    @Req() req: any,
    @Headers('idempotency-key') idempotencyKeyHeader?: string,
  ) {
    return this.service.scanOut(
      {
        ...dto,
        userId: req.user.userId,
        idempotencyKeyHeader,
      },
      req.user,
    );
  }
}
