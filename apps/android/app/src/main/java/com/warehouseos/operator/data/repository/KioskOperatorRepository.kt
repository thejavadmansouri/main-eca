package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinRequest
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.session.KioskOperatorCleaner
import com.warehouseos.operator.data.session.SecureTokenStore
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton

/**
 * مدیریت اپراتور فعال روی تبلت مشترک کارگاه با PIN کوتاه (DEC-02).
 *
 * توکن کوتاه‌عمر `X-Operator-Token` فقط در حافظهٔ نشست نگه داشته می‌شود و با
 * خروج از حساب ایستگاه، خطای ۴۰۱ نشست یا تغییر کاربر، بلافاصله پاک می‌شود.
 */
@Singleton
class KioskOperatorRepository @Inject constructor(
    private val api: ApiService,
    private val tokenStore: SecureTokenStore,
) : KioskOperatorCleaner {
    private val _activeOperator = MutableStateFlow<ActiveKioskOperatorDto?>(null)
    val activeOperator: StateFlow<ActiveKioskOperatorDto?> = _activeOperator.asStateFlow()

    init {
        // همگام‌سازی فوری با خروج اجباری ۴۰۱، تغییر کاربر و انقضای توکن اپراتور (STAB-33).
        tokenStore.addKioskOperatorClearListener {
            _activeOperator.value = null
        }
    }

    suspend fun listOperators(): ApiResult<List<KioskOperatorOptionDto>> =
        safeApiCall { api.listKioskOperators() }

    suspend fun verifyPin(
        employeeId: String,
        pin: String,
    ): ApiResult<VerifyKioskPinResponse> {
        val normalizedPin = normalizePinDigits(pin)
        val res = safeApiCall { api.verifyKioskPin(VerifyKioskPinRequest(employeeId, normalizedPin)) }
        if (res is ApiResult.Success) {
            val expiresAtMs = runCatching { Instant.parse(res.data.expiresAt).toEpochMilli() }
                .getOrElse { System.currentTimeMillis() + DEFAULT_TTL_MS }
            tokenStore.saveKioskOperatorToken(res.data.operatorToken, expiresAtMs)
            _activeOperator.value = res.data.operator
        }
        return res
    }

    override fun clearActiveOperator() {
        _activeOperator.value = null
        tokenStore.clearKioskOperatorToken()
    }

    companion object {
        private const val DEFAULT_TTL_MS = 12L * 60L * 60L * 1000L

        /**
         * تبدیل ارقام فارسی (`۰-۹`) و عربی-هندی (`٠-٩`) به ارقام ASCII (`0-9`)
         * و حذف سایر کاراکترها پیش از ارسال PIN به سرور (STAB-31).
         */
        fun normalizePinDigits(raw: String): String {
            if (raw.isEmpty()) return ""
            val sb = StringBuilder(raw.length)
            for (ch in raw) {
                when (ch) {
                    in '0'..'9' -> sb.append(ch)
                    in '\u06F0'..'\u06F9' -> sb.append(('0'.code + (ch.code - 0x06F0)).toChar())
                    in '\u0660'..'\u0669' -> sb.append(('0'.code + (ch.code - 0x0660)).toChar())
                }
            }
            return sb.toString()
        }
    }
}
