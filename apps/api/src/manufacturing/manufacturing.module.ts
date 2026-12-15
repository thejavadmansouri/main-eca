import { WoodIndustryModule } from '../wood-industry/wood-industry.module';
import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ManufacturingController } from './manufacturing.controller';
import { ManufacturingService } from './manufacturing.service';

@Module({
  imports: [WoodIndustryModule, PrismaModule, InventoryOperationModule, NotificationsModule],
  controllers: [ManufacturingController],
  providers: [ManufacturingService],
  exports: [ManufacturingService],
})
export class ManufacturingModule {}
