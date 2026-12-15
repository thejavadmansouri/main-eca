package com.warehouseos.operator.data.notifications

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.content.Intent
import android.media.RingtoneManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.warehouseos.operator.MainActivity
import com.warehouseos.operator.data.local.WorkTaskEntity
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Local notifications for pick tasks — the "phone rings" experience on a LAN
 * with no FCM/Google services.
 *
 * [WorkTaskWatcherService] polls /pick-tasks/mine and hands freshly arrived
 * tasks to [notifyNewTasks], which raises a heads-up notification with the
 * system notification sound so the worker hears it even with the screen off.
 *
 * Two channels:
 *  - PICK_CHANNEL (HIGH): actual new-task alerts — sound + vibration.
 *  - ONGOING_CHANNEL (LOW, silent): the persistent foreground-service chip so
 *    the OS keeps the watcher alive without nagging the worker.
 */
@Singleton
class WorkTaskNotificationManager @Inject constructor(
    @ApplicationContext private val context: Context,
) {

    private val notificationManager: NotificationManagerCompat =
        NotificationManagerCompat.from(context)

    init {
        createChannels()
    }

    /**
     * آیا اصلاً می‌شود زنگ زد؟
     *
     * روی اندروید ۱۳ به بعد اگر کارگر اجازه‌ی اعلان را رد کرده باشد،
     * `notify()` **بی‌صدا هیچ کاری نمی‌کند** — یعنی کلِ قابلیتِ «گوشی زنگ
     * می‌زند» مرده است بی‌آنکه جایی خطایی دیده شود. برای کسی که کارش به
     * شنیدنِ همین زنگ بند است، بدترین حالتِ ممکن همین سکوت است.
     *
     * صفحه‌ها این را می‌خوانند تا هشدار نشان دهند، و خودِ notify هم پشتش
     * محافظت می‌شود تا روی بعضی گوشی‌ها SecurityException نیندازد.
     */
    fun alertsEnabled(): Boolean {
        if (!notificationManager.areNotificationsEnabled()) return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.POST_NOTIFICATIONS,
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun createChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val manager = context.getSystemService(NotificationManager::class.java)

        manager.createNotificationChannel(
            NotificationChannel(
                PICK_CHANNEL_ID,
                "کار برداشت",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "وقتی فروشنده کالایی برای شما می‌فرستد"
                setSound(
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                    Notification.AUDIO_ATTRIBUTES_DEFAULT,
                )
                enableVibration(true)
                // Pick work is why the phone is in the worker's pocket — let it
                // through Do-Not-Disturb. Takes effect once the worker grants
                // notification-policy access; harmless otherwise.
                setBypassDnd(true)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                ONGOING_CHANNEL_ID,
                "دریافت کارهای برداشت",
                NotificationManager.IMPORTANCE_LOW,
            ).apply {
                description = "سرویس پس‌زمینه‌ی دریافت خودکار کارهای برداشت"
                setSound(null, null)
                enableVibration(false)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                CHAT_CHANNEL_ID,
                "پیام‌رسان کاردو",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "پیام‌های کانال‌ها، گروه‌های پروژه و گفتگوی مستقیم همکاران"
                setSound(
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                    Notification.AUDIO_ATTRIBUTES_DEFAULT,
                )
                enableVibration(true)
            },
        )

        manager.createNotificationChannel(
            NotificationChannel(
                NOTIFICATIONS_CHANNEL_ID,
                "اعلان‌ها و ابلاغ‌های سازمانی",
                NotificationManager.IMPORTANCE_HIGH,
            ).apply {
                description = "اعلان‌های رسمی و پیام‌های مدیریتی کاردو"
                setSound(
                    RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                    Notification.AUDIO_ATTRIBUTES_DEFAULT,
                )
                enableVibration(true)
            },
        )
    }

    /**
     * Heads-up alert for freshly arrived tasks. Grouped into one notification
     * per poll so a burst of 5 tasks rings once, not five times.
     *
     * The single-task case puts the shelf in the title — the worker can see where
     * to walk without unlocking the phone (VISIBILITY_PUBLIC on the lock screen).
     * An optional seller note is appended to the body.
     */
    fun notifyNewTasks(tasks: List<WorkTaskEntity>) {
        if (tasks.isEmpty()) return

        /*
         * عنوانِ کار همان چیزی است که در صفحه هم دیده می‌شود: شماره‌ی فاکتور،
         * یا «چیدن کالای رسیده». کارگر باید بدون بازکردنِ اعلان بفهمد کدام است
         * — مخصوصاً حالا که برداشتن و چیدن هر دو از همین کانال می‌آیند.
         */
        val titleOf = { t: WorkTaskEntity ->
            when {
                t.kind == "PUTAWAY" -> "چیدن کالای رسیده"
                !t.invoiceNumber.isNullOrBlank() -> "فاکتور ${faNum2(t.invoiceNumber)}"
                !t.quotationNumber.isNullOrBlank() -> "پیش‌فاکتور ${faNum2(t.quotationNumber)}"
                else -> "کار انبار"
            }
        }
        val note = tasks.firstNotNullOfOrNull { it.note?.takeIf(String::isNotBlank) }

        val title: String
        val body: String
        if (tasks.size == 1) {
            val task = tasks.first()
            title = titleOf(task)
            body = buildString {
                append("${faNum(task.totalItems)} قلم برای انجام")
                if (note != null) append("\nپیام: $note")
            }
        } else {
            title = "${faNum(tasks.size)} کار جدید"
            body = buildString {
                append(tasks.joinToString(" · ") { titleOf(it) })
                if (note != null) append("\nپیام: $note")
            }
        }

        val notification = NotificationCompat.Builder(context, PICK_CHANNEL_ID)
            .setSmallIcon(com.warehouseos.operator.R.drawable.ic_stat_pick)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setContentIntent(openPickTasksIntent())
            .build()

        // Replace the previous alert so the tray stays tidy; sound plays on each one.
        // Must NOT reuse the foreground-service id, or this would silently overwrite
        // the ongoing chip instead of raising a heads-up alert.
        //
        // بدون این محافظ، روی اندروید ۱۳+ با اجازه‌ی ردشده یا هیچ اتفاقی
        // نمی‌افتد یا SecurityException بالا می‌آید و سرویس را می‌کشد.
        if (!alertsEnabled()) return
        /*
         * حتی با اجازه‌ی گرفته‌شده هم بعضی گوشی‌ها (سازنده‌های چینی با
         * مدیریتِ اعلانِ خودشان) می‌توانند SecurityException بدهند. اینجا
         * سرویسِ پیش‌زمینه در جریان است؛ یک استثنای نگرفته کلِ اپ را می‌کشد و
         * کارگر تا راه‌اندازیِ دوباره هیچ کاری دریافت نمی‌کند.
         */
        try {
            notificationManager.notify(ALERT_NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // اجازه پس گرفته شده — بی‌صدا رد شو، نه اینکه سرویس بمیرد.
        }
    }

    /** Silent, low-importance notification shown while the watcher service runs. */
    fun buildOngoingNotification(): Notification =
        NotificationCompat.Builder(context, ONGOING_CHANNEL_ID)
            .setSmallIcon(com.warehouseos.operator.R.drawable.ic_stat_pick)
            .setContentTitle("دریافت کارهای برداشت فعال است")
            .setContentText("با رسیدن کار جدید، گوشی صدا می‌دهد")
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setContentIntent(openPickTasksIntent())
            .build()

    /** اعلان محلی پیام تازه در پیام‌رسان کاردو با دیپ‌لینک به همان گفتگو. */
    fun notifyChatMessage(
        title: String,
        body: String,
        channelId: String?,
        directUserId: String?,
    ) {
        if (!alertsEnabled()) return
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (!channelId.isNullOrBlank()) {
                putExtra(MainActivity.EXTRA_OPEN_CHAT_CHANNEL, channelId)
            } else if (!directUserId.isNullOrBlank()) {
                putExtra(MainActivity.EXTRA_OPEN_CHAT_DIRECT, directUserId)
            }
        }
        val pi = PendingIntent.getActivity(
            context,
            CHAT_NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, CHAT_CHANNEL_ID)
            .setSmallIcon(com.warehouseos.operator.R.drawable.ic_stat_pick)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        try {
            notificationManager.notify(CHAT_NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // ignore
        }
    }

    /** اعلان محلی برای اعلان‌های سازمانی و ابلاغ‌ها. */
    fun notifyStaffAnnouncement(title: String, body: String) {
        if (!alertsEnabled()) return
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(MainActivity.EXTRA_OPEN_NOTIFICATIONS, true)
        }
        val pi = PendingIntent.getActivity(
            context,
            STAFF_NOTIFICATION_ID,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NOTIFICATIONS_CHANNEL_ID)
            .setSmallIcon(com.warehouseos.operator.R.drawable.ic_stat_pick)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .build()
        try {
            notificationManager.notify(STAFF_NOTIFICATION_ID, notification)
        } catch (_: SecurityException) {
            // ignore
        }
    }

    private fun openPickTasksIntent(): PendingIntent {
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            putExtra(MainActivity.EXTRA_OPEN_PICK_TASKS, true)
        }
        return PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    companion object {
        const val PICK_CHANNEL_ID = "pick_tasks"
        const val ONGOING_CHANNEL_ID = "pick_tasks_ongoing"
        const val CHAT_CHANNEL_ID = "kardo_chat"
        const val NOTIFICATIONS_CHANNEL_ID = "kardo_notifications"

        /** Foreground-service chip. Owned by the OS while the watcher runs. */
        const val ONGOING_NOTIFICATION_ID = 2001

        /** New-task alerts. Separate id — see notifyNewTasks. */
        const val ALERT_NOTIFICATION_ID = 2002

        const val CHAT_NOTIFICATION_ID = 2003
        const val STAFF_NOTIFICATION_ID = 2004

        private const val FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹"
        fun faNum(n: Int): String = faNum2(n.toString())

        /** شماره‌ی سند از سرور رشته می‌آید، نه عدد. */
        fun faNum2(s: String?): String =
            s.orEmpty().map { if (it.isDigit()) FA_DIGITS[it - '0'] else it }.joinToString("")
    }
}
