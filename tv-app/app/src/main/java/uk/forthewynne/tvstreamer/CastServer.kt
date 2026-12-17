package uk.forthewynne.tvstreamer

import android.content.Context
import android.content.Intent
import android.util.Log
import fi.iki.elonen.NanoHTTPD
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * Small HTTP API the browser extension talks to over the local network.
 *
 *   GET  /info     - who this TV is (no pairing needed)
 *   POST /pair     - {"pin":"1234"} -> {"token":"..."}
 *   POST /play     - a CastRequest as JSON, plus "mode" (replace|new|queue) and "slot" (0-3);
 *                    opens the player and returns {"slot":n}
 *   POST /control  - {"action":"...","slot":0,"value":12.5}. Actions: play, pause, toggle, seek,
 *                    seekBy, volume, next, audio, close, removeQueued, clearQueue, stop (all screens)
 *   GET  /status   - every screen and its queue, plus top-level fields for the screen with sound
 *
 * Everything except /info and /pair needs "Authorization: Bearer <token>".
 *
 * Encryption (see [Seal]): /pair takes the browser's public key as "key" and returns the TV's.
 * From then on that browser POSTs every call as Content-Type application/x-tvstreamer-sealed,
 * {"iv","data"} wrapping {"ts": ms, "body": {...}}, and gets sealed replies; plain calls with its
 * token are refused. Browsers paired before encryption call POST /pair/upgrade {"key"} once.
 */
