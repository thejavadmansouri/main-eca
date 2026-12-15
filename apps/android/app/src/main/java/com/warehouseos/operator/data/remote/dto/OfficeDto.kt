package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

@Serializable
data class OfficeUserBriefDto(
    val id: String = "",
    val fullName: String = "",
    val username: String = "",
    val role: String? = null,
)

@Serializable
data class WorkflowTemplateStepDto(
    val id: String = "",
    val stepOrder: Int = 1,
    val title: String = "",
    val approverKind: String = "ROLE",
)

@Serializable
data class WorkflowFieldSchemaDto(
    val key: String = "",
    val label: String = "",
    val type: String = "text", // text | textarea | number | date | select
    val required: Boolean = false,
    val options: List<String> = emptyList(),
)

@Serializable
data class WorkflowTemplateDto(
    val id: String,
    val code: String = "",
    val name: String = "",
    val description: String? = null,
    val category: String = "GENERAL",
    val confidentiality: String = "NORMAL",
    val isActive: Boolean = true,
    val fieldSchema: List<WorkflowFieldSchemaDto>? = null,
    val steps: List<WorkflowTemplateStepDto> = emptyList(),
) {
    val fields: List<WorkflowFieldSchemaDto>
        get() = fieldSchema.orEmpty()
}

@Serializable
data class WorkflowTemplatesResponseDto(
    val items: List<WorkflowTemplateDto> = emptyList(),
    val canManage: Boolean = false,
)

@Serializable
data class OfficePendingApprovalRequestDto(
    val id: String,
    val requestNumber: String = "",
    val title: String = "",
    val category: String = "GENERAL",
    val priority: String = "NORMAL",
    val confidentiality: String = "NORMAL",
    val status: String = "PENDING",
    val version: Int = 1,
    val requester: OfficeUserBriefDto? = null,
    val sourceType: String? = null,
    val sourceId: String? = null,
    val createdAt: String = "",
)

@Serializable
data class OfficePendingApprovalDto(
    val stepId: String,
    val stepOrder: Int = 1,
    val stepTitle: String = "",
    val dueAt: String? = null,
    val request: OfficePendingApprovalRequestDto,
)

@Serializable
data class OfficeCorrespondenceSummaryDto(
    val id: String,
    val registryNumber: String = "",
    val direction: String = "INTERNAL",
    val subject: String = "",
    val priority: String = "NORMAL",
    val confidentiality: String = "NORMAL",
    val status: String = "REGISTERED",
    val createdAt: String = "",
)

@Serializable
data class OfficeReferralDto(
    val id: String,
    val correspondenceId: String = "",
    val instruction: String = "",
    val status: String = "OPEN",
    val responseNote: String? = null,
    val createdAt: String = "",
    val fromUser: OfficeUserBriefDto? = null,
    val correspondence: OfficeCorrespondenceSummaryDto? = null,
)

@Serializable
data class OfficeMyRequestDto(
    val id: String,
    val requestNumber: String = "",
    val title: String = "",
    val category: String = "GENERAL",
    val priority: String = "NORMAL",
    val status: String = "PENDING",
    val currentStepOrder: Int = 1,
    val version: Int = 1,
    val createdAt: String = "",
)

@Serializable
data class OfficeKartablCountsDto(
    val pendingApprovals: Int = 0,
    val openReferrals: Int = 0,
    val myReturned: Int = 0,
    val myActiveRequests: Int = 0,
    val totalActionRequired: Int = 0,
)

@Serializable
data class OfficeKartablResponseDto(
    val pendingApprovals: List<OfficePendingApprovalDto> = emptyList(),
    val openReferrals: List<OfficeReferralDto> = emptyList(),
    val myActiveRequests: List<OfficeMyRequestDto> = emptyList(),
    val counts: OfficeKartablCountsDto = OfficeKartablCountsDto(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class CreateOfficeRequestDto(
    val templateId: String? = null,
    val title: String,
    val description: String? = null,
    val formData: Map<String, String>? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val priority: String = "NORMAL",
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val confidentiality: String = "NORMAL",
    val idempotencyKey: String? = null,
)

@Serializable
data class DecideOfficeRequestDto(
    val action: String, // APPROVE | REJECT | RETURN
    val comment: String? = null,
    val expectedVersion: Int? = null,
)

@Serializable
data class DecideOfficeResponseDto(
    val id: String = "",
    val status: String = "",
    val version: Int = 1,
    val currentStepOrder: Int = 1,
    val hrSynced: Boolean = false,
)

@Serializable
data class RespondOfficeReferralDto(
    val status: String, // SEEN | DONE
    val responseNote: String? = null,
)
