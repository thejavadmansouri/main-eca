package com.warehouseos.operator.data.session

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/**
 * Read-only token & active-user source for networking and user-scoped offline stores.
 *
 * Bound to [SecureTokenStore] (encrypted persistent storage) — callers depend only
 * on this interface, so unit tests can drive multi-user / shared-tablet switching cleanly.
 */
interface TokenProvider {
    /** Current bearer token, or null when logged out. */
    fun currentToken(): String?

    /** Currently signed-in user id, or null when logged out (isolates Room caches/outbox). */
    fun currentUserId(): String? = null

    /** Reactive stream of the signed-in user id so Flows re-bind on shared-tablet user switches. */
    val activeUserIdFlow: StateFlow<String?>
        get() = MutableStateFlow(currentUserId())

    /** Optional short-lived signed kiosk operator token (`X-Operator-Token`, DEC-02). */
    fun currentOperatorToken(): String? = null

    /** Clears only the short-lived kiosk operator token without ending the station session. */
    fun clearKioskOperatorToken() {}

    /**
     * Replace the stored bearer token in place, keeping the rest of the session
     * (user id, role, …) untouched.
     */
    fun updateToken(token: String) {}
}
