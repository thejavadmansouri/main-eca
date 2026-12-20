package com.warehouseos.operator

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.FakeWorkTaskWatcher
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.interceptor.AuthInterceptor
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.KioskOperatorRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.repository.WorkshopOperationsRepository
import com.warehouseos.operator.data.session.AuthEventBus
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
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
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
import java.io.File
import java.nio.file.Files
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/**
 * آزمون‌های تکمیلی STAB-28، STAB-36، STAB-41 و بازنشانی نشست کیوسک پس از کشته‌شدن پردازش اندروید.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class StabilizationStage4AddendumTest {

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
        tempDir = Files.createTempDirectory("kardo-stab4-addendum").toFile()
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

    private fun extractJsonString(body: String, key: String): String? {
        val obj = json.parseToJsonElement(body) as? JsonObject ?: return null
        return obj[key]?.jsonPrimitive?.contentOrNull
    }

    // ── تکمیلی STAB-36: حفظ idempotencyKey در تلاش مجدد مساعده پس از قطع شبکه قبل از دریافت پاسخ ──
    @Test
    fun `STAB-36 Addendum AdvanceRequestViewModel reuses exact same idempotencyKey after network drop on response`(): Unit =
        runBlocking {
            server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            val vm = AdvanceRequestViewModel(HrRepository(api))
            withTimeout(3_000) { vm.uiState.first { it.employee != null && !it.isLoading } }
            repeat(2) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }

            // تلاش ۱: سرور درخواست را دریافت می‌کند ولی ارتباط پیش از دریافت پاسخ قطع می‌شود
            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
            var submittedCount = 0
            vm.submitAdvance("5,000,000", 1405, 1, "CARD", "کمک هزینه") { submittedCount++ }
            val req1 = server.takeRequest(2, TimeUnit.SECONDS)!!
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.error != null } }
            val key1 = extractJsonString(req1.body.readUtf8(), "idempotencyKey")
            assertNotNull("Attempt 1 must carry idempotencyKey", key1)
            assertEquals(0, submittedCount)

            // تلاش ۲ (ارسال مجدد همان درخواست بدون تغییر): کلید یکتا باید دقیقاً یکسان باشد!
            server.enqueue(
                MockResponse().setBody(
                    """{"advance":{"id":"adv-1","employeeId":"emp-1","amount":50000000.0,"periodYear":1405,"periodMonth":1,"paymentMethod":"CARD","status":"PENDING"},"deduplicated":true}""",
                ),
            )
            server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
            server.enqueue(MockResponse().setBody("""[]"""))

            vm.submitAdvance("5,000,000", 1405, 1, "CARD", "کمک هزینه") { submittedCount++ }
            val req2 = server.takeRequest(2, TimeUnit.SECONDS)!!
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.successMessage != null } }
            repeat(2) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }

            val key2 = extractJsonString(req2.body.readUtf8(), "idempotencyKey")
            assertEquals("Retry of the same advance after network drop MUST reuse the exact same idempotencyKey", key1, key2)
            assertEquals(1, submittedCount)

            // پس از موفقیت، درخواست جدید بعدی باید کلید یکتای تازه بگیرد
            server.enqueue(
                MockResponse().setBody(
                    """{"advance":{"id":"adv-2","employeeId":"emp-1","amount":50000000.0,"periodYear":1405,"periodMonth":1,"paymentMethod":"CARD","status":"PENDING"},"deduplicated":false}""",
                ),
            )
            server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            vm.submitAdvance("5,000,000", 1405, 1, "CARD", "کمک هزینه") {}
            val req3 = server.takeRequest(2, TimeUnit.SECONDS)!!
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.successMessage != null } }
            repeat(2) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }
            val key3 = extractJsonString(req3.body.readUtf8(), "idempotencyKey")
            assertFalse("A genuinely new advance after a successful submit must get a fresh idempotencyKey", key1 == key3)
        }

    // ── تکمیلی STAB-36: حفظ idempotencyKey در تلاش مجدد مرخصی پس از قطع شبکه ────
    @Test
    fun `STAB-36 Addendum LeaveRequestViewModel reuses exact same idempotencyKey after network drop on response`(): Unit =
        runBlocking {
            server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
            server.enqueue(MockResponse().setBody("""{"employeeId":"emp-1","year":1405,"totalEntitledDays":30.0,"remainingDays":28.0}"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            val vm = LeaveRequestViewModel(
                hrRepository = HrRepository(api),
                workshopRepository = WorkshopCollaborationRepository(api),
            )
            withTimeout(3_000) { vm.uiState.first { it.employee != null && !it.isLoading } }
            repeat(3) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }

            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AFTER_REQUEST))
            vm.submitLeave("HOURLY", JalaliDate(1405, 1, 1), JalaliDate(1405, 1, 1), 2, "مراجعه بانکی") {}
            val req1 = server.takeRequest(2, TimeUnit.SECONDS)!!
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.error != null } }
            val key1 = extractJsonString(req1.body.readUtf8(), "idempotencyKey")
            assertNotNull(key1)

            server.enqueue(
                MockResponse().setBody(
                    """{"leave":{"id":"lv-1","employeeId":"emp-1","leaveType":"HOURLY","startDate":"2026-03-21T00:00:00.000Z","endDate":"2026-03-21T00:00:00.000Z","hours":2.0,"status":"PENDING"},"deduplicated":true}""",
                ),
            )
            server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
            server.enqueue(MockResponse().setBody("""{"employeeId":"emp-1","year":1405,"totalEntitledDays":30.0,"remainingDays":28.0}"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            vm.submitLeave("HOURLY", JalaliDate(1405, 1, 1), JalaliDate(1405, 1, 1), 2, "مراجعه بانکی") {}
            val req2 = server.takeRequest(2, TimeUnit.SECONDS)!!
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.successMessage != null } }
            repeat(3) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }

            val key2 = extractJsonString(req2.body.readUtf8(), "idempotencyKey")
            assertEquals("Retry of the same leave after network drop MUST reuse the exact same idempotencyKey", key1, key2)
        }

    // ── تکمیلی STAB-41: اتصال واقعی ثبت خرابی، تحویل شیفت و حافظه ایستگاه به WorkshopStationScreen + تست رفتاری کامل ──
    @Test
    fun `STAB-41 Addendum WorkshopStationScreen wires reportDefectDossier, submitShiftHandover, and station memory`() {
        val screenFile = File("src/main/java/com/warehouseos/operator/ui/screens/workshop/WorkshopStationScreen.kt")
        assertTrue("WorkshopStationScreen.kt must exist at ${screenFile.absolutePath}", screenFile.exists())
        val src = screenFile.readText()
        assertTrue("WorkshopStationScreen must wire viewModel.reportDefectDossier", src.contains("viewModel.reportDefectDossier"))
        assertTrue("WorkshopStationScreen must wire viewModel.submitShiftHandover", src.contains("viewModel.submitShiftHandover"))
        assertTrue("WorkshopStationScreen must wire viewModel.loadStationDefectsAndMemory", src.contains("viewModel.loadStationDefectsAndMemory"))
        assertTrue("WorkshopStationScreen must render stationMemory & defectDossiers", src.contains("state.stationMemory") && src.contains("state.defectDossiers"))
    }

    @Test
    fun `STAB-41 Addendum WorkshopStationViewModel end-to-end user actions for history memory, defect dossier, and shift handover`(): Unit =
        runBlocking {
            val requests = CopyOnWriteArrayList<Pair<String, String>>()
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    val body = request.body.clone().readUtf8()
                    requests.add("${request.method} $path" to body)
                    return when {
                        path == "/wood-industry/collaborations/operators" -> MockResponse().setBody("""[]""")
                        path == "/wood-industry/workstations" ->
                            MockResponse().setBody("""[{"code":"SAW","name":"برش ورق","isActive":true},{"code":"ASSM","name":"مونتاژ","isActive":true}]""")
                        path.startsWith("/wood-industry/stations/") && path.endsWith("/queue") ->
                            MockResponse().setBody("""{"stationCode":"SAW","orders":[]}""")
                        path.startsWith("/wood-industry/offcuts") -> MockResponse().setBody("""[]""")
                        path.startsWith("/wood-industry/stations/") && path.contains("/history") ->
                            MockResponse().setBody("""{"stationCode":"SAW","summary":{"totalOrders":0,"totalPassedPieces":0,"todayPieces":0,"defectEventsCount":0},"orders":[]}""")
                        request.method == "GET" && path.startsWith("/wood-industry/defects") ->
                            MockResponse().setBody("""{"items":[{"id":"def-0","dossierNumber":"DEF-1405-0001","productionOrderId":"ord-1","discoveryStationCode":"SAW","description":"لب‌پریدگی اولیه","attributionStatus":"UNCONFIRMED"}],"total":1}""")
                        request.method == "GET" && path.startsWith("/wood-industry/station-memory/search") ->
                            MockResponse().setBody("""{"items":[{"id":"mem-1","source":"SHIFT_HANDOVER","entryType":"SHIFT_HANDOVER","stationCode":"SAW","stationLabel":"برش ورق","title":"تحویل شیفت صبح","content":"گونیا تنظیم شد","occurredAt":"2026-12-15T08:00:00.000Z","downtimeMinutes":10}],"total":1}""")
                        request.method == "POST" && path == "/wood-industry/defects" ->
                            MockResponse().setBody("""{"id":"def-new","dossierNumber":"DEF-1405-0099","productionOrderId":"ord-1","discoveryStationCode":"SAW","originStationCode":"SAW","description":"اختلاف ۲ میلی‌متر عرض","status":"REPORTED","attributionStatus":"UNCONFIRMED"}""")
                        request.method == "POST" && path == "/wood-industry/shift-handovers" ->
                            MockResponse().setBody("""{"id":"sh-1","stationCode":"SAW","shiftDate":"2026-12-15T00:00:00.000Z","shiftCode":"MORNING","status":"SUBMITTED","downtimeMinutes":25}""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            val store = SecureTokenStore(FakeSharedPreferences())
            store.saveSession("jwt-1", AuthUser("u-1", "cutter", "علی برشکار", "STAFF"))
            val authRepo = AuthRepository(api, store, FakeWorkTaskWatcher())
            val chatRepo = ChatRepository(
                api = api,
                chatDao = FakeChatDao(),
                tokenProvider = store,
                syncRequester = object : SyncRequester { override fun requestSync() = Unit },
                files = FakeChatAttachmentFileAccess(tempDir),
                json = json,
            )
            val vm = WorkshopStationViewModel(
                repository = WorkshopCollaborationRepository(api),
                operationsRepository = WorkshopOperationsRepository(api),
                chatRepository = chatRepo,
                authRepository = authRepo,
                labelPrinter = WorkshopLabelPrinter(api, FakeHardwareSettings()),
            )
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.workstations.isNotEmpty() } }

            // ۱. کاربر تب «تاریخچه ایستگاه» را باز می‌کند → حافظه ایستگاه و پرونده‌های خرابی خودکار واکشی می‌شوند
            vm.selectStationTab(StationViewTab.HISTORY)
            withTimeout(3_000) {
                vm.uiState.first { it.stationMemory.isNotEmpty() && it.defectDossiers.isNotEmpty() }
            }
            assertEquals("2026-12-15T08:00:00.000Z", vm.uiState.value.stationMemory.single().effectiveTimestamp)
            assertEquals("DEF-1405-0001", vm.uiState.value.defectDossiers.single().dossierNumber)

            // ۲. کاربر از دیالوگ «پرونده خرابی» گزارش ثبت می‌کند → POST /wood-industry/defects و افزودن به لیست UI
            var defectDialogClosed = false
            vm.reportDefectDossier(
                productionOrderId = "ord-1",
                description = "اختلاف ۲ میلی‌متر عرض",
                symptomCode = "DIMENSION_ERROR",
                severity = "HIGH",
                originStationCode = "SAW",
                onReported = { defectDialogClosed = true },
            )
            withTimeout(3_000) {
                vm.uiState.first { it.busyKey == null && it.defectDossiers.any { d -> d.dossierNumber == "DEF-1405-0099" } }
            }
            assertTrue(defectDialogClosed)
            val defectPostBody = requests.last { it.first == "POST /wood-industry/defects" }.second
            assertTrue(defectPostBody.contains("\"discoveryStationCode\":\"SAW\""))
            assertTrue(defectPostBody.contains("\"severity\":\"HIGH\""))
            assertTrue(vm.uiState.value.successMessage.orEmpty().contains("DEF-1405-0099"))

            // ۳. کاربر از دیالوگ «تحویل شیفت» گزارش ثبت می‌کند → POST /wood-industry/shift-handovers با shiftCode و تاریخ ASCII
            var handoverDialogClosed = false
            vm.submitShiftHandover(
                shiftCode = "MORNING",
                wipSummary = "سفارش ۱۱۰۲ در مرحله برش",
                downtimeMinutes = 25,
                downtimeReason = "تعویض تیغه",
                issuesNote = "لقی خط‌کش",
                solutionNote = "کالیبره شد",
                onSubmitted = { handoverDialogClosed = true },
            )
            withTimeout(3_000) {
                vm.uiState.first { !it.isSubmittingHandover && it.successMessage.orEmpty().contains("تحویل شیفت") }
            }
            assertTrue(handoverDialogClosed)
            val handoverBody = requests.last { it.first == "POST /wood-industry/shift-handovers" }.second
            assertTrue("shiftCode must be serialized in wire payload: $handoverBody", handoverBody.contains("\"shiftCode\":\"MORNING\""))
            assertTrue("downtimeMinutes=25 must be serialized: $handoverBody", handoverBody.contains("\"downtimeMinutes\":25"))
            Unit
        }

    // ── تکمیلی نشست کیوسک: حفظ وضعیت الزام پین و جلوگیری از fallback بی‌صدا پس از بسته‌شدن پردازش اندروید ──
    @Test
    fun `Kiosk session survives process death for both valid token restore and expired token lock until re-PIN`(): Unit =
        runBlocking {
            val persistedPrefs = FakeSharedPreferences()

            // الف) حالت ۱: توکن اپراتور معتبر است → کشته‌شدن پردازش → پس از راه‌اندازی مجدد هویت اپراتور بازیابی می‌شود
            val store1 = SecureTokenStore(persistedPrefs)
            store1.saveSession("station-jwt-1", AuthUser("station-1", "cnc", "ایستگاه CNC", "STAFF"))
            val bus1 = AuthEventBus()
            val client1 = OkHttpClient.Builder().addInterceptor(AuthInterceptor(store1, bus1)).build()
            val api1 = Retrofit.Builder()
                .baseUrl(server.url("/"))
                .client(client1)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(ApiService::class.java)
            val repo1 = KioskOperatorRepository(api1, store1)

            server.enqueue(
                MockResponse().setResponseCode(201).setBody(
                    """
                    {
                      "operatorToken": "op-jwt-valid-1h",
                      "expiresAt": "2099-01-01T00:00:00.000Z",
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
            assertTrue(repo1.verifyPin("emp-ali", "1234") is ApiResult.Success)
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))

            // ری‌استارت با توکن هنوز معتبر
            val storeValidRestart = SecureTokenStore(persistedPrefs)
            val busValidRestart = AuthEventBus()
            val clientValidRestart = OkHttpClient.Builder().addInterceptor(AuthInterceptor(storeValidRestart, busValidRestart)).build()
            val apiValidRestart = Retrofit.Builder()
                .baseUrl(server.url("/"))
                .client(clientValidRestart)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(ApiService::class.java)
            val repoValidRestart = KioskOperatorRepository(apiValidRestart, storeValidRestart)

            assertFalse(storeValidRestart.isOperatorTokenExpired())
            assertEquals("emp-ali", repoValidRestart.activeOperator.value?.employeeId)
            server.enqueue(MockResponse().setResponseCode(201).setBody("""{"id":"def-ok"}"""))
            clientValidRestart.newCall(
                Request.Builder()
                    .url(server.url("/wood-industry/defects"))
                    .post("""{"description":"ثبت معتبر پس از ری‌استارت"}""".toRequestBody("application/json".toMediaType()))
                    .build(),
            ).execute().use { assertEquals(201, it.code) }
            val sentAfterValidRestart = server.takeRequest(2, TimeUnit.SECONDS)!!
            assertEquals("op-jwt-valid-1h", sentAfterValidRestart.getHeader("X-Operator-Token"))
            assertEquals("1", sentAfterValidRestart.getHeader("X-Kiosk-Operator-Required"))

            // ب) حالت ۲: توکن اپراتور منقضی می‌شود (یا در مدت بسته‌بودن برنامه منقضی بوده) → کشته‌شدن و راه‌اندازی مجدد پردازش
            storeValidRestart.saveKioskOperatorToken(
                token = "op-jwt-expired-on-restart",
                expiresAtMs = System.currentTimeMillis() - 60_000L,
                employeeId = "emp-ali",
                operator = repoValidRestart.activeOperator.value,
            )

            // ── شبیه‌سازی کشته‌شدن کامل پردازش اندروید و راه‌اندازی مجدد روی همان EncryptedSharedPreferences ──
            val store2 = SecureTokenStore(persistedPrefs)
            val bus2 = AuthEventBus()
            val client2 = OkHttpClient.Builder().addInterceptor(AuthInterceptor(store2, bus2)).build()
            val api2 = Retrofit.Builder()
                .baseUrl(server.url("/"))
                .client(client2)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(ApiService::class.java)
            val repo2 = KioskOperatorRepository(api2, store2)

            assertTrue(
                "After process restart with expired kiosk operator token, store must keep operatorSessionExpired=true",
                store2.isOperatorTokenExpired(),
            )
            assertTrue(
                "After process restart, KioskOperatorRepository must expose isExpired=true immediately for re-PIN prompt",
                repo2.sessionState.value.isExpired,
            )
            assertEquals("emp-ali", repo2.sessionState.value.expiredOperator?.employeeId)
            assertEquals("علی برشکار", repo2.sessionState.value.expiredOperator?.fullName)

            // عملیات کارگاهی پس از ری‌استارت نباید بی‌صدا به نام ایستگاه به سرور برود و نباید تبلت را لاگ‌اوت کند
            val emitted = async(start = CoroutineStart.UNDISPATCHED) {
                withTimeoutOrNull(250) { bus2.events.first() }
            }
            val reqBefore = server.requestCount
            val writeReq = Request.Builder()
                .url(server.url("/wood-industry/defects"))
                .post("""{"description":"تست پس از ری‌استارت"}""".toRequestBody("application/json".toMediaType()))
                .build()
            client2.newCall(writeReq).execute().use { resp ->
                assertEquals(401, resp.code)
                assertTrue(resp.body?.string().orEmpty().contains("OPERATOR_TOKEN_EXPIRED"))
            }
            assertEquals("Expired workshop mutation after restart must NOT reach server under station identity", reqBefore, server.requestCount)
            assertNull("Expired operator after restart must NOT log out station tablet", emitted.await())
            assertEquals("station-jwt-1", store2.currentToken())

            // ج) تمدید پین در پردازش دوم قفل را باز می‌کند و عملیات دوباره با هویت اپراتور ارسال می‌شود
            server.enqueue(
                MockResponse().setResponseCode(201).setBody(
                    """
                    {
                      "operatorToken": "op-jwt-renewed",
                      "expiresAt": "2099-01-01T00:00:00.000Z",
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
            assertTrue(repo2.verifyPin("emp-ali", "1234") is ApiResult.Success)
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))
            assertFalse(store2.isOperatorTokenExpired())
            assertFalse(repo2.sessionState.value.isExpired)

            server.enqueue(MockResponse().setResponseCode(201).setBody("""{"id":"def-renewed"}"""))
            client2.newCall(writeReq).execute().use { assertEquals(201, it.code) }
            val sentRenewed = server.takeRequest(2, TimeUnit.SECONDS)!!
            assertEquals("op-jwt-renewed", sentRenewed.getHeader("X-Operator-Token"))
        }
}
