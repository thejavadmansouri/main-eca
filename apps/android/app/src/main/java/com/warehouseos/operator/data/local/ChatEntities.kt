package com.warehouseos.operator.data.local

import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import kotlinx.serialization.Serializable

object ChatOutboxStatus {
    const val PENDING = "PENDING"
    const val FAILED = "FAILED"
}

/**
 * پیوست محلیِ صف‌شده در یک پیام آفلاین (عکس، ویس یا فایل).
 *
 * هنگام ارسال روی شبکهٔ ناپایدار، هر پیوست که آپلود شد `uploadedUrl` آن در Room ذخیره
 * می‌شود تا اگر فایل بعدی خطا خورد، در تلاش مجدد همان فایل دوباره آپلود نشود.
 */
@Serializable
data class LocalChatAttachment(
    val localPath: String,
    val type: String, // image | audio | file
    val name: String,
    val mimeType: String,
    val duration: String? = null,
    val uploadedUrl: String? = null,
    val uploadedName: String? = null,
    val uploadedSize: String? = null,
)

/**
 * صف ارسال آفلاین پیام‌های چت در Room — کاملاً ایزوله بر اساس `userId`.
 *
 * پیام تا پیش از تأیید HTTP 2xx سرور در این جدول می‌ماند و با `clientMessageId` یکتا
 * ارسال می‌شود تا قطع و وصل شبکه هرگز پیام تکراری روی سرور نسازد.
 */
@Entity(
    tableName = "chat_outbox",
    indices = [
        Index(value = ["userId"]),
        Index(value = ["userId", "conversationKey"]),
    ],
)
data class ChatOutboxEntity(
    @PrimaryKey val clientMessageId: String,
    val userId: String,
    val conversationKey: String,
    val channelId: String?,
    val recipientId: String?,
    val content: String,
    val replyToId: String? = null,
    val replyPreviewSender: String? = null,
    val replyPreviewContent: String? = null,
    val localAttachmentsJson: String = "[]",
    val status: String = ChatOutboxStatus.PENDING,
    val attemptCount: Int = 0,
    val lastError: String? = null,
    val createdAt: Long = System.currentTimeMillis(),
    /** Active kiosk operator employee id at enqueue time (prevents cross-operator attribution on shared tablets). */
    val operatorEmployeeId: String? = null,
)

/** پیش‌نویس متنی هر گفتگو — مجزا برای هر کاربر روی تبلت مشترک. */
@Entity(
    tableName = "chat_draft",
    primaryKeys = ["userId", "conversationKey"],
)
data class ChatDraftEntity(
    val userId: String,
    val conversationKey: String,
    val text: String,
    val updatedAt: Long = System.currentTimeMillis(),
)
