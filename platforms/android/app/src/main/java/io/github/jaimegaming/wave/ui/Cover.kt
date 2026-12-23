package io.github.jaimegaming.wave.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaMetadataRetriever
import android.content.ContentUris
import android.provider.MediaStore
import android.net.Uri
import android.util.LruCache
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.getValue
import androidx.compose.ui.draw.alpha
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.github.jaimegaming.wave.Song
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.material3.Text









private val artworkCache = object : LruCache<String, Bitmap>(24 * 1024) {
    override fun sizeOf(key: String, value: Bitmap) = value.byteCount / 1024
}

private fun embedded(context: Context, path: String, maxSide: Int): Bitmap? {
    val cacheKey = "$path|$maxSide"
    artworkCache.get(cacheKey)?.let { return it }
    val retriever = MediaMetadataRetriever()
    return try {
        if (path.startsWith("content://")) retriever.setDataSource(context, Uri.parse(path))
        else retriever.setDataSource(path)
        val bytes = retriever.embeddedPicture ?: mediaStoreArtwork(context, path) ?: return null
        if (bytes.size > 6 * 1024 * 1024) return null
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= maxSide) sample *= 2
        val bitmap = BitmapFactory.decodeByteArray(
            bytes,
            0,
            bytes.size,
            BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: return null
        artworkCache.put(cacheKey, bitmap)
        bitmap
    } catch (_: Exception) {
        null
    } finally {
        try {
            retriever.release()
        } catch (_: Exception) {

        }
    }
}


