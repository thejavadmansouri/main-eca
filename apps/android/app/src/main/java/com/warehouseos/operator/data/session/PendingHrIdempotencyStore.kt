package com.warehouseos.operator.data.session

import android.content.SharedPreferences
import java.util.UUID
import javax.inject.Inject
import javax.inject.Named
import javax.inject.Singleton

/**
 * نگهداری ماندگار کلید یکتای (`idempotencyKey`) و نشانی گواهی آپلودشده برای درخواست‌های
 * تعیین‌تکلیف‌نشدهٔ مرخصی و مساعده روی `EncryptedSharedPreferences`.
 *
 * در صورت بسته‌شدن کامل پردازش اندروید پس از ثبت موفق در سرور و پیش از دریافت پاسخ کلاینت،
 * تلاش مجدد در پردازش جدید دقیقاً همان `idempotencyKey` قبلی را ارسال می‌کند تا از ثبت تکراری جلوگیری شود.
 */
@Singleton
class PendingHrIdempotencyStore @Inject constructor(
    @Named("securePrefs") private val prefs: SharedPreferences,
) {

    @Synchronized
    fun getOrCreateKey(
        kind: String,
        employeeId: String,
        fingerprint: String,
        prefix: String,
    ): String {
        val base = keyPrefix(kind, employeeId)
        val savedFp = prefs.getString("${base}_fp", null)
        val savedKey = prefs.getString("${base}_key", null)
        if (savedFp == fingerprint && !savedKey.isNullOrBlank()) {
            return savedKey
        }
        val freshKey = "${prefix}_${UUID.randomUUID()}"
        // commit() هم‌زمان برای تضمین نوشتن روی دیسک پیش از کرش یا بسته‌شدن پردازش
        prefs.edit()
            .putString("${base}_fp", fingerprint)
            .putString("${base}_key", freshKey)
            .remove("${base}_cert_path")
            .remove("${base}_cert_url")
            .commit()
        return freshKey
    }

    @Synchronized
    fun getUploadedCertUrl(
        kind: String,
        employeeId: String,
        localPath: String,
    ): String? {
        if (localPath.isBlank()) return null
        val base = keyPrefix(kind, employeeId)
        val savedPath = prefs.getString("${base}_cert_path", null)
        val savedUrl = prefs.getString("${base}_cert_url", null)
        return if (savedPath == localPath && !savedUrl.isNullOrBlank()) savedUrl else null
    }

    @Synchronized
    fun saveUploadedCertUrl(
        kind: String,
        employeeId: String,
        localPath: String,
        url: String,
    ) {
        if (localPath.isBlank() || url.isBlank()) return
        val base = keyPrefix(kind, employeeId)
        prefs.edit()
            .putString("${base}_cert_path", localPath)
            .putString("${base}_cert_url", url)
            .commit()
    }

    @Synchronized
    fun clear(kind: String, employeeId: String) {
        val base = keyPrefix(kind, employeeId)
        prefs.edit()
            .remove("${base}_fp")
            .remove("${base}_key")
            .remove("${base}_cert_path")
            .remove("${base}_cert_url")
            .commit()
    }

    @Synchronized
    fun clearAll() {
        val keys = prefs.all.keys.filter { it.startsWith(PREFIX) }
        if (keys.isEmpty()) return
        prefs.edit().apply {
            keys.forEach { remove(it) }
        }.commit()
    }

    private fun keyPrefix(kind: String, employeeId: String): String =
        "${PREFIX}${kind}_${employeeId}"

    companion object {
        const val KIND_LEAVE = "LEAVE"
        const val KIND_ADVANCE = "ADVANCE"
        private const val PREFIX = "pending_hr_idem_"
    }
}
