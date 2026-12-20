package com.warehouseos.operator.ui.screens.workshop

import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.FakeWorkTaskWatcher
import com.warehouseos.operator.data.notifications.LiveEventDto
import com.warehouseos.operator.data.printer.WorkshopLabelPrinter
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.repository.AuthRepository
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.repository.WorkshopCollaborationRepository
import com.warehouseos.operator.data.repository.WorkshopOperationsRepository
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.settings.WorkshopHardwareSettings
import com.warehouseos.operator.data.sync.SyncRequester
import com.warehouseos.operator.di.NetworkModule
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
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
import java.util.concurrent.atomic.AtomicInteger

@OptIn(ExperimentalCoroutinesApi::class)
class WorkshopStationViewModelBehaviorTest {

    private lateinit var server: MockWebServer
    private lateinit var client: OkHttpClient
    private lateinit var api: ApiService
    private lateinit var tempDir: File
    private val json = NetworkModule.provideJson()

    private class FakeHardwareSettings : WorkshopHardwareSettings {
        override fun printerHostPort(): String = ""
        override fun setPrinterHostPort(value: String) = Unit
        override fun directSocketPrint(): Boolean = false
        override fun setDirectSocketPrint(enabled: Boolean) = Unit
        override fun scaleEndpoint(): String = ""
        override fun setScaleEndpoint(value: String) = Unit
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
        tempDir = Files.createTempDirectory("wos-workshop-vm-test").toFile()
    }

    @After
    fun tearDown() {
        server.shutdown()
        client.dispatcher.executorService.shutdown()
        tempDir.deleteRecursively()
        Dispatchers.resetMain()
    }

    private fun buildVm(
        prefs: FakeSharedPreferences = FakeSharedPreferences(),
        events: Flow<LiveEventDto>? = null,
    ): WorkshopStationViewModel {
        val store = SecureTokenStore(prefs)
        store.saveSession("jwt-mgr", AuthUser("u1", "mgr", "مدیر کارگاه", "MANAGER"))
        val collabRepo = WorkshopCollaborationRepository(api)
        val opsRepo = WorkshopOperationsRepository(api)
        val chatRepo = ChatRepository(
            api = api,
            chatDao = FakeChatDao(),
            tokenProvider = store,
            syncRequester = object : SyncRequester { override fun requestSync() = Unit },
            files = FakeChatAttachmentFileAccess(tempDir),
            json = json,
        )
        val authRepo = AuthRepository(api, store, FakeWorkTaskWatcher())
        return WorkshopStationViewModel(
            repository = collabRepo,
            operationsRepository = opsRepo,
            chatRepository = chatRepo,
            authRepository = authRepo,
            labelPrinter = WorkshopLabelPrinter(api, FakeHardwareSettings()),
            workshopEvents = events,
        )
    }

