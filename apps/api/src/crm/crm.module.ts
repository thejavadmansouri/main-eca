import { Module } from '@nestjs/common';
import { SalesController, CampaignController } from './sales.controller';
import { SalesAutomation } from './sales-automation';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { VoiceCrmService } from './voice-crm.service';
import { CrmPermissionGuard } from './crm-permission.guard';
import { AfterSalesService } from './after-sales.service';
import { AfterSalesSchedulerService } from './after-sales-scheduler.service';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerClubModule } from '../customer-club/customer-club.module';
import { SmsModule } from '../sms/sms.module';

@Module({
  imports: [PrismaModule, CustomerClubModule, SmsModule],
  controllers: [CrmController, SalesController, CampaignController],
  providers: [
    SalesAutomation,
    CrmService,
    VoiceCrmService,
    CrmPermissionGuard,
    AfterSalesService,
    AfterSalesSchedulerService,
  ],
  exports: [CrmService, VoiceCrmService, AfterSalesService],
})
export class CrmModule {}
