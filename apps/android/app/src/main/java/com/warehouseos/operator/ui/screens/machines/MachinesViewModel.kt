package com.warehouseos.operator.ui.screens.machines

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.dto.MachineDto
import com.warehouseos.operator.data.repository.MachineRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import java.io.File
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class MachinesUiState(
    val isLoading: Boolean = false,
    val isScanning: Boolean = false,
    val error: String? = null,
    val machines: List<MachineDto> = emptyList(),
    /** نتیجهٔ اسکن برچسب/بارکد دستگاه — دیالوگ جزئیات و سرویس */
    val scannedMachine: MachineDto? = null,
    val scanError: String? = null,
    val busyMachineId: String? = null,
    val successMessage: String? = null,
    /** چک‌لیست در حال تیک به تفکیک شناسهٔ برنامهٔ سرویس */
    val checkedStepsByPlan: Map<String, Set<Int>> = emptyMap(),
    /** عکس لحظهٔ سرویس — فایل فشردهٔ آمادهٔ آپلود */
    val runPhotoFile: File? = null,
)

@HiltViewModel
class MachinesViewModel @Inject constructor(
    private val machineRepository: MachineRepository,
    private val photoStore: com.warehouseos.operator.data.photo.PhotoStore,
) : ViewModel() {

    private val _uiState = MutableStateFlow(MachinesUiState())
    val uiState: StateFlow<MachinesUiState> = _uiState.asStateFlow()

    /** فایل دوربین برای عکس لحظهٔ سرویس */
    fun createCaptureFile(): java.io.File = photoStore.createCaptureFile()

    /** عکس خام گرفته‌شده را فشرده و به‌عنوان عکس سرویس نگه می‌دارد */
    fun onServicePhotoCaptured(raw: java.io.File) {
        viewModelScope.launch(kotlinx.coroutines.Dispatchers.IO) {
            val compressed = photoStore.compress(android.net.Uri.fromFile(raw))
            raw.delete()
            _uiState.update { it.copy(runPhotoFile = compressed) }
        }
    }

    init {
        refresh()
    }

    fun refresh() {
        _uiState.update { it.copy(isLoading = true, error = null) }
        viewModelScope.launch {
            when (val result = machineRepository.list()) {
                is ApiResult.Success -> _uiState.update { it.copy(isLoading = false, machines = result.data) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isLoading = false, error = "اتصال به سرور برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isLoading = false, error = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(isLoading = false, error = result.message) }
            }
        }
    }

    fun startScanning() = _uiState.update { it.copy(isScanning = true, scanError = null, scannedMachine = null) }

    fun stopScanning() = _uiState.update { it.copy(isScanning = false, scanError = null) }

    fun onScan(value: String) {
        _uiState.update { it.copy(scanError = null) }
        viewModelScope.launch {
            when (val result = machineRepository.byScan(value)) {
                is ApiResult.Success ->
                    _uiState.update { it.copy(scannedMachine = result.data, isScanning = false) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(scanError = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(scanError = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(scanError = result.message) }
            }
        }
    }

    fun dismissScannedMachine() = _uiState.update {
        it.copy(scannedMachine = null, scanError = null, checkedStepsByPlan = emptyMap(), runPhotoFile = null)
    }

    fun clearMessages() = _uiState.update { it.copy(successMessage = null, error = null) }

    fun toggleStep(planId: String, index: Int) {
        _uiState.update { s ->
            val current = s.checkedStepsByPlan[planId].orEmpty()
            val next = if (index in current) current - index else current + index
            s.copy(checkedStepsByPlan = s.checkedStepsByPlan + (planId to next))
        }
    }

    fun setRunPhoto(file: File?) = _uiState.update { it.copy(runPhotoFile = file) }

    /** ثبت کارکرد دستگاه (ساعت/متر) */
    fun recordUsage(machineId: String, amount: Double) {
        if (amount <= 0.0) {
            _uiState.update { it.copy(error = "مقدار کارکرد باید بزرگ‌تر از صفر باشد") }
            return
        }
        _uiState.update { it.copy(busyMachineId = machineId) }
        viewModelScope.launch {
            when (val result = machineRepository.recordUsage(machineId, amount)) {
                is ApiResult.Success -> {
                    val machine = result.data
                    _uiState.update { s ->
                        s.copy(
                            busyMachineId = null,
                            scannedMachine = s.scannedMachine?.takeIf { it.id != machineId },
                            successMessage = "کارکرد دستگاه ثبت شد: ${machine.currentUsage.toInt()}",
                            machines = s.machines.map { if (it.id == machine.id) machine else it },
                        )
                    }
                }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyMachineId = null, error = "اتصال برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyMachineId = null, error = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyMachineId = null, error = result.message) }
            }
        }
    }

    /**
     * اجرای سرویس دوره‌ای: عکس (اگر گرفته شده) آپلود، سپس سرویس با چک‌لیستِ
     * تیک‌خورده + هزینه + تکنسین ثبت می‌شود.
     */
    fun completeService(machineId: String, planId: String?, cost: Double?, technician: String?, note: String?) {
        _uiState.update { it.copy(busyMachineId = machineId) }
        viewModelScope.launch {
            val photoAssetId = _uiState.value.runPhotoFile?.let { file ->
                when (val up = machineRepository.uploadMachineImage(machineId, file)) {
                    is ApiResult.Success -> up.data
                    else -> null // عکس مرگبار نیست — بدون عکس ثبت می‌شود
                }
            }

            val checked = planId?.let { _uiState.value.checkedStepsByPlan[it] }.orEmpty().toList()
            when (
                val result = machineRepository.completeService(
                    machineId,
                    planId,
                    cost,
                    technician,
                    note,
                    checked,
                    photoAssetId,
                    null,
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update { s ->
                        s.copy(
                            busyMachineId = null,
                            scannedMachine = null,
                            checkedStepsByPlan = emptyMap(),
                            runPhotoFile = null,
                            successMessage = "سرویس ثبت شد — در پروندهٔ دستگاه درج گردید",
                        )
                    }
                    refresh()
                }
                is ApiResult.NetworkError -> _uiState.update { it.copy(busyMachineId = null, error = "اتصال برقرار نشد — سرویس ثبت نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(busyMachineId = null, error = "نشست منقضی شده") }
                is ApiResult.ServerError -> _uiState.update { it.copy(busyMachineId = null, error = result.message) }
            }
        }
    }

    companion object {
        fun statusLabel(status: String): String = when (status) {
            "ACTIVE" -> "فعال"
            "DOWN" -> "خراب"
            "MAINTENANCE" -> "در تعمیر"
            "RETIRED" -> "بازنشسته"
            else -> status
        }

        fun kindLabel(kind: String): String = when (kind) {
            "LUBRICATION" -> "روغن‌کاری"
            "INSPECTION" -> "بازدید"
            "CALIBRATION" -> "کالیبراسیون"
            "PARTS" -> "تعویض قطعه"
            "CLEANING" -> "تمیزکاری"
            else -> "سرویس"
        }

        fun stationLabel(code: String?): String = when (code?.uppercase()) {
            "SAW" -> "برش پانل"
            "EDGE" -> "لبه‌چسبان"
            "CNC" -> "CNC"
            "ASSM" -> "مونتاژ"
            "PACK" -> "بسته‌بندی"
            "PAINT" -> "رنگ"
            "INST" -> "نصب"
            else -> code ?: "—"
        }
    }
}
