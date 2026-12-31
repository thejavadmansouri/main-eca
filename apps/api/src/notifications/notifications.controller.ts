import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  Req,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { createReadStream, existsSync } from 'fs';
import { NotificationsService } from './notifications.service';
import {
  BulletinQueryDto,
  BulkDeleteNotificationsDto,
  BulkUpdateNotificationsReadDto,
  ChatReferencesQueryDto,
  ClearNotificationsQueryDto,
  CreateBulletinCommentDto,
  CreateBulletinDto,
  CreateChatGroupDto,
  CreateNotificationDto,
  CreateProjectGroupAssetDto,
  DismissSidebarAlertsDto,
  EditMessageDto,
  GlobalAlertHideDto,
  GlobalAlertRestoreDto,
  MessageQueryDto,
  NotificationQueryDto,
  PinnedMessagesQueryDto,
  RestoreBulletinDto,
  RetractBulletinDto,
  SearchMessagesQueryDto,
  SendMessageDto,
  ToggleMessageBookmarkDto,
  ToggleMessageReactionDto,
  UpdateBulletinAudienceDto,
  UpdateBulletinDto,
  UpdateChatGroupDto,
  UpdateConversationMuteDto,
  UpdateDefaultChatChannelDto,
  UpdateProjectGroupSettingsDto,
  UpdateUserNotificationPreferenceDto,
} from './dto/notification.dto';
import { CHAT_UPLOAD_MAX_BYTES } from './chat-files';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles, Role } from '../auth/roles.decorator';

