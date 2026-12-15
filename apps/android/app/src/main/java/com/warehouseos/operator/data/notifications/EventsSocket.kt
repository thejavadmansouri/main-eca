package com.warehouseos.operator.data.notifications

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.session.TokenProvider
import com.warehouseos.operator.data.settings.AppSettings
import com.warehouseos.operator.data.settings.SettingsStore
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit
import javax.inject.Inject
import javax.inject.Singleton

/**
 * دروازهٔ تشخیص صفحهٔ بازِ پیام‌رسان — وقتی کاربر در همان گفتگوست، اعلان محلی
 * تکراری روی نوار اعلان پخش نمی‌شود (دقیقاً مشابه [WorkAlertGate]).
 */
object ChatAlertGate {
    @Volatile
    var activeConversationKey: String? = null

    @Volatile
    var notificationsScreenVisible: Boolean = false
}

@Serializable
data class LiveEventDto(
    val type: String = "",
    val channelId: String? = null,
    val messageId: String? = null,
    val recipientId: String? = null,
    val notificationId: String? = null,
)

/**
 * کانال WebSocket سراسری کاردو روی اندروید (`/events/ws?token=<JWT>`).
 *
 * - بدون ارسال متن محرمانه روی سوکت: فقط نوع و شناسهٔ رویداد می‌آید و صفحات یا
 *   سرویس اعلان، دادهٔ مجاز را از REST می‌گیرند.
 * - هنگام دریافت کد بستن `4003` (نشست جایگزین‌شده یا کاربر غیرفعال‌شده) اتصال را
 *   متوقف می‌کند و حلقهٔ تلاش بی‌نتیجه نمی‌سازد.
 */
