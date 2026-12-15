package com.warehouseos.operator.ui.screens.hr

import android.Manifest
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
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
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.EventNote
import androidx.compose.material.icons.filled.HourglassTop
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.warehouseos.operator.data.remote.dto.EmployeeLeaveDto
import com.warehouseos.operator.data.remote.dto.LeaveBalanceDto
import com.warehouseos.operator.ui.components.AuthenticatedEvidenceImage
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.JalaliDate
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.voice.StillCameraCapture
import kotlin.math.roundToInt

private data class LeaveTypeMeta(
    val code: String,
    val label: String,
    val desc: String,
    val color: Color,
)

private val LEAVE_TYPES = listOf(
    LeaveTypeMeta("DAILY", "استحقاقی روزانه", "کسر از سهمیه سالانه", Color(0xFF059669)),
    LeaveTypeMeta("HOURLY", "مرخصی ساعتی", "هر ۸ ساعت معادل ۱ روز", Color(0xFF2563EB)),
    LeaveTypeMeta("SICK", "استعلاجی (بیماری)", "با عکس گواهی پزشک", Color(0xFFD97706)),
    LeaveTypeMeta("UNPAID", "بدون حقوق", "کسر روز از کارکرد ماه", Color(0xFF7C3AED)),
    LeaveTypeMeta("MARRIAGE", "تشویقی ازدواج", "۳ روز مرخصی با حقوق", Color(0xFFE11D48)),
    LeaveTypeMeta("BEREAVEMENT", "فوت بستگان", "۳ روز طبق قانون کار", Color(0xFF475569)),
    LeaveTypeMeta("OTHER", "سایر موارد", "با موافقت مدیریت", Color(0xFF64748B)),
)

fun leaveTypeLabel(code: String): String =
    LEAVE_TYPES.firstOrNull { it.code == code }?.label ?: code

