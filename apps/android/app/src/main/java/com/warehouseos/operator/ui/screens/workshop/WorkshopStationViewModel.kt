package com.warehouseos.operator.ui.screens.workshop

import androidx.core.net.toUri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.notifications.LiveEventDto
import com.warehouseos.operator.data.photo.PhotoStore
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.ConsumeOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.CreateOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.CreateShiftHandoverRequestDto
import com.warehouseos.operator.data.remote.dto.DefectDossierDto
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.ReportDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.StationBatchRejectedPieceDto
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHistoryResponseDto
import com.warehouseos.operator.data.remote.dto.StationMemoryFeedItemDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.KioskOperatorSessionState
import com.warehouseos.operator.data.repository.ShiftChecklistRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.repository.WorkshopOperationsRepository
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.faNum
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File
import javax.inject.Inject
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class PieceTargetRef(
    val partId: String,
    val partName: String,
    val pieceIndex: Int,
    val barcode: String,
    val lengthMm: Double,
    val widthMm: Double,
) {
    val key: String get() = "$partId:$pieceIndex"
}

enum class StationViewTab {
    QUEUE,
    HISTORY,
}

enum class QcDefectAction {
    /** برگشت قطعه معیوب به مرحله قبلی */
    RETURN_TO_PREVIOUS_STAGE,
    /** ارجاع قطعه معیوب به مدیر (مرکز کنترل) */
    ESCALATE_TO_MANAGER,
}

data class QcGateDialogState(
    val order: StationOrderDto,
    val availablePieces: List<PieceTargetRef>,
    /** اگر کاربر روی تحویل یک قطعه خاص کلیک کرده باشد فقط همان قطعه هدف است؛ اگر روی دکمه کلی سفارش کلیک کرده باشد همه قطعات آماده هدف‌اند. */
    val targetApprovePieces: List<PieceTargetRef>,
    /** گام ۱: پرسش «آیا تمام قطعات مورد تایید هستند؟» | گام ۲: فرم انتخاب قطعه مشکل‌دار + عکس + دلیل + برگشت/ارجاع به مدیر */
    val step: Int = 1,
    val selectedDefectiveKey: String = "",
    val defectReason: String = "SAW_CHIP",
    val defectNotes: String = "",
    val action: QcDefectAction = QcDefectAction.RETURN_TO_PREVIOUS_STAGE,
    val alsoApproveHealthyPieces: Boolean = false,
    val localPhotoFile: File? = null,
    val isCapturingCamera: Boolean = false,
    val isSubmitting: Boolean = false,
)

data class WorkshopStationUiState(
    val isLoading: Boolean = true,
    val workstations: List<WorkstationDto> = emptyList(),
    val selectedStationCode: String = "SAW",
    val stationInfo: WorkstationDto? = null,
    val orders: List<StationOrderDto> = emptyList(),
    val operators: List<WorkshopOperatorDto> = emptyList(),
    val currentUserId: String = "",
    val currentUserName: String = "",
    val currentUserRole: String = "STAFF",
    val busyKey: String? = null,
    val isScanning: Boolean = false,
    /** وضعیت قطعات علامت‌خورده روی نقشه اسمارت‌کات به تفکیک `orderId -> Set<pieceKey>` (فقط تغییر رنگ، بدون حذف از روی ورق!) */
    val cutPiecesByOrder: Map<String, Set<String>> = emptyMap(),
    /** قطعات انتخاب‌شده برای چاپ انتخابی لیبل به تفکیک `orderId -> Set<pieceKey>` */
    val selectedLabelsByOrder: Map<String, Set<String>> = emptyMap(),
    /** قطعاتی که لیبل آنها در همین نشست با موفقیت چاپ شده است (`orderId -> Set<pieceKey>`) */
    val printedLabelsByOrder: Map<String, Set<String>> = emptyMap(),
    val autoPrintOnCut: Boolean = false,
    val isPrintingLabels: Boolean = false,
    val printProgressText: String? = null,
    /** موجودی پرتی‌های آزاد در انبار پرتی (`status = AVAILABLE`) برای نمایش گرافیکی در ایستگاه برش */
    val availableOffcuts: List<OffcutItemDto> = emptyList(),
    /** شناسه‌های پرتی در حال ثبت مصرف از انبار پرتی */
    val consumingOffcutIds: Set<String> = emptySet(),
    /** تکه‌های اضافه ثبت‌شده در انبار پرتی از روی نقشه برش (`offcutKey -> OffcutItemDto`) */
    val savedOutgoingOffcuts: Map<String, OffcutItemDto> = emptyMap(),
    /** کلیدهای پرتی خروجی در حال ثبت و چاپ لیبل */
    val savingOffcutKeys: Set<String> = emptySet(),
    /** شناسه‌های پرتی که لیبل ۵۰×۵۰ آنها چاپ شده است */
    val printedOffcutIds: Set<String> = emptySet(),
    /** سفارش‌هایی که اپراتور بازچینی گرافیکی مستقیم روی پرتی‌های انبار را برایشان فعال کرده است */
    val recomputeWithOffcutsOrders: Set<String> = emptySet(),
    /** پیشنهادهای پرتی منطبق با هر سفارش در ایستگاه برش (SAW) */
    val offcutSuggestionsByOrder: Map<String, OrderOffcutSuggestionsResponseDto> = emptyMap(),
    /** قطعه فعال انتخاب‌شده برای نمایش گرافیکی در ایستگاه‌های EDGE و CNC */
    val activeVisualPartByOrder: Map<String, String> = emptyMap(),
    /** شیت بررسی و تحویل‌گیری سفارش ورودی از ایستگاه قبل (تأیید کامل یا انتخاب چندتایی قطعات معیوب) */
    val incomingReview: IncomingReviewSheetState? = null,
    val qcGate: QcGateDialogState? = null,
    /** تب فعال ایستگاه: صف کار فعال یا تاریخچهٔ سفارش‌ها و قطعات عبورکرده */
    val activeTab: StationViewTab = StationViewTab.QUEUE,
    val stationHistory: StationHistoryResponseDto? = null,
    val isHistoryLoading: Boolean = false,
    val historyError: String? = null,
    val historySearch: String = "",
    val historyStatusFilter: String = "ALL",
    val defectDossiers: List<DefectDossierDto> = emptyList(),
    val stationMemory: List<StationMemoryFeedItemDto> = emptyList(),
    val isSubmittingHandover: Boolean = false,
    val activeKioskOperator: ActiveKioskOperatorDto? = null,
    val kioskSessionState: KioskOperatorSessionState = KioskOperatorSessionState(),
    val kioskOperators: List<KioskOperatorOptionDto> = emptyList(),
    val isKioskDialogOpen: Boolean = false,
    val isLoadingKioskOperators: Boolean = false,
    val isVerifyingKioskPin: Boolean = false,
    val kioskError: String? = null,
    val isQueueStale: Boolean = false,
    val error: String? = null,
    val successMessage: String? = null,
    val checklistsData: MyActiveShiftChecklistsResponseDto? = null,
    val activeChecklistTrigger: String? = null,
    val checklistPendingEndAction: String? = null, // "HANDOVER" | "CLEAR_OPERATOR"
    val isSubmittingChecklist: Boolean = false,
    val checklistError: String? = null,
) {
    val isManager: Boolean
        get() = currentUserRole == "ADMIN" || currentUserRole == "MANAGER"

    fun canManageOrderCollaboration(order: StationOrderDto): Boolean {
        if (isManager) return true
        if (stationInfo?.assignedUserId == currentUserId && currentUserId.isNotBlank()) return true
        return order.collaborators.any {
            it.userId == currentUserId && it.role == "LEAD" && it.status == "ACTIVE"
        }
    }
}

