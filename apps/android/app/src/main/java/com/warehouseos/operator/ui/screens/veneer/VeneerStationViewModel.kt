package com.warehouseos.operator.ui.screens.veneer

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ConsumeVeneerRequest
import com.warehouseos.operator.data.remote.dto.PlanVeneerLayoutRequest
import com.warehouseos.operator.data.remote.dto.VeneerColorSummaryDto
import com.warehouseos.operator.data.remote.dto.VeneerLayoutPlanDto
import com.warehouseos.operator.data.remote.dto.VeneerStockItemDto
import com.warehouseos.operator.data.remote.dto.WorkshopOrderSummaryDto
import com.warehouseos.operator.data.remote.safeApiCall
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import javax.inject.Inject

data class VeneerStationUiState(
    val isLoading: Boolean = true,
    val rolls: List<VeneerStockItemDto> = emptyList(),
    val byColor: List<VeneerColorSummaryDto> = emptyList(),
    val totalRemainingMeters: Double = 0.0,
    val totalConsumedMeters: Double = 0.0,
    val orders: List<WorkshopOrderSummaryDto> = emptyList(),
    val selectedRollId: String = "",
    val selectedOrderId: String = "",
    val allowGrainRotation: Boolean = false,
    val activeBedIndex: Int = 0,
    val plan: VeneerLayoutPlanDto? = null,
    val isPlanning: Boolean = false,
    val isConsuming: Boolean = false,
    val isPrinting: Boolean = false,
    val isScanning: Boolean = false,
    val colorQuery: String = "",
    val draftRequestId: String = UUID.randomUUID().toString(),
    val error: String? = null,
    val successMessage: String? = null,
) {
    val selectedRoll: VeneerStockItemDto?
        get() = rolls.firstOrNull { it.id == selectedRollId }

    val filteredRolls: List<VeneerStockItemDto>
        get() {
            val q = colorQuery.trim().lowercase()
            if (q.isBlank()) return rolls
            return rolls.filter {
                it.colorCode.lowercase().contains(q) ||
                    it.name.lowercase().contains(q) ||
                    it.barcode.lowercase().contains(q) ||
                    (it.colorName ?: "").lowercase().contains(q)
            }
        }
}

