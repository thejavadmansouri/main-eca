package com.warehouseos.operator.data.remote.dto

import kotlinx.serialization.Serializable

/** گزینه سبک پرسنل فعال از GET /users/options (برای شروع گفتگوی مستقیم). */
@Serializable
data class StaffOptionDto(
    val id: String,
    val username: String = "",
    val fullName: String = "",
    val role: String = "STAFF",
    val avatarAssetId: String? = null,
)

@Serializable
data class ChatSenderEmployeeDto(
    val jobTitle: String? = null,
)

@Serializable
data class ChatSenderDto(
    val id: String = "",
    val fullName: String = "",
    val username: String = "",
    val role: String = "STAFF",
    val avatarAssetId: String? = null,
    val employee: ChatSenderEmployeeDto? = null,
)

@Serializable
data class ChatReplySenderDto(
    val id: String = "",
    val fullName: String = "",
)

@Serializable
data class ChatReplySummaryDto(
    val id: String,
    val content: String = "",
    val senderId: String = "",
    val createdAt: String = "",
    val sender: ChatReplySenderDto? = null,
)

@Serializable
data class ChatAttachmentDto(
    val type: String, // image | file | audio | reference
    val url: String = "",
    val name: String? = null,
    val size: String? = null,
    val duration: String? = null,
    val entityType: String? = null,
    val entityId: String? = null,
    val code: String? = null,
    val subtitle: String? = null,
    val status: String? = null,
    val meta: String? = null,
    val canOpen: Boolean? = null,
    val redacted: Boolean? = null,
)

@Serializable
data class ChatReactionUserDto(
    val id: String = "",
    val fullName: String = "",
)

@Serializable
data class ChatReactionSummaryDto(
    val emoji: String,
    val count: Int = 0,
    val reactedByMe: Boolean = false,
    val users: List<ChatReactionUserDto> = emptyList(),
)

@Serializable
data class ChatMessageDto(
    val id: String,
    val senderId: String = "",
    val recipientId: String? = null,
    val channelId: String? = null,
    val content: String = "",
    val clientMessageId: String? = null,
    val replyToId: String? = null,
    val replyTo: ChatReplySummaryDto? = null,
    val attachments: List<ChatAttachmentDto>? = null,
    val isRead: Boolean = false,
    val readAt: String? = null,
    val createdAt: String = "",
    val editedAt: String? = null,
    val sender: ChatSenderDto? = null,
    val reactions: List<ChatReactionSummaryDto> = emptyList(),
    val isPinned: Boolean = false,
    val isBookmarked: Boolean = false,
    val conversationKey: String? = null,
)

@Serializable
data class SendChatAttachmentDto(
    val type: String,
    val url: String? = null,
    val name: String? = null,
    val size: String? = null,
    val duration: String? = null,
    val entityType: String? = null,
    val entityId: String? = null,
    val code: String? = null,
    val subtitle: String? = null,
    val status: String? = null,
    val meta: String? = null,
)

@Serializable
data class SendChatMessageRequestDto(
    val recipientId: String? = null,
    val channelId: String? = null,
    val content: String = "",
    val clientMessageId: String? = null,
    val replyToId: String? = null,
    val attachments: List<SendChatAttachmentDto>? = null,
)

@Serializable
data class UploadedChatAttachmentDto(
    val id: String,
    val type: String, // image | audio | file
    val url: String,
    val name: String = "",
    val size: String = "",
    val mimeType: String = "",
)

@Serializable
data class ChatLastMessageSummaryDto(
    val id: String,
    val content: String = "",
    val createdAt: String = "",
    val senderId: String = "",
    val senderName: String? = null,
    val hasAttachments: Boolean = false,
)

@Serializable
data class ChatChannelUnreadDto(
    val channelId: String,
    val kind: String = "default",
    val name: String = "",
    val icon: String = "💬",
    val description: String? = null,
    val unread: Int = 0,
    val isMuted: Boolean = false,
    val mutedUntil: String? = null,
    val lastMessage: ChatLastMessageSummaryDto? = null,
)

@Serializable
data class ChatDirectUnreadDto(
    val userId: String,
    val fullName: String = "",
    val username: String? = null,
    val role: String? = null,
    val unread: Int = 0,
    val isMuted: Boolean = false,
    val mutedUntil: String? = null,
)

@Serializable
data class ChatMutedConversationDto(
    val conversationKey: String,
    val mutedUntil: String = "",
)

@Serializable
data class ChatUnreadSummaryDto(
    val totalUnread: Int = 0,
    val channels: List<ChatChannelUnreadDto> = emptyList(),
    val direct: List<ChatDirectUnreadDto> = emptyList(),
    val mutedConversations: List<ChatMutedConversationDto> = emptyList(),
)

@Serializable
data class ChatGroupMemberDto(
    val id: String,
    val fullName: String = "",
    val username: String = "",
    val role: String = "STAFF",
    val avatarAssetId: String? = null,
)

@Serializable
data class ChatGroupDto(
    val id: String,
    val channelId: String,
    val name: String,
    val description: String? = null,
    val icon: String = "👥",
    val createdById: String = "",
    val productionOrderId: String? = null,
    val productionOrderCode: String? = null,
    val productionOrderStatus: String? = null,
    val isCreator: Boolean = false,
    val canManage: Boolean = false,
    val memberCount: Int = 0,
    val members: List<ChatGroupMemberDto> = emptyList(),
)

@Serializable
data class OpenOrderChatGroupResponseDto(
    val id: String,
    val channelId: String,
    val name: String,
    val memberCount: Int = 0,
    val created: Boolean = false,
)

@Serializable
data class ToggleReactionRequestDto(
    val emoji: String,
)

