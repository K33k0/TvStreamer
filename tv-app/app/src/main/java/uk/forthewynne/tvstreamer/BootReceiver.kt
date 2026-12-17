package uk.forthewynne.tvstreamer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Starts listening when the TV boots, so the app never has to be opened by hand. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            runCatching { CastService.start(context) }
        }
    }
}
