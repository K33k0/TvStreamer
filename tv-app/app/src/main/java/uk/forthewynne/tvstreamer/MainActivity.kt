package uk.forthewynne.tvstreamer

import android.os.Bundle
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
    }

    override fun onResume() {
        super.onResume()
        handler.post(refresh)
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
    }

    companion object {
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
