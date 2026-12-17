package uk.forthewynne.tvstreamer

import java.math.BigInteger
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.interfaces.ECPublicKey
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPublicKeySpec
import javax.crypto.Cipher
import javax.crypto.KeyAgreement
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Encryption between the browser and the TV, so cookies and stream addresses never cross the
 * network in plain text.
 *
 * Pairing: both sides make a P-384 key pair and swap public keys (ECDH); the shared secret goes
 * through HKDF-SHA256 to give a 256-bit AES key. After that every request and reply is AES-GCM,
 * with the token and the endpoint as associated data, so a sealed message only opens for the
 * endpoint it was sent to.
 */
object Seal {
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private val random = SecureRandom()

    fun newKeyPair(): KeyPair =
        KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp384r1")) }.generateKeyPair()

    /** The public key as an uncompressed point (0x04 ‖ X ‖ Y), the format WebCrypto's "raw" uses. */
    fun publicRaw(pair: KeyPair): ByteArray {
        val w = (pair.public as ECPublicKey).w
        return byteArrayOf(4) + fixed(w.affineX) + fixed(w.affineY)
    }

    /** The AES key both sides end up with, from our key pair and the browser's raw public key. */
    fun deriveKey(ours: KeyPair, theirRaw: ByteArray, token: String): ByteArray {
        require(theirRaw.size == 1 + 2 * COORD && theirRaw[0] == 4.toByte()) { "Bad public key" }
        val params = (ours.public as ECPublicKey).params
        val point = ECPoint(BigInteger(1, theirRaw.copyOfRange(1, 1 + COORD)), BigInteger(1, theirRaw.copyOfRange(1 + COORD, 1 + 2 * COORD)))
        val theirs = KeyFactory.getInstance("EC").generatePublic(ECPublicKeySpec(point, params))
        val shared = KeyAgreement.getInstance("ECDH").run {
            init(ours.private)
            doPhase(theirs, true)
            generateSecret()
        }
        return hkdf(shared, SALT.toByteArray(), "$INFO$token".toByteArray(), 32)
    }

    /** HKDF-SHA256 (RFC 5869). */
    fun hkdf(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
        val prk = hmac(salt, ikm)
        val out = java.io.ByteArrayOutputStream()
        var t = ByteArray(0)
        var i = 1
        while (out.size() < length) {
            t = hmac(prk, t + info + byteArrayOf(i++.toByte()))
            out.write(t)
        }
        return out.toByteArray().copyOf(length)
    }

    class Sealed(val iv: ByteArray, val data: ByteArray)

    fun seal(key: ByteArray, plain: ByteArray, aad: String, iv: ByteArray = ByteArray(IV_BYTES).also(random::nextBytes)): Sealed {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, iv))
        cipher.updateAAD(aad.toByteArray())
        return Sealed(iv, cipher.doFinal(plain))
    }

    /** Opens a sealed message, or throws if it was changed, is for another endpoint or another key. */
    fun open(key: ByteArray, sealed: Sealed, aad: String): ByteArray {
        require(sealed.iv.size == IV_BYTES) { "Bad IV" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(TAG_BITS, sealed.iv))
        cipher.updateAAD(aad.toByteArray())
        return cipher.doFinal(sealed.data)
    }

    /** Associated data for a request to `path`, and for the reply to it. */
    fun requestAad(token: String, path: String) = "$token\n$path"
    fun replyAad(token: String, path: String, requestIv: String) = "$token\n$path\nreply\n$requestIv"

    private fun hmac(key: ByteArray, data: ByteArray): ByteArray =
        Mac.getInstance("HmacSHA256").run {
            init(SecretKeySpec(if (key.isEmpty()) ByteArray(32) else key, "HmacSHA256"))
            doFinal(data)
        }

    private fun fixed(n: BigInteger): ByteArray {
        val b = n.toByteArray()
        return when {
            b.size == COORD -> b
            b.size > COORD -> b.copyOfRange(b.size - COORD, b.size)
            else -> ByteArray(COORD - b.size) + b
        }
    }

    private const val COORD = 48 // bytes in a P-384 coordinate
    const val SALT = "TvStreamer"
    const val INFO = "seal v1 "
    const val MIME = "application/x-tvstreamer-sealed"

    // Base64 without android.util (absent from unit tests) or java.util.Base64 (needs API 26).
    private const val ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

    fun b64(bytes: ByteArray): String {
        val sb = StringBuilder((bytes.size + 2) / 3 * 4)
        var i = 0
        while (i < bytes.size) {
            val b0 = bytes[i].toInt() and 0xff
            val b1 = if (i + 1 < bytes.size) bytes[i + 1].toInt() and 0xff else 0
            val b2 = if (i + 2 < bytes.size) bytes[i + 2].toInt() and 0xff else 0
            sb.append(ALPHABET[b0 shr 2]).append(ALPHABET[(b0 and 3 shl 4) or (b1 shr 4)])
            sb.append(if (i + 1 < bytes.size) ALPHABET[(b1 and 15 shl 2) or (b2 shr 6)] else '=')
            sb.append(if (i + 2 < bytes.size) ALPHABET[b2 and 63] else '=')
            i += 3
        }
        return sb.toString()
    }

    fun unb64(text: String): ByteArray {
        val clean = text.trim().trimEnd('=')
        val out = java.io.ByteArrayOutputStream(clean.length * 3 / 4)
        var buffer = 0
        var bits = 0
        for (c in clean) {
            val v = ALPHABET.indexOf(c)
            require(v >= 0) { "Bad base64" }
            buffer = (buffer shl 6) or v
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out.write((buffer shr bits) and 0xff)
            }
        }
        return out.toByteArray()
    }
}
