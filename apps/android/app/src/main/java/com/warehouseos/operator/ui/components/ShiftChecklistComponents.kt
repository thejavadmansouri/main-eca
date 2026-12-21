package com.warehouseos.operator.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Checklist
import androidx.compose.material.icons.filled.NightsStay
import androidx.compose.material.icons.filled.WbSunny
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.DialogProperties
import com.warehouseos.operator.data.remote.dto.ActiveShiftChecklistDto
import com.warehouseos.operator.data.remote.dto.MyActiveShiftChecklistsResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto

private val ColorStartAmber = Color(0xFFD97706)
private val ColorEndIndigo = Color(0xFF4F46E5)
private val ColorDoneGreen = Color(0xFF059669)

fun shiftTriggerLabelFa(trigger: String): String = when (trigger) {
    "SHIFT_START" -> "شروع شیفت (اول صبح)"
    "SHIFT_END" -> "پایان شیفت"
    "MID_SHIFT" -> "میانه شیفت"
    else -> "سفارشی"
}

/**
 * نوار فشرده چک‌لیست‌های شروع و پایان شیفت مخصوص تبلت ایستگاه‌ها.
 */
@Composable
fun ShiftChecklistCompactBar(
    data: MyActiveShiftChecklistsResponseDto?,
    onOpenTrigger: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (data == null || data.summary.total == 0) return
    val summary = data.summary
    val startDone = summary.totalStart > 0 && summary.pendingStart == 0
    val endDone = summary.totalEnd > 0 && summary.pendingEnd == 0

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                imageVector = Icons.Filled.Checklist,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(18.dp),
            )
            Text(
                text = "چک‌لیست:",
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
            )

            if (summary.totalStart > 0) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (startDone) ColorDoneGreen.copy(alpha = 0.14f) else ColorStartAmber.copy(alpha = 0.16f),
                    border = BorderStroke(
                        1.dp,
                        if (startDone) ColorDoneGreen.copy(alpha = 0.4f) else ColorStartAmber.copy(alpha = 0.5f),
                    ),
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clickable { onOpenTrigger("SHIFT_START") },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = if (startDone) Icons.Filled.CheckCircle else Icons.Filled.WbSunny,
                            contentDescription = null,
                            tint = if (startDone) ColorDoneGreen else ColorStartAmber,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = if (startDone) "شروع: تکمیل" else "شروع (${faNum(summary.pendingStart)})",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (startDone) ColorDoneGreen else ColorStartAmber,
                        )
                    }
                }
            }

            if (summary.totalEnd > 0) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = if (endDone) ColorDoneGreen.copy(alpha = 0.14f) else ColorEndIndigo.copy(alpha = 0.14f),
                    border = BorderStroke(
                        1.dp,
                        if (endDone) ColorDoneGreen.copy(alpha = 0.4f) else ColorEndIndigo.copy(alpha = 0.45f),
                    ),
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clickable { onOpenTrigger("SHIFT_END") },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Icon(
                            imageVector = if (endDone) Icons.Filled.CheckCircle else Icons.Filled.NightsStay,
                            contentDescription = null,
                            tint = if (endDone) ColorDoneGreen else ColorEndIndigo,
                            modifier = Modifier.size(14.dp),
                        )
                        Text(
                            text = if (endDone) "پایان: تکمیل" else "پایان (${faNum(summary.pendingEnd)})",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (endDone) ColorDoneGreen else ColorEndIndigo,
                        )
                    }
                }
            }

            if (summary.pendingOther > 0) {
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                    modifier = Modifier
                        .heightIn(min = 38.dp)
                        .clickable { onOpenTrigger("ALL") },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "سایر (${faNum(summary.pendingOther)})",
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
        }
    }
}

/**
 * دیالوگ تمام‌دسترسی و لمسی برای تکمیل چک‌لیست‌های شروع/پایان شیفت در گوشی و تبلت ایستگاه.
 */