@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun LeaveRequestScreen(
    onBack: () -> Unit,
    viewModel: LeaveRequestViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val camPerm = rememberPermissionState(Manifest.permission.CAMERA)
    var showNewDialog by remember { mutableStateOf(false) }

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

    if (state.isCapturingPhoto) {
        if (camPerm.status.isGranted) {
            StillCameraCapture(
                photoCount = if (state.localPhotoFile != null) 1 else 0,
                maxPhotos = 1,
                onCaptured = viewModel::onPhotoCaptured,
                onDone = viewModel::closeCamera,
                createCaptureFile = viewModel::createCaptureFile,
            )
        } else {
            LaunchedEffect(Unit) { camPerm.launchPermissionRequest() }
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
                    Text("برای عکاسی از گواهی پزشکی مجوز دوربین لازم است.")
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton("اعطای دسترسی دوربین", onClick = { camPerm.launchPermissionRequest() })
                    TextButton(onClick = viewModel::closeCamera) { Text("بازگشت") }
                }
            }
        }
        return
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("درخواست مرخصی و کاردکس", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            state.employee?.let { "${it.fullName} • کد ${it.personnelCode ?: "-"}" }
                                ?: "ثبت مرخصی روزانه، ساعتی و استعلاجی",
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
        if (state.isLoading && state.employee == null) {
            LoadingState("در حال دریافت کاردکس و سوابق مرخصی…")
        } else if (state.noEmployeeDossier) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding)
                    .padding(24.dp),
                contentAlignment = Alignment.Center,
            ) {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Filled.EventNote, null, Modifier.size(42.dp), tint = MaterialTheme.colorScheme.primary)
                        Text("پرونده پرسنلی یافت نشد", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(
                            "حساب کاربری شما هنوز در بخش منابع انسانی (کارگزینی) به پرونده پرسنلی متصل نشده است. لطفاً از مدیر کارگاه یا واحد کارگزینی بخواهید حساب شما را متصل کنند.",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(onClick = viewModel::refresh) { Text("بررسی مجدد") }
                    }
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    LeaveBalanceCard(state.balance)
                }

                item {
                    PrimaryButton(
                        text = "ثبت درخواست مرخصی جدید",
                        onClick = { showNewDialog = true },
                        icon = Icons.Filled.Add,
                    )
                }

                item {
                    Text(
                        "سوابق و وضعیت درخواست‌ها (${faNum(state.leaves.size)})",
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                }

                if (state.leaves.isEmpty()) {
                    item {
                        Card(
                            colors = CardDefaults.cardColors(
                                containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(20.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                Text("هنوز درخواست مرخصی‌ای ثبت نکرده‌اید", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                Text(
                                    "با زدن دکمه بالا می‌توانید درخواست مرخصی ساعتی، روزانه یا استعلاجی ثبت کنید.",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                } else {
                    items(state.leaves, key = { it.id }) { leave ->
                        LeaveHistoryCard(
                            leave = leave,
                            isDeleting = state.busyDeleteId == leave.id,
                            onCancel = { viewModel.cancelPendingLeave(leave.id) },
                            loadPhotoBytes = viewModel::loadEvidenceBytes,
                        )
                    }
                }
            }
        }
    }

    if (showNewDialog) {
        NewLeaveRequestDialog(
            state = state,
            onDismiss = {
                viewModel.clearLocalPhoto()
                showNewDialog = false
            },
            onOpenCamera = {
                if (!camPerm.status.isGranted) camPerm.launchPermissionRequest()
                viewModel.openCamera()
            },
            onRemovePhoto = viewModel::clearLocalPhoto,
            onSubmit = { type, start, end, hours, reason ->
                viewModel.submitLeave(type, start, end, hours, reason) {
                    showNewDialog = false
                }
            },
        )
    }
}

@Composable
private fun LeaveBalanceCard(balance: LeaveBalanceDto?) {
    val year = balance?.year ?: JalaliCalendar.today().year

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.EventNote, null, tint = Color(0xFF7C3AED), modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    "کاردکس مرخصی سال ${faNum(year)}",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    modifier = Modifier.weight(1f),
                )
            }

            // اصل ۶: اطلاعات ناموجود یا خطای دریافت را به‌جای عدد صفر/فرضی به‌صورت شفاف نمایش می‌دهیم
            if (balance == null) {
                Text(
                    text = "کاردکس مانده مرخصی از سرور دریافت نشد یا ثبت نشده است.",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    BalanceMetricBox(
                        title = "سهمیه سال",
                        value = "${faNum(balance.totalEntitledDays.roundToInt())} روز",
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f),
                    )
                    BalanceMetricBox(
                        title = "استفاده شده",
                        value = "${faNum(formatDecimalFa(balance.usedDays))} روز",
                        tint = Color(0xFFD97706),
                        modifier = Modifier.weight(1f),
                    )
                    BalanceMetricBox(
                        title = "مانده مجاز",
                        value = "${faNum(formatDecimalFa(balance.remainingDays))} روز",
                        tint = Color(0xFF059669),
                        modifier = Modifier.weight(1f),
                    )
                }
            }
        }
    }
}

private fun formatDecimalFa(v: Double): String {
    val rounded = (v * 10.0).roundToInt() / 10.0
    return if (rounded % 1.0 == 0.0) rounded.toInt().toString() else rounded.toString()
}

@Composable
private fun BalanceMetricBox(
    title: String,
    value: String,
    tint: Color,
    modifier: Modifier = Modifier,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = tint.copy(alpha = 0.09f),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Text(title, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(4.dp))
            Text(value, fontWeight = FontWeight.Black, fontSize = 14.sp, color = tint)
        }
    }
}

