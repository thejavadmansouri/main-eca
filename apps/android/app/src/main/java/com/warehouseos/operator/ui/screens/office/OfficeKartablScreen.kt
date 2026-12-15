package com.warehouseos.operator.ui.screens.office

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.remote.dto.OfficePendingApprovalDto
import com.warehouseos.operator.ui.components.Dimens
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.faNum

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OfficeKartablScreen(
    onBack: () -> Unit,
    viewModel: OfficeKartablViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()

    var showCreateDialog by remember { mutableStateOf(false) }
    var newTitle by remember { mutableStateOf("") }
    var newDesc by remember { mutableStateOf("") }
    var newPriority by remember { mutableStateOf("NORMAL") }
    var selectedTemplateId by remember { mutableStateOf<String?>(null) }

    var pendingDecision by remember { mutableStateOf<Pair<OfficePendingApprovalDto, String>?>(null) }
    var decisionComment by remember { mutableStateOf("") }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("کارتابل اداری و دبیرخانه", fontWeight = FontWeight.Bold)
                        Text(
                            "${faNum(state.counts.totalActionRequired)} مورد نیازمند اقدام شما",
                            style = MaterialTheme.typography.labelSmall,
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
                        Icon(Icons.Filled.Refresh, contentDescription = "بروزرسانی")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
        floatingActionButton = {
            FloatingActionButton(onClick = { showCreateDialog = true }) {
                Icon(Icons.Filled.Add, contentDescription = "ثبت درخواست جدید")
            }
        },
        containerColor = MaterialTheme.colorScheme.background,
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
        ) {
            TabRow(selectedTabIndex = state.activeTab.ordinal) {
                Tab(
                    selected = state.activeTab == OfficeKartablTab.APPROVALS,
                    onClick = { viewModel.selectTab(OfficeKartablTab.APPROVALS) },
                    modifier = Modifier.heightIn(min = 48.dp),
                    text = { Text("تأییدها (${faNum(state.counts.pendingApprovals)})", fontWeight = FontWeight.Bold) },
                )
                Tab(
                    selected = state.activeTab == OfficeKartablTab.REFERRALS,
                    onClick = { viewModel.selectTab(OfficeKartablTab.REFERRALS) },
                    modifier = Modifier.heightIn(min = 48.dp),
                    text = { Text("دبیرخانه (${faNum(state.counts.openReferrals)})", fontWeight = FontWeight.Bold) },
                )
                Tab(
                    selected = state.activeTab == OfficeKartablTab.MY_REQUESTS,
                    onClick = { viewModel.selectTab(OfficeKartablTab.MY_REQUESTS) },
                    modifier = Modifier.heightIn(min = 48.dp),
                    text = { Text("درخواست‌های من (${faNum(state.myRequests.size)})", fontWeight = FontWeight.Bold) },
                )
            }

            state.statusBanner?.let { banner ->
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = Dimens.screenPadding, vertical = 6.dp),
                ) {
                    Text(
                        text = banner,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }

            when {
                state.isLoading -> LoadingState("در حال دریافت کارتابل اداری...")
                state.error != null && state.pendingApprovals.isEmpty() && state.openReferrals.isEmpty() && state.myRequests.isEmpty() -> {
                    ErrorState(message = state.error ?: "خطا در بارگذاری کارتابل", onRetry = viewModel::refresh)
                }
                else -> {
                    when (state.activeTab) {
                        OfficeKartablTab.APPROVALS -> {
                            if (state.pendingApprovals.isEmpty()) {
                                EmptyKartablMessage("درخواستی در صف تأیید شما نیست.")
                            } else {
                                LazyColumn(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(horizontal = Dimens.screenPadding),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                    contentPadding = PaddingValues(vertical = 12.dp),
                                ) {
                                    items(state.pendingApprovals, key = { it.stepId }) { item ->
                                        Card(
                                            shape = RoundedCornerShape(14.dp),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Text(
                                                    text = "${item.request.requestNumber} • ${item.request.title}",
                                                    style = MaterialTheme.typography.titleSmall,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                Text(
                                                    text = "مرحله ${faNum(item.stepOrder)}: ${item.stepTitle} • ثبت‌کننده: ${item.request.requester?.fullName ?: "—"}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    Button(
                                                        onClick = {
                                                            decisionComment = ""
                                                            pendingDecision = item to "APPROVE"
                                                        },
                                                        enabled = !state.isSubmitting,
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .heightIn(min = 44.dp),
                                                    ) {
                                                        Text("تأیید")
                                                    }
                                                    OutlinedButton(
                                                        onClick = {
                                                            decisionComment = ""
                                                            pendingDecision = item to "RETURN"
                                                        },
                                                        enabled = !state.isSubmitting,
                                                        modifier = Modifier.heightIn(min = 44.dp),
                                                    ) {
                                                        Text("بازگشت")
                                                    }
                                                    OutlinedButton(
                                                        onClick = {
                                                            decisionComment = ""
                                                            pendingDecision = item to "REJECT"
                                                        },
                                                        enabled = !state.isSubmitting,
                                                        modifier = Modifier.heightIn(min = 44.dp),
                                                    ) {
                                                        Text("رد")
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        OfficeKartablTab.REFERRALS -> {
                            if (state.openReferrals.isEmpty()) {
                                EmptyKartablMessage("ارجاع بازی از دبیرخانه برای شما وجود ندارد.")
                            } else {
                                LazyColumn(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(horizontal = Dimens.screenPadding),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                    contentPadding = PaddingValues(vertical = 12.dp),
                                ) {
                                    items(state.openReferrals, key = { it.id }) { ref ->
                                        var note by remember(ref.id) { mutableStateOf("") }
                                        Card(
                                            shape = RoundedCornerShape(14.dp),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                Text(
                                                    text = "${ref.correspondence?.registryNumber.orEmpty()} • ${ref.correspondence?.subject.orEmpty()}",
                                                    style = MaterialTheme.typography.titleSmall,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                Text(
                                                    text = "هامش (${ref.fromUser?.fullName ?: "—"}): ${ref.instruction}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                                OutlinedTextField(
                                                    value = note,
                                                    onValueChange = { note = it },
                                                    placeholder = { Text("یادداشت اقدام...") },
                                                    singleLine = true,
                                                    modifier = Modifier.fillMaxWidth(),
                                                )
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                ) {
                                                    OutlinedButton(
                                                        onClick = { viewModel.respondReferral(ref.id, "SEEN", note) },
                                                        enabled = !state.isSubmitting,
                                                        modifier = Modifier.heightIn(min = 44.dp),
                                                    ) {
                                                        Text("رؤیت شد")
                                                    }
                                                    Button(
                                                        onClick = { viewModel.respondReferral(ref.id, "DONE", note) },
                                                        enabled = !state.isSubmitting,
                                                        modifier = Modifier
                                                            .weight(1f)
                                                            .heightIn(min = 44.dp),
                                                    ) {
                                                        Text("اقدام انجام شد")
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        OfficeKartablTab.MY_REQUESTS -> {
                            if (state.myRequests.isEmpty()) {
                                EmptyKartablMessage("هنوز درخواست فعالی ثبت نکرده‌اید.")
                            } else {
                                LazyColumn(
                                    modifier = Modifier
                                        .weight(1f)
                                        .padding(horizontal = Dimens.screenPadding),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                    contentPadding = PaddingValues(vertical = 12.dp),
                                ) {
                                    items(state.myRequests, key = { it.id }) { req ->
                                        val statusFa = when (req.status) {
                                            "PENDING" -> "در انتظار بررسی"
                                            "IN_REVIEW" -> "در جریان تأیید"
                                            "RETURNED" -> "نیازمند اصلاح"
                                            "APPROVED" -> "تأیید نهایی"
                                            "REJECTED" -> "ردشده"
                                            else -> req.status
                                        }
                                        Card(
                                            shape = RoundedCornerShape(14.dp),
                                            colors = CardDefaults.cardColors(
                                                containerColor = MaterialTheme.colorScheme.surface,
                                            ),
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                Text(
                                                    text = "${req.requestNumber} • ${req.title}",
                                                    style = MaterialTheme.typography.titleSmall,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                Text(
                                                    text = "وضعیت: $statusFa • مرحلهٔ ${faNum(req.currentStepOrder)}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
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
    }

    if (showCreateDialog) {
        AlertDialog(
            onDismissRequest = { showCreateDialog = false },
            title = { Text("ثبت درخواست اداری جدید", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (state.templates.isNotEmpty()) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FilterChip(
                                selected = selectedTemplateId == null,
                                onClick = { selectedTemplateId = null },
                                label = { Text("عمومی") },
                            )
                            state.templates.take(2).forEach { tpl ->
                                FilterChip(
                                    selected = selectedTemplateId == tpl.id,
                                    onClick = { selectedTemplateId = tpl.id },
                                    label = { Text(tpl.name) },
                                )
                            }
                        }
                    }
                    OutlinedTextField(
                        value = newTitle,
                        onValueChange = { newTitle = it },
                        label = { Text("عنوان درخواست *") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newDesc,
                        onValueChange = { newDesc = it },
                        label = { Text("شرح و جزئیات") },
                        minLines = 2,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("NORMAL" to "عادی", "HIGH" to "بالا", "URGENT" to "فوری").forEach { (k, lbl) ->
                            FilterChip(
                                selected = newPriority == k,
                                onClick = { newPriority = k },
                                label = { Text(lbl) },
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.submitNewRequest(
                            templateId = selectedTemplateId,
                            title = newTitle,
                            description = newDesc,
                            priority = newPriority,
                        ) {
                            newTitle = ""
                            newDesc = ""
                            showCreateDialog = false
                        }
                    },
                    enabled = newTitle.isNotBlank() && !state.isSubmitting,
                ) {
                    Text("ثبت درخواست")
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateDialog = false }) { Text("انصراف") }
            },
        )
    }

    pendingDecision?.let { (approval, action) ->
        val titleFa = when (action) {
            "APPROVE" -> "تأیید درخواست"
            "RETURN" -> "بازگشت جهت اصلاح"
            else -> "رد درخواست"
        }
        AlertDialog(
            onDismissRequest = { pendingDecision = null },
            title = { Text(titleFa, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(approval.request.title)
                    Spacer(Modifier.height(2.dp))
                    OutlinedTextField(
                        value = decisionComment,
                        onValueChange = { decisionComment = it },
                        label = {
                            Text(if (action == "APPROVE") "یادداشت (اختیاری)" else "دلیل (الزامی) *")
                        },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.decide(
                            requestId = approval.request.id,
                            action = action,
                            comment = decisionComment,
                            expectedVersion = approval.request.version,
                        )
                        pendingDecision = null
                    },
                    enabled = !state.isSubmitting && (action == "APPROVE" || decisionComment.isNotBlank()),
                ) {
                    Text("ثبت تصمیم")
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDecision = null }) { Text("انصراف") }
            },
        )
    }
}

@Composable
private fun EmptyKartablMessage(message: String) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = message,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}
