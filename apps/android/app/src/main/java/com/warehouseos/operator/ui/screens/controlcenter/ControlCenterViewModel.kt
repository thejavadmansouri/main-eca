package com.warehouseos.operator.ui.screens.controlcenter

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.ControlCenterQcItemDto
import com.warehouseos.operator.data.remote.dto.ControlCenterSummaryDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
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
    val selectedTab: Int = 0, // 0 = QC, 1 = Leaves, 2 = Advances
    val summary: ControlCenterSummaryDto = ControlCenterSummaryDto(),
    val qcItems: List<ControlCenterQcItemDto> = emptyList(),
    val pendingLeaves: List<EmployeeLeaveDto> = emptyList(),
    val pendingAdvances: List<SalaryAdvanceDto> = emptyList(),
    val busyKey: String? = null,
    val error: String? = null,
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
                            summary = d.summary,
                            qcItems = d.qcItems,
                            pendingLeaves = d.pendingLeaves,
                            pendingAdvances = d.pendingAdvances,
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "اتصال به سرور کاردو برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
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
            val status = if (approve) "APPROVED" else "REJECTED"
            when (val res = hrRepository.updateLeaveStatus(
                leaveId = leaveId,
                status = status,
                managerNotes = managerNotes.trim().takeIf { it.isNotBlank() },
            )) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            successMessage = if (approve) "درخواست مرخصی تایید شد" else "عدم موافقت با مرخصی ثبت شد",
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

    fun decideAdvance(advanceId: String, newStatus: String) {
        _uiState.update { it.copy(busyKey = "adv:$advanceId") }
        viewModelScope.launch {
            val paidDate = if (newStatus == "PAID") Instant.now().toString() else null
            when (val res = hrRepository.updateSalaryAdvanceStatus(
                advanceId = advanceId,
                status = newStatus,
                paidDate = paidDate,
            )) {
                is ApiResult.Success -> {
                    val msg = when (newStatus) {
                        "APPROVED" -> "با درخواست مساعده موافقت شد"
                        "PAID" -> "پرداخت مساعده ثبت گردید"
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

    suspend fun loadEvidenceBytes(url: String, variant: String): ByteArray? =
        workshopRepository.fetchPhotoBytes(url, variant)
}
