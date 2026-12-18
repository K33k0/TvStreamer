package uk.forthewynne.tvstreamer

import android.content.Context
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.util.TypedValue
import android.view.Gravity
import android.view.SurfaceView
import android.view.View
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import android.util.Log
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import org.json.JSONArray
import org.json.JSONObject

/**
 * One video area on the TV: its own player and its own queue. Up to four can show at once.
 * Each video gets a fresh player, because every video brings its own headers and cookies.
 */
@UnstableApi
class Screen(private val context: Context) {
    val root = FrameLayout(context)
    val playerView = PlayerView(context).apply {
        setShowBuffering(PlayerView.SHOW_BUFFERING_ALWAYS)
        setShowSubtitleButton(true)
        controllerAutoShow = false
        isFocusable = false
    }
    private val errorView = TextView(context).apply {
        setBackgroundColor(ContextCompat.getColor(context, R.color.surface_dark))
        setTextColor(ContextCompat.getColor(context, R.color.ink_light))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 16f)
        setPadding(dp(20), dp(20), dp(20), dp(20))
        visibility = View.GONE
    }
    private val label = TextView(context).apply {
        setTextColor(ContextCompat.getColor(context, R.color.ink_light))
        setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f)
        setBackgroundColor(0x99000000.toInt())
        setPadding(dp(8), dp(4), dp(8), dp(4))
        maxLines = 1
        visibility = View.GONE
    }
    /** Pink outline around the screen whose sound is playing, when several show. */
    private val outline = View(context).apply {
        background = GradientDrawable().apply {
            setStroke(dp(3), ContextCompat.getColor(context, R.color.pink))
            setColor(0)
        }
        visibility = View.GONE
    }

    var player: ExoPlayer? = null
        private set
    var current: CastRequest? = null
        private set
    val queue = ArrayList<CastRequest>()
    private var lastError: String? = null
    private var volume = 1f
    var audible = true
        private set

    init {
        root.addView(playerView, FrameLayout.LayoutParams(-1, -1))
        root.addView(errorView, FrameLayout.LayoutParams(-2, -2, Gravity.CENTER).apply { setMargins(dp(16), dp(16), dp(16), dp(16)) })
        root.addView(label, FrameLayout.LayoutParams(-2, -2, Gravity.TOP or Gravity.START))
        root.addView(outline, FrameLayout.LayoutParams(-1, -1))
    }

    fun play(request: CastRequest) {
        releasePlayer()
        errorView.visibility = View.GONE
        lastError = null

        // Headers the browser sent with the stream request. Cookies are added per request
        // (they differ by host); the rest are sent with every request.
        val skip = setOf("cookie", "host", "range", "content-length", "connection", "accept-encoding", "user-agent")
        val headers = request.headers.filterKeys { it.lowercase() !in skip }
        val http = DefaultHttpDataSource.Factory()
            .setUserAgent(request.userAgent ?: DEFAULT_USER_AGENT)
            .setDefaultRequestProperties(headers)
            .setAllowCrossProtocolRedirects(true)
            .setConnectTimeoutMs(15_000)
            .setReadTimeoutMs(20_000)
        val jar = CookieJar(request.cookies)
        val session = ResolvingDataSource.Factory(http) { spec ->
            spec.withAdditionalHeaders(sessionFor(request, jar, spec.uri))
        }
        // Also reads data: URIs, for subtitles the browser sent as text.
        val dataSource = DefaultDataSource.Factory(context, session)

        val item = MediaItem.Builder()
            .setUri(Uri.parse(request.url))
            .setMimeType(request.mimeType ?: guessMimeType(request.url))
            .setMediaMetadata(MediaMetadata.Builder().setTitle(request.title).build())
            .apply {
                setSubtitleConfigurations(request.subtitles.map { s ->
                    val uri = s.url?.let(Uri::parse)
                        ?: Uri.parse("data:${s.mimeType};base64," + android.util.Base64.encodeToString(s.data!!.toByteArray(), android.util.Base64.NO_WRAP))
                    MediaItem.SubtitleConfiguration.Builder(uri)
                        .setMimeType(s.mimeType)
                        .setLanguage(s.language)
                        .setLabel(s.label)
                        .setSelectionFlags(if (s.default) C.SELECTION_FLAG_DEFAULT else 0)
                        .build()
                })
                request.drm?.let {
                    setDrmConfiguration(
                        MediaItem.DrmConfiguration.Builder(C.WIDEVINE_UUID)
                            .setLicenseUri(it.licenseUrl)
                            .setLicenseRequestHeaders(it.headers)
                            .build()
                    )
                }
            }
            .build()

        val p = ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSource))
            .build()
        p.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                // Name the server that refused, so it's clear which part of the stream failed.
                val http = error.cause as? HttpDataSource.InvalidResponseCodeException
                val detail = if (http != null) {
                    "${http.dataSpec.uri.host} replied ${http.responseCode}" +
                        (if (http.dataSpec.uri.host?.lowercase() in request.hostHeaders) "" else " (no browser session seen for this server)")
                } else {
                    error.cause?.message ?: error.message ?: ""
                }
                Log.w(TAG, "Playback failed: ${error.errorCodeName}: $detail")
                val text = context.getString(R.string.player_error, error.errorCodeName, detail)
                errorView.text = text
                errorView.visibility = View.VISIBLE
                lastError = text
            }

            override fun onPlaybackStateChanged(state: Int) {
                if (state == Player.STATE_ENDED && queue.isNotEmpty()) next()
            }
        })
        p.setMediaItem(item)
        if (!request.live && request.startPosition > 1) p.seekTo((request.startPosition * 1000).toLong())
        p.volume = if (audible) volume else 0f
        p.trackSelectionParameters = sizeLimit(p.trackSelectionParameters.buildUpon()).build()
        p.playWhenReady = true
        p.prepare()

        player = p
        current = request
        playerView.player = p
        label.text = request.title
        showTitle()
    }

    /** Plays now if nothing is playing (or the video has finished), otherwise adds to the end of the queue. */
    fun enqueue(request: CastRequest) {
        if (current == null || (player?.playbackState == Player.STATE_ENDED && queue.isEmpty())) play(request) else queue += request
    }

    /** Skips to the next queued video. Returns false if the queue is empty. */
    fun next(): Boolean {
        if (queue.isEmpty()) return false
        play(queue.removeAt(0))
        return true
    }

    /** Every subtitle track of the current video, in a fixed order: (group, index in group). */
    private fun subtitleTracks(): List<Pair<Tracks.Group, Int>> =
        player?.currentTracks?.groups.orEmpty()
            .filter { it.type == C.TRACK_TYPE_TEXT }
            .flatMap { g -> (0 until g.length).filter { g.isTrackSupported(it) }.map { g to it } }

    private var lastSubtitle = 0

    /** Shows subtitle track [index] (see status), or none for -1; null switches them on or off. */
    fun selectSubtitle(index: Int?) {
        val p = player ?: return
        val tracks = subtitleTracks()
        require(tracks.isNotEmpty()) { "This video has no subtitles" }
        val selected = tracks.indexOfFirst { (g, i) -> g.isTrackSelected(i) }
        val target = index ?: if (selected >= 0) -1 else lastSubtitle.coerceIn(0, tracks.size - 1)
        val params = p.trackSelectionParameters.buildUpon()
        if (target < 0) {
            params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, true)
        } else {
            require(target in tracks.indices) { "No subtitle track ${target + 1}" }
            val (group, i) = tracks[target]
            params.setTrackTypeDisabled(C.TRACK_TYPE_TEXT, false)
                .setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, i))
            lastSubtitle = target
        }
        p.trackSelectionParameters = params.build()
        // A track that wasn't showing may have dropped its cues for the part already played
        // (e.g. one long cue from the start). Reloading from here brings them back.
        if (target >= 0 && target != selected && !p.isCurrentMediaItemLive) p.seekTo(p.currentPosition)
    }

    fun setVolume(value: Float) {
        volume = value.coerceIn(0f, 1f)
        player?.volume = if (audible) volume else 0f
    }

    /** Shows or hides the title, outline and sound, depending on whether several screens share the TV. */
    /** True while this screen's video is drawn above the others (a picture-in-picture inset). */
    var onTop = false
        private set

    /**
     * Videos draw in their own layer behind the app, so an inset needs its layer raised above the
     * full-screen video. Android only applies this when the view is attached, so the caller must
     * re-add [root] to its parent after a change. Returns true if it changed.
     */
    fun setOnTop(top: Boolean): Boolean {
        if (top == onTop) return false
        onTop = top
        (playerView.videoSurfaceView as? SurfaceView)?.setZOrderMediaOverlay(top)
        return true
    }

    private var titled = false
    private var briefTitle = false
    private val hideTitle = Runnable { label.animate().alpha(0f).setDuration(400).withEndAction { label.visibility = View.GONE } }

    /** Shows the title; with [briefTitle] it fades out after [TITLE_MS]. */
    fun showTitle() {
        label.removeCallbacks(hideTitle)
        label.animate().cancel()
        if (!titled) { label.visibility = View.GONE; return }
        label.alpha = 1f
        label.visibility = View.VISIBLE
        if (briefTitle) label.postDelayed(hideTitle, TITLE_MS)
    }

    /**
     * [titled]: show the video's title on it. [brief]: only for a few seconds after a change
     * (the corner layout, where the insets should cover as little as possible).
     */
    fun setRole(audible: Boolean, multi: Boolean, titled: Boolean = multi, brief: Boolean = false) {
        this.audible = audible
        player?.volume = if (audible) volume else 0f
        outline.visibility = if (audible && multi) View.VISIBLE else View.GONE
        val changed = titled != this.titled || brief != briefTitle
        this.titled = titled
        briefTitle = brief
        if (changed) showTitle()
        if (!audible) playerView.hideController()
    }

    private var maxWidth = Int.MAX_VALUE
    private var maxHeight = Int.MAX_VALUE

    /** Caps the picked video quality, so a few small screens don't overload the TV's decoder. */
    fun setMaxVideoSize(width: Int, height: Int) {
        maxWidth = width
        maxHeight = height
        player?.let { it.trackSelectionParameters = sizeLimit(it.trackSelectionParameters.buildUpon()).build() }
    }

    private fun sizeLimit(b: androidx.media3.common.TrackSelectionParameters.Builder) =
        if (maxWidth == Int.MAX_VALUE) b.clearVideoSizeConstraints() else b.setMaxVideoSize(maxWidth, maxHeight)

    fun status(slot: Int): JSONObject {
        val json = JSONObject().put("slot", slot).put("audio", audible)
        val p = player
        if (p == null) {
            json.put("state", if (lastError != null) "error" else "idle")
        } else {
            json.put(
                "state", when {
                    p.playerError != null -> "error"
                    p.playbackState == Player.STATE_ENDED -> "ended"
                    p.playbackState == Player.STATE_BUFFERING -> "buffering"
                    p.playbackState == Player.STATE_IDLE -> "idle"
                    p.isPlaying -> "playing"
                    else -> "paused"
                }
            )
            json.put("playing", p.playWhenReady)
            json.put("position", p.currentPosition / 1000.0)
            if (p.duration != C.TIME_UNSET) json.put("duration", p.duration / 1000.0)
            json.put("live", p.isCurrentMediaItemLive)
            json.put("volume", volume.toDouble())
            val subs = subtitleTracks()
            if (subs.isNotEmpty()) {
                json.put("subtitles", JSONArray().apply {
                    subs.forEach { (g, i) ->
                        val f = g.getTrackFormat(i)
                        put(JSONObject().put("label", f.label ?: f.language ?: "Subtitles").put("language", f.language ?: ""))
                    }
                })
                json.put("subtitle", subs.indexOfFirst { (g, i) -> g.isTrackSelected(i) })
            }
        }
        current?.let { json.put("title", it.title).put("url", it.url) }
        lastError?.let { json.put("error", it) }
        json.put("queue", JSONArray().apply { queue.forEach { put(JSONObject().put("title", it.title).put("url", it.url)) } })
        return json
    }

    fun release() {
        releasePlayer()
        queue.clear()
    }

    private fun releasePlayer() {
        player?.release()
        player = null
        current = null
        playerView.player = null
    }

    private fun dp(v: Int) = (v * context.resources.displayMetrics.density).toInt()

    companion object {
        /** How long a title shows in the corner layout before it fades. */
        const val TITLE_MS = 3000L

        private const val TAG = "Screen"

        /**
         * Headers for one request: the browser's own session for that server if it was seen
         * (cookies exactly as the browser sent them), otherwise cookies picked from the jar.
         */
        fun sessionFor(request: CastRequest, jar: CookieJar, uri: Uri): Map<String, String> {
            val host = uri.host?.lowercase()
            val session = host?.let { request.hostHeaders[it] }.orEmpty()
            if (session.keys.any { it.equals("cookie", ignoreCase = true) }) return session
            val cookie = jar.headerFor(uri) ?: return session
            return session + ("Cookie" to cookie)
        }

        private const val DEFAULT_USER_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"

        fun guessMimeType(url: String): String? {
            val path = Uri.parse(url).path?.lowercase() ?: return null
            return when {
                path.endsWith(".m3u8") || path.endsWith(".m3u") -> MimeTypes.APPLICATION_M3U8
                path.endsWith(".mpd") -> MimeTypes.APPLICATION_MPD
                path.endsWith(".ism") || path.endsWith("/manifest") -> MimeTypes.APPLICATION_SS
                else -> null // progressive (mp4, webm...) is detected from the content
            }
        }
    }
}
