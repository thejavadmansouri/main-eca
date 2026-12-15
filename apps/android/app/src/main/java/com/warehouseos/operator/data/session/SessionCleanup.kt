package com.warehouseos.operator.data.session

import com.warehouseos.operator.data.chat.ChatMediaCacheCleaner
import com.warehouseos.operator.data.local.WorkTaskDao
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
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

interface WorkAlertResetter {
    fun reset()
}

interface KioskOperatorCleaner {
    fun clearActiveOperator()
}

object NoOpKioskOperatorCleaner : KioskOperatorCleaner {
    override fun clearActiveOperator() = Unit
}

object NoOpSessionCleanup : SessionCleanup {
    override suspend fun onSessionEnded(previousUserId: String?) = Unit
}

@Singleton
class DefaultSessionCleanup @Inject constructor(
    private val alertResetter: WorkAlertResetter,
    private val workTaskDao: WorkTaskDao,
    private val chatMediaCacheCleaner: ChatMediaCacheCleaner,
    private val kioskOperatorCleaner: KioskOperatorCleaner,
) : SessionCleanup {
    override suspend fun onSessionEnded(previousUserId: String?) {
        // پاک‌سازی تبلت مشترک نباید با لغو اسکوپ ناوبری/اکتیویتی نیمه‌کاره قطع شود (STAB-30, STAB-33).
        withContext(NonCancellable) {
            runCatching { kioskOperatorCleaner.clearActiveOperator() }
            runCatching { alertResetter.reset() }
            withContext(Dispatchers.IO) {
                runCatching { chatMediaCacheCleaner.clearDownloadedCache(previousUserId) }
                if (!previousUserId.isNullOrBlank()) {
                    runCatching { workTaskDao.clearAllForUser(previousUserId) }
                }
            }
        }
    }
}
