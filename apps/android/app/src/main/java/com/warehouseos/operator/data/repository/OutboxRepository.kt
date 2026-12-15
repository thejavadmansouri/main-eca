package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.local.OutboxDao
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.local.OutboxStatus
import com.warehouseos.operator.data.local.OutboxType
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateProductRequestBody
import com.warehouseos.operator.data.remote.dto.SyncOperationRequest
import com.warehouseos.operator.data.remote.dto.SyncOperationsRequest
import com.warehouseos.operator.data.remote.dto.LinkBarcodeRequest
import com.warehouseos.operator.data.remote.dto.WorkTaskSyncMutationRequest
import com.warehouseos.operator.data.remote.dto.WorkTaskSyncRequest
import com.warehouseos.operator.data.remote.dto.WorkTaskTickPayload
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.session.TokenProvider
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.serialization.json.Json
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The offline outbox (Epic 8), strictly scoped per signed-in userId so shared tablets
 * never sync or expose one worker's offline operations under another worker's account.
 *
 * Transient server errors (`5xx`, `408`, `429`) keep rows `PENDING` for retry instead
 * of permanently failing them; only genuine `4xx` rejections transition to `FAILED`.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@Singleton
class OutboxRepository @Inject constructor(
    private val dao: OutboxDao,
    private val api: ApiService,
    private val photos: PhotoQueue,
    private val tokenProvider: TokenProvider,
) {
    private fun requireActiveUserId(): String =
        tokenProvider.currentUserId().orEmpty()

    /** Drives the "N pending" badge for the currently signed-in user only. */
    val unsyncedCount: Flow<Int> = tokenProvider.activeUserIdFlow.flatMapLatest { uid ->
        if (uid.isNullOrBlank()) flowOf(0) else dao.unsyncedCount(uid)
    }

    val failed: Flow<List<OutboxEntity>> = tokenProvider.activeUserIdFlow.flatMapLatest { uid ->
        if (uid.isNullOrBlank()) flowOf(emptyList()) else dao.failed(uid)
    }

    /**
     * Local-first write — returns immediately; sync happens in the background.
     *
     * Returns the generated `clientRequestId` so the caller can hang a photo off
     * the same operation: it is the idempotency key the photo upload is keyed on.
     */
    suspend fun enqueue(
        type: String,
        locationBarcode: String,
        voiceText: String?,
        productId: String?,
        quantity: Int,
        unit: String?,
    ): String {
        val clientRequestId = UUID.randomUUID().toString()
        val userId = requireActiveUserId()
        dao.insert(
            OutboxEntity(
                clientRequestId = clientRequestId,
                type = type,
                locationBarcode = locationBarcode,
                voiceText = voiceText,
                productId = productId,
                quantity = quantity,
                unit = unit,
                status = OutboxStatus.PENDING,
                userId = userId,
                operatorEmployeeId = tokenProvider.currentOperatorEmployeeId(),
            ),
        )
        return clientRequestId
    }

    /**
     * Offline new-product request: the full CreateProductRequestBody is stored as
     * JSON in [OutboxEntity.payload] with [clientRequestId] attached for server-side
     * idempotency on POST /product-requests.
     */
    suspend fun enqueueProductRequest(body: CreateProductRequestBody) {
        val clientRequestId = body.clientRequestId?.takeIf { it.isNotBlank() }
            ?: UUID.randomUUID().toString()
        val bodyWithId = body.copy(clientRequestId = clientRequestId)
        val userId = requireActiveUserId()
        dao.insert(
            OutboxEntity(
                clientRequestId = clientRequestId,
                type = OutboxType.NEW_PRODUCT_REQUEST,
                locationBarcode = bodyWithId.locationBarcode.orEmpty(),
                voiceText = bodyWithId.voiceText,
                productId = null,
                quantity = bodyWithId.quantity,
                unit = bodyWithId.unit,
                status = OutboxStatus.PENDING,
                payload = Json.encodeToString(CreateProductRequestBody.serializer(), bodyWithId),
                userId = userId,
                operatorEmployeeId = tokenProvider.currentOperatorEmployeeId(),
            ),
        )
    }

    /**
     * تیکِ یک قلمِ «کار انبار» — local-first. ردیف با نوع WORK_TASK_TICK در صف
     * می‌نشیند و sync آن را به POST /work-tasks/sync می‌برد.
     */
    suspend fun enqueueWorkTaskTick(
        taskId: String,
        itemId: String,
        toLocationBarcode: String? = null,
    ) {
        val userId = requireActiveUserId()
        dao.insert(
            OutboxEntity(
                clientRequestId = UUID.randomUUID().toString(),
                type = OutboxType.WORK_TASK_TICK,
                locationBarcode = "",
                voiceText = null,
                productId = null,
                quantity = 0,
                unit = null,
                status = OutboxStatus.PENDING,
                payload = Json.encodeToString(
                    WorkTaskTickPayload.serializer(),
                    WorkTaskTickPayload(
                        taskId = taskId,
                        itemId = itemId,
                        toLocationBarcode = toLocationBarcode,
                    ),
                ),
                userId = userId,
                operatorEmployeeId = tokenProvider.currentOperatorEmployeeId(),
            ),
        )
    }

    /**
     * صفِ چسباندنِ بارکدِ جعبه به کالا با کلید تکرار `clientRequestId`.
     */
    suspend fun enqueueBarcodeLink(productId: String, barcode: String) {
        val clientRequestId = UUID.randomUUID().toString()
        val userId = requireActiveUserId()
        dao.insert(
            OutboxEntity(
                clientRequestId = clientRequestId,
                type = OutboxType.BARCODE_LINK,
                locationBarcode = "",
                voiceText = null,
                productId = productId,
                quantity = 0,
                unit = null,
                status = OutboxStatus.PENDING,
                payload = Json.encodeToString(
                    LinkBarcodeRequest.serializer(),
                    LinkBarcodeRequest(
                        productId = productId,
                        barcode = barcode,
                        clientRequestId = clientRequestId,
                    ),
                ),
                userId = userId,
                operatorEmployeeId = tokenProvider.currentOperatorEmployeeId(),
            ),
        )
    }

    /** تیک‌های در صف ارسال (PENDING) کاربر جاری به تفکیک `taskId -> itemIds`. */
    suspend fun pendingWorkTaskTicks(): Map<String, Set<String>> {
        val userId = tokenProvider.currentUserId()
        if (userId.isNullOrBlank()) return emptyMap()
        val pending = dao.pendingOfType(OutboxType.WORK_TASK_TICK, userId)
        if (pending.isEmpty()) return emptyMap()
        val byTask = mutableMapOf<String, MutableSet<String>>()
        for (op in pending) {
            val payload = runCatching {
                Json.decodeFromString(WorkTaskTickPayload.serializer(), op.payload ?: "")
            }.getOrNull() ?: continue
            byTask.getOrPut(payload.taskId) { mutableSetOf() }.add(payload.itemId)
        }
        return byTask
    }

    /**
     * Drains all syncable (PENDING) rows owned by the currently signed-in user.
     * Returns true when every row for this user reached a terminal state (SYNCED
     * or rejected 4xx → FAILED); false when no user is signed in, the network failed,
     * auth returned 401, or the server returned a transient 5xx/408/429 error.
     */
    private fun canProcessOutboxOpNow(expectedUserId: String, op: OutboxEntity): Boolean {
        if (tokenProvider.currentUserId() != expectedUserId) return false
        if (tokenProvider.isOperatorTokenExpired()) return false
        val activeOpId = tokenProvider.currentOperatorEmployeeId()
        return if (op.operatorEmployeeId != null) {
            op.operatorEmployeeId == activeOpId
        } else {
            activeOpId == null
        }
    }

    suspend fun sync(): Boolean {
        val userId = tokenProvider.currentUserId()
        if (userId.isNullOrBlank()) return false

        val allOps = dao.getSyncable(userId)
        if (allOps.isEmpty()) return true

        // ایزوله‌سازی عملیات آفلاین بر اساس اپراتور کیوسک (STAB-28 Addendum):
        // عملیات صف‌شده توسط اپراتور A هرگز هنگام فعال‌بودن اپراتور B یا انقضای توکن ارسال نمی‌شود.
        val ops = allOps.filter { canProcessOutboxOpNow(userId, it) }
        var heldForOtherOperator = ops.size != allOps.size
        if (ops.isEmpty()) {
            return !heldForOtherOperator
        }

        val ticks = ops.filter { it.type == OutboxType.WORK_TASK_TICK }
        val productRequests = ops.filter { it.type == OutboxType.NEW_PRODUCT_REQUEST }
        val barcodeLinks = ops.filter { it.type == OutboxType.BARCODE_LINK }
        val legacyBlankQuotations = ops.filter { it.type == OutboxType.LEGACY_BLANK_QUOTATION }
        val stockOps = ops.filter {
            it.type != OutboxType.WORK_TASK_TICK &&
                it.type != OutboxType.NEW_PRODUCT_REQUEST &&
                it.type != OutboxType.BARCODE_LINK &&
                it.type != OutboxType.LEGACY_BLANK_QUOTATION
        }

        var allTerminal = true

        if (stockOps.isNotEmpty()) {
            val liveStockOps = stockOps.filter { canProcessOutboxOpNow(userId, it) }
            if (liveStockOps.size != stockOps.size) heldForOtherOperator = true
            if (liveStockOps.isNotEmpty()) {
                allTerminal = syncStockOps(userId, liveStockOps) && allTerminal
            }
        }
        if (ticks.isNotEmpty()) {
            val liveTicks = ticks.filter { canProcessOutboxOpNow(userId, it) }
            if (liveTicks.size != ticks.size) heldForOtherOperator = true
            if (liveTicks.isNotEmpty()) {
                allTerminal = syncTicks(userId, liveTicks) && allTerminal
            }
        }

        for (op in productRequests) {
            if (!canProcessOutboxOpNow(userId, op)) {
                heldForOtherOperator = true
                continue
            }
            allTerminal = syncProductRequest(userId, op) && allTerminal
        }
        for (op in barcodeLinks) {
            if (!canProcessOutboxOpNow(userId, op)) {
                heldForOtherOperator = true
                continue
            }
            allTerminal = syncBarcodeLink(userId, op) && allTerminal
        }
        for (op in legacyBlankQuotations) {
            dao.delete(op.clientRequestId)
        }

        return allTerminal && !heldForOtherOperator
    }

    /** Manual retry of a row the server rejected (FAILED → PENDING). */
    suspend fun retry(clientRequestId: String) {
        dao.retry(clientRequestId)
        photos.requeueFor(clientRequestId)
    }

    suspend fun discard(clientRequestId: String): Boolean {
        val removed = dao.delete(clientRequestId) > 0
        photos.discardFor(clientRequestId)
        return removed
    }

    private fun ApiResult.ServerError.isTransient(): Boolean =
        code in 500..599 || code == 408 || code == 429

    private suspend fun syncStockOps(userId: String, ops: List<OutboxEntity>): Boolean {
        val request = SyncOperationsRequest(ops.map { it.toRequest() })

        return when (val result = safeApiCall { api.syncOperations(request) }) {
            is ApiResult.Success -> {
                val byId = result.data.results.associateBy { it.clientRequestId }
                ops.forEach { op ->
                    val item = byId[op.clientRequestId]
                    if (item != null && item.status != "ERROR") {
                        dao.updateStatus(op.clientRequestId, OutboxStatus.SYNCED, op.attemptCount, null)
                    } else {
                        val errorMessage = item?.error?.takeIf { it.isNotBlank() }
                            ?: item?.message?.takeIf { it.isNotBlank() }
                            ?: if (item?.status == "ERROR") {
                                "سرور این عملیات را ثبت نکرد"
                            } else {
                                "پاسخی از سرور نیامد"
                            }
                        dao.updateStatus(
                            op.clientRequestId,
                            OutboxStatus.FAILED,
                            op.attemptCount + 1,
                            errorMessage,
                        )
                        photos.failFor(op.clientRequestId, "عملیاتِ این عکس ثبت نشد")
                    }
                }
                dao.clearSynced(userId)
                true
            }
            is ApiResult.NetworkError -> false
            ApiResult.Unauthorized -> false
            is ApiResult.ServerError -> {
                if (result.isTransient()) {
                    // خطای موقت سرور (5xx/408/429) — صف و عکس‌ها در PENDING می‌مانند تا تلاش بعدی.
                    return false
                }
                ops.forEach {
                    dao.updateStatus(it.clientRequestId, OutboxStatus.FAILED, it.attemptCount + 1, result.message)
                    photos.failFor(it.clientRequestId, "عملیاتِ این عکس ثبت نشد")
                }
                true
            }
        }
    }

    private suspend fun syncTicks(userId: String, ops: List<OutboxEntity>): Boolean {
        val mutations = ops.mapNotNull { op ->
            val payload = runCatching {
                Json.decodeFromString(WorkTaskTickPayload.serializer(), op.payload ?: "")
            }.getOrNull()
            if (payload == null) {
                dao.updateStatus(op.clientRequestId, OutboxStatus.FAILED, op.attemptCount + 1, "bad payload")
                null
            } else {
                WorkTaskSyncMutationRequest(
                    clientMutationId = op.clientRequestId,
                    taskId = payload.taskId,
                    itemId = payload.itemId,
                    toLocationBarcode = payload.toLocationBarcode,
                )
            }
        }
        if (mutations.isEmpty()) return true

        return when (val result = safeApiCall { api.syncWorkTaskMutations(WorkTaskSyncRequest(mutations)) }) {
            is ApiResult.Success -> {
                val byId = result.data.results.associateBy { it.clientMutationId }
                ops.forEach { op ->
                    val status = byId[op.clientRequestId]?.status
                    when (status) {
                        "OK", "ALREADY_DONE" ->
                            dao.updateStatus(op.clientRequestId, OutboxStatus.SYNCED, op.attemptCount, null)
                        else ->
                            dao.updateStatus(
                                op.clientRequestId,
                                OutboxStatus.FAILED,
                                op.attemptCount + 1,
                                status.failMessage() ?: "پاسخی از سرور نیامد",
                            )
                    }
                }
                dao.clearSynced(userId)
                true
            }
            is ApiResult.NetworkError -> false
            ApiResult.Unauthorized -> false
            is ApiResult.ServerError -> {
                if (result.isTransient()) return false
                ops.forEach {
                    dao.updateStatus(it.clientRequestId, OutboxStatus.FAILED, it.attemptCount + 1, result.message)
                }
                true
            }
        }
    }

    private fun String?.failMessage(): String? = when (this) {
        "TASK_CANCELLED" -> "کار لغو شده است"
        "TASK_NOT_VISIBLE" -> "این کار به شما تخصیص داده نشده"
        "ITEM_NOT_FOUND" -> "قلم در کار پیدا نشد"
        "MISSING_DESTINATION" -> "قفسه‌ی مقصد ثبت نشده بود"
        "DESTINATION_NOT_FOUND" -> "قفسه‌ی مقصد پیدا نشد"
        "TRANSFER_FAILED" -> "انتقال به قفسه انجام نشد؛ دوباره تلاش کنید"
        else -> null
    }

    private suspend fun syncBarcodeLink(userId: String, op: OutboxEntity): Boolean {
        val rawBody = runCatching {
            Json.decodeFromString(LinkBarcodeRequest.serializer(), op.payload ?: "")
        }.getOrNull() ?: run {
            dao.updateStatus(op.clientRequestId, OutboxStatus.FAILED, op.attemptCount + 1, "bad payload")
            return true
        }
        val body = if (rawBody.clientRequestId.isNullOrBlank()) {
            rawBody.copy(clientRequestId = op.clientRequestId)
        } else {
            rawBody
        }

        return when (val result = safeApiCall { api.linkBarcode(body) }) {
            is ApiResult.Success -> {
                dao.updateStatus(op.clientRequestId, OutboxStatus.SYNCED, op.attemptCount, null)
                dao.clearSynced(userId)
                true
            }
            is ApiResult.NetworkError -> false
            ApiResult.Unauthorized -> false
            is ApiResult.ServerError -> {
                if (result.isTransient()) return false
                val message = if (result.code == 400) {
                    "این بارکد به کالای دیگری وصل است"
                } else {
                    "ثبت بارکد ناموفق بود"
                }
                dao.updateStatus(
                    op.clientRequestId,
                    OutboxStatus.FAILED,
                    op.attemptCount + 1,
                    message,
                )
                true
            }
        }
    }

    private suspend fun syncProductRequest(userId: String, op: OutboxEntity): Boolean {
        val rawBody = runCatching {
            Json.decodeFromString(CreateProductRequestBody.serializer(), op.payload ?: "")
        }.getOrNull() ?: run {
            dao.updateStatus(op.clientRequestId, OutboxStatus.FAILED, op.attemptCount + 1, "bad payload")
            return true
        }
        val body = if (rawBody.clientRequestId.isNullOrBlank()) {
            rawBody.copy(clientRequestId = op.clientRequestId)
        } else {
            rawBody
        }

        return when (val result = safeApiCall { api.createProductRequest(body) }) {
            is ApiResult.Success -> {
                dao.updateStatus(op.clientRequestId, OutboxStatus.SYNCED, op.attemptCount, null)
                dao.clearSynced(userId)
                true
            }
            is ApiResult.NetworkError -> false
            ApiResult.Unauthorized -> false
            is ApiResult.ServerError -> {
                if (result.isTransient()) return false
                dao.updateStatus(op.clientRequestId, OutboxStatus.FAILED, op.attemptCount + 1, result.message)
                true
            }
        }
    }

    private fun OutboxEntity.toRequest() = SyncOperationRequest(
        clientRequestId = clientRequestId,
        type = type,
        locationBarcode = locationBarcode,
        voiceText = voiceText,
        quantity = quantity,
        unit = unit,
        productId = productId,
    )
}
