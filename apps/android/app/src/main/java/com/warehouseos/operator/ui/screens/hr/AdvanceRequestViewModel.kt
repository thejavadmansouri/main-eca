package com.warehouseos.operator.ui.screens.hr

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.MyEmployeeProfileDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.ui.components.JalaliCalendar
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AdvanceRequestUiState(
    val isLoading: Boolean = true,
    val employee: MyEmployeeProfileDto? = null,
    val noEmployeeDossier: Boolean = false,
    val advances: List<SalaryAdvanceDto> = emptyList(),
    val currentYear: Int = JalaliCalendar.today().year,
    val currentMonth: Int = JalaliCalendar.today().month,
    val isSubmitting: Boolean = false,
    val error: String? = null,
    val successMessage: String? = null,
)

@HiltViewModel
class AdvanceRequestViewModel @Inject constructor(
    private val hrRepository: HrRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(AdvanceRequestUiState())
    val uiState: StateFlow<AdvanceRequestUiState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            when (val profileRes = hrRepository.myProfile()) {
                is ApiResult.Success -> {
                    val emp = profileRes.data.employee
                    if (emp == null || emp.id.isBlank()) {
                        _uiState.update {
                            it.copy(
                                isLoading = false,
                                employee = null,
                                noEmployeeDossier = true,
                            )
                        }
                        return@launch
                    }
                    when (val advRes = hrRepository.salaryAdvances(employeeId = emp.id)) {
                        is ApiResult.Success -> _uiState.update {
                            it.copy(
                                isLoading = false,
                                employee = emp,
                                noEmployeeDossier = false,
                                advances = advRes.data,
                            )
                        }
                        is ApiResult.ServerError -> _uiState.update {
                            it.copy(isLoading = false, employee = emp, error = advRes.message)
                        }
                        is ApiResult.NetworkError -> _uiState.update {
                            it.copy(isLoading = false, employee = emp, error = "اتصال به سرور برقرار نشد")
                        }
                        ApiResult.Unauthorized -> _uiState.update {
                            it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
                        }
                    }
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "اتصال به سرور برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = profileRes.message)
                }
            }
        }
    }

    fun clearMessages() = _uiState.update { it.copy(error = null, successMessage = null) }

    fun submitAdvance(
        amountRaw: String,
        periodYear: Int,
        periodMonth: Int,
        paymentMethod: String,
        reason: String,
        onSubmitted: () -> Unit,
    ) {
        val empId = _uiState.value.employee?.id
        if (empId.isNullOrBlank()) {
            _uiState.update { it.copy(error = "پرونده پرسنلی شما در کارگزینی متصل نیست") }
            return
        }

        val amount = WorkshopLabelPrinter.parseNormalizedDouble(amountRaw)
        if (amount == null || amount <= 0.0) {
            _uiState.update { it.copy(error = "لطفاً مبلغ معتبر مساعده را به تومان وارد کنید") }
            return
        }

        _uiState.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            val req = CreateSalaryAdvanceRequestDto(
                employeeId = empId,
                amount = amount,
                periodYear = periodYear,
                periodMonth = periodMonth.coerceIn(1, 12),
                reason = reason.trim().takeIf { it.isNotBlank() },
                paymentMethod = paymentMethod,
            )
            when (val res = hrRepository.createSalaryAdvance(req)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "درخواست مساعده شما ثبت شد و برای بررسی به مدیریت ارسال گردید",
                        )
                    }
                    onSubmitted()
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isSubmitting = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isSubmitting = false, error = "اتصال به سرور برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isSubmitting = false, error = "نشست منقضی شده است") }
            }
        }
    }
}
