package com.warehouseos.operator.ui.screens.hr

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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.HourglassTop
import androidx.compose.material.icons.filled.Refresh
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.dto.SalaryAdvanceDto
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.faNum
import java.util.Locale
import kotlin.math.roundToLong

/** تبدیل صریح مبلغ ذخیره‌شدهٔ دیتابیس (ریال) به تومان برای نمایش در رابط کاربری (STAB-35). */
fun rialToToman(amountRial: Double): Long = (amountRial / 10.0).roundToLong()

/** تبدیل صریح مبلغ واردشده توسط کاربر (تومان) به ریال پیش از ارسال به سرور (STAB-35). */
fun tomanToRial(amountToman: Long): Double = amountToman.toDouble() * 10.0

/** قالب‌بندی مبلغی که هم‌اکنون بر حسب تومان است با لوکال ثابت ASCII پیش از فارسی‌سازی ارقام. */
fun formatToman(amountToman: Long): String {
    val formatted = String.format(Locale.US, "%,d", amountToman).replace(',', '٬')
    return "${faNum(formatted)} تومان"
}

/** قالب‌بندی مبلغ ریالی به صورت صریح (ریال). */
fun formatRial(amountRial: Double): String {
    val whole = amountRial.roundToLong()
    val formatted = String.format(Locale.US, "%,d", whole).replace(',', '٬')
    return "${faNum(formatted)} ریال"
}

/** تبدیل مبلغ ریالی دیتابیس به تومان و قالب‌بندی نمایشی (STAB-35). */
fun formatRialAsToman(amountRial: Double): String = formatToman(rialToToman(amountRial))

/**
 * قالب‌بندی مبالغ مساعده دریافتی از API (که بر حسب ریال در دیتابیس ذخیره شده‌اند) به تومان.
 * برای مبالغی که از پیش بر حسب تومان هستند، از [formatToman] استفاده کنید.
 */
fun formatMoneyToman(amountRial: Double): String = formatRialAsToman(amountRial)

