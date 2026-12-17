package uk.forthewynne.tvstreamer

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.os.Handler
import android.os.Looper
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import java.net.Inet4Address
import java.net.NetworkInterface

/** Home screen: shows the address and PIN to enter in the browser extension. */
class MainActivity : AppCompatActivity() {
    private lateinit var pairing: Pairing
    private val handler = Handler(Looper.getMainLooper())
    private val refresh = object : Runnable {
        override fun run() {
            render()
            handler.postDelayed(this, 5_000)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        pairing = Pairing(this)
        CastService.start(this)

        findViewById<Button>(R.id.reset_button).setOnClickListener {
            pairing.reset()
            render()
        }
        findViewById<Button>(R.id.update_button).setOnClickListener { update() }
    }

    /** Looks for a new release in the background and shows the Update button if there is one. */
    private fun checkForUpdate() {
        Thread {
            Updater.check(applicationContext)
            runOnUiThread { render() }
        }.start()
    }

    private fun update() {
        val release = Updater.available ?: return
        if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            // Android 8+ asks once whether this app may install updates.
            val settings = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))
            try {
                startActivity(settings)
            } catch (_: ActivityNotFoundException) {
                updateFailed = getString(R.string.update_allow)
                render()
            }
            return
        }
        val button = findViewById<Button>(R.id.update_button)
        button.isEnabled = false
        updateFailed = null
        updating = true
        Thread {
            try {
                Updater.downloadAndInstall(applicationContext, release) { percent ->
                    runOnUiThread { button.text = getString(R.string.update_downloading, percent) }
                }
            } catch (e: Exception) {
                updateFailed = getString(R.string.update_failed, e.message ?: e.javaClass.simpleName)
            }
            updating = false
            runOnUiThread {
                button.isEnabled = true
                render()
            }
        }.start()
    }

    override fun onResume() {
        super.onResume()
        handler.post(refresh)
        checkForUpdate()
    }

    override fun onPause() {
        handler.removeCallbacks(refresh)
        super.onPause()
    }

    private fun render() {
        val ip = localIpAddress()
        findViewById<TextView>(R.id.address).text =
            if (ip != null) "$ip:${CastServer.PORT}" else getString(R.string.no_network)
        findViewById<TextView>(R.id.pin).text = pairing.pin
        findViewById<TextView>(R.id.status).text = when {
            CastService.startError != null -> getString(R.string.status_failed, CastService.startError)
            CastService.running -> getString(R.string.status_ready)
            else -> getString(R.string.status_starting)
        }
        updateFailed?.let { findViewById<TextView>(R.id.status).text = it }
        val release = Updater.available
        findViewById<Button>(R.id.update_button).apply {
            visibility = if (release != null) View.VISIBLE else View.GONE
            if (release != null && !updating) text = getString(R.string.update_button, release.version)
        }
    }

    companion object {
        /** Why the last update attempt failed, shown in place of the status line. */
        @Volatile var updateFailed: String? = null
        @Volatile private var updating = false

        fun localIpAddress(): String? = runCatching {
            NetworkInterface.getNetworkInterfaces().toList()
                .filter { it.isUp && !it.isLoopback }
                .flatMap { it.inetAddresses.toList() }
                .filterIsInstance<Inet4Address>()
                .firstOrNull { it.isSiteLocalAddress }
                ?.hostAddress
        }.getOrNull()
    }
}
