package com.warehouseos.operator.ui.screens.tools

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.WorkshopToolDto
import com.warehouseos.operator.data.repository.ToolRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** حالت صفحهٔ ابزارها — لیست + نتیجهٔ اسکن + دیالوگ ثبت کارکرد. */
data class ToolsUiState(
    val isLoading: Boolean = false,
    val isScanning: Boolean = false,
    val error: String? = null,
    val tools: List<WorkshopToolDto> = emptyList(),
    /** نتیجهٔ اسکن برچسب/بارکد ابزار — دیالوگ جزئیات و عملیات باز می‌کند. */
    val scannedTool: WorkshopToolDto? = null,
    val scanError: String? = null,
    val busyToolId: String? = null,
    /** پیام موفقیت (SnackBar بالا) */
    val successMessage: String? = null,
)

@HiltViewModel
class ToolsViewModel @Inject constructor(
    private val toolRepository: ToolRepository,
) : ViewModel() {

    private val _uiState = MutableStateFlow(ToolsUiState())
    val uiState: StateFlow<ToolsUiState> = _uiState.asStateFlow()

    init {
        refresh()
    }

    fun refresh() {
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            when (val result = toolRepository.list()) {
                is ApiResult.Success ->
                    _uiState.update { it.copy(isLoading = false, tools = result.data) }
                is ApiResult.NetworkError ->
                    _uiState.update { it.copy(isLoading = false, error = "اتصال به سرور برقرار نشد — شبکه را چک کنید") }
                ApiResult.Unauthorized ->
                    _uiState.update { it.copy(isLoading = false, error = "نشست شما منقضی شده — دوباره وارد شوید") }
                is ApiResult.ServerError ->
                    _uiState.update { it.copy(isLoading = false, error = result.message) }
            }
        }
    }

    fun startScanning() = _uiState.update { it.copy(isScanning = true, scanError = null, scannedTool = null) }

    fun stopScanning() = _uiState.update { it.copy(isScanning = false, scanError = null) }

    /** نتیجهٔ اسکن برچسب QR / بارکد ابزار / کد ابزار */
    fun onScan(value: String) {
        _uiState.update { it.copy(scanError = null) }
        viewModelScope.launch {
            when (val result = toolRepository.byScan(value)) {
                is ApiResult.Success ->
                    _uiState.update { it.copy(scannedTool = result.data, isScanning = false, scanError = null) }
                is ApiResult.NetworkError ->
                    _uiState.update { it.copy(scanError = "اتصال به سرور برقرار نشد") }
                ApiResult.Unauthorized ->
                    _uiState.update { it.copy(scanError = "نشست شما منقضی شده") }
                is ApiResult.ServerError ->
                    _uiState.update { it.copy(scanError = result.message) }
            }
        }
    }

    fun dismissScannedTool() = _uiState.update { it.copy(scannedTool = null, scanError = null) }

    fun clearMessages() = _uiState.update { it.copy(successMessage = null, error = null) }

    /** ثبت کارکرد — کنتور فقط جلو می‌رود (سرور هم مقدار منفی را رد می‌کند). */
    fun recordUsage(toolId: String, amount: Double) {
        if (amount <= 0.0) {
            _uiState.update { it.copy(scanError = "مقدار کارکرد باید بزرگ‌تر از صفر باشد") }
            return
        }
        _uiState.update { it.copy(busyToolId = toolId) }
        viewModelScope.launch {
            when (val result = toolRepository.recordUsage(toolId, amount)) {
                is ApiResult.Success -> {
                    val tool = result.data
                    _uiState.update { s ->
                        s.copy(
                            busyToolId = null,
                            scannedTool = s.scannedTool?.takeIf { it.id != toolId },
                            successMessage = "کارکرد ثبت شد — وضعیت: ${statusLabel(tool.status)}",
                            tools = s.tools.map { if (it.id == tool.id) tool else it },
                        )
                    }
                }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyToolId = null, error = "اتصال برقرار نشد — کارکرد ثبت نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyToolId = null, error = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyToolId = null, error = result.message) }
            }
        }
    }

    fun sendToSharpening(toolId: String) {
        _uiState.update { it.copy(busyToolId = toolId) }
        viewModelScope.launch {
            when (val result = toolRepository.sendToSharpening(toolId)) {
                is ApiResult.Success -> {
                    val tool = result.data
                    _uiState.update { s ->
                        s.copy(
                            busyToolId = null,
                            scannedTool = s.scannedTool?.takeIf { it.id != toolId },
                            successMessage = "ابزار به تیزکاری ارسال شد",
                            tools = s.tools.map { if (it.id == tool.id) tool else it },
                        )
                    }
                }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyToolId = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyToolId = null, error = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyToolId = null, error = result.message) }
            }
        }
    }

    companion object {
        fun statusLabel(status: String): String = when (status) {
            "ACTIVE" -> "آماده کار"
            "NEEDS_SHARPENING" -> "تیزکاری الزامی"
            "IN_SHARPENING" -> "در کارگاه تیزکنی"
            "RETIRED" -> "بازنشسته"
            else -> status
        }

        fun unitLabel(unit: String?, toolType: String): String =
            if (unit == "HOURS" || toolType.contains("CNC") || toolType.contains("ROUTER")) "ساعت" else "متر"
    }
}
