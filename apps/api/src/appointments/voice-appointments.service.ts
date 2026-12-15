import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppointmentsService } from './appointments.service';
import { SavedVoiceAudio, VoiceStorageService } from '../voice/voice-storage.service';
import {
  extractAddress,
  extractAppointmentTypeCode,
  extractContactName,
  extractDurationMinutes,
  extractPhone,
  extractReminderHoursBefore,
  extractTopic,
  parsePersianDateTime,
  stripContactHonorifics,
} from '../voice/persian-voice.util';

export interface VoiceMatchedCustomer {
  id: string;
  fullName: string;
  phone: string | null;
  address: string | null;
}

export interface VoiceMatchedLead {
  id: string;
  title: string;
  contactName: string;
  contactPhone: string;
  stage: string;
  customerId: string | null;
}

export interface VoiceAppointmentConflict {
  id: string;
  title: string;
  startTime: string;
  endTime: string;
  responsibleUserName: string | null;
  isSameUser: boolean;
}

export interface VoiceAppointmentIntakeResult {
  transcript: string;
  transcriptionMode: 'text' | 'whisper' | 'fallback';
  extracted: {
    title: string;
    typeId: string | null;
    typeCode: string | null;
    startTime: string | null;
    endTime: string | null;
    durationMinutes: number;
    dateMatched: boolean;
    timeMatched: boolean;
    contactName: string | null;
    contactPhone: string;
    address: string | null;
    reminderHoursBefore: number | null;
    notes: string | null;
  };
  matchedCustomers: VoiceMatchedCustomer[];
  matchedLeads: VoiceMatchedLead[];
  conflicts: VoiceAppointmentConflict[];
  audio: {
    path: string;
    mime: string;
    expiresAt: string;
  } | null;
  audioSkippedReason?: 'STORAGE_DISABLED' | 'NO_FILE' | 'NOT_REQUESTED';
  voiceAudioStorageEnabled: boolean;
  voiceAudioRetentionDays: number;
}

