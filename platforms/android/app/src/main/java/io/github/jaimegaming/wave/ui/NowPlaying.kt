@file:OptIn(ExperimentalSharedTransitionApi::class)
package io.github.jaimegaming.wave.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibilityScope
import androidx.compose.animation.ExperimentalSharedTransitionApi
import androidx.compose.animation.Crossfade
import androidx.compose.animation.SharedTransitionLayout
import androidx.compose.animation.SharedTransitionScope
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.jaimegaming.wave.LyricLine
import io.github.jaimegaming.wave.Player
import io.github.jaimegaming.wave.Song
import io.github.jaimegaming.wave.parseLrc

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NowPlayingScreen(
    song: Song,
    state: WaveState,
    onCollapse: () -> Unit,
    onEdit: () -> Unit,
) {
    val player = state.player
    val listState = rememberLazyListState()
    val lines = remember(song.lyrics) { parseLrc(song.lyrics) }
    val active = lines.indexOfLast { it.time <= player.time }
    val configuration = LocalConfiguration.current
    val wide = configuration.screenWidthDp >= 600


    val coverSize = if (wide) {
        minOf(configuration.screenHeightDp * 0.44f, configuration.screenWidthDp * 0.3f)
            .coerceIn(96f, 300f).dp
    } else {
        minOf(configuration.screenWidthDp * 0.60f, configuration.screenHeightDp * 0.28f)
            .coerceIn(96f, 260f).dp
    }

    val motionEnabled = waveMotionEnabled()
    val dragging by listState.interactionSource.collectIsDraggedAsState()
    var followAfter by remember(song.id) { mutableStateOf(0L) }
    LaunchedEffect(dragging) {
        if (dragging || followAfter > 0L) followAfter = android.os.SystemClock.elapsedRealtime() + 2_000L
    }

    LaunchedEffect(active, song.id, dragging, followAfter, motionEnabled) {
        if (active >= 0 && !dragging) {
            val remaining = followAfter - android.os.SystemClock.elapsedRealtime()
            if (remaining > 0) delay(remaining)
            if (motionEnabled) listState.animateScrollToItem(active) else listState.scrollToItem(active)
        }
    }
    LaunchedEffect(song.id) { state.maybeLookupLyrics(song) }

    var idle by remember(song.id) { mutableStateOf(false) }
    var lastInteraction by remember(song.id) { mutableStateOf(android.os.SystemClock.elapsedRealtime()) }
    val wake: () -> Unit = {
        lastInteraction = android.os.SystemClock.elapsedRealtime()
        idle = false
    }
    LaunchedEffect(song.id) {
        while (true) {
            delay(1000)
            val quietFor = android.os.SystemClock.elapsedRealtime() - lastInteraction
            if (player.playing && quietFor >= 30_000L) idle = true
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .pointerInput(song.id) {
                awaitPointerEventScope {
                    while (true) {
                        awaitPointerEvent()
                        wake()
                    }
                }
            },
    ) {
        val idleFade = if (motionEnabled) 340 else 0
        val showIdle = idle && player.playing
        SharedTransitionLayout(modifier = Modifier.fillMaxSize()) {
            AnimatedContent(
                targetState = showIdle,
                transitionSpec = {
                    fadeIn(tween(idleFade)) + scaleIn(tween(idleFade), initialScale = 0.94f) togetherWith
                        fadeOut(tween(idleFade)) + scaleOut(tween(idleFade), targetScale = 0.97f)
                },
                label = "immersive-idle",
            ) { branch ->
                val sharedScope = this@SharedTransitionLayout
                val avScope = this
                if (branch) {
                    ImmersiveIdleStage(
                        state = state,
                        song = song,
                        onWake = wake,
                        sharedTransitionScope = sharedScope,
                        animatedVisibilityScope = avScope,
                    )
                } else {
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(MaterialTheme.colorScheme.surface)
                            .padding(horizontal = 16.dp),
                    ) {
                        NowPlayingHeader(state, onCollapse, sharedScope, avScope)
                        if (wide) {
                            Row(
                                modifier = Modifier.fillMaxWidth().weight(1f),
                                horizontalArrangement = Arrangement.spacedBy(28.dp),
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f).fillMaxHeight().verticalScroll(rememberScrollState()),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.Center,
                                ) {
                                    Crossfade(targetState = song, animationSpec = tween(if (motionEnabled) 300 else 0), label = "song details") { current -> RecordBlock(current, coverSize, sharedScope, avScope) }
                                    SongActions(song, state, onEdit, Modifier.fillMaxWidth().padding(top = 14.dp))
                                }
                                Column(modifier = Modifier.weight(1.15f).fillMaxHeight()) {
                                    LyricsHeading(state, sharedScope = sharedScope, animatedVisibilityScope = avScope)
                                    LyricsBody(song, state, lines, active, listState, player, Modifier.weight(1f).fillMaxWidth())
                                }
                            }
                        } else {
                            Crossfade(targetState = song, animationSpec = tween(if (motionEnabled) 300 else 0), label = "song details") { current -> RecordBlock(current, coverSize, sharedScope, avScope) }
                            LyricsHeading(state, Modifier.padding(top = 2.dp), sharedScope, avScope)
                            LyricsBody(song, state, lines, active, listState, player, Modifier.weight(1f).fillMaxWidth())
                            SongActions(song, state, onEdit, Modifier.fillMaxWidth())
                        }
                        TransportDeck(song, player, sharedScope, avScope)
                    }
                }
            }
        }
    }
}

