package com.warehouseos.operator.ui.screens.chat

import android.Manifest
import android.graphics.BitmapFactory
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Reply
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.DoneAll
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.GraphicEq
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.NotificationsOff
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PhotoCamera
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.PushPin
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.WifiOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.google.accompanist.permissions.ExperimentalPermissionsApi
import com.google.accompanist.permissions.isGranted
import com.google.accompanist.permissions.rememberPermissionState
import com.warehouseos.operator.data.local.ChatOutboxEntity
import com.warehouseos.operator.data.local.ChatOutboxStatus
import com.warehouseos.operator.data.local.LocalChatAttachment
import com.warehouseos.operator.data.remote.dto.ChatAttachmentDto
import com.warehouseos.operator.data.remote.dto.ChatMessageDto
import com.warehouseos.operator.ui.components.BannerType
import com.warehouseos.operator.ui.components.Dimens
import com.warehouseos.operator.ui.components.ErrorState
import com.warehouseos.operator.ui.components.LoadingState
import com.warehouseos.operator.ui.components.PrimaryButton
import com.warehouseos.operator.ui.components.StatusBanner
import com.warehouseos.operator.ui.components.faNum
import com.warehouseos.operator.ui.screens.voice.StillCameraCapture
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private val QUICK_REACTIONS = listOf("👍", "❤️", "🔥", "✅")

