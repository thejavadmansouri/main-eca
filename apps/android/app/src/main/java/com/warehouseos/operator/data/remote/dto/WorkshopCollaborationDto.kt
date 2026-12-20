package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject

@Serializable
data class WorkstationDto(
    val id: String = "",
    val code: String = "",
    val name: String = "",
    val assignedUserId: String? = null,
    val assignedUserName: String? = null,
    val status: String = "IDLE",
    val color: String? = null,
    val isActive: Boolean = true,
)

@Serializable
data class StationQueueResponseDto(
    val station: WorkstationDto? = null,
    val ordersCount: Int = 0,
    val orders: List<StationOrderDto> = emptyList(),
)

@Serializable
data class StationOrderDto(
    val id: String = "",
    val code: String = "",
    val projectTitle: String? = null,
    val customerName: String? = null,
    val status: String = "IN_PROGRESS",
    val currentStage: String? = null,
    val customRoute: List<String> = emptyList(),
    val spentMinutes: Int = 0,
    val allocatedMinutes: Int = 0,
    val isStationDelayed: Boolean = false,
    val totalOrderPieces: Int = 0,
    val hardwareScope: String? = null,
    val colorCode: String? = null,
    val finishType: String? = null,
    val coatingType: String? = null,
    val initialMaterials: JsonObject? = null,
    val cuttingListItems: List<StationPartDto> = emptyList(),
    val sheetPlanItems: List<StationPartDto> = emptyList(),
    val collaborators: List<StationCollaboratorDto> = emptyList(),
)

@Serializable
data class StationPartDto(
    val id: String = "",
    val partName: String = "",
    val barcode: String = "",
    val materialType: String? = null,
    val lengthMm: Double = 0.0,
    val widthMm: Double = 0.0,
    val thicknessMm: Double = 16.0,
    val quantity: Int = 1,
    val grainDirection: String? = null,
    val edgeL1: String? = null,
    val edgeL2: String? = null,
    val edgeW1: String? = null,
    val edgeW2: String? = null,
    val isCnc: Boolean = false,
    val notes: String? = null,
    val currentStationCode: String? = null,
    val status: String = "PENDING",
    val isCut: Boolean = false,
    val printCount: Int = 0,
    val pieceBarcodes: List<String>? = null,
    val designSnapshot: JsonObject? = null,
    val pieceStatuses: List<PieceStatusDto>? = null,
    val customWorkflowSteps: List<String> = emptyList(),
    val requiresCnc: Boolean? = null,
    val hasEdgeBanding: Boolean? = null,
)

@Serializable
data class PieceStatusDto(
    val index: Int = 1,
    val pieceBarcode: String? = null,
    val currentStationCode: String? = null,
    val status: String = "PENDING",
    val disposition: String? = null,
    val defectReason: String? = null,
    val defectNotes: String? = null,
    val photoUrl: String? = null,
    val printCount: Int? = null,
    val completedStations: List<String>? = null,
)

@Serializable
data class StationCollaboratorDto(
    val id: String = "",
    val productionOrderId: String = "",
    val stationCode: String = "",
    val userId: String = "",
    val operatorName: String = "",
    val role: String = "HELPER", // LEAD | HELPER
    val status: String = "ACTIVE", // ACTIVE | FINISHED
    val sharePercent: Double? = null,
    val effectiveSharePercent: Double = 0.0,
    val liveMinutes: Double = 0.0,
    val accumulatedMinutes: Double = 0.0,
    val weightedPieces: Double = 0.0,
    val rawPiecesCount: Int = 0,
    val notes: String? = null,
)

@Serializable
data class WorkshopOperatorDto(
    val id: String = "",
    val username: String = "",
    val fullName: String? = null,
    val role: String = "STAFF",
) {
    val displayName: String
        get() = fullName?.takeIf { it.isNotBlank() } ?: username
}

@Serializable
data class JoinCollaborationRequest(
    val productionOrderId: String? = null,
    val orderOrPartBarcode: String? = null,
    val stationCode: String,
    val helperUserId: String? = null,
    val role: String? = null,
    val sharePercent: Double? = null,
    val notes: String? = null,
)

