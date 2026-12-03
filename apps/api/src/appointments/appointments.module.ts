import { Module, OnModuleInit } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../sms/sms.module';
import { AppointmentsController } from './appointments.controller';
import { AppointmentsPublicController } from './appointments-public.controller';
import { AppointmentsService } from './appointments.service';
import { AppointmentsRemindersService } from './appointments-reminders.service';
import { AppointmentsEmailService } from './appointments-email.service';
import { AppointmentsGoogleService } from './appointments-google.service';
import { AppointmentsTokenCipher } from './appointments-token-cipher';
import { AppointmentsPermissionGuard } from './appointments-permission.guard';

@Module({
  imports: [PrismaModule, SmsModule],
  controllers: [AppointmentsController, AppointmentsPublicController],
  providers: [
    AppointmentsService,
    AppointmentsRemindersService,
    AppointmentsEmailService,
    AppointmentsGoogleService,
    AppointmentsTokenCipher,
    AppointmentsPermissionGuard,
  ],
  exports: [AppointmentsService, AppointmentsGoogleService],
})
export class AppointmentsModule implements OnModuleInit {
  constructor(private readonly service: AppointmentsService) {}

  /** کاشت انواعِ پیش‌فرض و تنظیمات — یک بار در بالا آمدن. */
  async onModuleInit() {
    await this.service.ensureDefaults().catch(() => {
      // دیتابیس هنوز مهاجرت نشده — بالا آمدن سرور نباید به این بند باشد.
    });
  }
}