@Composable
private fun LeaveHistoryCard(
    leave: EmployeeLeaveDto,
    isDeleting: Boolean,
    onCancel: () -> Unit,
    loadPhotoBytes: suspend (String, String) -> ByteArray?,
) {
    val meta = LEAVE_TYPES.firstOrNull { it.code == leave.leaveType } ?: LEAVE_TYPES.last()
    val (statusLabel, statusColor) = when (leave.status) {
        "APPROVED" -> "تایید شده" to Color(0xFF059669)
        "REJECTED" -> "عدم موافقت" to Color(0xFFDC2626)
        else -> "در انتظار تایید مدیر" to Color(0xFFD97706)
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(6.dp),
                    color = meta.color.copy(alpha = 0.14f),
                ) {
                    Text(
                        meta.label,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = meta.color,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
                Spacer(Modifier.width(8.dp))
                Text(
                    if (leave.leaveType == "HOURLY") {
                        "${faNum(formatDecimalFa(leave.hours))} ساعت"
                    } else {
                        "${faNum(formatDecimalFa(leave.days))} روز"
                    },
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                    modifier = Modifier.weight(1f),
                )
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = statusColor.copy(alpha = 0.14f),
                ) {
                    Text(
                        statusLabel,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = statusColor,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                    )
                }
            }

            val startFa = JalaliCalendar.formatIsoFa(leave.startDate)
            val endFa = JalaliCalendar.formatIsoFa(leave.endDate)
            Text(
                if (startFa == endFa || leave.leaveType == "HOURLY") {
                    "تاریخ: $startFa"
                } else {
                    "از $startFa تا $endFa"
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
                    height = 120.dp,
                    contentDescription = "تصویر گواهی پزشکی",
                )
            }

            leave.managerNotes?.takeIf { it.isNotBlank() }?.let { note ->
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        "نظر مدیر: $note",
                        fontSize = 11.sp,
                        modifier = Modifier.padding(8.dp),
                    )
                }
            }

            if (leave.status == "PENDING") {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = onCancel, enabled = !isDeleting) {
                        Icon(Icons.Filled.Delete, null, Modifier.size(15.dp), tint = MaterialTheme.colorScheme.error)
                        Spacer(Modifier.width(4.dp))
                        Text(
                            if (isDeleting) "در حال لغو…" else "لغو درخواست",
                            color = MaterialTheme.colorScheme.error,
                            fontSize = 11.sp,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun NewLeaveRequestDialog(
    state: LeaveRequestUiState,
    onDismiss: () -> Unit,
    onOpenCamera: () -> Unit,
    onRemovePhoto: () -> Unit,
    onSubmit: (String, JalaliDate, JalaliDate, Int, String) -> Unit,
) {
    val today = remember { JalaliCalendar.today() }
    var leaveType by remember { mutableStateOf("DAILY") }
    var startDate by remember { mutableStateOf(today) }
    var endDate by remember { mutableStateOf(today) }
    var hours by remember { mutableIntStateOf(2) }
    var reason by remember { mutableStateOf("") }

    val inclusiveDays = JalaliCalendar.inclusiveDaysBetween(startDate, endDate)

    AlertDialog(
        onDismissRequest = { if (!state.isSubmitting) onDismiss() },
        title = { Text("ثبت درخواست مرخصی جدید", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text("نوع مرخصی:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    LEAVE_TYPES.forEach { meta ->
                        FilterChip(
                            selected = leaveType == meta.code,
                            onClick = { leaveType = meta.code },
                            label = { Text(meta.label, fontSize = 11.sp) },
                        )
                    }
                }

                // پیش‌انتخاب‌های سریع تاریخ برای راحتی اپراتور
                Text("انتخاب سریع بازه:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    FilterChip(
                        selected = startDate == today && endDate == today,
                        onClick = { startDate = today; endDate = today },
                        label = { Text("امروز (۱ روز)", fontSize = 11.sp) },
                    )
                    val tomorrow = today.plusDays(1)
                    FilterChip(
                        selected = startDate == tomorrow && endDate == tomorrow,
                        onClick = { startDate = tomorrow; endDate = tomorrow },
                        label = { Text("فردا (۱ روز)", fontSize = 11.sp) },
                    )
                    val twoDays = tomorrow.plusDays(1)
                    FilterChip(
                        selected = startDate == tomorrow && endDate == twoDays,
                        onClick = { startDate = tomorrow; endDate = twoDays },
                        label = { Text("۲ روز از فردا", fontSize = 11.sp) },
                    )
                    val threeDays = tomorrow.plusDays(2)
                    FilterChip(
                        selected = startDate == tomorrow && endDate == threeDays,
                        onClick = { startDate = tomorrow; endDate = threeDays },
                        label = { Text("۳ روز از فردا", fontSize = 11.sp) },
                    )
                }

                JalaliDateStepperRow(
                    label = "تاریخ شروع:",
                    date = startDate,
                    onChange = { next ->
                        startDate = next
                        if (endDate < next) endDate = next
                    },
                )

                if (leaveType == "HOURLY") {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("مدت ساعتی:", fontWeight = FontWeight.Bold, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        IconButton(onClick = { hours = (hours - 1).coerceAtLeast(1) }) {
                            Icon(Icons.Filled.Remove, "کمتر")
                        }
                        Text("${faNum(hours)} ساعت", fontWeight = FontWeight.Black, fontSize = 14.sp)
                        IconButton(onClick = { hours = (hours + 1).coerceAtMost(8) }) {
                            Icon(Icons.Filled.Add, "بیشتر")
                        }
                    }
                } else {
                    JalaliDateStepperRow(
                        label = "تاریخ پایان:",
                        date = endDate,
                        onChange = { endDate = it },
                    )
                    Surface(
                        shape = RoundedCornerShape(8.dp),
                        color = if (inclusiveDays != null) Color(0xFF059669).copy(alpha = 0.1f) else MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = if (inclusiveDays != null) {
                                "مدت محاسبه‌شده: ${faNum(inclusiveDays)} روز (${startDate.formatFaLong()} تا ${endDate.formatFaLong()})"
                            } else {
                                "تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد"
                            },
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (inclusiveDays != null) Color(0xFF059669) else MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(8.dp),
                        )
                    }
                }

                if (leaveType == "SICK") {
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color(0xFFD97706).copy(alpha = 0.1f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("تصویر گواهی پزشک (استعلاجی):", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            val localFile = state.localPhotoFile
                            if (localFile != null && localFile.exists()) {
                                val bmp = remember(localFile.absolutePath) {
                                    BitmapFactory.decodeFile(localFile.absolutePath)?.asImageBitmap()
                                }
                                if (bmp != null) {
                                    Image(
                                        bitmap = bmp,
                                        contentDescription = "گواهی پزشکی",
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(120.dp)
                                            .clip(RoundedCornerShape(8.dp)),
                                    )
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedButton(onClick = onOpenCamera, modifier = Modifier.weight(1f)) {
                                        Text("تغییر عکس", fontSize = 11.sp)
                                    }
                                    TextButton(onClick = onRemovePhoto) {
                                        Text("حذف", color = MaterialTheme.colorScheme.error, fontSize = 11.sp)
                                    }
                                }
                            } else {
                                OutlinedButton(onClick = onOpenCamera, modifier = Modifier.fillMaxWidth()) {
                                    Icon(Icons.Filled.PhotoCamera, null, Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("گرفتن عکس از گواهی پزشک با دوربین", fontSize = 12.sp)
                                }
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("علت و توضیحات مرخصی") },
                    minLines = 2,
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = !state.isSubmitting && (leaveType == "HOURLY" || inclusiveDays != null),
                onClick = { onSubmit(leaveType, startDate, endDate, hours, reason) },
            ) {
                Icon(
                    if (state.isSubmitting) Icons.Filled.HourglassTop else Icons.Filled.CheckCircle,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(4.dp))
                Text(if (state.isSubmitting) "در حال ثبت…" else "ثبت و ارسال به مدیر", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !state.isSubmitting) { Text("انصراف") }
        },
    )
}

@Composable
private fun JalaliDateStepperRow(
    label: String,
    date: JalaliDate,
    onChange: (JalaliDate) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 4.dp),
        ) {
            Text(label, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.weight(1f))
            IconButton(onClick = { onChange(date.plusDays(-1)) }, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Filled.Remove, "روز قبل", Modifier.size(16.dp))
            }
            Text(
                date.formatFaLong(),
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp,
                modifier = Modifier.padding(horizontal = 6.dp),
            )
            IconButton(onClick = { onChange(date.plusDays(1)) }, modifier = Modifier.size(32.dp)) {
                Icon(Icons.Filled.Add, "روز بعد", Modifier.size(16.dp))
            }
        }
    }
}
