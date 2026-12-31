package com.warehouseos.operator.data.chat

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import com.warehouseos.operator.data.photo.PhotoStore
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.io.FileOutputStream
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/**
 * مدیریت فایل‌های خصوصی پیام‌رسان روی گوشی/تبلت:
 *  - فایل‌های صف‌شده برای ارسال (ویس‌های `.m4a` و عکس‌های فشرده‌شده) در `filesDir/chat_staged/`
 *  - کش دانلود پیوست‌های احرازشده در `cacheDir/chat_downloads/<userId>/` که هنگام خروج
 *    یا تغییر کاربر روی تبلت مشترک کاملاً پاک می‌شود تا هیچ عکس/ویس خصوصی افشا نشود.
 */
interface ChatMediaCacheCleaner {
    fun clearDownloadedCache(userId: String?)
}

/**
 * انتزاع دسترسی به فایل‌های محلی پیوست چت تا `ChatRepository` روی JVM بدون نیاز به
 * Android Context قابل تست واحد باشد.
 */
interface ChatAttachmentFileAccess {
    fun fileAt(path: String): File
    fun deleteLocalFile(path: String)
    fun downloadedFileFor(userId: String, attachmentId: String, extHint: String = ""): File
}

@Singleton
class ChatMediaStore @Inject constructor(
    @ApplicationContext private val context: Context,
    private val photoStore: PhotoStore,
) : ChatMediaCacheCleaner, ChatAttachmentFileAccess {

    private fun stagedDir(): File = File(context.filesDir, STAGED_DIR).apply { mkdirs() }

    private fun downloadRootDir(): File = File(context.cacheDir, DOWNLOAD_DIR).apply { mkdirs() }

    private fun downloadUserDir(userId: String): File {
        val safeUser = userId.replace(Regex("[^a-zA-Z0-9_-]"), "_").ifBlank { "anon" }
        return File(downloadRootDir(), safeUser).apply { mkdirs() }
    }

    /** فایل موقت برای شاتر دوربین داخل‌اپ (پس از فشرده‌سازی حذف می‌شود). */
    fun createCameraCaptureFile(): File = photoStore.createCaptureFile()

    /** فایل صوتی ضبط‌شده در حافظه خصوصی اپ (.m4a — سازگار با وب و اندروید). */
    fun createVoiceRecordingFile(): File = File(stagedDir(), "voice-${UUID.randomUUID()}.m4a")

    /** فشرده‌سازی عکس گرفته‌شده یا انتخاب‌شده از گالری در حافظه خصوصی اپ. */
    fun stageCompressedImage(sourceUri: Uri): File? = photoStore.compress(sourceUri)

    /** کپی فایل خام دوربین پس از فشرده‌سازی و پاک‌کردن نسخهٔ پرحجم موقت. */
    fun stageCapturedCameraPhoto(rawFile: File): File? {
        val compressed = photoStore.compress(Uri.fromFile(rawFile))
        photoStore.deleteCapture(rawFile)
        return compressed
    }

    /** کپی یک فایل انتخاب‌شده از سیستم (PDF، سند، تصویر و…) به حافظه خصوصی اپ. */
    fun stageDocument(sourceUri: Uri): Pair<File, String>? {
        val displayName = resolveDisplayName(sourceUri) ?: "attachment-${UUID.randomUUID()}"
        val safeExt = displayName.substringAfterLast('.', "").lowercase()
            .filter { it.isLetterOrDigit() }
            .take(8)
        val suffix = if (safeExt.isNotBlank()) ".$safeExt" else ""
        val target = File(stagedDir(), "file-${UUID.randomUUID()}$suffix")
        val ok = runCatching {
            context.contentResolver.openInputStream(sourceUri)?.use { input ->
                FileOutputStream(target).use { output ->
                    val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
                    var total = 0L
                    while (true) {
                        val count = input.read(buffer)
                        if (count < 0) break
                        total += count
                        require(total <= 10L * 1024 * 1024)
                        output.write(buffer, 0, count)
                    }
                }
            } ?: return null
            target.length() > 0L
        }.getOrDefault(false)
        if (!ok) {
            runCatching { target.delete() }
            return null
        }
        return target to displayName
    }

    override fun fileAt(path: String): File = File(path)

    /** فایل کش‌شدهٔ پیوست دانلودشده برای همین کاربر. */
    override fun downloadedFileFor(userId: String, attachmentId: String, extHint: String): File {
        val safeId = attachmentId.replace(Regex("[^a-zA-Z0-9_-]"), "_")
        val ext = extHint.trim().removePrefix(".").filter { it.isLetterOrDigit() }.take(8)
        val name = if (ext.isNotBlank()) "$safeId.$ext" else safeId
        return File(downloadUserDir(userId), name)
    }

    override fun deleteLocalFile(path: String) {
        if (path.isBlank()) return
        runCatching { File(path).delete() }
    }

    /** پاک‌سازی کش پیوست‌های دانلودشده هنگام خروج یا تغییر کاربر روی تبلت مشترک. */
    override fun clearDownloadedCache(userId: String?) {
        runCatching {
            if (!userId.isNullOrBlank()) {
                downloadUserDir(userId).deleteRecursively()
            } else {
                downloadRootDir().deleteRecursively()
            }
        }
    }

    private fun resolveDisplayName(uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
            ?.use { cursor ->
                if (cursor.moveToFirst()) cursor.getString(0) else null
            }
    }.getOrNull()

    private companion object {
        const val STAGED_DIR = "chat_staged"
        const val DOWNLOAD_DIR = "chat_downloads"
    }
}
