package com.warehouseos.operator.ui.screens.notifications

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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Campaign
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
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
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.data.remote.dto.BulletinItemDto
import com.warehouseos.operator.ui.components.Dimens
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.faNum

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NotificationsScreen(
    onBack: () -> Unit,
    onOpenLinkUrl: (String?) -> Unit,
    viewModel: NotificationsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("مرکز اعلان‌ها و تابلو ابلاغ‌ها", fontWeight = FontWeight.Bold)
                        Text(
                            buildString {
                                if (state.pendingAckCount > 0) {
                                    append("${faNum(state.pendingAckCount)} ابلاغ نیازمند تأیید")
                                    if (state.unreadCount > 0) append(" • ")
                                }
                                if (state.unreadCount > 0) {
                                    append("${faNum(state.unreadCount)} اعلان خوانده‌نشده")
                                }
                                if (state.pendingAckCount == 0 && state.unreadCount == 0) {
                                    append("همه موارد بررسی شده‌اند")
                                }
                            },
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
                    if (state.activeTab == NotificationsTab.ALERTS && state.unreadCount > 0) {
                        IconButton(onClick = viewModel::markAllRead, enabled = !state.isUpdating) {
                            Icon(Icons.Filled.DoneAll, contentDescription = "خوانده‌شدن همه")
                        }
                    }
                    IconButton(onClick = viewModel::refresh) {
                        Icon(Icons.Filled.Refresh, contentDescription = "بروزرسانی")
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
                .padding(padding),
        ) {
            TabRow(
                selectedTabIndex = if (state.activeTab == NotificationsTab.BULLETINS) 0 else 1,
            ) {
                Tab(
                    selected = state.activeTab == NotificationsTab.BULLETINS,
                    onClick = { viewModel.selectTab(NotificationsTab.BULLETINS) },
                    modifier = Modifier.heightIn(min = 48.dp),
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Campaign, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (state.pendingAckCount > 0) "تابلو ابلاغ‌ها (${faNum(state.pendingAckCount)})"
                                else "تابلو ابلاغ‌ها",
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    },
                )
                Tab(
                    selected = state.activeTab == NotificationsTab.ALERTS,
                    onClick = { viewModel.selectTab(NotificationsTab.ALERTS) },
                    modifier = Modifier.heightIn(min = 48.dp),
                    text = {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Notifications, contentDescription = null)
                            Spacer(Modifier.width(6.dp))
                            Text(
                                if (state.unreadCount > 0) "اعلان‌های من (${faNum(state.unreadCount)})"
                                else "اعلان‌های من",
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    },
                )
            }

            state.actionBanner?.let { msg ->
                Surface(
                    color = MaterialTheme.colorScheme.primaryContainer,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = Dimens.screenPadding, vertical = 6.dp),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Text(
                        text = msg,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                    )
                }
            }

            if (state.activeTab == NotificationsTab.BULLETINS) {
                BulletinsTabContent(
                    state = state,
                    onRefresh = viewModel::refresh,
                    onOpenBulletin = viewModel::openBulletin,
                    onAcknowledge = viewModel::acknowledgeBulletin,
                )
            } else {
                AlertsTabContent(
                    state = state,
                    onSetUnreadOnly = viewModel::setUnreadOnly,
                    onRefresh = viewModel::refresh,
                    onOpenNotification = { id, isRead, linkUrl ->
                        if (!isRead) viewModel.markRead(id)
                        onOpenLinkUrl(linkUrl)
                    },
                )
            }
        }
    }

    // دیالوگ جزئیات، تأیید مطالعه نسخه‌دار و نظرات ابلاغ
    if (state.selectedBulletin != null || state.detailLoading || state.detailError != null) {
        val detail = state.selectedBulletin
        AlertDialog(
            onDismissRequest = viewModel::closeBulletinDetail,
            title = {
                Column {
                    Text(
                        text = detail?.title ?: "جزئیات ابلاغ",
                        fontWeight = FontWeight.Bold,
                    )
                    if (detail != null) {
                        Text(
                            text = if (detail.status == "RETRACTED") {
                                "پس‌گرفته‌شده • نسخهٔ ${faNum(detail.currentVersion)}"
                            } else {
                                "نسخهٔ ${faNum(detail.currentVersion)}${detail.createdBy?.fullName?.let { " • $it" }.orEmpty()}"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 420.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    if (state.detailLoading && detail == null) {
                        Text("در حال بارگذاری جزئیات ابلاغ...")
                    }
                    state.detailError?.let { err ->
                        Text(err, color = MaterialTheme.colorScheme.error)
                    }
                    if (detail != null) {
                        Text(
                            text = detail.message,
                            style = MaterialTheme.typography.bodyMedium,
                        )
                        if (detail.status == "PUBLISHED" && detail.myState?.needsAck == true) {
                            Button(
                                onClick = { viewModel.acknowledgeBulletin(detail.id) },
                                enabled = !state.isUpdating,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 44.dp),
                            ) {
                                Icon(Icons.Filled.CheckCircle, contentDescription = null)
                                Spacer(Modifier.width(6.dp))
                                Text("تأیید مطالعه نسخهٔ ${faNum(detail.currentVersion)}")
                            }
                        }
                        if (!detail.isRetractedView) {
                            HorizontalDivider()
                            Text(
                                text = "نظرات (${faNum(detail.comments.size)})",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                            )
                            if (detail.comments.isEmpty()) {
                                Text(
                                    text = "هنوز نظری ثبت نشده است.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                detail.comments.forEach { c ->
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Column(Modifier.padding(10.dp)) {
                                            Text(
                                                text = "${c.author?.fullName ?: "کاربر"} • نسخهٔ ${faNum(c.bulletinVersion)}",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                            )
                                            Spacer(Modifier.height(2.dp))
                                            Text(
                                                text = c.content,
                                                style = MaterialTheme.typography.bodySmall,
                                            )
                                        }
                                    }
                                }
                            }
                            if (detail.status == "PUBLISHED" && detail.allowComments) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    OutlinedTextField(
                                        value = state.commentDraft,
                                        onValueChange = viewModel::onCommentDraftChanged,
                                        placeholder = { Text("نظر یا پرسش خود را بنویسید...") },
                                        singleLine = true,
                                        modifier = Modifier.weight(1f),
                                    )
                                    IconButton(
                                        onClick = viewModel::submitComment,
                                        enabled = state.commentDraft.isNotBlank() && !state.sendingComment,
                                    ) {
                                        Icon(
                                            Icons.AutoMirrored.Filled.Send,
                                            contentDescription = "ارسال نظر",
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                if (detail?.linkUrl != null && detail.status == "PUBLISHED") {
                    TextButton(onClick = {
                        val link = detail.linkUrl
                        viewModel.closeBulletinDetail()
                        onOpenLinkUrl(link)
                    }) {
                        Text("مشاهده مرجع")
                    }
                }
                TextButton(onClick = viewModel::closeBulletinDetail) {
                    Text("بستن")
                }
            },
        )
    }
}

@Composable
private fun BulletinsTabContent(
    state: NotificationsUiState,
    onRefresh: () -> Unit,
    onOpenBulletin: (String) -> Unit,
    onAcknowledge: (String) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = Dimens.screenPadding, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        when {
            state.bulletinsLoading -> LoadingState("در حال دریافت تابلو ابلاغ‌ها...")
            state.bulletinsError != null && state.bulletins.isEmpty() -> {
                ErrorState(
                    message = state.bulletinsError,
                    onRetry = onRefresh,
                )
            }
            state.bulletins.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        "ابلاغ فعالی روی تابلو ثبت نشده است.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    contentPadding = PaddingValues(bottom = 20.dp),
                ) {
                    items(state.bulletins, key = { it.id }) { b ->
                        BulletinCard(
                            bulletin = b,
                            isUpdating = state.isUpdating,
                            onOpen = { onOpenBulletin(b.id) },
                            onAck = { onAcknowledge(b.id) },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun BulletinCard(
    bulletin: BulletinItemDto,
    isUpdating: Boolean,
    onOpen: () -> Unit,
    onAck: () -> Unit,
) {
    val needsAck = bulletin.status == "PUBLISHED" && bulletin.myState?.needsAck == true
    val isReAck = needsAck && (bulletin.myState?.acknowledgedVersion ?: 0) > 0 && bulletin.currentVersion > 1

    Card(
        onClick = onOpen,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(
            containerColor = if (needsAck) {
                MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.45f)
            } else {
                MaterialTheme.colorScheme.surface
            },
        ),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.weight(1f),
                ) {
                    if (bulletin.isPinned) {
                        Icon(
                            Icons.Filled.PushPin,
                            contentDescription = "سنجاق‌شده",
                            tint = MaterialTheme.colorScheme.primary,
                        )
                        Spacer(Modifier.width(4.dp))
                    }
                    Text(
                        text = bulletin.title,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold,
                    )
                }
                Surface(
                    shape = RoundedCornerShape(8.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                ) {
                    Text(
                        text = "نسخهٔ ${faNum(bulletin.currentVersion)}",
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }

            Text(
                text = bulletin.message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 4,
            )

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "${bulletin.createdBy?.fullName ?: "مدیریت"} • ${faNum(bulletin.commentCount)} نظر",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (bulletin.myState?.isAckedCurrent == true && bulletin.requiresAck) {
                    Text(
                        text = "✓ تأیید شد",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (needsAck) {
                    Button(
                        onClick = onAck,
                        enabled = !isUpdating,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 44.dp),
                    ) {
                        Text(
                            if (isReAck) "تأیید مجدد نسخهٔ ${faNum(bulletin.currentVersion)}"
                            else "تأیید مطالعه نسخهٔ ${faNum(bulletin.currentVersion)}",
                        )
                    }
                }
                OutlinedButton(
                    onClick = onOpen,
                    modifier = Modifier.heightIn(min = 44.dp),
                ) {
                    Text("جزئیات و نظرات")
                }
            }
        }
    }
}

@Composable
private fun AlertsTabContent(
    state: NotificationsUiState,
    onSetUnreadOnly: (Boolean) -> Unit,
    onRefresh: () -> Unit,
    onOpenNotification: (String, Boolean, String?) -> Unit,
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = Dimens.screenPadding, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = !state.unreadOnly,
                onClick = { onSetUnreadOnly(false) },
                label = { Text("همه اعلان‌ها") },
                modifier = Modifier.heightIn(min = 44.dp),
            )
            FilterChip(
                selected = state.unreadOnly,
                onClick = { onSetUnreadOnly(true) },
                label = { Text("خوانده‌نشده (${faNum(state.unreadCount)})") },
                modifier = Modifier.heightIn(min = 44.dp),
            )
        }

        when {
            state.isLoading -> LoadingState("در حال دریافت اعلان‌ها...")
            state.error != null && state.items.isEmpty() -> {
                ErrorState(
                    message = state.error,
                    onRetry = onRefresh,
                )
            }
            state.items.isEmpty() -> {
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .fillMaxWidth(),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        if (state.unreadOnly) "اعلان خوانده‌نشده‌ای وجود ندارد."
                        else "هنوز اعلانی برای شما ثبت نشده است.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                    contentPadding = PaddingValues(bottom = 20.dp),
                ) {
                    items(state.items, key = { it.id }) { item ->
                        val badgeLabel = when (item.type) {
                            "URGENT" -> "فوری"
                            "WARNING" -> "هشدار"
                            "TASK" -> "وظیفه"
                            "ANNOUNCEMENT" -> "ابلاغیه"
                            else -> "اطلاع‌رسانی"
                        }
                        Card(
                            onClick = { onOpenNotification(item.id, item.isRead, item.linkUrl) },
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(
                                containerColor = if (item.isRead) {
                                    MaterialTheme.colorScheme.surface
                                } else {
                                    MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                                },
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(Modifier.padding(14.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Text(
                                        text = item.title,
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.Bold,
                                        modifier = Modifier.weight(1f),
                                    )
                                    Surface(
                                        shape = RoundedCornerShape(8.dp),
                                        color = if (item.type == "URGENT") {
                                            MaterialTheme.colorScheme.errorContainer
                                        } else {
                                            MaterialTheme.colorScheme.secondaryContainer
                                        },
                                    ) {
                                        Text(
                                            text = badgeLabel,
                                            style = MaterialTheme.typography.labelSmall,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = item.message,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                item.sender?.fullName?.takeIf { it.isNotBlank() }?.let { senderName ->
                                    Spacer(Modifier.height(6.dp))
                                    Text(
                                        text = "ارسال‌کننده: $senderName",
                                        style = MaterialTheme.typography.labelSmall,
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
