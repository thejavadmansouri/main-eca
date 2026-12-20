package com.warehouseos.operator.ui.screens.paint

import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.FakeWorkTaskWatcher
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.scale.NetworkScaleClient
import com.warehouseos.operator.data.session.SecureTokenStore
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
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

class PaintScaleAndRecipeTest {

    @Test
    fun `parseScaleFrame handles ASCII ST, US, kg, Persian digits, JSON and garbage`() {
        val stable = NetworkScaleClient.parseScaleFrame("ST,GS,+  1245.5 g")
        assertNotNull(stable)
        assertEquals(1245.5, stable!!.weightGrams, 0.01)
        assertTrue(stable.stable)

        val unstable = NetworkScaleClient.parseScaleFrame("US,NT, 840 g")
        assertNotNull(unstable)
        assertEquals(840.0, unstable!!.weightGrams, 0.01)
        assertFalse(unstable.stable)

        val kg = NetworkScaleClient.parseScaleFrame("+0.750 kg")
        assertNotNull(kg)
        assertEquals(750.0, kg!!.weightGrams, 0.01)
        assertEquals("kg", kg.unit)

        val fa = NetworkScaleClient.parseScaleFrame("۱۲۵۰.۵")
        assertNotNull(fa)
        assertEquals(1250.5, fa!!.weightGrams, 0.01)

        val json = NetworkScaleClient.parseScaleFrame("""{"weight": 0.64, "unit": "kg", "stable": false}""")
        assertNotNull(json)
        assertEquals(640.0, json!!.weightGrams, 0.01)
        assertFalse(json.stable)

        assertNull(NetworkScaleClient.parseScaleFrame("ERR---"))
        assertNull(NetworkScaleClient.parseScaleFrame("   "))
    }

    @Test
    fun `calculateRecipe adjusts hardener and thinner when base paint is over-poured`() {
        // ۵ مترمربع × ۲ دست پلی‌اورتان: پایه تئوریک ۱۱۰۰ گرم
        // استادکار ۱۲۰۰ گرم ریخته -> هاردنر ۶۰۰ و تینر ۳۰۰ گرم اصلاح می‌شود
        val rec = PaintStationViewModel.calculateRecipe(
            coatingType = CoatingType.POLYURETHANE,
            surfaceAreaSqM = 5.0,
            coatsCount = 2,
            actualBaseGrams = 1200.0,
        )
        assertEquals(1100, rec.baseGrams)
        assertEquals(550, rec.hardenerGrams)
        assertEquals(275, rec.thinnerGrams)
        assertEquals(600, rec.adjustedHardenerGrams)
        assertEquals(300, rec.adjustedThinnerGrams)
        assertTrue(rec.isAdjustedByActualBase)
    }

    @Test
    fun `netAfterTare subtracts container tare weight and clamps to non-negative`() {
        assertEquals(850.5, PaintStationViewModel.netAfterTare(1000.5, 150.0), 0.01)
        assertEquals(0.0, PaintStationViewModel.netAfterTare(100.0, 150.0), 0.01)
    }

    @Test
    fun `currentRecipe parses Persian and Arabic digits and decimal separators`() {
        val state = PaintStationUiState(
            coatingType = CoatingType.POLYURETHANE,
            areaInput = "۵٫۵",
            coatsInput = "٣",
            actualBaseInput = "۱۸۱۵",
        )
        // 5.5 m2 * 110 * 3 = 1815g base, 908g hardener, 454g thinner
        assertEquals(1815, state.currentRecipe.baseGrams)
        assertEquals(908, state.currentRecipe.hardenerGrams)
        assertEquals(454, state.currentRecipe.thinnerGrams)
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    @Test
    fun `submitBatchAndPrintLabel preserves draftRequestId on retry and regenerates on success or input change`() {
        Dispatchers.setMain(UnconfinedTestDispatcher())
        val server = MockWebServer()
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
            val authRepo = AuthRepository(api, SecureTokenStore(FakeSharedPreferences()), FakeWorkTaskWatcher())
            val labelPrinter = WorkshopLabelPrinter(api, hw)

            // Initial refreshAll responses (4 calls: queue, woodOrders, paintInventory, paintBatches)
            server.enqueue(MockResponse().setBody("""{"orders":[{"id":"ord-1","code":"MO-1"}]}"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            server.enqueue(MockResponse().setBody("""[]"""))
            server.enqueue(MockResponse().setBody("""[]"""))

            val vm = PaintStationViewModel(api, NetworkScaleClient(api, hw), labelPrinter, hw, authRepo)
            runBlocking { withTimeout(5_000) { vm.uiState.first { !it.isLoading } } }

            val initialDraftId = vm.uiState.value.draftRequestId

            // First submit fails with 500 -> retry must reuse the same requestId
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"message":"err"}"""))
            vm.submitBatchAndPrintLabel()
            runBlocking { withTimeout(5_000) { vm.uiState.first { !it.isSubmitting } } }
            assertEquals(initialDraftId, vm.uiState.value.draftRequestId)

            // Second submit (retry) succeeds (createPaintBatch + printWorkshopLabel)
            server.enqueue(MockResponse().setBody("""{"id":"b1","batchNumber":"PB-1","productionOrderId":"ord-1"}"""))
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"message":"no printer"}"""))
            vm.submitBatchAndPrintLabel()
            runBlocking { withTimeout(5_000) { vm.uiState.first { !it.isSubmitting } } }

            val postSuccessDraftId = vm.uiState.value.draftRequestId
            assertNotEquals(initialDraftId, postSuccessDraftId)

            // Input change regenerates draftRequestId
            vm.onAreaChange("۱۲.۵")
            val afterInputChangeId = vm.uiState.value.draftRequestId
            assertNotEquals(postSuccessDraftId, afterInputChangeId)

            // Verify both batch POST bodies used initialDraftId
            val batchBodies = generateSequence { server.takeRequest(100, java.util.concurrent.TimeUnit.MILLISECONDS) }
                .filter { it.method == "POST" && it.path == "/wood-industry/paint/batches" }
                .map { it.body.readUtf8() }
                .toList()
            assertEquals(2, batchBodies.size)
            assertTrue(batchBodies[0].contains("\"requestId\":\"$initialDraftId\""))
            assertTrue(batchBodies[1].contains("\"requestId\":\"$initialDraftId\""))
        } finally {
            runCatching { client.dispatcher.cancelAll() }
            runCatching { server.shutdown() }
            runCatching { client.dispatcher.executorService.shutdown() }
            runCatching {
                client.dispatcher.executorService.awaitTermination(
                    2,
                    java.util.concurrent.TimeUnit.SECONDS,
                )
            }
            runCatching { client.connectionPool.evictAll() }
            Dispatchers.resetMain()
        }
    }
}
