package com.warehouseos.operator.ui.screens.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.notifications.WorkTaskWatcher
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.settings.AppSettings
import com.warehouseos.operator.data.settings.SettingsStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class LoginUiState(
    val username: String = "",
    val password: String = "",
    val serverUrl: String = "",
    val serverUrlError: String? = null,
    val isSubmitting: Boolean = false,
    val error: String? = null,
    val loggedIn: Boolean = false,
) {
    val canSubmit: Boolean
        get() = username.isNotBlank() && password.isNotBlank() && !isSubmitting
}

@HiltViewModel
class LoginViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val settings: AppSettings,
    private val watcher: WorkTaskWatcher,
) : ViewModel() {

    private val _state = MutableStateFlow(LoginUiState(serverUrl = settings.baseUrl()))
    val state: StateFlow<LoginUiState> = _state.asStateFlow()

    fun onUsernameChange(value: String) = _state.update { it.copy(username = value, error = null) }

    fun onPasswordChange(value: String) = _state.update { it.copy(password = value, error = null) }

    /** Persisted immediately so the OkHttp interceptor uses it on the next request. */
    fun onServerUrlChange(value: String) {
        val urlError = SettingsStore.validateBaseUrl(value)
        if (urlError == null) {
            settings.setBaseUrl(value)
        }
        _state.update { it.copy(serverUrl = value, serverUrlError = urlError, error = null) }
    }

    fun login() {
        val current = _state.value
        if (!current.canSubmit) return
        val urlError = SettingsStore.validateBaseUrl(current.serverUrl)
        if (urlError != null) {
            _state.update { it.copy(serverUrlError = urlError, error = urlError) }
            return
        }
        settings.setBaseUrl(current.serverUrl)
        _state.update { it.copy(isSubmitting = true, serverUrlError = null, error = null) }

        viewModelScope.launch {
            when (val result = authRepository.login(current.username, current.password)) {
                is ApiResult.Success -> {
                    // Role gate (task 16): only operator roles may proceed.
                    if (result.data.isAllowedOperator) {
                        // Start ringing for new pick tasks as soon as we're in.
                        watcher.start()
                        _state.update { it.copy(isSubmitting = false, loggedIn = true) }
                    } else {
                        authRepository.logout()
                        _state.update {
                            it.copy(isSubmitting = false, error = "دسترسی غیرمجاز")
                        }
                    }
                }
                ApiResult.Unauthorized ->
                    _state.update {
                        it.copy(isSubmitting = false, error = "نام کاربری یا رمز عبور اشتباه است")
                    }
                is ApiResult.NetworkError ->
                    _state.update {
                        it.copy(
                            isSubmitting = false,
                            error = "اتصال به سرور برقرار نشد. شبکه را بررسی کنید",
                        )
                    }
                is ApiResult.ServerError ->
                    _state.update { it.copy(isSubmitting = false, error = result.message) }
            }
        }
    }
}
