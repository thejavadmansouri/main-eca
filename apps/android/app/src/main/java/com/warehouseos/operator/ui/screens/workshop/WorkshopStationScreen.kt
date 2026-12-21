package com.warehouseos.operator.ui.screens.workshop

import android.Manifest
import android.graphics.BitmapFactory
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.AdminPanelSettings
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.FormatPaint
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.GroupAdd
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Layers
import androidx.compose.material.icons.filled.PersonAdd
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PieChart
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.QrCodeScanner
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.ReportProblem
import androidx.compose.material.icons.filled.StopCircle
import androidx.compose.material.icons.filled.Undo
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.dto.CollaboratorShareItem
import com.warehouseos.operator.data.remote.dto.DefectDossierDto
import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.StationCollaboratorDto
import com.warehouseos.operator.data.remote.dto.StationHistoryOrderDto
import com.warehouseos.operator.data.remote.dto.StationHistoryPieceDto
import com.warehouseos.operator.data.remote.dto.StationHistoryResponseDto
import com.warehouseos.operator.data.remote.dto.StationMemoryFeedItemDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.remote.dto.StationPartDto
import com.warehouseos.operator.data.remote.dto.WorkshopOperatorDto
import com.warehouseos.operator.data.remote.dto.WorkstationDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.JalaliCalendar
import com.warehouseos.operator.ui.components.KioskOperatorSwitchBar
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.ShiftChecklistCompactBar
import com.warehouseos.operator.ui.components.ShiftChecklistModalDialog
import com.warehouseos.operator.ui.components.SecondaryButton
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.scan.BarcodeScanner
import com.warehouseos.operator.ui.screens.voice.StillCameraCapture
import kotlin.math.roundToInt

