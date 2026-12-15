package com.warehouseos.operator.data.repository

import com.warehouseos.operator.data.FakeOutboxDao
import com.warehouseos.operator.data.FakePhotoQueue
import com.warehouseos.operator.data.FakeTokenProvider
import com.warehouseos.operator.data.local.WorkTaskDao
import com.warehouseos.operator.data.local.WorkTaskEntity
import com.warehouseos.operator.data.local.WorkTaskItemEntity
import com.warehouseos.operator.data.remote.ApiResult
import com.warehouseos.operator.data.remote.ApiService
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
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

class WorkTaskRepositoryTest {

    private class FakeWorkTaskDao : WorkTaskDao {
        private val tasksMap = LinkedHashMap<String, WorkTaskEntity>()
        private val itemsMap = LinkedHashMap<String, WorkTaskItemEntity>()
        private val revision = MutableStateFlow(0)

        override fun observeAll(userId: String): Flow<List<WorkTaskEntity>> =
            revision.map {
                tasksMap.values.filter { it.userId == userId }.sortedByDescending { t -> t.createdAt }
            }

        override fun observeTask(taskId: String, userId: String): Flow<WorkTaskEntity?> =
            revision.map { tasksMap[taskId]?.takeIf { it.userId == userId } }

        override fun observeItems(taskId: String, userId: String): Flow<List<WorkTaskItemEntity>> =
            revision.map {
                itemsMap.values.filter { it.taskId == taskId && it.userId == userId }.sortedBy { it.position }
            }

        override suspend fun clearForUser(userId: String) {
            tasksMap.entries.removeIf { it.value.userId == userId }
            revision.value++
        }

        override suspend fun clearItemsForUser(userId: String) {
            itemsMap.entries.removeIf { it.value.userId == userId }
            revision.value++
        }

        override suspend fun deleteOrphanedItems() {
            val validTaskIds = tasksMap.keys
            itemsMap.entries.removeIf { it.value.taskId !in validTaskIds }
            revision.value++
        }

        override suspend fun deleteItemsForTask(taskId: String, userId: String) {
            itemsMap.entries.removeIf { it.value.taskId == taskId && it.value.userId == userId }
            revision.value++
        }

        override suspend fun upsertTasks(tasks: List<WorkTaskEntity>) {
            tasks.forEach { tasksMap[it.id] = it }
            revision.value++
        }

        override suspend fun upsertItems(items: List<WorkTaskItemEntity>) {
            items.forEach { itemsMap[it.id] = it }
            revision.value++
        }

        override suspend fun markItemDone(taskId: String, itemId: String, userId: String): Int {
            val item = itemsMap[itemId] ?: return 0
            if (item.taskId != taskId || item.userId != userId || item.status != "PENDING") return 0
            itemsMap[itemId] = item.copy(status = "DONE")
            revision.value++
            return 1
        }

        override suspend fun bumpTaskProgress(taskId: String, userId: String) {
            val task = tasksMap[taskId] ?: return
            if (task.userId != userId || task.status == "CANCELLED" || task.doneItems >= task.totalItems) return
            val nextDone = task.doneItems + 1
            val nextStatus = when {
                nextDone == task.totalItems -> "COMPLETED"
                nextDone > 0 && task.status == "PENDING" -> "IN_PROGRESS"
                else -> task.status
            }
            tasksMap[taskId] = task.copy(doneItems = nextDone, status = nextStatus)
            revision.value++
        }

        fun allItems(): List<WorkTaskItemEntity> = itemsMap.values.toList()
    }

