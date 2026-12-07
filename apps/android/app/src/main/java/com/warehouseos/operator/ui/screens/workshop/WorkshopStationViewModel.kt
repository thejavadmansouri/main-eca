package com.warehouseos.operator.ui.screens.workshop

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject
import kotlin.math.roundToInt

data class WorkshopStationUiState(
    val isLoading: Boolean = true,
    val workstations: List<WorkstationDto> = emptyList(),
    val selectedStationCode: String = "PAINT",
    val stationInfo: WorkstationDto? = null,
    val orders: List<StationOrderDto> = emptyList(),
    val operators: List<WorkshopOperatorDto> = emptyList(),
    val currentUserId: String = "",
    val currentUserName: String = "",
    val currentUserRole: String = "STAFF",
    val busyKey: String? = null,
    val isScanning: Boolean = false,
    val error: String? = null,
    val successMessage: String? = null,
) {
    val isManager: Boolean
        get() = currentUserRole == "ADMIN" || currentUserRole == "MANAGER"

    fun canManageOrderCollaboration(order: StationOrderDto): Boolean {
        if (isManager) return true
        if (stationInfo?.assignedUserId == currentUserId && currentUserId.isNotBlank()) return true
        return order.collaborators.any {
            it.userId == currentUserId && it.role == "LEAD" && it.status == "ACTIVE"
        }
    }
}

