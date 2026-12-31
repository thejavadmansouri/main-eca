import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../realtime/events.gateway';
import { LedgerService } from '../sales/ledger.service';
import {
  type CapabilityActor,
  STRUCTURED_PERMISSIONS,
  hasAnyStructuredPermission,
  resolveEffectiveCapabilities,
} from '../auth/permissions.catalog';
import {
  SYS_ALERT_ALL_KEY,
  SYS_ALERT_ID_PREFIX,
  SYS_ALERT_PREFIX,
  SYS_ALERT_ROUTE_PREFIX,
  isMaintenancePlanDue,
  normalizeNotificationSeverity,
  resolveSidebarRoute,
  type SidebarNotificationItem,
  type SidebarNotificationSeverity,
  type SidebarNotificationsSummary,
  type SidebarRouteNotifications,
} from './sidebar-notifications';
import {
  BulletinQueryDto,
  BulkDeleteNotificationsDto,
  BulkUpdateNotificationsReadDto,
  ChatReferenceEntityType,
  ChatReferencesQueryDto,
  ClearNotificationsQueryDto,
  CreateBulletinCommentDto,
  CreateBulletinDto,
  CreateChatGroupDto,
  CreateNotificationDto,
  CreateProjectGroupAssetDto,
  DismissSidebarAlertsDto,
  GlobalAlertHideDto,
  GlobalAlertRestoreDto,
  MessageQueryDto,
  NotificationQueryDto,
  RestoreBulletinDto,
  RetractBulletinDto,
  SearchMessagesQueryDto,
  SendMessageDto,
  UpdateBulletinAudienceDto,
  UpdateBulletinDto,
  UpdateChatGroupDto,
  UpdateConversationMuteDto,
  UpdateDefaultChatChannelDto,
  UpdateProjectGroupSettingsDto,
  UpdateUserNotificationPreferenceDto,
} from './dto/notification.dto';
import {
  absoluteChatFilePath,
  chatAttachmentIdFromUrl,
  storeChatFile,
} from './chat-files';
import { normalizeStationCode } from '../wood-industry/station-registry';
import { resolvePieceRoute } from '../wood-industry/piece-routing';
import {
  loadAllWorkstationTeamRosters,
  resolveEffectiveWorkstationTeamMembers,
} from '../wood-industry/workstation-team.store';
import {
  PROJECT_GROUP_BLOCKED_REFERENCE_TYPES,
  PROJECT_GROUP_ICON,
  buildOrderChatGroupDescription,
  buildOrderChatGroupName,
  formatProjectBriefMessage,
  isProjectGroupManagerRole,
  normalizeProjectGroupSettings,
  normalizeStationAliasSet,
  resolveStationDisplayName,
  sanitizeStageUpdateForProjectGroup,
} from './order-project-group.helper';

/**
 * کانال‌های پیش‌فرض سازمانی — سرور هم باید بداند تا فهرست خوانده‌نشده‌ها و
 * اعتبارسنجی گروه‌ها مستقل از کلاینت باشد.
 */
export const DEFAULT_CHAT_CHANNELS = [
  { id: 'general', name: 'عمومی و اعلانات کاردو', icon: '📢' },
  { id: 'workshop', name: 'کارگاه، CNC و تولید چوب', icon: '🔨' },
  { id: 'sales', name: 'فروش، بازرگانی و CRM', icon: '💼' },
  { id: 'warehouse', name: 'انبار متریال و پرتی‌ها', icon: '📦' },
  { id: 'installers', name: 'نصاب‌ها و تحویل در محل', icon: '📐' },
  { id: 'design', name: 'آتلیه طراحی و رندر ۳D', icon: '🎨' },
] as const;

const DEFAULT_CHANNEL_IDS = new Set<string>(DEFAULT_CHAT_CHANNELS.map((c) => c.id));
const DEFAULT_CHAT_CHANNELS_ENTITY_TYPE = 'SYSTEM_SETTING';
const DEFAULT_CHAT_CHANNELS_SETTING_KEY = 'chat.default-channels.v1';
export const GROUP_CHANNEL_PREFIX = 'group:';
export const DM_CHANNEL_PREFIX = 'dm:';
const SIDEBAR_CACHE_TTL_MS = 5_000;
const SIDEBAR_CACHE_MAX = 200;

export interface ChatActor extends CapabilityActor {
  userId: string;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  users: Array<{ id: string; fullName: string }>;
}

export interface ChatReferenceAttachment {
  type: 'reference';
  entityType: ChatReferenceEntityType;
  entityId: string;
  code: string;
  name: string;
  subtitle?: string;
  status?: string;
  meta?: string;
  url: string;
  canOpen?: boolean;
  redacted?: boolean;
}

const MESSAGE_INCLUDE = {
  sender: {
    select: {
      id: true,
      fullName: true,
      username: true,
      role: true,
      avatarAssetId: true,
      employee: { select: { jobTitle: true } },
    },
  },
  replyTo: {
    select: {
      id: true,
      content: true,
      senderId: true,
      createdAt: true,
      editedAt: true,
      attachments: true,
      sender: { select: { id: true, fullName: true } },
    },
  },
} as const;

const WOOD_STAGE_LABELS: Record<string, string> = {
  CUTTING: 'برش',
  EDGE_BANDING: 'نوارکاری',
  CNC: 'CNC',
  ASSEMBLY: 'مونتاژ',
  FINISHING: 'رنگ و پرداخت',
  QC_PACKING: 'کنترل کیفیت و بسته‌بندی',
  READY_TO_INSTALL: 'آماده نصب',
  INSTALLED: 'نصب‌شده',
};

const PRODUCTION_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'پیش‌نویس',
  PENDING: 'در انتظار',
  IN_PROGRESS: 'در حال تولید',
  PAUSED: 'متوقف',
  COMPLETED: 'تکمیل‌شده',
  CANCELLED: 'لغو‌شده',
};

const ONLINE_ORDER_STATUS_LABELS: Record<string, string> = {
  PLACED: 'ثبت‌شده',
  CONFIRMED: 'تأییدشده',
  PREPARING: 'در حال آماده‌سازی',
  SHIPPED: 'ارسال‌شده',
  DELIVERED: 'تحویل‌شده',
  CANCELLED: 'لغو‌شده',
  REJECTED: 'رد‌شده',
};

const CRM_STAGE_LABELS: Record<string, string> = {
  LEAD: 'سرنخ جدید',
  MEASUREMENT: 'اندازه‌گیری',
  DESIGN_3D: 'طراحی ۳D',
  QUOTATION: 'پیش‌فاکتور',
  NEGOTIATION: 'مذاکره',
  WON: 'قرارداد موفق',
  LOST: 'از دست رفته',
};

const INVOICE_STATUS_LABELS: Record<string, string> = {
  OPEN: 'حساب باز',
  CONFIRMED: 'قطعی‌شده',
  CANCELLED: 'ابطال‌شده',
  RETURNED: 'مرجوعی',
};

const MACHINE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'فعال',
  DOWN: 'خراب / متوقف',
  MAINTENANCE: 'در حال سرویس',
  RETIRED: 'از رده خارج',
};

const LEAVE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'در انتظار بررسی',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

const LEAVE_TYPE_LABELS: Record<string, string> = {
  DAILY: 'مرخصی روزانه',
  HOURLY: 'مرخصی ساعتی',
  SICK: 'مرخصی استعلاجی',
  UNPAID: 'مرخصی بدون حقوق',
  MARRIAGE: 'مرخصی ازدواج',
  BEREAVEMENT: 'مرخصی فوت',
  OTHER: 'مرخصی',
};

function normalizeLatinDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660));
}

@Injectable()
export class NotificationsService {
  private readonly sidebarCache = new Map<
    string,
    { expiresAt: number; data: SidebarNotificationsSummary }
  >();

  constructor(
    private prisma: PrismaService,
    // اختیاری تا تست‌های واحد سرویس بدون ساخت gateway یا ledger هم کار کنند.
    @Optional() private readonly events?: EventsGateway,
    @Optional() private readonly ledger?: LedgerService,
  ) {}

  /** ابطال کش کوتاه‌مدت خلاصهٔ سایدبار (برای یک کاربر یا کل کاربران). */
  invalidateSidebarCache(userId?: string) {
    if (!userId) {
      this.sidebarCache.clear();
      return;
    }
    const prefix = `${userId}:`;
    for (const key of this.sidebarCache.keys()) {
      if (key.startsWith(prefix)) {
        this.sidebarCache.delete(key);
      }
    }
  }

  /** ارسال اعلان توسط مدیر/سرپرست (یا کاربر دارای notifications:manage) به یک کاربر یا تمام پرسنل */
  async sendNotification(senderId: string, dto: CreateNotificationDto, actor?: ChatActor) {
    if (actor) {
      this.assertCanManageNotifications(actor);
    }
    if (dto.recipientId === 'ALL') {
      const activeUsers = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
      });

      const records = activeUsers.map((u) => ({
        recipientId: u.id,
        senderId,
        title: dto.title,
        message: dto.message,
        type: dto.type || 'INFO',
        linkUrl: dto.linkUrl,
      }));

      await this.prisma.staffNotification.createMany({
        data: records,
      });

      this.events?.sendToUsers(
        activeUsers.map((u) => u.id),
        { type: 'notification.created' },
      );
      this.invalidateSidebarCache();

