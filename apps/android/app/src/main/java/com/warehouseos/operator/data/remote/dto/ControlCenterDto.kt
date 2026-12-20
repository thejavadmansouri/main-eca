package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

@Serializable
data class ControlCenterSummaryDto(
    val escalatedQcCount: Int = 0,
    val returnedToPrevQcCount: Int = 0,
    val scrapRemakeOrderedCount: Int = 0,
    val totalActiveQcCount: Int = 0,
    val pendingLeavesCount: Int = 0,
    val pendingAdvancesCount: Int = 0,
    val awaitingPayoutAdvancesCount: Int = 0,
    val totalActionableCount: Int = 0,
)

@Serializable
data class ControlCenterCapabilitiesDto(
    val canViewHr: Boolean = false,
    val canApproveHr: Boolean = false,
    val canPayTreasury: Boolean = false,
    val hrAccessDenied: Boolean = false,
)

@Serializable
data class ControlCenterQcItemDto(
    val handoverLogId: String = "",
    val orderId: String = "",
    val orderCode: String = "",
    val projectTitle: String? = null,
    val customerName: String? = null,
    val customRoute: List<String> = emptyList(),
    val partId: String = "",
    val partName: String = "",
    val partBarcode: String = "",
    val pieceBarcode: String = "",
    val pieceIndex: Int = 1,
    val lengthMm: Double = 0.0,
    val widthMm: Double = 0.0,
    val thicknessMm: Double = 16.0,
    val materialType: String? = null,
    val currentStationCode: String = "SAW",
    val fromStationCode: String = "SAW",
    val toStationCode: String = "SAW",
    val previousStationCode: String = "SAW",
    val canReturnToPrevious: Boolean? = null,
    val nextStationCode: String = "QC_PACK",
    val status: String = "DEFECT_REPORTED",
    val disposition: String = "REWORK_IN_PROGRESS",
    val qcState: String? = null,
    val isEscalatedToManager: Boolean = false,
    val defectReason: String = "OTHER",
    val defectNotes: String? = null,
    val photoUrl: String? = null,
    val operatorName: String = "",
    val createdAt: String = "",
) {
    fun effectiveCanReturnToPrevious(): Boolean =
        canReturnToPrevious
            ?: (previousStationCode.isNotBlank() && previousStationCode != currentStationCode)
}

@Serializable
data class ControlCenterResponseDto(
    val summary: ControlCenterSummaryDto = ControlCenterSummaryDto(),
    val capabilities: ControlCenterCapabilitiesDto = ControlCenterCapabilitiesDto(),
    val qcItems: List<ControlCenterQcItemDto> = emptyList(),
    val pendingLeaves: List<EmployeeLeaveDto> = emptyList(),
    val pendingAdvances: List<SalaryAdvanceDto> = emptyList(),
)

@Serializable
data class ResolveControlCenterQcRequestDto(
    val decision: String, // RETURN_TO_PREVIOUS | APPROVE_TO_NEXT | SCRAP_REMAKE
    val targetStationCode: String? = null,
    val managerNotes: String? = null,
)
