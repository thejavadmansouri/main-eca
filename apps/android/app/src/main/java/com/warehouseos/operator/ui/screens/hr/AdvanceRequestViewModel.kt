package com.warehouseos.operator.ui.screens.hr

import android.content.SharedPreferences
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.MyEmployeeProfileDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowRequestDto
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.session.PendingHrIdempotencyStore
import com.warehouseos.operator.ui.components.JalaliCalendar
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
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
class AdvanceRequestViewModel private constructor(
    private val hrRepository: HrRepository,
    private val idempotencyStore: PendingHrIdempotencyStore?,
    @Suppress("UNUSED_PARAMETER") forTest: Boolean,
) : ViewModel() {

    @Inject
    constructor(
        hrRepository: HrRepository,
        idempotencyStore: PendingHrIdempotencyStore,
    ) : this(hrRepository, idempotencyStore, false)

    internal constructor(
        hrRepository: HrRepository,
    ) : this(hrRepository, null, true)

    internal constructor(
        hrRepository: HrRepository,
        prefs: SharedPreferences,
    ) : this(hrRepository, PendingHrIdempotencyStore(prefs), true)

    private val _uiState = MutableStateFlow(AdvanceRequestUiState())
    val uiState: StateFlow<AdvanceRequestUiState> = _uiState.asStateFlow()

    // حفظ کلید یکتا برای تمام تلاش‌های مجدد همان درخواست تا زمان تأیید قطعی سرور (STAB-36)
    private var pendingAttemptFingerprint: String? = null
    private var pendingAttemptIdempotencyKey: String? = null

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
        idempotencyKey: String? = null,
        onSubmitted: () -> Unit,
    ) {
        val empId = _uiState.value.employee?.id
        if (empId.isNullOrBlank()) {
            _uiState.update { it.copy(error = "پرونده پرسنلی شما در کارگزینی متصل نیست") }
            return
        }

        val amountToman = WorkshopLabelPrinter.parseMoneyAmount(amountRaw)
        if (amountToman == null || amountToman <= 0L) {
            _uiState.update { it.copy(error = "لطفاً مبلغ معتبر مساعده را به تومان وارد کنید") }
            return
        }
        // تبدیل صریح مبلغ ورودی تومان به ریال پیش از ثبت در سرور (STAB-35)
        val amountRial = tomanToRial(amountToman)
        val normalizedMonth = periodMonth.coerceIn(1, 12)
        val trimmedReason = reason.trim()
        val fingerprint = "$empId|${amountRial.toLong()}|$periodYear|$normalizedMonth|$paymentMethod|$trimmedReason"
        val effectiveKey = idempotencyKey?.trim()?.takeIf { it.isNotEmpty() }
            ?: idempotencyStore?.getOrCreateKey(
                kind = PendingHrIdempotencyStore.KIND_ADVANCE,
                employeeId = empId,
                fingerprint = fingerprint,
                prefix = "and_adv",
            )
            ?: if (pendingAttemptFingerprint == fingerprint && !pendingAttemptIdempotencyKey.isNullOrBlank()) {
                pendingAttemptIdempotencyKey!!
            } else {
                "and_adv_${UUID.randomUUID()}".also {
                    pendingAttemptFingerprint = fingerprint
                    pendingAttemptIdempotencyKey = it
                }
            }

        _uiState.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            val req = SubmitAdvanceWorkflowRequestDto(
                employeeId = empId,
                amount = amountRial,
                periodYear = periodYear,
                periodMonth = normalizedMonth,
                reason = trimmedReason.takeIf { it.isNotBlank() },
                paymentMethod = paymentMethod,
                idempotencyKey = effectiveKey,
            )
            when (val res = hrRepository.submitAdvanceWithWorkflow(req)) {
                is ApiResult.Success -> {
                    idempotencyStore?.clear(PendingHrIdempotencyStore.KIND_ADVANCE, empId)
                    pendingAttemptFingerprint = null
                    pendingAttemptIdempotencyKey = null
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "درخواست مساعده شما در کارتابل مدیریت ثبت گردید",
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
