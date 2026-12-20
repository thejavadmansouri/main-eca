package com.warehouseos.operator.ui.screens.controlcenter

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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.EventNote
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Undo
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.WarningAmber
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.remote.dto.ControlCenterQcItemDto
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.ui.components.AuthenticatedEvidenceImage
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.hr.formatRialAsToman
import com.warehouseos.operator.ui.screens.hr.leaveTypeLabel
import com.warehouseos.operator.ui.screens.hr.paymentMethodLabel
import com.warehouseos.operator.ui.screens.workshop.WorkshopStationViewModel
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ControlCenterScreen(
    onBack: () -> Unit,
    viewModel: ControlCenterViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }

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
                        Text("مرکز کنترل کارگاه و پرسنل", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            "تایید کیفی قطعات، ارجاعات مدیر، مرخصی و مساعده",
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
                    IconButton(onClick = viewModel::refresh) {
                        Icon(Icons.Filled.Refresh, contentDescription = "به‌روزرسانی")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            // نوار شاخص‌های کلیدی و تب‌های مرکز کنترل
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState())
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(
                    selected = state.selectedTab == 0,
                    onClick = { viewModel.selectTab(0) },
                    leadingIcon = { Icon(Icons.Filled.Verified, null, Modifier.size(16.dp)) },
                    label = {
                        Text(
                            "کنترل کیفی کارگاه (${faNum(state.summary.totalActiveQcCount)})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    },
                )
                FilterChip(
                    selected = state.selectedTab == 1,
                    onClick = { viewModel.selectTab(1) },
                    leadingIcon = { Icon(Icons.Filled.EventNote, null, Modifier.size(16.dp)) },
                    label = {
                        Text(
                            "مرخصی پرسنل (${faNum(state.summary.pendingLeavesCount)})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    },
                )
                FilterChip(
                    selected = state.selectedTab == 2,
                    onClick = { viewModel.selectTab(2) },
                    leadingIcon = { Icon(Icons.Filled.AccountBalanceWallet, null, Modifier.size(16.dp)) },
                    label = {
                        Text(
                            "مساعده حقوق (${faNum(state.summary.pendingAdvancesCount)})",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    },
                )
            }

            when {
                !state.hasLoadedOnce && state.isLoading ->
                    LoadingState("در حال بارگذاری مرکز کنترل…")

                !state.hasLoadedOnce && state.refreshError != null ->
                    ErrorState(state.refreshError!!, onRetry = viewModel::refresh)

                else -> LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    state.refreshError?.let { staleErr ->
                        item {
                            StaleRefreshBanner(
                                message = staleErr,
                                onRetry = viewModel::refresh,
                            )
                        }
                    }

                    item {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            KpiCard(
                                label = "ارجاع مستقیم به مدیر",
                                count = state.summary.escalatedQcCount,
                                tint = Color(0xFFDC2626),
                                modifier = Modifier.weight(1f),
                            )
                            KpiCard(
                                label = "برگشتی مرحله قبل",
                                count = state.summary.returnedToPrevQcCount,
                                tint = Color(0xFFD97706),
                                modifier = Modifier.weight(1f),
                            )
                            KpiCard(
                                label = "مرخصی و مساعده",
                                count = state.summary.pendingLeavesCount + state.summary.pendingAdvancesCount,
                                tint = Color(0xFF7C3AED),
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    when (state.selectedTab) {
                        0 -> {
                            if (state.qcItems.isEmpty()) {
                                item {
                                    EmptyControlCenterCard("هیچ مورد عدم تایید کیفی یا ارجاع باز در کارگاه وجود ندارد.")
                                }
                            } else {
                                items(state.qcItems, key = { it.handoverLogId }) { item ->
                                    QcEscalationControlCard(
                                        item = item,
                                        busy = state.busyKey == "qc:${item.handoverLogId}",
                                        loadPhotoBytes = viewModel::loadEvidenceBytes,
                                        onResolve = { decision, notes ->
                                            viewModel.resolveQcItem(item, decision, notes)
                                        },
                                    )
                                }
                            }
                        }

                        1 -> {
                            if (state.capabilities.hrAccessDenied) {
                                item {
                                    AccessDeniedControlCenterCard("برای مشاهده یا بررسی درخواست‌های مرخصی پرسنل، مجوز کارگزینی لازم است.")
                                }
                            } else if (state.pendingLeaves.isEmpty()) {
                                item {
                                    EmptyControlCenterCard("هیچ درخواست مرخصی در انتظار تایید وجود ندارد.")
                                }
                            } else {
                                items(state.pendingLeaves, key = { it.id }) { leave ->
                                    ManagerLeaveApprovalCard(
                                        leave = leave,
                                        canApproveHr = state.capabilities.canApproveHr,
                                        busy = state.busyKey == "leave:${leave.id}",
                                        loadPhotoBytes = viewModel::loadEvidenceBytes,
                                        onDecide = { approve, note ->
                                            viewModel.decideLeave(leave.id, approve, note)
                                        },
                                    )
                                }
                            }
                        }

                        else -> {
                            if (state.capabilities.hrAccessDenied) {
                                item {
                                    AccessDeniedControlCenterCard("برای مشاهده یا پرداخت درخواست‌های مساعده، مجوز کارگزینی یا پرداخت خزانه لازم است.")
                                }
                            } else if (state.pendingAdvances.isEmpty()) {
                                item {
                                    EmptyControlCenterCard("هیچ درخواست مساعده‌ای در انتظار بررسی نیست.")
                                }
                            } else {
                                items(state.pendingAdvances, key = { it.id }) { adv ->
                                    ManagerAdvanceApprovalCard(
                                        advance = adv,
                                        canApproveHr = state.capabilities.canApproveHr,
                                        canPayTreasury = state.capabilities.canPayTreasury,
                                        busy = state.busyKey == "adv:${adv.id}",
                                        onDecide = { action, note ->
                                            viewModel.decideAdvance(adv.id, action, note)
                                        },
                                        onMarkPaid = { trackingCode, note ->
                                            viewModel.markAdvancePaid(
                                                adv.id,
                                                trackingCode = trackingCode,
                                                managerNotes = note,
                                            )
                                        },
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
private fun KpiCard(
    label: String,
    count: Int,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = tint.copy(alpha = 0.1f),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(
                faNum(count),
                fontWeight = FontWeight.Black,
                fontSize = 18.sp,
                color = tint,
            )
            Text(
                label,
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
            )
        }
    }
}

@Composable
private fun StaleRefreshBanner(
    message: String,
    onRetry: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.errorContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                Icons.Filled.WarningAmber,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onErrorContainer,
                modifier = Modifier.size(20.dp),
            )
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    "به‌روزرسانی ناموفق بود — نمایش آخرین داده‌های دریافت‌شده",
                    fontWeight = FontWeight.Bold,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                )
                Text(
                    message,
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.85f),
                )
            }
            OutlinedButton(
                onClick = onRetry,
                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Text("تلاش مجدد", fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }
    }
}

@Composable
private fun AccessDeniedControlCenterCard(text: String) {
    Card(
        colors = CardDefaults.cardColors(
            containerColor = Color(0xFFF59E0B).copy(alpha = 0.12f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                Icons.Filled.AdminPanelSettings,
                contentDescription = null,
                tint = Color(0xFFD97706),
                modifier = Modifier.size(36.dp),
            )
            Spacer(Modifier.height(8.dp))
            Text(text, fontWeight = FontWeight.Bold, fontSize = 13.sp, color = Color(0xFFB45309))
        }
    }
}

@Composable
private fun EmptyControlCenterCard(text: String) {
    Card(
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(
                Icons.Filled.AdminPanelSettings,
                contentDescription = null,
                tint = Color(0xFF059669),
                modifier = Modifier.size(36.dp),
            )
            Spacer(Modifier.height(8.dp))
            Text(text, fontWeight = FontWeight.Bold, fontSize = 13.sp)
        }
    }
}

@Composable
private fun QcEscalationControlCard(
    item: ControlCenterQcItemDto,
    busy: Boolean,
    loadPhotoBytes: suspend (String, String) -> ByteArray?,
    onResolve: (String, String) -> Unit,
) {
    var managerNotes by remember(item.handoverLogId) { mutableStateOf("") }
    val curLabel = WorkshopStationViewModel.stationLabel(item.currentStationCode)
    val canReturnPrev = item.effectiveCanReturnToPrevious()
    val prevLabel = if (canReturnPrev) WorkshopStationViewModel.stationLabel(item.previousStationCode) else "—"
    val nextLabel = WorkshopStationViewModel.stationLabel(item.nextStationCode)
    val badgeColor = if (item.isEscalatedToManager) Color(0xFFDC2626) else Color(0xFFD97706)

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = badgeColor.copy(alpha = 0.14f),
                ) {
                    Text(
                        if (item.isEscalatedToManager) "ارجاع مستقیم به مدیر" else "برگشتی به مرحله قبل",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = badgeColor,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    "سفارش ${item.orderCode}",
                    fontWeight = FontWeight.Black,
                    fontSize = 13.sp,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    item.operatorName,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Text(
                "${item.partName} (قطعه ${faNum(item.pieceIndex)}) • ${faNum(item.lengthMm.roundToInt())}×${faNum(item.widthMm.roundToInt())} mm",
                fontWeight = FontWeight.Bold,
                fontSize = 13.sp,
            )
            Text(
                "ایستگاه فعلی: $curLabel • مرحله قبل: $prevLabel • مرحله بعد: $nextLabel",
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Surface(
                shape = RoundedCornerShape(8.dp),
                color = badgeColor.copy(alpha = 0.08f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        "علت: ${WorkshopStationViewModel.defectReasonLabel(item.defectReason)}",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        color = badgeColor,
                    )
                    item.defectNotes?.takeIf { it.isNotBlank() }?.let {
                        Text("توضیحات: $it", fontSize = 11.sp)
                    }
                }
            }

            item.photoUrl?.takeIf { it.isNotBlank() }?.let { url ->
                AuthenticatedEvidenceImage(
                    photoUrl = url,
                    loadBytes = loadPhotoBytes,
                    height = 160.dp,
                    contentDescription = "عکس ایراد کیفی قطعه",
                )
            }

            OutlinedTextField(
                value = managerNotes,
                onValueChange = { managerNotes = it },
                label = { Text("دستور / یادداشت مدیر (اختیاری)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                if (canReturnPrev) {
                    Button(
                        onClick = { onResolve("RETURN_TO_PREVIOUS", managerNotes) },
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Filled.Undo, null, Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("برگشت به $prevLabel", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }

                Button(
                    onClick = { onResolve("APPROVE_TO_NEXT", managerNotes) },
                    enabled = !busy,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(Icons.Filled.CheckCircle, null, Modifier.size(15.dp))
                    Spacer(Modifier.width(4.dp))
                    Text("تایید ← $nextLabel", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }

            OutlinedButton(
                onClick = { onResolve("SCRAP_REMAKE", managerNotes) },
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Filled.ContentCut, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.error)
                Spacer(Modifier.width(6.dp))
                Text(
                    "دستور برش و ساخت مجدد از ابتدا (اسقاط قطعه)",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.error,
                )
            }
        }
    }
}

@Composable
private fun ManagerLeaveApprovalCard(
    leave: EmployeeLeaveDto,
    canApproveHr: Boolean,
    busy: Boolean,
    loadPhotoBytes: suspend (String, String) -> ByteArray?,
    onDecide: (Boolean, String) -> Unit,
) {
    var note by remember(leave.id) { mutableStateOf("") }
    val empName = leave.employee?.fullName?.takeIf { it.isNotBlank() } ?: "پرسنل"

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(empName, fontWeight = FontWeight.Black, fontSize = 14.sp, modifier = Modifier.weight(1f))
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = Color(0xFF7C3AED).copy(alpha = 0.14f),
                ) {
                    Text(
                        leaveTypeLabel(leave.leaveType),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF7C3AED),
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }

            val startFa = JalaliCalendar.formatIsoFa(leave.startDate)
            val endFa = JalaliCalendar.formatIsoFa(leave.endDate)
            Text(
                if (leave.leaveType == "HOURLY") {
                    "تاریخ $startFa • مدت ${faNum(leave.hours.roundToInt())} ساعت"
                } else {
                    "از $startFa تا $endFa (${faNum(leave.days.roundToInt())} روز)"
                },
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
            )

            leave.reason?.takeIf { it.isNotBlank() }?.let {
                Text("علت: $it", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }

            leave.medicalCertUrl?.takeIf { it.isNotBlank() }?.let { url ->
                AuthenticatedEvidenceImage(
                    photoUrl = url,
                    loadBytes = loadPhotoBytes,
                    height = 130.dp,
                    contentDescription = "گواهی پزشکی",
                )
            }

            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("یادداشت مدیر (اختیاری)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            if (canApproveHr) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = { onDecide(true, note) },
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Filled.CheckCircle, null, Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("تایید مرخصی", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { onDecide(false, note) },
                        enabled = !busy,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Filled.Close, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.error)
                        Spacer(Modifier.width(4.dp))
                        Text("رد درخواست", fontSize = 12.sp, color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                    }
                }
            } else {
                Text(
                    "فقط قابل مشاهده (نیازمند مجوز تایید کارگزینی)",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun ManagerAdvanceApprovalCard(
    advance: SalaryAdvanceDto,
    canApproveHr: Boolean,
    canPayTreasury: Boolean,
    busy: Boolean,
    onDecide: (String, String) -> Unit,
    onMarkPaid: (String, String) -> Unit,
) {
    var note by remember(advance.id) { mutableStateOf("") }
    val empName = advance.employee?.fullName?.takeIf { it.isNotBlank() } ?: "پرسنل"

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(empName, fontWeight = FontWeight.Black, fontSize = 14.sp, modifier = Modifier.weight(1f))
                Text(
                    formatRialAsToman(advance.amount),
                    fontWeight = FontWeight.Black,
                    fontSize = 14.sp,
                    color = Color(0xFF059669),
                )
            }

            Text(
                "دوره فیش: ${JalaliCalendar.monthName(advance.periodMonth)} ${faNum(advance.periodYear)} • ${paymentMethodLabel(advance.paymentMethod)}",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            advance.employee?.let { emp ->
                val bank = emp.bankAccount?.takeIf { it.isNotBlank() } ?: emp.iban?.takeIf { it.isNotBlank() }
                if (bank != null) {
                    Text("حساب بانکی: $bank", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }

            advance.reason?.takeIf { it.isNotBlank() }?.let {
                Text("توضیحات: $it", fontSize = 11.sp)
            }

            OutlinedTextField(
                value = note,
                onValueChange = { note = it },
                label = { Text("یادداشت / دلیل تصمیم (اختیاری)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )

            // تفکیک کامل تأیید HR از پرداخت خزانه (STAB-37): پرش مستقیم PENDING -> PAID ممنوع است
            if (advance.status == "APPROVED") {
                if (canPayTreasury) {
                    var trackingCode by remember(advance.id) { mutableStateOf("") }
                    OutlinedTextField(
                        value = trackingCode,
                        onValueChange = { trackingCode = it },
                        label = { Text("کد رهگیری واریز (اختیاری)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = { onMarkPaid(trackingCode, note) },
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("ثبت واریز خزانه", fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                } else {
                    Text(
                        "تأییدشده — نیازمند مجوز پرداخت خزانه",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            } else if (canApproveHr) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = { onDecide("APPROVE", note) },
                        enabled = !busy,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF0284C7)),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("موافقت", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { onDecide("REJECT", note) },
                        enabled = !busy,
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text("رد درخواست", fontSize = 11.sp, color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                    }
                }
            } else {
                Text(
                    "فقط قابل مشاهده (نیازمند مجوز تایید کارگزینی)",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
