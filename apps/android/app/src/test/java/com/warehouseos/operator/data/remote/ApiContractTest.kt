package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.ConsumeVeneerRequest
import com.warehouseos.operator.data.remote.dto.CountVoiceRequest
import com.warehouseos.operator.data.remote.dto.CreateLeaveRequestDto
import com.warehouseos.operator.data.remote.dto.CreatePaintBatchRequest
import com.warehouseos.operator.data.remote.dto.CreateSalaryAdvanceRequestDto
import com.warehouseos.operator.data.remote.dto.LoginRequest
import com.warehouseos.operator.data.remote.dto.StationBatchRejectedPieceDto
import com.warehouseos.operator.data.remote.dto.StationBatchReviewRequest
import com.warehouseos.operator.data.remote.dto.VoiceInputRequest
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * Contract tests: deserialize the REAL backend JSON shapes through the app's
 * ApiService + Json config. Guards against DTO drift — the exact class of bug that
 * broke voice suggestions and count responses during development.
 */
class ApiContractTest {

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
    fun `login parses access_token and user`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """{"access_token":"tok","user":{"id":"u1","username":"admin","fullName":"مدیر","role":"ADMIN"}}""",
            ),
        )
        val res = api.login(LoginRequest("admin", "pw"))
        assertEquals("tok", res.access_token)
        assertEquals("ADMIN", res.user.role)
        assertEquals("مدیر", res.user.fullName)
    }

    @Test
    fun `voice preview needConfirm parses product and quantity`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """{"success":true,"needConfirm":true,"product":{"id":"p1","name":"لنت ترمز جلو پژو 405 تکستار","sku":"BRK-405"},"quantity":5,"location":{"id":"l1","name":"باکس 16"},"parsed":{"unit":"عدد","quantity":5}}""",
            ),
        )
        val res = api.previewVoice(VoiceInputRequest("LOC-1", "لنت جلو ۴۰۵ تکستار پنج عدد", "s1"))
        assertTrue(res.success)
        assertEquals(true, res.needConfirm)
        assertEquals("p1", res.product?.id)
        assertEquals(5, res.quantity)
    }

    @Test
    fun `voice preview needSelection parses nested suggestion shape`() = runTest {
        // The shape that previously crashed: { product, confidence, reasons }, not { id, name }.
        server.enqueue(
            MockResponse().setBody(
                """{"success":false,"needSelection":true,"message":"چند محصول مشابه","suggestions":[{"product":{"id":"p1","name":"لنت 405"},"confidence":88.0,"reasons":["brand"]}]}""",
            ),
        )
        val res = api.previewVoice(VoiceInputRequest("LOC-1", "لنت", "s1"))
        assertEquals(true, res.needSelection)
        assertEquals(1, res.suggestions?.size)
        assertEquals("p1", res.suggestions?.first()?.product?.id)
        assertEquals("لنت 405", res.suggestions?.first()?.product?.name)
    }

    @Test
    fun `product search parses list`() = runTest {
        server.enqueue(
            MockResponse().setBody("""[{"id":"p1","name":"لنت","sku":"BRK-405"},{"id":"p2","name":"شمع"}]"""),
        )
        val res = api.searchProducts("لنت")
        assertEquals(2, res.size)
        assertEquals("p1", res[0].id)
    }

    @Test
    fun `hr leave request and control center contracts serialize and parse`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """{"id":"lv-1","employeeId":"emp-1","leaveType":"DAILY","startDate":"2026-12-10T00:00:00.000Z","endDate":"2026-12-11T00:00:00.000Z","days":2.0,"status":"PENDING"}""",
            ),
        )
        val leave = api.createLeave(
            CreateLeaveRequestDto(
                employeeId = "emp-1",
                leaveType = "DAILY",
                startDate = "2026-12-10T00:00:00.000Z",
                endDate = "2026-12-11T00:00:00.000Z",
                days = 2,
                reason = "مرخصی",
            ),
        )
        assertEquals("lv-1", leave.id)
        assertEquals("PENDING", leave.status)
        assertEquals("/hr/leaves", server.takeRequest().path)

        server.enqueue(
            MockResponse().setBody(
                """{"id":"adv-1","employeeId":"emp-1","amount":50000000.0,"periodYear":1405,"periodMonth":9,"status":"PENDING"}""",
            ),
        )
        val adv = api.createSalaryAdvance(
            CreateSalaryAdvanceRequestDto(
                employeeId = "emp-1",
                amount = 50_000_000.0,
                periodYear = 1405,
                periodMonth = 9,
            ),
        )
        assertEquals("adv-1", adv.id)
        assertEquals(1405, adv.periodYear)
        assertEquals("/hr/advances", server.takeRequest().path)
    }

    @Test
    fun `control center contract parses qc escalations and counts`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """{"summary":{"escalatedQcCount":2,"returnedToPrevQcCount":1,"totalActiveQcCount":3,"pendingLeavesCount":1,"pendingAdvancesCount":1,"totalActionableCount":5},"qcItems":[{"handoverLogId":"hl-1","orderId":"o1","orderCode":"59C01K","partId":"p1","partName":"درب","pieceIndex":1,"isEscalatedToManager":true,"defectReason":"SAW_CHIP","photoUrl":"/uploads/photo/a1"}]}""",
            ),
        )
        val cc = api.workshopControlCenter()
        assertEquals(5, cc.summary.totalActionableCount)
        assertEquals(1, cc.qcItems.size)
        assertTrue(cc.qcItems.first().isEscalatedToManager)
        assertEquals("/wood-industry/control-center", server.takeRequest().path)
    }

    @Test
    fun `count voice parses top-level confidence, reviewStatus and item quantities`() = runTest {
        // reviewStatus/confidence are top-level; goodQuantity lives in item (the fixed shape).
        server.enqueue(
            MockResponse().setBody(
                """{"success":true,"matched":true,"matchedProduct":{"id":"p1","name":"لنت"},"confidence":90.0,"reviewStatus":"NEEDS_REVIEW","needsConfirmation":true,"needsCorrection":false,"item":{"id":"i1","name":"لنت","goodQuantity":5,"badQuantity":0,"reviewStatus":"NEEDS_REVIEW"}}""",
            ),
        )
        val res = api.countVoice("c1", CountVoiceRequest("لنت پنج عدد"))
        assertTrue(res.matched)
        assertEquals("NEEDS_REVIEW", res.reviewStatus)
        assertEquals(90.0, res.confidence!!, 0.001)
        assertNotNull(res.item)
        assertEquals(5, res.item?.goodQuantity)
    }

    @Test
    fun `station batch review and offcut suggestions contracts serialize and parse`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """{"success":true,"orderId":"ord-1","currentStationCode":"CNC","targetPreviousStationCode":"SAW","action":"REJECT_SELECTED","affectedCount":2,"message":"ارجاع شد"}""",
            ),
        )
        val reviewRes = api.stationBatchReview(
            orderId = "ord-1",
            body = StationBatchReviewRequest(
                stationCode = "CNC",
                action = "REJECT_SELECTED",
                rejectedPieces = listOf(
                    StationBatchRejectedPieceDto(partId = "p1", pieceIndex = 1),
                    StationBatchRejectedPieceDto(partId = "p1", pieceIndex = 2),
                ),
                defectReason = "SAW_CHIP",
            ),
        )
        assertEquals(2, reviewRes.affectedCount)
        assertEquals("SAW", reviewRes.targetPreviousStationCode)
        val reviewReq = server.takeRequest()
        assertEquals("/wood-industry/orders/ord-1/station-batch-review", reviewReq.path)
        val reviewReqBody = reviewReq.body.readUtf8()
        assertTrue(reviewReqBody.contains("\"currentStationCode\":\"CNC\""))
        assertTrue(reviewReqBody.contains("\"pieces\":["))

        server.enqueue(
            MockResponse().setBody(
                """{"readOnly":true,"orderId":"ord-1","orderCode":"MO-10","suggestions":[{"cuttingListItemId":"p1","pieceIndex":1,"partName":"بدنه راست","offcut":{"id":"off-1","barcode":"OFF-99","lengthMm":900,"widthMm":500,"thicknessMm":16,"shelfLocation":"B-02"}}],"summary":{"suggestionsCount":1,"unmatchedCount":0,"uniqueOffcutsCount":1}}""",
            ),
        )
        val offcuts = api.orderOffcutSuggestions("ord-1")
        assertEquals(1, offcuts.suggestions.size)
        assertEquals("OFF-99", offcuts.suggestions.first().offcut.barcode)
        assertEquals("B-02", offcuts.suggestions.first().offcut.shelfLocation)
        assertEquals("/wood-industry/orders/ord-1/offcut-suggestions", server.takeRequest().path)

        server.enqueue(
            MockResponse().setBody(
                """{"id":"vc-1","veneerStockId":"vs-1","usedLengthMm":2500,"remainingAfterMm":47500,"autoLabelPrinted":true}""",
            ),
        )
        val veneerRes = api.consumeVeneerStock(
            ConsumeVeneerRequest(
                veneerStockId = "vs-1",
                usedLengthMm = 2500.0,
                autoPrintLabel = true,
            ),
        )
        assertEquals(true, veneerRes.labelPrinted)
        val veneerReqBody = server.takeRequest().body.readUtf8()
        assertTrue(veneerReqBody.contains("\"autoPrintLabel\":true"))

        server.enqueue(
            MockResponse().setBody(
                """{"id":"pb-1","batchNumber":"PB-01","productionOrderId":"ord-1","coatingType":"POLYURETHANE","colorCode":"RAL 7035","autoLabelPrinted":true}""",
            ),
        )
        val paintRes = api.createPaintBatch(
            CreatePaintBatchRequest(
                productionOrderId = "ord-1",
                coatingType = "POLYURETHANE",
                colorCode = "RAL 7035",
                surfaceAreaSqM = 10.0,
                baseWeightGrams = 2200.0,
                hardenerWeightGrams = 1100.0,
                thinnerWeightGrams = 550.0,
                autoPrintLabel = true,
            ),
        )
        assertEquals(true, paintRes.labelPrinted)
        val paintReqBody = server.takeRequest().body.readUtf8()
        assertTrue(paintReqBody.contains("\"autoPrintLabel\":true"))
    }

    @Test
    fun `station history contract parses orders, pieces, summary, and events`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "stationCode": "SAW",
                  "stationLabel": "برش ورق",
                  "summary": {
                    "totalOrders": 1,
                    "completedOrders": 1,
                    "partialOrders": 0,
                    "totalPassedPieces": 2,
                    "todayOrders": 1,
                    "todayPieces": 2,
                    "defectEventsCount": 0,
                    "scanEventsCount": 0,
                    "totalEvents": 2
                  },
                  "orders": [
                    {
                      "orderId": "ord-1",
                      "orderCode": "69C001",
                      "customerName": "آقای رضایی",
                      "projectTitle": "آشپزخانه",
                      "orderStatus": "IN_PROGRESS",
                      "currentStage": "EDGE",
                      "currentStageLabel": "نوار لبه",
                      "progressPercent": 50,
                      "stationApplicablePieces": 2,
                      "passedPiecesCount": 2,
                      "remainingPiecesCount": 0,
                      "defectEventsCount": 0,
                      "isStationComplete": true,
                      "lastActivityAt": "2026-12-13T10:00:00.000Z",
                      "operators": ["علی برشکار"],
                      "pieces": [
                        {
                          "key": "p1:1",
                          "partId": "p1",
                          "partName": "دیواره چپ",
                          "pieceIndex": 1,
                          "quantity": 2,
                          "pieceBarcode": "69C001-001",
                          "materialType": "MDF سفید",
                          "lengthMm": 720,
                          "widthMm": 560,
                          "thicknessMm": 16,
                          "eventKind": "PASSED",
                          "status": "ACCEPTED",
                          "source": "HANDOVER",
                          "passedAt": "2026-12-13T10:00:00.000Z",
                          "operatorName": "علی برشکار",
                          "nextStationCode": "EDGE",
                          "nextStationLabel": "نوار لبه",
                          "currentStationCode": "EDGE",
                          "currentStationLabel": "نوار لبه"
                        }
                      ]
                    }
                  ],
                  "events": []
                }
                """.trimIndent(),
            ),
        )

        val res = api.stationHistory(code = "SAW", q = "69C", status = "PASSED", limit = 50)
        assertEquals("SAW", res.stationCode)
        assertEquals("برش ورق", res.stationLabel)
        assertEquals(2, res.summary.totalPassedPieces)
        assertEquals(1, res.orders.size)
        assertEquals("دیواره چپ", res.orders[0].pieces[0].partName)
        val req = server.takeRequest()
        assertTrue(req.path!!.startsWith("/wood-industry/stations/SAW/history"))
        assertTrue(req.path!!.contains("q=69C"))
        assertTrue(req.path!!.contains("status=PASSED"))
    }
}
