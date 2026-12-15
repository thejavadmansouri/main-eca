import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { VoiceStorageService } from './voice-storage.service';

/**
 * ماژول زیرساخت صوتی مشترک کاردو (قرارها، CRM، سفارش‌ها و وظایف).
 * سرویس ذخیره‌سازی امن، تبدیل متن و زمان‌بندی پاکسازی دوره‌ای را صادر می‌کند.
 */
@Module({
  imports: [PrismaModule],
  providers: [VoiceStorageService],
  exports: [VoiceStorageService],
})
export class VoiceModule {}
