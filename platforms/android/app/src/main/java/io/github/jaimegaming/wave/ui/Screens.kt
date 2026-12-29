package io.github.jaimegaming.wave.ui

import io.github.jaimegaming.wave.BuildConfig

import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.jaimegaming.wave.DailyMix
import io.github.jaimegaming.wave.DaySlice
import io.github.jaimegaming.wave.Playlist
import io.github.jaimegaming.wave.Song
import io.github.jaimegaming.wave.WavePerformance
import io.github.jaimegaming.wave.WeekRecap
import io.github.jaimegaming.wave.matchesSearch
import io.github.jaimegaming.wave.monthRange
import io.github.jaimegaming.wave.rankNames
import io.github.jaimegaming.wave.remixMetrics
import io.github.jaimegaming.wave.weekRange
import io.github.jaimegaming.wave.yearRange
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch


@Composable
private fun DailyMixLoadingCard() {
    val pulse = if (waveMotionEnabled()) {
        val transition = rememberInfiniteTransition(label = "mix loading")
        val value by transition.animateFloat(
            initialValue = 0.20f, targetValue = 0.48f,
            animationSpec = infiniteRepeatable(tween(1300), RepeatMode.Reverse), label = "sleeve glow",
        )
        value
    } else 0.28f
    Row(
        modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)
            .clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .semantics { contentDescription = Loc.t("Your daily mix is on its way") }
            .padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.width(54.dp).height(54.dp).clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.primary.copy(alpha = pulse)))
        Spacer(Modifier.width(14.dp))
        Text(Loc.t("Your daily mix is on its way"), style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.primary)
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun HomeScreen(state: WaveState, onAddMusic: () -> Unit, onOpenSong: (Song) -> Unit) {
    if (state.open is Open.Mix) {
        CollectionScreen(state, onOpenSong)
        return
    }
    val songs = state.songs
    val mixes = state.mixes()
    val albums = state.albums().entries.sortedByDescending { entry ->
        entry.value.maxOfOrNull { it.addedAt } ?: 0L
    }
    val added = songs.sortedByDescending { it.addedAt }.take(6)
    val shortcuts = listOf(
        Triple(Shelf.Songs, "song", songs.size),
        Triple(Shelf.Albums, "album", albums.size),
        Triple(Shelf.Artists, "artist", state.artists().size),
        Triple(Shelf.Playlists, "playlist", state.playlists.size),
        Triple(Shelf.Favorites, "favorite", state.favorites().size),
    )
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val buildingMixes = state.busy && songs.size >= 7 && mixes.isEmpty()
    val stickySection by remember(mixes.size, buildingMixes, albums.size, added.size) {
        derivedStateOf {

            val idx = listState.firstVisibleItemIndex
            if (idx < 1) null
            else {
                var cursor = 1
                val mixHeaderIdx = if (mixes.isNotEmpty() || buildingMixes) cursor else -1
                if (mixes.isNotEmpty()) cursor += 1 + mixes.size
                else if (buildingMixes) cursor += 1
                val albumIdx = if (albums.isNotEmpty()) cursor else -1
                if (albums.isNotEmpty()) cursor += 1
                val addedHeaderIdx = cursor

                when {
                    added.isNotEmpty() && idx > addedHeaderIdx -> Loc.t("Recently added songs")
                    albumIdx >= 0 && idx > albumIdx -> Loc.t("Recently added albums")
                    mixHeaderIdx >= 0 && idx > mixHeaderIdx -> Loc.t("Daily mixes")
                    else -> null
                }
            }
        }
    }
    Box(Modifier.wavePage()) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
        ) {
            item(key = "home-top") {
                ScreenTitle(
                    title = "Home",
                    subtitle = "${count(songs.size, "song")} · ${count(albums.size, "album")}",
                )
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = Loc.t("Your collection"),
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                        fontSize = 18.sp,
                        modifier = Modifier.weight(1f),
                    )
                    Row(
                        modifier = Modifier
                            .heightIn(min = 48.dp)
                            .clip(RoundedCornerShape(18.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer)
                            .clickable(role = Role.Button, onClick = onAddMusic)
                            .padding(horizontal = 14.dp, vertical = 11.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        WaveIcon("plus", 16.dp, MaterialTheme.colorScheme.onSurface)
                        Spacer(Modifier.width(8.dp))
                        Text(Loc.t("Add music"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurface)
                    }
                }

                BoxWithConstraints(Modifier.fillMaxWidth().padding(bottom = 6.dp)) {
                    val columns = if (maxWidth < 560.dp) 2 else if (maxWidth < 800.dp) 3 else 5
                    FlowRow(
                        modifier = Modifier.fillMaxWidth(),
                        maxItemsInEachRow = columns,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        shortcuts.forEachIndexed { index, (shelf, icon, amount) ->
                            ShortcutCard(shelf, icon, amount, first = index == 0, modifier = Modifier.weight(1f)) {
                                state.shelf = shelf
                                state.destination = Destination.Library
                                state.open = null
                            }
                        }
                        repeat((columns - shortcuts.size % columns) % columns) {
                            Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
            if (buildingMixes) {
                item(key = "home-mix-loading") {
                    SectionTitle("Daily mixes")
                    DailyMixLoadingCard()
                }
            } else if (mixes.isNotEmpty()) {
                item(key = "home-mix-header") { SectionTitle("Daily mixes") }
                itemsIndexed(mixes, key = { _, mix -> "mix-" + mix.label }) { index, mix ->
                    DailyMixRow(mix, index + 1) { state.open = Open.Mix(mix.label) }
                }
            }
            if (albums.isNotEmpty()) {
                item(key = "home-albums") {
                    SectionTitle("Recently added albums", action = "All albums") {
                        state.shelf = Shelf.Albums
                        state.destination = Destination.Library
                    }
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(end = 14.dp)) {
                        items(albums.take(6), key = { "album-" + it.key }) { entry ->
                            val (interaction, pressed) = rememberPress()
                            Column(
                                modifier = Modifier
                                    .width(144.dp)
                                    .pressScale(pressed)
                                .clip(RoundedCornerShape(18.dp))
                                .background(MaterialTheme.colorScheme.surfaceContainer)
                                .clickable(interactionSource = interaction, indication = null) {
                                    state.destination = Destination.Library
                                    state.shelf = Shelf.Albums
                                    state.open = Open.Album(entry.key)
                                }
                                .padding(8.dp),
                        ) {
                            Cover(entry.value.first(), size = 128.dp, radius = 13.dp)
                            Text(entry.value.first().album.ifBlank { "Unknown album" }, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 8.dp))
                            Text(entry.value.first().artist, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(count(entry.value.size, "song"), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 2.dp))
                        }
                    }
                }
            }
        }
        item {
            SectionTitle(if (songs.isEmpty()) "Your music" else "Recently added songs", action = if (songs.isEmpty()) null else "All songs", onAction = {
                state.shelf = Shelf.Songs
                state.destination = Destination.Library
            })
            if (songs.isEmpty()) {
                EmptyState(
                    title = "Your library is empty",
                    body = "Wave does not come with songs. Add music from this device to get started.",
                    actionLabel = "Add music",
                    onAction = onAddMusic,
                )
            }
        }
            items(added, key = { "added-" + it.id }) { song ->
                SongRow(
                    song = song,
                    playing = state.player.current?.id == song.id,
                sounding = state.player.current?.id == song.id && state.player.playing,
                    onPlay = { onOpenSong(song) },
                    onFavorite = { state.toggleFavorite(song) },
                    onMore = { state.options = song },
                )
            }
        }

        stickySection?.let { heading ->
            Row(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .background(MaterialTheme.colorScheme.background.copy(alpha = 0.90f))
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = heading,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .weight(1f)
                        .clickable { scope.launch { listState.animateScrollToItem(0) } },
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                        .clickable(role = Role.Button, onClick = onAddMusic)
                        .semantics { contentDescription = Loc.t("Add music") }
                        .sizeIn(minWidth = 48.dp, minHeight = 48.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    WaveIcon("plus", 16.dp, MaterialTheme.colorScheme.onSurface)
                }
            }
        }
    }
}

@Composable
private fun ShortcutCard(shelf: Shelf, icon: String, amount: Int, first: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    Column(
        modifier = modifier
            .heightIn(min = 84.dp)
            .clip(RoundedCornerShape(16.dp))
            .background(if (first) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer)
            .clickable(role = Role.Button, onClick = onClick)
            .padding(horizontal = 14.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            WaveIcon(icon, 18.dp, MaterialTheme.colorScheme.primary)
            Spacer(Modifier.weight(1f))
            Text(amount.toString(), style = MaterialTheme.typography.titleLarge,
                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface)
        }
        Spacer(Modifier.height(8.dp))
        Text(Loc.t(shelf.label), style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun DailyMixRow(mix: DailyMix, number: Int, onOpen: () -> Unit) {
    val leadCover = mix.covers.firstOrNull() ?: mix.songs.first()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(bottom = 10.dp)
            .clip(RoundedCornerShape(22.dp))
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .clickable(onClick = onOpen)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Cover(leadCover, size = 64.dp, radius = 14.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(Loc.t("Daily mix {number}", mapOf("number" to number.toString())), style = MaterialTheme.typography.titleMedium, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
            Text(
                "${mix.label} · ${count(mix.songs.size, "song")}",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        WaveIcon("arrow", 20.dp, MaterialTheme.colorScheme.primary)
    }
}

private val SearchKinds = listOf("All", "Songs", "Artists", "Albums", "Playlists")

@Composable
fun SearchScreen(state: WaveState, onOpenSong: (Song) -> Unit) {


    if (state.open != null) {
        CollectionScreen(state, onOpenSong)
        return
    }
    var kind by rememberSaveable { mutableStateOf("All") }
    val words = state.query
    val songs = state.visible()

    val allArtists = state.artists()
    val allAlbums = state.albums()
    val artists = rankNames(allArtists.keys.toList(), words)
        .associateWith { name -> allArtists.getValue(name) }
        .entries.toList()
    val albumNames = rankNames(allAlbums.values.map { it.first().album.ifBlank { "Unknown album" } }.distinct(), words)
    val albums = allAlbums.entries.filter { (_, songs) ->
        val first = songs.first()
        first.album.ifBlank { "Unknown album" } in albumNames || matchesSearch(first.artist, words)
    }.sortedBy { entry ->
        val rank = albumNames.indexOf(entry.value.first().album.ifBlank { "Unknown album" })
        if (rank < 0) Int.MAX_VALUE else rank
    }
    val playlists = rankNames(state.playlists.map { it.name }, words).mapNotNull { name ->
        state.playlists.firstOrNull { it.name == name }
    }


    LaunchedEffect(words) {
        if (words.trim().length >= 3) {
            delay(1200)
            state.rememberSearch(words)
        }
    }
    LazyColumn(
        modifier = Modifier.wavePage(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
    ) {
        item {
            ScreenTitle(
                title = "Search",
                subtitle = if (state.songs.isEmpty()) "Add music to search it" else count(state.songs.size, "song"),
            )
            WaveSearchField(
                value = state.query,
                onValueChange = { state.query = it },
                placeholder = "Songs, artists, albums, playlists",
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp),
            )
            LazyRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp, bottom = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(end = 14.dp),
            ) {
                items(SearchKinds) { label ->
                    val selected = kind == label
                    val (interaction, pressed) = rememberPress()
                    Text(
                        text = Loc.t(label),
                        color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 14.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                        modifier = Modifier
                            .pressScale(pressed, amount = 0.94f)
                            .clip(RoundedCornerShape(if (selected) 24.dp else 16.dp))
                            .background(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer)
                            .clickable(interactionSource = interaction, indication = null) { kind = label }
                            .padding(horizontal = 20.dp, vertical = 10.dp),
                    )
                }
            }
        }
        if (words.isNotBlank()) {
            item { YouTubeSearch(words, state.player.playing) { state.player.pause() } }
        }
        if (words.isBlank()) {
            item {
                Text(
                    text = Loc.t("Browse your collection"),
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                    modifier = Modifier.padding(top = 14.dp),
                )
                Text(
                    text = Loc.t("Find something in your collection. Search ignores accents and matches words in any order, and puts the closest name first."),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 6.dp),
                )
                if (state.recentSearches.isNotEmpty()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(top = 16.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            Loc.t("Recent searches"),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                        TextButton(onClick = { state.clearRecentSearches() }) { Text(Loc.t("Clear")) }
                    }
                }
            }
            if (state.recentSearches.isNotEmpty()) {
                item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(end = 14.dp)) {
                        items(state.recentSearches) { term ->
                            val (interaction, pressed) = rememberPress()
                            Text(
                                text = term,
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier
                                    .pressScale(pressed, amount = 0.94f)
                                    .clip(RoundedCornerShape(16.dp))
                                    .background(MaterialTheme.colorScheme.surfaceContainer)
                                    .clickable(interactionSource = interaction, indication = null) { state.query = term }
                                    .padding(horizontal = 16.dp, vertical = 10.dp),
                            )
                        }
                    }
                }
            }
            return@LazyColumn
        }
        if (songs.isEmpty() && artists.isEmpty() && albums.isEmpty() && playlists.isEmpty()) {
            item {
                EmptyState(
                    title = "No match",
                    body = Loc.t("Nothing in the library answers to \"{words}\".", mapOf("words" to words)),
                    actionLabel = "Clear",
                    onAction = { state.query = "" },
                )
            }
            return@LazyColumn
        }
        if ((kind == "All" || kind == "Artists") && artists.isNotEmpty()) {
            item { SectionTitle(count(artists.size, "artist")) }
            items(artists, key = { "artist-" + it.key }) { entry ->
                CollectionRow(
                    title = entry.key,
                    detail = count(entry.value.size, "song"),
                    song = entry.value.first(),
                    onOpen = { state.open = Open.Artist(entry.key) },
                )
            }
        }
        if ((kind == "All" || kind == "Albums") && albums.isNotEmpty()) {
            item { SectionTitle(count(albums.size, "album")) }
            items(albums, key = { "album-" + it.key }) { entry ->
                CollectionRow(
                    title = entry.value.first().album.ifBlank { "Unknown album" },
                    detail = "${count(entry.value.size, "song")} · ${entry.value.first().artist}",
                    song = entry.value.first(),
                    onOpen = { state.open = Open.Album(entry.key) },
                )
            }
        }
        if ((kind == "All" || kind == "Playlists") && playlists.isNotEmpty()) {
            item { SectionTitle(count(playlists.size, "playlist")) }
            items(playlists, key = { "playlist-" + it.id }) { playlist ->
                PlaylistRow(
                    playlist = playlist,
                    songs = state.playlistSongs(playlist),
                    onOpen = { state.open = Open.Playlist(playlist.id) },
                    onMore = { state.playlistEditor = playlist },
                )
            }
        }
        if (kind == "All" || kind == "Songs") {
            if (songs.isNotEmpty()) {
                item { SectionTitle(count(songs.size, "song")) }
                items(songs, key = { "song-" + it.id }) { song ->
                    SongRow(
                        song = song,
                        playing = state.player.current?.id == song.id,
                        sounding = state.player.current?.id == song.id && state.player.playing,
                        onPlay = { onOpenSong(song) },
                        onFavorite = { state.toggleFavorite(song) },
                        onMore = { state.options = song },
                    )
                }
            }
        }
    }
}

@Composable
fun LibraryScreen(state: WaveState, onAddMusic: () -> Unit, onOpenSong: (Song) -> Unit) {
    val target = state.open
    if (target != null) {
        CollectionScreen(state, onOpenSong)
        return
    }
    LazyColumn(
        modifier = Modifier.wavePage(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
    ) {
        item {
            ScreenTitle(
                title = "Library",
                subtitle = when {
                    state.songs.isEmpty() -> Loc.t("Empty")
                    state.query.isBlank() ->
                        "${count(state.songs.size, "song")} · ${count(state.albums().size, "album")}"
                    else -> "${state.visible().size} of ${state.songs.size} songs"
                },
            )

            LazyRow(
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp, bottom = 8.dp).selectableGroup(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(end = 14.dp),
            ) {
                items(Shelf.values().toList()) { shelf ->
                    val selected = state.shelf == shelf
                    val amount = when (shelf) {
                        Shelf.Songs -> state.songs.size
                        Shelf.Albums -> state.albums().size
                        Shelf.Artists -> state.artists().size
                        Shelf.Playlists -> state.playlists.size
                        Shelf.Favorites -> state.favorites().size
                    }
                    val (interaction, pressed) = rememberPress()
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Row(
                            modifier = Modifier
                                .pressScale(pressed)
                                .height(48.dp)
                                .clip(RoundedCornerShape(32.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer)
                                .selectable(selected = selected, role = Role.Tab, interactionSource = interaction, indication = null) { state.shelf = shelf }
                                .padding(horizontal = 20.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                Loc.t(shelf.label),
                                color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                fontSize = 14.sp,
                                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                                maxLines = 1,
                            )
                            Text(
                                amount.toString(),
                                color = if (selected) MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f) else MaterialTheme.colorScheme.onSurfaceVariant,
                                fontSize = 12.sp,
                                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                            )
                        }
                        Box(
                            Modifier
                                .padding(top = 6.dp)
                                .width(22.dp)
                                .height(4.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .background(if (selected) MaterialTheme.colorScheme.primary else Color.Transparent),
                        )
                    }
                }
            }
            WaveSearchField(
                value = state.query,
                onValueChange = { state.query = it },
                placeholder = "Search this library",
                modifier = Modifier.fillMaxWidth().padding(top = 6.dp),
            )
            if (state.shelf == Shelf.Songs || state.shelf == Shelf.Favorites) {
                SectionTitle(if (state.shelf == Shelf.Favorites) "Favorites" else "All songs")
            }
        }
        when (state.shelf) {
            Shelf.Albums -> {
                val albums = state.albums().filter { (_, list) ->
                    state.query.isBlank() || list.any { matchesSearch(it.title, state.query) || matchesSearch(it.album, state.query) || matchesSearch(it.artist, state.query) }
                }
                items(albums.entries.toList(), key = { "album-" + it.key }) { entry ->
                    CollectionRow(
                        title = entry.value.first().album.ifBlank { "Unknown album" },
                        detail = "${count(entry.value.size, "song")} · ${entry.value.first().artist}",
                        song = entry.value.first(),
                        onOpen = { state.open = Open.Album(entry.key) },
                    )
                }
            }
            Shelf.Artists -> {
                val artists = state.artists().filter { (name, list) ->
                    state.query.isBlank() || matchesSearch(name, state.query) || list.any { matchesSearch(it.title, state.query) }
                }
                items(artists.entries.toList(), key = { "artist-" + it.key }) { entry ->
                    CollectionRow(
                        title = entry.key,
                        detail = count(entry.value.size, "song"),
                        song = entry.value.first(),
                        onOpen = { state.open = Open.Artist(entry.key) },
                    )
                }
            }
            Shelf.Playlists -> {
                item {
                    if (state.playlists.isEmpty()) {
                        EmptyState(
                            title = "No playlists yet",
                            body = "A playlist is any order you like over the songs already here.",
                            actionLabel = "New playlist",
                            onAction = { state.newPlaylistOpen = true },
                        )
                    } else {
                        SectionTitle("Your playlists", action = "New") { state.newPlaylistOpen = true }
                    }
                }
                items(state.playlists, key = { it.id }) { playlist ->
                    PlaylistRow(
                        playlist = playlist,
                        songs = state.playlistSongs(playlist),
                        onOpen = { state.open = Open.Playlist(playlist.id) },
                        onMore = { state.playlistEditor = playlist },
                    )
                }
            }
            else -> {
                val list = if (state.shelf == Shelf.Favorites) {
                    if (state.query.isBlank()) state.favorites() else state.visible().filter { it.favorite }
                } else {
                    state.visible()
                }
                if (list.isEmpty()) {
                    item {
                        if (state.songs.isEmpty()) {
                            EmptyState(
                                title = "Nothing to play yet",
                                body = "Add the files already on this phone to hear them here.",
                                actionLabel = "Add music",
                                onAction = onAddMusic,
                            )
                        } else {
                            EmptyState(
                                title = if (state.shelf == Shelf.Favorites) "No favorites yet" else "No matching songs",
                                body = if (state.shelf == Shelf.Favorites) {
                                    "Tap the heart on any song and it will wait here."
                                } else {
                                    "Try a shorter word, or clear the search."
                                },
                                actionLabel = if (state.shelf == Shelf.Favorites) null else "Clear search",
                                onAction = if (state.shelf == Shelf.Favorites) null else ({ state.query = "" }),
                            )
                        }
                    }
                }
                items(list, key = { it.id }) { song ->
                    SongRow(
                        song = song,
                        playing = state.player.current?.id == song.id,
                        sounding = state.player.current?.id == song.id && state.player.playing,
                        onPlay = { onOpenSong(song) },
                        onFavorite = { state.toggleFavorite(song) },
                        onMore = { state.options = song },
                    )
                }
            }
        }
    }
}

@Composable
private fun CollectionRow(title: String, detail: String, song: Song, onOpen: () -> Unit) {
    val (interaction, pressed) = rememberPress()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(pressed)
            .clip(RoundedCornerShape(14.dp))
            .clickable(interactionSource = interaction, indication = null, onClick = onOpen)
            .padding(vertical = 8.dp, horizontal = 4.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        Cover(song, size = 52.dp, radius = 12.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = detail,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Text("›", fontSize = 20.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun PlaylistRow(playlist: Playlist, songs: List<Song>, onOpen: () -> Unit, onMore: () -> Unit) {
    val (interaction, pressed) = rememberPress()
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .pressScale(pressed)
            .clip(RoundedCornerShape(18.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerLow)
            .clickable(interactionSource = interaction, indication = null, onClick = onOpen)
            .padding(vertical = 10.dp, horizontal = 10.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        PlaylistCover(playlist.id, playlist.name, songs, size = 52.dp, radius = 12.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = playlist.name,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = if (songs.isEmpty()) Loc.t("Empty") else count(songs.size, "song"),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Text(
            text = "⋯",
            fontSize = 18.sp,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .semantics { contentDescription = Loc.t("Playlist options") }
                .clickable(role = Role.Button, onClick = onMore)
                .sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                .padding(horizontal = 12.dp, vertical = 8.dp),
        )
    }
}


@Composable
private fun CollectionScreen(state: WaveState, onOpenSong: (Song) -> Unit) {
    val songs = state.openSongs()
    val title = state.openTitle()
    val mix = state.open as? Open.Mix
    val mixNumber = mix?.let { selected -> state.mixes().indexOfFirst { it.label == selected.label } + 1 } ?: 0
    val playlist = (state.open as? Open.Playlist)?.let { target -> state.playlists.find { it.id == target.id } }
    LazyColumn(
        modifier = Modifier.wavePage(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
    ) {
        item {
            ScreenTitle(
                title = if (mix != null) "Daily mixes" else title,
                subtitle = "${count(state.songs.size, "song")} · ${count(state.albums().size, "album")}",
            )
            Row(
                modifier = Modifier.clip(RoundedCornerShape(12.dp)).clickable { state.open = null }.padding(vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                WaveIcon("back", 18.dp, MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(8.dp))
                Text(Loc.t(if (mix != null) "Back to Home" else "Back"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
            }
            if (mix != null && songs.isNotEmpty()) {
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    Cover(songs.first(), size = 120.dp, radius = 18.dp)
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.weight(1f)) {
                        Text(Loc.t("Daily mix {number}", mapOf("number" to mixNumber.toString())), style = MaterialTheme.typography.headlineMedium, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
                        Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 4.dp))
                        Body(count(songs.size, "song"))
                    }
                }
            } else if (playlist != null) {
                Row(Modifier.fillMaxWidth().padding(vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    PlaylistCover(playlist.id, playlist.name, songs, size = 120.dp, radius = 18.dp)
                    Spacer(Modifier.width(16.dp))
                    Column(Modifier.weight(1f)) {
                        Text(Loc.t("Playlist"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        Body(if (songs.isEmpty()) "Empty" else count(songs.size, "song"))
                    }
                }
            } else {
                Body(if (songs.isEmpty()) "Empty" else count(songs.size, "song"), Modifier.padding(vertical = 10.dp))
            }
            if (playlist != null) {
                Text(
                    text = Loc.t("Rename or delete"),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { state.playlistEditor = playlist }.padding(vertical = 8.dp),
                )
            }
            if (songs.isNotEmpty()) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp)) {
                    Text(
                        text = Loc.t(if (mix != null) "Play mix" else "Play"),
                        style = MaterialTheme.typography.labelLarge,
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                        color = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.primary)
                            .clickable(role = Role.Button) { state.playAll(songs) }.padding(horizontal = 8.dp, vertical = 12.dp),
                    )
                    if (playlist != null) {
                        Box(
                            modifier = Modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant)
                                .clickable(role = Role.Button) { state.shuffleAll(songs) }
                                .semantics { contentDescription = Loc.t("Shuffle") },
                            contentAlignment = Alignment.Center,
                        ) { WaveIcon("shuffle", 20.dp, MaterialTheme.colorScheme.primary) }
                    } else {
                        Text(
                            text = Loc.t("Shuffle"),
                            style = MaterialTheme.typography.labelLarge,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1f).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.primaryContainer)
                                .clickable(role = Role.Button) { state.shuffleAll(songs) }.padding(horizontal = 8.dp, vertical = 12.dp),
                        )
                    }
                    if (mix != null) {
                        Text(
                            text = Loc.t("Save as playlist"),
                            style = MaterialTheme.typography.labelLarge,
                            textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                            color = MaterialTheme.colorScheme.onSurface,
                            modifier = Modifier.weight(1.4f).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.primaryContainer)
                                .clickable { state.saveDailyMix(title, songs) }.padding(horizontal = 8.dp, vertical = 12.dp),
                        )
                    }
                }
            }
        }
        items(songs, key = { it.id }) { song ->
            SongRow(
                song = song,
                playing = state.player.current?.id == song.id,
                sounding = state.player.current?.id == song.id && state.player.playing,
                onPlay = { onOpenSong(song) },
                onFavorite = { state.toggleFavorite(song) },
                onMore = { state.options = song; state.optionsPlaylist = playlist },
            )
        }
    }
}

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun RemixScreen(state: WaveState) {
    val period = state.remixPeriod
    val recap = when (period) {
        "monthly" -> state.monthlyRecap
        "yearly" -> state.yearlyRecap
        else -> state.recap
    }
    val configuration = LocalConfiguration.current
    val profile = LocalWaveProfile.current
    val metrics = remixMetrics(
        configuration.screenWidthDp,
        configuration.screenHeightDp,
        configuration.fontScale,
        profile,
    )
    val songs = recap.songs
    val rangeLabel = when (period) {
        "monthly" -> monthRange(recap.start)
        "yearly" -> yearRange(recap.start)
        else -> weekRange(recap.start, recap.end)
    }
    val subtitle = when (period) {
        "monthly" -> "The songs that shaped your month"
        "yearly" -> "Your full year in music"
        else -> "The songs you played this week"
    }
    var confirming by remember { mutableStateOf(false) }
    LazyColumn(
        modifier = Modifier.wavePage().testTag("remix-list"),
        contentPadding = PaddingValues(
            start = metrics.paddingDp.dp,
            end = metrics.paddingDp.dp,
            bottom = (metrics.gapDp * 2).dp,
        ),
    ) {
        item {
            ScreenTitle(title = "Remix", subtitle = subtitle)
            val motionOn = waveMotionEnabled()
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy((metrics.gapDp * .6f).dp),
                verticalArrangement = Arrangement.spacedBy(6.dp),
                maxItemsInEachRow = maxOf(3, metrics.columns),
                modifier = Modifier.fillMaxWidth().padding(bottom = metrics.gapDp.dp),
            ) {
                listOf("weekly" to "Weekly", "monthly" to "Monthly", "yearly" to "Yearly").forEach { (id, label) ->
                    val selected = period == id
                    val pillBg by animateColorAsState(
                        targetValue = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer,
                        animationSpec = tween(if (motionOn) 240 else 0, easing = FastOutSlowInEasing),
                        label = "remix period bg",
                    )
                    val pillFg by animateColorAsState(
                        targetValue = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        animationSpec = tween(if (motionOn) 240 else 0, easing = FastOutSlowInEasing),
                        label = "remix period fg",
                    )
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(pillBg)
                            .clickable { state.remixPeriod = id }
                            .padding(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Text(
                            text = Loc.t(label),
                            style = MaterialTheme.typography.labelLarge,
                            color = pillFg,
                        )
                    }
                }
            }
        }
        if (state.plays.isEmpty()) {
            item {
                EmptyState(
                    title = "No week to look back on yet",
                    body = "Play a song and this page fills in with your week and a Remix of your music.",
                )
            }
            return@LazyColumn
        }
        item {
            val periodOrder = listOf("weekly", "monthly", "yearly")
            val motionOn = waveMotionEnabled()
            AnimatedContent(
                targetState = period,
                transitionSpec = {
                    val dir = if (periodOrder.indexOf(targetState) >= periodOrder.indexOf(initialState)) 1 else -1
                    val dur = if (motionOn) 260 else 0
                    (slideInHorizontally(tween(dur, easing = FastOutSlowInEasing)) { dir * (it / 7) } + fadeIn(tween(dur)))
                        .togetherWith(slideOutHorizontally(tween(dur, easing = FastOutSlowInEasing)) { -dir * (it / 9) } + fadeOut(tween(dur)))
                },
                label = "remix period hero",
            ) { shownPeriod ->
                val shownRecap = when (shownPeriod) {
                    "monthly" -> state.monthlyRecap
                    "yearly" -> state.yearlyRecap
                    else -> state.recap
                }
                val shownRange = when (shownPeriod) {
                    "monthly" -> monthRange(shownRecap.start)
                    "yearly" -> yearRange(shownRecap.start)
                    else -> weekRange(shownRecap.start, shownRecap.end)
                }
                Column(Modifier.fillMaxWidth()) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            shownRange,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )


                        if (confirming) {
                            Text(
                                Loc.t("Yes, clear"),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.clip(RoundedCornerShape(10.dp))
                                    .clickable { confirming = false; state.clearHistory() }
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                            )
                            Text(
                                Loc.t("Keep it"),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.clip(RoundedCornerShape(10.dp))
                                    .clickable { confirming = false }
                                    .padding(horizontal = 8.dp, vertical = 8.dp),
                            )
                        } else {
                            Text(
                                Loc.t("Clear history"),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.clip(RoundedCornerShape(10.dp))
                                    .clickable { confirming = true }
                                    .padding(8.dp),
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth().padding(top = metrics.gapDp.dp),
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        Column(Modifier.weight(1f).padding(bottom = 4.dp)) {
                            Text(
                                text = time(shownRecap.seconds),
                                fontSize = metrics.heroSp.sp,
                                lineHeight = (metrics.heroSp * 1.08f).sp,
                                fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                                letterSpacing = (-metrics.heroSp * 0.035f).sp,
                                maxLines = 2,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Text(
                                text = "${count(shownRecap.plays, "play")} · ${count(shownRecap.tracks, "song")} · ${count(shownRecap.artists, "artist")}",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            val delta = shownRecap.seconds - shownRecap.previousSeconds
                            if (shownRecap.previousSeconds > 0) {
                                Text(
                                    text = (if (delta >= 0) "+" else "−") + Loc.t("{time} vs last week", mapOf("time" to time(kotlin.math.abs(delta)))),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = if (delta >= 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                        }
                        shownRecap.topSongs.firstOrNull()?.let { (hero, _) ->
                            Column(
                                horizontalAlignment = Alignment.End,
                                modifier = Modifier.padding(start = 16.dp),
                            ) {
                                Cover(hero, size = metrics.coverDp.dp, radius = (metrics.coverDp * .18f).dp)
                                Text(
                                    Loc.t("Most played"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
        item { WeekBars(recap.days) }
        item {


            val peakHour = recap.hours.indices.maxByOrNull { recap.hours[it] }
            NotesLine(recap, peakHour) { artist ->
                state.destination = Destination.Library
                state.shelf = Shelf.Artists
                state.open = Open.Artist(artist)
            }
        }
        if (songs.isNotEmpty()) {
            item {
                Column(Modifier.fillMaxWidth().padding(bottom = 2.dp)) {
                    Text(
                        Loc.t("Your Remix"),
                        style = MaterialTheme.typography.titleLarge,
                        fontSize = metrics.titleSp.sp,
                        fontWeight = androidx.compose.ui.text.font.FontWeight.Bold,
                    )
                    Text(
                        "${count(songs.size, "song")} from your week and, when needed, earlier favorites.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 8.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(18.dp))
                            .background(MaterialTheme.colorScheme.primary)
                            .clickable { state.playAll(songs) }
                            .padding(horizontal = 12.dp, vertical = 13.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.Center,
                    ) {
                        WaveIcon("play", 17.dp, MaterialTheme.colorScheme.onPrimary)
                        Spacer(Modifier.width(7.dp))
                        Text(Loc.t("Play Remix"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onPrimary)
                    }
                    Text(
                        text = Loc.t("Save as playlist"),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(18.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer)
                            .clickable { state.saveRemix() }
                            .padding(horizontal = 12.dp, vertical = 13.dp),
                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    )
                }
            }
            itemsIndexed(songs, key = { _, song -> "remix-" + song.id }) { position, song ->
                val plays = recap.topSongs.firstOrNull { it.first.id == song.id }?.second
                RemixRow(song, position + 1, plays, state.player.current?.id == song.id) {
                    state.player.play(songs, song)
                }
            }
        }
        if (recap.topArtists.isNotEmpty()) {
            item {

                androidx.compose.foundation.layout.FlowRow(
                    modifier = Modifier.fillMaxWidth().padding(top = 16.dp, bottom = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    maxItemsInEachRow = maxOf(4, metrics.columns * 3),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    recap.topArtists.forEach { (artist, plays) ->
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(16.dp))
                                .background(MaterialTheme.colorScheme.surfaceContainer)
                                .clickable {
                                    state.destination = Destination.Library
                                    state.shelf = Shelf.Artists
                                    state.open = Open.Artist(artist)
                                }
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                artist,
                                style = MaterialTheme.typography.labelLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.widthIn(max = 170.dp),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                count(plays, "play"),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.width(6.dp))
                            Text("↗", color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }
        val earlier = state.recaps.drop(1)
        if (earlier.isNotEmpty()) {
            item {
                Text(
                    Loc.t("The weeks before"),
                    style = MaterialTheme.typography.titleMedium,
                    modifier = Modifier.padding(top = 18.dp, bottom = 4.dp),
                )
            }
            itemsIndexed(earlier, key = { index, _ -> "earlier-" + index }) { _, week ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(weekRange(week.start, week.end), style = MaterialTheme.typography.bodyMedium)
                        Text(
                            time(week.seconds) + " · " + count(week.plays, "play"),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (week.songs.isNotEmpty()) {
                        Text(
                            Loc.t("Play that week"),
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier
                                .clip(RoundedCornerShape(16.dp))
                                .clickable { state.playAll(week.songs) }
                                .padding(horizontal = 10.dp, vertical = 8.dp),
                        )
                    }
                }
            }
        }
        item {
            Text(
                text = Loc.t(
                    "{time} listened all time · {plays} · counted on this device, never uploaded.",
                    mapOf("time" to time(state.summary.totalSeconds), "plays" to count(state.plays.size, "play")),
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 12.dp, bottom = 4.dp),
            )
        }
    }
}

@Composable
private fun NotesLine(recap: WeekRecap, peakHour: Int?, onArtist: (String) -> Unit) {
    Column(
        modifier = Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        recap.genres.firstOrNull()?.let { genre ->
            Text(
                Loc.t("Mostly {genre}", mapOf("genre" to genre.genre.lowercase())),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (peakHour != null && recap.hours.any { it > 0 }) {
            Text(
                Loc.t("Usually around {hour}:00", mapOf("hour" to peakHour.toString().padStart(2, '0'))),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        recap.topArtists.firstOrNull()?.let { (artist, _) ->
            Text(
                "$artist most of all",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .clip(RoundedCornerShape(8.dp))
                    .clickable { onArtist(artist) }
                    .padding(vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun WeekBars(days: List<DaySlice>) {
    if (days.isEmpty()) return
    val peak = (days.maxOfOrNull { it.seconds } ?: 0).coerceAtLeast(1)
    var grown by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Int?>(null) }
    LaunchedEffect(days) { grown = true }
    Column(Modifier.padding(top = 20.dp, bottom = 14.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth().height(64.dp),
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            verticalAlignment = Alignment.Bottom,
        ) {
            days.forEachIndexed { index, day ->
                val share = if (day.seconds == 0) 0.04f else (day.seconds.toFloat() / peak).coerceAtLeast(0.09f)
                val height by animateFloatAsState(
                    targetValue = if (grown) share else 0f,
                    animationSpec = if (waveMotionEnabled()) spring(dampingRatio = 0.9f, stiffness = Spring.StiffnessMediumLow) else androidx.compose.animation.core.snap(),
                    label = "week bar",
                )
                val dayName = java.text.SimpleDateFormat("EEE d", java.util.Locale.getDefault()).format(java.util.Date(day.at))
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .height(64.dp)
                        .semantics { contentDescription = "$dayName: ${time(day.seconds)}" }
                        .clickable { selected = index },
                    contentAlignment = Alignment.BottomCenter,
                ) {
                    Box(
                        Modifier.fillMaxWidth().height(64.dp * height.coerceIn(0f, 1f))
                            .clip(RoundedCornerShape(topStart = 7.dp, topEnd = 7.dp))
                            .background(if (index == days.lastIndex || selected == index) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh),
                    )
                }
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(7.dp)) {
            days.forEach { day ->
                Text(
                    weekdayLetter(day.at),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                    modifier = Modifier.weight(1f),
                )
            }
        }
        val day = selected?.let { days.getOrNull(it) } ?: days.maxByOrNull { it.seconds }
        if (day != null && day.seconds > 0) {
            val label = java.text.SimpleDateFormat("EEE", java.util.Locale.getDefault()).format(java.util.Date(day.at))
            Body(if (selected == null) Loc.t("Most on {day}, {time}", mapOf("day" to label, "time" to time(day.seconds))) else "$label · ${time(day.seconds)} · ${count(day.plays, "play")}", Modifier.padding(top = 10.dp))
        }
    }
}


private fun weekdayLetter(at: Long): String =
    java.text.SimpleDateFormat("EEEEE", java.util.Locale.getDefault())
        .format(java.util.Date(at))
        .take(1)
        .uppercase(java.util.Locale.getDefault())


@Composable
private fun RemixRow(song: Song, position: Int, plays: Int?, playing: Boolean, onPlay: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .semantics { contentDescription = Loc.t("Play {title} by {artist}", mapOf("title" to song.title, "artist" to song.artist)) }
            .clickable(role = Role.Button, onClick = onPlay)
            .padding(vertical = 6.dp, horizontal = 4.dp),
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
    ) {
        Text(
            text = "$position",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.width(20.dp),
            textAlign = androidx.compose.ui.text.style.TextAlign.End,
        )
        Spacer(Modifier.width(12.dp))
        Cover(song, size = 46.dp, radius = 11.dp)
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(
                text = song.title,
                style = MaterialTheme.typography.titleMedium,
                color = if (playing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onBackground,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = song.artist,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (plays != null) {
            Text(
                text = "${plays}×",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun SettingsScreen(state: WaveState, version: String, onAddMusic: () -> Unit, onBack: () -> Unit) {
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    val appearance = LocalAppearanceChoice.current
    val motionChoice = LocalMotionChoice.current
    val uriHandler = androidx.compose.ui.platform.LocalUriHandler.current
    val languageContext = androidx.compose.ui.platform.LocalContext.current
    BackHandler(enabled = true) { if (selected != null) selected = null else onBack() }
    LazyColumn(
        modifier = Modifier.wavePage(),
        contentPadding = PaddingValues(start = 14.dp, end = 14.dp, bottom = 24.dp),
    ) {
        item {
            ScreenTitle("Settings", "Playback, appearance, lyrics and storage")
            if (selected != null) {
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { selected = null }.padding(vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    WaveIcon("back", 18.dp, MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(8.dp))
                    Text(Loc.t("All settings"), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
                }
            }
        }
        if (selected == null) {
            val sections = listOf(
                Triple("Appearance", "Theme, larger text and motion", "palette"),
                Triple("Playback", "Mix and local Autoplay", "sliders"),
                Triple("Lyrics", "Optional automatic lyric search", "lyrics"),
                Triple("Library", "Song information and cover editing", "library"),
                Triple("Privacy", "Online lyrics and documentation", "info"),
                Triple("Storage", "Your original local files", "storage"),
                Triple("Library backup", "Export and restore your Wave backup", "storage"),
                Triple("Link devices", "Pair with another Wave device", "link"),
                Triple("About", "Version, source and privacy", "info"),
            )
            items(sections, key = { it.first }) { (title, note, icon) ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp).clip(RoundedCornerShape(18.dp))
                        .background(MaterialTheme.colorScheme.surfaceContainer)
                        .clickable { selected = title }.padding(horizontal = 14.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    WaveIcon(icon, 22.dp, MaterialTheme.colorScheme.primary)
                    Spacer(Modifier.width(14.dp))
                    Column(Modifier.weight(1f)) {
                        Text(Loc.t(title), style = MaterialTheme.typography.titleMedium, fontWeight = androidx.compose.ui.text.font.FontWeight.Bold)
                        Text(Loc.t(note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    WaveIcon("chevron", 20.dp, MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        } else {
            item {
                SectionTitle(selected.orEmpty())
                when (selected) {
                    "Appearance" -> {
                        SettingSwitch("Colors from album artwork", "", appearance?.artworkColors != false) { appearance?.setArtworkColors?.invoke(it) }
                        Divider()
                        SettingSwitch("Animations", "Gentle movement and interaction feedback.", motionChoice?.enabled != false) { motionChoice?.select?.invoke(it) }
                        Divider()
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().selectableGroup()) {
                            listOf("dark", "light", "system").forEach { mode ->
                                val active = appearance?.mode == mode
                                Text(
                                    Loc.t(mode.replaceFirstChar { it.uppercase() }),
                                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                    style = MaterialTheme.typography.labelLarge,
                                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer)
                                        .selectable(selected = active, role = Role.RadioButton) { appearance?.select?.invoke(mode) }.padding(vertical = 12.dp),
                                )
                            }
                        }
                        Divider()
                        SectionTitle("Language")


                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().selectableGroup()) {
                            listOf("system", "en", "es").forEach { option ->
                                val active = Loc.choice == option
                                Text(
                                    if (option == "system") Loc.t("System") else if (option == "en") "English" else "Español",
                                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                                    textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                    style = MaterialTheme.typography.labelLarge,
                                    modifier = Modifier.weight(1f).clip(RoundedCornerShape(14.dp))
                                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainer)
                                        .selectable(selected = active, role = Role.RadioButton) { Loc.setChoice(languageContext, option) }.padding(vertical = 12.dp),
                                )
                            }
                        }
                    }
                    "Playback" -> {
                        SettingSwitch("Mix", "One song blends into the next instead of stopping between them.", state.mixEnabled) { state.setMix(it) }
                        Divider()
                        SettingSwitch("Autoplay", "Continue with another song from your local library when the queue ends.", state.autoplayEnabled) { state.setAutoplay(it) }
                        Divider()
                        SettingSwitch("Fix volume", if (state.fixVolumeBusy) "Balancing your library…" else "Gently raises quiet recordings to a balanced listening level while leaving loud tracks untouched.", state.fixVolumeEnabled) { state.setFixVolume(it) }
                        Divider()
                        SectionTitle("Sleep timer")
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(0, 15, 30, 60).forEach { minutes ->
                                val active = state.sleepChoice == minutes
                                Text(
                                    if (minutes == 0) Loc.t("Off") else "$minutes min",
                                    style = MaterialTheme.typography.labelLarge,
                                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.clip(RoundedCornerShape(10.dp))
                                        .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
                                        .clickable { state.setSleepTimer(minutes) }.padding(horizontal = 12.dp, vertical = 8.dp),
                                )
                            }
                        }
                        if (state.sleepMinutes > 0) {
                            Text(Loc.t("Music will pause in about {minutes} min.").replace("{minutes}", state.sleepMinutes.toString()),
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 8.dp))
                        }
                    }
                    "Lyrics" -> SettingSwitch(
                        "Look up lyrics online",
                        "Look up missing lyrics for the song you play. Its title and artist are sent to LRCLIB; your audio stays here.",
                        state.onlineLyrics,
                    ) { state.setLyricsOnline(it) }
                    "Privacy" -> {
                        SettingSwitch("Look up lyrics online", "Shares song names to find lyrics; never audio.", state.onlineLyrics) { state.setLyricsOnline(it) }
                        Body("Manual searches and YouTube still connect when you choose them.")
                        Text(Loc.t("Documentation"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { uriHandler.openUri("https://wave.jaime-gaming.com/docs/") }.padding(vertical = 14.dp))
                    }
                    "Library" -> {
                        StatRow(state.songs.size.toString() to "songs", state.albums().size.toString() to "albums", state.favorites().size.toString() to "favorites")
                        Text(Loc.t("Add music"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable(onClick = onAddMusic).padding(vertical = 14.dp))
                    }
                    "Link devices" -> LinkDevicesSection(state)
                    "Library backup" -> BackupSection(state)
                    "Storage" -> {
                        Body("Your music and listening history stay on this device.")
                        Text(Loc.t("Manage listening history"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { state.destination = Destination.Remix }.padding(vertical = 14.dp))
                    }
                    "About" -> {
                        Body("Wave $version")
                        Body("${BuildConfig.WAVE_TECHNICAL_VERSION} · ${BuildConfig.WAVE_NATIVE_VERSION}")
                        Body("Your files stay on this phone. Mix changes only how playback is joined.")
                        Text(Loc.t("Wave on the web"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { uriHandler.openUri("https://wave.jaime-gaming.com/") }.padding(vertical = 14.dp))
                        Body("Link devices in Settings to lend songs to another device on request.")
                        Text(Loc.t("Wave for Windows"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { uriHandler.openUri("https://github.com/jaime-gaming/Wave/releases/latest") }.padding(vertical = 14.dp))
                        Text(Loc.t("Documentation"), color = MaterialTheme.colorScheme.primary, modifier = Modifier.clickable { uriHandler.openUri("https://wave.jaime-gaming.com/docs/") }.padding(vertical = 14.dp))
                    }
                }
            }
        }
    }
}

// Localized "N noun" for the library shelves and section headers; the plain
// English counterpart in Contracts.kt stays for non-UI callers.
private fun count(value: Int, singular: String, plural: String = singular + "s"): String =
    "$value ${Loc.t(if (value == 1) singular else plural)}"

// Composed durations pass through Loc.t untouched; only the English phrase
// for sub-minute listening has a dictionary entry.
private fun time(seconds: Int): String = Loc.t(io.github.jaimegaming.wave.listeningTime(seconds))
