import { WorkshopPackingService } from './workshop-packing.service';
import { Module } from '@nestjs/common';
import { SheetReceiptsService } from './sheet-receipts.service';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SmsModule } from '../sms/sms.module';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopVeneerService } from './workshop-veneer.service';

@Module({
  imports: [PrismaModule, InventoryOperationModule, RealtimeModule, SmsModule],
  controllers: [WoodIndustryController],
  providers: [
    WoodIndustryService,
    SheetReceiptsService,
    WorkshopPackingService,
    WorkshopSheetDeliveriesService,
    WorkshopTrackingService,
    WorkshopCollaborationService,
    WorkshopPaintService,
    WorkshopVeneerService,
    SystemLocationsService,
    MaintenanceReminderService,
  ],
  exports: [
    WoodIndustryService,
    WorkshopTrackingService,
    WorkshopCollaborationService,
    WorkshopPaintService,
    WorkshopVeneerService,
    MaintenanceReminderService,
  ],
})
export class WoodIndustryModule {}
