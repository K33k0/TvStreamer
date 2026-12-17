package uk.forthewynne.tvstreamer

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpdaterTest {
    @Test
    fun comparesVersions() {
        assertTrue(Updater.isNewer("v0.4.0", "0.3.0"))
        assertTrue(Updater.isNewer("v0.3.1", "0.3.0"))
        assertTrue(Updater.isNewer("v1.0.0", "0.10.0"))
        assertTrue(Updater.isNewer("v0.10.0", "0.9.0"))
        assertFalse(Updater.isNewer("v0.3.0", "0.3.0"))
        assertFalse(Updater.isNewer("v0.2.9", "0.3.0"))
        assertFalse(Updater.isNewer("v0.3", "0.3.0"))
        assertTrue(Updater.isNewer("v0.4.0", "?"))
        assertFalse(Updater.isNewer("nightly", "0.3.0"))
        assertFalse(Updater.isNewer("v0.4.0-beta.1", "0.4.0"))
    }
}
