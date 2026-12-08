package com.warehouseos.operator.ui.screens.workshop

import android.Manifest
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FormatPaint
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.GroupAdd
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PieChart
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.SecondaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.scan.BarcodeScanner
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WorkshopStationScreen(
    onBack: () -> Unit,
    onOpenPaintStation: () -> Unit = {},
    onOpenVeneerStation: () -> Unit = {},
    viewModel: WorkshopStationViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val haptic = LocalHapticFeedback.current

    var addHelperOrder by remember { mutableStateOf<StationOrderDto?>(null) }
    var editSharesOrder by remember { mutableStateOf<StationOrderDto?>(null) }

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

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("ایستگاه کارگاه و مشارکت همکار", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            buildString {
                                append(WorkshopStationViewModel.stationLabel(state.selectedStationCode))
                                state.stationInfo?.assignedUserName?.takeIf { it.isNotBlank() }?.let {
                                    append(" • مسئول: ")
                                    append(it)
                                }
                            },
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
                    IconButton(onClick = viewModel::startScanning) {
                        Icon(Icons.Filled.QrCodeScanner, contentDescription = "اسکن سفارش/قطعه")
                    }
                    IconButton(onClick = viewModel::refresh) {
                        Icon(Icons.Filled.Refresh, contentDescription = "تازه‌سازی")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.surface,
                ),
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            if (state.isScanning) {
                CollaborationScanOverlay(
                    stationName = WorkshopStationViewModel.stationLabel(state.selectedStationCode),
                    onClose = viewModel::stopScanning,
                    onDetected = { code ->
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        viewModel.onBarcodeScanned(code)
                    },
                )
            } else {
                StationSelectorRow(
                    stations = state.workstations,
                    selectedCode = state.selectedStationCode,
                    onSelect = viewModel::selectStation,
                )

                when {
                    state.isLoading && state.orders.isEmpty() ->
                        LoadingState("در حال دریافت سفارش‌های ایستگاه…")

                    state.error != null && state.orders.isEmpty() ->
                        ErrorState(state.error!!, onRetry = viewModel::refresh)

                    else -> LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        item {
                            SecondaryButton(
                                text = "اسکن بارکد سفارش یا قطعه برای پیوستن همکار",
                                onClick = viewModel::startScanning,
                                icon = Icons.Filled.QrCodeScanner,
                            )
                        }
                        if (WorkshopCollaborationRepository.normalizeCode(state.selectedStationCode) in listOf("PAINT", "FINISHING")) {
                            item {
                                SecondaryButton(
                                    text = "باز کردن ترازو و ترکیب رنگ",
                                    onClick = onOpenPaintStation,
                                    icon = Icons.Filled.FormatPaint,
                                )
                            }
                        }
                        if (WorkshopCollaborationRepository.normalizeCode(state.selectedStationCode) in listOf("VACUUM", "VENEER")) {
                            item {
                                SecondaryButton(
                                    text = "باز کردن چیدمان و انبار روکش / ممبران",
                                    onClick = onOpenVeneerStation,
                                    icon = Icons.Filled.Layers,
                                )
                            }
                        }

                        if (state.orders.isEmpty()) {
                            item {
                                Card(
                                    colors = CardDefaults.cardColors(
                                        containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                                    ),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(
                                        modifier = Modifier.padding(20.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                    ) {
                                        Icon(
                                            Icons.Filled.Group,
                                            contentDescription = null,
                                            modifier = Modifier.size(36.dp),
                                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Spacer(Modifier.height(8.dp))
                                        Text(
                                            "سفارش فعالی در ایستگاه ${WorkshopStationViewModel.stationLabel(state.selectedStationCode)} نیست",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 13.sp,
                                        )
                                        Text(
                                            "اگر برای کمک به سفارش خاصی آمده‌اید، بارکد برگه سفارش یا قطعه را اسکن کنید.",
                                            fontSize = 11.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        } else {
                            items(state.orders, key = { it.id }) { order ->
                                StationOrderCollaborationCard(
                                    order = order,
                                    state = state,
                                    onJoinSelf = { viewModel.joinSelf(order.id) },
                                    onOpenAddHelper = { addHelperOrder = order },
                                    onOpenEditShares = { editSharesOrder = order },
                                    onFinishCollab = viewModel::finishCollaboration,
                                    onHandoverPiece = { part, pieceIdx ->
                                        viewModel.handoverPiece(order, part, pieceIdx)
                                    },
                                    onPrintPiece = { part, pieceIdx ->
                                        viewModel.printPieceLabel(part, pieceIdx)
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    addHelperOrder?.let { targetOrder ->
        AddHelperDialog(
            order = targetOrder,
            operators = state.operators,
            onDismiss = { addHelperOrder = null },
            onSelectHelper = { helperId ->
                addHelperOrder = null
                viewModel.addHelper(targetOrder.id, helperId)
            },
        )
    }

    editSharesOrder?.let { targetOrder ->
        val activeCollabs = targetOrder.collaborators.filter { it.status == "ACTIVE" }
        if (activeCollabs.isNotEmpty()) {
            EditCollaborationSharesDialog(
                orderCode = targetOrder.code,
                activeCollaborators = activeCollabs,
                onDismiss = { editSharesOrder = null },
                onSave = { shares ->
                    editSharesOrder = null
                    viewModel.saveShares(targetOrder.id, shares)
                },
            )
        } else {
            editSharesOrder = null
        }
    }
}

@Composable
private fun StationSelectorRow(
    stations: List<com.warehouseos.operator.data.remote.dto.WorkstationDto>,
    selectedCode: String,
    onSelect: (String) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surface)
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        stations.forEach { ws ->
            val selected = WorkshopCollaborationRepository.normalizeCode(ws.code) ==
                WorkshopCollaborationRepository.normalizeCode(selectedCode)
            FilterChip(
                selected = selected,
                onClick = { onSelect(ws.code) },
                label = {
                    Text(
                        ws.name.ifBlank { WorkshopStationViewModel.stationLabel(ws.code) },
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        fontSize = 12.sp,
                    )
                },
                colors = FilterChipDefaults.filterChipColors(
                    selectedContainerColor = MaterialTheme.colorScheme.primaryContainer,
                    selectedLabelColor = MaterialTheme.colorScheme.primary,
                ),
            )
        }
    }
}

@Composable
private fun StationOrderCollaborationCard(
    order: StationOrderDto,
    state: WorkshopStationUiState,
    onJoinSelf: () -> Unit,
    onOpenAddHelper: () -> Unit,
    onOpenEditShares: () -> Unit,
    onFinishCollab: (String) -> Unit,
    onHandoverPiece: (StationPartDto, Int) -> Unit,
    onPrintPiece: (StationPartDto, Int) -> Unit,
) {
    val activeCollabs = order.collaborators.filter { it.status == "ACTIVE" }
    val finishedCollabs = order.collaborators.filter { it.status != "ACTIVE" }
    val amIActive = activeCollabs.any { it.userId == state.currentUserId && state.currentUserId.isNotBlank() }
    val canManage = state.canManageOrderCollaboration(order)
    val nextStationLabel = WorkshopStationViewModel.stationLabel(
        WorkshopCollaborationRepository.nextStationFor(order, state.selectedStationCode),
    )
    var showParts by remember { mutableStateOf(true) }

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp)) {
            // ── سربرگ سفارش ──
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                ) {
                    Text(
                        order.code,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        fontWeight = FontWeight.Black,
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        order.projectTitle?.takeIf { it.isNotBlank() }
                            ?: order.customerName?.takeIf { it.isNotBlank() }
                            ?: "سفارش تولید کارگاه",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                        maxLines = 1,
                    )
                    val totalPiecesHere = order.cuttingListItems.sumOf { it.quantity.coerceAtLeast(1) }
                    Text(
                        "${faNum(totalPiecesHere)} قطعه در این ایستگاه • حضور سفارش: ${faNum(order.spentMinutes.coerceAtLeast(0))} دقیقه",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            Spacer(Modifier.height(10.dp))

            // ── کادر مشارکت همکاران (Lead + Helpers) ──
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = Color(0xFF007AFF).copy(alpha = 0.06f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(10.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            Icons.Filled.Group,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.primary,
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "تیم و مشارکت همکاران (${faNum(activeCollabs.size)} نفر فعال)",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f),
                        )
                        if (canManage && activeCollabs.size >= 2) {
                            TextButton(
                                onClick = onOpenEditShares,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                            ) {
                                Icon(Icons.Filled.PieChart, null, Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("تنظیم ٪ سهم", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }

                    if (activeCollabs.isEmpty()) {
                        Text(
                            state.stationInfo?.assignedUserName?.takeIf { it.isNotBlank() }?.let {
                                "مسئول ایستگاه: $it (هنوز همکار کمکی روی این سفارش ثبت نشده)"
                            } ?: "هنوز اپراتوری روی این سفارش شروع به همکاری نکرده است.",
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    } else {
                        Spacer(Modifier.height(6.dp))
                        activeCollabs.forEach { col ->
                            CollaboratorRow(
                                col = col,
                                canFinish = canManage || col.userId == state.currentUserId,
                                busy = state.busyKey == "finish:${col.id}",
                                onFinish = { onFinishCollab(col.id) },
                            )
                        }
                    }

                    if (finishedCollabs.isNotEmpty()) {
                        Spacer(Modifier.height(4.dp))
                        Text(
                            "خاتمه‌یافته: " + finishedCollabs.joinToString(" ، ") {
                                "${it.operatorName} (${faNum(it.liveMinutes.roundToInt())} دقیقه)"
                            },
                            fontSize = 10.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    Spacer(Modifier.height(8.dp))
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        if (!amIActive) {
                            PrimaryButton(
                                text = if (state.busyKey == "join:${order.id}") "…" else "من هم کمک می‌کنم",
                                onClick = onJoinSelf,
                                enabled = state.busyKey == null,
                                icon = Icons.Filled.PersonAdd,
                                height = 38.dp,
                                modifier = Modifier.weight(1f),
                            )
                        }
                        if (canManage) {
                            OutlinedButton(
                                onClick = onOpenAddHelper,
                                enabled = state.busyKey == null,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(38.dp),
                            ) {
                                Icon(Icons.Filled.GroupAdd, null, Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("افزودن همکار کمکی", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            // ── فهرست قطعات در این ایستگاه برای تحویل سریع ──
            if (order.cuttingListItems.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                HorizontalDivider()
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        "قطعات آماده در این ایستگاه",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { showParts = !showParts }) {
                        Text(if (showParts) "بستن لیست" else "نمایش قطعات", fontSize = 11.sp)
                    }
                }

                if (showParts) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        order.cuttingListItems.take(12).forEach { part ->
                            val indices = part.pieceStatuses?.map { it.index }?.ifEmpty { listOf(1) }
                                ?: (1..part.quantity.coerceAtLeast(1)).toList()
                            val firstIndex = indices.first()
                            val pieceBusy = state.busyKey == "piece:${part.id}:$firstIndex"

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(
                                        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                                        RoundedCornerShape(8.dp),
                                    )
                                    .padding(horizontal = 10.dp, vertical = 8.dp),
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        "${part.partName} (نسخه ${faNum(firstIndex)})",
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 12.sp,
                                    )
                                    Text(
                                        "${faNum(part.lengthMm.roundToInt())}×${faNum(part.widthMm.roundToInt())} • کد ${part.barcode}",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                IconButton(
                                    onClick = { onPrintPiece(part, firstIndex) },
                                    enabled = state.busyKey == null,
                                    modifier = Modifier.size(36.dp),
                                ) {
                                    Icon(
                                        Icons.Filled.Print,
                                        contentDescription = "چاپ لیبل قطعه",
                                        tint = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                                OutlinedButton(
                                    onClick = { onHandoverPiece(part, firstIndex) },
                                    enabled = state.busyKey == null,
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Icon(
                                        if (pieceBusy) Icons.Filled.Refresh else Icons.AutoMirrored.Filled.Send,
                                        contentDescription = null,
                                        modifier = Modifier.size(14.dp),
                                    )
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        if (pieceBusy) "…" else "تحویل ← $nextStationLabel",
                                        fontSize = 11.sp,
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
private fun CollaboratorRow(
    col: StationCollaboratorDto,
    canFinish: Boolean,
    busy: Boolean,
    onFinish: () -> Unit,
) {
    val isLead = col.role == "LEAD"
    val roleText = if (isLead) "مسئول اصلی" else "همکار کمکی"
    val roleColor = if (isLead) Color(0xFF007AFF) else Color(0xFF10B981)

    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp),
    ) {
        Box(
            modifier = Modifier
                .background(roleColor.copy(alpha = 0.14f), RoundedCornerShape(6.dp))
                .padding(horizontal = 6.dp, vertical = 2.dp),
        ) {
            Text(roleText, fontSize = 9.sp, color = roleColor, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.width(6.dp))
        Column(Modifier.weight(1f)) {
            Text(col.operatorName, fontWeight = FontWeight.Bold, fontSize = 12.sp)
            Text(
                buildString {
                    append("سهم: ")
                    append(faNum(col.effectiveSharePercent.roundToInt()))
                    append("٪ • کارکرد: ")
                    append(faNum(col.liveMinutes.roundToInt()))
                    append(" دقیقه")
                    if (col.weightedPieces > 0.0) {
                        append(" • ")
                        append(faNum(((col.weightedPieces * 10.0).roundToInt() / 10.0).toString()))
                        append(" قطعه")
                    }
                },
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (canFinish) {
            TextButton(
                onClick = onFinish,
                enabled = !busy,
                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp),
            ) {
                Icon(
                    Icons.Filled.StopCircle,
                    contentDescription = "پایان همکاری",
                    modifier = Modifier.size(14.dp),
                    tint = MaterialTheme.colorScheme.error,
                )
                Spacer(Modifier.width(3.dp))
                Text(
                    if (busy) "…" else "پایان",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }
}

@Composable
private fun AddHelperDialog(
    order: StationOrderDto,
    operators: List<WorkshopOperatorDto>,
    onDismiss: () -> Unit,
    onSelectHelper: (String) -> Unit,
) {
    val activeIds = order.collaborators.filter { it.status == "ACTIVE" }.map { it.userId }.toSet()
    val candidates = operators.filter { it.id !in activeIds }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("افزودن همکار کمکی به ${order.code}", fontSize = 15.sp, fontWeight = FontWeight.Bold) },
        text = {
            if (candidates.isEmpty()) {
                Text(
                    "همهٔ پرسنل فعال کارگاه هم‌اکنون در این سفارش حضور دارند.",
                    fontSize = 12.sp,
                )
            } else {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        "همکاری را که برای کمک به این سفارش آمده انتخاب کنید:",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    candidates.forEach { op ->
                        OutlinedButton(
                            onClick = { onSelectHelper(op.id) },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Filled.PersonAdd, null, Modifier.size(16.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(op.displayName, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        },
        confirmButton = {},
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("بستن") }
        },
    )
}

@Composable
private fun EditCollaborationSharesDialog(
    orderCode: String,
    activeCollaborators: List<StationCollaboratorDto>,
    onDismiss: () -> Unit,
    onSave: (List<CollaboratorShareItem>) -> Unit,
) {
    val drafts = remember(activeCollaborators) {
        mutableStateMapOf<String, String>().apply {
            activeCollaborators.forEach { col ->
                put(col.userId, col.effectiveSharePercent.roundToInt().toString())
            }
        }
    }

    fun applyPreset(leadPercent: Int?) {
        val computed = WorkshopStationViewModel.buildPresetShares(activeCollaborators, leadPercent)
        computed.forEach { item ->
            drafts[item.userId] = item.sharePercent.roundToInt().toString()
        }
    }

    val total = activeCollaborators.sumOf { drafts[it.userId]?.toDoubleOrNull() ?: 0.0 }
    val isValidSum = kotlin.math.abs(total - 100.0) <= 0.5

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("درصد سهم همکاران • $orderCode", fontSize = 15.sp, fontWeight = FontWeight.Bold) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                ) {
                    FilterChip(
                        selected = false,
                        onClick = { applyPreset(null) },
                        label = { Text("مساوی", fontSize = 11.sp) },
                    )
                    FilterChip(
                        selected = false,
                        onClick = { applyPreset(70) },
                        label = { Text("۷۰٪ مسئول / ۳۰٪ کمک", fontSize = 11.sp) },
                    )
                    FilterChip(
                        selected = false,
                        onClick = { applyPreset(60) },
                        label = { Text("۶۰٪ مسئول / ۴۰٪ کمک", fontSize = 11.sp) },
                    )
                }

                activeCollaborators.forEach { col ->
                    OutlinedTextField(
                        value = drafts[col.userId].orEmpty(),
                        onValueChange = { drafts[col.userId] = it },
                        label = {
                            Text("${col.operatorName} (${if (col.role == "LEAD") "مسئول" else "کمکی"}) — درصد")
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }

                Text(
                    text = "مجموع درصدها: ${faNum(total.roundToInt())}٪" +
                        if (isValidSum) " ✓" else " (باید ۱۰۰٪ باشد)",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (isValidSum) Color(0xFF10B981) else MaterialTheme.colorScheme.error,
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = isValidSum,
                onClick = {
                    onSave(
                        activeCollaborators.map { col ->
                            CollaboratorShareItem(
                                userId = col.userId,
                                sharePercent = drafts[col.userId]?.toDoubleOrNull() ?: 0.0,
                            )
                        },
                    )
                },
            ) {
                Icon(Icons.Filled.CheckCircle, null, Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text("ذخیره سهم‌ها", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("انصراف") }
        },
    )
}

@OptIn(ExperimentalPermissionsApi::class)
@Composable
private fun CollaborationScanOverlay(
    stationName: String,
    onClose: () -> Unit,
    onDetected: (String) -> Unit,
) {
    val camPerm = rememberPermissionState(Manifest.permission.CAMERA)
    LaunchedEffect(Unit) {
        if (!camPerm.status.isGranted) camPerm.launchPermissionRequest()
    }

    Box(modifier = Modifier.fillMaxSize()) {
        if (camPerm.status.isGranted) {
            BarcodeScanner(
                onBarcodeDetected = onDetected,
                modifier = Modifier.fillMaxSize(),
            )
        } else {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text("برای اسکن بارکد سفارش یا قطعه، دسترسی دوربین لازم است.", fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(12.dp))
                PrimaryButton("اعطای مجوز دوربین", onClick = { camPerm.launchPermissionRequest() })
            }
        }

        Surface(
            color = Color.Black.copy(alpha = 0.65f),
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier
                .align(Alignment.TopCenter)
                .padding(16.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
            ) {
                Text(
                    "اسکن کد سفارش یا بارکد قطعه در «$stationName»",
                    color = Color.White,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                )
                Spacer(Modifier.width(8.dp))
                IconButton(onClick = onClose, modifier = Modifier.size(24.dp)) {
                    Icon(Icons.Filled.Close, contentDescription = "بستن اسکنر", tint = Color.White)
                }
            }
        }
    }
}
