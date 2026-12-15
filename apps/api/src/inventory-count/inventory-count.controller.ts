import { Controller, Post, Get, Body, Param, Patch, Req } from '@nestjs/common';
import { Role } from '@prisma/client';

import { Roles } from '../auth/roles.decorator';

import { InventoryCountService } from './inventory-count.service';
import { CreateInventoryCountDto } from './dto/create-inventory-count.dto';
import { AddItemDto } from './dto/add-item.dto';
import { StartCycleDto } from './dto/start-cycle.dto';

@Controller('inventory-count')
export class InventoryCountController {
  constructor(private readonly service: InventoryCountService) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post('cycle')
  startCycle(@Body() dto: StartCycleDto, @Req() req: any) {
    return this.service.startCycle(dto ?? {}, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post()
  create(@Body() dto: CreateInventoryCountDto, @Req() req: any) {
    return this.service.create(dto, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Post(':id/items')
  addItem(@Param('id') id: string, @Body() dto: AddItemDto, @Req() req: any) {
    return this.service.addItem(id, dto, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get()
  findAll(@Req() req: any) {
    return this.service.findAll(req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Get(':id')
  findOne(@Param('id') id: string, @Req() req: any) {
    return this.service.findOne(id, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF)
  @Patch(':id/finish')
  finish(@Param('id') id: string, @Req() req: any) {
    return this.service.finish(id, req.user);
  }

  @Roles(Role.ADMIN, Role.MANAGER)
  @Post(':id/apply')
  apply(@Param('id') id: string, @Req() req: any) {
    return this.service.apply(id, req.user);
  }
}
