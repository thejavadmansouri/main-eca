package com.warehouseos.operator.ui.screens.hr

import android.content.SharedPreferences
import androidx.core.net.toUri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.photo.PhotoStore
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.LeaveBalanceDto
import com.warehouseos.operator.data.remote.dto.MyEmployeeProfileDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowRequestDto
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.session.PendingHrIdempotencyStore
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.JalaliDate
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File
import java.util.UUID
import javax.inject.Inject

data class LeaveRequestUiState(
    val isLoading: Boolean = true,
    val employee: MyEmployeeProfileDto? = null,
    val noEmployeeDossier: Boolean = false,
    val balance: LeaveBalanceDto? = null,
    val leaves: List<EmployeeLeaveDto> = emptyList(),
    val isSubmitting: Boolean = false,
    val isCapturingPhoto: Boolean = false,
    val localPhotoFile: File? = null,
    val busyDeleteId: String? = null,
    val error: String? = null,
    val successMessage: String? = null,
)

@HiltViewModel
class LeaveRequestViewModel private constructor(
    private val hrRepository: HrRepository,
    private val workshopRepository: WorkshopCollaborationRepository,
    private val photoStore: PhotoStore?,
    private val idempotencyStore: PendingHrIdempotencyStore?,
    @Suppress("UNUSED_PARAMETER") forTest: Boolean,
) : ViewModel() {

    @Inject
    constructor(
        hrRepository: HrRepository,
        workshopRepository: WorkshopCollaborationRepository,
        photoStore: PhotoStore,
        idempotencyStore: PendingHrIdempotencyStore,
    ) : this(hrRepository, workshopRepository, photoStore, idempotencyStore, false)

    internal constructor(
        hrRepository: HrRepository,
        workshopRepository: WorkshopCollaborationRepository,
    ) : this(hrRepository, workshopRepository, null, null, true)

    internal constructor(
        hrRepository: HrRepository,
        workshopRepository: WorkshopCollaborationRepository,
        prefs: SharedPreferences,
    ) : this(hrRepository, workshopRepository, null, PendingHrIdempotencyStore(prefs), true)

    private val _uiState = MutableStateFlow(LeaveRequestUiState())
    val uiState: StateFlow<LeaveRequestUiState> = _uiState.asStateFlow()

    // حفظ کلید یکتا برای تمام تلاش‌های مجدد همان درخواست مرخصی تا دریافت تأیید سرور (STAB-36)
    private var pendingAttemptFingerprint: String? = null
    private var pendingAttemptIdempotencyKey: String? = null
    private var uploadedCertFilePath: String? = null
    private var uploadedCertUrlCache: String? = null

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
                    val balanceRes = hrRepository.leaveBalance(emp.id)
                    val leavesRes = hrRepository.leaves(employeeId = emp.id)
                    val loadError = listOf(leavesRes, balanceRes).firstNotNullOfOrNull { res ->
                        when (res) {
                            is ApiResult.Unauthorized -> "نشست کاربری منقضی شده است"
                            is ApiResult.ServerError ->
                                if (res.code == 403) "شما مجوز مشاهده مرخصی را ندارید" else res.message
                            is ApiResult.NetworkError -> "اتصال به سرور برقرار نشد"
                            is ApiResult.Success -> null
                        }
                    }
                    _uiState.update {
                        it.copy(
                            isLoading = false,
                            employee = emp,
                            noEmployeeDossier = false,
                            balance = (balanceRes as? ApiResult.Success)?.data ?: it.balance,
                            leaves = (leavesRes as? ApiResult.Success)?.data ?: it.leaves,
                            error = loadError,
                        )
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

    fun openCamera() = _uiState.update { it.copy(isCapturingPhoto = true) }
    fun closeCamera() = _uiState.update { it.copy(isCapturingPhoto = false) }

    fun createCaptureFile(): File =
        requireNotNull(photoStore) { "PhotoStore در دسترس نیست" }.createCaptureFile()

    fun onPhotoCaptured(rawFile: File) {
        val store = photoStore ?: return
        val compressed = store.compress(rawFile.toUri())
        store.deleteCapture(rawFile)
        _uiState.update { state ->
            state.localPhotoFile?.let { old -> runCatching { old.delete() } }
            state.copy(
                localPhotoFile = compressed,
                isCapturingPhoto = false,
                error = if (compressed == null) "ذخیره عکس گواهی پزشکی ناموفق بود" else null,
            )
        }
    }

    fun clearLocalPhoto() {
        _uiState.value.localPhotoFile?.let { runCatching { it.delete() } }
        _uiState.update { it.copy(localPhotoFile = null) }
    }

    fun submitLeave(
        leaveType: String,
        startDate: JalaliDate,
        endDate: JalaliDate,
        hours: Int,
        reason: String,
        idempotencyKey: String? = null,
        onSubmitted: () -> Unit,
    ) {
        val empId = _uiState.value.employee?.id
        if (empId.isNullOrBlank()) {
            _uiState.update { it.copy(error = "پرونده پرسنلی شما در کارگزینی متصل نیست") }
            return
        }

        val effectiveEnd = if (leaveType == "HOURLY") startDate else endDate
        val daysCount = if (leaveType == "HOURLY") {
            null
        } else {
            JalaliCalendar.inclusiveDaysBetween(startDate, effectiveEnd)
        }

        if (leaveType != "HOURLY" && (daysCount == null || daysCount <= 0)) {
            _uiState.update { it.copy(error = "تاریخ پایان مرخصی نمی‌تواند قبل از تاریخ شروع باشد") }
            return
        }

        val startIso = startDate.toIsoUtc()
        val endIso = effectiveEnd.toIsoUtc()
        val effectiveHours = if (leaveType == "HOURLY") hours.coerceIn(1, 8) else 0
        val trimmedReason = reason.trim()
        val photoFile = _uiState.value.localPhotoFile
        val photoPath = photoFile?.absolutePath.orEmpty()
        val fingerprint = "$empId|$leaveType|$startIso|$endIso|$effectiveHours|$trimmedReason|$photoPath"
        val effectiveKey = idempotencyKey?.trim()?.takeIf { it.isNotEmpty() }
            ?: idempotencyStore?.getOrCreateKey(
                kind = PendingHrIdempotencyStore.KIND_LEAVE,
                employeeId = empId,
                fingerprint = fingerprint,
                prefix = "and_lv",
            )
            ?: if (pendingAttemptFingerprint == fingerprint && !pendingAttemptIdempotencyKey.isNullOrBlank()) {
                pendingAttemptIdempotencyKey!!
            } else {
                "and_lv_${UUID.randomUUID()}".also {
                    pendingAttemptFingerprint = fingerprint
                    pendingAttemptIdempotencyKey = it
                }
            }

        _uiState.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            var uploadedCertUrl: String? = if (photoPath.isNotEmpty()) {
                idempotencyStore?.getUploadedCertUrl(PendingHrIdempotencyStore.KIND_LEAVE, empId, photoPath)
                    ?: if (uploadedCertFilePath == photoPath) uploadedCertUrlCache else null
            } else {
                null
            }
            if (leaveType == "SICK" && uploadedCertUrl == null && photoFile != null && photoFile.exists()) {
                when (val up = hrRepository.uploadLeaveCertPhoto(photoFile)) {
                    is ApiResult.Success -> {
                        uploadedCertUrl = up.data.effectiveUrl
                        uploadedCertFilePath = photoPath
                        uploadedCertUrlCache = uploadedCertUrl
                        uploadedCertUrl?.let { url ->
                            idempotencyStore?.saveUploadedCertUrl(
                                kind = PendingHrIdempotencyStore.KIND_LEAVE,
                                employeeId = empId,
                                localPath = photoPath,
                                url = url,
                            )
                        }
                    }
                    is ApiResult.ServerError -> {
                        _uiState.update { it.copy(isSubmitting = false, error = up.message) }
                        return@launch
                    }
                    is ApiResult.NetworkError -> {
                        _uiState.update { it.copy(isSubmitting = false, error = "آپلود عکس گواهی پزشکی به دلیل قطع شبکه ناموفق بود") }
                        return@launch
                    }
                    ApiResult.Unauthorized -> {
                        _uiState.update { it.copy(isSubmitting = false, error = "نشست منقضی شده است") }
                        return@launch
                    }
                }
            }

            val req = SubmitLeaveWorkflowRequestDto(
                employeeId = empId,
                leaveType = leaveType,
                startDate = startIso,
                endDate = endIso,
                hours = if (leaveType == "HOURLY") effectiveHours.toDouble() else null,
                reason = trimmedReason.takeIf { it.isNotBlank() },
                medicalCertUrl = uploadedCertUrl,
                idempotencyKey = effectiveKey,
            )

            when (val res = hrRepository.submitLeaveWithWorkflow(req)) {
                is ApiResult.Success -> {
                    idempotencyStore?.clear(PendingHrIdempotencyStore.KIND_LEAVE, empId)
                    pendingAttemptFingerprint = null
                    pendingAttemptIdempotencyKey = null
                    uploadedCertFilePath = null
                    uploadedCertUrlCache = null
                    clearLocalPhoto()
                    _uiState.update {
                        it.copy(
                            isSubmitting = false,
                            successMessage = "درخواست مرخصی ثبت شد و به کارتابل مدیریت ارسال گردید",
                        )
                    }
                    onSubmitted()
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isSubmitting = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isSubmitting = false, error = "اتصال به سرور برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isSubmitting = false, error = "نشست کاربری منقضی شده است") }
            }
        }
    }

    fun cancelPendingLeave(leaveId: String) {
        _uiState.update { it.copy(busyDeleteId = leaveId) }
        viewModelScope.launch {
            when (val res = hrRepository.deleteLeave(leaveId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyDeleteId = null, successMessage = "درخواست مرخصی لغو شد")
                    }
                    refresh()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyDeleteId = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyDeleteId = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyDeleteId = null, error = "نشست منقضی شده است") }
            }
        }
    }

    suspend fun loadEvidenceBytes(url: String, variant: String): ByteArray? =
        workshopRepository.fetchPhotoBytes(url, variant)
}
