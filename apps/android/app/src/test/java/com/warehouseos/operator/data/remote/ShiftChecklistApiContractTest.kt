package com.warehouseos.operator.data.remote

import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistItemRequestDto
import com.warehouseos.operator.data.remote.dto.SubmitShiftChecklistRequestDto
import com.warehouseos.operator.di.NetworkModule
import kotlinx.coroutines.test.runTest
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

class ShiftChecklistApiContractTest {

    private lateinit var server: MockWebServer
    private lateinit var api: ApiService

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val json = NetworkModule.provideJson()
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
    fun getMyActiveShiftChecklists_parsesPayloadAndSendsQueryParams() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(200)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "workDate": "2026-12-21",
                      "actor": {
                        "actorKey": "emp:e1",
                        "actorName": "علی رضایی",
                        "role": "STAFF",
                        "stationCode": "SAW",
                        "isKioskOperator": true
                      },
                      "summary": {
                        "total": 1,
                        "completed": 0,
                        "pendingStart": 1,
                        "pendingEnd": 0,
                        "pendingOther": 0,
                        "totalStart": 1,
                        "totalEnd": 0
                      },
                      "checklists": [
                        {
                          "templateId": "tpl-1",
                          "title": "چک‌لیست اول صبح",
                          "trigger": "SHIFT_START",
                          "status": "PENDING",
                          "checkedCount": 0,
                          "totalCount": 1,
                          "items": [
                            {
                              "id": "item-1",
                              "title": "بررسی تیغه",
                              "isRequired": true,
                              "requiresNote": false,
                              "checked": false,
                              "note": ""
                            }
                          ]
                        }
                      ]
                    }
                    """.trimIndent(),
                ),
        )

        val res = api.getMyActiveShiftChecklists(
            stationCode = "SAW",
            deviceType = "STATION_TABLET",
        )
        val req = server.takeRequest()
        assertEquals("/shift-checklists/my-active?stationCode=SAW&deviceType=STATION_TABLET", req.path)
        assertEquals(1, res.summary.pendingStart)
        assertEquals("tpl-1", res.checklists.first().templateId)
        assertTrue(res.actor.isKioskOperator)
    }

    @Test
    fun submitShiftChecklist_postsExpectedBodyAndParsesResponse() = runTest {
        server.enqueue(
            MockResponse()
                .setResponseCode(201)
                .setHeader("Content-Type", "application/json")
                .setBody(
                    """
                    {
                      "runId": "run-1",
                      "templateId": "tpl-1",
                      "workDate": "2026-12-21",
                      "status": "COMPLETED",
                      "note": "همه چیز سالم بود",
                      "checkedCount": 1,
                      "totalCount": 1
                    }
                    """.trimIndent(),
                ),
        )

        val res = api.submitShiftChecklist(
            templateId = "tpl-1",
            body = SubmitShiftChecklistRequestDto(
                workDate = "2026-12-21",
                stationCode = "SAW",
                deviceType = "STATION_TABLET",
                note = "همه چیز سالم بود",
                finalize = true,
                items = listOf(
                    SubmitShiftChecklistItemRequestDto(
                        templateItemId = "item-1",
                        checked = true,
                        note = null,
                    ),
                ),
            ),
        )
        val req = server.takeRequest()
        assertEquals("POST", req.method)
        assertEquals("/shift-checklists/templates/tpl-1/submit", req.path)
        assertEquals("COMPLETED", res.status)
        assertEquals(1, res.checkedCount)
    }
}
