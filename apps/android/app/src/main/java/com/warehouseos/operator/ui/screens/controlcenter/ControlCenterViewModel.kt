package com.warehouseos.operator.ui.screens.controlcenter

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ControlCenterCapabilitiesDto
import com.warehouseos.operator.data.remote.dto.ControlCenterQcItemDto
import com.warehouseos.operator.data.remote.dto.ControlCenterSummaryDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.MarkAdvancePaidRequestDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Instant
import javax.inject.Inject

data class ControlCenterUiState(
    val isLoading: Boolean = true,
    val hasLoadedOnce: Boolean = false,
    val selectedTab: Int = 0, // 0 = QC, 1 = Leaves, 2 = Advances
    val summary: ControlCenterSummaryDto = ControlCenterSummaryDto(),
    val capabilities: ControlCenterCapabilitiesDto = ControlCenterCapabilitiesDto(),
    val qcItems: List<ControlCenterQcItemDto> = emptyList(),
    val pendingLeaves: List<EmployeeLeaveDto> = emptyList(),
    val pendingAdvances: List<SalaryAdvanceDto> = emptyList(),
    val busyKey: String? = null,
    val error: String? = null,
    val refreshError: String? = null,
    val successMessage: String? = null,
)

@HiltViewModel
class ControlCenterViewModel @Inject constructor(
    private val workshopRepository: WorkshopCollaborationRepository,
    private val hrRepository: HrRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ControlCenterUiState())
    val uiState: StateFlow<ControlCenterUiState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun selectTab(tab: Int) {
        _uiState.update { it.copy(selectedTab = tab) }
    }

    fun clearMessages() {
        _uiState.update { it.copy(error = null, successMessage = null) }
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            when (val res = workshopRepository.controlCenter()) {
                is ApiResult.Success -> {
                    val d = res.data
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            hasLoadedOnce = true,
                            summary = d.summary,
                            capabilities = d.capabilities,
                            qcItems = d.qcItems,
                            pendingLeaves = d.pendingLeaves,
                            pendingAdvances = d.pendingAdvances,
                            refreshError = null,
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = res.message, refreshError = res.message)
                }
                is ApiResult.NetworkError -> {
                    val msg = "اتصال به سرور کاردو برقرار نشد"
                    _uiState.update { it.copy(isLoading = false, error = msg, refreshError = msg) }
                }
                ApiResult.Unauthorized -> {
                    val msg = "نشست کاربری منقضی شده است"
                    _uiState.update { it.copy(isLoading = false, error = msg, refreshError = msg) }
                }
            }
        }
    }

    fun resolveQcItem(
        item: ControlCenterQcItemDto,
        decision: String,
        managerNotes: String,
    ) {
        _uiState.update { it.copy(busyKey = "qc:${item.handoverLogId}") }
        viewModelScope.launch {
            when (val res = workshopRepository.resolveControlCenterQc(
                handoverLogId = item.handoverLogId,
                decision = decision,
                managerNotes = managerNotes.trim().takeIf { it.isNotBlank() },
            )) {
                is ApiResult.Success -> {
                    val label = when (decision) {
                        "APPROVE_TO_NEXT" -> "قطعه تایید شد و به مرحله بعد ارسال گردید"
                        "SCRAP_REMAKE" -> "دستور برش و ساخت مجدد در ایستگاه برش ثبت شد"
                        else -> "قطعه برای اصلاح به مرحله قبلی برگشت داده شد"
                    }
                    _uiState.update { it.copy(busyKey = null, successMessage = label) }
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun decideLeave(leaveId: String, approve: Boolean, managerNotes: String) {
        _uiState.update { it.copy(busyKey = "leave:$leaveId") }
        viewModelScope.launch {
            val action = if (approve) "APPROVE" else "REJECT"
            val comment = managerNotes.trim().ifBlank {
                if (!approve) "عدم موافقت مدیریت" else null
            }
            when (val res = hrRepository.decideLeaveWorkflow(
                leaveId = leaveId,
                action = action,
                comment = comment,
            )) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            successMessage = if (approve) "درخواست مرخصی تایید و با کارتابل همگام شد" else "عدم موافقت با مرخصی ثبت شد",
                        )
                    }
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /**
     * تصمیم‌گیری (موافقت/رد) روی درخواست مساعده از مسیر یکپارچهٔ کارتابل.
     * پرداخت واقعی خزانه کاملاً تفکیک شده و فقط از طریق [markAdvancePaid] پس از تأیید مجاز است (STAB-37).
     */
    fun decideAdvance(advanceId: String, newStatus: String, managerNotes: String = "") {
        val action = when (newStatus.uppercase()) {
            "APPROVED", "APPROVE" -> "APPROVE"
            "REJECTED", "REJECT" -> "REJECT"
            "RETURNED", "RETURN" -> "RETURN"
            else -> {
                _uiState.update {
                    it.copy(error = "ثبت پرداخت مساعده تنها پس از تأیید درخواست و از بخش پرداخت خزانه مجاز است.")
                }
                return
            }
        }
        val comment = managerNotes.trim().ifBlank {
            if (action != "APPROVE") "عدم موافقت با مساعده" else null
        }
        _uiState.update { it.copy(busyKey = "adv:$advanceId") }
        viewModelScope.launch {
            when (val res = hrRepository.decideAdvanceWorkflow(
                advanceId = advanceId,
                action = action,
                comment = comment,
            )) {
                is ApiResult.Success -> {
                    val msg = when (action) {
                        "APPROVE" -> "با درخواست مساعده موافقت شد (آمادهٔ پرداخت خزانه)"
                        "RETURN" -> "درخواست مساعده برای اصلاح بازگشت داده شد"
                        else -> "درخواست مساعده رد شد"
                    }
                    _uiState.update { it.copy(busyKey = null, successMessage = msg) }
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** ثبت واریز واقعی مساعده تأییدشده توسط خزانه (مجزا از مرحلهٔ تأیید HR). */
    fun markAdvancePaid(
        advanceId: String,
        trackingCode: String? = null,
        managerNotes: String? = null,
    ) {
        _uiState.update { it.copy(busyKey = "adv:$advanceId") }
        viewModelScope.launch {
            when (val res = hrRepository.markAdvancePaid(
                advanceId = advanceId,
                request = MarkAdvancePaidRequestDto(
                    paidDate = Instant.now().toString(),
                    trackingCode = trackingCode?.trim()?.ifBlank { null },
                    managerNotes = managerNotes?.trim()?.ifBlank { null },
                ),
            )) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "پرداخت خزانه مساعده با موفقیت ثبت گردید")
                    }
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    suspend fun loadEvidenceBytes(url: String, variant: String): ByteArray? =
        workshopRepository.fetchPhotoBytes(url, variant)
}
