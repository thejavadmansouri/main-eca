import { Body, Controller, Get, Put } from '@nestjs/common';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { ShopService } from './shop.service';
import { ShopSettingsDto } from './dto/shop-settings.dto';

@Controller('shop-settings')
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  // خواندن تنظیمات عمومی برای سایت و صفحات چاپ (بدون افشای شناسه داخلی کارکنان یا نرخ‌های داخلی چک).
  @Public()
  @Get()
  get() {
    return this.shop.getPublic();
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @Get('admin')
  getAdmin() {
    return this.shop.get();
  }

  // نوشتن فقط مدیر — شماره کارت روی هر فاکتوری چاپ می‌شود.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Put()
  update(@Body() dto: ShopSettingsDto) {
    return this.shop.update(dto);
  }
}
