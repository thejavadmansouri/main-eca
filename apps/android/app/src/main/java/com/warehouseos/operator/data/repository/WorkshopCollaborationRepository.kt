package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.ConsumeOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.ControlCenterResponseDto
import com.warehouseos.operator.data.remote.dto.CreateOffcutRequestDto
import com.warehouseos.operator.data.remote.dto.FinishCollaborationRequest
import com.warehouseos.operator.data.remote.dto.FinishCollaborationResponse
import com.warehouseos.operator.data.remote.dto.JoinCollaborationRequest
import com.warehouseos.operator.data.remote.dto.JoinCollaborationResponse
import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.ResolveControlCenterQcRequestDto
import com.warehouseos.operator.data.remote.dto.StationBatchRejectedPieceDto
import com.warehouseos.operator.data.remote.dto.StationBatchReviewRequest
import com.warehouseos.operator.data.remote.dto.StationBatchReviewResponse
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHandoverRequest
import com.warehouseos.operator.data.remote.dto.StationHandoverResponse
import com.warehouseos.operator.data.remote.dto.StationHistoryResponseDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.StationQueueResponseDto
import com.warehouseos.operator.data.remote.dto.UpdateCollaborationSharesRequest
import com.warehouseos.operator.data.remote.dto.UploadedEvidencePhotoDto
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.remote.safeApiCall
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.RequestBody.Companion.asRequestBody
import java.io.File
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

    suspend fun stationHistory(
        stationCode: String,
        q: String? = null,
        status: String? = null,
        from: String? = null,
        to: String? = null,
        limit: Int? = 80,
    ): ApiResult<StationHistoryResponseDto> =
        safeApiCall {
            api.stationHistory(
                code = stationCode,
                q = q?.trim()?.takeIf { it.isNotEmpty() },
                status = status?.takeIf { it.isNotBlank() && it != "ALL" },
                from = from,
                to = to,
                limit = limit,
            )
        }

    suspend fun orderOffcutSuggestions(orderId: String): ApiResult<OrderOffcutSuggestionsResponseDto> =
        safeApiCall { api.orderOffcutSuggestions(orderId) }

    suspend fun availableOffcuts(): ApiResult<List<OffcutItemDto>> =
        safeApiCall { api.availableOffcuts(status = "AVAILABLE") }

    suspend fun createOffcut(body: CreateOffcutRequestDto): ApiResult<OffcutItemDto> =
        safeApiCall { api.createOffcut(body) }

    suspend fun consumeOffcut(offcutId: String, body: ConsumeOffcutRequestDto): ApiResult<OffcutItemDto> =
        safeApiCall { api.consumeOffcut(offcutId, body) }

    suspend fun stationBatchReview(
        orderId: String,
        stationCode: String,
        action: String,
        rejectedPieces: List<StationBatchRejectedPieceDto> = emptyList(),
        defectReason: String? = null,
        defectNotes: String? = null,
    ): ApiResult<StationBatchReviewResponse> =
        safeApiCall {
            api.stationBatchReview(
                orderId = orderId,
                body = StationBatchReviewRequest(
                    stationCode = stationCode,
                    action = action,
                    rejectedPieces = rejectedPieces,
                    defectReason = defectReason,
                    defectNotes = defectNotes,
                ),
            )
        }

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
        status: String = "ACCEPTED",
        disposition: String? = "ACCEPTED",
        defectReason: String? = null,
        defectNotes: String? = null,
        photoUrl: String? = null,
        autoRoute: Boolean? = null,
        requestId: String? = null,
    ): ApiResult<StationHandoverResponse> =
        safeApiCall {
            api.stationHandover(
                StationHandoverRequest(
                    productionOrderId = orderId,
                    partId = partId,
                    pieceIndex = pieceIndex,
                    fromStationCode = fromStationCode,
                    toStationCode = toStationCode,
                    status = status,
                    disposition = disposition,
                    defectReason = defectReason,
                    defectNotes = defectNotes,
                    photoUrl = photoUrl,
                    autoRoute = autoRoute,
                    requestId = requestId,
                ),
            )
        }

    suspend fun uploadQcPhoto(file: File): ApiResult<UploadedEvidencePhotoDto> =
        safeApiCall {
            val part = MultipartBody.Part.createFormData(
                "file",
                file.name,
                file.asRequestBody("image/jpeg".toMediaType()),
            )
            api.uploadWorkshopQcImage(part)
        }

    suspend fun controlCenter(): ApiResult<ControlCenterResponseDto> =
        safeApiCall { api.workshopControlCenter() }

    suspend fun resolveControlCenterQc(
        handoverLogId: String,
        decision: String,
        targetStationCode: String? = null,
        managerNotes: String? = null,
    ): ApiResult<StationHandoverResponse> =
        safeApiCall {
            api.resolveControlCenterQc(
                logId = handoverLogId,
                body = ResolveControlCenterQcRequestDto(
                    decision = decision,
                    targetStationCode = targetStationCode,
                    managerNotes = managerNotes,
                ),
            )
        }

    suspend fun fetchPhotoBytes(photoUrlOrAssetId: String, variant: String = "thumb"): ByteArray? =
        withContext(Dispatchers.IO) {
            val clean = photoUrlOrAssetId.trim()
            if (clean.isBlank()) return@withContext null
            if (clean.startsWith("data:image/")) {
                val base64Part = clean.substringAfter("base64,", "")
                if (base64Part.isBlank()) return@withContext null
                return@withContext runCatching {
                    java.util.Base64.getDecoder().decode(base64Part)
                }.getOrNull()
            }
            val assetId = clean
                .substringAfter("/uploads/photo/", clean)
                .substringBefore("?")
                .trim()
            if (assetId.isBlank()) return@withContext null
            when (val res = safeApiCall { api.getPhoto(assetId, variant) }) {
                is ApiResult.Success -> runCatching { res.data.bytes() }.getOrNull()
                else -> null
            }
        }

    companion object {
        private val DEFAULT_PIPELINE = listOf("SAW", "EDGE", "CNC", "ASSM", "QC_PACK")

        fun normalizeCode(code: String): String = when (code.trim().uppercase()) {
            "CUTTING" -> "SAW"
            "PRESS", "VENEER", "PRESS_VENEER" -> "VENEER_PRESS"
            "EDGE_BANDING", "PVC" -> "EDGE"
            "CNC_DRILLING" -> "CNC"
            "MEMBRANE" -> "VACUUM"
            "FINISHING", "PAINTING", "COLOR" -> "PAINT"
            "ASSEMBLY" -> "ASSM"
            "PACK", "PACKING", "QC_PACKING" -> "QC_PACK"
            else -> code.trim().uppercase()
        }

        private fun effectiveRouteFor(order: StationOrderDto): List<String> {
            val raw = order.customRoute.map(::normalizeCode).ifEmpty { DEFAULT_PIPELINE }
            val hasVeneer = raw.contains("VENEER_PRESS") || raw.contains("VACUUM")
            return if (hasVeneer) raw.filter { it != "PAINT" } else raw
        }

        fun hasEdgeBanding(part: StationPartDto): Boolean {
            part.hasEdgeBanding?.let { return it }
            return listOf(part.edgeL1, part.edgeL2, part.edgeW1, part.edgeW2).any { edge ->
                val clean = edge?.trim().orEmpty()
                clean.isNotEmpty() && !clean.equals("ندارد", ignoreCase = true) && clean != "-" && clean != "0"
            }
        }

        private fun effectiveRouteForPiece(order: StationOrderDto, part: StationPartDto): List<String> {
            val custom = part.customWorkflowSteps.map(::normalizeCode).filter { it.isNotBlank() }
            if (custom.isNotEmpty()) return custom
            var route = effectiveRouteFor(order)
            if (!hasEdgeBanding(part)) {
                route = route.filter { it != "EDGE" }
            }
            if (part.requiresCnc == false) {
                route = route.filter { it != "CNC" }
            }
            return route.ifEmpty { listOf("SAW", "QC_PACK") }
        }

        /** ایستگاه بعدی قطعه با درنظر گرفتن مسیر اختصاصی/نوار لبه و CNC */
        fun nextStationFor(
            order: StationOrderDto,
            part: StationPartDto,
            currentStationCode: String,
        ): String {
            val current = normalizeCode(currentStationCode)
            val route = effectiveRouteForPiece(order, part)
            val idx = route.indexOf(current)
            return when {
                idx >= 0 && idx + 1 < route.size -> route[idx + 1]
                current != "QC_PACK" -> "QC_PACK"
                else -> "INST"
            }
        }

        /** ایستگاه بعدی در مسیر سفارش را پیدا می‌کند تا تحویل قطعه با یک تپ انجام شود. */
        fun nextStationFor(order: StationOrderDto, currentStationCode: String): String {
            val current = normalizeCode(currentStationCode)
            val route = effectiveRouteFor(order)
            val idx = route.indexOf(current)
            return when {
                idx >= 0 && idx + 1 < route.size -> route[idx + 1]
                current != "QC_PACK" -> "QC_PACK"
                else -> "INST"
            }
        }

        /** ایستگاه قبلی در مسیر سفارش را پیدا می‌کند تا برگشت قطعه معیوب به مرحله قبل دقیق باشد. */
        fun previousStationFor(order: StationOrderDto, currentStationCode: String): String {
            val current = normalizeCode(currentStationCode)
            val route = effectiveRouteFor(order)
            val idx = route.indexOf(current)
            return when {
                idx > 0 -> route[idx - 1]
                else -> "SAW"
            }
        }
    }
}
