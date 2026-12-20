import { Module } from '@nestjs/common';
import { CustomerClubController } from './customer-club.controller';
import { CustomerClubService } from './customer-club.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../sms/sms.module';

@Module({
  imports: [PrismaModule, SmsModule],
  controllers: [CustomerClubController],
  providers: [CustomerClubService],
  exports: [CustomerClubService],
})
export class CustomerClubModule {}
