package com.warehouseos.operator.ui.screens.workshop

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Undo
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.ReportProblem
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.warehouseos.operator.data.remote.dto.StationOrderDto
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.ui.components.faNum
import kotlin.math.roundToInt

data class IncomingReviewSheetState(
    val order: StationOrderDto,
    val pieces: List<PieceTargetRef>,
    /** حالت اولیه: پرسش تأیید یا رد | حالت true: انتخاب چندتایی قطعات معیوب برای ارجاع به ایستگاه قبل */
    val isSelectingDefects: Boolean = false,
    val selectedRejectKeys: Set<String> = emptySet(),
    val defectReason: String = "SAW_CHIP",
    val defectNotes: String = "",
    val isSubmitting: Boolean = false,
)

private val QUICK_INCOMING_DEFECT_REASONS = listOf(
    "SAW_CHIP" to "لب‌پریدگی برش",
    "DIMENSION_ERROR" to "مغایرت ابعاد",
    "PVC_DEFECT" to "ایراد نوار PVC",
    "CNC_OFFSET" to "خطای CNC",
    "SCRATCH_WARP" to "خط و خش / تابیدگی",
    "PAINT_DEFECT" to "ایراد رنگ / روکش",
    "OTHER" to "سایر موارد",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun StationIncomingReviewSheet(
    review: IncomingReviewSheetState,
    currentStationCode: String,
    onDismiss: () -> Unit,
    onApproveAll: () -> Unit,
    onEnterRejectMode: () -> Unit,
    onTogglePiece: (String) -> Unit,
    onSelectAllPieces: (Boolean) -> Unit,
    onSelectReason: (String) -> Unit,
    onNotesChange: (String) -> Unit,
    onSubmitRejectSelected: () -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val prevStationCode = WorkshopCollaborationRepository.previousStationFor(review.order, currentStationCode)
    val prevLabel = WorkshopStationViewModel.stationLabel(prevStationCode)
    val curLabel = WorkshopStationViewModel.stationLabel(currentStationCode)

    ModalBottomSheet(
        onDismissRequest = { if (!review.isSubmitting) onDismiss() },
        sheetState = sheetState,
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 18.dp)
                .padding(bottom = 20.dp)
                .verticalScroll(rememberScrollState()),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // سربرگ شیت
            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                ) {
                    Icon(
                        Icons.Filled.Verified,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(8.dp).size(22.dp),
                    )
                }
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(
                        "تحویل‌گیری سفارش ${review.order.code}",
                        fontWeight = FontWeight.Black,
                        fontSize = 16.sp,
                    )
                    Text(
                        "ارسالی از «$prevLabel» به «$curLabel» • ${faNum(review.pieces.size)} قطعه",
                        fontSize = 12.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // پرسش کلیدی اپراتور
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.42f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    "آیا این سفارش ارسالی از ایستگاه قبلی مورد تأیید است؟",
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    lineHeight = 22.sp,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                )
            }

            if (!review.isSelectingDefects) {
                // دکمه بزرگ سبز: تأیید کامل سفارش
                Button(
                    onClick = onApproveAll,
                    enabled = !review.isSubmitting,
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF059669)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                ) {
                    Icon(Icons.Filled.CheckCircle, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        if (review.isSubmitting) "در حال ثبت تأیید کامل…" else "تأیید کامل سفارش",
                        fontWeight = FontWeight.Black,
                        fontSize = 14.sp,
                    )
                }

                // دکمه قرمز/کهربایی: انتخاب قطعات معیوب و ارجاع به ایستگاه قبل
                Button(
                    onClick = onEnterRejectMode,
                    enabled = !review.isSubmitting && review.pieces.isNotEmpty(),
                    colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFD97706)),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(52.dp),
                ) {
                    Icon(Icons.Filled.ReportProblem, contentDescription = null, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        "انتخاب قطعات معیوب و ارجاع به ایستگاه قبل",
                        fontWeight = FontWeight.Bold,
                        fontSize = 13.sp,
                    )
                }

                TextButton(
                    onClick = onDismiss,
                    enabled = !review.isSubmitting,
                    modifier = Modifier.align(Alignment.CenterHorizontally),
                ) {
                    Text("بستن")
                }
            } else {
                // حالت انتخاب چندتایی قطعات معیوب و ارجاع به ایستگاه قبلی
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        "قطعات معیوب را تیک بزنید (${faNum(review.selectedRejectKeys.size)} از ${faNum(review.pieces.size)}):",
                        fontWeight = FontWeight.Bold,
                        fontSize = 12.sp,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(
                        onClick = {
                            val allSelected = review.selectedRejectKeys.size == review.pieces.size
                            onSelectAllPieces(!allSelected)
                        },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                    ) {
                        Text(
                            if (review.selectedRejectKeys.size == review.pieces.size) "لغو همه" else "انتخاب همه",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }

                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 230.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    review.pieces.forEach { piece ->
                        val checked = piece.key in review.selectedRejectKeys
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (checked) Color(0xFFDC2626).copy(alpha = 0.12f)
                                    else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f),
                                )
                                .border(
                                    width = if (checked) 1.5.dp else 1.dp,
                                    color = if (checked) Color(0xFFDC2626).copy(alpha = 0.6f)
                                    else MaterialTheme.colorScheme.outlineVariant,
                                    shape = RoundedCornerShape(10.dp),
                                )
                                .clickable { onTogglePiece(piece.key) }
                                .padding(horizontal = 8.dp, vertical = 6.dp),
                        ) {
                            Checkbox(
                                checked = checked,
                                onCheckedChange = { onTogglePiece(piece.key) },
                                colors = CheckboxDefaults.colors(checkedColor = Color(0xFFDC2626)),
                            )
                            Spacer(Modifier.width(4.dp))
                            Column(Modifier.weight(1f)) {
                                Text(
                                    "${piece.partName} (قطعه ${faNum(piece.pieceIndex)})",
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp,
                                    color = if (checked) Color(0xFFB91C1C) else MaterialTheme.colorScheme.onSurface,
                                )
                                Text(
                                    "${faNum(piece.lengthMm.roundToInt())}×${faNum(piece.widthMm.roundToInt())} mm • ${piece.barcode}",
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }

                HorizontalDivider()

                // انتخاب سریع علت نقص (پیش‌فرض: لب‌پریدگی برش SAW_CHIP)
                Text("علت ایراد (انتخاب سریع):", fontWeight = FontWeight.Bold, fontSize = 12.sp)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    QUICK_INCOMING_DEFECT_REASONS.forEach { (code, label) ->
                        val selected = review.defectReason == code
                        FilterChip(
                            selected = selected,
                            onClick = { onSelectReason(code) },
                            label = {
                                Text(
                                    label,
                                    fontSize = 11.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                                )
                            },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = Color(0xFFDC2626).copy(alpha = 0.16f),
                                selectedLabelColor = Color(0xFFB91C1C),
                            ),
                        )
                    }
                }

                OutlinedTextField(
                    value = review.defectNotes,
                    onValueChange = onNotesChange,
                    label = { Text("توضیح کوتاه برای ایستگاه $prevLabel (اختیاری)") },
                    minLines = 2,
                    maxLines = 3,
                    modifier = Modifier.fillMaxWidth(),
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    OutlinedButton(
                        onClick = onDismiss,
                        enabled = !review.isSubmitting,
                        modifier = Modifier
                            .weight(0.38f)
                            .height(50.dp),
                    ) {
                        Text("انصراف", fontWeight = FontWeight.Bold)
                    }
                    Button(
                        onClick = onSubmitRejectSelected,
                        enabled = !review.isSubmitting && review.selectedRejectKeys.isNotEmpty(),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFFDC2626)),
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier
                            .weight(0.62f)
                            .height(50.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Undo, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(
                            if (review.isSubmitting) {
                                "در حال ارجاع…"
                            } else {
                                "ارجاع ${faNum(review.selectedRejectKeys.size)} قطعه به $prevLabel"
                            },
                            fontWeight = FontWeight.Black,
                            fontSize = 12.sp,
                        )
                    }
                }
            }
        }
    }
}
