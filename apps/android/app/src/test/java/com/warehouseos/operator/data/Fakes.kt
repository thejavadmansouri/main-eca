package com.warehouseos.operator.data

import com.warehouseos.operator.data.chat.ChatAttachmentFileAccess
import com.warehouseos.operator.data.local.CatalogDao
import com.warehouseos.operator.data.local.CatalogProductEntity
import com.warehouseos.operator.data.local.ChatDao
import com.warehouseos.operator.data.local.ChatDraftEntity
import com.warehouseos.operator.data.local.ChatOutboxEntity
import com.warehouseos.operator.data.local.ChatOutboxStatus
import com.warehouseos.operator.data.local.OutboxDao
import com.warehouseos.operator.data.local.OutboxEntity
import com.warehouseos.operator.data.local.OutboxStatus
import com.warehouseos.operator.data.session.SessionCleanup
import com.warehouseos.operator.data.session.TokenProvider
import java.io.File
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.map

/**
 * In-memory [TokenProvider] for multi-user / shared-tablet repository tests.
 */
class FakeTokenProvider(
    initialUserId: String? = "u1",
    initialToken: String? = "tok-u1",
) : TokenProvider {
    private var token: String? = initialToken
    private val _userId = MutableStateFlow(initialUserId)
    override val activeUserIdFlow: StateFlow<String?> = _userId.asStateFlow()

    override fun currentToken(): String? = token
    override fun currentUserId(): String? = _userId.value

    fun switchUser(userId: String?, token: String? = userId?.let { "tok-$it" }) {
        this.token = token
        _userId.value = userId
    }
}

class FakeSessionCleanup : SessionCleanup {
    val endedUserIds = mutableListOf<String?>()
    override suspend fun onSessionEnded(previousUserId: String?) {
        endedUserIds += previousUserId
    }
}

/**
 * In-memory [OutboxDao] for repository tests — mirrors user-scoped Room DAO
 * semantics (FIFO drain, status updates, reactive flows per userId).
 */
class FakeOutboxDao : OutboxDao {

    private val rows = LinkedHashMap<String, OutboxEntity>()
    private val revision = MutableStateFlow(0)

    override suspend fun insert(op: OutboxEntity) {
        rows.putIfAbsent(op.clientRequestId, op)
        recompute()
    }

    override suspend fun getSyncable(userId: String): List<OutboxEntity> =
        rows.values
            .filter { it.status == OutboxStatus.PENDING && it.userId == userId }
            .sortedBy { it.createdAt }

    override suspend fun updateStatus(id: String, status: String, attempts: Int, error: String?) {
        val cur = rows[id] ?: return
        rows[id] = cur.copy(status = status, attemptCount = attempts, lastError = error)
        recompute()
    }

    override suspend fun retry(id: String) {
        val cur = rows[id] ?: return
        rows[id] = cur.copy(status = OutboxStatus.PENDING, attemptCount = 0, lastError = null)
        recompute()
    }

    override fun unsyncedCount(userId: String): Flow<Int> =
        revision.map {
            rows.values.count {
                it.userId == userId && (it.status == OutboxStatus.PENDING || it.status == OutboxStatus.FAILED)
            }
        }

    override fun failed(userId: String): Flow<List<OutboxEntity>> =
        revision.map {
            rows.values
                .filter { it.userId == userId && it.status == OutboxStatus.FAILED }
                .sortedByDescending { it.createdAt }
        }

    override fun unsyncedOfType(type: String, userId: String): Flow<List<OutboxEntity>> =
        revision.map {
            rows.values
                .filter { it.userId == userId && it.type == type && it.status != OutboxStatus.SYNCED }
                .sortedBy { it.createdAt }
        }

    override suspend fun pendingOfType(type: String, userId: String): List<OutboxEntity> =
        rows.values
            .filter { it.userId == userId && it.type == type && it.status == OutboxStatus.PENDING }
            .sortedBy { it.createdAt }

    override suspend fun delete(id: String): Int {
        val removed = rows.remove(id) != null
        recompute()
        return if (removed) 1 else 0
    }

    override suspend fun clearSynced(userId: String) {
        rows.entries.removeIf { it.value.status == OutboxStatus.SYNCED && it.value.userId == userId }
        recompute()
    }

    fun all(): List<OutboxEntity> = rows.values.toList()

    private fun recompute() {
        revision.value++
    }
}

/**
 * In-memory [CatalogDao] for repository tests — mirrors the Room DAO's
 * replace-upsert, delete, count and maxUpdatedAt semantics.
 */
class FakeCatalogDao : CatalogDao {

    private val rows = LinkedHashMap<String, CatalogProductEntity>()
    private val _count = MutableStateFlow(0)

    override suspend fun upsertAll(products: List<CatalogProductEntity>) {
        products.forEach { rows[it.id] = it }
        _count.value = rows.size
    }

    override suspend fun deleteByIds(ids: List<String>) {
        ids.forEach(rows::remove)
        _count.value = rows.size
    }

