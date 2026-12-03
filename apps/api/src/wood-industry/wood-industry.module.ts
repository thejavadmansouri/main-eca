import { WorkshopPackingService } from './workshop-packing.service';
import { Module } from '@nestjs/common';
import { SheetReceiptsService } from './sheet-receipts.service';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { PrismaModule } from '../prisma/prisma.module';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopTrackingService } from './workshop-tracking.service';

@Module({
  imports: [PrismaModule, InventoryOperationModule],
  controllers: [WoodIndustryController],
  providers: [
    WoodIndustryService,
    SheetReceiptsService,
    WorkshopPackingService,
    WorkshopTrackingService,
  ],
  exports: [WoodIndustryService, WorkshopTrackingService],
})
export class WoodIndustryModule {}