@HiltViewModel
class WorkshopStationViewModel @Inject constructor(
    private val repository: WorkshopCollaborationRepository,
    authRepository: AuthRepository,
    private val labelPrinter: com.warehouseos.operator.data.printer.WorkshopLabelPrinter,
) : ViewModel() {

    private val currentUser = authRepository.cachedUser()

    private val _uiState = MutableStateFlow(
        WorkshopStationUiState(
            currentUserId = currentUser?.id.orEmpty(),
            currentUserName = currentUser?.fullName?.takeIf { it.isNotBlank() } ?: currentUser?.username.orEmpty(),
            currentUserRole = currentUser?.role ?: "STAFF",
        ),
    )
    val uiState: StateFlow<WorkshopStationUiState> = _uiState.asStateFlow()

    init {
        loadInitial()
    }

    private fun loadInitial() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val operatorsResult = repository.operators()
            val operators = (operatorsResult as? ApiResult.Success)?.data.orEmpty()

            when (val wsResult = repository.workstations()) {
                is ApiResult.Success -> {
                    val activeStations = wsResult.data.filter { it.isActive }.ifEmpty { defaultFallbackStations() }
                    val myAssigned = activeStations.firstOrNull {
                        !it.assignedUserId.isNullOrBlank() && it.assignedUserId == _uiState.value.currentUserId
                    }
                    val initialCode = myAssigned?.code
                        ?: activeStations.firstOrNull { it.code == "PAINT" }?.code
                        ?: activeStations.first().code

                    _uiState.update {
                        it.copy(
                            workstations = activeStations,
                            operators = operators,
                            selectedStationCode = initialCode,
                        )
                    }
                    loadQueue(initialCode)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isLoading = false, error = "اتصال به سرور کارگاه برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isLoading = false, error = wsResult.message)
                }
            }
        }
    }

    fun selectStation(stationCode: String) {
        if (_uiState.value.selectedStationCode == stationCode && !_uiState.value.isLoading) return
        _uiState.update { it.copy(selectedStationCode = stationCode) }
        viewModelScope.launch { loadQueue(stationCode) }
    }

    fun refresh() {
        viewModelScope.launch { loadQueue(_uiState.value.selectedStationCode) }
    }

    private suspend fun loadQueue(stationCode: String) {
        _uiState.update { it.copy(isLoading = true, error = null) }
        when (val q = repository.stationQueue(stationCode)) {
            is ApiResult.Success -> {
                val fallbackInfo = _uiState.value.workstations.firstOrNull {
                    WorkshopCollaborationRepository.normalizeCode(it.code) ==
                        WorkshopCollaborationRepository.normalizeCode(stationCode)
                }
                _uiState.update {
                    it.copy(
                        isLoading = false,
                        stationInfo = q.data.station ?: fallbackInfo,
                        orders = q.data.orders,
                        error = null,
                    )
                }
            }
            is ApiResult.NetworkError -> _uiState.update {
                it.copy(isLoading = false, error = "ارتباط با شبکه کارگاه قطع است")
            }
            ApiResult.Unauthorized -> _uiState.update {
                it.copy(isLoading = false, error = "نشست کاربری منقضی شده است")
            }
            is ApiResult.ServerError -> _uiState.update {
                it.copy(isLoading = false, error = q.message)
            }
        }
    }

    fun startScanning() = _uiState.update { it.copy(isScanning = true) }
    fun stopScanning() = _uiState.update { it.copy(isScanning = false) }

    fun clearMessages() = _uiState.update { it.copy(error = null, successMessage = null) }

    /** اسکن بارکد سفارش یا قطعه → پیوستن فوری کاربر به عنوان همکار در ایستگاه فعلی */
    fun onBarcodeScanned(barcode: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(isScanning = false, busyKey = "scan") }
        viewModelScope.launch {
            when (val res = repository.joinByScan(barcode, stationCode)) {
                is ApiResult.Success -> {
                    val code = res.data.order?.code.orEmpty()
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            successMessage = "مشارکت شما روی سفارش $code در ایستگاه ${stationLabel(stationCode)} ثبت شد",
                        )
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** پیوستن خودِ اپراتور به سفارش («من هم کمک می‌کنم») */
    fun joinSelf(orderId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "join:$orderId") }
        viewModelScope.launch {
            when (val res = repository.joinSelf(orderId, stationCode)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "همکاری شما در این سفارش آغاز شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** افزودن همکار کمکی توسط مسئول ایستگاه یا مدیر */
    fun addHelper(orderId: String, helperUserId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "helper:$orderId") }
        viewModelScope.launch {
            when (val res = repository.addHelper(orderId, stationCode, helperUserId)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "همکار کمکی به تیم سفارش اضافه شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** پایان همکاری یک نفر و ثبت دقایق کارکرد واقعی */
    fun finishCollaboration(collaborationId: String) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "finish:$collaborationId") }
        viewModelScope.launch {
            when (val res = repository.finishCollaboration(collaborationId)) {
                is ApiResult.Success -> {
                    val mins = res.data.finished?.accumulatedMinutes?.roundToInt() ?: 0
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "پایان همکاری ثبت شد ($mins دقیقه کارکرد)")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** ذخیرهٔ درصد سهم همکاران فعال روی سفارش */
    fun saveShares(orderId: String, shares: List<CollaboratorShareItem>) {
        val stationCode = _uiState.value.selectedStationCode
        _uiState.update { it.copy(busyKey = "shares:$orderId") }
        viewModelScope.launch {
            when (val res = repository.updateShares(orderId, stationCode, shares)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(busyKey = null, successMessage = "درصد سهم همکاران ذخیره شد")
                    }
                    loadQueue(stationCode)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** تحویل قطعه به ایستگاه بعدی (هم برای مسئول اصلی و هم برای همکار کمکی کار می‌کند) */
    fun handoverPiece(order: StationOrderDto, part: StationPartDto, pieceIndex: Int) {
        val fromStation = _uiState.value.selectedStationCode
        val toStation = WorkshopCollaborationRepository.nextStationFor(order, fromStation)
        _uiState.update { it.copy(busyKey = "piece:${part.id}:$pieceIndex") }
        viewModelScope.launch {
            when (val res = repository.handoverPiece(order.id, part.id, pieceIndex, fromStation, toStation)) {
                is ApiResult.Success -> {
                    _uiState.update {
                        it.copy(
                            busyKey = null,
                            successMessage = "${part.partName} (قطعه $pieceIndex) به ${stationLabel(toStation)} تحویل شد",
                        )
                    }
                    loadQueue(fromStation)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyKey = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyKey = null, error = "نشست منقضی شده است") }
            }
        }
    }

    /** چاپ ۱ تپ لیبل بارکد و مشخصات قطعه روی لیبل‌پرینتر شبکه کارگاه */
    fun printPieceLabel(part: StationPartDto, pieceIndex: Int) {
        _uiState.update { it.copy(busyKey = "print:${part.id}:$pieceIndex") }
        viewModelScope.launch {
            when (val res = labelPrinter.printPartPiece(part.id, pieceIndex)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(busyKey = null, successMessage = res.data)
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyKey = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(busyKey = null, error = "اتصال به لیبل‌پرینتر شبکه برقرار نشد")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(busyKey = null, error = "نشست کاربری منقضی شده است")
                }
            }
        }
    }

    companion object {
        fun stationLabel(code: String?): String = when (code?.trim()?.uppercase()) {
            "SAW", "CUTTING" -> "برش ورق"
            "EDGE", "EDGE_BANDING" -> "نوار لبه"
            "CNC", "CNC_DRILLING" -> "سی‌ان‌سی"
            "SANDING", "SAND" -> "زیرکار و سنباده"
            "PAINT", "FINISHING" -> "سالن رنگ"
            "VACUUM" -> "روکش و پرس وکیوم"
            "ASSM", "ASSEMBLY" -> "مونتاژ"
            "QC_PACK", "PACKING" -> "کنترل و بسته‌بندی"
            "INST", "INSTALLATION" -> "اعزام و نصب"
            else -> code ?: "ایستگاه"
        }

        /** محاسبهٔ پیش‌تنظیم تقسیم درصد بین همکاران فعال (مثلاً مساوی یا ۷۰٪ مسئول و بقیه کمکی‌ها) */
        fun buildPresetShares(
            activeCollaborators: List<StationCollaboratorDto>,
            leadWeightPercent: Int?,
        ): List<CollaboratorShareItem> {
            if (activeCollaborators.isEmpty()) return emptyList()
            if (activeCollaborators.size == 1) {
                return listOf(CollaboratorShareItem(activeCollaborators.first().userId, 100.0))
            }
            if (leadWeightPercent == null) {
                val base = (10000 / activeCollaborators.size) / 100.0
                return activeCollaborators.mapIndexed { index, col ->
                    val pct = if (index == activeCollaborators.lastIndex) {
                        ((100.0 - base * (activeCollaborators.size - 1)) * 100.0).roundToInt() / 100.0
                    } else {
                        base
                    }
                    CollaboratorShareItem(col.userId, pct)
                }
            }
            val lead = activeCollaborators.firstOrNull { it.role == "LEAD" } ?: activeCollaborators.first()
            val helpers = activeCollaborators.filter { it.userId != lead.userId }
            val clampedLead = leadWeightPercent.coerceIn(10, 90).toDouble()
            val remaining = 100.0 - clampedLead
            val perHelper = ((remaining / helpers.size) * 100.0).roundToInt() / 100.0
            val result = mutableListOf(CollaboratorShareItem(lead.userId, clampedLead))
            helpers.forEachIndexed { index, h ->
                val pct = if (index == helpers.lastIndex) {
                    ((remaining - perHelper * (helpers.size - 1)) * 100.0).roundToInt() / 100.0
                } else {
                    perHelper
                }
                result.add(CollaboratorShareItem(h.userId, pct))
            }
            return result
        }

        private fun defaultFallbackStations() = listOf(
            WorkstationDto(code = "PAINT", name = "سالن رنگ"),
            WorkstationDto(code = "VACUUM", name = "روکش و پرس وکیوم"),
            WorkstationDto(code = "SAW", name = "برش ورق"),
            WorkstationDto(code = "EDGE", name = "نوار لبه"),
            WorkstationDto(code = "CNC", name = "سی‌ان‌سی"),
            WorkstationDto(code = "ASSM", name = "مونتاژ"),
            WorkstationDto(code = "QC_PACK", name = "کنترل و بسته‌بندی"),
        )
    }
}