@Injectable()
export class VoiceAppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointments: AppointmentsService,
    private readonly voiceStorage: VoiceStorageService,
  ) {}

  async processIntake(input: {
    transcript?: string;
    file?: Express.Multer.File;
    saveAudio?: boolean;
    user?: any;
    referenceNow?: Date;
  }): Promise<VoiceAppointmentIntakeResult> {
    const settings = await this.appointments.getSettings();
    const { transcript, mode } = await this.voiceStorage.transcribeAudio(
      input.file,
      input.transcript,
    );

    if (!transcript && !input.file) {
      throw new BadRequestException('لطفاً متن یا فایل صوتی قرار را ارسال کنید.');
    }

    const storageEnabled = settings.voiceAudioStorageEnabled !== false;
    const retentionDays = settings.voiceAudioRetentionDays ?? 30;
    const saveRequested = input.saveAudio === true;

    let savedAudio: SavedVoiceAudio | null = null;
    let audioSkippedReason: VoiceAppointmentIntakeResult['audioSkippedReason'];
    if (saveRequested) {
      if (!input.file) {
        audioSkippedReason = 'NO_FILE';
      } else if (!storageEnabled || retentionDays <= 0) {
        audioSkippedReason = 'STORAGE_DISABLED';
      } else {
        savedAudio = await this.voiceStorage.saveAudio(input.file, retentionDays);
      }
    }

    const types = await this.prisma.appointmentType.findMany({
      where: { isActive: true },
      orderBy: { title: 'asc' },
    });

    if (!transcript && mode === 'fallback') {
      const defaultType = types[0] ?? null;
      return {
        transcript: '',
        transcriptionMode: 'fallback',
        extracted: {
          title: 'قرار جدید',
          typeId: defaultType?.id ?? null,
          typeCode: defaultType?.code ?? null,
          startTime: null,
          endTime: null,
          durationMinutes: defaultType?.durationMinutes ?? 60,
          dateMatched: false,
          timeMatched: false,
          contactName: null,
          contactPhone: '',
          address: null,
          reminderHoursBefore: settings.defaultReminderHoursBefore ?? 24,
          notes:
            'فایل صوتی دریافت شد اما سرویس تبدیل خودکار گفتار (OPENAI_API_KEY) فعال نیست؛ لطفاً متن قرار را بنویسید یا ویرایش کنید.',
        },
        matchedCustomers: [],
        matchedLeads: [],
        conflicts: [],
        audio: savedAudio
          ? {
              path: savedAudio.path,
              mime: savedAudio.mime,
              expiresAt: savedAudio.expiresAt.toISOString(),
            }
          : null,
        ...(audioSkippedReason ? { audioSkippedReason } : {}),
        voiceAudioStorageEnabled: storageEnabled,
        voiceAudioRetentionDays: retentionDays,
      };
    }

    const tz = settings.timezone || 'Asia/Tehran';
    const dt = parsePersianDateTime(transcript, input.referenceNow ?? new Date(), tz);
    const contactName = extractContactName(transcript);
    const contactPhone = extractPhone(transcript);
    const address = extractAddress(transcript);
    const reminderHoursBefore = extractReminderHoursBefore(transcript);
    const extractedTypeCode = extractAppointmentTypeCode(transcript);
    const topic = extractTopic(transcript);

    const matchedType =
      (extractedTypeCode ? types.find((t) => t.code === extractedTypeCode) : undefined) ??
      types[0] ??
      null;

    const durationMinutes =
      extractDurationMinutes(transcript) ?? matchedType?.durationMinutes ?? 60;

    let startTime: string | null = null;
    let endTime: string | null = null;
    if (dt.startIso) {
      const s = new Date(dt.startIso);
      const e = new Date(s.getTime() + durationMinutes * 60_000);
      startTime = s.toISOString();
      endTime = e.toISOString();
    }

    const baseTypeLabel = matchedType?.title ?? 'قرار';
    const titleParts = [
      topic ? `${baseTypeLabel} ${topic}` : baseTypeLabel,
      contactName ? contactName : null,
    ].filter(Boolean);
    const title = titleParts.join(' — ') || 'قرار جدید';

    const matchedCustomers = await this.findMatchingCustomers(contactName, contactPhone);
    const matchedLeads = await this.findMatchingLeads(
      contactName,
      contactPhone,
      matchedCustomers.map((c) => c.id),
    );
    const conflicts =
      startTime && endTime
        ? await this.findTimeConflicts(
            new Date(startTime),
            new Date(endTime),
            input.user?.userId ?? input.user?.id ?? null,
          )
        : [];

    return {
      transcript,
      transcriptionMode: mode,
      extracted: {
        title,
        typeId: matchedType?.id ?? null,
        typeCode: matchedType?.code ?? extractedTypeCode,
        startTime,
        endTime,
        durationMinutes,
        dateMatched: dt.dateMatched,
        timeMatched: dt.timeMatched,
        contactName,
        contactPhone,
        address,
        reminderHoursBefore,
        notes: transcript || null,
      },
      matchedCustomers,
      matchedLeads,
      conflicts,
      audio: savedAudio
        ? {
            path: savedAudio.path,
            mime: savedAudio.mime,
            expiresAt: savedAudio.expiresAt.toISOString(),
          }
        : null,
      ...(audioSkippedReason ? { audioSkippedReason } : {}),
      voiceAudioStorageEnabled: storageEnabled,
      voiceAudioRetentionDays: retentionDays,
    };
  }

  async getVoiceAudioStream(
    appointmentId: string,
    user?: any,
  ): Promise<{ absolute: string; mimeType: string }> {
    const appt = await this.appointments.getById(appointmentId, user);
    const canViewPrivate =
      typeof this.appointments.canViewPrivateAppointmentFields === 'function'
        ? this.appointments.canViewPrivateAppointmentFields(appt, user)
        : !user ||
          !appt.responsibleUserId ||
          user.role === 'ADMIN' ||
          user.role === 'MANAGER' ||
          (Array.isArray(user.permissions) &&
            (user.permissions.includes('*') ||
              user.permissions.includes('appointments:manage'))) ||
          appt.responsibleUserId === (user.userId ?? user.id);
    if (!canViewPrivate) {
      throw new ForbiddenException('دسترسی به فایل صوتی این قرار مجاز نیست.');
    }
    if (!appt.voiceAudioPath) {
      throw new NotFoundException('فایل صوتی برای این قرار ذخیره نشده است.');
    }
    if (appt.voiceAudioExpiresAt && appt.voiceAudioExpiresAt.getTime() < Date.now()) {
      throw new NotFoundException('مدت نگهداری فایل صوتی به پایان رسیده است.');
    }
    const resolved = await this.voiceStorage.resolveAudioFile(appt.voiceAudioPath);
    if (!resolved) {
      throw new NotFoundException('فایل صوتی یافت نشد یا حذف شده است.');
    }
    return {
      absolute: resolved.absolute,
      mimeType: appt.voiceAudioMime || 'audio/webm',
    };
  }

  private async findMatchingCustomers(
    contactName: string | null,
    contactPhone: string,
  ): Promise<VoiceMatchedCustomer[]> {
    const cleanName = contactName ? stripContactHonorifics(contactName) : '';
    const orFilters: any[] = [];
    if (contactPhone) {
      orFilters.push({ phones: { some: { phone: { contains: contactPhone.slice(-9) } } } });
    }
    if (cleanName.length >= 2) {
      orFilters.push({ searchName: { contains: cleanName, mode: 'insensitive' } });
      orFilters.push({ lastName: { contains: cleanName, mode: 'insensitive' } });
      orFilters.push({ firstName: { contains: cleanName, mode: 'insensitive' } });
    }
    if (!orFilters.length) return [];

    const rows = await this.prisma.customer.findMany({
      where: { isActive: true, OR: orFilters },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        address: true,
        phones: { select: { phone: true, isPrimary: true }, take: 3 },
      },
      take: 5,
    });

    return rows.map((c) => ({
      id: c.id,
      fullName: [c.firstName, c.lastName].filter(Boolean).join(' ').trim(),
      phone: c.phones.find((p) => p.isPrimary)?.phone ?? c.phones[0]?.phone ?? null,
      address: c.address ?? null,
    }));
  }

  private async findMatchingLeads(
    contactName: string | null,
    contactPhone: string,
    customerIds: string[],
  ): Promise<VoiceMatchedLead[]> {
    const cleanName = contactName ? stripContactHonorifics(contactName) : '';
    const orFilters: any[] = [];
    if (contactPhone) {
      orFilters.push({ contactPhone: { contains: contactPhone.slice(-9) } });
    }
    if (cleanName.length >= 2) {
      orFilters.push({ contactName: { contains: cleanName, mode: 'insensitive' } });
      orFilters.push({ title: { contains: cleanName, mode: 'insensitive' } });
    }
    if (customerIds.length) {
      orFilters.push({ customerId: { in: customerIds } });
    }
    if (!orFilters.length) return [];

    return this.prisma.crmLead.findMany({
      where: {
        archivedAt: null,
        stage: { notIn: ['WON', 'LOST'] },
        OR: orFilters,
      },
      select: {
        id: true,
        title: true,
        contactName: true,
        contactPhone: true,
        stage: true,
        customerId: true,
      },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    });
  }

  private async findTimeConflicts(
    start: Date,
    end: Date,
    viewerUserId: string | null,
  ): Promise<VoiceAppointmentConflict[]> {
    const rows = await this.prisma.appointment.findMany({
      where: {
        status: { not: 'CANCELLED' },
        startTime: { lt: end },
        endTime: { gt: start },
      },
      select: {
        id: true,
        title: true,
        startTime: true,
        endTime: true,
        responsibleUserId: true,
        responsibleUser: { select: { fullName: true } },
        participants: { select: { userId: true } },
      },
      orderBy: { startTime: 'asc' },
      take: 10,
    });

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      startTime: row.startTime.toISOString(),
      endTime: row.endTime.toISOString(),
      responsibleUserName: row.responsibleUser?.fullName ?? null,
      isSameUser: Boolean(
        viewerUserId &&
          (row.responsibleUserId === viewerUserId ||
            row.participants.some((p) => p.userId === viewerUserId)),
      ),
    }));
  }
}
