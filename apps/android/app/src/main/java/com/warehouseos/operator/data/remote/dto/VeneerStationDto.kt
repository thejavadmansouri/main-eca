package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class VeneerStockItemDto(
    val id: String,
    val barcode: String,
    val name: String,
    val stockKind: String = "PVC_MEMBRANE_ROLL",
    val colorCode: String = "",
    val colorName: String? = null,
    val finishType: String? = null,
    val widthMm: Double = 1400.0,
    val initialLengthMm: Double = 50000.0,
    val remainingLengthMm: Double = 50000.0,
    val thicknessMm: Double = 0.4,
    val leafCount: Int? = null,
    val remainingLeaves: Int? = null,
    val grainDirection: String = "LENGTHWISE",
    val shelfLocation: String? = null,
    val lotNumber: String? = null,
    val unitPricePerSqM: Double = 0.0,
    val status: String = "AVAILABLE",
)

@Serializable
data class VeneerColorSummaryDto(
    val colorCode: String = "",
    val colorName: String? = null,
    val stockKind: String = "PVC_MEMBRANE_ROLL",
    val rollsCount: Int = 0,
    val activeRollsCount: Int = 0,
    val lowRollsCount: Int = 0,
    val totalInitialMeters: Double = 0.0,
    val totalRemainingMeters: Double = 0.0,
    val totalConsumedMeters: Double = 0.0,
    val totalConsumedAreaSqM: Double = 0.0,
    val totalConsumedCostRials: Double = 0.0,
)

@Serializable
data class VeneerSummaryTotalsDto(
    val totalRolls: Int = 0,
    val activeRolls: Int = 0,
    val lowStockRolls: Int = 0,
    val totalRemainingMeters: Double = 0.0,
    val totalConsumedMeters: Double = 0.0,
    val totalConsumedCostRials: Double = 0.0,
)

@Serializable
data class VeneerSummaryDto(
    val totals: VeneerSummaryTotalsDto = VeneerSummaryTotalsDto(),
    val byColor: List<VeneerColorSummaryDto> = emptyList(),
)

@Serializable
data class PlanVeneerLayoutRequest(
    val veneerStockId: String? = null,
    val productionOrderId: String? = null,
    val edgeAllowanceMm: Double? = null,
    val partGapMm: Double? = null,
    val allowGrainRotation: Boolean = false,
)

@Serializable
data class VeneerPlacementDto(
    val partId: String? = null,
    val partName: String = "",
    val pieceIndex: Int = 1,
    val bedIndex: Int = 1,
    val xMm: Double = 0.0,
    val yMm: Double = 0.0,
    val yInBedMm: Double = 0.0,
    val placedWidthMm: Double = 0.0,
    val placedLengthMm: Double = 0.0,
    val rawWidthMm: Double = 0.0,
    val rawLengthMm: Double = 0.0,
    val rotated: Boolean = false,
    val splicedLeavesAcross: Int? = null,
)

@Serializable
data class VeneerPressBedDto(
    val bedIndex: Int = 1,
    val widthMm: Double = 1400.0,
    val usedLengthMm: Double = 0.0,
    val piecesCount: Int = 0,
    val placements: List<VeneerPlacementDto> = emptyList(),
)

@Serializable
data class VeneerUnplacedPartDto(
    val partName: String = "",
    val reason: String = "",
)

@Serializable
data class VeneerLayoutPlanDto(
    val veneerStock: VeneerStockItemDto? = null,
    val stockKind: String = "PVC_MEMBRANE_ROLL",
    val rollWidthMm: Double = 1400.0,
    val usableWidthMm: Double = 1370.0,
    val remainingLengthMm: Double = 0.0,
    val requiredLengthMm: Double = 0.0,
    val requiredMeters: Double = 0.0,
    val remainingAfterMm: Double = 0.0,
    val isEnoughInRoll: Boolean = true,
    val shortageMm: Double = 0.0,
    val leavesNeeded: Int? = null,
    val edgeAllowanceMm: Double = 30.0,
    val partGapMm: Double = 50.0,
    val placedPiecesCount: Int = 0,
    val totalPiecesRequested: Int = 0,
    val unplacedParts: List<VeneerUnplacedPartDto> = emptyList(),
    val netPiecesAreaSqM: Double = 0.0,
    val grossRollAreaSqM: Double = 0.0,
    val wastePercent: Double = 0.0,
    val estimatedCostRials: Double = 0.0,
    val bedsCount: Int = 0,
    val beds: List<VeneerPressBedDto> = emptyList(),
    val sameColorAlternatives: List<VeneerStockItemDto> = emptyList(),
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class ConsumeVeneerRequest(
    val requestId: String? = null,
    val veneerStockId: String,
    val productionOrderId: String? = null,
    val usedLengthMm: Double,
    val usedLeaves: Int? = null,
    val partsCount: Int = 0,
    val netPiecesAreaSqM: Double = 0.0,
    val notes: String? = null,
    @EncodeDefault val autoPrintLabel: Boolean = true,
)

@Serializable
data class VeneerConsumptionLogDto(
    val id: String,
    val veneerStockId: String,
    val productionOrderId: String? = null,
    val operatorName: String = "",
    val usedLengthMm: Double = 0.0,
    val remainingAfterMm: Double = 0.0,
    val wastePercent: Double = 0.0,
    val costAmount: Double = 0.0,
    val createdAt: String = "",
    val veneerStock: VeneerStockItemDto? = null,
    @SerialName("autoLabelPrinted") val labelPrinted: Boolean? = null,
    val labelPrintError: String? = null,
)