    override suspend fun count(): Int = rows.size

    override fun countFlow(): Flow<Int> = _count

    override suspend fun maxUpdatedAt(): Long? = rows.values.maxOfOrNull { it.updatedAt }

    override suspend fun getAll(): List<CatalogProductEntity> = rows.values.toList()

    override suspend fun candidates(
        token: String,
        raw: String,
        limit: Int,
    ): List<CatalogProductEntity> =
        rows.values
            .filter { !it.deleted }
            .filter {
                it.searchTokens.contains(token) ||
                    it.name.contains(token) ||
                    it.sku == raw ||
                    it.partNumber == raw ||
                    it.barcodes.contains(token)
            }
            .take(limit)

    override suspend fun byBarcode(code: String): List<CatalogProductEntity> =
        rows.values
            .filter { !it.deleted }
            .filter { row ->
                row.barcodeList().any { it == code }
            }
            .take(5)

    override suspend fun byId(id: String): CatalogProductEntity? = rows[id]

    override suspend fun bySku(sku: String): CatalogProductEntity? =
        rows.values.firstOrNull { it.sku == sku }

    fun all(): List<CatalogProductEntity> = rows.values.toList()
}

/** بدلِ صفِ عکس — هر سه قلابی که outbox صدا می‌زند ثبت می‌شوند تا تست ببیندشان. */
class FakePhotoQueue : com.warehouseos.operator.data.repository.PhotoQueue {
    val discarded = mutableListOf<String>()
    val failed = mutableListOf<String>()
    val requeued = mutableListOf<String>()

    override suspend fun discardFor(clientRequestId: String) {
        discarded += clientRequestId
    }

    override suspend fun failFor(clientRequestId: String, reason: String) {
        failed += clientRequestId
    }

    override suspend fun requeueFor(clientRequestId: String) {
        requeued += clientRequestId
    }
}

/** In-memory catalog-ready flag. */
class FakeCatalogReadyFlag : com.warehouseos.operator.data.settings.CatalogReadyFlag {
    private var ready = false
    override fun isCatalogReady(): Boolean = ready
    override fun setCatalogReady(ready: Boolean) {
        this.ready = ready
    }
}

/**
 * In-memory [android.content.SharedPreferences] so the encrypted session store
 * can be exercised on the JVM. Same semantics the store relies on: values
 * survive reads, `clear()` empties everything, `edit {}` applies immediately.
 */
class FakeSharedPreferences : android.content.SharedPreferences {

    private val values = mutableMapOf<String, Any?>()

    /** Raw view for assertions (e.g. "did anything get written at all?"). */
    val raw: Map<String, Any?> get() = values.toMap()

    override fun getAll(): MutableMap<String, *> = values.toMutableMap()

    override fun getString(key: String?, defValue: String?): String? =
        values[key] as? String ?: defValue

    override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? =
        @Suppress("UNCHECKED_CAST")
        (values[key] as? MutableSet<String>) ?: defValues

    override fun getInt(key: String?, defValue: Int): Int = values[key] as? Int ?: defValue

    override fun getLong(key: String?, defValue: Long): Long = values[key] as? Long ?: defValue

    override fun getFloat(key: String?, defValue: Float): Float = values[key] as? Float ?: defValue

    override fun getBoolean(key: String?, defValue: Boolean): Boolean =
        values[key] as? Boolean ?: defValue

    override fun contains(key: String?): Boolean = values.containsKey(key)

    override fun edit(): android.content.SharedPreferences.Editor = Editor()

    override fun registerOnSharedPreferenceChangeListener(
        listener: android.content.SharedPreferences.OnSharedPreferenceChangeListener?,
    ) = Unit

    override fun unregisterOnSharedPreferenceChangeListener(
        listener: android.content.SharedPreferences.OnSharedPreferenceChangeListener?,
    ) = Unit

    private inner class Editor : android.content.SharedPreferences.Editor {
        private val staged = mutableMapOf<String, Any?>()
        private var clear = false

        override fun putString(key: String?, value: String?) = apply(key, value)

        override fun putStringSet(key: String?, values: MutableSet<String>?) = apply(key, values)

        override fun putInt(key: String?, value: Int) = apply(key, value)

        override fun putLong(key: String?, value: Long) = apply(key, value)

        override fun putFloat(key: String?, value: Float) = apply(key, value)

        override fun putBoolean(key: String?, value: Boolean) = apply(key, value)

        override fun remove(key: String?) = apply(key, REMOVED)

        override fun clear(): android.content.SharedPreferences.Editor = also { clear = true }

        override fun commit(): Boolean {
            flush()
            return true
        }

        override fun apply() = flush()

        private fun apply(key: String?, value: Any?): android.content.SharedPreferences.Editor {
            if (key != null) staged[key] = value
            return this
        }

        private fun flush() {
            if (clear) values.clear()
            staged.forEach { (k, v) -> if (v === REMOVED) values.remove(k) else values[k] = v }
        }
    }

