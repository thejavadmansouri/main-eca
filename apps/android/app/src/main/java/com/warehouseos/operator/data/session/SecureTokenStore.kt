package com.warehouseos.operator.data.session

import android.content.SharedPreferences
import androidx.core.content.edit
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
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
 * isolated per user on shared tablets) and persists the short-lived kiosk operator state
 * (`X-Operator-Token`, `expiresAtMs`, `operatorSessionExpired`, and operator metadata)
 * strictly scoped to the station `userId` so Android process death / app restart NEVER
 * silently drops PIN enforcement back to the station account (STAB-28 Addendum).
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

    @Volatile
    private var restoredOperatorMeta: ActiveKioskOperatorDto? = null

    private val kioskClearListeners = CopyOnWriteArrayList<() -> Unit>()
    private val kioskExpiredListeners = CopyOnWriteArrayList<() -> Unit>()

    private val _activeUserId = MutableStateFlow(prefs.getString(KEY_USER_ID, null))

    override val activeUserIdFlow: StateFlow<String?> = _activeUserId.asStateFlow()

    init {
        restorePersistedKioskState()
    }

    private fun restorePersistedKioskState() {
        val stationUserId = _activeUserId.value
        val persistedStationUserId = prefs.getString(KEY_KIOSK_STATION_USER_ID, null)
        if (stationUserId.isNullOrBlank() || persistedStationUserId.isNullOrBlank()) {
            return
        }
        if (persistedStationUserId != stationUserId) {
            removePersistedKioskKeys()
            return
        }

        val savedEmpId = prefs.getString(KEY_KIOSK_OP_EMPLOYEE_ID, null)?.takeIf { it.isNotBlank() }
        val savedTok = prefs.getString(KEY_KIOSK_OP_TOKEN, null)?.takeIf { it.isNotBlank() }
        val savedExpMs = prefs.getLong(KEY_KIOSK_OP_EXPIRES_AT, 0L)
        val savedExpiredFlag = prefs.getBoolean(KEY_KIOSK_OP_EXPIRED, false)
        val savedMeta = savedEmpId?.let { empId ->
            ActiveKioskOperatorDto(
                employeeId = empId,
                linkedUserId = prefs.getString(KEY_KIOSK_OP_LINKED_USER_ID, null)?.takeIf { it.isNotBlank() },
                personnelCode = prefs.getString(KEY_KIOSK_OP_PERSONNEL_CODE, "").orEmpty(),
                fullName = prefs.getString(KEY_KIOSK_OP_FULL_NAME, "").orEmpty(),
                jobTitle = prefs.getString(KEY_KIOSK_OP_JOB_TITLE, "").orEmpty(),
                departmentName = prefs.getString(KEY_KIOSK_OP_DEPT_NAME, null)?.takeIf { it.isNotBlank() },
            )
        }

        operatorEmployeeId = savedEmpId
        restoredOperatorMeta = savedMeta

        val now = System.currentTimeMillis()
        when {
            savedExpiredFlag -> {
                operatorToken = null
                operatorTokenExpiresAtMs = 0L
                operatorSessionExpired = true
                if (savedTok != null) {
                    prefs.edit { remove(KEY_KIOSK_OP_TOKEN) }
                }
            }
            savedTok != null && savedExpMs > now -> {
                operatorToken = savedTok
                operatorTokenExpiresAtMs = savedExpMs
                operatorSessionExpired = false
            }
            savedTok != null || savedEmpId != null -> {
                // توکن اپراتور در مدت بسته‌بودن/ری‌استارت برنامه منقضی شده است:
                // قفل الزام پین حفظ می‌شود تا عملیات بعدی بی‌صدا به نام ایستگاه ثبت نگردد.
                operatorToken = null
                operatorTokenExpiresAtMs = 0L
                operatorSessionExpired = true
                prefs.edit {
                    remove(KEY_KIOSK_OP_TOKEN)
                    putLong(KEY_KIOSK_OP_EXPIRES_AT, 0L)
                    putBoolean(KEY_KIOSK_OP_EXPIRED, true)
                }
            }
        }
    }

    private fun removePersistedKioskKeys() {
        prefs.edit {
            remove(KEY_KIOSK_STATION_USER_ID)
            remove(KEY_KIOSK_OP_TOKEN)
            remove(KEY_KIOSK_OP_EXPIRES_AT)
            remove(KEY_KIOSK_OP_EMPLOYEE_ID)
            remove(KEY_KIOSK_OP_EXPIRED)
            remove(KEY_KIOSK_OP_LINKED_USER_ID)
            remove(KEY_KIOSK_OP_PERSONNEL_CODE)
            remove(KEY_KIOSK_OP_FULL_NAME)
            remove(KEY_KIOSK_OP_JOB_TITLE)
            remove(KEY_KIOSK_OP_DEPT_NAME)
        }
    }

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

    fun restoredKioskOperator(): ActiveKioskOperatorDto? = restoredOperatorMeta

    fun restoredKioskExpiresAtMs(): Long = operatorTokenExpiresAtMs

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
        operator: ActiveKioskOperatorDto? = null,
    ) {
        val effectiveEmpId = employeeId ?: operator?.employeeId
        operatorToken = token
        operatorTokenExpiresAtMs = expiresAtMs
        operatorEmployeeId = effectiveEmpId
        operatorSessionExpired = false
        if (operator != null) {
            restoredOperatorMeta = operator
        } else if (effectiveEmpId != null && restoredOperatorMeta?.employeeId != effectiveEmpId) {
            restoredOperatorMeta = ActiveKioskOperatorDto(employeeId = effectiveEmpId)
        }

        val stationUserId = _activeUserId.value
        prefs.edit {
            putString(KEY_KIOSK_STATION_USER_ID, stationUserId)
            putString(KEY_KIOSK_OP_TOKEN, token)
            putLong(KEY_KIOSK_OP_EXPIRES_AT, expiresAtMs)
            putString(KEY_KIOSK_OP_EMPLOYEE_ID, effectiveEmpId)
            putBoolean(KEY_KIOSK_OP_EXPIRED, false)
            val meta = restoredOperatorMeta
            if (meta != null) {
                putString(KEY_KIOSK_OP_LINKED_USER_ID, meta.linkedUserId)
                putString(KEY_KIOSK_OP_PERSONNEL_CODE, meta.personnelCode)
                putString(KEY_KIOSK_OP_FULL_NAME, meta.fullName)
                putString(KEY_KIOSK_OP_JOB_TITLE, meta.jobTitle)
                putString(KEY_KIOSK_OP_DEPT_NAME, meta.departmentName)
            }
        }
    }

    override fun markOperatorTokenExpired() {
        val hadSession = operatorToken != null || operatorEmployeeId != null || operatorSessionExpired
        operatorToken = null
        operatorTokenExpiresAtMs = 0L
        if (hadSession) {
            operatorSessionExpired = true
            prefs.edit {
                remove(KEY_KIOSK_OP_TOKEN)
                putLong(KEY_KIOSK_OP_EXPIRES_AT, 0L)
                putBoolean(KEY_KIOSK_OP_EXPIRED, true)
            }
            kioskExpiredListeners.forEach { runCatching { it() } }
        }
    }

    override fun clearKioskOperatorToken() {
        operatorToken = null
        operatorEmployeeId = null
        operatorTokenExpiresAtMs = 0L
        operatorSessionExpired = false
        restoredOperatorMeta = null
        removePersistedKioskKeys()
        kioskClearListeners.forEach { runCatching { it() } }
    }

    fun saveSession(token: String, user: AuthUser) {
        val prevUserId = _activeUserId.value
        cachedToken = token
        if (prevUserId != user.id) {
            clearKioskOperatorToken()
            PendingHrIdempotencyStore(prefs).clearAll()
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
        PendingHrIdempotencyStore(prefs).clearAll()
        prefs.edit { clear() }
        _activeUserId.value = null
    }

    private companion object {
        const val KEY_TOKEN = "jwt"
        const val KEY_USER_ID = "user_id"
        const val KEY_USERNAME = "username"
        const val KEY_FULL_NAME = "full_name"
        const val KEY_ROLE = "role"
        const val KEY_KIOSK_STATION_USER_ID = "kiosk_station_user_id"
        const val KEY_KIOSK_OP_TOKEN = "kiosk_op_token"
        const val KEY_KIOSK_OP_EXPIRES_AT = "kiosk_op_expires_at"
        const val KEY_KIOSK_OP_EMPLOYEE_ID = "kiosk_op_employee_id"
        const val KEY_KIOSK_OP_EXPIRED = "kiosk_op_expired"
        const val KEY_KIOSK_OP_LINKED_USER_ID = "kiosk_op_linked_user_id"
        const val KEY_KIOSK_OP_PERSONNEL_CODE = "kiosk_op_personnel_code"
        const val KEY_KIOSK_OP_FULL_NAME = "kiosk_op_full_name"
        const val KEY_KIOSK_OP_JOB_TITLE = "kiosk_op_job_title"
        const val KEY_KIOSK_OP_DEPT_NAME = "kiosk_op_dept_name"
    }
}
