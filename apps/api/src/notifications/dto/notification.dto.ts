import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

/** انواع مجاز اعلان — کلاینت نباید رشتهٔ دلخواه بفرستد. */
export const NOTIFICATION_TYPES = ['INFO', 'TASK', 'WARNING', 'URGENT', 'ANNOUNCEMENT'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** انواع مجاز پیوست پیام‌رسان. */
export const MESSAGE_ATTACHMENT_TYPES = ['image', 'file', 'audio', 'reference'] as const;

export const CHAT_REFERENCE_ENTITY_TYPES = [
  'production_order',
  'online_order',
  'crm_lead',
  'customer',
  'sale_invoice',
  'product',
  'machine',
  'leave_request',
] as const;
export type ChatReferenceEntityType = (typeof CHAT_REFERENCE_ENTITY_TYPES)[number];

export const CHAT_REFERENCE_SCOPES = [
  'all',
  'orders',
  'cases',
  'inventory',
  'workshop',
  'hr',
] as const;
export type ChatReferenceScope = (typeof CHAT_REFERENCE_SCOPES)[number];

export class CreateNotificationDto {
  @IsString()
  @IsNotEmpty()
  recipientId: string; // شناسه کاربر یا 'ALL' برای اعلان عمومی به تمامی پرسنل

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  message: string;

  @IsOptional()
  @IsIn(NOTIFICATION_TYPES, { message: 'نوع اعلان معتبر نیست.' })
  type?: NotificationType;

  @IsOptional()
  @IsString()
  linkUrl?: string;
}

/**
 * ساختار پیوست پیام‌رسان (عکس/فایل/ویس).
 * فیلدهای ناشناخته با `forbidNonWhitelisted` رد می‌شوند تا JSON دلخواه در
 * ستون پیام‌ها ذخیره نشود.
 */
export class MessageAttachmentDto {
  @IsIn(MESSAGE_ATTACHMENT_TYPES, { message: 'نوع پیوست معتبر نیست.' })
  type: 'image' | 'file' | 'audio' | 'reference';

  @ValidateIf((o) => o.type !== 'reference')
  @IsNotEmpty({ message: 'آدرس پیوست لازم است.' })
  @ValidateIf((o) => o.type !== 'reference' || o.url !== undefined)
  @IsString()
  @MaxLength(2048, { message: 'آدرس پیوست بیش از حد طولانی است؛ فایل را آپلود کنید.' })
  url?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  size?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  duration?: string;

  @IsOptional()
  @IsIn(CHAT_REFERENCE_ENTITY_TYPES, { message: 'نوع ارجاع معتبر نیست.' })
  entityType?: ChatReferenceEntityType;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  entityId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  status?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  meta?: string;
}

export class ChatReferencesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'عبارت جستجو بیش از حد طولانی است.' })
  q?: string;

  @IsOptional()
  @IsIn(CHAT_REFERENCE_SCOPES, { message: 'فیلتر ارجاعات معتبر نیست.' })
  scope?: ChatReferenceScope;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'تعداد نتایج باید عدد صحیح باشد.' })
  @Min(1)
  @Max(30)
  limit?: number;
}

export class EditMessageDto {
  @IsString()
  content: string;
}

export class SendMessageDto {
  @IsOptional()
  @IsString()
  recipientId?: string; // شناسه کاربر گیرنده در پیام خصوصی

  @IsOptional()
  @IsString()
  channelId?: string; // general, sales, workshop, warehouse, logistics یا group:<id>

  @IsOptional()
  @IsString()
  content?: string;

  /** کلید idempotency سمت کلاینت برای جلوگیری از ثبت تکراری هنگام قطع و وصل شبکه */
  @IsOptional()
  @IsString()
  @MaxLength(80, { message: 'شناسهٔ یکتای پیام بیش از حد طولانی است.' })
  clientMessageId?: string;

  /** شناسهٔ پیام مرجع برای پاسخ ساختاری در همان گفتگو */
  @IsOptional()
  @IsUUID('4', { message: 'شناسهٔ پیام مرجع معتبر نیست.' })
  replyToId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5, { message: 'حداکثر ۵ پیوست برای هر پیام مجاز است.' })
  @ValidateNested({ each: true })
  @Type(() => MessageAttachmentDto)
  attachments?: MessageAttachmentDto[];
}

