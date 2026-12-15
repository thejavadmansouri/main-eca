import { Module } from '@nestjs/common';
import { CrmController } from './crm.controller';
import { CrmService } from './crm.service';
import { VoiceCrmService } from './voice-crm.service';
import { CrmPermissionGuard } from './crm-permission.guard';
import { PrismaModule } from '../prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CrmController],
  providers: [CrmService, VoiceCrmService, CrmPermissionGuard],
  exports: [CrmService, VoiceCrmService],
})
export class CrmModule {}
