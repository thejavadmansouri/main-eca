package com.warehouseos.operator.ui.screens.veneer

import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

class VeneerStationFormattingTest {

    @Test
    fun `formatMeters formats millimeter lengths accurately in meters`() {
        assertEquals("0.00", VeneerStationViewModel.formatMeters(0.0))
        assertEquals("1.57", VeneerStationViewModel.formatMeters(1570.0))
        assertEquals("50.00", VeneerStationViewModel.formatMeters(50000.0))
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `planLayout cancels stale in-flight plan and consume preserves draftRequestId on retry`() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        val firstPlanEntered = CountDownLatch(1)
        val releaseFirstPlan = CountDownLatch(1)
        val consumeRequests = mutableListOf<String>()
        var failConsume = true

        val server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse {
                val path = request.path.orEmpty()
                return when {
                    path.startsWith("/wood-industry/veneer/stock") -> MockResponse().setBody(
                        """[
                            {"id":"r1","code":"R1","name":"Roll 1","barcode":"B1","colorCode":"C1","widthMm":1400,"remainingLengthMm":50000,"status":"AVAILABLE"},
                            {"id":"r2","code":"R2","name":"Roll 2","barcode":"B2","colorCode":"C2","widthMm":1400,"remainingLengthMm":50000,"status":"AVAILABLE"}
                        ]""",
                    )
                    path == "/wood-industry/veneer/summary" -> MockResponse().setBody("""{"byColor":[],"totals":{"totalRemainingMeters":100,"totalConsumedMeters":0}}""")
                    path == "/wood-industry/orders" -> MockResponse().setBody("""[{"id":"o1","code":"MO-1","status":"IN_PROGRESS"}]""")
                    path == "/wood-industry/veneer/plan-layout" -> {
                        val body = request.body.readUtf8()
                        if (body.contains(""""veneerStockId":"r1"""")) {
                            firstPlanEntered.countDown()
                            releaseFirstPlan.await(2, TimeUnit.SECONDS)
                            MockResponse().setBody("""{"requiredLengthMm":9999,"requiredMeters":9.99,"isEnoughInRoll":true,"placedPiecesCount":9}""")
                        } else {
                            MockResponse().setBody("""{"requiredLengthMm":1500,"requiredMeters":1.5,"isEnoughInRoll":true,"placedPiecesCount":2}""")
                        }
                    }
                    path == "/wood-industry/veneer/consume" -> {
                        consumeRequests.add(request.body.readUtf8())
                        if (failConsume) {
                            MockResponse().setResponseCode(500).setBody("""{"message":"retry me"}""")
                        } else {
                            MockResponse().setBody("""{"id":"log1","veneerStockId":"r2","usedLengthMm":1500,"remainingAfterMm":48500}""")
                        }
                    }
                    else -> MockResponse().setResponseCode(404)
                }
            }
        }
        server.start()
        val client = okhttp3.OkHttpClient.Builder().build()
        try {
            val json = Json { ignoreUnknownKeys = true; explicitNulls = false; isLenient = true }
            val api = Retrofit.Builder()
                .baseUrl(server.url("/"))
                .client(client)
                .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
                .build()
                .create(ApiService::class.java)
            val hw = object : WorkshopHardwareSettings {
                override fun printerHostPort() = ""
                override fun setPrinterHostPort(value: String) {}
                override fun directSocketPrint() = false
                override fun setDirectSocketPrint(enabled: Boolean) {}
                override fun scaleEndpoint() = ""
                override fun setScaleEndpoint(value: String) {}
            }
            val vm = VeneerStationViewModel(api, WorkshopLabelPrinter(api, hw))

            // Wait until first planLayout (for r1) is in flight
            assertTrue(firstPlanEntered.await(5, TimeUnit.SECONDS))
            // Switch rapidly to r2 -> cancels r1's planJob and plans for r2
            vm.selectRoll("r2")
            releaseFirstPlan.countDown()

            val settledPlanState = runBlocking {
                withTimeout(5_000) { vm.uiState.first { !it.isLoading && !it.isPlanning && it.plan != null } }
            }
            assertEquals("r2", settledPlanState.selectedRollId)
            assertEquals(1500.0, settledPlanState.plan!!.requiredLengthMm, 0.01)

            // Retry idempotency on confirmCutAndConsume
            val draftBeforeConsume = settledPlanState.draftRequestId
            vm.confirmCutAndConsume()
            runBlocking { withTimeout(5_000) { vm.uiState.first { !it.isConsuming } } }
            assertEquals(draftBeforeConsume, vm.uiState.value.draftRequestId)

            failConsume = false
            vm.confirmCutAndConsume()
            runBlocking { withTimeout(5_000) { vm.uiState.first { !it.isConsuming && it.successMessage != null } } }

            assertNotEquals(draftBeforeConsume, vm.uiState.value.draftRequestId)
            assertEquals(2, consumeRequests.size)
            assertTrue(consumeRequests[0].contains("\"requestId\":\"$draftBeforeConsume\""))
            assertTrue(consumeRequests[1].contains("\"requestId\":\"$draftBeforeConsume\""))
        } finally {
            releaseFirstPlan.countDown()
            runCatching { client.dispatcher.cancelAll() }
            runCatching { server.shutdown() }
            runCatching { client.dispatcher.executorService.shutdown() }
            runCatching { client.dispatcher.executorService.awaitTermination(2, TimeUnit.SECONDS) }
            runCatching { client.connectionPool.evictAll() }
            Dispatchers.resetMain()
        }
    }
}
