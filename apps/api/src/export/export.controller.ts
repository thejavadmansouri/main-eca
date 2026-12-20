import {
  Controller,
  Get,
  ParseUUIDPipe,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { applyXlsxResponseHeaders } from '../inventory/kardex-excel.helper';
import { ExportService } from './export.service';

@Controller('export')
export class ExportController {
  constructor(private readonly service: ExportService) {}

  private send(
    res: Response,
    buffer: Buffer,
    filename: string,
    truncated = false,
    limit?: number,
  ): StreamableFile {
    applyXlsxResponseHeaders(res, filename, truncated, limit);
    return new StreamableFile(buffer);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('maintenance.xlsx')
  async maintenance(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const buffer = await this.service.maintenanceXlsx(from, to);
    return this.send(res!, buffer, 'گزارش-نگهداری.xlsx');
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('inventory.xlsx')
  async inventory(
    @Query('warehouseId') warehouseId?: string,
    @Res({ passthrough: true }) res?: Response,
    @Req() req?: any,
  ): Promise<StreamableFile> {
    const buffer = await this.service.inventoryXlsx(warehouseId, req?.user);
    return this.send(res!, buffer, 'موجودی-انبار.xlsx');
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('kardex.xlsx')
  async kardex(
    @Query('productId', new ParseUUIDPipe()) productId: string,
    @Query('startDate') startDate?: string,
    @Query('endDate') endDate?: string,
    @Query('action') action?: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('locationId') locationId?: string,
    @Res({ passthrough: true }) res?: Response,
    @Req() req?: any,
  ): Promise<StreamableFile> {
    const { buffer, truncated, limit, sku } =
      await this.service.kardexXlsxWithMeta(productId, req?.user, {
        startDate,
        endDate,
        action,
        warehouseId,
        locationId,
      });
    return this.send(res!, buffer, `kardex-${sku}.xlsx`, truncated, limit);
  }
}
