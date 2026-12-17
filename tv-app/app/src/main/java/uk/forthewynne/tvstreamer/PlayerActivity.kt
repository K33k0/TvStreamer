package uk.forthewynne.tvstreamer

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DefaultHttpDataSource
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView

/** Full-screen player. Fetches the stream straight from its source using the browser's cookies and headers. */
@UnstableApi
class PlayerActivity : AppCompatActivity() {
    private lateinit var playerView: PlayerView
    private lateinit var errorView: TextView
    private var player: ExoPlayer? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_player)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        playerView = findViewById(R.id.player_view)
        errorView = findViewById(R.id.error_text)
        PlaybackBridge.closePlayer = { finish() }
        playPending()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        playPending()
    }

    private fun playPending() {
        val request = PlaybackBridge.pending ?: return run { if (player == null) finish() }
        PlaybackBridge.pending = null
        start(request)
    }

    private fun start(request: CastRequest) {
        releasePlayer()
        errorView.visibility = View.GONE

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
        val dataSource = ResolvingDataSource.Factory(http) { spec ->
            val cookie = jar.headerFor(spec.uri)
            if (cookie == null) spec else spec.withAdditionalHeaders(mapOf("Cookie" to cookie))
        }

        val item = MediaItem.Builder()
            .setUri(Uri.parse(request.url))
            .setMimeType(request.mimeType ?: guessMimeType(request.url))
            .setMediaMetadata(MediaMetadata.Builder().setTitle(request.title).build())
            .apply {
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

        val p = ExoPlayer.Builder(this)
            .setMediaSourceFactory(DefaultMediaSourceFactory(dataSource))
            .build()
        p.addListener(object : Player.Listener {
            override fun onPlayerError(error: PlaybackException) {
                errorView.text = getString(R.string.player_error, error.errorCodeName, error.cause?.message ?: error.message ?: "")
                errorView.visibility = View.VISIBLE
                PlaybackBridge.lastError = errorView.text.toString()
            }
        })
        p.setMediaItem(item)
        if (!request.live && request.startPosition > 1) p.seekTo((request.startPosition * 1000).toLong())
        p.playWhenReady = true
        p.prepare()

        player = p
        playerView.player = p
        PlaybackBridge.player = p
        PlaybackBridge.current = request
    }

    // Let the remote's D-pad and media keys drive the player controls.
    override fun dispatchKeyEvent(event: KeyEvent): Boolean =
        playerView.dispatchKeyEvent(event) || super.dispatchKeyEvent(event)

    override fun onStop() {
        super.onStop()
        // Leaving the player (Back/Home) ends the cast, like closing a picture-in-picture window.
        finish()
    }

    override fun onDestroy() {
        releasePlayer()
        if (PlaybackBridge.closePlayer != null) PlaybackBridge.closePlayer = null
        super.onDestroy()
    }

    private fun releasePlayer() {
        player?.let {
            if (PlaybackBridge.player === it) {
                PlaybackBridge.player = null
                PlaybackBridge.current = null
            }
            it.release()
        }
        player = null
    }

    companion object {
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
