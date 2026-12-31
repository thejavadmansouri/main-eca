package com.warehouseos.operator.ui.screens.chat

import android.net.Uri
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.chat.AudioPlaybackState
import com.warehouseos.operator.data.chat.ChatAudioPlayer
import com.warehouseos.operator.data.chat.ChatAudioRecorder
import com.warehouseos.operator.data.chat.ChatMediaStore
import com.warehouseos.operator.data.local.ChatOutboxEntity
import com.warehouseos.operator.data.local.LocalChatAttachment
import com.warehouseos.operator.data.notifications.ChatAlertGate
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ChatMessageDto
import com.warehouseos.operator.data.remote.dto.ChatPinnedItemDto
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.ui.navigation.Routes
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject

data class ChatThreadUiState(
    val title: String = "گفتگو",
    val isDirect: Boolean = false,
    val conversationKey: String = "general",
    val isLoading: Boolean = true,
    val error: String? = null,
    val isUnauthorized: Boolean = false,
    val isOffline: Boolean = false,
    val messages: List<ChatMessageDto> = emptyList(),
    val pinnedItems: List<ChatPinnedItemDto> = emptyList(),
    val isMuted: Boolean = false,
    val draftText: String = "",
    val pendingAttachments: List<LocalChatAttachment> = emptyList(),
    val replyingTo: ChatMessageDto? = null,
    val highlightedMessageId: String? = null,
    val isRecordingVoice: Boolean = false,
    val recordingSeconds: Int = 0,
    val isCameraOpen: Boolean = false,
    val isSending: Boolean = false,
    val isAddingFiles: Boolean = false,
    val downloadedFiles: Map<String, File> = emptyMap(),
    val downloadingUrls: Set<String> = emptySet(),
    val infoMessage: String? = null,
)

