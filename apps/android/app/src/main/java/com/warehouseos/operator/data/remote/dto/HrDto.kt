package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

@Serializable
data class UserProfileResponseDto(
    val id: String = "",
    val username: String = "",
    val fullName: String? = null,
    val role: String = "STAFF",
    val employee: MyEmployeeProfileDto? = null,
)

@Serializable
data class MyEmployeeProfileDto(
    val id: String = "",
    val firstName: String = "",
    val lastName: String = "",
    val personnelCode: String? = null,
    val jobTitle: String? = null,
    val bankAccount: String? = null,
    val iban: String? = null,
    val department: HrDepartmentRefDto? = null,
) {
    val fullName: String
        get() = "$firstName $lastName".trim()
}

@Serializable
data class HrDepartmentRefDto(
    val id: String = "",
    val name: String = "",
)

@Serializable
data class HrApproverRefDto(
    val id: String? = null,
    val fullName: String? = null,
    val username: String? = null,
)

@Serializable
data class LeaveBalanceDto(
    val employeeId: String = "",
    val year: Int = 1405,
    val totalEntitledDays: Double = 30.0,
    val usedDays: Double = 0.0,
    val usedHourlyHours: Double = 0.0,
    val sickDays: Double = 0.0,
    val unpaidDays: Double = 0.0,
    val remainingDays: Double = 30.0,
)

@Serializable
data class EmployeeLeaveDto(
    val id: String = "",
    val employeeId: String = "",
    val leaveType: String = "DAILY",
    val startDate: String = "",
    val endDate: String = "",
    val hours: Double = 0.0,
    val days: Double = 1.0,
    val reason: String? = null,
    val medicalCertUrl: String? = null,
    val status: String = "PENDING",
    val managerNotes: String? = null,
    val approvedAt: String? = null,
    val createdAt: String? = null,
    val employee: MyEmployeeProfileDto? = null,
    val approvedBy: HrApproverRefDto? = null,
)

@Serializable
data class CreateLeaveRequestDto(
    val employeeId: String,
    val leaveType: String,
    val startDate: String,
    val endDate: String,
    val hours: Double? = null,
    val days: Int? = null,
    val reason: String? = null,
    val medicalCertUrl: String? = null,
)

@Serializable
data class UpdateLeaveStatusRequestDto(
    val status: String,
    val managerNotes: String? = null,
)

@Serializable
data class SalaryAdvanceDto(
    val id: String = "",
    val employeeId: String = "",
    val amount: Double = 0.0,
    val periodYear: Int = 1405,
    val periodMonth: Int = 1,
    val requestDate: String? = null,
    val createdAt: String? = null,
    val paidDate: String? = null,
    val reason: String? = null,
    val paymentMethod: String = "CARD",
    val trackingCode: String? = null,
    val status: String = "PENDING",
    val employee: MyEmployeeProfileDto? = null,
    val approvedBy: HrApproverRefDto? = null,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class CreateSalaryAdvanceRequestDto(
    val employeeId: String,
    val amount: Double,
    val periodYear: Int,
    val periodMonth: Int,
    val reason: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val paymentMethod: String = "CARD",
)

@Serializable
data class UpdateSalaryAdvanceStatusRequestDto(
    val status: String,
    val paidDate: String? = null,
)

@Serializable
data class UploadedEvidencePhotoDto(
    val id: String = "",
    val url: String? = null,
    val path: String? = null,
    val thumbnailPath: String? = null,
) {
    val effectiveUrl: String
        get() = url?.takeIf { it.isNotBlank() } ?: "/uploads/photo/$id"
}
