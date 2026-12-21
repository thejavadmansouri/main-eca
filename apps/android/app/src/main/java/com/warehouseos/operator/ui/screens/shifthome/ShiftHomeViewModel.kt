package com.warehouseos.operator.ui.screens.shifthome

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.KioskOperatorSessionState
import com.warehouseos.operator.data.repository.OfficeRepository
import com.warehouseos.operator.data.repository.OutboxRepository
import com.warehouseos.operator.data.repository.PhotoRepository
import com.warehouseos.operator.data.repository.SessionRepository
import com.warehouseos.operator.data.repository.ShiftChecklistRepository
import com.warehouseos.operator.data.repository.WorkTaskRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.sync.CatalogSyncScheduler
import com.warehouseos.operator.data.sync.SyncScheduler
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

data class ShiftHomeUiState(
    val isStarting: Boolean = false,
    val isLoggingOut: Boolean = false,
    val error: String? = null,
    val controlCenterPendingCount: Int = 0,
    val chatUnreadCount: Int = 0,
    val notificationsUnreadCount: Int = 0,
    val officeKartablCount: Int = 0,
    val kioskOperators: List<KioskOperatorOptionDto> = emptyList(),
    val isKioskDialogOpen: Boolean = false,
    val isLoadingKioskOperators: Boolean = false,
    val isVerifyingKioskPin: Boolean = false,
    val kioskError: String? = null,
    val checklistsData: MyActiveShiftChecklistsResponseDto? = null,
    val activeChecklistTrigger: String? = null,
    val isChecklistLogoutFlow: Boolean = false,
    val isSubmittingChecklist: Boolean = false,
    val checklistError: String? = null,
)

