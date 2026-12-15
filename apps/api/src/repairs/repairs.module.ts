import { Module } from '@nestjs/common';
import { InventoryOperationModule } from '../inventory-operation/inventory-operation.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RepairsController } from './repairs.controller';
import { RepairsService } from './repairs.service';

@Module({
  imports: [PrismaModule, InventoryOperationModule],
  controllers: [RepairsController],
  providers: [RepairsService],
  exports: [RepairsService],
})
export class RepairsModule {}
