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
class ControlCenterViewModelTest {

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

    @Test
    fun `07_09-F06 deserializes capabilities hrAccessDenied=true canReturnToPrevious=false and keeps persistent refreshError banner with stale data on failed refresh`(): Unit =
        runBlocking {
            val initialPayload = """
                {
                  "summary": {
                    "escalatedQcCount": 1,
                    "returnedToPrevQcCount": 0,
                    "scrapRemakeOrderedCount": 2,
                    "totalActiveQcCount": 1,
                    "pendingLeavesCount": 0,
                    "pendingAdvancesCount": 0,
                    "totalActionableCount": 1
                  },
                  "capabilities": {
                    "canViewHr": false,
                    "canApproveHr": false,
                    "canPayTreasury": false,
                    "hrAccessDenied": true
                  },
                  "qcItems": [
                    {
                      "handoverLogId": "hl-1",
                      "orderId": "ord-1",
                      "orderCode": "ORD-101",
                      "partId": "p-1",
                      "partName": "درب راست",
                      "partBarcode": "PB-1",
                      "pieceBarcode": "PB-1#P1",
                      "pieceIndex": 1,
                      "lengthMm": 700.0,
                      "widthMm": 400.0,
                      "thicknessMm": 16.0,
                      "currentStationCode": "SAW",
                      "fromStationCode": "SAW",
                      "toStationCode": "SAW",
                      "previousStationCode": "SAW",
                      "canReturnToPrevious": false,
                      "nextStationCode": "EDGE",
                      "status": "MANAGER_REVIEW",
                      "disposition": "ESCALATED_TO_MANAGER",
                      "isEscalatedToManager": true,
                      "defectReason": "SAW_CHIP",
                      "operatorName": "اپراتور برش",
                      "createdAt": "2026-12-15T10:00:00.000Z"
                    }
                  ],
                  "pendingLeaves": [],
                  "pendingAdvances": []
                }
            """.trimIndent()

            server.enqueue(MockResponse().setBody(initialPayload))
            val vm = ControlCenterViewModel(
                WorkshopCollaborationRepository(api),
                HrRepository(api),
            )
            withTimeout(3_000) { vm.uiState.first { !it.isLoading } }

            val loaded = vm.uiState.value
            assertTrue(loaded.hasLoadedOnce)
            assertTrue(loaded.capabilities.hrAccessDenied)
            assertFalse(loaded.capabilities.canApproveHr)
            assertFalse(loaded.capabilities.canPayTreasury)
            assertEquals(2, loaded.summary.scrapRemakeOrderedCount)
            assertEquals(1, loaded.qcItems.size)
            assertEquals(false, loaded.qcItems.first().canReturnToPrevious)
            assertFalse(loaded.qcItems.first().effectiveCanReturnToPrevious())
            assertNull(loaded.refreshError)

            // Failed refresh() after initial success: stale data stays, refreshError persists after clearMessages()
            server.enqueue(MockResponse().setResponseCode(500).setBody("""{"message":"خطای داخلی سرور"}"""))
            vm.refresh()
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.refreshError != null } }

            vm.clearMessages()
            val afterSnackbarDismiss = vm.uiState.value
            assertEquals(1, afterSnackbarDismiss.qcItems.size)
            assertNotNull("refreshError must persist as stale-data banner after clearMessages()", afterSnackbarDismiss.refreshError)

            // Subsequent successful refresh clears refreshError
            server.enqueue(MockResponse().setBody(initialPayload))
            vm.refresh()
            withTimeout(3_000) { vm.uiState.first { !it.isLoading && it.refreshError == null } }
            assertNull(vm.uiState.value.refreshError)
        }

    @Test
    fun `07_09-F06 effectiveCanReturnToPrevious falls back safely when backend omits canReturnToPrevious`() {
        val firstStation = ControlCenterQcItemDto(
            currentStationCode = "SAW",
            previousStationCode = "SAW",
            canReturnToPrevious = null,
        )
        val secondStation = ControlCenterQcItemDto(
            currentStationCode = "EDGE",
            previousStationCode = "SAW",
            canReturnToPrevious = null,
        )
        assertFalse(firstStation.effectiveCanReturnToPrevious())
        assertTrue(secondStation.effectiveCanReturnToPrevious())
    }
}
