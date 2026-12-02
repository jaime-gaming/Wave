package io.github.jaimegaming.wave.ui

import android.Manifest
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import io.github.jaimegaming.wave.wave
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import io.github.jaimegaming.wave.Song
import io.github.jaimegaming.wave.Updates








@Composable
fun WaveApp(version: String, opening: Opening = Opening.Default) {
    val context = LocalContext.current
    val state = rememberWaveState(context)
    val player = state.player
    val uriHandler = androidx.compose.ui.platform.LocalUriHandler.current
    var availableUpdate by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(version) { availableUpdate = Updates.check(context, version) }
    availableUpdate?.let { release ->
        AlertDialog(
            onDismissRequest = { availableUpdate = null },
            title = { Text(Loc.t("Wave update available")) },
            text = { Text(Loc.t("A newer version ({version}) is available. Download the matching signed APK and install it over Wave to keep your library.").replace("{version}", release)) },
            confirmButton = { TextButton(onClick = { availableUpdate = null; uriHandler.openUri("https://github.com/jaime-gaming/Wave/releases/latest") }) { Text(Loc.t("View release")) } },
            dismissButton = { TextButton(onClick = { availableUpdate = null }) { Text(Loc.t("Later")) } },
        )
    }
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        state.importMusic(uris)
    }
    val folder = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocumentTree()) { tree ->
        tree?.let { state.importFolder(it) }
    }
    val welcomePreferences = context.wave.preferences()
    var welcomeOpen by remember {
        mutableStateOf(opening == Opening.Default && state.songs.isEmpty() && !welcomePreferences.getBoolean("welcomeDone", false))
    }
    fun finishWelcome() {
        welcomePreferences.edit().putBoolean("welcomeDone", true).apply()
        welcomeOpen = false
    }
    if (welcomeOpen) {
        AlertDialog(
            onDismissRequest = { finishWelcome() },
            title = { Text(Loc.t("Welcome to Wave")) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    Text(Loc.t("Your music, your space. Let’s set it up together."))
                    Spacer(Modifier.height(16.dp))
                    TextButton(onClick = { finishWelcome(); folder.launch(null) }) { Text(Loc.t("Add a folder")) }
                    TextButton(onClick = { finishWelcome(); picker.launch(arrayOf("audio/*")) }) { Text(Loc.t("Add my music")) }
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(Loc.t("Automatic lyrics"))
                            Text(Loc.t("Look up missing lyrics for the song you play. Its title and artist are sent to LRCLIB; your audio stays here."), style = MaterialTheme.typography.bodySmall)
                        }
                        val lyricsLabel = Loc.t("Automatic lyrics")
                        Switch(checked = state.onlineLyrics, onCheckedChange = { state.setLyricsOnline(it) }, modifier = Modifier.semantics { contentDescription = lyricsLabel })
                    }
                }
            },
            confirmButton = { TextButton(onClick = { finishWelcome() }) { Text(Loc.t("Explore Wave")) } },
        )
    }
    val addMusic: () -> Unit = { state.addOpen = true }
    var settingsReturn by remember { mutableStateOf(Destination.Home) }
    val openSettings: () -> Unit = {
        if (state.destination != Destination.Settings) settingsReturn = state.destination
        state.destination = Destination.Settings
        state.open = null
    }


    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { grants ->
        if (grants.values.any { it }) state.importFromDevice()
        else state.notice = Loc.t("Wave needs permission to read the music on this device.")
    }
    val importDevice: () -> Unit = {
        val audio = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        if (ContextCompat.checkSelfPermission(context, audio) == PackageManager.PERMISSION_GRANTED) {
            state.importFromDevice()
        } else {
            permission.launch(arrayOf(audio))
        }
    }

    LaunchedEffect(opening) {
        when (opening) {
            is Opening.Where -> state.destination = opening.destination
            Opening.Favorites -> {
                state.destination = Destination.Library
                state.shelf = Shelf.Favorites
            }
            Opening.Player -> if (player.current != null) state.nowPlayingOpen = true
            Opening.Default -> Unit
        }
    }
    DisposableEffect(Unit) {
        onDispose { state.dispose() }
    }
    val currentSong = player.current?.let { playing -> state.songs.find { it.id == playing.id } ?: playing }

    val hostView = LocalView.current
    DisposableEffect(hostView, player.playing, currentSong?.id) {
        hostView.keepScreenOn = player.playing && currentSong != null
        onDispose { hostView.keepScreenOn = false }
    }
    LaunchedEffect(currentSong?.id, state.onlineLyrics) {
        currentSong?.let { state.maybeLookupLyrics(it) }
    }


    BackHandler(enabled = state.nowPlayingOpen && !state.queueOpen) { state.nowPlayingOpen = false }
    BackHandler(enabled = state.queueOpen) { state.queueOpen = false }
    BackHandler(enabled = !state.nowPlayingOpen && !state.queueOpen && state.open != null) {
        state.open = null
    }
    BackHandler(enabled = !state.nowPlayingOpen && !state.queueOpen && state.open == null && state.destination == Destination.Settings) {
        state.destination = settingsReturn
    }

    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val wideLayout = screenWidthDp >= 600
    val deviceProfile = rememberDeviceProfile()

    Box(Modifier.fillMaxSize()) {
        Row(
            Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
        ) {
            if (wideLayout) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .windowInsetsPadding(
                            WindowInsets.safeDrawing.only(
                                WindowInsetsSides.Start + WindowInsetsSides.Vertical,
                            ),
                        ),
                    contentAlignment = Alignment.TopCenter,
                ) {
                    WaveNavigationRail(state.destination) { item ->
                        state.destination = item
                        state.open = null
                    }
                }
            }
            Scaffold(
                modifier = Modifier.weight(1f),
                containerColor = MaterialTheme.colorScheme.background,
                contentWindowInsets = WindowInsets.safeDrawing,
                bottomBar = {
                    Column(
                        Modifier.windowInsetsPadding(
                            WindowInsets.safeDrawing.only(
                                WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom,
                            ),
                        ),
                    ) {
                        if (currentSong != null) {
                            MiniPlayer(
                                player = player,
                                song = currentSong,
                                onOpen = { state.nowPlayingOpen = true },
                                onQueue = { state.queueOpen = true },
                            )
                        }
                        if (!wideLayout) {
                            WaveNavigation(state.destination) { item ->
                                state.destination = item
                                state.open = null
                            }
                        }
                    }
                },
            ) { padding ->
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(padding),
                ) {
                    Column(modifier = Modifier.fillMaxWidth()) {
                        Notice(state.notice) { state.clearMessage() }
                        val playSong: (Song) -> Unit = { song -> state.play(song) }
                        val motionEnabled = waveMotionEnabled()
                        CompositionLocalProvider(
                            LocalWaveProfile provides deviceProfile,
                            LocalChromeActions provides ChromeActions(addMusic, openSettings),
                        ) {
                            AnimatedContent(
                                targetState = state.destination,
                                transitionSpec = {
                                    val enabled = motionEnabled
                                    (fadeIn(tween(if (enabled) 220 else 0)) +
                                        slideInVertically(tween(if (enabled) 240 else 0)) { if (enabled) 18 else 0 }) togetherWith
                                        (fadeOut(tween(if (enabled) 100 else 0)) +
                                            slideOutVertically(tween(if (enabled) 120 else 0)) { if (enabled) 4 else 0 })
                                },
                                label = "page",
                            ) { destination ->
                                when (destination) {
                                    Destination.Home -> HomeScreen(state, addMusic, playSong)
                                    Destination.Search -> SearchScreen(state, playSong)
                                    Destination.Library -> LibraryScreen(state, addMusic, playSong)
                                    Destination.Remix -> RemixScreen(state)
                                    Destination.Settings -> SettingsScreen(state, version, addMusic) { state.destination = settingsReturn }
                                }
                            }
                        }
                    }
                }
            }
        }
        val motionOn = waveMotionEnabled()
        AnimatedVisibility(
            visible = state.nowPlayingOpen && currentSong != null,
            enter = slideInVertically(
                animationSpec = tween(if (motionOn) 300 else 0, easing = FastOutSlowInEasing),
                initialOffsetY = { (it * 0.28f).toInt() },
            ) + scaleIn(
                animationSpec = tween(if (motionOn) 300 else 0, easing = FastOutSlowInEasing),
                initialScale = 0.92f,
                transformOrigin = TransformOrigin(0.5f, 0.96f),
            ) + fadeIn(tween(if (motionOn) 220 else 0)),
            exit = slideOutVertically(
                animationSpec = tween(if (motionOn) 250 else 0, easing = FastOutSlowInEasing),
                targetOffsetY = { (it * 0.34f).toInt() },
            ) + scaleOut(
                animationSpec = tween(if (motionOn) 250 else 0, easing = FastOutSlowInEasing),
                targetScale = 0.88f,
                transformOrigin = TransformOrigin(0.5f, 0.96f),
            ) + fadeOut(tween(if (motionOn) 200 else 0)),
        ) {
            currentSong?.let { activeSong ->
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .windowInsetsPadding(WindowInsets.safeDrawing),
                ) {
                    CompositionLocalProvider(LocalWaveProfile provides deviceProfile) {
                        NowPlayingScreen(
                            song = activeSong,
                            state = state,
                            onCollapse = { state.nowPlayingOpen = false },
                            onEdit = { state.editing = activeSong },
                        )
                    }
                }
            }
        }
        AddMusicSheet(
            open = state.addOpen,
            busy = state.busy,
            onDismiss = { state.addOpen = false },
            onFiles = {
                state.addOpen = false
                picker.launch(arrayOf("audio/*"))
            },
            onDevice = {
                state.addOpen = false
                importDevice()
            },
            onFolder = {
                state.addOpen = false
                folder.launch(null)
            },
        )
        SongOptionsSheet(state, onQueue = { state.queueOpen = true })
        AddToPlaylistSheet(state)
        state.editing?.let { song ->
            EditSongDialog(
                song = song,
                onDismiss = { state.editing = null },
                onSave = { updated ->
                    state.update(updated)
                    state.notice = Loc.t("Song updated.")
                },
            )
        }
        state.playlistEditor?.let { playlist ->
            PlaylistEditorDialog(
                playlist = playlist,
                onDismiss = { state.playlistEditor = null },
                onRename = { name ->
                    state.renamePlaylist(playlist, name)
                    state.playlistEditor = null
                },
                onDelete = {
                    state.deletePlaylist(playlist)
                    state.playlistEditor = null
                },
            )
        }
        if (state.newPlaylistOpen) {
            NewPlaylistDialog(
                onDismiss = { state.newPlaylistOpen = false },
                onCreate = { name ->
                    state.createPlaylist(name)
                    state.newPlaylistOpen = false
                },
            )
        }
        if (state.queueOpen) QueueSheet(state, onDismiss = { state.queueOpen = false })
    }
}