@HiltViewModel
class ChatThreadViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val chatRepository: ChatRepository,
    private val mediaStore: ChatMediaStore,
    private val audioRecorder: ChatAudioRecorder,
    private val audioPlayer: ChatAudioPlayer,
    private val eventsSocket: EventsSocket,
) : ViewModel() {

    private val kind: String = savedStateHandle.get<String>(Routes.ARG_CHAT_KIND) ?: "channel"
    private val targetId: String = savedStateHandle.get<String>(Routes.ARG_CHAT_TARGET) ?: "general"
    private val initialTitle: String = savedStateHandle.get<String>(Routes.ARG_CHAT_TITLE)
        ?.takeIf { it.isNotBlank() } ?: targetId
    private val initialHighlight: String? = savedStateHandle.get<String>(Routes.ARG_CHAT_MESSAGE_ID)
        ?.takeIf { it.isNotBlank() }

    private val isDirect: Boolean = kind == "direct"
    private val channelId: String? = if (isDirect) null else targetId
    private val peerUserId: String? = if (isDirect) targetId else null
    private val conversationKey: String = chatRepository.conversationKey(channelId, peerUserId)

    private val _uiState = MutableStateFlow(
        ChatThreadUiState(
            title = initialTitle,
            isDirect = isDirect,
            conversationKey = conversationKey,
            highlightedMessageId = initialHighlight,
        ),
    )
    val uiState: StateFlow<ChatThreadUiState> = _uiState.asStateFlow()

    val outboxItems: StateFlow<List<ChatOutboxEntity>> =
        chatRepository.observeOutbox(conversationKey)
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val playbackState: StateFlow<AudioPlaybackState> = audioPlayer.state

    val currentUserId: String?
        get() = chatRepository.currentUserId()

    private var recordingTimerJob: Job? = null

    init {
        ChatAlertGate.activeConversationKey = conversationKey
        viewModelScope.launch {
            val savedDraft = chatRepository.loadDraft(conversationKey)
            if (savedDraft.isNotBlank()) {
                _uiState.update { it.copy(draftText = savedDraft) }
            }
        }
        refresh()
        viewModelScope.launch {
            eventsSocket.events.collect { event ->
                if (event.type == "chat.message") {
                    refresh(silent = true)
                }
            }
        }
    }

    override fun onCleared() {
        if (ChatAlertGate.activeConversationKey == conversationKey) {
            ChatAlertGate.activeConversationKey = null
        }
        recordingTimerJob?.cancel()
        audioRecorder.cancel()
        audioPlayer.stop()
        super.onCleared()
    }

    fun decodeOutboxAttachments(row: ChatOutboxEntity): List<LocalChatAttachment> =
        chatRepository.decodeAttachments(row.localAttachmentsJson)

    fun refresh(silent: Boolean = false) {
        viewModelScope.launch {
            if (!silent) {
                _uiState.update { it.copy(isLoading = it.messages.isEmpty(), error = null, isUnauthorized = false) }
            }
            val msgRes = if (isDirect && peerUserId != null) {
                chatRepository.directMessages(peerUserId, limit = 80)
            } else {
                chatRepository.channelMessages(channelId ?: "general", limit = 80)
            }

            when (msgRes) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            error = null,
                            isUnauthorized = false,
                            isOffline = false,
                            messages = msgRes.data,
                        )
                    }
                    // علامت‌گذاری واقعی خوانده‌شدن (پس از باز شدن و نمایش گفتگو)
                    if (isDirect && peerUserId != null) {
                        chatRepository.markDirectRead(peerUserId)
                    } else if (channelId != null) {
                        chatRepository.markChannelRead(channelId)
                    }
                    loadPinsAndMute()
                }
                is ApiResult.NetworkError -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isOffline = true,
                            error = if (it.messages.isEmpty()) "اتصال شبکه برقرار نیست؛ می‌توانید پیام را در صف آفلاین ثبت کنید." else null,
                        )
                    }
                }
                is ApiResult.ServerError -> {
                    val denied = msgRes.code == 403 || msgRes.code == 404
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isOffline = false,
                            isUnauthorized = denied,
                            error = msgRes.message,
                        )
                    }
                }
                ApiResult.Unauthorized -> {
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            isUnauthorized = true,
                            error = "نشست شما منقضی شده است.",
                        )
                    }
                }
            }
        }
    }

    private fun loadPinsAndMute() {
        viewModelScope.launch {
            val pinsRes = chatRepository.pinnedMessages(conversationKey)
            if (pinsRes is ApiResult.Success) {
                _uiState.update { it.copy(pinnedItems = pinsRes.data) }
            }
            val summaryRes = chatRepository.unreadSummary()
            if (summaryRes is ApiResult.Success) {
                val muted = summaryRes.data.mutedConversations.any { it.conversationKey == conversationKey } ||
                    summaryRes.data.channels.any { it.channelId == conversationKey && it.isMuted }
                _uiState.update { it.copy(isMuted = muted) }
            }
        }
    }

    fun updateDraft(text: String) {
        _uiState.update { it.copy(draftText = text) }
        viewModelScope.launch {
            chatRepository.saveDraft(conversationKey, text)
        }
    }

    fun startReply(message: ChatMessageDto) {
        _uiState.update { it.copy(replyingTo = message) }
    }

    fun cancelReply() {
        _uiState.update { it.copy(replyingTo = null) }
    }

    fun openCamera() {
        _uiState.update { it.copy(isCameraOpen = true) }
    }

    fun closeCamera() {
        _uiState.update { it.copy(isCameraOpen = false) }
    }

    fun createCameraCaptureFile(): File = mediaStore.createCameraCaptureFile()

    fun onCameraPhotoCaptured(rawFile: File) {
        viewModelScope.launch {
            val staged = withContext(Dispatchers.IO) { mediaStore.stageCapturedCameraPhoto(rawFile) }
            if (staged == null) {
                _uiState.update { it.copy(infoMessage = "ذخیرهٔ عکس ناموفق بود.") }
                return@launch
            }
            appendAttachment(
                LocalChatAttachment(
                    localPath = staged.absolutePath,
                    type = "image",
                    name = staged.name,
                    mimeType = "image/jpeg",
                ),
            )
        }
    }

    fun onGalleryImagePicked(uri: Uri) {
        viewModelScope.launch {
            val staged = withContext(Dispatchers.IO) { mediaStore.stageCompressedImage(uri) }
            if (staged == null) {
                _uiState.update { it.copy(infoMessage = "خواندن تصویر انتخاب‌شده ناموفق بود.") }
                return@launch
            }
            appendAttachment(
                LocalChatAttachment(
                    localPath = staged.absolutePath,
                    type = "image",
                    name = staged.name,
                    mimeType = "image/jpeg",
                ),
            )
        }
    }

    fun onDocumentsPicked(uris: List<Uri>) {
        val state = _uiState.value
        if (state.isAddingFiles || uris.isEmpty()) return
        if (state.pendingAttachments.size + uris.size > 5) {
            _uiState.update { it.copy(infoMessage = "حداکثر ۵ پیوست در هر پیام مجاز است.") }
            return
        }
        _uiState.update { it.copy(isAddingFiles = true) }
        viewModelScope.launch {
            try {
                for (uri in uris) {
                    val staged = withContext(Dispatchers.IO) { mediaStore.stageDocument(uri) }
                    if (staged == null) {
                        _uiState.update {
                            it.copy(infoMessage = "فایل خوانده نشد. فایل باید غیرخالی و حداکثر ۱۰ مگابایت باشد.")
                        }
                        continue
                    }
                    appendAttachment(
                        LocalChatAttachment(
                            localPath = staged.first.absolutePath,
                            type = "file",
                            name = staged.second,
                            mimeType = "application/octet-stream",
                        ),
                    )
                }
            } finally {
                _uiState.update { it.copy(isAddingFiles = false) }
            }
        }
    }

    fun toggleVoiceRecording() {
        if (_uiState.value.isRecordingVoice) {
            stopVoiceRecording()
        } else {
            startVoiceRecording()
        }
    }

    private fun startVoiceRecording() {
        if (_uiState.value.pendingAttachments.size >= 5) {
            _uiState.update { it.copy(infoMessage = "حداکثر ۵ پیوست در هر پیام مجاز است.") }
            return
        }
        val res = audioRecorder.start()
        if (res.isFailure) {
            _uiState.update {
                it.copy(infoMessage = "شروع ضبط صدا ممکن نشد؛ دسترسی میکروفون را بررسی کنید.")
            }
            return
        }
        _uiState.update { it.copy(isRecordingVoice = true, recordingSeconds = 0) }
        recordingTimerJob?.cancel()
        recordingTimerJob = viewModelScope.launch {
            while (isActive) {
                delay(1_000L)
                _uiState.update { it.copy(recordingSeconds = it.recordingSeconds + 1) }
            }
        }
    }

    private fun stopVoiceRecording() {
        recordingTimerJob?.cancel()
        recordingTimerJob = null
        val clip = audioRecorder.stop()
        _uiState.update { it.copy(isRecordingVoice = false, recordingSeconds = 0) }
        if (clip == null) {
            _uiState.update { it.copy(infoMessage = "صدایی ضبط نشد؛ دوباره تلاش کنید.") }
            return
        }
        appendAttachment(
            LocalChatAttachment(
                localPath = clip.file.absolutePath,
                type = "audio",
                name = clip.file.name,
                mimeType = "audio/mp4",
                duration = clip.formattedDuration(),
            ),
        )
    }

    fun cancelVoiceRecording() {
        recordingTimerJob?.cancel()
        recordingTimerJob = null
        audioRecorder.cancel()
        _uiState.update { it.copy(isRecordingVoice = false, recordingSeconds = 0) }
    }

    private fun appendAttachment(att: LocalChatAttachment) {
        _uiState.update { state ->
            if (state.pendingAttachments.size >= 5) {
                state.copy(infoMessage = "حداکثر ۵ پیوست برای هر پیام مجاز است.")
            } else {
                state.copy(pendingAttachments = state.pendingAttachments + att)
            }
        }
    }

    fun removePendingAttachment(index: Int) {
        _uiState.update { state ->
            val target = state.pendingAttachments.getOrNull(index)
            if (target != null) mediaStore.deleteLocalFile(target.localPath)
            state.copy(
                pendingAttachments = state.pendingAttachments.filterIndexed { i, _ -> i != index },
            )
        }
    }

    fun sendMessage() {
        val state = _uiState.value
        if (state.isUnauthorized || state.isSending || state.isRecordingVoice || state.isAddingFiles) return
        if (state.draftText.isBlank() && state.pendingAttachments.isEmpty()) return

        val textToSend = state.draftText
        val attachmentsToSend = state.pendingAttachments
        val reply = state.replyingTo

        _uiState.update {
            it.copy(
                isSending = true,
                draftText = "",
                pendingAttachments = emptyList(),
                replyingTo = null,
            )
        }

        viewModelScope.launch {
            chatRepository.enqueueAndSend(
                channelId = channelId,
                recipientId = peerUserId,
                content = textToSend,
                attachments = attachmentsToSend,
                replyToId = reply?.id,
                replyPreviewSender = reply?.sender?.fullName,
                replyPreviewContent = reply?.content?.take(80),
            )
            _uiState.update { it.copy(isSending = false) }
            refresh(silent = true)
        }
    }

    fun retryOutbox(clientMessageId: String) {
        viewModelScope.launch {
            chatRepository.retryOutboxItem(clientMessageId)
            refresh(silent = true)
        }
    }

    fun discardOutbox(clientMessageId: String) {
        viewModelScope.launch {
            chatRepository.discardOutboxItem(clientMessageId)
        }
    }

    fun toggleReaction(messageId: String, emoji: String) {
        viewModelScope.launch {
            when (val res = chatRepository.toggleReaction(messageId, emoji)) {
                is ApiResult.Success -> refresh(silent = true)
                is ApiResult.ServerError -> _uiState.update { it.copy(infoMessage = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(infoMessage = "اتصال به سرور برقرار نیست.") }
                ApiResult.Unauthorized -> Unit
            }
        }
    }

    suspend fun editMessage(messageId: String, text: String): String? {
        return when (val res = chatRepository.editMessage(messageId, text)) {
            is ApiResult.Success -> {
                _uiState.update { state ->
                    val reply = state.replyingTo
                    state.copy(
                        replyingTo = if (reply?.id == messageId) reply.copy(content = res.data.content) else reply,
                    )
                }
                refresh(silent = true)
                null
            }
            is ApiResult.ServerError -> res.message
            is ApiResult.NetworkError -> "اتصال به سرور برقرار نیست."
            ApiResult.Unauthorized -> "دوباره وارد حساب کاربری شوید."
        }
    }

    fun togglePin(messageId: String) {
        viewModelScope.launch {
            when (val res = chatRepository.togglePin(messageId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            infoMessage = if (res.data.isPinned) "پیام سنجاق شد." else "سنجاق پیام برداشته شد.",
                        )
                    }
                    refresh(silent = true)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(infoMessage = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(infoMessage = "اتصال به سرور برقرار نیست.") }
                ApiResult.Unauthorized -> Unit
            }
        }
    }

    fun toggleBookmark(messageId: String) {
        viewModelScope.launch {
            when (val res = chatRepository.toggleBookmark(messageId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            infoMessage = if (res.data.isBookmarked) "پیام ذخیره شد." else "از ذخیره‌شده‌ها حذف شد.",
                        )
                    }
                    refresh(silent = true)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(infoMessage = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(infoMessage = "اتصال به سرور برقرار نیست.") }
                ApiResult.Unauthorized -> Unit
            }
        }
    }

    fun toggleMute() {
        val nextMuted = !_uiState.value.isMuted
        viewModelScope.launch {
            when (val res = chatRepository.updateMute(conversationKey, nextMuted)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        isMuted = res.data.isMuted,
                        infoMessage = if (res.data.isMuted) "این گفتگو بی‌صدا شد." else "اعلان این گفتگو فعال شد.",
                    )
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(infoMessage = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(infoMessage = "تغییر وضعیت بی‌صدا ثبت نشد.") }
                ApiResult.Unauthorized -> Unit
            }
        }
    }

    /** دانلود احرازشدهٔ عکس یا ویس پیوست پیام در کش خصوصی کاربر جاری. */
    fun ensureAttachmentDownloaded(url: String, fileNameHint: String? = null) {
        val state = _uiState.value
        if (url.isBlank() || state.downloadedFiles.containsKey(url) || url in state.downloadingUrls) return
        _uiState.update { it.copy(downloadingUrls = it.downloadingUrls + url) }
        viewModelScope.launch {
            when (val res = chatRepository.downloadAttachmentToCache(url, fileNameHint)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        downloadedFiles = it.downloadedFiles + (url to res.data),
                        downloadingUrls = it.downloadingUrls - url,
                    )
                }
                else -> _uiState.update {
                    it.copy(downloadingUrls = it.downloadingUrls - url, infoMessage = "دریافت پیوست ناموفق بود.")
                }
            }
        }
    }

    fun toggleAudioAttachment(url: String, fileNameHint: String? = null) {
        val cached = _uiState.value.downloadedFiles[url]
        if (cached != null && cached.exists()) {
            audioPlayer.toggle(url, cached)
            return
        }
        _uiState.update { it.copy(downloadingUrls = it.downloadingUrls + url) }
        viewModelScope.launch {
            when (val res = chatRepository.downloadAttachmentToCache(url, fileNameHint)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            downloadedFiles = it.downloadedFiles + (url to res.data),
                            downloadingUrls = it.downloadingUrls - url,
                        )
                    }
                    audioPlayer.toggle(url, res.data)
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(downloadingUrls = it.downloadingUrls - url, infoMessage = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(downloadingUrls = it.downloadingUrls - url, infoMessage = "دریافت فایل صوتی ناموفق بود.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(downloadingUrls = it.downloadingUrls - url)
                }
            }
        }
    }

    fun clearInfoMessage() {
        _uiState.update { it.copy(infoMessage = null) }
    }

    fun clearHighlight() {
        _uiState.update { it.copy(highlightedMessageId = null) }
    }
}
