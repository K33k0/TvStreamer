package uk.forthewynne.tvstreamer

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.security.GeneralSecurityException

class SealTest {
    private fun hex(s: String) = s.chunked(2).map { it.toInt(16).toByte() }.toByteArray()

    @Test
    fun hkdfMatchesRfc5869() {
        // RFC 5869, test case 1.
        val okm = Seal.hkdf(ByteArray(22) { 0x0b }, hex("000102030405060708090a0b0c"), hex("f0f1f2f3f4f5f6f7f8f9"), 42)
        assertArrayEquals(hex("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865"), okm)
    }

    @Test
    fun base64RoundTripsAndMatchesTheStandard() {
        assertEquals("Zm9vYmFy", Seal.b64("foobar".toByteArray()))
        assertEquals("Zm9vYg==", Seal.b64("foob".toByteArray()))
        assertEquals("Zm8=", Seal.b64("fo".toByteArray()))
        val bytes = ByteArray(300) { it.toByte() }
        assertArrayEquals(bytes, Seal.unb64(Seal.b64(bytes)))
    }

    @Test
    fun bothSidesAgreeOnTheKey() {
        val tv = Seal.newKeyPair()
        val browser = Seal.newKeyPair()
        assertEquals(97, Seal.publicRaw(tv).size)
        assertArrayEquals(
            Seal.deriveKey(tv, Seal.publicRaw(browser), "tok"),
            Seal.deriveKey(browser, Seal.publicRaw(tv), "tok"),
        )
    }

    @Test
    fun opensWhatTheExtensionSealed() {
        // Made by extension/lib/seal.js: hkdf(bytes 0..31, "tok-123"), then seal() with a fixed IV.
        val key = Seal.hkdf(ByteArray(32) { it.toByte() }, Seal.SALT.toByteArray(), "${Seal.INFO}tok-123".toByteArray(), 32)
        assertEquals("WI5sGQMcQ9chubglRn0OOrcl3RFk2UunYzYWJsRDrg8=", Seal.b64(key))
        val sealed = Seal.Sealed(
            Seal.unb64("ZGVmZ2hpamtsbW5v"),
            Seal.unb64("CZWPszd9hyGxGsKGCcCphifTMVKb+SWeA746Z4tldyI+mhs6hKRWjn4z9/Hg2bvfjqoZzUnZeCvpUb9Ui5njh0Za3hVwSdWZS/SZoHZ77D2NCA=="),
        )
        val plain = String(Seal.open(key, sealed, Seal.requestAad("tok-123", "/control")), Charsets.UTF_8)
        assertEquals("""{"ts":1700000000000,"body":{"action":"toggle","note":"café ✓"}}""", plain)
    }

    @Test
    fun refusesChangedMessagesAndOtherEndpoints() {
        val key = ByteArray(32) { 7 }
        val sealed = Seal.seal(key, "hello".toByteArray(), Seal.requestAad("t", "/control"))
        assertEquals("hello", String(Seal.open(key, sealed, Seal.requestAad("t", "/control"))))
        assertThrows(GeneralSecurityException::class.java) { Seal.open(key, sealed, Seal.requestAad("t", "/play")) }
        assertThrows(GeneralSecurityException::class.java) { Seal.open(key, sealed, Seal.requestAad("other", "/control")) }
        val tampered = sealed.data.copyOf().also { it[0] = (it[0] + 1).toByte() }
        assertThrows(GeneralSecurityException::class.java) { Seal.open(key, Seal.Sealed(sealed.iv, tampered), Seal.requestAad("t", "/control")) }
        assertThrows(GeneralSecurityException::class.java) { Seal.open(ByteArray(32) { 8 }, sealed, Seal.requestAad("t", "/control")) }
    }
}
