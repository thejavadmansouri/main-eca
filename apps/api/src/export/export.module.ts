import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ExportService } from './export.service';
import { ExportController } from './export.controller';

@Module({
  imports: [PrismaModule],
  providers: [ExportService],
  controllers: [ExportController],
})
export class ExportModule {}
