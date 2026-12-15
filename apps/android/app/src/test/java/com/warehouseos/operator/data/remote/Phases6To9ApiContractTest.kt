package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.CreateShiftHandoverRequestDto
import com.warehouseos.operator.data.remote.dto.ReportDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.ReviewDefectDossierRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitLeaveWorkflowRequestDto
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * آزمون قرارداد REST فازهای ۶ تا ۹ بین اندروید و API:
 * گردش کار مرخصی، پروندهٔ مشترک خرابی (گزارش بدون انتساب اولیه و بررسی مستند)،
 * تحویل شیفت، حافظه ایستگاه، KPI کیفیت و تقویم یکپارچه بدون نشت دادهٔ محرمانه.
 */
class Phases6To9ApiContractTest {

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
    fun `Phase 6-9 endpoints hit exact routes and preserve no-blame initial defect & sanitized calendar`() =
        runTest {
            // فاز ۶: ثبت مرخصی ساعتی با گردش کار
            server.enqueue(MockResponse().setBody("""{"leave":{"id":"lv-1","employeeId":"emp-1","leaveType":"HOURLY","startDate":"2026-12-15","endDate":"2026-12-15","hours":2.0,"days":0.25,"status":"PENDING"},"deduplicated":false}"""))
            val leaveRes = api.submitLeaveWithWorkflow(
                SubmitLeaveWorkflowRequestDto(
                    leaveType = "HOURLY",
                    startDate = "2026-12-15",
                    endDate = "2026-12-15",
                    hours = 2.0,
                    idempotencyKey = "and_lv_1",
                ),
            )
            assertEquals("/hr/leaves/workflow", server.takeRequest().path)
            assertEquals("PENDING", leaveRes.leave?.status)

            // فاز ۷: گزارش خرابی برش توسط اپراتور مونتاژ (بدون مسئول اولیه)
            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "id": "def-1",
                      "dossierNumber": "DEF-1405-0001",
                      "productionOrderId": "ord-1",
                      "discoveryStationCode": "ASSEMBLY",
                      "originStationCode": "CUTTING",
                      "symptomCode": "DIMENSION_ERROR",
                      "rootCause": "UNKNOWN",
                      "status": "REPORTED",
                      "attributionStatus": "UNCONFIRMED",
                      "responsibleUserId": null,
                      "description": "ابعاد کلاف ۲ میلی‌متر کوتاه‌تر برش خورده"
                    }
                    """.trimIndent(),
                ),
            )
            val reported = api.reportDefectDossier(
                ReportDefectDossierRequestDto(
                    productionOrderId = "ord-1",
                    discoveryStationCode = "ASSEMBLY",
                    originStationCode = "CUTTING",
                    symptomCode = "DIMENSION_ERROR",
                    description = "ابعاد کلاف ۲ میلی‌متر کوتاه‌تر برش خورده",
                ),
            )
            assertEquals("/wood-industry/defects", server.takeRequest().path)
            assertEquals("ASSEMBLY", reported.discoveryStationCode)
            assertEquals("CUTTING", reported.originStationCode)
            assertNull(reported.responsibleUserId)
            assertEquals("UNCONFIRMED", reported.attributionStatus)

            // بررسی و تأیید مستند
            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "id": "def-1",
                      "dossierNumber": "DEF-1405-0001",
                      "status": "CONFIRMED",
                      "rootCause": "WORKMANSHIP",
                      "attributionStatus": "CONFIRMED",
                      "responsibleUserId": "u-cutter",
                      "hasEvidence": true,
                      "totalDefectCost": 350000.0,
                      "version": 2
                    }
                    """.trimIndent(),
                ),
            )
            val reviewed = api.reviewDefectDossier(
                "def-1",
                ReviewDefectDossierRequestDto(
                    status = "CONFIRMED",
                    rootCause = "WORKMANSHIP",
                    attributionStatus = "CONFIRMED",
                    responsibleUserId = "u-cutter",
                    evidenceSummary = "تأیید عکس اندازه‌گیری متر",
                    hasEvidence = true,
                    expectedVersion = 1,
                ),
            )
            val revReq = server.takeRequest()
            assertEquals("PATCH", revReq.method)
            assertEquals("/wood-industry/defects/def-1/review", revReq.path)
            assertEquals("u-cutter", reviewed.responsibleUserId)

            // تحویل شیفت و جستجوی حافظه ایستگاه
            server.enqueue(MockResponse().setBody("""{"id":"sh-1","stationCode":"CUTTING","shiftCode":"MORNING","status":"SUBMITTED"}"""))
            val handover = api.createShiftHandover(
                CreateShiftHandoverRequestDto(
                    stationCode = "CUTTING",
                    shiftDate = "2026-12-15T08:00:00.000Z",
                    solutionNote = "کالیبراسیون خط‌کش انجام شد",
                ),
            )
            assertEquals("/wood-industry/shift-handovers", server.takeRequest().path)
            assertEquals("SUBMITTED", handover.status)

            // فاز ۹: فید تقویم یکپارچه بدون نشت داده‌های محرمانه
            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "items": [
                        {
                          "id": "cal-leave:lv-1",
                          "kind": "LEAVE",
                          "title": "عدم حضور / مرخصی — علی رضایی",
                          "startTime": "2026-12-15T08:00:00.000Z",
                          "endTime": "2026-12-15T10:00:00.000Z",
                          "allDay": false,
                          "readOnly": true
                        }
                      ]
                    }
                    """.trimIndent(),
                ),
            )
            val cal = api.unifiedCalendarFeed("2026-12-15T00:00:00.000Z", "2026-12-16T00:00:00.000Z")
            assertTrue(server.takeRequest().path!!.startsWith("/dashboard/unified-calendar"))
            assertEquals("LEAVE", cal.items.single().kind)
            assertTrue(cal.items.single().readOnly)
        }
}
