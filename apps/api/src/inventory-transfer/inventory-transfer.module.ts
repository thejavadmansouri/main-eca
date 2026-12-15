import { Module } from '@nestjs/common';
import { InventoryTransferController } from './inventory-transfer.controller';
import { InventoryTransferService } from './inventory-transfer.service';
import { PrismaModule } from '../prisma/prisma.module';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { WarehousesModule } from '../warehouses/warehouses.module';

@Module({
  imports: [PrismaModule, InventoryOperationModule, WarehousesModule],
  controllers: [InventoryTransferController],
  providers: [InventoryTransferService],
  exports: [InventoryTransferService],
})
export class InventoryTransferModule {}
