import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { OfficeAutomationController } from './office-automation.controller';
import { OfficeAutomationService } from './office-automation.service';

@Module({
  imports: [PrismaModule, RealtimeModule],
  controllers: [OfficeAutomationController],
  providers: [OfficeAutomationService],
  exports: [OfficeAutomationService],
})
export class OfficeAutomationModule {}
