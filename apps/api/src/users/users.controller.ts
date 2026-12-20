import {
  Controller,
  Delete,
  Get,
  Post,
  Body,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  Patch,
  Param,
  Put,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Express } from 'express';
import { UsersService } from './users.service';
import { UploadsService } from '../uploads/uploads.service';
import {
  ChangeOwnPasswordDto,
  ChangePasswordDto,
  ChangeRoleDto,
  ChangeSiteAccessDto,
  CreateUserDto,
  UpdatePermissionsDto,
  ToggleActiveDto,
  UpdateSidebarConfigDto,
} from './dto/user.dto';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles, Role } from '../auth/roles.decorator';

@Controller('users')
export class UsersController {
  constructor(
    private service: UsersService,
    private uploads: UploadsService,
  ) {}

  @UseGuards(JwtAuthGuard)
  @Get('me/profile')
  getMyProfile(@Req() req: any) {
    return this.service.getMyProfile(req.user.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me/capabilities')
  getMyCapabilities(@Req() req: any) {
    return this.service.getMyCapabilities(req.user.userId);
  }

  /** خواندن تنظیمات شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
  @UseGuards(JwtAuthGuard)
  @Get('me/sidebar-config')
  getMySidebarConfig(@Req() req: any) {
    return this.service.getMySidebarConfig(req.user.userId);
  }

  /** ذخیره تنظیمات شخصی‌سازی‌شده منوی سمت راست کاربر جاری */
  @UseGuards(JwtAuthGuard)
  @Put('me/sidebar-config')
  saveMySidebarConfig(
    @Req() req: any,
    @Body() body: UpdateSidebarConfigDto,
  ) {
    return this.service.saveMySidebarConfig(
      req.user.userId,
      body?.config ?? null,
    );
  }

  @UseGuards(JwtAuthGuard)
  @Post('me/avatar')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }),
  )
  uploadMyAvatar(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.uploads.uploadUserAvatar(req.user.userId, file);
  }

  @UseGuards(JwtAuthGuard)
  @Delete('me/avatar')
  deleteMyAvatar(@Req() req: any) {
    return this.uploads.deleteUserAvatar(req.user.userId);
  }

  /**
   * دفترچهٔ سبکِ پرسنل فعال (نام کاربری، نام، نقش) — برای انتخاب مخاطب در پیام‌رسان.
   *
   * برخلاف گذشته فقط مدیر/سرپرست نیست: هر کاربر وارد‌شده باید بتواند همکارانش را
   * در پیام‌رسان ببیند و پیام مستقیم بفرستد. این endpoint هیچ دادهٔ حساسی
   * (تلفن، حقوق، مجوزها) برنمی‌گرداند و فقط پرسنل فعال را می‌دهد.
   */
  @UseGuards(JwtAuthGuard)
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
  changeRole(
    @Param('id') id: string,
    @Body() body: ChangeRoleDto,
    @Req() req: any,
  ) {
    return this.service.changeRole(id, body.role, req.user?.userId);
  }

  @UseGuards(JwtAuthGuard)
  @Patch('me/password')
  changeOwnPassword(@Req() req: any, @Body() body: ChangeOwnPasswordDto) {
    return this.service.changeOwnPassword(
      req.user.userId,
      body.currentPassword,
      body.newPassword,
    );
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
  updatePermissions(
    @Param('id') id: string,
    @Body() body: UpdatePermissionsDto,
    @Req() req: any,
  ) {
    return this.service.updatePermissions(
      id,
      body.permissions,
      req.user?.userId,
    );
  }

  /** فعال/غیرفعال‌سازی وضعیت حساب کاربری — فقط مدیر کل */
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @Patch(':id/active')
  toggleActive(
    @Param('id') id: string,
    @Body() body: ToggleActiveDto,
    @Req() req: any,
  ) {
    return this.service.toggleActive(id, body.isActive, req.user?.userId);
  }
}