@HiltViewModel
class WorkshopStationViewModel private constructor(
    private val repository: WorkshopCollaborationRepository,
    private val operationsRepository: WorkshopOperationsRepository,
    private val chatRepository: ChatRepository,
    authRepository: AuthRepository,
    private val labelPrinter: WorkshopLabelPrinter,
    private val photoStore: PhotoStore?,
    private val kioskOperatorRepository: KioskOperatorRepository?,
    private val workshopEvents: Flow<LiveEventDto>?,
    private val shiftChecklistRepository: ShiftChecklistRepository? = null,
    @Suppress("UNUSED_PARAMETER") forTest: Boolean,
) : ViewModel() {

    @Inject
    constructor(
        repository: WorkshopCollaborationRepository,
        operationsRepository: WorkshopOperationsRepository,
        chatRepository: ChatRepository,
        authRepository: AuthRepository,
        labelPrinter: WorkshopLabelPrinter,
        photoStore: PhotoStore,
        kioskOperatorRepository: KioskOperatorRepository,
        shiftChecklistRepository: ShiftChecklistRepository,
        eventsSocket: EventsSocket,
    ) : this(
        repository,
        operationsRepository,
        chatRepository,
        authRepository,
        labelPrinter,
        photoStore,
        kioskOperatorRepository,
        eventsSocket.events,
        shiftChecklistRepository,
        false,
    )

    internal constructor(
        repository: WorkshopCollaborationRepository,
        operationsRepository: WorkshopOperationsRepository,
        chatRepository: ChatRepository,
        authRepository: AuthRepository,
        labelPrinter: WorkshopLabelPrinter,
    ) : this(
        repository,
        operationsRepository,
        chatRepository,
        authRepository,
        labelPrinter,
        null,
        null,
        null,
        null,
        true,
    )

    internal constructor(
        repository: WorkshopCollaborationRepository,
        operationsRepository: WorkshopOperationsRepository,
        chatRepository: ChatRepository,
        authRepository: AuthRepository,
        labelPrinter: WorkshopLabelPrinter,
        kioskOperatorRepository: KioskOperatorRepository?,
    ) : this(
        repository,
        operationsRepository,
        chatRepository,
        authRepository,
        labelPrinter,
        null,
        kioskOperatorRepository,
        null,
        null,
        true,
    )

    internal constructor(
        repository: WorkshopCollaborationRepository,
        operationsRepository: WorkshopOperationsRepository,
        chatRepository: ChatRepository,
        authRepository: AuthRepository,
        labelPrinter: WorkshopLabelPrinter,
        workshopEvents: Flow<LiveEventDto>?,
    ) : this(
        repository,
        operationsRepository,
        chatRepository,
        authRepository,
        labelPrinter,
        null,
        null,
        workshopEvents,
        null,
        true,
    )

    private val currentUser = authRepository.cachedUser()
    private val stationUserId: String = currentUser?.id.orEmpty()
    private val stationUserName: String =
        currentUser?.fullName?.takeIf { it.isNotBlank() } ?: currentUser?.username.orEmpty()
    private val stationUserRole: String = currentUser?.role ?: "STAFF"
    private var stationEpoch: Long = 0L
    private var queueLoadJob: Job? = null
    private var historyLoadJob: Job? = null
    private var opsLoadJob: Job? = null
    private var offcutLoadJob: Job? = null
    private val suggestionJobs = mutableListOf<Job>()

    private fun isStationCurrent(expectedEpoch: Long, stationCode: String): Boolean =
        stationEpoch == expectedEpoch &&
            WorkshopCollaborationRepository.normalizeCode(_uiState.value.selectedStationCode) ==
            WorkshopCollaborationRepository.normalizeCode(stationCode)

    private fun cancelStationBackgroundLoads() {
        queueLoadJob?.cancel()
        historyLoadJob?.cancel()
        opsLoadJob?.cancel()
        offcutLoadJob?.cancel()
        suggestionJobs.forEach { it.cancel() }
        suggestionJobs.clear()
    }

    private val _uiState = MutableStateFlow(
        applyKioskSession(
            state = WorkshopStationUiState(
                currentUserId = stationUserId,
                currentUserName = stationUserName,
                currentUserRole = stationUserRole,
            ),
            session = kioskOperatorRepository?.sessionState?.value ?: KioskOperatorSessionState(),
            stationUserId = stationUserId,
            stationUserName = stationUserName,
            stationUserRole = stationUserRole,
        ),
    )
    val uiState: StateFlow<WorkshopStationUiState> = _uiState.asStateFlow()

    init {
        if (kioskOperatorRepository != null) {
            viewModelScope.launch {
                var previousOpId = kioskOperatorRepository.sessionState.value.activeOperator?.employeeId
                kioskOperatorRepository.sessionState.collect { session ->
                    _uiState.update { state ->
                        applyKioskSession(
                            state = state,
                            session = session,
                            stationUserId = stationUserId,
                            stationUserName = stationUserName,
                            stationUserRole = stationUserRole,
                        )
                    }
                    val nextOpId = session.activeOperator?.employeeId
                    if (nextOpId != previousOpId) {
                        previousOpId = nextOpId
                        if (_uiState.value.workstations.isNotEmpty()) {
                            refresh()
                        }
                        refreshShiftChecklists(autoPromptStart = true)
                    }
                }
            }
        }
        if (workshopEvents != null) {
            viewModelScope.launch {
                workshopEvents.collect { event ->
                    if (event.type == "workshop.changed") {
                        if (_uiState.value.workstations.isNotEmpty()) {
                            refresh()
                        } else {
                            loadInitial()
                        }
                    } else if (event.type == "shift-checklist.changed") {
                        refreshShiftChecklists(autoPromptStart = false)
                    }
                }
            }
        }
        loadInitial()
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
        val kioskRepo = kioskOperatorRepository ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isLoadingKioskOperators = true, kioskError = null) }
            when (val res = kioskRepo.listOperators()) {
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

    fun verifyKioskPin(employeeId: String, pin: String) {
        val kioskRepo = kioskOperatorRepository ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isVerifyingKioskPin = true, kioskError = null) }
            val res = kioskRepo.verifyPin(employeeId, pin)
            _uiState.update { reduceKioskPinResult(it, res) }
        }
    }

    fun clearKioskOperator() {
        kioskOperatorRepository?.clearActiveOperator()
    }

    fun clearKioskError() {
        _uiState.update { it.copy(kioskError = null) }
    }

    fun refreshShiftChecklists(autoPromptStart: Boolean = false) {
        val repo = shiftChecklistRepository ?: return
        val stationCode = _uiState.value.selectedStationCode.ifBlank { null }
        viewModelScope.launch {
            when (
                val res = repo.fetchMyActive(
                    stationCode = stationCode,
                    deviceType = "STATION_TABLET",
                )
            ) {
                is ApiResult.Success -> {
                    val data = res.data
                    val shouldOpenStart = autoPromptStart &&
                        data.summary.pendingStart > 0 &&
                        repo.shouldAutoPrompt(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = stationCode,
                            trigger = "SHIFT_START",
                        )
                    if (shouldOpenStart) {
                        repo.markAutoPrompted(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = stationCode,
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
                            checklistPendingEndAction = if (shouldOpenStart && it.activeChecklistTrigger == null) {
                                null
                            } else {
                                it.checklistPendingEndAction
                            },
                        )
                    }
                }
                else -> Unit
            }
        }
    }

    fun openChecklistModal(trigger: String, pendingEndAction: String? = null) {
        _uiState.update {
            it.copy(
                activeChecklistTrigger = trigger,
                checklistPendingEndAction = pendingEndAction,
                checklistError = null,
            )
        }
    }

    fun dismissChecklistModal() {
        _uiState.update {
            it.copy(
                activeChecklistTrigger = null,
                checklistPendingEndAction = null,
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
        val repo = shiftChecklistRepository ?: return
        val stationCode = _uiState.value.selectedStationCode.ifBlank { null }
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingChecklist = true, checklistError = null) }
            val workDate = _uiState.value.checklistsData?.workDate
            when (
                val res = repo.submitChecklist(
                    templateId = templateId,
                    body = SubmitShiftChecklistRequestDto(
                        workDate = workDate,
                        stationCode = stationCode,
                        deviceType = "STATION_TABLET",
                        note = note,
                        finalize = finalize,
                        items = items,
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(isSubmittingChecklist = false, checklistError = null) }
                    val refreshed = repo.fetchMyActive(
                        stationCode = stationCode,
                        deviceType = "STATION_TABLET",
                    )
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

    private fun loadInitial() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val operatorsResult = repository.operators()
            val operators = (operatorsResult as? ApiResult.Success)?.data.orEmpty()

            when (val wsResult = repository.workstations()) {
                is ApiResult.Success -> {
                    val activeStations = wsResult.data.filter { it.isActive }.ifEmpty { defaultFallbackStations() }
                    val myAssigned = activeStations.firstOrNull {
                        !it.assignedUserId.isNullOrBlank() && it.assignedUserId == _uiState.value.currentUserId
                    }
                    val initialCode = myAssigned?.code
                        ?: activeStations.firstOrNull { WorkshopCollaborationRepository.normalizeCode(it.code) == "SAW" }?.code
                        ?: activeStations.first().code

                    val epoch = stationEpoch
                    _uiState.update {
                        it.copy(
                            workstations = activeStations,
                            operators = operators,
                            selectedStationCode = initialCode,
                        )
                    }
                    loadQueue(initialCode, epoch)
                    refreshShiftChecklists(autoPromptStart = true)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "اتصال به سرور کارگاه برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = wsResult.message)
                }
            }
        }
    }

    fun selectStation(stationCode: String) {
        if (
            WorkshopCollaborationRepository.normalizeCode(_uiState.value.selectedStationCode) ==
            WorkshopCollaborationRepository.normalizeCode(stationCode) &&
            !_uiState.value.isLoading
        ) {
            return
        }
        val epoch = ++stationEpoch
        cancelStationBackgroundLoads()
        _uiState.value.qcGate?.localPhotoFile?.let { runCatching { it.delete() } }
        _uiState.update {
            it.copy(
                isLoading = true,
                selectedStationCode = stationCode,
                orders = emptyList(),
                qcGate = null,
                incomingReview = null,
                isQueueStale = false,
                stationHistory = null,
                historyError = null,
                defectDossiers = emptyList(),
                stationMemory = emptyList(),
                availableOffcuts = emptyList(),
                offcutSuggestionsByOrder = emptyMap(),
                error = null,
            )
        }
        queueLoadJob = viewModelScope.launch {
            loadQueue(stationCode, epoch)
        }
        refreshShiftChecklists(autoPromptStart = true)
        if (_uiState.value.activeTab == StationViewTab.HISTORY) {
            triggerHistoryLoad(stationCode, expectedEpoch = epoch)
            loadStationDefectsAndMemory(stationCode, expectedEpoch = epoch)
        }
    }

    fun selectStationTab(tab: StationViewTab) {
        _uiState.update { it.copy(activeTab = tab) }
        if (tab == StationViewTab.HISTORY) {
            val code = _uiState.value.selectedStationCode
            val epoch = stationEpoch
            if (_uiState.value.stationHistory == null || _uiState.value.stationHistory?.stationCode != WorkshopCollaborationRepository.normalizeCode(code)) {
                triggerHistoryLoad(code, expectedEpoch = epoch)
            }
            loadStationDefectsAndMemory(code, expectedEpoch = epoch)
        }
    }

    fun updateHistorySearch(query: String) {
        _uiState.update { it.copy(historySearch = query) }
        triggerHistoryLoad(_uiState.value.selectedStationCode, debounceMs = 250L, expectedEpoch = stationEpoch)
    }

    fun selectHistoryStatusFilter(status: String) {
        _uiState.update { it.copy(historyStatusFilter = status) }
        triggerHistoryLoad(_uiState.value.selectedStationCode, expectedEpoch = stationEpoch)
    }

    fun refresh() {
        val code = _uiState.value.selectedStationCode
        val epoch = stationEpoch
        queueLoadJob?.cancel()
        queueLoadJob = viewModelScope.launch {
            loadQueue(code, epoch)
        }
        if (_uiState.value.activeTab == StationViewTab.HISTORY) {
            triggerHistoryLoad(code, expectedEpoch = epoch)
            loadStationDefectsAndMemory(code, expectedEpoch = epoch)
        }
    }

    private fun triggerHistoryLoad(
        stationCode: String,
        debounceMs: Long = 0L,
        expectedEpoch: Long = stationEpoch,
    ) {
        historyLoadJob?.cancel()
        historyLoadJob = viewModelScope.launch {
            if (debounceMs > 0L) delay(debounceMs)
            if (!isStationCurrent(expectedEpoch, stationCode)) return@launch
            loadHistory(stationCode, expectedEpoch)
        }
    }

    private suspend fun loadHistory(stationCode: String, expectedEpoch: Long = stationEpoch) {
        if (!isStationCurrent(expectedEpoch, stationCode)) return
        val current = _uiState.value
        _uiState.update { it.copy(isHistoryLoading = true, historyError = null) }
        val res = repository.stationHistory(
            stationCode = stationCode,
            q = current.historySearch,
            status = current.historyStatusFilter,
        )
        // جلوگیری از اعمال پاسخ دیرهنگام ایستگاه قبلی پس از تعویض سریع ایستگاه
        if (!isStationCurrent(expectedEpoch, stationCode)) return
        when (res) {
            is ApiResult.Success -> _uiState.update {
                it.copy(
                    isHistoryLoading = false,
                    stationHistory = res.data,
                    historyError = null,
                )
            }
            is ApiResult.NetworkError -> _uiState.update {
                it.copy(isHistoryLoading = false, historyError = "ارتباط با شبکه کارگاه قطع است")
            }
            ApiResult.Unauthorized -> _uiState.update {
                it.copy(isHistoryLoading = false, historyError = "نشست کاربری منقضی شده است")
            }
            is ApiResult.ServerError -> _uiState.update {
                it.copy(isHistoryLoading = false, historyError = res.message)
            }
        }
    }

    private suspend fun loadQueue(stationCode: String, expectedEpoch: Long = stationEpoch) {
        if (!isStationCurrent(expectedEpoch, stationCode)) return
        _uiState.update { it.copy(isLoading = true, error = null) }
        val q = repository.stationQueue(stationCode)
        // اگر کاربر در حین واکشی ایستگاه را عوض کرده باشد، پاسخ قبلی دور ریخته می‌شود
        if (!isStationCurrent(expectedEpoch, stationCode)) return
        when (q) {
            is ApiResult.Success -> {
                val fallbackInfo = _uiState.value.workstations.firstOrNull {
                    WorkshopCollaborationRepository.normalizeCode(it.code) ==
                        WorkshopCollaborationRepository.normalizeCode(stationCode)
                }
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        stationInfo = q.data.station ?: fallbackInfo,
                        orders = q.data.orders,
                        isQueueStale = false,
                        error = null,
                    )
                }
                if (WorkshopCollaborationRepository.normalizeCode(stationCode) == "SAW") {
                    loadAvailableOffcuts(stationCode, expectedEpoch)
                    loadOffcutSuggestionsForOrders(q.data.orders, stationCode, expectedEpoch)
                }
            }
            is ApiResult.NetworkError -> _uiState.update {
                it.copy(
                    isLoading = false,
                    isQueueStale = it.orders.isNotEmpty(),
                    error = "ارتباط با شبکه کارگاه قطع است",
                )
            }
            ApiResult.Unauthorized -> _uiState.update {
                it.copy(
                    isLoading = false,
                    isQueueStale = it.orders.isNotEmpty(),
                    error = "نشست کاربری منقضی شده است",
                )
            }
            is ApiResult.ServerError -> _uiState.update {
                it.copy(
                    isLoading = false,
                    isQueueStale = it.orders.isNotEmpty(),
                    error = q.message,
                )
            }
        }
    }

    fun startScanning() = _uiState.update { it.copy(isScanning = true) }
    fun stopScanning() = _uiState.update { it.copy(isScanning = false) }

    fun clearMessages() = _uiState.update { it.copy(error = null, successMessage = null) }

    fun selectVisualPart(orderId: String, partId: String) {
        _uiState.update { state ->
            state.copy(activeVisualPartByOrder = state.activeVisualPartByOrder + (orderId to partId))
        }
    }

    private fun loadAvailableOffcuts(
        stationCode: String = _uiState.value.selectedStationCode,
        expectedEpoch: Long = stationEpoch,
    ) {
        offcutLoadJob?.cancel()
        offcutLoadJob = viewModelScope.launch {
            val res = repository.availableOffcuts()
            if (!isStationCurrent(expectedEpoch, stationCode)) return@launch
            when (res) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(availableOffcuts = res.data) }
                }
                else -> Unit
            }
        }
    }

    private fun loadOffcutSuggestionsForOrders(
        orders: List<StationOrderDto>,
        stationCode: String = _uiState.value.selectedStationCode,
        expectedEpoch: Long = stationEpoch,
    ) {
        suggestionJobs.forEach { it.cancel() }
        suggestionJobs.clear()
        if (orders.isEmpty()) return
        orders.forEach { order ->
            val job = viewModelScope.launch {
                val res = repository.orderOffcutSuggestions(order.id)
                if (!isStationCurrent(expectedEpoch, stationCode)) return@launch
                if (res is ApiResult.Success && res.data.suggestions.isNotEmpty()) {
                    _uiState.update { cur ->
                        cur.copy(offcutSuggestionsByOrder = cur.offcutSuggestionsByOrder + (order.id to res.data))
                    }
                }
            }
            suggestionJobs += job
        }
    }

    // ───────────────────────── بررسی و تحویل‌گیری سفارش ورودی (Incoming Batch Review) ─────────────────────────

    fun openIncomingReview(order: StationOrderDto) {
        val pieces = extractStationPieces(order)
        _uiState.update {
            it.copy(
                incomingReview = IncomingReviewSheetState(
                    order = order,
                    pieces = pieces,
                    isSelectingDefects = false,
                    selectedRejectKeys = emptySet(),
                    defectReason = "SAW_CHIP",
                    defectNotes = "",
                ),
            )
        }
    }

    fun dismissIncomingReview() {
        _uiState.update { it.copy(incomingReview = null) }
    }

    fun enterIncomingRejectMode() {
        _uiState.update { state ->
            val cur = state.incomingReview ?: return@update state
            state.copy(incomingReview = cur.copy(isSelectingDefects = true))
        }
    }

    fun toggleIncomingRejectPiece(pieceKey: String) {
        _uiState.update { state ->
            val cur = state.incomingReview ?: return@update state
            val next = if (pieceKey in cur.selectedRejectKeys) {
                cur.selectedRejectKeys - pieceKey
            } else {
                cur.selectedRejectKeys + pieceKey
            }
            state.copy(incomingReview = cur.copy(selectedRejectKeys = next))
        }
    }

    fun setAllIncomingRejectPieces(selectAll: Boolean) {
        _uiState.update { state ->
            val cur = state.incomingReview ?: return@update state
            val next = if (selectAll) cur.pieces.map { it.key }.toSet() else emptySet()
            state.copy(incomingReview = cur.copy(selectedRejectKeys = next))
        }
    }

    fun updateIncomingDefectReason(reason: String) {
        _uiState.update { state ->
            val cur = state.incomingReview ?: return@update state
            state.copy(incomingReview = cur.copy(defectReason = reason))
        }
    }

    fun updateIncomingDefectNotes(notes: String) {
        _uiState.update { state ->
            val cur = state.incomingReview ?: return@update state
            state.copy(incomingReview = cur.copy(defectNotes = notes))
        }
    }

    fun submitIncomingApproveAll() {
        val review = _uiState.value.incomingReview ?: return
        if (review.isSubmitting) return
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(incomingReview = review.copy(isSubmitting = true), error = null) }

        viewModelScope.launch {
            when (val res = repository.stationBatchReview(
                orderId = review.order.id,
                stationCode = stationCode,
                action = "APPROVE_ALL",
            )) {
                is ApiResult.Success -> {
                    val msg = res.data.message?.takeIf { it.isNotBlank() }
                        ?: "سفارش ${review.order.code} در ایستگاه ${stationLabel(stationCode)} به‌طور کامل تأیید و تحویل گرفته شد"
                    _uiState.update { it.copy(incomingReview = null, successMessage = msg) }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = "اتصال به سرور برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = "نشست منقضی شده است")
                }
            }
        }
    }

    fun submitIncomingRejectSelected() {
        val review = _uiState.value.incomingReview ?: return
        if (review.isSubmitting) return
        val selected = review.pieces.filter { it.key in review.selectedRejectKeys }
        if (selected.isEmpty()) {
            _uiState.update { it.copy(error = "حداقل یک قطعه معیوب را انتخاب کنید") }
            return
        }
        val stationCode = _uiState.value.selectedStationCode
        val prevLabel = stationLabel(WorkshopCollaborationRepository.previousStationFor(review.order, stationCode))
        val notes = review.defectNotes.trim().ifBlank { defectReasonLabel(review.defectReason) }

        _uiState.update { it.copy(incomingReview = review.copy(isSubmitting = true), error = null) }
        viewModelScope.launch {
            val rejectedDtos = selected.map { p ->
                StationBatchRejectedPieceDto(
                    partId = p.partId,
                    pieceIndex = p.pieceIndex,
                )
            }
            when (val res = repository.stationBatchReview(
                orderId = review.order.id,
                stationCode = stationCode,
                action = "REJECT_SELECTED",
                rejectedPieces = rejectedDtos,
                defectReason = review.defectReason,
                defectNotes = notes,
            )) {
                is ApiResult.Success -> {
                    val msg = res.data.message?.takeIf { it.isNotBlank() }
                        ?: "${faNum(selected.size)} قطعه معیوب به ایستگاه قبلی ($prevLabel) ارجاع شد"
                    _uiState.update { it.copy(incomingReview = null, successMessage = msg) }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = "اتصال به سرور برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(incomingReview = review.copy(isSubmitting = false), error = "نشست منقضی شده است")
                }
            }
        }
    }

    // ───────────────────────── نقشه اسمارت‌کات و چاپ لیبل (تکی / انتخابی / همه با هم) ─────────────────────────

    fun setAutoPrintOnCut(enabled: Boolean) {
        _uiState.update { it.copy(autoPrintOnCut = enabled) }
    }

    /**
     * لمس قطعه روی نقشه اسمارت‌کات (برش یا سی‌ان‌سی):
     * قطعه هرگز از روی ورق پاک نمی‌شود — فقط رنگ آن بین برش‌خورده (سبز) و برش‌نخورده عوض می‌شود.
     */
    fun togglePieceCutOnMap(orderId: String, piece: PlacedSheetPiece, shouldAutoPrint: Boolean) {
        var becameCut = false
        _uiState.update { state ->
            val currentSet = state.cutPiecesByOrder[orderId].orEmpty()
            val nextSet = if (piece.pieceKey in currentSet) {
                currentSet - piece.pieceKey
            } else {
                becameCut = true
                currentSet + piece.pieceKey
            }
            state.copy(
                cutPiecesByOrder = state.cutPiecesByOrder + (orderId to nextSet),
            )
        }
        if (becameCut && shouldAutoPrint) {
            printSheetPieces(orderId, listOf(piece))
        }
    }

    fun toggleRecomputeWithOffcuts(orderId: String) {
        _uiState.update { state ->
            val next = if (orderId in state.recomputeWithOffcutsOrders) {
                state.recomputeWithOffcutsOrders - orderId
            } else {
                state.recomputeWithOffcutsOrders + orderId
            }
            state.copy(recomputeWithOffcutsOrders = next)
        }
    }

    /**
     * ثبت برداشت و مصرف یک تکه پرتیِ موجود در انبار پرتی برای سفارش جاری در ایستگاه برش.
     */
    fun consumeIncomingOffcut(order: StationOrderDto, offcut: OffcutItemDto) {
        if (offcut.id.isBlank() || offcut.id in _uiState.value.consumingOffcutIds) return
        _uiState.update {
            it.copy(consumingOffcutIds = it.consumingOffcutIds + offcut.id, error = null)
        }
        viewModelScope.launch {
            val req = ConsumeOffcutRequestDto(
                barcode = offcut.barcode,
                consumedInOrderId = order.id,
                clearanceMm = 0.0,
            )
            when (val res = repository.consumeOffcut(offcut.id, req)) {
                is ApiResult.Success -> {
                    _uiState.update { cur ->
                        val updatedSuggestions = cur.offcutSuggestionsByOrder[order.id]?.let { old ->
                            old.copy(suggestions = old.suggestions.filterNot { it.offcut.id == offcut.id })
                        }
                        cur.copy(
                            consumingOffcutIds = cur.consumingOffcutIds - offcut.id,
                            availableOffcuts = cur.availableOffcuts.filterNot { it.id == offcut.id },
                            offcutSuggestionsByOrder = if (updatedSuggestions != null) {
                                cur.offcutSuggestionsByOrder + (order.id to updatedSuggestions)
                            } else {
                                cur.offcutSuggestionsByOrder
                            },
                            successMessage = "پرتی «${offcut.barcode}» برای سفارش ${order.code} مصرف و از انبار پرتی کسر شد",
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(consumingOffcutIds = it.consumingOffcutIds - offcut.id, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(consumingOffcutIds = it.consumingOffcutIds - offcut.id, error = "اتصال به سرور برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(consumingOffcutIds = it.consumingOffcutIds - offcut.id, error = "نشست منقضی شده است")
                }
            }
        }
    }

    /**
     * ثبت تکه اضافه قابل‌استفاده از ورق در «انبار پرتی» + چاپ خودکار لیبل بارکد ۵۰×۵۰ پرتی.
     */
    fun registerOutgoingOffcutToWarehouse(
        order: StationOrderDto,
        offcutRect: SheetOffcutRect,
        printLabelAfterSave: Boolean = true,
    ) {
        if (offcutRect.offcutKey in _uiState.value.savingOffcutKeys) return
        val existing = _uiState.value.savedOutgoingOffcuts[offcutRect.offcutKey]
        if (existing != null) {
            if (printLabelAfterSave) printSavedOffcutLabel(existing)
            return
        }

        _uiState.update {
            it.copy(savingOffcutKeys = it.savingOffcutKeys + offcutRect.offcutKey, error = null)
        }
        viewModelScope.launch {
            val len = max(offcutRect.widthMm, offcutRect.heightMm).roundToInt().toDouble()
            val wid = min(offcutRect.widthMm, offcutRect.heightMm).roundToInt().toDouble()
            val body = CreateOffcutRequestDto(
                materialType = offcutRect.materialName.ifBlank { "MDF ۱۶ میل" },
                colorCode = order.colorCode,
                lengthMm = len,
                widthMm = wid,
                thicknessMm = offcutRect.thicknessMm,
                shelfLocation = "انبار پرتی - پالت P1",
                sourceOrderId = order.id,
                notes = "برگشتی از ایستگاه برش سفارش ${order.code}",
            )
            when (val res = repository.createOffcut(body)) {
                is ApiResult.Success -> {
                    val created = res.data
                    var labelPrinted = false
                    var printNote = ""
                    if (printLabelAfterSave && created.id.isNotBlank()) {
                        when (val pRes = labelPrinter.printOffcut(created.id)) {
                            is ApiResult.Success -> {
                                labelPrinted = true
                                printNote = " و لیبل پرتی چاپ شد"
                            }
                            is ApiResult.ServerError -> printNote = " (ثبت شد؛ خطای پرینتر: ${pRes.message})"
                            is ApiResult.NetworkError -> printNote = " (در انبار پرتی ثبت شد؛ پرینتر شبکه در دسترس نبود)"
                            ApiResult.Unauthorized -> Unit
                        }
                    }
                    _uiState.update { cur ->
                        cur.copy(
                            savingOffcutKeys = cur.savingOffcutKeys - offcutRect.offcutKey,
                            savedOutgoingOffcuts = cur.savedOutgoingOffcuts + (offcutRect.offcutKey to created),
                            printedOffcutIds = if (labelPrinted) cur.printedOffcutIds + created.id else cur.printedOffcutIds,
                            availableOffcuts = listOf(created) + cur.availableOffcuts,
                            successMessage = "پرتی ${faNum(len.roundToInt())}×${faNum(wid.roundToInt())} با کد «${created.barcode}» در انبار پرتی ثبت شد$printNote",
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(savingOffcutKeys = it.savingOffcutKeys - offcutRect.offcutKey, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(savingOffcutKeys = it.savingOffcutKeys - offcutRect.offcutKey, error = "اتصال به سرور برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(savingOffcutKeys = it.savingOffcutKeys - offcutRect.offcutKey, error = "نشست منقضی شده است")
                }
            }
        }
    }

    fun printSavedOffcutLabel(offcut: OffcutItemDto) {
        if (offcut.id.isBlank() || _uiState.value.isPrintingLabels) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isPrintingLabels = true,
                    printProgressText = "در حال چاپ لیبل پرتی ${offcut.barcode}…",
                    error = null,
                )
            }
            when (val res = labelPrinter.printOffcut(offcut.id)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        isPrintingLabels = false,
                        printProgressText = null,
                        printedOffcutIds = it.printedOffcutIds + offcut.id,
                        successMessage = "لیبل انبار پرتی «${offcut.barcode}» چاپ شد",
                    )
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isPrintingLabels = false, printProgressText = null, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isPrintingLabels = false, printProgressText = null, error = "اتصال به لیبل‌پرینتر شبکه برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isPrintingLabels = false, printProgressText = null, error = "نشست منقضی شده است")
                }
            }
        }
    }

    fun togglePieceLabelSelection(orderId: String, pieceKey: String) {
        _uiState.update { state ->
            val currentSet = state.selectedLabelsByOrder[orderId].orEmpty()
            val nextSet = if (pieceKey in currentSet) currentSet - pieceKey else currentSet + pieceKey
            state.copy(
                selectedLabelsByOrder = state.selectedLabelsByOrder + (orderId to nextSet),
            )
        }
    }

    fun setLabelSelectionForOrder(orderId: String, keys: Set<String>) {
        _uiState.update { state ->
            state.copy(
                selectedLabelsByOrder = state.selectedLabelsByOrder + (orderId to keys),
            )
        }
    }

    /** چاپ لیبل به هر سه حالت: یکی‌یکی (۱ قطعه)، انتخابی (چند قطعه انتخابی) یا همه با هم (کل ورق / کل سفارش) */
    fun printSheetPieces(orderId: String, pieces: List<PlacedSheetPiece>) {
        if (pieces.isEmpty() || _uiState.value.isPrintingLabels) return
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isPrintingLabels = true,
                    printProgressText = "در حال ارسال ${faNum(pieces.size)} لیبل به پرینتر کارگاه…",
                    error = null,
                )
            }
            var printed = 0
            val newlyPrintedKeys = mutableSetOf<String>()
            var firstError: String? = null
            pieces.forEachIndexed { idx, p ->
                _uiState.update {
                    it.copy(
                        printProgressText = "در حال چاپ لیبل ${faNum(idx + 1)} از ${faNum(pieces.size)} (${p.partName})…",
                    )
                }
                when (val res = labelPrinter.printPartPiece(p.partId, p.pieceIndex)) {
                    is ApiResult.Success -> {
                        printed++
                        newlyPrintedKeys += p.pieceKey
                    }
                    is ApiResult.ServerError -> if (firstError == null) firstError = res.message
                    is ApiResult.NetworkError -> if (firstError == null) firstError = "اتصال به لیبل‌پرینتر شبکه برقرار نشد"
                    ApiResult.Unauthorized -> if (firstError == null) firstError = "نشست کاربری منقضی شده است"
                }
            }
            _uiState.update { state ->
                val prevPrinted = state.printedLabelsByOrder[orderId].orEmpty()
                state.copy(
                    isPrintingLabels = false,
                    printProgressText = null,
                    printedLabelsByOrder = if (newlyPrintedKeys.isNotEmpty()) {
                        state.printedLabelsByOrder + (orderId to (prevPrinted + newlyPrintedKeys))
                    } else {
                        state.printedLabelsByOrder
                    },
                    successMessage = if (printed > 0) {
                        if (pieces.size == 1) {
                            "لیبل قطعه «${pieces.first().partName} (#${faNum(pieces.first().pieceIndex)})» چاپ شد"
                        } else {
                            "${faNum(printed)} لیبل با موفقیت چاپ شد"
                        }
                    } else null,
                    error = if (printed == 0) firstError else firstError?.let { err -> "چاپ جزئی (${faNum(printed)} موفق): $err" },
                )
            }
        }
    }

    fun printPieceLabel(orderId: String, part: StationPartDto, pieceIndex: Int) {
        val pKey = SmartCutNestingEngine.pieceKey(part.id, pieceIndex)
        _uiState.update { it.copy(busyKey = "print:${part.id}:$pieceIndex") }
        viewModelScope.launch {
            when (val res = labelPrinter.printPartPiece(part.id, pieceIndex)) {
                is ApiResult.Success -> _uiState.update { state ->
                    val prev = state.printedLabelsByOrder[orderId].orEmpty()
                    state.copy(
                        busyKey = null,
                        printedLabelsByOrder = state.printedLabelsByOrder + (orderId to (prev + pKey)),
                        successMessage = res.data,
                    )
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(busyKey = null, error = "اتصال به لیبل‌پرینتر شبکه برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(busyKey = null, error = "نشست کاربری منقضی شده است")
                }
            }
        }
    }

    // ───────────────────────── گیت تایید کیفی بین مراحل (QC Gate) ─────────────────────────

    private fun extractStationPieces(order: StationOrderDto): List<PieceTargetRef> {
        val list = mutableListOf<PieceTargetRef>()
        for (part in order.cuttingListItems) {
            val indices = part.pieceStatuses?.map { it.index }?.ifEmpty { listOf(1) }
                ?: (1..part.quantity.coerceAtLeast(1)).toList()
            for (pIdx in indices) {
                val pBarcode = part.pieceStatuses
                    ?.firstOrNull { it.index == pIdx }
                    ?.pieceBarcode
                    ?.takeIf { it.isNotBlank() }
                    ?: if (part.quantity > 1) "${part.barcode}-$pIdx" else part.barcode
                list += PieceTargetRef(
                    partId = part.id,
                    partName = part.partName,
                    pieceIndex = pIdx,
                    barcode = pBarcode,
                    lengthMm = part.lengthMm,
                    widthMm = part.widthMm,
                )
            }
        }
        return list
    }

    /**
     * باز کردن گیت کنترل کیفیت برای یک قطعه خاص:
     * ابتدا می‌پرسد «آیا تمام قطعات مورد تایید هستند؟»
     */
    fun openQcGateForPiece(order: StationOrderDto, part: StationPartDto, pieceIndex: Int) {
        val allPieces = extractStationPieces(order)
        val pBarcode = part.pieceStatuses
            ?.firstOrNull { it.index == pieceIndex }
            ?.pieceBarcode
            ?.takeIf { it.isNotBlank() }
            ?: if (part.quantity > 1) "${part.barcode}-$pieceIndex" else part.barcode
        val single = PieceTargetRef(
            partId = part.id,
            partName = part.partName,
            pieceIndex = pieceIndex,
            barcode = pBarcode,
            lengthMm = part.lengthMm,
            widthMm = part.widthMm,
        )
        _uiState.update {
            it.copy(
                qcGate = QcGateDialogState(
                    order = order,
                    availablePieces = allPieces.ifEmpty { listOf(single) },
                    targetApprovePieces = listOf(single),
                    step = 1,
                    selectedDefectiveKey = single.key,
                ),
            )
        }
    }

    /**
     * باز کردن گیت کنترل کیفیت برای کل قطعات آماده/برش‌خورده یک سفارش در این ایستگاه:
     * ابتدا می‌پرسد «آیا تمام قطعات مورد تایید هستند؟»
     */
    fun openQcGateForOrder(order: StationOrderDto) {
        val allPieces = extractStationPieces(order)
        if (allPieces.isEmpty()) {
            _uiState.update { it.copy(error = "قطعه‌ای در صف این ایستگاه برای انتقال وجود ندارد") }
            return
        }
        val cutKeys = _uiState.value.cutPiecesByOrder[order.id].orEmpty()
        val cutTargets = allPieces.filter { it.key in cutKeys }
        val targets = cutTargets.ifEmpty { allPieces }
        _uiState.update {
            it.copy(
                qcGate = QcGateDialogState(
                    order = order,
                    availablePieces = allPieces,
                    targetApprovePieces = targets,
                    step = 1,
                    selectedDefectiveKey = targets.first().key,
                ),
            )
        }
    }

    fun dismissQcGate() {
        _uiState.value.qcGate?.localPhotoFile?.let { runCatching { it.delete() } }
        _uiState.update { it.copy(qcGate = null) }
    }

    /** پاسخ «خیر، مورد تایید نیستند» به سوال اول گیت کیفی → رفتن به فرم انتخاب قطعه مشکل‌دار + عکس + دلیل */
    fun onQcNotApprovedSelected() {
        _uiState.update { state ->
            state.copy(qcGate = state.qcGate?.copy(step = 2))
        }
    }

    fun updateQcDefectivePiece(pieceKey: String) {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(selectedDefectiveKey = pieceKey)) }
    }

    fun updateQcDefectReason(reason: String) {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(defectReason = reason)) }
    }

    fun updateQcDefectNotes(notes: String) {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(defectNotes = notes)) }
    }

    fun updateQcDefectAction(action: QcDefectAction) {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(action = action)) }
    }

    fun updateQcAlsoApproveHealthy(approveHealthy: Boolean) {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(alsoApproveHealthyPieces = approveHealthy)) }
    }

    fun openQcCamera() {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(isCapturingCamera = true)) }
    }

    fun closeQcCamera() {
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(isCapturingCamera = false)) }
    }

    fun createCaptureFile(): File =
        requireNotNull(photoStore) { "PhotoStore در دسترس نیست" }.createCaptureFile()

    fun onQcPhotoCaptured(rawFile: File) {
        val store = photoStore ?: return
        val compressed = store.compress(rawFile.toUri())
        store.deleteCapture(rawFile)
        _uiState.update { s ->
            val gate = s.qcGate ?: return@update s
            gate.localPhotoFile?.let { old -> runCatching { old.delete() } }
            s.copy(
                qcGate = gate.copy(
                    localPhotoFile = compressed,
                    isCapturingCamera = false,
                ),
                error = if (compressed == null) "ذخیره تصویر قطعه معیوب ناموفق بود" else null,
            )
        }
    }

    fun removeQcPhoto() {
        _uiState.value.qcGate?.localPhotoFile?.let { runCatching { it.delete() } }
        _uiState.update { s -> s.copy(qcGate = s.qcGate?.copy(localPhotoFile = null)) }
    }

    /**
     * پاسخ «بله، تمام قطعات مورد تایید هستند» → تایید سلامت کیفی و انتقال قطعات به مرحله بعدی.
     */
    internal fun attachQcPhotoForTest(file: File) {
        _uiState.update { s ->
            s.copy(qcGate = s.qcGate?.copy(localPhotoFile = file))
        }
    }

    fun confirmAllPiecesQcApproved() {
        val gate = _uiState.value.qcGate ?: return
        if (gate.isSubmitting) return
        val sessionSnapshot = _uiState.value.kioskSessionState
        if (sessionSnapshot.isExpired) {
            _uiState.update { it.copy(error = "اعتبار پین اپراتور پایان یافته است؛ لطفاً دوباره پین وارد کنید.") }
            return
        }
        val expectedKioskEmployeeId = _uiState.value.activeKioskOperator?.employeeId
        val fromStation = _uiState.value.selectedStationCode
        val expectedEpoch = stationEpoch
        val defaultNextStation = WorkshopCollaborationRepository.nextStationFor(gate.order, fromStation)
        _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = true), error = null) }

        viewModelScope.launch {
            var okCount = 0
            var firstErr: String? = null
            var lastToStation = defaultNextStation
            for (piece in gate.targetApprovePieces) {
                val liveState = _uiState.value
                if (!isStationCurrent(expectedEpoch, fromStation)) return@launch
                if (liveState.kioskSessionState.isExpired ||
                    liveState.activeKioskOperator?.employeeId != expectedKioskEmployeeId
                ) {
                    firstErr = "هویت اپراتور در حین ثبت تغییر کرد یا منقضی شد؛ ادامه تحویل متوقف گردید."
                    break
                }
                val part = gate.order.cuttingListItems.firstOrNull { it.id == piece.partId }
                val toStation = if (part != null) {
                    WorkshopCollaborationRepository.nextStationFor(gate.order, part, fromStation)
                } else {
                    defaultNextStation
                }
                lastToStation = toStation
                when (val res = repository.handoverPiece(
                    orderId = gate.order.id,
                    partId = piece.partId,
                    pieceIndex = piece.pieceIndex,
                    fromStationCode = fromStation,
                    toStationCode = toStation,
                    status = "ACCEPTED",
                    disposition = "ACCEPTED",
                    autoRoute = true,
                )) {
                    is ApiResult.Success -> okCount++
                    is ApiResult.ServerError -> if (firstErr == null) firstErr = res.message
                    is ApiResult.NetworkError -> if (firstErr == null) firstErr = "اتصال به سرور برقرار نشد"
                    ApiResult.Unauthorized -> if (firstErr == null) firstErr = "نشست کاربری منقضی شده است"
                }
            }
            if (!isStationCurrent(expectedEpoch, fromStation)) return@launch
            _uiState.update {
                it.copy(
                    qcGate = null,
                    successMessage = if (okCount > 0) {
                        "تایید کیفی ثبت شد و ${faNum(okCount)} قطعه به ${stationLabel(lastToStation)} منتقل گردید"
                    } else null,
                    error = firstErr,
                )
            }
            loadQueue(fromStation, expectedEpoch)
        }
    }

    /**
     * ثبت قطعه مشکل‌دار با عکس و دلیل → یا برگشت به مرحله قبلی یا ارجاع به مدیر (مرکز کنترل).
     */
    fun submitQcDefectOrEscalation() {
        val gate = _uiState.value.qcGate ?: return
        if (gate.isSubmitting) return
        val defective = gate.availablePieces.firstOrNull { it.key == gate.selectedDefectiveKey }
            ?: gate.availablePieces.firstOrNull()
        if (defective == null) {
            _uiState.update { it.copy(error = "قطعه مشکل‌دار را انتخاب کنید") }
            return
        }
        val photoFile = gate.localPhotoFile
        if (photoFile == null || !photoFile.exists()) {
            _uiState.update { it.copy(error = "گرفتن عکس از قطعه معیوب برای مستندسازی الزامی است") }
            return
        }
        if (gate.defectNotes.isBlank() && gate.defectReason == "OTHER") {
            _uiState.update { it.copy(error = "لطفاً دلیل مشکل قطعه را بنویسید") }
            return
        }

        val fromStation = _uiState.value.selectedStationCode
        val expectedEpoch = stationEpoch
        val prevStation = WorkshopCollaborationRepository.previousStationFor(gate.order, fromStation)
        val defaultNextStation = WorkshopCollaborationRepository.nextStationFor(gate.order, fromStation)

        _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = true), error = null) }

        viewModelScope.launch {
            val uploadedPhotoUrl = when (val up = repository.uploadQcPhoto(photoFile)) {
                is ApiResult.Success -> up.data.effectiveUrl
                is ApiResult.ServerError -> {
                    if (isStationCurrent(expectedEpoch, fromStation)) {
                        _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = up.message) }
                    }
                    return@launch
                }
                is ApiResult.NetworkError -> {
                    if (isStationCurrent(expectedEpoch, fromStation)) {
                        _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = "آپلود عکس قطعه معیوب ناموفق بود") }
                    }
                    return@launch
                }
                ApiResult.Unauthorized -> {
                    if (isStationCurrent(expectedEpoch, fromStation)) {
                        _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = "نشست منقضی شده است") }
                    }
                    return@launch
                }
            }
            if (!isStationCurrent(expectedEpoch, fromStation)) return@launch

            val isEscalation = gate.action == QcDefectAction.ESCALATE_TO_MANAGER
            val targetStation = if (isEscalation) fromStation else prevStation
            val status = if (isEscalation) "MANAGER_REVIEW" else "DEFECT_REPORTED"
            val disposition = if (isEscalation) "ESCALATED_TO_MANAGER" else "RETURNED_TO_PREVIOUS_STAGE"

            when (val res = repository.handoverPiece(
                orderId = gate.order.id,
                partId = defective.partId,
                pieceIndex = defective.pieceIndex,
                fromStationCode = fromStation,
                toStationCode = targetStation,
                status = status,
                disposition = disposition,
                defectReason = gate.defectReason,
                defectNotes = gate.defectNotes.trim().ifBlank { defectReasonLabel(gate.defectReason) },
                photoUrl = uploadedPhotoUrl,
            )) {
                is ApiResult.Success -> {
                    runCatching { photoFile.delete() }
                    var healthyMoved = 0
                    var lastHpStation = defaultNextStation
                    if (gate.alsoApproveHealthyPieces) {
                        val expectedOpId = _uiState.value.activeKioskOperator?.employeeId
                        val healthyPieces = gate.targetApprovePieces.filter { it.key != defective.key }
                        for (hp in healthyPieces) {
                            if (!isStationCurrent(expectedEpoch, fromStation)) return@launch
                            val live = _uiState.value
                            if (live.kioskSessionState.isExpired ||
                                live.activeKioskOperator?.employeeId != expectedOpId
                            ) {
                                break
                            }
                            val hpPart = gate.order.cuttingListItems.firstOrNull { it.id == hp.partId }
                            val hpNext = if (hpPart != null) {
                                WorkshopCollaborationRepository.nextStationFor(gate.order, hpPart, fromStation)
                            } else {
                                defaultNextStation
                            }
                            lastHpStation = hpNext
                            val hRes = repository.handoverPiece(
                                orderId = gate.order.id,
                                partId = hp.partId,
                                pieceIndex = hp.pieceIndex,
                                fromStationCode = fromStation,
                                toStationCode = hpNext,
                                status = "ACCEPTED",
                                disposition = "ACCEPTED",
                                autoRoute = true,
                            )
                            if (hRes is ApiResult.Success) healthyMoved++
                        }
                    }
                    if (!isStationCurrent(expectedEpoch, fromStation)) return@launch

                    val msg = buildString {
                        if (isEscalation) {
                            append("قطعه «${defective.partName} (#${faNum(defective.pieceIndex)})» با عکس و دلیل به مرکز کنترل مدیر ارجاع شد")
                        } else {
                            append("قطعه «${defective.partName} (#${faNum(defective.pieceIndex)})» با عکس و دلیل به مرحله قبلی (${stationLabel(prevStation)}) برگشت خورد")
                        }
                        if (healthyMoved > 0) {
                            append(" و ${faNum(healthyMoved)} قطعه سالم به ${stationLabel(lastHpStation)} منتقل گردید")
                        }
                    }
                    _uiState.update { it.copy(qcGate = null, successMessage = msg) }
                    loadQueue(fromStation, expectedEpoch)
                }
                is ApiResult.ServerError -> if (isStationCurrent(expectedEpoch, fromStation)) {
                    _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = res.message) }
                }
                is ApiResult.NetworkError -> if (isStationCurrent(expectedEpoch, fromStation)) {
                    _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = "اتصال برقرار نشد") }
                }
                ApiResult.Unauthorized -> if (isStationCurrent(expectedEpoch, fromStation)) {
                    _uiState.update { it.copy(qcGate = gate.copy(isSubmitting = false), error = "نشست منقضی شده است") }
                }
            }
        }
    }

    // ───────────────────────── مشارکت همکاران (Collaborators) ─────────────────────────

    fun onBarcodeScanned(barcode: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(isScanning = false, busyKey = "scan") }
        viewModelScope.launch {
            when (val res = repository.joinByScan(barcode, stationCode)) {
                is ApiResult.Success -> {
                    val code = res.data.order?.code.orEmpty()
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            successMessage = "مشارکت شما روی سفارش $code در ایستگاه ${stationLabel(stationCode)} ثبت شد",
                        )
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun joinSelf(orderId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "join:$orderId") }
        viewModelScope.launch {
            when (val res = repository.joinSelf(orderId, stationCode)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "همکاری شما در این سفارش آغاز شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun addHelper(orderId: String, helperUserId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "helper:$orderId") }
        viewModelScope.launch {
            when (val res = repository.addHelper(orderId, stationCode, helperUserId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "همکار کمکی به تیم سفارش اضافه شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun finishCollaboration(collaborationId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "finish:$collaborationId") }
        viewModelScope.launch {
            when (val res = repository.finishCollaboration(collaborationId)) {
                is ApiResult.Success -> {
                    val mins = res.data.finished?.accumulatedMinutes?.roundToInt() ?: 0
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "پایان همکاری ثبت شد ($mins دقیقه کارکرد)")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun saveShares(orderId: String, shares: List<CollaboratorShareItem>) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "shares:$orderId") }
        viewModelScope.launch {
            when (val res = repository.updateShares(orderId, stationCode, shares)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "درصد سهم همکاران ذخیره شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun loadStationDefectsAndMemory(
        stationCode: String = _uiState.value.selectedStationCode,
        expectedEpoch: Long = stationEpoch,
    ) {
        opsLoadJob?.cancel()
        opsLoadJob = viewModelScope.launch {
            val defectsDeferred = async { operationsRepository.listDefectDossiers(discoveryStationCode = stationCode) }
            val memoryDeferred = async { operationsRepository.searchStationMemory(stationCode = stationCode) }
            val defectsRes = defectsDeferred.await()
            val memoryRes = memoryDeferred.await()
            // جلوگیری از بازنویسی وضعیت ایستگاه جدید با پاسخ دیرهنگام ایستگاه قبلی
            if (!isStationCurrent(expectedEpoch, stationCode)) return@launch
            _uiState.update { state ->
                state.copy(
                    defectDossiers = (defectsRes as? ApiResult.Success)?.data?.items ?: state.defectDossiers,
                    stationMemory = (memoryRes as? ApiResult.Success)?.data?.items ?: state.stationMemory,
                )
            }
        }
    }

    /** ثبت پروندهٔ مشترک خرابی (بدون انتساب اولیه به فرد) از ایستگاه فعلی (STAB-41). */
    fun reportDefectDossier(
        productionOrderId: String,
        description: String,
        symptomCode: String = "OTHER",
        severity: String = "MEDIUM",
        partId: String? = null,
        pieceIndex: Int? = null,
        pieceBarcode: String? = null,
        originStationCode: String? = null,
        evidencePhotos: List<String> = emptyList(),
        onReported: (() -> Unit)? = null,
    ) {
        val desc = description.trim()
        if (desc.isEmpty()) {
            _uiState.update { it.copy(error = "شرح خرابی الزامی است.") }
            return
        }
        val stationCode = _uiState.value.selectedStationCode
        viewModelScope.launch {
            _uiState.update { it.copy(busyKey = "defect:$productionOrderId", error = null) }
            when (
                val res = operationsRepository.reportDefectDossier(
                    ReportDefectDossierRequestDto(
                        productionOrderId = productionOrderId,
                        partId = partId,
                        pieceIndex = pieceIndex,
                        pieceBarcode = pieceBarcode,
                        discoveryStationCode = stationCode,
                        originStationCode = originStationCode,
                        symptomCode = symptomCode,
                        severity = severity,
                        description = desc,
                        evidencePhotos = evidencePhotos,
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            defectDossiers = listOf(res.data) + it.defectDossiers,
                            successMessage = "پرونده خرابی ${res.data.dossierNumber} ثبت شد",
                        )
                    }
                    onReported?.invoke()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "ارتباط با سرور برای ثبت خرابی برقرار نشد.") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست شما منقضی شده است.") }
            }
        }
    }

    /** ثبت گزارش تحویل شیفت ایستگاه با تاریخ ISO معتبر ASCII (STAB-38/41). */
    fun submitShiftHandover(
        shiftCode: String = "MORNING",
        wipSummary: String? = null,
        downtimeMinutes: Int = 0,
        downtimeReason: String? = null,
        issuesNote: String? = null,
        solutionNote: String? = null,
        onSubmitted: (() -> Unit)? = null,
    ) {
        val stationCode = _uiState.value.selectedStationCode
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingHandover = true, error = null) }
            when (
                val res = operationsRepository.createShiftHandover(
                    CreateShiftHandoverRequestDto(
                        stationCode = stationCode,
                        shiftDate = JalaliCalendar.today().toIsoUtc(),
                        shiftCode = shiftCode,
                        wipSummary = wipSummary?.trim()?.ifBlank { null },
                        downtimeMinutes = downtimeMinutes.coerceAtLeast(0),
                        downtimeReason = downtimeReason?.trim()?.ifBlank { null },
                        issuesNote = issuesNote?.trim()?.ifBlank { null },
                        solutionNote = solutionNote?.trim()?.ifBlank { null },
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmittingHandover = false,
                            successMessage = "تحویل شیفت ایستگاه ثبت شد",
                        )
                    }
                    loadStationDefectsAndMemory(stationCode)
                    onSubmitted?.invoke()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isSubmittingHandover = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isSubmittingHandover = false, error = "اتصال برقرار نشد.") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isSubmittingHandover = false, error = "نشست شما منقضی شده است.") }
            }
        }
    }

    fun openOrderChat(
        order: StationOrderDto,
        onOpened: (channelId: String, title: String) -> Unit,
    ) {
        if (_uiState.value.busyKey != null) return
        viewModelScope.launch {
            _uiState.update { it.copy(busyKey = "chat:${order.id}", error = null) }
            when (val res = chatRepository.openOrderProjectGroup(order.id)) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(busyKey = null) }
                    onOpened(res.data.channelId, res.data.name.ifBlank { "گفتگوی ${order.code}" })
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(busyKey = null, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(busyKey = null, error = "ارتباط با سرور برای بازکردن گفتگوی سفارش برقرار نشد.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(busyKey = null, error = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    companion object {
        fun isIncomingReviewStation(stationCode: String?): Boolean {
            val norm = WorkshopCollaborationRepository.normalizeCode(stationCode.orEmpty())
            return norm.isNotBlank() && norm != "SAW"
        }

        val QC_DEFECT_REASONS = listOf(
            "SAW_CHIP" to "لب‌پریدگی یا پریدگی دندانه در برش",
            "DIMENSION_ERROR" to "مغایرت ابعاد با نقشه (طول/عرض/ضخامت)",
            "PVC_DEFECT" to "ایراد چسبندگی یا سوختگی نوار لبه PVC",
            "CNC_OFFSET" to "خطای سوراخ‌کاری، ابزار یا افست سی‌ان‌سی",
            "SCRATCH_WARP" to "خط و خش عمیق روکش یا تابیدگی ورق",
            "PAINT_DEFECT" to "ایراد سطح رنگ، شرگی یا گرد",
            "OTHER" to "سایر ایرادهای کیفی",
        )

        fun defectReasonLabel(code: String?): String =
            QC_DEFECT_REASONS.firstOrNull { it.first == code }?.second ?: (code ?: "نقص کیفی")

        fun stationLabel(code: String?): String = when (code?.trim()?.uppercase()) {
            "SAW", "CUTTING" -> "برش ورق"
            "EDGE", "EDGE_BANDING" -> "نوار لبه"
            "CNC", "CNC_DRILLING" -> "سی‌ان‌سی"
            "DRILL" -> "سوراخکاری"
            "MITER" -> "فارسی‌بر"
            "SANDING", "SAND" -> "زیرکار و سنباده"
            "PAINT", "FINISHING" -> "سالن رنگ"
            "VACUUM" -> "روکش و پرس وکیوم"
            "ASSM", "ASSEMBLY" -> "مونتاژ"
            "QC_PACK", "PACKING" -> "کنترل و بسته‌بندی"
            "LOAD" -> "بارگیری"
            "INST", "INSTALLATION" -> "اعزام و نصب"
            else -> code ?: "ایستگاه"
        }

        fun buildPresetShares(
            activeCollaborators: List<StationCollaboratorDto>,
            leadWeightPercent: Int?,
        ): List<CollaboratorShareItem> {
            if (activeCollaborators.isEmpty()) return emptyList()
            if (activeCollaborators.size == 1) {
                return listOf(CollaboratorShareItem(activeCollaborators.first().userId, 100.0))
            }
            if (leadWeightPercent == null) {
                val base = (10000 / activeCollaborators.size) / 100.0
                return activeCollaborators.mapIndexed { index, col ->
                    val pct = if (index == activeCollaborators.lastIndex) {
                        ((100.0 - base * (activeCollaborators.size - 1)) * 100.0).roundToInt() / 100.0
                    } else {
                        base
                    }
                    CollaboratorShareItem(col.userId, pct)
                }
            }
            val lead = activeCollaborators.firstOrNull { it.role == "LEAD" } ?: activeCollaborators.first()
            val helpers = activeCollaborators.filter { it.userId != lead.userId }
            val clampedLead = leadWeightPercent.coerceIn(10, 90).toDouble()
            val remaining = 100.0 - clampedLead
            val perHelper = ((remaining / helpers.size) * 100.0).roundToInt() / 100.0
            val result = mutableListOf(CollaboratorShareItem(lead.userId, clampedLead))
            helpers.forEachIndexed { index, h ->
                val pct = if (index == helpers.lastIndex) {
                    ((remaining - perHelper * (helpers.size - 1)) * 100.0).roundToInt() / 100.0
                } else {
                    perHelper
                }
                result.add(CollaboratorShareItem(h.userId, pct))
            }
            return result
        }

        internal fun applyKioskSession(
            state: WorkshopStationUiState,
            session: KioskOperatorSessionState,
            stationUserId: String,
            stationUserName: String,
            stationUserRole: String,
        ): WorkshopStationUiState {
            val activeOp = session.activeOperator
            return when {
                activeOp != null -> state.copy(
                    activeKioskOperator = activeOp,
                    kioskSessionState = session,
                    currentUserId = activeOp.linkedUserId.orEmpty(),
                    currentUserName = activeOp.fullName.takeIf { it.isNotBlank() } ?: activeOp.personnelCode,
                    currentUserRole = "STAFF",
                )
                session.isExpired -> state.copy(
                    activeKioskOperator = null,
                    kioskSessionState = session,
                    currentUserId = "",
                    currentUserName = "",
                    currentUserRole = "STAFF",
                )
                else -> state.copy(
                    activeKioskOperator = null,
                    kioskSessionState = session,
                    currentUserId = stationUserId,
                    currentUserName = stationUserName,
                    currentUserRole = stationUserRole,
                )
            }
        }

        internal fun reduceKioskPinResult(
            current: WorkshopStationUiState,
            result: ApiResult<VerifyKioskPinResponse>,
        ): WorkshopStationUiState = when (result) {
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

        private fun defaultFallbackStations() = listOf(
            WorkstationDto(code = "SAW", name = "برش ورق"),
            WorkstationDto(code = "EDGE", name = "نوار لبه"),
            WorkstationDto(code = "CNC", name = "سی‌ان‌سی"),
            WorkstationDto(code = "SANDING", name = "زیرکار و سنباده"),
            WorkstationDto(code = "PAINT", name = "سالن رنگ"),
            WorkstationDto(code = "VACUUM", name = "روکش و پرس وکیوم"),
            WorkstationDto(code = "ASSM", name = "مونتاژ"),
            WorkstationDto(code = "QC_PACK", name = "کنترل و بسته‌بندی"),
        )
    }
}
