import { Module } from '@nestjs/common';

import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { ReservationService } from './reservation.service';
import { VoiceInventoryService } from './voice-inventory.service';
import { ProductMatcherService } from './product-matcher.service';
import { SystemLocationsService } from './system-locations.service';

import { PrismaService } from '../prisma/prisma.service';
import { InventoryOperationService } from '../inventory-operation/inventory-operation.service';

import { ParsingEngineModule } from '../engine/parsing-engine.module';
import { WarehousesModule } from '../warehouses/warehouses.module';

@Module({
  imports: [ParsingEngineModule, WarehousesModule],

  controllers: [InventoryController],

  providers: [
    PrismaService,

    InventoryService,
    ReservationService,

    InventoryOperationService,

    VoiceInventoryService,

    ProductMatcherService,

    SystemLocationsService,
  ],

  exports: [
    InventoryService,
    ReservationService,

    VoiceInventoryService,

    ProductMatcherService,

    SystemLocationsService,
  ],
})
export class InventoryModule {}
