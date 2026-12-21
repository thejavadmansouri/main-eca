package com.warehouseos.operator.ui.screens.paint

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.ExposureZero
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Scale
import androidx.compose.material.icons.filled.AutoFixHigh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.remote.dto.PaintWarehouseItemDto
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.workshop.FinishSwatchBanner
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaintStationScreen(
    onBack: () -> Unit,
    viewModel: PaintStationViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    var stockPickerStep by remember { mutableStateOf<PaintStepComponent?>(null) }
    val recipe = state.currentRecipe

    LaunchedEffect(state.successMessage, state.error) {
        state.successMessage?.let {
            snackbar.showSnackbar(it)
            viewModel.clearMessages()
        }
        state.error?.let {
            snackbar.showSnackbar(it)
            viewModel.clearMessages()
        }
    }

    com.warehouseos.operator.ui.components.KioskPinExpiredDialog()

    val paintChecklistData = state.checklistsData
    val paintChecklistTrigger = state.activeChecklistTrigger
    if (paintChecklistData != null && paintChecklistTrigger != null) {
        com.warehouseos.operator.ui.components.ShiftChecklistModalDialog(
            data = paintChecklistData,
            triggerFilter = paintChecklistTrigger,
            isSubmitting = state.isSubmittingChecklist,
            error = state.checklistError,
            onDismiss = viewModel::dismissChecklistModal,
            onSubmit = { templateId, items, note, finalize, _ ->
                viewModel.submitChecklist(templateId, items, note, finalize)
            },
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("ایستگاه رنگ و ترازوی دیجیتال", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            "کسر گرمی از انبار رنگ • پارسنگ ترازو • چاپ لیبل قوطی",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت")
                    }
                },
                actions = {
                    IconButton(onClick = viewModel::refreshAll) {
                        Icon(Icons.Filled.Refresh, contentDescription = "تازه‌سازی")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (state.isLoading && state.orders.isEmpty()) {
            LoadingState("در حال بارگذاری صف سالن رنگ و انبار رنگ…")
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // بنر بصری رنگ انتخابی + آمار وزنی (مبتنی بر وزن/گرم)
                item {
                    com.warehouseos.operator.ui.components.ShiftChecklistCompactBar(
                        data = state.checklistsData,
                        onOpenTrigger = viewModel::openChecklistModal,
                    )
                }
                item {
                    val selectedOrder = state.orders.firstOrNull { it.id == state.selectedOrderId }
                    FinishSwatchBanner(
                        colorCode = state.colorCode,
                        colorName = state.colorCode.ifBlank { "رنگ سفارشی" },
                        finishType = state.coatingType.labelFa,
                        subtitle = selectedOrder?.let { "سفارش ${it.code} • ${it.title}" }
                            ?: "توزین دقیق پایه، هاردنر و تینر با ترازوی دیجیتال",
                        stationBadge = "سالن رنگ (وزنی)",
                        metricPrimaryLabel = "وزن مصرفی این بچ",
                        metricPrimaryValue = "${faNum(state.actualTotalWeightGrams)} گرم",
                        metricSecondaryLabel = if (state.baseStock != null) "مانده رنگ پایه پس از کسر" else "موجودی کل انبار رنگ",
                        metricSecondaryValue = "${faNum(state.remainingStockWeightGrams)} گرم",
                    )
                }

                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("۱. انتخاب سفارش و نوع رنگ", fontWeight = FontWeight.Bold, fontSize = 13.sp)

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                state.orders.forEach { ord ->
                                    val sel = ord.id == state.selectedOrderId
                                    FilterChip(
                                        selected = sel,
                                        onClick = { viewModel.selectOrder(ord.id) },
                                        label = {
                                            Text(
                                                "${ord.code} • ${ord.title}",
                                                fontSize = 11.sp,
                                                fontWeight = if (sel) FontWeight.Bold else FontWeight.Normal,
                                            )
                                        },
                                    )
                                }
                            }

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                CoatingType.entries.forEach { type ->
                                    val sel = type == state.coatingType
                                    FilterChip(
                                        selected = sel,
                                        onClick = { viewModel.selectCoatingType(type) },
                                        label = { Text(type.labelFa, fontSize = 11.sp) },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = Color(0xFFEC4899).copy(alpha = 0.14f),
                                            selectedLabelColor = Color(0xFFBE185D),
                                        ),
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = state.colorCode,
                                onValueChange = viewModel::onColorCodeChange,
                                label = { Text("کد رنگ / فام") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(
                                    value = state.areaInput,
                                    onValueChange = viewModel::onAreaChange,
                                    label = { Text("مساحت (m²)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = state.coatsInput,
                                    onValueChange = viewModel::onCoatsChange,
                                    label = { Text("تعداد دست پاشش") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedTextField(
                                    value = state.scaleEndpoint,
                                    onValueChange = viewModel::onScaleEndpointChange,
                                    label = { Text("ترازوی شبکه (IP:Port)") },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedButton(
                                    onClick = viewModel::tareScale,
                                    enabled = state.readingStep == null,
                                ) {
                                    Icon(Icons.Filled.ExposureZero, null, Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("پارسنگ", fontSize = 11.sp)
                                }
                            }
                            if (state.tareBaselineGrams > 0.0) {
                                Text(
                                    "وزن ظرف پارسنگ‌شده: ${faNum(state.tareBaselineGrams.roundToInt())} گرم",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.primary,
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }
                    }
                }

                if (recipe.isAdjustedByActualBase) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = Color(0xFFFF9500).copy(alpha = 0.14f),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(12.dp),
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        "رنگ پایه از مقدار فرمول بیشتر/کمتر است",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                    )
                                    Text(
                                        "پیشنهاد اصلاحی: هاردنر ${faNum(recipe.adjustedHardenerGrams)}g • تینر ${faNum(recipe.adjustedThinnerGrams)}g",
                                        fontSize = 11.sp,
                                    )
                                }
                                TextButton(onClick = viewModel::applyAdjustedRatioFromBase) {
                                    Icon(Icons.Filled.AutoFixHigh, null, Modifier.size(16.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text("اعمال نسبت", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                }

                item {
                    IngredientWeighCard(
                        title = "۱. رنگ پایه (Base)",
                        targetGrams = recipe.baseGrams,
                        value = state.actualBaseInput,
                        selectedStock = state.baseStock,
                        isReading = state.readingStep == PaintStepComponent.BASE,
                        onValueChange = { viewModel.onComponentWeightChange(PaintStepComponent.BASE, it) },
                        onReadScale = { viewModel.readScaleForStep(PaintStepComponent.BASE) },
                        onOpenStockPicker = { stockPickerStep = PaintStepComponent.BASE },
                    )
                }

                item {
                    IngredientWeighCard(
                        title = "۲. هاردنر / خشک‌کن (Hardener)",
                        targetGrams = recipe.adjustedHardenerGrams,
                        value = state.actualHardenerInput,
                        selectedStock = state.hardenerStock,
                        isReading = state.readingStep == PaintStepComponent.HARDENER,
                        onValueChange = { viewModel.onComponentWeightChange(PaintStepComponent.HARDENER, it) },
                        onReadScale = { viewModel.readScaleForStep(PaintStepComponent.HARDENER) },
                        onOpenStockPicker = { stockPickerStep = PaintStepComponent.HARDENER },
                    )
                }

                item {
                    IngredientWeighCard(
                        title = "۳. تینر / حلال (Thinner)",
                        targetGrams = recipe.adjustedThinnerGrams,
                        value = state.actualThinnerInput,
                        selectedStock = state.thinnerStock,
                        isReading = state.readingStep == PaintStepComponent.THINNER,
                        onValueChange = { viewModel.onComponentWeightChange(PaintStepComponent.THINNER, it) },
                        onReadScale = { viewModel.readScaleForStep(PaintStepComponent.THINNER) },
                        onOpenStockPicker = { stockPickerStep = PaintStepComponent.THINNER },
                    )
                }

                item {
                    PrimaryButton(
                        text = if (state.isSubmitting) "در حال ثبت و چاپ…" else "ثبت بچ رنگ و چاپ لیبل قوطی",
                        onClick = viewModel::submitBatchAndPrintLabel,
                        enabled = !state.isSubmitting,
                        loading = state.isSubmitting,
                        icon = Icons.Filled.Scale,
                    )
                }

                if (state.recentBatches.isNotEmpty()) {
                    item {
                        Text(
                            "آخرین بچ‌های ثبت‌شده (${faNum(state.recentBatches.size)})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                    }
                    items(state.recentBatches, key = { it.id }) { batch ->
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(12.dp),
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        "${batch.batchNumber} • ${batch.colorCode}",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                    )
                                    val w = (batch.actualWeightGrams ?: (batch.baseWeightGrams + batch.hardenerWeightGrams + batch.thinnerWeightGrams)).roundToInt()
                                    Text(
                                        "${batch.productionOrder?.code.orEmpty()} • ${faNum(w)} گرم • خشک‌کن ${faNum(batch.curingMinutes)} دقیقه",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                IconButton(
                                    onClick = { viewModel.reprintBatchLabel(batch.id) },
                                    enabled = state.printingBatchId != batch.id,
                                ) {
                                    Icon(
                                        Icons.Filled.Print,
                                        contentDescription = "چاپ مجدد لیبل قوطی",
                                        tint = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    stockPickerStep?.let { step ->
        PaintStockPickerDialog(
            items = state.inventory,
            onDismiss = { stockPickerStep = null },
            onSelect = { item, loc ->
                stockPickerStep = null
                viewModel.selectStock(step, SelectedPaintStock(item, loc))
            },
            onClear = {
                stockPickerStep = null
                viewModel.selectStock(step, null)
            },
        )
    }
}

@Composable
private fun IngredientWeighCard(
    title: String,
    targetGrams: Int,
    value: String,
    selectedStock: SelectedPaintStock?,
    isReading: Boolean,
    onValueChange: (String) -> Unit,
    onReadScale: () -> Unit,
    onOpenStockPicker: () -> Unit,
) {
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, fontWeight = FontWeight.Bold, fontSize = 13.sp, modifier = Modifier.weight(1f))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                ) {
                    Text(
                        "هدف: ${faNum(targetGrams)} گرم",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }

            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    value = value,
                    onValueChange = onValueChange,
                    label = { Text("وزن واقعی (گرم)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.weight(1f),
                )
                OutlinedButton(
                    onClick = onReadScale,
                    enabled = !isReading,
                ) {
                    Icon(Icons.Filled.Scale, null, Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(if (isReading) "…" else "از ترازو", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }

            OutlinedButton(
                onClick = onOpenStockPicker,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Filled.Inventory2, null, Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    selectedStock?.let {
                        "${it.item.name} • ${it.location.locationCode} (موجودی ${faNum(it.location.quantity)}g)"
                    } ?: "انتخاب کالا از انبار رنگ برای کسر خودکار (اختیاری)",
                    fontSize = 11.sp,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun PaintStockPickerDialog(
    items: List<PaintWarehouseItemDto>,
    onDismiss: () -> Unit,
    onSelect: (PaintWarehouseItemDto, com.warehouseos.operator.data.remote.dto.PaintWarehouseLocationDto) -> Unit,
    onClear: () -> Unit,
) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("انتخاب از انبار رنگ (کسر گرمی)", fontSize = 15.sp, fontWeight = FontWeight.Bold) },
        text = {
            if (items.isEmpty()) {
                Text("کالای موجودی در انبار ثبت نشده است.", fontSize = 12.sp)
            } else {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    items.forEach { item ->
                        item.locations.forEach { loc ->
                            OutlinedButton(
                                onClick = { onSelect(item, loc) },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(item.name, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                    Text(
                                        "${loc.warehouseName} / ${loc.locationCode} • موجودی: ${faNum(loc.quantity)} ${item.unit}",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onClear) { Text("بدون اتصال انبار") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("بستن") }
        },
    )
}
