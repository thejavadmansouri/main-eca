package com.warehouseos.operator.ui.screens.chat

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
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.CloudUpload
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.warehouseos.operator.ui.components.BannerType
import com.warehouseos.operator.ui.components.Dimens
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.StatusBanner
import com.warehouseos.operator.ui.components.faNum

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatListScreen(
    onBack: () -> Unit,
    onOpenChannel: (channelId: String, title: String, highlightMessageId: String?) -> Unit,
    onOpenDirect: (userId: String, title: String, highlightMessageId: String?) -> Unit,
    viewModel: ChatListViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val pendingOutbox by viewModel.pendingOutboxCount.collectAsState()

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("پیام‌رسان کاردو", fontWeight = FontWeight.Bold)
                        Text(
                            "کانال‌ها، گروه‌های سفارش و گفتگوی مستقیم",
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
                    IconButton(onClick = { viewModel.refresh() }) {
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
                .padding(padding)
                .padding(horizontal = Dimens.screenPadding),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (state.isOffline) {
                StatusBanner(
                    text = "اتصال به سرور برقرار نیست؛ پیام‌های جدید در صف آفلاین ذخیره می‌شوند.",
                    type = BannerType.Warning,
                    icon = Icons.Filled.WifiOff,
                    onClick = { viewModel.refresh() },
                )
            }

            if (pendingOutbox > 0) {
                StatusBanner(
                    text = "${faNum(pendingOutbox)} پیام در صف ارسال آفلاین (در انتظار تأیید سرور)",
                    type = BannerType.Warning,
                    icon = Icons.Filled.CloudUpload,
                    onClick = viewModel::drainPendingOutbox,
                )
            }

            OutlinedTextField(
                value = state.searchQuery,
                onValueChange = viewModel::updateSearchQuery,
                placeholder = { Text("جستجو در پیام‌های مجاز...") },
                leadingIcon = { Icon(Icons.Filled.Search, contentDescription = null) },
                trailingIcon = {
                    if (state.searchQuery.isNotBlank()) {
                        IconButton(onClick = { viewModel.updateSearchQuery("") }) {
                            Icon(Icons.Filled.Close, contentDescription = "پاک کردن")
                        }
                    }
                },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            )

            // نتایج جستجوی سرورمحور
            if (state.searchQuery.trim().length >= 2) {
                if (state.isSearching) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                        Text("در حال جستجو در آرشیو سرور...")
                    }
                } else if (state.searchResults.isEmpty()) {
                    Text(
                        "نتیجه‌ای برای «${state.searchQuery.trim()}» یافت نشد.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(12.dp),
                    )
                } else {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 16.dp),
                    ) {
                        items(state.searchResults, key = { it.id }) { msg ->
                            Card(
                                onClick = {
                                    if (!msg.channelId.isNullOrBlank()) {
                                        val chName = state.channels.find { it.channelId == msg.channelId }?.name
                                            ?: msg.channelId
                                        onOpenChannel(msg.channelId, chName, msg.id)
                                    } else {
                                        val me = viewModel.currentUserId
                                        val peerId = if (msg.senderId == me) msg.recipientId else msg.senderId
                                        if (!peerId.isNullOrBlank()) {
                                            val peerName = state.colleagues.find { it.id == peerId }?.fullName
                                                ?: msg.sender?.fullName ?: "همکار"
                                            onOpenDirect(peerId, peerName, msg.id)
                                        }
                                    }
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(Modifier.padding(12.dp)) {
                                    Text(
                                        text = msg.sender?.fullName?.ifBlank { "همکار" } ?: "همکار",
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.Bold,
                                    )
                                    Text(
                                        text = msg.content.ifBlank { "پیوست" },
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        style = MaterialTheme.typography.bodyMedium,
                                    )
                                }
                            }
                        }
                    }
                }
                return@Column
            }

            // تب‌های اصلی: کانال‌ها و گروه‌ها | همکاران | ذخیره‌شده‌ها
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                FilterChip(
                    selected = state.activeTab == ChatListTab.CHANNELS,
                    onClick = { viewModel.selectTab(ChatListTab.CHANNELS) },
                    label = { Text("کانال و گروه (${faNum(state.channels.size)})") },
                    modifier = Modifier.heightIn(min = 44.dp),
                )
                FilterChip(
                    selected = state.activeTab == ChatListTab.DIRECT,
                    onClick = { viewModel.selectTab(ChatListTab.DIRECT) },
                    label = { Text("همکاران (${faNum(state.colleagues.size)})") },
                    modifier = Modifier.heightIn(min = 44.dp),
                )
                FilterChip(
                    selected = state.activeTab == ChatListTab.BOOKMARKS,
                    onClick = { viewModel.selectTab(ChatListTab.BOOKMARKS) },
                    label = { Text("ذخیره‌شده") },
                    leadingIcon = { Icon(Icons.Filled.Bookmark, contentDescription = null, modifier = Modifier.size(16.dp)) },
                    modifier = Modifier.heightIn(min = 44.dp),
                )
            }

            when {
                state.isLoading -> {
                    LoadingState("در حال دریافت گفتگوها از سرور...")
                }
                state.error != null && state.channels.isEmpty() && state.colleagues.isEmpty() -> {
                    ErrorState(message = state.error ?: "خطا در بارگذاری", onRetry = { viewModel.refresh() })
                }
                state.activeTab == ChatListTab.CHANNELS -> {
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 20.dp),
                    ) {
                        items(state.channels, key = { it.channelId }) { ch ->
                            val group = state.groupsByChannelId[ch.channelId]
                            val isProjectGroup = !group?.productionOrderId.isNullOrBlank()
                            val title = ch.name.ifBlank { ch.channelId }
                            Card(
                                onClick = { onOpenChannel(ch.channelId, title, null) },
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 64.dp)
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.5f),
                                        modifier = Modifier.size(44.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Text(ch.icon.ifBlank { "💬" })
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Text(
                                                text = title,
                                                style = MaterialTheme.typography.titleSmall,
                                                fontWeight = FontWeight.Bold,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                                modifier = Modifier.weight(1f, fill = false),
                                            )
                                            if (isProjectGroup) {
                                                Surface(
                                                    shape = RoundedCornerShape(6.dp),
                                                    color = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                                                ) {
                                                    Text(
                                                        "پروژه",
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.primary,
                                                        fontWeight = FontWeight.Bold,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                                    )
                                                }
                                            }
                                            if (ch.isMuted) {
                                                Icon(
                                                    Icons.Filled.NotificationsOff,
                                                    contentDescription = "بی‌صدا",
                                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    modifier = Modifier.size(16.dp),
                                                )
                                            }
                                        }
                                        val preview = ch.lastMessage?.let { lm ->
                                            val sender = lm.senderName?.takeIf { it.isNotBlank() } ?: "همکار"
                                            val body = lm.content.ifBlank { if (lm.hasAttachments) "پیوست" else "" }
                                            "$sender: $body"
                                        } ?: ch.description.orEmpty().ifBlank { "بدون پیام جدید" }
                                        Text(
                                            text = preview,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    if (ch.unread > 0) {
                                        Surface(
                                            shape = CircleShape,
                                            color = MaterialTheme.colorScheme.error,
                                        ) {
                                            Text(
                                                text = faNum(ch.unread),
                                                color = MaterialTheme.colorScheme.onError,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                state.activeTab == ChatListTab.DIRECT -> {
                    val sorted = state.colleagues.sortedByDescending {
                        state.directUnreadByUserId[it.id]?.unread ?: 0
                    }
                    LazyColumn(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                        contentPadding = PaddingValues(bottom = 20.dp),
                    ) {
                        items(sorted, key = { it.id }) { person ->
                            val unreadInfo = state.directUnreadByUserId[person.id]
                            val unread = unreadInfo?.unread ?: 0
                            Card(
                                onClick = {
                                    onOpenDirect(person.id, person.fullName.ifBlank { person.username }, null)
                                },
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .heightIn(min = 60.dp)
                                        .padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Surface(
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.primaryContainer,
                                        modifier = Modifier.size(42.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Text(
                                                person.fullName.trim().firstOrNull()?.toString() ?: "؟",
                                                fontWeight = FontWeight.Bold,
                                                color = MaterialTheme.colorScheme.primary,
                                            )
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            person.fullName.ifBlank { person.username },
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.Bold,
                                        )
                                        Text(
                                            roleLabelFa(person.role),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    if (unread > 0) {
                                        Surface(shape = CircleShape, color = MaterialTheme.colorScheme.error) {
                                            Text(
                                                faNum(unread),
                                                color = MaterialTheme.colorScheme.onError,
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                else -> {
                    if (state.bookmarksLoading) {
                        LoadingState("در حال دریافت پیام‌های ذخیره‌شده...")
                    } else if (state.bookmarks.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxWidth(),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                "هنوز پیامی ذخیره نکرده‌اید.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    } else {
                        LazyColumn(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                            contentPadding = PaddingValues(bottom = 20.dp),
                        ) {
                            items(state.bookmarks, key = { it.id }) { bm ->
                                val msg = bm.message
                                Card(
                                    onClick = {
                                        if (!msg.channelId.isNullOrBlank()) {
                                            val chName = state.channels.find { it.channelId == msg.channelId }?.name
                                                ?: msg.channelId
                                            onOpenChannel(msg.channelId, chName, msg.id)
                                        } else {
                                            val me = viewModel.currentUserId
                                            val peerId = if (msg.senderId == me) msg.recipientId else msg.senderId
                                            if (!peerId.isNullOrBlank()) {
                                                val peerName = state.colleagues.find { it.id == peerId }?.fullName
                                                    ?: msg.sender?.fullName ?: "همکار"
                                                onOpenDirect(peerId, peerName, msg.id)
                                            }
                                        }
                                    },
                                    shape = RoundedCornerShape(14.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Column(Modifier.padding(12.dp)) {
                                        Text(
                                            msg.sender?.fullName?.ifBlank { "همکار" } ?: "همکار",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = FontWeight.Bold,
                                        )
                                        Spacer(Modifier.height(2.dp))
                                        Text(
                                            msg.content.ifBlank { "پیوست" },
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                            style = MaterialTheme.typography.bodyMedium,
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

private fun roleLabelFa(role: String): String = when (role) {
    "ADMIN" -> "مدیر کل"
    "MANAGER" -> "مدیر کارگاه / انبار"
    "SALES" -> "کارشناس فروش"
    else -> "پرسنل کارگاه و انبار"
}
