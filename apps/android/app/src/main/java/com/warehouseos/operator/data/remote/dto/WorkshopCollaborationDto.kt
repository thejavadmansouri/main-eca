package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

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
    val cuttingListItems: List<StationPartDto> = emptyList(),
    val collaborators: List<StationCollaboratorDto> = emptyList(),
)

@Serializable
data class StationPartDto(
    val id: String = "",
    val partName: String = "",
    val barcode: String = "",
    val lengthMm: Double = 0.0,
    val widthMm: Double = 0.0,
    val thicknessMm: Double = 16.0,
    val quantity: Int = 1,
    val currentStationCode: String? = null,
    val status: String = "PENDING",
    val pieceStatuses: List<PieceStatusDto>? = null,
)

@Serializable
data class PieceStatusDto(
    val index: Int = 1,
    val pieceBarcode: String? = null,
    val currentStationCode: String? = null,
    val status: String = "PENDING",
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
    val defectReason: String? = null,
    val defectNotes: String? = null,
)

@Serializable
data class StationHandoverResponse(
    val id: String = "",
    val status: String = "ACCEPTED",
)
