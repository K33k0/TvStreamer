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
            } catch (e: IllegalArgumentException) {
                error(Response.Status.BAD_REQUEST, e.message ?: "Bad request")
            } catch (e: IllegalStateException) {
                error(Response.Status.CONFLICT, e.message ?: "Not possible right now")
            } catch (e: org.json.JSONException) {
                error(Response.Status.BAD_REQUEST, "Invalid JSON: ${e.message}")
            } catch (e: Exception) {
                Log.e(TAG, "Request failed", e)
                error(Response.Status.INTERNAL_ERROR, e.message ?: e.javaClass.simpleName)
            }
        )
    }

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
                    .apply { Updater.available?.let { put("update", it.version) } }
            )
            "/pair" -> {
                requirePost(session)
                val pin = readJson(session).optString("pin")
                return when (val r = pairing.pair(pin)) {
                    is Pairing.PairResult.Paired -> json(JSONObject().put("token", r.token))
                    Pairing.PairResult.WrongPin -> error(Response.Status.FORBIDDEN, "Wrong PIN")
                    Pairing.PairResult.Locked -> error(Response.Status.FORBIDDEN, "Too many wrong PINs. Wait a minute and try again.")
                }
            }
        }

        if (!pairing.isValid(token(session))) {
            return error(Response.Status.UNAUTHORIZED, "Not paired with this TV")
        }

        return when (path) {
            "/play" -> {
                requirePost(session)
                val body = readJson(session)
                val request = CastRequest.fromJson(body)
                val mode = PlayMode.parse(body.optString("mode"))
                val (slot, needsPlayer) = PlaybackBridge.play(request, mode, slotOf(body))
                if (needsPlayer) {
                    context.startActivity(
                        Intent(context, PlayerActivity::class.java)
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                    )
                }
                json(JSONObject().put("ok", true).put("slot", slot))
            }
            "/control" -> {
                requirePost(session)
                val body = readJson(session)
                val value = if (body.has("value")) body.getDouble("value") else null
                json(PlaybackBridge.control(slotOf(body), body.getString("action"), value))
            }
            "/status" -> json(PlaybackBridge.status().apply { Updater.available?.let { put("update", it.version) } })
            else -> error(Response.Status.NOT_FOUND, "No such endpoint")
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
    }
}

object BuildConfigInfo {
    fun versionName(context: Context): String =
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "?"
}
