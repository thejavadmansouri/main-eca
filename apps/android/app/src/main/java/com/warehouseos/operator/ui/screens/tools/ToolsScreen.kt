package com.warehouseos.operator.ui.screens.tools

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import android.Manifest
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.dto.WorkshopToolDto
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.SecondaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.scan.BarcodeScanner

/**
 * ابزار و دستگاه‌های کارگاه — اپراتور از اینجا کنتور کارکرد و تیزکاری را ثبت
 * می‌کند یا با اسکن برچسب QR روی بدنهٔ ابزار، پروندهٔ همان ابزار را باز می‌کند.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ToolsScreen(
    onBack: () -> Unit,
    viewModel: ToolsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val haptic = LocalHapticFeedback.current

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

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("ابزار و دستگاه‌ها", fontWeight = FontWeight.Bold) },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, "بازگشت")
                    }
                },
                actions = {
                    IconButton(onClick = viewModel::refresh) {
                        Icon(Icons.Filled.Refresh, "تازه‌سازی")
                    }
                    IconButton(onClick = viewModel::startScanning) {
                        Icon(Icons.Filled.QrCodeScanner, "اسکن برچسب ابزار")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            if (state.isScanning) {
                ScanOverlay(
                    error = state.scanError,
                    onClose = viewModel::stopScanning,
                    onDetected = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        viewModel.onScan(it)
                    },
                )
            } else {
                ToolsList(
                    state = state,
                    onRetry = viewModel::refresh,
                    onRecordUsage = { tool -> viewModel.recordUsage(tool.id, defaultAmountFor(tool)) },
                    // ثبت کارکرد با مقدار دستی — از دیالوگ جزئیات ابزار اسکن‌شده
                    onOpenScanner = viewModel::startScanning,
                )
            }

            state.scannedTool?.let { tool ->
                ScannedToolDialog(
                    tool = tool,
                    busy = state.busyToolId == tool.id,
                    onDismiss = viewModel::dismissScannedTool,
                    onRecordUsage = { amount -> viewModel.recordUsage(tool.id, amount) },
                    onSendToSharpening = { viewModel.sendToSharpening(tool.id) },
                    onScanAgain = {
                        viewModel.dismissScannedTool()
                        viewModel.startScanning()
                    },
                )
            }
        }
    }
}

@Composable
private fun ToolsList(
    state: ToolsUiState,
    onRetry: () -> Unit,
    onRecordUsage: (WorkshopToolDto) -> Unit,
    onOpenScanner: () -> Unit,
) {
    when {
        state.isLoading && state.tools.isEmpty() -> LoadingState("در حال دریافت ابزارها…")
        state.error != null && state.tools.isEmpty() -> ErrorState(state.error!!, onRetry = onRetry)
        else -> LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                SecondaryButton(
                    text = "اسکن برچسب QR روی ابزار",
                    onClick = onOpenScanner,
                    icon = Icons.Filled.QrCodeScanner,
                )
            }
            if (state.tools.isEmpty()) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surfaceContainer,
                        ),
                    ) {
                        Column(
                            Modifier
                                .fillMaxWidth()
                                .padding(16.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                "ابزاری در سیستم ثبت نشده است.",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                "ابزارهای کارگاه را در پنل مدیریت تعریف کنید یا برچسب ابزار را اسکن نمایید.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
            items(state.tools, key = { it.id }) { tool ->
                ToolCard(
                    tool = tool,
                    busy = state.busyToolId == tool.id,
                    onRecordUsage = { onRecordUsage(tool) },
                    onSendToSharpening = {
                        // از لیست مستقیم ارسال نمی‌کنیم تا اشتباه نشود؛
                        // اپراتور از دیالوگ اسکن/جزئیات یا پنل وب استفاده می‌کند.
                    },
                    compactActions = true,
                )
            }
        }
    }
}

@Composable
fun ToolCard(
    tool: WorkshopToolDto,
    busy: Boolean,
    onRecordUsage: () -> Unit,
    onSendToSharpening: () -> Unit,
    compactActions: Boolean = false,
    showActions: Boolean = true,
) {
    val critical = tool.healthStatus == "CRITICAL_SHARPEN" || tool.status == "NEEDS_SHARPENING"
    val sharpening = tool.status == "IN_SHARPENING"
    val retired = tool.status == "RETIRED"
    val unit = ToolsViewModel.unitLabel(tool.unit, tool.toolType)

    Card(
        colors = CardDefaults.cardColors(
            containerColor = when {
                critical -> MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.35f)
                sharpening -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.30f)
                else -> MaterialTheme.colorScheme.surface
            },
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 1.dp),
    ) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Filled.Build,
                    null,
                    Modifier.size(18.dp),
                    tint = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.width(6.dp))
                Text(
                    tool.code,
                    fontWeight = FontWeight.Black,
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.width(8.dp))
                Text(tool.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                Spacer(Modifier.weight(1f))
                StatusChip(tool.status, critical, sharpening, retired)
            }

            Spacer(Modifier.height(8.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                LinearProgressIndicator(
                    progress = { (tool.usagePercent.coerceIn(0, 100)) / 100f },
                    modifier = Modifier.weight(1f).height(6.dp),
                    color = when {
                        critical -> MaterialTheme.colorScheme.error
                        tool.usagePercent >= 80 -> Color(0xFFF59E0B)
                        else -> Color(0xFF10B981)
                    },
                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    "${faNum(tool.currentUsage.toInt().toString())} / ${faNum(tool.maxThreshold.toInt().toString())} $unit (${faNum(tool.usagePercent.toString())}٪)",
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Spacer(Modifier.height(6.dp))
            Text(
                buildString {
                    append("دستگاه: ")
                    append(tool.machineName ?: "کارگاه")
                    append(" • تیزکاری: ")
                    append(faNum(tool.sharpeningCount.toString()))
                    append(" بار")
                },
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (tool.dueMaintenanceCount > 0) {
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Filled.Warning, null, Modifier.size(13.dp), tint = Color(0xFFF59E0B))
                    Spacer(Modifier.width(4.dp))
                    Text(
                        "${faNum(tool.dueMaintenanceCount.toString())} نگهداری پیشگیرانه سررسید",
                        fontSize = 10.sp,
                        color = Color(0xFFB45309),
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            if (showActions && !sharpening && !retired) {
                Spacer(Modifier.height(8.dp))
                if (compactActions) {
                    PrimaryButton(
                        text = if (busy) "…" else "ثبت کارکرد (${if (unit == "ساعت") "۲ ساعت" else "۵۰ متر"})",
                        onClick = onRecordUsage,
                        enabled = !busy,
                        height = 40.dp,
                    )
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        SecondaryButton(
                            text = "ثبت کارکرد",
                            onClick = onRecordUsage,
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                        )
                        SecondaryButton(
                            text = "ارسال به تیزکاری",
                            onClick = onSendToSharpening,
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            } else if (sharpening) {
                Spacer(Modifier.height(8.dp))
                Text(
                    "در کارگاه تیزکنی — بعد از بازگشت، کنتور صفر و دورهٔ جدید شروع می‌شود",
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Composable
private fun StatusChip(status: String, critical: Boolean, sharpening: Boolean, retired: Boolean) {
    val (label, color) = when {
        sharpening -> "در تیزکنی" to Color(0xFF3B82F6)
        critical -> "تیزکاری الزامی" to MaterialTheme.colorScheme.error
        retired -> "بازنشسته" to Color(0xFF6B7280)
        else -> "آماده کار" to Color(0xFF10B981)
    }
    Box(
        Modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    ) {
        Text(label, fontSize = 9.sp, color = color, fontWeight = FontWeight.Bold)
    }
}

@OptIn(ExperimentalPermissionsApi::class)
@Composable
private fun ScanOverlay(
    error: String?,
    onClose: () -> Unit,
    onDetected: (String) -> Unit,
) {
    val cameraPermission = rememberPermissionState(Manifest.permission.CAMERA)

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text("برچسب QR / بارکد ابزار را اسکن کنید", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
            TextButton(onClick = onClose) { Text("بستن") }
        }
        error?.let {
            Text(
                it,
                color = MaterialTheme.colorScheme.error,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
            Spacer(Modifier.height(8.dp))
        }
        Box(Modifier.weight(1f)) {
            if (cameraPermission.status.isGranted) {
                BarcodeScanner(
                    modifier = Modifier.fillMaxSize(),
                    resetKey = error,
                    onBarcodeDetected = onDetected,
                )
            } else {
                Column(
                    Modifier
                        .fillMaxSize()
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(
                        Icons.Filled.QrCodeScanner,
                        null,
                        Modifier.size(48.dp),
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        "برای اسکن برچسب ابزار، اجازهٔ دوربین لازم است",
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        fontSize = 13.sp,
                    )
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton(text = "اجازهٔ دوربین", onClick = { cameraPermission.launchPermissionRequest() })
                }
            }
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun ScannedToolDialog(
    tool: WorkshopToolDto,
    busy: Boolean,
    onDismiss: () -> Unit,
    onRecordUsage: (Double) -> Unit,
    onSendToSharpening: () -> Unit,
    onScanAgain: () -> Unit,
) {
    var amountText by rememberSaveable(tool.id) { mutableStateOf(defaultAmountString(tool)) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("${tool.code} — ${tool.name}") },
        text = {
            Column {
                ToolCard(
                    tool = tool,
                    busy = busy,
                    onRecordUsage = {},
                    onSendToSharpening = {},
                    showActions = false,
                )
                Spacer(Modifier.height(12.dp))
                if (tool.status != "IN_SHARPENING" && tool.status != "RETIRED") {
                    OutlinedTextField(
                        value = amountText,
                        onValueChange = { amountText = it },
                        label = {
                            Text("مقدار کارکرد (${ToolsViewModel.unitLabel(tool.unit, tool.toolType)})")
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(8.dp))
                    val parsedAmount = WorkshopLabelPrinter.parseNormalizedDouble(amountText) ?: 0.0
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        PrimaryButton(
                            text = "ثبت کارکرد",
                            onClick = { onRecordUsage(parsedAmount) },
                            enabled = !busy && parsedAmount > 0.0,
                            modifier = Modifier.weight(1f),
                        )
                        SecondaryButton(
                            text = "ارسال به تیزکاری",
                            onClick = onSendToSharpening,
                            enabled = !busy,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = onScanAgain) { Text("اسکن بعدی") }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("بستن") }
        },
    )
}

private fun defaultAmountFor(tool: WorkshopToolDto): Double =
    if (ToolsViewModel.unitLabel(tool.unit, tool.toolType) == "ساعت") 2.0 else 50.0

private fun defaultAmountString(tool: WorkshopToolDto): String =
    if (ToolsViewModel.unitLabel(tool.unit, tool.toolType) == "ساعت") "2" else "50"
