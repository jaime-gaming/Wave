package io.github.jaimegaming.wave

import android.app.Application
import io.github.jaimegaming.wave.ui.Loc

class WaveApplication : Application() {
    lateinit var library: Library
        private set
    lateinit var player: Player
        private set

    override fun onCreate() {
        super.onCreate()

        // Best-effort crash log: append to the cache next to the audio files,
        // then hand off to the previous handler so the OS still decides.
        // Logging must never take the app down.
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, error ->
            runCatching {
                val log = java.io.File(cacheDir, "wave-crash.log")
                if (!log.exists() || log.length() < 256 * 1024) {
                    log.appendText("[${java.time.OffsetDateTime.now()}] ${thread.name}\n${error.stackTraceToString()}\n\n")
                }
            }
            previous?.uncaughtException(thread, error)
                ?: android.os.Process.killProcess(android.os.Process.myPid())
        }

        Loc.init(this)
        library = Library(this)
        player = Player(this)
        player.volume = preferences().getInt("volume", 100) / 100f
    }

    fun preferences() = getSharedPreferences("wave", MODE_PRIVATE)
}


val android.content.Context.wave: WaveApplication
    get() = applicationContext as WaveApplication
