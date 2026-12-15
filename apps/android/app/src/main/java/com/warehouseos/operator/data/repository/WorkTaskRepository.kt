package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.local.WorkTaskDao
import com.warehouseos.operator.data.local.WorkTaskEntity
import com.warehouseos.operator.data.local.WorkTaskItemEntity
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.WorkTaskDto
import com.warehouseos.operator.data.remote.dto.WorkTaskItemDto
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.session.TokenProvider
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/**
 * «کارهای انبار» — همان WorkTask بک‌اند. کش محلی با [userId] به کاربر فعال
 * محدود می‌شود تا تبلت مشترک کارهای کاربر قبلی را به کاربر جدید نشان ندهد.
 */
@OptIn(ExperimentalCoroutinesApi::class)
@Singleton
class WorkTaskRepository @Inject constructor(
    private val api: ApiService,
    private val taskDao: WorkTaskDao,
    private val outbox: OutboxRepository,
    private val tokenProvider: TokenProvider,
) {
    /** صفِ کارهای همین کارگر (تخصیصی + بدون‌تخصیص)، جدیدترین اول. */
    val tasks: Flow<List<WorkTaskEntity>> = tokenProvider.activeUserIdFlow.flatMapLatest { uid ->
        if (uid.isNullOrBlank()) flowOf(emptyList()) else taskDao.observeAll(uid)
    }

    fun observeTask(taskId: String): Flow<WorkTaskEntity?> =
        tokenProvider.activeUserIdFlow.flatMapLatest { uid ->
            if (uid.isNullOrBlank()) flowOf(null) else taskDao.observeTask(taskId, uid)
        }

    fun observeItems(taskId: String): Flow<List<WorkTaskItemEntity>> =
        tokenProvider.activeUserIdFlow.flatMapLatest { uid ->
            if (uid.isNullOrBlank()) flowOf(emptyList()) else taskDao.observeItems(taskId, uid)
        }

    /**
     * بازنشانی صف محلی از سرور فقط برای کاربر جاری.
     */
    suspend fun refresh(): ApiResult<Unit> {
        val userId = tokenProvider.currentUserId()
        if (userId.isNullOrBlank()) return ApiResult.Unauthorized

        val result = safeApiCall { api.workTasksMine() }
        if (result is ApiResult.Success) {
            return runCatching {
                val pendingByTask = outbox.pendingWorkTaskTicks()
                val entities = result.data.map { dto ->
                    dto.toEntity(userId, pendingByTask[dto.id].orEmpty())
                }
                taskDao.replaceTasksAndCleanOrphans(userId, entities)
            }.fold(
                onSuccess = { ApiResult.Success(Unit) },
                onFailure = { ApiResult.NetworkError(it) },
            )
        }
        return result.mapUnit()
    }

    /** قلم‌های یک کار را از جزئیات سرور می‌گیرد و کش می‌کند (برای تیک آفلاین). */
    suspend fun fetchDetail(taskId: String): ApiResult<Unit> {
        val userId = tokenProvider.currentUserId()
        if (userId.isNullOrBlank()) return ApiResult.Unauthorized

        val result = safeApiCall { api.workTaskDetail(taskId) }
        if (result is ApiResult.Success) {
            return runCatching {
                val pendingItemIds = outbox.pendingWorkTaskTicks()[taskId].orEmpty()
                val taskEntity = result.data.toEntity(userId, pendingItemIds)
                val itemEntities = result.data.items?.mapIndexed { index, item ->
                    item.toEntity(userId, taskId, index, pendingItemIds)
                }
                taskDao.replaceTaskWithItems(userId, taskEntity, itemEntities)
            }.fold(
                onSuccess = { ApiResult.Success(Unit) },
                onFailure = { ApiResult.NetworkError(it) },
            )
        }
        return result.mapUnit()
    }

    /**
     * تیک خوش‌بینانه برای کاربر فعال.
     */
    suspend fun tick(
        taskId: String,
        itemId: String,
        toLocationBarcode: String? = null,
    ): Boolean {
        val userId = tokenProvider.currentUserId()
        if (userId.isNullOrBlank()) return false

        val marked = taskDao.markItemDone(taskId, itemId, userId)
        if (marked == 0) return false
        taskDao.bumpTaskProgress(taskId, userId)
        outbox.enqueueWorkTaskTick(taskId, itemId, toLocationBarcode)
        return true
    }

    private fun WorkTaskDto.toEntity(
        userId: String,
        pendingItemIds: Set<String> = emptySet(),
    ): WorkTaskEntity {
        val effectiveDone = if (pendingItemIds.isEmpty() || status == "CANCELLED") {
            doneItems
        } else {
            val serverItems = items
            val extraDone = if (serverItems != null) {
                serverItems.count { it.id in pendingItemIds && it.status == "PENDING" }
            } else {
                pendingItemIds.size
            }
            (doneItems + extraDone).coerceAtMost(totalItems)
        }
        val effectiveStatus = when {
            status == "CANCELLED" -> "CANCELLED"
            totalItems > 0 && effectiveDone >= totalItems -> "COMPLETED"
            effectiveDone > 0 && status == "PENDING" -> "IN_PROGRESS"
            else -> status
        }
        return WorkTaskEntity(
            id = id,
            status = effectiveStatus,
            kind = kind,
            invoiceNumber = invoice?.number,
            quotationNumber = quotation?.number,
            note = note,
            requestedByName = requestedBy?.fullName,
            assignedToName = assignedTo?.fullName,
            doneItems = effectiveDone,
            totalItems = totalItems,
            createdAt = createdAt.parseEpoch() ?: 0L,
            updatedAt = updatedAt.parseEpoch() ?: System.currentTimeMillis(),
            userId = userId,
        )
    }

    private fun WorkTaskItemDto.toEntity(
        userId: String,
        taskId: String,
        position: Int,
        pendingItemIds: Set<String> = emptySet(),
    ) = WorkTaskItemEntity(
        id = id,
        taskId = taskId,
        position = position,
        status = if (id in pendingItemIds && status == "PENDING") "DONE" else status,
        productName = product?.name ?: "—",
        productSku = product?.sku,
        unit = product?.unit,
        quantity = quantity,
        locationName = location?.name,
        locationBarcode = location?.barcode,
        locationPath = location?.path,
        doneById = doneBy?.id,
        userId = userId,
    )

    private fun String?.parseEpoch(): Long? = runCatching {
        Instant.parse(this).toEpochMilli()
    }.getOrNull()
}

/** همان نتیجه، با نوع Unit — برای توابعی که فقط «موفق/ناموفق» برمی‌گردانند. */
private fun <T> ApiResult<T>.mapUnit(): ApiResult<Unit> = when (this) {
    is ApiResult.Success -> ApiResult.Success(Unit)
    is ApiResult.Unauthorized -> ApiResult.Unauthorized
    is ApiResult.NetworkError -> ApiResult.NetworkError(cause)
    is ApiResult.ServerError -> ApiResult.ServerError(code, message)
}
