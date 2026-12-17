package uk.forthewynne.tvstreamer

import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit

/** How a new video is placed on the TV. */
enum class PlayMode {
    /** Replace what's on the target screen (or open the first screen). */
    REPLACE,
    /** Open a new screen beside the others (up to [PlaybackBridge.MAX_SCREENS]). */
    NEW,
    /** Add to the end of the target screen's queue. */
    QUEUE;

    companion object {
        fun parse(value: String?): PlayMode = when (value?.lowercase()) {
            null, "", "replace" -> REPLACE
            "new" -> NEW
            "queue" -> QUEUE
            else -> throw IllegalArgumentException("Unknown mode: $value")
        }
    }
}

/** The player screen, as the server sees it. Implemented by PlayerActivity. */
interface PlayerHost {
    /** Returns the slot the video went to. */
    fun play(request: CastRequest, mode: PlayMode, slot: Int?): Int
    fun control(slot: Int?, action: String, value: Double?)
    fun status(): JSONObject
}

/**
 * Lets the HTTP server (on its own threads) talk to the player (which lives on the main thread).
 */
object PlaybackBridge {
    const val MAX_SCREENS = 4

    private val main = Handler(Looper.getMainLooper())

    /** The player screen, while it is showing. Main thread only. */
    var host: PlayerHost? = null
        get() = field?.takeUnless { (it as? android.app.Activity)?.isFinishing == true }

    /** Casts waiting for the player screen to open. Main thread only. */
    val pending = ArrayList<Triple<CastRequest, PlayMode, Int?>>()

    fun <T> onMain(block: () -> T): T {
        if (Looper.myLooper() == Looper.getMainLooper()) return block()
        val task = FutureTask(block)
        main.post(task)
        try {
            return task.get(5, TimeUnit.SECONDS)
        } catch (e: ExecutionException) {
            throw e.cause ?: e
        }
    }

    /**
     * Sends a video to the player. Returns the slot, and whether the player screen needs opening.
     */
    fun play(request: CastRequest, mode: PlayMode, slot: Int?): Pair<Int, Boolean> = onMain {
        val h = host
        if (h != null) {
            h.play(request, mode, slot) to false
        } else {
            pending += Triple(request, mode, slot)
            (pending.size - 1).coerceAtMost(MAX_SCREENS - 1) to true
        }
    }

    fun status(): JSONObject = onMain {
        host?.status() ?: JSONObject().put("state", "idle").put("screens", JSONArray()).put("maxScreens", MAX_SCREENS)
    }

    /** Runs a remote-control action and returns the status afterwards. */
    fun control(slot: Int?, action: String, value: Double?): JSONObject {
        val before = status()
        val h = onMain { host }
        if (h == null) {
            if (action == "stop" || action == "close") return before.put("state", "stopped")
            throw IllegalStateException("Nothing is playing on the TV")
        }
        onMain { h.control(slot, action, value) }
        // For "stop" and "close", report where playback was, so the laptop can carry on from there.
        return if (action == "stop" || action == "close") before.put("state", "stopped") else status()
    }
}
