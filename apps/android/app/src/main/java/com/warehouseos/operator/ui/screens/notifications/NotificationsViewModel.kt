package com.warehouseos.operator.ui.screens.notifications

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.notifications.ChatAlertGate
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.BulletinDetailDto
import com.warehouseos.operator.data.remote.dto.BulletinItemDto
import com.warehouseos.operator.data.remote.dto.StaffNotificationDto
import com.warehouseos.operator.data.repository.ChatRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

enum class NotificationsTab {
    BULLETINS,
    ALERTS,
}

data class NotificationsUiState(
    val activeTab: NotificationsTab = NotificationsTab.BULLETINS,
    val isLoading: Boolean = true,
    val error: String? = null,
    val unreadOnly: Boolean = false,
    val items: List<StaffNotificationDto> = emptyList(),
    val unreadCount: Int = 0,
    val isUpdating: Boolean = false,
    // فاز ۴: تابلو ابلاغ‌های مرکزی
    val bulletinsLoading: Boolean = true,
    val bulletinsError: String? = null,
    val bulletins: List<BulletinItemDto> = emptyList(),
    val pendingAckCount: Int = 0,
    val retractedIds: Set<String> = emptySet(),
    val selectedBulletin: BulletinDetailDto? = null,
    val detailLoading: Boolean = false,
    val detailError: String? = null,
    val commentDraft: String = "",
    val sendingComment: Boolean = false,
    val actionBanner: String? = null,
)

@HiltViewModel
class NotificationsViewModel @Inject constructor(
    private val chatRepository: ChatRepository,
    private val eventsSocket: EventsSocket,
) : ViewModel() {

    private val _uiState = MutableStateFlow(NotificationsUiState())
    val uiState: StateFlow<NotificationsUiState> = _uiState.asStateFlow()

    init {
        ChatAlertGate.notificationsScreenVisible = true
        refresh()
        viewModelScope.launch {
            eventsSocket.events.collect { event ->
                if (event.type == "notification.created") {
                    refresh()
                    _uiState.value.selectedBulletin?.id?.let { openId ->
                        openBulletin(openId)
                    }
                }
            }
        }
    }

    override fun onCleared() {
        ChatAlertGate.notificationsScreenVisible = false
        super.onCleared()
    }

    fun selectTab(tab: NotificationsTab) {
        _uiState.update { it.copy(activeTab = tab, actionBanner = null) }
    }

    fun setUnreadOnly(unreadOnly: Boolean) {
        _uiState.update { it.copy(unreadOnly = unreadOnly) }
        refreshNotifications()
    }

    fun refresh() {
        refreshBulletins()
        refreshNotifications()
    }

    private fun refreshBulletins() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(bulletinsLoading = it.bulletins.isEmpty(), bulletinsError = null)
            }
            when (val res = chatRepository.listBulletins(limit = 40, offset = 0)) {
                is ApiResult.Success -> {
                    val retractedSet = res.data.retractedIds.toSet()
                    val openId = _uiState.value.selectedBulletin?.id
                    _uiState.update { cur ->
                        cur.copy(
                            bulletinsLoading = false,
                            bulletinsError = null,
                            bulletins = res.data.items,
                            pendingAckCount = res.data.pendingAckCount,
                            retractedIds = retractedSet,
                            // اگر ابلاغی که روی دستگاه باز بود پس گرفته شده، فوراً وضعیت آن بروز شود
                            selectedBulletin = if (openId != null && openId in retractedSet) {
                                cur.selectedBulletin?.copy(
                                    status = "RETRACTED",
                                    isRetractedView = true,
                                    title = "ابلاغ پس‌گرفته‌شده",
                                    message = "این ابلاغ توسط مدیریت پس گرفته شده است.",
                                    comments = emptyList(),
                                    requiresAck = false,
                                    allowComments = false,
                                )
                            } else {
                                cur.selectedBulletin
                            },
                        )
                    }
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(
                        bulletinsLoading = false,
                        bulletinsError = "ارتباط با سرور تابلو ابلاغ‌ها برقرار نشد.",
                    )
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(bulletinsLoading = false, bulletinsError = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(bulletinsLoading = false, bulletinsError = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    private fun refreshNotifications() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = it.items.isEmpty(), error = null) }
            val status = if (_uiState.value.unreadOnly) "unread" else "all"
            when (val res = chatRepository.notificationsPaged(limit = 40, offset = 0, status = status)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = null,
                        items = res.data.items,
                        unreadCount = res.data.unread,
                    )
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "ارتباط با سرور اعلان‌ها برقرار نشد.")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun openBulletin(id: String, preserveBanner: Boolean = false) {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    detailLoading = true,
                    detailError = null,
                    actionBanner = if (preserveBanner) it.actionBanner else null,
                )
            }
            when (val res = chatRepository.bulletinDetail(id)) {
                is ApiResult.Success -> {
                    val detail = res.data
                    _uiState.update {
                        it.copy(
                            detailLoading = false,
                            detailError = null,
                            selectedBulletin = detail,
                        )
                    }
                    if (detail.status == "PUBLISHED" &&
                        detail.myState?.isRecipient == true &&
                        detail.myState.isReadCurrent.not()
                    ) {
                        chatRepository.markBulletinRead(id)
                        refreshBulletins()
                    }
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(detailLoading = false, detailError = "عدم ارتباط با سرور برای دریافت جزئیات ابلاغ.")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(detailLoading = false, detailError = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(detailLoading = false, detailError = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun closeBulletinDetail() {
        _uiState.update {
            it.copy(
                selectedBulletin = null,
                detailLoading = false,
                detailError = null,
                commentDraft = "",
            )
        }
    }

    fun onCommentDraftChanged(value: String) {
        _uiState.update { it.copy(commentDraft = value) }
    }

    fun acknowledgeBulletin(id: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isUpdating = true, actionBanner = null) }
            when (val res = chatRepository.acknowledgeBulletin(id)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isUpdating = false,
                            actionBanner = "مطالعهٔ نسخهٔ ${res.data.version} تأیید شد.",
                        )
                    }
                    refreshBulletins()
                    if (_uiState.value.selectedBulletin?.id == id) {
                        openBulletin(id, preserveBanner = true)
                    }
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isUpdating = false, actionBanner = "ثبت تأیید مطالعه ناموفق بود (عدم اتصال).")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isUpdating = false, actionBanner = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isUpdating = false, actionBanner = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun submitComment() {
        val bulletin = _uiState.value.selectedBulletin ?: return
        val content = _uiState.value.commentDraft.trim()
        if (content.isEmpty() || _uiState.value.sendingComment) return

        viewModelScope.launch {
            _uiState.update { it.copy(sendingComment = true, detailError = null) }
            when (val res = chatRepository.addBulletinComment(bulletin.id, content)) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(sendingComment = false, commentDraft = "") }
                    openBulletin(bulletin.id, preserveBanner = true)
                    refreshBulletins()
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(sendingComment = false, detailError = "ارسال نظر ناموفق بود (عدم اتصال).")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(sendingComment = false, detailError = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(sendingComment = false, detailError = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun markRead(id: String) {
        viewModelScope.launch {
            if (chatRepository.markNotificationRead(id) is ApiResult.Success) {
                refreshNotifications()
            }
        }
    }

    fun markAllRead() {
        viewModelScope.launch {
            _uiState.update { it.copy(isUpdating = true) }
            chatRepository.markAllNotificationsRead()
            _uiState.update { it.copy(isUpdating = false) }
            refreshNotifications()
        }
    }
}
