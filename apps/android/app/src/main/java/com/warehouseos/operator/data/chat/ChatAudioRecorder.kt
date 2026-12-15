package com.warehouseos.operator.data.chat

import android.content.Context
import android.media.MediaRecorder
import android.os.Build
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import javax.inject.Inject

data class RecordedVoiceClip(
    val file: File,
    val durationSeconds: Int,
) {
    fun formattedDuration(): String {
        val safe = durationSeconds.coerceAtLeast(1)
        val mins = safe / 60
        val secs = safe % 60
        return "$mins:${if (secs < 10) "0$secs" else "$secs"}"
    }
}

/**
 * ضبط صوت بومی کارگاهی با [MediaRecorder] در فرمت `MPEG-4 / AAC (.m4a)`.
 *
 * فایل خروجی با MIME `audio/mp4` هم روی اندروید و هم داخل `<audio>` مرورگر وب کاردو
 * بدون تبدیل اضافه پخش می‌شود.
 */
class ChatAudioRecorder @Inject constructor(
    @ApplicationContext private val context: Context,
    private val mediaStore: ChatMediaStore,
) {
    private var recorder: MediaRecorder? = null
    private var outputFile: File? = null
    private var startedAtMs: Long = 0L

    val isRecording: Boolean
        get() = recorder != null

    /** شروع ضبط در حافظه خصوصی اپ. در صورت خطا (نبود میکروفون/دسترسی) null یا exception کنترل‌شده برمی‌گرداند. */
    fun start(): Result<File> = runCatching {
        cancel()
        val file = mediaStore.createVoiceRecordingFile()
        val mr = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            MediaRecorder(context)
        } else {
            @Suppress("DEPRECATION")
            MediaRecorder()
        }
        mr.apply {
            setAudioSource(MediaRecorder.AudioSource.MIC)
            setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            setAudioEncodingBitRate(64_000)
            setAudioSamplingRate(22_050)
            setOutputFile(file.absolutePath)
            prepare()
            start()
        }
        recorder = mr
        outputFile = file
        startedAtMs = System.currentTimeMillis()
        file
    }.onFailure {
        cancel()
    }

    /** توقف ضبط و برگرداندن فایل نهایی همراه مدت به ثانیه. */
    fun stop(): RecordedVoiceClip? {
        val mr = recorder ?: return null
        val file = outputFile
        val elapsedSec = ((System.currentTimeMillis() - startedAtMs) / 1000L).toInt().coerceAtLeast(1)
        recorder = null
        outputFile = null
        startedAtMs = 0L

        val stoppedOk = runCatching { mr.stop() }.isSuccess
        runCatching { mr.reset() }
        runCatching { mr.release() }

        if (!stoppedOk || file == null || !file.exists() || file.length() <= 0L) {
            file?.let { runCatching { it.delete() } }
            return null
        }
        return RecordedVoiceClip(file = file, durationSeconds = elapsedSec)
    }

    /** لغو ضبط و پاک‌کردن فایل ناتمام. */
    fun cancel() {
        val mr = recorder
        val file = outputFile
        recorder = null
        outputFile = null
        startedAtMs = 0L
        if (mr != null) {
            runCatching { mr.stop() }
            runCatching { mr.reset() }
            runCatching { mr.release() }
        }
        if (file != null) {
            runCatching { file.delete() }
        }
    }
}
