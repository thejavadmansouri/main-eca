import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  Query,
  Body,
  Req,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { LocationsService, RemoveLocationOptions } from './locations.service';
import { CreateLocationDto } from './dto/create-location.dto';

@Controller('locations')
export class LocationsController {
  constructor(private readonly service: LocationsService) {}

  // ---- خواندن: برای همه‌ی کاربران احرازشده (کارگر هم موقعیت‌ها را می‌بیند) ----

  @Get()
  findAll(@Req() req: any) {
    return this.service.findAll(req.user);
  }

  @Get('children')
  findChildren(
    @Req() req: any,
    @Query('parentId') parentId?: string,
    @Query('warehouseId') warehouseId?: string,
  ) {
    return this.service.findChildren(parentId ?? null, warehouseId, req.user);
  }

  @Get('resolve/:barcode')
  resolveByBarcode(@Param('barcode') barcode: string, @Req() req: any) {
    return this.service.resolveByBarcode(barcode, req.user);
  }

  @Get(':id/path')
  getPath(@Param('id') id: string, @Req() req: any) {
    return this.service.getPath(id, req.user);
  }

  @Get(':id/subtree-stats')
  subtreeStats(@Param('id') id: string, @Req() req: any) {
    return this.service.getSubtreeStats(id, req.user);
  }

  // ---- تغییر ساختار: فقط مدیر/ادمین ----

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post()
  create(@Body() dto: CreateLocationDto, @Req() req: any) {
    return this.service.create(dto, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('bulk-delete')
  bulkDelete(
    @Body() dto: { ids: string[] } & RemoveLocationOptions,
    @Req() req: any,
  ) {
    const { ids, ...stockOpts } = dto ?? { ids: [] };
    return this.service.bulkRemove(ids ?? [], stockOpts, req.user?.userId, req.user);
  }

  // بدنه اختیاری است: حذفِ خالی همان DELETE سابق را می‌خواهد؛ حذفِ قفسه‌ی
  // دارای موجودی باید stockAction (transfer/writeoff) بفرستد.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete(':id')
  remove(
    @Param('id') id: string,
    @Body() body: RemoveLocationOptions | undefined,
    @Req() req: any,
  ) {
    return this.service.remove(id, body, req.user?.userId, req.user);
  }
}
