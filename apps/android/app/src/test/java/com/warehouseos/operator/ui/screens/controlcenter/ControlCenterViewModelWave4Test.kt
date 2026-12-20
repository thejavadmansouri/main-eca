package com.warehouseos.operator.ui.screens.controlcenter

import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.ControlCenterQcItemDto
import com.warehouseos.operator.data.repository.HrRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.di.NetworkModule
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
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
import java.util.concurrent.TimeUnit

@OptIn(ExperimentalCoroutinesApi::class)
class ControlCenterViewModelWave4Test {

    private lateinit var server: MockWebServer
    private lateinit var client: OkHttpClient
    private lateinit var api: ApiService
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
    }

    @After
    fun tearDown() {
        runCatching { client.dispatcher.cancelAll() }
        runCatching { server.shutdown() }
        runCatching { client.dispatcher.executorService.shutdown() }
        runCatching { client.dispatcher.executorService.awaitTermination(2, TimeUnit.SECONDS) }
        runCatching { client.connectionPool.evictAll() }
        Dispatchers.resetMain()
    }

    private fun populatedPayload(
        canApproveHr: Boolean = true,
        canPayTreasury: Boolean = true,
        hrAccessDenied: Boolean = false,
    ): String = """
        {
          "summary": {
            "escalatedQcCount": 1,
            "returnedToPrevQcCount": 1,
            "scrapRemakeOrderedCount": 3,
            "totalActiveQcCount": 2,
            "pendingLeavesCount": 1,
            "pendingAdvancesCount": 1,
            "awaitingPayoutAdvancesCount": 1,
            "totalActionableCount": 4
          },
          "capabilities": {
            "canViewHr": ${!hrAccessDenied},
            "canApproveHr": $canApproveHr,
            "canPayTreasury": $canPayTreasury,
            "hrAccessDenied": $hrAccessDenied
          },
          "qcItems": [
            {
              "handoverLogId": "hl-w4-1",
              "orderId": "ord-w4-1",
              "orderCode": "ORD-W4-1",
              "partId": "part-1",
              "partName": "درب بالا",
              "partBarcode": "PB-W4-1",
              "pieceBarcode": "PB-W4-1#P1",
              "pieceIndex": 1,
              "lengthMm": 800.0,
              "widthMm": 500.0,
              "thicknessMm": 16.0,
              "currentStationCode": "EDGE",
              "fromStationCode": "SAW",
              "toStationCode": "EDGE",
              "previousStationCode": "SAW",
              "canReturnToPrevious": true,
              "nextStationCode": "CNC",
              "status": "DEFECT_REPORTED",
              "disposition": "REWORK_IN_PROGRESS",
              "defectReason": "PVC_DEFECT",
              "operatorName": "اپراتور نوار",
              "createdAt": "2026-12-16T08:00:00.000Z"
            }
          ],
          "pendingLeaves": [
            {
              "id": "lv-w4-1",
              "employeeId": "emp-1",
              "leaveType": "DAILY",
              "startDate": "2026-12-16T00:00:00.000Z",
              "endDate": "2026-12-17T00:00:00.000Z",
              "days": 2.0,
              "status": "PENDING"
            }
          ],
          "pendingAdvances": [
            {
              "id": "adv-w4-1",
              "employeeId": "emp-1",
              "amount": 30000000.0,
              "periodYear": 1405,
              "periodMonth": 9,
              "status": "PENDING"
            }
          ]
        }
    """.trimIndent()

    @Test
    fun `07_09-F11 initial 401 and 500 errors set error without hasLoadedOnce and recover cleanly on refresh`(): Unit =
        runBlocking {
            server.enqueue(MockResponse().setResponseCode(401).setBody("""{"message":"Unauthorized"}"""))
            val vm = ControlCenterViewModel(
                WorkshopCollaborationRepository(api),
                HrRepository(api),
            )
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }

            assertFalse(vm.uiState.value.hasLoadedOnce)
            assertEquals("نشست کاربری منقضی شده است", vm.uiState.value.error)
            assertEquals(vm.uiState.value.error, vm.uiState.value.refreshError)

            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"message":"خطای داخلی"}"""))
            vm.refresh()
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.error == "خطای داخلی" } }
            assertFalse(vm.uiState.value.hasLoadedOnce)

            server.enqueue(MockResponse().setBody(populatedPayload()))
            vm.refresh()
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.hasLoadedOnce } }
            assertNull(vm.uiState.value.error)
            assertNull(vm.uiState.value.refreshError)
            assertEquals(3, vm.uiState.value.summary.scrapRemakeOrderedCount)
            assertEquals(1, vm.uiState.value.summary.awaitingPayoutAdvancesCount)
            assertTrue(vm.uiState.value.capabilities.canApproveHr)
            assertTrue(vm.uiState.value.capabilities.canPayTreasury)
        }

    @Test
    fun `07_09-F11 tab selection, QC resolution, leave decision, advance workflow, and payout update state and clear busyKey`(): Unit =
        runBlocking {
            server.enqueue(MockResponse().setBody(populatedPayload()))
            val vm = ControlCenterViewModel(
                WorkshopCollaborationRepository(api),
                HrRepository(api),
            )
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.hasLoadedOnce } }

            vm.selectTab(2)
            assertEquals(2, vm.uiState.value.selectedTab)

            // Invalid advance status (PAID) is blocked client-side before hitting server
            vm.decideAdvance("adv-w4-1", "PAID")
            assertNotNull(vm.uiState.value.error)
            vm.clearMessages()
            assertNull(vm.uiState.value.error)

            // Valid QC resolution -> successMessage + refresh
            server.enqueue(MockResponse().setBody("""{"ok":true}"""))
            server.enqueue(MockResponse().setBody(populatedPayload()))
            vm.resolveQcItem(
                ControlCenterQcItemDto(handoverLogId = "hl-w4-1"),
                "APPROVE_TO_NEXT",
                "تأیید مدیر",
            )
            withTimeout(3_000) {
                vm.uiState.first { it.busyKey == null && it.successMessage != null && !it.isLoading }
            }
            assertTrue(vm.uiState.value.successMessage!!.contains("تایید"))

            // Valid leave approval -> successMessage + refresh
            server.enqueue(MockResponse().setBody("""{"id":"lv-w4-1","status":"APPROVED"}"""))
            server.enqueue(MockResponse().setBody(populatedPayload()))
            vm.decideLeave("lv-w4-1", true, "")
            withTimeout(3_000) {
                vm.uiState.first {
                    it.busyKey == null &&
                        it.successMessage?.contains("مرخصی") == true &&
                        !it.isLoading
                }
            }

            // Advance workflow approval -> successMessage + refresh
            server.enqueue(MockResponse().setBody("""{"id":"adv-w4-1","status":"APPROVED"}"""))
            server.enqueue(MockResponse().setBody(populatedPayload()))
            vm.decideAdvance("adv-w4-1", "APPROVED", "تأیید")
            withTimeout(3_000) {
                vm.uiState.first {
                    it.busyKey == null &&
                        it.successMessage?.contains("موافقت") == true &&
                        !it.isLoading
                }
            }

            // Treasury payout -> error clears busyKey cleanly on 500
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"message":"خطای خزانه"}"""))
            vm.markAdvancePaid("adv-w4-1", "TRK-10", "واریز شد")
            withTimeout(3_000) { vm.uiState.first { it.busyKey == null && it.error == "خطای خزانه" } }
        }
}