      return { count: records.length, broadcast: true };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: dto.recipientId },
    });
    if (!user) {
      throw new NotFoundException('کاربر گیرنده یافت نشد.');
    }

    const created = await this.prisma.staffNotification.create({
      data: {
        recipientId: dto.recipientId,
        senderId,
        title: dto.title,
        message: dto.message,
        type: dto.type || 'INFO',
        linkUrl: dto.linkUrl,
      },
      include: {
        sender: {
          select: { id: true, fullName: true, username: true },
        },
      },
    });

    this.events?.sendToUsers([dto.recipientId], {
      type: 'notification.created',
      notificationId: created.id,
    });
    this.invalidateSidebarCache(dto.recipientId);

    return created;
  }

  /** دریافت اعلان‌های کاربر لاگین‌شده */
  async getMyNotifications(userId: string) {
    return this.prisma.staffNotification.findMany({
      where: { recipientId: userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        sender: {
          select: { id: true, fullName: true, username: true },
        },
      },
    });
  }

  /** دریافت ابلاغ‌های منتشرشدهٔ فعال که برای کاربر خوانده‌نشده یا نیازمند تأیید مطالعه هستند (STAB-46). */
  private async getActionableBulletinRecipients(userId: string, mutedTypes: string[] = []) {
    if (typeof this.prisma.notificationBulletinRecipient?.findMany !== 'function') {
      return [];
    }
    const rows = await this.safeQuery(
      () =>
        this.prisma.notificationBulletinRecipient.findMany({
          where: {
            userId,
            isActive: true,
            bulletin: {
              status: 'PUBLISHED',
              ...(mutedTypes.length ? { type: { notIn: mutedTypes } } : {}),
            },
          },
          orderBy: { bulletin: { updatedAt: 'desc' } },
          take: 200,
          select: {
            bulletinId: true,
            readVersion: true,
            acknowledgedVersion: true,
            dismissedAt: true,
            bulletin: {
              select: {
                id: true,
                title: true,
                message: true,
                type: true,
                currentVersion: true,
                requiresAck: true,
                isPinned: true,
                updatedAt: true,
                createdAt: true,
              },
            },
          },
        }),
      [],
    );
    return (rows as any[]).filter((row) => {
      const b = row?.bulletin;
      if (!b) return false;
      const isUnreadCurrent = !row.dismissedAt && (row.readVersion ?? 0) < (b.currentVersion ?? 1);
      const needsAck = Boolean(b.requiresAck) && (row.acknowledgedVersion ?? 0) < (b.currentVersion ?? 1);
      return isUnreadCurrent || needsAck;
    });
  }

  /** تعداد اعلان‌های خوانده‌نشده کاربر (شامل ابلاغ‌های منتشرشدهٔ خوانده‌نشده یا در انتظار تأیید مطالعه) */
  async getUnreadCount(userId: string) {
    let pref: { inAppEnabled?: boolean; mutedTypes?: string[] } | null = null;
    if (typeof this.prisma.userNotificationPreference?.findUnique === 'function') {
      pref = await this.prisma.userNotificationPreference.findUnique({
        where: { userId },
        select: { inAppEnabled: true, mutedTypes: true },
      });
    }

    if (pref?.inAppEnabled === false) {
      return {
        count: 0,
        staffCount: 0,
        bulletinCount: 0,
      };
    }

    const mutedTypes = Array.isArray(pref?.mutedTypes)
      ? pref.mutedTypes.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [];

    const [staffCount, actionableBulletins] = await Promise.all([
      this.prisma.staffNotification.count({
        where: {
          recipientId: userId,
          isRead: false,
          ...(mutedTypes.length > 0 ? { type: { notIn: mutedTypes } } : {}),
        },
      }),
      this.getActionableBulletinRecipients(userId, mutedTypes),
    ]);
    return {
      count: staffCount + actionableBulletins.length,
      staffCount,
      bulletinCount: actionableBulletins.length,
    };
  }

  /**
   * فهرست صفحه‌بندی‌شدهٔ اعلان‌ها برای مرکز اعلان‌ها.
   * `unread` همیشه کل خوانده‌نشده‌های کاربر است (مستقل از فیلتر جاری) تا نشانگر
   * زنگوله با فیلتر صفحه هماهنگ بماند.
   */
  async getMyNotificationsPaged(userId: string, query: NotificationQueryDto = {}) {
    const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const search = query.search?.trim();

    const readFilter =
      query.status === 'unread' || (!query.status && query.unreadOnly)
        ? { isRead: false }
        : query.status === 'read'
          ? { isRead: true }
          : {};

    const where: Prisma.StaffNotificationWhereInput = {
      recipientId: userId,
      ...readFilter,
      ...(query.type ? { type: query.type } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { message: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total, unread, totalAll] = await Promise.all([
      this.prisma.staffNotification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: offset,
        take: limit,
        include: {
          sender: {
            select: { id: true, fullName: true, username: true },
          },
        },
      }),
      this.prisma.staffNotification.count({ where }),
      this.prisma.staffNotification.count({ where: { recipientId: userId, isRead: false } }),
      this.prisma.staffNotification.count({ where: { recipientId: userId } }),
    ]);

    return { items, total, unread, totalAll, limit, offset };
  }

  /** علامت‌گذاری یک اعلان به عنوان خوانده‌شده */
  async markAsRead(userId: string, id: string) {
    const res = await this.prisma.staffNotification.updateMany({
      where: { id, recipientId: userId },
      data: { isRead: true, readAt: new Date() },
    });
    this.invalidateSidebarCache(userId);
    return res;
  }

  /** بازگرداندن یک اعلان به وضعیت خوانده‌نشده */
  async markAsUnread(userId: string, id: string) {
    const res = await this.prisma.staffNotification.updateMany({
      where: { id, recipientId: userId },
      data: { isRead: false, readAt: null },
    });
    this.invalidateSidebarCache(userId);
    return res;
  }

  /** علامت‌گذاری تمام اعلان‌ها به عنوان خوانده‌شده */
  async markAllAsRead(userId: string) {
    const res = await this.prisma.staffNotification.updateMany({
      where: { recipientId: userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    this.invalidateSidebarCache(userId);
    return res;
  }

  /** تغییر دسته‌جمعی وضعیت خوانده‌شده/خوانده‌نشده برای اعلان‌های انتخاب‌شده */
  async bulkUpdateReadState(userId: string, dto: BulkUpdateNotificationsReadDto) {
    const ids = [...new Set(dto.ids.map((id) => id.trim()).filter(Boolean))];
    if (!ids.length) {
      throw new BadRequestException('حداقل یک اعلان معتبر انتخاب کنید.');
    }
    const result = await this.prisma.staffNotification.updateMany({
      where: { recipientId: userId, id: { in: ids } },
      data: dto.isRead ? { isRead: true, readAt: new Date() } : { isRead: false, readAt: null },
    });
    this.invalidateSidebarCache(userId);
    return { updated: result.count };
  }

  /** حذف یک اعلان متعلق به کاربر جاری */
  async deleteNotification(userId: string, id: string) {
    const result = await this.prisma.staffNotification.deleteMany({
      where: { id, recipientId: userId },
    });
    this.invalidateSidebarCache(userId);
    return { deleted: result.count };
  }

  /** حذف دسته‌جمعی اعلان‌های انتخاب‌شده متعلق به کاربر جاری */
  async bulkDeleteNotifications(userId: string, dto: BulkDeleteNotificationsDto) {
    const ids = [...new Set(dto.ids.map((id) => id.trim()).filter(Boolean))];
    if (!ids.length) {
      throw new BadRequestException('حداقل یک اعلان معتبر برای حذف انتخاب کنید.');
    }
    const result = await this.prisma.staffNotification.deleteMany({
      where: { recipientId: userId, id: { in: ids } },
    });
    this.invalidateSidebarCache(userId);
    return { deleted: result.count };
  }

  /** پاک‌سازی همه یا بخشی از اعلان‌های کاربر جاری (مثلاً فقط خوانده‌شده‌ها یا یک نوع خاص) */
  async clearNotifications(userId: string, query: ClearNotificationsQueryDto = {}) {
    const where: Prisma.StaffNotificationWhereInput = {
      recipientId: userId,
      ...(query.readOnly ? { isRead: true } : {}),
      ...(query.type ? { type: query.type } : {}),
    };
    const result = await this.prisma.staffNotification.deleteMany({ where });
    this.invalidateSidebarCache(userId);
    return { deleted: result.count };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // سیستم پیام‌رسان داخلی پرسنل (Internal Chat)
  // ══════════════════════════════════════════════════════════════════════════

  private async writeChatAudit(
    userId: string,
    action: string,
    entity: string,
    entityId: string,
    newData?: Record<string, any>,
    oldData?: Record<string, any>,
  ) {
    if (typeof (this.prisma as any).auditLog?.create !== 'function') return;
    try {
      await (this.prisma as any).auditLog.create({
        data: {
          userId,
          action,
          entity,
          entityId,
          ...(oldData ? { oldData } : {}),
          ...(newData ? { newData } : {}),
        },
      });
    } catch {
      // ثبت لاگ ممیزی نباید مسیر اصلی چت را در خطای غیرمنتظره متوقف کند
    }
  }

  private async resolveChatActor(userId: string, actor?: Partial<ChatActor>): Promise<ChatActor> {
    if (actor && (actor.role !== undefined || actor.permissions !== undefined)) {
      return {
        userId,
        role: actor.role ?? null,
        permissions: Array.isArray(actor.permissions) ? actor.permissions : [],
        canManageSite: actor.canManageSite === true,
      };
    }
    const dbUser =
      typeof this.prisma.user?.findUnique === 'function'
        ? await this.prisma.user.findUnique({
            where: { id: userId },
            select: { role: true, permissions: true, canManageSite: true },
          })
        : null;
    return {
      userId,
      role: dbUser?.role ?? null,
      permissions: Array.isArray(dbUser?.permissions) ? dbUser.permissions : [],
      canManageSite: dbUser?.canManageSite === true,
    };
  }

  private getReferenceAccessLevel(
    actor: ChatActor,
    entityType: ChatReferenceEntityType,
  ): 'all' | 'own' | false {
    const role = String(actor.role || '');
    const isAdmin = role === 'ADMIN';
    const isManager = role === 'MANAGER';
    const isStaff = role === 'STAFF';
    const isSales = role === 'SALES';

    switch (entityType) {
      case 'production_order':
      case 'machine':
        return isAdmin ||
          isManager ||
          isStaff ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.WOOD_ORDERS,
            STRUCTURED_PERMISSIONS.WOOD_SHOP_FLOOR,
            STRUCTURED_PERMISSIONS.WOOD_CUTTING,
            STRUCTURED_PERMISSIONS.WOOD_INSTALLATIONS,
            STRUCTURED_PERMISSIONS.WORKSHOP_SUPERVISOR,
            STRUCTURED_PERMISSIONS.WORKSHOP_MANAGE,
          ])
          ? 'all'
          : false;
      case 'online_order':
        return isAdmin ||
          isManager ||
          isSales ||
          actor.canManageSite === true ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.SALES_POS,
            STRUCTURED_PERMISSIONS.SALES_INVOICES,
          ])
          ? 'all'
          : false;
      case 'crm_lead':
        return isAdmin ||
          isManager ||
          isSales ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.CRM_VIEW,
            STRUCTURED_PERMISSIONS.CRM_MANAGE,
          ])
          ? 'all'
          : false;
      case 'customer':
        return isAdmin ||
          isManager ||
          isSales ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.CUSTOMERS_MANAGE,
            STRUCTURED_PERMISSIONS.SALES_POS,
            STRUCTURED_PERMISSIONS.SALES_INVOICES,
            STRUCTURED_PERMISSIONS.CRM_VIEW,
            STRUCTURED_PERMISSIONS.CRM_MANAGE,
          ])
          ? 'all'
          : false;
      case 'sale_invoice':
        return isAdmin ||
          isManager ||
          isSales ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.SALES_INVOICES,
            STRUCTURED_PERMISSIONS.SALES_POS,
          ])
          ? 'all'
          : false;
      case 'product':
        return isAdmin ||
          isManager ||
          isStaff ||
          isSales ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.INVENTORY_VIEW,
            STRUCTURED_PERMISSIONS.INVENTORY_MANAGE,
            STRUCTURED_PERMISSIONS.PRODUCTS_MANAGE,
            STRUCTURED_PERMISSIONS.SALES_POS,
          ])
          ? 'all'
          : false;
      case 'leave_request':
        if (
          isAdmin ||
          hasAnyStructuredPermission(actor, [
            STRUCTURED_PERMISSIONS.HR_VIEW,
            STRUCTURED_PERMISSIONS.HR_MANAGE,
            STRUCTURED_PERMISSIONS.HR_APPROVE,
          ])
        ) {
          return 'all';
        }
        return actor.userId ? 'own' : false;
      default:
        return false;
    }
  }

  private canonicalDmKey(userA: string, userB: string): string {
    return `${DM_CHANNEL_PREFIX}${[userA, userB].sort().join(':')}`;
  }

  private conversationKeyForMessage(msg: {
    senderId: string;
    recipientId?: string | null;
    channelId?: string | null;
  }): string {
    if (msg.channelId) return msg.channelId;
    if (msg.recipientId) return this.canonicalDmKey(msg.senderId, msg.recipientId);
    return 'general';
  }

  private async resolveConversationAccess(
    userId: string,
    rawKey: string,
  ): Promise<{
    conversationKey: string;
    kind: 'default' | 'group' | 'dm';
    groupId: string | null;
    peerId: string | null;
  }> {
    const key = String(rawKey || '').trim();
    if (!key) {
      throw new BadRequestException('شناسه گفتگو معتبر نیست.');
    }

    if (key.startsWith(DM_CHANNEL_PREFIX)) {
      const rest = key.slice(DM_CHANNEL_PREFIX.length);
      const parts = rest.split(':').filter(Boolean);
      if (parts.length === 1) {
        const peerId = parts[0];
        if (!peerId || peerId === userId) {
          throw new BadRequestException('شناسه گفتگوی مستقیم معتبر نیست.');
        }
        return {
          conversationKey: this.canonicalDmKey(userId, peerId),
          kind: 'dm',
          groupId: null,
          peerId,
        };
      }
      if (parts.length === 2) {
        const [a, b] = parts;
        if (a !== userId && b !== userId) {
          throw new ForbiddenException('به این گفتگوی مستقیم دسترسی ندارید.');
        }
        const peerId = a === userId ? b : a;
        return {
          conversationKey: this.canonicalDmKey(a, b),
          kind: 'dm',
          groupId: null,
          peerId,
        };
      }
      throw new BadRequestException('فرمت شناسه گفتگوی مستقیم معتبر نیست.');
    }

    const resolved = await this.resolveChannel(userId, key);
    return {
      conversationKey: resolved.channelId,
      kind: resolved.groupChannelId ? 'group' : 'default',
      groupId: resolved.groupChannelId,
      peerId: null,
    };
  }

  private async assertCanAccessMessage(userId: string, messageId: string, forEdit = false) {
    const msg = await this.prisma.internalMessage.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        senderId: true,
        recipientId: true,
        channelId: true,
        content: forEdit,
        editedAt: forEdit,
        attachments: forEdit,
      },
    });
    if (!msg) {
      throw new NotFoundException('پیام یافت نشد.');
    }

    if (msg.recipientId) {
      if (msg.senderId !== userId && msg.recipientId !== userId) {
        throw new ForbiddenException('به این گفتگوی مستقیم دسترسی ندارید.');
      }
      return {
        message: msg,
        conversationKey: this.canonicalDmKey(msg.senderId, msg.recipientId),
        groupId: null as string | null,
      };
    }

    if (msg.channelId) {
      if (DEFAULT_CHANNEL_IDS.has(msg.channelId)) {
        return {
          message: msg,
          conversationKey: msg.channelId,
          groupId: null as string | null,
        };
      }
      if (msg.channelId.startsWith(GROUP_CHANNEL_PREFIX)) {
        const groupId = msg.channelId.slice(GROUP_CHANNEL_PREFIX.length);
        const membership = await this.prisma.chatGroupMember.findUnique({
          where: { groupId_userId: { groupId, userId } },
          select: { groupId: true },
        });
        if (!membership) {
          throw new ForbiddenException('به این گروه کاری دسترسی ندارید.');
        }
        return {
          message: msg,
          conversationKey: msg.channelId,
          groupId,
        };
      }
    }

    throw new ForbiddenException('به این پیام دسترسی ندارید.');
  }

  async editMessage(userId: string, messageId: string, text: string, actor: Partial<ChatActor>) {
    if (!isProjectGroupManagerRole(actor.role)) {
      throw new ForbiddenException('فقط مدیر می‌تواند پیام را ویرایش کند.');
    }
    const { message } = await this.assertCanAccessMessage(userId, messageId, true);
    if (message.senderId !== userId) {
      throw new ForbiddenException('فقط می‌توانید پیام خودتان را ویرایش کنید.');
    }
    const content = text.trim();
    if (!content && !(Array.isArray(message.attachments) && message.attachments.length)) {
      throw new BadRequestException('پیام بدون پیوست نمی‌تواند خالی باشد.');
    }
    if (content === message.content) {
      return { id: messageId, content, editedAt: message.editedAt };
    }
    const editedAt = new Date();
    const result = await this.prisma.internalMessage.updateMany({
      where: { id: messageId, senderId: userId, editedAt: message.editedAt },
      data: { content, editedAt },
    });
    if (!result.count) {
      throw new ConflictException('پیام تغییر کرده است. گفتگو را تازه کنید و دوباره تلاش کنید.');
    }
    await this.writeChatAudit(userId, 'CHAT_MESSAGE_EDITED', 'InternalMessage', messageId, {
      editedAt: editedAt.toISOString(),
    });
    await this.emitConversationEvent(userId, message, messageId);
    return { id: messageId, content, editedAt };
  }

  private async emitConversationEvent(
    actorUserId: string,
    msg: { senderId: string; recipientId?: string | null; channelId?: string | null },
    messageId: string,
  ) {
    if (msg.recipientId) {
      const peerId = msg.senderId === actorUserId ? msg.recipientId : msg.senderId;
      this.events?.sendToUsers([...new Set([actorUserId, peerId, msg.senderId, msg.recipientId])], {
        type: 'chat.message',
        channelId: null,
        messageId,
        recipientId: msg.recipientId,
      });
      return;
    }
    if (msg.channelId?.startsWith(GROUP_CHANNEL_PREFIX)) {
      const groupId = msg.channelId.slice(GROUP_CHANNEL_PREFIX.length);
      const members = await this.prisma.chatGroupMember.findMany({
        where: { groupId },
        select: { userId: true },
      });
      this.events?.sendToUsers(
        [...new Set([actorUserId, ...members.map((m) => m.userId)])],
        {
          type: 'chat.message',
          channelId: msg.channelId,
          messageId,
        },
      );
      return;
    }
    this.events?.broadcast({
      type: 'chat.message',
      channelId: msg.channelId || 'general',
      messageId,
    });
  }

  private sanitizeMessageAttachmentsForViewer(
    attachments: any,
    viewerActor: ChatActor | null,
    isProjectGroup = false,
  ): any {
    if (!Array.isArray(attachments) || !attachments.length) {
      return attachments;
    }
    return attachments.map((att) => {
      if (!att || att.type !== 'reference' || !att.entityType) return att;

      if (isProjectGroup && PROJECT_GROUP_BLOCKED_REFERENCE_TYPES.has(att.entityType)) {
        const isManager = isProjectGroupManagerRole(viewerActor?.role);
        if (att.entityType === 'sale_invoice' || !isManager) {
          return {
            type: 'reference',
            entityType: att.entityType,
            entityId: att.entityId,
            code: att.code || 'ارجاع',
            name:
              att.entityType === 'sale_invoice'
                ? 'اطلاعات مالی در گروه پروژه مخفی است'
                : 'اطلاعات تماس مشتری فقط برای مدیریت قابل مشاهده است',
            status: 'محدودشده',
            url: '',
            canOpen: false,
            redacted: true,
          };
        }
      }

      if (!viewerActor) return att;

      const access = this.getReferenceAccessLevel(
        viewerActor,
        att.entityType as ChatReferenceEntityType,
      );
      if (access === 'all') {
        return { ...att, canOpen: true, redacted: false };
      }
      if (access === 'own' && att.entityType === 'leave_request') {
        const ownerUserId = typeof att.ownerUserId === 'string' ? att.ownerUserId : null;
        if (ownerUserId && ownerUserId === viewerActor.userId) {
          return { ...att, canOpen: true, redacted: false };
        }
      }
      // نمایش کارت ارجاع هیچ دسترسی جدیدی به سند یا شماره/مبلغ نمی‌دهد
      return {
        type: 'reference',
        entityType: att.entityType,
        entityId: att.entityId,
        code: att.code || 'ارجاع',
        name: `ارجاع محدودشده (${att.code || 'سند'})`,
        status: 'بدون مجوز مشاهده',
        url: '',
        canOpen: false,
        redacted: true,
      };
    });
  }

  private async enrichMessagesForViewer(
    viewerId: string,
    messages: any[],
    actor?: Partial<ChatActor>,
    options?: { isProjectGroup?: boolean },
  ) {
    if (!messages.length) return [];
    const messageIds = messages.map((m) => m?.id).filter(Boolean) as string[];
    if (!messageIds.length) return messages;

    const isProjectGroup = Boolean(options?.isProjectGroup);
    const hasReferences = messages.some(
      (m) =>
        Array.isArray(m?.attachments) &&
        m.attachments.some((att: any) => att?.type === 'reference'),
    );
    const viewerActor = hasReferences
      ? actor && (actor.role !== undefined || actor.permissions !== undefined)
        ? await this.resolveChatActor(viewerId, actor)
        : actor || isProjectGroup
          ? await this.resolveChatActor(viewerId, actor)
          : null
      : null;

    const [reactionRows, pinRows, bookmarkRows] = await Promise.all([
      typeof (this.prisma as any).chatMessageReaction?.findMany === 'function'
        ? (this.prisma as any).chatMessageReaction.findMany({
            where: { messageId: { in: messageIds } },
            orderBy: { createdAt: 'asc' },
            include: { user: { select: { id: true, fullName: true } } },
          })
        : Promise.resolve([]),
      typeof (this.prisma as any).chatMessagePin?.findMany === 'function'
        ? (this.prisma as any).chatMessagePin.findMany({
            where: { messageId: { in: messageIds } },
            select: { messageId: true },
          })
        : Promise.resolve([]),
      typeof (this.prisma as any).chatMessageBookmark?.findMany === 'function'
        ? (this.prisma as any).chatMessageBookmark.findMany({
            where: { userId: viewerId, messageId: { in: messageIds } },
            select: { messageId: true },
          })
        : Promise.resolve([]),
    ]);

    const reactionsByMsg = new Map<string, ChatReactionSummary[]>();
    for (const row of reactionRows as any[]) {
      let list = reactionsByMsg.get(row.messageId);
      if (!list) {
        list = [];
        reactionsByMsg.set(row.messageId, list);
      }
      let bucket = list.find((r) => r.emoji === row.emoji);
      if (!bucket) {
        bucket = { emoji: row.emoji, count: 0, reactedByMe: false, users: [] };
        list.push(bucket);
      }
      bucket.count += 1;
      if (row.userId === viewerId) bucket.reactedByMe = true;
      if (row.user) {
        bucket.users.push({ id: row.user.id, fullName: row.user.fullName });
      }
    }

    const pinnedSet = new Set((pinRows as any[]).map((r) => r.messageId));
    const bookmarkedSet = new Set((bookmarkRows as any[]).map((r) => r.messageId));

    return messages.map((m) => ({
      ...m,
      ...(Array.isArray(m.attachments) && (viewerActor || isProjectGroup)
        ? {
            attachments: this.sanitizeMessageAttachmentsForViewer(
              m.attachments,
              viewerActor,
              isProjectGroup,
            ),
          }
        : {}),
      reactions: reactionsByMsg.get(m.id) ?? [],
      isPinned: pinnedSet.has(m.id),
      isBookmarked: bookmarkedSet.has(m.id),
    }));
  }

  /** ارسال پیام جدید (عمومی در کانال، گروه کاری یا خصوصی به کاربر) با پشتیبانی idempotency و replyToId */
  async sendMessage(senderId: string, dto: SendMessageDto, actor?: Partial<ChatActor>) {
    const clientMessageId = dto.clientMessageId?.trim() || null;
    if (
      clientMessageId &&
      typeof this.prisma.internalMessage?.findUnique === 'function'
    ) {
      const existing = await this.prisma.internalMessage.findUnique({
        where: { clientMessageId },
        include: MESSAGE_INCLUDE,
      });
      if (existing) {
        if (existing.senderId !== senderId) {
          throw new ConflictException('شناسهٔ یکتای پیام قبلاً توسط کاربر دیگری استفاده شده است.');
        }
        const [enriched] = await this.enrichMessagesForViewer(senderId, [existing], actor);
        return enriched ?? existing;
      }
    }

    const content = String(dto.content || '').trim();
    const hasRefAttachment = Array.isArray(dto.attachments)
      ? dto.attachments.some((att) => att?.type === 'reference')
      : false;
    const resolvedActor = hasRefAttachment
      ? await this.resolveChatActor(senderId, actor)
      : undefined;
    const attachments = await this.normalizeAttachments(senderId, dto.attachments, resolvedActor);
    if (!content && !attachments.length) {
      throw new BadRequestException('متن پیام خالی است؛ متن یا حداقل یک پیوست لازم است.');
    }
    if (dto.recipientId === senderId) {
      throw new BadRequestException('ارسال پیام مستقیم به خودتان مجاز نیست.');
    }

    let channelId: string | null = null;
    let groupChannelId: string | null = null;
    let isProjectGroup = false;
    if (dto.recipientId) {
      const recipient = await this.prisma.user.findUnique({
        where: { id: dto.recipientId },
        select: { id: true, isActive: true },
      });
      if (!recipient || recipient.isActive === false) {
        throw new NotFoundException('کاربر گیرنده یافت نشد یا غیرفعال است.');
      }
    } else {
      const resolved = await this.resolveChannel(senderId, dto.channelId);
      channelId = resolved.channelId;
      groupChannelId = resolved.groupChannelId;
      if (groupChannelId && typeof this.prisma.chatGroup?.findUnique === 'function') {
        const grp = await this.prisma.chatGroup.findUnique({
          where: { id: groupChannelId },
          select: { productionOrderId: true },
        });
        isProjectGroup = Boolean(grp?.productionOrderId);
        if (
          isProjectGroup &&
          attachments.some(
            (att: any) =>
              att?.type === 'reference' &&
              PROJECT_GROUP_BLOCKED_REFERENCE_TYPES.has(att.entityType),
          )
        ) {
          throw new BadRequestException(
            'ارسال فاکتور، اطلاعات مالی یا اطلاعات تماس مشتری در گروه پروژه مجاز نیست.',
          );
        }
      }
    }

    const replyToId = dto.replyToId?.trim() || null;
    if (replyToId) {
      const target = await this.prisma.internalMessage.findUnique({
        where: { id: replyToId },
        select: { id: true, senderId: true, recipientId: true, channelId: true },
      });
      if (!target) {
        throw new NotFoundException('پیام مرجع برای پاسخ یافت نشد.');
      }
      const sameConversation = dto.recipientId
        ? target.channelId === null &&
          ((target.senderId === senderId && target.recipientId === dto.recipientId) ||
            (target.senderId === dto.recipientId && target.recipientId === senderId))
        : target.recipientId === null && target.channelId === channelId;
      if (!sameConversation) {
        throw new BadRequestException('پاسخ فقط به پیام‌های همین گفتگو مجاز است.');
      }
    }

    let message: any;
    try {
      message = await this.prisma.internalMessage.create({
        data: {
          senderId,
          recipientId: dto.recipientId || null,
          channelId,
          content,
          attachments: attachments.length ? attachments : undefined,
          ...(clientMessageId ? { clientMessageId } : {}),
          ...(replyToId ? { replyToId } : {}),
        },
        include: MESSAGE_INCLUDE,
      });
    } catch (err: any) {
      if (
        err?.code === 'P2002' &&
        clientMessageId &&
        typeof this.prisma.internalMessage?.findUnique === 'function'
      ) {
        const existing = await this.prisma.internalMessage.findUnique({
          where: { clientMessageId },
          include: MESSAGE_INCLUDE,
        });
        if (existing && existing.senderId === senderId) {
          const [enriched] = await this.enrichMessagesForViewer(senderId, [existing], actor);
          return enriched ?? existing;
        }
        throw new ConflictException('شناسهٔ یکتای پیام تکراری است.');
      }
      throw err;
    }

    // push سبک: فقط «پیام تازه در این گفتگو» — متن پیام روی سوکت نمی‌رود.
    if (dto.recipientId) {
      this.events?.sendToUsers([senderId, dto.recipientId], {
        type: 'chat.message',
        channelId: null,
        messageId: message.id,
        recipientId: dto.recipientId,
      });
      this.invalidateSidebarCache(senderId);
      this.invalidateSidebarCache(dto.recipientId);
    } else if (groupChannelId) {
      const members = await this.prisma.chatGroupMember.findMany({
        where: { groupId: groupChannelId },
        select: { userId: true },
      });
      this.events?.sendToUsers(
        [...new Set([senderId, ...members.map((m) => m.userId)])],
        {
          type: 'chat.message',
          channelId,
          messageId: message.id,
        },
      );
      this.invalidateSidebarCache();
    } else {
      this.events?.broadcast({
        type: 'chat.message',
        channelId,
        messageId: message.id,
      });
      this.invalidateSidebarCache();
    }

    const [enriched] = await this.enrichMessagesForViewer(senderId, [message], actor, {
      isProjectGroup,
    });
    return enriched ?? message;
  }

  /**
   * کانال درخواستی را اعتبارسنجی می‌کند.
   * کانال‌های پیش‌فرض برای همهٔ پرسنل بازند؛ کانال `group:<id>` فقط برای اعضا.
   */
  private async resolveChannel(userId: string, channelId?: string) {
    const id = String(channelId || 'general');
    if (!id.startsWith(GROUP_CHANNEL_PREFIX)) {
      if (!DEFAULT_CHANNEL_IDS.has(id)) {
        throw new BadRequestException('کانال پیام‌رسان معتبر نیست.');
      }
      return { channelId: id, groupChannelId: null as string | null };
    }

    const groupId = id.slice(GROUP_CHANNEL_PREFIX.length);
    if (!groupId) throw new BadRequestException('شناسهٔ گروه معتبر نیست.');
    const membership = await this.prisma.chatGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { groupId: true },
    });
    if (!membership) {
      // وجود یا نبود گروه را لو نمی‌دهیم؛ برای غیرعضو همان ۴۰۴.
      throw new NotFoundException('گروه کاری یافت نشد یا شما عضو آن نیستید.');
    }
    return { channelId: id, groupChannelId: groupId };
  }

  /**
   * پیوست‌های ارسالی را به متادیتای معتبرِ سرور تبدیل می‌کند.
   * اگر پیوست از endpoint آپلود خودمان آمده باشد، نوع/نام/حجم از DB خوانده
   * می‌شود (به کلاینت اعتماد نمی‌کنیم) و فقط آپلودکننده می‌تواند از آن استفاده کند.
   * ارسال data:/blob:/javascript: به‌طور کامل مسدود است.
   * پیوست‌های ارجاع (`reference`) پس از کنترل مجوز کاربر از جداول معتبر دیتابیس خوانده می‌شوند.
   */
  private async normalizeAttachments(
    senderId: string,
    input?: SendMessageDto['attachments'],
    actor?: ChatActor,
  ) {
    if (!Array.isArray(input) || !input.length) return [];

    const mediaInputs = input.filter((att) => att?.type !== 'reference');
    const ids: string[] = [];
    for (const att of mediaInputs) {
      const trimmedUrl = String(att?.url || '').trim();
      if (!trimmedUrl) throw new BadRequestException('آدرس پیوست معتبر نیست.');
      const lowerUrl = trimmedUrl.toLowerCase();
      if (
        lowerUrl.startsWith('data:') ||
        lowerUrl.startsWith('blob:') ||
        lowerUrl.startsWith('javascript:') ||
        lowerUrl.startsWith('vbscript:')
      ) {
        throw new BadRequestException(
          'ارسال پیوست به‌صورت data/blob یا اسکریپت مجاز نیست؛ فایل را ابتدا آپلود کنید.',
        );
      }
      const id = chatAttachmentIdFromUrl(trimmedUrl);
      if (id) ids.push(id);
    }

    const stored = ids.length
      ? await this.prisma.chatAttachment.findMany({
          where: { id: { in: ids }, uploaderId: senderId },
          select: { id: true, kind: true, fileName: true, bytes: true },
        })
      : [];
    const byId = new Map(stored.map((s) => [s.id, s]));

    const normalized: Array<Record<string, any>> = [];

    for (const att of input) {
      if (att?.type === 'reference') {
        if (!att.entityType || !att.entityId) {
          throw new BadRequestException('مشخصات سفارش یا پرونده ارجاع‌شده کامل نیست.');
        }
        const effectiveActor = actor ?? (await this.resolveChatActor(senderId));
        const access = this.getReferenceAccessLevel(effectiveActor, att.entityType);
        if (!access) {
          throw new ForbiddenException('مجوز ارجاع به این نوع سند را ندارید.');
        }
        const resolvedRef = await this.resolveChatReference(
          att.entityType,
          att.entityId,
          effectiveActor,
          access,
        );
        if (!resolvedRef) {
          throw new BadRequestException('سفارش یا پرونده انتخاب‌شده یافت نشد.');
        }
        normalized.push(resolvedRef);
        continue;
      }

      const trimmedUrl = String(att.url || '').trim();
      const id = chatAttachmentIdFromUrl(trimmedUrl);
      if (!id) {
        normalized.push({
          type: att.type,
          url: trimmedUrl,
          ...(att.name ? { name: att.name } : {}),
          ...(att.size ? { size: att.size } : {}),
          ...(att.duration ? { duration: att.duration } : {}),
        });
        continue;
      }
      const s = byId.get(id);
      if (!s) {
        throw new BadRequestException('پیوست یافت نشد یا متعلق به شما نیست.');
      }
      normalized.push({
        type: s.kind === 'image' ? 'image' : s.kind === 'audio' ? 'audio' : 'file',
        url: `/notifications/messages/attachments/${s.id}`,
        name: s.fileName,
        size: `${(s.bytes / 1024).toFixed(1)} KB`,
        ...(att.duration ? { duration: att.duration } : {}),
      });
    }

    return normalized;
  }

  private buildReferenceFromProductionOrder(o: {
    id: string;
    code: string;
    projectTitle?: string | null;
    customerName?: string | null;
    endClientName?: string | null;
    status: string;
    currentStage?: string | null;
    progressPercent?: number | null;
  }): ChatReferenceAttachment {
    const subtitle = o.customerName?.trim() || o.endClientName?.trim() || undefined;
    const status =
      (o.currentStage ? WOOD_STAGE_LABELS[o.currentStage] : undefined) ||
      PRODUCTION_STATUS_LABELS[o.status] ||
      o.status;
    return {
      type: 'reference',
      entityType: 'production_order',
      entityId: o.id,
      code: o.code,
      name: o.projectTitle?.trim() || o.customerName?.trim() || `سفارش ${o.code}`,
      ...(subtitle ? { subtitle } : {}),
      ...(status ? { status } : {}),
      ...(typeof o.progressPercent === 'number'
        ? { meta: `پیشرفت ${o.progressPercent}٪` }
        : {}),
      url: `/admin/wood-industry?search=${encodeURIComponent(o.code)}`,
    };
  }

  private buildReferenceFromOnlineOrder(o: {
    id: string;
    number: number;
    receiverName?: string | null;
    receiverPhone?: string | null;
    status: string;
  }): ChatReferenceAttachment {
    const subtitle = o.receiverName?.trim() || undefined;
    const status = ONLINE_ORDER_STATUS_LABELS[o.status] || o.status;
    return {
      type: 'reference',
      entityType: 'online_order',
      entityId: o.id,
      code: `WEB-${o.number}`,
      name: `سفارش آنلاین #${o.number}`,
      ...(subtitle ? { subtitle } : {}),
      ...(status ? { status } : {}),
      ...(o.receiverPhone ? { meta: o.receiverPhone } : {}),
      url: '/admin/online-orders',
    };
  }

  private buildReferenceFromCrmLead(l: {
    id: string;
    title: string;
    contactName?: string | null;
    contactPhone?: string | null;
    stage: string;
  }): ChatReferenceAttachment {
    const subtitle = l.contactName?.trim() || undefined;
    const status = CRM_STAGE_LABELS[l.stage] || l.stage;
    return {
      type: 'reference',
      entityType: 'crm_lead',
      entityId: l.id,
      code: 'CRM',
      name: l.title,
      ...(subtitle ? { subtitle } : {}),
      ...(status ? { status } : {}),
      ...(l.contactPhone ? { meta: l.contactPhone } : {}),
      url: '/admin/crm',
    };
  }

  private buildReferenceFromCustomer(c: {
    id: string;
    firstName: string;
    lastName?: string | null;
    category?: { name: string } | null;
    phones?: Array<{ phone: string }>;
  }): ChatReferenceAttachment {
    const fullName = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
    const phone = c.phones?.[0]?.phone;
    return {
      type: 'reference',
      entityType: 'customer',
      entityId: c.id,
      code: 'پرونده',
      name: fullName || 'مشتری',
      subtitle: c.category?.name || 'پرونده مشتری',
      status: 'فعال',
      ...(phone ? { meta: phone } : {}),
      url: `/admin/customers/${c.id}`,
    };
  }

  private buildReferenceFromSaleInvoice(inv: {
    id: string;
    number: number;
    status: string;
    total: number;
    customer?: { firstName: string; lastName?: string | null } | null;
  }): ChatReferenceAttachment {
    const customerName = inv.customer
      ? [inv.customer.firstName, inv.customer.lastName].filter(Boolean).join(' ').trim()
      : undefined;
    return {
      type: 'reference',
      entityType: 'sale_invoice',
      entityId: inv.id,
      code: `INV-${inv.number}`,
      name: `فاکتور فروش #${inv.number}`,
      ...(customerName ? { subtitle: customerName } : {}),
      status: INVOICE_STATUS_LABELS[inv.status] || inv.status,
      meta: `${Math.round(Number(inv.total) || 0).toLocaleString('fa-IR')} ریال`,
      url: `/admin/documents?search=${encodeURIComponent(String(inv.number))}`,
    };
  }

  private buildReferenceFromProduct(p: {
    id: string;
    sku: string;
    name: string;
    unit?: string | null;
    minStock?: number | null;
  }): ChatReferenceAttachment {
    return {
      type: 'reference',
      entityType: 'product',
      entityId: p.id,
      code: p.sku,
      name: p.name,
      subtitle: p.unit ? `واحد: ${p.unit}` : 'کالا / متریال',
      ...(typeof p.minStock === 'number' && p.minStock > 0
        ? { meta: `حداقل موجودی ${p.minStock}` }
        : {}),
      url: `/admin/products?search=${encodeURIComponent(p.sku)}`,
    };
  }

  private buildReferenceFromMachine(m: {
    id: string;
    code: string;
    name: string;
    stationCode?: string | null;
    status: string;
  }): ChatReferenceAttachment {
    return {
      type: 'reference',
      entityType: 'machine',
      entityId: m.id,
      code: m.code,
      name: m.name,
      ...(m.stationCode ? { subtitle: `ایستگاه ${m.stationCode}` } : {}),
      status: MACHINE_STATUS_LABELS[m.status] || m.status,
      url: `/admin/machines/${m.id}`,
    };
  }

  private buildReferenceFromLeaveRequest(
    l: {
      id: string;
      leaveType: string;
      status: string;
      days: number;
      hours: number;
      employee?: { firstName: string; lastName: string; userId?: string | null } | null;
    },
    access: 'all' | 'own',
  ): ChatReferenceAttachment & { ownerUserId?: string | null } {
    const empName = l.employee
      ? [l.employee.firstName, l.employee.lastName].filter(Boolean).join(' ').trim()
      : 'پرسنل';
    const typeLabel = LEAVE_TYPE_LABELS[l.leaveType] || 'مرخصی';
    const durationMeta =
      l.leaveType === 'HOURLY' && l.hours > 0
        ? `${l.hours} ساعت`
        : `${l.days} روز`;
    return {
      type: 'reference',
      entityType: 'leave_request',
      entityId: l.id,
      code: `LV-${l.id.slice(0, 6).toUpperCase()}`,
      name: `${typeLabel} — ${empName}`,
      status: LEAVE_STATUS_LABELS[l.status] || l.status,
      meta: durationMeta,
      url: access === 'all' ? '/admin/hr?tab=leaves' : '/admin/profile',
      ...(l.employee?.userId ? { ownerUserId: l.employee.userId } : {}),
    };
  }

  private async resolveChatReference(
    entityType: ChatReferenceEntityType,
    entityId: string,
    actor?: ChatActor,
    access: 'all' | 'own' = 'all',
  ): Promise<ChatReferenceAttachment | null> {
    switch (entityType) {
      case 'production_order': {
        const order = await this.prisma.productionOrder?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            code: true,
            projectTitle: true,
            customerName: true,
            endClientName: true,
            status: true,
            currentStage: true,
            progressPercent: true,
          },
        });
        return order ? this.buildReferenceFromProductionOrder(order) : null;
      }
      case 'online_order': {
        const order = await this.prisma.onlineOrder?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            number: true,
            receiverName: true,
            receiverPhone: true,
            status: true,
          },
        });
        return order ? this.buildReferenceFromOnlineOrder(order) : null;
      }
      case 'crm_lead': {
        const lead = await this.prisma.crmLead?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            title: true,
            contactName: true,
            contactPhone: true,
            stage: true,
          },
        });
        return lead ? this.buildReferenceFromCrmLead(lead) : null;
      }
      case 'customer': {
        const customer = await this.prisma.customer?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            category: { select: { name: true } },
            phones: {
              take: 1,
              orderBy: { isPrimary: 'desc' },
              select: { phone: true },
            },
          },
        });
        return customer ? this.buildReferenceFromCustomer(customer) : null;
      }
      case 'sale_invoice': {
        const inv = await (this.prisma as any).saleInvoice?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            number: true,
            status: true,
            total: true,
            customer: { select: { firstName: true, lastName: true } },
          },
        });
        return inv ? this.buildReferenceFromSaleInvoice(inv) : null;
      }
      case 'product': {
        const prod = await (this.prisma as any).product?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            sku: true,
            name: true,
            unit: true,
            minStock: true,
          },
        });
        return prod ? this.buildReferenceFromProduct(prod) : null;
      }
      case 'machine': {
        const machine = await (this.prisma as any).machine?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            code: true,
            name: true,
            stationCode: true,
            status: true,
          },
        });
        return machine ? this.buildReferenceFromMachine(machine) : null;
      }
      case 'leave_request': {
        const leave = await (this.prisma as any).employeeLeave?.findUnique({
          where: { id: entityId },
          select: {
            id: true,
            leaveType: true,
            status: true,
            days: true,
            hours: true,
            employee: { select: { firstName: true, lastName: true, userId: true } },
          },
        });
        if (!leave) return null;
        if (access === 'own' && leave.employee?.userId !== actor?.userId) {
          throw new ForbiddenException('فقط مجاز به ارجاع درخواست مرخصی خودتان هستید.');
        }
        return this.buildReferenceFromLeaveRequest(leave, access);
      }
      default:
        return null;
    }
  }

  /**
   * جستجوی یکپارچه و مجوزمحور سفارش‌ها، فاکتورها، کالاها، دستگاه‌ها، مرخصی‌ها و پرونده‌ها
   * برای انتخاب زنده با `#` و `@` در پیام‌رسان داخلی.
   * هیچ موجودیتی خارج از مجوز کاربر برگردانده نمی‌شود.
   */
  async searchChatReferences(
    userId: string,
    query: ChatReferencesQueryDto = {},
    actor?: Partial<ChatActor>,
  ): Promise<ChatReferenceAttachment[]> {
    const resolvedActor = await this.resolveChatActor(userId, actor);
    const rawQ = (query.q || '').trim();
    const latinQ = normalizeLatinDigits(rawQ);
    const numericQ = /^\d+$/.test(latinQ) ? Number(latinQ) : null;
    const scope = query.scope || 'all';
    const limit = Math.min(Math.max(Number(query.limit) || 16, 1), 30);
    const perKind = scope === 'all' ? Math.min(Math.ceil(limit / 2), 8) : Math.min(limit, 15);

    const canProdOrder = Boolean(this.getReferenceAccessLevel(resolvedActor, 'production_order'));
    const canOnlineOrder = Boolean(this.getReferenceAccessLevel(resolvedActor, 'online_order'));
    const canCrmLead = Boolean(this.getReferenceAccessLevel(resolvedActor, 'crm_lead'));
    const canCustomer = Boolean(this.getReferenceAccessLevel(resolvedActor, 'customer'));
    const canInvoice = Boolean(this.getReferenceAccessLevel(resolvedActor, 'sale_invoice'));
    const canProduct = Boolean(this.getReferenceAccessLevel(resolvedActor, 'product'));
    const canMachine = Boolean(this.getReferenceAccessLevel(resolvedActor, 'machine'));
    const leaveAccess = this.getReferenceAccessLevel(resolvedActor, 'leave_request');

    const includeOrders = scope === 'all' || scope === 'orders';
    const includeCases = scope === 'all' || scope === 'cases';
    const includeInventory = scope === 'all' || scope === 'inventory';
    const includeWorkshop = scope === 'all' || scope === 'workshop';
    const includeHr = scope === 'all' || scope === 'hr';

    const [
      prodOrders,
      onlineOrders,
      crmLeads,
      customers,
      saleInvoices,
      products,
      machines,
      leaves,
    ] = await Promise.all([
      includeOrders && canProdOrder && this.prisma.productionOrder?.findMany
        ? this.prisma.productionOrder.findMany({
            where: rawQ
              ? {
                  OR: [
                    { code: { contains: latinQ, mode: 'insensitive' } },
                    { projectTitle: { contains: rawQ, mode: 'insensitive' } },
                    { customerName: { contains: rawQ, mode: 'insensitive' } },
                    { customerPhone: { contains: latinQ, mode: 'insensitive' } },
                    { endClientName: { contains: rawQ, mode: 'insensitive' } },
                    ...(numericQ !== null ? [{ orderNumber: numericQ }] : []),
                  ],
                }
              : undefined,
            orderBy: { updatedAt: 'desc' },
            take: perKind,
            select: {
              id: true,
              code: true,
              orderNumber: true,
              projectTitle: true,
              customerName: true,
              endClientName: true,
              status: true,
              currentStage: true,
              progressPercent: true,
            },
          })
        : Promise.resolve([]),
      includeOrders && canOnlineOrder && this.prisma.onlineOrder?.findMany
        ? this.prisma.onlineOrder.findMany({
            where: rawQ
              ? {
                  OR: [
                    { receiverName: { contains: rawQ, mode: 'insensitive' } },
                    { receiverPhone: { contains: latinQ, mode: 'insensitive' } },
                    ...(numericQ !== null ? [{ number: numericQ }] : []),
                  ],
                }
              : undefined,
            orderBy: { createdAt: 'desc' },
            take: Math.min(perKind, 5),
            select: {
              id: true,
              number: true,
              receiverName: true,
              receiverPhone: true,
              status: true,
            },
          })
        : Promise.resolve([]),
      includeCases && canCrmLead && this.prisma.crmLead?.findMany
        ? this.prisma.crmLead.findMany({
            where: {
              archivedAt: null,
              ...(rawQ
                ? {
                    OR: [
                      { title: { contains: rawQ, mode: 'insensitive' } },
                      { contactName: { contains: rawQ, mode: 'insensitive' } },
                      { contactPhone: { contains: latinQ, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: perKind,
            select: {
              id: true,
              title: true,
              contactName: true,
              contactPhone: true,
              stage: true,
            },
          })
        : Promise.resolve([]),
      includeCases && canCustomer && this.prisma.customer?.findMany
        ? this.prisma.customer.findMany({
            where: {
              isActive: true,
              ...(rawQ
                ? {
                    OR: [
                      { searchName: { contains: rawQ, mode: 'insensitive' } },
                      { firstName: { contains: rawQ, mode: 'insensitive' } },
                      { lastName: { contains: rawQ, mode: 'insensitive' } },
                      { phones: { some: { phone: { contains: latinQ } } } },
                    ],
                  }
                : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: Math.min(perKind, 6),
            select: {
              id: true,
              firstName: true,
              lastName: true,
              category: { select: { name: true } },
              phones: {
                take: 1,
                orderBy: { isPrimary: 'desc' },
                select: { phone: true },
              },
            },
          })
        : Promise.resolve([]),
      includeOrders && canInvoice && typeof (this.prisma as any).saleInvoice?.findMany === 'function'
        ? (this.prisma as any).saleInvoice.findMany({
            where: rawQ
              ? {
                  OR: [
                    ...(numericQ !== null ? [{ number: numericQ }] : []),
                    { customer: { firstName: { contains: rawQ, mode: 'insensitive' } } },
                    { customer: { lastName: { contains: rawQ, mode: 'insensitive' } } },
                  ],
                }
              : undefined,
            orderBy: { createdAt: 'desc' },
            take: Math.min(perKind, 5),
            select: {
              id: true,
              number: true,
              status: true,
              total: true,
              customer: { select: { firstName: true, lastName: true } },
            },
          })
        : Promise.resolve([]),
      includeInventory && canProduct && typeof (this.prisma as any).product?.findMany === 'function'
        ? (this.prisma as any).product.findMany({
            where: {
              isActive: true,
              ...(rawQ
                ? {
                    OR: [
                      { name: { contains: rawQ, mode: 'insensitive' } },
                      { sku: { contains: latinQ, mode: 'insensitive' } },
                    ],
                  }
                : {}),
            },
            orderBy: { updatedAt: 'desc' },
            take: Math.min(perKind, 5),
            select: {
              id: true,
              sku: true,
              name: true,
              unit: true,
              minStock: true,
            },
          })
        : Promise.resolve([]),
      includeWorkshop && canMachine && typeof (this.prisma as any).machine?.findMany === 'function'
        ? (this.prisma as any).machine.findMany({
            where: rawQ
              ? {
                  deletedAt: null,
                  OR: [
                    { code: { contains: latinQ, mode: 'insensitive' } },
                    { name: { contains: rawQ, mode: 'insensitive' } },
                  ],
                }
              : { deletedAt: null },
            orderBy: { updatedAt: 'desc' },
            take: Math.min(perKind, 5),
            select: {
              id: true,
              code: true,
              name: true,
              stationCode: true,
              status: true,
            },
          })
        : Promise.resolve([]),
      includeHr && leaveAccess && typeof (this.prisma as any).employeeLeave?.findMany === 'function'
        ? (this.prisma as any).employeeLeave.findMany({
            where: {
              ...(leaveAccess === 'own' ? { employee: { userId } } : {}),
              ...(rawQ
                ? {
                    OR: [
                      { reason: { contains: rawQ, mode: 'insensitive' } },
                      { employee: { firstName: { contains: rawQ, mode: 'insensitive' } } },
                      { employee: { lastName: { contains: rawQ, mode: 'insensitive' } } },
                    ],
                  }
                : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: Math.min(perKind, 5),
            select: {
              id: true,
              leaveType: true,
              status: true,
              days: true,
              hours: true,
              employee: { select: { firstName: true, lastName: true, userId: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const orderRefs: ChatReferenceAttachment[] = [
      ...prodOrders.map((o) => this.buildReferenceFromProductionOrder(o)),
      ...onlineOrders.map((o) => this.buildReferenceFromOnlineOrder(o)),
      ...(saleInvoices as any[]).map((inv) => this.buildReferenceFromSaleInvoice(inv)),
    ];
    const caseRefs: ChatReferenceAttachment[] = [
      ...crmLeads.map((l) => this.buildReferenceFromCrmLead(l)),
      ...customers.map((c) => this.buildReferenceFromCustomer(c)),
    ];
    const extraRefs: ChatReferenceAttachment[] = [
      ...(products as any[]).map((p) => this.buildReferenceFromProduct(p)),
      ...(machines as any[]).map((m) => this.buildReferenceFromMachine(m)),
      ...(leaves as any[]).map((l) =>
        this.buildReferenceFromLeaveRequest(l, leaveAccess === 'all' ? 'all' : 'own'),
      ),
    ];

    if (scope === 'orders') return orderRefs.slice(0, limit);
    if (scope === 'cases') return caseRefs.slice(0, limit);
    if (scope === 'inventory') {
      return (products as any[]).map((p) => this.buildReferenceFromProduct(p)).slice(0, limit);
    }
    if (scope === 'workshop') {
      return (machines as any[]).map((m) => this.buildReferenceFromMachine(m)).slice(0, limit);
    }
    if (scope === 'hr') {
      return (leaves as any[])
        .map((l) => this.buildReferenceFromLeaveRequest(l, leaveAccess === 'all' ? 'all' : 'own'))
        .slice(0, limit);
    }

    // در حالت همه، سفارش‌ها و پرونده‌ها را به‌نوبت ترکیب می‌کنیم و سپس موجودی/دستگاه/مرخصی را می‌افزاییم
    const merged: ChatReferenceAttachment[] = [];
    const maxLen = Math.max(orderRefs.length, caseRefs.length);
    for (let i = 0; i < maxLen && merged.length < limit; i++) {
      if (i < orderRefs.length && merged.length < limit) merged.push(orderRefs[i]);
      if (i < caseRefs.length && merged.length < limit) merged.push(caseRefs[i]);
    }
    for (const extra of extraRefs) {
      if (merged.length >= limit) break;
      merged.push(extra);
    }
    return merged;
  }

  // ─────────────────────────── پیوست‌ها ───────────────────────────

  /** ذخیرهٔ فایل آپلودشده؛ فایل روی دیسک، متادیتا در DB. */
  async uploadChatAttachment(userId: string, file: Express.Multer.File) {
    if (!file?.buffer?.length) {
      throw new BadRequestException('فایلی برای آپلود ارسال نشده است.');
    }
    const stored = storeChatFile(file.buffer, file.originalname, file.mimetype);
    const created = await this.prisma.chatAttachment.create({
      data: {
        uploaderId: userId,
        kind: stored.kind,
        fileName: stored.fileName,
        mimeType: stored.mimeType,
        bytes: stored.bytes,
        storagePath: stored.storagePath,
      },
      select: { id: true, kind: true, fileName: true, mimeType: true, bytes: true },
    });
    return {
      id: created.id,
      type: created.kind,
      url: `/notifications/messages/attachments/${created.id}`,
      name: created.fileName,
      size: `${(created.bytes / 1024).toFixed(1)} KB`,
      mimeType: created.mimeType,
    };
  }

  /** مسیر و نوع فایل برای استریم احرازشده؛ فقط عکس/صوت inline می‌شوند. */
  async getChatAttachmentFile(userId: string, id: string) {
    const att = await this.prisma.chatAttachment.findUnique({
      where: { id },
      select: {
        id: true,
        uploaderId: true,
        fileName: true,
        mimeType: true,
        kind: true,
        storagePath: true,
        bytes: true,
      },
    });
    if (!att) throw new NotFoundException('پیوست پیدا نشد.');

    if (att.uploaderId !== userId) {
      const attachmentUrl = `/notifications/messages/attachments/${att.id}`;
      const messages = await this.prisma.internalMessage.findMany({
        where: {
          attachments: { array_contains: [{ url: attachmentUrl }] },
        },
        select: {
          senderId: true,
          recipientId: true,
          channelId: true,
        },
      });

      let allowed = false;
      const groupIds: string[] = [];

      for (const m of messages) {
        if (m.recipientId) {
          if (m.senderId === userId || m.recipientId === userId) {
            allowed = true;
            break;
          }
        } else if (m.channelId) {
          if (DEFAULT_CHANNEL_IDS.has(m.channelId)) {
            allowed = true;
            break;
          }
          if (m.channelId.startsWith(GROUP_CHANNEL_PREFIX)) {
            const gid = m.channelId.slice(GROUP_CHANNEL_PREFIX.length);
            if (gid) groupIds.push(gid);
          }
        }
      }

      if (!allowed && typeof (this.prisma as any).projectGroupAsset?.findMany === 'function') {
        const assetRows = await (this.prisma as any).projectGroupAsset.findMany({
          where: {
            OR: [{ attachmentId: att.id }, { attachmentUrl }],
          },
          select: { groupId: true },
        });
        for (const a of assetRows ?? []) {
          if (a?.groupId) groupIds.push(a.groupId);
        }
      }

      if (!allowed && groupIds.length > 0) {
        const membership = await this.prisma.chatGroupMember.findFirst({
          where: { userId, groupId: { in: groupIds } },
          select: { groupId: true },
        });
        if (membership) allowed = true;
      }

      if (!allowed) {
        throw new ForbiddenException('شما به این پیوست دسترسی ندارید.');
      }
    }

    return {
      absolutePath: absoluteChatFilePath(att.storagePath),
      fileName: att.fileName,
      mimeType: att.mimeType,
      inline: att.kind === 'image' || att.kind === 'audio',
      bytes: att.bytes,
    };
  }

  /**
   * آخرین صفحهٔ پیام‌های یک گفتگو (جدیدترین‌ها) به‌ترتیب زمانی صعودی.
   *
   * قبلاً `orderBy: asc` + `take: 100` بود؛ یعنی بعد از عبور از ۱۰۰ پیام،
   * همیشه قدیمی‌ترین ۱۰۰ پیام برمی‌گشت و پیام تازه هرگز دیده نمی‌شد. حالا از
   * انتها می‌خوانیم، برمی‌گردانیم و با `before` می‌توان صفحه‌های قدیمی‌تر را
   * گرفت.
   */
  private async latestMessages(where: Prisma.InternalMessageWhereInput, query: MessageQueryDto = {}) {
    const take = Math.min(Math.max(Number(query.limit) || 100, 1), 100);
    const before = query.before ? new Date(query.before) : null;

    const rows = await this.prisma.internalMessage.findMany({
      where: {
        ...where,
        // `lte` (نه `lt`) تا پیام‌هایی که دقیقاً در همان میلی‌ثانیهٔ مرز ساخته
        // شده‌اند گم نشوند؛ کلاینت بر اساس id تکراری‌ها را حذف می‌کند.
        ...(before && !Number.isNaN(before.getTime()) ? { createdAt: { lte: before } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take,
      include: MESSAGE_INCLUDE,
    });

    return rows.reverse();
  }

  /** دریافت پیام‌های یک کانال عمومی یا گروه کاری — با تفکیک بارگذاری (delivered) از دیده‌شدن (read) */
  async getChannelMessages(
    userId: string,
    channelId = 'general',
    query: MessageQueryDto = {},
    actor?: Partial<ChatActor>,
  ) {
    const resolved = await this.resolveChannel(userId, channelId);
    const rows = await this.latestMessages({ channelId: resolved.channelId, recipientId: null }, query);
    // به‌روزرسانی کرسر تحویل بدون تغییر lastReadAt تا «بارگیری‌شده» با «دیده‌شده» مخلوط نشود
    if (typeof (this.prisma.chatReadState as any)?.updateMany === 'function') {
      await (this.prisma.chatReadState as any).updateMany({
        where: { userId, channelId: resolved.channelId },
        data: { lastDeliveredAt: new Date() },
      });
    }
    let isProjectGroup = false;
    if (resolved.groupChannelId && typeof this.prisma.chatGroup?.findUnique === 'function') {
      const grp = await this.prisma.chatGroup.findUnique({
        where: { id: resolved.groupChannelId },
        select: { productionOrderId: true },
      });
      isProjectGroup = Boolean(grp?.productionOrderId);
    }
    return this.enrichMessagesForViewer(userId, rows, actor, { isProjectGroup });
  }

  /** دریافت پیام‌های گفتگوی خصوصی بین دو کاربر */
  async getDirectMessages(
    userId: string,
    otherUserId: string,
    query: MessageQueryDto = {},
    actor?: Partial<ChatActor>,
  ) {
    const rows = await this.latestMessages(
      {
        OR: [
          { senderId: userId, recipientId: otherUserId },
          { senderId: otherUserId, recipientId: userId },
        ],
      },
      query,
    );
    return this.enrichMessagesForViewer(userId, rows, actor);
  }

  /** کاربر کانال را تا همین لحظه خوانده است. */
  async markChannelRead(userId: string, channelId: string) {
    const resolved = await this.resolveChannel(userId, channelId);
    const now = new Date();
    await this.prisma.chatReadState.upsert({
      where: { userId_channelId: { userId, channelId: resolved.channelId } },
      create: {
        userId,
        channelId: resolved.channelId,
        lastReadAt: now,
        lastDeliveredAt: now,
      },
      update: { lastReadAt: now, lastDeliveredAt: now },
    });
    this.invalidateSidebarCache(userId);
    return { success: true, readAt: now };
  }

  /**
   * پیام‌های مستقیم یک همکار را خوانده‌شده علامت می‌زند و زمان readAt را ثبت می‌کند.
   * همچنین طرف مقابل را از طریق رویداد سبک مطلع می‌کند تا تیک خوانده‌شدن زنده به‌روز شود.
   */
  async markDirectRead(userId: string, peerId: string) {
    if (userId === peerId) {
      throw new BadRequestException('گفتگوی مستقیم با خودتان وجود ندارد.');
    }
    const now = new Date();
    const result = await this.prisma.internalMessage.updateMany({
      where: { senderId: peerId, recipientId: userId, isRead: false },
      data: { isRead: true, readAt: now },
    });
    if (result.count > 0) {
      this.events?.sendToUsers([peerId, userId], {
        type: 'chat.message',
        channelId: null,
        recipientId: userId,
      });
    }
    this.invalidateSidebarCache(userId);
    return { success: true, read: result.count, readAt: now };
  }

  // ──────────────────── واکنش، سنجاق، ذخیره، جستجو و بی‌صدا (فاز ۲) ────────────────────

  /** ثبت یا برداشتن واکنش ایموجی روی پیام (سرورمحور و مجوزمحور). */
  async toggleMessageReaction(userId: string, messageId: string, rawEmoji: string) {
    const emoji = String(rawEmoji || '').trim();
    if (!emoji) {
      throw new BadRequestException('ایموجی واکنش لازم است.');
    }
    const { message } = await this.assertCanAccessMessage(userId, messageId);
    const existing = await this.prisma.chatMessageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId, emoji } },
      select: { id: true },
    });

    let action: 'added' | 'removed';
    if (existing) {
      await this.prisma.chatMessageReaction.delete({ where: { id: existing.id } });
      action = 'removed';
    } else {
      await this.prisma.chatMessageReaction.create({
        data: { messageId, userId, emoji },
      });
      action = 'added';
    }

    const rows = await this.prisma.chatMessageReaction.findMany({
      where: { messageId },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { id: true, fullName: true } } },
    });
    const grouped: ChatReactionSummary[] = [];
    for (const row of rows) {
      let bucket = grouped.find((r) => r.emoji === row.emoji);
      if (!bucket) {
        bucket = { emoji: row.emoji, count: 0, reactedByMe: false, users: [] };
        grouped.push(bucket);
      }
      bucket.count += 1;
      if (row.userId === userId) bucket.reactedByMe = true;
      if (row.user) bucket.users.push({ id: row.user.id, fullName: row.user.fullName });
    }

    await this.emitConversationEvent(userId, message, messageId);
    return { messageId, emoji, action, reactions: grouped };
  }

  /** سنجاق یا برداشتن سنجاق پیام در گفتگوی مربوطه همراه با ثبت ممیزی. */
  async toggleMessagePin(userId: string, messageId: string) {
    const { message, conversationKey } = await this.assertCanAccessMessage(userId, messageId);
    const existing = await this.prisma.chatMessagePin.findUnique({
      where: { conversationKey_messageId: { conversationKey, messageId } },
      select: { id: true },
    });

    let isPinned: boolean;
    if (existing) {
      await this.prisma.chatMessagePin.delete({ where: { id: existing.id } });
      isPinned = false;
    } else {
      await this.prisma.chatMessagePin.create({
        data: { conversationKey, messageId, pinnedById: userId },
      });
      isPinned = true;
    }

    await this.writeChatAudit(
      userId,
      isPinned ? 'CHAT_MESSAGE_PINNED' : 'CHAT_MESSAGE_UNPINNED',
      'ChatMessagePin',
      messageId,
      { conversationKey, messageId, isPinned },
    );
    await this.emitConversationEvent(userId, message, messageId);
    return { messageId, conversationKey, isPinned };
  }

  /** فهرست پیام‌های سنجاق‌شدهٔ یک گفتگو (پس از کنترل مجوز عضویت/مشارکت). */
  async listPinnedMessages(
    userId: string,
    conversationKey: string,
    actor?: Partial<ChatActor>,
  ) {
    const access = await this.resolveConversationAccess(userId, conversationKey);
    const pins = await this.prisma.chatMessagePin.findMany({
      where: { conversationKey: access.conversationKey },
      orderBy: { createdAt: 'desc' },
      include: {
        pinnedBy: { select: { id: true, fullName: true } },
        message: { include: MESSAGE_INCLUDE },
      },
    });

    const enrichedMessages = await this.enrichMessagesForViewer(
      userId,
      pins.map((p) => p.message).filter(Boolean),
      actor,
    );
    const byMsgId = new Map(enrichedMessages.map((m) => [m.id, m]));

    return pins
      .filter((p) => byMsgId.has(p.messageId))
      .map((p) => ({
        id: p.id,
        conversationKey: p.conversationKey,
        pinnedAt: p.createdAt,
        pinnedBy: p.pinnedBy,
        message: byMsgId.get(p.messageId),
      }));
  }

  /** ذخیره یا حذف یک پیام از فهرست پیام‌های ذخیره‌شده کاربر. */
  async toggleMessageBookmark(userId: string, messageId: string, note?: string) {
    await this.assertCanAccessMessage(userId, messageId);
    const existing = await this.prisma.chatMessageBookmark.findUnique({
      where: { userId_messageId: { userId, messageId } },
      select: { id: true },
    });

    if (existing) {
      await this.prisma.chatMessageBookmark.delete({ where: { id: existing.id } });
      return { messageId, isBookmarked: false };
    }

    await this.prisma.chatMessageBookmark.create({
      data: {
        userId,
        messageId,
        note: note?.trim() || null,
      },
    });
    return { messageId, isBookmarked: true };
  }

  /**
   * پیام‌های ذخیره‌شدهٔ کاربر جاری.
   * عضویت فعلی گروه‌ها دوباره بررسی می‌شود تا با لغو عضویت یک گروه، هیچ پیام ذخیره‌شده‌ای از آن گروه افشا نشود.
   */
  async listBookmarkedMessages(userId: string, actor?: Partial<ChatActor>) {
    const [bookmarks, memberships] = await Promise.all([
      this.prisma.chatMessageBookmark.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        include: {
          message: { include: MESSAGE_INCLUDE },
        },
      }),
      this.prisma.chatGroupMember.findMany({
        where: { userId },
        select: { groupId: true },
      }),
    ]);

    const allowedGroups = new Set(memberships.map((m) => m.groupId));
    const accessible = bookmarks.filter((b) => {
      const m = b.message;
      if (!m) return false;
      if (m.recipientId) {
        return m.senderId === userId || m.recipientId === userId;
      }
      if (m.channelId) {
        if (DEFAULT_CHANNEL_IDS.has(m.channelId)) return true;
        if (m.channelId.startsWith(GROUP_CHANNEL_PREFIX)) {
          return allowedGroups.has(m.channelId.slice(GROUP_CHANNEL_PREFIX.length));
        }
      }
      return false;
    });

    const enrichedMessages = await this.enrichMessagesForViewer(
      userId,
      accessible.map((b) => b.message),
      actor,
    );
    const byMsgId = new Map(enrichedMessages.map((m) => [m.id, m]));

    return accessible.map((b) => ({
      id: b.id,
      note: b.note,
      bookmarkedAt: b.createdAt,
      conversationKey: this.conversationKeyForMessage(b.message),
      message: byMsgId.get(b.messageId),
    }));
  }

  /** جستجوی سرورمحور در پیام‌ها — محدود به کانال‌های عمومی، گروه‌های عضو و پیام‌های مستقیم خود کاربر. */
  async searchMessages(
    userId: string,
    query: SearchMessagesQueryDto,
    actor?: Partial<ChatActor>,
  ) {
    const q = String(query.q || '').trim();
    if (!q) {
      throw new BadRequestException('عبارت جستجو لازم است.');
    }
    const limit = Math.min(Math.max(Number(query.limit) || 30, 1), 50);

    let where: Prisma.InternalMessageWhereInput;
    if (query.channelId) {
      const resolved = await this.resolveChannel(userId, query.channelId);
      where = {
        channelId: resolved.channelId,
        recipientId: null,
        content: { contains: q, mode: 'insensitive' },
      };
    } else if (query.otherUserId) {
      where = {
        content: { contains: q, mode: 'insensitive' },
        OR: [
          { senderId: userId, recipientId: query.otherUserId },
          { senderId: query.otherUserId, recipientId: userId },
        ],
      };
    } else {
      const memberships = await this.prisma.chatGroupMember.findMany({
        where: { userId },
        select: { groupId: true },
      });
      const allowedChannels = [
        ...DEFAULT_CHANNEL_IDS,
        ...memberships.map((m) => `${GROUP_CHANNEL_PREFIX}${m.groupId}`),
      ];
      where = {
        content: { contains: q, mode: 'insensitive' },
        OR: [
          { senderId: userId, recipientId: { not: null } },
          { recipientId: userId },
          { recipientId: null, channelId: { in: allowedChannels } },
        ],
      };
    }

    const rows = await this.prisma.internalMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: MESSAGE_INCLUDE,
    });
    const enriched = await this.enrichMessagesForViewer(userId, rows, actor);
    return {
      query: q,
      total: enriched.length,
      items: enriched.map((m) => ({
        ...m,
        conversationKey: this.conversationKeyForMessage(m),
      })),
    };
  }

  /** بی‌صدا کردن (DND) یا لغو بی‌صدا کردن یک گفتگو بدون تغییر کرسر خوانده‌شدن. */
  async updateConversationMute(userId: string, dto: UpdateConversationMuteDto) {
    const access = await this.resolveConversationAccess(userId, dto.conversationKey);
    let nextMutedUntil: Date | null = null;
    if (dto.muted === false || dto.mutedUntil === null) {
      nextMutedUntil = null;
    } else if (dto.mutedUntil) {
      const parsed = new Date(dto.mutedUntil);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('زمان پایان بی‌صدا معتبر نیست.');
      }
      nextMutedUntil = parsed;
    } else if (dto.muted === true) {
      nextMutedUntil = new Date('2099-12-31T23:59:59.000Z');
    }

    await this.prisma.chatReadState.upsert({
      where: { userId_channelId: { userId, channelId: access.conversationKey } },
      create: {
        userId,
        channelId: access.conversationKey,
        lastReadAt: new Date(0),
        mutedUntil: nextMutedUntil,
      },
      update: {
        mutedUntil: nextMutedUntil,
      },
    });

    return {
      conversationKey: access.conversationKey,
      isMuted: Boolean(nextMutedUntil && nextMutedUntil.getTime() > Date.now()),
      mutedUntil: nextMutedUntil,
    };
  }

  // ─────────────────────────── گروه‌های کاری ───────────────────────────

  /** گروه‌هایی که کاربر عضو آن‌هاست (شامل گروه‌هایی که خودش ساخته). */
  private async getDefaultChatChannels(): Promise<
    Array<{ id: string; name: string; description: string | null; icon: string }>
  > {
    const overrides = new Map<
      string,
      { name?: string; description?: string | null; icon?: string }
    >();
    if (this.prisma?.customField?.findUnique) {
      const field = await this.prisma.customField.findUnique({
        where: {
          entityType_name: {
            entityType: DEFAULT_CHAT_CHANNELS_ENTITY_TYPE,
            name: DEFAULT_CHAT_CHANNELS_SETTING_KEY,
          },
        },
        include: { values: true },
      });
      if (field && Array.isArray(field.values)) {
        for (const row of field.values) {
          try {
            const parsed = JSON.parse(row.value);
            if (parsed && typeof parsed === 'object') {
              overrides.set(row.entityId, parsed);
            }
          } catch {
            /* ignore malformed JSON override */
          }
        }
      }
    }

    return DEFAULT_CHAT_CHANNELS.map((c) => {
      const ov = overrides.get(c.id);
      return {
        id: c.id,
        name: typeof ov?.name === 'string' && ov.name.trim() ? ov.name.trim() : c.name,
        description:
          typeof ov?.description === 'string' && ov.description.trim()
            ? ov.description.trim()
            : null,
        icon: typeof ov?.icon === 'string' && ov.icon.trim() ? ov.icon.trim() : c.icon,
      };
    });
  }

  async listDefaultChatChannels() {
    return this.getDefaultChatChannels();
  }

  async updateDefaultChatChannel(
    userId: string,
    channelId: string,
    dto: UpdateDefaultChatChannelDto,
    userRole?: string,
  ) {
    const id = String(channelId || '').trim();
    if (!DEFAULT_CHANNEL_IDS.has(id)) {
      throw new NotFoundException('گروه عمومی مورد نظر یافت نشد.');
    }
    if (!isProjectGroupManagerRole(userRole)) {
      throw new ForbiddenException('فقط مدیر سیستم می‌تواند گروه‌های عمومی را ویرایش کند.');
    }

    const currentList = await this.getDefaultChatChannels();
    const current = currentList.find((c) => c.id === id)!;
    const nextName = dto.name !== undefined ? dto.name.trim() : current.name;
    if (!nextName) {
      throw new BadRequestException('نام گروه نمی‌تواند خالی باشد.');
    }
    const nextDescription =
      dto.description !== undefined ? dto.description.trim() || null : current.description;
    const nextIcon = dto.icon !== undefined ? dto.icon.trim() || current.icon : current.icon;

    if (this.prisma?.customField?.upsert && this.prisma?.customFieldValue?.upsert) {
      const field = await this.prisma.customField.upsert({
        where: {
          entityType_name: {
            entityType: DEFAULT_CHAT_CHANNELS_ENTITY_TYPE,
            name: DEFAULT_CHAT_CHANNELS_SETTING_KEY,
          },
        },
        create: {
          entityType: DEFAULT_CHAT_CHANNELS_ENTITY_TYPE,
          name: DEFAULT_CHAT_CHANNELS_SETTING_KEY,
          label: 'تنظیمات گروه‌های عمومی پیام‌رسان',
          type: 'TEXT',
          options: [],
          isRequired: false,
          order: 0,
        },
        update: {},
        select: { id: true },
      });

      await this.prisma.customFieldValue.upsert({
        where: {
          customFieldId_entityId: {
            customFieldId: field.id,
            entityId: id,
          },
        },
        create: {
          customFieldId: field.id,
          entityId: id,
          value: JSON.stringify({
            name: nextName,
            description: nextDescription,
            icon: nextIcon,
          }),
        },
        update: {
          value: JSON.stringify({
            name: nextName,
            description: nextDescription,
            icon: nextIcon,
          }),
        },
      });
    }

    await this.writeChatAudit(userId, 'CHAT_DEFAULT_CHANNEL_UPDATED', 'ChatDefaultChannel', id, {
      name: nextName,
      description: nextDescription,
      icon: nextIcon,
    });
    this.events?.broadcast({
      type: 'chat.message',
      channelId: id,
    });
    this.invalidateSidebarCache();

    return {
      id,
      name: nextName,
      description: nextDescription,
      icon: nextIcon,
    };
  }

  async listChatGroups(userId: string, userRole?: string) {
    const groups = await this.prisma.chatGroup.findMany({
      where: { members: { some: { userId } } },
      orderBy: { updatedAt: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        productionOrder: {
          select: {
            id: true,
            code: true,
            projectTitle: true,
            status: true,
            currentStage: true,
            progressPercent: true,
          },
        },
        members: {
          include: {
            user: { select: { id: true, fullName: true, username: true, role: true, avatarAssetId: true } },
          },
        },
      },
    });

    return groups.map((g) => this.toGroupDto(g, userId, userRole));
  }

  private toGroupDto(
    g: {
      id: string;
      name: string;
      description: string | null;
      icon: string;
      createdById: string;
      productionOrderId?: string | null;
      projectSettings?: unknown;
      productionOrder?: {
        id: string;
        code: string;
        projectTitle?: string | null;
        status: string;
        currentStage?: string | null;
        progressPercent?: number | null;
      } | null;
      createdAt: Date;
      updatedAt: Date;
      createdBy?: { id: string; fullName: string } | null;
      members: Array<{
        joinedAt?: Date;
        user: { id: string; fullName: string; username: string; role: string; avatarAssetId?: string | null };
      }>;
    },
    userId: string,
    userRole?: string,
  ) {
    const isCreator = g.createdById === userId;
    const isProjectGroup = Boolean(g.productionOrderId);
    const isManager = isProjectGroupManagerRole(userRole);
    const isMember = g.members.some((m) => m.user.id === userId);
    const canManage = isProjectGroup
      ? isManager && isMember
      : isCreator || (isManager && isMember);
    return {
      id: g.id,
      channelId: `${GROUP_CHANNEL_PREFIX}${g.id}`,
      name: g.name,
      description: g.description,
      icon: g.icon,
      createdById: g.createdById,
      createdBy: g.createdBy ?? null,
      productionOrderId: g.productionOrderId ?? null,
      productionOrderCode: g.productionOrder?.code ?? null,
      productionOrderStatus: g.productionOrder?.status ?? null,
      projectSettings: isProjectGroup ? normalizeProjectGroupSettings(g.projectSettings) : null,
      createdAt: g.createdAt,
      updatedAt: g.updatedAt,
      isCreator,
      canManage,
      memberCount: g.members.length,
      members: g.members.map((m) => ({
        ...m.user,
        avatarAssetId: m.user.avatarAssetId ?? null,
      })),
    };
  }

  async createChatGroup(userId: string, dto: CreateChatGroupDto) {
    const memberIds = await this.validMemberIds(userId, dto.memberIds);
    const group = await this.prisma.chatGroup.create({
      data: {
        name: dto.name.trim(),
        description: dto.description?.trim() || null,
        icon: dto.icon?.trim() || '👥',
        createdById: userId,
        members: {
          create: memberIds.map((id) => ({ userId: id })),
        },
      },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        productionOrder: {
          select: {
            id: true,
            code: true,
            projectTitle: true,
            status: true,
            currentStage: true,
            progressPercent: true,
          },
        },
        members: {
          include: {
            user: { select: { id: true, fullName: true, username: true, role: true, avatarAssetId: true } },
          },
        },
      },
    });
    await this.writeChatAudit(userId, 'CHAT_GROUP_CREATED', 'ChatGroup', group.id, {
      name: group.name,
      memberIds,
    });
    this.events?.sendToUsers(memberIds, {
      type: 'chat.message',
      channelId: `${GROUP_CHANNEL_PREFIX}${group.id}`,
    });
    this.invalidateSidebarCache();
    return this.toGroupDto(group, userId);
  }

  async updateChatGroup(userId: string, groupId: string, dto: UpdateChatGroupDto, userRole?: string) {
    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      select: { id: true, createdById: true, productionOrderId: true },
    });
    if (!group) throw new NotFoundException('گروه کاری یافت نشد.');
    const isManager = isProjectGroupManagerRole(userRole);
    if (group.productionOrderId) {
      if (!isManager) {
        throw new ForbiddenException('فقط مدیر سیستم می‌تواند گروه پروژه را مدیریت کند.');
      }
      const membership = await this.prisma.chatGroupMember.findUnique({
        where: { groupId_userId: { groupId, userId } },
        select: { groupId: true },
      });
      if (!membership) {
        throw new ForbiddenException('فقط مدیر عضو گروه پروژه می‌تواند آن را ویرایش کند.');
      }
    } else if (group.createdById !== userId) {
      if (!isManager) {
        throw new ForbiddenException('فقط سازندهٔ گروه یا مدیر عضو می‌تواند آن را ویرایش کند.');
      }
      const membership = await this.prisma.chatGroupMember.findUnique({
        where: { groupId_userId: { groupId, userId } },
        select: { groupId: true },
      });
      if (!membership) {
        throw new ForbiddenException('فقط سازندهٔ گروه یا مدیر عضو می‌تواند آن را ویرایش کند.');
      }
    }

    let addedMemberIds: string[] = [];
    let removedMemberIds: string[] = [];
    if (dto.memberIds !== undefined) {
      const current = await this.prisma.chatGroupMember.findMany({
        where: { groupId },
        select: { userId: true },
      });
      const currentIds = new Set(current.map((m) => m.userId));
      const allowedExistingIds = new Set([...currentIds, group.createdById]);
      const requestedIds =
        group.createdById !== userId
          ? [group.createdById, ...(dto.memberIds ?? [])]
          : dto.memberIds;
      const memberIds = await this.validMemberIds(userId, requestedIds, allowedExistingIds);
      const nextIds = new Set(memberIds);
      const toAdd = memberIds.filter((id) => !currentIds.has(id));
      const toRemove = [...currentIds].filter((id) => !nextIds.has(id));
      addedMemberIds = toAdd;
      removedMemberIds = toRemove;
      await this.prisma.$transaction([
        ...(toRemove.length
          ? [
              this.prisma.chatGroupMember.deleteMany({
                where: { groupId, userId: { in: toRemove } },
              }),
            ]
          : []),
        ...(toAdd.length
          ? [
              this.prisma.chatGroupMember.createMany({
                data: toAdd.map((id) => ({ groupId, userId: id })),
              }),
            ]
          : []),
      ]);
      if (toAdd.length) {
        this.events?.sendToUsers(toAdd, {
          type: 'chat.message',
          channelId: `${GROUP_CHANNEL_PREFIX}${groupId}`,
        });
        this.invalidateSidebarCache();
      }
      if (toRemove.length) {
        this.events?.sendToUsers(toRemove, {
          type: 'chat.message',
          channelId: `${GROUP_CHANNEL_PREFIX}${groupId}`,
        });
        this.invalidateSidebarCache();
      }
    }

    const updated = await this.prisma.chatGroup.update({
      where: { id: groupId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.icon !== undefined ? { icon: dto.icon.trim() || '👥' } : {}),
      },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        productionOrder: {
          select: {
            id: true,
            code: true,
            projectTitle: true,
            status: true,
            currentStage: true,
            progressPercent: true,
          },
        },
        members: {
          include: {
            user: { select: { id: true, fullName: true, username: true, role: true, avatarAssetId: true } },
          },
        },
      },
    });
    await this.writeChatAudit(userId, 'CHAT_GROUP_UPDATED', 'ChatGroup', groupId, {
      name: updated.name,
      addedMemberIds,
      removedMemberIds,
    });
    return this.toGroupDto(updated, userId, userRole);
  }

  async deleteChatGroup(userId: string, groupId: string, userRole?: string) {
    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      select: { id: true, createdById: true, productionOrderId: true },
    });
    if (!group) throw new NotFoundException('گروه کاری یافت نشد.');
    const isManager = isProjectGroupManagerRole(userRole);
    if (group.productionOrderId) {
      if (!isManager) {
        throw new ForbiddenException('فقط مدیر سیستم می‌تواند گروه پروژه را حذف کند.');
      }
      const membership = await this.prisma.chatGroupMember.findUnique({
        where: { groupId_userId: { groupId, userId } },
        select: { groupId: true },
      });
      if (!membership) {
        throw new ForbiddenException('فقط مدیر عضو گروه پروژه می‌تواند آن را حذف کند.');
      }
    } else if (group.createdById !== userId) {
      if (!isManager) {
        throw new ForbiddenException('فقط سازندهٔ گروه یا مدیر عضو می‌تواند آن را حذف کند.');
      }
      const membership = await this.prisma.chatGroupMember.findUnique({
        where: { groupId_userId: { groupId, userId } },
        select: { groupId: true },
      });
      if (!membership) {
        throw new ForbiddenException('فقط سازندهٔ گروه یا مدیر عضو می‌تواند آن را حذف کند.');
      }
    }
    const channelId = `${GROUP_CHANNEL_PREFIX}${groupId}`;
    const existingMembers = await this.prisma.chatGroupMember.findMany({
      where: { groupId },
      select: { userId: true },
    });
    const affectedUserIds = [
      ...new Set([
        userId,
        group.createdById,
        ...existingMembers.map((m) => m.userId),
      ]),
    ];
    await this.prisma.$transaction([
      this.prisma.internalMessage.deleteMany({ where: { channelId } }),
      this.prisma.chatReadState.deleteMany({ where: { channelId } }),
      this.prisma.chatGroup.delete({ where: { id: groupId } }),
    ]);
    await this.writeChatAudit(userId, 'CHAT_GROUP_DELETED', 'ChatGroup', groupId, {
      channelId,
      productionOrderId: group.productionOrderId,
    });
    this.events?.sendToUsers(affectedUserIds, {
      type: 'chat.message',
      channelId,
    });
    this.invalidateSidebarCache();
    return { success: true };
  }

  /** خروج عضو از گروه؛ سازنده باید گروه را حذف کند. */
  async leaveChatGroup(userId: string, groupId: string) {
    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      select: { id: true, createdById: true },
    });
    if (!group) throw new NotFoundException('گروه کاری یافت نشد.');
    if (group.createdById === userId) {
      throw new BadRequestException('سازندهٔ گروه نمی‌تواند خارج شود؛ گروه را حذف کنید.');
    }
    await this.prisma.chatGroupMember.delete({
      where: { groupId_userId: { groupId, userId } },
    });
    await this.writeChatAudit(userId, 'CHAT_GROUP_MEMBER_LEFT', 'ChatGroup', groupId, {
      userId,
    });
    return { success: true };
  }

  /**
   * شناسه‌های اعضای معتبر و فعال؛ سازنده/اعضای فعلیِ غیرفعال در ویرایش گروه مسدود نمی‌شوند (STAB-55)،
   * اما هر عضو جدید اضافه‌شده حتماً باید کاربر فعال باشد.
   */
  private async validMemberIds(
    userId: string,
    ids?: string[],
    allowedExistingIds?: Set<string>,
  ) {
    const unique = [...new Set([userId, ...(ids ?? []).map((s) => String(s).trim()).filter(Boolean)])];
    const mustBeActive = allowedExistingIds
      ? unique.filter((id) => !allowedExistingIds.has(id))
      : unique;
    const mayBeExistingInactive = allowedExistingIds
      ? unique.filter((id) => allowedExistingIds.has(id))
      : [];

    if (mustBeActive.length > 0) {
      const activeUsers = await this.prisma.user.findMany({
        where: { id: { in: mustBeActive }, isActive: true },
        select: { id: true },
      });
      if (activeUsers.length !== mustBeActive.length) {
        throw new BadRequestException('یک یا چند عضو انتخاب‌شده معتبر یا فعال نیستند.');
      }
    }
    if (mayBeExistingInactive.length > 0) {
      const existingUsers = await this.prisma.user.findMany({
        where: { id: { in: mayBeExistingInactive } },
        select: { id: true },
      });
      if (existingUsers.length !== mayBeExistingInactive.length) {
        throw new BadRequestException('یک یا چند عضو قبلی گروه در سیستم یافت نشدند.');
      }
    }
    return unique;
  }

  // ─────────────────────────── گروه خودکار پروژه هنگام ورود به خط تولید ───────────────────────────

  /**
   * استخراج دقیق شناسه‌های کاربران درگیر در یک سفارش تولید:
   * مسئولین و اعضای تیم ایستگاه‌های مسیر، همکاران مشارکت‌کننده، اپراتورهای جلسات کاری،
   * مسئولان قرار ملاقات‌های مرتبط، مأمور جمع‌آوری یراق، نصاب مرتبط و صادرکننده مجوز.
   */
  async resolveOrderInvolvedUserIds(
    orderId: string,
    options?: { actorUserId?: string | null; extraMemberIds?: string[] },
  ): Promise<string[]> {
    const order = await this.prisma.productionOrder?.findUnique({
      where: { id: orderId },
      select: {
        id: true,
        customRoute: true,
        assignedInstaller: true,
        installerPhone: true,
        operations: {
          select: {
            workstation: {
              select: {
                id: true,
                code: true,
                assignedUserId: true,
                assignedUserName: true,
              },
            },
          },
        },
        stationCollaborators: {
          select: { userId: true },
        },
        workSessions: {
          where: { operatorUserId: { not: null } },
          select: { operatorUserId: true },
        },
        appointments: {
          select: {
            responsibleUserId: true,
            nextFollowUpOwnerId: true,
            participants: { select: { userId: true, employee: { select: { userId: true } } } },
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('سفارش تولید یافت نشد.');
    }

    const candidateIds = new Set<string>();
    const addCandidate = (id?: string | null) => {
      const trimmed = String(id ?? '').trim();
      if (trimmed) candidateIds.add(trimmed);
    };

    addCandidate(options?.actorUserId);
    for (const extra of options?.extraMemberIds ?? []) {
      addCandidate(extra);
    }
    for (const c of order.stationCollaborators ?? []) {
      addCandidate(c.userId);
    }
    for (const s of order.workSessions ?? []) {
      addCandidate(s.operatorUserId);
    }
    for (const appt of order.appointments ?? []) {
      addCandidate(appt.responsibleUserId);
      addCandidate(appt.nextFollowUpOwnerId);
      for (const p of appt.participants ?? []) {
        addCandidate(p.userId);
        addCandidate(p.employee?.userId);
      }
    }

    const routeCodes = [
      ...(order.customRoute ?? []),
      ...(order.operations ?? []).map((op) => op.workstation?.code).filter(Boolean),
    ];
    const stationAliases = normalizeStationAliasSet(routeCodes);
    const matchedStations =
      stationAliases.length && typeof this.prisma.workstation?.findMany === 'function'
        ? await this.prisma.workstation.findMany({
            where: { isActive: true, code: { in: stationAliases } },
            select: {
              id: true,
              code: true,
              name: true,
              assignedUserId: true,
              assignedUserName: true,
            },
          })
        : [];

    const stationMap = new Map<string, any>();
    for (const ws of matchedStations) {
      stationMap.set(ws.id, ws);
    }
    for (const op of order.operations ?? []) {
      if (op.workstation?.id && !stationMap.has(op.workstation.id)) {
        stationMap.set(op.workstation.id, op.workstation);
      }
    }

    let rosters = new Map<string, ReturnType<typeof resolveEffectiveWorkstationTeamMembers>>();
    try {
      rosters = await loadAllWorkstationTeamRosters(this.prisma as any);
    } catch {
      rosters = new Map();
    }

    for (const ws of stationMap.values()) {
      addCandidate(ws.assignedUserId);
      const roster = rosters.get(normalizeStationCode(ws.code));
      const members = resolveEffectiveWorkstationTeamMembers(ws, roster);
      for (const member of members) {
        if (member.isActive !== false) {
          addCandidate(member.userId);
        }
      }
    }

    if (typeof (this.prisma as any).workTask?.findUnique === 'function') {
      const pickTask = await (this.prisma as any).workTask.findUnique({
        where: { idempotencyKey: `wood-hw-pick:${orderId}` },
        select: {
          requestedById: true,
          assignedToId: true,
          assignees: { select: { userId: true } },
        },
      });
      if (pickTask) {
        addCandidate(pickTask.requestedById);
        addCandidate(pickTask.assignedToId);
        for (const a of pickTask.assignees ?? []) {
          addCandidate(a.userId);
        }
      }
    }

    const installerPhoneDigits = normalizeLatinDigits(order.installerPhone || '').replace(/\D/g, '');
    if (installerPhoneDigits.length >= 10 && typeof (this.prisma as any).employee?.findMany === 'function') {
      const phoneTail = installerPhoneDigits.slice(-10);
      const employees = await (this.prisma as any).employee.findMany({
        where: { isActive: true, userId: { not: null } },
        select: { userId: true, mobile: true },
      });
      for (const emp of employees ?? []) {
        const empDigits = normalizeLatinDigits(emp.mobile || '').replace(/\D/g, '');
        if (empDigits.length >= 10 && empDigits.slice(-10) === phoneTail) {
          addCandidate(emp.userId);
        }
      }
    } else if (order.assignedInstaller?.trim() && typeof this.prisma.user?.findMany === 'function') {
      const exactMatches = await this.prisma.user.findMany({
        where: { isActive: true, fullName: order.assignedInstaller.trim() },
        select: { id: true },
        take: 2,
      });
      if (exactMatches.length === 1) {
        addCandidate(exactMatches[0].id);
      }
    }

    const candidateList = Array.from(candidateIds);
    const activeUsers = candidateList.length
      ? await this.prisma.user.findMany({
          where: { id: { in: candidateList }, isActive: true },
          select: { id: true, role: true },
        })
      : [];

    if (activeUsers.length > 0) {
      return activeUsers.map((u) => u.id);
    }

    const fallbackManager =
      typeof this.prisma.user?.findFirst === 'function'
        ? await this.prisma.user.findFirst({
            where: { isActive: true, role: { in: ['ADMIN', 'MANAGER'] } },
            orderBy: { createdAt: 'asc' },
            select: { id: true },
          })
        : null;
    return fallbackManager ? [fallbackManager.id] : [];
  }

  private async notifyProjectGroupAddedMembers(
    groupId: string,
    groupName: string,
    orderCode: string,
    userIds: string[],
  ) {
    if (!userIds.length) return;
    const channelId = `${GROUP_CHANNEL_PREFIX}${groupId}`;
    if (typeof this.prisma.staffNotification?.createMany === 'function') {
      await this.prisma.staffNotification.createMany({
        skipDuplicates: true,
        data: userIds.map((recipientId) => ({
          id: `order-proj-grp:${groupId}:${recipientId}`,
          recipientId,
          type: 'INFO',
          title: `گروه پروژه ایجاد شد: ${groupName}`,
          message: `اطلاعات کامل پروژه ${orderCode} در گروه اختصاصی پروژه ثبت شد.`,
          linkUrl: `/admin/chat?channel=${channelId}`,
        })),
      });
    }
    this.events?.sendToUsers(userIds, {
      type: 'notification.created',
    });
  }

  /**
   * ساخت خودکار و idempotent گروه پروژه هنگام ورود سفارش به خط تولید
   * همراه با درج پیام اطلاعات پروژه و ارجاع زنده به سفارش.
   */
  async ensureOrderProjectGroup(
    orderId: string,
    options?: { actorUserId?: string | null; extraMemberIds?: string[]; postUpdateOnSync?: boolean },
  ): Promise<{
    id: string;
    channelId: string;
    name: string;
    memberCount: number;
    created: boolean;
  }> {
    const existing = await this.prisma.chatGroup.findUnique({
      where: { productionOrderId: orderId },
      include: { members: { select: { userId: true } } },
    });

    const involvedUserIds = await this.resolveOrderInvolvedUserIds(orderId, options);

    if (existing) {
      const existingSet = new Set(existing.members.map((m) => m.userId));
      const missingUserIds = involvedUserIds.filter((id) => !existingSet.has(id));
      if (missingUserIds.length > 0) {
        await this.prisma.chatGroupMember.createMany({
          data: missingUserIds.map((userId) => ({ groupId: existing.id, userId })),
          skipDuplicates: true,
        });
        const orderRow = await this.prisma.productionOrder.findUnique({
          where: { id: orderId },
          select: { code: true },
        });
        await this.notifyProjectGroupAddedMembers(
          existing.id,
          existing.name,
          orderRow?.code || '',
          missingUserIds,
        );
        this.events?.sendToUsers(missingUserIds, {
          type: 'chat.message',
          channelId: `${GROUP_CHANNEL_PREFIX}${existing.id}`,
        });
        this.invalidateSidebarCache();
      }
      return {
        id: existing.id,
        channelId: `${GROUP_CHANNEL_PREFIX}${existing.id}`,
        name: existing.name,
        memberCount: existingSet.size + missingUserIds.length,
        created: false,
      };
    }

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: orderId },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        cuttingListItems: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            partName: true,
            materialType: true,
            lengthMm: true,
            widthMm: true,
            thicknessMm: true,
            quantity: true,
            edgeL1: true,
            edgeL2: true,
            edgeW1: true,
            edgeW2: true,
            currentStationCode: true,
            status: true,
            designSnapshot: true,
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('سفارش تولید یافت نشد.');
    }

    const activeUsers = involvedUserIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: involvedUserIds }, isActive: true },
          select: { id: true, role: true },
        })
      : [];
    const activeIds = activeUsers.map((u) => u.id);
    const managerUser = activeUsers.find((u) => isProjectGroupManagerRole(u.role));
    const creatorId =
      managerUser?.id ||
      (options?.actorUserId && activeIds.includes(options.actorUserId)
        ? options.actorUserId
        : activeIds[0]);

    if (!creatorId) {
      throw new BadRequestException('کاربر فعالی برای ایجاد گروه پروژه یافت نشد.');
    }

    const groupName = buildOrderChatGroupName(order);
    const groupDescription = buildOrderChatGroupDescription(order);

    let createdGroup: { id: string; name: string };
    try {
      createdGroup = await this.prisma.chatGroup.create({
        data: {
          name: groupName,
          description: groupDescription,
          icon: PROJECT_GROUP_ICON,
          createdById: creatorId,
          productionOrderId: order.id,
          members: {
            create: activeIds.map((userId) => ({ userId })),
          },
        },
        select: { id: true, name: true },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        return this.ensureOrderProjectGroup(orderId, options);
      }
      throw err;
    }

    const routeAliases = normalizeStationAliasSet(order.customRoute);
    const workstations =
      routeAliases.length && typeof this.prisma.workstation?.findMany === 'function'
        ? await this.prisma.workstation.findMany({
            where: { isActive: true, code: { in: routeAliases } },
            select: { code: true, name: true },
          })
        : [];
    const stationNameByNorm = new Map(
      workstations.map((w) => [normalizeStationCode(w.code), w.name]),
    );
    const routeNames = (order.customRoute ?? []).map((code) =>
      resolveStationDisplayName(code, stationNameByNorm.get(normalizeStationCode(code))),
    );

    const profiles =
      typeof (this.prisma as any).woodOrderProfile?.findMany === 'function'
        ? await (this.prisma as any).woodOrderProfile.findMany({
            where: { productionOrderId: order.id },
            orderBy: { createdAt: 'asc' },
            select: { itemType: true, title: true, dimensions: true, quantity: true, unit: true },
          })
        : [];

    const cuttingItems = order.cuttingListItems ?? [];
    let totalPieces = 0;
    let cncCount = 0;
    let edgeBandedCount = 0;
    const materialSet = new Set<string>();
    for (const item of cuttingItems) {
      const qty = Math.max(1, Number(item.quantity) || 1);
      totalPieces += qty;
      if (item.materialType?.trim()) materialSet.add(item.materialType.trim());
      const resolved = resolvePieceRoute(order.customRoute, item);
      if (resolved.cnc.requiresCnc) cncCount += 1;
      if (resolved.hasEdgeBanding) edgeBandedCount += 1;
    }
    if ((order.lastPieceNumber ?? 0) > totalPieces) {
      totalPieces = order.lastPieceNumber;
    }

    const briefContent = formatProjectBriefMessage({
      code: order.code,
      projectTitle: order.projectTitle,
      productName: order.product?.name,
      targetQuantity: order.targetQuantity,
      priority: order.priority,
      dueDate: order.dueDate,
      estimatedCompletionDate: order.estimatedCompletionDate,
      customerType: order.customerType,
      customerName: order.customerName,
      endClientName: order.endClientName,
      hardwareScope: order.hardwareScope,
      requiredServices: order.requiredServices,
      routeNames,
      totalRows: cuttingItems.length,
      totalPieces,
      cncCount,
      edgeBandedCount,
      profiles,
      notes: order.notes,
    });

    const channelId = `${GROUP_CHANNEL_PREFIX}${createdGroup.id}`;
    const orderRef = this.buildReferenceFromProductionOrder(order);
    const welcomeMsg = await this.prisma.internalMessage.create({
      data: {
        senderId: creatorId,
        recipientId: null,
        channelId,
        content: briefContent,
        attachments: [orderRef as any],
      },
      select: { id: true },
    });

    await this.notifyProjectGroupAddedMembers(
      createdGroup.id,
      createdGroup.name,
      order.code,
      activeIds,
    );
    this.events?.sendToUsers(activeIds, {
      type: 'chat.message',
      channelId,
      messageId: welcomeMsg.id,
    });
    this.invalidateSidebarCache();

    return {
      id: createdGroup.id,
      channelId,
      name: createdGroup.name,
      memberCount: activeIds.length,
      created: true,
    };
  }

  /**
   * همگام‌سازی اعضای جدید با گروه پروژه موجود (در صورت ثبت همکار جدید یا تغییر مسیر).
   * اگر سفارش هنوز گروه پروژه نداشته باشد، گروهی ساخته نمی‌شود.
   */
  async syncOrderProjectGroupMembers(
    orderId: string,
    userIds: string[],
    note?: string,
    actorUserId?: string | null,
  ) {
    if (typeof this.prisma.chatGroup?.findUnique !== 'function') return null;
    const group = await this.prisma.chatGroup.findUnique({
      where: { productionOrderId: orderId },
      include: {
        members: { select: { userId: true } },
        productionOrder: { select: { code: true } },
      },
    });
    if (!group) return null;

    const cleanIds = [...new Set((userIds ?? []).map((id) => String(id ?? '').trim()).filter(Boolean))];
    const activeUsers = cleanIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: cleanIds }, isActive: true },
          select: { id: true },
        })
      : [];
    const activeSet = new Set(activeUsers.map((u) => u.id));
    const existingSet = new Set(group.members.map((m) => m.userId));
    const missing = [...activeSet].filter((id) => !existingSet.has(id));

    if (missing.length > 0) {
      await this.prisma.chatGroupMember.createMany({
        data: missing.map((userId) => ({ groupId: group.id, userId })),
        skipDuplicates: true,
      });
      await this.notifyProjectGroupAddedMembers(
        group.id,
        group.name,
        group.productionOrder?.code || '',
        missing,
      );
    }

    const channelId = `${GROUP_CHANNEL_PREFIX}${group.id}`;
    let messageId: string | undefined;
    if (note?.trim()) {
      const senderId =
        actorUserId && (existingSet.has(actorUserId) || activeSet.has(actorUserId))
          ? actorUserId
          : group.createdById;
      const msg = await this.prisma.internalMessage.create({
        data: {
          senderId,
          recipientId: null,
          channelId,
          content: note.trim(),
        },
        select: { id: true },
      });
      messageId = msg.id;
    }

    if (missing.length > 0 || messageId) {
      const allMemberIds = [...new Set([...existingSet, ...missing])];
      this.events?.sendToUsers(allMemberIds, {
        type: 'chat.message',
        channelId,
        ...(messageId ? { messageId } : {}),
      });
      this.invalidateSidebarCache();
    }

    return {
      id: group.id,
      channelId,
      addedCount: missing.length,
    };
  }

  /** بررسی وجود گروه پروژه برای یک سفارش و عضویت کاربر جاری در آن. */
  async getChatGroupByOrderForUser(userId: string, orderId: string) {
    const group = await this.prisma.chatGroup.findFirst({
      where: {
        productionOrderId: orderId,
        members: { some: { userId } },
      },
      select: {
        id: true,
        name: true,
        _count: { select: { members: true } },
      },
    });
    if (!group) return null;
    return {
      id: group.id,
      channelId: `${GROUP_CHANNEL_PREFIX}${group.id}`,
      name: group.name,
      memberCount: group._count.members,
    };
  }

  /**
   * بازکردن یا ساختن گروه پروژه یک سفارش از تبلت ایستگاه / صفحه سفارش برای کاربر مجاز کارگاه.
   * کاربر خارج از دامنه کارگاه یا سفارش مجاز به عضویت خودکار نیست.
   */
  async openOrderProjectChatGroup(
    userId: string,
    orderId: string,
    actor?: Partial<ChatActor>,
  ) {
    const resolvedActor = await this.resolveChatActor(userId, actor);
    const canAccess = Boolean(this.getReferenceAccessLevel(resolvedActor, 'production_order'));
    if (!canAccess) {
      throw new ForbiddenException('مجوز دسترسی به گفتگوی سفارش‌های کارگاه را ندارید.');
    }
    return this.ensureOrderProjectGroup(orderId, {
      actorUserId: userId,
      extraMemberIds: [userId],
    });
  }

  /**
   * پرونده زنده و غیرمحرمانه پروژه برای نمایش داخل پنل «اطلاعات پروژه» گروه.
   * فقط اعضای همان گروه مجاز به مشاهده هستند؛ هیچ مبلغ مالی، فاکتور یا مقدار متریال مصرفی ارسال نمی‌شود
   * و شماره تماس مشتری منحصراً برای مدیریت (ADMIN / MANAGER) قابل رؤیت است.
   */
  async getProjectGroupInfo(userId: string, groupId: string, userRole?: string) {
    const membership = await this.prisma.chatGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { groupId: true },
    });
    if (!membership) {
      throw new NotFoundException('گروه کاری یافت نشد یا شما عضو آن نیستید.');
    }

    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      include: {
        members: {
          orderBy: { joinedAt: 'asc' },
          include: {
            user: {
              select: {
                id: true,
                fullName: true,
                username: true,
                role: true,
                avatarAssetId: true,
                employee: { select: { jobTitle: true } },
              },
            },
          },
        },
      },
    });
    if (!group || !group.productionOrderId) {
      throw new NotFoundException('این گروه به سفارشی متصل نیست.');
    }

    let resolvedRole = userRole ?? group.members.find((m) => m.user.id === userId)?.user.role ?? null;
    if (!resolvedRole && typeof this.prisma.user?.findUnique === 'function') {
      const dbUser = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      resolvedRole = dbUser?.role ?? null;
    }
    const isManager = isProjectGroupManagerRole(resolvedRole);
    const settings = normalizeProjectGroupSettings((group as any).projectSettings);

    const order = await this.prisma.productionOrder.findUnique({
      where: { id: group.productionOrderId },
      select: {
        id: true,
        code: true,
        projectTitle: true,
        targetQuantity: true,
        lastPieceNumber: true,
        status: true,
        currentStage: true,
        progressPercent: true,
        priority: true,
        startDate: true,
        dueDate: true,
        estimatedCompletionDate: true,
        isDelayed: true,
        isPaused: true,
        pauseReason: true,
        customerType: true,
        customerName: true,
        customerPhone: true,
        endClientName: true,
        deliveryDestination: true,
        deliveryAddress: true,
        hardwareScope: true,
        requiredServices: true,
        customRoute: true,
        assignedInstaller: true,
        installerPhone: true,
        notes: true,
        product: { select: { id: true, name: true, sku: true } },
        cuttingListItems: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            partName: true,
            materialType: true,
            lengthMm: true,
            widthMm: true,
            thicknessMm: true,
            quantity: true,
            edgeL1: true,
            edgeL2: true,
            edgeW1: true,
            edgeW2: true,
            currentStationCode: true,
            status: true,
            designSnapshot: true,
          },
        },
        stageUpdates: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            stationCode: true,
            title: true,
            notes: true,
            photos: true,
            operatorName: true,
            createdAt: true,
          },
        },
        posts: {
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            title: true,
            description: true,
            installerName: true,
            category: true,
            photos: true,
            createdAt: true,
          },
        },
        stationCollaborators: {
          orderBy: [{ status: 'asc' }, { role: 'desc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            stationCode: true,
            userId: true,
            operatorName: true,
            role: true,
            status: true,
          },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('سفارش متصل به این گروه یافت نشد.');
    }

    const routeAliases = normalizeStationAliasSet(order.customRoute);
    const workstations =
      routeAliases.length && typeof this.prisma.workstation?.findMany === 'function'
        ? await this.prisma.workstation.findMany({
            where: { isActive: true, code: { in: routeAliases } },
            select: { code: true, name: true, assignedUserName: true },
          })
        : [];
    const stationByNorm = new Map(
      workstations.map((w) => [normalizeStationCode(w.code), w]),
    );

    const currentNorm = normalizeStationCode(order.currentStage);
    const normalizedRoute = (order.customRoute ?? []).map((c) => normalizeStationCode(c));
    const currentIdx = normalizedRoute.indexOf(currentNorm);
    const route = settings.showProductionProgress
      ? (order.customRoute ?? []).map((code, idx) => {
          const norm = normalizeStationCode(code);
          const ws = stationByNorm.get(norm);
          return {
            stationCode: norm || code,
            stationName: resolveStationDisplayName(code, ws?.name),
            isCurrent: order.status !== 'COMPLETED' && norm === currentNorm,
            isCompleted: order.status === 'COMPLETED' || (currentIdx !== -1 && idx < currentIdx),
            assignedUserName: ws?.assignedUserName ?? null,
          };
        })
      : [];

    const profiles =
      settings.showMeasurements &&
      typeof (this.prisma as any).woodOrderProfile?.findMany === 'function'
        ? await (this.prisma as any).woodOrderProfile.findMany({
            where: { productionOrderId: order.id },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              itemType: true,
              title: true,
              dimensions: true,
              quantity: true,
              unit: true,
              status: true,
              notes: true,
            },
          })
        : [];

    let totalPieces = 0;
    let cncCount = 0;
    let edgeBandedCount = 0;
    const cuttingItems = settings.showMeasurements
      ? (order.cuttingListItems ?? []).map((item) => {
          const qty = Math.max(1, Number(item.quantity) || 1);
          totalPieces += qty;
          const resolved = resolvePieceRoute(order.customRoute, item);
          if (resolved.cnc.requiresCnc) cncCount += 1;
          if (resolved.hasEdgeBanding) edgeBandedCount += 1;
          const edges = [item.edgeL1, item.edgeL2, item.edgeW1, item.edgeW2].filter(
            (e) =>
              e &&
              String(e).trim() &&
              !['none', '0', '-', 'ندارد'].includes(String(e).trim().toLowerCase()),
          );
          return {
            id: item.id,
            partName: item.partName,
            materialType: item.materialType,
            dimensions: `${item.lengthMm}×${item.widthMm}`,
            thicknessMm: item.thicknessMm,
            quantity: qty,
            edgeBanding: edges.length ? edges.join(' / ') : null,
            requiresCnc: resolved.cnc.requiresCnc,
            currentStationCode: item.currentStationCode,
            status: item.status,
          };
        })
      : [];
    if (settings.showMeasurements && (order.lastPieceNumber ?? 0) > totalPieces) {
      totalPieces = order.lastPieceNumber;
    }

    const rawGroupAssets: any[] =
      typeof (this.prisma as any).projectGroupAsset?.findMany === 'function'
        ? await (this.prisma as any).projectGroupAsset.findMany({
            where: { groupId },
            orderBy: { createdAt: 'desc' },
            include: {
              createdBy: { select: { id: true, fullName: true, role: true } },
            },
          })
        : [];

    const sanitizedUpdates = (order.stageUpdates ?? []).map((u) =>
      sanitizeStageUpdateForProjectGroup(u),
    );

    const customMeasurements = settings.showMeasurements
      ? rawGroupAssets
          .filter((a) => a.kind === 'MEASUREMENT')
          .map((a) => ({
            id: a.id,
            title: a.title,
            dimensions: a.dimensions ?? null,
            notes: a.notes ?? null,
            attachmentUrl: a.attachmentUrl ?? null,
            fileName: a.fileName ?? null,
            mimeType: a.mimeType ?? null,
            createdByName: a.createdBy?.fullName ?? null,
            createdAt: a.createdAt,
            canDelete: isManager,
          }))
      : [];

    const groupPhotoItems = settings.showProjectPhotos
      ? rawGroupAssets
          .filter((a) => a.kind === 'PHOTO' && a.attachmentUrl)
          .map((a) => ({
            id: `asset:${a.id}`,
            assetId: a.id,
            source: 'GROUP' as const,
            title: a.title,
            notes: a.notes ?? null,
            url: String(a.attachmentUrl),
            stationCode: null as string | null,
            uploaderName: a.createdBy?.fullName ?? null,
            createdAt: a.createdAt,
            canDelete: isManager,
          }))
      : [];

    const stagePhotoItems = settings.showProjectPhotos
      ? sanitizedUpdates.flatMap((u) =>
          u.photos.map((url, idx) => ({
            id: `stage:${u.id}:${idx}`,
            assetId: null as string | null,
            source: 'STAGE' as const,
            title: u.title,
            notes: u.notes,
            url,
            stationCode: u.stationCode,
            uploaderName: u.operatorName,
            createdAt: u.createdAt,
            canDelete: false,
          })),
        )
      : [];

    const postPhotoItems = settings.showProjectPhotos
      ? ((order as any).posts ?? []).flatMap((p: any) =>
          (Array.isArray(p.photos) ? p.photos : [])
            .filter((url: unknown) => typeof url === 'string' && url.trim())
            .map((url: string, idx: number) => ({
              id: `post:${p.id}:${idx}`,
              assetId: null as string | null,
              source: 'POST' as const,
              title: p.title,
              notes: p.description ?? null,
              url,
              stationCode: p.category ?? null,
              uploaderName: p.installerName ?? null,
              createdAt: p.createdAt,
              canDelete: false,
            })),
        )
      : [];

    return {
      group: {
        id: group.id,
        channelId: `${GROUP_CHANNEL_PREFIX}${group.id}`,
        name: group.name,
        memberCount: group.members.length,
        members: group.members.map((m) => ({
          id: m.user.id,
          fullName: m.user.fullName,
          username: m.user.username,
          role: m.user.role,
          jobTitle: m.user.employee?.jobTitle ?? null,
          avatarAssetId: m.user.avatarAssetId ?? null,
        })),
      },
      viewer: {
        isManager,
        canManage: isManager,
        canUploadAssets: isManager || settings.allowMemberUploads,
      },
      settings,
      order: {
        id: order.id,
        code: order.code,
        projectTitle: order.projectTitle,
        productName: order.product?.name ?? null,
        targetQuantity: order.targetQuantity,
        status: order.status,
        currentStage: order.currentStage,
        progressPercent: order.progressPercent,
        priority: order.priority,
        startDate: order.startDate,
        dueDate: order.dueDate,
        estimatedCompletionDate: order.estimatedCompletionDate,
        isDelayed: order.isDelayed,
        isPaused: order.isPaused,
        pauseReason: order.pauseReason,
        customerType: order.customerType,
        customerName: settings.showCustomerName ? order.customerName : null,
        customerPhone:
          isManager && settings.showCustomerPhoneToManagers ? order.customerPhone : null,
        endClientName: settings.showCustomerName ? order.endClientName : null,
        deliveryDestination: settings.showDeliveryInfo ? order.deliveryDestination : null,
        deliveryAddress: settings.showDeliveryInfo ? order.deliveryAddress : null,
        hardwareScope: order.hardwareScope,
        requiredServices: order.requiredServices ?? [],
        assignedInstaller: settings.showDeliveryInfo ? order.assignedInstaller : null,
        installerPhone:
          settings.showDeliveryInfo && isManager ? order.installerPhone : null,
        notes: settings.showOrderNotes ? order.notes : null,
      },
      route,
      cuttingList: {
        totalRows: cuttingItems.length,
        totalPieces,
        cncCount,
        edgeBandedCount,
        items: cuttingItems,
      },
      profiles,
      measurements: customMeasurements,
      photos: [...groupPhotoItems, ...stagePhotoItems, ...postPhotoItems],
      collaborators: order.stationCollaborators ?? [],
      recentUpdates: settings.showProductionProgress ? sanitizedUpdates : [],
    };
  }

  /**
   * به‌روزرسانی تنظیمات نمایش و مجوزهای گروه پروژه — فقط برای مدیریت (ADMIN / MANAGER).
   */
  async updateProjectGroupSettings(
    userId: string,
    groupId: string,
    dto: UpdateProjectGroupSettingsDto,
    userRole?: string,
  ) {
    const resolvedRole =
      userRole ??
      (typeof this.prisma.user?.findUnique === 'function'
        ? (
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { role: true },
            })
          )?.role
        : null);
    if (!isProjectGroupManagerRole(resolvedRole)) {
      throw new ForbiddenException('فقط مدیر سیستم مجاز به مدیریت تنظیمات گروه پروژه است.');
    }

    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        productionOrderId: true,
        projectSettings: true,
        members: { select: { userId: true } },
      },
    });
    if (!group || !group.productionOrderId) {
      throw new NotFoundException('گروه پروژه یافت نشد.');
    }
    const isMember = group.members.some((m) => m.userId === userId);
    if (!isMember) {
      throw new ForbiddenException('فقط مدیر عضو گروه می‌تواند تنظیمات گروه پروژه را تغییر دهد.');
    }

    const current = normalizeProjectGroupSettings(group.projectSettings);
    const nextSettings = normalizeProjectGroupSettings({
      ...current,
      ...(dto.showProductionProgress !== undefined
        ? { showProductionProgress: dto.showProductionProgress }
        : {}),
      ...(dto.showMeasurements !== undefined ? { showMeasurements: dto.showMeasurements } : {}),
      ...(dto.showProjectPhotos !== undefined
        ? { showProjectPhotos: dto.showProjectPhotos }
        : {}),
      ...(dto.showOrderNotes !== undefined ? { showOrderNotes: dto.showOrderNotes } : {}),
      ...(dto.showCustomerName !== undefined ? { showCustomerName: dto.showCustomerName } : {}),
      ...(dto.showCustomerPhoneToManagers !== undefined
        ? { showCustomerPhoneToManagers: dto.showCustomerPhoneToManagers }
        : {}),
      ...(dto.showDeliveryInfo !== undefined ? { showDeliveryInfo: dto.showDeliveryInfo } : {}),
      ...(dto.allowMemberUploads !== undefined
        ? { allowMemberUploads: dto.allowMemberUploads }
        : {}),
    });

    await this.prisma.chatGroup.update({
      where: { id: groupId },
      data: { projectSettings: nextSettings as any },
    });

    await this.writeChatAudit(
      userId,
      'PROJECT_GROUP_SETTINGS_UPDATED',
      'ChatGroup',
      groupId,
      nextSettings as any,
      current as any,
    );

    const memberIds = group.members.map((m) => m.userId);
    this.events?.sendToUsers(memberIds, {
      type: 'chat.message',
      channelId: `${GROUP_CHANNEL_PREFIX}${groupId}`,
    });

    return { groupId, settings: nextSettings };
  }

  /**
   * افزودن عکس پروژه یا ردیف/فایل لیست اندازه به گروه پروژه.
   */
  async createProjectGroupAsset(
    userId: string,
    groupId: string,
    dto: CreateProjectGroupAssetDto,
    userRole?: string,
  ) {
    const membership = await this.prisma.chatGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { groupId: true },
    });
    if (!membership) {
      throw new NotFoundException('گروه کاری یافت نشد یا شما عضو آن نیستید.');
    }

    const group = await this.prisma.chatGroup.findUnique({
      where: { id: groupId },
      select: {
        id: true,
        productionOrderId: true,
        projectSettings: true,
        members: { select: { userId: true } },
      },
    });
    if (!group || !group.productionOrderId) {
      throw new NotFoundException('این گروه به سفارشی متصل نیست.');
    }

    const resolvedRole =
      userRole ??
      (typeof this.prisma.user?.findUnique === 'function'
        ? (
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { role: true },
            })
          )?.role
        : null);
    const isManager = isProjectGroupManagerRole(resolvedRole);
    const settings = normalizeProjectGroupSettings(group.projectSettings);
    if (!isManager && !settings.allowMemberUploads) {
      throw new ForbiddenException('افزودن عکس یا لیست اندازه در این گروه فقط توسط مدیر مجاز است.');
    }

    const trimmedUrl = dto.attachmentUrl?.trim() || '';
    let attachmentId: string | null = null;
    let attachmentUrl: string | null = null;
    let fileName: string | null = null;
    let mimeType: string | null = null;

    if (trimmedUrl) {
      const lower = trimmedUrl.toLowerCase();
      if (
        lower.startsWith('data:') ||
        lower.startsWith('blob:') ||
        lower.startsWith('javascript:') ||
        lower.startsWith('vbscript:')
      ) {
        throw new BadRequestException(
          'ارسال فایل به‌صورت data/blob مجاز نیست؛ فایل را ابتدا آپلود کنید.',
        );
      }
      const parsedId = chatAttachmentIdFromUrl(trimmedUrl);
      if (!parsedId) {
        throw new BadRequestException('آدرس فایل پیوست معتبر نیست.');
      }
      const stored = await this.prisma.chatAttachment.findFirst({
        where: { id: parsedId, uploaderId: userId },
        select: { id: true, kind: true, fileName: true, mimeType: true },
      });
      if (!stored) {
        throw new BadRequestException('فایل پیوست یافت نشد یا متعلق به شما نیست.');
      }
      if (dto.kind === 'PHOTO' && stored.kind !== 'image') {
        throw new BadRequestException('برای بخش عکس‌های پروژه فقط فایل تصویر مجاز است.');
      }
      attachmentId = stored.id;
      attachmentUrl = `/notifications/messages/attachments/${stored.id}`;
      fileName = stored.fileName;
      mimeType = stored.mimeType;
    } else if (dto.kind === 'PHOTO') {
      throw new BadRequestException('برای ثبت عکس پروژه، آپلود تصویر الزامی است.');
    }

    const created = await (this.prisma as any).projectGroupAsset.create({
      data: {
        groupId,
        kind: dto.kind,
        title: dto.title.trim(),
        dimensions: dto.dimensions?.trim() || null,
        notes: dto.notes?.trim() || null,
        attachmentId,
        attachmentUrl,
        fileName,
        mimeType,
        createdById: userId,
      },
      include: {
        createdBy: { select: { id: true, fullName: true } },
      },
    });

    await this.writeChatAudit(userId, 'PROJECT_GROUP_ASSET_ADDED', 'ProjectGroupAsset', created.id, {
      groupId,
      kind: created.kind,
      title: created.title,
    });

    const memberIds = group.members.map((m) => m.userId);
    this.events?.sendToUsers(memberIds, {
      type: 'chat.message',
      channelId: `${GROUP_CHANNEL_PREFIX}${groupId}`,
    });

    return {
      id: created.id,
      kind: created.kind,
      title: created.title,
      dimensions: created.dimensions,
      notes: created.notes,
      attachmentUrl: created.attachmentUrl,
      fileName: created.fileName,
      mimeType: created.mimeType,
      createdByName: created.createdBy?.fullName ?? null,
      createdAt: created.createdAt,
      canDelete: isManager,
    };
  }

  /**
   * حذف عکس یا ردیف اندازه ثبت‌شده در گروه پروژه — فقط برای مدیریت (ADMIN / MANAGER).
   */
  async deleteProjectGroupAsset(
    userId: string,
    groupId: string,
    assetId: string,
    userRole?: string,
  ) {
    const resolvedRole =
      userRole ??
      (typeof this.prisma.user?.findUnique === 'function'
        ? (
            await this.prisma.user.findUnique({
              where: { id: userId },
              select: { role: true },
            })
          )?.role
        : null);
    if (!isProjectGroupManagerRole(resolvedRole)) {
      throw new ForbiddenException('حذف عکس‌ها و اندازه‌های گروه پروژه فقط توسط مدیر مجاز است.');
    }

    const membership = await this.prisma.chatGroupMember.findUnique({
      where: { groupId_userId: { groupId, userId } },
      select: { groupId: true },
    });
    if (!membership) {
      throw new ForbiddenException('فقط مدیر عضو گروه می‌تواند آیتم‌های پروژه را حذف کند.');
    }

    const existing = await (this.prisma as any).projectGroupAsset.findFirst({
      where: { id: assetId, groupId },
      select: { id: true, kind: true, title: true },
    });
    if (!existing) {
      throw new NotFoundException('آیتم مورد نظر در این گروه پروژه یافت نشد.');
    }

    await (this.prisma as any).projectGroupAsset.delete({
      where: { id: assetId },
    });

    await this.writeChatAudit(userId, 'PROJECT_GROUP_ASSET_DELETED', 'ProjectGroupAsset', assetId, {
      groupId,
      kind: existing.kind,
      title: existing.title,
    });

    const members = await this.prisma.chatGroupMember.findMany({
      where: { groupId },
      select: { userId: true },
    });
    this.events?.sendToUsers(
      members.map((m) => m.userId),
      {
        type: 'chat.message',
        channelId: `${GROUP_CHANNEL_PREFIX}${groupId}`,
      },
    );

    return { success: true };
  }

  /**
   * نمای کلی خوانده‌نشده‌ها برای زنگولهٔ پیام‌رسان و نشانگرهای کنار کانال/همکار.
   *
   * کانال‌ها با کرسر `ChatReadState` شمرده می‌شوند و پیام‌های مستقیم با
   * `isRead`. پیام‌های خود کاربر هیچ‌وقت خوانده‌نشده حساب نمی‌شوند.
   * برای گروه‌ها مبنای خوانده‌نشده `joinedAt` عضو است، نه زمان ساخت حساب؛
   * وگرنه عضو تازه‌اضافه‌شده تمام تاریخچهٔ گروه را خوانده‌نشده می‌دید.
   */
  async getChatUnreadSummary(userId: string) {
    const [user, cursors, memberships] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { createdAt: true } }),
      this.prisma.chatReadState.findMany({
        where: { userId },
        select: { channelId: true, lastReadAt: true, mutedUntil: true },
      }),
      this.prisma.chatGroupMember.findMany({
        where: { userId },
        select: {
          joinedAt: true,
          group: { select: { id: true, name: true, icon: true, description: true } },
        },
      }),
    ]);

    const nowMs = Date.now();
    const cursorMap = new Map<string, Date>();
    const mutedMap = new Map<string, Date>();
    for (const c of cursors as Array<{ channelId: string; lastReadAt: Date; mutedUntil?: Date | null }>) {
      if (c.lastReadAt && c.lastReadAt.getTime() > 0) {
        cursorMap.set(c.channelId, c.lastReadAt);
      }
      if (c.mutedUntil && c.mutedUntil.getTime() > nowMs) {
        mutedMap.set(c.channelId, c.mutedUntil);
      }
    }
    const baseline = user?.createdAt ?? new Date(0);

    const groupChannels = memberships.map((m) => ({
      channelId: `${GROUP_CHANNEL_PREFIX}${m.group.id}`,
      name: m.group.name,
      icon: m.group.icon,
      description: m.group.description,
      since: cursorMap.get(`${GROUP_CHANNEL_PREFIX}${m.group.id}`) ?? m.joinedAt,
    }));
    const resolvedDefaults = await this.getDefaultChatChannels();
    const defaultChannels = resolvedDefaults.map((c) => ({
      channelId: c.id,
      name: c.name,
      icon: c.icon,
      description: c.description,
      since: cursorMap.get(c.id) ?? baseline,
    }));
    const channelMeta = [...defaultChannels, ...groupChannels];
    const channels = await Promise.all(
      channelMeta.map(async (meta) => {
        const last = await this.prisma.internalMessage.findFirst({
          where: { channelId: meta.channelId, recipientId: null },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            channelId: true,
            content: true,
            attachments: true,
            createdAt: true,
            senderId: true,
            sender: { select: { id: true, fullName: true } },
          },
        });
        const hasNewer = !!last && last.createdAt.getTime() > meta.since.getTime();
        const unread = hasNewer
          ? await this.prisma.internalMessage.count({
              where: {
                channelId: meta.channelId,
                recipientId: null,
                senderId: { not: userId },
                createdAt: { gt: meta.since },
              },
            })
          : 0;
        const mutedUntil = mutedMap.get(meta.channelId) ?? null;

        return {
          channelId: meta.channelId,
          kind: meta.channelId.startsWith(GROUP_CHANNEL_PREFIX) ? 'group' : 'default',
          name: meta.name,
          icon: meta.icon,
          description: meta.description,
          unread,
          isMuted: Boolean(mutedUntil),
          mutedUntil,
          lastMessage: last
            ? {
                id: last.id,
                content: last.content,
                createdAt: last.createdAt,
                senderId: last.senderId,
                senderName: last.sender?.fullName ?? null,
                hasAttachments: Array.isArray(last.attachments) && last.attachments.length > 0,
              }
            : null,
        };
      }),
    );

    const dmGroups = await this.prisma.internalMessage.groupBy({
      by: ['senderId'],
      where: { recipientId: userId, isRead: false },
      _count: { _all: true },
    });
    const senderIds = dmGroups.map((g) => g.senderId);
    const senders = senderIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: senderIds } },
          select: { id: true, fullName: true, username: true, role: true },
        })
      : [];

    const direct = dmGroups
      .map((g) => {
        const sender = senders.find((s) => s.id === g.senderId);
        const dmKey = this.canonicalDmKey(userId, g.senderId);
        const mutedUntil = mutedMap.get(dmKey) ?? null;
        return {
          userId: g.senderId,
          fullName: sender?.fullName ?? 'همکار',
          username: sender?.username ?? null,
          role: sender?.role ?? null,
          unread: g._count._all,
          isMuted: Boolean(mutedUntil),
          mutedUntil,
        };
      })
      .filter((d) => d.unread > 0)
      .sort((a, b) => b.unread - a.unread);

    const totalUnread =
      channels.reduce((sum, c) => sum + c.unread, 0) + direct.reduce((sum, d) => sum + d.unread, 0);

    const mutedConversations = Array.from(mutedMap.entries()).map(([conversationKey, mutedUntil]) => ({
      conversationKey,
      mutedUntil,
    }));

    return { totalUnread, channels, direct, mutedConversations };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // تنظیمات شخصی اعلان‌های کاربر (UserNotificationPreference)
  // ══════════════════════════════════════════════════════════════════════════

  async getPreferences(userId: string) {
    const existing = await this.prisma.userNotificationPreference.findUnique({
      where: { userId },
    });
    if (existing) return existing;

    return this.prisma.userNotificationPreference.create({
      data: {
        userId,
        inAppEnabled: true,
        soundEnabled: true,
        browserPushEnabled: false,
        smsAlertsEnabled: false,
        mutedTypes: [],
      },
    });
  }

  async updatePreferences(userId: string, dto: UpdateUserNotificationPreferenceDto) {
    const mutedTypes =
      dto.mutedTypes !== undefined ? [...new Set(dto.mutedTypes)] : undefined;

    const updated = await this.prisma.userNotificationPreference.upsert({
      where: { userId },
      create: {
        userId,
        inAppEnabled: dto.inAppEnabled ?? true,
        soundEnabled: dto.soundEnabled ?? true,
        browserPushEnabled: dto.browserPushEnabled ?? false,
        smsAlertsEnabled: dto.smsAlertsEnabled ?? false,
        mutedTypes: mutedTypes ?? [],
      },
      update: {
        ...(dto.inAppEnabled !== undefined ? { inAppEnabled: dto.inAppEnabled } : {}),
        ...(dto.soundEnabled !== undefined ? { soundEnabled: dto.soundEnabled } : {}),
        ...(dto.browserPushEnabled !== undefined
          ? { browserPushEnabled: dto.browserPushEnabled }
          : {}),
        ...(dto.smsAlertsEnabled !== undefined
          ? { smsAlertsEnabled: dto.smsAlertsEnabled }
          : {}),
        ...(mutedTypes !== undefined ? { mutedTypes } : {}),
      },
    });
    this.invalidateSidebarCache(userId);
    return updated;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // تجمیع اعلان‌های منوی سایدبار (شمارنده‌ها + علت بروز در هر بخش)
  // ══════════════════════════════════════════════════════════════════════════

  private async safeQuery<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  }

  private severityRank(sev: SidebarNotificationSeverity): number {
    switch (sev) {
      case 'URGENT':
        return 0;
      case 'WARNING':
        return 1;
      case 'TASK':
        return 2;
      default:
        return 3;
    }
  }

  async getSidebarSummary(user: {
    userId: string;
    role?: string;
    permissions?: string[];
    canManageSite?: boolean;
  }): Promise<SidebarNotificationsSummary> {
    const role = user.role || '';
    const perms = Array.isArray(user.permissions) ? user.permissions : [];
    const cacheKey = `${user.userId}:${role}:${perms.slice().sort().join(',')}`;
    const cached = this.sidebarCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }

    const countThenFetch = async <T>(
      countFn: () => Promise<number>,
      fetchFn: () => Promise<T[]>,
      urgentCountFn?: () => Promise<number>,
    ): Promise<{ count: number; urgentCount: number; rows: T[] }> => {
      const count = await countFn();
      if (count <= 0) return { count: 0, urgentCount: 0, rows: [] };
      const [rows, urgentCount] = await Promise.all([
        fetchFn(),
        urgentCountFn ? urgentCountFn() : Promise.resolve(0),
      ]);
      return { count, urgentCount, rows };
    };

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999,
    );
    const endOfTomorrow = new Date(endOfToday.getTime() + 86_400_000);
    const in7Days = new Date(now.getTime() + 7 * 86_400_000);
    const in30Days = new Date(now.getTime() + 30 * 86_400_000);
    const last7Days = new Date(now.getTime() - 7 * 86_400_000);
    const last24h = new Date(now.getTime() - 86_400_000);

    const isAdmin = role === 'ADMIN';
    const isManager = isAdmin || role === 'MANAGER';
    const isSales = isManager || role === 'SALES';
    const isShopStaff = isManager || role === 'STAFF';
    const hasPerm = (required: string[]) =>
      isAdmin || perms.includes('*') || required.some((p) => perms.includes(p));
    const canTreasury =
      isAdmin || (role === 'MANAGER' && hasPerm(['treasury:view', 'treasury:manage']));
    const canHrView =
      isAdmin ||
      ((role === 'MANAGER' || role === 'STAFF') && hasPerm(['hr:view', 'hr:manage']));
    const canHrPayroll =
      isAdmin ||
      ((role === 'MANAGER' || role === 'STAFF') && hasPerm(['hr:payroll', 'hr:manage']));

    const routeMap = new Map<string, SidebarRouteNotifications>();
    const addRouteItems = (
      href: string,
      items: SidebarNotificationItem[],
      exactTotalDelta?: number,
      exactUrgentDelta?: number,
      isSystem = true,
    ) => {
      const totalDelta = exactTotalDelta ?? items.length;
      const urgentDelta =
        exactUrgentDelta ?? items.filter((it) => it.severity === 'URGENT').length;
      if (totalDelta <= 0 && items.length === 0) return;

      const existing = routeMap.get(href) ?? {
        count: 0,
        urgentCount: 0,
        systemCount: 0,
        items: [],
      };
      existing.count += totalDelta;
      existing.urgentCount += urgentDelta;
      if (isSystem) {
        existing.systemCount += totalDelta;
      }
      existing.items = [...existing.items, ...items]
        .sort((a, b) => {
          const rankDiff = this.severityRank(a.severity) - this.severityRank(b.severity);
          if (rankDiff !== 0) return rankDiff;
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return timeB - timeA;
        })
        .slice(0, 25);
      routeMap.set(href, existing);
    };

    // هشدارهای پاک‌شدهٔ کاربر از جدول ChatReadState با پیشوند sysalert:
    const dismissRows = await this.safeQuery(
      () =>
        this.prisma.chatReadState.findMany({
          where: {
            userId: user.userId,
            channelId: { startsWith: SYS_ALERT_PREFIX },
          },
          select: { channelId: true, lastReadAt: true },
        }),
      [],
    );

    // هشدارهای پنهان‌شدهٔ سراسری (فاز ۴) از جدول SystemAlertState — برای همهٔ کاربران پایدار است
    const globalHiddenRows =
      typeof this.prisma.systemAlertState?.findMany === 'function'
        ? await this.safeQuery(
            () =>
              this.prisma.systemAlertState.findMany({
                where: { scope: 'GLOBAL', status: 'HIDDEN' },
                select: { alertKey: true, expiresAt: true },
              }),
            [],
          )
        : [];

    let globalCutoff: Date | null = null;
    const routeCutoffs = new Map<string, Date>();
    const dismissedIds = new Set<string>();
    for (const row of dismissRows) {
      if (row.channelId === SYS_ALERT_ALL_KEY) {
        globalCutoff = row.lastReadAt;
      } else if (row.channelId.startsWith(SYS_ALERT_ROUTE_PREFIX)) {
        routeCutoffs.set(row.channelId.slice(SYS_ALERT_ROUTE_PREFIX.length), row.lastReadAt);
      } else if (row.channelId.startsWith(SYS_ALERT_ID_PREFIX)) {
        dismissedIds.add(row.channelId.slice(SYS_ALERT_ID_PREFIX.length));
      }
    }
    let globallyHiddenCount = 0;
    for (const row of globalHiddenRows) {
      if (row.expiresAt && new Date(row.expiresAt).getTime() <= now.getTime()) {
        continue;
      }
      dismissedIds.add(row.alertKey);
      globallyHiddenCount += 1;
    }
    const dismissedCount = dismissRows.length;

    const effectiveCutoff = (route: string): Date | null => {
      const routeCut = routeCutoffs.get(route) ?? null;
      if (globalCutoff && routeCut) {
        return globalCutoff.getTime() > routeCut.getTime() ? globalCutoff : routeCut;
      }
      return globalCutoff ?? routeCut;
    };

    const excludedEntityIds = (prefix: string): string[] => {
      const ids: string[] = [];
      for (const fullId of dismissedIds) {
        if (fullId.startsWith(prefix)) {
          const entityId = fullId.slice(prefix.length);
          if (entityId) ids.push(entityId);
        }
      }
      return ids;
    };

    const cutoffFilter = (
      route: string,
      field: 'createdAt' | 'updatedAt' | 'startedAt' = 'createdAt',
    ) => {
      const cutoff = effectiveCutoff(route);
      return cutoff ? { [field]: { gt: cutoff } } : {};
    };

    const idExcludeFilter = (prefix: string) => {
      const ids = excludedEntityIds(prefix);
      return ids.length ? { id: { notIn: ids } } : {};
    };

    const staffLinkUrls = new Set<string>();

    // الف) اعلان‌های شخصی StaffNotification با احترام به تنظیمات کاربر
    const prefs = await this.safeQuery(
      () =>
        this.prisma.userNotificationPreference.findUnique({
          where: { userId: user.userId },
        }),
      null,
    );
    const inAppEnabled = prefs?.inAppEnabled ?? true;
    const mutedTypes = Array.isArray(prefs?.mutedTypes) ? prefs.mutedTypes : [];

    if (inAppEnabled) {
      const [staffNotifs, actionableBulletins] = await Promise.all([
        this.safeQuery(
          () =>
            this.prisma.staffNotification.findMany({
              where: {
                recipientId: user.userId,
                isRead: false,
                ...(mutedTypes.length ? { type: { notIn: mutedTypes } } : {}),
              },
              orderBy: { createdAt: 'desc' },
              take: 200,
              include: {
                sender: { select: { id: true, fullName: true, username: true } },
              },
            }),
          [],
        ),
        this.getActionableBulletinRecipients(user.userId, mutedTypes),
      ]);

      for (const n of staffNotifs) {
        if (n.linkUrl) {
          staffLinkUrls.add(n.linkUrl);
        }
        const targetHref = resolveSidebarRoute(n.linkUrl);
        addRouteItems(
          targetHref,
          [
            {
              id: `staff:${n.id}`,
              notificationId: n.id,
              title: n.title,
              reason: n.message,
              severity: normalizeNotificationSeverity(n.type),
              source: 'staff',
              createdAt: n.createdAt ? new Date(n.createdAt).toISOString() : null,
              linkUrl: n.linkUrl ?? null,
              sourceLabel: n.sender?.fullName || 'سیستم',
            },
          ],
          undefined,
          undefined,
          false,
        );
      }

      if (actionableBulletins.length > 0) {
        const bulletinItems: SidebarNotificationItem[] = actionableBulletins
          .slice(0, 15)
          .map((row: any) => {
            const b = row.bulletin;
            const needsAck =
              Boolean(b.requiresAck) && (row.acknowledgedVersion ?? 0) < (b.currentVersion ?? 1);
            const ts = b.updatedAt ?? b.createdAt;
            return {
              id: `bulletin:${b.id}`,
              title: b.title,
              reason: needsAck
                ? `نسخهٔ ${(b.currentVersion ?? 1).toLocaleString('fa-IR')} — نیازمند تأیید مطالعه`
                : b.message,
              severity: normalizeNotificationSeverity(b.type),
              source: 'staff',
              createdAt: ts ? new Date(ts).toISOString() : null,
              linkUrl: `/admin/notifications?tab=bulletins&bulletin=${encodeURIComponent(b.id)}`,
              sourceLabel: 'تابلو ابلاغ‌ها',
            };
          });
        const urgentBulletinCount = actionableBulletins.filter(
          (row: any) => normalizeNotificationSeverity(row.bulletin?.type) === 'URGENT',
        ).length;
        addRouteItems(
          '/admin/notifications',
          bulletinItems,
          actionableBulletins.length,
          urgentBulletinCount,
          false,
        );
      }
    }

    // ب) پیام‌رسان سازمانی (/admin/chat)
    const chatTask = this.safeQuery(async () => {
      const chatSummary = await this.getChatUnreadSummary(user.userId);
      if (chatSummary.totalUnread <= 0) return;

      const chatItems: SidebarNotificationItem[] = [];
      for (const ch of chatSummary.channels) {
        if (ch.unread <= 0) continue;
        const preview = ch.lastMessage
          ? `${ch.lastMessage.senderName || 'همکار'}: ${ch.lastMessage.content || (ch.lastMessage.hasAttachments ? 'پیوست' : '')}`
          : '';
        chatItems.push({
          id: `chat-ch:${ch.channelId}`,
          title: `${ch.unread.toLocaleString('fa-IR')} پیام خوانده‌نشده در «${ch.name}»`,
          reason: preview || `در کانال «${ch.name}» پیام جدید ثبت شده است.`,
          severity: 'INFO',
          source: 'system',
          createdAt: ch.lastMessage?.createdAt
            ? new Date(ch.lastMessage.createdAt).toISOString()
            : null,
          linkUrl: `/admin/chat?channel=${encodeURIComponent(ch.channelId)}`,
          sourceLabel: 'پیام‌رسان سازمانی',
        });
      }
      for (const dm of chatSummary.direct) {
        if (dm.unread <= 0) continue;
        chatItems.push({
          id: `chat-dm:${dm.userId}`,
          title: `${dm.unread.toLocaleString('fa-IR')} پیام مستقیم از ${dm.fullName}`,
          reason: `گفتگوی خصوصی با ${dm.fullName} دارای پیام خوانده‌نشده است.`,
          severity: 'TASK',
          source: 'system',
          linkUrl: `/admin/chat?direct=${encodeURIComponent(dm.userId)}`,
          sourceLabel: dm.fullName,
        });
      }
      addRouteItems('/admin/chat', chatItems, chatSummary.totalUnread, 0);
    }, undefined);

    // ج) هشدارها و وظایف زندهٔ هر دامنه (به‌صورت موازی)
    const domainTasks: Promise<unknown>[] = [chatTask];

    // ۱-الف. کارتابل اداری و دبیرخانهٔ شخصی (/admin/inbox — مستقل از انبار و برای تمام نقش‌ها)
    if (
      typeof this.prisma.adminRequestStep?.findMany === 'function' ||
      typeof this.prisma.correspondenceReferral?.findMany === 'function'
    ) {
      domainTasks.push(
        this.safeQuery(async () => {
          const openRoleOrPerm: any[] = [];
          if (role) {
            openRoleOrPerm.push({ approverRole: role });
          }
          if (perms.includes('*')) {
            openRoleOrPerm.push({ approverPermission: { not: null } });
          } else if (perms.length > 0) {
            openRoleOrPerm.push({ approverPermission: { in: perms } });
          }

          const [steps, referrals] = await Promise.all([
            typeof this.prisma.adminRequestStep?.findMany === 'function'
              ? this.prisma.adminRequestStep.findMany({
                  where: {
                    status: 'PENDING',
                    OR: [
                      { approverUserId: user.userId },
                      { delegatedToUserId: user.userId },
                      ...(openRoleOrPerm.length
                        ? [
                            {
                              AND: [
                                { approverUserId: null },
                                { delegatedToUserId: null },
                                { OR: openRoleOrPerm },
                              ],
                            },
                          ]
                        : []),
                    ],
                    request: {
                      status: { in: ['PENDING', 'IN_REVIEW'] },
                      requesterUserId: { not: user.userId },
                    },
                    ...cutoffFilter('/admin/inbox'),
                    ...idExcludeFilter('office-step:'),
                  },
                  take: 10,
                  orderBy: { createdAt: 'desc' },
                  include: {
                    request: {
                      select: {
                        id: true,
                        requestNumber: true,
                        title: true,
                        priority: true,
                        currentStepOrder: true,
                        createdAt: true,
                      },
                    },
                  },
                })
              : Promise.resolve([]),
            typeof this.prisma.correspondenceReferral?.findMany === 'function'
              ? this.prisma.correspondenceReferral.findMany({
                  where: {
                    toUserId: user.userId,
                    status: { in: ['OPEN', 'SEEN'] },
                    correspondence: { status: { not: 'ARCHIVED' } },
                    ...cutoffFilter('/admin/inbox'),
                    ...idExcludeFilter('office-ref:'),
                  },
                  take: 10,
                  orderBy: { createdAt: 'desc' },
                  include: {
                    correspondence: {
                      select: {
                        id: true,
                        registryNumber: true,
                        subject: true,
                        priority: true,
                        createdAt: true,
                      },
                    },
                  },
                })
              : Promise.resolve([]),
          ]);

          const activeSteps = steps.filter(
            (s: any) => s.stepOrder === s.request?.currentStepOrder,
          );
          if (activeSteps.length > 0) {
            addRouteItems(
              '/admin/inbox',
              activeSteps.map((s: any) => ({
                id: `office-step:${s.id}`,
                title: `در انتظار تأیید (${s.request.requestNumber}): ${s.request.title}`,
                reason: `مرحله «${s.title}» در کارتابل اداری منتظر تصمیم شماست.`,
                severity: s.request.priority === 'URGENT' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : null,
                linkUrl: `/admin/inbox?tab=office&requestId=${s.request.id}`,
                sourceLabel: 'کارتابل اداری',
              })),
            );
          }

          if (referrals.length > 0) {
            addRouteItems(
              '/admin/inbox',
              referrals.map((r: any) => ({
                id: `office-ref:${r.id}`,
                title: `ارجاع نامه ${r.correspondence?.registryNumber || ''}: ${r.correspondence?.subject || ''}`,
                reason: r.instruction,
                severity: r.correspondence?.priority === 'URGENT' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
                linkUrl: `/admin/inbox?tab=secretariat&correspondenceId=${r.correspondence?.id || ''}`,
                sourceLabel: 'دبیرخانه',
              })),
            );
          }
        }, undefined),
      );
    }

    // ۱. کارتابل وظایف (/admin/inbox)
    if (isManager) {
      domainTasks.push(
        this.safeQuery(async () => {
          const workTaskWhere: Prisma.WorkTaskWhereInput = {
            status: { in: ['PENDING', 'IN_PROGRESS'] },
            ...cutoffFilter('/admin/inbox'),
            ...idExcludeFilter('work-task:'),
          };
          const inboundWhere: Prisma.InboundReceiptWhereInput = {
            status: 'PENDING_VERIFICATION',
            ...cutoffFilter('/admin/inbox'),
            ...idExcludeFilter('inbound:'),
          };
          const pendingOpWhere: Prisma.PendingOperationWhereInput = {
            status: 'PENDING',
            ...cutoffFilter('/admin/inbox'),
            ...idExcludeFilter('pending-op:'),
          };
          const prodReqWhere: Prisma.ProductCreationRequestWhereInput = {
            status: 'PENDING',
            ...cutoffFilter('/admin/inbox'),
            ...idExcludeFilter('prod-req:'),
          };
          const [workTaskRes, inboundRes, pendingOpRes, prodReqRes] = await Promise.all([
            countThenFetch(
              () => this.prisma.workTask.count({ where: workTaskWhere }),
              () =>
                this.prisma.workTask.findMany({
                  where: workTaskWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, kind: true, status: true, priority: true, note: true, createdAt: true },
                }),
              () =>
                this.prisma.workTask.count({
                  where: { ...workTaskWhere, priority: 'URGENT' },
                }),
            ),
            countThenFetch(
              () => this.prisma.inboundReceipt.count({ where: inboundWhere }),
              () =>
                this.prisma.inboundReceipt.findMany({
                  where: inboundWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, receiptNumber: true, supplierName: true, createdAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.pendingOperation.count({ where: pendingOpWhere }),
              () =>
                this.prisma.pendingOperation.findMany({
                  where: pendingOpWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, type: true, locationBarcode: true, createdAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.productCreationRequest.count({ where: prodReqWhere }),
              () =>
                this.prisma.productCreationRequest.findMany({
                  where: prodReqWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, name: true, createdAt: true },
                }),
            ),
          ]);
          const { count: workTaskCount, urgentCount: urgentTaskCount, rows: workTasks } = workTaskRes;
          const { count: inboundCount, rows: inbounds } = inboundRes;
          const { count: pendingOpCount, rows: pendingOps } = pendingOpRes;
          const { count: prodReqCount, rows: prodReqs } = prodReqRes;

          if (workTaskCount > 0) {
            addRouteItems(
              '/admin/inbox',
              workTasks.map((t) => ({
                id: `work-task:${t.id}`,
                title: t.kind === 'PUTAWAY' ? 'وظیفه چیدمان انبار' : 'وظیفه برداشت کالا',
                reason: `وظیفه ${t.kind === 'PUTAWAY' ? 'چیدمان' : 'برداشت'} در وضعیت ${t.status === 'PENDING' ? 'در انتظار شروع' : 'در حال انجام'} است${t.note ? ` — ${t.note}` : ''}`,
                severity: t.priority === 'URGENT' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: t.createdAt ? new Date(t.createdAt).toISOString() : null,
                linkUrl: '/admin/inbox',
                sourceLabel: 'کارتابل وظایف',
              })),
              workTaskCount,
              urgentTaskCount,
            );
          }

          if (inboundCount > 0) {
            addRouteItems(
              '/admin/inbox',
              inbounds.map((r) => ({
                id: `inbound:${r.id}`,
                title: `بارنامه ${r.receiptNumber}`,
                reason: `بارنامه ${r.receiptNumber} از ${r.supplierName} در انتظار تأیید ورود کالا است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : null,
                linkUrl: '/admin/inbox',
                sourceLabel: 'گیت ورود بار',
              })),
              inboundCount,
              0,
            );
          }

          if (pendingOpCount > 0) {
            addRouteItems(
              '/admin/inbox',
              pendingOps.map((op) => ({
                id: `pending-op:${op.id}`,
                title: op.type === 'COUNT' ? 'شمارش در انتظار بازبینی' : 'ورود کالا در انتظار بازبینی',
                reason: `عملیات ${op.type === 'COUNT' ? 'شمارش' : 'ورود کالا'} در مکان ${op.locationBarcode} منتظر بازبینی است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: op.createdAt ? new Date(op.createdAt).toISOString() : null,
                linkUrl: '/admin/inbox',
                sourceLabel: 'بازبینی عملیات',
              })),
              pendingOpCount,
              0,
            );
          }

          if (prodReqCount > 0) {
            addRouteItems(
              '/admin/inbox',
              prodReqs.map((req) => ({
                id: `prod-req:${req.id}`,
                title: `درخواست کالای جدید: ${req.name}`,
                reason: `درخواست تعریف کالای جدید «${req.name}» منتظر تأیید است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: req.createdAt ? new Date(req.createdAt).toISOString() : null,
                linkUrl: '/admin/inbox',
                sourceLabel: 'درخواست کالا',
              })),
              prodReqCount,
              0,
            );
          }
        }, undefined),
      );
    }

    // ۲. فروش و مشتریان: CRM، مشتریان معوق، پیگیری سفارشات
    if (isSales) {
      domainTasks.push(
        this.safeQuery(async () => {
          const leadWhere: Prisma.CrmLeadWhereInput = {
            archivedAt: null,
            stage: { notIn: ['WON', 'LOST'] },
            nextFollowUp: { lte: endOfToday },
            ...cutoffFilter('/admin/crm', 'updatedAt'),
            ...idExcludeFilter('crm-lead:'),
          };
          const ticketWhere: Prisma.CustomerTicketWhereInput = {
            status: { in: ['OPEN', 'IN_PROGRESS'] },
            ...cutoffFilter('/admin/crm', 'updatedAt'),
            ...idExcludeFilter('crm-ticket:'),
          };
          const [leadRes, ticketRes] = await Promise.all([
            countThenFetch(
              () => this.prisma.crmLead.count({ where: leadWhere }),
              () =>
                this.prisma.crmLead.findMany({
                  where: leadWhere,
                  orderBy: { nextFollowUp: 'asc' },
                  take: 10,
                  select: {
                    id: true,
                    title: true,
                    contactName: true,
                    priority: true,
                    nextFollowUp: true,
                    createdAt: true,
                  },
                }),
              () => this.prisma.crmLead.count({ where: { ...leadWhere, priority: 'URGENT' } }),
            ),
            countThenFetch(
              () => this.prisma.customerTicket.count({ where: ticketWhere }),
              () =>
                this.prisma.customerTicket.findMany({
                  where: ticketWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, ticketNumber: true, subject: true, priority: true, createdAt: true },
                }),
              () =>
                this.prisma.customerTicket.count({
                  where: { ...ticketWhere, priority: 'URGENT' },
                }),
            ),
          ]);
          const { count: leadCount, urgentCount: urgentLeadCount, rows: leads } = leadRes;
          const { count: ticketCount, urgentCount: urgentTicketCount, rows: tickets } = ticketRes;

          if (leadCount > 0) {
            addRouteItems(
              '/admin/crm',
              leads.map((l) => ({
                id: `crm-lead:${l.id}`,
                title: `پیگیری سرنخ: ${l.title}`,
                reason: `موعد پیگیری سرنخ «${l.title}» (${l.contactName}) فرارسیده است.`,
                severity: l.priority === 'URGENT' ? 'URGENT' : 'WARNING',
                source: 'system',
                createdAt: (l.nextFollowUp ?? l.createdAt)
                  ? new Date(l.nextFollowUp ?? l.createdAt).toISOString()
                  : null,
                linkUrl: '/admin/crm',
                sourceLabel: 'CRM',
              })),
              leadCount,
              urgentLeadCount,
            );
          }

          if (ticketCount > 0) {
            addRouteItems(
              '/admin/crm',
              tickets.map((tk) => ({
                id: `crm-ticket:${tk.id}`,
                title: `تیکت باز ${tk.ticketNumber}`,
                reason: `تیکت ${tk.ticketNumber} با موضوع «${tk.subject}» هنوز باز است.`,
                severity: tk.priority === 'URGENT' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: tk.createdAt ? new Date(tk.createdAt).toISOString() : null,
                linkUrl: '/admin/crm',
                sourceLabel: 'پشتیبانی مشتریان',
              })),
              ticketCount,
              urgentTicketCount,
            );
          }
        }, undefined),
      );

      if (this.ledger && !effectiveCutoff('/admin/customers')) {
        domainTasks.push(
          this.safeQuery(async () => {
            const alerts = await this.ledger!.alerts();
            const excludedOverdue = excludedEntityIds('overdue-customer:');
            const rawCount = alerts?.overdue?.customerCount ?? 0;
            const visibleTop = (alerts?.overdue?.top ?? []).filter(
              (t) => !dismissedIds.has(`overdue-customer:${t.id}`),
            );
            const overdueCount = Math.max(0, rawCount - excludedOverdue.length);
            if (overdueCount > 0 && visibleTop.length > 0) {
              const items: SidebarNotificationItem[] = visibleTop.map((t) => ({
                id: `overdue-customer:${t.id}`,
                title: `بدهی معوق: ${t.fullName}`,
                reason: `مبلغ معوق خالص: ${Math.round(t.amount).toLocaleString('fa-IR')} ریال`,
                severity: 'WARNING',
                source: 'system',
                linkUrl: `/admin/customers/${t.id}`,
                sourceLabel: 'دفتر مشتریان',
              }));
              addRouteItems('/admin/customers', items, overdueCount, 0);
            }
          }, undefined),
        );
      }

      domainTasks.push(
        this.safeQuery(async () => {
          const delayedWhere: Prisma.ProductionOrderWhereInput = {
            status: { in: ['PLANNED', 'IN_PROGRESS', 'QUALITY_CHECK'] },
            OR: [{ isDelayed: true }, { dueDate: { lt: now } }],
            ...cutoffFilter('/admin/orders/tracking', 'updatedAt'),
            ...idExcludeFilter('delayed-order:'),
          };
          const { count: delayedCount, rows: delayedOrders } = await countThenFetch(
            () => this.prisma.productionOrder.count({ where: delayedWhere }),
            () =>
              this.prisma.productionOrder.findMany({
                where: delayedWhere,
                orderBy: { dueDate: 'asc' },
                take: 10,
                select: { id: true, code: true, customerName: true, updatedAt: true },
              }),
          );
          if (delayedCount > 0) {
            addRouteItems(
              '/admin/orders/tracking',
              delayedOrders.map((o) => ({
                id: `delayed-order:${o.id}`,
                title: `تأخیر در سفارش ${o.code}`,
                reason: `سفارش ${o.code}${o.customerName ? ` (${o.customerName})` : ''} از زمان تحویل مقرر عقب است.`,
                severity: 'URGENT',
                source: 'system',
                createdAt: o.updatedAt ? new Date(o.updatedAt).toISOString() : null,
                linkUrl: '/admin/orders/tracking',
                sourceLabel: 'سیر سفارشات',
              })),
              delayedCount,
              delayedCount,
            );
          }
        }, undefined),
      );
    }

    // ۳. تقویم و قرارها (/admin/appointments)
    domainTasks.push(
      this.safeQuery(async () => {
        const apptWhere: Prisma.AppointmentWhereInput = {
          OR: [
            { status: 'NEEDS_ATTENTION' },
            {
              status: { in: ['SCHEDULED', 'CONFIRMED'] },
              startTime: { gte: startOfToday, lte: endOfToday },
            },
          ],
          ...cutoffFilter('/admin/appointments', 'updatedAt'),
          ...idExcludeFilter('appt:'),
        };
        const { count: apptCount, urgentCount: attentionCount, rows: appts } = await countThenFetch(
          () => this.prisma.appointment.count({ where: apptWhere }),
          () =>
            this.prisma.appointment.findMany({
              where: apptWhere,
              orderBy: { startTime: 'asc' },
              take: 10,
              select: { id: true, title: true, status: true, startTime: true },
            }),
          () =>
            this.prisma.appointment.count({
              where: {
                status: 'NEEDS_ATTENTION',
                ...cutoffFilter('/admin/appointments', 'updatedAt'),
                ...idExcludeFilter('appt:'),
              },
            }),
        );
        if (apptCount > 0) {
          addRouteItems(
            '/admin/appointments',
            appts.map((a) => ({
              id: `appt:${a.id}`,
              title: a.title,
              reason:
                a.status === 'NEEDS_ATTENTION'
                  ? 'این قرار نیازمند بررسی و اقدام است.'
                  : 'قرار برنامه‌ریزی‌شده برای امروز است.',
              severity: a.status === 'NEEDS_ATTENTION' ? 'URGENT' : 'INFO',
              source: 'system',
              createdAt: a.startTime ? new Date(a.startTime).toISOString() : null,
              linkUrl: '/admin/appointments',
              sourceLabel: 'تقویم و قرارها',
            })),
            apptCount,
            attentionCount,
          );
        }
      }, undefined),
    );

    // ۴. کارگاه و تولید
    if (isManager) {
      domainTasks.push(
        this.safeQuery(async () => {
          const pausedWhere: Prisma.ProductionOrderWhereInput = {
            status: { in: ['PLANNED', 'IN_PROGRESS', 'QUALITY_CHECK'] },
            isPaused: true,
            ...cutoffFilter('/admin/control-center', 'updatedAt'),
            ...idExcludeFilter('paused-order:'),
          };
          const { count: pausedCount, rows: pausedOrders } = await countThenFetch(
            () => this.prisma.productionOrder.count({ where: pausedWhere }),
            () =>
              this.prisma.productionOrder.findMany({
                where: pausedWhere,
                orderBy: { updatedAt: 'desc' },
                take: 10,
                select: { id: true, code: true, pauseReason: true, updatedAt: true },
              }),
          );
          if (pausedCount > 0) {
            addRouteItems(
              '/admin/control-center',
              pausedOrders.map((o) => ({
                id: `paused-order:${o.id}`,
                title: `توقف سفارش ${o.code}`,
                reason: `سفارش ${o.code} متوقف شده است${o.pauseReason ? `: ${o.pauseReason}` : '.'}`,
                severity: 'URGENT',
                source: 'system',
                createdAt: o.updatedAt ? new Date(o.updatedAt).toISOString() : null,
                linkUrl: '/admin/control-center',
                sourceLabel: 'مرکز کنترل کارگاه',
              })),
              pausedCount,
              pausedCount,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const woodWhere: Prisma.ProductionOrderWhereInput = {
            OR: [
              {
                status: 'DRAFT',
                intakeStage: { in: ['AWAITING_MEASUREMENT', 'READY_TO_QUOTE'] },
              },
              { status: 'QUALITY_CHECK' },
            ],
            ...cutoffFilter('/admin/wood-industry', 'updatedAt'),
            ...idExcludeFilter('wood-order:'),
          };
          const { count: woodCount, rows: woodOrders } = await countThenFetch(
            () => this.prisma.productionOrder.count({ where: woodWhere }),
            () =>
              this.prisma.productionOrder.findMany({
                where: woodWhere,
                orderBy: { updatedAt: 'desc' },
                take: 10,
                select: {
                  id: true,
                  code: true,
                  customerName: true,
                  status: true,
                  intakeStage: true,
                  updatedAt: true,
                },
              }),
          );
          if (woodCount > 0) {
            addRouteItems(
              '/admin/wood-industry',
              woodOrders.map((o) => ({
                id: `wood-order:${o.id}`,
                title: `سفارش ${o.code}${o.customerName ? ` — ${o.customerName}` : ''}`,
                reason:
                  o.status === 'QUALITY_CHECK'
                    ? `سفارش ${o.code} آمادهٔ کنترل کیفیت نهایی است.`
                    : o.intakeStage === 'READY_TO_QUOTE'
                      ? `سفارش ${o.code} آمادهٔ صدور پیش‌فاکتور و تأیید مالی است.`
                      : `سفارش ${o.code} در انتظار اندازه‌گیری فنی است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: o.updatedAt ? new Date(o.updatedAt).toISOString() : null,
                linkUrl: '/admin/wood-industry',
                sourceLabel: 'کارگاه چوب',
              })),
              woodCount,
              0,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const dispatchWhere: Prisma.InstallationOrderWhereInput = {
            status: { in: ['SCHEDULED', 'LOADED', 'IN_TRANSIT'] },
            scheduledDate: { lte: endOfTomorrow },
            ...cutoffFilter('/admin/wood-industry?tab=dispatch', 'updatedAt'),
            ...idExcludeFilter('dispatch:'),
          };
          const {
            count: dispatchCount,
            urgentCount: overdueInstCount,
            rows: dispatches,
          } = await countThenFetch(
            () => this.prisma.installationOrder.count({ where: dispatchWhere }),
            () =>
              this.prisma.installationOrder.findMany({
                where: dispatchWhere,
                orderBy: { scheduledDate: 'asc' },
                take: 10,
                select: {
                  id: true,
                  orderNumber: true,
                  customerName: true,
                  scheduledDate: true,
                },
              }),
            () =>
              this.prisma.installationOrder.count({
                where: {
                  status: { in: ['SCHEDULED', 'LOADED', 'IN_TRANSIT'] },
                  scheduledDate: { lt: startOfToday },
                  ...cutoffFilter('/admin/wood-industry?tab=dispatch', 'updatedAt'),
                  ...idExcludeFilter('dispatch:'),
                },
              }),
          );
          if (dispatchCount > 0) {
            addRouteItems(
              '/admin/wood-industry?tab=dispatch',
              dispatches.map((d) => {
                const isOverdue = new Date(d.scheduledDate).getTime() < startOfToday.getTime();
                return {
                  id: `dispatch:${d.id}`,
                  title: `نصب ${d.orderNumber} (${d.customerName})`,
                  reason: isOverdue
                    ? `تاریخ اعزام سفارش نصب ${d.orderNumber} گذشته است.`
                    : `سفارش نصب ${d.orderNumber} برای امروز یا فردا زمان‌بندی شده است.`,
                  severity: isOverdue ? 'URGENT' : 'WARNING',
                  source: 'system',
                  createdAt: d.scheduledDate ? new Date(d.scheduledDate).toISOString() : null,
                  linkUrl: '/admin/wood-industry?tab=dispatch',
                  sourceLabel: 'بارگیری و نصب',
                };
              }),
              dispatchCount,
              overdueInstCount,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const sharpWhere: Prisma.WorkshopToolWhereInput = {
            deletedAt: null,
            status: 'NEEDS_SHARPENING',
            ...cutoffFilter('/admin/wood-industry?tab=tools', 'updatedAt'),
            ...idExcludeFilter('tool-sharp:'),
          };
          const [sharpRes, toolPlans] = await Promise.all([
            countThenFetch(
              () => this.prisma.workshopTool.count({ where: sharpWhere }),
              () =>
                this.prisma.workshopTool.findMany({
                  where: sharpWhere,
                  orderBy: { updatedAt: 'desc' },
                  take: 10,
                  select: { id: true, code: true, name: true, updatedAt: true },
                }),
            ),
            this.prisma.toolMaintenance.findMany({
              where: { active: true, tool: { deletedAt: null } },
              include: {
                tool: { select: { id: true, code: true, name: true, currentUsage: true } },
              },
            }),
          ]);
          const { count: sharpCount, rows: sharpTools } = sharpRes;
          if (sharpCount > 0) {
            addRouteItems(
              '/admin/wood-industry?tab=tools',
              sharpTools.map((t) => ({
                id: `tool-sharp:${t.id}`,
                title: `نیاز به تیزکاری: ${t.name} (${t.code})`,
                reason: `ابزار ${t.name} به آستانه تیزکاری رسیده و نیازمند سرویس است.`,
                severity: 'WARNING',
                source: 'system',
                createdAt: t.updatedAt ? new Date(t.updatedAt).toISOString() : null,
                linkUrl: `/admin/wood-industry/tools/${t.id}`,
                sourceLabel: 'ابزارآلات کارگاه',
              })),
              sharpCount,
              0,
            );
          }
          const toolsCutoff = effectiveCutoff('/admin/wood-industry?tab=tools');
          const dueToolPlans = toolPlans.filter(
            (p) =>
              p.tool &&
              !dismissedIds.has(`tool-plan:${p.id}`) &&
              (!toolsCutoff ||
                !p.updatedAt ||
                new Date(p.updatedAt).getTime() > toolsCutoff.getTime()) &&
              !staffLinkUrls.has(`/admin/wood-industry/tools/${p.tool.id}`) &&
              isMaintenancePlanDue(p, p.tool.currentUsage, now),
          );
          if (dueToolPlans.length > 0) {
            addRouteItems(
              '/admin/wood-industry?tab=tools',
              dueToolPlans.slice(0, 10).map((p) => ({
                id: `tool-plan:${p.id}`,
                title: `سرویس دوره‌ای ابزار: ${p.tool.name}`,
                reason: `برنامه نگهداری «${p.title}» برای ابزار ${p.tool.name} (${p.tool.code}) سررسید شده است.`,
                severity: 'WARNING',
                source: 'system',
                linkUrl: `/admin/wood-industry/tools/${p.tool.id}`,
                sourceLabel: 'ابزارآلات کارگاه',
              })),
              dueToolPlans.length,
              0,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const machineDownWhere: Prisma.MachineWhereInput = {
            deletedAt: null,
            status: { in: ['DOWN', 'MAINTENANCE'] },
            ...cutoffFilter('/admin/machines', 'updatedAt'),
            ...idExcludeFilter('machine-down:'),
          };
          const machineWoWhere: Prisma.MachineWorkOrderWhereInput = {
            machine: { deletedAt: null },
            status: { in: ['OPEN', 'IN_PROGRESS', 'BLOCKED'] },
            ...cutoffFilter('/admin/machines'),
            ...idExcludeFilter('machine-wo:'),
          };
          const [downRes, woRes, machinePlans] = await Promise.all([
            countThenFetch(
              () => this.prisma.machine.count({ where: machineDownWhere }),
              () =>
                this.prisma.machine.findMany({
                  where: machineDownWhere,
                  orderBy: { updatedAt: 'desc' },
                  take: 10,
                  select: { id: true, code: true, name: true, status: true, updatedAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.machineWorkOrder.count({ where: machineWoWhere }),
              () =>
                this.prisma.machineWorkOrder.findMany({
                  where: machineWoWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  include: { machine: { select: { id: true, code: true, name: true } } },
                }),
              () =>
                this.prisma.machineWorkOrder.count({
                  where: {
                    ...machineWoWhere,
                    priority: { in: ['CRITICAL', 'HIGH'] },
                  },
                }),
            ),
            this.prisma.machineServicePlan.findMany({
              where: { active: true, machine: { deletedAt: null } },
              include: {
                machine: { select: { id: true, code: true, name: true, currentUsage: true } },
              },
            }),
          ]);
          const { count: downCount, rows: downMachines } = downRes;
          const { count: woCount, urgentCount: urgentWoCount, rows: workOrders } = woRes;

          if (downCount > 0) {
            const urgentDown = downMachines.filter((m) => m.status === 'DOWN').length;
            addRouteItems(
              '/admin/machines',
              downMachines.map((m) => ({
                id: `machine-down:${m.id}`,
                title: `${m.name} (${m.code})`,
                reason:
                  m.status === 'DOWN'
                    ? `دستگاه ${m.name} متوقف و خراب گزارش شده است.`
                    : `دستگاه ${m.name} در وضعیت تعمیر و نگهداری است.`,
                severity: m.status === 'DOWN' ? 'URGENT' : 'WARNING',
                source: 'system',
                createdAt: m.updatedAt ? new Date(m.updatedAt).toISOString() : null,
                linkUrl: `/admin/machines/${m.id}`,
                sourceLabel: 'وضعیت دستگاه‌ها',
              })),
              downCount,
              urgentDown,
            );
          }

          if (woCount > 0) {
            addRouteItems(
              '/admin/machines',
              workOrders.map((w) => ({
                id: `machine-wo:${w.id}`,
                title: `دستور کار فنی: ${w.title}`,
                reason: `دستور کار برای دستگاه ${w.machine?.name || ''} در وضعیت ${w.status} باز است.`,
                severity:
                  w.priority === 'CRITICAL' || w.priority === 'HIGH' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: w.createdAt ? new Date(w.createdAt).toISOString() : null,
                linkUrl: w.machine ? `/admin/machines/${w.machine.id}` : '/admin/machines',
                sourceLabel: 'نت دستگاه‌ها',
              })),
              woCount,
              urgentWoCount,
            );
          }

          const machinesCutoff = effectiveCutoff('/admin/machines');
          const dueMachinePlans = machinePlans.filter(
            (p) =>
              p.machine &&
              !dismissedIds.has(`machine-plan:${p.id}`) &&
              (!machinesCutoff ||
                !p.updatedAt ||
                new Date(p.updatedAt).getTime() > machinesCutoff.getTime()) &&
              !staffLinkUrls.has(`/admin/machines/${p.machine.id}`) &&
              isMaintenancePlanDue(p, p.machine.currentUsage, now),
          );
          if (dueMachinePlans.length > 0) {
            addRouteItems(
              '/admin/machines',
              dueMachinePlans.slice(0, 10).map((p) => ({
                id: `machine-plan:${p.id}`,
                title: `سرویس دوره‌ای: ${p.machine.name}`,
                reason: `برنامه سرویس «${p.title}» برای دستگاه ${p.machine.name} (${p.machine.code}) سررسید شده است.`,
                severity: 'WARNING',
                source: 'system',
                linkUrl: `/admin/machines/${p.machine.id}`,
                sourceLabel: 'سرویس دوره‌ای',
              })),
              dueMachinePlans.length,
              0,
            );
          }
        }, undefined),
      );
    }

    if (isShopStaff) {
      domainTasks.push(
        this.safeQuery(async () => {
          const stationWhere: Prisma.ProductionOrderWhereInput = {
            status: 'IN_PROGRESS',
            priority: { gte: 2 },
            ...cutoffFilter('/admin/wood-industry/station', 'updatedAt'),
            ...idExcludeFilter('station-urgent:'),
          };
          const { count: urgentOrderCount, rows: urgentOrders } = await countThenFetch(
            () => this.prisma.productionOrder.count({ where: stationWhere }),
            () =>
              this.prisma.productionOrder.findMany({
                where: stationWhere,
                orderBy: { priority: 'desc' },
                take: 10,
                select: { id: true, code: true, projectTitle: true, updatedAt: true },
              }),
          );
          if (urgentOrderCount > 0) {
            addRouteItems(
              '/admin/wood-industry/station',
              urgentOrders.map((o) => ({
                id: `station-urgent:${o.id}`,
                title: `سفارش فوری خط تولید: ${o.code}`,
                reason: `سفارش فوری ${o.code}${o.projectTitle ? ` — ${o.projectTitle}` : ''} در خط تولید فعال است.`,
                severity: 'URGENT',
                source: 'system',
                createdAt: o.updatedAt ? new Date(o.updatedAt).toISOString() : null,
                linkUrl: '/admin/wood-industry/station',
                sourceLabel: 'تبلت ایستگاه کارگاه',
              })),
              urgentOrderCount,
              urgentOrderCount,
            );
          }
        }, undefined),
      );

      // ۵. انبار و لجستیک
      domainTasks.push(
        this.safeQuery(async () => {
          const shortageWhere: Prisma.ProductShortageWhereInput = {
            status: 'OPEN',
            ...cutoffFilter('/admin/inventory'),
            ...idExcludeFilter('shortage:'),
          };
          const lotWhere: Prisma.InventoryLotWhereInput = {
            expiryDate: { not: null, lte: in30Days },
            ...cutoffFilter('/admin/inventory'),
            ...idExcludeFilter('expiring-lot:'),
          };
          const [shortageRes, lotRes, productsWithMin] = await Promise.all([
            countThenFetch(
              () => this.prisma.productShortage.count({ where: shortageWhere }),
              () =>
                this.prisma.productShortage.findMany({
                  where: shortageWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, productName: true, quantity: true, createdAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.inventoryLot.count({ where: lotWhere }),
              () =>
                this.prisma.inventoryLot.findMany({
                  where: lotWhere,
                  orderBy: { expiryDate: 'asc' },
                  take: 10,
                  include: { product: { select: { id: true, name: true } } },
                }),
            ),
            this.prisma.product.findMany({
              where: { isActive: true, minStock: { gt: 0 } },
              select: { id: true, name: true, sku: true, minStock: true, updatedAt: true },
            }),
          ]);
          const { count: shortageCount, rows: shortages } = shortageRes;
          const { count: lotCount, rows: lots } = lotRes;

          if (shortageCount > 0) {
            addRouteItems(
              '/admin/inventory',
              shortages.map((s) => ({
                id: `shortage:${s.id}`,
                title: `کسری کالا: ${s.productName}`,
                reason: `گزارش کسری باز به تعداد ${s.quantity.toLocaleString('fa-IR')} برای «${s.productName}» ثبت شده است.`,
                severity: 'URGENT',
                source: 'system',
                createdAt: s.createdAt ? new Date(s.createdAt).toISOString() : null,
                linkUrl: '/admin/shortages',
                sourceLabel: 'کسری‌های انبار',
              })),
              shortageCount,
              shortageCount,
            );
          }

          if (productsWithMin.length > 0) {
            const groups = await this.prisma.inventory.groupBy({
              by: ['productId'],
              where: { productId: { in: productsWithMin.map((p) => p.id) } },
              _sum: { quantity: true },
            });
            const stockMap = new Map(groups.map((g) => [g.productId, g._sum.quantity ?? 0]));
            const invCutoff = effectiveCutoff('/admin/inventory');
            const lowStock = productsWithMin
              .map((p) => ({
                ...p,
                currentStock: stockMap.get(p.id) ?? 0,
              }))
              .filter(
                (p) =>
                  p.currentStock < p.minStock &&
                  !dismissedIds.has(`low-stock:${p.id}`) &&
                  (!invCutoff ||
                    !p.updatedAt ||
                    new Date(p.updatedAt).getTime() > invCutoff.getTime()),
              );

            if (lowStock.length > 0) {
              addRouteItems(
                '/admin/inventory',
                lowStock.slice(0, 10).map((p) => ({
                  id: `low-stock:${p.id}`,
                  title: `کمبود موجودی: ${p.name}`,
                  reason: `موجودی فعلی (${p.currentStock.toLocaleString('fa-IR')}) کمتر از حداقل مجاز (${p.minStock.toLocaleString('fa-IR')}) است.`,
                  severity: 'WARNING',
                  source: 'system',
                  linkUrl: '/admin/inventory',
                  sourceLabel: 'کاردکس و موجودی',
                })),
                lowStock.length,
                0,
              );
            }
          }

          if (lotCount > 0) {
            addRouteItems(
              '/admin/inventory',
              lots.map((lot) => ({
                id: `expiring-lot:${lot.id}`,
                title: `نزدیک به انقضا: ${lot.product?.name || lot.lotNumber}`,
                reason: `بچ ${lot.lotNumber} از کالای «${lot.product?.name || ''}» در آستانه انقضا قرار دارد.`,
                severity: 'WARNING',
                source: 'system',
                createdAt: lot.expiryDate ? new Date(lot.expiryDate).toISOString() : null,
                linkUrl: '/admin/inventory',
                sourceLabel: 'کنترل بچ و انقضا',
              })),
              lotCount,
              0,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const invCountWhere: Prisma.InventoryCountWhereInput = {
            status: 'OPEN',
            ...cutoffFilter('/admin/inventory-count'),
            ...idExcludeFilter('inv-count:'),
          };
          const { count: countOpen, rows: openCounts } = await countThenFetch(
            () => this.prisma.inventoryCount.count({ where: invCountWhere }),
            () =>
              this.prisma.inventoryCount.findMany({
                where: invCountWhere,
                orderBy: { createdAt: 'desc' },
                take: 10,
                include: { location: { select: { name: true, code: true } } },
              }),
          );
          if (countOpen > 0) {
            addRouteItems(
              '/admin/inventory-count',
              openCounts.map((c) => ({
                id: `inv-count:${c.id}`,
                title: `انبارگردانی باز: ${c.location?.name || c.location?.code || ''}`,
                reason: `شمارش انبارگردانی برای قفسه/مکان ${c.location?.name || c.location?.code || ''} هنوز تکمیل و اعمال نشده است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : null,
                linkUrl: `/admin/inventory-count/${c.id}`,
                sourceLabel: 'انبارگردانی',
              })),
              countOpen,
              0,
            );
          }
        }, undefined),
      );

      domainTasks.push(
        this.safeQuery(async () => {
          const printWhere: Prisma.PrintJobWhereInput = {
            type: 'PRODUCT_LABEL',
            status: { in: ['PENDING', 'FAILED'] },
            ...cutoffFilter('/admin/labels'),
            ...idExcludeFilter('print-job:'),
          };
          const {
            count: printCount,
            urgentCount: failedPrintCount,
            rows: printJobs,
          } = await countThenFetch(
            () => this.prisma.printJob.count({ where: printWhere }),
            () =>
              this.prisma.printJob.findMany({
                where: printWhere,
                orderBy: { createdAt: 'desc' },
                take: 10,
                select: { id: true, status: true, totalItems: true, createdAt: true },
              }),
            () =>
              this.prisma.printJob.count({
                where: {
                  type: 'PRODUCT_LABEL',
                  status: 'FAILED',
                  ...cutoffFilter('/admin/labels'),
                  ...idExcludeFilter('print-job:'),
                },
              }),
          );
          if (printCount > 0) {
            addRouteItems(
              '/admin/labels',
              printJobs.map((j) => ({
                id: `print-job:${j.id}`,
                title: j.status === 'FAILED' ? 'خطا در صف چاپ لیبل' : 'لیبل در صف چاپ',
                reason:
                  j.status === 'FAILED'
                    ? `کار چاپ لیبل با ${j.totalItems.toLocaleString('fa-IR')} قلم با خطا مواجه شده است.`
                    : `کار چاپ لیبل برای ${j.totalItems.toLocaleString('fa-IR')} قلم در انتظار چاپ است.`,
                severity: j.status === 'FAILED' ? 'URGENT' : 'TASK',
                source: 'system',
                createdAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
                linkUrl: '/admin/labels',
                sourceLabel: 'چاپ لیبل',
              })),
              printCount,
              failedPrintCount,
            );
          }
        }, undefined),
      );
    }

    // ۶. مالی و خزانه‌داری
    if (isSales) {
      domainTasks.push(
        this.safeQuery(async () => {
          const onlineWhere: Prisma.OnlineOrderWhereInput = {
            status: 'PLACED',
            ...cutoffFilter('/admin/documents'),
            ...idExcludeFilter('online-order:'),
          };
          const quoteWhere: Prisma.QuotationWhereInput = {
            status: 'ACTIVE',
            validUntil: { lte: endOfTomorrow },
            ...cutoffFilter('/admin/quotations', 'updatedAt'),
            ...idExcludeFilter('quote:'),
          };
          const [onlineRes, quoteRes] = await Promise.all([
            countThenFetch(
              () => this.prisma.onlineOrder.count({ where: onlineWhere }),
              () =>
                this.prisma.onlineOrder.findMany({
                  where: onlineWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  select: { id: true, number: true, receiverName: true, createdAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.quotation.count({ where: quoteWhere }),
              () =>
                this.prisma.quotation.findMany({
                  where: quoteWhere,
                  orderBy: { validUntil: 'asc' },
                  take: 10,
                  include: { customer: { select: { firstName: true, lastName: true } } },
                }),
            ),
          ]);
          const { count: onlineCount, rows: onlineOrders } = onlineRes;
          const { count: quoteCount, rows: quotes } = quoteRes;

          if (onlineCount > 0) {
            addRouteItems(
              '/admin/documents',
              onlineOrders.map((o) => ({
                id: `online-order:${o.id}`,
                title: `سفارش آنلاین #${o.number}`,
                reason: `سفارش آنلاین از ${o.receiverName} آمادهٔ بررسی و صدور فاکتور است.`,
                severity: 'TASK',
                source: 'system',
                createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : null,
                linkUrl: '/admin/online-orders',
                sourceLabel: 'سفارش‌های آنلاین',
              })),
              onlineCount,
              0,
            );
          }

          if (quoteCount > 0) {
            addRouteItems(
              '/admin/quotations',
              quotes.map((q) => {
                const customerLabel =
                  q.customerName ||
                  [q.customer?.firstName, q.customer?.lastName].filter(Boolean).join(' ') ||
                  'مشتری';
                const expired = new Date(q.validUntil).getTime() < now.getTime();
                return {
                  id: `quote:${q.id}`,
                  title: `پیش‌فاکتور #${q.number} (${customerLabel})`,
                  reason: expired
                    ? `مهلت اعتبار پیش‌فاکتور #${q.number} به پایان رسیده است.`
                    : `پیش‌فاکتور #${q.number} در آستانه انقضای اعتبار است.`,
                  severity: 'WARNING',
                  source: 'system',
                  createdAt: q.validUntil ? new Date(q.validUntil).toISOString() : null,
                  linkUrl: '/admin/quotations',
                  sourceLabel: 'پیش‌فاکتورها',
                };
              }),
              quoteCount,
              0,
            );
          }
        }, undefined),
      );
    }

    if (canTreasury) {
      domainTasks.push(
        this.safeQuery(async () => {
          const chequeWhere: Prisma.ChequeWhereInput = {
            OR: [
              { status: 'BOUNCED' },
              { status: 'IN_HAND', dueDate: { lte: in7Days } },
            ],
            ...cutoffFilter('/admin/treasury', 'updatedAt'),
            ...idExcludeFilter('cheque:'),
          };
          const {
            count: chequeCount,
            urgentCount: bouncedCount,
            rows: cheques,
          } = await countThenFetch(
            () => this.prisma.cheque.count({ where: chequeWhere }),
            () =>
              this.prisma.cheque.findMany({
                where: chequeWhere,
                orderBy: { dueDate: 'asc' },
                take: 10,
                select: {
                  id: true,
                  number: true,
                  holderName: true,
                  dueDate: true,
                  amount: true,
                  status: true,
                },
              }),
            () =>
              this.prisma.cheque.count({
                where: {
                  status: 'BOUNCED',
                  ...cutoffFilter('/admin/treasury', 'updatedAt'),
                  ...idExcludeFilter('cheque:'),
                },
              }),
          );
          if (chequeCount > 0) {
            addRouteItems(
              '/admin/treasury',
              cheques.map((c) => ({
                id: `cheque:${c.id}`,
                title: `چک شماره ${c.number}${c.holderName ? ` — ${c.holderName}` : ''}`,
                reason:
                  c.status === 'BOUNCED'
                    ? `چک شماره ${c.number} برگشت خورده و نیازمند پیگیری است.`
                    : `چک شماره ${c.number} تا ۷ روز آینده سررسید می‌شود.`,
                severity: c.status === 'BOUNCED' ? 'URGENT' : 'WARNING',
                source: 'system',
                createdAt: c.dueDate ? new Date(c.dueDate).toISOString() : null,
                linkUrl: '/admin/treasury',
                sourceLabel: 'خزانه‌داری و چک',
              })),
              chequeCount,
              bouncedCount,
            );
          }
        }, undefined),
      );
    }

    // ۷. منابع انسانی (HR)
    if (canHrView) {
      domainTasks.push(
        this.safeQuery(async () => {
          const onboardWhere: Prisma.HrOnboardingRequestWhereInput = {
            status: 'PENDING',
            ...cutoffFilter('/admin/hr'),
            ...idExcludeFilter('hr-onboard:'),
          };
          const leaveWhere: Prisma.EmployeeLeaveWhereInput = {
            status: 'PENDING',
            ...cutoffFilter('/admin/hr?tab=leaves'),
            ...idExcludeFilter('hr-leave:'),
          };
          const [onboardRes, leaveRes] = await Promise.all([
            countThenFetch(
              () => this.prisma.hrOnboardingRequest.count({ where: onboardWhere }),
              () =>
                this.prisma.hrOnboardingRequest.findMany({
                  where: onboardWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  include: { employee: { select: { firstName: true, lastName: true } } },
                }),
            ),
            countThenFetch(
              () => this.prisma.employeeLeave.count({ where: leaveWhere }),
              () =>
                this.prisma.employeeLeave.findMany({
                  where: leaveWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  include: { employee: { select: { firstName: true, lastName: true } } },
                }),
            ),
          ]);
          const { count: onboardCount, rows: onboards } = onboardRes;
          const { count: leaveCount, rows: leaves } = leaveRes;

          if (onboardCount > 0) {
            addRouteItems(
              '/admin/hr',
              onboards.map((ob) => {
                const empName =
                  [ob.employee?.firstName, ob.employee?.lastName].filter(Boolean).join(' ') ||
                  'پرسنل جدید';
                return {
                  id: `hr-onboard:${ob.id}`,
                  title: `درخواست جذب و استخدام: ${empName}`,
                  reason: `پرونده استخدامی ${empName} در انتظار تکمیل و تأیید است.`,
                  severity: 'TASK',
                  source: 'system',
                  createdAt: ob.createdAt ? new Date(ob.createdAt).toISOString() : null,
                  linkUrl: '/admin/hr',
                  sourceLabel: 'پرسنل و احکام',
                };
              }),
              onboardCount,
              0,
            );
          }

          if (leaveCount > 0) {
            addRouteItems(
              '/admin/hr?tab=leaves',
              leaves.map((lv) => {
                const empName =
                  [lv.employee?.firstName, lv.employee?.lastName].filter(Boolean).join(' ') ||
                  'همکار';
                return {
                  id: `hr-leave:${lv.id}`,
                  title: `درخواست مرخصی: ${empName}`,
                  reason: `${empName} درخواست مرخصی (${lv.days.toLocaleString('fa-IR')} روز) ثبت کرده و منتظر تأیید است.`,
                  severity: 'TASK',
                  source: 'system',
                  createdAt: lv.createdAt ? new Date(lv.createdAt).toISOString() : null,
                  linkUrl: '/admin/hr?tab=leaves',
                  sourceLabel: 'مرخصی‌ها',
                };
              }),
              leaveCount,
              0,
            );
          }
        }, undefined),
      );
    }

    if (canHrPayroll) {
      domainTasks.push(
        this.safeQuery(async () => {
          const advanceWhere: Prisma.SalaryAdvanceWhereInput = {
            status: 'PENDING',
            ...cutoffFilter('/admin/hr?tab=payroll'),
            ...idExcludeFilter('hr-advance:'),
          };
          const { count: advCount, rows: advances } = await countThenFetch(
            () => this.prisma.salaryAdvance.count({ where: advanceWhere }),
            () =>
              this.prisma.salaryAdvance.findMany({
                where: advanceWhere,
                orderBy: { createdAt: 'desc' },
                take: 10,
                include: { employee: { select: { firstName: true, lastName: true } } },
              }),
          );
          if (advCount > 0) {
            addRouteItems(
              '/admin/hr?tab=payroll',
              advances.map((adv) => {
                const empName =
                  [adv.employee?.firstName, adv.employee?.lastName].filter(Boolean).join(' ') ||
                  'همکار';
                return {
                  id: `hr-advance:${adv.id}`,
                  title: `درخواست مساعده: ${empName}`,
                  reason: `درخواست مساعده به مبلغ ${Math.round(adv.amount).toLocaleString('fa-IR')} ریال منتظر تأیید است.`,
                  severity: 'TASK',
                  source: 'system',
                  createdAt: adv.createdAt ? new Date(adv.createdAt).toISOString() : null,
                  linkUrl: '/admin/hr?tab=payroll',
                  sourceLabel: 'حقوق و دستمزد',
                };
              }),
              advCount,
              0,
            );
          }
        }, undefined),
      );
    }

    // ۸. تنظیمات سیستم (فقط ADMIN)
    if (isAdmin) {
      domainTasks.push(
        this.safeQuery(async () => {
          const backupWhere: Prisma.BackupRunWhereInput = {
            AND: [
              {
                startedAt: { gte: last7Days },
                OR: [{ status: 'FAILED' }, { mirrored: false }],
              },
              cutoffFilter('/admin/backups', 'startedAt'),
              idExcludeFilter('backup:'),
            ],
          };
          const webhookWhere: Prisma.WebhookLogWhereInput = {
            AND: [
              { isSuccess: false, createdAt: { gte: last24h } },
              cutoffFilter('/admin/integrations'),
              idExcludeFilter('webhook:'),
            ],
          };
          const [backupRes, webhookRes] = await Promise.all([
            countThenFetch(
              () => this.prisma.backupRun.count({ where: backupWhere }),
              () =>
                this.prisma.backupRun.findMany({
                  where: backupWhere,
                  orderBy: { startedAt: 'desc' },
                  take: 10,
                  select: { id: true, status: true, mirrored: true, error: true, mirrorError: true, startedAt: true },
                }),
            ),
            countThenFetch(
              () => this.prisma.webhookLog.count({ where: webhookWhere }),
              () =>
                this.prisma.webhookLog.findMany({
                  where: webhookWhere,
                  orderBy: { createdAt: 'desc' },
                  take: 10,
                  include: { endpoint: { select: { name: true } } },
                }),
            ),
          ]);
          const { count: backupCount, rows: backups } = backupRes;
          const { count: webhookCount, rows: webhooks } = webhookRes;

          if (backupCount > 0) {
            addRouteItems(
              '/admin/backups',
              backups.map((b) => ({
                id: `backup:${b.id}`,
                title: b.status === 'FAILED' ? 'خطا در پشتیبان‌گیری' : 'خطا در کپی دوم پشتیبان',
                reason:
                  b.status === 'FAILED'
                    ? `اجرای پشتیبان‌گیری ناموفق بود${b.error ? `: ${b.error}` : '.'}`
                    : `کپی پشتیبان در مقصد دوم ذخیره نشد${b.mirrorError ? `: ${b.mirrorError}` : '.'}`,
                severity: 'URGENT',
                source: 'system',
                createdAt: b.startedAt ? new Date(b.startedAt).toISOString() : null,
                linkUrl: '/admin/backups',
                sourceLabel: 'پشتیبان‌گیری',
              })),
              backupCount,
              backupCount,
            );
          }

          if (webhookCount > 0) {
            addRouteItems(
              '/admin/integrations',
              webhooks.map((w) => ({
                id: `webhook:${w.id}`,
                title: `خطای وب‌هوک: ${w.endpoint?.name || w.event}`,
                reason: `ارسال رویداد «${w.event}» به وب‌هوک ناموفق بود${w.statusCode ? ` (کد ${w.statusCode})` : ''}.`,
                severity: 'WARNING',
                source: 'system',
                createdAt: w.createdAt ? new Date(w.createdAt).toISOString() : null,
                linkUrl: '/admin/integrations',
                sourceLabel: 'وب‌هوک‌ها',
              })),
              webhookCount,
              0,
            );
          }
        }, undefined),
      );
    }

    await Promise.all(domainTasks);

    const routes: Record<string, SidebarRouteNotifications> = {};
    let totalCount = 0;
    for (const [href, data] of routeMap.entries()) {
      routes[href] = data;
      totalCount += data.count;
    }

    const summary: SidebarNotificationsSummary = {
      generatedAt: now.toISOString(),
      totalCount,
      dismissedCount,
      globallyHiddenCount,
      routes,
    };

    if (this.sidebarCache.size >= SIDEBAR_CACHE_MAX) {
      this.sidebarCache.clear();
    }
    this.sidebarCache.set(cacheKey, {
      expiresAt: Date.now() + SIDEBAR_CACHE_TTL_MS,
      data: summary,
    });

    return summary;
  }

  /**
   * پاک‌کردن یک هشدار، همهٔ هشدارهای یک بخش یا کل هشدارهای سایدبار برای کاربر جاری.
   * اعلان‌های `StaffNotification` به‌صورت خوانده‌شده ثبت می‌شوند و هشدارهای زندهٔ
   * سیستمی در `ChatReadState` با پیشوند `sysalert:` ذخیره می‌شوند.
   */
  async dismissSidebarAlerts(userId: string, dto: DismissSidebarAlertsDto) {
    const now = new Date();

    if (dto.all) {
      await Promise.all([
        this.prisma.staffNotification.updateMany({
          where: { recipientId: userId, isRead: false },
          data: { isRead: true, readAt: now },
        }),
        this.prisma.chatReadState.upsert({
          where: { userId_channelId: { userId, channelId: SYS_ALERT_ALL_KEY } },
          create: { userId, channelId: SYS_ALERT_ALL_KEY, lastReadAt: now },
          update: { lastReadAt: now },
        }),
      ]);
      this.invalidateSidebarCache(userId);
      return { dismissed: true, scope: 'all' };
    }

    if (dto.route) {
      const route = resolveSidebarRoute(dto.route);
      if (route === '/admin/chat') {
        const memberships = await this.prisma.chatGroupMember.findMany({
          where: { userId },
          select: { groupId: true },
        });
        const channels = [
          ...DEFAULT_CHAT_CHANNELS.map((c) => c.id),
          ...memberships.map((m) => `${GROUP_CHANNEL_PREFIX}${m.groupId}`),
        ];
        await Promise.all([
          ...channels.map((channelId) =>
            this.prisma.chatReadState.upsert({
              where: { userId_channelId: { userId, channelId } },
              create: { userId, channelId, lastReadAt: now },
              update: { lastReadAt: now },
            }),
          ),
          this.prisma.internalMessage.updateMany({
            where: { recipientId: userId, isRead: false },
            data: { isRead: true },
          }),
        ]);
        this.invalidateSidebarCache(userId);
        return { dismissed: true, scope: 'route', route };
      }

      const unreadStaff = await this.prisma.staffNotification.findMany({
        where: { recipientId: userId, isRead: false },
        select: { id: true, linkUrl: true },
      });
      const matchingIds = unreadStaff
        .filter((n) => resolveSidebarRoute(n.linkUrl) === route)
        .map((n) => n.id);

      await Promise.all([
        ...(matchingIds.length
          ? [
              this.prisma.staffNotification.updateMany({
                where: { recipientId: userId, id: { in: matchingIds } },
                data: { isRead: true, readAt: now },
              }),
            ]
          : []),
        this.prisma.chatReadState.upsert({
          where: {
            userId_channelId: { userId, channelId: `${SYS_ALERT_ROUTE_PREFIX}${route}` },
          },
          create: { userId, channelId: `${SYS_ALERT_ROUTE_PREFIX}${route}`, lastReadAt: now },
          update: { lastReadAt: now },
        }),
      ]);
      this.invalidateSidebarCache(userId);
      return { dismissed: true, scope: 'route', route };
    }

    const uniqueIds = [
      ...new Set((dto.alertIds ?? []).map((id) => String(id).trim()).filter(Boolean)),
    ];
    if (!uniqueIds.length) {
      throw new BadRequestException('حداقل یک مورد یا بخش برای پاک‌سازی مشخص کنید.');
    }

    const staffIds: string[] = [];
    const tasks: Promise<unknown>[] = [];

    for (const id of uniqueIds) {
      if (id.startsWith('staff:')) {
        const rawId = id.slice('staff:'.length);
        if (rawId) staffIds.push(rawId);
      } else if (id.startsWith('chat-ch:')) {
        const chId = id.slice('chat-ch:'.length);
        if (chId) tasks.push(this.markChannelRead(userId, chId));
      } else if (id.startsWith('chat-dm:')) {
        const peerId = id.slice('chat-dm:'.length);
        if (peerId) tasks.push(this.markDirectRead(userId, peerId));
      } else {
        const channelId = `${SYS_ALERT_ID_PREFIX}${id}`;
        tasks.push(
          this.prisma.chatReadState.upsert({
            where: { userId_channelId: { userId, channelId } },
            create: { userId, channelId, lastReadAt: now },
            update: { lastReadAt: now },
          }),
        );
      }
    }

    if (staffIds.length) {
      tasks.push(
        this.prisma.staffNotification.updateMany({
          where: { recipientId: userId, id: { in: staffIds } },
          data: { isRead: true, readAt: now },
        }),
      );
    }

    await Promise.all(tasks);
    this.invalidateSidebarCache(userId);
    return { dismissed: true, scope: 'items', count: uniqueIds.length };
  }

  /** بازگردانی تمام هشدارهای سیستمی پاک‌شده برای کاربر جاری (بدون تغییر پنهان‌سازی سراسری مدیر). */
  async restoreSidebarAlerts(userId: string) {
    const res = await this.prisma.chatReadState.deleteMany({
      where: {
        userId,
        channelId: { startsWith: SYS_ALERT_PREFIX },
      },
    });
    this.invalidateSidebarCache(userId);
    return { restored: res.count };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // فاز ۴: مدیریت مرکزی ابلاغ‌ها، نسخه‌بندی، نظرات و سیاست سراسری هشدارها
  // ══════════════════════════════════════════════════════════════════════════

  private canManageNotifications(actor?: ChatActor | null): boolean {
    return resolveEffectiveCapabilities(actor ?? {}).canBroadcastNotifications;
  }

  private assertCanManageNotifications(actor?: ChatActor | null) {
    if (!this.canManageNotifications(actor)) {
      throw new ForbiddenException(
        'تنها مدیران یا کاربران دارای مجوز مدیریت اعلان‌ها (notifications:manage) مجاز به این عملیات هستند.',
      );
    }
  }

  private async safeWriteAuditLog(params: {
    userId?: string | null;
    action: string;
    entity: string;
    entityId?: string | null;
    oldData?: unknown;
    newData?: unknown;
  }) {
    if (typeof this.prisma.auditLog?.create !== 'function') return;
    try {
      await this.prisma.auditLog.create({
        data: {
          userId: params.userId ?? null,
          action: params.action,
          entity: params.entity,
          entityId: params.entityId ?? null,
          oldData: (params.oldData ?? undefined) as Prisma.InputJsonValue | undefined,
          newData: (params.newData ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    } catch {
      /* ثبت ممیزی نباید مانع تکمیل عملیات اصلی شود */
    }
  }

  private normalizeUniqueStrings(values?: string[] | null): string[] {
    if (!Array.isArray(values)) return [];
    return [...new Set(values.map((v) => String(v || '').trim()).filter(Boolean))];
  }

  private async resolveBulletinAudienceUserIds(params: {
    audienceScope: 'ALL' | 'TARGETED';
    targetDepartmentIds: string[];
    targetRoles: string[];
    targetUserIds: string[];
  }): Promise<string[]> {
    if (params.audienceScope === 'ALL') {
      const users = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
      });
      return users.map((u) => u.id);
    }

    const deptIds = this.normalizeUniqueStrings(params.targetDepartmentIds);
    const roles = this.normalizeUniqueStrings(params.targetRoles);
    const userIds = this.normalizeUniqueStrings(params.targetUserIds);

    if (!deptIds.length && !roles.length && !userIds.length) {
      throw new BadRequestException(
        'برای ابلاغ هدفمند باید حداقل یک واحد سازمانی، نقش یا کاربر انتخاب شود.',
      );
    }

    const orClauses: Prisma.UserWhereInput[] = [];
    if (userIds.length) {
      orClauses.push({ id: { in: userIds } });
    }
    if (roles.length) {
      orClauses.push({ role: { in: roles as any } });
    }
    if (deptIds.length) {
      orClauses.push({
        employee: {
          is: {
            departmentId: { in: deptIds },
            isActive: true,
          },
        },
      });
      orClauses.push({
        managedDepartments: {
          some: {
            id: { in: deptIds },
            isActive: true,
          },
        },
      });
    }

    const matchedUsers = await this.prisma.user.findMany({
      where: {
        isActive: true,
        OR: orClauses,
      },
      select: { id: true },
    });

    const uniqueIds = [...new Set(matchedUsers.map((u) => u.id))];
    if (!uniqueIds.length) {
      throw new BadRequestException('هیچ کاربر فعالی در مخاطبان انتخاب‌شده یافت نشد.');
    }
    return uniqueIds;
  }

  /**
   * فهرست سبک واحدها، نقش‌ها و کاربران برای انتخاب مخاطب ابلاغ.
   * بدون نیاز به مجوز hr:view و بدون افشای داده‌های حساس پرسنلی/مالی.
   */
  async getNotificationAudienceOptions(actor: ChatActor) {
    this.assertCanManageNotifications(actor);

    const [departments, users] = await Promise.all([
      typeof this.prisma.department?.findMany === 'function'
        ? this.prisma.department.findMany({
            where: { isActive: true },
            orderBy: { name: 'asc' },
            select: {
              id: true,
              name: true,
              code: true,
              _count: {
                select: {
                  employees: {
                    where: { isActive: true, userId: { not: null } },
                  },
                },
              },
            },
          })
        : Promise.resolve([]),
      this.prisma.user.findMany({
        where: { isActive: true },
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          fullName: true,
          username: true,
          role: true,
          employee: {
            select: {
              departmentId: true,
              department: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return {
      departments: departments.map((d: any) => ({
        id: d.id,
        name: d.name,
        code: d.code,
        memberCount: d._count?.employees ?? 0,
      })),
      roles: [
        { key: 'ADMIN', label: 'مدیر سیستم' },
        { key: 'MANAGER', label: 'مدیر / سرپرست' },
        { key: 'STAFF', label: 'پرسنل کارگاه و انبار' },
        { key: 'SALES', label: 'فروش و بازرگانی' },
      ],
      users: users.map((u: any) => ({
        id: u.id,
        fullName: u.fullName,
        username: u.username,
        role: u.role,
        departmentId: u.employee?.departmentId ?? null,
        departmentName: u.employee?.department?.name ?? null,
      })),
    };
  }

  private mapBulletinRecipientState(
    recipient:
      | {
          isActive: boolean;
          readAt: Date | null;
          readVersion: number;
          acknowledgedAt: Date | null;
          acknowledgedVersion: number;
          dismissedAt: Date | null;
        }
      | null
      | undefined,
    currentVersion: number,
    requiresAck: boolean,
  ) {
    if (!recipient || !recipient.isActive) {
      return {
        isRecipient: false,
        readAt: null,
        readVersion: 0,
        isReadCurrent: false,
        acknowledgedAt: null,
        acknowledgedVersion: 0,
        isAckedCurrent: false,
        needsAck: false,
      };
    }
    const isReadCurrent = recipient.readVersion >= currentVersion;
    const isAckedCurrent = recipient.acknowledgedVersion >= currentVersion;
    return {
      isRecipient: true,
      readAt: recipient.readAt ? new Date(recipient.readAt).toISOString() : null,
      readVersion: recipient.readVersion,
      isReadCurrent,
      acknowledgedAt: recipient.acknowledgedAt
        ? new Date(recipient.acknowledgedAt).toISOString()
        : null,
      acknowledgedVersion: recipient.acknowledgedVersion,
      isAckedCurrent,
      needsAck: requiresAck && !isAckedCurrent,
    };
  }

  /** انتشار ابلاغ مرکزی نسخهٔ ۱ با مخاطب‌گیری واحد/نقش/فرد و ثبت سابقهٔ نسخه و ممیزی. */
  async createBulletin(actor: ChatActor, dto: CreateBulletinDto) {
    this.assertCanManageNotifications(actor);

    const title = dto.title.trim();
    const message = dto.message.trim();
    if (!title || !message) {
      throw new BadRequestException('عنوان و متن ابلاغ نمی‌تواند خالی باشد.');
    }

    const audienceScope = dto.audienceScope ?? 'ALL';
    const targetDepartmentIds =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetDepartmentIds) : [];
    const targetRoles =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetRoles) : [];
    const targetUserIds =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetUserIds) : [];

    const resolvedUserIds = await this.resolveBulletinAudienceUserIds({
      audienceScope,
      targetDepartmentIds,
      targetRoles,
      targetUserIds,
    });

    const bulletin = await this.prisma.notificationBulletin.create({
      data: {
        title,
        message,
        type: dto.type ?? 'ANNOUNCEMENT',
        linkUrl: dto.linkUrl?.trim() || null,
        sourceType: dto.sourceType?.trim() || null,
        sourceId: dto.sourceId?.trim() || null,
        status: 'PUBLISHED',
        currentVersion: 1,
        audienceScope,
        targetDepartmentIds,
        targetRoles,
        targetUserIds,
        requiresAck: Boolean(dto.requiresAck),
        allowComments: dto.allowComments !== false,
        isPinned: Boolean(dto.isPinned),
        createdById: actor.userId,
        updatedById: actor.userId,
      },
      include: {
        createdBy: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    await Promise.all([
      this.prisma.notificationBulletinRevision.create({
        data: {
          bulletinId: bulletin.id,
          version: 1,
          action: 'PUBLISHED',
          title: bulletin.title,
          message: bulletin.message,
          type: bulletin.type,
          linkUrl: bulletin.linkUrl,
          audienceSnapshot: {
            audienceScope,
            targetDepartmentIds,
            targetRoles,
            targetUserIds,
            recipientCount: resolvedUserIds.length,
          } as Prisma.InputJsonValue,
          actorUserId: actor.userId,
        },
      }),
      this.prisma.notificationBulletinRecipient.createMany({
        data: resolvedUserIds.map((uid) => ({
          bulletinId: bulletin.id,
          userId: uid,
          isActive: true,
        })),
        skipDuplicates: true,
      }),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'BULLETIN_PUBLISHED',
        entity: 'NotificationBulletin',
        entityId: bulletin.id,
        newData: {
          version: 1,
          title: bulletin.title,
          type: bulletin.type,
          audienceScope,
          targetDepartmentIds,
          targetRoles,
          recipientCount: resolvedUserIds.length,
          requiresAck: bulletin.requiresAck,
        },
      }),
    ]);

    this.events?.sendToUsers([...resolvedUserIds, actor.userId], {
      type: 'notification.created',
      bulletinId: bulletin.id,
    });
    this.invalidateSidebarCache();

    return {
      ...bulletin,
      recipientCount: resolvedUserIds.length,
      readCurrentCount: 0,
      ackedCurrentCount: 0,
      commentCount: 0,
    };
  }

  /**
   * فهرست ابلاغ‌های قابل مشاهده برای کاربر جاری.
   * - کاربر عادی فقط ابلاغ‌های PUBLISHED که عضو فعال مخاطبانش است را می‌بیند + فهرست
   *   `retractedIds` برای همگام‌سازی فوری دستگاه‌هایی که پس از آفلاین‌بودن متصل می‌شوند.
   * - مدیر اعلان‌ها با `includeRetracted=true` یا `status=RETRACTED` سابقهٔ ابلاغ‌های
   *   پس‌گرفته‌شده و آمار مطالعه/تأیید را هم می‌بیند.
   */
  async listBulletins(actor: ChatActor, query: BulletinQueryDto = {}) {
    const isManager = this.canManageNotifications(actor);
    const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
    const offset = Math.max(Number(query.offset) || 0, 0);
    const search = query.search?.trim();

    let statusFilter: Prisma.NotificationBulletinWhereInput = { status: 'PUBLISHED' };
    if (isManager) {
      if (query.status === 'RETRACTED') {
        statusFilter = { status: 'RETRACTED' };
      } else if (query.status === 'all' || query.includeRetracted) {
        statusFilter = {};
      }
    }

    const where: Prisma.NotificationBulletinWhereInput = {
      ...statusFilter,
      ...(query.requiresAckOnly ? { requiresAck: true } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { message: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(!isManager
        ? {
            recipients: {
              some: {
                userId: actor.userId,
                isActive: true,
              },
            },
          }
        : {}),
    };

    const [rows, total, retractedRecipientRows, publishedRecipientRows] = await Promise.all([
      this.prisma.notificationBulletin.findMany({
        where,
        orderBy: [{ isPinned: 'desc' }, { updatedAt: 'desc' }],
        skip: offset,
        take: limit,
        include: {
          createdBy: { select: { id: true, fullName: true, username: true, role: true } },
          updatedBy: { select: { id: true, fullName: true, username: true } },
          retractedBy: { select: { id: true, fullName: true, username: true } },
          recipients: isManager
            ? {
                select: {
                  userId: true,
                  isActive: true,
                  readAt: true,
                  readVersion: true,
                  acknowledgedAt: true,
                  acknowledgedVersion: true,
                  dismissedAt: true,
                },
              }
            : {
                where: { userId: actor.userId },
                select: {
                  userId: true,
                  isActive: true,
                  readAt: true,
                  readVersion: true,
                  acknowledgedAt: true,
                  acknowledgedVersion: true,
                  dismissedAt: true,
                },
              },
          _count: {
            select: {
              comments: { where: { isDeleted: false } },
              revisions: true,
            },
          },
        },
      }),
      this.prisma.notificationBulletin.count({ where }),
      // برای کلاینت آفلاینی که تازه وصل شده: شناسهٔ ابلاغ‌هایی که پس گرفته شده‌اند
      this.safeQuery(
        () =>
          this.prisma.notificationBulletinRecipient.findMany({
            where: {
              userId: actor.userId,
              bulletin: { status: 'RETRACTED' },
            },
            select: { bulletinId: true },
            take: 100,
          }),
        [],
      ),
      // شمارش سراسری خوانده‌نشده و نیازمند تأیید مطالعه مستقل از صفحه‌بندی و بدون احتساب RETRACTED (STAB-59)
      this.safeQuery(
        () =>
          this.prisma.notificationBulletinRecipient.findMany({
            where: {
              userId: actor.userId,
              isActive: true,
              bulletin: { status: 'PUBLISHED' },
            },
            select: {
              bulletinId: true,
              readVersion: true,
              acknowledgedVersion: true,
              dismissedAt: true,
              bulletin: {
                select: {
                  status: true,
                  currentVersion: true,
                  requiresAck: true,
                },
              },
            },
          }),
        [],
      ),
    ]);

    const items = rows.map((row: any) => {
      const recipients: any[] = Array.isArray(row.recipients) ? row.recipients : [];
      const activeRecipients = recipients.filter((r) => r.isActive);
      const myRec = recipients.find((r) => r.userId === actor.userId);
      const isPublished = row.status === 'PUBLISHED';
      const myState = this.mapBulletinRecipientState(
        myRec,
        row.currentVersion,
        Boolean(row.requiresAck) && isPublished,
      );

      const stats = isManager
        ? {
            recipientCount: activeRecipients.length,
            readCurrentCount: activeRecipients.filter((r) => r.readVersion >= row.currentVersion)
              .length,
            ackedCurrentCount: activeRecipients.filter(
              (r) => r.acknowledgedVersion >= row.currentVersion,
            ).length,
            ackedAnyCount: activeRecipients.filter((r) => r.acknowledgedVersion > 0).length,
          }
        : undefined;

      const { recipients: _omitted, _count, ...rest } = row;
      return {
        ...rest,
        commentCount: _count?.comments ?? 0,
        revisionCount: _count?.revisions ?? row.currentVersion,
        myState,
        ...(stats ? { stats } : {}),
      };
    });

    const publishedRecipientsList = Array.isArray(publishedRecipientRows)
      ? publishedRecipientRows
      : [];
    const pendingAckCount = publishedRecipientsList.filter((rec: any) => {
      const b = rec?.bulletin;
      if (!b || b.status !== 'PUBLISHED' || !b.requiresAck) return false;
      return (rec.acknowledgedVersion ?? 0) < (b.currentVersion ?? 1);
    }).length;
    const unreadCount = publishedRecipientsList.filter((rec: any) => {
      const b = rec?.bulletin;
      if (!b || b.status !== 'PUBLISHED') return false;
      return !rec.dismissedAt && (rec.readVersion ?? 0) < (b.currentVersion ?? 1);
    }).length;

    return {
      items,
      total,
      unreadCount,
      pendingAckCount,
      canManage: isManager,
      retractedIds: retractedRecipientRows.map((r: any) => r.bulletinId),
      limit,
      offset,
    };
  }

  /**
   * جزئیات یک ابلاغ مرکزی با کنترل مجوز دقیق.
   * - برای مخاطب عادیِ ابلاغ پس‌گرفته‌شده: بدون افشای متن یا نظرات قبلی، وضعیت RETRACTED برمی‌گردد.
   * - برای مدیر اعلان‌ها: کل سابقهٔ نسخه‌ها، نظرات و وضعیت مطالعه/تأیید هر گیرنده قابل بررسی است.
   */
  async getBulletinDetail(actor: ChatActor, id: string) {
    const isManager = this.canManageNotifications(actor);

    const bulletin: any = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        createdBy: { select: { id: true, fullName: true, username: true, role: true } },
        updatedBy: { select: { id: true, fullName: true, username: true } },
        retractedBy: { select: { id: true, fullName: true, username: true } },
        restoredBy: { select: { id: true, fullName: true, username: true } },
        comments: {
          where: { isDeleted: false },
          orderBy: { createdAt: 'asc' },
          include: {
            author: { select: { id: true, fullName: true, username: true, role: true } },
          },
        },
        revisions: isManager
          ? {
              orderBy: { version: 'desc' },
              include: {
                actor: { select: { id: true, fullName: true, username: true } },
              },
            }
          : false,
        recipients: isManager
          ? {
              orderBy: { deliveredAt: 'asc' },
              include: {
                user: { select: { id: true, fullName: true, username: true, role: true } },
              },
            }
          : {
              where: { userId: actor.userId },
            },
      },
    });

    if (!bulletin) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }

    const recipientRows: any[] = Array.isArray(bulletin.recipients) ? bulletin.recipients : [];
    const myRec = recipientRows.find((r) => r.userId === actor.userId);

    if (!isManager) {
      if (!myRec) {
        throw new ForbiddenException('دسترسی به این ابلاغ برای شما مجاز نیست.');
      }
      if (bulletin.status === 'RETRACTED') {
        return {
          id: bulletin.id,
          status: 'RETRACTED',
          currentVersion: bulletin.currentVersion,
          type: bulletin.type,
          retractedAt: bulletin.retractedAt,
          title: 'ابلاغ پس‌گرفته‌شده',
          message: 'این ابلاغ توسط مدیریت پس گرفته شده است.',
          isRetractedView: true,
          requiresAck: false,
          allowComments: false,
          comments: [],
          myState: null,
          canManage: false,
        };
      }
      if (!myRec.isActive) {
        throw new ForbiddenException(
          'مخاطبان این ابلاغ به‌روزرسانی شده و دسترسی شما به آن لغو شده است.',
        );
      }

      const { recipients: _r, revisions: _rev, ...safeBulletin } = bulletin;
      return {
        ...safeBulletin,
        isRetractedView: false,
        myState: this.mapBulletinRecipientState(
          myRec,
          bulletin.currentVersion,
          bulletin.requiresAck,
        ),
        canManage: false,
      };
    }

    const activeRecipients = recipientRows.filter((r) => r.isActive);
    return {
      ...bulletin,
      isRetractedView: false,
      canManage: true,
      myState: this.mapBulletinRecipientState(
        myRec,
        bulletin.currentVersion,
        bulletin.requiresAck,
      ),
      stats: {
        recipientCount: activeRecipients.length,
        readCurrentCount: activeRecipients.filter((r) => r.readVersion >= bulletin.currentVersion)
          .length,
        ackedCurrentCount: activeRecipients.filter(
          (r) => r.acknowledgedVersion >= bulletin.currentVersion,
        ).length,
        ackedAnyCount: activeRecipients.filter((r) => r.acknowledgedVersion > 0).length,
      },
    };
  }

  /** ویرایش ابلاغ منتشرشده — نسخه را افزایش می‌دهد و نسخهٔ قبلی را در سابقه نگه می‌دارد. */
  async updateBulletin(actor: ChatActor, id: string, dto: UpdateBulletinDto) {
    this.assertCanManageNotifications(actor);

    const existing = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        recipients: { where: { isActive: true }, select: { userId: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (existing.status === 'RETRACTED') {
      throw new BadRequestException(
        'ابلاغ پس‌گرفته‌شده قابل ویرایش نیست؛ ابتدا آن را بازیابی کنید.',
      );
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : existing.title;
    const nextMessage = dto.message !== undefined ? dto.message.trim() : existing.message;
    if (!nextTitle || !nextMessage) {
      throw new BadRequestException('عنوان و متن ابلاغ نمی‌تواند خالی باشد.');
    }
    const nextType = dto.type ?? existing.type;
    const nextLinkUrl =
      dto.linkUrl !== undefined ? (dto.linkUrl?.trim() || null) : existing.linkUrl;
    const nextRequiresAck =
      dto.requiresAck !== undefined ? dto.requiresAck : existing.requiresAck;
    const nextAllowComments =
      dto.allowComments !== undefined ? dto.allowComments : existing.allowComments;
    const nextIsPinned = dto.isPinned !== undefined ? dto.isPinned : existing.isPinned;
    const nextVersion = existing.currentVersion + 1;

    const updated = await this.prisma.notificationBulletin.update({
      where: { id },
      data: {
        title: nextTitle,
        message: nextMessage,
        type: nextType,
        linkUrl: nextLinkUrl,
        requiresAck: nextRequiresAck,
        allowComments: nextAllowComments,
        isPinned: nextIsPinned,
        currentVersion: nextVersion,
        updatedById: actor.userId,
      },
      include: {
        createdBy: { select: { id: true, fullName: true, username: true, role: true } },
        updatedBy: { select: { id: true, fullName: true, username: true } },
      },
    });

    await Promise.all([
      this.prisma.notificationBulletinRevision.create({
        data: {
          bulletinId: id,
          version: nextVersion,
          action: 'EDITED',
          title: updated.title,
          message: updated.message,
          type: updated.type,
          linkUrl: updated.linkUrl,
          reason: dto.reason?.trim() || null,
          actorUserId: actor.userId,
        },
      }),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'BULLETIN_EDITED',
        entity: 'NotificationBulletin',
        entityId: id,
        oldData: {
          version: existing.currentVersion,
          title: existing.title,
          message: existing.message,
        },
        newData: {
          version: nextVersion,
          title: updated.title,
          message: updated.message,
          reason: dto.reason?.trim() || null,
        },
      }),
    ]);

    const recipientIds = existing.recipients.map((r) => r.userId);
    this.events?.sendToUsers([...recipientIds, actor.userId], {
      type: 'notification.created',
      bulletinId: id,
    });
    this.invalidateSidebarCache();

    return updated;
  }

  /** تغییر مخاطبان ابلاغ (واحد/نقش/فرد) — دسترسی حذف‌شده‌ها فوری لغو و سابقهٔ مطالعه حفظ می‌شود. */
  async updateBulletinAudience(
    actor: ChatActor,
    id: string,
    dto: UpdateBulletinAudienceDto,
  ) {
    this.assertCanManageNotifications(actor);

    const existing = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        recipients: { select: { userId: true, isActive: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (existing.status === 'RETRACTED') {
      throw new BadRequestException(
        'ابلاغ پس‌گرفته‌شده قابل تغییر مخاطب نیست؛ ابتدا آن را بازیابی کنید.',
      );
    }

    const audienceScope = dto.audienceScope;
    const targetDepartmentIds =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetDepartmentIds) : [];
    const targetRoles =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetRoles) : [];
    const targetUserIds =
      audienceScope === 'TARGETED' ? this.normalizeUniqueStrings(dto.targetUserIds) : [];

    const nextUserIds = await this.resolveBulletinAudienceUserIds({
      audienceScope,
      targetDepartmentIds,
      targetRoles,
      targetUserIds,
    });

    const nextSet = new Set(nextUserIds);
    const existingMap = new Map(existing.recipients.map((r) => [r.userId, r.isActive]));
    const toAdd = nextUserIds.filter((uid) => !existingMap.has(uid));
    const toReactivate = nextUserIds.filter((uid) => existingMap.get(uid) === false);
    const toDeactivate = existing.recipients
      .filter((r) => r.isActive && !nextSet.has(r.userId))
      .map((r) => r.userId);

    const nextVersion = existing.currentVersion + 1;
    const updated = await this.prisma.notificationBulletin.update({
      where: { id },
      data: {
        audienceScope,
        targetDepartmentIds,
        targetRoles,
        targetUserIds,
        currentVersion: nextVersion,
        updatedById: actor.userId,
      },
    });

    const tasks: Promise<unknown>[] = [
      this.prisma.notificationBulletinRevision.create({
        data: {
          bulletinId: id,
          version: nextVersion,
          action: 'AUDIENCE_CHANGED',
          title: existing.title,
          message: existing.message,
          type: existing.type,
          linkUrl: existing.linkUrl,
          reason: dto.reason?.trim() || null,
          audienceSnapshot: {
            audienceScope,
            targetDepartmentIds,
            targetRoles,
            targetUserIds,
            recipientCount: nextUserIds.length,
            addedCount: toAdd.length + toReactivate.length,
            removedCount: toDeactivate.length,
          } as Prisma.InputJsonValue,
          actorUserId: actor.userId,
        },
      }),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'BULLETIN_AUDIENCE_CHANGED',
        entity: 'NotificationBulletin',
        entityId: id,
        oldData: {
          audienceScope: existing.audienceScope,
          targetDepartmentIds: existing.targetDepartmentIds,
          targetRoles: existing.targetRoles,
          targetUserIds: existing.targetUserIds,
        },
        newData: {
          version: nextVersion,
          audienceScope,
          targetDepartmentIds,
          targetRoles,
          targetUserIds,
          addedCount: toAdd.length + toReactivate.length,
          removedCount: toDeactivate.length,
          reason: dto.reason?.trim() || null,
        },
      }),
    ];

    if (toAdd.length) {
      tasks.push(
        this.prisma.notificationBulletinRecipient.createMany({
          data: toAdd.map((uid) => ({ bulletinId: id, userId: uid, isActive: true })),
          skipDuplicates: true,
        }),
      );
    }
    if (toReactivate.length) {
      tasks.push(
        this.prisma.notificationBulletinRecipient.updateMany({
          where: { bulletinId: id, userId: { in: toReactivate } },
          data: { isActive: true },
        }),
      );
    }
    if (toDeactivate.length) {
      tasks.push(
        this.prisma.notificationBulletinRecipient.updateMany({
          where: { bulletinId: id, userId: { in: toDeactivate } },
          data: { isActive: false },
        }),
      );
    }

    await Promise.all(tasks);

    const affectedUsers = [...new Set([...nextUserIds, ...toDeactivate, actor.userId])];
    this.events?.sendToUsers(affectedUsers, {
      type: 'notification.created',
      bulletinId: id,
    });
    this.invalidateSidebarCache();

    return {
      ...updated,
      recipientCount: nextUserIds.length,
      addedCount: toAdd.length + toReactivate.length,
      removedCount: toDeactivate.length,
    };
  }

  /**
   * پس‌گرفتن ابلاغ برای همهٔ مخاطبان (آنلاین و آفلاین پس از اتصال مجدد).
   * هیچ تغییری روی سند مبدأ یا سابقهٔ ممیزی و نسخه‌ها اعمال نمی‌شود.
   */
  async retractBulletin(actor: ChatActor, id: string, dto: RetractBulletinDto = {}) {
    this.assertCanManageNotifications(actor);

    const existing = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        recipients: { select: { userId: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (existing.status === 'RETRACTED') {
      return {
        ...existing,
        alreadyRetracted: true,
      };
    }

    const now = new Date();
    const nextVersion = existing.currentVersion + 1;
    const reason = dto.reason?.trim() || null;

    const updated = await this.prisma.notificationBulletin.update({
      where: { id },
      data: {
        status: 'RETRACTED',
        currentVersion: nextVersion,
        retractedAt: now,
        retractedById: actor.userId,
        retractReason: reason,
        updatedById: actor.userId,
      },
    });

    await Promise.all([
      this.prisma.notificationBulletinRevision.create({
        data: {
          bulletinId: id,
          version: nextVersion,
          action: 'RETRACTED',
          title: existing.title,
          message: existing.message,
          type: existing.type,
          linkUrl: existing.linkUrl,
          reason,
          actorUserId: actor.userId,
        },
      }),
      // اعلان‌های پیوندشده به این ابلاغ در صندوق خوانده‌شده شوند بدون دست‌زدن به سند مبدأ
      this.safeQuery(
        () =>
          this.prisma.staffNotification.updateMany({
            where: { bulletinId: id, isRead: false },
            data: { isRead: true, readAt: now },
          }),
        { count: 0 },
      ),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'BULLETIN_RETRACTED',
        entity: 'NotificationBulletin',
        entityId: id,
        oldData: { status: existing.status, version: existing.currentVersion },
        newData: { status: 'RETRACTED', version: nextVersion, reason },
      }),
    ]);

    const recipientIds = existing.recipients.map((r) => r.userId);
    this.events?.sendToUsers([...recipientIds, actor.userId], {
      type: 'notification.created',
      bulletinId: id,
    });
    this.invalidateSidebarCache();

    return {
      ...updated,
      alreadyRetracted: false,
    };
  }

  /** بازیابی ابلاغ پس‌گرفته‌شده به وضعیت منتشرشده با ثبت نسخهٔ جدید. */
  async restoreBulletin(actor: ChatActor, id: string, dto: RestoreBulletinDto = {}) {
    this.assertCanManageNotifications(actor);

    const existing = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        recipients: { where: { isActive: true }, select: { userId: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (existing.status === 'PUBLISHED') {
      throw new BadRequestException('این ابلاغ در حال حاضر منتشر است.');
    }

    const now = new Date();
    const nextVersion = existing.currentVersion + 1;
    const reason = dto.reason?.trim() || null;

    const updated = await this.prisma.notificationBulletin.update({
      where: { id },
      data: {
        status: 'PUBLISHED',
        currentVersion: nextVersion,
        restoredAt: now,
        restoredById: actor.userId,
        updatedById: actor.userId,
      },
    });

    await Promise.all([
      this.prisma.notificationBulletinRevision.create({
        data: {
          bulletinId: id,
          version: nextVersion,
          action: 'RESTORED',
          title: existing.title,
          message: existing.message,
          type: existing.type,
          linkUrl: existing.linkUrl,
          reason,
          actorUserId: actor.userId,
        },
      }),
      this.safeWriteAuditLog({
        userId: actor.userId,
        action: 'BULLETIN_RESTORED',
        entity: 'NotificationBulletin',
        entityId: id,
        oldData: { status: existing.status, version: existing.currentVersion },
        newData: { status: 'PUBLISHED', version: nextVersion, reason },
      }),
    ]);

    const recipientIds = existing.recipients.map((r) => r.userId);
    this.events?.sendToUsers([...recipientIds, actor.userId], {
      type: 'notification.created',
      bulletinId: id,
    });
    this.invalidateSidebarCache();

    return updated;
  }

  /** ثبت مطالعهٔ نسخهٔ فعلی ابلاغ برای کاربر جاری. */
  async markBulletinRead(actor: ChatActor, id: string) {
    const bulletin = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      select: { id: true, status: true, currentVersion: true },
    });
    if (!bulletin) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (bulletin.status !== 'PUBLISHED') {
      throw new BadRequestException('این ابلاغ پس گرفته شده است.');
    }

    const recipient = await this.prisma.notificationBulletinRecipient.findUnique({
      where: { bulletinId_userId: { bulletinId: id, userId: actor.userId } },
    });
    if (!recipient || !recipient.isActive) {
      if (this.canManageNotifications(actor)) {
        return { read: true, version: bulletin.currentVersion, isRecipient: false };
      }
      throw new ForbiddenException('دسترسی به این ابلاغ برای شما مجاز نیست.');
    }

    const now = new Date();
    const nextReadVersion = Math.max(recipient.readVersion, bulletin.currentVersion);
    await this.prisma.notificationBulletinRecipient.update({
      where: { bulletinId_userId: { bulletinId: id, userId: actor.userId } },
      data: {
        readAt: now,
        readVersion: nextReadVersion,
      },
    });
    this.invalidateSidebarCache(actor.userId);
    this.events?.sendToUsers([actor.userId], {
      type: 'notification.created',
      bulletinId: id,
    });

    return {
      read: true,
      version: nextReadVersion,
      readAt: now.toISOString(),
      isRecipient: true,
    };
  }

  /** ثبت تأیید مطالعهٔ نسخه‌دار برای نسخهٔ فعلی ابلاغ. */
  async acknowledgeBulletin(actor: ChatActor, id: string) {
    const bulletin = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      select: { id: true, status: true, currentVersion: true },
    });
    if (!bulletin) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (bulletin.status !== 'PUBLISHED') {
      throw new BadRequestException('این ابلاغ پس گرفته شده و قابل تأیید مطالعه نیست.');
    }

    const recipient = await this.prisma.notificationBulletinRecipient.findUnique({
      where: { bulletinId_userId: { bulletinId: id, userId: actor.userId } },
    });
    if (!recipient || !recipient.isActive) {
      throw new ForbiddenException('تنها مخاطبان فعال این ابلاغ می‌توانند مطالعهٔ آن را تأیید کنند.');
    }

    const now = new Date();
    const nextVersion = bulletin.currentVersion;
    await this.prisma.notificationBulletinRecipient.update({
      where: { bulletinId_userId: { bulletinId: id, userId: actor.userId } },
      data: {
        readAt: now,
        readVersion: Math.max(recipient.readVersion, nextVersion),
        acknowledgedAt: now,
        acknowledgedVersion: Math.max(recipient.acknowledgedVersion, nextVersion),
      },
    });
    this.invalidateSidebarCache(actor.userId);
    this.events?.sendToUsers([actor.userId], {
      type: 'notification.created',
      bulletinId: id,
    });

    return {
      acknowledged: true,
      version: nextVersion,
      acknowledgedAt: now.toISOString(),
    };
  }

  /** ثبت نظر جدید ذیل ابلاغ (فقط برای مخاطبان فعال یا مدیران اعلان). */
  async addBulletinComment(actor: ChatActor, id: string, dto: CreateBulletinCommentDto) {
    const content = dto.content.trim();
    if (!content) {
      throw new BadRequestException('متن نظر نمی‌تواند خالی باشد.');
    }

    const bulletin = await this.prisma.notificationBulletin.findUnique({
      where: { id },
      include: {
        recipients: { where: { isActive: true }, select: { userId: true } },
      },
    });
    if (!bulletin) {
      throw new NotFoundException('ابلاغ مورد نظر یافت نشد.');
    }
    if (bulletin.status !== 'PUBLISHED') {
      throw new BadRequestException('روی ابلاغ پس‌گرفته‌شده امکان ثبت نظر وجود ندارد.');
    }

    const isManager = this.canManageNotifications(actor);
    const isActiveRecipient = bulletin.recipients.some((r) => r.userId === actor.userId);
    if (!isManager && !isActiveRecipient) {
      throw new ForbiddenException('دسترسی به این ابلاغ برای شما مجاز نیست.');
    }
    if (!bulletin.allowComments && !isManager) {
      throw new ForbiddenException('امکان ثبت نظر برای این ابلاغ غیرفعال شده است.');
    }

    const comment = await this.prisma.notificationBulletinComment.create({
      data: {
        bulletinId: id,
        authorId: actor.userId,
        content,
        bulletinVersion: bulletin.currentVersion,
      },
      include: {
        author: { select: { id: true, fullName: true, username: true, role: true } },
      },
    });

    const notifyIds = [...bulletin.recipients.map((r) => r.userId), bulletin.createdById];
    this.events?.sendToUsers(notifyIds, {
      type: 'notification.created',
      bulletinId: id,
    });

    return comment;
  }

  /** حذف نرم یک نظر ذیل ابلاغ (نویسندهٔ نظر یا مدیر اعلان) با ثبت ممیزی. */
  async deleteBulletinComment(actor: ChatActor, bulletinId: string, commentId: string) {
    const comment = await this.prisma.notificationBulletinComment.findUnique({
      where: { id: commentId },
    });
    if (!comment || comment.bulletinId !== bulletinId || comment.isDeleted) {
      throw new NotFoundException('نظر مورد نظر یافت نشد.');
    }

    const isManager = this.canManageNotifications(actor);
    if (comment.authorId !== actor.userId && !isManager) {
      throw new ForbiddenException('فقط نویسندهٔ نظر یا مدیر اعلان‌ها مجاز به حذف این نظر است.');
    }

    const now = new Date();
    await this.prisma.notificationBulletinComment.update({
      where: { id: commentId },
      data: {
        isDeleted: true,
        deletedAt: now,
        deletedById: actor.userId,
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'BULLETIN_COMMENT_DELETED',
      entity: 'NotificationBulletinComment',
      entityId: commentId,
      oldData: { bulletinId, authorId: comment.authorId, content: comment.content },
      newData: { isDeleted: true },
    });

    return { deleted: true, id: commentId };
  }

  /**
   * پنهان‌سازی سراسری یک هشدار محاسبه‌شده (مثلاً `shortage:<id>`) برای همهٔ کاربران.
   * - نوسازی صفحه یا بازگردانی فردی، این هشدار را زنده نمی‌کند.
   * - رخداد جدید مستقل با کلید متفاوت (مثلاً `shortage:<newId>`) همچنان نمایش داده می‌شود.
   * - هیچ تغییری روی سند مبدأ (ProductShortage و ...) اعمال نمی‌شود.
   */
  async hideSystemAlertGlobally(actor: ChatActor, dto: GlobalAlertHideDto) {
    this.assertCanManageNotifications(actor);

    const alertKey = dto.alertKey.trim();
    if (
      !alertKey ||
      alertKey.startsWith('staff:') ||
      alertKey.startsWith('chat-ch:') ||
      alertKey.startsWith('chat-dm:')
    ) {
      throw new BadRequestException(
        'تنها هشدارهای محاسبه‌شدهٔ سیستمی قابل پنهان‌سازی سراسری هستند.',
      );
    }

    const now = new Date();
    const route = dto.route ? resolveSidebarRoute(dto.route) : null;
    const reason = dto.reason?.trim() || null;
    const title = dto.title?.trim() || null;
    const fingerprint = dto.fingerprint?.trim() || null;

    const saved = await this.prisma.systemAlertState.upsert({
      where: {
        alertKey_scope_userId: {
          alertKey,
          scope: 'GLOBAL',
          userId: '',
        },
      },
      create: {
        alertKey,
        scope: 'GLOBAL',
        userId: '',
        route,
        title,
        status: 'HIDDEN',
        fingerprint,
        reason,
        actorUserId: actor.userId,
        hiddenAt: now,
        restoredAt: null,
      },
      update: {
        route: route ?? undefined,
        title: title ?? undefined,
        status: 'HIDDEN',
        fingerprint: fingerprint ?? undefined,
        reason,
        actorUserId: actor.userId,
        hiddenAt: now,
        restoredAt: null,
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'SYSTEM_ALERT_GLOBAL_HIDE',
      entity: 'SystemAlertState',
      entityId: alertKey,
      newData: { alertKey, route, title, reason, status: 'HIDDEN' },
    });

    this.invalidateSidebarCache();
    this.events?.broadcast({ type: 'notification.created', alertKey });

    return saved;
  }

  /** بازگردانی سراسری یک هشدار محاسبه‌شده که قبلاً توسط مدیر سراسری پنهان شده بود. */
  async restoreSystemAlertGlobally(actor: ChatActor, dto: GlobalAlertRestoreDto) {
    this.assertCanManageNotifications(actor);

    const alertKey = dto.alertKey.trim();
    if (!alertKey) {
      throw new BadRequestException('شناسهٔ هشدار لازم است.');
    }

    const now = new Date();
    const reason = dto.reason?.trim() || null;

    const updated = await this.prisma.systemAlertState.upsert({
      where: {
        alertKey_scope_userId: {
          alertKey,
          scope: 'GLOBAL',
          userId: '',
        },
      },
      create: {
        alertKey,
        scope: 'GLOBAL',
        userId: '',
        status: 'ACTIVE',
        reason,
        actorUserId: actor.userId,
        restoredAt: now,
      },
      update: {
        status: 'ACTIVE',
        reason,
        actorUserId: actor.userId,
        restoredAt: now,
      },
    });

    await this.safeWriteAuditLog({
      userId: actor.userId,
      action: 'SYSTEM_ALERT_GLOBAL_RESTORE',
      entity: 'SystemAlertState',
      entityId: alertKey,
      newData: { alertKey, reason, status: 'ACTIVE' },
    });

    this.invalidateSidebarCache();
    this.events?.broadcast({ type: 'notification.created', alertKey });

    return updated;
  }

  /** فهرست هشدارهای محاسبه‌شدهٔ پنهان‌شدهٔ سراسری برای بازبینی و بازگردانی توسط مدیران. */
  async listGloballyHiddenSystemAlerts(actor: ChatActor) {
    this.assertCanManageNotifications(actor);

    const rows = await this.prisma.systemAlertState.findMany({
      where: {
        scope: 'GLOBAL',
        status: 'HIDDEN',
      },
      orderBy: { hiddenAt: 'desc' },
      take: 100,
      include: {
        actor: { select: { id: true, fullName: true, username: true } },
      },
    });

    return { items: rows, total: rows.length };
  }
}
