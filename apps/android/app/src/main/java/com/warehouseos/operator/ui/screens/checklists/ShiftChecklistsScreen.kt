package com.warehouseos.operator.ui.screens.checklists

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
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
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.ShiftChecklistModalDialog
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.components.shiftTriggerLabelFa

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ShiftChecklistsScreen(
    onBack: () -> Unit,
    viewModel: ShiftChecklistsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    var activeFilter by remember { mutableStateOf<String?>(null) }

    LaunchedEffect(state.message) {
        state.message?.let { snackbar.showSnackbar(it) }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("چک‌لیست‌های شیفت", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                        state.data?.let { d ->
                            Text(
                                "${faNum(d.summary.completed)} از ${faNum(d.summary.total)} تکمیل‌شده • ${faNum(d.workDate)}",
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "بازگشت")
                    }
                },
                actions = {
                    IconButton(onClick = viewModel::refresh) {
                        Icon(Icons.Filled.Refresh, contentDescription = "تازه‌سازی")
                    }
                },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        val data = state.data
        when {
            state.isLoading && data == null -> LoadingState("در حال دریافت چک‌لیست‌های شیفت…")
            data == null || data.checklists.isEmpty() -> {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding)
                        .padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        state.error ?: "چک‌لیست فعالی برای امروز شما تعریف نشده است.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                    contentPadding = PaddingValues(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    items(data.checklists, key = { it.templateId }) { cl ->
                        val isDone = cl.status == "COMPLETED"
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        shiftTriggerLabelFa(cl.trigger),
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isDone) Color(0xFF059669) else MaterialTheme.colorScheme.primary,
                                    )
                                    Text(
                                        "${faNum(cl.checkedCount)} از ${faNum(cl.totalCount)}",
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    if (isDone) {
                                        Icon(
                                            Icons.Filled.CheckCircle,
                                            contentDescription = null,
                                            tint = Color(0xFF059669),
                                        )
                                    }
                                    Text(cl.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                }
                                if (!cl.description.isNullOrBlank()) {
                                    Text(
                                        cl.description,
                                        fontSize = 12.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (isDone) {
                                    OutlinedButton(
                                        onClick = { activeFilter = cl.trigger },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) { Text("مشاهده / ویرایش") }
                                } else {
                                    Button(
                                        onClick = { activeFilter = cl.trigger },
                                        modifier = Modifier.fillMaxWidth(),
                                    ) { Text("شروع و تکمیل چک‌لیست") }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    val currentData = state.data
    val filter = activeFilter
    if (currentData != null && filter != null) {
        ShiftChecklistModalDialog(
            data = currentData,
            triggerFilter = filter,
            isSubmitting = state.isSubmitting,
            error = state.error,
            onDismiss = {
                viewModel.clearError()
                activeFilter = null
            },
            onSubmit = { templateId, items, note, finalize, _ ->
                viewModel.submit(
                    templateId = templateId,
                    items = items,
                    note = note,
                    finalize = finalize,
                    onDone = { activeFilter = null },
                )
            },
        )
    }
}
