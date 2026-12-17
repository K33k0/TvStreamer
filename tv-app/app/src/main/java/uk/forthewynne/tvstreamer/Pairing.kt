package uk.forthewynne.tvstreamer

import android.content.Context
import java.security.SecureRandom
import java.util.UUID

/**
 * The TV shows a PIN; a browser that sends the right PIN gets a token it uses from then on.
 * This stops anyone else on the network from sending streams to the TV.
 */
class Pairing(context: Context) {
    private val prefs = context.getSharedPreferences("pairing", Context.MODE_PRIVATE)
    private val random = SecureRandom()

    private var failures = 0
    private var lockedUntil = 0L

    val pin: String
        @Synchronized get() = prefs.getString(KEY_PIN, null) ?: newPin()

    /** Stays the same for this install, so a browser can find the TV again if its IP address changes. */
    val deviceId: String
        @Synchronized get() = prefs.getString(KEY_ID, null)
            ?: UUID.randomUUID().toString().also { prefs.edit().putString(KEY_ID, it).apply() }

    @Synchronized
    fun newPin(): String {
        val pin = String.format("%04d", random.nextInt(10_000))
        prefs.edit().putString(KEY_PIN, pin).apply()
        return pin
    }

    /**
     * Swaps a correct PIN for a new token. With the browser's public key (`browserKey`, raw P-384),
     * it also agrees an encryption key for the token and returns the TV's public key.
     */
    @Synchronized
    fun pair(candidate: String, browserKey: ByteArray? = null): PairResult {
        val now = System.currentTimeMillis()
        if (now < lockedUntil) return PairResult.Locked
        if (candidate.trim() != pin) {
            failures++
            if (failures >= MAX_FAILURES) {
                failures = 0
                lockedUntil = now + LOCK_MS
            }
            return PairResult.WrongPin
        }
        failures = 0
        val token = UUID.randomUUID().toString()
        val tokens = prefs.getStringSet(KEY_TOKENS, emptySet())!!.toMutableSet()
        tokens += token
        val edit = prefs.edit().putStringSet(KEY_TOKENS, tokens)
        val tvKey = browserKey?.let { agree(edit, token, it) }
        edit.apply()
        return PairResult.Paired(token, tvKey)
    }

    /**
     * Gives a browser paired before encryption its key. Only once per token: after that the token
     * only works encrypted, so someone who copied it from the network can't swap the key.
     */
    @Synchronized
    fun upgrade(token: String, browserKey: ByteArray): ByteArray {
        require(isValid(token)) { "Not paired with this TV" }
        check(keyFor(token) == null) { "This browser already uses encryption" }
        val edit = prefs.edit()
        return agree(edit, token, browserKey).also { edit.apply() }
    }

    /** The encryption key for a token, or null for a browser paired before encryption. */
    @Synchronized
    fun keyFor(token: String): ByteArray? = prefs.getString(KEY_SEAL + token, null)?.let(Seal::unb64)

    private fun agree(edit: android.content.SharedPreferences.Editor, token: String, browserKey: ByteArray): ByteArray {
        val ours = Seal.newKeyPair()
        edit.putString(KEY_SEAL + token, Seal.b64(Seal.deriveKey(ours, browserKey, token)))
        return Seal.publicRaw(ours)
    }

    @Synchronized
    fun isValid(token: String?): Boolean =
        !token.isNullOrBlank() && prefs.getStringSet(KEY_TOKENS, emptySet())!!.contains(token)

    /** Forgets every paired browser and picks a new PIN. */
    @Synchronized
    fun reset() {
        val edit = prefs.edit().remove(KEY_TOKENS)
        prefs.all.keys.filter { it.startsWith(KEY_SEAL) }.forEach(edit::remove)
        edit.apply()
        newPin()
    }

    sealed interface PairResult {
        data class Paired(val token: String, val tvKey: ByteArray? = null) : PairResult
        data object WrongPin : PairResult
        data object Locked : PairResult
    }

    private companion object {
        const val KEY_PIN = "pin"
        const val KEY_TOKENS = "tokens"
        const val KEY_ID = "device_id"
        const val KEY_SEAL = "seal:"
        const val MAX_FAILURES = 5
        const val LOCK_MS = 60_000L
    }
}
