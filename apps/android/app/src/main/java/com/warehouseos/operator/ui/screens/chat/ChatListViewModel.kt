package com.warehouseos.operator.ui.screens.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ChatBookmarkItemDto
import com.warehouseos.operator.data.remote.dto.ChatChannelUnreadDto
import com.warehouseos.operator.data.remote.dto.ChatDirectUnreadDto
import com.warehouseos.operator.data.remote.dto.ChatGroupDto
import com.warehouseos.operator.data.remote.dto.ChatMessageDto
import com.warehouseos.operator.data.remote.dto.StaffOptionDto
import com.warehouseos.operator.data.repository.ChatRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.supervisorScope
import javax.inject.Inject

enum class ChatListTab { CHANNELS, DIRECT, BOOKMARKS }

data class ChatListUiState(
    val isLoading: Boolean = true,
    val isRefreshing: Boolean = false,
    val error: String? = null,
    val isOffline: Boolean = false,
    val activeTab: ChatListTab = ChatListTab.CHANNELS,
    val channels: List<ChatChannelUnreadDto> = emptyList(),
    val groupsByChannelId: Map<String, ChatGroupDto> = emptyMap(),
    val colleagues: List<StaffOptionDto> = emptyList(),
    val directUnreadByUserId: Map<String, ChatDirectUnreadDto> = emptyMap(),
    val bookmarks: List<ChatBookmarkItemDto> = emptyList(),
    val bookmarksLoading: Boolean = false,
    val searchQuery: String = "",
    val searchResults: List<ChatMessageDto> = emptyList(),
    val isSearching: Boolean = false,
)

@HiltViewModel
class ChatListViewModel @Inject constructor(
    private val chatRepository: ChatRepository,
    private val eventsSocket: EventsSocket,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ChatListUiState())
    val uiState: StateFlow<ChatListUiState> = _uiState.asStateFlow()

    val pendingOutboxCount: StateFlow<Int> = chatRepository.pendingOutboxCount
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    val currentUserId: String?
        get() = chatRepository.currentUserId()

    init {
        refresh()
        viewModelScope.launch {
            eventsSocket.events.collect { event ->
                if (event.type == "chat.message") {
                    refresh(silent = true)
                }
            }
        }
    }

    fun selectTab(tab: ChatListTab) {
        _uiState.update { it.copy(activeTab = tab) }
        if (tab == ChatListTab.BOOKMARKS) {
            loadBookmarks()
        }
    }

    fun refresh(silent: Boolean = false) {
        viewModelScope.launch {
            _uiState.update {
                if (silent) it.copy(isRefreshing = true)
                else it.copy(isLoading = it.channels.isEmpty() && it.colleagues.isEmpty(), isRefreshing = true, error = null)
            }
            supervisorScope {
                val summaryDef = async { chatRepository.unreadSummary() }
                val groupsDef = async { chatRepository.chatGroups() }
                val staffDef = async { chatRepository.staffOptions() }

                val summaryRes = summaryDef.await()
                val groupsRes = groupsDef.await()
                val staffRes = staffDef.await()

                val me = chatRepository.currentUserId()
                val groupsMap = (groupsRes as? ApiResult.Success)?.data
                    ?.associateBy { it.channelId }
                    ?: _uiState.value.groupsByChannelId
                val colleagues = (staffRes as? ApiResult.Success)?.data
                    ?.filter { it.id != me }
                    ?: _uiState.value.colleagues

                when (summaryRes) {
                    is ApiResult.Success -> {
                        val dmMap = summaryRes.data.direct.associateBy { it.userId }
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                isRefreshing = false,
                                error = null,
                                isOffline = false,
                                channels = summaryRes.data.channels,
                                groupsByChannelId = groupsMap,
                                colleagues = colleagues,
                                directUnreadByUserId = dmMap,
                            )
                        }
                    }
                    is ApiResult.NetworkError -> {
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                isRefreshing = false,
                                isOffline = true,
                                error = if (it.channels.isEmpty()) "ارتباط با سرور پیام‌رسان برقرار نیست." else null,
                                groupsByChannelId = groupsMap,
                                colleagues = colleagues,
                            )
                        }
                    }
                    is ApiResult.ServerError -> {
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                isRefreshing = false,
                                isOffline = false,
                                error = summaryRes.message,
                            )
                        }
                    }
                    ApiResult.Unauthorized -> {
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                isRefreshing = false,
                                error = "نشست شما منقضی شده است.",
                            )
                        }
                    }
                }
            }
        }
    }

    fun loadBookmarks() {
        viewModelScope.launch {
            _uiState.update { it.copy(bookmarksLoading = true) }
            when (val res = chatRepository.bookmarkedMessages()) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(bookmarks = res.data, bookmarksLoading = false)
                }
                else -> _uiState.update { it.copy(bookmarksLoading = false) }
            }
        }
    }

    fun updateSearchQuery(q: String) {
        _uiState.update { it.copy(searchQuery = q) }
        val trimmed = q.trim()
        if (trimmed.length < 2) {
            _uiState.update { it.copy(searchResults = emptyList(), isSearching = false) }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isSearching = true) }
            when (val res = chatRepository.searchMessages(trimmed)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(searchResults = res.data.items, isSearching = false)
                }
                else -> _uiState.update { it.copy(isSearching = false) }
            }
        }
    }

    fun drainPendingOutbox() {
        viewModelScope.launch {
            chatRepository.drainOutbox()
            refresh(silent = true)
        }
    }
}
