package uk.forthewynne.tvstreamer

import android.net.Uri

/**
 * Picks the browser cookies that apply to a request URL, using the same domain, path and
 * secure rules the browser would. Streams often pull segments from a CDN on another host,
 * so cookies are matched per request rather than sent as one fixed header.
 */
class CookieJar(private val cookies: List<BrowserCookie>) {

    fun headerFor(uri: Uri): String? {
        val host = uri.host?.lowercase() ?: return null
        val path = uri.path?.ifEmpty { "/" } ?: "/"
        val https = uri.scheme.equals("https", ignoreCase = true)
        val matching = cookies.filter { c ->
            domainMatches(host, c) && pathMatches(path, c.path) && (!c.secure || https)
        }
        if (matching.isEmpty()) return null
        // Longer paths first, as browsers do.
        return matching.sortedByDescending { it.path.length }
            .joinToString("; ") { "${it.name}=${it.value}" }
    }

    companion object {
        fun domainMatches(host: String, cookie: BrowserCookie): Boolean {
            val domain = cookie.domain.lowercase().trimStart('.')
            if (domain.isEmpty()) return false
            if (cookie.hostOnly) return host == domain
            return host == domain || host.endsWith(".$domain")
        }

        fun pathMatches(requestPath: String, cookiePath: String): Boolean {
            if (cookiePath == "/" || requestPath == cookiePath) return true
            if (!requestPath.startsWith(cookiePath)) return false
            return cookiePath.endsWith("/") || requestPath[cookiePath.length] == '/'
        }
    }
}
