package uk.forthewynne.tvstreamer

import android.os.Handler
import android.os.Looper
import androidx.media3.common.C
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import org.json.JSONObject
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/**
 * Lets the HTTP server (on its own threads) talk to the player (which lives on the main thread).
 */
object PlaybackBridge {
    private val main = Handler(Looper.getMainLooper())

    /** A cast waiting for the player screen to pick it up. Main thread only. */
    var pending: CastRequest? = null

    /** Set by PlayerActivity while it is showing. Main thread only. */
    var player: ExoPlayer? = null
    var current: CastRequest? = null
    var lastError: String? = null

    /** Closes the player screen. Set by PlayerActivity. */
    var closePlayer: (() -> Unit)? = null

    fun <T> onMain(block: () -> T): T {
        if (Looper.myLooper() == Looper.getMainLooper()) return block()
        val task = FutureTask(block)
        main.post(task)
        return task.get(5, TimeUnit.SECONDS)
    }

    fun status(): JSONObject = onMain {
        val p = player
        val json = JSONObject()
        if (p == null) {
            json.put("state", if (lastError != null) "error" else "idle")
            lastError?.let { json.put("error", it) }
            return@onMain json
        }
        val state = when {
            p.playerError != null -> "error"
            p.playbackState == Player.STATE_ENDED -> "ended"
            p.playbackState == Player.STATE_BUFFERING -> "buffering"
            p.playbackState == Player.STATE_IDLE -> "idle"
            p.isPlaying -> "playing"
            else -> "paused"
        }
        json.put("state", state)
        json.put("playing", p.playWhenReady)
        json.put("position", p.currentPosition / 1000.0)
        if (p.duration != C.TIME_UNSET) json.put("duration", p.duration / 1000.0)
        json.put("live", p.isCurrentMediaItemLive)
        json.put("volume", p.volume.toDouble())
        current?.let { json.put("title", it.title).put("url", it.url) }
        p.playerError?.let { json.put("error", it.errorCodeName + ": " + (it.cause?.message ?: it.message)) }
        json
    }

    /** Runs a remote-control action and returns the status afterwards. */
    fun control(action: String, value: Double?): JSONObject {
        val before = status()
        onMain {
            val p = player
            when (action) {
                "play" -> p?.play()
                "pause" -> p?.pause()
                "toggle" -> p?.let { if (it.playWhenReady) it.pause() else it.play() }
                "seek" -> if (p != null && value != null) p.seekTo((value * 1000).toLong().coerceAtLeast(0))
                "seekBy" -> if (p != null && value != null) {
                    p.seekTo((p.currentPosition + (value * 1000).toLong()).coerceAtLeast(0))
                }
                "volume" -> if (p != null && value != null) p.volume = value.toFloat().coerceIn(0f, 1f)
                "stop" -> closePlayer?.invoke()
                else -> throw IllegalArgumentException("Unknown action: $action")
            }
        }
        // For "stop", report where playback was, so the laptop can carry on from there.
        return if (action == "stop") before.put("state", "stopped") else status()
    }
}