    private companion object {
        val REMOVED = Any()
    }
}

/**
 * Records watcher start/stop instead of touching a real foreground service.
 * The login flow's whole point is "sign in ⇒ start ringing for pick tasks",
 * so this is the observable under test there.
 */
class FakeWorkTaskWatcher : com.warehouseos.operator.data.notifications.WorkTaskWatcher {
    var startCount = 0
        private set
    var stopCount = 0
        private set

    val running: Boolean get() = startCount > stopCount

    override fun start() {
        startCount++
    }

    override fun stop() {
        stopCount++
    }
}

/** In-memory settings, so login tests never need a real Android Context. */
class FakeAppSettings(
    private var url: String = "http://10.0.0.9:3000",
) : com.warehouseos.operator.data.settings.AppSettings {
    override fun baseUrl(): String = url

    override fun setBaseUrl(url: String) {
        this.url = com.warehouseos.operator.data.settings.SettingsStore.normalizeBaseUrl(url)
    }
}

/**
 * In-memory [ChatDao] mirroring Room user-scoped outbox + draft semantics for JVM tests.
 */
class FakeChatDao : ChatDao {

    private val outbox = LinkedHashMap<String, ChatOutboxEntity>()
    private val drafts = LinkedHashMap<Pair<String, String>, String>()
    private val rev = MutableStateFlow(0)

    override suspend fun upsertOutbox(item: ChatOutboxEntity) {
        outbox[item.clientMessageId] = item
        rev.value++
    }

    override fun observeOutboxForConversation(
        userId: String,
        conversationKey: String,
    ): Flow<List<ChatOutboxEntity>> = rev.map {
        outbox.values
            .filter { it.userId == userId && it.conversationKey == conversationKey }
            .sortedBy { it.createdAt }
    }

    override fun observePendingCount(userId: String): Flow<Int> = rev.map {
        outbox.values.count {
            it.userId == userId && (it.status == ChatOutboxStatus.PENDING || it.status == ChatOutboxStatus.FAILED)
        }
    }

    override suspend fun getPendingOutbox(userId: String): List<ChatOutboxEntity> =
        outbox.values
            .filter { it.userId == userId && it.status == ChatOutboxStatus.PENDING }
            .sortedBy { it.createdAt }

    override suspend fun getOutboxItem(clientMessageId: String, userId: String): ChatOutboxEntity? =
        outbox[clientMessageId]?.takeIf { it.userId == userId }

    override suspend fun updateOutboxAttachments(
        clientMessageId: String,
        userId: String,
        attachmentsJson: String,
    ) {
        val cur = outbox[clientMessageId] ?: return
        if (cur.userId != userId) return
        outbox[clientMessageId] = cur.copy(localAttachmentsJson = attachmentsJson)
        rev.value++
    }

    override suspend fun updateOutboxStatus(
        clientMessageId: String,
        userId: String,
        status: String,
        attempts: Int,
        error: String?,
    ) {
        val cur = outbox[clientMessageId] ?: return
        if (cur.userId != userId) return
        outbox[clientMessageId] = cur.copy(status = status, attemptCount = attempts, lastError = error)
        rev.value++
    }

    override suspend fun retryOutboxItem(clientMessageId: String, userId: String) {
        val cur = outbox[clientMessageId] ?: return
        if (cur.userId != userId) return
        outbox[clientMessageId] = cur.copy(status = ChatOutboxStatus.PENDING, attemptCount = 0, lastError = null)
        rev.value++
    }

    override suspend fun deleteOutboxItem(clientMessageId: String, userId: String): Int {
        val cur = outbox[clientMessageId] ?: return 0
        if (cur.userId != userId) return 0
        outbox.remove(clientMessageId)
        rev.value++
        return 1
    }

    override suspend fun getDraft(userId: String, conversationKey: String): String? =
        drafts[userId to conversationKey]

    override suspend fun saveDraft(draft: ChatDraftEntity) {
        drafts[draft.userId to draft.conversationKey] = draft.text
    }

    override suspend fun deleteDraft(userId: String, conversationKey: String) {
        drafts.remove(userId to conversationKey)
    }

    fun allOutbox(): List<ChatOutboxEntity> = outbox.values.toList()
}

class FakeChatAttachmentFileAccess(
    private val cacheRoot: File,
) : ChatAttachmentFileAccess {
    val deletedPaths = mutableListOf<String>()

    override fun fileAt(path: String): File = File(path)

    override fun deleteLocalFile(path: String) {
        deletedPaths += path
        runCatching { File(path).delete() }
    }

    override fun downloadedFileFor(userId: String, attachmentId: String, extHint: String): File {
        val dir = File(cacheRoot, userId).apply { mkdirs() }
        val name = if (extHint.isNotBlank()) "$attachmentId.$extHint" else attachmentId
        return File(dir, name)
    }
}
