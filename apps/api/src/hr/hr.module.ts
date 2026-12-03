import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { HrController } from './hr.controller';
import { HrService } from './hr.service';
import { HrDocumentsService } from './hr-documents.service';
import { HrPermissionGuard } from './hr-permission.guard';

@Module({
  imports: [PrismaModule],
  controllers: [HrController],
  providers: [HrService, HrDocumentsService, HrPermissionGuard],
  exports: [HrService, HrDocumentsService],
})
export class HrModule {}
