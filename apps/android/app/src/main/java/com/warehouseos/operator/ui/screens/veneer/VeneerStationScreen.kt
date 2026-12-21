package com.warehouseos.operator.ui.screens.veneer

import android.Manifest
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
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
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.warehouseos.operator.data.remote.dto.VeneerPressBedDto
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.scan.BarcodeScanner
import com.warehouseos.operator.ui.screens.workshop.FinishSwatchBanner
import kotlin.math.roundToInt

private val PART_COLORS = listOf(
    Color(0xFF0EA5E9),
    Color(0xFF10B981),
    Color(0xFFF59E0B),
    Color(0xFFEC4899),
    Color(0xFF8B5CF6),
    Color(0xFF14B8A6),
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun VeneerStationScreen(
    onBack: () -> Unit,
    viewModel: VeneerStationViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val haptic = LocalHapticFeedback.current
    val camPerm = rememberPermissionState(Manifest.permission.CAMERA)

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

    val veneerChecklistData = state.checklistsData
    val veneerChecklistTrigger = state.activeChecklistTrigger
    if (veneerChecklistData != null && veneerChecklistTrigger != null) {
        com.warehouseos.operator.ui.components.ShiftChecklistModalDialog(
            data = veneerChecklistData,
            triggerFilter = veneerChecklistTrigger,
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
                        Text("انبار روکش و چیدمان ممبران", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            "موجود کل: ${faNum(state.totalRemainingMeters.toString())} م • مصرف‌شده: ${faNum(state.totalConsumedMeters.toString())} م",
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
                    IconButton(onClick = {
                        if (!camPerm.status.isGranted) camPerm.launchPermissionRequest()
                        viewModel.startScanning()
                    }) {
                        Icon(Icons.Filled.QrCodeScanner, contentDescription = "اسکن رول روکش")
                    }
                    IconButton(onClick = viewModel::refreshAll) {
                        Icon(Icons.Filled.Refresh, contentDescription = "تازه‌سازی")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (state.isScanning) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
            ) {
                if (camPerm.status.isGranted) {
                    BarcodeScanner(
                        onBarcodeDetected = { code ->
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            viewModel.onBarcodeScanned(code)
                        },
                        modifier = Modifier.fillMaxSize(),
                    )
                } else {
                    Column(
                        modifier = Modifier.fillMaxSize().padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Center,
                    ) {
                        Text("برای اسکن بارکد رول روکش دسترسی دوربین لازم است.")
                        Spacer(Modifier.height(12.dp))
                        PrimaryButton("اعطای دسترسی", onClick = { camPerm.launchPermissionRequest() })
                    }
                }
                IconButton(
                    onClick = viewModel::stopScanning,
                    modifier = Modifier.align(Alignment.TopEnd).padding(16.dp),
                ) {
                    Icon(Icons.Filled.Close, contentDescription = "بستن", tint = Color.White)
                }
            }
        } else if (state.isLoading && state.rolls.isEmpty()) {
            LoadingState("در حال دریافت موجودی رول‌های انبار روکش…")
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                // بنر گرافیکی رنگ رول انتخاب‌شده (فقط بر اساس متراژ — بدون وزن)
                item {
                    com.warehouseos.operator.ui.components.ShiftChecklistCompactBar(
                        data = state.checklistsData,
                        onOpenTrigger = viewModel::openChecklistModal,
                    )
                }
                state.selectedRoll?.let { roll ->
                    item {
                        val consumedOnRollMm = (roll.initialLengthMm - roll.remainingLengthMm).coerceAtLeast(0.0)
                        FinishSwatchBanner(
                            colorCode = roll.colorCode,
                            colorName = roll.colorName ?: roll.name,
                            finishType = roll.finishType ?: roll.stockKind,
                            subtitle = "رول ${roll.barcode} • عرض ${faNum(roll.widthMm.roundToInt())} mm • قفسه: ${roll.shelfLocation ?: "انبار روکش"}",
                            stationBadge = "روکش / ممبران (متراژ)",
                            metricPrimaryLabel = "مصرف‌شده از این رول",
                            metricPrimaryValue = "${faNum(VeneerStationViewModel.formatMeters(consumedOnRollMm))} متر",
                            metricSecondaryLabel = "مانده رول",
                            metricSecondaryValue = "${faNum(VeneerStationViewModel.formatMeters(roll.remainingLengthMm))} متر",
                        )
                    }
                }

                // جستجو و انتخاب رول روکش + خلاصه رنگ‌ها
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Filled.Layers, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                                Spacer(Modifier.width(6.dp))
                                Text("۱. انتخاب رول روکش / ممبران وکیوم (فقط متراژ)", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                            }
                            OutlinedTextField(
                                value = state.colorQuery,
                                onValueChange = viewModel::onColorQueryChange,
                                label = { Text("فیلتر کد رنگ، نام یا بارکد") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                state.filteredRolls.forEach { roll ->
                                    val sel = roll.id == state.selectedRollId
                                    FilterChip(
                                        selected = sel,
                                        onClick = { viewModel.selectRoll(roll.id) },
                                        label = {
                                            Text(
                                                "${roll.colorCode} (${faNum(VeneerStationViewModel.formatMeters(roll.remainingLengthMm))}م • ${faNum(roll.widthMm.roundToInt())}mm)",
                                                fontSize = 11.sp,
                                                fontWeight = if (sel) FontWeight.Bold else FontWeight.Normal,
                                            )
                                        },
                                        colors = FilterChipDefaults.filterChipColors(
                                            selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                                            selectedLabelColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                        ),
                                    )
                                }
                            }
                            state.selectedRoll?.let { roll ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(
                                        "رول انتخابی: ${roll.name} (${roll.barcode}) • قفسه: ${roll.shelfLocation ?: "انبار روکش"}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.weight(1f),
                                    )
                                    IconButton(
                                        onClick = viewModel::printRollLabel,
                                        enabled = !state.isPrinting,
                                    ) {
                                        Icon(Icons.Filled.Print, contentDescription = "چاپ لیبل متراژ جدید رول", tint = MaterialTheme.colorScheme.primary)
                                    }
                                }
                            }
                        }
                    }
                }

                // انتخاب سفارش تولید
                item {
                    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("۲. انتخاب سفارش برای چیدمان روی رول", fontWeight = FontWeight.Bold, fontSize = 13.sp)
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
                                                "${ord.code} • ${ord.projectTitle ?: ord.customerName ?: "سفارش"}",
                                                fontSize = 11.sp,
                                            )
                                        },
                                    )
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(
                                    "اجازه چرخش قطعات روی رول (در صورت نداشتن راه‌رگ)",
                                    fontSize = 11.sp,
                                    modifier = Modifier.weight(1f),
                                )
                                Switch(
                                    checked = state.allowGrainRotation,
                                    onCheckedChange = viewModel::toggleRotation,
                                )
                            }
                        }
                    }
                }

                // نقشه بصری و آمار چیدمان
                state.plan?.let { plan ->
                    item {
                        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            "برش موردنیاز رول: ${faNum(plan.requiredMeters.toString())} متر",
                                            fontWeight = FontWeight.Black,
                                            fontSize = 15.sp,
                                            color = if (plan.isEnoughInRoll) Color(0xFF0EA5E9) else MaterialTheme.colorScheme.error,
                                        )
                                        Text(
                                            "${faNum(plan.placedPiecesCount)} قطعه در ${faNum(plan.bedsCount)} میز پرس • پرت: ${faNum(plan.wastePercent.toString())}٪",
                                            fontSize = 11.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    OutlinedButton(onClick = viewModel::planLayout, enabled = !state.isPlanning) {
                                        Text(if (state.isPlanning) "…" else "محاسبه", fontSize = 11.sp)
                                    }
                                }

                                if (!plan.isEnoughInRoll) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.errorContainer,
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Text(
                                            "موجودی این رول ${faNum(VeneerStationViewModel.formatMeters(plan.shortageMm))} متر کم دارد!" +
                                                (plan.sameColorAlternatives.firstOrNull()?.let {
                                                    " رول جایگزین: ${it.barcode} (${faNum(VeneerStationViewModel.formatMeters(it.remainingLengthMm))}م)"
                                                } ?: ""),
                                            color = MaterialTheme.colorScheme.onErrorContainer,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            modifier = Modifier.padding(10.dp),
                                        )
                                    }
                                }

                                if (plan.beds.size > 1) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .horizontalScroll(rememberScrollState()),
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        plan.beds.forEachIndexed { idx, bed ->
                                            FilterChip(
                                                selected = idx == state.activeBedIndex,
                                                onClick = { viewModel.selectBed(idx) },
                                                label = {
                                                    Text(
                                                        "میز ${faNum(bed.bedIndex)} (${faNum(VeneerStationViewModel.formatMeters(bed.usedLengthMm))}م)",
                                                        fontSize = 11.sp,
                                                    )
                                                },
                                            )
                                        }
                                    }
                                }

                                val activeBed = plan.beds.getOrNull(state.activeBedIndex) ?: plan.beds.firstOrNull()
                                activeBed?.let { bed ->
                                    RollBedDiagram(bed = bed)
                                    bed.placements.forEachIndexed { idx, pl ->
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .background(
                                                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                                                    RoundedCornerShape(8.dp),
                                                )
                                                .padding(horizontal = 10.dp, vertical = 6.dp),
                                        ) {
                                            Box(
                                                Modifier
                                                    .size(10.dp)
                                                    .background(PART_COLORS[idx % PART_COLORS.size], RoundedCornerShape(3.dp)),
                                            )
                                            Spacer(Modifier.width(8.dp))
                                            Text(
                                                "${pl.partName} (#${faNum(pl.pieceIndex)}): ${faNum(pl.rawLengthMm.roundToInt())}×${faNum(pl.rawWidthMm.roundToInt())}" +
                                                    if (pl.rotated) " ↻ (چرخیده)" else "",
                                                fontSize = 11.sp,
                                                fontWeight = FontWeight.SemiBold,
                                                modifier = Modifier.weight(1f),
                                            )
                                            Text(
                                                "X:${faNum(pl.xMm.roundToInt())} Y:${faNum(pl.yInBedMm.roundToInt())}",
                                                fontSize = 10.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }

                                PrimaryButton(
                                    text = if (state.isConsuming) "در حال ثبت و چاپ لیبل…" else "تأیید برش و کسر ${faNum(plan.requiredMeters.toString())} متر از رول",
                                    onClick = viewModel::confirmCutAndConsume,
                                    enabled = plan.isEnoughInRoll && !state.isConsuming,
                                    loading = state.isConsuming,
                                    icon = Icons.Filled.ContentCut,
                                )
                                OutlinedButton(
                                    onClick = viewModel::printRollLabel,
                                    enabled = !state.isPrinting && state.selectedRollId.isNotBlank(),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Icon(Icons.Filled.Print, contentDescription = null, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(
                                        if (state.isPrinting) "در حال ارسال به پرینتر…" else "چاپ دستی / مجدد لیبل رول (پرینتر کارگاه)",
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun RollBedDiagram(bed: VeneerPressBedDto) {
    val bedWidth = bed.widthMm.coerceAtLeast(300.0).toFloat()
    val bedLen = bed.usedLengthMm.coerceAtLeast(300.0).toFloat()

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(220.dp)
            .background(Color(0xFF0F172A), RoundedCornerShape(10.dp))
            .padding(8.dp),
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val scale = minOf(size.width / bedWidth, size.height / bedLen)
            val offsetX = (size.width - bedWidth * scale) / 2f
            val offsetY = (size.height - bedLen * scale) / 2f

            drawRect(
                color = Color(0xFF334155),
                topLeft = Offset(offsetX, offsetY),
                size = Size(bedWidth * scale, bedLen * scale),
                style = Stroke(width = 2f),
            )

            bed.placements.forEachIndexed { idx, pl ->
                val color = PART_COLORS[idx % PART_COLORS.size]
                val rx = offsetX + (pl.xMm.toFloat() * scale)
                val ry = offsetY + (pl.yInBedMm.toFloat() * scale)
                val rw = (pl.placedWidthMm.toFloat() * scale).coerceAtLeast(4f)
                val rh = (pl.placedLengthMm.toFloat() * scale).coerceAtLeast(4f)

                drawRect(
                    color = color.copy(alpha = 0.35f),
                    topLeft = Offset(rx, ry),
                    size = Size(rw, rh),
                )
                drawRect(
                    color = color,
                    topLeft = Offset(rx, ry),
                    size = Size(rw, rh),
                    style = Stroke(width = 2.5f),
                )
            }
        }
    }
}
