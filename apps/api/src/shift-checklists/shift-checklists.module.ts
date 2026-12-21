import { Module } from '@nestjs/common';
import { ShiftChecklistsController } from './shift-checklists.controller';
import { ShiftChecklistsService } from './shift-checklists.service';

@Module({
  controllers: [ShiftChecklistsController],
  providers: [ShiftChecklistsService],
  exports: [ShiftChecklistsService],
})
export class ShiftChecklistsModule {}
