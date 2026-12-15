package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateLeaveRequestDto
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.LeaveBalanceDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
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
