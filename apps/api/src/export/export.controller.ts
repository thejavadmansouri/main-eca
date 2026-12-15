import {
  Controller,
  Get,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { ExportService } from './export.service';

@Controller('export')
export class ExportController {
  constructor(private readonly service: ExportService) {}

  private send(res: Response, buffer: Buffer, filename: string): StreamableFile {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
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
  ): Promise<StreamableFile> {
    const buffer = await this.service.inventoryXlsx(warehouseId);
    return this.send(res!, buffer, 'موجودی-انبار.xlsx');
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('kardex.xlsx')
  async kardex(
    @Query('productId', new ParseUUIDPipe()) productId: string,
    @Res({ passthrough: true }) res?: Response,
  ): Promise<StreamableFile> {
    const { buffer, truncated, limit } =
      await this.service.kardexXlsxWithMeta(productId);
    if (truncated && res) {
      res.setHeader('X-Export-Truncated', 'true');
      res.setHeader('X-Export-Limit', String(limit));
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Export-Truncated, X-Export-Limit',
      );
    }
    return this.send(res!, buffer, 'کاردکس.xlsx');
  }
}
