import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Param,
  Body,
  Req,
  Query,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { IsArray, IsUUID, ArrayMaxSize } from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { WarehousesService } from './warehouses.service';
import { CreateWarehouseDto } from './dto/create-warehouse.dto';
import { UpdateWarehouseDto } from './dto/update-warehouse.dto';

class SetWarehouseAccessDto {
  @IsArray() @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  warehouseIds: string[];
}

@Controller('warehouses')
export class WarehousesController {
  constructor(private readonly service: WarehousesService) {}

  // خواندن برای همه‌ی کاربران احرازشده مجاز است (کارگر هم انبارها را می‌بیند) —
  // ولی فقط انبارهای مجاز خودش (دسترسی چندانباره؛ ADMIN همه را می‌بیند).
  @Get()
  findAccessible(@Req() req: { user: { userId: string; role: string } }) {
    return this.service.findAccessible(req.user?.userId, req.user?.role);
  }

  /**
   * لیست کاربران با انبارهای متصل‌شان — صفحهٔ مدیریت دسترسی.
   * @all=true همهٔ کاربران حتی غیرفعال‌ها را هم بده.
   */
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('access')
  listAccess(@Query('all') all?: string) {
    return this.service.listAccess(all === 'true');
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Put('access/:userId')
  @UsePipes(new ValidationPipe({ whitelist: true }))
  setAccess(
    @Param('userId') userId: string,
    @Body() dto: SetWarehouseAccessDto,
  ) {
    return this.service.setAccess(userId, dto.warehouseIds ?? []);
  }

  // انبارهای غیرفعال — فقط مدیر، برای بخشِ بازگردانی.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('inactive')
  findInactive() {
    return this.service.findInactive();
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post()
  create(@Body() dto: CreateWarehouseDto) {
    return this.service.create(dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post(':id/reactivate')
  reactivate(@Param('id') id: string) {
    return this.service.reactivate(id);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateWarehouseDto) {
    return this.service.update(id, dto);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.service.remove(id);
  }
}
