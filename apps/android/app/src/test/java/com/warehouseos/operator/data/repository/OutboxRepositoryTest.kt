package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.FakeOutboxDao
import com.warehouseos.operator.data.FakePhotoQueue
import com.warehouseos.operator.data.FakeTokenProvider
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.local.OutboxStatus
import com.warehouseos.operator.data.local.OutboxType
import com.warehouseos.operator.data.remote.ApiService
import com.warehouseos.operator.data.remote.dto.CreateProductRequestBody
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * Two-way sync semantics of the offline outbox:
 *  - PENDING rows drain automatically (FIFO) and are marked SYNCED on 2xx.
 *  - A network failure is transient → stays PENDING, sync() == false (retry).
 *  - A server answer (4xx/5xx/401) is terminal → FAILED with the message,
 *    sync() == true (nothing left to retry), and the row is NOT re-sent on the
 *    next sync — re-sending a rejected row would hammer the API forever.
 *  - FAILED rows come back only via manual retry() / discard().
 */
class OutboxRepositoryTest {

    private lateinit var server: MockWebServer
    private lateinit var dao: FakeOutboxDao
    private lateinit var tokenProvider: FakeTokenProvider
    private lateinit var repo: OutboxRepository

    private lateinit var photos: FakePhotoQueue

    private val json = Json {
        ignoreUnknownKeys = true
        explicitNulls = false
        isLenient = true
    }

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        val api = Retrofit.Builder()
            .baseUrl(server.url("/"))
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(ApiService::class.java)
        dao = FakeOutboxDao()
        photos = FakePhotoQueue()
        tokenProvider = FakeTokenProvider(initialUserId = "u1")
        repo = OutboxRepository(dao, api, photos, tokenProvider)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private suspend fun enqueueIn(locationBarcode: String = "SHELF-1"): OutboxEntity {
        val id = repo.enqueue(
            type = OutboxType.IN,
            locationBarcode = locationBarcode,
            voiceText = null,
            productId = "p1",
            quantity = 3,
            unit = "عدد",
        )
        return dao.all().first { it.clientRequestId == id }
    }

    @Test
    fun `stock op drains via sync endpoint and is marked SYNCED`() = runTest {
        val op = enqueueIn()
        server.enqueue(
            MockResponse().setBody(
                """{"synced":1,"results":[{"clientRequestId":"${op.clientRequestId}","id":"op1","status":"PENDING"}]}""",
            ),
        )

        assertTrue(repo.sync())

        val request = server.takeRequest()
        assertEquals("/sync/operations", request.path)
        val body = request.body.readUtf8()
        assertTrue(body.contains("\"clientRequestId\":\"${op.clientRequestId}\""))
        assertTrue(body.contains("\"locationBarcode\":\"SHELF-1\""))
        // ردیف‌های SYNCED از صف پاک می‌شوند — سرویس حالا صاحب رکورد است.
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `new product request posts to product requests endpoint and is marked SYNCED`() = runTest {
        repo.enqueueProductRequest(
            CreateProductRequestBody(
                name = "لنت ترمز پراید",
                brandName = "سایپا",
                quantity = 2,
                unit = "جفت",
                locationBarcode = "SHELF-2",
            ),
        )
        val op = dao.all().single()
        assertEquals(OutboxType.NEW_PRODUCT_REQUEST, op.type)

        server.enqueue(MockResponse().setBody("""{"id":"req-1","status":"PENDING"}"""))
        assertTrue(repo.sync())

        val request = server.takeRequest()
        assertEquals("/product-requests", request.path)
        val body = request.body.readUtf8()
        assertTrue(body.contains("لنت ترمز پراید"))
        assertTrue(body.contains("SHELF-2"))
        // هم‌اهنگ با مسیر batch: ردیفِ ارسال‌شده از صف پاک می‌شود.
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `legacy blank quotation rows in outbox are safely discarded on sync`() = runTest {
        dao.insert(
            OutboxEntity(
                clientRequestId = "bq-legacy",
                type = OutboxType.LEGACY_BLANK_QUOTATION,
                locationBarcode = "",
                voiceText = null,
                productId = null,
                quantity = 1,
                unit = null,
                status = OutboxStatus.PENDING,
                payload = "{}",
                userId = "u1",
            ),
        )

        assertTrue(repo.sync())
        assertTrue(dao.all().isEmpty())
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `network failure keeps rows PENDING and sync returns false`() = runTest {
        enqueueIn()
        server.enqueue(
            MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START),
        )

        assertFalse(repo.sync())
        assertEquals(OutboxStatus.PENDING, dao.all().single().status)
        // باز هم sync شود — باز هم PENDING می‌ماند (مقاوم در برابر قطعی).
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))
        assertFalse(repo.sync())
        assertEquals(OutboxStatus.PENDING, dao.all().single().status)
    }

