package com.warehouseos.operator.data.scale

import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.NetworkScaleReadingDto
import com.warehouseos.operator.data.remote.dto.ReadScaleRequest
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.InetSocketAddress
import java.net.Socket
import java.net.URL
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.math.round

/**
 * خواندن وزن از ترازوی دیجیتال تحت شبکه سالن رنگ (RS232-to-LAN TCP یا HTTP).
 *
 * ابتدا مستقیماً از گوشی روی شبکه وای‌فای سالن تلاش می‌کند؛ اگر ترازو در شبکه دیگری
 * باشد که فقط سرور به آن دسترسی دارد، به endpoint سرور (`wood-industry/paint/read-scale`) برمی‌گردد.
 */
@Singleton
class NetworkScaleClient @Inject constructor(
    private val api: ApiService,
    private val settings: WorkshopHardwareSettings,
) {
    suspend fun readWeight(overrideEndpoint: String? = null): ApiResult<NetworkScaleReadingDto> {
        val rawEndpoint = (overrideEndpoint?.takeIf { it.isNotBlank() } ?: settings.scaleEndpoint()).trim()
        if (rawEndpoint.isBlank()) {
            return ApiResult.ServerError(
                400,
                "آدرس ترازوی شبکه تنظیم نشده است — می‌توانید وزن را دستی وارد کنید یا IP ترازو را در تنظیمات ثبت کنید",
            )
        }

        val normalized = WorkshopLabelPrinter.normalizeDigits(rawEndpoint)
        val directResult = tryDirectRead(normalized)
        if (directResult != null) {
            return ApiResult.Success(directResult)
        }

        return safeApiCall {
            api.readNetworkScale(ReadScaleRequest(endpoint = normalized, timeoutMs = TIMEOUT_MS))
        }
    }

    private suspend fun tryDirectRead(endpoint: String): NetworkScaleReadingDto? =
        withContext(Dispatchers.IO) {
            if (endpoint.startsWith("http://", ignoreCase = true) || endpoint.startsWith("https://", ignoreCase = true)) {
                return@withContext try {
                    val conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                        connectTimeout = DIRECT_TIMEOUT_MS
                        readTimeout = DIRECT_TIMEOUT_MS
                        requestMethod = "GET"
                    }
                    try {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        parseScaleFrame(body, source = "NETWORK_HTTP")
                    } finally {
                        conn.disconnect()
                    }
                } catch (_: Exception) {
                    null
                }
            }

            val hostPort = WorkshopLabelPrinter.parseHostPort(endpoint, defaultPort = 4001) ?: return@withContext null
            try {
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(hostPort.host, hostPort.port), DIRECT_TIMEOUT_MS)
                    socket.soTimeout = DIRECT_TIMEOUT_MS
                    val out = socket.getOutputStream()
                    val reader = BufferedReader(InputStreamReader(socket.getInputStream()))
                    var line = try {
                        reader.readLine()
                    } catch (_: Exception) {
                        null
                    }
                    if (line.isNullOrBlank()) {
                        out.write("SI\r\n".toByteArray(Charsets.US_ASCII))
                        out.flush()
                        line = reader.readLine()
                    }
                    line?.let { parseScaleFrame(it, source = "NETWORK_TCP") }
                }
            } catch (_: Exception) {
                null
            }
        }

    companion object {
        private const val DIRECT_TIMEOUT_MS = 1_800
        private const val TIMEOUT_MS = 2_500

        private val NUMBER_REGEX = Regex("""([+-]?\s*\d+(?:\.\d+)?)""")
        private val UNSTABLE_REGEX = Regex("""\bUS\b|UNSTABLE""", RegexOption.IGNORE_CASE)
        private val KG_REGEX = Regex("""\bkg\b|"unit"\s*:\s*"kg"""", RegexOption.IGNORE_CASE)
        private val JSON_WEIGHT_REGEX = Regex(""""(?:weightGrams|weight|value)"\s*:\s*([+-]?\d+(?:\.\d+)?)""")

        fun parseScaleFrame(raw: String, source: String = "NETWORK_TCP"): NetworkScaleReadingDto? {
            val clean = WorkshopLabelPrinter.normalizeDigits(raw).trim()
            if (clean.isBlank()) return null

            val isKg = KG_REGEX.containsMatchIn(clean)
            val unstable = UNSTABLE_REGEX.containsMatchIn(clean) ||
                Regex(""""stable"\s*:\s*false""", RegexOption.IGNORE_CASE).containsMatchIn(clean)

            val valueStr = if (clean.startsWith("{")) {
                JSON_WEIGHT_REGEX.find(clean)?.groupValues?.getOrNull(1)
            } else {
                NUMBER_REGEX.find(clean)?.groupValues?.getOrNull(1)?.replace(" ", "")
            } ?: return null

            val num = valueStr.toDoubleOrNull()?.takeIf { it.isFinite() && it >= 0.0 } ?: return null
            val grams = if (isKg) num * 1000.0 else num
            val rounded = round(grams * 10.0) / 10.0

            return NetworkScaleReadingDto(
                weightGrams = rounded,
                stable = !unstable,
                unit = if (isKg) "kg" else "g",
                raw = clean,
                source = source,
            )
        }
    }
}
