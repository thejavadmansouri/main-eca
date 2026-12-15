package com.warehouseos.operator.data.printer

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.WorkshopPrintRequest
import com.warehouseos.operator.data.remote.dto.WorkshopPrintResponse
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Base64
import javax.inject.Inject
import javax.inject.Singleton

data class HostPort(
    val host: String,
    val port: Int,
)

/**
 * سرویس چاپ لیبل‌های حرارتی کارگاه (TSPL / Code128 + بیت‌مپ فارسی) از طریق شبکه LAN.
 *
 * دو حالت ارسال دارد:
 *  ۱. پیش‌فرض (`directSocketPrint = false`): سرور کاردو بایت‌های TSPL را مستقیماً به IP:9100
 *     لیبل‌پرینتر شبکه (یا پرینتر USB متصل به سرور) می‌فرستد.
 *  ۲. ارسال مستقیم از گوشی (`directSocketPrint = true`): سرور رندر فارسی TSPL را به صورت Base64
 *     برمی‌گرداند و خودِ گوشی در شبکه وای‌فای سالن به پورت TCP 9100 پرینتر متصل و چاپ می‌کند.
 */
@Singleton
class WorkshopLabelPrinter @Inject constructor(
    private val api: ApiService,
    private val settings: WorkshopHardwareSettings,
) {
    suspend fun printTestLabel(): ApiResult<String> =
        executePrint(WorkshopPrintRequest(kind = "TEST"))

    suspend fun printPartPiece(partId: String, pieceIndex: Int = 1, copies: Int = 1): ApiResult<String> =
        executePrint(
            WorkshopPrintRequest(
                kind = "PART_PIECE",
                partId = partId,
                pieceIndex = pieceIndex,
                copies = copies,
            ),
        )

    suspend fun printPaintBatch(paintBatchId: String, copies: Int = 1): ApiResult<String> =
        executePrint(
            WorkshopPrintRequest(
                kind = "PAINT_BATCH",
                paintBatchId = paintBatchId,
                copies = copies,
            ),
        )

    suspend fun printVeneerRoll(veneerRollId: String, copies: Int = 1): ApiResult<String> =
        executePrint(
            WorkshopPrintRequest(
                kind = "VENEER_ROLL",
                veneerRollId = veneerRollId,
                copies = copies,
            ),
        )

    suspend fun printOffcut(offcutId: String, copies: Int = 1): ApiResult<String> =
        executePrint(
            WorkshopPrintRequest(
                kind = "OFFCUT",
                offcutId = offcutId,
                copies = copies,
            ),
        )

    suspend fun executePrint(baseRequest: WorkshopPrintRequest): ApiResult<String> {
        val parsed = parseHostPort(settings.printerHostPort(), defaultPort = 9100)
        val useDirectSocket = settings.directSocketPrint()

        if (useDirectSocket) {
            if (parsed == null) {
                return ApiResult.ServerError(
                    400,
                    "برای چاپ مستقیم از گوشی، آدرس IP لیبل‌پرینتر شبکه را در تنظیمات وارد کنید",
                )
            }
            return when (val rendered = safeApiCall { api.printWorkshopLabel(baseRequest.copy(renderOnly = true)) }) {
                is ApiResult.Success -> sendRawTcp(parsed, rendered.data)
                is ApiResult.ServerError -> rendered
                is ApiResult.NetworkError -> rendered
                ApiResult.Unauthorized -> ApiResult.Unauthorized
            }
        }

        val req = baseRequest.copy(
            printerHost = parsed?.host,
            printerPort = parsed?.port,
            renderOnly = false,
        )
        return when (val res = safeApiCall { api.printWorkshopLabel(req) }) {
            is ApiResult.Success -> {
                val targetLabel = res.data.target ?: parsed?.let { "${it.host}:${it.port}" } ?: "پرینتر پیش‌فرض سرور"
                ApiResult.Success("لیبل «${res.data.label.barcode}» به $targetLabel ارسال شد")
            }
            is ApiResult.ServerError -> res
            is ApiResult.NetworkError -> res
            ApiResult.Unauthorized -> ApiResult.Unauthorized
        }
    }

    private suspend fun sendRawTcp(target: HostPort, rendered: WorkshopPrintResponse): ApiResult<String> =
        withContext(Dispatchers.IO) {
            try {
                val payload = Base64.getDecoder().decode(rendered.tsplBase64)
                Socket().use { socket ->
                    socket.connect(InetSocketAddress(target.host, target.port), SOCKET_TIMEOUT_MS)
                    socket.soTimeout = SOCKET_TIMEOUT_MS
                    socket.getOutputStream().use { out ->
                        out.write(payload)
                        out.flush()
                    }
                }
                ApiResult.Success("لیبل «${rendered.label.barcode}» مستقیماً به ${target.host}:${target.port} ارسال شد")
            } catch (e: Exception) {
                ApiResult.NetworkError(e)
            }
        }

    companion object {
        private const val SOCKET_TIMEOUT_MS = 4_000

        /** ارقام فارسی/عربی را به انگلیسی تبدیل می‌کند و `IP[:Port]` را تجزیه می‌کند. */
        fun normalizeDigits(raw: String): String = buildString(raw.length) {
            for (ch in raw) {
                when (ch) {
                    in '۰'..'۹' -> append(('0'.code + (ch.code - '۰'.code)).toChar())
                    in '٠'..'٩' -> append(('0'.code + (ch.code - '٠'.code)).toChar())
                    else -> append(ch)
                }
            }
        }

        /** تبدیل ارقام فارسی/عربی و ممیز اعشار (`٫`، `/`، `,`) برای ورودی‌های عددی. */
        fun normalizeNumberInput(raw: String): String =
            normalizeDigits(raw)
                .trim()
                .replace("٬", "")
                .replace('٫', '.')
                .replace('/', '.')
                .replace(',', '.')

        fun parseNormalizedDouble(raw: String): Double? =
            normalizeNumberInput(raw).toDoubleOrNull()?.takeIf { it.isFinite() }

        fun parseNormalizedInt(raw: String): Int? =
            normalizeNumberInput(raw).toIntOrNull()

        fun parseHostPort(input: String?, defaultPort: Int = 9100): HostPort? {
            val clean = normalizeDigits(input.orEmpty())
                .trim()
                .removePrefix("tcp://")
                .removePrefix("http://")
                .removePrefix("https://")
                .substringBefore("/")
                .trim()
            if (clean.isBlank()) return null

            val colonIdx = clean.lastIndexOf(':')
            if (colonIdx == 0) return null
            if (colonIdx < 0) {
                return HostPort(host = clean, port = defaultPort)
            }
            val host = clean.substring(0, colonIdx).trim()
            val portPart = clean.substring(colonIdx + 1).trim()
            if (host.isBlank()) return null
            val port = portPart.toIntOrNull()?.takeIf { it in 1..65535 } ?: defaultPort
            return HostPort(host = host, port = port)
        }
    }
}