@UseGuards(JwtAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly service: NotificationsService) {}

  /** ارسال اعلان اختصاصی یا عمومی — مدیران یا کاربران دارای notifications:manage */
  @Post()
  sendNotification(@Req() req: any, @Body() dto: CreateNotificationDto) {
    return this.service.sendNotification(
      req.user.userId,
      dto,
      this.actorFromRequest(req),
    );
  }

  /** دریافت اعلان‌های کاربر جاری */
  @Get('my')
  getMyNotifications(@Req() req: any) {
    return this.service.getMyNotifications(req.user.userId);
  }

  /** مرکز اعلان‌ها — فهرست صفحه‌بندی‌شده با فیلتر خوانده‌نشده‌ها */
  @Get('my/paged')
  getMyNotificationsPaged(@Req() req: any, @Query() query: NotificationQueryDto) {
    return this.service.getMyNotificationsPaged(req.user.userId, query);
  }

  /** تعداد اعلان‌های خوانده نشده */
  @Get('unread-count')
  getUnreadCount(@Req() req: any) {
    return this.service.getUnreadCount(req.user.userId);
  }

  /** خلاصهٔ تجمیعی اعلان‌ها به تفکیک هر مسیر سایدبار */
  @Get('sidebar-summary')
  getSidebarSummary(@Req() req: any) {
    return this.service.getSidebarSummary({
      userId: req.user.userId,
      role: req.user.role,
      permissions: req.user.permissions,
      canManageSite: req.user.canManageSite,
    });
  }

  /** پاک‌کردن یک هشدار، همهٔ هشدارهای یک بخش یا کل هشدارهای سایدبار */
  @Post('sidebar-dismiss')
  dismissSidebarAlerts(@Req() req: any, @Body() dto: DismissSidebarAlertsDto) {
    return this.service.dismissSidebarAlerts(req.user.userId, dto);
  }

  /** بازگردانی هشدارهای پاک‌شدهٔ بخش‌ها */
  @Post('sidebar-restore')
  restoreSidebarAlerts(@Req() req: any) {
    return this.service.restoreSidebarAlerts(req.user.userId);
  }

  /** خوانده شدن همه اعلان‌ها */
  @Patch('read-all')
  markAllAsRead(@Req() req: any) {
    return this.service.markAllAsRead(req.user.userId);
  }

  /** تغییر دسته‌جمعی وضعیت خوانده‌شده/خوانده‌نشده برای اعلان‌های انتخاب‌شده */
  @Patch('bulk-read')
  bulkUpdateReadState(@Req() req: any, @Body() dto: BulkUpdateNotificationsReadDto) {
    return this.service.bulkUpdateReadState(req.user.userId, dto);
  }

  /** حذف دسته‌جمعی اعلان‌های انتخاب‌شده */
  @Post('bulk-delete')
  bulkDeleteNotifications(@Req() req: any, @Body() dto: BulkDeleteNotificationsDto) {
    return this.service.bulkDeleteNotifications(req.user.userId, dto);
  }

  /** پاک‌سازی تمام اعلان‌های کاربر (یا فقط خوانده‌شده‌ها / یک نوع خاص) */
  @Delete('clear')
  clearNotifications(@Req() req: any, @Query() query: ClearNotificationsQueryDto) {
    return this.service.clearNotifications(req.user.userId, query);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // فاز ۴: مدیریت مرکزی ابلاغ‌ها، تابلو، نظرات و سیاست سراسری هشدارها
  // (پیش از مسیرهای پارامتری :id تعریف می‌شوند تا تداخل مسیریابی رخ ندهد)
  // ══════════════════════════════════════════════════════════════════════════

  /** گزینه‌های سبک مخاطبان ابلاغ (واحدها، نقش‌ها و پرسنل فعال) بدون نیاز به hr:view */
  @Get('audience-options')
  getAudienceOptions(@Req() req: any) {
    return this.service.getNotificationAudienceOptions(this.actorFromRequest(req));
  }

  /** فهرست تابلو ابلاغ‌ها (به تفکیک مجوز و عضویت مخاطب) */
  @Get('bulletins')
  listBulletins(@Req() req: any, @Query() query: BulletinQueryDto) {
    return this.service.listBulletins(this.actorFromRequest(req), query);
  }

  /** انتشار ابلاغ مرکزی جدید (نسخه ۱) */
  @Post('bulletins')
  createBulletin(@Req() req: any, @Body() dto: CreateBulletinDto) {
    return this.service.createBulletin(this.actorFromRequest(req), dto);
  }

  /** جزئیات یک ابلاغ (همراه نظرات، و برای مدیران: سابقهٔ نسخه‌ها و آمار مطالعه/تأیید) */
  @Get('bulletins/:id')
  getBulletinDetail(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getBulletinDetail(this.actorFromRequest(req), id);
  }

  /** ویرایش محتوای ابلاغ و ثبت نسخهٔ جدید */
  @Patch('bulletins/:id')
  updateBulletin(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBulletinDto,
  ) {
    return this.service.updateBulletin(this.actorFromRequest(req), id, dto);
  }

  /** تغییر مخاطبان ابلاغ (واحدها، نقش‌ها و افراد) با ثبت نسخهٔ جدید */
  @Patch('bulletins/:id/audience')
  updateBulletinAudience(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateBulletinAudienceDto,
  ) {
    return this.service.updateBulletinAudience(this.actorFromRequest(req), id, dto);
  }

  /** پس‌گرفتن ابلاغ برای همهٔ مخاطبان بدون تغییر سند مبدأ یا سابقهٔ ممیزی */
  @Post('bulletins/:id/retract')
  retractBulletin(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetractBulletinDto,
  ) {
    return this.service.retractBulletin(this.actorFromRequest(req), id, dto);
  }

  /** بازیابی ابلاغ پس‌گرفته‌شده */
  @Post('bulletins/:id/restore')
  restoreBulletin(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RestoreBulletinDto,
  ) {
    return this.service.restoreBulletin(this.actorFromRequest(req), id, dto);
  }

  /** ثبت مطالعهٔ نسخهٔ فعلی ابلاغ برای کاربر جاری */
  @Post('bulletins/:id/read')
  markBulletinRead(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.markBulletinRead(this.actorFromRequest(req), id);
  }

  /** تأیید مطالعهٔ نسخه‌دار ابلاغ توسط مخاطب */
  @Post('bulletins/:id/ack')
  acknowledgeBulletin(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.acknowledgeBulletin(this.actorFromRequest(req), id);
  }

  /** ثبت نظر جدید ذیل ابلاغ */
  @Post('bulletins/:id/comments')
  addBulletinComment(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBulletinCommentDto,
  ) {
    return this.service.addBulletinComment(this.actorFromRequest(req), id, dto);
  }

  /** حذف نرم یک نظر ذیل ابلاغ */
  @Delete('bulletins/:id/comments/:commentId')
  deleteBulletinComment(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ) {
    return this.service.deleteBulletinComment(
      this.actorFromRequest(req),
      id,
      commentId,
    );
  }

  /** فهرست هشدارهای محاسبه‌شدهٔ پنهان‌شدهٔ سراسری (فقط مدیران اعلان) */
  @Get('alerts/global-hidden')
  listGloballyHiddenSystemAlerts(@Req() req: any) {
    return this.service.listGloballyHiddenSystemAlerts(this.actorFromRequest(req));
  }

  /** پنهان‌سازی سراسری یک هشدار محاسبه‌شده برای همهٔ کاربران */
  @Post('alerts/global-hide')
  hideSystemAlertGlobally(@Req() req: any, @Body() dto: GlobalAlertHideDto) {
    return this.service.hideSystemAlertGlobally(this.actorFromRequest(req), dto);
  }

  /** بازگردانی سراسری یک هشدار محاسبه‌شده */
  @Post('alerts/global-restore')
  restoreSystemAlertGlobally(@Req() req: any, @Body() dto: GlobalAlertRestoreDto) {
    return this.service.restoreSystemAlertGlobally(this.actorFromRequest(req), dto);
  }

  /** علامت‌گذاری به عنوان خوانده شده */
  @Patch(':id/read')
  markAsRead(@Req() req: any, @Param('id') id: string) {
    return this.service.markAsRead(req.user.userId, id);
  }

  /** بازگرداندن اعلان به حالت خوانده‌نشده */
  @Patch(':id/unread')
  markAsUnread(@Req() req: any, @Param('id') id: string) {
    return this.service.markAsUnread(req.user.userId, id);
  }

  /** حذف یک اعلان */
  @Delete(':id')
  deleteNotification(@Req() req: any, @Param('id') id: string) {
    return this.service.deleteNotification(req.user.userId, id);
  }

  /** دریافت تنظیمات شخصی اعلان‌های کاربر جاری */
  @Get('preferences')
  getPreferences(@Req() req: any) {
    return this.service.getPreferences(req.user.userId);
  }

  /** ذخیره تنظیمات شخصی اعلان‌های کاربر جاری */
  @Patch('preferences')
  updatePreferences(
    @Req() req: any,
    @Body() dto: UpdateUserNotificationPreferenceDto,
  ) {
    return this.service.updatePreferences(req.user.userId, dto);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // چت و پیام‌رسانی داخلی پرسنل
  // ══════════════════════════════════════════════════════════════════════════

  private actorFromRequest(req: any) {
    return {
      userId: req.user.userId,
      role: req.user.role,
      permissions: req.user.permissions,
      canManageSite: req.user.canManageSite,
    };
  }

  /** ارسال پیام چت (با idempotency، پاسخ ساختاری و کنترل مجوز پیوست/ارجاع) */
  @Post('messages')
  sendMessage(@Req() req: any, @Body() dto: SendMessageDto) {
    return this.service.sendMessage(req.user.userId, dto, this.actorFromRequest(req));
  }

  /** جستجوی سرورمحور در پیام‌های مجاز کاربر */
  @Get('messages/search')
  searchMessages(@Req() req: any, @Query() query: SearchMessagesQueryDto) {
    return this.service.searchMessages(req.user.userId, query, this.actorFromRequest(req));
  }

  /** فهرست پیام‌های سنجاق‌شدهٔ یک گفتگو */
  @Get('messages/pins')
  listPinnedMessages(@Req() req: any, @Query() query: PinnedMessagesQueryDto) {
    return this.service.listPinnedMessages(
      req.user.userId,
      query.conversationKey,
      this.actorFromRequest(req),
    );
  }

  /** فهرست پیام‌های ذخیره‌شدهٔ کاربر جاری (با بازبررسی عضویت گروه‌ها) */
  @Get('messages/bookmarks')
  listBookmarkedMessages(@Req() req: any) {
    return this.service.listBookmarkedMessages(req.user.userId, this.actorFromRequest(req));
  }

  /** بی‌صدا کردن یا لغو بی‌صدا کردن یک گفتگو (کانال، گروه یا پیام مستقیم) */
  @Patch('messages/mute')
  updateConversationMute(@Req() req: any, @Body() dto: UpdateConversationMuteDto) {
    return this.service.updateConversationMute(req.user.userId, dto);
  }

  @Patch('messages/:id')
  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN, Role.MANAGER)
  editMessage(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditMessageDto,
  ) {
    return this.service.editMessage(req.user.userId, id, dto.content, this.actorFromRequest(req));
  }

  /**
   * آپلود فایل پیوست (multipart، فیلد `file`).
   * فایل روی دیسک-private می‌نشیند و فقط متادیتا در DB ذخیره می‌شود؛ پاسخ
   * شامل `id/url/type/name/size` است که مستقیماً در پیام قابل استفاده است.
   */
  @Post('messages/attachments')
  @UseInterceptors(
    // Busboy emits "limit" at equality. Allow exactly 10 MiB, as storeChatFile does.
    FileInterceptor('file', { limits: { fileSize: CHAT_UPLOAD_MAX_BYTES + 1 } }),
  )
  uploadChatAttachment(
    @Req() req: any,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.service.uploadChatAttachment(req.user.userId, file);
  }

  /** دریافت احرازشدهٔ فایل پیوست (عکس/صوت inline، بقیه attachment). */
  @Get('messages/attachments/:id')
  async getChatAttachment(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const userId = req.user?.userId ?? req.user?.id;
    const file = await this.service.getChatAttachmentFile(userId, id);
    if (!existsSync(file.absolutePath)) {
      throw new NotFoundException('فایل پیوست روی دیسک یافت نشد.');
    }
    const encodedName = encodeURIComponent(file.fileName);
    res.set({
      'Content-Type': file.mimeType,
      'Content-Disposition': `${file.inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodedName}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=86400',
    });
    return new StreamableFile(createReadStream(file.absolutePath));
  }

  /** دریافت پیام‌های کانال عمومی (general, sales, workshop, ...) */
  @Get('messages/channel/:channelId')
  getChannelMessages(
    @Req() req: any,
    @Param('channelId') channelId: string,
    @Query() query: MessageQueryDto,
  ) {
    return this.service.getChannelMessages(
      req.user.userId,
      channelId,
      query,
      this.actorFromRequest(req),
    );
  }

  /** دریافت پیام‌های گفتگوی مستقیم با یک کاربر دیگر */
  @Get('messages/direct/:otherUserId')
  getDirectMessages(
    @Req() req: any,
    @Param('otherUserId') otherUserId: string,
    @Query() query: MessageQueryDto,
  ) {
    return this.service.getDirectMessages(
      req.user.userId,
      otherUserId,
      query,
      this.actorFromRequest(req),
    );
  }

  /** نمای خوانده‌نشده‌های پیام‌رسان — برای زنگوله و نشانگر کنار کانال‌ها */
  @Get('messages/unread')
  getChatUnreadSummary(@Req() req: any) {
    return this.service.getChatUnreadSummary(req.user.userId);
  }

  /** جستجوی سریع و مجوزمحور سفارش‌ها، فاکتورها، کالاها، دستگاه‌ها، مرخصی‌ها و پرونده‌ها (# و @) */
  @Get('messages/references')
  searchChatReferences(@Req() req: any, @Query() query: ChatReferencesQueryDto) {
    return this.service.searchChatReferences(
      req.user.userId,
      query,
      this.actorFromRequest(req),
    );
  }

  /** ثبت یا حذف واکنش ایموجی روی یک پیام */
  @Post('messages/:id/reactions')
  toggleMessageReaction(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleMessageReactionDto,
  ) {
    return this.service.toggleMessageReaction(req.user.userId, id, dto.emoji);
  }

  /** سنجاق یا برداشتن سنجاق یک پیام در گفتگوی مرتبط */
  @Post('messages/:id/pin')
  toggleMessagePin(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.toggleMessagePin(req.user.userId, id);
  }

  /** ذخیره یا حذف یک پیام از پیام‌های ذخیره‌شدهٔ کاربر */
  @Post('messages/:id/bookmark')
  toggleMessageBookmark(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ToggleMessageBookmarkDto,
  ) {
    return this.service.toggleMessageBookmark(req.user.userId, id, dto?.note);
  }

  /** خوانده‌شدن کل کانال تا همین لحظه */
  @Post('messages/channel/:channelId/read')
  markChannelRead(@Req() req: any, @Param('channelId') channelId: string) {
    return this.service.markChannelRead(req.user.userId, channelId);
  }

  /** خوانده‌شدن پیام‌های مستقیم یک همکار */
  @Post('messages/direct/:otherUserId/read')
  markDirectRead(@Req() req: any, @Param('otherUserId') otherUserId: string) {
    return this.service.markDirectRead(req.user.userId, otherUserId);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // گروه‌های کاری سفارشی (دیتابیسی، مشترک بین همهٔ پرسنل)
  // ══════════════════════════════════════════════════════════════════════════

  /** فهرست گروه‌های عمومی پیش‌فرض با نام/شرح/آیکون سفارشی‌شده. */
  @Get('default-channels')
  listDefaultChatChannels() {
    return this.service.listDefaultChatChannels();
  }

  /** ویرایش نام، شرح و آیکون گروه‌های عمومی پیش‌فرض (مدیران). */
  @Patch('default-channels/:channelId')
  updateDefaultChatChannel(
    @Req() req: any,
    @Param('channelId') channelId: string,
    @Body() dto: UpdateDefaultChatChannelDto,
  ) {
    return this.service.updateDefaultChatChannel(
      req.user.userId,
      channelId,
      dto,
      req.user.role,
    );
  }

  /** گروه‌هایی که کاربر جاری عضو آن‌هاست. */
  @Get('groups')
  listChatGroups(@Req() req: any) {
    return this.service.listChatGroups(req.user.userId, req.user.role);
  }

  @Get('groups/by-order/:orderId')
  getChatGroupByOrder(@Req() req: any, @Param('orderId') orderId: string) {
    return this.service.getChatGroupByOrderForUser(req.user.userId, orderId);
  }

  /** بازکردن یا ایجاد گروه پروژه یک سفارش از تبلت ایستگاه یا صفحه سفارش (برای پرسنل مجاز کارگاه) */
  @Post('groups/by-order/:orderId/open')
  openOrderProjectChatGroup(@Req() req: any, @Param('orderId') orderId: string) {
    return this.service.openOrderProjectChatGroup(
      req.user.userId,
      orderId,
      this.actorFromRequest(req),
    );
  }

  @Get('groups/:id/project-info')
  getProjectGroupInfo(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.getProjectGroupInfo(req.user.userId, id, req.user.role);
  }

  @Patch('groups/:id/project-settings')
  updateProjectGroupSettings(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectGroupSettingsDto,
  ) {
    return this.service.updateProjectGroupSettings(req.user.userId, id, dto, req.user.role);
  }

  @Post('groups/:id/project-assets')
  createProjectGroupAsset(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateProjectGroupAssetDto,
  ) {
    return this.service.createProjectGroupAsset(req.user.userId, id, dto, req.user.role);
  }

  @Delete('groups/:id/project-assets/:assetId')
  deleteProjectGroupAsset(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assetId', ParseUUIDPipe) assetId: string,
  ) {
    return this.service.deleteProjectGroupAsset(req.user.userId, id, assetId, req.user.role);
  }

  @Post('groups')
  createChatGroup(@Req() req: any, @Body() dto: CreateChatGroupDto) {
    return this.service.createChatGroup(req.user.userId, dto);
  }

  @Patch('groups/:id')
  updateChatGroup(
    @Req() req: any,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateChatGroupDto,
  ) {
    return this.service.updateChatGroup(req.user.userId, id, dto, req.user.role);
  }

  @Delete('groups/:id')
  deleteChatGroup(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.deleteChatGroup(req.user.userId, id, req.user.role);
  }

  @Post('groups/:id/leave')
  leaveChatGroup(@Req() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.leaveChatGroup(req.user.userId, id);
  }
}