@OptIn(ExperimentalMaterial3Api::class, ExperimentalPermissionsApi::class)
@Composable
fun ChatThreadScreen(
    onBack: () -> Unit,
    viewModel: ChatThreadViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsState()
    val outbox by viewModel.outboxItems.collectAsState()
    val playback by viewModel.playbackState.collectAsState()
    val snackbar = remember { SnackbarHostState() }
    val listState = rememberLazyListState()

    val camPerm = rememberPermissionState(Manifest.permission.CAMERA)
    val micPerm = rememberPermissionState(Manifest.permission.RECORD_AUDIO)

    val galleryLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent(),
    ) { uri ->
        if (uri != null) viewModel.onGalleryImagePicked(uri)
    }

    val documentLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetMultipleContents(),
        onResult = viewModel::onDocumentsPicked,
    )
    var showAttachmentMenu by remember { mutableStateOf(false) }
    if (showAttachmentMenu) {
        AlertDialog(
            onDismissRequest = { showAttachmentMenu = false },
            title = { Text("افزودن پیوست") },
            text = {
                Column {
                    Text("حداکثر ۵ پیوست، هر فایل تا ۱۰ مگابایت")
                    TextButton(onClick = {
                        showAttachmentMenu = false
                        documentLauncher.launch("*/*")
                    }) { Text("انتخاب فایل با هر فرمت") }
                    TextButton(onClick = {
                        showAttachmentMenu = false
                        galleryLauncher.launch("image/*")
                    }) { Text("انتخاب عکس فشرده از گالری") }
                }
            },
            confirmButton = { TextButton(onClick = { showAttachmentMenu = false }) { Text("انصراف") } },
        )
    }

    var actionSheetMessage by remember { mutableStateOf<ChatMessageDto?>(null) }
    var editingMessage by remember { mutableStateOf<ChatMessageDto?>(null) }
    var zoomedImageFile by remember { mutableStateOf<File?>(null) }

    LaunchedEffect(state.infoMessage) {
        state.infoMessage?.let { msg ->
            snackbar.showSnackbar(msg)
            viewModel.clearInfoMessage()
        }
    }

    // اسکرول خودکار به پیام برجسته‌شده یا آخرین پیام
    LaunchedEffect(state.messages.size, outbox.size, state.highlightedMessageId) {
        val targetId = state.highlightedMessageId
        if (!targetId.isNullOrBlank()) {
            val idx = state.messages.indexOfFirst { it.id == targetId }
            if (idx >= 0) {
                listState.animateScrollToItem(idx)
                return@LaunchedEffect
            }
        }
        val total = state.messages.size + outbox.size
        if (total > 0) {
            listState.scrollToItem(total - 1)
        }
    }

    // دوربین داخل‌اپ برای گرفتن عکس کارگاهی و الصاق در پیام (قابل ترکیب با ویس در یک پیام!)
    if (state.isCameraOpen) {
        if (camPerm.status.isGranted) {
            StillCameraCapture(
                photoCount = state.pendingAttachments.count { it.type == "image" },
                maxPhotos = 5,
                onCaptured = viewModel::onCameraPhotoCaptured,
                onDone = viewModel::closeCamera,
                createCaptureFile = viewModel::createCameraCaptureFile,
            )
        } else {
            LaunchedEffect(Unit) { camPerm.launchPermissionRequest() }
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(24.dp),
                ) {
                    Text("برای گرفتن عکس و ارسال در پیام‌رسان، دسترسی دوربین لازم است.", fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(12.dp))
                    PrimaryButton("اعطای دسترسی دوربین", onClick = { camPerm.launchPermissionRequest() })
                    TextButton(onClick = viewModel::closeCamera) { Text("بازگشت") }
                }
            }
        }
        return
    }

    Scaffold(
        snackbarHost = { SnackbarHost(snackbar) },
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = state.title,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            text = when {
                                state.isOffline -> "آفلاین • پیام‌ها در صف ذخیره می‌شوند"
                                state.isDirect -> "گفتگوی مستقیم"
                                else -> "کانال / گروه کاری"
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
                    IconButton(onClick = viewModel::toggleMute) {
                        Icon(
                            imageVector = if (state.isMuted) Icons.Filled.NotificationsOff else Icons.Filled.Notifications,
                            contentDescription = if (state.isMuted) "فعال‌کردن صدا" else "بی‌صدا کردن",
                        )
                    }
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
                .imePadding(),
        ) {
            if (state.isOffline) {
                Box(Modifier.padding(horizontal = 12.dp, vertical = 4.dp)) {
                    StatusBanner(
                        text = "اتصال شبکه برقرار نیست؛ ارسال با شناسه یکتا پس از وصل شدن انجام می‌شود.",
                        type = BannerType.Warning,
                        icon = Icons.Filled.WifiOff,
                        onClick = { viewModel.refresh() },
                    )
                }
            }

            // نوار پیام سنجاق‌شده (سرورمحور)
            state.pinnedItems.firstOrNull()?.let { pin ->
                Surface(
                    color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            Icons.Filled.PushPin,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.tertiary,
                        )
                        Text(
                            text = "سنجاق‌شده: ${pin.message.content.ifBlank { "پیوست" }}",
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }

            // فهرست پیام‌ها
            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                when {
                    state.isLoading && state.messages.isEmpty() && outbox.isEmpty() -> {
                        LoadingState("در حال دریافت پیام‌ها...")
                    }
                    state.error != null && state.messages.isEmpty() && outbox.isEmpty() -> {
                        ErrorState(
                            message = if (state.isUnauthorized) {
                                "شما به این گفتگو دسترسی ندارید یا عضویت شما لغو شده است."
                            } else {
                                state.error ?: "دریافت پیام‌ها ناموفق بود."
                            },
                            onRetry = { viewModel.refresh() },
                        )
                    }
                    state.messages.isEmpty() && outbox.isEmpty() -> {
                        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                            Text(
                                "هنوز پیامی ثبت نشده است. عکس، ویس یا متن بفرستید.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    else -> {
                        LazyColumn(
                            state = listState,
                            modifier = Modifier.fillMaxSize(),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 10.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(state.messages, key = { it.id }) { msg ->
                                val isMe = msg.senderId == viewModel.currentUserId
                                val highlighted = state.highlightedMessageId == msg.id
                                MessageBubble(
                                    message = msg,
                                    isMe = isMe,
                                    isDirect = state.isDirect,
                                    highlighted = highlighted,
                                    downloadedFiles = state.downloadedFiles,
                                    downloadingUrls = state.downloadingUrls,
                                    playingAudioUrl = if (playback.isPlaying) playback.activeKey else null,
                                    onRequestDownload = viewModel::ensureAttachmentDownloaded,
                                    onZoomImage = { zoomedImageFile = it },
                                    onToggleAudio = viewModel::toggleAudioAttachment,
                                    onOpenActions = { actionSheetMessage = msg },
                                    onTapReaction = { emoji -> viewModel.toggleReaction(msg.id, emoji) },
                                )
                            }

                            items(outbox, key = { it.clientMessageId }) { queued ->
                                OutboxMessageBubble(
                                    item = queued,
                                    attachments = viewModel.decodeOutboxAttachments(queued),
                                    onRetry = { viewModel.retryOutbox(queued.clientMessageId) },
                                    onDiscard = { viewModel.discardOutbox(queued.clientMessageId) },
                                )
                            }
                        }
                    }
                }
            }

            // نوار پیش‌نمایش ریپلای ساختاری
            state.replyingTo?.let { rep ->
                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.Reply,
                            contentDescription = null,
                            modifier = Modifier.size(16.dp),
                            tint = MaterialTheme.colorScheme.primary,
                        )
                        Text(
                            text = "پاسخ به ${rep.sender?.fullName ?: "همکار"}: ${rep.content.take(45)}",
                            style = MaterialTheme.typography.bodySmall,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier
                                .weight(1f)
                                .padding(horizontal = 8.dp),
                        )
                        IconButton(onClick = viewModel::cancelReply, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Filled.Close, contentDescription = "لغو پاسخ", modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }

            // نوار پیوست‌های صف‌شده (عکس + ویس هم‌زمان تا ۵ مورد در یک پیام)
            if (state.pendingAttachments.isNotEmpty()) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState())
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    state.pendingAttachments.forEachIndexed { idx, att ->
                        PendingAttachmentChip(
                            attachment = att,
                            onRemove = { viewModel.removePendingAttachment(idx) },
                        )
                    }
                }
            }

            // نوار وضعیت ضبط ویس زنده
            if (state.isRecordingVoice) {
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(
                                Icons.Filled.GraphicEq,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.error,
                            )
                            Text(
                                text = "در حال ضبط یادداشت صوتی • ${faNum(state.recordingSeconds)} ثانیه",
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onErrorContainer,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            TextButton(onClick = viewModel::cancelVoiceRecording) {
                                Text("لغو", color = MaterialTheme.colorScheme.error)
                            }
                            OutlinedButton(onClick = viewModel::toggleVoiceRecording) {
                                Icon(Icons.Filled.Stop, contentDescription = null, modifier = Modifier.size(16.dp))
                                Text("اتمام و الصاق")
                            }
                        }
                    }
                }
            }

            // نوار ورودی پیام لمسی (دوربین + گالری + ویس + متن + ارسال)
            val composerEnabled = !state.isUnauthorized && !state.isAddingFiles
            Surface(
                tonalElevation = 2.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    IconButton(
                        onClick = { viewModel.openCamera() },
                        enabled = composerEnabled,
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(Icons.Filled.PhotoCamera, contentDescription = "عکس با دوربین")
                    }
                    IconButton(
                        onClick = { showAttachmentMenu = true },
                        enabled = composerEnabled,
                        modifier = Modifier.size(48.dp),
                    ) {
                        if (state.isAddingFiles) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp))
                        } else {
                            Icon(Icons.Filled.AttachFile, contentDescription = "پیوست فایل یا تصویر")
                        }
                    }
                    IconButton(
                        onClick = {
                            if (micPerm.status.isGranted) {
                                viewModel.toggleVoiceRecording()
                            } else {
                                micPerm.launchPermissionRequest()
                            }
                        },
                        enabled = composerEnabled,
                        modifier = Modifier.size(44.dp),
                    ) {
                        Icon(
                            imageVector = if (state.isRecordingVoice) Icons.Filled.Stop else Icons.Filled.Mic,
                            contentDescription = if (state.isRecordingVoice) "پایان ضبط ویس" else "ضبط ویس",
                            tint = if (state.isRecordingVoice) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    OutlinedTextField(
                        value = state.draftText,
                        onValueChange = viewModel::updateDraft,
                        enabled = composerEnabled,
                        placeholder = {
                            Text(if (composerEnabled) "پیام بنویسید..." else "امکان ارسال پیام وجود ندارد")
                        },
                        maxLines = 3,
                        shape = RoundedCornerShape(16.dp),
                        modifier = Modifier.weight(1f),
                    )

                    val canSend = composerEnabled &&
                        !state.isSending &&
                        !state.isRecordingVoice &&
                        (state.draftText.isNotBlank() || state.pendingAttachments.isNotEmpty())
                    IconButton(
                        onClick = viewModel::sendMessage,
                        enabled = canSend,
                        modifier = Modifier.size(48.dp),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Filled.Send,
                            contentDescription = "ارسال پیام",
                            tint = if (canSend) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f),
                        )
                    }
                }
            }
        }
    }

    editingMessage?.let { msg ->
        var content by remember(msg.id) { mutableStateOf(msg.content) }
        var saving by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }
        val scope = rememberCoroutineScope()
        AlertDialog(
            onDismissRequest = { if (!saving) editingMessage = null },
            title = { Text("ویرایش پیام") },
            text = {
                Column {
                    OutlinedTextField(
                        value = content,
                        onValueChange = { content = it },
                        label = { Text("متن پیام") },
                        enabled = !saving,
                        maxLines = 6,
                    )
                    error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                }
            },
            dismissButton = {
                TextButton(enabled = !saving, onClick = { editingMessage = null }) { Text("انصراف") }
            },
            confirmButton = {
                TextButton(
                    enabled = !saving && content.trim() != msg.content.trim() &&
                        (content.isNotBlank() || !msg.attachments.isNullOrEmpty()),
                    onClick = {
                        saving = true
                        scope.launch {
                            error = viewModel.editMessage(msg.id, content)
                            saving = false
                            if (error == null) editingMessage = null
                        }
                    },
                ) { Text(if (saving) "در حال ذخیره…" else "ذخیره تغییرات") }
            },
        )
    }

    // دیالوگ اقدامات پیام (پاسخ، سنجاق، ذخیره، واکنش سریع)
    actionSheetMessage?.let { msg ->
        AlertDialog(
            onDismissRequest = { actionSheetMessage = null },
            title = { Text("اقدام روی پیام", fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    if (msg.senderId == viewModel.currentUserId &&
                        (msg.sender?.role == "ADMIN" || msg.sender?.role == "MANAGER")
                    ) {
                        OutlinedButton(
                            onClick = {
                                actionSheetMessage = null
                                editingMessage = msg
                            },
                            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                        ) { Text("ویرایش پیام") }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                    ) {
                        QUICK_REACTIONS.forEach { emoji ->
                            Surface(
                                onClick = {
                                    actionSheetMessage = null
                                    viewModel.toggleReaction(msg.id, emoji)
                                },
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Text(emoji)
                                }
                            }
                        }
                    }
                    OutlinedButton(
                        onClick = {
                            actionSheetMessage = null
                            viewModel.startReply(msg)
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Filled.Reply, contentDescription = null)
                        Spacer(Modifier.size(8.dp))
                        Text("پاسخ به این پیام")
                    }
                    OutlinedButton(
                        onClick = {
                            actionSheetMessage = null
                            viewModel.togglePin(msg.id)
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(Icons.Filled.PushPin, contentDescription = null)
                        Spacer(Modifier.size(8.dp))
                        Text(if (msg.isPinned) "برداشتن سنجاق" else "سنجاق در بالای گفتگو")
                    }
                    OutlinedButton(
                        onClick = {
                            actionSheetMessage = null
                            viewModel.toggleBookmark(msg.id)
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Icon(
                            if (msg.isBookmarked) Icons.Filled.Bookmark else Icons.Filled.BookmarkBorder,
                            contentDescription = null,
                        )
                        Spacer(Modifier.size(8.dp))
                        Text(if (msg.isBookmarked) "حذف از ذخیره‌شده‌ها" else "ذخیره پیام")
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { actionSheetMessage = null }) { Text("بستن") }
            },
        )
    }

    // پیش‌نمایش تمام‌صفحهٔ تصویر پیوست
    zoomedImageFile?.let { file ->
        val bmp = remember(file.absolutePath) {
            runCatching { BitmapFactory.decodeFile(file.absolutePath) }.getOrNull()
        }
        AlertDialog(
            onDismissRequest = { zoomedImageFile = null },
            text = {
                if (bmp != null) {
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = "تصویر پیوست",
                        contentScale = ContentScale.Fit,
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(max = 420.dp)
                            .clip(RoundedCornerShape(12.dp)),
                    )
                } else {
                    Text("تصویر قابل نمایش نیست.")
                }
            },
            confirmButton = {
                TextButton(onClick = { zoomedImageFile = null }) { Text("بستن") }
            },
        )
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessageDto,
    isMe: Boolean,
    isDirect: Boolean,
    highlighted: Boolean,
    downloadedFiles: Map<String, File>,
    downloadingUrls: Set<String>,
    playingAudioUrl: String?,
    onRequestDownload: (url: String, fileName: String?) -> Unit,
    onZoomImage: (File) -> Unit,
    onToggleAudio: (url: String, fileName: String?) -> Unit,
    onOpenActions: () -> Unit,
    onTapReaction: (String) -> Unit,
) {
    val bubbleColor = if (isMe) {
        MaterialTheme.colorScheme.primary
    } else {
        MaterialTheme.colorScheme.surfaceContainerHigh
    }
    val textColor = if (isMe) {
        MaterialTheme.colorScheme.onPrimary
    } else {
        MaterialTheme.colorScheme.onSurface
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
    ) {
        if (!isMe) {
            Text(
                text = message.sender?.fullName?.ifBlank { "همکار" } ?: "همکار",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }

        Surface(
            shape = RoundedCornerShape(16.dp),
            color = bubbleColor,
            modifier = Modifier
                .widthIn(max = 310.dp)
                .then(
                    if (highlighted) Modifier.border(2.dp, MaterialTheme.colorScheme.tertiary, RoundedCornerShape(16.dp))
                    else Modifier,
                )
                .clickable(onClick = onOpenActions),
        ) {
            Column(
                modifier = Modifier.padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                // پیش‌نمایش پیام مرجع در پاسخ ساختاری
                message.replyTo?.let { rep ->
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (isMe) Color.White.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(Modifier.padding(horizontal = 8.dp, vertical = 6.dp)) {
                            Text(
                                text = "پاسخ به ${rep.sender?.fullName ?: "همکار"}",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = textColor,
                            )
                            Text(
                                text = rep.content.ifBlank { "پیوست" },
                                style = MaterialTheme.typography.bodySmall,
                                color = textColor.copy(alpha = 0.85f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                // پیوست‌ها (عکس، ویس، فایل، کارت ارجاع)
                message.attachments.orEmpty().forEach { att ->
                    AttachmentContent(
                        att = att,
                        isMe = isMe,
                        textColor = textColor,
                        downloadedFile = downloadedFiles[att.url],
                        isDownloading = att.url in downloadingUrls,
                        isPlayingAudio = playingAudioUrl == att.url,
                        onRequestDownload = { onRequestDownload(att.url, att.name) },
                        onZoomImage = onZoomImage,
                        onToggleAudio = { onToggleAudio(att.url, att.name) },
                    )
                }

                if (message.content.isNotBlank()) {
                    Text(
                        text = message.content,
                        style = MaterialTheme.typography.bodyMedium,
                        color = textColor,
                    )
                }

                // ردیف زمان و تیک واقعی تأیید سرور / خوانده‌شدن DM
                Row(
                    modifier = Modifier.align(Alignment.End),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    if (!message.editedAt.isNullOrBlank()) {
                        Text("ویرایش‌شده", style = MaterialTheme.typography.labelSmall, color = textColor)
                    }
                    val timeLabel = formatIsoTimeFa(message.createdAt)
                    if (timeLabel.isNotBlank()) {
                        Text(
                            text = timeLabel,
                            style = MaterialTheme.typography.labelSmall,
                            color = textColor.copy(alpha = 0.78f),
                        )
                    }
                    if (isMe) {
                        val dmRead = isDirect && (message.isRead || !message.readAt.isNullOrBlank())
                        Icon(
                            imageVector = if (dmRead) Icons.Filled.DoneAll else Icons.Filled.Check,
                            contentDescription = if (dmRead) "خوانده‌شده" else "ثبت‌شده در سرور",
                            tint = if (dmRead) Color(0xFF90CAF9) else textColor.copy(alpha = 0.8f),
                            modifier = Modifier.size(14.dp),
                        )
                    }
                }
            }
        }

        // واکنش‌های سرورمحور
        if (message.reactions.isNotEmpty()) {
            Row(
                modifier = Modifier.padding(top = 4.dp, start = 4.dp, end = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                message.reactions.forEach { reaction ->
                    Surface(
                        onClick = { onTapReaction(reaction.emoji) },
                        shape = RoundedCornerShape(12.dp),
                        color = if (reaction.reactedByMe) {
                            MaterialTheme.colorScheme.primaryContainer
                        } else {
                            MaterialTheme.colorScheme.surfaceContainer
                        },
                    ) {
                        Text(
                            text = "${reaction.emoji} ${faNum(reaction.count)}",
                            style = MaterialTheme.typography.labelSmall,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun AttachmentContent(
    att: ChatAttachmentDto,
    isMe: Boolean,
    textColor: Color,
    downloadedFile: File?,
    isDownloading: Boolean,
    isPlayingAudio: Boolean,
    onRequestDownload: () -> Unit,
    onZoomImage: (File) -> Unit,
    onToggleAudio: () -> Unit,
) {
    when (att.type) {
        "image" -> {
            LaunchedEffect(att.url) { onRequestDownload() }
            if (downloadedFile != null && downloadedFile.exists()) {
                val bmp = remember(downloadedFile.absolutePath) {
                    runCatching { BitmapFactory.decodeFile(downloadedFile.absolutePath) }.getOrNull()
                }
                if (bmp != null) {
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = att.name ?: "تصویر پیوست",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(170.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { onZoomImage(downloadedFile) },
                    )
                }
            } else {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (isMe) Color.White.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(96.dp)
                        .clickable(onClick = onRequestDownload),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        if (isDownloading) {
                            CircularProgressIndicator(modifier = Modifier.size(22.dp), strokeWidth = 2.dp, color = textColor)
                        } else {
                            Text("بارگذاری تصویر پیوست", color = textColor, style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }
        }
        "audio" -> {
            Surface(
                onClick = onToggleAudio,
                shape = RoundedCornerShape(10.dp),
                color = if (isMe) Color.White.copy(alpha = 0.16f) else MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 48.dp)
                        .padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (isDownloading) {
                        CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = textColor)
                    } else {
                        Icon(
                            imageVector = if (isPlayingAudio) Icons.Filled.Pause else Icons.Filled.PlayArrow,
                            contentDescription = if (isPlayingAudio) "توقف صوت" else "پخش صوت",
                            tint = textColor,
                        )
                    }
                    Column(Modifier.weight(1f)) {
                        Text(
                            text = if (isPlayingAudio) "در حال پخش یادداشت صوتی..." else "یادداشت صوتی کارگاهی",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = textColor,
                        )
                        att.duration?.takeIf { it.isNotBlank() }?.let { dur ->
                            Text(dur, style = MaterialTheme.typography.labelSmall, color = textColor.copy(alpha = 0.8f))
                        }
                    }
                }
            }
        }
        "reference" -> {
            val restricted = att.redacted == true || att.canOpen == false || att.url.isBlank()
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = if (isMe) Color.White.copy(alpha = 0.15f) else MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (restricted) {
                            Icon(Icons.Filled.Lock, contentDescription = null, modifier = Modifier.size(14.dp), tint = textColor)
                        }
                        Text(
                            text = att.code ?: "ارجاع",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = textColor,
                        )
                    }
                    Text(
                        text = att.name ?: "سند ارجاع‌شده",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.SemiBold,
                        color = textColor,
                    )
                    if (restricted) {
                        Text(
                            text = "بدون مجوز مشاهده سند",
                            style = MaterialTheme.typography.labelSmall,
                            color = textColor.copy(alpha = 0.8f),
                        )
                    } else {
                        val sub = listOfNotNull(att.subtitle, att.status, att.meta).joinToString(" • ")
                        if (sub.isNotBlank()) {
                            Text(
                                text = sub,
                                style = MaterialTheme.typography.labelSmall,
                                color = textColor.copy(alpha = 0.85f),
                            )
                        }
                    }
                }
            }
        }
        else -> {
            val context = LocalContext.current
            val scope = rememberCoroutineScope()
            val saveFile = rememberLauncherForActivityResult(
                ActivityResultContracts.CreateDocument("application/octet-stream"),
            ) { uri ->
                val source = downloadedFile
                if (uri != null && source != null) {
                    scope.launch {
                        val saved = withContext(Dispatchers.IO) {
                            runCatching {
                                source.inputStream().use { input ->
                                    requireNotNull(context.contentResolver.openOutputStream(uri)).use { input.copyTo(it) }
                                }
                            }.isSuccess
                        }
                        Toast.makeText(context, if (saved) "فایل ذخیره شد" else "ذخیره فایل ناموفق بود", Toast.LENGTH_SHORT).show()
                    }
                }
            }
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = if (isMe) Color.White.copy(alpha = 0.15f) else MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth().clickable(enabled = !isDownloading) {
                    if (downloadedFile == null) onRequestDownload()
                    else saveFile.launch(att.name ?: "attachment")
                },
            ) {
                val action = when {
                    isDownloading -> "در حال دریافت…"
                    downloadedFile != null -> "ذخیره در دستگاه"
                    else -> "دریافت فایل"
                }
                Text(
                    text = "📎 ${att.name ?: "فایل پیوست"} ${att.size.orEmpty()}\n$action",
                    style = MaterialTheme.typography.bodySmall,
                    color = textColor,
                    modifier = Modifier.padding(8.dp),
                )
            }
        }
    }
}

@Composable
private fun OutboxMessageBubble(
    item: ChatOutboxEntity,
    attachments: List<LocalChatAttachment>,
    onRetry: () -> Unit,
    onDiscard: () -> Unit,
) {
    val failed = item.status == ChatOutboxStatus.FAILED
    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.End,
    ) {
        Card(
            shape = RoundedCornerShape(16.dp),
            colors = CardDefaults.cardColors(
                containerColor = if (failed) {
                    MaterialTheme.colorScheme.errorContainer
                } else {
                    MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.7f)
                },
            ),
            modifier = Modifier.widthIn(max = 310.dp),
        ) {
            Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                if (!item.replyPreviewContent.isNullOrBlank()) {
                    Text(
                        text = "پاسخ به ${item.replyPreviewSender ?: "همکار"}: ${item.replyPreviewContent}",
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Text(text = item.content, style = MaterialTheme.typography.bodyMedium)
                if (attachments.isNotEmpty()) {
                    val imgCount = attachments.count { it.type == "image" }
                    val audioCount = attachments.count { it.type == "audio" }
                    val summary = buildList {
                        if (imgCount > 0) add("${faNum(imgCount)} عکس")
                        if (audioCount > 0) add("${faNum(audioCount)} ویس")
                        val other = attachments.size - imgCount - audioCount
                        if (other > 0) add("${faNum(other)} فایل")
                    }.joinToString(" + ")
                    Text(
                        text = "پیوست‌ها: $summary",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(
                        imageVector = if (failed) Icons.Filled.ErrorOutline else Icons.Filled.Schedule,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp),
                        tint = if (failed) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.tertiary,
                    )
                    Text(
                        text = if (failed) {
                            "ارسال ناموفق${item.lastError?.let { ": $it" }.orEmpty()}"
                        } else {
                            "در صف ارسال (در انتظار تأیید سرور)"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TextButton(onClick = onRetry) {
                        Icon(Icons.Filled.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.size(4.dp))
                        Text("تلاش مجدد")
                    }
                    TextButton(onClick = onDiscard) {
                        Icon(Icons.Filled.Delete, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.size(4.dp))
                        Text("حذف", color = MaterialTheme.colorScheme.error)
                    }
                }
            }
        }
    }
}

@Composable
private fun PendingAttachmentChip(
    attachment: LocalChatAttachment,
    onRemove: () -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (attachment.type == "image") {
                val bmp = remember(attachment.localPath) {
                    runCatching { BitmapFactory.decodeFile(attachment.localPath) }.getOrNull()
                }
                if (bmp != null) {
                    Image(
                        bitmap = bmp.asImageBitmap(),
                        contentDescription = attachment.name,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(34.dp)
                            .clip(RoundedCornerShape(8.dp)),
                    )
                } else {
                    Icon(Icons.Filled.Image, contentDescription = null, modifier = Modifier.size(20.dp))
                }
            } else if (attachment.type == "audio") {
                Icon(Icons.Filled.Mic, contentDescription = null, modifier = Modifier.size(20.dp))
            } else {
                Icon(Icons.Filled.AttachFile, contentDescription = null, modifier = Modifier.size(20.dp))
            }
            Column(Modifier.widthIn(max = 180.dp)) {
                Text(
                    text = when (attachment.type) {
                        "audio" -> "یادداشت صوتی"
                        "image" -> "عکس پیوست"
                        else -> attachment.name
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                )
                attachment.duration?.takeIf { it.isNotBlank() }?.let { dur ->
                    Text(dur, style = MaterialTheme.typography.labelSmall)
                }
            }
            IconButton(onClick = onRemove, modifier = Modifier.size(28.dp)) {
                Icon(Icons.Filled.Close, contentDescription = "حذف پیوست", modifier = Modifier.size(16.dp))
            }
        }
    }
}

internal fun formatIsoTimeFa(iso: String?): String {
    if (iso.isNullOrBlank()) return ""
    val tehranZone = java.time.ZoneId.of("Asia/Tehran")
    val formatted = runCatching {
        java.time.Instant.parse(iso.trim()).atZone(tehranZone)
    }.recoverCatching {
        java.time.OffsetDateTime.parse(iso.trim()).atZoneSameInstant(tehranZone)
    }.map { zdt ->
        String.format(java.util.Locale.US, "%02d:%02d", zdt.hour, zdt.minute)
    }.getOrNull()
    if (formatted != null) return faNum(formatted)
    val tIdx = iso.indexOf('T')
    if (tIdx < 0 || iso.length < tIdx + 6) return ""
    return faNum(iso.substring(tIdx + 1, tIdx + 6))
}