/** ثبت یا حذف واکنش ایموجی روی یک پیام چت. */
export class ToggleMessageReactionDto {
  @IsString()
  @IsNotEmpty({ message: 'ایموجی واکنش لازم است.' })
  @MaxLength(16, { message: 'ایموجی واکنش معتبر نیست.' })
  emoji: string;
}

/** ذخیره یا حذف پیام از فهرست پیام‌های ذخیره‌شده کاربر. */
export class ToggleMessageBookmarkDto {
  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'یادداشت ذخیره حداکثر ۲۰۰ کاراکتر است.' })
  note?: string;
}

/** جستجوی سرورمحور در پیام‌های مجاز کاربر. */
export class SearchMessagesQueryDto {
  @IsString()
  @IsNotEmpty({ message: 'عبارت جستجو لازم است.' })
  @MaxLength(120, { message: 'عبارت جستجو بیش از حد طولانی است.' })
  q: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  channelId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  otherUserId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'تعداد نتایج باید عدد صحیح باشد.' })
  @Min(1)
  @Max(50)
  limit?: number;
}

/** دریافت پیام‌های سنجاق‌شده یک گفتگو. */
export class PinnedMessagesQueryDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسه گفتگو لازم است.' })
  @MaxLength(120)
  conversationKey: string;
}

/** بی‌صدا کردن یا لغو بی‌صدا کردن یک گفتگو (کانال، گروه یا پیام مستقیم). */
export class UpdateConversationMuteDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسه گفتگو لازم است.' })
  @MaxLength(120)
  conversationKey: string;

  @IsOptional()
  @IsBoolean()
  muted?: boolean;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsISO8601({}, { message: 'زمان پایان بی‌صدا باید تاریخ معتبر ISO باشد.' })
  mutedUntil?: string | null;
}

/** ساخت گروه کاری سفارشی پیام‌رسان. */
export class CreateChatGroupDto {
  @IsString()
  @IsNotEmpty({ message: 'نام گروه لازم است.' })
  @MaxLength(80, { message: 'نام گروه حداکثر ۸۰ کاراکتر است.' })
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'شرح گروه حداکثر ۳۰۰ کاراکتر است.' })
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8, { message: 'آیکون گروه معتبر نیست.' })
  icon?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100, { message: 'حداکثر ۱۰۰ عضو برای هر گروه مجاز است.' })
  @IsString({ each: true })
  memberIds?: string[];
}

/** ویرایش گروه کاری؛ همهٔ فیلدها اختیاری‌اند. */
export class UpdateChatGroupDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'نام گروه نمی‌تواند خالی باشد.' })
  @MaxLength(80, { message: 'نام گروه حداکثر ۸۰ کاراکتر است.' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'شرح گروه حداکثر ۳۰۰ کاراکتر است.' })
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8, { message: 'آیکون گروه معتبر نیست.' })
  icon?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100, { message: 'حداکثر ۱۰۰ عضو برای هر گروه مجاز است.' })
  @IsString({ each: true })
  memberIds?: string[];
}

/** ویرایش نام، شرح و آیکون گروه‌های عمومی پیش‌فرض (فقط مدیران). */
export class UpdateDefaultChatChannelDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'نام گروه نمی‌تواند خالی باشد.' })
  @MaxLength(80, { message: 'نام گروه حداکثر ۸۰ کاراکتر است.' })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300, { message: 'شرح گروه حداکثر ۳۰۰ کاراکتر است.' })
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8, { message: 'آیکون گروه معتبر نیست.' })
  icon?: string;
}

export const PROJECT_GROUP_ASSET_KINDS = ['PHOTO', 'MEASUREMENT'] as const;
export type ProjectGroupAssetKind = (typeof PROJECT_GROUP_ASSET_KINDS)[number];

/** تنظیمات نمایش و دسترسی در گروه پروژه (فقط توسط مدیریت قابل تغییر است). */
export class UpdateProjectGroupSettingsDto {
  @IsOptional()
  @IsBoolean()
  showProductionProgress?: boolean;

