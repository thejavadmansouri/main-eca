import { Controller, Get, Optional, Query, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Roles } from '../auth/roles.decorator';
import { DashboardService } from './dashboard.service';
import { ManagerUnifiedService } from './manager-unified.service';

@Controller('dashboard')
export class DashboardController {
  constructor(
    private readonly service: DashboardService,
    @Optional() private readonly managerUnified?: ManagerUnifiedService,
  ) {}

  @Roles(Role.ADMIN, Role.MANAGER)
  @Get('admin')
  admin(@Req() req: any) {
    return this.service.adminDashboard(req?.user);
  }

  /** فاز ۹: نمای یکپارچهٔ مدیر با تفکیک مجوزهای هر حوزه */
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @Get('manager-overview')
  managerOverview(
    @Req() req: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.managerUnified!.getManagerOverview(req.user, { from, to });
  }

  /** فاز ۹: فید تقویم یکپارچه (مرخصی تأییدشده، شیفت، نصب) بدون افشای داده‌های محرمانه */
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @Get('unified-calendar')
  unifiedCalendar(
    @Req() req: any,
    @Query('from') from: string,
    @Query('to') to: string,
    @Query('includeLeaves') includeLeaves?: string,
    @Query('includeShifts') includeShifts?: string,
    @Query('includeInstallations') includeInstallations?: string,
    @Query('includeAppointments') includeAppointments?: string,
  ) {
    return this.managerUnified!.getUnifiedCalendarFeed(req.user, {
      from,
      to,
      includeLeaves: includeLeaves !== 'false' && includeLeaves !== '0',
      includeShifts: includeShifts !== 'false' && includeShifts !== '0',
      includeInstallations: includeInstallations !== 'false' && includeInstallations !== '0',
      includeAppointments: includeAppointments !== 'false' && includeAppointments !== '0',
    });
  }

  /** فاز ۹: گزارش عملیاتی یکپارچه (کیفیت، SLA کارتابل، ابلاغ‌ها و در دسترس بودن پرسنل) */
  @Roles(Role.ADMIN, Role.MANAGER, Role.STAFF, Role.SALES)
  @Get('unified-operational-report')
  unifiedOperationalReport(
    @Req() req: any,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.managerUnified!.getUnifiedOperationalReport(req.user, { from, to });
  }
}
