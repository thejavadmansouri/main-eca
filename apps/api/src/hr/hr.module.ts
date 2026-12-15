import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { UploadsModule } from '../uploads/uploads.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { OfficeAutomationModule } from '../office-automation/office-automation.module';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';
import { HrDocumentsService } from './hr-documents.service';
import { HrPermissionGuard } from './hr-permission.guard';
import { HrSummaryService } from './hr-summary.service';

@Module({
  imports: [PrismaModule, UploadsModule, RealtimeModule, OfficeAutomationModule],
  controllers: [HrController],
  providers: [HrService, HrDocumentsService, HrPermissionGuard, HrSummaryService],
  exports: [HrService, HrDocumentsService, HrSummaryService],
})
export class HrModule {}
