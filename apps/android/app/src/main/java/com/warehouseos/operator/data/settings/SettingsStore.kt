package com.warehouseos.operator.data.settings

import android.content.Context
import androidx.core.content.edit
import com.warehouseos.operator.BuildConfig
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import dagger.hilt.android.qualifiers.ApplicationContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The catalog-readiness flag on its own, so `CatalogRepository` can be
 * unit-tested without an Android Context (same reasoning as `SyncRequester`).
 */
interface CatalogReadyFlag {
    fun isCatalogReady(): Boolean
    fun setCatalogReady(ready: Boolean)
}

/**
 * The runtime-editable backend address on its own, so the login flow can be
 * unit-tested on the JVM (same reasoning as [CatalogReadyFlag]): the
 * operator types the server IP before signing in, which is exactly the screen
 * worth testing.
 */
interface AppSettings {
    /** Configured base URL, falling back to the build flavor's default. */
    fun baseUrl(): String

    fun setBaseUrl(url: String)
}

/**
 * تنظیمات سخت‌افزاری تحت شبکه در کارگاه (لیبل‌پرینتر حرارتی TCP:9100 و ترازوی دیجیتال شبکه).
 */
interface WorkshopHardwareSettings {
    /** آدرس لیبل‌پرینتر شبکه (مثلاً `192.168.1.210:9100`). خالی = استفاده از پرینتر پیش‌فرض سرور. */
    fun printerHostPort(): String
    fun setPrinterHostPort(value: String)

    /** اگر فعال باشد گوشی مستقیماً با سوکت TCP:9100 به پرینتر وصل می‌شود؛ در غیر این صورت سرور ارسال می‌کند. */
    fun directSocketPrint(): Boolean
    fun setDirectSocketPrint(enabled: Boolean)

    /** آدرس ترازوی دیجیتال تحت شبکه (مثلاً `192.168.1.220:4001` یا `http://192.168.1.220/weight`). */
    fun scaleEndpoint(): String
    fun setScaleEndpoint(value: String)
}

/**
 * App settings (Epic 9). Currently just the backend base URL, which must be
 * runtime-configurable because the warehouse server is an on-prem LAN host whose
 * IP changes. Plain SharedPreferences (not encrypted — the URL isn't sensitive)
 * so the OkHttp interceptor can read it synchronously per request.
 */
@Singleton
class SettingsStore @Inject constructor(
    @ApplicationContext context: Context,
) : CatalogReadyFlag, AppSettings, WorkshopHardwareSettings {
    private val prefs = context.getSharedPreferences("operator_settings", Context.MODE_PRIVATE)

    /** Configured base URL, falling back to the build flavor's default. */
    override fun baseUrl(): String {
        val stored = prefs.getString(KEY_BASE_URL, null)
        val normalized = stored?.let(::normalizeBaseUrl)?.takeIf { it.isNotBlank() }
        return normalized ?: BuildConfig.BASE_URL
    }

    override fun setBaseUrl(url: String) {
        prefs.edit { putString(KEY_BASE_URL, normalizeBaseUrl(url)) }
    }

    override fun printerHostPort(): String =
        prefs.getString(KEY_PRINTER_HOST_PORT, null)?.trim().orEmpty()

    override fun setPrinterHostPort(value: String) {
        prefs.edit { putString(KEY_PRINTER_HOST_PORT, value.trim()) }
    }

    override fun directSocketPrint(): Boolean =
        prefs.getBoolean(KEY_DIRECT_SOCKET_PRINT, false)

    override fun setDirectSocketPrint(enabled: Boolean) {
        prefs.edit { putBoolean(KEY_DIRECT_SOCKET_PRINT, enabled) }
    }

    override fun scaleEndpoint(): String =
        prefs.getString(KEY_SCALE_ENDPOINT, null)?.trim().orEmpty()

    override fun setScaleEndpoint(value: String) {
        prefs.edit { putString(KEY_SCALE_ENDPOINT, value.trim()) }
    }

    /**
     * True once a catalog download has run to completion at least once.
     *
     * Deliberately NOT "there are rows on the phone": a download that died
     * halfway leaves thousands of rows behind, and a worker gated on row count
     * would walk into the warehouse with a catalog that silently can't find half
     * the products. Only a fully drained sync flips this.
     */
    override fun isCatalogReady(): Boolean = prefs.getBoolean(KEY_CATALOG_READY, false)

    override fun setCatalogReady(ready: Boolean) {
        prefs.edit { putBoolean(KEY_CATALOG_READY, ready) }
    }

    companion object {
        private const val KEY_BASE_URL = "base_url"
        private const val KEY_CATALOG_READY = "catalog_ready"
        private const val KEY_PRINTER_HOST_PORT = "workshop_printer_host_port"
        private const val KEY_DIRECT_SOCKET_PRINT = "workshop_direct_socket_print"
        private const val KEY_SCALE_ENDPOINT = "workshop_scale_endpoint"

        /**
         * ارقام فارسی/عربی را نرمال می‌کند، فاصله‌ها را می‌گیرد و اگر آدرس بدون
         * `http://` یا `https://` وارد شده باشد، `http://` را ابتدای آن می‌گذارد.
         */
        fun normalizeBaseUrl(raw: String): String {
            val cleaned = WorkshopLabelPrinter.normalizeDigits(raw).trim()
            if (cleaned.isBlank()) return ""
            return when {
                cleaned.startsWith("http://", ignoreCase = true) ->
                    "http://" + cleaned.substring(7)
                cleaned.startsWith("https://", ignoreCase = true) ->
                    "https://" + cleaned.substring(8)
                cleaned.contains("://") -> cleaned
                else -> "http://$cleaned"
            }
        }

        /** در صورت نامعتبر بودن آدرس سرور پیام خطای فارسی برمی‌گرداند؛ در غیر این صورت null. */
        fun validateBaseUrl(raw: String): String? {
            val normalized = normalizeBaseUrl(raw)
            if (normalized.isBlank()) return "آدرس سرور نمی‌تواند خالی باشد"
            val parsed = normalized.toHttpUrlOrNull()
            if (parsed == null || parsed.host.isBlank()) {
                return "آدرس سرور نامعتبر است (مثلاً 192.168.1.50:3000)"
            }
            return null
        }
    }
}