@Composable
private fun NowPlayingHeader(
    state: WaveState,
    onCollapse: () -> Unit,
    sharedScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
) {
    Row(
        modifier = Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            Loc.t("Now playing"),
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface,
            modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-eyebrow").weight(1f),
        )
        ChromeButton("queue", "Open queue", { state.queueOpen = true }, background = MaterialTheme.colorScheme.surfaceContainerHigh, tint = MaterialTheme.colorScheme.onSurface)
        Spacer(Modifier.width(8.dp))
        ChromeButton("collapse", "Close now playing", onCollapse, background = MaterialTheme.colorScheme.surfaceContainerHigh, tint = MaterialTheme.colorScheme.onSurface)
    }
}

@Composable
private fun sharedElement(scope: SharedTransitionScope?, avScope: AnimatedVisibilityScope?, key: String): Modifier {
    return if (scope != null && avScope != null) {
        with(scope) { Modifier.sharedElement(rememberSharedContentState(key), avScope) }
    } else {
        Modifier
    }
}

@Composable
private fun RecordBlock(
    song: Song,
    coverSize: Dp,
    sharedScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(bottom = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Box(
            modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-cover")
                .size(coverSize)
                .clip(RoundedCornerShape(26.dp))
                .background(MaterialTheme.colorScheme.surfaceContainer)
                .semantics { contentDescription = Loc.t("{title} by {artist}", mapOf("title" to song.title, "artist" to song.artist)) },
        ) {
            Cover(song, size = coverSize, radius = 26.dp)
        }
        Text(
            song.title,
            style = MaterialTheme.typography.titleLarge,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-title").padding(top = 16.dp),
        )
        Text(
            song.artist,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.9f),
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-artist").padding(top = 4.dp),
        )
        if (song.album.isNotBlank()) {
            Text(
                song.album,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-album").padding(top = 2.dp),
            )
        }
    }
}