@Serializable
data class ToggleReactionResponseDto(
    val messageId: String,
    val emoji: String,
    val action: String = "added",
    val reactions: List<ChatReactionSummaryDto> = emptyList(),
)

@Serializable
data class TogglePinResponseDto(
    val messageId: String,
    val conversationKey: String = "",
    val isPinned: Boolean = false,
)

@Serializable
data class ChatPinnedItemDto(
    val id: String,
    val conversationKey: String = "",
    val pinnedAt: String = "",
    val pinnedBy: ChatReplySenderDto? = null,
    val message: ChatMessageDto,
)

@Serializable
data class ToggleBookmarkRequestDto(
    val note: String? = null,
)

@Serializable
data class ToggleBookmarkResponseDto(
    val messageId: String,
    val isBookmarked: Boolean = false,
)

@Serializable
data class ChatBookmarkItemDto(
    val id: String,
    val note: String? = null,
    val bookmarkedAt: String = "",
    val conversationKey: String = "",
    val message: ChatMessageDto,
)

@Serializable
data class ChatSearchResponseDto(
    val query: String = "",
    val total: Int = 0,
    val items: List<ChatMessageDto> = emptyList(),
)

@Serializable
data class UpdateMuteRequestDto(
    val conversationKey: String,
    val muted: Boolean? = null,
    val mutedUntil: String? = null,
)

@Serializable
data class UpdateMuteResponseDto(
    val conversationKey: String,
    val isMuted: Boolean = false,
    val mutedUntil: String? = null,
)

@Serializable
data class MarkChatReadResponseDto(
    val success: Boolean = true,
    val read: Int = 0,
    val readAt: String? = null,
)

// ── مرکز اعلان‌ها (StaffNotification) ─────────────────────────────────────

@Serializable
data class StaffNotificationDto(
    val id: String,
    val recipientId: String = "",
    val senderId: String? = null,
    val title: String = "",
    val message: String = "",
    val type: String = "INFO",
    val linkUrl: String? = null,
    val isRead: Boolean = false,
    val readAt: String? = null,
    val createdAt: String = "",
    val sender: ChatReplySenderDto? = null,
)

@Serializable
data class StaffNotificationsPagedResponseDto(
    val items: List<StaffNotificationDto> = emptyList(),
    val total: Int = 0,
    val unread: Int = 0,
    val totalAll: Int = 0,
    val limit: Int = 20,
    val offset: Int = 0,
)

@Serializable
data class UnreadNotificationCountDto(
    val count: Int = 0,
)

@Serializable
data class BatchUpdateCountDto(
    val count: Int = 0,
)

// ── تابلو ابلاغ‌های مرکزی، نسخه‌بندی و نظرات (فاز ۴) ────────────────────────

@Serializable
data class BulletinActorDto(
    val id: String = "",
    val fullName: String = "",
    val username: String = "",
    val role: String? = null,
)

@Serializable
data class BulletinMyStateDto(
    val isRecipient: Boolean = false,
    val readAt: String? = null,
    val readVersion: Int = 0,
    val isReadCurrent: Boolean = false,
    val acknowledgedAt: String? = null,
    val acknowledgedVersion: Int = 0,
    val isAckedCurrent: Boolean = false,
    val needsAck: Boolean = false,
)

@Serializable
data class BulletinItemDto(
    val id: String,
    val title: String = "",
    val message: String = "",
    val type: String = "ANNOUNCEMENT",
    val linkUrl: String? = null,
    val status: String = "PUBLISHED",
    val currentVersion: Int = 1,
    val audienceScope: String = "ALL",
    val requiresAck: Boolean = false,
    val allowComments: Boolean = true,
    val isPinned: Boolean = false,
    val retractedAt: String? = null,
    val retractReason: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    val createdBy: BulletinActorDto? = null,
    val commentCount: Int = 0,
    val revisionCount: Int = 1,
    val myState: BulletinMyStateDto? = null,
)

@Serializable
data class BulletinsListResponseDto(
    val items: List<BulletinItemDto> = emptyList(),
    val total: Int = 0,
    val unreadCount: Int = 0,
    val pendingAckCount: Int = 0,
    val canManage: Boolean = false,
    val retractedIds: List<String> = emptyList(),
    val limit: Int = 25,
    val offset: Int = 0,
)

@Serializable
data class BulletinCommentDto(
    val id: String,
    val bulletinId: String = "",
    val authorId: String = "",
    val content: String = "",
    val bulletinVersion: Int = 1,
    val createdAt: String = "",
    val author: BulletinActorDto? = null,
)

@Serializable
data class BulletinDetailDto(
    val id: String,
    val title: String = "",
    val message: String = "",
    val type: String = "ANNOUNCEMENT",
    val linkUrl: String? = null,
    val status: String = "PUBLISHED",
    val currentVersion: Int = 1,
    val requiresAck: Boolean = false,
    val allowComments: Boolean = true,
    val isPinned: Boolean = false,
    val isRetractedView: Boolean = false,
    val retractedAt: String? = null,
    val createdAt: String = "",
    val updatedAt: String = "",
    val createdBy: BulletinActorDto? = null,
    val myState: BulletinMyStateDto? = null,
    val comments: List<BulletinCommentDto> = emptyList(),
    val canManage: Boolean = false,
)

@Serializable
data class BulletinReadResponseDto(
    val read: Boolean = true,
    val version: Int = 1,
    val readAt: String? = null,
    val isRecipient: Boolean = true,
)

@Serializable
data class BulletinAckResponseDto(
    val acknowledged: Boolean = true,
    val version: Int = 1,
    val acknowledgedAt: String? = null,
)

@Serializable
data class CreateBulletinCommentRequestDto(
    val content: String,
)
