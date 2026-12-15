package com.warehouseos.operator.data.remote.interceptor

import com.warehouseos.operator.data.session.AuthEvent
import com.warehouseos.operator.data.session.AuthEventBus
import com.warehouseos.operator.data.session.TokenProvider
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Attaches `Authorization: Bearer <token>` to every request that has a token
 * (task 8), and turns session-level 401 responses into an [AuthEvent.Unauthorized]
 * so the app can force re-login (task 9).
 *
 * Kiosk PIN verification failures (`INVALID_KIOSK_PIN` / `/auth/kiosk/verify-pin`)
 * and expired/invalid `X-Operator-Token` errors (`INVALID_OPERATOR_TOKEN`) must
 * NEVER log out the shared tablet's primary station session (STAB-27).
 */
@Singleton
class AuthInterceptor @Inject constructor(
    private val tokenProvider: TokenProvider,
    private val authEventBus: AuthEventBus,
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()

        val request = if (original.isAuthFree()) {
            original
        } else {
            val token = tokenProvider.currentToken()
            val operatorToken = if (original.shouldSkipOperatorToken()) {
                null
            } else {
                tokenProvider.currentOperatorToken()
            }
            if (token.isNullOrBlank() && operatorToken.isNullOrBlank()) {
                original
            } else {
                original.newBuilder().apply {
                    if (!token.isNullOrBlank()) {
                        header("Authorization", "Bearer $token")
                    }
                    if (!operatorToken.isNullOrBlank()) {
                        header(HEADER_OPERATOR_TOKEN, operatorToken)
                    }
                }.build()
            }
        }

        val response = chain.proceed(request)

        // Sliding session: the server re-issues a fresh token past its half-life
        // and returns it here. Persist it so the worker never has to re-login.
        response.header(HEADER_REFRESHED_TOKEN)?.let { refreshed ->
            if (refreshed.isNotBlank()) tokenProvider.updateToken(refreshed)
        }

        if (response.code == 401 && !original.isAuthFree()) {
            val errorCode = response.peekErrorCode()
            when {
                errorCode == ERROR_INVALID_OPERATOR_TOKEN -> {
                    // فقط توکن کوتاه‌عمر اپراتور کیوسک پاک شود؛ نشست ایستگاه حفظ می‌ماند.
                    tokenProvider.clearKioskOperatorToken()
                }
                errorCode == ERROR_INVALID_KIOSK_PIN -> {
                    // پین اشتباه اپراتور نباید تبلت مشترک را لاگ‌اوت کند.
                }
                original.isKioskPinVerification() && errorCode != ERROR_SESSION_REPLACED -> {
                    // سازگاری عقب‌رو با پاسخ 401 روی مسیر verify-pin (مگر SESSION_REPLACED).
                }
                else -> {
                    authEventBus.emit(AuthEvent.Unauthorized)
                }
            }
        }
        return response
    }

    // POST auth/login carries no token and must never be short-circuited.
    private fun okhttp3.Request.isAuthFree(): Boolean =
        url.encodedPath.endsWith("/auth/login")

    private fun okhttp3.Request.isKioskPinVerification(): Boolean =
        url.encodedPath.endsWith("/auth/kiosk/verify-pin")

    private fun okhttp3.Request.shouldSkipOperatorToken(): Boolean {
        val path = url.encodedPath
        return path.endsWith("/auth/login") ||
            path.endsWith("/auth/logout") ||
            path.endsWith("/auth/kiosk/verify-pin") ||
            path.endsWith("/auth/kiosk/operators")
    }

    private fun Response.peekErrorCode(): String? {
        return runCatching {
            val raw = peekBody(4096).string()
            if (raw.isBlank()) return null
            val obj = errorJson.parseToJsonElement(raw) as? JsonObject
            obj?.get("error")?.jsonPrimitive?.contentOrNull
        }.getOrNull()
    }

    private companion object {
        const val HEADER_REFRESHED_TOKEN = "X-Refreshed-Token"
        const val HEADER_OPERATOR_TOKEN = "X-Operator-Token"
        const val ERROR_INVALID_KIOSK_PIN = "INVALID_KIOSK_PIN"
        const val ERROR_INVALID_OPERATOR_TOKEN = "INVALID_OPERATOR_TOKEN"
        const val ERROR_SESSION_REPLACED = "SESSION_REPLACED"
        val errorJson = Json { ignoreUnknownKeys = true; isLenient = true }
    }
}