@HiltViewModel
class ShiftHomeViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val sessionRepository: SessionRepository,
    private val outboxRepository: OutboxRepository,
    private val workshopRepository: WorkshopCollaborationRepository,
    private val chatRepository: ChatRepository,
    private val officeRepository: OfficeRepository,
    private val kioskOperatorRepository: KioskOperatorRepository,
    private val shiftChecklistRepository: ShiftChecklistRepository,
    private val eventsSocket: EventsSocket,
    photoRepository: PhotoRepository,
    workTaskRepository: WorkTaskRepository,
    private val syncScheduler: SyncScheduler,
    private val catalogSyncScheduler: CatalogSyncScheduler,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ShiftHomeUiState())
    val uiState: StateFlow<ShiftHomeUiState> = _uiState.asStateFlow()

    val fullName: String
        get() = authRepository.cachedUser()?.fullName.orEmpty()

    val isManager: Boolean
        get() {
            val role = authRepository.cachedUser()?.role
            return role == "ADMIN" || role == "MANAGER"
        }

    val roleLabel: String
        get() = when (authRepository.cachedUser()?.role) {
            "ADMIN" -> "مدیر کل"
            "MANAGER" -> "مدیر کارگاه / انبار"
            "STAFF" -> "اپراتور کارگاه و انبار"
            "SALES" -> "کارشناس فروش"
            else -> ""
        }

    val activeKioskOperator: StateFlow<ActiveKioskOperatorDto?> =
        kioskOperatorRepository.activeOperator

    val kioskSessionState: StateFlow<KioskOperatorSessionState> =
        kioskOperatorRepository.sessionState

    val chatPendingOutboxCount: StateFlow<Int> = chatRepository.pendingOutboxCount
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    init {
        syncScheduler.requestSync()
        catalogSyncScheduler.requestSync()
        catalogSyncScheduler.schedulePeriodic()
        refreshControlCenterCount()
        refreshCommunicationBadges()
        refreshShiftChecklists(autoPromptStart = true)
        viewModelScope.launch {
            eventsSocket.events.collect { event ->
                if (
                    event.type == "chat.message" ||
                    event.type == "notification.created" ||
                    event.type == "office.changed"
                ) {
                    refreshCommunicationBadges()
                }
                if (event.type == "shift-checklist.changed") {
                    refreshShiftChecklists(autoPromptStart = false)
                }
            }
        }
    }

    fun refreshCommunicationBadges() {
        viewModelScope.launch {
            val chatRes = chatRepository.unreadSummary()
            if (chatRes is ApiResult.Success) {
                _uiState.update { it.copy(chatUnreadCount = chatRes.data.totalUnread) }
            }
            val notifRes = chatRepository.unreadNotificationsCount()
            if (notifRes is ApiResult.Success) {
                _uiState.update { it.copy(notificationsUnreadCount = notifRes.data.count) }
            }
            val officeRes = officeRepository.kartabl()
            if (officeRes is ApiResult.Success) {
                _uiState.update { it.copy(officeKartablCount = officeRes.data.counts.totalActionRequired) }
            }
        }
    }

    fun openKioskDialog() {
        _uiState.update { it.copy(isKioskDialogOpen = true, kioskError = null) }
        loadKioskOperators()
    }

    fun dismissKioskDialog() {
        if (_uiState.value.isVerifyingKioskPin) return
        _uiState.update { it.copy(isKioskDialogOpen = false, kioskError = null) }
    }

    fun loadKioskOperators() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingKioskOperators = true, kioskError = null) }
            when (val res = kioskOperatorRepository.listOperators()) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(isLoadingKioskOperators = false, kioskOperators = res.data)
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoadingKioskOperators = false, kioskError = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoadingKioskOperators = false, kioskError = "اتصال به سرور برقرار نشد.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoadingKioskOperators = false, kioskError = "نشست منقضی شده است.")
                }
            }
        }
    }

    fun refreshShiftChecklists(autoPromptStart: Boolean = false) {
        viewModelScope.launch {
            when (val res = shiftChecklistRepository.fetchMyActive(deviceType = "MOBILE")) {
                is ApiResult.Success -> {
                    val data = res.data
                    val shouldOpenStart = autoPromptStart &&
                        data.summary.pendingStart > 0 &&
                        shiftChecklistRepository.shouldAutoPrompt(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = null,
                            trigger = "SHIFT_START",
                        )
                    if (shouldOpenStart) {
                        shiftChecklistRepository.markAutoPrompted(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = null,
                            trigger = "SHIFT_START",
                        )
                    }
                    _uiState.update {
                        it.copy(
                            checklistsData = data,
                            activeChecklistTrigger = if (shouldOpenStart && it.activeChecklistTrigger == null) {
                                "SHIFT_START"
                            } else {
                                it.activeChecklistTrigger
                            },
                            isChecklistLogoutFlow = if (shouldOpenStart && it.activeChecklistTrigger == null) {
                                false
                            } else {
                                it.isChecklistLogoutFlow
                            },
                        )
                    }
                }
                else -> Unit
            }
        }
    }

    fun openChecklistModal(trigger: String, forLogout: Boolean = false) {
        _uiState.update {
            it.copy(
                activeChecklistTrigger = trigger,
                isChecklistLogoutFlow = forLogout,
                checklistError = null,
            )
        }
    }

    fun dismissChecklistModal() {
        _uiState.update {
            it.copy(
                activeChecklistTrigger = null,
                isChecklistLogoutFlow = false,
                checklistError = null,
            )
        }
    }

    fun submitChecklist(
        templateId: String,
        items: List<SubmitShiftChecklistItemRequestDto>,
        note: String?,
        finalize: Boolean,
        continueAfter: Boolean,
        onContinue: () -> Unit = {},
    ) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingChecklist = true, checklistError = null) }
            val workDate = _uiState.value.checklistsData?.workDate
            when (
                val res = shiftChecklistRepository.submitChecklist(
                    templateId = templateId,
                    body = SubmitShiftChecklistRequestDto(
                        workDate = workDate,
                        deviceType = "MOBILE",
                        note = note,
                        finalize = finalize,
                        items = items,
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(isSubmittingChecklist = false, checklistError = null) }
                    val refreshed = shiftChecklistRepository.fetchMyActive(deviceType = "MOBILE")
                    if (refreshed is ApiResult.Success) {
                        _uiState.update { it.copy(checklistsData = refreshed.data) }
                        if (finalize) {
                            val trigger = _uiState.value.activeChecklistTrigger
                            val stillPending = when (trigger) {
                                "SHIFT_START" -> refreshed.data.summary.pendingStart > 0
                                "SHIFT_END" -> refreshed.data.summary.pendingEnd > 0
                                else -> false
                            }
                            if (!stillPending) {
                                dismissChecklistModal()
                                if (continueAfter) onContinue()
                            }
                        }
                    } else if (finalize) {
                        dismissChecklistModal()
                        if (continueAfter) onContinue()
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = "اتصال به سرور برقرار نشد.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = "نشست منقضی شده است.")
                }
            }
        }
    }

    fun verifyKioskPin(employeeId: String, pin: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(isVerifyingKioskPin = true, kioskError = null) }
            val res = kioskOperatorRepository.verifyPin(employeeId, pin)
            _uiState.update { reduceKioskPinResult(it, res) }
            if (res is ApiResult.Success) {
                refreshShiftChecklists(autoPromptStart = true)
            }
        }
    }

    fun clearKioskOperator() {
        kioskOperatorRepository.clearActiveOperator()
    }

    fun clearKioskError() {
        _uiState.update { it.copy(kioskError = null) }
    }

    fun refreshControlCenterCount() {
        if (!isManager) return
        viewModelScope.launch {
            val res = workshopRepository.controlCenter()
            if (res is ApiResult.Success) {
                _uiState.update {
                    it.copy(controlCenterPendingCount = res.data.summary.totalActionableCount)
                }
            }
        }
    }

    val sessionId: StateFlow<String?> = sessionRepository.sessionId

    val pendingCount: StateFlow<Int> = outboxRepository.unsyncedCount
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 0)

    val pendingPhotoCount: StateFlow<Int> = photoRepository.pendingCount
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), 0)

    val failedItems: StateFlow<List<OutboxEntity>> = outboxRepository.failed
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    val pendingWorkCount: StateFlow<Int> = workTaskRepository.tasks
        .map { list -> list.count { it.status != "COMPLETED" && it.status != "CANCELLED" } }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), 0)

    fun syncNow() = syncScheduler.requestSync()

    fun retryFailed(item: OutboxEntity) {
        viewModelScope.launch {
            outboxRepository.retry(item.clientRequestId)
            syncNow()
        }
    }

    fun discardFailed(item: OutboxEntity) {
        viewModelScope.launch {
            outboxRepository.discard(item.clientRequestId)
        }
    }

    fun startShift() {
        if (_uiState.value.isStarting) return
        _uiState.update { it.copy(isStarting = true, error = null) }
        viewModelScope.launch {
            val message = when (val result = sessionRepository.startShift()) {
                is ApiResult.Success -> null
                ApiResult.Unauthorized -> "نشست شما منقضی شده. دوباره وارد شوید"
                is ApiResult.NetworkError -> "اتصال به سرور برقرار نشد. شبکه را بررسی کنید"
                is ApiResult.ServerError -> result.message
            }
            _uiState.update { it.copy(isStarting = false, error = message) }
            if (message == null) {
                refreshShiftChecklists(autoPromptStart = true)
            }
        }
    }

    fun logout(onComplete: () -> Unit = {}) {
        if (_uiState.value.isLoggingOut) return
        _uiState.update { it.copy(isLoggingOut = true) }
        viewModelScope.launch {
            try {
                // تا اتمام logout سرور و پاک‌سازی کش، ناوبری و لغو scope نباید اجرا را قطع کند (STAB-30).
                withContext(NonCancellable) {
                    kioskOperatorRepository.clearActiveOperator()
                    sessionRepository.endShift()
                    authRepository.logout()
                }
            } finally {
                _uiState.update { it.copy(isLoggingOut = false) }
                onComplete()
            }
        }
    }

    companion object {
        /**
         * نگاشت نتیجهٔ بررسی پین کیوسک به وضعیت دیالوگ:
         * هنگام خطا دیالوگ باز می‌ماند تا پیام خطا دیده شود و فقط در موفقیت بسته می‌شود (STAB-32).
         */
        internal fun reduceKioskPinResult(
            current: ShiftHomeUiState,
            result: ApiResult<VerifyKioskPinResponse>,
        ): ShiftHomeUiState = when (result) {
            is ApiResult.Success -> current.copy(
                isVerifyingKioskPin = false,
                kioskError = null,
                isKioskDialogOpen = false,
            )
            is ApiResult.ServerError -> current.copy(
                isVerifyingKioskPin = false,
                kioskError = result.message,
                isKioskDialogOpen = true,
            )
            is ApiResult.NetworkError -> current.copy(
                isVerifyingKioskPin = false,
                kioskError = "ارتباط با سرور برای بررسی PIN برقرار نشد.",
                isKioskDialogOpen = true,
            )
            ApiResult.Unauthorized -> current.copy(
                isVerifyingKioskPin = false,
                kioskError = "نشست ایستگاه منقضی شده است.",
                isKioskDialogOpen = true,
            )
        }
    }
}
