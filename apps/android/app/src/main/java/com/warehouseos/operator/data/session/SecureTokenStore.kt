package com.warehouseos.operator.data.session

import android.content.SharedPreferences
import androidx.core.content.edit
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.concurrent.CopyOnWriteArrayList
import javax.inject.Inject
import javax.inject.Named
import javax.inject.Singleton

/**
 * Persistent, encrypted session store (Epic 2) — backed by EncryptedSharedPreferences.
 *
 * Also tracks the active [userId] reactively (so Room outbox/task queries stay strictly
 * isolated per user on shared tablets) and an optional in-memory short-lived kiosk
 * operator token (`X-Operator-Token`, DEC-02) cleared on station logout or user switch.
 */
@Singleton
class SecureTokenStore @Inject constructor(
    @Named("securePrefs") private val prefs: SharedPreferences,
) : TokenProvider {

    @Volatile
    private var cachedToken: String? = prefs.getString(KEY_TOKEN, null)

    @Volatile
    private var operatorToken: String? = null

    @Volatile
    private var operatorEmployeeId: String? = null

    @Volatile
    private var operatorTokenExpiresAtMs: Long = 0L

    @Volatile
    private var operatorSessionExpired: Boolean = false

    private val kioskClearListeners = CopyOnWriteArrayList<() -> Unit>()
    private val kioskExpiredListeners = CopyOnWriteArrayList<() -> Unit>()

    private val _activeUserId = MutableStateFlow(prefs.getString(KEY_USER_ID, null))

    override val activeUserIdFlow: StateFlow<String?> = _activeUserId.asStateFlow()

    override fun currentToken(): String? = cachedToken

    override fun currentUserId(): String? = _activeUserId.value

    override fun currentOperatorToken(): String? {
        val tok = operatorToken ?: return null
        if (System.currentTimeMillis() >= operatorTokenExpiresAtMs) {
            markOperatorTokenExpired()
            return null
        }
        return tok
    }

    override fun currentOperatorEmployeeId(): String? {
        if (operatorToken != null && System.currentTimeMillis() >= operatorTokenExpiresAtMs) {
            markOperatorTokenExpired()
            return null
        }
        return if (operatorSessionExpired) null else operatorEmployeeId
    }

    override fun isOperatorTokenExpired(): Boolean {
        if (operatorToken != null && System.currentTimeMillis() >= operatorTokenExpiresAtMs) {
            markOperatorTokenExpired()
        }
        return operatorSessionExpired
    }

    fun addKioskOperatorClearListener(listener: () -> Unit) {
        kioskClearListeners += listener
    }

    fun addKioskOperatorExpiredListener(listener: () -> Unit) {
        kioskExpiredListeners += listener
    }

    fun saveKioskOperatorToken(
        token: String,
        expiresAtMs: Long,
        employeeId: String? = null,
    ) {
        operatorToken = token
        operatorTokenExpiresAtMs = expiresAtMs
        operatorEmployeeId = employeeId
        operatorSessionExpired = false
    }

    override fun markOperatorTokenExpired() {
        val hadSession = operatorToken != null || operatorEmployeeId != null || operatorSessionExpired
        operatorToken = null
        operatorTokenExpiresAtMs = 0L
        if (hadSession) {
            operatorSessionExpired = true
            kioskExpiredListeners.forEach { runCatching { it() } }
        }
    }

    override fun clearKioskOperatorToken() {
        operatorToken = null
        operatorEmployeeId = null
        operatorTokenExpiresAtMs = 0L
        operatorSessionExpired = false
        kioskClearListeners.forEach { runCatching { it() } }
    }

    fun saveSession(token: String, user: AuthUser) {
        val prevUserId = _activeUserId.value
        cachedToken = token
        if (prevUserId != user.id) {
            clearKioskOperatorToken()
        }
        prefs.edit {
            putString(KEY_TOKEN, token)
            putString(KEY_USER_ID, user.id)
            putString(KEY_USERNAME, user.username)
            putString(KEY_FULL_NAME, user.fullName)
            putString(KEY_ROLE, user.role)
        }
        _activeUserId.value = user.id
    }

    /**
     * Swap just the JWT (sliding-session refresh). Keeps the cached user fields
     * — only the token rotated, the identity behind it did not.
     */
    override fun updateToken(token: String) {
        if (token.isBlank() || token == cachedToken) return
        cachedToken = token
        prefs.edit { putString(KEY_TOKEN, token) }
    }

    fun cachedUser(): AuthUser? {
        val id = prefs.getString(KEY_USER_ID, null) ?: return null
        val role = prefs.getString(KEY_ROLE, null) ?: return null
        return AuthUser(
            id = id,
            username = prefs.getString(KEY_USERNAME, "").orEmpty(),
            fullName = prefs.getString(KEY_FULL_NAME, "").orEmpty(),
            role = role,
        )
    }

    fun clear() {
        cachedToken = null
        clearKioskOperatorToken()
        prefs.edit { clear() }
        _activeUserId.value = null
    }

    private companion object {
        const val KEY_TOKEN = "jwt"
        const val KEY_USER_ID = "user_id"
        const val KEY_USERNAME = "username"
        const val KEY_FULL_NAME = "full_name"
        const val KEY_ROLE = "role"
    }
}
