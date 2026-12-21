package com.warehouseos.operator.ui.screens.paint

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreatePaintBatchRequest
import com.warehouseos.operator.data.remote.dto.PaintBatchDto
import com.warehouseos.operator.data.remote.dto.PaintWarehouseItemDto
import com.warehouseos.operator.data.remote.dto.PaintWarehouseLocationDto
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.WorkshopOrderSummaryDto
import com.warehouseos.operator.data.remote.safeApiCall
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ShiftChecklistRepository
import com.warehouseos.operator.data.scale.NetworkScaleClient
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID
import javax.inject.Inject
import kotlin.math.max
import kotlin.math.round
import kotlin.math.roundToInt

enum class CoatingType(
    val apiValue: String,
    val labelFa: String,
    val gramsPerSqMPerCoat: Double,
    val hardenerRatio: Double,
    val thinnerRatio: Double,
    val curingMinutes: Int,
    val potLifeMinutes: Int,
) {
    POLYURETHANE("POLYURETHANE", "پلی‌اورتان (۲ به ۱)", 110.0, 0.5, 0.25, 240, 180),
    POLYESTER("POLYESTER", "پلی‌استر پولیشی", 180.0, 0.04, 0.15, 120, 35),
    SEALER_CLEAR("SEALER_CLEAR", "سیلر زیرسازی", 130.0, 0.0, 0.6, 60, 360),
    STAIN("STAIN", "شاپان / آستر چوب", 40.0, 0.0, 1.5, 45, 480),
}

enum class PaintStepComponent { BASE, HARDENER, THINNER }

data class PaintOrderOption(
    val id: String,
    val code: String,
    val title: String,
    val defaultAreaSqM: Double,
    val inPaintQueue: Boolean,
)

data class CalculatedPaintRecipe(
    val baseGrams: Int,
    val hardenerGrams: Int,
    val thinnerGrams: Int,
    val adjustedHardenerGrams: Int,
    val adjustedThinnerGrams: Int,
    val isAdjustedByActualBase: Boolean,
    val curingMinutes: Int,
    val potLifeMinutes: Int,
)

data class SelectedPaintStock(
    val item: PaintWarehouseItemDto,
    val location: PaintWarehouseLocationDto,
)

data class PaintStationUiState(
    val isLoading: Boolean = true,
    val orders: List<PaintOrderOption> = emptyList(),
    val selectedOrderId: String = "",
    val coatingType: CoatingType = CoatingType.POLYURETHANE,
    val colorCode: String = "RAL 7035 طوسی مات",
    val areaInput: String = "10",
    val coatsInput: String = "2",
    val scaleEndpoint: String = "",
    val lastScaleSource: String = "MANUAL",
    val lastScaleRaw: String? = null,
    val lastScaleStable: Boolean = true,
    val tareBaselineGrams: Double = 0.0,
    val actualBaseInput: String = "",
    val actualHardenerInput: String = "",
    val actualThinnerInput: String = "",
    val inventory: List<PaintWarehouseItemDto> = emptyList(),
    val baseStock: SelectedPaintStock? = null,
    val hardenerStock: SelectedPaintStock? = null,
    val thinnerStock: SelectedPaintStock? = null,
    val recentBatches: List<PaintBatchDto> = emptyList(),
    val readingStep: PaintStepComponent? = null,
    val isSubmitting: Boolean = false,
    val printingBatchId: String? = null,
    val draftRequestId: String = UUID.randomUUID().toString(),
    val error: String? = null,
    val successMessage: String? = null,
    val checklistsData: MyActiveShiftChecklistsResponseDto? = null,
    val activeChecklistTrigger: String? = null,
    val isSubmittingChecklist: Boolean = false,
    val checklistError: String? = null,
) {
    val currentRecipe: CalculatedPaintRecipe
        get() {
            val area = WorkshopLabelPrinter.parseNormalizedDouble(areaInput)?.coerceAtLeast(0.1) ?: 10.0
            val coats = WorkshopLabelPrinter.parseNormalizedInt(coatsInput)?.coerceIn(1, 8) ?: 2
            val actualBase = WorkshopLabelPrinter.parseNormalizedDouble(actualBaseInput)
            return PaintStationViewModel.calculateRecipe(coatingType, area, coats, actualBase)
        }

    /** مجموع وزن مصرفی (گرم) این بچ بر اساس مقادیر واقعی ترازو/ورودی */
    val actualTotalWeightGrams: Int
        get() {
            val rec = currentRecipe
            val b = WorkshopLabelPrinter.parseNormalizedDouble(actualBaseInput) ?: rec.baseGrams.toDouble()
            val h = WorkshopLabelPrinter.parseNormalizedDouble(actualHardenerInput) ?: rec.adjustedHardenerGrams.toDouble()
            val t = WorkshopLabelPrinter.parseNormalizedDouble(actualThinnerInput) ?: rec.adjustedThinnerGrams.toDouble()
            return (b + h + t).roundToInt().coerceAtLeast(0)
        }

    /** مانده وزنی (گرم) از قفسه انتخابی رنگ پایه پس از کسر این بچ (یا کل موجودی انبار رنگ) */
    val remainingStockWeightGrams: Int
        get() {
            val b = (WorkshopLabelPrinter.parseNormalizedDouble(actualBaseInput) ?: currentRecipe.baseGrams.toDouble()).roundToInt()
            val selectedQty = baseStock?.location?.quantity
            return if (selectedQty != null) {
                (selectedQty - b).coerceAtLeast(0)
            } else {
                inventory.sumOf { it.totalQuantityGrams.coerceAtLeast(0) }
            }
        }
}