  @IsOptional()
  @IsBoolean()
  showMeasurements?: boolean;

  @IsOptional()
  @IsBoolean()
  showProjectPhotos?: boolean;

  @IsOptional()
  @IsBoolean()
  showOrderNotes?: boolean;

  @IsOptional()
  @IsBoolean()
  showCustomerName?: boolean;

  @IsOptional()
  @IsBoolean()
  showCustomerPhoneToManagers?: boolean;

  @IsOptional()
  @IsBoolean()
  showDeliveryInfo?: boolean;

  @IsOptional()
  @IsBoolean()
  allowMemberUploads?: boolean;
}

/** افزودن عکس پروژه یا ردیف/فایل لیست اندازه در گروه پروژه. */
export class CreateProjectGroupAssetDto {
  @IsIn(PROJECT_GROUP_ASSET_KINDS, { message: 'نوع آیتم پروژه معتبر نیست.' })
  kind: ProjectGroupAssetKind;

  @IsString()
  @IsNotEmpty({ message: 'عنوان الزامی است.' })
  @MaxLength(160, { message: 'عنوان حداکثر ۱۶۰ کاراکتر است.' })
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(200, { message: 'ابعاد یا اندازه حداکثر ۲۰۰ کاراکتر است.' })
  dimensions?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: 'توضیحات حداکثر ۱۰۰۰ کاراکتر است.' })
  notes?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2048, { message: 'آدرس فایل پیوست بیش از حد طولانی است.' })
  attachmentUrl?: string;
}

/**
 * پارامترهای صفحه‌بندی پیام‌های چت.
 *
 * `before` یک تاریخ ISO است: پیام‌های قدیمی‌تر از آن برگردانده می‌شوند تا
 * «بارگذاری پیام‌های قدیمی‌تر» ممکن باشد (و صفحهٔ اول همیشه جدیدترین‌ها باشد).
 */
export class MessageQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'تعداد پیام‌ها باید عدد صحیح باشد.' })
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsISO8601({}, { message: 'مقدار before باید تاریخ معتبر ISO باشد.' })
  before?: string;
}

export const NOTIFICATION_STATUS_FILTERS = ['all', 'unread', 'read'] as const;
export type NotificationStatusFilter = (typeof NOTIFICATION_STATUS_FILTERS)[number];

/** پارامترهای صفحه‌بندی و فیلتر مرکز اعلان‌ها. */
export class NotificationQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'تعداد هر صفحه باید عدد صحیح باشد.' })
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'offset باید عدد صحیح باشد.' })
  @Min(0)
  offset?: number;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  unreadOnly?: boolean;

  @IsOptional()
  @IsIn(NOTIFICATION_STATUS_FILTERS, { message: 'فیلتر وضعیت اعلان معتبر نیست.' })
  status?: NotificationStatusFilter;

  @IsOptional()
  @IsIn(NOTIFICATION_TYPES, { message: 'نوع اعلان معتبر نیست.' })
  type?: NotificationType;

  @IsOptional()
  @IsString()
  @MaxLength(120, { message: 'عبارت جستجو بیش از حد طولانی است.' })
  search?: string;
}

