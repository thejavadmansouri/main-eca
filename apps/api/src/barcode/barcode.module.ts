import { Module } from '@nestjs/common';

import { BarcodeService } from './barcode.service';
import { BarcodeController } from './barcode.controller';

import { PrismaModule } from '../prisma/prisma.module';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { WarehousesModule } from '../warehouses/warehouses.module';

@Module({
  imports: [PrismaModule, InventoryOperationModule, WarehousesModule],

  controllers: [BarcodeController],

  providers: [BarcodeService],

  exports: [BarcodeService],
})
export class BarcodeModule {}
