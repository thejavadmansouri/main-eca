package com.warehouseos.operator.ui.screens.workshop

import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.NavigateBefore
import androidx.compose.material.icons.automirrored.filled.NavigateNext
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CheckBox
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ContentCut
import androidx.compose.material.icons.filled.Print
import androidx.compose.material.icons.filled.Recycling
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.warehouseos.operator.data.remote.dto.OffcutItemDto
import com.warehouseos.operator.data.remote.dto.OrderOffcutSuggestionsResponseDto
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.ui.components.faNum
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

private enum class MapTouchMode {
    /** لمس قطعه = تغییر وضعیت/رنگ برش بدون حذف از روی ورق */
    CUT_MARK,
    /** لمس قطعه = انتخاب چندتایی برای چاپ انتخابی لیبل */
    SELECT_LABELS,
}

@Composable
fun SmartCutSheetMapSection(
    order: StationOrderDto,
    stationCode: String,
    locallyCutKeys: Set<String>,
    selectedLabelKeys: Set<String>,
    printedLabelKeys: Set<String>,
    availableOffcuts: List<OffcutItemDto>,
    offcutSuggestions: OrderOffcutSuggestionsResponseDto?,
    preferWarehouseOffcutRecompute: Boolean,
    consumingOffcutIds: Set<String>,
    savedOutgoingOffcuts: Map<String, OffcutItemDto>,
    savingOffcutKeys: Set<String>,
    printedOffcutIds: Set<String>,
    autoPrintOnCut: Boolean,
    isPrintingBusy: Boolean,
    printProgressText: String?,
    onToggleRecomputeWithOffcuts: () -> Unit,
    onConsumeIncomingOffcut: (OffcutItemDto) -> Unit,
    onRegisterOutgoingOffcut: (SheetOffcutRect) -> Unit,
    onPrintSavedOffcutLabel: (OffcutItemDto) -> Unit,
    onToggleAutoPrintOnCut: (Boolean) -> Unit,
    onTogglePieceCut: (PlacedSheetPiece, Boolean) -> Unit,
    onTogglePieceLabelSelect: (String) -> Unit,
    onSetLabelSelection: (Set<String>) -> Unit,
    onPrintPieces: (List<PlacedSheetPiece>) -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    val normStation = WorkshopCollaborationRepository.normalizeCode(stationCode)
    val isCnc = normStation == "CNC"
    val isSaw = normStation == "SAW"

    val plan = remember(
        order.id,
        order.sheetPlanItems,
        order.cuttingListItems,
        order.initialMaterials,
        normStation,
        availableOffcuts,
        offcutSuggestions,
        preferWarehouseOffcutRecompute,
    ) {
        SmartCutNestingEngine.buildPlan(
            order = order,
            stationCode = normStation,
            availableOffcuts = availableOffcuts,
            suggestions = offcutSuggestions,
            preferWarehouseOffcutRecompute = preferWarehouseOffcutRecompute,
        )
    }
    if (plan.groups.isEmpty()) return

    var activeGroupIdx by remember(order.id, plan.groups.size) { mutableIntStateOf(0) }
    val safeGroupIdx = activeGroupIdx.coerceIn(0, plan.groups.lastIndex)
    val group = plan.groups[safeGroupIdx]

    var activeSheetIdx by remember(order.id, safeGroupIdx, group.sheets.size) { mutableIntStateOf(0) }
    val safeSheetIdx = activeSheetIdx.coerceIn(0, group.sheets.lastIndex)
    val sheet = group.sheets[safeSheetIdx]

    var touchMode by remember(order.id) { mutableStateOf(MapTouchMode.CUT_MARK) }
    var zoom by remember(order.id, safeSheetIdx) { mutableFloatStateOf(1f) }
    var showCutLines by remember(order.id, isSaw) { mutableStateOf(isSaw) }
    var activeCutStepIdx by remember(order.id, safeGroupIdx, safeSheetIdx) { mutableIntStateOf(0) }
    var focusedPieceKey by remember(order.id, safeSheetIdx) { mutableStateOf<String?>(null) }

    val allOrderPieces = remember(plan) {
        plan.groups.flatMap { g -> g.sheets.flatMap { s -> s.pieces } }
    }

    val safeCutStepIdx = if (sheet.cuttingSequence.isEmpty()) {
        -1
    } else {
        activeCutStepIdx.coerceIn(0, sheet.cuttingSequence.lastIndex)
    }
    val activeCutStep = sheet.cuttingSequence.getOrNull(safeCutStepIdx)

    // قطعه در حال برش فعلی: یا قطعه‌ای که کاربر رویش تپ کرده، یا هدف خط برش فعال، یا اولین قطعه برش‌نخورده این ورق
    val activeCuttingPieceKey = remember(sheet, focusedPieceKey, activeCutStep, locallyCutKeys, normStation) {
        focusedPieceKey
            ?: activeCutStep?.targetPieceKey
            ?: sheet.pieces.firstOrNull {
                it.visualState(normStation, locallyCutKeys) == SheetPieceVisualState.READY
            }?.pieceKey
    }
    val focusedPiece = sheet.pieces.firstOrNull { it.pieceKey == (focusedPieceKey ?: activeCuttingPieceKey) }

    val cutOrDoneOnSheet = sheet.pieces.count { p ->
        val vs = p.visualState(normStation, locallyCutKeys)
        vs == SheetPieceVisualState.CUT_MARKED || vs == SheetPieceVisualState.TRANSFERRED
    }
    val printedCountOnSheet = sheet.pieces.count { it.hasPrintedLabel(printedLabelKeys) }
    val unprintedPiecesInOrder = allOrderPieces.filter { !it.hasPrintedLabel(printedLabelKeys) }
    val cutButUnprintedInOrder = allOrderPieces.filter { p ->
        val vs = p.visualState(normStation, locallyCutKeys)
        (vs == SheetPieceVisualState.CUT_MARKED || vs == SheetPieceVisualState.TRANSFERRED) &&
            !p.hasPrintedLabel(printedLabelKeys)
    }
    val selectedPiecesInOrder = allOrderPieces.filter { it.pieceKey in selectedLabelKeys }

    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.3f),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(14.dp)),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            // ── ۱. هدر اسمارت‌کات و آمار ورق‌ها و انبار پرتی ──
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Filled.ContentCut,
                    contentDescription = null,
                    tint = if (isCnc) Color(0xFF7C3AED) else Color(0xFF16A34A),
                    modifier = Modifier.size(20.dp),
                )
                Spacer(Modifier.width(6.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        if (isCnc) "نقشه هوشمند اسمارت‌کات سی‌ان‌سی" else "نقشه گرافیکی برش، انبار پرتی و چاپ لیبل",
                        fontWeight = FontWeight.Black,
                        fontSize = 13.sp,
                    )
                    Text(
                        buildString {
                            append("${faNum(plan.totalSheets)} ورق • ${faNum(plan.totalPieces)} قطعه • راندمان ${faNum(plan.overallEfficiencyPercent)}٪")
                            if (plan.isFromLockedDesignPlan) append(" • نقشه قفل‌شده طراحی")
                            if (plan.totalOutgoingUsableOffcuts > 0) {
                                append(" • ${faNum(plan.totalOutgoingUsableOffcuts)} پرتی برگشتی")
                            }
                        },
                        fontSize = 10.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                if (isSaw && availableOffcuts.isNotEmpty()) {
                    FilterChip(
                        selected = preferWarehouseOffcutRecompute,
                        onClick = onToggleRecomputeWithOffcuts,
                        leadingIcon = { Icon(Icons.Filled.Recycling, null, Modifier.size(14.dp)) },
                        label = {
                            Text(
                                if (preferWarehouseOffcutRecompute) "چیدمان با پرتی فعال" else "چیدمان روی پرتی (${faNum(availableOffcuts.size)})",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = Color(0xFFD97706).copy(alpha = 0.22f),
                            selectedLabelColor = Color(0xFFB45309),
                        ),
                    )
                }
            }

            // ── ۱.۵ پنل گرافیکی «کدام‌ها باید از انبار پرتی بیایند» (ورودی از انبار پرتی ♻) ──
            if (isSaw && plan.incomingWarehouseOffcuts.isNotEmpty()) {
                IncomingWarehouseOffcutsPanel(
                    incomingOffcuts = plan.incomingWarehouseOffcuts,
                    consumingOffcutIds = consumingOffcutIds,
                    preferWarehouseOffcutRecompute = preferWarehouseOffcutRecompute,
                    onJumpToOffcut = { match ->
                        if (!preferWarehouseOffcutRecompute && plan.isFromLockedDesignPlan) {
                            onToggleRecomputeWithOffcuts()
                        }
                        match.targetGroupIndex?.let { gIdx ->
                            activeGroupIdx = gIdx
                            activeSheetIdx = match.targetSheetIndex ?: 0
                        }
                        focusedPieceKey = match.matchedPieceKeys.firstOrNull()
                    },
                    onConsume = onConsumeIncomingOffcut,
                )
            }

            // ── ۲. انتخاب متریال (اگر سفارش بیش از یک نوع ورق دارد) ──
            if (plan.groups.size > 1) {
                Row(
                    modifier = Modifier.horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    plan.groups.forEachIndexed { idx, g ->
                        val hasOffcutSheet = g.sheets.any { it.isFromOffcutWarehouse }
                        FilterChip(
                            selected = idx == safeGroupIdx,
                            onClick = {
                                activeGroupIdx = idx
                                activeSheetIdx = 0
                                activeCutStepIdx = 0
                            },
                            label = {
                                Text(
                                    buildString {
                                        if (hasOffcutSheet) append("♻ ")
                                        append("${g.materialName} (${faNum(g.sheets.size)} ورق)")
                                    },
                                    fontSize = 11.sp,
                                    fontWeight = if (idx == safeGroupIdx) FontWeight.Bold else FontWeight.Normal,
                                )
                            },
                        )
                    }
                }
            }

            // ── ۳. تب‌های ورق‌ها (ورق‌های انبار پرتی ♻ + ورق‌های استاندارد) ──
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                group.sheets.forEachIndexed { idx, s ->
                    val sCut = s.pieces.count { p ->
                        val vs = p.visualState(normStation, locallyCutKeys)
                        vs == SheetPieceVisualState.CUT_MARKED || vs == SheetPieceVisualState.TRANSFERRED
                    }
                    val isDone = s.pieces.isNotEmpty() && sCut == s.pieces.size
                    val isSelectedTab = idx == safeSheetIdx
                    FilterChip(
                        selected = isSelectedTab,
                        onClick = {
                            activeSheetIdx = idx
                            activeCutStepIdx = 0
                        },
                        label = {
                            Text(
                                buildString {
                                    if (isDone) append("✓ ")
                                    append("${s.sheetTitle} • ${faNum(sCut)}/${faNum(s.pieces.size)} • ${faNum(s.efficiencyPercent)}٪")
                                },
                                fontSize = 11.sp,
                                fontWeight = if (isSelectedTab) FontWeight.Bold else FontWeight.Medium,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = when {
                                isDone -> Color(0xFF16A34A).copy(alpha = 0.22f)
                                s.isFromOffcutWarehouse -> Color(0xFFD97706).copy(alpha = 0.24f)
                                else -> MaterialTheme.colorScheme.primaryContainer
                            },
                            selectedLabelColor = when {
                                isDone -> Color(0xFF15803D)
                                s.isFromOffcutWarehouse -> Color(0xFF9A3412)
                                else -> MaterialTheme.colorScheme.primary
                            },
                        ),
                    )
                }
            }

            // بنر ویژه اگر ورق انتخابی فعلی خودش از «انبار پرتی» آمده باشد
            if (sheet.isFromOffcutWarehouse) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Color(0xFFFFF7ED),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.5.dp, Color(0xFFD97706), RoundedCornerShape(10.dp)),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Icon(
                            Icons.Filled.Recycling,
                            contentDescription = null,
                            tint = Color(0xFFD97706),
                            modifier = Modifier.size(20.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Column(Modifier.weight(1f)) {
                            Text(
                                "♻ این ورق را از «انبار پرتی» بردارید (ورق نو نبرید!)",
                                fontWeight = FontWeight.Black,
                                fontSize = 12.sp,
                                color = Color(0xFF9A3412),
                            )
                            Text(
                                "بارکد: ${sheet.sourceOffcutBarcode ?: "پرتی"} • ابعاد: ${faNum(sheet.widthMm.roundToInt())}×${faNum(sheet.heightMm.roundToInt())} mm • محل: ${sheet.shelfLocation ?: "انبار پرتی"}",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFFB45309),
                            )
                        }
                        val srcId = sheet.sourceOffcutId
                        val matchedDto = availableOffcuts.firstOrNull { it.id == srcId }
                        if (matchedDto != null) {
                            val isConsuming = matchedDto.id in consumingOffcutIds
                            Button(
                                onClick = { onConsumeIncomingOffcut(matchedDto) },
                                enabled = !isConsuming,
                                colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Text(
                                    if (isConsuming) "…" else "ثبت مصرف پرتی",
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            }

            // ── ۴. نوار حالت لمس (ثبت برش vs انتخاب لیبل) + نمایش خطوط برش + زوم ──
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                FilterChip(
                    selected = touchMode == MapTouchMode.CUT_MARK,
                    onClick = { touchMode = MapTouchMode.CUT_MARK },
                    leadingIcon = { Icon(Icons.Filled.ContentCut, null, Modifier.size(15.dp)) },
                    label = {
                        Text(
                            if (isCnc) "لمس = ثبت CNC" else "لمس = ثبت برش",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    },
                )
                FilterChip(
                    selected = touchMode == MapTouchMode.SELECT_LABELS,
                    onClick = { touchMode = MapTouchMode.SELECT_LABELS },
                    leadingIcon = { Icon(Icons.Filled.CheckBox, null, Modifier.size(15.dp)) },
                    label = {
                        Text(
                            "انتخاب لیبل (${faNum(selectedPiecesInOrder.size)})",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    },
                )
                if (isSaw && sheet.cuttingSequence.isNotEmpty()) {
                    FilterChip(
                        selected = showCutLines,
                        onClick = { showCutLines = !showCutLines },
                        leadingIcon = { Icon(Icons.Filled.ContentCut, null, Modifier.size(14.dp)) },
                        label = {
                            Text(
                                "خطوط برش (${faNum(sheet.cuttingSequence.size)})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = Color(0xFFE11D48).copy(alpha = 0.18f),
                            selectedLabelColor = Color(0xFFBE123C),
                        ),
                    )
                }

                // کنترل زوم نقشه
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.surface,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(
                            onClick = { zoom = (zoom - 0.25f).coerceAtLeast(1f) },
                            modifier = Modifier.size(28.dp),
                        ) {
                            Icon(Icons.Filled.Remove, "کوچک‌نمایی", Modifier.size(15.dp))
                        }
                        Text(
                            "${faNum((zoom * 100).roundToInt())}٪",
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        IconButton(
                            onClick = { zoom = (zoom + 0.25f).coerceAtMost(2.5f) },
                            modifier = Modifier.size(28.dp),
                        ) {
                            Icon(Icons.Filled.Add, "بزرگ‌نمایی", Modifier.size(15.dp))
                        }
                    }
                }
            }

            // ── ۴.۵ نوار «الان کدام خط و کدام قطعه دارد برش می‌خورد» (گام‌به‌گام اره) ──
            if (isSaw && showCutLines && activeCutStep != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Color(0xFF1E1B4B),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, Color(0xFFFACC15).copy(alpha = 0.7f), RoundedCornerShape(10.dp)),
                ) {
                    Column(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Surface(
                                shape = CircleShape,
                                color = Color(0xFFE11D48),
                                modifier = Modifier.size(24.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(
                                        faNum(activeCutStep.stepNumber),
                                        color = Color.White,
                                        fontWeight = FontWeight.Black,
                                        fontSize = 11.sp,
                                    )
                                }
                            }
                            Spacer(Modifier.width(8.dp))
                            Column(Modifier.weight(1f)) {
                                val orientFa = if (activeCutStep.orientation == "H") "برش افقی (طولی)" else "برش عمودی (عرضی)"
                                Text(
                                    "در حال برش — خط ${faNum(safeCutStepIdx + 1)} از ${faNum(sheet.cuttingSequence.size)}: $orientFa",
                                    color = Color(0xFFFACC15),
                                    fontWeight = FontWeight.Black,
                                    fontSize = 12.sp,
                                )
                                Text(
                                    buildString {
                                        if (activeCutStep.fenceSettingMm > 0.0) {
                                            append("گونیا: ${faNum(activeCutStep.fenceSettingMm.roundToInt())} mm • ")
                                        }
                                        append("طول مسیر: ${faNum(activeCutStep.cutLengthMm.roundToInt())} mm")
                                        activeCutStep.partName?.takeIf { it.isNotBlank() }?.let {
                                            append(" • قطعه: $it")
                                        }
                                    },
                                    color = Color(0xFFE2E8F0),
                                    fontSize = 10.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            IconButton(
                                onClick = {
                                    val nextIdx = (safeCutStepIdx - 1).coerceAtLeast(0)
                                    activeCutStepIdx = nextIdx
                                    focusedPieceKey = sheet.cuttingSequence.getOrNull(nextIdx)?.targetPieceKey
                                },
                                enabled = safeCutStepIdx > 0,
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.AutoMirrored.Filled.NavigateBefore, "خط قبلی", tint = Color.White)
                            }
                            IconButton(
                                onClick = {
                                    val nextIdx = (safeCutStepIdx + 1).coerceAtMost(sheet.cuttingSequence.lastIndex)
                                    activeCutStepIdx = nextIdx
                                    focusedPieceKey = sheet.cuttingSequence.getOrNull(nextIdx)?.targetPieceKey
                                },
                                enabled = safeCutStepIdx < sheet.cuttingSequence.lastIndex,
                                modifier = Modifier.size(28.dp),
                            ) {
                                Icon(Icons.AutoMirrored.Filled.NavigateNext, "خط بعدی", tint = Color.White)
                            }
                        }

                        val stepTargetPiece = sheet.pieces.firstOrNull { it.pieceKey == activeCutStep.targetPieceKey }
                        if (stepTargetPiece != null) {
                            val isTargetAlreadyCut = stepTargetPiece.visualState(normStation, locallyCutKeys) in
                                listOf(SheetPieceVisualState.CUT_MARKED, SheetPieceVisualState.TRANSFERRED)
                            Row(
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    "قطعه روی تیغ: ${stepTargetPiece.partName} (#${faNum(stepTargetPiece.pieceIndex)})",
                                    color = Color(0xFF38BDF8),
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    modifier = Modifier.weight(1f),
                                )
                                Button(
                                    onClick = {
                                        if (!isTargetAlreadyCut) {
                                            onTogglePieceCut(stepTargetPiece, autoPrintOnCut)
                                        }
                                        if (safeCutStepIdx < sheet.cuttingSequence.lastIndex) {
                                            val nextIdx = safeCutStepIdx + 1
                                            activeCutStepIdx = nextIdx
                                            focusedPieceKey = sheet.cuttingSequence.getOrNull(nextIdx)?.targetPieceKey
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF16A34A)),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                ) {
                                    Icon(Icons.Filled.CheckCircle, null, Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        if (safeCutStepIdx < sheet.cuttingSequence.lastIndex) "برش خورد ← خط بعد" else "ثبت برش نهایی",
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // سوییچ چاپ خودکار لیبل تکی هنگام لمس برش
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.surface, RoundedCornerShape(10.dp))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            ) {
                Icon(Icons.Filled.Print, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(6.dp))
                Text(
                    "چاپ خودکار لیبل تکی با هر لمس برش",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                )
                Switch(
                    checked = autoPrintOnCut,
                    onCheckedChange = onToggleAutoPrintOnCut,
                )
            }

            // ── ۵. بوم گرافیکی دو‌بعدی نقشه ورق (با ابعاد قطعی BoxWithConstraints — رفع کامل باگ ۰×۰) ──
            val safeSheetW = max(sheet.widthMm, sheet.heightMm).coerceAtLeast(200.0)
            val safeSheetH = min(sheet.widthMm, sheet.heightMm).coerceAtLeast(200.0)
            val displayRatio = (sheet.widthMm / sheet.heightMm.coerceAtLeast(100.0))
                .toFloat()
                .let { if (it < 0.7f) (safeSheetW / safeSheetH).toFloat() else it }
                .coerceIn(0.85f, 2.35f)

            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .background(Color(0xFF090D16))
                    .border(1.5.dp, Color(0xFF334155), RoundedCornerShape(12.dp))
                    .padding(8.dp),
            ) {
                val viewportWidth = maxWidth.coerceAtLeast(260.dp)
                val canvasWidth = viewportWidth * zoom
                val canvasHeight = (canvasWidth / displayRatio).coerceIn(210.dp, 580.dp * zoom)

                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            "${sheet.sheetTitle} • ${faNum(sheet.widthMm.roundToInt())}×${faNum(sheet.heightMm.roundToInt())} mm (${faNum(sheet.thicknessMm.roundToInt())} میل)",
                            color = Color(0xFF94A3B8),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            "لیبل چاپ‌شده: ${faNum(printedCountOnSheet)}/${faNum(sheet.pieces.size)}",
                            color = Color(0xFF38BDF8),
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .horizontalScroll(rememberScrollState()),
                    ) {
                        SmartCutInteractiveCanvas(
                            modifier = Modifier
                                .width(canvasWidth)
                                .height(canvasHeight),
                            sheet = sheet,
                            stationCode = normStation,
                            locallyCutKeys = locallyCutKeys,
                            selectedLabelKeys = selectedLabelKeys,
                            printedLabelKeys = printedLabelKeys,
                            activeCuttingPieceKey = activeCuttingPieceKey,
                            showCutLines = showCutLines,
                            activeCutStepNumber = activeCutStep?.stepNumber,
                            savedOutgoingOffcuts = savedOutgoingOffcuts,
                            savingOffcutKeys = savingOffcutKeys,
                            printedOffcutIds = printedOffcutIds,
                            onPieceTapped = { tapped ->
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                focusedPieceKey = tapped.pieceKey
                                val matchStep = sheet.cuttingSequence.indexOfFirst { it.targetPieceKey == tapped.pieceKey }
                                if (matchStep >= 0) activeCutStepIdx = matchStep
                                when (touchMode) {
                                    MapTouchMode.CUT_MARK -> onTogglePieceCut(tapped, autoPrintOnCut)
                                    MapTouchMode.SELECT_LABELS -> onTogglePieceLabelSelect(tapped.pieceKey)
                                }
                            },
                            onUsableOffcutTapped = { tappedOffcut ->
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                onRegisterOutgoingOffcut(tappedOffcut)
                            },
                        )
                    }
                }
            }

            // راهنمای جامع رنگ‌ها و نمادهای روی نقشه ورق
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                ColorLegendDot(
                    color = Color(0xFF38BDF8),
                    label = "در حال برش فعلی",
                )
                ColorLegendDot(
                    color = if (isCnc) Color(0xFF6D28D9) else Color(0xFF1D4ED8),
                    label = if (isCnc) "منتظر CNC" else "برش نخورده",
                )
                ColorLegendDot(
                    color = Color(0xFF16A34A),
                    label = "برش‌خورده ✓",
                )
                ColorLegendDot(
                    color = Color(0xFFD97706),
                    label = "♻ ورود/خروج انبار پرتی",
                )
                ColorLegendDot(
                    color = Color(0xFFFACC15),
                    label = "☑ انتخاب‌شده برای چاپ لیبل",
                )
                ColorLegendDot(
                    color = Color(0xFFF97316),
                    label = "لبه نوار PVC",
                )
            }

            // ── ۵.۵ پنل گرافیکی «کدام‌ها باید بروند انبار پرتی و لیبل پرتی بخورند» ──
            if (isSaw && sheet.usableOutgoingOffcuts.isNotEmpty()) {
                OutgoingRemnantsToWarehousePanel(
                    usableOffcuts = sheet.usableOutgoingOffcuts,
                    savedOutgoingOffcuts = savedOutgoingOffcuts,
                    savingOffcutKeys = savingOffcutKeys,
                    printedOffcutIds = printedOffcutIds,
                    isPrintingBusy = isPrintingBusy,
                    onRegisterAndPrint = onRegisterOutgoingOffcut,
                    onReprintLabel = onPrintSavedOffcutLabel,
                )
            }

            // ── ۶. نوار سریع قطعه فعال / لمس‌شده برای چاپ تکی لیبل ──
            focusedPiece?.let { fp ->
                val isLabelDone = fp.hasPrintedLabel(printedLabelKeys)
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                buildString {
                                    append("${fp.partName} (قطعه ${faNum(fp.pieceIndex)})")
                                    if (isLabelDone) append(" • ✓ لیبل چاپ شده") else append(" • ○ بدون لیبل")
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 12.sp,
                            )
                            Text(
                                buildString {
                                    append("${faNum(fp.originalLengthMm.roundToInt())}×${faNum(fp.originalWidthMm.roundToInt())} mm • ${fp.barcode}")
                                    fp.incomingOffcutBarcode?.takeIf { it.isNotBlank() }?.let {
                                        append(" • ♻ از پرتی $it")
                                    }
                                },
                                fontSize = 10.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Button(
                            onClick = { onPrintPieces(listOf(fp)) },
                            enabled = !isPrintingBusy,
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                        ) {
                            Icon(Icons.Filled.Print, null, Modifier.size(15.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(
                                if (isLabelDone) "چاپ مجدد لیبل" else "چاپ تکی لیبل",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }

            // ── ۷. پنل جامع چاپ لیبل قطعات (تکی • بدون‌لیبل‌ها • انتخابی • همه با هم) ──
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Filled.Print, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                        Spacer(Modifier.width(6.dp))
                        Text(
                            "مدیریت چاپ لیبل قطعات (وضعیت چاپ روی نقشه مشخص است)",
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.sp,
                            modifier = Modifier.weight(1f),
                        )
                        Text(
                            "${faNum(cutOrDoneOnSheet)}/${faNum(sheet.pieces.size)} برش",
                            fontSize = 10.sp,
                            color = Color(0xFF16A34A),
                            fontWeight = FontWeight.Bold,
                        )
                    }

                    if (!printProgressText.isNullOrBlank()) {
                        Text(
                            printProgressText,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }

                    // فیلترهای انتخاب هوشمند برای اینکه دقیقاً مشخص باشد لیبل کدام‌ها باید چاپ شود
                    Row(
                        modifier = Modifier.horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        TextButton(
                            onClick = {
                                onSetLabelSelection(unprintedPiecesInOrder.map { it.pieceKey }.toSet())
                            },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                "انتخاب بدون‌لیبل‌ها (${faNum(unprintedPiecesInOrder.size)})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        TextButton(
                            onClick = {
                                onSetLabelSelection(cutButUnprintedInOrder.map { it.pieceKey }.toSet())
                            },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text(
                                "برش‌خورده بدون لیبل (${faNum(cutButUnprintedInOrder.size)})",
                                fontSize = 11.sp,
                            )
                        }
                        TextButton(
                            onClick = {
                                onSetLabelSelection(selectedLabelKeys + sheet.pieces.map { it.pieceKey })
                            },
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                        ) {
                            Text("انتخاب این ورق", fontSize = 11.sp)
                        }
                        if (selectedLabelKeys.isNotEmpty()) {
                            TextButton(
                                onClick = { onSetLabelSelection(emptySet()) },
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                            ) {
                                Text("پاک کردن انتخاب", fontSize = 11.sp, color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }

                    // دکمه‌های چاپ انتخابی و همه این ورق
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Button(
                            onClick = { onPrintPieces(selectedPiecesInOrder) },
                            enabled = !isPrintingBusy && selectedPiecesInOrder.isNotEmpty(),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Filled.Print, null, Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(
                                "چاپ انتخابی (${faNum(selectedPiecesInOrder.size)})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        Button(
                            onClick = { onPrintPieces(sheet.pieces) },
                            enabled = !isPrintingBusy && sheet.pieces.isNotEmpty(),
                            colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF16A34A)),
                            contentPadding = PaddingValues(horizontal = 8.dp, vertical = 6.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Icon(Icons.Filled.Print, null, Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(
                                "همه این ورق (${faNum(sheet.pieces.size)})",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    if (plan.totalSheets > 1) {
                        OutlinedButton(
                            onClick = { onPrintPieces(allOrderPieces) },
                            enabled = !isPrintingBusy && allOrderPieces.isNotEmpty(),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Icon(Icons.Filled.Print, null, Modifier.size(15.dp))
                            Spacer(Modifier.width(6.dp))
                            Text(
                                "چاپ همه لیبل‌های کل سفارش با هم (${faNum(allOrderPieces.size)} لیبل)",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }

                    // لیست قطعات همین ورق با نشانگر وضعیت برش، منبع پرتی و وضعیت چاپ لیبل
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        sheet.pieces.forEach { piece ->
                            val vs = piece.visualState(normStation, locallyCutKeys)
                            val isCut = vs == SheetPieceVisualState.CUT_MARKED || vs == SheetPieceVisualState.TRANSFERRED
                            val isSelected = piece.pieceKey in selectedLabelKeys
                            val isPrinted = piece.hasPrintedLabel(printedLabelKeys)
                            val isBeingCutNow = piece.pieceKey == activeCuttingPieceKey && !isCut

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .background(
                                        when {
                                            isBeingCutNow -> Color(0xFF0284C7).copy(alpha = 0.18f)
                                            vs == SheetPieceVisualState.CUT_MARKED -> Color(0xFF16A34A).copy(alpha = 0.14f)
                                            vs == SheetPieceVisualState.TRANSFERRED -> Color(0xFF0F766E).copy(alpha = 0.14f)
                                            vs == SheetPieceVisualState.DEFECTIVE -> Color(0xFFB91C1C).copy(alpha = 0.14f)
                                            else -> MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)
                                        },
                                        RoundedCornerShape(8.dp),
                                    )
                                    .clickable {
                                        focusedPieceKey = piece.pieceKey
                                        onTogglePieceCut(piece, autoPrintOnCut)
                                    }
                                    .padding(horizontal = 6.dp, vertical = 4.dp),
                            ) {
                                Checkbox(
                                    checked = isSelected,
                                    onCheckedChange = { onTogglePieceLabelSelect(piece.pieceKey) },
                                    modifier = Modifier.size(30.dp),
                                )
                                Spacer(Modifier.width(4.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(
                                        buildString {
                                            if (isCut) append("✓ ")
                                            else if (isBeingCutNow) append("✂ در حال برش: ")
                                            append("${piece.partName} (#${faNum(piece.pieceIndex)})")
                                        },
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 11.sp,
                                        color = when {
                                            isCut -> Color(0xFF15803D)
                                            isBeingCutNow -> Color(0xFF0369A1)
                                            else -> MaterialTheme.colorScheme.onSurface
                                        },
                                    )
                                    Text(
                                        buildString {
                                            append("${faNum(piece.originalLengthMm.roundToInt())}×${faNum(piece.originalWidthMm.roundToInt())} • ${piece.barcode}")
                                            if (isPrinted) append(" • ✓لیبل‌دار") else append(" • ○بدون‌لیبل")
                                            piece.incomingOffcutBarcode?.takeIf { it.isNotBlank() }?.let {
                                                append(" • ♻از پرتی $it")
                                            }
                                        },
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                IconButton(
                                    onClick = { onPrintPieces(listOf(piece)) },
                                    enabled = !isPrintingBusy,
                                    modifier = Modifier.size(32.dp),
                                ) {
                                    Icon(
                                        Icons.Filled.Print,
                                        contentDescription = "چاپ تکی لیبل",
                                        tint = if (isPrinted) Color(0xFF16A34A) else MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.size(17.dp),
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
private fun IncomingWarehouseOffcutsPanel(
    incomingOffcuts: List<MatchedIncomingOffcut>,
    consumingOffcutIds: Set<String>,
    preferWarehouseOffcutRecompute: Boolean,
    onJumpToOffcut: (MatchedIncomingOffcut) -> Unit,
    onConsume: (OffcutItemDto) -> Unit,
) {
    val amber = Color(0xFFD97706)
    val totalMatchedPieces = incomingOffcuts.sumOf { it.matchedPieceKeys.size.coerceAtLeast(1) }

    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFFFF7ED),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.8.dp, amber, RoundedCornerShape(12.dp)),
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(shape = CircleShape, color = amber, modifier = Modifier.size(30.dp)) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Filled.Recycling, null, tint = Color.White, modifier = Modifier.size(18.dp))
                    }
                }
                Spacer(Modifier.width(8.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "ورودی از انبار پرتی: ${faNum(totalMatchedPieces)} قطعه روی ${faNum(incomingOffcuts.size)} تکه پرتی انبار جا می‌شود!",
                        fontWeight = FontWeight.Black,
                        fontSize = 12.sp,
                        color = Color(0xFF9A3412),
                    )
                    Text(
                        "این پرتی‌ها باید از قفسه انبار پرتی بیایند (ورق نو برایشان نبرید):",
                        fontSize = 10.sp,
                        color = Color(0xFFB45309),
                    )
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                incomingOffcuts.forEach { entry ->
                    val off = entry.offcut
                    val isConsuming = off.id in consumingOffcutIds
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = Color.White,
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, amber.copy(alpha = 0.5f), RoundedCornerShape(10.dp)),
                    ) {
                        Column(
                            modifier = Modifier.padding(9.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    "♻ ${off.barcode.ifBlank { "پرتی انبار" }} • ${faNum(off.lengthMm.roundToInt())}×${faNum(off.widthMm.roundToInt())} mm (${faNum(off.thicknessMm.roundToInt())} میل)",
                                    fontWeight = FontWeight.Black,
                                    fontSize = 11.sp,
                                    color = Color(0xFF9A3412),
                                )
                            }
                            Text(
                                "قفسه: ${off.shelfLocation?.takeIf { it.isNotBlank() } ?: "انبار پرتی - پالت P1"}",
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color(0xFF374151),
                            )
                            if (entry.matchedPieceLabels.isNotEmpty()) {
                                Text(
                                    "قطعات روی این پرتی: ${entry.matchedPieceLabels.take(4).joinToString(" ، ")}",
                                    fontSize = 10.sp,
                                    color = Color(0xFF0F766E),
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                OutlinedButton(
                                    onClick = { onJumpToOffcut(entry) },
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Icon(Icons.Filled.Visibility, null, Modifier.size(14.dp), tint = amber)
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        if (preferWarehouseOffcutRecompute) "مشاهده روی نقشه" else "چیدمان روی این پرتی",
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = Color(0xFF9A3412),
                                    )
                                }
                                Button(
                                    onClick = { onConsume(off) },
                                    enabled = !isConsuming && off.id.isNotBlank(),
                                    colors = ButtonDefaults.buttonColors(containerColor = amber),
                                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Icon(Icons.Filled.CheckCircle, null, Modifier.size(14.dp))
                                    Spacer(Modifier.width(4.dp))
                                    Text(
                                        if (isConsuming) "در حال ثبت…" else "ثبت مصرف از انبار",
                                        fontSize = 10.sp,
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
private fun OutgoingRemnantsToWarehousePanel(
    usableOffcuts: List<SheetOffcutRect>,
    savedOutgoingOffcuts: Map<String, OffcutItemDto>,
    savingOffcutKeys: Set<String>,
    printedOffcutIds: Set<String>,
    isPrintingBusy: Boolean,
    onRegisterAndPrint: (SheetOffcutRect) -> Unit,
    onReprintLabel: (OffcutItemDto) -> Unit,
) {
    val teal = Color(0xFF0F766E)
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = Color(0xFFF0FDFA),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.5.dp, teal.copy(alpha = 0.65f), RoundedCornerShape(12.dp)),
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(Icons.Filled.Recycling, null, tint = teal, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "خروجی به انبار پرتی: ${faNum(usableOffcuts.size)} تکه اضافه قابل‌استفاده از این ورق",
                        fontWeight = FontWeight.Black,
                        fontSize = 12.sp,
                        color = Color(0xFF134E4A),
                    )
                    Text(
                        "تکه‌های زیر بالای ۲۰×۴۰ سانتی‌متر هستند و باید لیبل خورده و به انبار پرتی بروند (روی نقشه هم قابل لمس‌اند):",
                        fontSize = 10.sp,
                        color = Color(0xFF115E59),
                    )
                }
            }

            usableOffcuts.forEachIndexed { idx, off ->
                val saved = savedOutgoingOffcuts[off.offcutKey]
                val isSaving = off.offcutKey in savingOffcutKeys
                val isLabelPrinted = saved != null && saved.id in printedOffcutIds
                val len = max(off.widthMm, off.heightMm).roundToInt()
                val wid = min(off.widthMm, off.heightMm).roundToInt()

                Surface(
                    shape = RoundedCornerShape(9.dp),
                    color = Color.White,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(
                            1.dp,
                            if (saved != null) Color(0xFF10B981) else teal.copy(alpha = 0.35f),
                            RoundedCornerShape(9.dp),
                        ),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(
                                buildString {
                                    append("پرتی #${faNum(idx + 1)}: ${faNum(len)} × ${faNum(wid)} mm")
                                    if (saved != null) append(" • ✓ ثبت شد (${saved.barcode})")
                                },
                                fontWeight = FontWeight.Bold,
                                fontSize = 11.sp,
                                color = if (saved != null) Color(0xFF047857) else Color(0xFF134E4A),
                            )
                            Text(
                                if (saved != null) {
                                    "محل: ${saved.shelfLocation ?: "انبار پرتی - پالت P1"}" +
                                        if (isLabelPrinted) " • ✓ لیبل پرتی چاپ شد" else " • آماده چاپ لیبل پرتی"
                                } else {
                                    "${off.materialName} (${faNum(off.thicknessMm.roundToInt())} میل) ← انتقال به انبار پرتی"
                                },
                                fontSize = 10.sp,
                                color = Color(0xFF4B5563),
                            )
                        }
                        if (saved == null) {
                            Button(
                                onClick = { onRegisterAndPrint(off) },
                                enabled = !isSaving,
                                colors = ButtonDefaults.buttonColors(containerColor = teal),
                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                            ) {
                                Icon(Icons.Filled.Print, null, Modifier.size(14.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(
                                    if (isSaving) "در حال ثبت…" else "+ انبار پرتی و چاپ لیبل",
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        } else {
                            OutlinedButton(
                                onClick = { onReprintLabel(saved) },
                                enabled = !isPrintingBusy,
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp),
                            ) {
                                Icon(Icons.Filled.Print, null, Modifier.size(14.dp), tint = Color(0xFF047857))
                                Spacer(Modifier.width(4.dp))
                                Text("چاپ لیبل پرتی", fontSize = 10.sp, fontWeight = FontWeight.Bold, color = Color(0xFF047857))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SmartCutInteractiveCanvas(
    modifier: Modifier,
    sheet: SmartCutSheet,
    stationCode: String,
    locallyCutKeys: Set<String>,
    selectedLabelKeys: Set<String>,
    printedLabelKeys: Set<String>,
    activeCuttingPieceKey: String?,
    showCutLines: Boolean,
    activeCutStepNumber: Int?,
    savedOutgoingOffcuts: Map<String, OffcutItemDto>,
    savingOffcutKeys: Set<String>,
    printedOffcutIds: Set<String>,
    onPieceTapped: (PlacedSheetPiece) -> Unit,
    onUsableOffcutTapped: (SheetOffcutRect) -> Unit,
) {
    val isCnc = stationCode == "CNC"

    val titlePaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val dimPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.argb(230, 226, 232, 240)
            textAlign = Paint.Align.CENTER
            typeface = Typeface.MONOSPACE
        }
    }
    val badgeBgPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
        }
    }
    val badgeTextPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val offcutPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.argb(240, 253, 224, 71)
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
    }
    val stepNumPaint = remember {
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = android.graphics.Color.WHITE
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            textSize = 20f
        }
    }

    Canvas(
        modifier = modifier
            .pointerInput(sheet) {
                detectTapGestures { tapOffset ->
                    if (size.width <= 0 || size.height <= 0) return@detectTapGestures
                    val mmX = (tapOffset.x / size.width.toDouble()) * sheet.widthMm
                    val mmY = (tapOffset.y / size.height.toDouble()) * sheet.heightMm

                    val hitPiece = sheet.pieces.lastOrNull { p ->
                        mmX >= p.xMm && mmX <= p.xMm + p.placedWidthMm &&
                            mmY >= p.yMm && mmY <= p.yMm + p.placedHeightMm
                    }
                    if (hitPiece != null) {
                        onPieceTapped(hitPiece)
                        return@detectTapGestures
                    }

                    val hitUsableOffcut = sheet.offcuts.lastOrNull { off ->
                        off.isUsable &&
                            mmX >= off.xMm && mmX <= off.xMm + off.widthMm &&
                            mmY >= off.yMm && mmY <= off.yMm + off.heightMm
                    }
                    if (hitUsableOffcut != null) {
                        onUsableOffcutTapped(hitUsableOffcut)
                    }
                }
            },
    ) {
        val sx = (size.width / sheet.widthMm.coerceAtLeast(1.0)).toFloat()
        val sy = (size.height / sheet.heightMm.coerceAtLeast(1.0)).toFloat()

        // ۱. پس‌زمینه ورق خام (یا ورق آمده از انبار پرتی با تناژ کهربایی تیره)
        drawRect(
            color = if (sheet.isFromOffcutWarehouse) Color(0xFF1C1308) else Color(0xFF0B1120),
            size = size,
        )

        // ۲. خط چین دوربری Trim
        if (sheet.trimMm > 0) {
            val tx = (sheet.trimMm * sx).toFloat()
            val ty = (sheet.trimMm * sy).toFloat()
            drawRect(
                color = Color(0xFF334155),
                topLeft = Offset(tx, ty),
                size = Size(
                    (size.width - 2f * tx).coerceAtLeast(1f),
                    (size.height - 2f * ty).coerceAtLeast(1f),
                ),
                style = Stroke(
                    width = 1.6f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 8f)),
                ),
            )
        }

        // ۳. تکه‌های اضافه (پرتی‌های قابل بازگشت به انبار پرتی vs دورریز)
        for (off in sheet.offcuts) {
            val ox = (off.xMm * sx).toFloat()
            val oy = (off.yMm * sy).toFloat()
            val ow = (off.widthMm * sx).toFloat()
            val oh = (off.heightMm * sy).toFloat()
            val savedDto = savedOutgoingOffcuts[off.offcutKey]
            val isSaving = off.offcutKey in savingOffcutKeys

            val bgColor = when {
                !off.isUsable -> Color(0xFF111827)
                savedDto != null -> Color(0xFF064E3B)
                else -> Color(0xFF451A03)
            }
            val strokeColor = when {
                !off.isUsable -> Color(0xFF1E293B)
                savedDto != null -> Color(0xFF10B981)
                else -> Color(0xFFF59E0B)
            }

            drawRect(color = bgColor, topLeft = Offset(ox, oy), size = Size(ow, oh))
            drawRect(
                color = strokeColor,
                topLeft = Offset(ox, oy),
                size = Size(ow, oh),
                style = Stroke(
                    width = if (off.isUsable) 2.2f else 1f,
                    pathEffect = if (off.isUsable) PathEffect.dashPathEffect(floatArrayOf(9f, 5f)) else null,
                ),
            )

            if (off.isUsable && ow >= 44f && oh >= 24f) {
                val len = max(off.widthMm, off.heightMm).roundToInt()
                val wid = min(off.widthMm, off.heightMm).roundToInt()
                val headline = when {
                    savedDto != null -> {
                        val pMark = if (savedDto.id in printedOffcutIds) " 🖨✓" else ""
                        "✓ انبار پرتی$pMark"
                    }
                    isSaving -> "در حال ثبت…"
                    else -> "♻ برو انبار پرتی"
                }
                offcutPaint.color = if (savedDto != null) {
                    android.graphics.Color.rgb(167, 243, 208)
                } else {
                    android.graphics.Color.rgb(253, 224, 71)
                }
                val fSize = minOf(20f, ow / 6.2f, oh / 2.6f).coerceAtLeast(10f)
                offcutPaint.textSize = fSize

                val midY = if (oh >= 42f) oy + oh / 2f - 4f else oy + oh / 2f + fSize / 3f
                drawContext.canvas.nativeCanvas.drawText(
                    headline,
                    ox + ow / 2f,
                    midY,
                    offcutPaint,
                )
                if (oh >= 42f) {
                    dimPaint.textSize = (fSize * 0.85f).coerceAtLeast(9f)
                    val sub = savedDto?.barcode?.ifBlank { "${len}×${wid}" } ?: "${len}×${wid} (+لیبل)"
                    drawContext.canvas.nativeCanvas.drawText(
                        sub,
                        ox + ow / 2f,
                        oy + oh / 2f + dimPaint.textSize + 4f,
                        dimPaint,
                    )
                }
            } else if (!off.isUsable && ow >= 52f && oh >= 22f) {
                dimPaint.textSize = 11f
                drawContext.canvas.nativeCanvas.drawText(
                    "دورریز",
                    ox + ow / 2f,
                    oy + oh / 2f + 4f,
                    dimPaint,
                )
            }
        }

        // ۴. رسم قطعات روی ورق (بدون حذف قطعات برش‌خورده — نمایش وضعیت برش + منبع پرتی + وضعیت چاپ لیبل)
        for (piece in sheet.pieces) {
            val px = (piece.xMm * sx).toFloat()
            val py = (piece.yMm * sy).toFloat()
            val pw = (piece.placedWidthMm * sx).toFloat().coerceAtLeast(5f)
            val ph = (piece.placedHeightMm * sy).toFloat().coerceAtLeast(5f)

            val visualState = piece.visualState(stationCode, locallyCutKeys)
            val isSelectedForLabel = piece.pieceKey in selectedLabelKeys
            val isLabelPrinted = piece.hasPrintedLabel(printedLabelKeys)
            val isActiveCutting = piece.pieceKey == activeCuttingPieceKey &&
                visualState == SheetPieceVisualState.READY
            val comesFromOffcut = !piece.incomingOffcutBarcode.isNullOrBlank() || sheet.isFromOffcutWarehouse

            val fillColor = when {
                visualState == SheetPieceVisualState.CUT_MARKED -> Color(0xFF16A34A)
                visualState == SheetPieceVisualState.TRANSFERRED -> Color(0xFF0F766E)
                visualState == SheetPieceVisualState.DEFECTIVE -> Color(0xFFB91C1C)
                isActiveCutting -> Color(0xFF0284C7)
                else -> if (isCnc) Color(0xFF6D28D9) else Color(0xFF1D4ED8)
            }

            val borderColor = when {
                isSelectedForLabel -> Color(0xFFFACC15)
                isActiveCutting -> Color(0xFF38BDF8)
                comesFromOffcut && visualState == SheetPieceVisualState.READY -> Color(0xFFF59E0B)
                visualState == SheetPieceVisualState.CUT_MARKED -> Color(0xFF86EFAC)
                visualState == SheetPieceVisualState.TRANSFERRED -> Color(0xFF5EEAD4)
                visualState == SheetPieceVisualState.DEFECTIVE -> Color(0xFFFCA5A5)
                else -> Color.White
            }

            // هاله بیرونی قطعه در حال برش فعلی
            if (isActiveCutting) {
                drawRoundRect(
                    color = Color(0xFF38BDF8).copy(alpha = 0.35f),
                    topLeft = Offset(px - 3f, py - 3f),
                    size = Size(pw + 6f, ph + 6f),
                    cornerRadius = CornerRadius(6f, 6f),
                    style = Stroke(width = 5f),
                )
            }

            drawRoundRect(
                color = fillColor,
                topLeft = Offset(px, py),
                size = Size(pw, ph),
                cornerRadius = CornerRadius(3f, 3f),
            )

            // خطوط نوار لبه PVC نارنجی روی ۴ ضلع قطعه
            val edgeColor = Color(0xFFF97316)
            val edgeStroke = 3.5f
            if (piece.edgeTop) {
                drawLine(edgeColor, Offset(px + 2f, py + 2f), Offset(px + pw - 2f, py + 2f), strokeWidth = edgeStroke)
            }
            if (piece.edgeBottom) {
                drawLine(edgeColor, Offset(px + 2f, py + ph - 2f), Offset(px + pw - 2f, py + ph - 2f), strokeWidth = edgeStroke)
            }
            if (piece.edgeLeft) {
                drawLine(edgeColor, Offset(px + 2f, py + 2f), Offset(px + 2f, py + ph - 2f), strokeWidth = edgeStroke)
            }
            if (piece.edgeRight) {
                drawLine(edgeColor, Offset(px + pw - 2f, py + 2f), Offset(px + pw - 2f, py + ph - 2f), strokeWidth = edgeStroke)
            }

            drawRoundRect(
                color = borderColor,
                topLeft = Offset(px, py),
                size = Size(pw, ph),
                cornerRadius = CornerRadius(3f, 3f),
                style = Stroke(width = if (isSelectedForLabel || isActiveCutting) 3.8f else 1.8f),
            )

            // نشانگر وضعیت چاپ لیبل در گوشه بالا-چپ هر قطعه روی نقشه
            if (pw >= 40f && ph >= 24f) {
                val badgeLabel = when {
                    isSelectedForLabel -> "☑چاپ"
                    isLabelPrinted -> "✓لیبل"
                    else -> "○لیبل"
                }
                badgeBgPaint.color = when {
                    isSelectedForLabel -> android.graphics.Color.rgb(234, 179, 8)
                    isLabelPrinted -> android.graphics.Color.rgb(5, 150, 105)
                    else -> android.graphics.Color.argb(185, 15, 23, 42)
                }
                badgeTextPaint.color = if (isSelectedForLabel) {
                    android.graphics.Color.rgb(15, 23, 42)
                } else {
                    android.graphics.Color.WHITE
                }
                badgeTextPaint.textSize = minOf(15f, ph / 3.2f).coerceAtLeast(9.5f)
                val bw = (badgeTextPaint.measureText(badgeLabel) + 10f).coerceAtMost(pw - 6f)
                val bh = badgeTextPaint.textSize + 6f
                val bx = px + 3f
                val by = py + 3f
                drawContext.canvas.nativeCanvas.drawRoundRect(
                    RectF(bx, by, bx + bw, by + bh),
                    5f,
                    5f,
                    badgeBgPaint,
                )
                drawContext.canvas.nativeCanvas.drawText(
                    badgeLabel,
                    bx + bw / 2f,
                    by + bh / 2f + badgeTextPaint.textSize * 0.34f,
                    badgeTextPaint,
                )
            }

            // نشانگر قطعه ورودی از «انبار پرتی» در گوشه بالا-راست
            if (comesFromOffcut && pw >= 68f && ph >= 32f) {
                val offTag = "♻پرتی"
                badgeBgPaint.color = android.graphics.Color.rgb(217, 119, 6)
                badgeTextPaint.color = android.graphics.Color.WHITE
                badgeTextPaint.textSize = minOf(14f, ph / 3.4f).coerceAtLeast(9f)
                val tw = badgeTextPaint.measureText(offTag) + 10f
                val th = badgeTextPaint.textSize + 5f
                val tx = px + pw - tw - 3f
                val ty = py + 3f
                drawContext.canvas.nativeCanvas.drawRoundRect(
                    RectF(tx, ty, tx + tw, ty + th),
                    5f,
                    5f,
                    badgeBgPaint,
                )
                drawContext.canvas.nativeCanvas.drawText(
                    offTag,
                    tx + tw / 2f,
                    ty + th / 2f + badgeTextPaint.textSize * 0.34f,
                    badgeTextPaint,
                )
            }

            // عنوان، وضعیت «در حال برش» و ابعاد داخل مستطیل قطعه
            if (pw >= 36f && ph >= 18f) {
                val prefix = when {
                    visualState == SheetPieceVisualState.CUT_MARKED || visualState == SheetPieceVisualState.TRANSFERRED -> "✓ "
                    visualState == SheetPieceVisualState.DEFECTIVE -> "⚠ "
                    isActiveCutting -> "✂ "
                    else -> ""
                }
                val shortTitle = piece.partName.take(12) + " #${faNum(piece.pieceIndex)}"
                val fontSize = minOf(21f, pw / 6.5f, ph / 2.6f).coerceAtLeast(10f)
                titlePaint.textSize = fontSize
                val centerY = if (ph >= 40f) py + ph / 2f + 1f else py + ph / 2f + fontSize / 3f

                drawContext.canvas.nativeCanvas.drawText(
                    "$prefix$shortTitle",
                    px + pw / 2f,
                    centerY,
                    titlePaint,
                )

                if (ph >= 42f && pw >= 48f) {
                    dimPaint.textSize = (fontSize * 0.82f).coerceAtLeast(9f)
                    val dimLine = buildString {
                        append("${piece.originalLengthMm.roundToInt()}×${piece.originalWidthMm.roundToInt()}")
                        if (isActiveCutting) append(" • در حال برش")
                    }
                    drawContext.canvas.nativeCanvas.drawText(
                        dimLine,
                        px + pw / 2f,
                        centerY + dimPaint.textSize + 4f,
                        dimPaint,
                    )
                }
            }
        }

        // ۵. رسم خطوط برش شماره‌گذاری‌شده گیوتینی اره (با برجسته‌سازی خط برش فعال فعلی)
        if (showCutLines && sheet.cuttingSequence.isNotEmpty()) {
            for (step in sheet.cuttingSequence) {
                val x1 = (step.x1Mm * sx).toFloat()
                val y1 = (step.y1Mm * sy).toFloat()
                val x2 = (step.x2Mm * sx).toFloat()
                val y2 = (step.y2Mm * sy).toFloat()
                val isActiveStep = step.stepNumber == activeCutStepNumber

                if (isActiveStep) {
                    // هاله طلایی خط برش فعال
                    drawLine(
                        color = Color(0xFFFACC15).copy(alpha = 0.45f),
                        start = Offset(x1, y1),
                        end = Offset(x2, y2),
                        strokeWidth = 9f,
                    )
                }

                drawLine(
                    color = if (isActiveStep) Color(0xFFFACC15) else Color(0xFFFB7185),
                    start = Offset(x1, y1),
                    end = Offset(x2, y2),
                    strokeWidth = if (isActiveStep) 3.8f else 2.2f,
                    pathEffect = PathEffect.dashPathEffect(floatArrayOf(12f, 7f)),
                )

                val mx = ((x1 + x2) / 2f).coerceIn(14f, size.width - 14f)
                val my = ((y1 + y2) / 2f).coerceIn(14f, size.height - 14f)
                val radius = if (isActiveStep) 15f else 11.5f

                drawCircle(
                    color = if (isActiveStep) Color(0xFFE11D48) else Color(0xFF9F1239),
                    radius = radius,
                    center = Offset(mx, my),
                )
                drawCircle(
                    color = if (isActiveStep) Color(0xFFFACC15) else Color.White,
                    radius = radius,
                    center = Offset(mx, my),
                    style = Stroke(width = if (isActiveStep) 2.6f else 1.5f),
                )
                stepNumPaint.textSize = if (isActiveStep) 19f else 15f
                drawContext.canvas.nativeCanvas.drawText(
                    step.stepNumber.toString(),
                    mx,
                    my + stepNumPaint.textSize * 0.35f,
                    stepNumPaint,
                )
            }
        }
    }
}

@Composable
private fun ColorLegendDot(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(
            modifier = Modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(color),
        )
        Spacer(Modifier.width(4.dp))
        Text(
            label,
            fontSize = 10.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
