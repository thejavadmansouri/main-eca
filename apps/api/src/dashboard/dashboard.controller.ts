import { Controller, Get } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly service: DashboardService) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('admin')
  admin() {
    return this.service.adminDashboard();
  }
}
