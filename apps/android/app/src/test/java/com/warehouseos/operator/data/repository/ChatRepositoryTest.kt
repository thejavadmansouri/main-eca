package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeTokenProvider
import com.warehouseos.operator.data.local.ChatOutboxStatus
import com.warehouseos.operator.data.local.LocalChatAttachment
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.sync.SyncRequester
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.File
import java.nio.file.Files

/**
 * آزمون‌های واحد فاز ۳ برای صف آفلاین پیام‌رسان، ارسال ترکیبی عکس+ویس در یک پیام،
 * قطع و وصل شبکه با clientMessageId یکتا و ایزوله‌سازی تبلت مشترک بر اساس userId.
 */
class ChatRepositoryTest {

    private class CountingSyncRequester : SyncRequester {
        var requests = 0
        override fun requestSync() {
            requests++
        }
    }

    private lateinit var server: MockWebServer
    private lateinit var dao: FakeChatDao
    private lateinit var tokenProvider: FakeTokenProvider
    private lateinit var syncRequester: CountingSyncRequester
    private lateinit var tempRoot: File
    private lateinit var fileAccess: FakeChatAttachmentFileAccess
    private lateinit var repo: ChatRepository

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        isLenient = true
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
        dao = FakeChatDao()
        tokenProvider = FakeTokenProvider(initialUserId = "worker-1")
        syncRequester = CountingSyncRequester()
        tempRoot = Files.createTempDirectory("kardo-chat-test").toFile()
        fileAccess = FakeChatAttachmentFileAccess(File(tempRoot, "cache"))
        repo = ChatRepository(api, dao, tokenProvider, syncRequester, fileAccess, json)
    }

    @After
    fun tearDown() {
        server.shutdown()
        tempRoot.deleteRecursively()
    }

    private fun createTempAttachment(name: String, bytes: ByteArray): File =
        File(tempRoot, name).apply { writeBytes(bytes) }

    @Test
    fun `photo and voice in one message survive mid-upload network drop and send once with same clientMessageId`() =
        runTest {
            val photoFile = createTempAttachment("part.jpg", byteArrayOf(0xFF.toByte(), 0xD8.toByte(), 0xFF.toByte(), 1))
            val voiceFile = createTempAttachment("note.m4a", byteArrayOf(0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70))

            // ۱. عکس با موفقیت آپلود می‌شود، اما روی آپلود ویس شبکه قطع می‌شود
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"11111111-1111-4111-8111-111111111111","type":"image","url":"/notifications/messages/attachments/11111111-1111-4111-8111-111111111111","name":"part.jpg","size":"0.1 KB","mimeType":"image/jpeg"}""",
                ),
            )
            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))

            val clientMsgId = repo.enqueueAndSend(
                channelId = "group:ord-1",
                recipientId = null,
                content = "گزارش قطعه با عکس و ویس",
                attachments = listOf(
                    LocalChatAttachment(photoFile.absolutePath, "image", "part.jpg", "image/jpeg"),
                    LocalChatAttachment(voiceFile.absolutePath, "audio", "note.m4a", "audio/mp4", duration = "0:05"),
                ),
            )

            assertNotNull(clientMsgId)
            // پیام نباید حذف شده باشد؛ باید با وضعیت PENDING بماند و WorkManager را صدا بزند
            assertEquals(1, syncRequester.requests)
            val queued = dao.allOutbox().single()
            assertEquals(ChatOutboxStatus.PENDING, queued.status)
            val persistedAtts = repo.decodeAttachments(queued.localAttachmentsJson)
            // URL عکس آپلودشده ذخیره شده تا دوباره آپلود نشود
            assertEquals(
                "/notifications/messages/attachments/11111111-1111-4111-8111-111111111111",
                persistedAtts[0].uploadedUrl,
            )
            assertEquals(null, persistedAtts[1].uploadedUrl)

            // ۲. شبکه وصل می‌شود: فقط ویس آپلود و سپس پیام با هر دو پیوست و همان clientMessageId ارسال می‌شود
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"22222222-2222-4222-8222-222222222222","type":"audio","url":"/notifications/messages/attachments/22222222-2222-4222-8222-222222222222","name":"note.m4a","size":"0.1 KB","mimeType":"audio/mp4"}""",
                ),
            )
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"srv-msg-1","senderId":"worker-1","channelId":"group:ord-1","content":"گزارش قطعه با عکس و ویس","clientMessageId":"$clientMsgId"}""",
                ),
            )

            val reachedServer = repo.drainOutbox()
            assertTrue(reachedServer)
            assertTrue(dao.allOutbox().isEmpty())
            assertTrue(fileAccess.deletedPaths.contains(photoFile.absolutePath))
            assertTrue(fileAccess.deletedPaths.contains(voiceFile.absolutePath))

            // بررسی دقیق درخواست‌های HTTP: فقط ۱ آپلود عکس + ۲ تلاش ویس + ۱ POST پیام واحد
            val req1 = server.takeRequest() // upload photo
            val req2 = server.takeRequest() // failed voice upload
            val req3 = server.takeRequest() // retry voice upload (NO duplicate photo upload!)
            val req4 = server.takeRequest() // POST /notifications/messages
            assertEquals("/notifications/messages/attachments", req1.path)
            assertEquals("/notifications/messages/attachments", req2.path)
            assertEquals("/notifications/messages/attachments", req3.path)
            assertEquals("/notifications/messages", req4.path)
            val bodyStr = req4.body.readUtf8()
            assertTrue(bodyStr.contains(clientMsgId!!))
            assertTrue(bodyStr.contains("11111111-1111-4111-8111-111111111111"))
            assertTrue(bodyStr.contains("22222222-2222-4222-8222-222222222222"))
            assertTrue(bodyStr.contains("0:05"))
        }

    @Test
    fun `permanent 403 marks outbox FAILED honestly while transient 503 stays PENDING`() = runTest {
        server.enqueue(MockResponse().setResponseCode(503).setBody("""{"message":"سرور موقتاً در دسترس نیست"}"""))
        repo.enqueueAndSend(channelId = "workshop", recipientId = null, content = "تست ۵۰۳")

        val after503 = dao.allOutbox().single()
        assertEquals(ChatOutboxStatus.PENDING, after503.status)

        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"message":"عضو این گروه نیستید"}"""))
        val reached = repo.drainOutbox()
        assertTrue(reached)
        val after403 = dao.allOutbox().single()
        assertEquals(ChatOutboxStatus.FAILED, after403.status)
        assertEquals("عضو این گروه نیستید", after403.lastError)
    }

    @Test
    fun `shared tablet strictly isolates chat drafts and offline outbox per userId`() = runTest {
        repo.saveDraft("general", "پیش‌نویس کارگر ۱")
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        repo.enqueueAndSend(channelId = "workshop", recipientId = null, content = "پیام آفلاین کارگر ۱")

        assertEquals("پیش‌نویس کارگر ۱", repo.loadDraft("general"))
        assertEquals(1, repo.pendingOutboxCount.first())
        assertEquals(1, repo.observeOutbox("workshop").first().size)

        // تغییر حساب روی تبلت مشترک به worker-2
        tokenProvider.switchUser("worker-2")
        assertEquals("", repo.loadDraft("general"))
        assertEquals(0, repo.pendingOutboxCount.first())
        assertEquals(0, repo.observeOutbox("workshop").first().size)

        // تخلیه صف زیر حساب worker-2 نباید پیام worker-1 را ارسال کند
        assertTrue(repo.drainOutbox())
        assertEquals(1, dao.allOutbox().size)
        assertEquals("worker-1", dao.allOutbox().single().userId)
    }

    @Test
    fun `downloadAttachmentToCache fetches protected attachment once and stores per user`() = runTest {
        val attId = "33333333-3333-4333-8333-333333333333"
        val url = "/notifications/messages/attachments/$attId"
        server.enqueue(MockResponse().setBody("fake-jpeg-bytes"))

        val firstRes = repo.downloadAttachmentToCache(url, "pic.jpg")
        assertTrue(firstRes is ApiResult.Success)
        val file = (firstRes as ApiResult.Success).data
        assertTrue(file.exists())
        assertTrue(file.absolutePath.contains("worker-1"))
        assertEquals("fake-jpeg-bytes", file.readText())

        // بار دوم از کش همین کاربر خوانده می‌شود بدون درخواست شبکه اضافه
        val secondRes = repo.downloadAttachmentToCache(url, "pic.jpg")
        assertTrue(secondRes is ApiResult.Success)
        assertEquals(1, server.requestCount)

        // برای کاربر دیگر باید فایل جداگانه دانلود شود (عدم اشتراک کش بین کاربران)
        tokenProvider.switchUser("worker-2")
        server.enqueue(MockResponse().setResponseCode(403).setBody("""{"message":"مجوز ندارید"}"""))
        val deniedRes = repo.downloadAttachmentToCache(url, "pic.jpg")
        assertTrue(deniedRes is ApiResult.ServerError)
        assertFalse((deniedRes as ApiResult.ServerError).code == 200)
    }
}
