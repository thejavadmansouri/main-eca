package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.DecideOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.DecideOfficeResponseDto
import com.warehouseos.operator.data.remote.dto.OfficeKartablResponseDto
import com.warehouseos.operator.data.remote.dto.OfficeMyRequestDto
import com.warehouseos.operator.data.remote.dto.OfficeReferralDto
import com.warehouseos.operator.data.remote.dto.RespondOfficeReferralDto
import com.warehouseos.operator.data.remote.dto.WorkflowTemplatesResponseDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

/**
 * مخزن کارتابل اداری، فرم‌های گردش تأیید و ارجاعات دبیرخانه (فاز ۵).
 * مستقل از انبار و با کنترل یکتا بودن ارسال و انتقال وضعیت.
 */
@Singleton
class OfficeRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun kartabl(): ApiResult<OfficeKartablResponseDto> =
        safeApiCall { api.officeKartabl() }

    suspend fun templates(): ApiResult<WorkflowTemplatesResponseDto> =
        safeApiCall { api.officeTemplates() }

    suspend fun createRequest(
        templateId: String?,
        title: String,
        description: String?,
        priority: String,
        idempotencyKey: String,
        formData: Map<String, String>? = null,
    ): ApiResult<OfficeMyRequestDto> =
        safeApiCall {
            val cleanedFormData = formData
                ?.mapValues { (_, v) -> v.trim() }
                ?.filterValues { it.isNotEmpty() }
                ?.takeIf { it.isNotEmpty() }
            api.createOfficeRequest(
                CreateOfficeRequestDto(
                    templateId = templateId,
                    title = title.trim(),
                    description = description?.trim()?.ifBlank { null },
                    formData = cleanedFormData,
                    priority = priority,
                    idempotencyKey = idempotencyKey,
                ),
            )
        }

    suspend fun decideRequest(
        requestId: String,
        action: String,
        comment: String?,
        expectedVersion: Int,
    ): ApiResult<DecideOfficeResponseDto> =
        safeApiCall {
            api.decideOfficeRequest(
                requestId,
                DecideOfficeRequestDto(
                    action = action,
                    comment = comment?.trim()?.ifBlank { null },
                    expectedVersion = expectedVersion,
                ),
            )
        }

    suspend fun respondReferral(
        referralId: String,
        status: String,
        responseNote: String?,
    ): ApiResult<OfficeReferralDto> =
        safeApiCall {
            api.respondOfficeReferral(
                referralId,
                RespondOfficeReferralDto(
                    status = status,
                    responseNote = responseNote?.trim()?.ifBlank { null },
                ),
            )
        }
}
