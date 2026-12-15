import { BadRequestException, ConflictException, ValidationPipe } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppointmentsService } from './appointments.service';
import {
  CreateAppointmentTypeDto,
  UpdateAppointmentTypeDto,
} from './dto/appointments.dto';

describe('CreateAppointmentTypeDto, UpdateAppointmentTypeDto & AppointmentsService types', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  it('accepts UI create payload including isActive and Persian title up to 120 chars', async () => {
    const longTitle =
      'جلسه هماهنگی طراحی، بررسی نقشه سه‌بعدی و انتخاب متریال کابینت آشپزخانه';
    const payload = {
      code: longTitle.toUpperCase().replace(/\s+/g, '_'),
      title: longTitle,
      durationMinutes: 60,
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      color: '#0ea5e9',
      isActive: true,
    };

    const validated = await pipe.transform(payload, {
      type: 'body',
      metatype: CreateAppointmentTypeDto,
    });

    expect(validated).toMatchObject({
      title: longTitle,
      durationMinutes: 60,
      color: '#0ea5e9',
      isActive: true,
    });
  });

  it('accepts UI update payload even when code is included and rejects unknown fields', async () => {
    const validated = await pipe.transform(
      {
        code: 'MEASUREMENT_VISIT',
        title: 'بازدید اندازه‌گیری',
        durationMinutes: 75,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        color: '#2563eb',
        isActive: true,
      },
      { type: 'body', metatype: UpdateAppointmentTypeDto },
    );

    expect(validated).toMatchObject({
      title: 'بازدید اندازه‌گیری',
      durationMinutes: 75,
      isActive: true,
    });

    await expect(
      pipe.transform(
        { title: 'تست', unknownField: true },
        { type: 'body', metatype: UpdateAppointmentTypeDto },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates appointment type with trimmed title/code and isActive flag, and maps duplicate code P2002 to ConflictException', async () => {
    const createMock = jest
      .fn()
      .mockResolvedValueOnce({
        id: 'type-new',
        code: 'بازدید_فنی',
        title: 'بازدید فنی',
        durationMinutes: 45,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        color: '#0ea5e9',
        isActive: true,
      })
      .mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.19.3',
          meta: { target: ['code'] },
        }),
      );

    const prisma: any = {
      appointmentType: {
        create: createMock,
      },
    };

    const service = new AppointmentsService(prisma, {} as any);

    const created = await service.createType({
      code: '  بازدید_فنی  ',
      title: '  بازدید فنی  ',
      durationMinutes: 45,
      color: '#0ea5e9',
      isActive: true,
    });

    expect(created.id).toBe('type-new');
    expect(createMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        code: 'بازدید_فنی',
        title: 'بازدید فنی',
        durationMinutes: 45,
        color: '#0ea5e9',
        isActive: true,
      }),
    });

    await expect(
      service.createType({
        code: 'بازدید_فنی',
        title: 'بازدید فنی',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
