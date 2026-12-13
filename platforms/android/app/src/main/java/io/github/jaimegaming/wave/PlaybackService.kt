package io.github.jaimegaming.wave

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.IBinder
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.github.jaimegaming.wave.ui.Loc

















class PlaybackService : Service() {
    private lateinit var session: MediaSession
    private lateinit var manager: NotificationManager
    private lateinit var audio: AudioManager
    private var focus: AudioFocusRequest? = null
    private var player: Player? = null
    private var registered = false

    private var resumeAfterFocus = false

    private val becomingNoisy = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {

            if (intent?.action == AudioManager.ACTION_AUDIO_BECOMING_NOISY) player?.pause()
        }
    }

    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        val player = player ?: return@OnAudioFocusChangeListener
        when (change) {
            AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
                resumeAfterFocus = change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT && player.playing
                player.setDucked(false)
                player.pause()
            }
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> player.setDucked(true)
            AudioManager.AUDIOFOCUS_GAIN -> {
                player.setDucked(false)
                if (resumeAfterFocus) { resumeAfterFocus = false; player.resume() }
            }
        }
    }


    private val publisher: () -> Unit = {
        publish()
        val app = application as WaveApplication
        app.preferences().edit().putInt("volume", (app.player.volume * 100).toInt()).apply()
    }

    override fun onCreate() {
        super.onCreate()
        player = (application as WaveApplication).player
        manager = getSystemService(NotificationManager::class.java)
        audio = getSystemService(AudioManager::class.java)
        createChannel()
        session = MediaSession(this, "Wave").apply {
            setCallback(callback)
            isActive = true
            setFlags(
                MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or
                    MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS,
            )
        }
        ContextCompat.registerReceiver(
            this,
            becomingNoisy,
            IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY),
            ContextCompat.RECEIVER_NOT_EXPORTED,
        )
        registered = true
        player?.observe(publisher)
        publish()
    }

    private val callback = object : MediaSession.Callback() {
        override fun onPlay() {
            player?.resume()
        }

        override fun onPause() {
            resumeAfterFocus = false
            player?.pause()
        }

        override fun onSkipToNext() {
            player?.next()
        }

        override fun onSkipToPrevious() {
            player?.previous()
        }

        override fun onSeekTo(pos: Long) {
            player?.seek(pos / 1000.0)
        }

        override fun onStop() {
            player?.pause()
            stopSelf()
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_TOGGLE -> player?.toggle()
            ACTION_NEXT -> player?.next()
            ACTION_PREVIOUS -> player?.previous()
            ACTION_CLOSE -> {
                // Swiped away or closed explicitly: pause and end the session.
                resumeAfterFocus = false
                player?.pause()
                ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
        }
        if (player?.current != null) {
            startForegroundNow()
            publish()
        } else {
            stopSelf()
        }
        return START_STICKY
    }

    private fun startForegroundNow() {
        ServiceCompat.startForeground(
            this,
            NOTIFICATION_ID,
            build(),
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            } else {
                0
            },
        )
    }


    private fun publish() {
        val player = player ?: return
        val song = player.current
        if (song == null) {
            stopSelf()
            return
        }
        session.setMetadata(
            MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE, song.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST, song.artist)
                .putString(MediaMetadata.METADATA_KEY_ALBUM, song.album)
                .putLong(MediaMetadata.METADATA_KEY_DURATION, (player.duration * 1000).toLong())
                .build(),
        )
        session.setPlaybackState(
            PlaybackState.Builder()
                .setActions(
                    PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or
                        PlaybackState.ACTION_PLAY_PAUSE or PlaybackState.ACTION_SKIP_TO_NEXT or
                        PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_SEEK_TO or
                        PlaybackState.ACTION_STOP,
                )
                .setState(
                    if (player.playing) PlaybackState.STATE_PLAYING else PlaybackState.STATE_PAUSED,
                    (player.time * 1000).toLong(),
                    if (player.playing) 1f else 0f,
                )
                .build(),
        )
        if (player.playing) requestFocus()



        startForegroundNow()
        WaveWidgetProvider.refresh(this)
    }

    private fun build(): Notification {
        val player = player
        val song = player?.current
        val open = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java)
                .putExtra(MainActivity.EXTRA_OPEN_PLAYER, true)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )


        fun action(code: Int, name: String): PendingIntent = PendingIntent.getBroadcast(
            this,
            code,
            Intent(this, PlaybackActionReceiver::class.java).setAction(name),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        fun toggle(icon: Int, title: String, intent: PendingIntent): Notification.Action =
            Notification.Action.Builder(icon, title, intent).build()
        fun closeIntent(): PendingIntent = PendingIntent.getService(
            this,
            4,
            Intent(this, PlaybackService::class.java).setAction(ACTION_CLOSE),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val body = listOfNotNull(
            song?.artist?.takeIf { it.isNotBlank() },
            song?.album?.takeIf { it.isNotBlank() },
        ).joinToString(" · ")
        val playing = player?.playing == true
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification_wave)
            .setContentTitle(song?.title ?: "Wave")
            .setContentText(body)
            .setContentIntent(open)
            .setOngoing(playing)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            // Swiping away a paused notification stops the playback session cleanly.
            .setDeleteIntent(closeIntent())
            .addAction(toggle(R.drawable.ic_notification_prev, Loc.t("Previous"), action(1, ACTION_PREVIOUS)))
            .addAction(
                toggle(
                    if (playing) R.drawable.ic_notification_pause else R.drawable.ic_notification_play,
                    Loc.t(if (playing) "Pause" else "Play"),
                    action(2, ACTION_TOGGLE),
                ),
            )
            .addAction(toggle(R.drawable.ic_notification_next, Loc.t("Next"), action(3, ACTION_NEXT)))
            .addAction(toggle(R.drawable.ic_notification_close, Loc.t("Close"), closeIntent()))
            .setStyle(
                Notification.MediaStyle()
                    .setMediaSession(session.sessionToken)
                    .setShowActionsInCompactView(0, 1, 2),
            )
            .build()
    }

    private fun requestFocus() {
        val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build(),
            )
            .setOnAudioFocusChangeListener(focusListener)
            .setWillPauseWhenDucked(false)
            .build()
        focus = request
        audio.requestAudioFocus(request)
    }

    private fun createChannel() {
        val channel = NotificationChannel(CHANNEL, Loc.t("Playback"), NotificationManager.IMPORTANCE_LOW).apply {
            description = Loc.t("The song that is playing")
            setShowBadge(false)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        manager.createNotificationChannel(channel)
    }

    override fun onDestroy() {
        if (registered) runCatching { unregisterReceiver(becomingNoisy) }
        registered = false
        focus?.let { audio.abandonAudioFocusRequest(it) }
        session.isActive = false
        session.release()
        player?.stopObserving(publisher)
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        const val CHANNEL = "wave-playback"
        const val NOTIFICATION_ID = 41
        const val ACTION_TOGGLE = "io.github.jaimegaming.wave.TOGGLE"
        const val ACTION_NEXT = "io.github.jaimegaming.wave.NEXT"
        const val ACTION_PREVIOUS = "io.github.jaimegaming.wave.PREVIOUS"
        const val ACTION_CLOSE = "io.github.jaimegaming.wave.CLOSE"








        fun refresh(context: Context) {
            val player = (context.applicationContext as WaveApplication).player
            if (player.current == null) return
            val intent = Intent(context, PlaybackService::class.java)
            runCatching { context.startForegroundService(intent) }
                .onFailure { runCatching { context.startService(intent) } }
            WaveWidgetProvider.refresh(context)
        }
    }
}








class PlaybackActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val player = (context.applicationContext as WaveApplication).player
        when (intent.action) {
            PlaybackService.ACTION_TOGGLE -> player.toggle()
            PlaybackService.ACTION_NEXT -> player.next()
            PlaybackService.ACTION_PREVIOUS -> player.previous()
        }
        PlaybackService.refresh(context)
    }
}
