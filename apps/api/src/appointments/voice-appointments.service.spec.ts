import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { VoiceAppointmentsService } from './voice-appointments.service';

describe('VoiceAppointmentsService', () => {
  const settings = {
    id: 's1',
    defaultReminderHoursBefore: 24,
    sameDayOnlyConfirmation: true,
    timezone: 'Asia/Tehran',
    workingHoursStart: '08:00',
    workingHoursEnd: '18:00',
    workingDays: [1, 2, 3, 4, 5, 6],
    holidays: [],
    bookingLeadMinutes: 15,
    voiceAudioStorageEnabled: true,
    voiceAudioRetentionDays: 30,
  };

  function makeHarness(overrides?: {
    settings?: Partial<typeof settings>;
    customers?: any[];
    leads?: any[];
    conflicts?: any[];
  }) {
    const activeSettings = { ...settings, ...overrides?.settings };
    const prisma: any = {
      appointmentType: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'type-meas',
            code: 'MEASUREMENT_VISIT',
            title: 'بازدید اندازه‌گیری',
            durationMinutes: 60,
            isActive: true,
          },
          {
            id: 'type-inst',
            code: 'INSTALLATION',
            title: 'نصب',
            durationMinutes: 180,
            isActive: true,
          },
        ]),
      },
      customer: {
        findMany: jest.fn().mockResolvedValue(
          overrides?.customers ?? [
            {
              id: 'cust-1',
              firstName: 'حسن',
              lastName: 'احمدی',
              address: 'تهران، سعادت‌آباد',
              phones: [{ phone: '09121112233', isPrimary: true }],
            },
          ],
        ),
      },
      crmLead: {
        findMany: jest.fn().mockResolvedValue(
          overrides?.leads ?? [
            {
              id: 'lead-1',
              title: 'کابینت آقای احمدی',
              contactName: 'آقای احمدی',
              contactPhone: '09121112233',
              stage: 'LEAD',
              customerId: 'cust-1',
            },
          ],
        ),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue(
          overrides?.conflicts ?? [
            {
              id: 'appt-existing',
              title: 'جلسه هم‌زمان',
              startTime: new Date('2026-12-22T12:00:00.000Z'),
              endTime: new Date('2026-12-22T13:00:00.000Z'),
              responsibleUserId: 'u1',
              responsibleUser: { fullName: 'فروشنده یک' },
              participants: [],
            },
          ],
        ),
      },
    };

    const appointments: any = {
      getSettings: jest.fn().mockResolvedValue(activeSettings),
      getById: jest.fn(),
    };

    const voiceStorage: any = {
      transcribeAudio: jest.fn(async (_file: any, transcript?: string) => ({
        transcript: transcript || '',
        mode: 'text',
      })),
      saveAudio: jest.fn(async () => ({
        path: '/storage/voice-notes/sample.webm',
        mime: 'audio/webm',
        expiresAt: new Date('2027-01-11T00:00:00.000Z'),
      })),
      resolveAudioFile: jest.fn(async (rel: string) => ({
        absolute: `C:\\warehouse-os\\storage\\voice-notes\\${rel.split('/').pop()}`,
      })),
    };

    const service = new VoiceAppointmentsService(prisma, appointments, voiceStorage);
    return { service, prisma, appointments, voiceStorage };
  }

  it('به‌صورت پیش‌فرض فقط متن را استخراج می‌کند و فایل صوتی را روی سرور ذخیره نمی‌کند', async () => {
    const { service, voiceStorage } = makeHarness();
    const fakeFile = {
      buffer: Buffer.from('audio-bytes'),
      mimetype: 'audio/webm',
      size: 11,
      originalname: 'note.webm',
    } as any;

    const result = await service.processIntake({
      transcript:
        'سه‌شنبه هفته بعد ساعت چهار عصر با آقای احمدی برای اندازه‌گیری کابینت قرار بذار، دو ساعت قبل هم یادآوری کن',
      file: fakeFile,
      saveAudio: false,
      user: { id: 'u1' },
      referenceNow: new Date('2026-12-12T06:30:00.000Z'),
    });

    expect(voiceStorage.saveAudio).not.toHaveBeenCalled();
    expect(result.audio).toBeNull();
    expect(result.extracted).toMatchObject({
      typeId: 'type-meas',
      typeCode: 'MEASUREMENT_VISIT',
      contactName: 'آقای احمدی',
      reminderHoursBefore: 2,
      durationMinutes: 60,
      dateMatched: true,
      timeMatched: true,
    });
    expect(result.matchedCustomers).toHaveLength(1);
    expect(result.matchedLeads).toHaveLength(1);
    expect(result.conflicts).toHaveLength(1);
    expect(result.conflicts[0].isSameUser).toBe(true);
  });

  it('با درخواست صریح saveAudio و فعال‌بودن تنظیم، فایل صوتی را ذخیره و با مدت نگهداری ثبت می‌کند', async () => {
    const { service, voiceStorage } = makeHarness({
      settings: { voiceAudioStorageEnabled: true, voiceAudioRetentionDays: 45 },
    });
    const fakeFile = {
      buffer: Buffer.from('audio-bytes'),
      mimetype: 'audio/webm',
      size: 11,
      originalname: 'note.webm',
    } as any;

    const result = await service.processIntake({
      transcript: 'فردا ساعت ۱۰ صبح بازدید آقای احمدی',
      file: fakeFile,
      saveAudio: true,
      referenceNow: new Date('2026-12-12T06:30:00.000Z'),
    });

    expect(voiceStorage.saveAudio).toHaveBeenCalledWith(fakeFile, 45);
    expect(result.audio).toEqual({
      path: '/storage/voice-notes/sample.webm',
      mime: 'audio/webm',
      expiresAt: '2027-01-11T00:00:00.000Z',
    });
  });

  it('وقتی ذخیرهٔ فایل صوتی در تنظیمات خاموش باشد فایل را نگه نمی‌دارد و STORAGE_DISABLED می‌دهد', async () => {
    const { service, voiceStorage } = makeHarness({
      settings: { voiceAudioStorageEnabled: false, voiceAudioRetentionDays: 30 },
    });
    const fakeFile = {
      buffer: Buffer.from('audio-bytes'),
      mimetype: 'audio/webm',
      size: 11,
    } as any;

    const result = await service.processIntake({
      transcript: 'فردا ساعت ۱۰ صبح بازدید',
      file: fakeFile,
      saveAudio: true,
      referenceNow: new Date('2026-12-12T06:30:00.000Z'),
    });

    expect(voiceStorage.saveAudio).not.toHaveBeenCalled();
    expect(result.audio).toBeNull();
    expect(result.audioSkippedReason).toBe('STORAGE_DISABLED');
  });

  it('پخش فایل صوتی دسترسی‌پذیری قرار را کنترل و فایل منقضی را رد می‌کند', async () => {
    const { service, appointments } = makeHarness();

    appointments.getById.mockRejectedValueOnce(new ForbiddenException('مجاز نیست'));
    await expect(service.getVoiceAudioStream('a1', { id: 'other' })).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    appointments.getById.mockResolvedValueOnce({
      id: 'a1',
      voiceAudioPath: '/storage/voice-notes/x.webm',
      voiceAudioMime: 'audio/webm',
      voiceAudioExpiresAt: new Date('2020-01-01T00:00:00.000Z'),
    });
    await expect(service.getVoiceAudioStream('a1', { id: 'u1' })).rejects.toBeInstanceOf(
      NotFoundException,
    );

    appointments.getById.mockResolvedValueOnce({
      id: 'a1',
      voiceAudioPath: '/storage/voice-notes/x.webm',
      voiceAudioMime: 'audio/webm',
      voiceAudioExpiresAt: new Date('2099-01-01T00:00:00.000Z'),
    });
    await expect(service.getVoiceAudioStream('a1', { id: 'u1' })).resolves.toEqual({
      absolute: 'C:\\warehouse-os\\storage\\voice-notes\\x.webm',
      mimeType: 'audio/webm',
    });
  });
});
