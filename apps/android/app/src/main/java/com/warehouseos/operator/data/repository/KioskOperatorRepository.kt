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

data class KioskOperatorSessionState(
    val activeOperator: ActiveKioskOperatorDto? = null,
    val expiredOperator: ActiveKioskOperatorDto? = null,
    val expiresAtMs: Long = 0L,
) {
    val isExpired: Boolean
        get() = activeOperator == null && expiredOperator != null

    fun isExpiringSoon(
        nowMs: Long = System.currentTimeMillis(),
        warningWindowMs: Long = EXPIRY_WARNING_MS,
    ): Boolean =
        activeOperator != null && expiresAtMs > nowMs && (expiresAtMs - nowMs) <= warningWindowMs

    companion object {
        const val EXPIRY_WARNING_MS = 30L * 60L * 1000L
    }
}

/**
 * مدیریت اپراتور فعال روی تبلت مشترک کارگاه با PIN کوتاه (DEC-02).
 *
 * توکن کوتاه‌عمر `X-Operator-Token` فقط در حافظهٔ نشست نگه داشته می‌شود و با
 * خروج از حساب ایستگاه، خطای ۴۰۱ نشست یا تغییر کاربر، بلافاصله پاک می‌شود؛
 * در صورت انقضای میانهٔ شیفت، تا تأیید مجدد پین یا «پایان نوبت»، وضعیت `isExpired`
 * را حفظ می‌کند تا عملیات کارگاه بی‌صدا به نام ایستگاه ثبت نشوند (STAB-28 Addendum).
 */
@Singleton
class KioskOperatorRepository @Inject constructor(
    private val api: ApiService,
    private val tokenStore: SecureTokenStore,
) : KioskOperatorCleaner {
    private val _activeOperator = MutableStateFlow<ActiveKioskOperatorDto?>(null)
    val activeOperator: StateFlow<ActiveKioskOperatorDto?> = _activeOperator.asStateFlow()

    private val _sessionState = MutableStateFlow(KioskOperatorSessionState())
    val sessionState: StateFlow<KioskOperatorSessionState> = _sessionState.asStateFlow()

    init {
        // بازیابی فوری وضعیت اپراتور کیوسک پس از کشته‌شدن پردازش/راه‌اندازی مجدد اندروید (STAB-28 Addendum)
        val restoredOp = tokenStore.restoredKioskOperator()
        val validTok = tokenStore.currentOperatorToken()
        when {
            tokenStore.isOperatorTokenExpired() -> {
                _activeOperator.value = null
                _sessionState.value = KioskOperatorSessionState(
                    activeOperator = null,
                    expiredOperator = restoredOp,
                    expiresAtMs = 0L,
                )
            }
            validTok != null && restoredOp != null -> {
                _activeOperator.value = restoredOp
                _sessionState.value = KioskOperatorSessionState(
                    activeOperator = restoredOp,
                    expiredOperator = null,
                    expiresAtMs = tokenStore.restoredKioskExpiresAtMs(),
                )
            }
        }

        // همگام‌سازی فوری با خروج اجباری ۴۰۱ و تغییر کاربر (STAB-33).
        tokenStore.addKioskOperatorClearListener {
            _activeOperator.value = null
            _sessionState.value = KioskOperatorSessionState()
        }
        // انقضای توکن وسط شیفت: نام اپراتور منقضی برای هشدار تمدید پین نگه داشته می‌شود.
        tokenStore.addKioskOperatorExpiredListener {
            val prev = _activeOperator.value ?: _sessionState.value.expiredOperator ?: tokenStore.restoredKioskOperator()
            _activeOperator.value = null
            _sessionState.value = KioskOperatorSessionState(
                activeOperator = null,
                expiredOperator = prev,
                expiresAtMs = 0L,
            )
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
            tokenStore.saveKioskOperatorToken(
                token = res.data.operatorToken,
                expiresAtMs = expiresAtMs,
                employeeId = res.data.operator.employeeId,
                operator = res.data.operator,
            )
            _activeOperator.value = res.data.operator
            _sessionState.value = KioskOperatorSessionState(
                activeOperator = res.data.operator,
                expiredOperator = null,
                expiresAtMs = expiresAtMs,
            )
        }
        return res
    }

    override fun clearActiveOperator() {
        _activeOperator.value = null
        _sessionState.value = KioskOperatorSessionState()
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
