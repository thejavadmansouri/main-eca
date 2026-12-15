package com.warehouseos.operator

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeOutboxDao
import com.warehouseos.operator.data.FakePhotoQueue
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.local.OutboxStatus
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.interceptor.AuthInterceptor
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.OutboxRepository
import com.warehouseos.operator.data.session.AuthEventBus
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.sync.SyncRequester
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.File
import java.nio.file.Files

class StabilizationStage3AddendumTest {

    private lateinit var server: MockWebServer
    private lateinit var store: SecureTokenStore
    private lateinit var eventBus: AuthEventBus
    private lateinit var client: OkHttpClient
    private lateinit var api: ApiService
    private lateinit var tempDir: File

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        isLenient = true
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        store = SecureTokenStore(FakeSharedPreferences())
        store.saveSession("station-jwt-1", AuthUser("station-1", "cnc", "ایستگاه CNC", "STAFF"))
        eventBus = AuthEventBus()
        client = OkHttpClient.Builder()
            .addInterceptor(AuthInterceptor(store, eventBus))
            .build()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
        tempDir = Files.createTempDirectory("kardo-stab3-addendum").toFile()
    }

    @After
    fun tearDown() {
        server.shutdown()
        tempDir.deleteRecursively()
    }

    // ════════════════════════════════════════════════════════════════════════
    // تکمیلی STAB-28 (مورد ۳): انقضای توکن اپراتور وسط شیفت روی اندروید
    // نباید باعث ارسال بی‌صدا به نام ایستگاه یا لاگ‌اوت تبلت شود.
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-28 Addendum expired kiosk operator token blocks workshop mutations without station fallback or logout`() = runBlocking {
        val repo = KioskOperatorRepository(api, store)
        server.enqueue(
            MockResponse().setResponseCode(201).setBody(
                """
                {
                  "operatorToken": "op-jwt-short",
                  "expiresAt": "2020-01-01T00:00:00.000Z",
                  "operator": {
                    "employeeId": "emp-ali",
                    "linkedUserId": "u-ali",
                    "personnelCode": "101",
                    "fullName": "علی برشکار",
                    "jobTitle": "اپراتور CNC"
                  }
                }
                """.trimIndent(),
            ),
        )
        assertTrue(repo.verifyPin("emp-ali", "2468") is ApiResult.Success)
        assertEquals(1, server.requestCount)

        // اکنون توکن منقضی است: ارسال عملیات نوشتنی کارگاه باید سمت کلاینت متوقف شود
        val emitted = async(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(250) { eventBus.events.first() }
        }
        val writeReq = Request.Builder()
            .url(server.url("/wood-industry/defects"))
            .post("""{"description":"تست"}""".toRequestBody("application/json".toMediaType()))
            .build()
        client.newCall(writeReq).execute().use { resp ->
            assertEquals(401, resp.code)
            val body = resp.body?.string().orEmpty()
            assertTrue("Expected OPERATOR_TOKEN_EXPIRED, got: $body", body.contains("OPERATOR_TOKEN_EXPIRED"))
        }

        // هیچ درخواستی به سرور نرسیده و تبلت همچنان لاگین است
        assertEquals("Expired workshop mutation must NOT silently reach server", 1, server.requestCount)
        assertNull("Expired kiosk token must NOT emit AuthEvent.Unauthorized", emitted.await())
        assertEquals("station-jwt-1", store.currentToken())
        assertTrue(repo.sessionState.value.isExpired)
    }

    // ════════════════════════════════════════════════════════════════════════
    // تکمیلی STAB-28 (مورد ۵): عملیات آفلاین اپراتور قبلی پس از تعویض به اپراتور
    // جدید نباید به نام اپراتور جدید ارسال شود.
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-28 Addendum offline outbox and chat outbox never attribute Operator A items to Operator B`() = runBlocking {
        val outboxDao = FakeOutboxDao()
        val photoQueue = FakePhotoQueue()
        val outboxRepo = OutboxRepository(outboxDao, api, photoQueue, store)

        val chatDao = FakeChatDao()
        val syncRequester = object : SyncRequester {
            override fun requestSync() = Unit
        }
        val chatRepo = ChatRepository(
            api = api,
            chatDao = chatDao,
            tokenProvider = store,
            syncRequester = syncRequester,
            files = FakeChatAttachmentFileAccess(File(tempDir, "cache")),
            json = json,
        )

        // ۱. اپراتور A (علی) پین می‌زند و آفلاین عملیات انبار و پیام چت ثبت می‌کند
        store.saveKioskOperatorToken("tok-ali", System.currentTimeMillis() + 3_600_000L, "emp-ali")
        val aliOpId = outboxRepo.enqueue("IN", "LOC-1", "ورود علی", "prod-1", 5, "عدد")
        assertEquals(1, outboxDao.all().size)

        // ۲. قبل از اتصال شبکه، اپراتور B (رضا) تبلت مشترک را تحویل می‌گیرد
        store.saveKioskOperatorToken("tok-reza", System.currentTimeMillis() + 3_600_000L, "emp-reza")

        // ۳. شبکه وصل می‌شود و سینک اجرا می‌شود: عملیات اپراتور A نباید با توکن اپراتور B ارسال شود!
        server.enqueue(MockResponse().setResponseCode(200).setBody("""{"results":[{"clientRequestId":"$aliOpId","status":"APPLIED"}]}"""))
        val syncedUnderReza = outboxRepo.sync()

        assertFalse("Sync must report pending items held for another operator", syncedUnderReza)
        assertEquals("Operator A's offline operation must NOT be sent while Operator B is active", 0, server.requestCount)
        assertEquals(OutboxStatus.PENDING, outboxDao.all().first { it.clientRequestId == aliOpId }.status)

        // ۴. اپراتور B عملیات خودش را صف می‌کند → فقط عملیات B با توکن B ارسال می‌شود، A همچنان محفوظ می‌ماند
        val rezaOpId = outboxRepo.enqueue("IN", "LOC-2", "ورود رضا", "prod-2", 3, "عدد")
        // جایگزینی پاسخ بالا با نتیجهٔ عملیات رضا
        val rezaServer = MockWebServer()
        rezaServer.start()
        try {
            val rezaClient = OkHttpClient.Builder().addInterceptor(AuthInterceptor(store, eventBus)).build()
            val rezaApi = Retrofit.Builder()
                .baseUrl(rezaServer.url("/"))
                .client(rezaClient)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(ApiService::class.java)
            val rezaOutboxRepo = OutboxRepository(outboxDao, rezaApi, photoQueue, store)

            rezaServer.enqueue(
                MockResponse().setResponseCode(200)
                    .setBody("""{"results":[{"clientRequestId":"$rezaOpId","status":"APPLIED"}]}"""),
            )
            val rezaSyncResult = rezaOutboxRepo.sync()
            assertFalse("Ali's row is still pending for Ali, so overall sync is not all-terminal", rezaSyncResult)
            assertEquals(1, rezaServer.requestCount)
            val sentByReza = rezaServer.takeRequest()
            assertEquals("tok-reza", sentByReza.getHeader("X-Operator-Token"))
            val bodyReza = sentByReza.body.readUtf8()
            assertTrue(bodyReza.contains(rezaOpId))
            assertFalse("Ali's op must NOT be included in Reza's batch", bodyReza.contains(aliOpId))
            assertTrue("Reza's synced op should be cleared from outbox", outboxDao.all().none { it.clientRequestId == rezaOpId })
            assertEquals(OutboxStatus.PENDING, outboxDao.all().first { it.clientRequestId == aliOpId }.status)

            // ۵. اپراتور A دوباره پین می‌زند → حالا عملیات A با توکن A ارسال و SYNCED می‌شود
            store.saveKioskOperatorToken("tok-ali-fresh", System.currentTimeMillis() + 3_600_000L, "emp-ali")
            rezaServer.enqueue(
                MockResponse().setResponseCode(200)
                    .setBody("""{"results":[{"clientRequestId":"$aliOpId","status":"APPLIED"}]}"""),
            )
            val aliSyncResult = rezaOutboxRepo.sync()
            assertTrue("Now Ali's row drains cleanly", aliSyncResult)
            val sentByAli = rezaServer.takeRequest()
            assertEquals("tok-ali-fresh", sentByAli.getHeader("X-Operator-Token"))
            assertTrue(sentByAli.body.readUtf8().contains(aliOpId))
            assertTrue("Ali's synced op should be cleared from outbox", outboxDao.all().none { it.clientRequestId == aliOpId })
        } finally {
            rezaServer.shutdown()
        }

        // ۶. همان ایزوله‌سازی برای صف آفلاین پیام‌رسان (ChatOutbox)
        store.saveKioskOperatorToken("tok-ali-2", System.currentTimeMillis() + 3_600_000L, "emp-ali")
        // سرور خاموش/پاسخ خطای شبکه برای باقی‌ماندن در صف آفلاین
        server.enqueue(MockResponse().setResponseCode(503))
        chatRepo.enqueueAndSend(channelId = "ch-1", recipientId = null, content = "پیام آفلاین علی")
        val chatReqsBeforeSwitch = server.requestCount

        // تعویض به اپراتور B و تلاش برای تخلیه صف
        store.saveKioskOperatorToken("tok-reza-2", System.currentTimeMillis() + 3_600_000L, "emp-reza")
        chatRepo.drainOutbox()
        assertEquals(
            "Operator A's queued chat message must NOT drain while Operator B is active",
            chatReqsBeforeSwitch,
            server.requestCount,
        )
    }
}
