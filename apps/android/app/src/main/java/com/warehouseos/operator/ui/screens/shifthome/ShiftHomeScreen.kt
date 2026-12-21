package com.warehouseos.operator.ui.screens.shifthome

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Assignment
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.Build
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.EventNote
import androidx.compose.material.icons.filled.ExpandLess
import androidx.compose.material.icons.filled.ExpandMore
import androidx.compose.material.icons.filled.FormatPaint
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Inventory2
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.local.OutboxType
import com.warehouseos.operator.ui.components.ActionCard
import com.warehouseos.operator.ui.components.BannerType
import com.warehouseos.operator.ui.components.BrandMark
import com.warehouseos.operator.ui.components.Dimens
import com.warehouseos.operator.ui.components.KioskOperatorSwitchBar
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.ShiftChecklistModalDialog
import com.warehouseos.operator.ui.components.StatusBanner
import com.warehouseos.operator.ui.components.faNum

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShiftHomeScreen(
    onStockIn: () -> Unit,
    onCount: () -> Unit,
    onLocate: () -> Unit,
    onLinkBarcode: () -> Unit,
    onTransfer: () -> Unit,
    onMyWork: () -> Unit,
    onWorkTasks: () -> Unit,
    onShiftChecklists: () -> Unit = {},
    onTools: () -> Unit,
    onMachines: () -> Unit,
    onWorkshopStation: () -> Unit = {},
    onPaintStation: () -> Unit = {},
    onVeneerStation: () -> Unit = {},
    onLeaveRequests: () -> Unit = {},
    onAdvanceRequests: () -> Unit = {},
    onControlCenter: () -> Unit = {},
    onChat: () -> Unit = {},
    onNotifications: () -> Unit = {},
    onOfficeKartabl: () -> Unit = {},
    onSettings: () -> Unit,
    onLogout: () -> Unit,
    viewModel: ShiftHomeViewModel = hiltViewModel(),
) {
    val sessionId by viewModel.sessionId.collectAsState()
    val uiState by viewModel.uiState.collectAsState()
    val pendingCount by viewModel.pendingCount.collectAsState()
    val pendingPhotoCount by viewModel.pendingPhotoCount.collectAsState()
    val pendingWorkCount by viewModel.pendingWorkCount.collectAsState()
    val chatPendingOutbox by viewModel.chatPendingOutboxCount.collectAsState()
    val activeKioskOperator by viewModel.activeKioskOperator.collectAsState()
    val kioskSessionState by viewModel.kioskSessionState.collectAsState()
    val failedItems by viewModel.failedItems.collectAsState()
    var showLogoutConfirm by remember { mutableStateOf(false) }

    // ابزارهای انبار به صورت پیش‌فرض بسته است و فقط وقتی رویش کلیک کنیم باز می‌شود.
    var warehouseToolsExpanded by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(Unit) {
        viewModel.refreshControlCenterCount()
        viewModel.refreshCommunicationBadges()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("کاردو • Kardo", fontWeight = FontWeight.Bold)
                        Text(
                            "خانه کارگاه و انبار",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
                actions = {
                    IconButton(onClick = onSettings) {
                        Icon(Icons.Filled.Settings, "تنظیمات", Modifier.size(Dimens.icon))
                    }
                    IconButton(onClick = {
                        if ((uiState.checklistsData?.summary?.pendingEnd ?: 0) > 0) {
                            viewModel.openChecklistModal("SHIFT_END", forLogout = true)
                        } else {
                            showLogoutConfirm = true
                        }
                    }) {
                        Icon(Icons.AutoMirrored.Filled.Logout, "خروج", Modifier.size(Dimens.icon))
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = Dimens.screenPadding, vertical = Dimens.gap),
            verticalArrangement = Arrangement.spacedBy(Dimens.gap),
        ) {
            GreetingHeader(viewModel.fullName, viewModel.roleLabel)

            // تعویض سریع اپراتور با PIN روی تبلت مشترک ایستگاه (DEC-02)
            KioskOperatorSwitchBar(
                activeOperator = activeKioskOperator,
                sessionState = kioskSessionState,
                operators = uiState.kioskOperators,
                isLoadingOperators = uiState.isLoadingKioskOperators,
                isVerifying = uiState.isVerifyingKioskPin,
                error = uiState.kioskError,
                isDialogOpen = uiState.isKioskDialogOpen,
                onOpenSelector = viewModel::openKioskDialog,
                onDismissDialog = viewModel::dismissKioskDialog,
                onVerifyPin = viewModel::verifyKioskPin,
                onClearOperator = viewModel::clearKioskOperator,
                onClearError = viewModel::clearKioskError,
            )

            if (pendingCount > 0) {
                StatusBanner(
                    text = "${faNum(pendingCount)} عملیات در انتظار ارسال",
                    type = BannerType.Warning,
                    icon = Icons.Filled.CloudUpload,
                    onClick = viewModel::syncNow,
                )
            }
            if (chatPendingOutbox > 0) {
                StatusBanner(
                    text = "${faNum(chatPendingOutbox)} پیام چت در صف ارسال آفلاین",
                    type = BannerType.Warning,
                    icon = Icons.AutoMirrored.Filled.Chat,
                    onClick = viewModel::syncNow,
                )
            }
            if (pendingPhotoCount > 0) {
                StatusBanner(
                    text = "${faNum(pendingPhotoCount)} عکس در انتظار وای‌فای مغازه",
                    type = BannerType.Info,
                    icon = Icons.Filled.PhotoCamera,
                )
            }
            if (failedItems.isNotEmpty()) {
                FailedSyncSection(failedItems, viewModel::retryFailed, viewModel::discardFailed)
            }

            // ── چک‌لیست‌های شروع و پایان شیفت ──
            val checklistsSummary = uiState.checklistsData?.summary
            val pendingChecklistsCount =
                (checklistsSummary?.pendingStart ?: 0) +
                    (checklistsSummary?.pendingEnd ?: 0) +
                    (checklistsSummary?.pendingOther ?: 0)
            ActionCard(
                title = "چک‌لیست‌های شیفت (شروع و پایان)",
                subtitle = if (checklistsSummary != null && checklistsSummary.total > 0) {
                    "شروع مانده: ${faNum(checklistsSummary.pendingStart)} • پایان مانده: ${faNum(checklistsSummary.pendingEnd)} • تکمیل: ${faNum(checklistsSummary.completed)}/${faNum(checklistsSummary.total)}"
                } else {
                    "چک‌لیست اول صبح، پایان شیفت و موارد اختصاصی تعریف‌شده توسط مدیر"
                },
                icon = Icons.Filled.Checklist,
                accent = AccentWorkshop,
                badge = pendingChecklistsCount.takeIf { it > 0 },
                highlighted = (checklistsSummary?.pendingStart ?: 0) > 0,
                onClick = onShiftChecklists,
            )

            // ── ارتباطات، پیام‌رسان و مرکز اعلان‌ها (فاز ۳) ──
            SectionLabel("ارتباطات و اعلان‌ها")
            ActionCard(
                title = "پیام‌رسان کاردو",
                subtitle = if (uiState.chatUnreadCount > 0) {
                    "${faNum(uiState.chatUnreadCount)} پیام خوانده‌نشده • ارسال عکس، ویس و پیگیری سفارش"
                } else {
                    "کانال‌ها، گروه‌های پروژه، گفتگوی مستقیم، عکس و ویس کارگاهی"
                },
                icon = Icons.AutoMirrored.Filled.Chat,
                accent = AccentChat,
                badge = uiState.chatUnreadCount.takeIf { it > 0 },
                highlighted = uiState.chatUnreadCount > 0,
                onClick = onChat,
            )
            ActionCard(
                title = "مرکز اعلان‌ها",
                subtitle = if (uiState.notificationsUnreadCount > 0) {
                    "${faNum(uiState.notificationsUnreadCount)} اعلان خوانده‌نشده از مدیران و سیستم"
                } else {
                    "اطلاعیه‌ها، ابلاغ‌ها و پیام‌های مدیریتی"
                },
                icon = Icons.Filled.Notifications,
                accent = AccentNotifications,
                badge = uiState.notificationsUnreadCount.takeIf { it > 0 },
                highlighted = uiState.notificationsUnreadCount > 0,
                onClick = onNotifications,
            )
            ActionCard(
                title = "کارتابل اداری و دبیرخانه",
                subtitle = if (uiState.officeKartablCount > 0) {
                    "${faNum(uiState.officeKartablCount)} درخواست یا ارجاع منتظر اقدام شما"
                } else {
                    "ثبت درخواست اداری، گردش تأیید و ارجاعات دبیرخانه"
                },
                icon = Icons.AutoMirrored.Filled.Assignment,
                accent = AccentChat,
                badge = uiState.officeKartablCount.takeIf { it > 0 },
                highlighted = uiState.officeKartablCount > 0,
                onClick = onOfficeKartabl,
            )

            // ── مرکز کنترل مدیریت (ویژه مدیر کل و مدیر کارگاه/انبار) ──
            if (viewModel.isManager) {
                SectionLabel("مدیریت و نظارت")
                ActionCard(
                    title = "مرکز کنترل کارگاه و پرسنل",
                    subtitle = "تعیین تکلیف ارجاعات کنترل کیفی قطعات، تایید مرخصی‌ها و مساعده‌های پرسنل",
                    icon = Icons.Filled.AdminPanelSettings,
                    accent = AccentControlCenter,
                    badge = uiState.controlCenterPendingCount.takeIf { it > 0 },
                    highlighted = uiState.controlCenterPendingCount > 0,
                    onClick = onControlCenter,
                )
            }

            // ── ۱. خط تولید و ایستگاه‌های کارگاه ──
            SectionLabel("۱. خط تولید و ایستگاه‌های کارگاه")
            ActionCard(
                title = "ایستگاه تولید، نقشه برش/CNC و کنترل کیفیت",
                subtitle = "نقشه اسمارت‌کات برش و CNC، چاپ لیبل تکی/انتخابی/دسته‌ای، گیت تایید کیفی و مشارکت همکار",
                icon = Icons.Filled.Group,
                accent = AccentWorkshop,
                onClick = onWorkshopStation,
            )
            ActionCard(
                title = "ایستگاه رنگ و ترازوی دیجیتال",
                subtitle = "توزین پایه/هاردنر/تینر با ترازوی شبکه یا دستی، کسر از انبار رنگ و چاپ لیبل",
                icon = Icons.Filled.FormatPaint,
                accent = AccentPaint,
                onClick = onPaintStation,
            )
            ActionCard(
                title = "انبار روکش و چیدمان ممبران/وکیوم",
                subtitle = "نقشه چیدمان قطعات روی عرض رول، محاسبه متراژ و کسر از موجودی رنگ رول",
                icon = Icons.Filled.Layers,
                accent = AccentVeneer,
                onClick = onVeneerStation,
            )

            // ── ۲. نگهداری ابزار و ماشین‌آلات ──
            SectionLabel("۲. نگهداری ابزار و ماشین‌آلات")
            ActionCard(
                title = "ابزار کارگاه",
                subtitle = "کنتور کارکرد، تیزکاری و اسکن برچسب ابزار",
                icon = Icons.Filled.Build,
                accent = AccentTools,
                onClick = onTools,
            )
            ActionCard(
                title = "سرویس دستگاه",
                subtitle = "روغن‌کاری، چک‌لیست سرویس دوره‌ای و اسکن دستگاه",
                icon = Icons.Filled.Settings,
                accent = AccentMachines,
                onClick = onMachines,
            )

            // ── ۳. امور پرسنلی و منابع انسانی ──
            SectionLabel("۳. امور پرسنلی و رفاهی")
            ActionCard(
                title = "درخواست مرخصی",
                subtitle = "ثبت مرخصی روزانه، ساعتی، استعلاجی با عکس گواهی و مشاهده مانده مرخصی",
                icon = Icons.Filled.EventNote,
                accent = AccentLeave,
                onClick = onLeaveRequests,
            )
            ActionCard(
                title = "درخواست مساعده",
                subtitle = "ثبت تقاضای مساعده حقوق، انتخاب ماه فیش و پیگیری وضعیت پرداخت",
                icon = Icons.Filled.AccountBalanceWallet,
                accent = AccentAdvance,
                onClick = onAdvanceRequests,
            )

            // ── ۴. عملیات شیفت و انبارداری ──
            SectionLabel("۴. عملیات شیفت و انبارداری")
            if (sessionId == null) {
                NoSessionContent(uiState.isStarting, uiState.error, viewModel::startShift)
            } else {
                PrimaryButton(
                    text = "ثبت ورود کالا",
                    onClick = onStockIn,
                    icon = Icons.Filled.Add,
                    height = Dimens.hugeActionHeight,
                )
            }

            ActionCard(
                title = "کارهای انبار",
                subtitle = if (pendingWorkCount > 0) "${faNum(pendingWorkCount)} کار ارجاعی در جریان" else "برداشتن و چیدن کالاهای ارجاعی",
                icon = Icons.AutoMirrored.Filled.Assignment,
                badge = pendingWorkCount.takeIf { it > 0 },
                accent = AccentWork,
                highlighted = pendingWorkCount > 0,
                onClick = onWorkTasks,
            )

            // بخش جمع‌شونده ابزارهای انبار — فقط با کلیک روی آن باز می‌شود.
            CollapsibleWarehouseToolsCard(
                expanded = warehouseToolsExpanded,
                onToggle = { warehouseToolsExpanded = !warehouseToolsExpanded },
                onCount = onCount,
                onLocate = onLocate,
                onLinkBarcode = onLinkBarcode,
                onTransfer = onTransfer,
                onMyWork = onMyWork,
            )

            if (sessionId != null) {
                TextButton(
                    onClick = viewModel::startShift,
                    enabled = !uiState.isStarting,
                    modifier = Modifier.fillMaxWidth(),
                ) { Text("شروع شیفت جدید") }
            }
        }
    }

    if (showLogoutConfirm) {
        AlertDialog(
            onDismissRequest = { if (!uiState.isLoggingOut) showLogoutConfirm = false },
            title = { Text("خروج از حساب") },
            text = { Text("آیا از خروج مطمئن هستید؟ شیفت جاری بسته می‌شود.") },
            confirmButton = {
                TextButton(
                    enabled = !uiState.isLoggingOut,
                    onClick = {
                        viewModel.logout(
                            onComplete = {
                                showLogoutConfirm = false
                                onLogout()
                            },
                        )
                    },
                ) { Text(if (uiState.isLoggingOut) "در حال خروج..." else "خروج") }
            },
            dismissButton = {
                TextButton(
                    enabled = !uiState.isLoggingOut,
                    onClick = { showLogoutConfirm = false },
                ) { Text("انصراف") }
            },
        )
    }

    val activeChecklistData = uiState.checklistsData
    val activeChecklistTrigger = uiState.activeChecklistTrigger
    if (activeChecklistData != null && activeChecklistTrigger != null) {
        ShiftChecklistModalDialog(
            data = activeChecklistData,
            triggerFilter = activeChecklistTrigger,
            isSubmitting = uiState.isSubmittingChecklist,
            error = uiState.checklistError,
            secondaryActionLabel = if (uiState.isChecklistLogoutFlow) "خروج بدون تکمیل" else null,
            onSecondaryAction = if (uiState.isChecklistLogoutFlow) {
                {
                    viewModel.dismissChecklistModal()
                    showLogoutConfirm = true
                }
            } else null,
            onDismiss = viewModel::dismissChecklistModal,
            onSubmit = { templateId, items, note, finalize, continueAfter ->
                viewModel.submitChecklist(
                    templateId = templateId,
                    items = items,
                    note = note,
                    finalize = finalize,
                    continueAfter = continueAfter,
                    onContinue = { showLogoutConfirm = true },
                )
            },
        )
    }
}

@Composable
private fun CollapsibleWarehouseToolsCard(
    expanded: Boolean,
    onToggle: () -> Unit,
    onCount: () -> Unit,
    onLocate: () -> Unit,
    onLinkBarcode: () -> Unit,
    onTransfer: () -> Unit,
    onMyWork: () -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    Card(
        onClick = onToggle,
        shape = RoundedCornerShape(Dimens.corner),
        colors = CardDefaults.cardColors(
            containerColor = if (expanded) scheme.primaryContainer.copy(alpha = 0.45f) else scheme.surface,
            contentColor = scheme.onSurface,
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(Dimens.cardPadding),
        ) {
            Surface(
                color = AccentWarehouseTools.copy(alpha = 0.16f),
                contentColor = AccentWarehouseTools,
                shape = CircleShape,
            ) {
                Box(
                    modifier = Modifier.size(Dimens.iconHuge),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(
                        Icons.Filled.Inventory2,
                        contentDescription = null,
                        modifier = Modifier.size(Dimens.icon),
                    )
                }
            }
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = Dimens.gap),
            ) {
                Text(
                    text = "ابزارهای انبار",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (expanded) {
                        "برای بستن ابزارهای انبار کلیک کنید"
                    } else {
                        "برای نمایش کلیک کنید • انبارگردانی، یافتن کالا، بارکد، انتقال قفسه"
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = scheme.onSurface.copy(alpha = 0.72f),
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            Icon(
                imageVector = if (expanded) Icons.Filled.ExpandLess else Icons.Filled.ExpandMore,
                contentDescription = if (expanded) "بستن ابزارهای انبار" else "باز کردن ابزارهای انبار",
                tint = AccentWarehouseTools,
                modifier = Modifier.size(28.dp),
            )
        }
    }

    AnimatedVisibility(
        visible = expanded,
        enter = expandVertically() + fadeIn(),
        exit = shrinkVertically() + fadeOut(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = Dimens.gapSmall),
            verticalArrangement = Arrangement.spacedBy(Dimens.gap),
        ) {
            ActionGrid(
                listOf(
                    HomeAction("انبارگردانی", "شمارش موجودی قفسه‌ها", Icons.Filled.Checklist, onCount, accent = AccentCount),
                    HomeAction("یافتن کالا", "اسکن لیبل یا جستجو ← قفسه", Icons.Filled.Search, onLocate, accent = AccentFind),
                    HomeAction("اتصال بارکد", "اتصال بارکد جعبه به کالا", Icons.Filled.QrCodeScanner, onLinkBarcode, accent = AccentBarcode),
                    HomeAction("انتقال بین قفسه", "جابه‌جایی موجودی بین موقعیت‌ها", Icons.Filled.SwapHoriz, onTransfer, accent = AccentTransfer),
                    HomeAction("کارهای من", "سابقه ثبت‌ها، چاپ و عکس‌ها", Icons.Filled.History, onMyWork, accent = AccentMine),
                ),
                highlightBadged = false,
            )
        }
    }
}

@Composable
private fun GreetingHeader(fullName: String, roleLabel: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.primary,
        ) {
            Box(Modifier.size(52.dp), contentAlignment = Alignment.Center) {
                Text(
                    fullName.trim().firstOrNull()?.uppercase() ?: "؟",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Column(Modifier.padding(start = Dimens.gap)) {
            Text(
                if (fullName.any { it in 'ا'..'ی' }) "سلام، $fullName" else "سلام",
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.Bold,
            )
            if (roleLabel.isNotBlank()) {
                Text(
                    roleLabel,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun NoSessionContent(isStarting: Boolean, error: String?, onStartShift: () -> Unit) {
    Surface(
        shape = RoundedCornerShape(Dimens.corner),
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.padding(Dimens.gapLarge),
        ) {
            BrandMark(size = Dimens.iconHuge)
            Text(
                "شیفت ثبت ورود کالا",
                style = MaterialTheme.typography.headlineSmall,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = Dimens.gap),
            )
            Text(
                "برای ثبت ورود کالا با بارکد و صدا، ابتدا شیفت انبار را باز کنید",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = Dimens.gapSmall, bottom = Dimens.gapLarge),
            )
            PrimaryButton("شروع شیفت انبار", onStartShift, loading = isStarting, icon = Icons.Filled.Add)
        }
    }
    if (error != null) StatusBanner(error, BannerType.Error)
}

private data class HomeAction(
    val title: String,
    val subtitle: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val onClick: () -> Unit,
    val badge: Int? = null,
    val accent: Color? = null,
)

private val AccentControlCenter = Color(0xFFDC2626)
private val AccentChat = Color(0xFF0284C7)
private val AccentNotifications = Color(0xFFD97706)
private val AccentWork = Color(0xFF5856D6)
private val AccentWarehouseTools = Color(0xFF2563EB)
private val AccentCount = Color(0xFFFF9500)
private val AccentFind = Color(0xFF30B0C7)
private val AccentBarcode = Color(0xFF34C759)
private val AccentMine = Color(0xFF8E8E93)
private val AccentTransfer = Color(0xFFFF2D55)
private val AccentTools = Color(0xFFA2845E)
private val AccentMachines = Color(0xFF5E6BA2)
private val AccentWorkshop = Color(0xFF10B981)
private val AccentPaint = Color(0xFFEC4899)
private val AccentVeneer = Color(0xFF0EA5E9)
private val AccentLeave = Color(0xFF7C3AED)
private val AccentAdvance = Color(0xFF059669)

@Composable
private fun SectionLabel(text: String) {
    Spacer(Modifier.height(2.dp))
    Text(
        text,
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.Bold,
        color = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(4.dp)),
    )
}

@Composable
private fun ActionGrid(actions: List<HomeAction>, highlightBadged: Boolean) {
    actions.forEach { action ->
        ActionCard(
            title = action.title,
            icon = action.icon,
            onClick = action.onClick,
            subtitle = action.subtitle,
            badge = action.badge,
            accent = action.accent,
            highlighted = highlightBadged && (action.badge ?: 0) > 0,
        )
    }
}

@Composable
private fun FailedSyncSection(
    items: List<OutboxEntity>,
    onRetry: (OutboxEntity) -> Unit,
    onDiscard: (OutboxEntity) -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(Dimens.gapSmall)) {
        StatusBanner(
            text = "${faNum(items.size)} مورد در ارسال با خطا مواجه شد",
            type = BannerType.Error,
            icon = Icons.Filled.ErrorOutline,
        )
        items.forEach { item ->
            Card(
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.errorContainer,
                    contentColor = MaterialTheme.colorScheme.onErrorContainer,
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(Dimens.cardPadding),
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(item.label(), fontWeight = FontWeight.SemiBold)
                        Text(item.lastError ?: "خطای نامشخص", style = MaterialTheme.typography.bodySmall)
                    }
                    IconButton(onClick = { onRetry(item) }) {
                        Icon(Icons.Filled.Refresh, "تلاش دوباره", Modifier.size(Dimens.iconSmall))
                    }
                    IconButton(onClick = { onDiscard(item) }) {
                        Icon(Icons.Filled.Delete, "حذف", Modifier.size(Dimens.iconSmall))
                    }
                }
            }
        }
    }
}

private fun OutboxEntity.label(): String {
    val where = locationBarcode.takeIf { it.isNotBlank() }?.let { " · قفسه $it" } ?: ""
    return when (type) {
        OutboxType.NEW_PRODUCT_REQUEST -> "درخواست کالای جدید$where"
        OutboxType.IN -> "ثبت کالا$where"
        OutboxType.COUNT -> "انبارگردانی$where"
        OutboxType.WORK_TASK_TICK -> "تیک کار انبار"
        else -> "عملیات$where"
    }
}
