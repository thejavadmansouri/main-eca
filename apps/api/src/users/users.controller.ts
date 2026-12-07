import {
  Controller,
  Get,
  Post,
  Body,
  UseGuards,
  Patch,
  Param,
  Req,
} from '@nestjs/common';
import { UsersService } from './users.service';
import {
  ChangePasswordDto,
  ChangeRoleDto,
  ChangeSiteAccessDto,
  CreateUserDto,
  UpdatePermissionsDto,
  ToggleActiveDto,
} from './dto/user.dto';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles, Role } from '../auth/roles.decorator';

@Controller('users')
export class UsersController {
  constructor(private service: UsersService) {}

  @UseGuards(JwtAuthGuard)
  @Get('me/profile')
  getMyProfile(@Req() req: any) {
    return this.service.getMyProfile(req.user.userId);
  }

  /** گزینه‌های سبکِ گیرنده (پرسنل فعال) — مدیر و سرپرست، بدون داده‌های حساس. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('options')
  findOptions() {
    return this.service.findActiveOptions();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Get()
  findAll() {
    return this.service.findAll();
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() body: CreateUserDto) {
    return this.service.create({
      username: body.username,
      password: body.password,
      fullName: body.fullName,
      role: body.role,
      canManageSite: body.canManageSite,
      permissions: body.permissions,
      isActive: body.isActive,
      employeeId: body.employeeId,
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/role')
  changeRole(@Param('id') id: string, @Body() body: ChangeRoleDto) {
    return this.service.changeRole(id, body.role);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/password')
  changePassword(@Param('id') id: string, @Body() body: ChangePasswordDto) {
    return this.service.changePassword(id, body.password);
  }

  /** روشن/خاموش کردن دسترسی به فروشگاه اینترنتی — فقط مدیر. */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/site-access')
  setSiteAccess(@Param('id') id: string, @Body() body: ChangeSiteAccessDto) {
    return this.service.setSiteAccess(id, body.canManageSite);
  }

  /** به‌روزرسانی سطح دسترسی‌ها و اختیارات جزئی کاربر — فقط مدیر کل */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/permissions')
  updatePermissions(@Param('id') id: string, @Body() body: UpdatePermissionsDto) {
    return this.service.updatePermissions(id, body.permissions);
  }

  /** فعال/غیرفعال‌سازی وضعیت حساب کاربری — فقط مدیر کل */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/active')
  toggleActive(@Param('id') id: string, @Body() body: ToggleActiveDto) {
    return this.service.toggleActive(id, body.isActive);
  }
}
