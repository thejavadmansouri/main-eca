package com.warehouseos.operator.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

@Dao
interface ChatDao {

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertOutbox(item: ChatOutboxEntity)

    @Query(
        """
        SELECT * FROM chat_outbox
        WHERE userId = :userId AND conversationKey = :conversationKey
        ORDER BY createdAt ASC
        """,
    )
    fun observeOutboxForConversation(
        userId: String,
        conversationKey: String,
    ): Flow<List<ChatOutboxEntity>>

    @Query(
        """
        SELECT COUNT(*) FROM chat_outbox
        WHERE userId = :userId AND (status = 'PENDING' OR status = 'FAILED')
        """,
    )
    fun observePendingCount(userId: String): Flow<Int>

    @Query(
        """
        SELECT * FROM chat_outbox
        WHERE userId = :userId AND status = 'PENDING'
        ORDER BY createdAt ASC
        """,
    )
    suspend fun getPendingOutbox(userId: String): List<ChatOutboxEntity>

    @Query("SELECT * FROM chat_outbox WHERE clientMessageId = :clientMessageId AND userId = :userId")
    suspend fun getOutboxItem(clientMessageId: String, userId: String): ChatOutboxEntity?

    @Query(
        """
        UPDATE chat_outbox
        SET localAttachmentsJson = :attachmentsJson
        WHERE clientMessageId = :clientMessageId AND userId = :userId
        """,
    )
    suspend fun updateOutboxAttachments(
        clientMessageId: String,
        userId: String,
        attachmentsJson: String,
    )

    @Query(
        """
        UPDATE chat_outbox
        SET status = :status, attemptCount = :attempts, lastError = :error
        WHERE clientMessageId = :clientMessageId AND userId = :userId
        """,
    )
    suspend fun updateOutboxStatus(
        clientMessageId: String,
        userId: String,
        status: String,
        attempts: Int,
        error: String?,
    )

    @Query(
        """
        UPDATE chat_outbox
        SET status = 'PENDING', attemptCount = 0, lastError = NULL
        WHERE clientMessageId = :clientMessageId AND userId = :userId
        """,
    )
    suspend fun retryOutboxItem(clientMessageId: String, userId: String)

    @Query("DELETE FROM chat_outbox WHERE clientMessageId = :clientMessageId AND userId = :userId")
    suspend fun deleteOutboxItem(clientMessageId: String, userId: String): Int

    @Query("SELECT text FROM chat_draft WHERE userId = :userId AND conversationKey = :conversationKey")
    suspend fun getDraft(userId: String, conversationKey: String): String?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun saveDraft(draft: ChatDraftEntity)

    @Query("DELETE FROM chat_draft WHERE userId = :userId AND conversationKey = :conversationKey")
    suspend fun deleteDraft(userId: String, conversationKey: String)
}
