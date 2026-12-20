package com.warehouseos.operator

import com.warehouseos.operator.data.FakeAppSettings
import com.warehouseos.operator.data.FakeSessionCleanup
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.FakeWorkTaskWatcher
import com.warehouseos.operator.data.chat.ChatMediaCacheCleaner
import com.warehouseos.operator.data.local.WorkTaskDao
import com.warehouseos.operator.data.local.WorkTaskEntity
import com.warehouseos.operator.data.local.WorkTaskItemEntity
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.notifications.WorkTaskSocket
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ActiveKioskOperatorDto
import com.warehouseos.operator.data.remote.dto.VerifyKioskPinResponse
import com.warehouseos.operator.data.remote.interceptor.AuthInterceptor
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.session.AuthEvent
import com.warehouseos.operator.data.session.AuthEventBus
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.DefaultSessionCleanup
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.session.SessionCleanup
import com.warehouseos.operator.data.session.WorkAlertResetter
import com.warehouseos.operator.ui.screens.shifthome.ShiftHomeUiState
import com.warehouseos.operator.ui.screens.shifthome.ShiftHomeViewModel
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import java.util.concurrent.CountDownLatch
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.IOException
import java.util.concurrent.TimeUnit

class StabilizationStage3Test {

    private lateinit var server: MockWebServer
    private lateinit var store: SecureTokenStore
    private lateinit var eventBus: AuthEventBus
    private lateinit var interceptor: AuthInterceptor
    private lateinit var client: OkHttpClient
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
        store = SecureTokenStore(FakeSharedPreferences())
        store.saveSession("station-jwt-1", AuthUser("station-1", "cnc", "ایستگاه CNC", "STAFF"))
        eventBus = AuthEventBus()
        interceptor = AuthInterceptor(store, eventBus)
        client = OkHttpClient.Builder()
            .addInterceptor(interceptor)
            .build()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
    }

    @After
    fun tearDown() {
        runCatching { client.dispatcher.cancelAll() }
        runCatching { server.shutdown() }
        runCatching { client.dispatcher.executorService.shutdown() }
        runCatching { client.dispatcher.executorService.awaitTermination(2, TimeUnit.SECONDS) }
        runCatching { client.connectionPool.evictAll() }
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-27: 401 روی /auth/kiosk/verify-pin یا INVALID_OPERATOR_TOKEN نباید
    // کل تبلت را لاگ‌اوت کند؛ اما 401 واقعی نشست همچنان باید AuthEvent.Unauthorized بدهد.
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-27 401 on kiosk verify-pin must not emit Unauthorized and must preserve Persian error`() = runBlocking {
        store.saveKioskOperatorToken("stale-op-token", System.currentTimeMillis() + 60_000L)
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"error":"INVALID_KIOSK_PIN","message":"پین اپراتور اشتباه است."}"""),
        )

        val emitted = async(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(300) { eventBus.events.first() }
        }
        val repo = KioskOperatorRepository(api, store)
        val result = repo.verifyPin("emp-1", "9999")

        assertNull("401 on /auth/kiosk/verify-pin must NOT emit AuthEvent.Unauthorized", emitted.await())
        assertTrue(
            "Expected ServerError with Persian PIN message, got $result",
            result is ApiResult.ServerError && result.message.contains("پین اپراتور اشتباه است"),
        )

        val recorded = server.takeRequest()
        assertNull("Stale X-Operator-Token must not be sent on verify-pin", recorded.getHeader("X-Operator-Token"))
    }

    @Test
    fun `STAB-27 genuine 401 on protected endpoint still emits Unauthorized`() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"error":"SESSION_REPLACED","message":"نشست جایگزین شده است"}"""),
        )

        val emitted = async(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(500) { eventBus.events.first() }
        }
        client.newCall(Request.Builder().url(server.url("/auth/me")).build()).execute().use { resp ->
            assertEquals(401, resp.code)
        }
        assertEquals(AuthEvent.Unauthorized, emitted.await())
    }

    @Test
    fun `STAB-27 401 INVALID_OPERATOR_TOKEN clears kiosk operator without logging out station`() = runBlocking {
        val repo = KioskOperatorRepository(api, store)
        server.enqueue(
            MockResponse().setResponseCode(201).setBody(
                """
                {
                  "operatorToken": "op-jwt-expiring",
                  "expiresAt": "2030-01-01T00:00:00.000Z",
                  "operator": {
                    "employeeId": "emp-1",
                    "linkedUserId": "u-1",
                    "personnelCode": "1001",
                    "fullName": "رضا احمدی",
                    "jobTitle": "اپراتور برش"
                  }
                }
                """.trimIndent(),
            ),
        )
        assertTrue(repo.verifyPin("emp-1", "2468") is ApiResult.Success)
        assertNotNull(repo.activeOperator.value)

        server.enqueue(
            MockResponse()
                .setResponseCode(401)
                .setHeader("Content-Type", "application/json")
                .setBody("""{"error":"INVALID_OPERATOR_TOKEN","message":"توکن اپراتور ایستگاه منقضی یا نامعتبر است."}"""),
        )
        val emitted = async(start = CoroutineStart.UNDISPATCHED) {
            withTimeoutOrNull(300) { eventBus.events.first() }
        }
        client.newCall(Request.Builder().url(server.url("/wood-industry/defects")).build()).execute().use { resp ->
            assertEquals(401, resp.code)
        }

        assertNull("INVALID_OPERATOR_TOKEN must NOT log out station", emitted.await())
        assertEquals("station-jwt-1", store.currentToken())
        assertNull("Kiosk operator token must be cleared", store.currentOperatorToken())
        assertNull("Active operator StateFlow must be cleared immediately", repo.activeOperator.value)
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-29: تست واقعی WebSocket روی MockWebServer — بستن با کد 4003 از سمت سرور
    // باید در onClosing هر دو سوکت را متوقف کند و هیچ اتصال مجددی نزند.
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-29 EventsSocket and WorkTaskSocket stop reconnecting on real server-initiated 4003 close`() = runBlocking {
        val wsServer = MockWebServer()
        wsServer.start()
        try {
            val baseUrl = wsServer.url("/").toString().trimEnd('/')
            val settings = FakeAppSettings(baseUrl)
            val rawClient = OkHttpClient()

            // ۱. EventsSocket — سرور پس از اتصال بلافاصله با 4003 می‌بندد
            val eventsOpened = CountDownLatch(1)
            wsServer.enqueue(
                MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        eventsOpened.countDown()
                        webSocket.close(4003, "SESSION_REPLACED")
                    }
                }),
            )
            val eventsSocket = EventsSocket(
                tokenStore = store,
                settings = settings,
                chatRepository = null,
                notifier = null,
                json = json,
                okHttpClient = rawClient,
                initialReconnectMs = 50L,
            )
            eventsSocket.start()
            assertTrue("EventsSocket did not connect", eventsOpened.await(3, TimeUnit.SECONDS))
            delay(350)
            assertFalse("EventsSocket must stop running on 4003 close", eventsSocket.isRunning)
            assertFalse("EventsSocket connected flag must be false", eventsSocket.connected.value)
            assertEquals("EventsSocket must NOT reconnect after 4003", 1, wsServer.requestCount)
            eventsSocket.stop()

            // ۲. WorkTaskSocket — سرور پس از اتصال بلافاصله با 4003 می‌بندد
            val workOpened = CountDownLatch(1)
            wsServer.enqueue(
                MockResponse().withWebSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        workOpened.countDown()
                        webSocket.close(4003, "SESSION_REPLACED")
                    }
                }),
            )
            val workSocket = WorkTaskSocket(
                tokenStore = store,
                settings = settings,
                coordinator = null,
                repository = null,
                json = json,
                okHttpClient = rawClient,
                initialReconnectMs = 50L,
            )
            workSocket.start()
            assertTrue("WorkTaskSocket did not connect", workOpened.await(3, TimeUnit.SECONDS))
            delay(350)
            assertFalse("WorkTaskSocket must stop running on 4003 close", workSocket.isRunning)
            assertEquals("WorkTaskSocket must NOT reconnect after 4003", 2, wsServer.requestCount)
            workSocket.stop()
        } finally {
            wsServer.shutdown()
        }
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-30: لغو coroutine والد حین خروج نباید api.logout و پاک‌سازی نشست را قطع کند
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-30 AuthRepository logout completes server call and suspending IO cleanup even when caller scope is cancelled`() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setBodyDelay(150, TimeUnit.MILLISECONDS),
        )

        val watcher = FakeWorkTaskWatcher()
        val endedUserIds = mutableListOf<String?>()
        val suspendingCleanup = object : SessionCleanup {
            override suspend fun onSessionEnded(previousUserId: String?) {
                // شبیه‌سازی دقیق DefaultSessionCleanup که با Dispatchers.IO اجرا می‌شود
                withContext(Dispatchers.IO) {
                    delay(20)
                    endedUserIds += previousUserId
                }
            }
        }
        val repo = AuthRepository(api, store, watcher, suspendingCleanup)

        val parentJob = launch(Dispatchers.Default) {
            repo.logout()
        }
        delay(30)
        // شبیه‌سازی لغو فوری viewModelScope هنگام ناوبری به صفحه لاگین
        parentJob.cancel()
        delay(350)

        assertNull("Token must still be cleared despite parent cancellation", store.currentToken())
        assertEquals(
            "Suspending IO SessionCleanup.onSessionEnded must still complete despite parent cancellation",
            listOf("station-1"),
            endedUserIds,
        )
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-32: دیالوگ پین کیوسک نباید هنگام کلیک بسته شود و باید تا تأیید موفق باز بماند
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-32 kiosk PIN dialog stays open with error on failure and closes only on success`() {
        val openState = ShiftHomeUiState(isKioskDialogOpen = true, isVerifyingKioskPin = true)

        val failedServer = ShiftHomeViewModel.reduceKioskPinResult(
            openState,
            ApiResult.ServerError(403, "پین اپراتور اشتباه است."),
        )
        assertTrue("Dialog MUST remain open on PIN error", failedServer.isKioskDialogOpen)
        assertFalse(failedServer.isVerifyingKioskPin)
        assertEquals("پین اپراتور اشتباه است.", failedServer.kioskError)

        val failedNetwork = ShiftHomeViewModel.reduceKioskPinResult(
            openState,
            ApiResult.NetworkError(IOException("timeout")),
        )
        assertTrue("Dialog MUST remain open on network error", failedNetwork.isKioskDialogOpen)
        assertNotNull(failedNetwork.kioskError)

        val succeeded = ShiftHomeViewModel.reduceKioskPinResult(
            failedServer.copy(isVerifyingKioskPin = true),
            ApiResult.Success(
                VerifyKioskPinResponse(
                    operatorToken = "op-jwt",
                    expiresAt = "2030-01-01T00:00:00.000Z",
                    operator = ActiveKioskOperatorDto(
                        employeeId = "emp-1",
                        linkedUserId = "u-1",
                        personnelCode = "1001",
                        fullName = "رضا احمدی",
                    ),
                ),
            ),
        )
        assertFalse("Dialog MUST close on successful PIN verification", succeeded.isKioskDialogOpen)
        assertFalse(succeeded.isVerifyingKioskPin)
        assertNull(succeeded.kioskError)
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-31: تبدیل ارقام فارسی و عربی پین کیوسک به ASCII پیش از ارسال به API
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-31 KioskOperatorRepository normalizes Persian and Arabic digits to ASCII before verifyPin`() = runBlocking {
        val successBody = """
            {
              "operatorToken": "op-jwt-1",
              "expiresAt": "2030-01-01T00:00:00.000Z",
              "operator": {
                "employeeId": "emp-1",
                "linkedUserId": "u-1",
                "personnelCode": "1001",
                "fullName": "رضا احمدی",
                "jobTitle": "اپراتور برش"
              }
            }
        """.trimIndent()
        server.enqueue(MockResponse().setResponseCode(201).setBody(successBody))
        server.enqueue(MockResponse().setResponseCode(201).setBody(successBody))

        val repo = KioskOperatorRepository(api, store)
        val resFa = repo.verifyPin("emp-1", "۱۲۳۴")
        assertTrue(resFa is ApiResult.Success)
        val reqFa = server.takeRequest().body.readUtf8()
        assertTrue("Expected ASCII pin 1234 in payload, got: $reqFa", reqFa.contains(""""pin":"1234""""))

        val resAr = repo.verifyPin("emp-1", "٥٦٧٨")
        assertTrue(resAr is ApiResult.Success)
        val reqAr = server.takeRequest().body.readUtf8()
        assertTrue("Expected ASCII pin 5678 in payload, got: $reqAr", reqAr.contains(""""pin":"5678""""))
    }

    // ════════════════════════════════════════════════════════════════════════
    // STAB-33: DefaultSessionCleanup.onSessionEnded باید همزمان با خروج ۴۰۱،
    // activeOperator در حافظه، کش مدیا، کارهای محلی و alertها را پاک کند.
    // ════════════════════════════════════════════════════════════════════════
    @Test
    fun `STAB-33 DefaultSessionCleanup onSessionEnded clears KioskOperatorRepository activeOperator and caches`() = runBlocking {
        server.enqueue(
            MockResponse()
                .setResponseCode(201)
                .setBody(
                    """
                    {
                      "operatorToken": "op-jwt-active",
                      "expiresAt": "2030-01-01T00:00:00.000Z",
                      "operator": {
                        "employeeId": "emp-1",
                        "linkedUserId": "u-1",
                        "personnelCode": "1001",
                        "fullName": "رضا احمدی",
                        "jobTitle": "اپراتور برش"
                      }
                    }
                    """.trimIndent(),
                ),
        )

        val repo = KioskOperatorRepository(api, store)
        val res = repo.verifyPin("emp-1", "2468")
        assertTrue(res is ApiResult.Success)
        assertNotNull(repo.activeOperator.value)
        assertNotNull(store.currentOperatorToken())

        var alertsReset = false
        val clearedUsers = mutableListOf<String?>()
        val clearedTaskUsers = mutableListOf<String>()
        val fakeWorkTaskDao = object : WorkTaskDao {
            override fun observeAll(userId: String): Flow<List<WorkTaskEntity>> = emptyFlow()
            override fun observeTask(taskId: String, userId: String): Flow<WorkTaskEntity?> = emptyFlow()
            override fun observeItems(taskId: String, userId: String): Flow<List<WorkTaskItemEntity>> = emptyFlow()
            override suspend fun clearForUser(userId: String) { clearedTaskUsers += userId }
            override suspend fun clearItemsForUser(userId: String) = Unit
            override suspend fun deleteOrphanedItems() = Unit
            override suspend fun deleteItemsForTask(taskId: String, userId: String) = Unit
            override suspend fun upsertTasks(tasks: List<WorkTaskEntity>) = Unit
            override suspend fun upsertItems(items: List<WorkTaskItemEntity>) = Unit
            override suspend fun markItemDone(taskId: String, itemId: String, userId: String): Int = 0
            override suspend fun bumpTaskProgress(taskId: String, userId: String) = Unit
            override suspend fun clearAllForUser(userId: String) { clearedTaskUsers += userId }
        }
        val cleanup = DefaultSessionCleanup(
            alertResetter = object : WorkAlertResetter {
                override fun reset() { alertsReset = true }
            },
            workTaskDao = fakeWorkTaskDao,
            chatMediaCacheCleaner = object : ChatMediaCacheCleaner {
                override fun clearDownloadedCache(userId: String?) { clearedUsers += userId }
            },
            kioskOperatorCleaner = repo,
        )

        cleanup.onSessionEnded("station-1")

        assertTrue("Alert coordinator must be reset", alertsReset)
        assertEquals(listOf<String?>("station-1"), clearedUsers)
        assertEquals(listOf("station-1"), clearedTaskUsers)
        assertNull("Operator token must be cleared", store.currentOperatorToken())
        assertNull(
            "activeOperator StateFlow must be reset to null on SessionCleanup.onSessionEnded",
            repo.activeOperator.value,
        )
    }
}