    @Test
    fun `server rejection is terminal FAILED - sync returns true and row is not re-sent`() = runTest {
        enqueueIn()
        server.enqueue(
            MockResponse().setResponseCode(400)
                .setBody("""{"message":"موقعیت SHELF-1 پیدا نشد"}"""),
        )

        // سرور جواب داده — چیزی برای retry نیست؛ worker نباید دوباره تلاش کند.
        assertTrue(repo.sync())
        val op = dao.all().single()
        assertEquals(OutboxStatus.FAILED, op.status)
        assertEquals("موقعیت SHELF-1 پیدا نشد", op.lastError)

        // sync بعدی نباید دوباره ردیف ردشده را بفرستد — تعداد درخواست‌ها همان ۱ می‌ماند.
        assertTrue(repo.sync())
        assertEquals(1, server.requestCount)
    }

    @Test
    fun `retry moves a FAILED row back to PENDING and it drains again`() = runTest {
        enqueueIn()
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"message":"no"}"""))
        repo.sync()
        assertEquals(OutboxStatus.FAILED, dao.all().single().status)

        repo.retry(dao.all().single().clientRequestId)
        assertEquals(OutboxStatus.PENDING, dao.all().single().status)

        val retriedId = dao.all().single().clientRequestId
        server.enqueue(
            MockResponse().setBody(
                """{"synced":1,"results":[{"clientRequestId":"$retriedId","id":"op1","status":"PENDING"}]}""",
            ),
        )
        assertTrue(repo.sync())
        // ارسال موفق = ردیف از صف پاک شده.
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `discard removes a rejected row`() = runTest {
        val op = enqueueIn()
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"message":"no"}"""))
        repo.sync()
        assertEquals(1, dao.all().size)

        repo.discard(op.clientRequestId)
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `empty outbox syncs without touching the network`() = runTest {
        assertTrue(repo.sync())
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `work task tick posts to work-tasks sync endpoint and is cleared on OK`() = runTest {
        repo.enqueueWorkTaskTick(taskId = "task-1", itemId = "item-1")
        val op = dao.all().single()
        assertEquals(OutboxType.WORK_TASK_TICK, op.type)

        server.enqueue(
            MockResponse().setBody(
                """{"results":[{"clientMutationId":"${op.clientRequestId}","taskId":"task-1","itemId":"item-1","status":"OK"}]}""",
            ),
        )
        assertTrue(repo.sync())

        val request = server.takeRequest()
        assertEquals("/work-tasks/sync", request.path)
        val body = request.body.readUtf8()
        assertTrue(body.contains("\"taskId\":\"task-1\""))
        assertTrue(body.contains("\"itemId\":\"item-1\""))
        // OK = سرور قلم را DONE می‌داند → ردیف از صف پاک می‌شود.
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `work task tick rejected by server is FAILED with persian message and not re-sent`() = runTest {
        repo.enqueueWorkTaskTick(taskId = "task-1", itemId = "item-1")
        val op = dao.all().single()
        server.enqueue(
            MockResponse().setBody(
                """{"results":[{"clientMutationId":"${op.clientRequestId}","taskId":"task-1","itemId":"item-1","status":"TASK_CANCELLED"}]}""",
            ),
        )

        assertTrue(repo.sync())
        val row = dao.all().single()
        assertEquals(OutboxStatus.FAILED, row.status)
        assertEquals("کار لغو شده است", row.lastError)

        // sync بعدی ردیف ردشده را دوباره نمی‌فرستد.
        assertTrue(repo.sync())
        assertEquals(1, server.requestCount)
    }

    @Test
    fun `work task tick network failure keeps row PENDING and sync returns false`() = runTest {
        repo.enqueueWorkTaskTick(taskId = "task-1", itemId = "item-1")
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.DISCONNECT_AT_START))

        assertFalse(repo.sync())
        val row = dao.all().single()
        assertEquals(OutboxStatus.PENDING, row.status)
        assertEquals(OutboxType.WORK_TASK_TICK, row.type)
    }

    @Test
    fun `work task tick with corrupt payload is marked FAILED locally`() = runTest {
        dao.insert(
            OutboxEntity(
                clientRequestId = "tick-corrupt",
                type = OutboxType.WORK_TASK_TICK,
                locationBarcode = "",
                voiceText = null,
                productId = null,
                quantity = 0,
                unit = null,
                status = OutboxStatus.PENDING,
                payload = "{not json",
                userId = "u1",
            ),
        )

        assertTrue(repo.sync())
        val op = dao.all().single()
        assertEquals(OutboxStatus.FAILED, op.status)
        assertEquals("bad payload", op.lastError)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `product request with corrupt payload is marked FAILED locally`() = runTest {
        // payload را دستکاری می‌کنیم تا مثل خرابی دیسک باشد.
        dao.insert(
            OutboxEntity(
                clientRequestId = "corrupt",
                type = OutboxType.NEW_PRODUCT_REQUEST,
                locationBarcode = "SHELF-1",
                voiceText = null,
                productId = null,
                quantity = 1,
                unit = "عدد",
                status = OutboxStatus.PENDING,
                payload = "{not json",
                userId = "u1",
            ),
        )

        assertTrue(repo.sync())
        val op = dao.all().single()
        assertEquals(OutboxStatus.FAILED, op.status)
        assertEquals("bad payload", op.lastError)
        assertEquals(0, server.requestCount)
    }
    /**
     * عکسِ یک عملیاتِ ردشده باید با آن رد شود.
     *
     * فیلترِ صفِ عکس می‌گوید «تا ردیفِ outbox هست، آپلود نکن». ردیفِ FAILED هم
     * می‌ماند — پس بدون این، عکس برای همیشه و بی‌صدا در صف قفل می‌شد و کارگر
     * هیچ‌وقت نمی‌فهمید چرا آپلود نمی‌شود.
     */
    @Test
    fun `رد شدن عملیات، عکسش را هم رد می‌کند`() = runTest {
        enqueueIn()
        server.enqueue(MockResponse().setResponseCode(400).setBody("""{"message":"bad"}"""))

        repo.sync()

        assertEquals(listOf(dao.all().single().clientRequestId), photos.failed)
    }

    @Test
    fun `تلاش دوباره‌ی عملیات، عکسش را هم به صف برمی‌گرداند`() = runTest {
        enqueueIn()
        val id = dao.all().single().clientRequestId

        repo.retry(id)

        assertEquals(listOf(id), photos.requeued)
    }

    @Test
    fun `stock op with server ERROR status in batch stays FAILED and fails its photo without deleting data`() = runTest {
        val okOp = enqueueIn("SHELF-OK")
        val errOp = enqueueIn("SHELF-BAD")
        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "synced": 1,
                  "results": [
                    {"clientRequestId": "${okOp.clientRequestId}", "id": "srv-1", "status": "PENDING"},
                    {"clientRequestId": "${errOp.clientRequestId}", "id": "", "status": "ERROR", "message": "موجودی کافی نیست"}
                  ]
                }
                """.trimIndent(),
            ),
        )

        assertTrue(repo.sync())

        val remaining = dao.all()
        assertEquals(1, remaining.size)
        val failed = remaining.single()
        assertEquals(errOp.clientRequestId, failed.clientRequestId)
        assertEquals(OutboxStatus.FAILED, failed.status)
        assertEquals("موجودی کافی نیست", failed.lastError)
        assertEquals(listOf(errOp.clientRequestId), photos.failed)
    }

    @Test
    fun `stock op missing from server results is marked FAILED and fails its photo`() = runTest {
        val op = enqueueIn("SHELF-MISSING")
        server.enqueue(
            MockResponse().setBody("""{"synced":0,"results":[]}"""),
        )

        assertTrue(repo.sync())

        val row = dao.all().single()
        assertEquals(op.clientRequestId, row.clientRequestId)
        assertEquals(OutboxStatus.FAILED, row.status)
        assertEquals("پاسخی از سرور نیامد", row.lastError)
        assertEquals(listOf(op.clientRequestId), photos.failed)
    }

    @Test
    fun `transient 502 and 503 server errors keep outbox rows PENDING and do not fail attached photos`() = runTest {
        val op = enqueueIn("SHELF-503")
        server.enqueue(MockResponse().setResponseCode(503).setBody("""{"message":"Service Unavailable"}"""))

        assertFalse(repo.sync())
        val row = dao.all().single()
        assertEquals(OutboxStatus.PENDING, row.status)
        assertTrue(photos.failed.isEmpty())

        // اتصال برگشت و ۲xx رسید -> همان ردیف بدون تکرار ارسال و پاک می‌شود
        server.enqueue(
            MockResponse().setBody(
                """{"synced":1,"results":[{"clientRequestId":"${op.clientRequestId}","id":"op1","status":"PENDING"}]}""",
            ),
        )
        assertTrue(repo.sync())
        assertTrue(dao.all().isEmpty())
    }

    @Test
    fun `401 unauthorized keeps rows PENDING and does not lose captured work`() = runTest {
        enqueueIn("SHELF-401")
        server.enqueue(MockResponse().setResponseCode(401))

        assertFalse(repo.sync())
        assertEquals(OutboxStatus.PENDING, dao.all().single().status)
        assertTrue(photos.failed.isEmpty())
    }

    @Test
    fun `product request and barcode link send clientRequestId for idempotency`() = runTest {
        repo.enqueueProductRequest(
            CreateProductRequestBody(name = "فیلتر هوا", quantity = 1),
        )
        repo.enqueueBarcodeLink(productId = "p-1", barcode = "6260000123456")

        val prOp = dao.all().first { it.type == OutboxType.NEW_PRODUCT_REQUEST }
        val bcOp = dao.all().first { it.type == OutboxType.BARCODE_LINK }

        server.enqueue(MockResponse().setBody("""{"id":"req-1","status":"PENDING"}"""))
        server.enqueue(MockResponse().setBody("""{"id":"bc-1","barcode":"6260000123456","productId":"p-1","alreadyLinked":false}"""))

        assertTrue(repo.sync())

        val req1 = server.takeRequest()
        assertEquals("/product-requests", req1.path)
        assertTrue(req1.body.readUtf8().contains("\"clientRequestId\":\"${prOp.clientRequestId}\""))

        val req2 = server.takeRequest()
        assertEquals("/barcode/link", req2.path)
        assertTrue(req2.body.readUtf8().contains("\"clientRequestId\":\"${bcOp.clientRequestId}\""))
    }

    @Test
    fun `shared tablet user switch isolates outbox rows so user B never sees or syncs user A work`() = runTest {
        val opA = enqueueIn("SHELF-A")
        assertEquals(1, repo.unsyncedCount.first())

        // خروج کاربر A و ورود کاربر B روی همان تبلت
        tokenProvider.switchUser("u2")
        assertEquals(0, repo.unsyncedCount.first())
        assertTrue(repo.sync())
        assertEquals(0, server.requestCount)
        // ردیف کاربر A همچنان دست‌نخورده و PENDING باقی مانده است
        assertEquals(1, dao.all().size)
        assertEquals("u1", dao.all().single().userId)

        // بازگشت کاربر A -> صف خودش به‌سلامت ارسال می‌شود
        tokenProvider.switchUser("u1")
        assertEquals(1, repo.unsyncedCount.first())
        server.enqueue(
            MockResponse().setBody(
                """{"synced":1,"results":[{"clientRequestId":"${opA.clientRequestId}","id":"op-a","status":"PENDING"}]}""",
            ),
        )
        assertTrue(repo.sync())
        assertEquals(1, server.requestCount)
        assertTrue(dao.all().isEmpty())
    }

}