@Serializable
data class JoinCollaborationOrderRef(
    val id: String = "",
    val code: String = "",
    val projectTitle: String? = null,
    val customerName: String? = null,
)

@Serializable
data class JoinCollaborationResponse(
    val order: JoinCollaborationOrderRef? = null,
    val stationCode: String = "",
    val collaborators: List<StationCollaboratorDto> = emptyList(),
)

@Serializable
data class FinishCollaborationRequest(
    val notes: String? = null,
)

@Serializable
data class FinishCollaborationResponse(
    val finished: StationCollaboratorDto? = null,
    val collaborators: List<StationCollaboratorDto> = emptyList(),
)

@Serializable
data class CollaboratorShareItem(
    val userId: String,
    val sharePercent: Double,
)

@Serializable
data class UpdateCollaborationSharesRequest(
    val productionOrderId: String,
    val stationCode: String,
    val shares: List<CollaboratorShareItem>,
)

@Serializable
data class StationHandoverRequest(
    val productionOrderId: String,
    val partId: String? = null,
    val pieceIndex: Int = 1,
    val fromStationCode: String,
    val toStationCode: String,
    val status: String = "ACCEPTED",
    val disposition: String? = null,
    val defectReason: String? = null,
    val defectNotes: String? = null,
    val photoUrl: String? = null,
    val autoRoute: Boolean? = null,
    val requestId: String? = null,
)

