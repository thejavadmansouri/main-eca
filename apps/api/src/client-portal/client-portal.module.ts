import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ClientPortalController } from './client-portal.controller';
import { ClientPortalService } from './client-portal.service';
import { PrismaModule } from '../prisma/prisma.module';
import { SmsModule } from '../sms/sms.module';
import { CrmModule } from '../crm/crm.module';
import { jwtSecret } from '../auth/jwt-secret';

@Module({
  imports: [
    PrismaModule,
    SmsModule,
    CrmModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: '30d' },
      }),
    }),
  ],
  controllers: [ClientPortalController],
  providers: [ClientPortalService],
  exports: [ClientPortalService],
})
export class ClientPortalModule {}
