package uk.forthewynne.tvstreamer

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL

/**
 * Checks GitHub for a newer release of the app, and downloads and installs it when asked.
 * Android always asks the viewer to confirm the install, and only accepts an APK signed with
 * the same key as the installed app.
 */
object Updater {
    private const val TAG = "Updater"
    const val LATEST_RELEASE_URL = "https://api.github.com/repos/K33k0/TvStreamer/releases/latest"
    private const val CHECK_EVERY_MS = 6 * 60 * 60 * 1000L

    data class Release(val version: String, val apkUrl: String, val pageUrl: String)

    /** The newer release found by the last check, if any. */
    @Volatile var available: Release? = null
        private set

    @Volatile private var lastCheck = 0L

    /** True if [latest] (e.g. "v0.4.0" or "0.4.0") is a later version than [current]. */
    fun isNewer(latest: String, current: String): Boolean {
        val a = parts(latest) ?: return false
        val b = parts(current) ?: return true
        for (i in 0 until maxOf(a.size, b.size)) {
            val x = a.getOrElse(i) { 0 }
            val y = b.getOrElse(i) { 0 }
            if (x != y) return x > y
        }
        return false
    }

    private fun parts(version: String): List<Int>? =
        version.trim().removePrefix("v").substringBefore('-').split('.')
            .map { it.toIntOrNull() ?: return null }
            .takeIf { it.isNotEmpty() }

    /**
     * Asks GitHub for the latest release, at most every few hours unless [force]. Blocks: call it
     * off the main thread. Returns the release if it's newer than this app.
     */
    fun check(context: Context, force: Boolean = false): Release? {
        val now = System.currentTimeMillis()
        if (!force && now - lastCheck < CHECK_EVERY_MS) return available
        lastCheck = now
        val current = BuildConfigInfo.versionName(context)
        available = runCatching {
            val json = JSONObject(get(LATEST_RELEASE_URL).inputStream.bufferedReader().use { it.readText() })
            val tag = json.getString("tag_name")
            val assets = json.getJSONArray("assets")
            val apk = (0 until assets.length()).map { assets.getJSONObject(it) }
                .firstOrNull { it.getString("name").endsWith(".apk") }
                ?: return@runCatching null
            Release(tag.removePrefix("v"), apk.getString("browser_download_url"), json.optString("html_url"))
                .takeIf { isNewer(tag, current) }
        }.onFailure { Log.w(TAG, "Update check failed", it) }.getOrNull()
        return available
    }

    /** Downloads the release and hands it to Android's installer, which asks the viewer to confirm. Blocks. */
    fun downloadAndInstall(context: Context, release: Release, onProgress: (Int) -> Unit) {
        val file = File(context.cacheDir, "update.apk")
        val conn = get(release.apkUrl)
        val total = conn.contentLengthLong
        conn.inputStream.use { input ->
            file.outputStream().use { output ->
                val buffer = ByteArray(64 * 1024)
                var done = 0L
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    output.write(buffer, 0, n)
                    done += n
                    if (total > 0) onProgress((done * 100 / total).toInt())
                }
            }
        }

        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            .apply { setAppPackageName(context.packageName) }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("TvStreamer.apk", 0, file.length()).use { out ->
                file.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or
                (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val result = PendingIntent.getBroadcast(
                context, id, Intent(context, InstallResultReceiver::class.java), flags,
            )
            session.commit(result.intentSender)
        }
    }

    private fun get(url: String): HttpURLConnection =
        (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = 10_000
            readTimeout = 30_000
            instanceFollowRedirects = true
            setRequestProperty("Accept", "application/vnd.github+json, application/octet-stream")
            setRequestProperty("User-Agent", "TvStreamer-TV")
            if (responseCode !in 200..299) throw IllegalStateException("HTTP $responseCode from ${URL(url).host}")
        }
}

/** Gets the installer's answer: shows Android's confirm screen, or reports a failure. */
class InstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT) ?: return
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            }
            PackageInstaller.STATUS_SUCCESS -> Unit // Android restarts the app's components itself.
            else -> {
                val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "status $status"
                Log.w("Updater", "Install failed: $message")
                MainActivity.updateFailed = context.getString(R.string.update_failed, message)
            }
        }
    }
}
