package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateLeaveRequestDto
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.DecideAdvanceWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.DecideHrWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.DecideLeaveWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.LeaveBalanceDto
import com.warehouseos.operator.data.remote.dto.MarkAdvancePaidRequestDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowResponseDto
import com.warehouseos.operator.data.remote.dto.UpdateLeaveStatusRequestDto
import com.warehouseos.operator.data.remote.dto.UpdateSalaryAdvanceStatusRequestDto
import com.warehouseos.operator.data.remote.dto.UploadedEvidencePhotoDto
import com.warehouseos.operator.data.remote.dto.UserProfileResponseDto
import com.warehouseos.operator.data.remote.safeApiCall
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class HrRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun myProfile(): ApiResult<UserProfileResponseDto> =
        safeApiCall { api.myProfile() }

    suspend fun leaves(employeeId: String? = null, status: String? = null): ApiResult<List<EmployeeLeaveDto>> =
        safeApiCall { api.leaves(employeeId = employeeId, status = status) }

    suspend fun leaveBalance(employeeId: String, year: Int? = null): ApiResult<LeaveBalanceDto> =
        safeApiCall { api.leaveBalance(employeeId = employeeId, year = year) }

    suspend fun createLeave(request: CreateLeaveRequestDto): ApiResult<EmployeeLeaveDto> =
        safeApiCall { api.createLeave(request) }

    /** ثبت مرخصی از مسیر یکپارچهٔ گردش تأیید و کارتابل اداری با کلید یکتا (STAB-36/41). */
    suspend fun submitLeaveWithWorkflow(
        request: SubmitLeaveWorkflowRequestDto,
    ): ApiResult<SubmitLeaveWorkflowResponseDto> =
        safeApiCall { api.submitLeaveWithWorkflow(request) }

    /** تصمیم‌گیری روی درخواست مرخصی با همگام‌سازی اتمیک کارتابل (STAB-37). */
    suspend fun decideLeaveWorkflow(
        leaveId: String,
        action: String,
        comment: String? = null,
        expectedVersion: Int? = null,
    ): ApiResult<DecideLeaveWorkflowResponseDto> =
        safeApiCall {
            api.decideLeaveWorkflow(
                id = leaveId,
                body = DecideHrWorkflowRequestDto(
                    action = action,
                    comment = comment?.trim()?.ifBlank { null },
                    expectedVersion = expectedVersion,
                ),
            )
        }

    suspend fun updateLeaveStatus(
        leaveId: String,
        status: String,
        managerNotes: String? = null,
    ): ApiResult<EmployeeLeaveDto> =
        safeApiCall {
            api.updateLeaveStatus(
                id = leaveId,
                body = UpdateLeaveStatusRequestDto(status = status, managerNotes = managerNotes),
            )
        }

    suspend fun deleteLeave(leaveId: String): ApiResult<Unit> =
        safeApiCall { api.deleteLeave(leaveId) }

    suspend fun salaryAdvances(employeeId: String? = null, status: String? = null): ApiResult<List<SalaryAdvanceDto>> =
        safeApiCall { api.salaryAdvances(employeeId = employeeId, status = status) }

    suspend fun createSalaryAdvance(request: CreateSalaryAdvanceRequestDto): ApiResult<SalaryAdvanceDto> =
        safeApiCall { api.createSalaryAdvance(request) }

    /** ثبت مساعده از مسیر یکپارچهٔ گردش تأیید و کارتابل اداری با کلید یکتا (STAB-36/41). */
    suspend fun submitAdvanceWithWorkflow(
        request: SubmitAdvanceWorkflowRequestDto,
    ): ApiResult<SubmitAdvanceWorkflowResponseDto> =
        safeApiCall { api.submitAdvanceWithWorkflow(request) }

    /** تصمیم‌گیری (تأیید/رد/بازگشت) روی درخواست مساعده بدون پرش مستقیم به PAID (STAB-37). */
    suspend fun decideAdvanceWorkflow(
        advanceId: String,
        action: String,
        comment: String? = null,
        expectedVersion: Int? = null,
    ): ApiResult<DecideAdvanceWorkflowResponseDto> =
        safeApiCall {
            api.decideAdvanceWorkflow(
                id = advanceId,
                body = DecideHrWorkflowRequestDto(
                    action = action,
                    comment = comment?.trim()?.ifBlank { null },
                    expectedVersion = expectedVersion,
                ),
            )
        }

    /** ثبت پرداخت واقعی مساعده در خزانه؛ کاملاً مجزا از مرحلهٔ تأیید HR (STAB-37/41). */
    suspend fun markAdvancePaid(
        advanceId: String,
        request: MarkAdvancePaidRequestDto = MarkAdvancePaidRequestDto(),
    ): ApiResult<SalaryAdvanceDto> =
        safeApiCall { api.markAdvancePaid(id = advanceId, body = request) }

    suspend fun updateSalaryAdvanceStatus(
        advanceId: String,
        status: String,
        paidDate: String? = null,
    ): ApiResult<SalaryAdvanceDto> =
        safeApiCall {
            api.updateSalaryAdvanceStatus(
                id = advanceId,
                body = UpdateSalaryAdvanceStatusRequestDto(status = status, paidDate = paidDate),
            )
        }

    suspend fun uploadLeaveCertPhoto(file: File): ApiResult<UploadedEvidencePhotoDto> =
        safeApiCall {
            val part = MultipartBody.Part.createFormData(
                "file",
                file.name,
                file.asRequestBody("image/jpeg".toMediaType()),
            )
            api.uploadHrLeaveCertImage(part)
        }
}