@HiltViewModel
class VeneerStationViewModel @Inject constructor(
    private val api: ApiService,
    private val labelPrinter: WorkshopLabelPrinter,
) : ViewModel() {

    private val _uiState = MutableStateFlow(VeneerStationUiState())
    val uiState: StateFlow<VeneerStationUiState> = _uiState.asStateFlow()

    private var planJob: Job? = null

    init {
        refreshAll()
    }

    fun refreshAll() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val stockRes = safeApiCall { api.veneerStock() }
            val summaryRes = safeApiCall { api.veneerSummary() }
            val ordersRes = safeApiCall { api.woodOrders() }

            val rolls = (stockRes as? ApiResult.Success)?.data.orEmpty()
            val summary = (summaryRes as? ApiResult.Success)?.data
            val orders = (ordersRes as? ApiResult.Success)?.data
                .orEmpty()
                .filter { it.status !in listOf("COMPLETED", "CANCELLED") }

            _uiState.update { cur ->
                val rollId = cur.selectedRollId.takeIf { id -> rolls.any { it.id == id } }
                    ?: rolls.firstOrNull { it.status != "DEPLETED" }?.id
                    ?: rolls.firstOrNull()?.id.orEmpty()
                val orderId = cur.selectedOrderId.takeIf { id -> orders.any { it.id == id } }
                    ?: orders.firstOrNull()?.id.orEmpty()

                val rollChanged = cur.selectedRollId.isNotBlank() && rollId != cur.selectedRollId
                val orderChanged = cur.selectedOrderId.isNotBlank() && orderId != cur.selectedOrderId
                val loadError = listOf(stockRes, summaryRes, ordersRes).firstNotNullOfOrNull { res ->
                    when (res) {
                        is ApiResult.Unauthorized -> "نشست کاربری منقضی شده است"
                        is ApiResult.ServerError ->
                            if (res.code == 403) "شما مجوز دسترسی به ایستگاه روکش را ندارید" else res.message
                        is ApiResult.NetworkError -> "اتصال به سرور کارگاه برقرار نشد"
                        is ApiResult.Success -> null
                    }
                }
                cur.copy(
                    isLoading = false,
                    rolls = rolls,
                    byColor = summary?.byColor.orEmpty(),
                    totalRemainingMeters = summary?.totals?.totalRemainingMeters ?: 0.0,
                    totalConsumedMeters = summary?.totals?.totalConsumedMeters ?: 0.0,
                    orders = orders,
                    selectedRollId = rollId,
                    selectedOrderId = orderId,
                    plan = if (rollChanged || orderChanged) null else cur.plan,
                    draftRequestId = if (rollChanged || orderChanged) UUID.randomUUID().toString() else cur.draftRequestId,
                    error = loadError,
                )
            }

            if (_uiState.value.selectedRollId.isNotBlank() && _uiState.value.selectedOrderId.isNotBlank()) {
                planLayout()
            }
        }
    }

    fun onColorQueryChange(q: String) = _uiState.update { it.copy(colorQuery = q) }
    fun selectBed(index: Int) = _uiState.update { it.copy(activeBedIndex = index) }
    fun startScanning() = _uiState.update { it.copy(isScanning = true) }
    fun stopScanning() = _uiState.update { it.copy(isScanning = false) }
    fun clearMessages() = _uiState.update { it.copy(error = null, successMessage = null) }

    fun toggleRotation(allow: Boolean) {
        val changed = _uiState.value.allowGrainRotation != allow
        if (!changed) return
        _uiState.update {
            it.copy(
                allowGrainRotation = allow,
                plan = null,
                draftRequestId = UUID.randomUUID().toString(),
            )
        }
        planLayout()
    }

    fun selectRoll(rollId: String) {
        val changed = _uiState.value.selectedRollId != rollId
        if (!changed) return
        _uiState.update {
            it.copy(
                selectedRollId = rollId,
                plan = null,
                draftRequestId = UUID.randomUUID().toString(),
            )
        }
        planLayout()
    }

    fun selectOrder(orderId: String) {
        val changed = _uiState.value.selectedOrderId != orderId
        if (!changed) return
        _uiState.update {
            it.copy(
                selectedOrderId = orderId,
                plan = null,
                draftRequestId = UUID.randomUUID().toString(),
            )
        }
        planLayout()
    }

    fun onBarcodeScanned(code: String) {
        _uiState.update { it.copy(isScanning = false, isPlanning = true, error = null) }
        viewModelScope.launch {
            when (val res = safeApiCall { api.resolveVeneerStock(code) }) {
                is ApiResult.Success -> {
                    val found = res.data
                    _uiState.update { cur ->
                        val nextRolls = listOf(found) + cur.rolls.filterNot { it.id == found.id }
                        val changed = found.id != cur.selectedRollId
                        cur.copy(
                            rolls = nextRolls,
                            selectedRollId = found.id,
                            plan = if (changed) null else cur.plan,
                            draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
                            isPlanning = false,
                            successMessage = "رول ${found.colorCode} (${formatMeters(found.remainingLengthMm)} متر) انتخاب شد",
                        )
                    }
                    planLayout()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isPlanning = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isPlanning = false, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isPlanning = false, error = "نشست منقضی شده است") }
            }
        }
    }

    fun planLayout() {
        val state = _uiState.value
        val rollId = state.selectedRollId
        val orderId = state.selectedOrderId
        val allowRotation = state.allowGrainRotation
        if (rollId.isBlank() || orderId.isBlank()) {
            planJob?.cancel()
            return
        }
        planJob?.cancel()
        _uiState.update { it.copy(isPlanning = true, error = null) }
        planJob = viewModelScope.launch {
            val req = PlanVeneerLayoutRequest(
                veneerStockId = rollId,
                productionOrderId = orderId,
                allowGrainRotation = allowRotation,
            )
            when (val res = safeApiCall { api.planVeneerLayout(req) }) {
                is ApiResult.Success -> _uiState.update { cur ->
                    if (cur.selectedRollId == rollId &&
                        cur.selectedOrderId == orderId &&
                        cur.allowGrainRotation == allowRotation
                    ) {
                        val planChanged = cur.plan != res.data
                        cur.copy(
                            isPlanning = false,
                            plan = res.data,
                            activeBedIndex = 0,
                            draftRequestId = if (planChanged) UUID.randomUUID().toString() else cur.draftRequestId,
                        )
                    } else {
                        cur
                    }
                }
                is ApiResult.ServerError -> _uiState.update { cur ->
                    if (cur.selectedRollId == rollId &&
                        cur.selectedOrderId == orderId &&
                        cur.allowGrainRotation == allowRotation
                    ) {
                        cur.copy(isPlanning = false, plan = null, error = res.message)
                    } else {
                        cur
                    }
                }
                is ApiResult.NetworkError -> _uiState.update { cur ->
                    if (cur.selectedRollId == rollId &&
                        cur.selectedOrderId == orderId &&
                        cur.allowGrainRotation == allowRotation
                    ) {
                        cur.copy(isPlanning = false, error = "خطا در ارتباط با سرور چیدمان")
                    } else {
                        cur
                    }
                }
                ApiResult.Unauthorized -> _uiState.update { cur ->
                    if (cur.selectedRollId == rollId &&
                        cur.selectedOrderId == orderId &&
                        cur.allowGrainRotation == allowRotation
                    ) {
                        cur.copy(isPlanning = false, error = "نشست منقضی شده است")
                    } else {
                        cur
                    }
                }
            }
        }
    }

    fun confirmCutAndConsume() {
        val state = _uiState.value
        if (state.isConsuming) return
        val plan = state.plan ?: return
        val roll = state.selectedRoll ?: return
        if (plan.requiredLengthMm <= 0.0) return

        _uiState.update { it.copy(isConsuming = true, error = null) }
        viewModelScope.launch {
            val req = ConsumeVeneerRequest(
                requestId = state.draftRequestId,
                veneerStockId = roll.id,
                productionOrderId = state.selectedOrderId.takeIf { it.isNotBlank() },
                usedLengthMm = plan.requiredLengthMm,
                usedLeaves = plan.leavesNeeded,
                partsCount = plan.placedPiecesCount,
                netPiecesAreaSqM = plan.netPiecesAreaSqM,
                autoPrintLabel = true,
            )
            when (val res = safeApiCall { api.consumeVeneerStock(req) }) {
                is ApiResult.Success -> {
                    val remaining = formatMeters(res.data.remainingAfterMm)
                    val printSuffix = if (res.data.labelPrinted == true) {
                        " • لیبل متراژ جدید چاپ شد"
                    } else {
                        " • برای چاپ دستی از دکمه پرینت استفاده کنید"
                    }
                    _uiState.update {
                        it.copy(
                            isConsuming = false,
                            draftRequestId = UUID.randomUUID().toString(),
                            successMessage = "مصرف ${formatMeters(res.data.usedLengthMm)} متر ثبت شد • مانده رول: $remaining متر$printSuffix",
                        )
                    }
                    refreshAll()
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isConsuming = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isConsuming = false, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isConsuming = false, error = "نشست منقضی شده است") }
            }
        }
    }

    fun printRollLabel() {
        val rollId = _uiState.value.selectedRollId
        if (rollId.isBlank()) return
        _uiState.update { it.copy(isPrinting = true, error = null) }
        viewModelScope.launch {
            when (val res = labelPrinter.printVeneerRoll(rollId)) {
                is ApiResult.Success -> _uiState.update { it.copy(isPrinting = false, successMessage = res.data) }
                is ApiResult.ServerError -> _uiState.update { it.copy(isPrinting = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isPrinting = false, error = "لیبل‌پرینتر در دسترس نیست") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isPrinting = false, error = "نشست منقضی شده است") }
            }
        }
    }

    companion object {
        fun formatMeters(mm: Double): String =
            String.format(java.util.Locale.US, "%.2f", mm / 1000.0)
    }
}
