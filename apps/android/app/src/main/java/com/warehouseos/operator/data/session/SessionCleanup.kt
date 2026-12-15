package com.warehouseos.operator.data.session

import com.warehouseos.operator.data.chat.ChatMediaCacheCleaner
import com.warehouseos.operator.data.local.WorkTaskDao
import com.warehouseos.operator.data.notifications.WorkAlertCoordinator
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * پاک‌سازی داده‌های وابسته به نشست هنگام خروج یا دریافت ۴۰۱ روی تبلت مشترک.
 *
 * صف آفلاین (`outbox` و `pending_photo`) عمداً حذف نمی‌شود، بلکه با ستون `userId`
 * ایزوله می‌ماند تا کارِ آفلاینِ کاربر قبلی نه از دست برود و نه به نام کاربر بعدی ارسال شود.
 */
interface SessionCleanup {
    suspend fun onSessionEnded(previousUserId: String?)
}

object NoOpSessionCleanup : SessionCleanup {
    override suspend fun onSessionEnded(previousUserId: String?) = Unit
}

@Singleton
class DefaultSessionCleanup @Inject constructor(
    private val alertCoordinator: WorkAlertCoordinator,
    private val workTaskDao: WorkTaskDao,
    private val chatMediaCacheCleaner: ChatMediaCacheCleaner,
) : SessionCleanup {
    override suspend fun onSessionEnded(previousUserId: String?) {
        alertCoordinator.reset()
        withContext(Dispatchers.IO) {
            runCatching { chatMediaCacheCleaner.clearDownloadedCache(previousUserId) }
            if (!previousUserId.isNullOrBlank()) {
                runCatching { workTaskDao.clearAllForUser(previousUserId) }
            }
        }
    }
}
