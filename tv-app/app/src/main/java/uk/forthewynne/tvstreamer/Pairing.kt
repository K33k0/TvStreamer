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

    /** Returns a new token, or null if the PIN is wrong or pairing is locked after repeated failures. */
    @Synchronized
    fun pair(candidate: String): PairResult {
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
        prefs.edit().putStringSet(KEY_TOKENS, tokens).apply()
        return PairResult.Paired(token)
    }

    @Synchronized
    fun isValid(token: String?): Boolean =
        !token.isNullOrBlank() && prefs.getStringSet(KEY_TOKENS, emptySet())!!.contains(token)

    /** Forgets every paired browser and picks a new PIN. */
    @Synchronized
    fun reset() {
        prefs.edit().remove(KEY_TOKENS).apply()
        newPin()
    }

    sealed interface PairResult {
        data class Paired(val token: String) : PairResult
        data object WrongPin : PairResult
        data object Locked : PairResult
    }

    private companion object {
        const val KEY_PIN = "pin"
        const val KEY_TOKENS = "tokens"
        const val KEY_ID = "device_id"
        const val MAX_FAILURES = 5
        const val LOCK_MS = 60_000L
    }
}