@Serializable
data class StationHandoverResponse(
    val id: String = "",
    val status: String = "ACCEPTED",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class StationBatchRejectedPieceDto(
    val partId: String,
    @EncodeDefault val pieceIndex: Int = 1,
)

@Serializable
data class StationBatchReviewRequest(
    @SerialName("currentStationCode") val stationCode: String,
    val action: String, // "APPROVE_ALL" | "REJECT_SELECTED"
    @SerialName("pieces") val rejectedPieces: List<StationBatchRejectedPieceDto> = emptyList(),
    val defectReason: String? = null,
    val defectNotes: String? = null,
)

@Serializable
data class StationBatchReviewResponse(
    val success: Boolean = true,
    val orderId: String = "",
    @SerialName("currentStationCode") val stationCode: String = "",
    val targetPreviousStationCode: String? = null,
    val action: String = "",
    val affectedCount: Int = 0,
    val message: String? = null,
)

@Serializable
data class OffcutItemDto(
    val id: String = "",
    val barcode: String = "",
    val materialType: String? = null,
    val coreMaterial: String? = null,
    val colorCode: String? = null,
    val grainDirection: String? = null,
    val thicknessMm: Double = 16.0,
    val lengthMm: Double = 0.0,
    val widthMm: Double = 0.0,
    val areaSqM: Double = 0.0,
    val estimatedValue: Double = 0.0,
    val status: String = "AVAILABLE",
    val shelfLocation: String? = null,
    val sourceOrderId: String? = null,
    val consumedInOrderId: String? = null,
)

@Serializable
data class CreateOffcutRequestDto(
    val materialType: String,
    val colorCode: String? = null,
    val grainDirection: String? = null,
    val lengthMm: Double,
    val widthMm: Double,
    val thicknessMm: Double? = null,
    val shelfLocation: String? = null,
    val sourceOrderId: String? = null,
    val notes: String? = null,
)

@Serializable
data class ConsumeOffcutRequestDto(
    val barcode: String,
    val consumedInOrderId: String,
    val cuttingListItemId: String? = null,
    val materialType: String? = null,
    val colorCode: String? = null,
    val thicknessMm: Double? = null,
    val lengthMm: Double? = null,
    val widthMm: Double? = null,
    val clearanceMm: Double? = null,
)

@Serializable
data class OffcutSuggestionItemDto(
    val cuttingListItemId: String = "",
    val pieceIndex: Int = 1,
    val pieceCount: Int = 1,
    val partName: String = "",
    val materialType: String? = null,
    val matchScore: Double = 0.0,
    val rotated: Boolean = false,
    val offcut: OffcutItemDto = OffcutItemDto(),
    val requiresBarcodeConfirmation: Boolean = true,
)

@Serializable
data class OffcutSuggestionSummaryDto(
    val suggestionsCount: Int = 0,
    val unmatchedCount: Int = 0,
    val uniqueOffcutsCount: Int = 0,
    val totalPotentialSaving: Double = 0.0,
)

@Serializable
data class OrderOffcutSuggestionsResponseDto(
    val readOnly: Boolean = true,
    val orderId: String = "",
    val orderCode: String = "",
    val suggestions: List<OffcutSuggestionItemDto> = emptyList(),
    val summary: OffcutSuggestionSummaryDto = OffcutSuggestionSummaryDto(),
)

@Serializable
data class StationHistorySummaryDto(
    val totalOrders: Int = 0,
    val completedOrders: Int = 0,
    val partialOrders: Int = 0,
    val totalPassedPieces: Int = 0,
    val todayOrders: Int = 0,
    val todayPieces: Int = 0,
    val defectEventsCount: Int = 0,
    val scanEventsCount: Int = 0,
    val totalEvents: Int = 0,
)

@Serializable
data class StationHistoryPieceDto(
    val key: String = "",
    val partId: String = "",
    val partName: String = "",
    val pieceIndex: Int = 1,
    val quantity: Int = 1,
    val pieceBarcode: String = "",
    val materialType: String = "",
    val lengthMm: Double = 0.0,
    val widthMm: Double = 0.0,
    val thicknessMm: Double = 16.0,
    val eventKind: String = "PASSED",
    val status: String = "ACCEPTED",
    val source: String = "HANDOVER",
    val passedAt: String = "",
    val operatorName: String? = null,
    val nextStationCode: String? = null,
    val nextStationLabel: String? = null,
    val currentStationCode: String? = null,
    val currentStationLabel: String? = null,
    val currentPieceStatus: String? = null,
    val defectReason: String? = null,
    val defectNotes: String? = null,
    val disposition: String? = null,
    val notes: String? = null,
)

@Serializable
data class StationHistoryOrderDto(
    val orderId: String = "",
    val orderCode: String = "",
    val shortCode: String? = null,
    val customerName: String = "",
    val projectTitle: String? = null,
    val orderStatus: String = "IN_PROGRESS",
    val currentStage: String? = null,
    val currentStageLabel: String = "",
    val progressPercent: Int = 0,
    val stationApplicablePieces: Int = 0,
    val passedPiecesCount: Int = 0,
    val remainingPiecesCount: Int = 0,
    val defectEventsCount: Int = 0,
    val isStationComplete: Boolean = false,
    val lastActivityAt: String = "",
    val operators: List<String> = emptyList(),
    val pieces: List<StationHistoryPieceDto> = emptyList(),
)

@Serializable
data class StationHistoryEventDto(
    val id: String = "",
    val eventKind: String = "PASSED",
    val source: String = "HANDOVER",
    val timestamp: String = "",
    val orderId: String? = null,
    val orderCode: String? = null,
    val customerName: String? = null,
    val projectTitle: String? = null,
    val partId: String? = null,
    val partName: String? = null,
    val pieceIndex: Int? = null,
    val pieceBarcode: String? = null,
    val dimensions: String? = null,
    val materialType: String? = null,
    val fromStationCode: String? = null,
    val fromStationLabel: String? = null,
    val toStationCode: String? = null,
    val toStationLabel: String? = null,
    val operatorName: String? = null,
    val status: String = "ACCEPTED",
    val disposition: String? = null,
    val defectReason: String? = null,
    val defectNotes: String? = null,
    val message: String? = null,
)

@Serializable
data class StationHistoryResponseDto(
    val stationCode: String = "",
    val stationLabel: String = "",
    val station: WorkstationDto? = null,
    val summary: StationHistorySummaryDto = StationHistorySummaryDto(),
    val orders: List<StationHistoryOrderDto> = emptyList(),
    val events: List<StationHistoryEventDto> = emptyList(),
)