/** حذف دسته‌جمعی اعلان‌های انتخاب‌شده. */
export class BulkDeleteNotificationsDto {
  @IsArray({ message: 'لیست شناسه‌های اعلان باید آرایه باشد.' })
  @ArrayNotEmpty({ message: 'حداقل یک اعلان برای حذف انتخاب کنید.' })
  @ArrayMaxSize(200, { message: 'در هر بار حداکثر ۲۰۰ اعلان قابل حذف است.' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  ids: string[];
}

/** تغییر وضعیت خوانده‌شده/خوانده‌نشده برای اعلان‌های انتخاب‌شده. */
export class BulkUpdateNotificationsReadDto {
  @IsArray({ message: 'لیست شناسه‌های اعلان باید آرایه باشد.' })
  @ArrayNotEmpty({ message: 'حداقل یک اعلان انتخاب کنید.' })
  @ArrayMaxSize(200, { message: 'در هر بار حداکثر ۲۰۰ اعلان قابل ویرایش است.' })
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  ids: string[];

  @IsBoolean({ message: 'وضعیت خوانده‌شدن باید بولی باشد.' })
  isRead: boolean;
}

/** پارامترهای پاک‌سازی اعلان‌های کاربر. */
export class ClearNotificationsQueryDto {
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  readOnly?: boolean;

  @IsOptional()
  @IsIn(NOTIFICATION_TYPES, { message: 'نوع اعلان معتبر نیست.' })
  type?: NotificationType;
}

/** تنظیمات شخصی اعلان‌های هر کاربر. */
export class UpdateUserNotificationPreferenceDto {
  @IsOptional()
  @IsBoolean()
  inAppEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  soundEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  browserPushEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  smsAlertsEnabled?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(NOTIFICATION_TYPES, { each: true, message: 'نوع اعلان برای بی‌صدا کردن معتبر نیست.' })
  mutedTypes?: NotificationType[];
}

/** پاک‌کردن اعلان‌ها و هشدارهای بخش‌های سایدبار (به‌صورت موردی، بخشی یا کلی). */
export class DismissSidebarAlertsDto {
  @IsOptional()
  @IsBoolean()
  all?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  route?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  alertIds?: string[];
}

// ══════════════════════════════════════════════════════════════════════════
// فاز ۴: مدیریت مرکزی ابلاغ‌ها، نسخه‌بندی، نظرات و سیاست سراسری هشدارها
// ══════════════════════════════════════════════════════════════════════════

export const BULLETIN_AUDIENCE_SCOPES = ['ALL', 'TARGETED'] as const;
export type BulletinAudienceScope = (typeof BULLETIN_AUDIENCE_SCOPES)[number];

export const BULLETIN_STATUS_FILTERS = ['all', 'PUBLISHED', 'RETRACTED'] as const;
export type BulletinStatusFilter = (typeof BULLETIN_STATUS_FILTERS)[number];

export const BULLETIN_TARGET_ROLES = ['ADMIN', 'MANAGER', 'STAFF', 'SALES'] as const;
export type BulletinTargetRole = (typeof BULLETIN_TARGET_ROLES)[number];

/** انتشار ابلاغ مرکزی نسخه ۱ (همگانی یا هدفمند به واحدها، نقش‌ها و افراد). */
export class CreateBulletinDto {
  @IsString()
  @IsNotEmpty({ message: 'عنوان ابلاغ لازم است.' })
  @MaxLength(200, { message: 'عنوان ابلاغ حداکثر ۲۰۰ کاراکتر است.' })
  title: string;

  @IsString()
  @IsNotEmpty({ message: 'متن ابلاغ لازم است.' })
  @MaxLength(5000, { message: 'متن ابلاغ حداکثر ۵۰۰۰ کاراکتر است.' })
  message: string;

  @IsOptional()
  @IsIn(NOTIFICATION_TYPES, { message: 'نوع ابلاغ معتبر نیست.' })
  type?: NotificationType;

  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'پیوند مرتبط بیش از حد طولانی است.' })
  linkUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  sourceType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  sourceId?: string;

  @IsOptional()
  @IsIn(BULLETIN_AUDIENCE_SCOPES, { message: 'دامنهٔ مخاطبان معتبر نیست.' })
  audienceScope?: BulletinAudienceScope;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50, { message: 'حداکثر ۵۰ واحد سازمانی قابل انتخاب است.' })
  @IsString({ each: true })
  targetDepartmentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(BULLETIN_TARGET_ROLES, { each: true, message: 'نقش انتخاب‌شده معتبر نیست.' })
  targetRoles?: BulletinTargetRole[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200, { message: 'حداکثر ۲۰۰ کاربر مستقیم قابل انتخاب است.' })
  @IsString({ each: true })
  targetUserIds?: string[];

  @IsOptional()
  @IsBoolean()
  requiresAck?: boolean;

  @IsOptional()
  @IsBoolean()
  allowComments?: boolean;

  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;
}

