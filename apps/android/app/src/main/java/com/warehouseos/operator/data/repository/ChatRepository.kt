package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.chat.ChatAttachmentFileAccess
import com.warehouseos.operator.data.local.ChatDao
import com.warehouseos.operator.data.local.ChatDraftEntity
import com.warehouseos.operator.data.local.ChatOutboxEntity
import com.warehouseos.operator.data.local.ChatOutboxStatus
import com.warehouseos.operator.data.local.LocalChatAttachment
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.BatchUpdateCountDto
import com.warehouseos.operator.data.remote.dto.BulletinAckResponseDto
import com.warehouseos.operator.data.remote.dto.BulletinCommentDto
import com.warehouseos.operator.data.remote.dto.BulletinDetailDto
import com.warehouseos.operator.data.remote.dto.BulletinReadResponseDto
import com.warehouseos.operator.data.remote.dto.BulletinsListResponseDto
import com.warehouseos.operator.data.remote.dto.ChatBookmarkItemDto
import com.warehouseos.operator.data.remote.dto.CreateBulletinCommentRequestDto
import com.warehouseos.operator.data.remote.dto.ChatGroupDto
import com.warehouseos.operator.data.remote.dto.ChatMessageDto
import com.warehouseos.operator.data.remote.dto.ChatPinnedItemDto
import com.warehouseos.operator.data.remote.dto.ChatSearchResponseDto
import com.warehouseos.operator.data.remote.dto.ChatUnreadSummaryDto
import com.warehouseos.operator.data.remote.dto.MarkChatReadResponseDto
import com.warehouseos.operator.data.remote.dto.OpenOrderChatGroupResponseDto
import com.warehouseos.operator.data.remote.dto.SendChatAttachmentDto
import com.warehouseos.operator.data.remote.dto.SendChatMessageRequestDto
import com.warehouseos.operator.data.remote.dto.StaffNotificationsPagedResponseDto
import com.warehouseos.operator.data.remote.dto.StaffOptionDto
import com.warehouseos.operator.data.remote.dto.ToggleBookmarkRequestDto
import com.warehouseos.operator.data.remote.dto.ToggleBookmarkResponseDto
import com.warehouseos.operator.data.remote.dto.TogglePinResponseDto
import com.warehouseos.operator.data.remote.dto.ToggleReactionRequestDto
import com.warehouseos.operator.data.remote.dto.ToggleReactionResponseDto
import com.warehouseos.operator.data.remote.dto.UnreadNotificationCountDto
import com.warehouseos.operator.data.remote.dto.UpdateMuteRequestDto
import com.warehouseos.operator.data.remote.dto.UpdateMuteResponseDto
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.session.TokenProvider
import com.warehouseos.operator.data.sync.SyncRequester
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/**
 * مخزن آفلاین‌محور پیام‌رسان و مرکز اعلان‌ها روی اندروید.
 *
 * قواعد مشترک کاردو که اینجا تضمین شده‌اند:
 * - سرور مرجع نهایی داده پایدار است؛ پیام صف‌شده تا پیش از پاسخ 2xx سرور هرگز
 *   به‌عنوان ارسال‌شده نمایش داده نمی‌شود.
 * - تمام ردیف‌های صف آفلاین (`chat_outbox`) و پیش‌نویس‌ها (`chat_draft`) به `userId`
 *   محدودند تا روی تبلت مشترک نشت داده رخ ندهد.
 * - پیوست‌های یک پیام (مثلاً عکس + ویس هم‌زمان) مرحله‌به‌مرحله آپلود و لینک سرورشان
 *   در Room ذخیره می‌شود؛ اگر شبکه وسط ارسال قطع شد، در ارسال مجدد با همان
 *   `clientMessageId` تنها یک پیام با هر دو پیوست روی سرور ثبت می‌شود.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@Singleton
class ChatRepository @Inject constructor(
    private val api: ApiService,
    private val chatDao: ChatDao,
    private val tokenProvider: TokenProvider,
    private val syncRequester: SyncRequester,
    private val files: ChatAttachmentFileAccess,
    private val json: Json,
) {
    private val drainMutex = Mutex()
    private val attachmentListSerializer = ListSerializer(LocalChatAttachment.serializer())

    fun currentUserId(): String? = tokenProvider.currentUserId()?.takeIf { it.isNotBlank() }

    /** کلید استاندارد گفتگو مطابق سرور (کانال/گروه یا dm:<u1>:<u2> مرتب‌شده). */
    fun conversationKey(channelId: String?, peerUserId: String?): String {
        if (!channelId.isNullOrBlank()) return channelId
        val me = currentUserId().orEmpty()
        val peer = peerUserId.orEmpty()
        if (me.isBlank() || peer.isBlank()) return "dm:$peer"
        val pair = listOf(me, peer).sorted()
        return "dm:${pair[0]}:${pair[1]}"
    }

    /** تعداد کل پیام‌های در صف ارسال یا ناموفق برای کاربر جاری. */
    val pendingOutboxCount: Flow<Int> = tokenProvider.activeUserIdFlow.flatMapLatest { userId ->
        if (userId.isNullOrBlank()) flowOf(0) else chatDao.observePendingCount(userId)
    }

    /** فهرست پیام‌های صف‌شده در گفتگوی جاری برای نمایش صادقانه «در صف ارسال / ناموفق». */
    fun observeOutbox(conversationKey: String): Flow<List<ChatOutboxEntity>> =
        tokenProvider.activeUserIdFlow.flatMapLatest { userId ->
            if (userId.isNullOrBlank()) {
                flowOf(emptyList())
            } else {
                chatDao.observeOutboxForConversation(userId, conversationKey)
            }
        }

    fun decodeAttachments(rawJson: String): List<LocalChatAttachment> =
        runCatching { json.decodeFromString(attachmentListSerializer, rawJson) }
            .getOrDefault(emptyList())

    // ── پیش‌نویس مجزا برای هر کاربر ───────────────────────────────────────

    suspend fun loadDraft(conversationKey: String): String {
        val userId = currentUserId() ?: return ""
        return chatDao.getDraft(userId, conversationKey).orEmpty()
    }

    suspend fun saveDraft(conversationKey: String, text: String) {
        val userId = currentUserId() ?: return
        if (text.isBlank()) {
            chatDao.deleteDraft(userId, conversationKey)
        } else {
            chatDao.saveDraft(ChatDraftEntity(userId, conversationKey, text))
        }
    }

    suspend fun clearDraft(conversationKey: String) {
        val userId = currentUserId() ?: return
        chatDao.deleteDraft(userId, conversationKey)
    }

    // ── ارسال آفلاین‌محور با یکتاسازی clientMessageId ─────────────────────

    /**
     * پیام را ابتدا با `clientMessageId` یکتا در صف محلی ثبت می‌کند و بلافاصله تلاش به
     * تخلیهٔ صف می‌کند. در صورت نبود شبکه یا خطای موقت، پیام با وضعیت `PENDING` در صف
     * می‌ماند و `SyncWorker` هنگام وصل شبکه آن را با همان شناسه ارسال می‌کند.
     */
    suspend fun enqueueAndSend(
        channelId: String?,
        recipientId: String?,
        content: String,
        attachments: List<LocalChatAttachment> = emptyList(),
        replyToId: String? = null,
        replyPreviewSender: String? = null,
        replyPreviewContent: String? = null,
    ): String? {
        val userId = currentUserId() ?: return null
        val trimmed = content.trim()
        if (trimmed.isEmpty() && attachments.isEmpty()) return null

        val convKey = conversationKey(channelId, recipientId)
        val clientMessageId = "and_${UUID.randomUUID()}"
        val effectiveContent = trimmed.ifEmpty {
            when {
                attachments.size > 1 -> "[ارسال ${attachments.size} پیوست]"
                attachments.firstOrNull()?.type == "audio" -> {
                    val dur = attachments.first().duration
                    if (!dur.isNullOrBlank()) "🎤 یادداشت صوتی کارگاه ($dur)" else "🎤 یادداشت صوتی کارگاه"
                }
                attachments.firstOrNull()?.type == "image" -> "[تصویر پیوست]"
                else -> "[ارسال فایل: ${attachments.first().name}]"
            }
        }

        val entity = ChatOutboxEntity(
            clientMessageId = clientMessageId,
            userId = userId,
            conversationKey = convKey,
            channelId = channelId,
            recipientId = recipientId,
            content = effectiveContent,
            replyToId = replyToId,
            replyPreviewSender = replyPreviewSender,
            replyPreviewContent = replyPreviewContent,
            localAttachmentsJson = json.encodeToString(attachmentListSerializer, attachments.take(5)),
            status = ChatOutboxStatus.PENDING,
            operatorEmployeeId = tokenProvider.currentOperatorEmployeeId(),
        )
        chatDao.upsertOutbox(entity)
        chatDao.deleteDraft(userId, convKey)

        val reachedServer = drainOutbox()
        if (!reachedServer) {
            syncRequester.requestSync()
        }
        return clientMessageId
    }

    private fun canProcessOutboxItemNow(expectedUserId: String, item: ChatOutboxEntity): Boolean {
        if (tokenProvider.currentUserId() != expectedUserId) return false
        if (tokenProvider.isOperatorTokenExpired()) return false
        val activeOpId = tokenProvider.currentOperatorEmployeeId()
        return if (item.operatorEmployeeId != null) {
            item.operatorEmployeeId == activeOpId
        } else {
            activeOpId == null
        }
    }

    /**
     * تخلیهٔ صف ارسال پیام‌های چت برای کاربر جاری (سریال‌شده با Mutex).
     *
     * خروجی `true` یعنی به سرور دسترسی داشتیم (حتی اگر پیامی به‌دلیل 4xx رد قطعی شده باشد)؛
     * خروجی `false` یعنی شبکه یا سرور ۵xx/429 در دسترس نبوده و WorkManager باید دوباره تلاش کند.
     */
    suspend fun drainOutbox(): Boolean = drainMutex.withLock {
        val userId = currentUserId() ?: return true
        val allPending = chatDao.getPendingOutbox(userId)
        if (allPending.isEmpty()) return true

        // پیام آفلاین اپراتور A هرگز هنگام فعال‌بودن اپراتور B یا انقضای توکن تخلیه نمی‌شود (STAB-28 Addendum).
        val pending = allPending.filter { canProcessOutboxItemNow(userId, it) }
        if (pending.isEmpty()) return allPending.isEmpty()

        for (item in pending) {
            // بازبینی لحظه‌ای هویت اپراتور و انقضا پیش از پردازش تک‌تک اقلام صف
            if (!canProcessOutboxItemNow(userId, item)) {
                return false
            }

            val attachments = decodeAttachments(item.localAttachmentsJson).toMutableList()
            var abortedForNetwork = false
            var permanentError: String? = null

            // مرحله ۱: آپلود پیوست‌های محلی که هنوز URL سرور نگرفته‌اند
            for (i in attachments.indices) {
                if (!canProcessOutboxItemNow(userId, item)) {
                    return false
                }
                val att = attachments[i]
                if (!att.uploadedUrl.isNullOrBlank()) continue

                val file = files.fileAt(att.localPath)
                if (!file.exists() || file.length() <= 0L) {
                    permanentError = "فایل پیوست «${att.name}» روی دستگاه پیدا نشد."
                    break
                }

                val body = file.asRequestBody(att.mimeType.toMediaTypeOrNull())
                val part = MultipartBody.Part.createFormData("file", att.name, body)
                when (val uploadRes = safeApiCall { api.uploadChatAttachment(part) }) {
                    is ApiResult.Success -> {
                        attachments[i] = att.copy(
                            uploadedUrl = uploadRes.data.url,
                            uploadedName = uploadRes.data.name.ifBlank { att.name },
                            uploadedSize = uploadRes.data.size,
                        )
                        // ذخیره فوری URL روی Room تا در قطع شبکه بعدی، این فایل دوباره آپلود نشود
                        chatDao.updateOutboxAttachments(
                            clientMessageId = item.clientMessageId,
                            userId = userId,
                            attachmentsJson = json.encodeToString(attachmentListSerializer, attachments),
                        )
                    }
                    is ApiResult.NetworkError -> {
                        chatDao.updateOutboxStatus(
                            clientMessageId = item.clientMessageId,
                            userId = userId,
                            status = ChatOutboxStatus.PENDING,
                            attempts = item.attemptCount + 1,
                            error = "در انتظار برقراری شبکه برای آپلود پیوست",
                        )
                        abortedForNetwork = true
                        break
                    }
                    ApiResult.Unauthorized -> return true
                    is ApiResult.ServerError -> {
                        if (isTransientStatus(uploadRes.code)) {
                            chatDao.updateOutboxStatus(
                                clientMessageId = item.clientMessageId,
                                userId = userId,
                                status = ChatOutboxStatus.PENDING,
                                attempts = item.attemptCount + 1,
                                error = uploadRes.message,
                            )
                            abortedForNetwork = true
                            break
                        } else {
                            permanentError = uploadRes.message
                            break
                        }
                    }
                }
            }

            if (abortedForNetwork) return false
            if (permanentError != null) {
                chatDao.updateOutboxStatus(
                    clientMessageId = item.clientMessageId,
                    userId = userId,
                    status = ChatOutboxStatus.FAILED,
                    attempts = item.attemptCount + 1,
                    error = permanentError,
                )
                continue
            }

            // بازبینی نهایی پیش از ارسال پیام به سرور پس از اتمام آپلود پیوست‌ها
            if (!canProcessOutboxItemNow(userId, item)) {
                return false
            }

            // مرحله ۲: ثبت پیام نهایی با clientMessageId یکتا و فهرست کامل پیوست‌ها
            val sendAttachments = attachments.mapNotNull { att ->
                val url = att.uploadedUrl ?: return@mapNotNull null
                SendChatAttachmentDto(
                    type = att.type,
                    url = url,
                    name = att.uploadedName ?: att.name,
                    size = att.uploadedSize,
                    duration = att.duration,
                )
            }

            val req = SendChatMessageRequestDto(
                recipientId = item.recipientId,
                channelId = item.channelId,
                content = item.content,
                clientMessageId = item.clientMessageId,
                replyToId = item.replyToId,
                attachments = sendAttachments.takeIf { it.isNotEmpty() },
            )

            when (val sendRes = safeApiCall { api.sendChatMessage(req) }) {
                is ApiResult.Success -> {
                    // فقط پس از تأیید قطعی 2xx سرور، پیام را از صف و فایل‌های موقت را پاک می‌کنیم
                    chatDao.deleteOutboxItem(item.clientMessageId, userId)
                    attachments.forEach { files.deleteLocalFile(it.localPath) }
                }
                is ApiResult.NetworkError -> {
                    chatDao.updateOutboxStatus(
                        clientMessageId = item.clientMessageId,
                        userId = userId,
                        status = ChatOutboxStatus.PENDING,
                        attempts = item.attemptCount + 1,
                        error = "در انتظار برقراری شبکه",
                    )
                    return false
                }
                ApiResult.Unauthorized -> return true
                is ApiResult.ServerError -> {
                    if (isTransientStatus(sendRes.code)) {
                        chatDao.updateOutboxStatus(
                            clientMessageId = item.clientMessageId,
                            userId = userId,
                            status = ChatOutboxStatus.PENDING,
                            attempts = item.attemptCount + 1,
                            error = sendRes.message,
                        )
                        return false
                    } else {
                        chatDao.updateOutboxStatus(
                            clientMessageId = item.clientMessageId,
                            userId = userId,
                            status = ChatOutboxStatus.FAILED,
                            attempts = item.attemptCount + 1,
                            error = sendRes.message,
                        )
                    }
                }
            }
        }
        true
    }

    suspend fun retryOutboxItem(clientMessageId: String): Boolean {
        val userId = currentUserId() ?: return false
        chatDao.retryOutboxItem(clientMessageId, userId)
        val ok = drainOutbox()
        if (!ok) syncRequester.requestSync()
        return ok
    }

    suspend fun discardOutboxItem(clientMessageId: String) {
        val userId = currentUserId() ?: return
        val existing = chatDao.getOutboxItem(clientMessageId, userId)
        chatDao.deleteOutboxItem(clientMessageId, userId)
        existing?.let { row ->
            decodeAttachments(row.localAttachmentsJson).forEach { files.deleteLocalFile(it.localPath) }
        }
    }

    // ── خواندن گفتگوها، پیام‌ها، واکنش، سنجاق، ذخیره، جستجو و بی‌صدا ──────

    suspend fun unreadSummary(): ApiResult<ChatUnreadSummaryDto> =
        safeApiCall { api.chatUnreadSummary() }

    suspend fun chatGroups(): ApiResult<List<ChatGroupDto>> =
        safeApiCall { api.listChatGroups() }

    suspend fun staffOptions(): ApiResult<List<StaffOptionDto>> =
        safeApiCall { api.staffOptions() }

    suspend fun openOrderProjectGroup(orderId: String): ApiResult<OpenOrderChatGroupResponseDto> =
        safeApiCall { api.openOrderProjectChatGroup(orderId) }

    suspend fun channelMessages(
        channelId: String,
        limit: Int = 80,
        before: String? = null,
    ): ApiResult<List<ChatMessageDto>> =
        safeApiCall { api.channelMessages(channelId, limit = limit, before = before) }

    suspend fun directMessages(
        otherUserId: String,
        limit: Int = 80,
        before: String? = null,
    ): ApiResult<List<ChatMessageDto>> =
        safeApiCall { api.directMessages(otherUserId, limit = limit, before = before) }

    suspend fun markChannelRead(channelId: String): ApiResult<MarkChatReadResponseDto> =
        safeApiCall { api.markChannelRead(channelId) }

    suspend fun markDirectRead(otherUserId: String): ApiResult<MarkChatReadResponseDto> =
        safeApiCall { api.markDirectRead(otherUserId) }

    suspend fun toggleReaction(
        messageId: String,
        emoji: String,
    ): ApiResult<ToggleReactionResponseDto> =
        safeApiCall { api.toggleMessageReaction(messageId, ToggleReactionRequestDto(emoji)) }

    suspend fun editMessage(messageId: String, content: String): ApiResult<ChatMessageDto> =
        safeApiCall { api.editChatMessage(messageId, mapOf("content" to content.trim())) }

    suspend fun togglePin(messageId: String): ApiResult<TogglePinResponseDto> =
        safeApiCall { api.toggleMessagePin(messageId) }

    suspend fun pinnedMessages(conversationKey: String): ApiResult<List<ChatPinnedItemDto>> =
        safeApiCall { api.listPinnedMessages(conversationKey) }

    suspend fun toggleBookmark(
        messageId: String,
        note: String? = null,
    ): ApiResult<ToggleBookmarkResponseDto> =
        safeApiCall { api.toggleMessageBookmark(messageId, ToggleBookmarkRequestDto(note)) }

    suspend fun bookmarkedMessages(): ApiResult<List<ChatBookmarkItemDto>> =
        safeApiCall { api.listBookmarkedMessages() }

    suspend fun searchMessages(
        query: String,
        channelId: String? = null,
        otherUserId: String? = null,
        limit: Int = 30,
    ): ApiResult<ChatSearchResponseDto> =
        safeApiCall { api.searchChatMessages(query, channelId, otherUserId, limit) }

    suspend fun updateMute(
        conversationKey: String,
        muted: Boolean,
    ): ApiResult<UpdateMuteResponseDto> =
        safeApiCall {
            api.updateConversationMute(
                UpdateMuteRequestDto(conversationKey = conversationKey, muted = muted),
            )
        }

    /**
     * دانلود احرازشدهٔ پیوست پیام‌رسان (`/notifications/messages/attachments/<uuid>`) در کش
     * خصوصیِ همین کاربر برای نمایش عکس یا پخش صوت بدون URL عمومی.
     *
     * نوشتن ابتدا در فایل موقت هم‌مسیر (`.tmp`) انجام و تنها پس از دریافت کامل، به‌صورت
     * اتمیک به مسیر نهایی منتقل می‌شود تا قطع شبکه وسط جریان فایل خراب در کش باقی نگذارد (STAB-45).
     */
    suspend fun downloadAttachmentToCache(
        attachmentUrl: String,
        fileNameHint: String? = null,
    ): ApiResult<File> {
        val userId = currentUserId() ?: return ApiResult.Unauthorized
        val attachmentId = extractAttachmentId(attachmentUrl)
            ?: return ApiResult.ServerError(400, "آدرس پیوست معتبر نیست.")
        val ext = fileNameHint?.substringAfterLast('.', "").orEmpty()
        val target = files.downloadedFileFor(userId, attachmentId, ext)
        if (target.exists() && target.length() > 0L) {
            return ApiResult.Success(target)
        }
        return withContext(Dispatchers.IO) {
            safeApiCall {
                target.parentFile?.mkdirs()
                val tempFile = File(target.parentFile, "${target.name}.${UUID.randomUUID()}.tmp")
                try {
                    api.downloadChatAttachment(attachmentId).use { body ->
                        val expectedLength = body.contentLength()
                        val copied = body.byteStream().use { input ->
                            FileOutputStream(tempFile).use { output ->
                                val n = input.copyTo(output)
                                output.flush()
                                n
                            }
                        }
                        if (copied <= 0L || !tempFile.exists() || tempFile.length() <= 0L) {
                            throw IOException("فایل دریافت‌شده خالی است.")
                        }
                        if (expectedLength > 0L && copied != expectedLength) {
                            throw IOException("دانلود پیوست ناتمام ماند ($copied از $expectedLength بایت).")
                        }
                    }
                    try {
                        Files.move(
                            tempFile.toPath(),
                            target.toPath(),
                            StandardCopyOption.REPLACE_EXISTING,
                            StandardCopyOption.ATOMIC_MOVE,
                        )
                    } catch (_: AtomicMoveNotSupportedException) {
                        Files.move(
                            tempFile.toPath(),
                            target.toPath(),
                            StandardCopyOption.REPLACE_EXISTING,
                        )
                    }
                    target
                } catch (t: Throwable) {
                    runCatching { tempFile.delete() }
                    throw t
                }
            }
        }
    }

    // ── مرکز اعلان‌ها (StaffNotification) ─────────────────────────────────

    suspend fun notificationsPaged(
        limit: Int = 30,
        offset: Int = 0,
        status: String? = null,
    ): ApiResult<StaffNotificationsPagedResponseDto> =
        safeApiCall { api.myNotificationsPaged(limit = limit, offset = offset, status = status) }

    suspend fun unreadNotificationsCount(): ApiResult<UnreadNotificationCountDto> =
        safeApiCall { api.unreadNotificationsCount() }

    suspend fun markNotificationRead(id: String): ApiResult<BatchUpdateCountDto> =
        safeApiCall { api.markNotificationRead(id) }

    suspend fun markAllNotificationsRead(): ApiResult<BatchUpdateCountDto> =
        safeApiCall { api.markAllNotificationsRead() }

    // ── تابلو ابلاغ‌های مرکزی (فاز ۴) ──────────────────────────────────────

    suspend fun listBulletins(
        limit: Int = 30,
        offset: Int = 0,
        search: String? = null,
    ): ApiResult<BulletinsListResponseDto> =
        safeApiCall { api.listBulletins(limit = limit, offset = offset, search = search) }

    suspend fun bulletinDetail(id: String): ApiResult<BulletinDetailDto> =
        safeApiCall { api.getBulletinDetail(id) }

    suspend fun markBulletinRead(id: String): ApiResult<BulletinReadResponseDto> =
        safeApiCall { api.markBulletinRead(id) }

    suspend fun acknowledgeBulletin(id: String): ApiResult<BulletinAckResponseDto> =
        safeApiCall { api.acknowledgeBulletin(id) }

    suspend fun addBulletinComment(
        id: String,
        content: String,
    ): ApiResult<BulletinCommentDto> =
        safeApiCall { api.addBulletinComment(id, CreateBulletinCommentRequestDto(content.trim())) }

    companion object {
        private val ATTACHMENT_ID_REGEX =
            Regex("""/notifications/messages/attachments/([0-9a-fA-F-]{36})""")

        fun extractAttachmentId(url: String?): String? =
            url?.let { ATTACHMENT_ID_REGEX.find(it)?.groupValues?.getOrNull(1) }

        private fun isTransientStatus(code: Int): Boolean =
            code >= 500 || code == 408 || code == 429
    }
}
