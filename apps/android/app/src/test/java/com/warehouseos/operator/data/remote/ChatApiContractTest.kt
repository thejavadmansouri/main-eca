package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.CreateBulletinCommentRequestDto
import com.warehouseos.operator.data.remote.dto.SendChatMessageRequestDto
import com.warehouseos.operator.data.remote.dto.ToggleReactionRequestDto
import com.warehouseos.operator.data.remote.dto.UpdateMuteRequestDto
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * آزمون قرارداد REST پیام‌رسان و مرکز اعلان‌ها بین اندروید و API فاز ۲.
 */
class ChatApiContractTest {

    private lateinit var server: MockWebServer
    private lateinit var api: ApiService

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        isLenient = true
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `edit only sends content and parses the returned edit time`() = runTest {
        server.enqueue(MockResponse().setBody("""{"id":"m1","content":"new","editedAt":"2026-12-30T12:00:00Z"}"""))
        val result = api.editChatMessage("m1", mapOf("content" to "new"))
        val req = server.takeRequest()
        assertEquals("PATCH", req.method)
        assertEquals("/notifications/messages/m1", req.path)
        assertEquals("""{"content":"new"}""", req.body.readUtf8())
        assertEquals("2026-12-30T12:00:00Z", result.editedAt)
    }

    @Test
    fun `chatUnreadSummary deserializes muted channels, project groups and direct counts`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "totalUnread": 5,
                  "channels": [
                    {
                      "channelId": "group:g1",
                      "kind": "group",
                      "name": "سفارش WD-101",
                      "icon": "🏗️",
                      "unread": 2,
                      "isMuted": true,
                      "mutedUntil": "2099-12-31T23:59:59.000Z",
                      "lastMessage": {
                        "id": "m1",
                        "content": "برش تمام شد",
                        "createdAt": "2026-12-15T08:00:00.000Z",
                        "senderId": "u2",
                        "senderName": "علی",
                        "hasAttachments": true
                      }
                    }
                  ],
                  "direct": [
                    {"userId": "u3", "fullName": "مدیر", "unread": 3, "isMuted": false}
                  ],
                  "mutedConversations": [
                    {"conversationKey": "group:g1", "mutedUntil": "2099-12-31T23:59:59.000Z"}
                  ]
                }
                """.trimIndent(),
            ),
        )

        val summary = api.chatUnreadSummary()
        val req = server.takeRequest()
        assertEquals("/notifications/messages/unread", req.path)
        assertEquals(5, summary.totalUnread)
        assertEquals(1, summary.channels.size)
        assertTrue(summary.channels[0].isMuted)
        assertEquals("علی", summary.channels[0].lastMessage?.senderName)
        assertEquals(3, summary.direct[0].unread)
    }

    @Test
    fun `channelMessages parses structural replyTo, reactions, pins, bookmarks and redacted reference cards`() =
        runTest {
            server.enqueue(
                MockResponse().setBody(
                    """
                    [
                      {
                        "id": "m-2",
                        "senderId": "u2",
                        "channelId": "workshop",
                        "content": "قطعه بررسی شد",
                        "replyToId": "m-1",
                        "replyTo": {
                          "id": "m-1",
                          "content": "لطفاً چک شود",
                          "senderId": "u1",
                          "sender": {"id": "u1", "fullName": "مدیر"}
                        },
                        "attachments": [
                          {
                            "type": "reference",
                            "entityType": "customer",
                            "entityId": "c1",
                            "code": "پرونده",
                            "name": "ارجاع محدودشده",
                            "url": "",
                            "canOpen": false,
                            "redacted": true
                          }
                        ],
                        "reactions": [{"emoji": "👍", "count": 2, "reactedByMe": true}],
                        "isPinned": true,
                        "isBookmarked": true,
                        "createdAt": "2026-12-15T08:15:00.000Z"
                      }
                    ]
                    """.trimIndent(),
                ),
            )

            val list = api.channelMessages("workshop", limit = 50)
            val req = server.takeRequest()
            assertEquals("/notifications/messages/channel/workshop?limit=50", req.path)
            val msg = list.single()
            assertEquals("m-1", msg.replyTo?.id)
            assertEquals("مدیر", msg.replyTo?.sender?.fullName)
            assertTrue(msg.isPinned)
            assertTrue(msg.isBookmarked)
            assertEquals(2, msg.reactions.single().count)
            assertFalse(msg.attachments!!.single().canOpen ?: true)
            assertTrue(msg.attachments!!.single().redacted == true)
        }

    @Test
    fun `sendChatMessage, reaction, pin, mute and openOrderProjectChatGroup hit exact Phase 2 routes`() =
        runTest {
            server.enqueue(MockResponse().setBody("""{"id":"m-new","senderId":"u1","channelId":"workshop","content":"سلام","clientMessageId":"and_1"}"""))
            api.sendChatMessage(
                SendChatMessageRequestDto(
                    channelId = "workshop",
                    content = "سلام",
                    clientMessageId = "and_1",
                    replyToId = "11111111-1111-4111-8111-111111111111",
                ),
            )
            val sendReq = server.takeRequest()
            assertEquals("POST", sendReq.method)
            assertEquals("/notifications/messages", sendReq.path)

            server.enqueue(MockResponse().setBody("""{"messageId":"m-new","emoji":"🔥","action":"added","reactions":[]}"""))
            api.toggleMessageReaction("m-new", ToggleReactionRequestDto("🔥"))
            assertEquals("/notifications/messages/m-new/reactions", server.takeRequest().path)

            server.enqueue(MockResponse().setBody("""{"messageId":"m-new","conversationKey":"workshop","isPinned":true}"""))
            assertTrue(api.toggleMessagePin("m-new").isPinned)
            assertEquals("/notifications/messages/m-new/pin", server.takeRequest().path)

            server.enqueue(MockResponse().setBody("""{"conversationKey":"workshop","isMuted":true}"""))
            assertTrue(api.updateConversationMute(UpdateMuteRequestDto("workshop", muted = true)).isMuted)
            val muteReq = server.takeRequest()
            assertEquals("PATCH", muteReq.method)
            assertEquals("/notifications/messages/mute", muteReq.path)

            server.enqueue(MockResponse().setBody("""{"id":"grp-1","channelId":"group:grp-1","name":"سفارش WD-5","memberCount":3,"created":false}"""))
            val opened = api.openOrderProjectChatGroup("ord-5")
            val openReq = server.takeRequest()
            assertEquals("POST", openReq.method)
            assertEquals("/notifications/groups/by-order/ord-5/open", openReq.path)
            assertEquals("group:grp-1", opened.channelId)
        }

    @Test
    fun `Phase 4 bulletins list, detail, versioned ack, comment and retracted sync match API contract`() =
        runTest {
            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "items": [
                        {
                          "id": "bul-1",
                          "title": "برنامه شیفت جدید",
                          "message": "شروع شیفت ساعت ۸",
                          "type": "ANNOUNCEMENT",
                          "status": "PUBLISHED",
                          "currentVersion": 2,
                          "requiresAck": true,
                          "allowComments": true,
                          "isPinned": true,
                          "commentCount": 1,
                          "revisionCount": 2,
                          "createdBy": {"id": "mgr-1", "fullName": "مدیر تولید", "username": "mgr"},
                          "myState": {
                            "isRecipient": true,
                            "readVersion": 1,
                            "isReadCurrent": false,
                            "acknowledgedVersion": 1,
                            "isAckedCurrent": false,
                            "needsAck": true
                          }
                        }
                      ],
                      "total": 1,
                      "unreadCount": 1,
                      "pendingAckCount": 1,
                      "canManage": false,
                      "retractedIds": ["bul-old-retracted"]
                    }
                    """.trimIndent(),
                ),
            )
            val list = api.listBulletins(limit = 30, offset = 0)
            assertEquals("/notifications/bulletins?limit=30&offset=0", server.takeRequest().path)
            assertEquals(1, list.pendingAckCount)
            assertEquals(listOf("bul-old-retracted"), list.retractedIds)
            assertTrue(list.items.single().myState?.needsAck == true)

            server.enqueue(MockResponse().setBody("""{"acknowledged":true,"version":2,"acknowledgedAt":"2026-12-15T09:00:00.000Z"}"""))
            val ack = api.acknowledgeBulletin("bul-1")
            val ackReq = server.takeRequest()
            assertEquals("POST", ackReq.method)
            assertEquals("/notifications/bulletins/bul-1/ack", ackReq.path)
            assertEquals(2, ack.version)

            server.enqueue(MockResponse().setBody("""{"id":"c1","bulletinId":"bul-1","authorId":"u1","content":"بررسی شد","bulletinVersion":2}"""))
            val comment = api.addBulletinComment("bul-1", CreateBulletinCommentRequestDto("بررسی شد"))
            val cReq = server.takeRequest()
            assertEquals("POST", cReq.method)
            assertEquals("/notifications/bulletins/bul-1/comments", cReq.path)
            assertEquals(2, comment.bulletinVersion)

            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "id": "bul-old-retracted",
                      "title": "ابلاغ پس‌گرفته‌شده",
                      "message": "این ابلاغ توسط مدیریت پس گرفته شده است.",
                      "status": "RETRACTED",
                      "currentVersion": 3,
                      "isRetractedView": true,
                      "comments": []
                    }
                    """.trimIndent(),
                ),
            )
            val retractedDetail = api.getBulletinDetail("bul-old-retracted")
            assertEquals("/notifications/bulletins/bul-old-retracted", server.takeRequest().path)
            assertEquals("RETRACTED", retractedDetail.status)
            assertTrue(retractedDetail.isRetractedView)
            assertTrue(retractedDetail.comments.isEmpty())
        }
}
