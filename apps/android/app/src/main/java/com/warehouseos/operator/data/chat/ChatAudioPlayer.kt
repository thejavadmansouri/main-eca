package com.warehouseos.operator.data.chat

import android.media.AudioAttributes
import android.media.MediaPlayer
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

data class AudioPlaybackState(
    val activeKey: String? = null,
    val isPlaying: Boolean = false,
)

/**
 * پخش‌کننده سبک پیام‌های صوتی کارگاهی در پیام‌رسان اندروید.
 * فقط یک فایل صوتی در هر لحظه پخش می‌شود و هنگام خروج از صفحه آزاد می‌گردد.
 */
@Singleton
class ChatAudioPlayer @Inject constructor() {

    private val _state = MutableStateFlow(AudioPlaybackState())
    val state: StateFlow<AudioPlaybackState> = _state.asStateFlow()

    private var player: MediaPlayer? = null

    @Synchronized
    fun toggle(key: String, file: File): Boolean {
        val cur = _state.value
        if (cur.activeKey == key && player != null) {
            return if (cur.isPlaying) {
                runCatching { player?.pause() }
                _state.value = cur.copy(isPlaying = false)
                false
            } else {
                runCatching { player?.start() }
                _state.value = cur.copy(isPlaying = true)
                true
            }
        }

        stop()
        if (!file.exists() || file.length() <= 0L) return false

        val mp = MediaPlayer()
        val ok = runCatching {
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .build(),
            )
            mp.setDataSource(file.absolutePath)
            mp.setOnCompletionListener {
                stop()
            }
            mp.setOnErrorListener { _, _, _ ->
                stop()
                true
            }
            mp.prepare()
            mp.start()
        }.isSuccess

        if (!ok) {
            runCatching { mp.release() }
            return false
        }

        player = mp
        _state.value = AudioPlaybackState(activeKey = key, isPlaying = true)
        return true
    }

    @Synchronized
    fun stop() {
        player?.let { mp ->
            runCatching {
                if (mp.isPlaying) mp.stop()
            }
            runCatching { mp.reset() }
            runCatching { mp.release() }
        }
        player = null
        _state.value = AudioPlaybackState()
    }
}
