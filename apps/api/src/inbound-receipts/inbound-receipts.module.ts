import { Module } from '@nestjs/common';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { SystemLocationsService } from '../inventory/system-locations.service';
import { PrismaModule } from '../prisma/prisma.module';
import { InboundReceiptsController } from './inbound-receipts.controller';
import { InboundReceiptsService } from './inbound-receipts.service';

@Module({
  imports: [PrismaModule, InventoryOperationModule],
  controllers: [InboundReceiptsController],
  providers: [InboundReceiptsService, SystemLocationsService],
  exports: [InboundReceiptsService],
})
export class InboundReceiptsModule {}