    private lateinit var server: MockWebServer
    private lateinit var taskDao: FakeWorkTaskDao
    private lateinit var outboxDao: FakeOutboxDao
    private lateinit var tokenProvider: FakeTokenProvider
    private lateinit var repo: WorkTaskRepository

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
        taskDao = FakeWorkTaskDao()
        outboxDao = FakeOutboxDao()
        tokenProvider = FakeTokenProvider(initialUserId = "u1")
        val outbox = OutboxRepository(outboxDao, api, FakePhotoQueue(), tokenProvider)
        repo = WorkTaskRepository(api, taskDao, outbox, tokenProvider)
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `refresh cleans up orphaned work_task_item rows when tasks disappear`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """[{"id":"t1","status":"PENDING","kind":"PICK","doneItems":0,"totalItems":1}]""",
            ),
        )
        assertTrue(repo.refresh() is ApiResult.Success)

        server.enqueue(
            MockResponse().setBody(
                """{"id":"t1","status":"PENDING","kind":"PICK","doneItems":0,"totalItems":1,"items":[{"id":"i1","taskId":"t1","status":"PENDING","quantity":2}]}""",
            ),
        )
        assertTrue(repo.fetchDetail("t1") is ApiResult.Success)
        assertEquals(1, taskDao.allItems().size)

        // Now t1 disappears from /work-tasks/mine (e.g. completed or reassigned)
        server.enqueue(MockResponse().setBody("""[]"""))
        assertTrue(repo.refresh() is ApiResult.Success)

        assertTrue(repo.tasks.first().isEmpty())
        assertTrue(taskDao.allItems().isEmpty())
    }

    @Test
    fun `refresh and fetchDetail preserve pending offline WORK_TASK_TICK mutations`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """[{"id":"t1","status":"PENDING","kind":"PICK","doneItems":0,"totalItems":2}]""",
            ),
        )
        assertTrue(repo.refresh() is ApiResult.Success)

        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "id": "t1",
                  "status": "PENDING",
                  "kind": "PICK",
                  "doneItems": 0,
                  "totalItems": 2,
                  "items": [
                    {"id": "i1", "taskId": "t1", "status": "PENDING", "quantity": 1},
                    {"id": "i2", "taskId": "t1", "status": "PENDING", "quantity": 1}
                  ]
                }
                """.trimIndent(),
            ),
        )
        assertTrue(repo.fetchDetail("t1") is ApiResult.Success)

        // Operator ticks i1 offline
        assertTrue(repo.tick("t1", "i1"))
        assertEquals(1, repo.observeTask("t1").first()?.doneItems)
        assertEquals("IN_PROGRESS", repo.observeTask("t1").first()?.status)

        // Background poll refreshes from server before outbox syncs
        server.enqueue(
            MockResponse().setBody(
                """[{"id":"t1","status":"PENDING","kind":"PICK","doneItems":0,"totalItems":2}]""",
            ),
        )
        assertTrue(repo.refresh() is ApiResult.Success)

        val taskAfterRefresh = repo.observeTask("t1").first()!!
        assertEquals(1, taskAfterRefresh.doneItems)
        assertEquals("IN_PROGRESS", taskAfterRefresh.status)

        // Detail fetch also returns server PENDING for i1, but local pending tick keeps i1 DONE
        server.enqueue(
            MockResponse().setBody(
                """
                {
                  "id": "t1",
                  "status": "PENDING",
                  "kind": "PICK",
                  "doneItems": 0,
                  "totalItems": 2,
                  "items": [
                    {"id": "i1", "taskId": "t1", "status": "PENDING", "quantity": 1},
                    {"id": "i2", "taskId": "t1", "status": "PENDING", "quantity": 1}
                  ]
                }
                """.trimIndent(),
            ),
        )
        assertTrue(repo.fetchDetail("t1") is ApiResult.Success)

        val itemsAfterDetail = repo.observeItems("t1").first()
        assertEquals("DONE", itemsAfterDetail.first { it.id == "i1" }.status)
        assertEquals("PENDING", itemsAfterDetail.first { it.id == "i2" }.status)
        assertEquals(1, repo.observeTask("t1").first()?.doneItems)
        assertEquals("IN_PROGRESS", repo.observeTask("t1").first()?.status)
    }

    @Test
    fun `cached tasks are isolated per userId when switching accounts on shared tablet`() = runTest {
        server.enqueue(
            MockResponse().setBody(
                """[{"id":"t-u1","status":"PENDING","kind":"PICK","doneItems":0,"totalItems":1}]""",
            ),
        )
        assertTrue(repo.refresh() is ApiResult.Success)
        assertEquals(1, repo.tasks.first().size)

        tokenProvider.switchUser("u2")
        assertTrue(repo.tasks.first().isEmpty())
        assertEquals(null, repo.observeTask("t-u1").first())
    }
}