    @Test
    fun `05_04_F04 selectStation clears open qcGate and incomingReview and double tap on confirmAllPiecesQcApproved sends handover only once`(): Unit =
        runBlocking {
            val handoverCalls = AtomicInteger(0)
            val sentToStations = CopyOnWriteArrayList<String>()
            val queueJson = """
                {
                  "station": {"id": "ws-saw", "code": "SAW", "name": "برش"},
                  "orders": [
                    {
                      "id": "ord-1",
                      "code": "59C01K",
                      "customRoute": ["SAW", "EDGE", "CNC", "QC_PACK"],
                      "currentStage": "SAW",
                      "cuttingListItems": [
                        {
                          "id": "part-nopvc",
                          "partName": "پشت‌کار خام",
                          "materialType": "MDF",
                          "lengthMm": 700,
                          "widthMm": 500,
                          "thicknessMm": 16,
                          "quantity": 1,
                          "barcode": "59C01K-P1",
                          "isCnc": true,
                          "requiresCnc": true,
                          "hasEdgeBanding": false,
                          "customWorkflowSteps": ["SAW", "CNC", "QC_PACK"],
                          "pieceStatuses": [
                            {"index": 1, "pieceBarcode": "59C01K-P1", "currentStationCode": "SAW", "status": "PENDING"}
                          ]
                        }
                      ]
                    }
                  ]
                }
            """.trimIndent()

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.contains("/wood-industry/collaborations/operators") -> MockResponse().setBody("[]")
                        path.contains("/wood-industry/workstations") -> MockResponse().setBody(
                            """[{"id":"ws-saw","code":"SAW","name":"برش","isActive":true},{"id":"ws-edge","code":"EDGE","name":"نوارکاری","isActive":true},{"id":"ws-cnc","code":"CNC","name":"سی‌ان‌سی","isActive":true}]""",
                        )
                        path.contains("/wood-industry/offcuts") -> MockResponse().setBody("[]")
                        path.contains("/stations/SAW/queue") -> MockResponse().setBody(queueJson)
                        path.contains("/stations/EDGE/queue") -> MockResponse().setBody("""{"station":{"id":"ws-edge","code":"EDGE","name":"نوارکاری"},"orders":[]}""")
                        path.contains("/handover") && request.method == "POST" -> {
                            handoverCalls.incrementAndGet()
                            val body = request.body.readUtf8()
                            val obj = json.parseToJsonElement(body) as JsonObject
                            sentToStations += obj["toStationCode"]?.jsonPrimitive?.contentOrNull.orEmpty()
                            Thread.sleep(150)
                            MockResponse().setBody("""{"success":true,"message":"ثبت شد"}""")
                        }
                        else -> MockResponse().setBody("{}")
                    }
                }
            }

            val vm = buildVm()
            withTimeout(3_000) { vm.uiState.first { it.orders.isNotEmpty() && !it.isLoading } }

            val order = vm.uiState.value.orders.first()
            vm.openQcGateForOrder(order)
            vm.openIncomingReview(order)
            assertTrue(vm.uiState.value.qcGate != null)
            assertTrue(vm.uiState.value.incomingReview != null)

            // Switching station must clear stale qcGate & incomingReview immediately
            vm.selectStation("EDGE")
            assertNull("qcGate must be cleared on selectStation", vm.uiState.value.qcGate)
            assertNull("incomingReview must be cleared on selectStation", vm.uiState.value.incomingReview)

            // Switch back to SAW and double-tap confirmAllPiecesQcApproved
            withTimeout(3_000) { vm.uiState.first { it.selectedStationCode == "EDGE" && !it.isLoading } }
            vm.selectStation("SAW")
            withTimeout(3_000) { vm.uiState.first { it.orders.isNotEmpty() && !it.isLoading } }

            vm.openQcGateForOrder(vm.uiState.value.orders.first())
            vm.confirmAllPiecesQcApproved()
            vm.confirmAllPiecesQcApproved()

            withTimeout(3_000) { vm.uiState.first { it.qcGate == null && it.successMessage != null } }
            assertEquals("Double-tap must execute handover once", 1, handoverCalls.get())
            assertNotEquals("Non-PVC piece from SAW must NOT route to EDGE", "EDGE", sentToStations.first())
            assertEquals("CNC", sentToStations.first())
        }

    @Test
    fun `05_04_F04 double tap on submitQcDefectOrEscalation uploads photo and submits handover once`(): Unit =
        runBlocking {
            val uploadCalls = AtomicInteger(0)
            val handoverCalls = AtomicInteger(0)
            val photoFile = File(tempDir, "defect.jpg").apply { writeBytes(byteArrayOf(1, 2, 3, 4)) }

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.contains("/wood-industry/collaborations/operators") -> MockResponse().setBody("[]")
                        path.contains("/wood-industry/workstations") -> MockResponse().setBody(
                            """[{"id":"ws-saw","code":"SAW","name":"برش","isActive":true},{"id":"ws-edge","code":"EDGE","name":"نوارکاری","isActive":true}]""",
                        )
                        path.contains("/wood-industry/offcuts") -> MockResponse().setBody("[]")
                        path.contains("/stations/SAW/queue") -> MockResponse().setBody("""{"station":{"id":"ws-saw","code":"SAW","name":"برش"},"orders":[]}""")
                        path.contains("/stations/EDGE/queue") -> MockResponse().setBody(
                            """{
                              "station": {"id": "ws-edge", "code": "EDGE", "name": "نوارکاری"},
                              "orders": [
                                {
                                  "id": "ord-2",
                                  "code": "59C02K",
                                  "customRoute": ["SAW", "EDGE", "QC_PACK"],
                                  "currentStage": "EDGE",
                                  "cuttingListItems": [
                                    {
                                      "id": "part-1",
                                      "partName": "درب",
                                      "quantity": 1,
                                      "barcode": "59C02K-P1",
                                      "edgeL1": "2mm",
                                      "pieceStatuses": [{"index": 1, "pieceBarcode": "59C02K-P1", "currentStationCode": "EDGE", "status": "PENDING"}]
                                    }
                                  ]
                                }
                              ]
                            }""".trimIndent(),
                        )
                        path.contains("uploads/workshop-qc/image") && request.method == "POST" -> {
                            uploadCalls.incrementAndGet()
                            Thread.sleep(150)
                            MockResponse().setBody("""{"url":"/uploads/qc/defect.jpg"}""")
                        }
                        path.contains("/handover") && request.method == "POST" -> {
                            handoverCalls.incrementAndGet()
                            MockResponse().setBody("""{"success":true,"message":"ثبت شد"}""")
                        }
                        else -> MockResponse().setBody("{}")
                    }
                }
            }

            val vm = buildVm()
            withTimeout(3_000) { vm.uiState.first { it.selectedStationCode == "SAW" && !it.isLoading } }
            vm.selectStation("EDGE")
            withTimeout(3_000) { vm.uiState.first { it.selectedStationCode == "EDGE" && it.orders.isNotEmpty() && !it.isLoading } }

            val order = vm.uiState.value.orders.first()
            vm.openQcGateForOrder(order)
            vm.onQcNotApprovedSelected()
            vm.updateQcDefectNotes("لب‌پریدگی لبه")
            vm.attachQcPhotoForTest(photoFile)

            vm.submitQcDefectOrEscalation()
            vm.submitQcDefectOrEscalation()

            withTimeout(3_000) { vm.uiState.first { it.qcGate == null && it.successMessage != null } }
            assertEquals("Photo upload must run once on double-tap", 1, uploadCalls.get())
            assertEquals("Handover must submit once on double-tap", 1, handoverCalls.get())
        }

    @Test
    fun `05_04_F05 workshop_changed live event triggers queue refresh and failed refresh marks queue stale without wiping orders`(): Unit =
        runBlocking {
            val queueRequests = AtomicInteger(0)
            var failNextQueue = false
            val eventsFlow = MutableSharedFlow<LiveEventDto>(extraBufferCapacity = 8)

            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.contains("/wood-industry/collaborations/operators") -> MockResponse().setBody("[]")
                        path.contains("/wood-industry/workstations") -> MockResponse().setBody(
                            """[{"id":"ws-saw","code":"SAW","name":"برش","isActive":true}]""",
                        )
                        path.contains("/wood-industry/offcuts") -> MockResponse().setBody("[]")
                        path.contains("/stations/SAW/queue") -> {
                            val n = queueRequests.incrementAndGet()
                            if (failNextQueue) {
                                MockResponse().setResponseCode(500).setBody("""{"message":"خطای موقت سرور"}""")
                            } else {
                                MockResponse().setBody(
                                    """{"station":{"id":"ws-saw","code":"SAW","name":"برش"},"orders":[{"id":"ord-live-$n","code":"59C0${n}K","projectTitle":"سفارش $n"}]}""",
                                )
                            }
                        }
                        else -> MockResponse().setBody("{}")
                    }
                }
            }

            val vm = buildVm(events = eventsFlow)
            withTimeout(3_000) { vm.uiState.first { it.orders.isNotEmpty() && !it.isLoading } }
            assertEquals("ord-live-1", vm.uiState.value.orders.first().id)
            assertFalse(vm.uiState.value.isQueueStale)

            // Failed refresh via workshop.changed preserves orders and sets isQueueStale = true
            failNextQueue = true
            eventsFlow.emit(LiveEventDto(type = "workshop.changed"))
            withTimeout(3_000) { vm.uiState.first { it.isQueueStale && !it.isLoading } }
            assertEquals("ord-live-1", vm.uiState.value.orders.first().id)
            assertTrue(vm.uiState.value.isQueueStale)

            // Subsequent successful refresh updates orders and clears isQueueStale
            failNextQueue = false
            eventsFlow.emit(LiveEventDto(type = "workshop.changed"))
            withTimeout(3_000) { vm.uiState.first { !it.isQueueStale && it.orders.firstOrNull()?.id != "ord-live-1" } }
            assertFalse(vm.uiState.value.isQueueStale)
            assertTrue(queueRequests.get() >= 3)
        }
}
