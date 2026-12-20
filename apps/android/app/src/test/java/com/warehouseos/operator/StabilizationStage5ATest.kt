package com.warehouseos.operator

import com.warehouseos.operator.data.FakeAppSettings
import com.warehouseos.operator.data.FakeChatAttachmentFileAccess
import com.warehouseos.operator.data.FakeChatDao
import com.warehouseos.operator.data.FakeSharedPreferences
import com.warehouseos.operator.data.notifications.EventsSocket
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.repository.ChatRepository
import com.warehouseos.operator.data.session.AuthUser
import com.warehouseos.operator.data.session.SecureTokenStore
import com.warehouseos.operator.data.sync.SyncRequester
import com.warehouseos.operator.di.NetworkModule
import com.warehouseos.operator.ui.screens.notifications.NotificationsViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.setMain
import kotlinx.coroutines.withTimeout
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import java.io.File
import java.nio.file.Files
import java.util.concurrent.TimeUnit

@OptIn(ExperimentalCoroutinesApi::class)
class StabilizationStage5ATest {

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
        tempDir = Files.createTempDirectory("kardo-stab5a").toFile()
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

    @Test
    fun `STAB-68 acknowledgeBulletin preserves actionBanner across openBulletin detail reload`(): Unit =
        runBlocking {
            val prefs = FakeSharedPreferences()
            val store = SecureTokenStore(prefs)
            store.saveSession("jwt-staff", AuthUser("u1", "op1", "کاربر آزمایش", "STAFF"))

            var acked = false
            server.dispatcher = object : Dispatcher() {
                override fun dispatch(request: RecordedRequest): MockResponse {
                    val path = request.path.orEmpty()
                    return when {
                        path.startsWith("/notifications/bulletins/bul-1/acknowledge") && request.method == "POST" -> {
                            acked = true
                            MockResponse().setBody("""{"acknowledged":true,"version":2}""")
                        }
                        path.startsWith("/notifications/bulletins/bul-1") && request.method == "GET" ->
                            MockResponse().setBody(
                                """{
                                  "id":"bul-1",
                                  "title":"ابلاغ شیفت",
                                  "message":"شروع ساعت ۷:۳۰",
                                  "type":"ANNOUNCEMENT",
                                  "status":"PUBLISHED",
                                  "currentVersion":2,
                                  "requiresAck":true,
                                  "allowComments":true,
                                  "myState":{"isRecipient":true,"isReadCurrent":true,"isAckedCurrent":$acked,"needsAck":${!acked}},
                                  "comments":[],
                                  "revisions":[]
                                }""",
                            )
                        path.startsWith("/notifications/bulletins") && request.method == "GET" ->
                            MockResponse().setBody(
                                """{"items":[],"total":0,"unreadCount":0,"pendingAckCount":0,"canManage":false,"retractedIds":[]}""",
                            )
                        path.startsWith("/notifications") ->
                            MockResponse().setBody("""{"items":[],"total":0,"unread":0,"totalAll":0}""")
                        else -> MockResponse().setResponseCode(404)
                    }
                }
            }

            val chatRepo = ChatRepository(
                api = api,
                chatDao = FakeChatDao(),
                tokenProvider = store,
                syncRequester = object : SyncRequester { override fun requestSync() = Unit },
                files = FakeChatAttachmentFileAccess(tempDir),
                json = json,
            )
            val eventsSocket = EventsSocket(
                tokenStore = store,
                settings = FakeAppSettings(),
                chatRepository = null,
                notifier = null,
                json = json,
                okHttpClient = client,
            )
            val vm = NotificationsViewModel(chatRepo, eventsSocket)

            vm.openBulletin("bul-1")
            withTimeout(3_000) { vm.uiState.first { it.selectedBulletin?.id == "bul-1" && !it.detailLoading } }

            vm.acknowledgeBulletin("bul-1")
            delay(200)

            val banner = vm.uiState.value.actionBanner.orEmpty()
            assertTrue(
                "STAB-68: actionBanner must remain visible after openBulletin reloads details, got: '$banner'",
                banner.contains("تأیید شد"),
            )
        }
}
