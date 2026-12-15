package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

/** اپراتور قابل انتخاب روی تبلت مشترک کارگاه (DEC-02). */
@Serializable
data class KioskOperatorOptionDto(
    val employeeId: String,
    val linkedUserId: String? = null,
    val personnelCode: String = "",
    val fullName: String = "",
    val jobTitle: String = "",
    val departmentId: String? = null,
    val departmentName: String? = null,
    val avatarAssetId: String? = null,
    val hasKioskPin: Boolean = false,
)

@Serializable
data class VerifyKioskPinRequest(
    val employeeId: String,
    val pin: String,
)

@Serializable
data class ActiveKioskOperatorDto(
    val employeeId: String,
    val linkedUserId: String? = null,
    val personnelCode: String = "",
    val fullName: String = "",
    val jobTitle: String = "",
    val departmentId: String? = null,
    val departmentName: String? = null,
    val avatarAssetId: String? = null,
)

@Serializable
data class VerifyKioskPinResponse(
    val operatorToken: String,
    val expiresAt: String,
    val operator: ActiveKioskOperatorDto,
)