fun paymentMethodLabel(method: String?): String = when (method) {
    "CARD" -> "کارت به کارت شتابی"
    "TRANSFER" -> "انتقال پایا / ساتنا (شبا)"
    "CASH" -> "نقدی از صندوق"
    else -> method ?: "انتقال بانکی"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AdvanceRequestScreen(
    onBack: () -> Unit,
    viewModel: AdvanceRequestViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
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

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("درخواست مساعده حقوق", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        Text(
                            state.employee?.let { "${it.fullName} • کسر از فیش حقوقی ماهانه" }
                                ?: "ثبت درخواست و پیگیری وضعیت پرداخت",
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
            LoadingState("در حال دریافت سوابق مساعده…")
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
                        Icon(Icons.Filled.AccountBalanceWallet, null, Modifier.size(42.dp), tint = Color(0xFF059669))
                        Text("پرونده پرسنلی یافت نشد", fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Text(
                            "حساب کاربری شما هنوز به پرونده پرسنلی در کارگزینی متصل نشده است. برای ثبت درخواست مساعده با مدیر یا واحد منابع انسانی هماهنگ فرمایید.",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(onClick = viewModel::refresh) { Text("بررسی مجدد") }
                    }
                }
            }
        } else {
            val monthAdvances = state.advances.filter {
                it.periodYear == state.currentYear && it.periodMonth == state.currentMonth
            }
            // تفکیک دقیق فاز ۶ + تبدیل صریح هر ردیف از ریال دیتابیس به تومان پیش از جمع (STAB-35)
            val totalApprovedUnpaidThisMonthToman = monthAdvances
                .filter { it.status == "APPROVED" }
                .sumOf { rialToToman(it.amount) }
            val totalPaidOpenThisMonthToman = monthAdvances
                .filter { it.status == "PAID" }
                .sumOf { rialToToman(it.amount) }
            val totalDeductedThisMonthToman = monthAdvances
                .filter { it.status == "DEDUCTED" }
                .sumOf { rialToToman(it.amount) }

            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                item {
                    Card(
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        elevation = CardDefaults.cardElevation(defaultElevation = 2.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Filled.AccountBalanceWallet, null, tint = Color(0xFF059669), modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    "وضعیت مساعده دوره ${JalaliCalendar.monthName(state.currentMonth)} ${faNum(state.currentYear)}",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 14.sp,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = Color(0xFF059669).copy(alpha = 0.09f),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text("پرداخت‌شده (باز)", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            formatToman(totalPaidOpenThisMonthToman),
                                            fontWeight = FontWeight.Black,
                                            fontSize = 13.sp,
                                            color = Color(0xFF059669),
                                        )
                                    }
                                }
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = Color(0xFFD97706).copy(alpha = 0.10f),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text("تأییدشده (در انتظار پرداخت)", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            formatToman(totalApprovedUnpaidThisMonthToman),
                                            fontWeight = FontWeight.Black,
                                            fontSize = 13.sp,
                                            color = Color(0xFFD97706),
                                        )
                                    }
                                }
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text("کسرشده در فیش", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            formatToman(totalDeductedThisMonthToman),
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.sp,
                                        )
                                    }
                                }
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Column(modifier = Modifier.padding(10.dp)) {
                                        Text("حساب واریز پرسنل", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        Spacer(Modifier.height(4.dp))
                                        Text(
                                            state.employee?.bankAccount?.takeIf { it.isNotBlank() }
                                                ?: state.employee?.iban?.takeIf { it.isNotBlank() }
                                                ?: "ثبت‌شده در کارگزینی",
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 12.sp,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }

                item {
                    PrimaryButton(
                        text = "ثبت درخواست مساعده جدید",
                        onClick = { showNewDialog = true },
                        icon = Icons.Filled.Add,
                    )
                }

                item {
                    Text(
                        "سوابق درخواست‌های مساعده (${faNum(state.advances.size)})",
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                }

                if (state.advances.isEmpty()) {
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
                                Text("هنوز درخواست مساعده‌ای ثبت نشده است", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                Text(
                                    "در صورت نیاز مالی پیش از صدور فیش حقوقی، درخواست خود را ثبت کنید.",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                } else {
                    items(state.advances, key = { it.id }) { adv ->
                        AdvanceHistoryCard(adv)
                    }
                }
            }
        }
    }

    if (showNewDialog) {
        NewAdvanceRequestDialog(
            state = state,
            onDismiss = { showNewDialog = false },
            onSubmit = { amount, year, month, method, reason ->
                viewModel.submitAdvance(amount, year, month, method, reason) {
                    showNewDialog = false
                }
            },
        )
    }
}

@Composable
private fun AdvanceHistoryCard(adv: SalaryAdvanceDto) {
    val (statusLabel, statusColor) = when (adv.status) {
        "APPROVED" -> "موافقت شده (آماده پرداخت)" to Color(0xFF0284C7)
        "PAID" -> "واریز شده" to Color(0xFF059669)
        "DEDUCTED" -> "کسر از فیش حقوقی" to Color(0xFF047857)
        "REJECTED" -> "عدم موافقت" to Color(0xFFDC2626)
        else -> "در انتظار بررسی مدیریت" to Color(0xFFD97706)
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    formatRialAsToman(adv.amount),
                    fontWeight = FontWeight.Black,
                    fontSize = 15.sp,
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

            Text(
                "دوره فیش: ${JalaliCalendar.monthName(adv.periodMonth)} ${faNum(adv.periodYear)} • ${paymentMethodLabel(adv.paymentMethod)}",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            adv.reason?.takeIf { it.isNotBlank() }?.let {
                Text("توضیحات: $it", fontSize = 11.sp)
            }

            if (!adv.trackingCode.isNullOrBlank() || !adv.paidDate.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = Color(0xFF059669).copy(alpha = 0.1f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        buildString {
                            adv.trackingCode?.takeIf { it.isNotBlank() }?.let {
                                append("کد پیگیری: $it ")
                            }
                            adv.paidDate?.takeIf { it.isNotBlank() }?.let {
                                append("• واریز: ${JalaliCalendar.formatIsoFa(it)}")
                            }
                        },
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF059669),
                        modifier = Modifier.padding(8.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun NewAdvanceRequestDialog(
    state: AdvanceRequestUiState,
    onDismiss: () -> Unit,
    onSubmit: (String, Int, Int, String, String) -> Unit,
) {
    var amountInput by remember { mutableStateOf("") }
    var periodYear by remember { mutableIntStateOf(state.currentYear) }
    var periodMonth by remember { mutableIntStateOf(state.currentMonth) }
    var paymentMethod by remember { mutableStateOf("CARD") }
    var reason by remember { mutableStateOf("") }

    val parsedAmountToman = WorkshopLabelPrinter.parseMoneyAmount(amountInput)
    val presets = listOf(
        2_000_000L to "۲ میلیون",
        5_000_000L to "۵ میلیون",
        10_000_000L to "۱۰ میلیون",
        15_000_000L to "۱۵ میلیون",
    )

    AlertDialog(
        onDismissRequest = { if (!state.isSubmitting) onDismiss() },
        title = { Text("ثبت تقاضای مساعده حقوق", fontWeight = FontWeight.Bold, fontSize = 16.sp) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(
                    value = amountInput,
                    onValueChange = { amountInput = it },
                    label = { Text("مبلغ درخواستی (تومان)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (parsedAmountToman != null && parsedAmountToman > 0L) {
                    Text(
                        "معادل: ${formatToman(parsedAmountToman)} (${formatRial(tomanToRial(parsedAmountToman))})",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF059669),
                    )
                }

                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    presets.forEach { (num, label) ->
                        FilterChip(
                            selected = parsedAmountToman == num,
                            onClick = { amountInput = num.toString() },
                            label = { Text("$label تومان", fontSize = 11.sp) },
                        )
                    }
                }

                Text("ماه فیش حقوقی:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    JalaliCalendar.MONTH_NAMES.forEachIndexed { idx, name ->
                        val m = idx + 1
                        FilterChip(
                            selected = periodMonth == m,
                            onClick = { periodMonth = m },
                            label = { Text(name, fontSize = 11.sp) },
                        )
                    }
                }

                Text("نحوه دریافت وجه:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf(
                        "CARD" to "کارت به کارت",
                        "TRANSFER" to "انتقال شبا",
                        "CASH" to "نقدی",
                    ).forEach { (code, label) ->
                        FilterChip(
                            selected = paymentMethod == code,
                            onClick = { paymentMethod = code },
                            label = { Text(label, fontSize = 11.sp) },
                        )
                    }
                }

                OutlinedTextField(
                    value = reason,
                    onValueChange = { reason = it },
                    label = { Text("علت درخواست (اختیاری)") },
                    minLines = 2,
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = !state.isSubmitting && parsedAmountToman != null && parsedAmountToman > 0L,
                onClick = { onSubmit(amountInput, periodYear, periodMonth, paymentMethod, reason) },
            ) {
                Icon(
                    if (state.isSubmitting) Icons.Filled.HourglassTop else Icons.Filled.CheckCircle,
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                )
                Spacer(Modifier.width(4.dp))
                Text(if (state.isSubmitting) "در حال ثبت…" else "ثبت درخواست", fontWeight = FontWeight.Bold)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !state.isSubmitting) { Text("انصراف") }
        },
    )
}
