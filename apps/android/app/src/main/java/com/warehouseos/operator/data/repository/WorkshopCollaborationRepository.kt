package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.FinishCollaborationRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationResponse
import com.warehouseos.operator.data.remote.dto.JoinCollaborationRequest
import com.warehouseos.operator.data.remote.dto.JoinCollaborationResponse
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHandoverRequest
import com.warehouseos.operator.data.remote.dto.StationHandoverResponse
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationQueueResponseDto
import com.warehouseos.operator.data.remote.dto.UpdateCollaborationSharesRequest
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.remote.safeApiCall
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class WorkshopCollaborationRepository @Inject constructor(
    private val api: ApiService,
) {
    suspend fun workstations(): ApiResult<List<WorkstationDto>> =
        safeApiCall { api.workstations() }

    suspend fun stationQueue(stationCode: String): ApiResult<StationQueueResponseDto> =
        safeApiCall { api.stationQueue(stationCode) }

    suspend fun operators(): ApiResult<List<WorkshopOperatorDto>> =
        safeApiCall { api.collaborationOperators() }

    suspend fun joinSelf(orderId: String, stationCode: String, notes: String? = null): ApiResult<JoinCollaborationResponse> =
        safeApiCall {
            api.joinCollaboration(
                JoinCollaborationRequest(
                    productionOrderId = orderId,
                    stationCode = stationCode,
                    notes = notes,
                ),
            )
        }

    suspend fun joinByScan(scanBarcode: String, stationCode: String): ApiResult<JoinCollaborationResponse> =
        safeApiCall {
            api.joinCollaboration(
                JoinCollaborationRequest(
                    orderOrPartBarcode = scanBarcode.trim(),
                    stationCode = stationCode,
                ),
            )
        }

    suspend fun addHelper(
        orderId: String,
        stationCode: String,
        helperUserId: String,
        sharePercent: Double? = null,
    ): ApiResult<JoinCollaborationResponse> =
        safeApiCall {
            api.joinCollaboration(
                JoinCollaborationRequest(
                    productionOrderId = orderId,
                    stationCode = stationCode,
                    helperUserId = helperUserId,
                    role = "HELPER",
                    sharePercent = sharePercent,
                ),
            )
        }

    suspend fun finishCollaboration(collaborationId: String, notes: String? = null): ApiResult<FinishCollaborationResponse> =
        safeApiCall {
            api.finishCollaboration(collaborationId, FinishCollaborationRequest(notes))
        }

    suspend fun updateShares(
        orderId: String,
        stationCode: String,
        shares: List<CollaboratorShareItem>,
    ): ApiResult<List<StationCollaboratorDto>> =
        safeApiCall {
            api.updateCollaborationShares(
                UpdateCollaborationSharesRequest(
                    productionOrderId = orderId,
                    stationCode = stationCode,
                    shares = shares,
                ),
            )
        }

    suspend fun handoverPiece(
        orderId: String,
        partId: String,
        pieceIndex: Int,
        fromStationCode: String,
        toStationCode: String,
    ): ApiResult<StationHandoverResponse> =
        safeApiCall {
            api.stationHandover(
                StationHandoverRequest(
                    productionOrderId = orderId,
                    partId = partId,
                    pieceIndex = pieceIndex,
                    fromStationCode = fromStationCode,
                    toStationCode = toStationCode,
                    status = "ACCEPTED",
                ),
            )
        }

    companion object {
        private val DEFAULT_PIPELINE = listOf("SAW", "EDGE", "CNC", "SANDING", "PAINT", "VACUUM", "ASSM", "QC_PACK")

        fun normalizeCode(code: String): String = when (code.trim().uppercase()) {
            "CUTTING" -> "SAW"
            "EDGE_BANDING" -> "EDGE"
            "CNC_DRILLING" -> "CNC"
            "FINISHING" -> "PAINT"
            "ASSEMBLY" -> "ASSM"
            "PACK", "PACKING", "QC_PACKING" -> "QC_PACK"
            else -> code.trim().uppercase()
        }

        /** ایستگاه بعدی در مسیر سفارش را پیدا می‌کند تا تحویل قطعه با یک تپ انجام شود. */
        fun nextStationFor(order: StationOrderDto, currentStationCode: String): String {
            val current = normalizeCode(currentStationCode)
            val route = order.customRoute.map(::normalizeCode).ifEmpty { DEFAULT_PIPELINE }
            val idx = route.indexOf(current)
            return when {
                idx >= 0 && idx + 1 < route.size -> route[idx + 1]
                current != "QC_PACK" -> "QC_PACK"
                else -> "INST"
            }
        }
    }
}