@HiltViewModel
class PaintStationViewModel private constructor(
    private val api: ApiService,
    private val scaleClient: NetworkScaleClient,
    private val labelPrinter: WorkshopLabelPrinter,
    private val settings: WorkshopHardwareSettings,
    private val shiftChecklistRepository: ShiftChecklistRepository?,
    authRepository: AuthRepository,
    @Suppress("UNUSED_PARAMETER") forTest: Boolean,
) : ViewModel() {

    @Inject
    constructor(
        api: ApiService,
        scaleClient: NetworkScaleClient,
        labelPrinter: WorkshopLabelPrinter,
        settings: WorkshopHardwareSettings,
        shiftChecklistRepository: ShiftChecklistRepository,
        authRepository: AuthRepository,
    ) : this(api, scaleClient, labelPrinter, settings, shiftChecklistRepository, authRepository, false)

    internal constructor(
        api: ApiService,
        scaleClient: NetworkScaleClient,
        labelPrinter: WorkshopLabelPrinter,
        settings: WorkshopHardwareSettings,
        authRepository: AuthRepository,
    ) : this(api, scaleClient, labelPrinter, settings, null, authRepository, true)

    private val operatorName =
        authRepository.cachedUser()?.fullName?.takeIf { it.isNotBlank() }
            ?: authRepository.cachedUser()?.username
            ?: "اپراتور سالن رنگ"

    private val _uiState = MutableStateFlow(
        PaintStationUiState(scaleEndpoint = settings.scaleEndpoint()),
    )
    val uiState: StateFlow<PaintStationUiState> = _uiState.asStateFlow()

    init {
        refreshAll()
        refreshShiftChecklists(autoPromptStart = true)
    }

    fun refreshShiftChecklists(autoPromptStart: Boolean = false) {
        val repo = shiftChecklistRepository ?: return
        viewModelScope.launch {
            when (
                val res = repo.fetchMyActive(
                    stationCode = "PAINT",
                    deviceType = "STATION_TABLET",
                )
            ) {
                is ApiResult.Success -> {
                    val data = res.data
                    val shouldOpenStart = autoPromptStart &&
                        data.summary.pendingStart > 0 &&
                        repo.shouldAutoPrompt(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = "PAINT",
                            trigger = "SHIFT_START",
                        )
                    if (shouldOpenStart) {
                        repo.markAutoPrompted(
                            workDate = data.workDate,
                            actorKey = data.actor.actorKey,
                            stationCode = "PAINT",
                            trigger = "SHIFT_START",
                        )
                    }
                    _uiState.update {
                        it.copy(
                            checklistsData = data,
                            activeChecklistTrigger = if (shouldOpenStart && it.activeChecklistTrigger == null) {
                                "SHIFT_START"
                            } else {
                                it.activeChecklistTrigger
                            },
                        )
                    }
                }
                else -> Unit
            }
        }
    }

    fun openChecklistModal(trigger: String) {
        _uiState.update { it.copy(activeChecklistTrigger = trigger, checklistError = null) }
    }

    fun dismissChecklistModal() {
        _uiState.update { it.copy(activeChecklistTrigger = null, checklistError = null) }
    }

    fun submitChecklist(
        templateId: String,
        items: List<SubmitShiftChecklistItemRequestDto>,
        note: String?,
        finalize: Boolean,
    ) {
        val repo = shiftChecklistRepository ?: return
        viewModelScope.launch {
            _uiState.update { it.copy(isSubmittingChecklist = true, checklistError = null) }
            val workDate = _uiState.value.checklistsData?.workDate
            when (
                val res = repo.submitChecklist(
                    templateId = templateId,
                    body = SubmitShiftChecklistRequestDto(
                        workDate = workDate,
                        stationCode = "PAINT",
                        deviceType = "STATION_TABLET",
                        note = note,
                        finalize = finalize,
                        items = items,
                    ),
                )
            ) {
                is ApiResult.Success -> {
                    _uiState.update { it.copy(isSubmittingChecklist = false, checklistError = null) }
                    val refreshed = repo.fetchMyActive(
                        stationCode = "PAINT",
                        deviceType = "STATION_TABLET",
                    )
                    if (refreshed is ApiResult.Success) {
                        _uiState.update { it.copy(checklistsData = refreshed.data) }
                        if (finalize) {
                            val trigger = _uiState.value.activeChecklistTrigger
                            val stillPending = when (trigger) {
                                "SHIFT_START" -> refreshed.data.summary.pendingStart > 0
                                "SHIFT_END" -> refreshed.data.summary.pendingEnd > 0
                                else -> false
                            }
                            if (!stillPending) dismissChecklistModal()
                        }
                    } else if (finalize) {
                        dismissChecklistModal()
                    }
                }
                is ApiResult.ServerError -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = res.message)
                }
                is ApiResult.NetworkError -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = "اتصال به سرور برقرار نشد.")
                }
                ApiResult.Unauthorized -> _uiState.update {
                    it.copy(isSubmittingChecklist = false, checklistError = "نشست منقضی شده است.")
                }
            }
        }
    }

    fun refreshAll() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }

            val queueRes = safeApiCall { api.stationQueue("PAINT") }
            val allOrdersRes = safeApiCall { api.woodOrders() }
            val invRes = safeApiCall { api.paintInventory() }
            val batchesRes = safeApiCall { api.paintBatches() }

            val queueOrders: List<StationOrderDto> =
                (queueRes as? ApiResult.Success)?.data?.orders.orEmpty()
            val generalOrders: List<WorkshopOrderSummaryDto> =
                (allOrdersRes as? ApiResult.Success)?.data.orEmpty()

            val combined = buildList {
                val seen = mutableSetOf<String>()
                queueOrders.forEach { o ->
                    seen.add(o.id)
                    val totalSqM = o.cuttingListItems.sumOf { p ->
                        (p.lengthMm * p.widthMm * p.quantity.coerceAtLeast(1)) / 1_000_000.0
                    }
                    add(
                        PaintOrderOption(
                            id = o.id,
                            code = o.code,
                            title = o.projectTitle?.takeIf { it.isNotBlank() } ?: o.customerName.orEmpty().ifBlank { "سفارش کارگاه" },
                            defaultAreaSqM = if (totalSqM > 0.1) (round(totalSqM * 10.0) / 10.0) else 10.0,
                            inPaintQueue = true,
                        ),
                    )
                }
                generalOrders
                    .filter { it.id !in seen && it.status !in listOf("COMPLETED", "CANCELLED") }
                    .forEach { o ->
                        add(
                            PaintOrderOption(
                                id = o.id,
                                code = o.code,
                                title = o.projectTitle?.takeIf { it.isNotBlank() } ?: o.customerName.orEmpty().ifBlank { "سفارش تولید" },
                                defaultAreaSqM = 10.0,
                                inPaintQueue = false,
                            ),
                        )
                    }
            }

            val currentSelected = _uiState.value.selectedOrderId.takeIf { id -> combined.any { it.id == id } }
                ?: combined.firstOrNull()?.id.orEmpty()
            val selectedOpt = combined.firstOrNull { it.id == currentSelected }

            _uiState.update { cur ->
                val isInitialOrder = cur.selectedOrderId.isBlank() && selectedOpt != null
                val nextArea = if (isInitialOrder) {
                    selectedOpt!!.defaultAreaSqM.toString()
                } else {
                    cur.areaInput
                }
                val orderChanged = currentSelected != cur.selectedOrderId && cur.selectedOrderId.isNotBlank()
                val loadError = listOf(queueRes, allOrdersRes, invRes, batchesRes).firstNotNullOfOrNull { res ->
                    when (res) {
                        is ApiResult.Unauthorized -> "نشست کاربری منقضی شده است"
                        is ApiResult.ServerError ->
                            if (res.code == 403) "شما مجوز دسترسی به ایستگاه رنگ را ندارید" else res.message
                        is ApiResult.NetworkError -> "اتصال به سرور کارگاه برقرار نشد"
                        is ApiResult.Success -> null
                    }
                }
                val nextState = cur.copy(
                    isLoading = false,
                    orders = combined,
                    selectedOrderId = currentSelected,
                    areaInput = nextArea,
                    inventory = (invRes as? ApiResult.Success)?.data.orEmpty(),
                    recentBatches = (batchesRes as? ApiResult.Success)?.data?.take(12).orEmpty(),
                    draftRequestId = if (orderChanged) UUID.randomUUID().toString() else cur.draftRequestId,
                    error = loadError,
                )
                syncDraftWeightsWithRecipe(nextState, resetManual = cur.actualBaseInput.isBlank())
            }
        }
    }

    fun selectOrder(orderId: String) {
        val opt = _uiState.value.orders.firstOrNull { it.id == orderId } ?: return
        _uiState.update { cur ->
            val changed = orderId != cur.selectedOrderId
            val next = cur.copy(
                selectedOrderId = orderId,
                areaInput = opt.defaultAreaSqM.toString(),
                draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
            )
            syncDraftWeightsWithRecipe(next, resetManual = true)
        }
    }

    fun selectCoatingType(type: CoatingType) {
        _uiState.update { cur ->
            val changed = type != cur.coatingType
            val next = cur.copy(
                coatingType = type,
                draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
            )
            syncDraftWeightsWithRecipe(next, resetManual = true)
        }
    }

    fun onColorCodeChange(v: String) = _uiState.update { cur ->
        if (v == cur.colorCode) cur else cur.copy(colorCode = v, draftRequestId = UUID.randomUUID().toString())
    }

    fun onAreaChange(v: String) {
        _uiState.update { cur ->
            val changed = v != cur.areaInput
            val next = cur.copy(
                areaInput = v,
                draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
            )
            syncDraftWeightsWithRecipe(next, resetManual = true)
        }
    }

    fun onCoatsChange(v: String) {
        _uiState.update { cur ->
            val changed = v != cur.coatsInput
            val next = cur.copy(
                coatsInput = v,
                draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
            )
            syncDraftWeightsWithRecipe(next, resetManual = true)
        }
    }

    fun onScaleEndpointChange(v: String) {
        settings.setScaleEndpoint(v)
        _uiState.update { it.copy(scaleEndpoint = v) }
    }

    fun onComponentWeightChange(step: PaintStepComponent, raw: String) {
        val clean = WorkshopLabelPrinter.normalizeNumberInput(raw)
        _uiState.update { cur ->
            val changed = when (step) {
                PaintStepComponent.BASE -> clean != cur.actualBaseInput
                PaintStepComponent.HARDENER -> clean != cur.actualHardenerInput
                PaintStepComponent.THINNER -> clean != cur.actualThinnerInput
            }
            val nextId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId
            when (step) {
                PaintStepComponent.BASE -> cur.copy(actualBaseInput = clean, lastScaleSource = "MANUAL", draftRequestId = nextId)
                PaintStepComponent.HARDENER -> cur.copy(actualHardenerInput = clean, lastScaleSource = "MANUAL", draftRequestId = nextId)
                PaintStepComponent.THINNER -> cur.copy(actualThinnerInput = clean, lastScaleSource = "MANUAL", draftRequestId = nextId)
            }
        }
    }

    fun applyAdjustedRatioFromBase() {
        _uiState.update { cur ->
            val rec = cur.currentRecipe
            val nextHardener = rec.adjustedHardenerGrams.toString()
            val nextThinner = rec.adjustedThinnerGrams.toString()
            val changed = nextHardener != cur.actualHardenerInput || nextThinner != cur.actualThinnerInput
            cur.copy(
                actualHardenerInput = nextHardener,
                actualThinnerInput = nextThinner,
                draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
                successMessage = "نسبت هاردنر و تینر بر اساس وزن واقعی پایه تنظیم شد",
            )
        }
    }

    fun selectStock(step: PaintStepComponent, stock: SelectedPaintStock?) {
        _uiState.update { cur ->
            val changed = when (step) {
                PaintStepComponent.BASE -> stock != cur.baseStock
                PaintStepComponent.HARDENER -> stock != cur.hardenerStock
                PaintStepComponent.THINNER -> stock != cur.thinnerStock
            }
            val nextId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId
            when (step) {
                PaintStepComponent.BASE -> cur.copy(baseStock = stock, draftRequestId = nextId)
                PaintStepComponent.HARDENER -> cur.copy(hardenerStock = stock, draftRequestId = nextId)
                PaintStepComponent.THINNER -> cur.copy(thinnerStock = stock, draftRequestId = nextId)
            }
        }
    }

    /** صفر کردن ترازو (پارسنگ / Tare) از روی وزن فعلی ترازو شبکه */
    fun tareScale() {
        viewModelScope.launch {
            _uiState.update { it.copy(readingStep = PaintStepComponent.BASE, error = null) }
            when (val res = scaleClient.readWeight(_uiState.value.scaleEndpoint)) {
                is ApiResult.Success -> _uiState.update {
                    it.copy(
                        readingStep = null,
                        tareBaselineGrams = res.data.weightGrams,
                        lastScaleRaw = res.data.raw,
                        successMessage = "پارسنگ (Tare) روی ${res.data.weightGrams.roundToInt()} گرم صفر شد",
                    )
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(readingStep = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(readingStep = null, error = "ارتباط با ترازو برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(readingStep = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun readScaleForStep(step: PaintStepComponent) {
        viewModelScope.launch {
            _uiState.update { it.copy(readingStep = step, error = null) }
            when (val res = scaleClient.readWeight(_uiState.value.scaleEndpoint)) {
                is ApiResult.Success -> {
                    val net = netAfterTare(res.data.weightGrams, _uiState.value.tareBaselineGrams)
                    val rounded = net.roundToInt().toString()
                    _uiState.update { cur ->
                        val changed = when (step) {
                            PaintStepComponent.BASE -> rounded != cur.actualBaseInput
                            PaintStepComponent.HARDENER -> rounded != cur.actualHardenerInput
                            PaintStepComponent.THINNER -> rounded != cur.actualThinnerInput
                        }
                        val updated = when (step) {
                            PaintStepComponent.BASE -> cur.copy(actualBaseInput = rounded)
                            PaintStepComponent.HARDENER -> cur.copy(actualHardenerInput = rounded)
                            PaintStepComponent.THINNER -> cur.copy(actualThinnerInput = rounded)
                        }
                        updated.copy(
                            readingStep = null,
                            lastScaleSource = res.data.source,
                            lastScaleRaw = res.data.raw,
                            lastScaleStable = res.data.stable,
                            draftRequestId = if (changed) UUID.randomUUID().toString() else cur.draftRequestId,
                            successMessage = "وزن خالص ${rounded} گرم از ترازو خوانده شد",
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(readingStep = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(readingStep = null, error = "ترازوی دیجیتال شبکه پاسخ نداد — عدد را دستی وارد کنید") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(readingStep = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun submitBatchAndPrintLabel() {
        val state = _uiState.value
        if (state.isSubmitting) return
        if (state.selectedOrderId.isBlank()) {
            _uiState.update { it.copy(error = "ابتدا سفارش مقصد را انتخاب کنید") }
            return
        }
        val recipe = state.currentRecipe
        val actualBase = WorkshopLabelPrinter.parseNormalizedDouble(state.actualBaseInput) ?: recipe.baseGrams.toDouble()
        val actualHardener = WorkshopLabelPrinter.parseNormalizedDouble(state.actualHardenerInput) ?: recipe.adjustedHardenerGrams.toDouble()
        val actualThinner = WorkshopLabelPrinter.parseNormalizedDouble(state.actualThinnerInput) ?: recipe.adjustedThinnerGrams.toDouble()
        val actualTotal = actualBase + actualHardener + actualThinner

        val req = CreatePaintBatchRequest(
            requestId = state.draftRequestId,
            productionOrderId = state.selectedOrderId,
            warehouseId = state.baseStock?.location?.warehouseId
                ?: state.hardenerStock?.location?.warehouseId
                ?: state.thinnerStock?.location?.warehouseId,
            coatingType = state.coatingType.apiValue,
            colorCode = state.colorCode.ifBlank { "رنگ سفارشی" },
            surfaceAreaSqM = WorkshopLabelPrinter.parseNormalizedDouble(state.areaInput)?.coerceAtLeast(0.1) ?: 10.0,
            coatsCount = WorkshopLabelPrinter.parseNormalizedInt(state.coatsInput)?.coerceIn(1, 8) ?: 2,
            baseWeightGrams = recipe.baseGrams.toDouble(),
            hardenerWeightGrams = recipe.hardenerGrams.toDouble(),
            thinnerWeightGrams = recipe.thinnerGrams.toDouble(),
            actualWeightGrams = actualTotal,
            actualBaseGrams = actualBase,
            actualHardenerGrams = actualHardener,
            actualThinnerGrams = actualThinner,
            scaleSource = state.lastScaleSource,
            potLifeMinutes = recipe.potLifeMinutes,
            curingMinutes = recipe.curingMinutes,
            baseProductId = state.baseStock?.item?.id,
            baseLocationId = state.baseStock?.location?.locationId,
            baseLotId = state.baseStock?.item?.lots?.firstOrNull()?.id,
            hardenerProductId = state.hardenerStock?.item?.id,
            hardenerLocationId = state.hardenerStock?.location?.locationId,
            hardenerLotId = state.hardenerStock?.item?.lots?.firstOrNull()?.id,
            thinnerProductId = state.thinnerStock?.item?.id,
            thinnerLocationId = state.thinnerStock?.location?.locationId,
            thinnerLotId = state.thinnerStock?.item?.lots?.firstOrNull()?.id,
            operatorName = operatorName,
            autoPrintLabel = true,
        )

        _uiState.update { it.copy(isSubmitting = true, error = null) }
        viewModelScope.launch {
            when (val res = safeApiCall { api.createPaintBatch(req) }) {
                is ApiResult.Success -> {
                    val created = res.data
                    val msg = if (created.labelPrinted == true) {
                        "بچ ${created.batchNumber} ثبت و لیبل قوطی به‌صورت خودکار چاپ شد"
                    } else {
                        when (labelPrinter.printPaintBatch(created.id)) {
                            is ApiResult.Success -> "بچ ${created.batchNumber} ثبت و لیبل قوطی چاپ شد"
                            else -> "بچ ${created.batchNumber} با موفقیت ثبت شد (لیبل چاپ نشد: پرینتر تنظیم یا روشن نیست)"
                        }
                    }
                    _uiState.update { cur ->
                        cur.copy(
                            isSubmitting = false,
                            recentBatches = listOf(created) + cur.recentBatches.filterNot { it.id == created.id }.take(11),
                            draftRequestId = UUID.randomUUID().toString(),
                            successMessage = msg,
                        )
                    }
                }
                is ApiResult.ServerError -> _uiState.update { it.copy(isSubmitting = false, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(isSubmitting = false, error = "اتصال به سرور برقرار نشد") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(isSubmitting = false, error = "نشست منقضی شده است") }
            }
        }
    }

    fun reprintBatchLabel(batchId: String) {
        _uiState.update { it.copy(printingBatchId = batchId, error = null) }
        viewModelScope.launch {
            when (val res = labelPrinter.printPaintBatch(batchId)) {
                is ApiResult.Success -> _uiState.update { it.copy(printingBatchId = null, successMessage = res.data) }
                is ApiResult.ServerError -> _uiState.update { it.copy(printingBatchId = null, error = res.message) }
                is ApiResult.NetworkError -> _uiState.update { it.copy(printingBatchId = null, error = "لیبل‌پرینتر در دسترس نیست") }
                ApiResult.Unauthorized -> _uiState.update { it.copy(printingBatchId = null, error = "نشست منقضی شده است") }
            }
        }
    }

    fun clearMessages() = _uiState.update { it.copy(error = null, successMessage = null) }

    private fun syncDraftWeightsWithRecipe(state: PaintStationUiState, resetManual: Boolean): PaintStationUiState {
        if (!resetManual) return state
        val rec = state.currentRecipe
        return state.copy(
            actualBaseInput = rec.baseGrams.toString(),
            actualHardenerInput = rec.hardenerGrams.toString(),
            actualThinnerInput = rec.thinnerGrams.toString(),
        )
    }

    companion object {
        fun netAfterTare(grossGrams: Double, tareGrams: Double): Double =
            max(0.0, round((grossGrams - tareGrams) * 10.0) / 10.0)

        fun calculateRecipe(
            coatingType: CoatingType,
            surfaceAreaSqM: Double,
            coatsCount: Int,
            actualBaseGrams: Double? = null,
        ): CalculatedPaintRecipe {
            val safeArea = surfaceAreaSqM.coerceAtLeast(0.01)
            val safeCoats = coatsCount.coerceAtLeast(1)
            val base = (safeArea * coatingType.gramsPerSqMPerCoat * safeCoats).roundToInt()
            val hardener = (base * coatingType.hardenerRatio).roundToInt()
            val thinner = (base * coatingType.thinnerRatio).roundToInt()

            val effectiveBase = actualBaseGrams?.takeIf { it.isFinite() && it > 0.0 } ?: base.toDouble()
            val adjHardener = (effectiveBase * coatingType.hardenerRatio).roundToInt()
            val adjThinner = (effectiveBase * coatingType.thinnerRatio).roundToInt()
            val adjusted = actualBaseGrams != null && actualBaseGrams > 0.0 && actualBaseGrams.roundToInt() != base

            return CalculatedPaintRecipe(
                baseGrams = base,
                hardenerGrams = hardener,
                thinnerGrams = thinner,
                adjustedHardenerGrams = adjHardener,
                adjustedThinnerGrams = adjThinner,
                isAdjustedByActualBase = adjusted,
                curingMinutes = coatingType.curingMinutes,
                potLifeMinutes = coatingType.potLifeMinutes,
            )
        }
    }
}
