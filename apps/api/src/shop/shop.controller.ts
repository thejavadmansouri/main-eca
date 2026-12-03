import { Body, Controller, Get, Put } from '@nestjs/common';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { ShopService } from './shop.service';
import { ShopSettingsDto } from './dto/shop-settings.dto';

@Controller('shop-settings')
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  // خواندن برای همه‌ی نقش‌ها و پرتال: صفحه‌ی چاپ فاکتور یا پرتال مشتریان واحد پول را می‌خواند.
  @Public()
  @Get()
  get() {
    return this.shop.get();
  }

  // نوشتن فقط مدیر — شماره کارت روی هر فاکتوری چاپ می‌شود.
  @Roles(Role.ADMIN, Role.MANAGER)
  @Put()
  update(@Body() dto: ShopSettingsDto) {
    return this.shop.update(dto);
  }
}
