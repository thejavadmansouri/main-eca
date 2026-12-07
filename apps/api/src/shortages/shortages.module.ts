import { Module } from '@nestjs/common';

import { ShortagesController } from './shortages.controller';
import { ShortagesService } from './shortages.service';
import { ReorderService } from './reorder.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeModule } from '../realtime/realtime.module';
import { SmsModule } from '../sms/sms.module';

@Module({
  imports: [RealtimeModule, SmsModule],
  controllers: [ShortagesController],
  providers: [PrismaService, ShortagesService, ReorderService],
  exports: [ReorderService],
})
export class ShortagesModule {}
