package uk.forthewynne.tvstreamer

import android.content.Intent
import android.os.Bundle
import android.view.KeyEvent
import android.view.WindowManager
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.util.UnstableApi
import org.json.JSONArray
import org.json.JSONObject

/**
 * Full-screen player with up to four screens: one fills the TV, two sit side by side,
 * three or four share a 2x2 grid. Only one screen plays sound; the remote's arrows move it.
 */
@UnstableApi
class PlayerActivity : AppCompatActivity(), PlayerHost {
    private lateinit var container: FrameLayout
    private val screens = ArrayList<Screen>()
    private var audioIndex = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        container = FrameLayout(this).apply { setBackgroundColor(0xFF000000.toInt()) }
        setContentView(container)
        container.addOnLayoutChangeListener { _, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom ->
            if (right - left != oldRight - oldLeft || bottom - top != oldBottom - oldTop) layoutScreens()
        }
        PlaybackBridge.host = this
        drainPending()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        drainPending()
    }

    private fun drainPending() {
        val commands = ArrayList(PlaybackBridge.pending)
        PlaybackBridge.pending.clear()
        commands.forEach { (request, mode, slot) -> runCatching { play(request, mode, slot) } }
        if (screens.isEmpty()) finish()
    }

    // ---------- PlayerHost (called on the main thread) ----------

    override fun play(request: CastRequest, mode: PlayMode, slot: Int?): Int {
        val index = when (mode) {
            PlayMode.NEW -> {
                require(screens.size < PlaybackBridge.MAX_SCREENS) { "The TV already shows ${PlaybackBridge.MAX_SCREENS} screens. Close one first." }
                addScreen().also { screens[it].play(request) }
            }
            PlayMode.REPLACE -> targetOrNew(slot).also { screens[it].play(request) }
            PlayMode.QUEUE -> targetOrNew(slot).also { screens[it].enqueue(request) }
        }
        // A video sent to a screen takes the sound, unless it was only queued.
        if (mode != PlayMode.QUEUE) setAudio(index)
        return index
    }

    override fun control(slot: Int?, action: String, value: Double?) {
        if (action == "stop") return finish()
        val index = slot ?: audioIndex
        require(index in screens.indices) { "There is no screen ${index + 1}" }
        val screen = screens[index]
        val p = screen.player
        when (action) {
            "play" -> p?.play()
            "pause" -> p?.pause()
            "toggle" -> p?.let { if (it.playWhenReady) it.pause() else it.play() }
            "seek" -> if (p != null && value != null) p.seekTo((value * 1000).toLong().coerceAtLeast(0))
            "seekBy" -> if (p != null && value != null) p.seekTo((p.currentPosition + (value * 1000).toLong()).coerceAtLeast(0))
            "volume" -> if (value != null) screen.setVolume(value.toFloat())
            "next" -> require(screen.next()) { "Nothing is queued on screen ${index + 1}" }
            "audio" -> setAudio(index)
            "close" -> closeScreen(index)
            "removeQueued" -> {
                val i = value?.toInt() ?: throw IllegalArgumentException("Say which queued video to remove")
                require(i in screen.queue.indices) { "No queued video ${i + 1}" }
                screen.queue.removeAt(i)
            }
            "clearQueue" -> screen.queue.clear()
            else -> throw IllegalArgumentException("Unknown action: $action")
        }
    }

    override fun status(): JSONObject {
        val list = JSONArray()
        screens.forEachIndexed { i, s -> list.put(s.status(i)) }
        // Top-level fields describe the screen with sound, for simple clients.
        val main = screens.getOrNull(audioIndex)?.status(audioIndex) ?: JSONObject().put("state", "idle")
        return main.put("screens", list).put("audioSlot", audioIndex).put("maxScreens", PlaybackBridge.MAX_SCREENS)
    }

    // ---------- Screens ----------

    private fun targetOrNew(slot: Int?): Int {
        if (screens.isEmpty()) return addScreen()
        val index = slot ?: audioIndex
        if (index in screens.indices) return index
        require(screens.size < PlaybackBridge.MAX_SCREENS) { "The TV already shows ${PlaybackBridge.MAX_SCREENS} screens." }
        return addScreen()
    }

    private fun addScreen(): Int {
        val screen = Screen(this)
        screens += screen
        container.addView(screen.root)
        layoutScreens()
        return screens.size - 1
    }

    private fun closeScreen(index: Int) {
        val screen = screens.removeAt(index)
        screen.release()
        container.removeView(screen.root)
        if (screens.isEmpty()) return finish()
        if (audioIndex >= index && audioIndex > 0) audioIndex--
        layoutScreens()
    }

    private fun setAudio(index: Int) {
        if (index !in screens.indices) return
        audioIndex = index
        val multi = screens.size > 1
        screens.forEachIndexed { i, s -> s.setRole(audible = i == index, multi = multi) }
    }

    /** Sizes the screens: 1 full, 2 side by side (16:9, centred), 3-4 in a 2x2 grid. */
    private fun layoutScreens() {
        val w = container.width
        val h = container.height
        if (w == 0 || h == 0) {
            container.post { layoutScreens() }
            return
        }
        val n = screens.size
        screens.forEachIndexed { i, s ->
            val lp = FrameLayout.LayoutParams(0, 0)
            when (n) {
                1 -> { lp.width = w; lp.height = h }
                2 -> {
                    lp.width = w / 2; lp.height = minOf(h, w / 2 * 9 / 16)
                    lp.leftMargin = i * w / 2; lp.topMargin = (h - lp.height) / 2
                }
                else -> {
                    lp.width = w / 2; lp.height = h / 2
                    lp.leftMargin = (i % 2) * w / 2; lp.topMargin = (i / 2) * h / 2
                }
            }
            s.root.layoutParams = lp
            // Lower quality when sharing the TV, so several decoders can run at once.
            when (n) {
                1 -> s.setMaxVideoSize(Int.MAX_VALUE, Int.MAX_VALUE)
                2 -> s.setMaxVideoSize(1280, 720)
                else -> s.setMaxVideoSize(960, 540)
            }
        }
        setAudio(audioIndex.coerceIn(0, maxOf(0, n - 1)))
    }

    // ---------- Remote control ----------

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val focused = screens.getOrNull(audioIndex) ?: return super.dispatchKeyEvent(event)
        val controlsShowing = focused.playerView.isControllerFullyVisible
        if (screens.size > 1 && !controlsShowing) {
            val move = when (event.keyCode) {
                KeyEvent.KEYCODE_DPAD_LEFT -> -1
                KeyEvent.KEYCODE_DPAD_RIGHT -> 1
                KeyEvent.KEYCODE_DPAD_UP -> -2
                KeyEvent.KEYCODE_DPAD_DOWN -> 2
                else -> 0
            }
            if (move != 0) {
                if (event.action == KeyEvent.ACTION_DOWN) {
                    val target = audioIndex + move
                    if (target in screens.indices) setAudio(target)
                }
                return true
            }
            // Back closes the screen with sound; the last one closes the player.
            if (event.keyCode == KeyEvent.KEYCODE_BACK) {
                if (event.action == KeyEvent.ACTION_UP) closeScreen(audioIndex)
                return true
            }
        }
        if (controlsShowing && event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP) focused.playerView.hideController()
            return true
        }
        return focused.playerView.dispatchKeyEvent(event) || super.dispatchKeyEvent(event)
    }

    override fun onStop() {
        super.onStop()
        // Leaving the player (Home) ends the cast, like closing a picture-in-picture window.
        finish()
    }

    override fun onDestroy() {
        screens.forEach { it.release() }
        screens.clear()
        if (PlaybackBridge.host === this) PlaybackBridge.host = null
        super.onDestroy()
    }
}