@Singleton
class EventsSocket internal constructor(
    private val tokenStore: TokenProvider,
    private val settings: AppSettings,
    private val chatRepository: ChatRepository?,
    private val notifier: WorkTaskNotificationManager?,
    private val json: Json,
    okHttpClient: OkHttpClient,
    private val initialReconnectMs: Long = INITIAL_RECONNECT_MS,
) {
    @Inject
    constructor(
        tokenStore: SecureTokenStore,
        settings: SettingsStore,
        chatRepository: ChatRepository,
        notifier: WorkTaskNotificationManager,
        json: Json,
        okHttpClient: OkHttpClient,
    ) : this(
        tokenStore = tokenStore,
        settings = settings,
        chatRepository = chatRepository,
        notifier = notifier,
        json = json,
        okHttpClient = okHttpClient,
        initialReconnectMs = INITIAL_RECONNECT_MS,
    )

    private val client: OkHttpClient = okHttpClient.newBuilder()
        .pingInterval(20, TimeUnit.SECONDS)
        .build()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val _events = MutableSharedFlow<LiveEventDto>(extraBufferCapacity = 32)
    val events: SharedFlow<LiveEventDto> = _events.asSharedFlow()

    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected.asStateFlow()

    @Volatile
    private var running = false

    internal val isRunning: Boolean
        get() = running

    @Volatile
    private var reconnectDelayMs = initialReconnectMs

    @Volatile
    private var reconnectJob: Job? = null

    private var webSocket: WebSocket? = null

    fun start() {
        if (running) return
        running = true
        reconnectDelayMs = initialReconnectMs
        connect()
    }

    fun stop() {
        running = false
        reconnectJob?.cancel()
        reconnectJob = null
        _connected.value = false
        webSocket?.close(NORMAL_CLOSE, "stopped")
        webSocket = null
    }

    private fun connect() {
        if (!running) return
        val token = tokenStore.currentToken()
        val base = SettingsStore.normalizeBaseUrl(settings.baseUrl()).toHttpUrlOrNull()
        if (token.isNullOrBlank() || base == null) {
            scheduleReconnect()
            return
        }

        val url = base.newBuilder()
            .addPathSegments("events/ws")
            .addQueryParameter("token", token)
            .build()

        runCatching { client.newWebSocket(Request.Builder().url(url).build(), listener) }
            .onSuccess { webSocket = it }
            .onFailure { scheduleReconnect() }
    }

    private val listener: WebSocketListener = EventsWebSocketListener()

    internal inner class EventsWebSocketListener : WebSocketListener() {
        override fun onOpen(webSocket: WebSocket, response: Response) {
            reconnectDelayMs = initialReconnectMs
            _connected.value = true
            // بازگشت اتصال → تخلیهٔ فوری پیام‌های صف آفلاین پیام‌رسان
            scope.launch {
                chatRepository?.drainOutbox()
            }
        }

        override fun onMessage(webSocket: WebSocket, text: String) {
            val event = runCatching { json.decodeFromString<LiveEventDto>(text) }.getOrNull()
                ?: return
            if (event.type.isBlank()) return
            _events.tryEmit(event)

            when (event.type) {
                "chat.message" -> handleChatPush(event)
                "notification.created" -> handleNotificationPush()
            }
        }

        override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
            _connected.value = false
            if (!running) {
                this@EventsSocket.webSocket = null
                return
            }
            scheduleReconnect()
        }

        override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
            _connected.value = false
            if (code == AUTH_REVOKED_CLOSE) {
                running = false
                reconnectJob?.cancel()
                reconnectJob = null
                this@EventsSocket.webSocket = null
                webSocket.close(NORMAL_CLOSE, reason)
                return
            }
            webSocket.close(code, reason)
        }

        override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
            _connected.value = false
            if (code == AUTH_REVOKED_CLOSE) {
                running = false
                reconnectJob?.cancel()
                reconnectJob = null
                this@EventsSocket.webSocket = null
                return
            }
            scheduleReconnect()
        }
    }

    private fun handleChatPush(event: LiveEventDto) {
        val repo = chatRepository ?: return
        val notif = notifier ?: return
        scope.launch {
            val me = tokenStore.currentUserId() ?: return@launch
            val summaryRes = repo.unreadSummary()
            if (summaryRes !is ApiResult.Success) return@launch
            val summary = summaryRes.data
            if (summary.totalUnread <= 0) return@launch

            val targetChannelId = event.channelId
            if (!targetChannelId.isNullOrBlank()) {
                val ch = summary.channels.find { it.channelId == targetChannelId } ?: return@launch
                if (ch.unread <= 0 || ch.isMuted) return@launch
                if (ChatAlertGate.activeConversationKey == targetChannelId) return@launch
                if (ch.lastMessage?.senderId == me) return@launch
                val sender = ch.lastMessage?.senderName?.takeIf { it.isNotBlank() } ?: "همکار"
                val snippet = ch.lastMessage?.content?.takeIf { it.isNotBlank() }
                    ?: if (ch.lastMessage?.hasAttachments == true) "پیوست جدید ارسال شد" else "پیام جدید"
                notif.notifyChatMessage(
                    title = ch.name.ifBlank { "پیام‌رسان کاردو" },
                    body = "$sender: $snippet",
                    channelId = targetChannelId,
                    directUserId = null,
                )
            } else {
                val dm = summary.direct.firstOrNull { it.unread > 0 && !it.isMuted } ?: return@launch
                val dmKey = repo.conversationKey(null, dm.userId)
                if (ChatAlertGate.activeConversationKey == dmKey) return@launch
                notif.notifyChatMessage(
                    title = dm.fullName.ifBlank { "پیام مستقیم" },
                    body = "${WorkTaskNotificationManager.faNum(dm.unread)} پیام خوانده‌نشده در گفتگوی مستقیم",
                    channelId = null,
                    directUserId = dm.userId,
                )
            }
        }
    }

    private fun handleNotificationPush() {
        val repo = chatRepository ?: return
        val notif = notifier ?: return
        if (ChatAlertGate.notificationsScreenVisible) return
        scope.launch {
            val res = repo.notificationsPaged(limit = 1, offset = 0, status = "unread")
            if (res !is ApiResult.Success) return@launch
            val latest = res.data.items.firstOrNull() ?: return@launch
            notif.notifyStaffAnnouncement(
                title = latest.title.ifBlank { "اعلان جدید کاردو" },
                body = latest.message.ifBlank { "یک اعلان جدید برای شما ثبت شده است." },
            )
        }
    }

    private fun scheduleReconnect() {
        if (!running) return
        webSocket = null
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            delay(reconnectDelayMs)
            if (!running) return@launch
            reconnectDelayMs = (reconnectDelayMs * 2).coerceAtMost(MAX_RECONNECT_MS)
            connect()
        }
    }

    companion object {
        private const val NORMAL_CLOSE = 1000
        private const val AUTH_REVOKED_CLOSE = 4003
        private const val INITIAL_RECONNECT_MS = 1_500L
        private const val MAX_RECONNECT_MS = 30_000L
    }
}
