@file:OptIn(com.google.accompanist.permissions.ExperimentalPermissionsApi::class)

package com.warehouseos.operator.ui.screens.machines

import android.Manifest
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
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
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Circle
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.dto.MachineDto
import com.warehouseos.operator.data.remote.dto.MachineServicePlanDto
import com.warehouseos.operator.data.remote.dto.MachineServiceRunDto
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.SecondaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.scan.BarcodeScanner
import com.warehouseos.operator.ui.screens.voice.StillCameraCapture

/**
 * دستگاه‌ها و سرویس دوره‌ای — اپراتور کنتور کارکرد دستگاه را ثبت می‌کند،
 * با اسکن برچسب QR پروندهٔ دستگاه را باز می‌کند و چک‌لیست سرویس
 * (روغن‌کاری، بازدید و…) را با هزینه و تکنسین و عکس اجرا می‌کند.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MachinesScreen(
    onBack: () -> Unit,
    viewModel: MachinesViewModel = hiltViewModel(),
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
                title = { Text("دستگاه‌ها و سرویس دوره‌ای", fontWeight = FontWeight.Bold) },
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
                        Icon(Icons.Filled.QrCodeScanner, "اسکن برچسب دستگاه")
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
                ScanOverlayMachines(
                    error = state.scanError,
                    onClose = viewModel::stopScanning,
                    onDetected = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        viewModel.onScan(it)
                    },
                )
            } else {
                MachinesList(
                    state = state,
                    onRetry = viewModel::refresh,
                    onOpenScanner = viewModel::startScanning,
                    onRecordUsage = { machine ->
                        viewModel.recordUsage(machine.id, if (machine.usageUnit == "METERS") 100.0 else 1.0)
                    },
                )
            }

            state.scannedMachine?.let { machine ->
                MachineServiceDialog(
                    machine = machine,
                    state = state,
                    onDismiss = viewModel::dismissScannedMachine,
                    onToggleStep = viewModel::toggleStep,
                    onPhotoTaken = viewModel::onServicePhotoCaptured,
                    onRemovePhoto = { viewModel.setRunPhoto(null) },
                    createCaptureFile = viewModel::createCaptureFile,
                    onRecordUsage = { viewModel.recordUsage(machine.id, if (machine.usageUnit == "METERS") 100.0 else 1.0) },
                    onSubmitService = { planId, cost, technician, note ->
                        viewModel.completeService(machine.id, planId, cost, technician, note)
                    },
                    onScanAgain = {
                        viewModel.dismissScannedMachine()
                        viewModel.startScanning()
                    },
                )
            }
        }
    }
}

@Composable
private fun MachinesList(
    state: MachinesUiState,
    onRetry: () -> Unit,
    onOpenScanner: () -> Unit,
    onRecordUsage: (MachineDto) -> Unit,
) {
    when {
        state.isLoading && state.machines.isEmpty() -> LoadingState("در حال دریافت دستگاه‌ها…")
        state.error != null && state.machines.isEmpty() -> ErrorState(state.error!!, onRetry = onRetry)
        else -> LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            item {
                SecondaryButton(
                    text = "اسکن برچسب QR روی دستگاه",
                    onClick = onOpenScanner,
                    icon = Icons.Filled.QrCodeScanner,
                )
            }
            items(state.machines, key = { it.id }) { machine ->
                MachineCard(
                    machine = machine,
                    busy = state.busyMachineId == machine.id,
                    onRecordUsage = { onRecordUsage(machine) },
                )
            }
        }
    }
}

@Composable
fun MachineCard(
    machine: MachineDto,
    busy: Boolean,
    onRecordUsage: () -> Unit,
) {
    val isDue = (machine.dueServiceCount ?: 0) > 0
    val down = machine.status == "DOWN" || machine.status == "MAINTENANCE"

    Card(
        colors = CardDefaults.cardColors(
            containerColor = when {
                isDue -> Color(0xFFF59E0B).copy(alpha = 0.08f)
                down -> MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.30f)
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
                    machine.code,
                    fontWeight = FontWeight.Black,
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.primary,
                )
                Spacer(Modifier.width(8.dp))
                Text(machine.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                Spacer(Modifier.weight(1f))
                StatusChipMachine(machine.status, isDue)
            }

            Spacer(Modifier.height(6.dp))
            Text(
                buildString {
                    append("ایستگاه: ")
                    append(MachinesViewModel.stationLabel(machine.stationCode))
                    append(" • کارکرد: ")
                    append(faNum(machine.currentUsage.toInt().toString()))
                    append(if (machine.usageUnit == "METERS") " متر" else " ساعت")
                    if ((machine.tools?.size ?: 0) > 0) {
                        append(" • تیغ‌ها: ")
                        append(faNum((machine.tools?.size ?: 0).toString()))
                    }
                },
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            if (isDue) {
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Filled.Warning, null, Modifier.size(13.dp), tint = Color(0xFFF59E0B))
                    Spacer(Modifier.width(4.dp))
                    Text(
                        "${faNum((machine.dueServiceCount ?: 0).toString())} سرویس دوره‌ای سررسید (روغن‌کاری/بازدید…)",
                        fontSize = 10.sp,
                        color = Color(0xFFB45309),
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Spacer(Modifier.height(8.dp))
            val usageLabel = if (machine.usageUnit == "METERS") "ثبت کارکرد دستگاه (۱۰۰ متر)" else "ثبت کارکرد دستگاه (۱ ساعت)"
            PrimaryButton(
                text = if (busy) "…" else usageLabel,
                onClick = onRecordUsage,
                enabled = !busy,
                height = 40.dp,
            )
        }
    }
}

@Composable
private fun StatusChipMachine(status: String, due: Boolean) {
    val (label, color) = when {
        status == "DOWN" -> "خراب" to MaterialTheme.colorScheme.error
        status == "MAINTENANCE" -> "در تعمیر" to Color(0xFF3B82F6)
        status == "RETIRED" -> "بازنشسته" to Color(0xFF6B7280)
        due -> "سرویس سررسید" to Color(0xFFF59E0B)
        else -> "فعال" to Color(0xFF10B981)
    }
    Box(
        Modifier
            .background(color.copy(alpha = 0.12f), RoundedCornerShape(6.dp))
            .padding(horizontal = 6.dp, vertical = 2.dp),
    ) {
        Text(label, fontSize = 9.sp, color = color, fontWeight = FontWeight.Bold)
    }
}

/** دیالوگ پروندهٔ دستگاه اسکن‌شده: سرویس‌ها، چک‌لیست، کارکرد */
@Composable
private fun MachineServiceDialog(
    machine: MachineDto,
    state: MachinesUiState,
    onDismiss: () -> Unit,
    onToggleStep: (planId: String, index: Int) -> Unit,
    onPhotoTaken: (java.io.File) -> Unit,
    onRemovePhoto: () -> Unit,
    createCaptureFile: () -> java.io.File,
    onRecordUsage: () -> Unit,
    onSubmitService: (planId: String?, cost: Double?, technician: String?, note: String?) -> Unit,
    onScanAgain: () -> Unit,
) {
    var costText by rememberSaveable { mutableStateOf("") }
    var technician by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var showCamera by remember { mutableStateOf(false) }
    val busy = state.busyMachineId == machine.id
    val duePlans = machine.servicePlans.orEmpty().filter { it.due }
    var selectedPlanId by rememberSaveable(machine.id) { mutableStateOf(duePlans.firstOrNull()?.id) }
    val selectedDuePlan = duePlans.firstOrNull { it.id == selectedPlanId } ?: duePlans.firstOrNull()

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("${machine.code} — ${machine.name}") },
        text = {
            Column(modifier = Modifier.verticalScroll(rememberScrollState())) {
                MachineCard(machine = machine, busy = busy, onRecordUsage = onRecordUsage)

                Spacer(Modifier.height(12.dp))

                if (machine.servicePlans.isNullOrEmpty()) {
                    Text(
                        "برنامهٔ سرویس دوره‌ای برای این دستگاه تعریف نشده — مدیر از پنل وب تعریف می‌کند.",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    machine.servicePlans.forEach { plan ->
                        val isSelected = selectedDuePlan?.id == plan.id
                        ServicePlanRow(
                            plan = plan,
                            isSelected = isSelected,
                            onSelectPlan = if (plan.due) ({ selectedPlanId = plan.id }) else null,
                            checkedSteps = state.checkedStepsByPlan[plan.id].orEmpty(),
                            onToggleStep = { stepIndex ->
                                selectedPlanId = plan.id
                                onToggleStep(plan.id, stepIndex)
                            },
                        )
                        Spacer(Modifier.height(6.dp))
                    }
                }

                if (selectedDuePlan != null) {
                    Spacer(Modifier.height(4.dp))
                    if (duePlans.size > 1) {
                        Text("انتخاب سرویس برای ثبت:", fontWeight = FontWeight.Bold, fontSize = 11.sp)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            duePlans.forEach { plan ->
                                FilterChip(
                                    selected = plan.id == selectedDuePlan.id,
                                    onClick = { selectedPlanId = plan.id },
                                    label = { Text(plan.title, fontSize = 11.sp) },
                                )
                            }
                        }
                        Spacer(Modifier.height(4.dp))
                    }
                    Text("اجرای سرویس سررسید (${selectedDuePlan.title}):", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    OutlinedTextField(
                        value = technician,
                        onValueChange = { technician = it },
                        label = { Text("نام تکنسین") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = costText,
                        onValueChange = { costText = it },
                        label = { Text("هزینهٔ روغن/قطعه (تومان)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    OutlinedTextField(
                        value = note,
                        onValueChange = { note = it },
                        label = { Text("توضیح") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        SecondaryButton(
                            text = if (state.runPhotoFile != null) "عکس گرفته شد ✓" else "عکس سرویس",
                            onClick = { showCamera = true },
                            icon = Icons.Filled.CameraAlt,
                            modifier = Modifier.weight(1f),
                        )
                        Spacer(Modifier.width(8.dp))
                        if (state.runPhotoFile != null) {
                            IconButton(onClick = onRemovePhoto) {
                                Icon(Icons.Filled.Delete, "حذف عکس", Modifier.size(18.dp))
                            }
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    PrimaryButton(
                        text = if (busy) "…" else "ثبت انجام سرویس",
                        onClick = {
                            onSubmitService(
                                selectedDuePlan.id,
                                WorkshopLabelPrinter.parseNormalizedDouble(costText)
                                    ?.takeIf { it > 0 }
                                    ?.let { it * 10.0 },
                                technician.ifBlank { null },
                                note.ifBlank { null },
                            )
                        },
                        enabled = !busy,
                    )
                }
            }
        },
        confirmButton = { TextButton(onClick = onScanAgain) { Text("اسکن بعدی") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("بستن") } },
    )

    if (showCamera) {
        AlertDialog(
            onDismissRequest = { showCamera = false },
            title = { Text("عکس سرویس") },
            text = {
                CameraPermissionGate(
                    onCaptured = { file ->
                        onPhotoTaken(file)
                        showCamera = false
                    },
                    createCaptureFile = createCaptureFile,
                )
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { showCamera = false }) { Text("بستن") } },
        )
    }
}

@Composable
private fun ServicePlanRow(
    plan: MachineServicePlanDto,
    isSelected: Boolean,
    onSelectPlan: (() -> Unit)?,
    checkedSteps: Set<Int>,
    onToggleStep: (Int) -> Unit,
) {
    val dueColor = if (plan.due) Color(0xFFF59E0B) else Color(0xFF10B981)
    Card(
        modifier = if (onSelectPlan != null) {
            Modifier.fillMaxWidth().clickable(onClick = onSelectPlan)
        } else {
            Modifier.fillMaxWidth()
        },
        colors = CardDefaults.cardColors(
            containerColor = when {
                isSelected -> Color(0xFFF59E0B).copy(alpha = 0.16f)
                plan.due -> Color(0xFFF59E0B).copy(alpha = 0.08f)
                else -> MaterialTheme.colorScheme.surface
            },
        ),
        elevation = CardDefaults.cardElevation(defaultElevation = 0.dp),
    ) {
        Column(Modifier.padding(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    "${MachinesViewModel.kindLabel(plan.kind)}: ${plan.title}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    modifier = Modifier.weight(1f),
                )
                if (plan.due) {
                    Box(
                        Modifier
                            .background(dueColor.copy(alpha = 0.15f), RoundedCornerShape(6.dp))
                            .padding(horizontal = 6.dp, vertical = 2.dp),
                    ) {
                        Text(
                            if (isSelected) "انتخاب‌شده" else "سررسید",
                            fontSize = 9.sp,
                            color = Color(0xFFB45309),
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
            Spacer(Modifier.height(6.dp))
            LinearProgressIndicator(
                progress = { (plan.duePercent.coerceIn(0, 100)) / 100f },
                modifier = Modifier.fillMaxWidth().height(4.dp),
                color = dueColor,
                trackColor = MaterialTheme.colorScheme.surfaceVariant,
            )
            Text(
                buildString {
                    append(if (plan.intervalType == "USAGE") "هر " else "هر ")
                    append(faNum(plan.intervalAmount.toInt().toString()))
                    append(if (plan.intervalType == "USAGE") " ساعت/متر کارکرد" else " روز")
                    append(" • ")
                    append(faNum(plan.duePercent.toString()))
                    append("٪")
                },
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (plan.lastDoneAt != null) {
                Text(
                    "آخرین انجام: ${com.warehouseos.operator.ui.components.JalaliCalendar.formatIsoFa(plan.lastDoneAt)}",
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            // چک‌لیست مراحل — فقط برای سرویس سررسید قابل تیک
            if (plan.due && !plan.checklist.isNullOrEmpty()) {
                Spacer(Modifier.height(6.dp))
                plan.checklist.forEachIndexed { index, step ->
                    val checked = index in checkedSteps
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 2.dp),
                    ) {
                        TextButton(
                            onClick = { onToggleStep(index) },
                            enabled = true,
                        ) {
                            Icon(
                                if (checked) Icons.Filled.CheckCircle else Icons.Filled.Circle,
                                null,
                                Modifier.size(16.dp),
                                tint = if (checked) Color(0xFF10B981) else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.width(6.dp))
                            Text(
                                step.text,
                                fontSize = 11.sp,
                                textDecoration = if (checked) androidx.compose.ui.text.style.TextDecoration.LineThrough else null,
                            )
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalPermissionsApi::class)
@Composable
private fun CameraPermissionGate(
    onCaptured: (java.io.File) -> Unit,
    createCaptureFile: () -> java.io.File,
) {
    val cameraPermission = rememberPermissionState(Manifest.permission.CAMERA)
    if (cameraPermission.status.isGranted) {
        StillCameraCapture(
            photoCount = 0,
            maxPhotos = 1,
            onCaptured = onCaptured,
            onDone = { /* the caller closes the dialog after capture */ },
            createCaptureFile = createCaptureFile,
            modifier = Modifier.fillMaxWidth().height(360.dp),
        )
    } else {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(8.dp),
        ) {
            Text(
                "برای عکس گرفتن از لحظهٔ سرویس، اجازهٔ دوربین لازم است.",
                fontSize = 12.sp,
                modifier = Modifier.padding(8.dp),
            )
            PrimaryButton(text = "اجازهٔ دوربین", onClick = { cameraPermission.launchPermissionRequest() })
        }
    }
}

@Composable
private fun ScanOverlayMachines(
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
            Text("برچسب QR / بارکد دستگاه را اسکن کنید", fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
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
                        "برای اسکن برچسب دستگاه، اجازهٔ دوربین لازم است",
                        textAlign = TextAlign.Center,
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
