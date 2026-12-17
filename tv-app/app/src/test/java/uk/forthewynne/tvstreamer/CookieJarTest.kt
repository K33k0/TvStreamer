package uk.forthewynne.tvstreamer

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CookieJarTest {
    private fun cookie(domain: String, hostOnly: Boolean = false, path: String = "/") =
        BrowserCookie("n", "v", domain, path, hostOnly, secure = false)

    @Test
    fun domainCookieMatchesSubdomains() {
        val c = cookie(".example.com")
        assertTrue(CookieJar.domainMatches("example.com", c))
        assertTrue(CookieJar.domainMatches("cdn.example.com", c))
        assertFalse(CookieJar.domainMatches("badexample.com", c))
    }

    @Test
    fun hostOnlyCookieMatchesExactHost() {
        val c = cookie("example.com", hostOnly = true)
        assertTrue(CookieJar.domainMatches("example.com", c))
        assertFalse(CookieJar.domainMatches("cdn.example.com", c))
    }

    @Test
    fun pathMatching() {
        assertTrue(CookieJar.pathMatches("/video/a.m3u8", "/"))
        assertTrue(CookieJar.pathMatches("/video/a.m3u8", "/video"))
        assertTrue(CookieJar.pathMatches("/video/a.m3u8", "/video/"))
        assertFalse(CookieJar.pathMatches("/videos/a.m3u8", "/video"))
    }
}
