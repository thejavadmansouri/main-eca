import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SalesModule } from '../sales/sales.module';
import { TreasuryController } from './treasury.controller';
import { TreasuryPermissionGuard } from './treasury-permission.guard';
import { TreasuryService } from './treasury.service';

@Module({
  imports: [PrismaModule, SalesModule],
  controllers: [TreasuryController],
  providers: [TreasuryService, TreasuryPermissionGuard],
  exports: [TreasuryService],
})
export class TreasuryModule {}
