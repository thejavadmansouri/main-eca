package com.warehouseos.operator.ui.screens.office

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.OfficeKartablCountsDto
import com.warehouseos.operator.data.remote.dto.OfficeMyRequestDto
import com.warehouseos.operator.data.remote.dto.OfficePendingApprovalDto
import com.warehouseos.operator.data.remote.dto.OfficeReferralDto
import com.warehouseos.operator.data.remote.dto.WorkflowTemplateDto
import com.warehouseos.operator.data.repository.OfficeRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import javax.inject.Inject

enum class OfficeKartablTab {
    APPROVALS,
    REFERRALS,
    MY_REQUESTS,
}

data class OfficeKartablUiState(
    val activeTab: OfficeKartablTab = OfficeKartablTab.APPROVALS,
    val isLoading: Boolean = true,
    val error: String? = null,
    val isSubmitting: Boolean = false,
    val statusBanner: String? = null,
    val isSyncWarning: Boolean = false,
    val pendingApprovals: List<OfficePendingApprovalDto> = emptyList(),
    val openReferrals: List<OfficeReferralDto> = emptyList(),
    val myRequests: List<OfficeMyRequestDto> = emptyList(),
    val counts: OfficeKartablCountsDto = OfficeKartablCountsDto(),
    val templates: List<WorkflowTemplateDto> = emptyList(),
)

@HiltViewModel
class OfficeKartablViewModel private constructor(
    private val repository: OfficeRepository,
    private val eventsSocket: EventsSocket?,
    @Suppress("UNUSED_PARAMETER") forTest: Boolean,
) : ViewModel() {

    @Inject
    constructor(
        repository: OfficeRepository,
        eventsSocket: EventsSocket,
    ) : this(repository, eventsSocket, false)

    internal constructor(
        repository: OfficeRepository,
    ) : this(repository, null, true)

    private val _uiState = MutableStateFlow(OfficeKartablUiState())
    val uiState: StateFlow<OfficeKartablUiState> = _uiState.asStateFlow()

    init {
        refresh()
        loadTemplates()
        eventsSocket?.let { socket ->
            viewModelScope.launch {
                socket.events.collect { event ->
                    if (event.type == "office.changed") {
                        refresh()
                    }
                }
            }
        }
    }

    fun selectTab(tab: OfficeKartablTab) {
        _uiState.update { it.copy(activeTab = tab, statusBanner = null, isSyncWarning = false) }
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoading = it.pendingApprovals.isEmpty() && it.openReferrals.isEmpty() && it.myRequests.isEmpty(),
                    error = null,
                )
            }
            when (val res = repository.kartabl()) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        isLoading = false,
                        error = null,
                        pendingApprovals = res.data.pendingApprovals,
                        openReferrals = res.data.openReferrals,
                        myRequests = res.data.myActiveRequests,
                        counts = res.data.counts,
                    )
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "ارتباط با سرور کارتابل اداری برقرار نشد.")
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

    private fun loadTemplates() {
        viewModelScope.launch {
            val res = repository.templates()
            if (res is ApiResult.Success) {
                _uiState.update { it.copy(templates = res.data.items) }
            }
        }
    }

    fun submitNewRequest(
        templateId: String?,
        title: String,
        description: String?,
        priority: String,
        formData: Map<String, String> = emptyMap(),
        onSuccess: () -> Unit,
    ) {
        if (title.isBlank() || _uiState.value.isSubmitting) return
        val selectedTemplate = templateId?.let { id -> _uiState.value.templates.firstOrNull { it.id == id } }
        val missingRequired = selectedTemplate?.fields.orEmpty()
            .firstOrNull { field -> field.required && formData[field.key].isNullOrBlank() }
        if (missingRequired != null) {
            _uiState.update {
                it.copy(statusBanner = "تکمیل فیلد الزامی «${missingRequired.label}» برای این قالب ضروری است.")
            }
            return
        }
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, statusBanner = null) }
            val key = "and_req_${UUID.randomUUID()}"
            when (
                val res = repository.createRequest(
                    templateId = templateId,
                    title = title,
                    description = description,
                    priority = priority,
                    idempotencyKey = key,
                    formData = formData,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            statusBanner = "درخواست ${res.data.requestNumber} ثبت و به کارتابل ارسال شد.",
                            activeTab = OfficeKartablTab.MY_REQUESTS,
                        )
                    }
                    onSuccess()
                    refresh()
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "عدم اتصال؛ درخواست ثبت نشد.")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun decide(requestId: String, action: String, comment: String?, expectedVersion: Int) {
        val targetSourceType = _uiState.value.pendingApprovals
            .firstOrNull { it.request.id == requestId }
            ?.request
            ?.sourceType
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, statusBanner = null, isSyncWarning = false) }
            when (val res = repository.decideRequest(requestId, action, comment, expectedVersion)) {
                is ApiResult.Success -> {
                    val isHrSource = targetSourceType == "employee_leave" || targetSourceType == "salary_advance"
                    val isFinalized = res.data.status == "APPROVED" || res.data.status == "REJECTED"
                    val syncFailed = isHrSource && isFinalized && !res.data.hrSynced
                    val banner = when {
                        res.data.hrSynced -> "تصمیم ثبت و با پرونده پرسنلی همگام شد."
                        syncFailed -> "تصمیم کارتابل ثبت شد، اما همگام‌سازی خودکار با پرونده پرسنلی انجام نشد — لطفاً وضعیت HR را بررسی کنید."
                        else -> "تصمیم مرحله با موفقیت ثبت شد."
                    }
                    _uiState.update {
                        it.copy(isSubmitting = false, statusBanner = banner, isSyncWarning = syncFailed)
                    }
                    refresh()
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "عدم اتصال به سرور.")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "نشست شما منقضی شده است.")
                }
            }
        }
    }

    fun respondReferral(referralId: String, status: String, note: String?) {
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmitting = true, statusBanner = null) }
            when (val res = repository.respondReferral(referralId, status, note)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(isSubmitting = false, statusBanner = "وضعیت ارجاع ثبت شد.")
                    }
                    refresh()
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "عدم اتصال به سرور.")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = res.message)
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmitting = false, statusBanner = "نشست شما منقضی شده است.")
                }
            }
        }
    }
}
