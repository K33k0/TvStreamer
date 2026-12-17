package uk.forthewynne.tvstreamer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.util.Log

/** Keeps the receiver listening while the app is in the background. */
class CastService : Service() {
    private var server: CastServer? = null
    private var updateChecker: Thread? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        goForeground()
        if (server == null) {
            server = CastServer(applicationContext, Pairing(applicationContext)).also {
                try {
                    it.start(NanoHttpdTimeout, false)
                    running = true
                    Log.i(TAG, "Listening on port ${CastServer.PORT}")
                } catch (e: Exception) {
                    Log.e(TAG, "Could not start server", e)
                    startError = e.message
                }
            }
        }
        startUpdateChecks()
        return START_STICKY
    }

    /** Checks for a new release now and then, so the browser extension can say one is waiting. */
    private fun startUpdateChecks() {
        if (updateChecker?.isAlive == true) return
        updateChecker = Thread({
            try {
                while (true) {
                    Updater.check(applicationContext)
                    Thread.sleep(60 * 60 * 1000L)
                }
            } catch (_: InterruptedException) {
            }
        }, "update-check").apply { isDaemon = true; start() }
    }

    override fun onDestroy() {
        updateChecker?.interrupt()
        updateChecker = null
        server?.stop()
        server = null
        running = false
        super.onDestroy()
    }

    private fun goForeground() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL, getString(R.string.app_name), NotificationManager.IMPORTANCE_LOW)
            )
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 23) PendingIntent.FLAG_IMMUTABLE else 0)
        )
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
        val notification = builder
            .setContentTitle(getString(R.string.app_name))
            .setContentText(getString(R.string.notification_text))
            .setSmallIcon(R.drawable.ic_notification)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        private const val TAG = "CastService"
        private const val CHANNEL = "receiver"
        private const val NOTIFICATION_ID = 1
        private const val NanoHttpdTimeout = 30_000

        @Volatile var running = false
            private set
        @Volatile var startError: String? = null
            private set

        fun start(context: Context) {
            val intent = Intent(context, CastService::class.java)
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(intent) else context.startService(intent)
        }
    }
}
