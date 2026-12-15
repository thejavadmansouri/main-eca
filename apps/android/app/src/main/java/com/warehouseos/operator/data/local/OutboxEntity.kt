package com.warehouseos.operator.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey

/**
 * One captured inventory operation, stored locally first (Epic 8). The
 * [clientRequestId] is the server idempotency key — a replayed sync can never
 * duplicate. Rows are strictly scoped by [userId] so shared tablets never leak
 * or attribute offline operations across accounts.
 */
@Entity(
    tableName = "outbox",
    indices = [Index("userId")],
)
data class OutboxEntity(
    @PrimaryKey val clientRequestId: String,
    val type: String, // "IN" | "COUNT"
    val locationBarcode: String,
    val voiceText: String?,
    val productId: String?,
    val quantity: Int,
    val unit: String?,
    val status: String, // PENDING | SYNCED | FAILED
    val attemptCount: Int = 0,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    /** JSON payload for types whose body isn't representable in fixed columns (e.g. NEW_PRODUCT_REQUEST). */
    val payload: String? = null,
    /** Account owner id — empty string only for legacy rows migrated from Room v6. */
    val userId: String = "",
    /** Active kiosk operator employee id at enqueue time (prevents cross-operator attribution on shared tablets). */
    val operatorEmployeeId: String? = null,
)

object OutboxStatus {
    const val PENDING = "PENDING"
    const val SYNCED = "SYNCED"
    const val FAILED = "FAILED"
}

object OutboxType {
    const val IN = "IN"
    const val COUNT = "COUNT"
    const val NEW_PRODUCT_REQUEST = "NEW_PRODUCT_REQUEST"
    /** تیک یک قلمِ «کار انبار» — به POST /work-tasks/sync می‌رود، نه /sync/operations. */
    const val WORK_TASK_TICK = "WORK_TASK_TICK"
    /** چسباندن بارکد جعبه به کالا — به POST /barcode/link می‌رود. */
    const val BARCODE_LINK = "BARCODE_LINK"
    /** ردیف قدیمی فاکتور سفید که از اپ حذف شده است — در سینک پاکسازی می‌شود. */
    const val LEGACY_BLANK_QUOTATION = "BLANK_QUOTATION"
}
