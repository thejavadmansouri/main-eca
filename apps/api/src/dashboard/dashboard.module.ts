import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CompaniesModule } from '../companies/companies.module';
import { WarehousesModule } from '../warehouses/warehouses.module';
import { WoodIndustryModule } from '../wood-industry/wood-industry.module';
import { DashboardService } from './dashboard.service';
import { DashboardController } from './dashboard.controller';
import { ManagerUnifiedService } from './manager-unified.service';

@Module({
  imports: [PrismaModule, CompaniesModule, WarehousesModule, WoodIndustryModule],
  providers: [DashboardService, ManagerUnifiedService],
  controllers: [DashboardController],
  exports: [DashboardService, ManagerUnifiedService],
})
export class DashboardModule {}
