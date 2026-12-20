package com.warehouseos.operator

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeOutboxDao
import com.warehouseos.operator.data.FakePhotoQueue
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.FakeWorkTaskWatcher
import com.warehouseos.operator.data.local.ChatOutboxEntity
import com.warehouseos.operator.data.local.ChatOutboxStatus
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.local.OutboxStatus
import com.warehouseos.operator.data.local.OutboxType
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateProductRequestBody
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.OutboxRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.repository.WorkshopOperationsRepository
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import com.warehouseos.operator.data.sync.SyncRequester
import com.warehouseos.operator.di.NetworkModule
import com.warehouseos.operator.ui.components.JalaliDate
import com.warehouseos.operator.ui.screens.hr.AdvanceRequestViewModel
import com.warehouseos.operator.ui.screens.hr.LeaveRequestViewModel
import com.warehouseos.operator.ui.screens.workshop.StationViewTab
import com.warehouseos.operator.ui.screens.workshop.WorkshopStationViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/**
 * آزمون‌های تکمیلی دوم مرحلهٔ ۳ و ۴:
 * ۱. بازبینی لحظه‌ای هویت و اعتبار اپراتور پیش از تک‌تک اقلام صف آفلاین در ChatRepository و OutboxRepository.
 * ۲. ماندگاری idempotencyKey مرخصی و مساعده پس از کشته شدن پردازش اندروید.
 * ۳. جلوگیری از اعمال پاسخ دیرهنگام ایستگاه قبلی در تعویض سریع ایستگاه WorkshopStationViewModel.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class StabilizationStage4Addendum2Test {

    private lateinit var server: MockWebServer
    private lateinit var client: OkHttpClient
    private lateinit var api: ApiService
    private lateinit var tempDir: File
    private val json = NetworkModule.provideJson()

    private class FakeHardwareSettings : WorkshopHardwareSettings {
        private var hostPort: String = ""
        private var directSocket: Boolean = false
        private var scale: String = ""
        override fun printerHostPort(): String = hostPort
        override fun setPrinterHostPort(value: String) { hostPort = value }
        override fun directSocketPrint(): Boolean = directSocket
        override fun setDirectSocketPrint(enabled: Boolean) { directSocket = enabled }
        override fun scaleEndpoint(): String = scale
        override fun setScaleEndpoint(value: String) { scale = value }
    }

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer()
        server.start()
        client = OkHttpClient.Builder()
            .retryOnConnectionFailure(false)
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(5, TimeUnit.SECONDS)
            .build()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
        tempDir = Files.createTempDirectory("kardo-stab4-addendum2").toFile()
    }

    @After
    fun tearDown() {
        runCatching { client.dispatcher.cancelAll() }
        runCatching { server.shutdown() }
        runCatching { client.dispatcher.executorService.shutdown() }
        runCatching { client.dispatcher.executorService.awaitTermination(2, TimeUnit.SECONDS) }
        runCatching { client.connectionPool.evictAll() }
        Dispatchers.resetMain()
        tempDir.deleteRecursively()
    }

    @Test
    fun `ChatRepository drainOutbox re-checks operator identity before EACH queued message and stops when operator switches mid-drain`(): Unit =
        runBlocking {
            val store = SecureTokenStore(FakeSharedPreferences())
            store.saveSession("jwt-station", AuthUser("u-station", "tablet1", "تبلت کارگاه", "STAFF"))
            store.saveKioskOperatorToken("tok-op-a", System.currentTimeMillis() + 3_600_000L, employeeId = "emp-a")

            val chatDao = FakeChatDao()
            chatDao.upsertOutbox(
                ChatOutboxEntity(
                    clientMessageId = "c-a-1",
                    userId = "u-station",
                    operatorEmployeeId = "emp-a",
                    conversationKey = "ch:general",
                    channelId = "general",
                    recipientId = null,
                    content = "پیام اول علی",
                    status = ChatOutboxStatus.PENDING,
                    createdAt = 1L,
                ),
            )
            chatDao.upsertOutbox(
                ChatOutboxEntity(
                    clientMessageId = "c-a-2",
                    userId = "u-station",
                    operatorEmployeeId = "emp-a",
                    conversationKey = "ch:general",
                    channelId = "general",
                    recipientId = null,
                    content = "پیام دوم علی",
                    status = ChatOutboxStatus.PENDING,
                    createdAt = 2L,
                ),
            )

            val sentClientIds = CopyOnWriteArrayList<String>()
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val body = request.body.readUtf8()
                    val cid = Regex(""""clientMessageId"\s*:\s*"([^"]+)"""").find(body)?.groupValues?.get(1).orEmpty()
                    sentClientIds += cid
                    if (cid == "c-a-1") {
                        store.saveKioskOperatorToken("tok-op-b", System.currentTimeMillis() + 3_600_000L, employeeId = "emp-b")
                    }
                    return MockResponse().setResponseCode(201).setBody("""{"id":"srv-$cid","content":"ok","createdAt":"2026-04-10T10:00:00Z"}""")
                }
            }

            val repo = ChatRepository(
                api = api,
                chatDao = chatDao,
                tokenProvider = store,
                syncRequester = object : SyncRequester { override fun requestSync() = Unit },
                files = FakeChatAttachmentFileAccess(tempDir),
                json = json,
            )

            repo.drainOutbox()

            assertEquals("Only c-a-1 may be sent before mid-drain switch", listOf("c-a-1"), sentClientIds.toList())
            val remaining = chatDao.getPendingOutbox("u-station")
            assertEquals(listOf("c-a-2"), remaining.map { it.clientMessageId })
            assertEquals(ChatOutboxStatus.PENDING, remaining.first().status)
        }

    @Test
    fun `OutboxRepository sync re-checks operator identity before EACH item and keeps remaining item PENDING on mid-drain switch`(): Unit =
        runBlocking {
            val store = SecureTokenStore(FakeSharedPreferences())
            store.saveSession("jwt-station", AuthUser("u-station", "tablet1", "تبلت کارگاه", "STAFF"))
            store.saveKioskOperatorToken("tok-op-a", System.currentTimeMillis() + 3_600_000L, employeeId = "emp-a")

            val outboxDao = FakeOutboxDao()
            outboxDao.insert(
                OutboxEntity(
                    clientRequestId = "req-a-1",
                    userId = "u-station",
                    operatorEmployeeId = "emp-a",
                    type = OutboxType.NEW_PRODUCT_REQUEST,
                    locationBarcode = "",
                    voiceText = null,
                    productId = null,
                    quantity = 0,
                    unit = null,
                    payload = json.encodeToString(CreateProductRequestBody(name = "پیچ ام‌دی‌اف ۱", clientRequestId = "req-a-1")),
                    status = OutboxStatus.PENDING,
                    createdAt = 1L,
                ),
            )
            outboxDao.insert(
                OutboxEntity(
                    clientRequestId = "req-a-2",
                    userId = "u-station",
                    operatorEmployeeId = "emp-a",
                    type = OutboxType.NEW_PRODUCT_REQUEST,
                    locationBarcode = "",
                    voiceText = null,
                    productId = null,
                    quantity = 0,
                    unit = null,
                    payload = json.encodeToString(CreateProductRequestBody(name = "پیچ ام‌دی‌اف ۲", clientRequestId = "req-a-2")),
                    status = OutboxStatus.PENDING,
                    createdAt = 2L,
                ),
            )

            val sentReqIds = CopyOnWriteArrayList<String>()
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val body = request.body.readUtf8()
                    val cid = Regex(""""clientRequestId"\s*:\s*"([^"]+)"""").find(body)?.groupValues?.get(1).orEmpty()
                    sentReqIds += cid
                    if (cid == "req-a-1") {
                        store.saveKioskOperatorToken("tok-op-b", System.currentTimeMillis() + 3_600_000L, employeeId = "emp-b")
                    }
                    return MockResponse().setResponseCode(201).setBody("""{"id":"pr-$cid","name":"ok","status":"PENDING"}""")
                }
            }

            val repo = OutboxRepository(
                dao = outboxDao,
                api = api,
                photos = FakePhotoQueue(),
                tokenProvider = store,
            )

            val allTerminal = repo.sync()

            assertFalse("sync() must report incomplete when item was held after mid-drain switch", allTerminal)
            assertEquals("Only req-a-1 may be sent before switch", listOf("req-a-1"), sentReqIds.toList())
            val remaining = outboxDao.all()
            assertEquals(listOf("req-a-2"), remaining.map { it.clientRequestId })
            assertEquals(OutboxStatus.PENDING, remaining.first().status)
        }

    @Test
    fun `WorkshopStationViewModel rapid station switch discards late slow EDGE responses and preserves CNC state`(): Unit =
        runBlocking {
            val prefs = FakeSharedPreferences()
            val store = SecureTokenStore(prefs)
            store.saveSession("jwt-staff", AuthUser("u1", "op1", "اپراتور برش", "STAFF"))

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.contains("/wood-industry/collaborations/operators") ->
                            MockResponse().setBody("""[]""")
                        path.contains("/wood-industry/workstations") ->
                            MockResponse().setBody(
                                """[
                                    {"id":"ws-saw","code":"SAW","name":"برش","isActive":true,"assignedUserId":"u1"},
                                    {"id":"ws-edge","code":"EDGE","name":"نوارکاری","isActive":true,"assignedUserId":"u2"},
                                    {"id":"ws-cnc","code":"CNC","name":"سی‌ان‌سی","isActive":true,"assignedUserId":"u3"}
                                ]""",
                            )
                        path.contains("/wood-industry/offcuts") ->
                            MockResponse().setBody("""[]""")
                        path.contains("/stations/SAW/queue") ->
                            MockResponse().setBody("""{"station":{"id":"ws-saw","code":"SAW","name":"برش"},"orders":[]}""")
                        path.contains("/stations/EDGE/queue") -> {
                            Thread.sleep(300)
                            MockResponse().setBody(
                                """{"station":{"id":"ws-edge","code":"EDGE","name":"نوارکاری"},"orders":[{"id":"ord-edge-stale","code":"EDGE-999","projectTitle":"سفارش کهنه نوارکاری"}]}""",
                            )
                        }
                        path.contains("/stations/CNC/queue") -> {
                            Thread.sleep(15)
                            MockResponse().setBody(
                                """{"station":{"id":"ws-cnc","code":"CNC","name":"سی‌ان‌سی"},"orders":[{"id":"ord-cnc-fresh","code":"CNC-101","projectTitle":"سفارش تازه سی‌ان‌سی"}]}""",
                            )
                        }
                        path.contains("/stations/EDGE/history") -> {
                            Thread.sleep(320)
                            MockResponse().setBody("""{"stationCode":"EDGE","total":1,"items":[{"id":"hist-edge-stale","orderId":"ord-edge-stale","orderCode":"EDGE-999","status":"COMPLETED"}]}""")
                        }
                        path.contains("/stations/CNC/history") -> {
                            Thread.sleep(15)
                            MockResponse().setBody("""{"stationCode":"CNC","total":1,"items":[{"id":"hist-cnc-fresh","orderId":"ord-cnc-fresh","orderCode":"CNC-101","status":"COMPLETED"}]}""")
                        }
                        path.contains("discoveryStationCode=EDGE") -> {
                            Thread.sleep(340)
                            MockResponse().setBody("""{"items":[{"id":"def-edge-stale","dossierNumber":"DEF-OLD","discoveryStationCode":"EDGE","description":"ایراد کهنه"}],"total":1}""")
                        }
                        path.contains("discoveryStationCode=CNC") -> {
                            Thread.sleep(15)
                            MockResponse().setBody("""{"items":[{"id":"def-cnc-fresh","dossierNumber":"DEF-CNC","discoveryStationCode":"CNC","description":"ایراد جدید"}],"total":1}""")
                        }
                        path.contains("stationCode=EDGE") && path.contains("station-memory") -> {
                            Thread.sleep(350)
                            MockResponse().setBody("""{"items":[{"id":"mem-edge-stale","entryType":"HANDOVER","stationCode":"EDGE","summary":"حافظه کهنه نوارکاری"}],"total":1}""")
                        }
                        path.contains("stationCode=CNC") && path.contains("station-memory") -> {
                            Thread.sleep(15)
                            MockResponse().setBody("""{"items":[{"id":"mem-cnc-fresh","entryType":"HANDOVER","stationCode":"CNC","summary":"حافظه تازه سی‌ان‌سی"}],"total":1}""")
                        }
                        else -> MockResponse().setBody("""{}""")
                    }
                }
            }

            val collabRepo = WorkshopCollaborationRepository(api)
            val opsRepo = WorkshopOperationsRepository(api)
            val chatRepo = ChatRepository(
                api = api,
                chatDao = FakeChatDao(),
                tokenProvider = store,
                syncRequester = object : SyncRequester { override fun requestSync() = Unit },
                files = FakeChatAttachmentFileAccess(tempDir),
                json = json,
            )
            val authRepo = AuthRepository(api, store, FakeWorkTaskWatcher())
            val vm = WorkshopStationViewModel(
                repository = collabRepo,
                operationsRepository = opsRepo,
                chatRepository = chatRepo,
                authRepository = authRepo,
                labelPrinter = WorkshopLabelPrinter(api, FakeHardwareSettings()),
            )
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.selectedStationCode == "SAW" } }

            vm.selectStationTab(StationViewTab.HISTORY)
            vm.selectStation("EDGE")
            delay(40)
            vm.selectStation("CNC")

            delay(550)

            val finalState = vm.uiState.value
            assertEquals("CNC", finalState.selectedStationCode)
            assertEquals(listOf("ord-cnc-fresh"), finalState.orders.map { it.id })
            assertEquals("CNC", finalState.stationHistory?.stationCode)
            assertEquals(listOf("def-cnc-fresh"), finalState.defectDossiers.map { it.id })
            assertEquals(listOf("mem-cnc-fresh"), finalState.stationMemory.map { it.id })
            assertTrue(finalState.defectDossiers.none { it.id == "def-edge-stale" })
        }

    @Test
    fun `AdvanceRequestViewModel persists idempotencyKey across process death after server commit before client response`(): Unit =
        runBlocking {
            val prefs = FakeSharedPreferences()
            val submittedKeys = CopyOnWriteArrayList<String>()
            var failFirstPost = true

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.startsWith("/users/me/profile") ->
                            MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}""")
                        path.startsWith("/hr/advances/workflow") && request.method == "POST" -> {
                            val body = request.body.readUtf8()
                            val obj = json.parseToJsonElement(body) as JsonObject
                            submittedKeys += obj["idempotencyKey"]?.jsonPrimitive?.contentOrNull.orEmpty()
                            if (failFirstPost) {
                                failFirstPost = false
                                // سرور درخواست را دریافت کرد اما پاسخ پیش از رسیدن به اپ قطع می‌شود (و سپس پردازش بسته می‌شود)
                                MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                            } else {
                                MockResponse().setBody("""{"advance":{"id":"adv-1","employeeId":"emp-1","amount":50000000.0,"periodYear":1405,"periodMonth":2,"paymentMethod":"CARD","status":"PENDING"},"deduplicated":true}""")
                            }
                        }
                        path.startsWith("/hr/advances") ->
                            MockResponse().setBody("""[]""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            // پردازش اول
            val vm1 = AdvanceRequestViewModel(HrRepository(api), prefs)
            withTimeout(3_000) { vm1.uiState.first { it.employee != null && !it.isLoading } }
            vm1.submitAdvance("5,000,000", 1405, 2, "CARD", "تست کشته شدن پردازش") {}
            withTimeout(3_000) { vm1.uiState.first { !it.isSubmitting && it.error != null } }
            assertEquals(1, submittedKeys.size)

            // شبیه‌سازی بسته‌شدن کامل پردازش و ساخت ViewModel جدید با همان EncryptedSharedPreferences
            val vm2 = AdvanceRequestViewModel(HrRepository(api), prefs)
            withTimeout(3_000) { vm2.uiState.first { it.employee != null && !it.isLoading } }
            var successCount = 0
            vm2.submitAdvance("5,000,000", 1405, 2, "CARD", "تست کشته شدن پردازش") { successCount++ }
            withTimeout(3_000) { vm2.uiState.first { !it.isSubmitting && it.successMessage != null } }

            assertEquals(1, successCount)
            assertEquals(2, submittedKeys.size)
            assertEquals(
                "Restarted AdvanceRequestViewModel MUST send the exact persisted idempotencyKey",
                submittedKeys[0],
                submittedKeys[1],
            )
            // پس از موفقیت قطعی، کلید قبلی پاک شده و ارسال بعدی کلید جدید می‌گیرد
            failFirstPost = false
            vm2.submitAdvance("5,000,000", 1405, 2, "CARD", "تست کشته شدن پردازش") { successCount++ }
            withTimeout(3_000) { vm2.uiState.first { !it.isSubmitting && submittedKeys.size == 3 } }
            assertTrue(submittedKeys[2].isNotBlank())
            assertTrue("New submission after success must get a fresh idempotencyKey", submittedKeys[2] != submittedKeys[1])
        }

    @Test
    fun `LeaveRequestViewModel persists idempotencyKey across process death after server commit before client response`(): Unit =
        runBlocking {
            val prefs = FakeSharedPreferences()
            val submittedKeys = CopyOnWriteArrayList<String>()
            var failFirstPost = true

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.startsWith("/users/me/profile") ->
                            MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}""")
                        path.startsWith("/hr/leaves/balance") ->
                            MockResponse().setBody("""{"usedDays":1,"remainingDays":25,"totalEntitledDays":26}""")
                        path.startsWith("/hr/leaves/workflow") && request.method == "POST" -> {
                            val body = request.body.readUtf8()
                            val obj = json.parseToJsonElement(body) as JsonObject
                            submittedKeys += obj["idempotencyKey"]?.jsonPrimitive?.contentOrNull.orEmpty()
                            if (failFirstPost) {
                                failFirstPost = false
                                MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST)
                            } else {
                                MockResponse().setBody("""{"leave":{"id":"lv-1","employeeId":"emp-1","leaveType":"DAILY","startDate":"2026-04-10T00:00:00.000Z","endDate":"2026-04-10T00:00:00.000Z","days":1.0,"status":"PENDING"},"deduplicated":true}""")
                            }
                        }
                        path.startsWith("/hr/leaves") ->
                            MockResponse().setBody("""[]""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            val start = JalaliDate(1405, 1, 21)
            val vm1 = LeaveRequestViewModel(HrRepository(api), WorkshopCollaborationRepository(api), prefs)
            withTimeout(3_000) { vm1.uiState.first { it.employee != null && !it.isLoading } }
            vm1.submitLeave("DAILY", start, start, 0, "کار شخصی") {}
            withTimeout(3_000) { vm1.uiState.first { !it.isSubmitting && it.error != null } }
            assertEquals(1, submittedKeys.size)

            // شبیه‌سازی کشته‌شدن پردازش اندروید و تلاش مجدد در پردازش جدید
            val vm2 = LeaveRequestViewModel(HrRepository(api), WorkshopCollaborationRepository(api), prefs)
            withTimeout(3_000) { vm2.uiState.first { it.employee != null && !it.isLoading } }
            var successCount = 0
            vm2.submitLeave("DAILY", start, start, 0, "کار شخصی") { successCount++ }
            withTimeout(3_000) { vm2.uiState.first { !it.isSubmitting && it.successMessage != null } }

            assertEquals(1, successCount)
            assertEquals(2, submittedKeys.size)
            assertEquals(
                "Restarted LeaveRequestViewModel MUST send the exact persisted idempotencyKey",
                submittedKeys[0],
                submittedKeys[1],
            )
            // بعد از تأیید موفقیت، کلید پاک شده و درخواست بعدی کلید تازه تولید می‌کند
            vm2.submitLeave("DAILY", start, start, 0, "کار شخصی") { successCount++ }
            withTimeout(3_000) { vm2.uiState.first { !it.isSubmitting && submittedKeys.size == 3 } }
            assertTrue(submittedKeys[2].isNotBlank())
            assertTrue("New submission after success must get a fresh idempotencyKey", submittedKeys[2] != submittedKeys[1])
        }
}
