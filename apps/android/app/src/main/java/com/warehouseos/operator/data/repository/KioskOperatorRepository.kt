package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.KioskOperatorOptionDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinRequest
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.remote.safeApiCall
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
 * خروج از حساب ایستگاه یا تغییر کاربر، بلافاصله پاک می‌شود.
 */
@Singleton
class KioskOperatorRepository @Inject constructor(
    private val api: ApiService,
    private val tokenStore: SecureTokenStore,
) {
    private val _activeOperator = MutableStateFlow<ActiveKioskOperatorDto?>(null)
    val activeOperator: StateFlow<ActiveKioskOperatorDto?> = _activeOperator.asStateFlow()

    suspend fun listOperators(): ApiResult<List<KioskOperatorOptionDto>> =
        safeApiCall { api.listKioskOperators() }

    suspend fun verifyPin(
        employeeId: String,
        pin: String,
    ): ApiResult<VerifyKioskPinResponse> {
        val res = safeApiCall { api.verifyKioskPin(VerifyKioskPinRequest(employeeId, pin)) }
        if (res is ApiResult.Success) {
            val expiresAtMs = runCatching { Instant.parse(res.data.expiresAt).toEpochMilli() }
                .getOrElse { System.currentTimeMillis() + DEFAULT_TTL_MS }
            tokenStore.saveKioskOperatorToken(res.data.operatorToken, expiresAtMs)
            _activeOperator.value = res.data.operator
        }
        return res
    }

    fun clearActiveOperator() {
        tokenStore.clearKioskOperatorToken()
        _activeOperator.value = null
    }

    private companion object {
        const val DEFAULT_TTL_MS = 12L * 60L * 60L * 1000L
    }
}
