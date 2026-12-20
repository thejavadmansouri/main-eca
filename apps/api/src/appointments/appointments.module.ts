import { Module, OnModuleInit } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../sms/sms.module';
import { VoiceModule } from '../voice/voice.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsPublicController } from './appointments-public.controller';
import { AppointmentsService } from './appointments.service';
import { AppointmentsRemindersService } from './appointments-reminders.service';
import { AppointmentsEmailService } from './appointments-email.service';
import { AppointmentsGoogleService } from './appointments-google.service';
import { AppointmentsTokenCipher } from './appointments-token-cipher';
import { AppointmentsPermissionGuard } from './appointments-permission.guard';
import { VoiceAppointmentsService } from './voice-appointments.service';
import { isPreviewReadOnly } from '../common/preview-read-only';

@Module({
  imports: [PrismaModule, SmsModule, VoiceModule],
  controllers: [AppointmentsController, AppointmentsPublicController],
  providers: [
    AppointmentsService,
    AppointmentsRemindersService,
    AppointmentsEmailService,
    AppointmentsGoogleService,
    AppointmentsTokenCipher,
    AppointmentsPermissionGuard,
    VoiceAppointmentsService,
  ],
  exports: [AppointmentsService, AppointmentsGoogleService],
})
export class AppointmentsModule implements OnModuleInit {
  constructor(
    private readonly service: AppointmentsService,
    private readonly reminders: AppointmentsRemindersService,
  ) {}

  /** کاشت انواعِ پیش‌فرض و تنظیمات + پاکسازی یادآوری‌های معوق قدیمی — یک بار در بالا آمدن. */
  async onModuleInit() {
    if (isPreviewReadOnly()) return;
    await this.service.ensureDefaults().catch(() => {
      // دیتابیس هنوز مهاجرت نشده — بالا آمدن سرور نباید به این بند باشد.
    });
    await this.reminders.settleStaleQueuedReminders().catch(() => {
      // دیتابیس هنوز آماده نیست یا مهاجرت نشده.
    });
  }
}