@Composable
private fun LyricsHeading(
    state: WaveState,
    modifier: Modifier = Modifier,
    sharedScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
) {
    Row(
        modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-lyrics")
            .then(modifier)
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .clickable { state.lyricsOpen = !state.lyricsOpen }
            .padding(vertical = 8.dp, horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        WaveIcon("lyrics", 17.dp, MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.width(8.dp))
        Text(Loc.t(if (state.lyricsOpen) "Lyrics" else "Show lyrics"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
        WaveIcon("collapse", 16.dp, MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun LyricsBody(
    song: Song,
    state: WaveState,
    lines: List<LyricLine>,
    active: Int,
    listState: LazyListState,
    player: Player,
    modifier: Modifier,
) {
    if (!state.lyricsOpen) {

        Spacer(modifier)
        return
    }
    if (song.lyrics.isBlank()) {
        Column(modifier, verticalArrangement = Arrangement.Center) {
            Text(Loc.t("No lyrics yet"), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface)
            Text(Loc.t("Add them yourself, or search online."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 4.dp))
            Text(
                Loc.t(if (state.busy) "Looking…" else "Search online"),
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { if (!state.busy) state.lookupLyrics(song) }.padding(vertical = 12.dp),
            )
        }
        return
    }
    if (lines.isEmpty()) {
        LazyColumn(modifier = modifier, contentPadding = PaddingValues(vertical = 28.dp)) {
            item { Text(song.lyrics, style = LyricLineStyle, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        }
        return
    }
    LazyColumn(state = listState, modifier = modifier, contentPadding = PaddingValues(vertical = 36.dp)) {
        itemsIndexed(lines, key = { index, _ -> "${song.id}:$index" }) { index, line ->
            val current = index == active
            val sung = MaterialTheme.colorScheme.onSurface
            val upcoming = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.76f)
            val lineColor by animateColorAsState(
                if (current) sung else upcoming, tween(if (waveMotionEnabled()) 180 else 0), label = "lyric focus",
            )
            val words = buildAnnotatedString {
                if (current && line.words.isNotEmpty()) {
                    line.words.forEach { word ->
                        withStyle(SpanStyle(color = if (player.time >= word.time) sung else upcoming)) {
                            append(word.text)
                        }
                    }
                } else append(line.text.ifBlank { "♪" })
            }
            Text(
                text = words,
                style = LyricLineStyle,
                fontWeight = if (current) FontWeight.Bold else FontWeight.SemiBold,
                color = lineColor,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(8.dp)).clickable { player.seek(line.time) }.padding(vertical = 10.dp),
            )
        }
    }
}


@Composable
private fun SongActions(song: Song, state: WaveState, onEdit: () -> Unit, modifier: Modifier) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val artwork = rememberArtwork(song)
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = {
            scope.launch {
                try { shareListening(context, song, artwork) }
                catch (_: Exception) {
                    android.widget.Toast.makeText(context, Loc.t("Unable to share"), android.widget.Toast.LENGTH_SHORT).show()
                }
            }
        }, modifier = Modifier.size(42.dp).semantics { contentDescription = Loc.t("Share song") }) {
            WaveIcon("share", 20.dp, MaterialTheme.colorScheme.onSurfaceVariant)
        }
        IconButton(onClick = onEdit, modifier = Modifier.size(42.dp).semantics { contentDescription = Loc.t("Edit lyrics") }) {
            WaveIcon("edit", 20.dp, MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.weight(1f))
        WaveActionButton("shuffle", "Shuffle the queue", { state.player.shuffleUpcoming() }, enabled = state.player.queue.size > state.player.index + 2)
        WaveActionButton("favorite", if (song.favorite) "Remove from favorites" else "Add to favorites", { state.toggleFavorite(song) }, active = song.favorite)

    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TransportDeck(
    song: Song,
    player: Player,
    sharedScope: SharedTransitionScope? = null,
    animatedVisibilityScope: AnimatedVisibilityScope? = null,
) {
    var scrub by remember(song.id) { mutableStateOf<Float?>(null) }
    Column(
        modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp).clip(RoundedCornerShape(24.dp)).background(MaterialTheme.colorScheme.surfaceContainer).padding(horizontal = 16.dp, vertical = 4.dp),
    ) {
        val duration = player.duration.takeIf { it > 0 } ?: song.duration.coerceAtLeast(1.0)
        Slider(
            value = (scrub?.toDouble() ?: player.time).coerceIn(0.0, duration).toFloat(),
            onValueChange = { scrub = it },
            onValueChangeFinished = {
                scrub?.let { player.seek(it.toDouble()) }
                scrub = null
            },
            valueRange = 0f..duration.toFloat(),
            modifier = sharedElement(sharedScope, animatedVisibilityScope, "wave-progress")
                .fillMaxWidth()
                .height(36.dp)
                .semantics { contentDescription = Loc.t("Song position") },
            thumb = {
                Box(Modifier.size(width = 6.dp, height = 24.dp).clip(RoundedCornerShape(3.dp)).background(MaterialTheme.colorScheme.primary))
            },
            track = {
                Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.3f))) {
                    Box(Modifier.fillMaxWidth(((scrub?.toDouble() ?: player.time) / duration).coerceIn(0.0, 1.0).toFloat()).height(4.dp).background(MaterialTheme.colorScheme.primary))
                }
            },
        )
        Row(
            sharedElement(sharedScope, animatedVisibilityScope, "wave-time").fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(clockTime(scrub?.toDouble() ?: player.time), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(clockTime(duration), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Transport(player)
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            WaveActionButton(if (player.volume > 0f) "volume" else "mute", if (player.volume > 0f) "Mute" else "Unmute", {
                player.toggleMute()
            })
            Slider(value = player.volume, onValueChange = { player.volume = it }, modifier = Modifier.weight(1f).semantics { contentDescription = Loc.t("Volume") })
            Text("${(player.volume * 100).toInt()}%", modifier = Modifier.width(44.dp), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = androidx.compose.ui.text.style.TextAlign.End)
        }
    }
}
