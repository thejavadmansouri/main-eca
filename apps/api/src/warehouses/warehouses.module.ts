import { Module } from '@nestjs/common';
import { WarehousesController } from './warehouses.controller';
import { WarehousesService } from './warehouses.service';
import { WarehouseAccessService } from './warehouse-access.service';

@Module({
  controllers: [WarehousesController],
  providers: [WarehousesService, WarehouseAccessService],
  exports: [WarehousesService, WarehouseAccessService],
})
export class WarehousesModule {}
