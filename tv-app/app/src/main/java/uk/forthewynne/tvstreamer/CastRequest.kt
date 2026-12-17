package uk.forthewynne.tvstreamer

import org.json.JSONObject

/** One cookie copied from the browser, scoped the way the browser scoped it. */
data class BrowserCookie(
    val name: String,
    val value: String,
    val domain: String,
    val path: String,
    val hostOnly: Boolean,
    val secure: Boolean,
)

/** Optional Widevine licence details, for sites whose licence server accepts a plain request. */
data class DrmInfo(
    val licenseUrl: String,
    val headers: Map<String, String>,
)

/**
 * A subtitle track sent with a video: a file to fetch ([url], with the video's session) or the
 * WebVTT text itself ([data]) when the page built the track from script.
 */
data class SubtitleTrack(
    val url: String?,
    val data: String?,
    val mimeType: String,
    val language: String?,
    val label: String,
    val default: Boolean,
)

/** Everything the TV needs to fetch the stream itself, as the browser would. */
data class CastRequest(
    val url: String,
    val mimeType: String?,
    val title: String,
    val pageUrl: String?,
    val userAgent: String?,
    val headers: Map<String, String>,
    val cookies: List<BrowserCookie>,
    /** Every header the browser last sent to each video server (by host), cookies included. */
    val hostHeaders: Map<String, Map<String, String>>,
    /** Where to start, in seconds; ignored for live streams. */
    val startPosition: Double,
    val live: Boolean,
    val drm: DrmInfo?,
    val subtitles: List<SubtitleTrack> = emptyList(),
) {
    companion object {
        fun fromJson(json: JSONObject): CastRequest {
            val url = json.getString("url")
            require(url.startsWith("http://") || url.startsWith("https://")) {
                "Only http(s) stream URLs can be played on the TV"
            }
            val cookies = mutableListOf<BrowserCookie>()
            json.optJSONArray("cookies")?.let { arr ->
                for (i in 0 until arr.length()) {
                    val c = arr.getJSONObject(i)
                    cookies += BrowserCookie(
                        name = c.getString("name"),
                        value = c.getString("value"),
                        domain = c.optString("domain"),
                        path = c.optString("path", "/").ifEmpty { "/" },
                        hostOnly = c.optBoolean("hostOnly", false),
                        secure = c.optBoolean("secure", false),
                    )
                }
            }
            val drm = json.optJSONObject("drm")?.let {
                DrmInfo(it.getString("licenseUrl"), it.optJSONObject("headers").toStringMap())
            }
            return CastRequest(
                url = url,
                mimeType = json.optString("mimeType").ifEmpty { null },
                title = json.optString("title").ifEmpty { "Video" },
                pageUrl = json.optString("pageUrl").ifEmpty { null },
                userAgent = json.optString("userAgent").ifEmpty { null },
                headers = json.optJSONObject("headers").toStringMap(),
                cookies = cookies,
                hostHeaders = json.optJSONObject("hostHeaders")?.let { obj ->
                    obj.keys().asSequence().associate { host -> host.lowercase() to obj.optJSONObject(host).toStringMap() }
                } ?: emptyMap(),
                startPosition = json.optDouble("startPosition", 0.0).let { if (it.isNaN()) 0.0 else it },
                live = json.optBoolean("live", false),
                drm = drm,
                subtitles = parseSubtitles(json),
            )
        }

        private val SUBTITLE_TYPES = setOf("text/vtt", "application/x-subrip", "application/ttml+xml")

        private fun parseSubtitles(json: JSONObject): List<SubtitleTrack> {
            val arr = json.optJSONArray("subtitles") ?: return emptyList()
            return (0 until minOf(arr.length(), 8)).mapNotNull { i ->
                val s = arr.optJSONObject(i) ?: return@mapNotNull null
                val url = s.optString("url").takeIf { it.startsWith("http://") || it.startsWith("https://") }
                val data = s.optString("data").takeIf { it.isNotEmpty() }
                if (url == null && data == null) return@mapNotNull null
                SubtitleTrack(
                    url = url,
                    data = if (url == null) data else null,
                    mimeType = s.optString("mimeType").takeIf { it in SUBTITLE_TYPES } ?: "text/vtt",
                    language = s.optString("language").ifEmpty { null },
                    label = s.optString("label").ifEmpty { s.optString("language").ifEmpty { "Subtitles" } },
                    default = s.optBoolean("default", false),
                )
            }
        }

        private fun JSONObject?.toStringMap(): Map<String, String> {
            if (this == null) return emptyMap()
            val out = LinkedHashMap<String, String>()
            keys().forEach { k -> out[k] = optString(k) }
            return out
        }
    }
}
