package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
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

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class SubmitAdvanceWorkflowRequestDto(
    val employeeId: String? = null,
    val amount: Double,
    val periodYear: Int,
    val periodMonth: Int,
    val reason: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val paymentMethod: String = "CARD",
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
data class DecideHrWorkflowRequestDto(
    val action: String, // APPROVE | REJECT | RETURN
    val comment: String? = null,
    val expectedVersion: Int? = null,
)

@Serializable
data class DecideLeaveWorkflowResponseDto(
    val leave: EmployeeLeaveDto? = null,
    val finalized: Boolean = false,
)

@Serializable
data class DecideAdvanceWorkflowResponseDto(
    val advance: SalaryAdvanceDto? = null,
    val finalized: Boolean = false,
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
    val role: String? = null,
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

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ReportDefectDossierRequestDto(
    val productionOrderId: String,
    val partId: String? = null,
    val pieceIndex: Int? = null,
    val pieceBarcode: String? = null,
    val discoveryStationCode: String,
    val originStationCode: String? = null,
    val symptomCode: String,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val severity: String = "MEDIUM",
    val description: String,
    val evidencePhotos: List<String> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ReviewDefectDossierRequestDto(
    val status: String,
    val rootCause: String,
    val attributionStatus: String,
    val originStationCode: String? = null,
    val responsibleUserId: String? = null,
    val disposition: String? = null,
    val evidenceSummary: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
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

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class CreateShiftHandoverRequestDto(
    val stationCode: String,
    val shiftDate: String,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
    val shiftCode: String = "MORNING",
    val wipSummary: String? = null,
    @EncodeDefault(EncodeDefault.Mode.ALWAYS)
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
    val stationLabel: String = "",
    val title: String = "",
    val content: String = "",
    val occurredAt: String = "",
    val createdAt: String = "",
    val author: DefectActorBriefDto? = null,
    val downtimeMinutes: Int = 0,
    val tags: List<String> = emptyList(),
    val mediaUrls: List<String> = emptyList(),
    val isPinned: Boolean = false,
    val status: String? = null,
) {
    /** زمان معتبر رخداد؛ سرور فیلد `occurredAt` برمی‌گرداند و `createdAt` برای سازگاری حفظ شده است (STAB-39). */
    val effectiveTimestamp: String
        get() = occurredAt.ifBlank { createdAt }
}

@Serializable
data class StationMemorySearchResponseDto(
    val items: List<StationMemoryFeedItemDto> = emptyList(),
    val total: Int = 0,
)

// ── فاز ۸ و ۹: KPI کیفیت، نمای مدیر و تقویم یکپارچه ────────────────────────

@Serializable
data class KpiScopeDto(
    val from: String = "",
    val to: String = "",
    val stationCode: String? = null,
    val userId: String? = null,
)

@Serializable
data class KpiEvidenceItemDto(
    val id: String = "",
    val refCode: String = "",
    val summary: String = "",
    val at: String = "",
)

@Serializable
data class KpiMetricDto(
    val key: String = "",
    val label: String = "",
    val numerator: Double = 0.0,
    val denominator: Double = 0.0,
    val rate: Double? = null,
    val unit: String = "PERCENT",
    val scope: KpiScopeDto? = null,
    val availability: String = "NO_DATA",
    val evidence: List<KpiEvidenceItemDto> = emptyList(),
)

@Serializable
data class WorkshopQualityMetricsDto(
    val firstPassYield: KpiMetricDto = KpiMetricDto(),
    val confirmedDefectRate: KpiMetricDto = KpiMetricDto(),
    val reworkRate: KpiMetricDto = KpiMetricDto(),
    val scrapRate: KpiMetricDto = KpiMetricDto(),
    val totalDefectCost: KpiMetricDto = KpiMetricDto(),
)

@Serializable
data class RootCauseBreakdownItemDto(
    val rootCause: String = "",
    val label: String = "",
    val count: Int = 0,
    val confirmedCount: Int = 0,
    val sharePercent: Double? = null,
    val totalDefectCost: Double = 0.0,
    val reworkMinutes: Int = 0,
)

@Serializable
data class StationQualityBreakdownItemDto(
    val stationCode: String = "",
    val stationLabel: String = "",
    val acceptedPieces: Int = 0,
    val totalDefects: Int = 0,
    val confirmedDefects: Int = 0,
    val reworkCount: Int = 0,
    val scrapCount: Int = 0,
    val firstPassYieldRate: Double? = null,
    val confirmedDefectRate: Double? = null,
    val availability: String = "NO_DATA",
    val totalDefectCost: Double = 0.0,
)

@Serializable
data class OperatorQualityScorecardDto(
    val userId: String = "",
    val fullName: String = "",
    val acceptedPieces: Int = 0,
    val confirmedResponsibleDefects: Int = 0,
    val qualityScorePercent: Double? = null,
    val availability: String = "NO_DATA",
    val evidence: List<KpiEvidenceItemDto> = emptyList(),
)

@Serializable
data class QualityCostSummaryDto(
    val materialScrapCost: Double = 0.0,
    val reworkLaborCost: Double = 0.0,
    val overheadCost: Double = 0.0,
    val totalDefectCost: Double = 0.0,
    val reworkMinutes: Int = 0,
    val dossierCount: Int = 0,
    val currency: String = "RIAL",
)

@Serializable
data class WorkshopQualityKpisResponseDto(
    val scope: KpiScopeDto = KpiScopeDto(),
    val metrics: WorkshopQualityMetricsDto = WorkshopQualityMetricsDto(),
    val byRootCause: List<RootCauseBreakdownItemDto> = emptyList(),
    val byStation: List<StationQualityBreakdownItemDto> = emptyList(),
    val operatorScorecards: List<OperatorQualityScorecardDto> = emptyList(),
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
