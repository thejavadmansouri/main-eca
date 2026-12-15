import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import { PurchasesService } from './purchases.service';
import {
  CancelPurchaseDto,
  CreatePurchaseDto,
  DispatchPutawayDto,
  QueryPurchasesDto,
} from './dto/create-purchase.dto';

/**
 * فاکتور خرید — همه‌ی روت‌ها فقط مدیر.
 *
 * این اندپوینت هم موجودی را زیاد می‌کند و هم قیمتِ خریدِ کالا را تعیین می‌کند
 * (که مستقیم روی گزارش سود می‌نشیند). هیچ‌کدام کارِ انباردار یا فروشنده نیست.
 */
@Controller('purchases')
export class PurchasesController {
  constructor(private readonly purchases: PurchasesService) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post()
  create(@Body() dto: CreatePurchaseDto, @Req() req: any) {
    return this.purchases.create(dto, req.user?.userId, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('import/preview')
  @UseInterceptors(FileInterceptor('file'))
  previewImport(@UploadedFile() file: Express.Multer.File) {
    return this.purchases.previewImport(file);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('import/confirm')
  confirmImport(@Body() dto: CreatePurchaseDto, @Req() req: any) {
    return this.purchases.create(dto, req.user?.userId, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get()
  findAll(@Query() q: QueryPurchasesDto, @Req() req: any) {
    return this.purchases.findAll(q, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('import-template')
  downloadImportTemplate(@Res() res: Response) {
    const workbook = this.purchases.buildImportTemplate();
    res
      .set({
        'Content-Type':
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition':
          'attachment; filename="kardo-purchase-template.xlsx"',
      })
      .send(workbook);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.purchases.findOne(id, req.user);
  }

  /**
   * ارسال کارِ چیدن بعد از ثبت — فاکتور زده شده، بار بعداً رسیده.
   * اقلامِ هنوز در انبار موقت را به گوشی کارگر(ها) می‌فرستد.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Post(':id/putaway')
  dispatchPutaway(
    @Param('id') id: string,
    @Body() dto: DispatchPutawayDto,
    @Req() req: any,
  ) {
    return this.purchases.dispatchPutaway(id, dto, req.user?.userId, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post(':id/cancel')
  cancel(
    @Param('id') id: string,
    @Body() dto: CancelPurchaseDto,
    @Req() req: any,
  ) {
    return this.purchases.cancel(id, dto.reason, req.user?.userId, req.user);
  }
}