private fun mediaStoreArtwork(context: Context, path: String): ByteArray? {
    val uri = Uri.parse(path)
    if (uri.scheme != "content" || uri.authority != "media") return null
    return try {
        val albumId = context.contentResolver.query(uri, arrayOf(MediaStore.Audio.Media.ALBUM_ID), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getLong(0) else null
        } ?: return null
        val albumArt = ContentUris.withAppendedId(Uri.parse("content://media/external/audio/albumart"), albumId)
        context.contentResolver.openInputStream(albumArt)?.use { stream ->
            val output = java.io.ByteArrayOutputStream()
            val buffer = ByteArray(8192)
            while (true) {
                val count = stream.read(buffer)
                if (count < 0) break
                if (output.size() + count > 6 * 1024 * 1024) return null
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        }
    } catch (_: Exception) { null }
}

@Composable
fun rememberArtwork(song: Song, maxSide: Int = 512): Bitmap? {
    val context = LocalContext.current.applicationContext
    val requestKey = "${song.path}|$maxSide"
    val state = produceState<Pair<String, Bitmap?>?>(initialValue = null, requestKey) {
        val bitmap = withContext(Dispatchers.IO) { embedded(context, song.path, maxSide) }
        value = requestKey to bitmap
    }


    return state.value?.takeIf { it.first == requestKey }?.second
}

@Composable
fun Cover(song: Song, size: Dp, radius: Dp = 12.dp) {
    val bitmap = rememberArtwork(song)
    val reveal by animateFloatAsState(if (bitmap == null) 0f else 1f, tween(180), label = "artwork reveal")
    Box(
        modifier = Modifier
            .size(size)
            .clip(RoundedCornerShape(radius))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        if (bitmap != null) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize().alpha(reveal),
            )
        } else {
            WaveIcon("song", size = size * 0.38f, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}


private fun waveHashHue(id: String): Int {
    var hash = 2166136261u
    for (byte in id.toByteArray(Charsets.UTF_8)) {
        hash = (hash xor (byte.toUInt() and 0xffu)) * 16777619u
    }
    return ((hash shr 8) % 360u).toInt()
}

private fun waveWrapped(value: Int): Int = ((value % 360) + 360) % 360

private fun waveInitials(name: String): String {
    val kept = name.trim().filter { it.isLetterOrDigit() }.take(2).uppercase()
    return if (kept.isEmpty()) "W" else kept
}

/** The sleeve title: the playlist's own name, whitespace-collapsed, sized to try to fit. */
private fun waveSleeveTitle(name: String): String {
    val cleaned = name.trim().replace(Regex("\\s+"), " ")
    return if (cleaned.any { it.isLetterOrDigit() }) cleaned else waveInitials(name)
}

/** Font scale tiers so the title attempts to fit the square, shrinking before it clips. */
private fun waveSleeveFit(length: Int): Float = when {
    length <= 10 -> 0.104f
    length <= 16 -> 0.078f
    length <= 24 -> 0.062f
    length <= 40 -> 0.050f
    else -> 0.042f
}

@Composable
fun PlaylistSleeve(name: String, hue: Int, size: Dp, radius: Dp, modifier: Modifier = Modifier) {
    // Name initials anchor the sleeve so it reads as *this* playlist, not a generic icon.
    val deep = Color.hsl(hue.toFloat(), 0.46f, 0.22f)
    val darker = Color.hsl(waveWrapped(hue - 22).toFloat(), 0.34f, 0.08f)
    val accent = Color.hsl(waveWrapped(hue + 8).toFloat(), 0.82f, 0.78f)
    val soft = Color.hsl(waveWrapped(hue - 24).toFloat(), 0.55f, 0.62f)
    val ink = Color.hsl(hue.toFloat(), 0.26f, 0.93f)
    val heights = listOf(0.36f, 0.62f, 0.92f, 0.54f, 0.78f)
    Box(
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(radius))
            .background(Brush.linearGradient(listOf(deep, darker))),
    ) {
        Box(
            Modifier
                .size(size * 0.62f)
                .background(Brush.radialGradient(listOf(accent.copy(alpha = 0.5f), accent.copy(alpha = 0.08f), Color.Transparent)))
                .align(Alignment.TopEnd),
        )
        Row(
            Modifier
                .align(Alignment.Center)
                .padding(bottom = size * 0.14f),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(size * 0.028f),
        ) {
            heights.forEach { fraction ->
                Box(
                    Modifier
                        .width(size * 0.058f)
                        .height(size * fraction * 0.32f)
                        .clip(RoundedCornerShape(size * 0.02f))
                        .background(Brush.verticalGradient(listOf(accent, soft))),
                )
            }
        }
        val sleeveTitle = waveSleeveTitle(name)
        Box(
            Modifier
                .align(Alignment.BottomStart)
                .fillMaxSize()
                .padding(size * 0.062f),
            contentAlignment = Alignment.BottomStart,
        ) {
            Text(
                text = sleeveTitle,
                color = ink.copy(alpha = 0.96f),
                fontSize = size.value.sp * waveSleeveFit(sleeveTitle.length),
                lineHeight = size.value.sp * waveSleeveFit(sleeveTitle.length) * 1.16f,
                fontWeight = FontWeight.Black,
                letterSpacing = size.value.sp * 0.008f,
                maxLines = 2,
                overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                softWrap = true,
            )
        }
    }
}

@Composable
private fun PlaylistTile(bitmap: Bitmap, width: Dp, height: Dp, modifier: Modifier = Modifier) {
    Image(
        bitmap = bitmap.asImageBitmap(),
        contentDescription = null,
        contentScale = ContentScale.Crop,
        modifier = modifier.size(width = width, height = height).clip(RectangleShape),
    )
}

/**
 * A personal playlist's cover: one tile per song, in playlist order, collapsed to at
 * most four distinct covers. Songs without artwork are skipped; a playlist whose
 * songs have no covers shows the generated Wave sleeve instead.
 */
@Composable
fun PlaylistCover(playlistId: String, name: String, songs: List<Song>, size: Dp, radius: Dp, modifier: Modifier = Modifier) {
    val limit = minOf(songs.size, 12)
    // Composables must be called in the composable context, so walk the songs imperatively.
    val artworks = mutableListOf<Bitmap?>()
    for (index in 0 until limit) {
        artworks.add(rememberArtwork(songs[index]))
    }
    val perSong = artworks.filterNotNull()
    val tiles = if (perSong.size <= 4) {
        perSong
    } else {
        val distinct = perSong.distinct()
        List(4) { distinct[it % distinct.size] }
    }
    val shape = RoundedCornerShape(radius)
    when {
        tiles.isEmpty() -> PlaylistSleeve(name, waveHashHue(playlistId), size, radius, modifier)
        tiles.size == 1 -> Box(modifier.size(size).clip(shape)) {
            PlaylistTile(tiles[0], size, size)
        }
        tiles.size <= 3 -> Row(modifier.size(size).clip(shape)) {
            tiles.forEach { bitmap ->
                PlaylistTile(bitmap, size / tiles.size, size)
            }
        }
        else -> Box(modifier.size(size).clip(shape)) {
            Column(Modifier.fillMaxSize()) {
                Row(Modifier.fillMaxWidth()) {
                    PlaylistTile(tiles[0], size / 2, size / 2)
                    PlaylistTile(tiles[1], size / 2, size / 2)
                }
                Row(Modifier.fillMaxWidth()) {
                    PlaylistTile(tiles[2], size / 2, size / 2)
                    PlaylistTile(tiles[3], size / 2, size / 2)
                }
            }
        }
    }
}
