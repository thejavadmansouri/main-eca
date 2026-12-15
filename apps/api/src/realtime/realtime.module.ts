import { Global, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EventsGateway } from './events.gateway';
import { SessionRevocationRegistry } from './session-revocation.service';

/**
 * سراسری است تا هر سرویسی (فروش، انبار، رسید، مرجوعی و …) بتواند بدون importِ
 * جداگانه، EventsGateway و SessionRevocationRegistry را inject کند.
 */
@Global()
@Module({
  imports: [PrismaModule],
  providers: [SessionRevocationRegistry, EventsGateway],
  exports: [SessionRevocationRegistry, EventsGateway],
})
export class RealtimeModule {}
