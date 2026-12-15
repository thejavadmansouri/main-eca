package com.warehouseos.operator.data.remote.interceptor

import com.warehouseos.operator.data.session.AuthEvent
import com.warehouseos.operator.data.session.AuthEventBus
import com.warehouseos.operator.data.session.TokenProvider
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Attaches `Authorization: Bearer <token>` to every request that has a token
 * (task 8), and turns any 401 response into an [AuthEvent.Unauthorized] so the
 * app can force re-login (task 9). The login endpoint is skipped — it has no
 * token yet and must not be blocked.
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
            val operatorToken = tokenProvider.currentOperatorToken()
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
            authEventBus.emit(AuthEvent.Unauthorized)
        }
        return response
    }

    // POST auth/login carries no token and must never be short-circuited.
    private fun okhttp3.Request.isAuthFree(): Boolean =
        url.encodedPath.endsWith("/auth/login")

    private companion object {
        const val HEADER_REFRESHED_TOKEN = "X-Refreshed-Token"
        const val HEADER_OPERATOR_TOKEN = "X-Operator-Token"
    }
}
