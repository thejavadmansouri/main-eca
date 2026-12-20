import { WorkshopPackingService } from './workshop-packing.service';
import { Module } from '@nestjs/common';
import { SheetReceiptsService } from './sheet-receipts.service';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { LabelsModule } from '../labels/labels.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { SmsModule } from '../sms/sms.module';
import { CustomerClubModule } from '../customer-club/customer-club.module';
import { CrmModule } from '../crm/crm.module';
import { WoodIndustryController } from './wood-industry.controller';
import { WoodIndustryService } from './wood-industry.service';
import { WorkshopSheetDeliveriesService } from './workshop-sheet-deliveries.service';
import { WorkshopTrackingService } from './workshop-tracking.service';
import { WorkshopCollaborationService } from './workshop-collaboration.service';
import { MaintenanceReminderService } from './maintenance-reminder.service';
import { WorkshopPaintService } from './workshop-paint.service';
import { WorkshopVeneerService } from './workshop-veneer.service';
import { DesignPhotoAnalyzerService } from './design-photo-analyzer.service';
import { DefectDossierService } from './defect-dossier.service';
import { StationMemoryService } from './station-memory.service';
import { QualityKpiService } from './quality-kpi.service';

@Module({
  imports: [PrismaModule, InventoryOperationModule, RealtimeModule, SmsModule, LabelsModule, NotificationsModule, CustomerClubModule, CrmModule],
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
    DesignPhotoAnalyzerService,
    SystemLocationsService,
    MaintenanceReminderService,
    DefectDossierService,
    StationMemoryService,
    QualityKpiService,
  ],
  exports: [
    WoodIndustryService,
    WorkshopTrackingService,
    WorkshopCollaborationService,
    WorkshopPaintService,
    WorkshopVeneerService,
    DesignPhotoAnalyzerService,
    MaintenanceReminderService,
    DefectDossierService,
    StationMemoryService,
    QualityKpiService,
  ],
})
export class WoodIndustryModule {}
