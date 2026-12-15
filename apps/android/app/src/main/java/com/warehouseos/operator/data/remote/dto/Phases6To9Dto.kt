package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

// ── فاز ۶: پروندهٔ خلاصهٔ پرسنل و گردش کار مرخصی/مساعده ───────────────────

@Serializable
data class SummarySectionStatusDto(
    val availability: String = "MISSING_DATA", // OK | MISSING_DATA | UNAUTHORIZED
    val missingReason: String? = null,
)

@Serializable
data class SubmitLeaveWorkflowRequestDto(
    val employeeId: String? = null,
    val leaveType: String,
    val startDate: String,
    val endDate: String,
    val hours: Double? = null,
    val startTime: String? = null,
    val endTime: String? = null,
    val reason: String? = null,
    val medicalCertUrl: String? = null,
    val idempotencyKey: String? = null,
)

@Serializable
data class SubmitAdvanceWorkflowRequestDto(
    val employeeId: String? = null,
    val amount: Double,
    val periodYear: Int,
    val periodMonth: Int,
    val reason: String? = null,
    val paymentMethod: String = "TRANSFER",
    val idempotencyKey: String? = null,
)

@Serializable
data class SubmitLeaveWorkflowResponseDto(
    val leave: EmployeeLeaveDto? = null,
    val deduplicated: Boolean = false,
)

@Serializable
data class SubmitAdvanceWorkflowResponseDto(
    val advance: SalaryAdvanceDto? = null,
    val deduplicated: Boolean = false,
)

@Serializable
data class MarkAdvancePaidRequestDto(
    val paidDate: String? = null,
    val trackingCode: String? = null,
    val paymentMethod: String? = null,
    val managerNotes: String? = null,
)

// ── فاز ۷: پروندهٔ مشترک خرابی، شناسنامه قطعه، تحویل شیفت و حافظه ایستگاه ──

@Serializable
data class DefectActorBriefDto(
    val id: String = "",
    val fullName: String = "",
    val username: String = "",
)

@Serializable
data class DefectDossierDto(
    val id: String,
    val dossierNumber: String = "",
    val productionOrderId: String = "",
    val pieceBarcode: String? = null,
    val discoveryStationCode: String = "",
    val originStationCode: String? = null,
    val symptomCode: String = "OTHER",
    val rootCause: String = "UNKNOWN",
    val severity: String = "MEDIUM",
    val status: String = "REPORTED",
    val attributionStatus: String = "UNCONFIRMED",
    val reporterUserId: String = "",
    val executorUserId: String? = null,
    val reviewerUserId: String? = null,
    val responsibleUserId: String? = null,
    val description: String = "",
    val hasEvidence: Boolean = false,
    val totalDefectCost: Double = 0.0,
    val costCurrency: String = "RIAL",
    val version: Int = 1,
    val reporter: DefectActorBriefDto? = null,
    val responsible: DefectActorBriefDto? = null,
    val createdAt: String = "",
)

@Serializable
data class DefectDossierListResponseDto(
    val items: List<DefectDossierDto> = emptyList(),
    val total: Int = 0,
)

@Serializable
data class ReportDefectDossierRequestDto(
    val productionOrderId: String,
    val partId: String? = null,
    val pieceIndex: Int? = null,
    val pieceBarcode: String? = null,
    val discoveryStationCode: String,
    val originStationCode: String? = null,
    val symptomCode: String,
    val severity: String = "MEDIUM",
    val description: String,
    val evidencePhotos: List<String> = emptyList(),
)

@Serializable
data class ReviewDefectDossierRequestDto(
    val status: String,
    val rootCause: String,
    val attributionStatus: String,
    val originStationCode: String? = null,
    val responsibleUserId: String? = null,
    val disposition: String? = null,
    val evidenceSummary: String? = null,
    val hasEvidence: Boolean = false,
    val reworkMinutes: Int? = null,
    val materialScrapCost: Double? = null,
    val reworkLaborCost: Double? = null,
    val overheadCost: Double? = null,
    val expectedVersion: Int? = null,
    val note: String? = null,
)

@Serializable
data class ShiftHandoverDto(
    val id: String,
    val stationCode: String = "",
    val shiftDate: String = "",
    val shiftCode: String = "MORNING",
    val status: String = "SUBMITTED",
    val wipSummary: String? = null,
    val downtimeMinutes: Int = 0,
    val solutionNote: String? = null,
    val createdAt: String = "",
)

@Serializable
data class CreateShiftHandoverRequestDto(
    val stationCode: String,
    val shiftDate: String,
    val shiftCode: String = "MORNING",
    val wipSummary: String? = null,
    val downtimeMinutes: Int = 0,
    val downtimeReason: String? = null,
    val issuesNote: String? = null,
    val solutionNote: String? = null,
)

@Serializable
data class StationMemoryFeedItemDto(
    val id: String,
    val source: String = "MEMORY_NOTE",
    val entryType: String = "EXPERIENCE",
    val stationCode: String = "",
    val title: String = "",
    val content: String = "",
    val createdAt: String = "",
)

@Serializable
data class StationMemorySearchResponseDto(
    val items: List<StationMemoryFeedItemDto> = emptyList(),
    val total: Int = 0,
)

// ── فاز ۸ و ۹: KPI کیفیت، نمای مدیر و تقویم یکپارچه ────────────────────────

@Serializable
data class KpiMetricDto(
    val key: String = "",
    val label: String = "",
    val numerator: Double = 0.0,
    val denominator: Double = 0.0,
    val rate: Double? = null,
    val unit: String = "PERCENT",
    val availability: String = "NO_DATA",
)

@Serializable
data class QualityCostSummaryDto(
    val materialScrapCost: Double = 0.0,
    val reworkLaborCost: Double = 0.0,
    val overheadCost: Double = 0.0,
    val totalDefectCost: Double = 0.0,
    val currency: String = "RIAL",
)

@Serializable
data class WorkshopQualityKpisResponseDto(
    val costSummary: QualityCostSummaryDto = QualityCostSummaryDto(),
)

@Serializable
data class UnifiedCalendarItemDto(
    val id: String,
    val kind: String = "LEAVE",
    val title: String = "",
    val startTime: String = "",
    val endTime: String = "",
    val allDay: Boolean = true,
    val readOnly: Boolean = true,
)

@Serializable
data class UnifiedCalendarFeedResponseDto(
    val items: List<UnifiedCalendarItemDto> = emptyList(),
)
