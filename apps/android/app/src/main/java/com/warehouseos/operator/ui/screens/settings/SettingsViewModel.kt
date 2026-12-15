package com.warehouseos.operator.ui.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.BuildConfig
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.settings.SettingsStore
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SettingsUiState(
    val baseUrl: String = "",
    val baseUrlError: String? = null,
    val isTesting: Boolean = false,
    val testResult: String? = null,
    val testOk: Boolean? = null,
    val savedMessage: String? = null,
    val printerHostPort: String = "",
    val directSocketPrint: Boolean = false,
    val scaleEndpoint: String = "",
    val isTestingPrinter: Boolean = false,
    val printerTestResult: String? = null,
    val printerTestOk: Boolean? = null,
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val settings: SettingsStore,
    private val authRepository: AuthRepository,
    private val api: ApiService,
    private val labelPrinter: WorkshopLabelPrinter,
) : ViewModel() {

    private val _uiState = MutableStateFlow(
        SettingsUiState(
            baseUrl = settings.baseUrl(),
            printerHostPort = settings.printerHostPort(),
            directSocketPrint = settings.directSocketPrint(),
            scaleEndpoint = settings.scaleEndpoint(),
        ),
    )
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    val username: String get() = authRepository.cachedUser()?.username.orEmpty()
    val role: String get() = authRepository.cachedUser()?.role.orEmpty()
    val versionName: String get() = BuildConfig.VERSION_NAME

    fun onBaseUrlChange(value: String) {
        _uiState.update {
            it.copy(
                baseUrl = value,
                baseUrlError = null,
                savedMessage = null,
                testResult = null,
                testOk = null,
            )
        }
    }

    fun onPrinterHostPortChange(value: String) {
        _uiState.update {
            it.copy(
                printerHostPort = value,
                savedMessage = null,
                printerTestResult = null,
                printerTestOk = null,
            )
        }
    }

    fun onDirectSocketPrintChange(enabled: Boolean) {
        _uiState.update {
            it.copy(
                directSocketPrint = enabled,
                savedMessage = null,
                printerTestResult = null,
                printerTestOk = null,
            )
        }
    }

    fun onScaleEndpointChange(value: String) {
        _uiState.update { it.copy(scaleEndpoint = value, savedMessage = null) }
    }

    fun save() {
        val current = _uiState.value
        val urlError = SettingsStore.validateBaseUrl(current.baseUrl)
        if (urlError != null) {
            _uiState.update { it.copy(baseUrlError = urlError, savedMessage = null) }
            return
        }
        settings.setBaseUrl(current.baseUrl)
        settings.setPrinterHostPort(current.printerHostPort)
        settings.setDirectSocketPrint(current.directSocketPrint)
        settings.setScaleEndpoint(current.scaleEndpoint)
        _uiState.update {
            it.copy(
                savedMessage = "تنظیمات سرور و تجهیزات کارگاه ذخیره شد",
                baseUrl = settings.baseUrl(),
                baseUrlError = null,
                printerHostPort = settings.printerHostPort(),
                directSocketPrint = settings.directSocketPrint(),
                scaleEndpoint = settings.scaleEndpoint(),
            )
        }
    }

    /**
     * Pings /me through the interceptor (which uses the saved URL). Any HTTP
     * response — even 401 — means the server is reachable; only a network failure
     * means it isn't. Save first so the test targets the intended URL.
     */
    fun testConnection() {
        val rawUrl = _uiState.value.baseUrl
        val urlError = SettingsStore.validateBaseUrl(rawUrl)
        if (urlError != null) {
            _uiState.update {
                it.copy(baseUrlError = urlError, isTesting = false, testResult = null, testOk = null)
            }
            return
        }
        settings.setBaseUrl(rawUrl)
        _uiState.update {
            it.copy(
                baseUrl = settings.baseUrl(),
                baseUrlError = null,
                isTesting = true,
                testResult = null,
                testOk = null,
            )
        }
        viewModelScope.launch {
            val (ok, message) = when (safeApiCall { api.me() }) {
                is ApiResult.Success -> true to "اتصال برقرار است"
                ApiResult.Unauthorized -> true to "سرور در دسترس است (نیاز به ورود مجدد)"
                is ApiResult.ServerError -> true to "سرور پاسخ داد"
                is ApiResult.NetworkError -> false to "اتصال ناموفق. آدرس و شبکه را بررسی کنید"
            }
            _uiState.update { it.copy(isTesting = false, testOk = ok, testResult = message) }
        }
    }

    fun testLabelPrinter() {
        val current = _uiState.value
        settings.setPrinterHostPort(current.printerHostPort)
        settings.setDirectSocketPrint(current.directSocketPrint)
        _uiState.update {
            it.copy(
                printerHostPort = settings.printerHostPort(),
                directSocketPrint = settings.directSocketPrint(),
                isTestingPrinter = true,
                printerTestResult = null,
                printerTestOk = null,
            )
        }
        viewModelScope.launch {
            val (ok, message) = when (val res = labelPrinter.printTestLabel()) {
                is ApiResult.Success -> true to res.data
                is ApiResult.ServerError -> false to res.message
                is ApiResult.NetworkError -> false to "عدم دسترسی به لیبل‌پرینتر شبکه — IP و پورت ۹۱۰۰ را بررسی کنید"
                ApiResult.Unauthorized -> false to "نیاز به ورود مجدد"
            }
            _uiState.update {
                it.copy(
                    isTestingPrinter = false,
                    printerTestOk = ok,
                    printerTestResult = message,
                )
            }
        }
    }
}
