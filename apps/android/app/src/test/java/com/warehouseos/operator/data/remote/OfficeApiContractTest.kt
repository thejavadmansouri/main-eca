package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.CreateOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.DecideOfficeRequestDto
import com.warehouseos.operator.data.remote.dto.RespondOfficeReferralDto
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * آزمون قرارداد REST کارتابل اداری، درخواست‌ها و دبیرخانه (فاز ۵) بین اندروید و API.
 */
class OfficeApiContractTest {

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
    fun `officeKartabl, createOfficeRequest, decideOfficeRequest and respondOfficeReferral hit exact Phase 5 routes`() =
        runTest {
            server.enqueue(
                MockResponse().setBody(
                    """
                    {
                      "pendingApprovals": [
                        {
                          "stepId": "st-1",
                          "stepOrder": 1,
                          "stepTitle": "تأیید سرپرست",
                          "request": {
                            "id": "req-1",
                            "requestNumber": "REQ-1405-0001",
                            "title": "تعمیر اره پنل‌بر",
                            "status": "PENDING",
                            "version": 1,
                            "requester": {"id": "u1", "fullName": "علی"}
                          }
                        }
                      ],
                      "openReferrals": [
                        {
                          "id": "ref-1",
                          "correspondenceId": "cor-1",
                          "instruction": "بررسی فنی شود",
                          "status": "OPEN",
                          "correspondence": {
                            "id": "cor-1",
                            "registryNumber": "SEC-1405-0001",
                            "subject": "ابلاغیه ایمنی"
                          }
                        }
                      ],
                      "myActiveRequests": [],
                      "counts": {
                        "pendingApprovals": 1,
                        "openReferrals": 1,
                        "myReturned": 0,
                        "myActiveRequests": 0,
                        "totalActionRequired": 2
                      }
                    }
                    """.trimIndent(),
                ),
            )
            val kartabl = api.officeKartabl()
            assertEquals("/office/kartabl", server.takeRequest().path)
            assertEquals(2, kartabl.counts.totalActionRequired)
            assertEquals("REQ-1405-0001", kartabl.pendingApprovals.single().request.requestNumber)
            assertEquals("SEC-1405-0001", kartabl.openReferrals.single().correspondence?.registryNumber)

            server.enqueue(MockResponse().setBody("""{"id":"req-2","requestNumber":"REQ-1405-0002","title":"خرید چسب","status":"PENDING"}"""))
            val created = api.createOfficeRequest(
                CreateOfficeRequestDto(title = "خرید چسب", idempotencyKey = "and_req_1"),
            )
            val createReq = server.takeRequest()
            assertEquals("POST", createReq.method)
            assertEquals("/office/requests", createReq.path)
            assertEquals("REQ-1405-0002", created.requestNumber)

            server.enqueue(MockResponse().setBody("""{"id":"req-1","status":"APPROVED","version":2,"currentStepOrder":1}"""))
            val decided = api.decideOfficeRequest(
                "req-1",
                DecideOfficeRequestDto(action = "APPROVE", expectedVersion = 1),
            )
            val decideReq = server.takeRequest()
            assertEquals("POST", decideReq.method)
            assertEquals("/office/requests/req-1/decide", decideReq.path)
            assertEquals("APPROVED", decided.status)

            server.enqueue(MockResponse().setBody("""{"id":"ref-1","status":"DONE","responseNote":"انجام شد"}"""))
            val refDone = api.respondOfficeReferral(
                "ref-1",
                RespondOfficeReferralDto(status = "DONE", responseNote = "انجام شد"),
            )
            val refReq = server.takeRequest()
            assertEquals("PATCH", refReq.method)
            assertEquals("/office/correspondence/referrals/ref-1", refReq.path)
            assertEquals("DONE", refDone.status)
        }
}