/** ویرایش محتوای ابلاغ و ثبت نسخهٔ جدید در سابقهٔ نسخه‌ها. */
export class UpdateBulletinDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'عنوان ابلاغ نمی‌تواند خالی باشد.' })
  @MaxLength(200, { message: 'عنوان ابلاغ حداکثر ۲۰۰ کاراکتر است.' })
  title?: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty({ message: 'متن ابلاغ نمی‌تواند خالی باشد.' })
  @MaxLength(5000, { message: 'متن ابلاغ حداکثر ۵۰۰۰ کاراکتر است.' })
  message?: string;

  @IsOptional()
  @IsIn(NOTIFICATION_TYPES, { message: 'نوع ابلاغ معتبر نیست.' })
  type?: NotificationType;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsString()
  @MaxLength(500)
  linkUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  requiresAck?: boolean;

  @IsOptional()
  @IsBoolean()
  allowComments?: boolean;

  @IsOptional()
  @IsBoolean()
  isPinned?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(400, { message: 'علت ویرایش حداکثر ۴۰۰ کاراکتر است.' })
  reason?: string;
}

/** تغییر مخاطبان ابلاغ (افزودن/حذف واحدها، نقش‌ها یا کاربران) با ثبت نسخهٔ جدید. */
export class UpdateBulletinAudienceDto {
  @IsIn(BULLETIN_AUDIENCE_SCOPES, { message: 'دامنهٔ مخاطبان معتبر نیست.' })
  audienceScope: BulletinAudienceScope;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  targetDepartmentIds?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(BULLETIN_TARGET_ROLES, { each: true, message: 'نقش انتخاب‌شده معتبر نیست.' })
  targetRoles?: BulletinTargetRole[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  targetUserIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}

/** پس‌گرفتن ابلاغ برای همهٔ مخاطبان بدون دست‌زدن به سند مبدأ یا سابقهٔ ممیزی. */
export class RetractBulletinDto {
  @IsOptional()
  @IsString()
  @MaxLength(400, { message: 'دلیل پس‌گرفتن حداکثر ۴۰۰ کاراکتر است.' })
  reason?: string;
}

/** بازیابی ابلاغ پس‌گرفته‌شده به وضعیت منتشرشده. */
export class RestoreBulletinDto {
  @IsOptional()
  @IsString()
  @MaxLength(400, { message: 'دلیل بازیابی حداکثر ۴۰۰ کاراکتر است.' })
  reason?: string;
}

/** فیلتر و صفحه‌بندی فهرست تابلو ابلاغ‌ها. */
export class BulletinQueryDto {
  @IsOptional()
  @IsIn(BULLETIN_STATUS_FILTERS, { message: 'فیلتر وضعیت ابلاغ معتبر نیست.' })
  status?: BulletinStatusFilter;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  includeRetracted?: boolean;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  requiresAckOnly?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

/** ثبت نظر/پرسش روی یک ابلاغ منتشرشده. */
export class CreateBulletinCommentDto {
  @IsString()
  @IsNotEmpty({ message: 'متن نظر لازم است.' })
  @MaxLength(2000, { message: 'متن نظر حداکثر ۲۰۰۰ کاراکتر است.' })
  content: string;
}

/** پنهان‌سازی سراسری یک هشدار محاسبه‌شده برای همهٔ کاربران (با دلیل و ممیزی). */
export class GlobalAlertHideDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسهٔ پایدار هشدار لازم است.' })
  @MaxLength(160, { message: 'شناسهٔ هشدار بیش از حد طولانی است.' })
  alertKey: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  route?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  fingerprint?: string;

  @IsOptional()
  @IsString()
  @MaxLength(400, { message: 'دلیل پنهان‌سازی حداکثر ۴۰۰ کاراکتر است.' })
  reason?: string;
}

/** بازگردانی سراسری یک هشدار محاسبه‌شدهٔ پنهان‌شده. */
export class GlobalAlertRestoreDto {
  @IsString()
  @IsNotEmpty({ message: 'شناسهٔ پایدار هشدار لازم است.' })
  @MaxLength(160)
  alertKey: string;

  @IsOptional()
  @IsString()
  @MaxLength(400)
  reason?: string;
}
