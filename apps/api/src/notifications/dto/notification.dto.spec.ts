import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  BulkDeleteNotificationsDto,
  BulkUpdateNotificationsReadDto,
  ClearNotificationsQueryDto,
  CreateBulletinCommentDto,
  CreateBulletinDto,
  CreateNotificationDto,
  GlobalAlertHideDto,
  MessageQueryDto,
  NotificationQueryDto,
  PinnedMessagesQueryDto,
  SearchMessagesQueryDto,
  SendMessageDto,
  ToggleMessageReactionDto,
  UpdateBulletinAudienceDto,
  UpdateConversationMuteDto,
} from './notification.dto';

const check = async (cls: any, payload: any) => {
  const dto = plainToInstance(cls, payload);
  return validate(dto, { whitelist: true, forbidNonWhitelisted: true });
};

describe('notification DTO validation', () => {
  it('نوع اعلان ناشناخته رد می‌شود', async () => {
    const errors = await check(CreateNotificationDto, {
      recipientId: 'u1',
      title: 'عنوان',
      message: 'متن',
      type: 'HACK',
    });
    expect(errors.some((e) => e.property === 'type')).toBe(true);
  });

  it('نوع اعلان معتبر پذیرفته می‌شود', async () => {
    const errors = await check(CreateNotificationDto, {
      recipientId: 'ALL',
      title: 'عنوان',
      message: 'متن',
      type: 'URGENT',
    });
    expect(errors).toHaveLength(0);
  });

  it('پیوست با کلید ناشناخته رد می‌شود', async () => {
    const errors = await check(SendMessageDto, {
      channelId: 'general',
      content: 'سلام',
      attachments: [{ type: 'image', url: 'data:x', evil: 'x' }],
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('نوع پیوست ناشناخته رد می‌شود', async () => {
    const errors = await check(SendMessageDto, {
      channelId: 'general',
      content: 'سلام',
      attachments: [{ type: 'exe', url: 'data:x' }],
    });
    expect(errors.length).toBeGreaterThan(0);
  });

  it('پیام و پیوست معتبر پذیرفته می‌شود', async () => {
    const errors = await check(SendMessageDto, {
      channelId: 'workshop',
      content: 'سلام',
      attachments: [{ type: 'audio', url: 'data:audio/ogg;base64,xx', duration: '0:03' }],
    });
    expect(errors).toHaveLength(0);
  });

  it('پیوست ارجاع سفارش/پرونده معتبر پذیرفته و نوع نامعتبر رد می‌شود', async () => {
    const validErrors = await check(SendMessageDto, {
      channelId: 'sales',
      content: 'پیگیری سفارش',
      attachments: [
        {
          type: 'reference',
          entityType: 'production_order',
          entityId: 'po-1',
          code: 'WO-101',
          name: 'کابینت نیاوران',
        },
      ],
    });
    expect(validErrors).toHaveLength(0);

    const invalidEntityErrors = await check(SendMessageDto, {
      channelId: 'sales',
      content: 'پیگیری',
      attachments: [
        {
          type: 'reference',
          entityType: 'unknown_entity',
          entityId: 'po-1',
        },
      ],
    });
    expect(invalidEntityErrors.length).toBeGreaterThan(0);

    const missingUrlImageErrors = await check(SendMessageDto, {
      channelId: 'sales',
      content: 'عکس',
      attachments: [{ type: 'image' }],
    });
    expect(missingUrlImageErrors.length).toBeGreaterThan(0);
  });

  it('صفحه‌بندی پیام: limit رشته‌ای تبدیل و پذیرفته می‌شود', async () => {
    const errors = await check(MessageQueryDto, { limit: '50' });
    expect(errors).toHaveLength(0);
  });

  it('صفحه‌بندی پیام: limit صفر یا بیش از ۱۰۰ رد می‌شود', async () => {
    expect((await check(MessageQueryDto, { limit: 0 })).length).toBeGreaterThan(0);
    expect((await check(MessageQueryDto, { limit: 101 })).length).toBeGreaterThan(0);
  });

  it('صفحه‌بندی پیام: before نامعتبر رد و تاریخ ISO پذیرفته می‌شود', async () => {
    expect((await check(MessageQueryDto, { before: 'دیروز' })).length).toBeGreaterThan(0);
    expect(
      (await check(MessageQueryDto, { before: '2026-12-08T10:00:00.000Z' })).length,
    ).toBe(0);
  });

  it('فیلدهای فاز ۲ پیام‌رسان (clientMessageId، replyToId، واکنش، جستجو، بی‌صدا) اعتبارسنجی می‌شوند', async () => {
    expect(
      (
        await check(SendMessageDto, {
          channelId: 'workshop',
          content: 'پاسخ ساختاری',
          clientMessageId: 'msg_12345',
          replyToId: '11111111-1111-4111-8111-111111111111',
        })
      ).length,
    ).toBe(0);

    expect(
      (
        await check(SendMessageDto, {
          channelId: 'workshop',
          content: 'پاسخ نامعتبر',
          replyToId: 'not-a-uuid',
        })
      ).length,
    ).toBeGreaterThan(0);

    expect((await check(ToggleMessageReactionDto, { emoji: '👍' })).length).toBe(0);
    expect((await check(ToggleMessageReactionDto, { emoji: '' })).length).toBeGreaterThan(0);

    expect((await check(SearchMessagesQueryDto, { q: 'برش', limit: '20' })).length).toBe(0);
    expect((await check(SearchMessagesQueryDto, { q: 'برش', limit: 200 })).length).toBeGreaterThan(0);

    expect((await check(PinnedMessagesQueryDto, { conversationKey: 'workshop' })).length).toBe(0);
    expect(
      (
        await check(UpdateConversationMuteDto, {
          conversationKey: 'workshop',
          muted: true,
        })
      ).length,
    ).toBe(0);
    expect(
      (
        await check(UpdateConversationMuteDto, {
          conversationKey: 'workshop',
          mutedUntil: 'invalid-date',
        })
      ).length,
    ).toBeGreaterThan(0);
  });

  it('حذف و ویرایش دسته‌جمعی اعلان: آرایه خالی رد و آرایه معتبر پذیرفته می‌شود', async () => {
    expect((await check(BulkDeleteNotificationsDto, { ids: [] })).length).toBeGreaterThan(0);
    expect((await check(BulkDeleteNotificationsDto, { ids: ['n1', 'n2'] })).length).toBe(0);
    expect(
      (await check(BulkUpdateNotificationsReadDto, { ids: ['n1'], isRead: false })).length,
    ).toBe(0);
  });

  it('فیلترهای مرکز اعلان و پاک‌سازی: مقادیر معتبر پذیرفته و نامعتبر رد می‌شوند', async () => {
    expect(
      (await check(NotificationQueryDto, { status: 'read', type: 'WARNING', search: 'چک' })).length,
    ).toBe(0);
    expect((await check(NotificationQueryDto, { status: 'invalid' })).length).toBeGreaterThan(0);
    expect(
      (await check(ClearNotificationsQueryDto, { readOnly: 'true', type: 'INFO' })).length,
    ).toBe(0);
  });

  it('DTOهای فاز ۴ ابلاغ مرکزی، تغییر مخاطبان، نظر و پنهان‌سازی سراسری هشدار اعتبارسنجی می‌شوند', async () => {
    expect(
      (
        await check(CreateBulletinDto, {
          title: 'ابلاغ جدید',
          message: 'متن ابلاغ',
          audienceScope: 'TARGETED',
          targetDepartmentIds: ['dept-1', 'dept-2'],
          targetRoles: ['STAFF'],
          requiresAck: true,
        })
      ).length,
    ).toBe(0);

    expect(
      (
        await check(UpdateBulletinAudienceDto, {
          audienceScope: 'TARGETED',
          targetRoles: ['INVALID_ROLE'],
        })
      ).length,
    ).toBeGreaterThan(0);

    expect((await check(CreateBulletinCommentDto, { content: '' })).length).toBeGreaterThan(0);
    expect((await check(CreateBulletinCommentDto, { content: 'تأیید شد' })).length).toBe(0);

    expect((await check(GlobalAlertHideDto, { alertKey: '' })).length).toBeGreaterThan(0);
    expect(
      (
        await check(GlobalAlertHideDto, {
          alertKey: 'shortage:s-1',
          route: '/admin/inventory',
          reason: 'سفارش جایگزین ثبت شد',
        })
      ).length,
    ).toBe(0);
  });
});
