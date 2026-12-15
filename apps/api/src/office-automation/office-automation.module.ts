import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { OfficeAutomationController } from './office-automation.controller';
import { OfficeAutomationService } from './office-automation.service';

@Module({
  imports: [PrismaModule, RealtimeModule, NotificationsModule],
  controllers: [OfficeAutomationController],
  providers: [OfficeAutomationService],
  exports: [OfficeAutomationService],
})
export class OfficeAutomationModule {}