@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun WorkshopStationScreen(
    onBack: () -> Unit,
    onOpenPaintStation: () -> Unit = {},
    onOpenVeneerStation: () -> Unit = {},
    onOpenControlCenter: () -> Unit = {},
    onOpenOrderChat: (channelId: String, title: String) -> Unit = { _, _ -> },
    viewModel: WorkshopStationViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val haptic = LocalHapticFeedback.current
    val camPerm = rememberPermissionState(Manifest.permission.CAMERA)

    var addHelperOrder by remember { mutableStateOf<StationOrderDto?>(null) }
    var editSharesOrder by remember { mutableStateOf<StationOrderDto?>(null) }
    var showShiftHandoverDialog by remember { mutableStateOf(false) }
    var showReportDefectDialog by remember { mutableStateOf(false) }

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

    // دوربین داخل‌اپ برای مستندسازی عکس قطعه مشکل‌دار در گیت کنترل کیفیت
    val activeGate = state.qcGate
    if (activeGate != null && activeGate.isCapturingCamera) {
        if (camPerm.status.isGranted) {
            StillCameraCapture(
                photoCount = if (activeGate.localPhotoFile != null) 1 else 0,
                maxPhotos = 1,
                onCaptured = viewModel::onQcPhotoCaptured,
                onDone = viewModel::closeQcCamera,
                createCaptureFile = viewModel::createCaptureFile,
            )
        } else {
            LaunchedEffect(Unit) { camPerm.launchPermissionRequest() }
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(24.dp)) {
                    Text("برای گرفتن عکس از قطعه معیوب دسترسی دوربین لازم است.", fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton("اعطای دسترسی دوربین", onClick = { camPerm.launchPermissionRequest() })
                    TextButton(onClick = viewModel::closeQcCamera) { Text("بازگشت") }
                }
            }
        }
        return
    }

    com.warehouseos.operator.ui.components.KioskPinExpiredDialog()

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("ایستگاه تولید، نقشه و کنترل کیفیت", fontWeight = FontWeight.Bold, fontSize = 15.sp)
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
                    if (state.isManager) {
                        IconButton(onClick = onOpenControlCenter) {
                            Icon(
                                Icons.Filled.AdminPanelSettings,
                                contentDescription = "مرکز کنترل مدیریت",
                                tint = MaterialTheme.colorScheme.error,
                            )
                        }
                    }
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
                KioskOperatorSwitchBar(
                    activeOperator = state.activeKioskOperator,
                    sessionState = state.kioskSessionState,
                    operators = state.kioskOperators,
                    isLoadingOperators = state.isLoadingKioskOperators,
                    isVerifying = state.isVerifyingKioskPin,
                    error = state.kioskError,
                    isDialogOpen = state.isKioskDialogOpen,
                    onOpenSelector = viewModel::openKioskDialog,
                    onDismissDialog = viewModel::dismissKioskDialog,
                    onVerifyPin = viewModel::verifyKioskPin,
                    onClearOperator = {
                        if ((state.checklistsData?.summary?.pendingEnd ?: 0) > 0) {
                            viewModel.openChecklistModal("SHIFT_END", pendingEndAction = "CLEAR_OPERATOR")
                        } else {
                            viewModel.clearKioskOperator()
                        }
                    },
                    onClearError = viewModel::clearKioskError,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                )

                ShiftChecklistCompactBar(
                    data = state.checklistsData,
                    onOpenTrigger = { trigger -> viewModel.openChecklistModal(trigger) },
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp),
                )

                StationSelectorRow(
                    stations = state.workstations,
                    selectedCode = state.selectedStationCode,
                    onSelect = viewModel::selectStation,
                )

                // نوار جابه‌جایی بین صف کار فعال و تاریخچهٔ عبور از همین ایستگاه
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = state.activeTab == StationViewTab.QUEUE,
                        onClick = { viewModel.selectStationTab(StationViewTab.QUEUE) },
                        label = {
                            Text(
                                "صف فعال (${faNum(state.orders.size)})",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        },
                        modifier = Modifier.weight(1f),
                    )
                    FilterChip(
                        selected = state.activeTab == StationViewTab.HISTORY,
                        onClick = { viewModel.selectStationTab(StationViewTab.HISTORY) },
                        leadingIcon = {
                            Icon(
                                Icons.Filled.History,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                            )
                        },
                        label = {
                            val countSuffix = state.stationHistory?.summary?.totalPassedPieces?.let {
                                " (${faNum(it)})"
                            }.orEmpty()
                            Text(
                                "تاریخچه ایستگاه$countSuffix",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        },
                        modifier = Modifier.weight(1f),
                    )
                }

                // دکمه‌های عملیات فاز ۷ روی ایستگاه: تحویل شیفت و ثبت پروندهٔ مشترک خرابی (STAB-41)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 2.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = {
                            if ((state.checklistsData?.summary?.pendingEnd ?: 0) > 0) {
                                viewModel.openChecklistModal("SHIFT_END", pendingEndAction = "HANDOVER")
                            } else {
                                showShiftHandoverDialog = true
                            }
                        },
                        enabled = !state.isSubmittingHandover,
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    ) {
                        Icon(Icons.Filled.History, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("تحویل شیفت", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                    OutlinedButton(
                        onClick = { showReportDefectDialog = true },
                        modifier = Modifier.weight(1f),
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                    ) {
                        Icon(
                            Icons.Filled.ReportProblem,
                            contentDescription = null,
                            modifier = Modifier.size(15.dp),
                            tint = MaterialTheme.colorScheme.error,
                        )
                        Spacer(Modifier.width(4.dp))
                        Text("پرونده خرابی", fontSize = 11.sp, fontWeight = FontWeight.Bold)
                    }
                }

                if (state.activeTab == StationViewTab.HISTORY) {
                    StationHistorySection(
                        stationLabel = WorkshopStationViewModel.stationLabel(state.selectedStationCode),
                        history = state.stationHistory,
                        defectDossiers = state.defectDossiers,
                        stationMemory = state.stationMemory,
                        isLoading = state.isHistoryLoading,
                        error = state.historyError,
                        searchQuery = state.historySearch,
                        statusFilter = state.historyStatusFilter,
                        onSearchChange = viewModel::updateHistorySearch,
                        onStatusFilterChange = viewModel::selectHistoryStatusFilter,
                        onRefreshOperations = { viewModel.loadStationDefectsAndMemory() },
                        onRetry = viewModel::refresh,
                    )
                } else when {
                    state.isLoading && state.orders.isEmpty() ->
                        LoadingState("در حال دریافت سفارش‌ها و نقشه‌های ایستگاه…")

                    state.error != null && state.orders.isEmpty() ->
                        ErrorState(state.error!!, onRetry = viewModel::refresh)

                    else -> LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = PaddingValues(16.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (state.isQueueStale) {
                            item {
                                Surface(
                                    color = MaterialTheme.colorScheme.errorContainer,
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(horizontal = 12.dp, vertical = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                    ) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            modifier = Modifier.weight(1f),
                                        ) {
                                            Icon(
                                                imageVector = Icons.Filled.ReportProblem,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.onErrorContainer,
                                                modifier = Modifier.size(18.dp),
                                            )
                                            Spacer(Modifier.width(8.dp))
                                            Text(
                                                text = "اطلاعات صف ممکن است قدیمی باشد — دریافت آخرین تغییرات از سرور ناموفق بود.",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onErrorContainer,
                                            )
                                        }
                                        androidx.compose.material3.TextButton(
                                            onClick = viewModel::refresh,
                                        ) {
                                            Text("تلاش مجدد")
                                        }
                                    }
                                }
                            }
                        }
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
                                        Spacer(Modifier.height(10.dp))
                                        OutlinedButton(
                                            onClick = { viewModel.selectStationTab(StationViewTab.HISTORY) },
                                        ) {
                                            Icon(
                                                Icons.Filled.History,
                                                contentDescription = null,
                                                modifier = Modifier.size(16.dp),
                                            )
                                            Spacer(Modifier.width(6.dp))
                                            Text("مشاهده تاریخچه عبور از این ایستگاه", fontSize = 12.sp)
                                        }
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
                                    onOpenOrderQcGate = { viewModel.openQcGateForOrder(order) },
                                    onOpenOrderChat = {
                                        viewModel.openOrderChat(order, onOpenOrderChat)
                                    },
                                    onOpenIncomingReview = { viewModel.openIncomingReview(order) },
                                    onSelectVisualPart = { partId -> viewModel.selectVisualPart(order.id, partId) },
                                    onOpenPieceQcGate = { part, pieceIdx ->
                                        viewModel.openQcGateForPiece(order, part, pieceIdx)
                                    },
                                    onPrintPiece = { part, pieceIdx ->
                                        viewModel.printPieceLabel(order.id, part, pieceIdx)
                                    },
                                    onToggleRecomputeWithOffcuts = {
                                        viewModel.toggleRecomputeWithOffcuts(order.id)
                                    },
                                    onConsumeIncomingOffcut = { offcut ->
                                        viewModel.consumeIncomingOffcut(order, offcut)
                                    },
                                    onRegisterOutgoingOffcut = { offcutRect ->
                                        viewModel.registerOutgoingOffcutToWarehouse(order, offcutRect)
                                    },
                                    onPrintSavedOffcutLabel = viewModel::printSavedOffcutLabel,
                                    onToggleAutoPrintOnCut = viewModel::setAutoPrintOnCut,
                                    onToggleMapPieceCut = { piece, autoPrint ->
                                        viewModel.togglePieceCutOnMap(order.id, piece, autoPrint)
                                    },
                                    onToggleMapPieceSelect = { pieceKey ->
                                        viewModel.togglePieceLabelSelection(order.id, pieceKey)
                                    },
                                    onSetMapLabelSelection = { keys ->
                                        viewModel.setLabelSelectionForOrder(order.id, keys)
                                    },
                                    onPrintMapPieces = { pieces ->
                                        viewModel.printSheetPieces(order.id, pieces)
                                    },
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    // شیت تحویل‌گیری سفارش ورودی از ایستگاه قبلی (تأیید کامل یا انتخاب چندتایی قطعات معیوب)
    state.incomingReview?.let { review ->
        StationIncomingReviewSheet(
            review = review,
            currentStationCode = state.selectedStationCode,
            onDismiss = viewModel::dismissIncomingReview,
            onApproveAll = viewModel::submitIncomingApproveAll,
            onEnterRejectMode = viewModel::enterIncomingRejectMode,
            onTogglePiece = viewModel::toggleIncomingRejectPiece,
            onSelectAllPieces = viewModel::setAllIncomingRejectPieces,
            onSelectReason = viewModel::updateIncomingDefectReason,
            onNotesChange = viewModel::updateIncomingDefectNotes,
            onSubmitRejectSelected = viewModel::submitIncomingRejectSelected,
        )
    }

    // دیالوگ دو مرحله‌ای کنترل کیفی (گام ۱: آیا تمام قطعات مورد تایید هستند؟ | گام ۲: قطعه معیوب + عکس + دلیل + مرحله قبل / مدیر)
    state.qcGate?.let { gate ->
        QcGateModalDialog(
            gate = gate,
            currentStationCode = state.selectedStationCode,
            onDismiss = viewModel::dismissQcGate,
            onApproveAll = viewModel::confirmAllPiecesQcApproved,
            onNotApproved = viewModel::onQcNotApprovedSelected,
            onSelectDefectivePiece = viewModel::updateQcDefectivePiece,
            onSelectReason = viewModel::updateQcDefectReason,
            onNotesChange = viewModel::updateQcDefectNotes,
            onActionChange = viewModel::updateQcDefectAction,
            onAlsoApproveHealthyChange = viewModel::updateQcAlsoApproveHealthy,
            onOpenCamera = {
                if (!camPerm.status.isGranted) camPerm.launchPermissionRequest()
                viewModel.openQcCamera()
            },
            onRemovePhoto = viewModel::removeQcPhoto,
            onSubmitDefect = viewModel::submitQcDefectOrEscalation,
        )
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

    if (showShiftHandoverDialog) {
        StationShiftHandoverDialog(
            stationLabel = WorkshopStationViewModel.stationLabel(state.selectedStationCode),
            isSubmitting = state.isSubmittingHandover,
            onDismiss = { showShiftHandoverDialog = false },
            onSubmit = { shiftCode, wipSummary, downtimeMinutes, downtimeReason, issuesNote, solutionNote ->
                viewModel.submitShiftHandover(
                    shiftCode = shiftCode,
                    wipSummary = wipSummary,
                    downtimeMinutes = downtimeMinutes,
                    downtimeReason = downtimeReason,
                    issuesNote = issuesNote,
                    solutionNote = solutionNote,
                    onSubmitted = { showShiftHandoverDialog = false },
                )
            },
        )
    }

    val stationChecklistData = state.checklistsData
    val stationChecklistTrigger = state.activeChecklistTrigger
    if (stationChecklistData != null && stationChecklistTrigger != null) {
        val pendingAction = state.checklistPendingEndAction
        val continueAfterAction: (() -> Unit)? = when (pendingAction) {
            "HANDOVER" -> { { showShiftHandoverDialog = true } }
            "CLEAR_OPERATOR" -> { { viewModel.clearKioskOperator() } }
            else -> null
        }
        ShiftChecklistModalDialog(
            data = stationChecklistData,
            triggerFilter = stationChecklistTrigger,
            isSubmitting = state.isSubmittingChecklist,
            error = state.checklistError,
            secondaryActionLabel = when (pendingAction) {
                "HANDOVER" -> "تحویل شیفت بدون تکمیل"
                "CLEAR_OPERATOR" -> "پایان نوبت بدون تکمیل"
                else -> null
            },
            onSecondaryAction = if (continueAfterAction != null) {
                {
                    viewModel.dismissChecklistModal()
                    continueAfterAction()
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
                    onContinue = { continueAfterAction?.invoke() },
                )
            },
        )
    }

    if (showReportDefectDialog) {
        val selectableOrders = buildList {
            state.orders.forEach { add(it.id to "${it.code} • ${it.customerName}") }
            state.stationHistory?.orders.orEmpty().forEach { h ->
                if (none { it.first == h.orderId }) {
                    add(h.orderId to "${h.orderCode} • ${h.customerName}")
                }
            }
        }
        ReportDefectDossierDialog(
            discoveryStationCode = state.selectedStationCode,
            workstations = state.workstations,
            orders = selectableOrders,
            isSubmitting = state.busyKey?.startsWith("defect:") == true,
            onDismiss = { showReportDefectDialog = false },
            onSubmit = { orderId, originStationCode, symptomCode, severity, description ->
                viewModel.reportDefectDossier(
                    productionOrderId = orderId,
                    description = description,
                    symptomCode = symptomCode,
                    severity = severity,
                    originStationCode = originStationCode,
                    onReported = { showReportDefectDialog = false },
                )
            },
        )
    }
}

@Composable
private fun QcGateModalDialog(
    gate: QcGateDialogState,
    currentStationCode: String,
    onDismiss: () -> Unit,
    onApproveAll: () -> Unit,
    onNotApproved: () -> Unit,
    onSelectDefectivePiece: (String) -> Unit,
    onSelectReason: (String) -> Unit,
    onNotesChange: (String) -> Unit,
    onActionChange: (QcDefectAction) -> Unit,
    onAlsoApproveHealthyChange: (Boolean) -> Unit,
    onOpenCamera: () -> Unit,
    onRemovePhoto: () -> Unit,
    onSubmitDefect: () -> Unit,
) {
    val curLabel = WorkshopStationViewModel.stationLabel(currentStationCode)
    val nextCode = WorkshopCollaborationRepository.nextStationFor(gate.order, currentStationCode)
    val nextLabel = WorkshopStationViewModel.stationLabel(nextCode)
    val prevCode = WorkshopCollaborationRepository.previousStationFor(gate.order, currentStationCode)
    val prevLabel = WorkshopStationViewModel.stationLabel(prevCode)

    if (gate.step == 1) {
        // گام اول: پرسش اجباری «آیا تمام قطعات مورد تایید هستند یا خیر؟»
        AlertDialog(
            onDismissRequest = { if (!gate.isSubmitting) onDismiss() },
            icon = {
                Icon(
                    Icons.Filled.Verified,
                    contentDescription = null,
                    tint = Color(0xFF059669),
                    modifier = Modifier.size(32.dp),
                )
            },
            title = {
                Text(
                    "تایید کیفی قطعات (${gate.order.code})",
                    fontWeight = FontWeight.Black,
                    fontSize = 16.sp,
                )
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(
                        "آیا تمام قطعات (${faNum(gate.targetApprovePieces.size)} قطعه) از نظر کیفیت، ابعاد و سلامت برای انتقال از «$curLabel» به مرحله بعدی («$nextLabel») مورد تایید هستند؟",
                        fontSize = 13.sp,
                        lineHeight = 20.sp,
                    )

                    Button(
                        onClick = onApproveAll,
                        enabled = !gate.isSubmitting,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Filled.CheckCircle, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            if (gate.isSubmitting) "در حال ثبت و انتقال…" else "بله، تمام قطعات مورد تایید هستند",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    }

                    Button(
                        onClick = onNotApproved,
                        enabled = !gate.isSubmitting,
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Icon(Icons.Filled.ReportProblem, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "خیر، قطعه‌ای مشکل دارد / مورد تایید نیست",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                        )
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = onDismiss, enabled = !gate.isSubmitting) { Text("انصراف") }
            },
        )
    } else {
        // گام دوم: انتخاب قطعه مشکل‌دار + عکس با دوربین + دلیل + برگشت به مرحله قبل یا ارجاع به مدیر
        AlertDialog(
            onDismissRequest = { if (!gate.isSubmitting) onDismiss() },
            title = {
                Text(
                    "ثبت قطعه مورد تایید نشده • ${gate.order.code}",
                    fontWeight = FontWeight.Black,
                    fontSize = 15.sp,
                    color = MaterialTheme.colorScheme.error,
                )
            },
            text = {
                Column(
                    modifier = Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    // ۱. انتخاب قطعه مشکل‌دار
                    Text("۱. کدام قطعه مشکل دارد؟", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        gate.availablePieces.forEach { piece ->
                            val selected = piece.key == gate.selectedDefectiveKey
                            Surface(
                                onClick = { onSelectDefectivePiece(piece.key) },
                                shape = RoundedCornerShape(8.dp),
                                color = if (selected) {
                                    MaterialTheme.colorScheme.errorContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                ) {
                                    Text(
                                        (if (selected) "● " else "○ ") + "${piece.partName} (قطعه ${faNum(piece.pieceIndex)})",
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        fontSize = 12.sp,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Text(
                                        "${faNum(piece.lengthMm.roundToInt())}×${faNum(piece.widthMm.roundToInt())}",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }

                    // ۲. ثبت عکس قطعه معیوب با دوربین
                    Text("۲. عکس قطعه دارای ایراد (الزامی):", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    val photoFile = gate.localPhotoFile
                    if (photoFile != null && photoFile.exists()) {
                        val bmp = remember(photoFile.absolutePath) {
                            BitmapFactory.decodeFile(photoFile.absolutePath)?.asImageBitmap()
                        }
                        if (bmp != null) {
                            Image(
                                bitmap = bmp,
                                contentDescription = "عکس قطعه معیوب",
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(130.dp)
                                    .clip(RoundedCornerShape(10.dp)),
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(onClick = onOpenCamera, modifier = Modifier.weight(1f)) {
                                Text("گرفتن مجدد عکس", fontSize = 11.sp)
                            }
                            TextButton(onClick = onRemovePhoto) {
                                Text("حذف عکس", fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
                            }
                        }
                    } else {
                        OutlinedButton(
                            onClick = onOpenCamera,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Filled.PhotoCamera, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("گرفتن عکس از ایراد قطعه با دوربین", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                    }

                    // ۳. دلیل عدم تایید کیفی
                    Text("۳. دلیل مشکل و عدم تایید:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        WorkshopStationViewModel.QC_DEFECT_REASONS.forEach { (code, label) ->
                            FilterChip(
                                selected = gate.defectReason == code,
                                onClick = { onSelectReason(code) },
                                label = { Text(label, fontSize = 11.sp) },
                            )
                        }
                    }

                    OutlinedTextField(
                        value = gate.defectNotes,
                        onValueChange = onNotesChange,
                        label = { Text("شرح دقیق مشکل قطعه") },
                        minLines = 2,
                        maxLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )

                    // ۴. انتخاب مقصد: برگشت به مرحله قبلی یا ارجاع به مدیر
                    Text("۴. اقدام روی قطعه معیوب:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        val isReturnPrev = gate.action == QcDefectAction.RETURN_TO_PREVIOUS_STAGE
                        Surface(
                            onClick = { onActionChange(QcDefectAction.RETURN_TO_PREVIOUS_STAGE) },
                            shape = RoundedCornerShape(10.dp),
                            color = if (isReturnPrev) Color(0xFFD97706).copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(10.dp),
                            ) {
                                Icon(Icons.Filled.Undo, null, tint = Color(0xFFD97706), modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(8.dp))
                                Column {
                                    Text(
                                        (if (isReturnPrev) "● " else "○ ") + "ارسال به مرحله قبلی ($prevLabel)",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                    )
                                    Text(
                                        "قطعه با عکس و دلیل به ایستگاه «$prevLabel» برای اصلاح یا برش مجدد برمی‌گردد",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }

                        val isEscalateMgr = gate.action == QcDefectAction.ESCALATE_TO_MANAGER
                        Surface(
                            onClick = { onActionChange(QcDefectAction.ESCALATE_TO_MANAGER) },
                            shape = RoundedCornerShape(10.dp),
                            color = if (isEscalateMgr) Color(0xFFDC2626).copy(alpha = 0.16f) else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(10.dp),
                            ) {
                                Icon(Icons.Filled.AdminPanelSettings, null, tint = Color(0xFFDC2626), modifier = Modifier.size(20.dp))
                                Spacer(Modifier.width(8.dp))
                                Column {
                                    Text(
                                        (if (isEscalateMgr) "● " else "○ ") + "ارجاع مستقیم به مدیر (مرکز کنترل)",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 12.sp,
                                    )
                                    Text(
                                        "قطعه متوقف شده و با عکس و دلیل در مرکز کنترل مدیر برای تصمیم‌گیری ثبت می‌شود",
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }

                    if (gate.targetApprovePieces.size > 1) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Checkbox(
                                checked = gate.alsoApproveHealthyPieces,
                                onCheckedChange = onAlsoApproveHealthyChange,
                            )
                            Text(
                                "سایر قطعات سالم (${faNum(gate.targetApprovePieces.size - 1)} قطعه) به «$nextLabel» منتقل شوند",
                                fontSize = 11.sp,
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = onSubmitDefect,
                    enabled = !gate.isSubmitting,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (gate.action == QcDefectAction.ESCALATE_TO_MANAGER) Color(0xFFDC2626) else Color(0xFFD97706),
                    ),
                ) {
                    Text(
                        when {
                            gate.isSubmitting -> "در حال ارسال…"
                            gate.action == QcDefectAction.ESCALATE_TO_MANAGER -> "ثبت و ارجاع به مدیر"
                            else -> "ثبت و برگشت به $prevLabel"
                        },
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = onDismiss, enabled = !gate.isSubmitting) { Text("انصراف") }
            },
        )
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
    onOpenOrderQcGate: () -> Unit,
    onOpenOrderChat: () -> Unit,
    onOpenIncomingReview: () -> Unit,
    onSelectVisualPart: (String) -> Unit,
    onOpenPieceQcGate: (StationPartDto, Int) -> Unit,
    onPrintPiece: (StationPartDto, Int) -> Unit,
    onToggleRecomputeWithOffcuts: () -> Unit,
    onConsumeIncomingOffcut: (OffcutItemDto) -> Unit,
    onRegisterOutgoingOffcut: (SheetOffcutRect) -> Unit,
    onPrintSavedOffcutLabel: (OffcutItemDto) -> Unit,
    onToggleAutoPrintOnCut: (Boolean) -> Unit,
    onToggleMapPieceCut: (PlacedSheetPiece, Boolean) -> Unit,
    onToggleMapPieceSelect: (String) -> Unit,
    onSetMapLabelSelection: (Set<String>) -> Unit,
    onPrintMapPieces: (List<PlacedSheetPiece>) -> Unit,
) {
    val activeCollabs = order.collaborators.filter { it.status == "ACTIVE" }
    val finishedCollabs = order.collaborators.filter { it.status != "ACTIVE" }
    val amIActive = activeCollabs.any { it.userId == state.currentUserId && state.currentUserId.isNotBlank() }
    val canManage = state.canManageOrderCollaboration(order)
    val nextStationLabel = WorkshopStationViewModel.stationLabel(
        WorkshopCollaborationRepository.nextStationFor(order, state.selectedStationCode),
    )
    val prevStationLabel = WorkshopStationViewModel.stationLabel(
        WorkshopCollaborationRepository.previousStationFor(order, state.selectedStationCode),
    )
    val normStation = WorkshopCollaborationRepository.normalizeCode(state.selectedStationCode)
    val isSmartCutStation = SmartCutNestingEngine.isSmartCutStation(state.selectedStationCode)
    val isEdgeStation = normStation == "EDGE"
    val isCncStation = normStation == "CNC"
    val isSawStation = normStation == "SAW"
    val isFinishStation = normStation in listOf("VACUUM", "VENEER", "PAINT", "FINISHING")
    val showIncomingReviewButton = WorkshopStationViewModel.isIncomingReviewStation(state.selectedStationCode)
    val visualPartsPool = remember(order.id, order.cuttingListItems, order.sheetPlanItems) {
        order.cuttingListItems.ifEmpty { order.sheetPlanItems }
    }
    val selectedVisualPartId = state.activeVisualPartByOrder[order.id]
    val activeVisualPart = remember(visualPartsPool, selectedVisualPartId) {
        visualPartsPool.firstOrNull { it.id == selectedVisualPartId } ?: visualPartsPool.firstOrNull()
    }
    var showParts by remember { mutableStateOf(!isSmartCutStation) }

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
                        "${faNum(totalPiecesHere)} قطعه در این ایستگاه • مسیر: $prevStationLabel ← اینجا ← $nextStationLabel",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (!order.hardwareScope.isNullOrBlank()) {
                Spacer(Modifier.height(8.dp))
                HardwareScopeBadge(hardwareScope = order.hardwareScope)
            }

            Spacer(Modifier.height(10.dp))

            // ── دکمه بررسی و تحویل‌گیری سفارش از ایستگاه قبلی (برای ایستگاه‌های بعد از برش) ──
            if (showIncomingReviewButton && order.cuttingListItems.isNotEmpty()) {
                OutlinedButton(
                    onClick = onOpenIncomingReview,
                    enabled = state.busyKey == null && state.incomingReview == null,
                    shape = RoundedCornerShape(12.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(
                        Icons.Filled.Verified,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        "تحویل‌گیری سفارش از «$prevStationLabel» (تأیید یا ارجاع معیوب)",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                    )
                }
                Spacer(Modifier.height(10.dp))
            }

            // ── نقشه هوشمند اسمارت‌کات برای ایستگاه برش (SAW) و سی‌ان‌سی (CNC) ──
            if (isSmartCutStation) {
                SmartCutSheetMapSection(
                    order = order,
                    stationCode = state.selectedStationCode,
                    locallyCutKeys = state.cutPiecesByOrder[order.id].orEmpty(),
                    selectedLabelKeys = state.selectedLabelsByOrder[order.id].orEmpty(),
                    printedLabelKeys = state.printedLabelsByOrder[order.id].orEmpty(),
                    availableOffcuts = state.availableOffcuts,
                    offcutSuggestions = state.offcutSuggestionsByOrder[order.id],
                    preferWarehouseOffcutRecompute = order.id in state.recomputeWithOffcutsOrders,
                    consumingOffcutIds = state.consumingOffcutIds,
                    savedOutgoingOffcuts = state.savedOutgoingOffcuts,
                    savingOffcutKeys = state.savingOffcutKeys,
                    printedOffcutIds = state.printedOffcutIds,
                    autoPrintOnCut = state.autoPrintOnCut,
                    isPrintingBusy = state.isPrintingLabels,
                    printProgressText = state.printProgressText,
                    onToggleRecomputeWithOffcuts = onToggleRecomputeWithOffcuts,
                    onConsumeIncomingOffcut = onConsumeIncomingOffcut,
                    onRegisterOutgoingOffcut = onRegisterOutgoingOffcut,
                    onPrintSavedOffcutLabel = onPrintSavedOffcutLabel,
                    onToggleAutoPrintOnCut = onToggleAutoPrintOnCut,
                    onTogglePieceCut = { piece, autoPrint ->
                        if (isCncStation) onSelectVisualPart(piece.partId)
                        onToggleMapPieceCut(piece, autoPrint)
                    },
                    onTogglePieceLabelSelect = onToggleMapPieceSelect,
                    onSetLabelSelection = onSetMapLabelSelection,
                    onPrintPieces = onPrintMapPieces,
                )
                Spacer(Modifier.height(10.dp))
            }

            // ── بنر بصری رنگ/روکش برای ایستگاه‌های رنگ و وکیوم ──
            if (isFinishStation) {
                val displayColorCode = order.colorCode
                    ?: activeVisualPart?.materialType
                    ?: order.projectTitle
                    ?: ""
                if (displayColorCode.isNotBlank()) {
                    FinishSwatchBanner(
                        colorCode = displayColorCode,
                        finishType = order.finishType ?: order.coatingType,
                        subtitle = "سفارش ${order.code} • ${faNum(order.cuttingListItems.sumOf { it.quantity.coerceAtLeast(1) })} قطعه آماده در این ایستگاه",
                        stationBadge = if (normStation in listOf("PAINT", "FINISHING")) "سالن رنگ" else "روکش / وکیوم",
                    )
                    Spacer(Modifier.height(10.dp))
                }
            }

            // ── کارت گرافیکی نوار لبه PVC برای ایستگاه لبه‌چسبان (EDGE) ──
            if (isEdgeStation && activeVisualPart != null) {
                if (visualPartsPool.size > 1) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        visualPartsPool.forEach { p ->
                            val sel = p.id == activeVisualPart.id
                            FilterChip(
                                selected = sel,
                                onClick = { onSelectVisualPart(p.id) },
                                label = {
                                    Text(
                                        "${p.partName} (${faNum(p.lengthMm.roundToInt())}×${faNum(p.widthMm.roundToInt())})",
                                        fontSize = 11.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Normal,
                                    )
                                },
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }
                EdgeBandingGraphicCard(part = activeVisualPart)
                Spacer(Modifier.height(10.dp))
            }

            // ── کارت گرافیکی شکل و عملیات CNC برای ایستگاه سی‌ان‌سی (CNC) ──
            if (isCncStation && activeVisualPart != null) {
                if (visualPartsPool.size > 1) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        visualPartsPool.forEach { p ->
                            val sel = p.id == activeVisualPart.id
                            FilterChip(
                                selected = sel,
                                onClick = { onSelectVisualPart(p.id) },
                                label = {
                                    Text(
                                        "${p.partName} (${faNum(p.lengthMm.roundToInt())}×${faNum(p.widthMm.roundToInt())})",
                                        fontSize = 11.sp,
                                        fontWeight = if (sel) FontWeight.Bold else FontWeight.Normal,
                                    )
                                },
                            )
                        }
                    }
                    Spacer(Modifier.height(6.dp))
                }
                CncShapeGraphicCard(part = activeVisualPart)
                Spacer(Modifier.height(10.dp))
            }

            // (نقشه اسمارت‌کات در بالا با پشتیبانی کامل پرتی‌های ورودی/خروجی و خطوط برش رندر شده است)

            // ── دکمه گفتگوی مستقیم سفارش (ارسال عکس و ویس از ایستگاه) ──
            OutlinedButton(
                onClick = onOpenOrderChat,
                enabled = state.busyKey == null,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.AutoMirrored.Filled.Chat, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(
                    text = if (state.busyKey == "chat:${order.id}") {
                        "در حال بازکردن گفتگوی سفارش..."
                    } else {
                        "گفتگوی سفارش (عکس و ویس)"
                    },
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.sp,
                )
            }
            Spacer(Modifier.height(8.dp))

            // ── دکمه اصلی گیت تایید کیفی و انتقال به مرحله بعدی ──
            if (order.cuttingListItems.isNotEmpty()) {
                Button(
                    onClick = onOpenOrderQcGate,
                    enabled = state.busyKey == null && state.qcGate == null,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Filled.Verified, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(
                        "تایید کیفی و انتقال قطعات ← $nextStationLabel",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                    )
                }
                Spacer(Modifier.height(10.dp))
            }

            // ── کادر مشارکت همکاران (Lead + Helpers) ──
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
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

            // ── فهرست قطعات در این ایستگاه برای کنترل کیفی و تحویل تک‌به‌تک ──
            if (order.cuttingListItems.isNotEmpty()) {
                Spacer(Modifier.height(10.dp))
                HorizontalDivider()
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        "قطعات حاضر در این ایستگاه",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = { showParts = !showParts }) {
                        Text(if (showParts) "بستن لیست" else "نمایش لیست قطعات", fontSize = 11.sp)
                    }
                }

                if (showParts) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        order.cuttingListItems.forEach { part ->
                            val indices = part.pieceStatuses?.map { it.index }?.ifEmpty { listOf(1) }
                                ?: (1..part.quantity.coerceAtLeast(1)).toList()
                            indices.forEach { pieceIndex ->
                                val pieceStatusObj = part.pieceStatuses?.firstOrNull { it.index == pieceIndex }
                                val pieceBarcode = pieceStatusObj
                                    ?.pieceBarcode
                                    ?.takeIf { it.isNotBlank() }
                                    ?: part.barcode
                                val isEscalated = pieceStatusObj?.status == "MANAGER_REVIEW" ||
                                    pieceStatusObj?.disposition == "ESCALATED_TO_MANAGER"
                                val isDefect = pieceStatusObj?.status in listOf("DEFECT_REPORTED", "REWORK")

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(
                                            when {
                                                isEscalated -> Color(0xFFDC2626).copy(alpha = 0.12f)
                                                isDefect -> Color(0xFFD97706).copy(alpha = 0.12f)
                                                (isEdgeStation || isCncStation) && activeVisualPart?.id == part.id ->
                                                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
                                                else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)
                                            },
                                            RoundedCornerShape(8.dp),
                                        )
                                        .clickable(enabled = isEdgeStation || isCncStation) {
                                            onSelectVisualPart(part.id)
                                        }
                                        .padding(horizontal = 10.dp, vertical = 8.dp),
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            buildString {
                                                if (isEscalated) append("⛔ ارجاع به مدیر • ")
                                                else if (isDefect) append("⚠ برگشتی کیفی • ")
                                                append("${part.partName} (نسخه ${faNum(pieceIndex)})")
                                            },
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 12.sp,
                                            color = when {
                                                isEscalated -> Color(0xFFDC2626)
                                                isDefect -> Color(0xFFB45309)
                                                else -> MaterialTheme.colorScheme.onSurface
                                            },
                                        )
                                        Text(
                                            "${faNum(part.lengthMm.roundToInt())}×${faNum(part.widthMm.roundToInt())} • کد $pieceBarcode",
                                            fontSize = 10.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    IconButton(
                                        onClick = { onPrintPiece(part, pieceIndex) },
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
                                        onClick = { onOpenPieceQcGate(part, pieceIndex) },
                                        enabled = state.busyKey == null && (!isEscalated || state.isManager),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                    ) {
                                        Icon(
                                            Icons.AutoMirrored.Filled.Send,
                                            contentDescription = null,
                                            modifier = Modifier.size(14.dp),
                                        )
                                        Spacer(Modifier.width(4.dp))
                                        Text(
                                            if (isEscalated && !state.isManager) "منتظر مدیر" else "تایید کیفی ← $nextStationLabel",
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
    val roleColor = if (isLead) MaterialTheme.colorScheme.primary else Color(0xFF10B981)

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

    val total = activeCollaborators.sumOf {
        WorkshopLabelPrinter.parseNormalizedDouble(drafts[it.userId].orEmpty()) ?: 0.0
    }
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
                                sharePercent = WorkshopLabelPrinter.parseNormalizedDouble(drafts[col.userId].orEmpty()) ?: 0.0,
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

@Composable
private fun StationHistorySection(
    stationLabel: String,
    history: StationHistoryResponseDto?,
    defectDossiers: List<DefectDossierDto>,
    stationMemory: List<StationMemoryFeedItemDto>,
    isLoading: Boolean,
    error: String?,
    searchQuery: String,
    statusFilter: String,
    onSearchChange: (String) -> Unit,
    onStatusFilterChange: (String) -> Unit,
    onRefreshOperations: () -> Unit,
    onRetry: () -> Unit,
) {
    val expandedMap = remember { mutableStateMapOf<String, Boolean>() }

    Column(modifier = Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = searchQuery,
            onValueChange = onSearchChange,
            singleLine = true,
            placeholder = { Text("جستجو کد سفارش، مشتری، قطعه یا بارکد…", fontSize = 12.sp) },
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 6.dp),
        )

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 2.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(
                "ALL" to "همه",
                "PASSED" to "عبور کرده",
                "DEFECT" to "ایراد / برگشتی",
                "SCAN" to "اسکن‌شده",
            ).forEach { (key, label) ->
                FilterChip(
                    selected = statusFilter == key,
                    onClick = { onStatusFilterChange(key) },
                    label = { Text(label, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                )
            }
        }

        when {
            isLoading && history == null ->
                LoadingState("در حال دریافت تاریخچه ایستگاه $stationLabel…")

            error != null && history == null ->
                ErrorState(error, onRetry = onRetry)

            else -> {
                val summary = history?.summary
                val orders = history?.orders.orEmpty()
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (summary != null) {
                        item {
                            Card(
                                colors = CardDefaults.cardColors(
                                    containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                                ),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(12.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text(faNum(summary.totalOrders), fontWeight = FontWeight.Bold, fontSize = 16.sp)
                                        Text("سفارش", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text(
                                            faNum(summary.totalPassedPieces),
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 16.sp,
                                            color = Color(0xFF15803D),
                                        )
                                        Text("قطعه عبورکرده", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text(
                                            faNum(summary.todayPieces),
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 16.sp,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                        Text("امروز", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        Text(
                                            faNum(summary.defectEventsCount),
                                            fontWeight = FontWeight.Bold,
                                            fontSize = 16.sp,
                                            color = if (summary.defectEventsCount > 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                                        )
                                        Text("ایراد", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }

                    if (orders.isEmpty()) {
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
                                    Icon(
                                        Icons.Filled.History,
                                        contentDescription = null,
                                        modifier = Modifier.size(34.dp),
                                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Spacer(Modifier.height(8.dp))
                                    Text(
                                        "هنوز سفارشی در تاریخچه ایستگاه $stationLabel ثبت نشده است",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                    )
                                }
                            }
                        }
                    } else {
                        items(orders, key = { it.orderId }) { order ->
                            val isExpanded = expandedMap[order.orderId] ?: (orders.indexOf(order) == 0)
                            StationHistoryOrderCard(
                                order = order,
                                stationLabel = stationLabel,
                                expanded = isExpanded,
                                onToggle = { expandedMap[order.orderId] = !isExpanded },
                            )
                        }
                    }

                    // حافظه ایستگاه و تحویل شیفت‌های ثبت‌شده (فاز ۷ — STAB-41)
                    item {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        "حافظه ایستگاه و تحویل شیفت (${faNum(stationMemory.size)})",
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 13.sp,
                                    )
                                    TextButton(onClick = onRefreshOperations) {
                                        Text("به‌روزرسانی", fontSize = 11.sp)
                                    }
                                }
                                if (stationMemory.isEmpty()) {
                                    Text(
                                        "هنوز تحویل شیفت یا یادداشتی در حافظه این ایستگاه ثبت نشده است.",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                } else {
                                    stationMemory.take(8).forEach { mem ->
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(10.dp),
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                ) {
                                                    Text(
                                                        mem.title.ifBlank { mem.entryType },
                                                        fontWeight = FontWeight.Bold,
                                                        fontSize = 12.sp,
                                                        modifier = Modifier.weight(1f),
                                                    )
                                                    val ts = JalaliCalendar.formatIsoFa(mem.effectiveTimestamp)
                                                    if (ts.isNotBlank()) {
                                                        Text(
                                                            ts,
                                                            fontSize = 10.sp,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                        )
                                                    }
                                                }
                                                if (mem.content.isNotBlank()) {
                                                    Text(mem.content, fontSize = 11.sp)
                                                }
                                                if (mem.downtimeMinutes > 0) {
                                                    Text(
                                                        "توقف ثبت‌شده: ${faNum(mem.downtimeMinutes)} دقیقه",
                                                        fontSize = 10.sp,
                                                        color = MaterialTheme.colorScheme.error,
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    // پرونده‌های مشترک خرابی ثبت‌شده در این ایستگاه (فاز ۷ — STAB-41)
                    item {
                        Card(
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    "پرونده‌های خرابی ثبت‌شده (${faNum(defectDossiers.size)})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 13.sp,
                                )
                                if (defectDossiers.isEmpty()) {
                                    Text(
                                        "پرونده خرابی بازی برای این ایستگاه ثبت نشده است.",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                } else {
                                    defectDossiers.take(8).forEach { def ->
                                        val attrFa = when (def.attributionStatus) {
                                            "CONFIRMED" -> "مسئولیت تأییدشده"
                                            "NO_INDIVIDUAL_FAULT" -> "علت غیرفردی"
                                            else -> "در انتظار بررسی (بدون انتساب)"
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(10.dp),
                                            color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.25f),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(10.dp),
                                                verticalArrangement = Arrangement.spacedBy(3.dp),
                                            ) {
                                                Text(
                                                    "${def.dossierNumber.ifBlank { def.id.take(8) }} • $attrFa",
                                                    fontWeight = FontWeight.Bold,
                                                    fontSize = 12.sp,
                                                )
                                                Text(def.description, fontSize = 11.sp)
                                            }
                                        }
                                    }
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
private fun StationShiftHandoverDialog(
    stationLabel: String,
    isSubmitting: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (
        shiftCode: String,
        wipSummary: String?,
        downtimeMinutes: Int,
        downtimeReason: String?,
        issuesNote: String?,
        solutionNote: String?,
    ) -> Unit,
) {
    var shiftCode by remember { mutableStateOf("MORNING") }
    var wipSummary by remember { mutableStateOf("") }
    var downtimeInput by remember { mutableStateOf("") }
    var downtimeReason by remember { mutableStateOf("") }
    var issuesNote by remember { mutableStateOf("") }
    var solutionNote by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = { if (!isSubmitting) onDismiss() },
        title = { Text("تحویل شیفت — $stationLabel", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("MORNING" to "شیفت صبح", "EVENING" to "شیفت عصر", "NIGHT" to "شیفت شب").forEach { (code, lbl) ->
                        FilterChip(
                            selected = shiftCode == code,
                            onClick = { shiftCode = code },
                            label = { Text(lbl, fontSize = 11.sp) },
                        )
                    }
                }
                OutlinedTextField(
                    value = wipSummary,
                    onValueChange = { wipSummary = it },
                    label = { Text("خلاصه کارهای در جریان (WIP)") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = downtimeInput,
                    onValueChange = { downtimeInput = it },
                    label = { Text("مدت توقف ایستگاه (دقیقه)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = downtimeReason,
                    onValueChange = { downtimeReason = it },
                    label = { Text("علت توقف (در صورت وجود)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = issuesNote,
                    onValueChange = { issuesNote = it },
                    label = { Text("مشکلات و نکات شیفت") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = solutionNote,
                    onValueChange = { solutionNote = it },
                    label = { Text("راه‌حل / تجربه برای شیفت بعد") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = !isSubmitting,
                onClick = {
                    val mins = (WorkshopLabelPrinter.parseNormalizedInt(downtimeInput) ?: 0).coerceAtLeast(0)
                    onSubmit(
                        shiftCode,
                        wipSummary.trim().ifBlank { null },
                        mins,
                        downtimeReason.trim().ifBlank { null },
                        issuesNote.trim().ifBlank { null },
                        solutionNote.trim().ifBlank { null },
                    )
                },
            ) {
                Text(if (isSubmitting) "در حال ثبت…" else "ثبت تحویل شیفت")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !isSubmitting) { Text("انصراف") }
        },
    )
}

@Composable
private fun ReportDefectDossierDialog(
    discoveryStationCode: String,
    workstations: List<WorkstationDto>,
    orders: List<Pair<String, String>>,
    isSubmitting: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (
        productionOrderId: String,
        originStationCode: String?,
        symptomCode: String,
        severity: String,
        description: String,
    ) -> Unit,
) {
    var selectedOrderId by remember(orders) { mutableStateOf(orders.firstOrNull()?.first.orEmpty()) }
    var originStationCode by remember { mutableStateOf<String?>(null) }
    var symptomCode by remember { mutableStateOf("DIMENSION_ERROR") }
    var severity by remember { mutableStateOf("MEDIUM") }
    var description by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = { if (!isSubmitting) onDismiss() },
        title = { Text("گزارش پرونده مشترک خرابی", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "ایستگاه کشف: ${WorkshopStationViewModel.stationLabel(discoveryStationCode)} • گزارش اولیه بدون انتساب فردی ثبت می‌شود.",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (orders.isEmpty()) {
                    Text(
                        "سفارش فعالی در این ایستگاه یافت نشد.",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.error,
                    )
                } else {
                    Text("سفارش مرتبط:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        orders.forEach { (id, label) ->
                            FilterChip(
                                selected = selectedOrderId == id,
                                onClick = { selectedOrderId = id },
                                label = { Text(label, fontSize = 11.sp) },
                            )
                        }
                    }
                }
                Text("احتمال ایستگاه منشأ (اختیاری):", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    FilterChip(
                        selected = originStationCode == null,
                        onClick = { originStationCode = null },
                        label = { Text("نامشخص", fontSize = 11.sp) },
                    )
                    workstations.forEach { ws ->
                        FilterChip(
                            selected = originStationCode == ws.code,
                            onClick = { originStationCode = ws.code },
                            label = { Text(WorkshopStationViewModel.stationLabel(ws.code), fontSize = 11.sp) },
                        )
                    }
                }
                Text("علائم خرابی:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    WorkshopStationViewModel.QC_DEFECT_REASONS.forEach { (code, lbl) ->
                        FilterChip(
                            selected = symptomCode == code,
                            onClick = { symptomCode = code },
                            label = { Text(lbl, fontSize = 10.sp) },
                        )
                    }
                }
                Text("شدت:", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    listOf("LOW" to "کم", "MEDIUM" to "متوسط", "HIGH" to "بالا", "CRITICAL" to "بحرانی").forEach { (code, lbl) ->
                        FilterChip(
                            selected = severity == code,
                            onClick = { severity = code },
                            label = { Text(lbl, fontSize = 11.sp) },
                        )
                    }
                }
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text("شرح مشاهده‌شده از ایراد *") },
                    minLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = !isSubmitting && selectedOrderId.isNotBlank() && description.isNotBlank(),
                onClick = {
                    onSubmit(selectedOrderId, originStationCode, symptomCode, severity, description)
                },
            ) {
                Text(if (isSubmitting) "در حال ثبت…" else "ثبت پرونده خرابی")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !isSubmitting) { Text("انصراف") }
        },
    )
}

@Composable
private fun StationHistoryOrderCard(
    order: StationHistoryOrderDto,
    stationLabel: String,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clickable(onClick = onToggle)
                .padding(14.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        "${faNum(order.orderCode)} · ${order.customerName}",
                        fontWeight = FontWeight.Bold,
                        fontSize = 14.sp,
                    )
                    if (!order.projectTitle.isNullOrBlank()) {
                        Text(
                            order.projectTitle,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (order.isStationComplete) Color(0xFFDCFCE7) else Color(0xFFDBEAFE),
                ) {
                    Text(
                        "${faNum(order.passedPiecesCount)}/${faNum(order.stationApplicablePieces)} قطعه",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (order.isStationComplete) Color(0xFF166534) else Color(0xFF1E40AF),
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }

            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    "وضعیت فعلی: ${order.currentStageLabel.ifBlank { WorkshopStationViewModel.stationLabel(order.currentStage.orEmpty()) }}",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                val jalaliDate = JalaliCalendar.fromIsoOrNull(order.lastActivityAt)?.formatFa().orEmpty()
                if (jalaliDate.isNotBlank()) {
                    Text(
                        jalaliDate,
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (expanded) {
                Spacer(Modifier.height(10.dp))
                HorizontalDivider()
                Spacer(Modifier.height(8.dp))
                if (order.pieces.isEmpty()) {
                    Text(
                        "عبور در سطح کل سفارش از $stationLabel ثبت شده است.",
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    order.pieces.forEach { piece ->
                        StationHistoryPieceRow(piece)
                        Spacer(Modifier.height(6.dp))
                    }
                }
            }
        }
    }
}

@Composable
private fun StationHistoryPieceRow(piece: StationHistoryPieceDto) {
    val isDefect = piece.eventKind == "DEFECT" || piece.eventKind == "RETURNED_FOR_REWORK"
    val badgeBg = if (isDefect) Color(0xFFFEE2E2) else Color(0xFFDCFCE7)
    val badgeFg = if (isDefect) Color(0xFF991B1B) else Color(0xFF166534)
    val statusText = when (piece.eventKind) {
        "DEFECT" -> "ایراد کیفی"
        "RETURNED_FOR_REWORK" -> "برگشت اصلاح"
        "SCAN" -> "اسکن‌شده"
        else -> "عبور کرده"
    }

    Surface(
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    buildString {
                        append(piece.partName)
                        if (piece.quantity > 1) {
                            append(" (نسخه ${faNum(piece.pieceIndex)}/${faNum(piece.quantity)})")
                        }
                    },
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 12.sp,
                    modifier = Modifier.weight(1f),
                )
                Surface(shape = RoundedCornerShape(6.dp), color = badgeBg) {
                    Text(
                        statusText,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = badgeFg,
                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            Text(
                "${piece.pieceBarcode} · ${faNum(piece.lengthMm.roundToInt())}×${faNum(piece.widthMm.roundToInt())}×${faNum(piece.thicknessMm.roundToInt())} mm",
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            val detailParts = buildList {
                piece.operatorName?.takeIf { it.isNotBlank() }?.let { add("همکار: $it") }
                piece.nextStationLabel?.takeIf { it.isNotBlank() }?.let { add("مقصد: $it") }
                piece.currentStationLabel?.takeIf { it.isNotBlank() }?.let { add("الان: $it") }
            }
            if (detailParts.isNotEmpty()) {
                Text(
                    detailParts.joinToString(" • "),
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (!piece.defectReason.isNullOrBlank()) {
                Text(
                    "علت ایراد: ${WorkshopStationViewModel.defectReasonLabel(piece.defectReason)}",
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.error,
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }
    }
}
