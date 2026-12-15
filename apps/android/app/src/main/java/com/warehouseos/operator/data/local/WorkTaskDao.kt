package com.warehouseos.operator.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import kotlinx.coroutines.flow.Flow

@Dao
interface WorkTaskDao {

    @Query("SELECT * FROM work_task WHERE userId = :userId ORDER BY createdAt DESC")
    fun observeAll(userId: String): Flow<List<WorkTaskEntity>>

    @Query("SELECT * FROM work_task WHERE id = :taskId AND userId = :userId")
    fun observeTask(taskId: String, userId: String): Flow<WorkTaskEntity?>

    @Query("SELECT * FROM work_task_item WHERE taskId = :taskId AND userId = :userId ORDER BY position ASC")
    fun observeItems(taskId: String, userId: String): Flow<List<WorkTaskItemEntity>>

    /** بازنشانی صف محلی فقط برای کاربر جاری — بدون دست‌زدن به کش دیگران. */
    @Query("DELETE FROM work_task WHERE userId = :userId")
    suspend fun clearForUser(userId: String)

    @Query("DELETE FROM work_task_item WHERE userId = :userId")
    suspend fun clearItemsForUser(userId: String)

    @Query("DELETE FROM work_task_item WHERE taskId NOT IN (SELECT id FROM work_task)")
    suspend fun deleteOrphanedItems()

    @Query("DELETE FROM work_task_item WHERE taskId = :taskId AND userId = :userId")
    suspend fun deleteItemsForTask(taskId: String, userId: String)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertTasks(tasks: List<WorkTaskEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertItems(items: List<WorkTaskItemEntity>)

    @Transaction
    suspend fun replaceTasksAndCleanOrphans(userId: String, tasks: List<WorkTaskEntity>) {
        clearForUser(userId)
        upsertTasks(tasks)
        deleteOrphanedItems()
    }

    @Transaction
    suspend fun clearAllForUser(userId: String) {
        clearItemsForUser(userId)
        clearForUser(userId)
    }

    @Transaction
    suspend fun replaceTaskWithItems(
        userId: String,
        task: WorkTaskEntity,
        items: List<WorkTaskItemEntity>?,
    ) {
        upsertTasks(listOf(task))
        if (items != null) {
            deleteItemsForTask(task.id, userId)
            if (items.isNotEmpty()) {
                upsertItems(items)
            }
        }
    }

    /** تیک خوش‌بینانه — فقط اگر هنوز PENDING باشد؛ برمی‌گرداند که چند ردیف عوض شد. */
    @Query(
        "UPDATE work_task_item SET status = 'DONE' " +
            "WHERE id = :itemId AND taskId = :taskId AND userId = :userId AND status = 'PENDING'",
    )
    suspend fun markItemDone(taskId: String, itemId: String, userId: String): Int

    /** پیشرفت کار را پس از تیک بازمحاسبه می‌کند (هرگز به عقب برنمی‌گردد). */
    @Query(
        "UPDATE work_task SET doneItems = doneItems + 1, " +
            "status = CASE WHEN doneItems + 1 = totalItems THEN 'COMPLETED' " +
            "WHEN doneItems + 1 > 0 AND status = 'PENDING' THEN 'IN_PROGRESS' " +
            "ELSE status END " +
            "WHERE id = :taskId AND userId = :userId AND status != 'CANCELLED' AND doneItems < totalItems",
    )
    suspend fun bumpTaskProgress(taskId: String, userId: String)
}