class CastServer(
    private val context: Context,
    private val pairing: Pairing,
    port: Int = PORT,
) : NanoHTTPD(port) {

    override fun serve(session: IHTTPSession): Response {
        if (session.method == Method.OPTIONS) return cors(newFixedLengthResponse(Response.Status.NO_CONTENT, MIME_PLAINTEXT, ""))
        return cors(
            try {
                route(session)
            } catch (e: Exception) {
                val (status, message) = failure(e)
                error(status, message)
            }
        )
    }

    /** The HTTP status and message for a failed request. */
    private fun failure(e: Exception): Pair<Response.Status, String> = when (e) {
        is Failure -> e.status to (e.message ?: "")
        is IllegalArgumentException -> Response.Status.BAD_REQUEST to (e.message ?: "Bad request")
        is IllegalStateException -> Response.Status.CONFLICT to (e.message ?: "Not possible right now")
        is org.json.JSONException -> Response.Status.BAD_REQUEST to "Invalid JSON: ${e.message}"
        else -> {
            Log.e(TAG, "Request failed", e)
            Response.Status.INTERNAL_ERROR to (e.message ?: e.javaClass.simpleName)
        }
    }

    private class Failure(val status: Response.Status, message: String) : Exception(message)

    /** The name the owner gave this TV (e.g. "Living room Fire TV"), else the model code. */
    private fun deviceName(): String {
        val resolver = context.contentResolver
        return listOf(
            { android.provider.Settings.Global.getString(resolver, "device_name") },
            { android.provider.Settings.Secure.getString(resolver, "bluetooth_name") },
        ).firstNotNullOfOrNull { read -> runCatching(read).getOrNull()?.takeIf { it.isNotBlank() } }
            ?: android.os.Build.MODEL
    }

    private fun route(session: IHTTPSession): Response {
        val path = session.uri.trimEnd('/')
        when (path) {
            "/info" -> return json(
                JSONObject()
                    .put("app", "TvStreamer")
                    .put("version", BuildConfigInfo.versionName(context))
                    .put("name", deviceName())
                    .put("id", pairing.deviceId)
                    .put("paired", pairing.isValid(token(session)))
                    .put("sealed", true)
                    .apply { Updater.available?.let { put("update", it.version) } }
            )
            "/pair" -> {
                requirePost(session)
                val body = readJson(session)
                val browserKey = body.optString("key").takeIf { it.isNotEmpty() }?.let(Seal::unb64)
                return when (val r = pairing.pair(body.optString("pin"), browserKey)) {
                    is Pairing.PairResult.Paired -> json(JSONObject().put("token", r.token).apply { r.tvKey?.let { put("key", Seal.b64(it)) } })
                    Pairing.PairResult.WrongPin -> error(Response.Status.FORBIDDEN, "Wrong PIN")
                    Pairing.PairResult.Locked -> error(Response.Status.FORBIDDEN, "Too many wrong PINs. Wait a minute and try again.")
                }
            }
        }

        val token = token(session)
        if (token == null || !pairing.isValid(token)) {
            return error(Response.Status.UNAUTHORIZED, "Not paired with this TV")
        }
        if (path == "/pair/upgrade") {
            requirePost(session)
            val tvKey = pairing.upgrade(token, Seal.unb64(readJson(session).getString("key")))
            return json(JSONObject().put("key", Seal.b64(tvKey)))
        }

        val key = pairing.keyFor(token)
        if (session.headers["content-type"]?.startsWith(Seal.MIME) == true) {
            if (key == null) return error(Response.Status.BAD_REQUEST, "This browser was paired without encryption")
            return sealed(session, path, token, key)
        }
        if (key != null) {
            return error(Response.Status.FORBIDDEN, "This browser talks to the TV encrypted; plain requests are refused")
        }
        // A browser paired before encryption (an older extension).
        if (path != "/status") requirePost(session)
        return json(handle(path, if (session.method == Method.POST) readJson(session) else null))
    }

    private val seenIvs = object : LinkedHashMap<String, Boolean>() {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, Boolean>?) = size > 4096
    }

    /** Opens a sealed request, runs it and seals the reply (errors included). */
    private fun sealed(session: IHTTPSession, path: String, token: String, key: ByteArray): Response {
        requirePost(session)
        val envelope = readJson(session)
        val ivText = envelope.getString("iv")
        val plain = try {
            Seal.open(key, Seal.Sealed(Seal.unb64(ivText), Seal.unb64(envelope.getString("data"))), Seal.requestAad(token, path))
        } catch (e: java.security.GeneralSecurityException) {
            return error(Response.Status.FORBIDDEN, "Couldn't decrypt the request: pair this browser again")
        }
        val (status, reply) = try {
            val message = JSONObject(String(plain, Charsets.UTF_8))
            val ts = message.getLong("ts")
            if (kotlin.math.abs(System.currentTimeMillis() - ts) > MAX_CLOCK_SKEW_MS) {
                throw Failure(Response.Status.FORBIDDEN, "The TV's clock and this computer's differ by over an hour. Check the time on both.")
            }
            synchronized(seenIvs) {
                if (seenIvs.put(ivText, true) != null) throw Failure(Response.Status.FORBIDDEN, "Repeated request refused")
            }
            Response.Status.OK to handle(path, message.optJSONObject("body") ?: JSONObject())
        } catch (e: Exception) {
            val (status, text) = failure(e)
            status to JSONObject().put("error", text)
        }
        val out = Seal.seal(key, reply.toString().toByteArray(Charsets.UTF_8), Seal.replyAad(token, path, ivText))
        val body = JSONObject().put("iv", Seal.b64(out.iv)).put("data", Seal.b64(out.data))
        return newFixedLengthResponse(status, Seal.MIME, body.toString())
    }

    /** Runs an API call for a paired browser. `body` is null for a plain GET. */
    private fun handle(path: String, body: JSONObject?): JSONObject {
        fun post(): JSONObject = body ?: throw IllegalArgumentException("Use POST")
        return when (path) {
            "/play" -> {
                val body = post()
                val request = CastRequest.fromJson(body)
                val mode = PlayMode.parse(body.optString("mode"))
                val (slot, needsPlayer) = PlaybackBridge.play(request, mode, slotOf(body))
                if (needsPlayer) {
                    context.startActivity(
                        Intent(context, PlayerActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    )
                }
                JSONObject().put("ok", true).put("slot", slot)
            }
            "/control" -> {
                val body = post()
                val value = if (body.has("value")) body.getDouble("value") else null
                PlaybackBridge.control(slotOf(body), body.getString("action"), value)
            }
            "/status" -> PlaybackBridge.status().apply { Updater.available?.let { put("update", it.version) } }
            else -> throw Failure(Response.Status.NOT_FOUND, "No such endpoint")
        }
    }

    /** The 0-based screen number, if the request names one. */
    private fun slotOf(body: JSONObject): Int? =
        if (body.has("slot") && !body.isNull("slot")) body.getInt("slot") else null

    private fun token(session: IHTTPSession): String? =
        session.headers["authorization"]?.removePrefix("Bearer ")?.trim()

    private fun requirePost(session: IHTTPSession) {
        require(session.method == Method.POST) { "Use POST" }
    }

    /** Reads the body as UTF-8 (NanoHTTPD's own parser assumes ASCII for JSON bodies). */
    private fun readJson(session: IHTTPSession): JSONObject {
        val length = session.headers["content-length"]?.toIntOrNull() ?: 0
        require(length in 1..MAX_BODY) { "Missing or oversized body" }
        val out = ByteArrayOutputStream(length)
        val buf = ByteArray(8192)
        var remaining = length
        while (remaining > 0) {
            val n = session.inputStream.read(buf, 0, minOf(buf.size, remaining))
            if (n < 0) break
            out.write(buf, 0, n)
            remaining -= n
        }
        return JSONObject(String(out.toByteArray(), Charsets.UTF_8))
    }

    private fun json(body: JSONObject): Response =
        newFixedLengthResponse(Response.Status.OK, "application/json; charset=utf-8", body.toString())

    private fun error(status: Response.Status, message: String): Response =
        newFixedLengthResponse(status, "application/json; charset=utf-8", JSONObject().put("error", message).toString())

    private fun cors(response: Response): Response = response.apply {
        addHeader("Access-Control-Allow-Origin", "*")
        addHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        addHeader("Access-Control-Allow-Headers", "Content-Type, Authorization")
        addHeader("Access-Control-Allow-Private-Network", "true")
    }

    companion object {
        const val PORT = 8765
        private const val TAG = "CastServer"
        // Room for cookies, headers and subtitles sent as text.
        private const val MAX_BODY = 4 * 1024 * 1024
        private const val MAX_CLOCK_SKEW_MS = 60 * 60 * 1000L
    }
}

object BuildConfigInfo {
    fun versionName(context: Context): String =
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "?"
}
