import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsNumber,
  Min,
  IsUUID,
  IsDateString,
} from 'class-validator';
import { Roles } from '../auth/roles.decorator';
import { LotsService } from './lots.service';

export class CreateLotDto {
  @IsUUID()
  productId: string;

  @IsString() @IsNotEmpty() @MaxLength(120)
  lotNumber: string;

  /** ISO-8601 — تاریخ انقضا */
  @IsOptional()
  @IsDateString()
  expiryDate?: string;

  @IsOptional()
  @IsNumber() @Min(0)
  quantity?: number;

  @IsOptional()
  @IsNumber() @Min(0)
  unitPrice?: number;

  @IsOptional()
  @IsUUID()
  locationId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsString() @MaxLength(1000)
  note?: string;
}

@Controller('inventory-lots')
export class LotsController {
  constructor(private readonly service: LotsService) {}

  /** ثبت بچ جدید — هنگام ورود کالای بچ‌دار/تاریخ‌دار */
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post()
  create(@Body() dto: CreateLotDto, @Req() req: any) {
    return this.service.create(dto);
  }

  /** بچ‌های نزدیک انقضا — برای هشدار داشبورد و مدیریت بچ‌ها */
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get('expiring')
  expiring(
    @Query('days') days?: string,
    @Query('includeNoExpiry') includeNoExpiry?: string,
  ) {
    const parsedDays = days ? Number(days) : 30;
    const includeAll = includeNoExpiry === 'true' || includeNoExpiry === '1';
    return this.service.expiring(parsedDays, includeAll);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get()
  byProduct(@Query('productId') productId?: string) {
    return this.service.byProduct(productId);
  }
}
