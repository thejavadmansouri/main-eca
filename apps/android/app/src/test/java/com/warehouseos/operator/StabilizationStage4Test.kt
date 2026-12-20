package com.warehouseos.operator

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.CreateShiftHandoverRequestDto
import com.warehouseos.operator.data.remote.dto.ReportDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.ReviewDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.StationMemorySearchResponseDto
import com.warehouseos.operator.data.remote.dto.SubmitAdvanceWorkflowRequestDto
import com.warehouseos.operator.data.remote.dto.WorkflowTemplateDto
import com.warehouseos.operator.data.remote.dto.WorkshopQualityKpisResponseDto
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.OfficeRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.repository.WorkshopOperationsRepository
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.sync.SyncRequester
import com.warehouseos.operator.di.NetworkModule
import com.warehouseos.operator.ui.components.JalaliDate
import com.warehouseos.operator.ui.screens.controlcenter.ControlCenterViewModel
import com.warehouseos.operator.ui.screens.hr.AdvanceRequestViewModel
import com.warehouseos.operator.ui.screens.hr.LeaveRequestViewModel
import com.warehouseos.operator.ui.screens.hr.formatMoneyToman
import com.warehouseos.operator.ui.screens.hr.formatRialAsToman
import com.warehouseos.operator.ui.screens.hr.formatToman
import com.warehouseos.operator.ui.screens.hr.rialToToman
import com.warehouseos.operator.ui.screens.hr.tomanToRial
import com.warehouseos.operator.ui.screens.office.OfficeKartablViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.encodeToString
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.After
import org.junit.Assert.assertArrayEquals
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
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/**
 * مجموعه آزمون‌های مرحلهٔ ۴ تثبیت کاردو (`STAB-34` تا `STAB-45`):
 * قراردادهای اندروید، تاریخ شمسی تحت لوکال فارسی، تبدیل صریح ریال↔تومان،
 * گردش کار HR و کارتابل، سریال‌سازی پیش‌فرض‌های JSON، حافظه ایستگاه، KPI کیفیت،
 * مخازن فاز ۶ تا ۹، جداکنندهٔ هزارگان، قالب‌های فرم پویا و دانلود اتمیک پیوست.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class StabilizationStage4Test {

    private lateinit var server: MockWebServer
    private lateinit var client: OkHttpClient
    private lateinit var api: ApiService
    private lateinit var tempDir: File
    private val json = NetworkModule.provideJson()

    @Before
    fun setUp() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        server = MockWebServer()
        server.start()
        client = OkHttpClient.Builder()
            .connectTimeout(5, TimeUnit.SECONDS)
            .readTimeout(5, TimeUnit.SECONDS)
            .build()
        api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .client(client)
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
        tempDir = Files.createTempDirectory("kardo-stab4").toFile()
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

    // ── STAB-34: JalaliDate.toIsoUtc() تحت Locale("fa", "IR") باید فقط ASCII تولید کند ──
    @Test
    fun `STAB-34 JalaliDate toIsoUtc produces strict ASCII ISO-8601 under Persian locale`() {
        val prev = Locale.getDefault()
        try {
            Locale.setDefault(Locale("fa", "IR"))
            val iso = JalaliDate(1405, 1, 1).toIsoUtc()
            assertEquals("2026-03-21T00:00:00.000Z", iso)
            assertTrue("ISO date must contain only ASCII characters: $iso", iso.all { it.code in 0x20..0x7E })
            assertEquals("۵٬۰۰۰٬۰۰۰ تومان", formatToman(5_000_000L))
        } finally {
            Locale.setDefault(prev)
        }
    }

    // ── STAB-35: تفکیک ریال دیتابیس و تومان نمایش/ورودی در مساعده ────────────────
    @Test
    fun `STAB-35 database Rial amount formats as Toman divided by 10 and submit converts Toman to Rial`() =
        runBlocking {
            assertEquals(5_000_000L, rialToToman(50_000_000.0))
            assertEquals(50_000_000.0, tomanToRial(5_000_000L), 0.001)
            assertEquals("۵٬۰۰۰٬۰۰۰ تومان", formatMoneyToman(50_000_000.0))
            assertEquals("۵٬۰۰۰٬۰۰۰ تومان", formatRialAsToman(50_000_000.0))

            // ثبت مساعده ۵٬۰۰۰٬۰۰۰ تومان از ViewModel باید ۵۰٬۰۰۰٬۰۰۰ ریال به سرور ارسال کند
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}""",
                ),
            )
            server.enqueue(MockResponse().setBody("""[]"""))
            val vm = AdvanceRequestViewModel(HrRepository(api))
            withTimeout(3_000) { vm.uiState.first { it.employee != null && !it.isLoading } }
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))

            server.enqueue(
                MockResponse().setBody(
                    """{"advance":{"id":"adv-1","employeeId":"emp-1","amount":50000000.0,"periodYear":1405,"periodMonth":1,"paymentMethod":"CARD","status":"PENDING"},"deduplicated":false}""",
                ),
            )
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}""",
                ),
            )
            server.enqueue(MockResponse().setBody("""[]"""))

            var callbackCalled = false
            vm.submitAdvance("5,000,000", 1405, 1, "CARD", "کمک هزینه") {
                callbackCalled = true
            }

            val submitReq = server.takeRequest(2, TimeUnit.SECONDS)
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.successMessage != null } }
            // انتظار اتمام refresh پس از ثبت تا هیچ کوروتینی هنگام tearDown فعال نماند
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }
            assertNotNull("Advance submit must reach server", submitReq)
            val body = submitReq!!.body.readUtf8()
            assertTrue("Expected 50,000,000 Rial in body, got: $body", body.contains("5.0E7") || body.contains("50000000"))
            assertTrue("onSubmitted callback must fire", callbackCalled)
        }

    // ── STAB-36: ثبت مرخصی و مساعده باید از مسیرهای workflow با idempotencyKey باشد ──
    @Test
    fun `STAB-36 LeaveRequestViewModel and AdvanceRequestViewModel submit via workflow endpoints with idempotencyKey`() =
        runBlocking {
            val prevLocale = Locale.getDefault()
            try {
                Locale.setDefault(Locale("fa", "IR"))

                // ۱) LeaveRequestViewModel باید POST /hr/leaves/workflow را با تاریخ ASCII و idempotencyKey صدا بزند
                server.enqueue(
                    MockResponse().setBody(
                        """{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}""",
                    ),
                )
                server.enqueue(MockResponse().setBody("""{"employeeId":"emp-1","year":1405,"totalEntitledDays":30.0,"remainingDays":28.0}"""))
                server.enqueue(MockResponse().setBody("""[]"""))
                val leaveVm = LeaveRequestViewModel(
                    hrRepository = HrRepository(api),
                    workshopRepository = WorkshopCollaborationRepository(api),
                )
                withTimeout(3_000) { leaveVm.uiState.first { it.employee != null && !it.isLoading } }
                repeat(3) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }

                server.enqueue(
                    MockResponse().setBody(
                        """{"leave":{"id":"lv-1","employeeId":"emp-1","leaveType":"HOURLY","startDate":"2026-03-21T00:00:00.000Z","endDate":"2026-03-21T00:00:00.000Z","hours":2.0,"status":"PENDING"},"deduplicated":false}""",
                    ),
                )
                server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
                server.enqueue(MockResponse().setBody("""{"employeeId":"emp-1","year":1405,"totalEntitledDays":30.0,"remainingDays":28.0}"""))
                server.enqueue(MockResponse().setBody("""[]"""))

                var leaveDone = false
                leaveVm.submitLeave(
                    leaveType = "HOURLY",
                    startDate = JalaliDate(1405, 1, 1),
                    endDate = JalaliDate(1405, 1, 1),
                    hours = 2,
                    reason = "مراجعه بانکی",
                ) { leaveDone = true }

                val leaveReq = server.takeRequest(2, TimeUnit.SECONDS)
                withTimeout(3_000) { leaveVm.uiState.first { !it.isSubmitting && it.successMessage != null } }
                assertNotNull(leaveReq)
                assertEquals("POST", leaveReq!!.method)
                assertEquals("/hr/leaves/workflow", leaveReq.path)
                val leaveBody = leaveReq.body.readUtf8()
                assertTrue("Leave submit must include idempotencyKey: $leaveBody", leaveBody.contains("idempotencyKey"))
                assertTrue("Leave submit must contain ASCII ISO startDate: $leaveBody", leaveBody.contains("2026-03-21T00:00:00.000Z"))
                assertTrue(leaveDone)
                repeat(3) { server.takeRequest(2, TimeUnit.SECONDS) }

                // ۲) AdvanceRequestViewModel باید POST /hr/advances/workflow را با idempotencyKey صدا بزند
                server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
                server.enqueue(MockResponse().setBody("""[]"""))
                val advVm = AdvanceRequestViewModel(HrRepository(api))
                withTimeout(3_000) { advVm.uiState.first { it.employee != null && !it.isLoading } }
                repeat(2) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }

                server.enqueue(
                    MockResponse().setBody(
                        """{"advance":{"id":"adv-2","employeeId":"emp-1","amount":20000000.0,"periodYear":1405,"periodMonth":2,"paymentMethod":"CARD","status":"PENDING"},"deduplicated":false}""",
                    ),
                )
                server.enqueue(MockResponse().setBody("""{"id":"u1","username":"worker","role":"STAFF","employee":{"id":"emp-1","firstName":"علی","lastName":"رضایی"}}"""))
                server.enqueue(MockResponse().setBody("""[]"""))

                advVm.submitAdvance("۲٬۰۰۰٬۰۰۰", 1405, 2, "CARD", "تست") {}
                val advReq = server.takeRequest(2, TimeUnit.SECONDS)
                withTimeout(3_000) { advVm.uiState.first { !it.isSubmitting && it.successMessage != null } }
                repeat(2) { assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) }
                withTimeout(3_000) { advVm.uiState.first { !it.isLoading } }
                assertNotNull(advReq)
                assertEquals("POST", advReq!!.method)
                assertEquals("/hr/advances/workflow", advReq.path)
                val advPayload = advReq.body.readUtf8()
                assertTrue("idempotencyKey must be included in workflow submit: $advPayload", advPayload.contains("idempotencyKey"))
                assertTrue("paymentMethod=CARD must be included: $advPayload", advPayload.contains("\"paymentMethod\":\"CARD\""))
            } finally {
                Locale.setDefault(prevLocale)
            }
        }

    // ── STAB-37: تصمیم مرخصی/مساعده در ControlCenter باید از مسیرهای decide و تفکیک پرداخت استفاده کند ──
    @Test
    fun `STAB-37 ControlCenterViewModel routes HR decisions through workflow decide and separates treasury payment`() =
        runBlocking {
            val emptyControlCenterJson = """{"summary":{},"qcItems":[],"pendingLeaves":[],"pendingAdvances":[]}"""
            server.enqueue(MockResponse().setBody(emptyControlCenterJson))
            val vm = ControlCenterViewModel(
                WorkshopCollaborationRepository(api),
                HrRepository(api),
            )
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS))

            // ۱) تصمیم مرخصی باید POST /hr/leaves/lv-9/decide را صدا بزند
            server.enqueue(
                MockResponse().setBody(
                    """{"leave":{"id":"lv-9","employeeId":"emp-1","status":"APPROVED"},"finalized":true}""",
                ),
            )
            server.enqueue(MockResponse().setBody(emptyControlCenterJson))
            vm.decideLeave("lv-9", approve = true, managerNotes = "موافقت شد")
            val leaveReq = server.takeRequest(2, TimeUnit.SECONDS)
            assertNotNull(leaveReq)
            assertEquals("POST", leaveReq!!.method)
            assertEquals("/hr/leaves/lv-9/decide", leaveReq.path)
            assertTrue(leaveReq.body.readUtf8().contains("APPROVE"))
            server.takeRequest(2, TimeUnit.SECONDS) // refresh

            // ۲) تصمیم مساعده باید POST /hr/advances/adv-9/decide را صدا بزند
            server.enqueue(
                MockResponse().setBody(
                    """{"advance":{"id":"adv-9","employeeId":"emp-1","status":"APPROVED"},"finalized":true}""",
                ),
            )
            server.enqueue(MockResponse().setBody(emptyControlCenterJson))
            vm.decideAdvance("adv-9", "APPROVED")
            val advReq = server.takeRequest(2, TimeUnit.SECONDS)
            assertNotNull(advReq)
            assertEquals("POST", advReq!!.method)
            assertEquals("/hr/advances/adv-9/decide", advReq.path)
            assertTrue(advReq.body.readUtf8().contains("APPROVE"))
            server.takeRequest(2, TimeUnit.SECONDS) // refresh

            // ۳) پرش مستقیم به PAID در decideAdvance باید سمت کلاینت مسدود شود
            val reqCountBeforeBlockedPaid = server.requestCount
            vm.decideAdvance("adv-9", "PAID")
            assertEquals(reqCountBeforeBlockedPaid, server.requestCount)
            assertNotNull(vm.uiState.value.error)

            // ۴) ثبت واریز خزانه باید از مسیر مستقل POST /hr/advances/adv-9/pay باشد
            server.enqueue(
                MockResponse().setBody(
                    """{"id":"adv-9","employeeId":"emp-1","amount":50000000.0,"status":"PAID","trackingCode":"TRK-77"}""",
                ),
            )
            server.enqueue(MockResponse().setBody(emptyControlCenterJson))
            vm.markAdvancePaid("adv-9", trackingCode = "TRK-77", managerNotes = "واریز پایا")
            val payReq = server.takeRequest(2, TimeUnit.SECONDS)
            assertNotNull(payReq)
            assertEquals("POST", payReq!!.method)
            assertEquals("/hr/advances/adv-9/pay", payReq.path)
            assertTrue(payReq.body.readUtf8().contains("TRK-77"))
            assertNotNull(server.takeRequest(2, TimeUnit.SECONDS)) // refresh
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.busyKey == null } }
            Unit
        }

    // ── STAB-38: shiftCode پیش‌فرض MORNING باید در JSON سریال شود ────────────────
    @Test
    fun `STAB-38 CreateShiftHandoverRequestDto encodes default shiftCode MORNING with NetworkModule Json`() {
        val dto = CreateShiftHandoverRequestDto(
            stationCode = "CUTTING",
            shiftDate = "2026-12-15T00:00:00.000Z",
            solutionNote = "کالیبراسیون تیغه انجام شد",
        )
        val encoded = json.encodeToString(dto)
        assertTrue(
            "Default shiftCode=\"MORNING\" must not be omitted by kotlinx.serialization: $encoded",
            encoded.contains("\"shiftCode\":\"MORNING\""),
        )
    }

    // ── STAB-39: پاسخ searchStationMemory فیلد occurredAt را از سرور برمی‌گرداند ──
    @Test
    fun `STAB-39 StationMemoryFeedItemDto deserializes occurredAt from server response`() {
        val serverPayload = """
            {
              "items": [
                {
                  "id": "mem-1",
                  "source": "MEMORY_NOTE",
                  "entryType": "EXPERIENCE",
                  "stationCode": "CUTTING",
                  "stationLabel": "برش ورق",
                  "title": "تنظیم گونیا",
                  "content": "قبل از برش MDF ۱۶ میل گونیا چک شود",
                  "occurredAt": "2026-12-15T10:30:00.000Z",
                  "downtimeMinutes": 15,
                  "tags": ["گونیا"],
                  "mediaUrls": [],
                  "isPinned": true,
                  "status": null
                }
              ],
              "total": 1
            }
        """.trimIndent()
        val parsed = json.decodeFromString(StationMemorySearchResponseDto.serializer(), serverPayload)
        val item = parsed.items.single()
        assertEquals("2026-12-15T10:30:00.000Z", item.occurredAt)
        assertEquals("2026-12-15T10:30:00.000Z", item.effectiveTimestamp)
        assertEquals("برش ورق", item.stationLabel)
        assertEquals(15, item.downtimeMinutes)
        assertTrue(item.isPinned)
    }

    // ── STAB-40: مدل کامل WorkshopQualityKpisResponseDto ────────────────────────
    @Test
    fun `STAB-40 WorkshopQualityKpisResponseDto deserializes full quality KPI payload`() {
        val fullPayload = """
            {
              "scope": {"from": "2026-11-15T00:00:00.000Z", "to": "2026-12-15T23:59:59.000Z"},
              "metrics": {
                "firstPassYield": {"key": "firstPassYield", "label": "قبولی بار اول", "numerator": 95, "denominator": 100, "rate": 95.0, "unit": "PERCENT", "availability": "OK", "evidence": [{"id":"d1","refCode":"DEF-1","summary":"خراش","at":"2026-12-10T10:00:00.000Z"}]},
                "confirmedDefectRate": {"key": "confirmedDefectRate", "label": "نرخ خرابی تاییدشده", "numerator": 5, "denominator": 100, "rate": 5.0, "unit": "PERCENT", "availability": "OK", "evidence": []},
                "reworkRate": {"key": "reworkRate", "label": "نرخ دوباره‌کاری", "numerator": 3, "denominator": 100, "rate": 3.0, "unit": "PERCENT", "availability": "OK", "evidence": []},
                "scrapRate": {"key": "scrapRate", "label": "نرخ ضایعات", "numerator": 2, "denominator": 100, "rate": 2.0, "unit": "PERCENT", "availability": "OK", "evidence": []},
                "totalDefectCost": {"key": "totalDefectCost", "label": "هزینه کل خرابی", "numerator": 12500000, "denominator": 5, "rate": 12500000, "unit": "RIAL", "availability": "OK", "evidence": []}
              },
              "byRootCause": [
                {"rootCause": "WORKMANSHIP", "label": "خطای اپراتوری", "count": 3, "confirmedCount": 2, "sharePercent": 60.0, "totalDefectCost": 8000000, "reworkMinutes": 45}
              ],
              "byStation": [
                {"stationCode": "CUTTING", "stationLabel": "برش ورق", "acceptedPieces": 100, "totalDefects": 5, "confirmedDefects": 3, "reworkCount": 2, "scrapCount": 1, "firstPassYieldRate": 95.0, "confirmedDefectRate": 3.0, "availability": "OK", "totalDefectCost": 12500000}
              ],
              "operatorScorecards": [
                {"userId": "u-1", "fullName": "علی برشکار", "acceptedPieces": 50, "confirmedResponsibleDefects": 1, "qualityScorePercent": 98.0, "availability": "OK", "evidence": []}
              ],
              "costSummary": {"materialScrapCost": 7000000, "reworkLaborCost": 4500000, "overheadCost": 1000000, "totalDefectCost": 12500000, "reworkMinutes": 45, "dossierCount": 5, "currency": "RIAL"}
            }
        """.trimIndent()
        val parsed = json.decodeFromString(WorkshopQualityKpisResponseDto.serializer(), fullPayload)
        assertEquals("2026-11-15T00:00:00.000Z", parsed.scope.from)
        assertEquals(95.0, parsed.metrics.firstPassYield.rate!!, 0.01)
        assertEquals("DEF-1", parsed.metrics.firstPassYield.evidence.single().refCode)
        assertEquals("WORKMANSHIP", parsed.byRootCause.single().rootCause)
        assertEquals("CUTTING", parsed.byStation.single().stationCode)
        assertEquals(98.0, parsed.operatorScorecards.single().qualityScorePercent!!, 0.01)
        assertEquals(12_500_000.0, parsed.costSummary.totalDefectCost, 0.01)
        assertEquals(45, parsed.costSummary.reworkMinutes)
    }

    // ── STAB-41: اتصال عملی مسیرهای فاز ۷ تا ۹ در WorkshopOperationsRepository ──
    @Test
    fun `STAB-41 WorkshopOperationsRepository wires all Phase 7-9 endpoints cleanly against MockWebServer`() =
        runBlocking {
            val repo = WorkshopOperationsRepository(api)

            server.enqueue(MockResponse().setBody("""{"id":"def-1","dossierNumber":"DEF-1405-0001","status":"REPORTED","attributionStatus":"UNCONFIRMED"}"""))
            val repRes = repo.reportDefectDossier(
                ReportDefectDossierRequestDto(
                    productionOrderId = "ord-1",
                    discoveryStationCode = "ASSEMBLY",
                    symptomCode = "DIMENSION_ERROR",
                    description = "اختلاف ۲ میلی‌متر",
                ),
            )
            assertTrue(repRes is ApiResult.Success)
            val repReq = server.takeRequest(2, TimeUnit.SECONDS)!!
            assertEquals("/wood-industry/defects", repReq.path)
            assertTrue(repReq.body.readUtf8().contains("\"severity\":\"MEDIUM\""))

            server.enqueue(MockResponse().setBody("""{"items":[{"id":"def-1","dossierNumber":"DEF-1405-0001"}],"total":1}"""))
            val listRes = repo.listDefectDossiers(discoveryStationCode = "ASSEMBLY")
            assertTrue(listRes is ApiResult.Success && listRes.data.total == 1)
            assertEquals("/wood-industry/defects?discoveryStationCode=ASSEMBLY", server.takeRequest(2, TimeUnit.SECONDS)!!.path)

            server.enqueue(MockResponse().setBody("""{"id":"def-1","status":"CONFIRMED","attributionStatus":"CONFIRMED","hasEvidence":true}"""))
            val revRes = repo.reviewDefectDossier(
                "def-1",
                ReviewDefectDossierRequestDto(
                    status = "CONFIRMED",
                    rootCause = "WORKMANSHIP",
                    attributionStatus = "CONFIRMED",
                    responsibleUserId = "u-1",
                    hasEvidence = true,
                ),
            )
            assertTrue(revRes is ApiResult.Success)
            assertEquals("/wood-industry/defects/def-1/review", server.takeRequest(2, TimeUnit.SECONDS)!!.path)

            server.enqueue(MockResponse().setBody("""{"id":"sh-1","stationCode":"CUTTING","shiftCode":"MORNING","status":"SUBMITTED"}"""))
            val shRes = repo.createShiftHandover(
                CreateShiftHandoverRequestDto(stationCode = "CUTTING", shiftDate = "2026-12-15T00:00:00.000Z"),
            )
            assertTrue(shRes is ApiResult.Success)
            val shReq = server.takeRequest(2, TimeUnit.SECONDS)!!
            assertEquals("/wood-industry/shift-handovers", shReq.path)
            assertTrue(shReq.body.readUtf8().contains("\"shiftCode\":\"MORNING\""))

            server.enqueue(MockResponse().setBody("""{"items":[{"id":"m1","occurredAt":"2026-12-15T10:00:00.000Z","title":"نکته"}],"total":1}"""))
            val memRes = repo.searchStationMemory(stationCode = "CUTTING", query = "تیغه")
            assertTrue(memRes is ApiResult.Success && memRes.data.items.single().effectiveTimestamp == "2026-12-15T10:00:00.000Z")
            server.takeRequest(2, TimeUnit.SECONDS)

            server.enqueue(MockResponse().setBody("""{"scope":{"from":"2026-12-01","to":"2026-12-15"},"costSummary":{"totalDefectCost":500000,"currency":"RIAL"}}"""))
            val kpiRes = repo.workshopQualityKpis(from = "2026-12-01", to = "2026-12-15")
            assertTrue(kpiRes is ApiResult.Success && kpiRes.data.costSummary.totalDefectCost == 500_000.0)
            server.takeRequest(2, TimeUnit.SECONDS)

            server.enqueue(MockResponse().setBody("""{"items":[{"id":"c1","kind":"LEAVE","title":"مرخصی"}]}"""))
            val calRes = repo.unifiedCalendarFeed(from = "2026-12-01", to = "2026-12-15")
            assertTrue(calRes is ApiResult.Success && calRes.data.items.size == 1)
            assertEquals(
                "/dashboard/unified-calendar?from=2026-12-01&to=2026-12-15",
                server.takeRequest(2, TimeUnit.SECONDS)!!.path,
            )
        }

    // ── STAB-42: paymentMethod پیش‌فرض CARD باید در JSON سریال شود ───────────────
    @Test
    fun `STAB-42 CreateSalaryAdvanceRequestDto and SubmitAdvanceWorkflowRequestDto encode default paymentMethod CARD`() {
        val legacyEncoded = json.encodeToString(
            CreateSalaryAdvanceRequestDto(
                employeeId = "emp-1",
                amount = 50_000_000.0,
                periodYear = 1405,
                periodMonth = 1,
                paymentMethod = "CARD",
            ),
        )
        assertTrue(
            "Default paymentMethod=\"CARD\" must not be omitted: $legacyEncoded",
            legacyEncoded.contains("\"paymentMethod\":\"CARD\""),
        )
        val wfEncoded = json.encodeToString(
            SubmitAdvanceWorkflowRequestDto(
                employeeId = "emp-1",
                amount = 50_000_000.0,
                periodYear = 1405,
                periodMonth = 1,
                paymentMethod = "CARD",
            ),
        )
        assertTrue(
            "Workflow default paymentMethod=\"CARD\" must not be omitted: $wfEncoded",
            wfEncoded.contains("\"paymentMethod\":\"CARD\""),
        )
    }

    // ── STAB-43: ویرگول هزارگان در ورودی عددی و مبالغ مالی ───────────────────────
    @Test
    fun `STAB-43 thousands comma separators parse as thousands rather than decimal points`() {
        assertEquals(5_000_000L, WorkshopLabelPrinter.parseMoneyAmount("5,000,000"))
        assertEquals(5_000_000L, WorkshopLabelPrinter.parseMoneyAmount("۵٬۰۰۰٬۰۰۰"))
        assertEquals(5_000L, WorkshopLabelPrinter.parseMoneyAmount("5,000"))
        assertEquals(5_000_000L, WorkshopLabelPrinter.parseMoneyAmount("5 000 000"))
        assertNull(WorkshopLabelPrinter.parseMoneyAmount("abc"))

        assertEquals(5_000_000.0, WorkshopLabelPrinter.parseNormalizedDouble("5,000,000")!!, 0.001)
        assertEquals(5_000_000.0, WorkshopLabelPrinter.parseNormalizedDouble("۵٬۰۰۰٬۰۰۰")!!, 0.001)
        assertEquals(5_000.0, WorkshopLabelPrinter.parseNormalizedDouble("5,000")!!, 0.001)
        assertEquals(1_250.5, WorkshopLabelPrinter.parseNormalizedDouble("1,250.5")!!, 0.001)
        assertEquals(12.5, WorkshopLabelPrinter.parseNormalizedDouble("12,5")!!, 0.001)
        assertEquals(12.5, WorkshopLabelPrinter.parseNormalizedDouble("۱۲٫۵")!!, 0.001)
    }

    // ── STAB-44: پشتیبانی fieldSchema و formData و بیش از ۲ قالب در کارتابل اداری ──
    @Test
    fun `STAB-44 OfficeKartabl loads all templates, validates required fieldSchema, and sends formData`() =
        runBlocking {
            val emptyKartabl = """{"pendingApprovals":[],"openReferrals":[],"myActiveRequests":[],"counts":{}}"""
            val templatesPayload = """
                {
                  "items": [
                    {"id":"t1","code":"T1","name":"قالب ۱"},
                    {"id":"t2","code":"T2","name":"قالب ۲"},
                    {"id":"t3","code":"T3","name":"خرید قطعه","fieldSchema":[
                      {"key":"item_name","label":"نام قطعه","type":"text","required":true},
                      {"key":"qty","label":"تعداد","type":"number","required":false}
                    ]},
                    {"id":"t4","code":"T4","name":"تعمیر دستگاه"}
                  ],
                  "canManage": false
                }
            """.trimIndent()
            val capturedBodies = CopyOnWriteArrayList<Pair<String, String>>()
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    val bodyStr = request.body.clone().readUtf8()
                    capturedBodies.add("${request.method} $path" to bodyStr)
                    return when {
                        path == "/office/kartabl" -> MockResponse().setBody(emptyKartabl)
                        path == "/office/templates" -> MockResponse().setBody(templatesPayload)
                        request.method == "POST" && path == "/office/requests" ->
                            MockResponse().setBody("""{"id":"r1","requestNumber":"REQ-1405-0001","title":"خرید تیغه","status":"PENDING"}""")
                        request.method == "POST" && path == "/office/requests/r-hr/decide" ->
                            MockResponse().setBody("""{"id":"r-hr","status":"APPROVED","version":2,"currentStepOrder":1,"hrSynced":true}""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            val vm = OfficeKartablViewModel(OfficeRepository(api))
            val initState = runCatching {
                withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.templates.size == 4 } }
            }.getOrElse { err ->
                throw AssertionError(
                    "Timed out waiting for templates=4; state=${vm.uiState.value}, requests=$capturedBodies",
                    err,
                )
            }
            assertEquals(4, initState.templates.size)

            // همه ۴ قالب باید لود شوند و fieldSchema پارس شده باشد
            assertEquals(4, vm.uiState.value.templates.size)
            val t3 = vm.uiState.value.templates.first { it.id == "t3" }
            assertEquals(2, t3.fields.size)
            assertTrue(t3.fields.first().required)

            // اگر فیلد اجباری خالی باشد، درخواست نباید ارسال شود
            val postCountBefore = capturedBodies.count { it.first == "POST /office/requests" }
            vm.submitNewRequest(
                templateId = "t3",
                title = "خرید تیغه",
                description = null,
                priority = "HIGH",
                formData = mapOf("qty" to "2"),
            ) {}
            assertEquals("Missing required fieldSchema must block submit", postCountBefore, capturedBodies.count { it.first == "POST /office/requests" })
            assertTrue(vm.uiState.value.statusBanner.orEmpty().contains("نام قطعه"))

            // با تکمیل فیلد اجباری، formData دقیقاً در بدنه JSON ارسال می‌شود
            var submitted = false
            vm.submitNewRequest(
                templateId = "t3",
                title = "خرید تیغه",
                description = "تیغه اصلی برش",
                priority = "HIGH",
                formData = mapOf("item_name" to "تیغه الماسه ۳۰۰", "qty" to "2"),
            ) { submitted = true }

            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.statusBanner.orEmpty().contains("REQ-1405-0001") } }
            val createBody = capturedBodies.last { it.first == "POST /office/requests" }.second
            assertTrue("formData must be serialized in request body: $createBody", createBody.contains("\"formData\""))
            assertTrue("item_name value must be serialized: $createBody", createBody.contains("تیغه الماسه ۳۰۰"))
            assertTrue(submitted)

            // بررسی پیام همگام‌سازی HR هنگام تصمیم در کارتابل (STAB-37)
            vm.decide("r-hr", "APPROVE", "موافقت شد", expectedVersion = 1)
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.statusBanner.orEmpty().contains("پرونده پرسنلی") } }
            assertTrue(capturedBodies.any { it.first == "POST /office/requests/r-hr/decide" })
            assertFalse(vm.uiState.value.isSyncWarning)
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }
            Unit
        }

    // ── STAB-37: نمایش هشدار صریح در صورت hrSynced=false روی درخواست HR نهایی‌شده ──
    @Test
    fun `STAB-37 OfficeKartablViewModel surfaces explicit warning when finalized HR decision returns hrSynced false`() =
        runBlocking {
            val kartablWithHrAdvance = """
                {
                  "pendingApprovals": [
                    {
                      "stepId": "st-hr-1",
                      "stepOrder": 1,
                      "stepTitle": "تأیید مدیر مالی",
                      "request": {
                        "id": "r-adv-nosync",
                        "requestNumber": "REQ-1405-0088",
                        "title": "درخواست مساعده — علی",
                        "category": "HR_ADVANCE",
                        "status": "PENDING",
                        "version": 1,
                        "sourceType": "salary_advance",
                        "sourceId": "adv-88"
                      }
                    }
                  ],
                  "openReferrals": [],
                  "myActiveRequests": [],
                  "counts": {"pendingApprovals": 1}
                }
            """.trimIndent()

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path == "/office/kartabl" -> MockResponse().setBody(kartablWithHrAdvance)
                        path == "/office/templates" -> MockResponse().setBody("""{"items":[],"canManage":false}""")
                        request.method == "POST" && path == "/office/requests/r-adv-nosync/decide" ->
                            MockResponse().setBody("""{"id":"r-adv-nosync","status":"APPROVED","version":2,"currentStepOrder":1,"hrSynced":false}""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            val vm = OfficeKartablViewModel(OfficeRepository(api))
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.pendingApprovals.size == 1 } }

            vm.decide("r-adv-nosync", "APPROVE", "تأیید شد", expectedVersion = 1)
            withTimeout(3_000) { vm.uiState.first { !it.isSubmitting && it.isSyncWarning } }
            assertTrue(vm.uiState.value.statusBanner.orEmpty().contains("همگام‌سازی خودکار"))
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }
            Unit
        }

    // ── STAB-45: دانلود پیوست چت در صورت قطع میانهٔ جریان نباید فایل ناقص در کش بگذارد ──
    @Test
    fun `STAB-45 interrupted chat attachment download leaves no partial file and valid download moves atomically`() =
        runBlocking {
            val store = SecureTokenStore(FakeSharedPreferences())
            store.saveSession("jwt-1", AuthUser("u-1", "worker", "کارگر", "STAFF"))
            val files = FakeChatAttachmentFileAccess(tempDir)
            val repo = ChatRepository(
                api = api,
                chatDao = FakeChatDao(),
                tokenProvider = store,
                syncRequester = object : SyncRequester {
                    override fun requestSync() = Unit
                },
                files = files,
                json = json,
            )

            // ۱) قطع جریان وسط دانلود: فایل ناقص نباید در مسیر نهایی یا .tmp باقی بماند
            val attachmentId = "11111111-1111-4111-8111-111111111111"
            val partialChunk = ByteArray(16 * 1024) { 0x42 }
            server.enqueue(
                MockResponse()
                    .setResponseCode(200)
                    .setHeader("Content-Length", (64 * 1024).toString())
                    .setBody(Buffer().write(partialChunk))
                    .setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY),
            )

            val failedRes = repo.downloadAttachmentToCache(
                attachmentUrl = "/notifications/messages/attachments/$attachmentId",
                fileNameHint = "photo.jpg",
            )
            assertTrue("Interrupted download must return NetworkError, got: $failedRes", failedRes is ApiResult.NetworkError)

            val target = files.downloadedFileFor("u-1", attachmentId, "jpg")
            assertFalse(
                "Corrupt partial attachment file must NOT remain in cache (size=${target.length()})",
                target.exists(),
            )
            val leftoverTmp = target.parentFile?.listFiles()?.filter { it.name.endsWith(".tmp") }.orEmpty()
            assertTrue("No temporary .tmp files should remain after failed download: $leftoverTmp", leftoverTmp.isEmpty())

            // ۲) دانلود کامل بعدی: انتقال اتمیک به مسیر نهایی با محتوای دقیق و بدون .tmp باقی‌مانده
            val goodBytes = "valid-jpeg-bytes-1234567890".toByteArray()
            server.enqueue(
                MockResponse()
                    .setResponseCode(200)
                    .setHeader("Content-Length", goodBytes.size.toString())
                    .setBody(Buffer().write(goodBytes)),
            )
            val okRes = repo.downloadAttachmentToCache(
                attachmentUrl = "/notifications/messages/attachments/$attachmentId",
                fileNameHint = "photo.jpg",
            )
            assertTrue("Retry download must succeed, got: $okRes", okRes is ApiResult.Success)
            val cached = (okRes as ApiResult.Success).data
            assertTrue(cached.exists())
            assertArrayEquals(goodBytes, cached.readBytes())
            val tmpAfterOk = cached.parentFile?.listFiles()?.filter { it.name.endsWith(".tmp") }.orEmpty()
            assertTrue("No .tmp file should remain after atomic move", tmpAfterOk.isEmpty())
        }
}
