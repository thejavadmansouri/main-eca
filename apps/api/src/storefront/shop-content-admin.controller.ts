import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ShopContentKind, ShopContentStatus } from '@prisma/client';
import type { Express } from 'express';

import { SiteAccessGuard } from '../auth/site-access.guard';
import { ShopContentAdminService } from './shop-content-admin.service';
import {
  CreateShopContentDto,
  UpdateShopContentDto,
} from './dto/shop-content-admin.dto';

const IMAGE_LIMITS = { limits: { fileSize: 5 * 1024 * 1024 } };

/**
 * مدیریت مقالات مجله و صفحات محتوایی ثابت در پنل مدیریت سایت.
 * پشت `JwtAuthGuard` سراسری + `SiteAccessGuard` (`canManageSite`).
 */
@UseGuards(SiteAccessGuard)
@Controller('shop-content')
export class ShopContentAdminController {
  constructor(private readonly content: ShopContentAdminService) {}

  @Get()
  list(
    @Query('kind') kind?: ShopContentKind,
    @Query('status') status?: ShopContentStatus,
    @Query('q') q?: string,
  ) {
    return this.content.list({ kind, status, q });
  }

  @Get(':id')
  getOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.content.getById(id);
  }

  @Post()
  @UseInterceptors(FileInterceptor('image', IMAGE_LIMITS))
  create(
    @Body() dto: CreateShopContentDto,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.content.create(dto, file);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateShopContentDto,
  ) {
    return this.content.update(id, dto);
  }

  @Post(':id/cover')
  @UseInterceptors(FileInterceptor('image', IMAGE_LIMITS))
  replaceCover(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.content.replaceCover(id, file);
  }

  @Delete(':id/cover')
  removeCover(@Param('id', ParseUUIDPipe) id: string) {
    return this.content.removeCover(id);
  }

  @Delete(':id')
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.content.remove(id);
  }
}
