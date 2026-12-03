import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { DesignLibraryController } from './design-library.controller';
import { DesignLibraryService } from './design-library.service';

@Module({
  imports: [PrismaModule],
  controllers: [DesignLibraryController],
  providers: [DesignLibraryService],
  exports: [DesignLibraryService],
})
export class DesignLibraryModule {}