@Composable
fun ShiftChecklistModalDialog(
    data: MyActiveShiftChecklistsResponseDto,
    triggerFilter: String = "ALL",
    isSubmitting: Boolean = false,
    error: String? = null,
    secondaryActionLabel: String? = null,
    onSecondaryAction: (() -> Unit)? = null,
    onDismiss: () -> Unit,
    onSubmit: (
        templateId: String,
        items: List<SubmitShiftChecklistItemRequestDto>,
        note: String?,
        finalize: Boolean,
        continueAfter: Boolean,
    ) -> Unit,
) {
    val filtered = remember(data.checklists, triggerFilter) {
        if (triggerFilter == "ALL") data.checklists
        else data.checklists.filter { it.trigger == triggerFilter }
    }

    var activeTemplateId by remember(filtered) {
        mutableStateOf(
            filtered.firstOrNull { it.status != "COMPLETED" }?.templateId
                ?: filtered.firstOrNull()?.templateId
                ?: "",
        )
    }
    val activeChecklist: ActiveShiftChecklistDto? =
        filtered.firstOrNull { it.templateId == activeTemplateId } ?: filtered.firstOrNull()

    val checkedMap = remember(activeChecklist?.templateId, activeChecklist?.status) {
        mutableStateMapOf<String, Boolean>().apply {
            activeChecklist?.items?.forEach { put(it.id, it.checked) }
        }
    }
    val noteMap = remember(activeChecklist?.templateId, activeChecklist?.status) {
        mutableStateMapOf<String, String>().apply {
            activeChecklist?.items?.forEach { put(it.id, it.note) }
        }
    }
    var generalNote by remember(activeChecklist?.templateId) {
        mutableStateOf(activeChecklist?.note.orEmpty())
    }

    LaunchedEffect(activeChecklist?.templateId) {
        generalNote = activeChecklist?.note.orEmpty()
    }

    val titleText = if (triggerFilter == "ALL") {
        "چک‌لیست‌های شیفت امروز"
    } else {
        "چک‌لیست ${shiftTriggerLabelFa(triggerFilter)}"
    }

    AlertDialog(
        onDismissRequest = { if (!isSubmitting) onDismiss() },
        properties = DialogProperties(usePlatformDefaultWidth = false),
        modifier = Modifier
            .fillMaxWidth(0.95f)
            .padding(vertical = 16.dp),
        title = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(titleText, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                Text(
                    text = buildString {
                        if (data.actor.actorName.isNotBlank()) append("اپراتور: ${data.actor.actorName} • ")
                        if (!data.actor.stationCode.isNullOrBlank()) append("ایستگاه: ${data.actor.stationCode} • ")
                        append("تاریخ: ${faNum(data.workDate)}")
                    },
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (filtered.size > 1) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        filtered.take(4).forEach { cl ->
                            FilterChip(
                                selected = cl.templateId == activeChecklist?.templateId,
                                onClick = { activeTemplateId = cl.templateId },
                                label = {
                                    Text(
                                        text = if (cl.status == "COMPLETED") "✓ ${cl.title}" else cl.title,
                                        maxLines = 1,
                                        fontSize = 11.sp,
                                    )
                                },
                            )
                        }
                    }
                }

                if (!error.isNullOrBlank()) {
                    Surface(
                        color = MaterialTheme.colorScheme.errorContainer,
                        shape = RoundedCornerShape(8.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = error,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            fontSize = 12.sp,
                            modifier = Modifier.padding(10.dp),
                        )
                    }
                }

                if (activeChecklist == null) {
                    Text(
                        "چک‌لیست فعالی برای نمایش وجود ندارد.",
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    val doneItems = activeChecklist.items.count { checkedMap[it.id] == true }
                    val totalItems = activeChecklist.items.size.coerceAtLeast(1)

                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(activeChecklist.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            Text(
                                "${faNum(doneItems)} از ${faNum(activeChecklist.items.size)}",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.Bold,
                                color = ColorDoneGreen,
                            )
                        }
                        if (!activeChecklist.description.isNullOrBlank()) {
                            Text(
                                activeChecklist.description,
                                fontSize = 12.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        LinearProgressIndicator(
                            progress = { doneItems.toFloat() / totalItems.toFloat() },
                            modifier = Modifier.fillMaxWidth().height(6.dp),
                            color = ColorDoneGreen,
                        )
                    }

                    activeChecklist.items.forEachIndexed { idx, item ->
                        val isChecked = checkedMap[item.id] == true
                        val itemNote = noteMap[item.id].orEmpty()
                        Card(
                            shape = RoundedCornerShape(10.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (isChecked) {
                                    ColorDoneGreen.copy(alpha = 0.08f)
                                } else {
                                    MaterialTheme.colorScheme.surfaceContainerLow
                                },
                            ),
                            border = BorderStroke(
                                1.dp,
                                if (isChecked) ColorDoneGreen.copy(alpha = 0.4f) else MaterialTheme.colorScheme.outlineVariant,
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 48.dp)
                                        .clickable { checkedMap[item.id] = !isChecked },
                                ) {
                                    Checkbox(
                                        checked = isChecked,
                                        onCheckedChange = { checkedMap[item.id] = it },
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = "${faNum(idx + 1)}. ${item.title}" +
                                                if (item.isRequired) " *" else "",
                                            fontWeight = FontWeight.SemiBold,
                                            fontSize = 13.sp,
                                            textDecoration = if (isChecked) TextDecoration.LineThrough else TextDecoration.None,
                                        )
                                        if (!item.description.isNullOrBlank()) {
                                            Text(
                                                item.description,
                                                fontSize = 11.sp,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                                if (item.requiresNote || itemNote.isNotBlank()) {
                                    OutlinedTextField(
                                        value = itemNote,
                                        onValueChange = { noteMap[item.id] = it },
                                        label = {
                                            Text(
                                                if (item.requiresNote) "یادداشت الزامی" else "یادداشت",
                                                fontSize = 11.sp,
                                            )
                                        },
                                        singleLine = true,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(top = 4.dp),
                                    )
                                }
                            }
                        }
                    }

                    OutlinedTextField(
                        value = generalNote,
                        onValueChange = { generalNote = it },
                        label = { Text("توضیحات کلی (اختیاری)") },
                        minLines = 2,
                        maxLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }
        },
        dismissButton = {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (secondaryActionLabel != null && onSecondaryAction != null) {
                    TextButton(
                        enabled = !isSubmitting,
                        onClick = onSecondaryAction,
                    ) {
                        Text(secondaryActionLabel, fontSize = 12.sp)
                    }
                } else {
                    TextButton(enabled = !isSubmitting, onClick = onDismiss) {
                        Text("بستن")
                    }
                }
                if (activeChecklist != null) {
                    OutlinedButton(
                        enabled = !isSubmitting,
                        onClick = {
                            val reqItems = activeChecklist.items.map {
                                SubmitShiftChecklistItemRequestDto(
                                    templateItemId = it.id,
                                    checked = checkedMap[it.id] == true,
                                    note = noteMap[it.id]?.trim()?.ifBlank { null },
                                )
                            }
                            onSubmit(
                                activeChecklist.templateId,
                                reqItems,
                                generalNote.trim().ifBlank { null },
                                false,
                                false,
                            )
                        },
                    ) {
                        Text("ذخیره موقت", fontSize = 12.sp)
                    }
                }
            }
        },
        confirmButton = {
            if (activeChecklist != null) {
                Button(
                    enabled = !isSubmitting,
                    colors = ButtonDefaults.buttonColors(containerColor = ColorDoneGreen),
                    onClick = {
                        val reqItems = activeChecklist.items.map {
                            SubmitShiftChecklistItemRequestDto(
                                templateItemId = it.id,
                                checked = checkedMap[it.id] == true,
                                note = noteMap[it.id]?.trim()?.ifBlank { null },
                            )
                        }
                        onSubmit(
                            activeChecklist.templateId,
                            reqItems,
                            generalNote.trim().ifBlank { null },
                            true,
                            onSecondaryAction != null,
                        )
                    },
                ) {
                    if (isSubmitting) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(16.dp),
                            strokeWidth = 2.dp,
                            color = Color.White,
                        )
                    } else {
                        Text(
                            if (onSecondaryAction != null) "ثبت و ادامه" else "تأیید و تکمیل",
                            color = Color.White,
                        )
                    }
                }
            }
        },
    )
}
