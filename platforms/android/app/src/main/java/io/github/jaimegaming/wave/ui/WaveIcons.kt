package io.github.jaimegaming.wave.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp






private val iconPaths = mapOf(
    "home" to listOf("M3.3 10.7C6 8.1 9 5.5 11.2 4a1.5 1.5 0 0 1 1.7 0c2.2 1.5 5.2 4.1 7.9 6.7", "M5.5 12.4v6.1a1.7 1.7 0 0 0 1.7 1.7h9.6a1.7 1.7 0 0 0 1.7-1.7v-6.1", "M9.7 20.1v-4a2.3 2.3 0 0 1 4.6 0v4"),
    "search" to listOf("M10.6 3.9a6.7 6.7 0 1 1-4.7 2a6.6 6.6 0 0 1 4.7-2", "M15.5 15.3l.9.9 4 3.9"),
    "library" to listOf("M9.6 4.4h6.9a2.2 2.2 0 0 1 2.2 2.2v6.9", "M6.3 8.2h6.4a2.9 2.9 0 0 1 2.9 2.9v5.7a2.9 2.9 0 0 1 -2.9 2.9h-6.4a2.9 2.9 0 0 1 -2.9 -2.9v-5.7a2.9 2.9 0 0 1 2.9 -2.9Z", "M7.3 14a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0"),
    "remix" to listOf("M3.8 10.6v2.8", "M7.4 7.4v9.2", "M11 4.8v14.4", "M14.6 8.2v7.6", "M18.2 10.2v3.6", "M21 11.4v1.2"),
    "plus" to listOf("M12 5.4v13.2", "M5.4 12h13.2"),
    "settings" to listOf("M10.21 5.75L10.59 3.11A9 9 0 0 1 13.41 3.11L13.79 5.75A6.5 6.5 0 0 1 16.52 7.32L18.99 6.34A9 9 0 0 1 20.4 8.77L18.31 10.43A6.5 6.5 0 0 1 18.31 13.57L20.4 15.23A9 9 0 0 1 18.99 17.66L16.52 16.68A6.5 6.5 0 0 1 13.79 18.25L13.41 20.89A9 9 0 0 1 10.59 20.89L10.21 18.25A6.5 6.5 0 0 1 7.48 16.68L5.01 17.66A9 9 0 0 1 3.6 15.23L5.69 13.57A6.5 6.5 0 0 1 5.69 10.43L3.6 8.77A9 9 0 0 1 5.01 6.34L7.48 7.32A6.5 6.5 0 0 1 10.21 5.75Z", "M9.2 12a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0"),
    "song" to listOf("M14.5 4.9v10.3", "M8.9 17.5a2.8 2.8 0 1 0 5.6 0a2.8 2.8 0 1 0 -5.6 0", "M14.5 4.9c2.7.6 4 2.1 4 4.4"),
    "album" to listOf("M20.7 14.3a9 9 0 1 1-1.3-6.5", "M15.2 12.6a3.4 3.4 0 1 1-2.6-2.9"),
    "artist" to listOf("M5.9 8.4a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0", "M3.6 19.6c0-3.2 2.6-5.3 5.8-5.3s5.8 2.1 5.8 5.3", "M15.7 5.3a3.5 3.5 0 0 1 0 6.2", "M17.4 14.7c1.9.5 3 2 3 4.3"),
    "playlist" to listOf("M4 6.6h9.2", "M4 11.3h9.2", "M4 16h6", "M17.6 12.4v6.2", "M14.5 15.5h6.2"),
    "favorite" to listOf("M12 20.1c-3.6-2.5-7.7-5.4-7.7-9.4a4 4 0 0 1 7.3-2.4c.2.3.6.3.8 0a4 4 0 0 1 7.3 2.4c0 4-4.1 6.9-7.7 9.4Z"),
    "arrow" to listOf("M7.4 16.6 16.5 7.5", "M9.4 7.5h7.1v7.1"),
    "play" to listOf("M7.7 4.9c0-.9 1-1.4 1.7-.9l9 6.2c.7.5.7 1.5 0 2l-9 6.2c-.7.5-1.7 0-1.7-.9Z"),
    "pause" to listOf("M9.3 6.5v11", "M14.7 6.5v11"),
    "previous" to listOf("M6.1 5.8v12.4", "M18.4 6.4v11.2a.9.9 0 0 1-1.4.7l-8-5.5a.9.9 0 0 1 0-1.6l8-5.5a.9.9 0 0 1 1.4.7Z"),
    "next" to listOf("M17.9 5.8v12.4", "M5.6 6.4v11.2a.9.9 0 0 0 1.4.7l8-5.5a.9.9 0 0 0 0-1.6l-8-5.5a.9.9 0 0 0-1.4.7Z"),
    "more" to listOf("M12 6.2h.01", "M12 12h.01", "M12 17.8h.01"),
    "collapse" to listOf("M6.3 9.5 12 15.2l5.7-5.7"),
    "edit" to listOf("M4.9 19.1l.8-4L15.4 5.4a2 2 0 0 1 2.8 0l.5.5a2 2 0 0 1 0 2.8L8.9 18.3l-4 .8Z", "M13.9 7.1l3 3"),
    "share" to listOf("M12 15V3", "M7.5 7.5 12 3l4.5 4.5", "M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"),
    "volume" to listOf("M4.2 9.7h2.6l3.9-3.2c.6-.5 1.5 0 1.5.8v9.4c0 .8-.9 1.3-1.5.8l-3.9-3.2H4.2a1 1 0 0 1-1-1v-2.6a1 1 0 0 1 1-1.1Z", "M15.6 9.1a4.3 4.3 0 0 1 0 5.8", "M18.4 6.7a7.7 7.7 0 0 1 0 10.6"),
    "mute" to listOf("M4.2 9.7h2.6l3.9-3.2c.6-.5 1.5 0 1.5.8v9.4c0 .8-.9 1.3-1.5.8l-3.9-3.2H4.2a1 1 0 0 1-1-1v-2.6a1 1 0 0 1 1-1.1Z", "M16 9.9l4.2 4.4", "M20.2 9.9 16 14.3"),
    "shuffle" to listOf("M4 6.9h2.5c1.4 0 2.7.7 3.5 1.9l3.9 6.4c.8 1.2 2.1 1.9 3.5 1.9H20", "M4 17.1h2.5c1.4 0 2.7-.7 3.5-1.9l3.9-6.4c.8-1.2 2.1-1.9 3.5-1.9H20", "M17.7 4.6 20.2 6.9l-2.5 2.3", "M17.7 14.8 20.2 17.1l-2.5 2.3"),
    "lyrics" to listOf("M6.1 5.3h11.8a3.2 3.2 0 0 1 3.2 3.2v7a3.2 3.2 0 0 1 -3.2 3.2h-11.8a3.2 3.2 0 0 1 -3.2 -3.2v-7a3.2 3.2 0 0 1 3.2 -3.2Z", "M9.9 10.3H8a1.7 1.7 0 0 0-1.7 1.7v1.4A1.7 1.7 0 0 0 8 15.1h1.9", "M16.4 10.3h-1.9a1.7 1.7 0 0 0-1.7 1.7v1.4a1.7 1.7 0 0 0 1.7 1.7h1.9"),
    "queue" to listOf("M4 6.6h10.2", "M4 11.3h7.4", "M4 16h5.4", "M14.9 16.5a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0", "M19.5 16.5V7.6"),
    "back" to listOf("M19.2 12H4.9", "M11 5.8 4.8 12 11 18.2"),
    "palette" to listOf("M12 3.8a8.2 8.2 0 1 0 0 16.4c1.5 0 2-1 2-1.9 0-1.6 1.1-2.4 2.5-2.4h1.4a2.2 2.2 0 0 0 2.2-2.2A8 8 0 0 0 12 3.8Z", "M8.1 9.6h.01", "M6.9 13.4h.01", "M11.4 7.3h.01", "M15.3 8.4h.01"),
    "sliders" to listOf("M3.9 7.7h16.2", "M3.9 16.3h16.2", "M6.4 7.7a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0", "M12.8 16.3a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0"),
    "storage" to listOf("M5.9 7.3h12.2a3 3 0 0 1 3 3v3.4a3 3 0 0 1 -3 3h-12.2a3 3 0 0 1 -3 -3v-3.4a3 3 0 0 1 3 -3Z", "M6.4 11.8h1.2", "M10 11.8h1.2"),
    "link" to listOf("M10.2 13.8a3.7 3.7 0 0 0 5.2 0l2.6-2.6a3.7 3.7 0 0 0-5.2-5.2l-1.3 1.3", "M13.8 10.2a3.7 3.7 0 0 0-5.2 0l-2.6 2.6a3.7 3.7 0 0 0 5.2 5.2l1.3-1.3"),
    "info" to listOf("M3.6 12a8.4 8.4 0 1 0 16.8 0a8.4 8.4 0 1 0 -16.8 0", "M12 11v5.1", "M12 7.9h.01"),
    "chevron" to listOf("M9.5 5.9 15.6 12l-6.1 6.1"),
    // The rest of the browser set, ported unchanged: same grid, same strokes.
    "albums" to listOf("M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0", "M9.9 12a2.1 2.1 0 1 0 4.2 0a2.1 2.1 0 1 0 -4.2 0"),
    "arrow-down" to listOf("M12 4.9v14.2", "M5.8 12.9 12 19.1l6.2-6.2"),
    "arrow-left" to listOf("M19.2 12H4.9", "M11 5.8 4.8 12 11 18.2"),
    "arrow-right" to listOf("M4.8 12h14.3", "M13 5.8 19.2 12 13 18.2"),
    "arrow-up" to listOf("M12 19.1V4.9", "M5.8 11.1 12 4.9l6.2 6.2"),
    "camera" to listOf("M5.5 9.2h1.9l1.4-2.3h4.4l1.4 2.3h1.9a1.8 1.8 0 0 1 1.8 1.8v6.9a1.8 1.8 0 0 1-1.8 1.8H5.5a1.8 1.8 0 0 1-1.8-1.8v-6.9a1.8 1.8 0 0 1 1.8-1.8Z", "M8.9 14.4a3.1 3.1 0 1 0 6.2 0a3.1 3.1 0 1 0 -6.2 0"),
    "check" to listOf("M4.9 12.6 9.4 17.3 19.1 6.9"),
    "circle-dashed" to listOf("M12 3.6a8.4 8.4 0 0 1 6.2 2.6", "M20.4 14.3a8.4 8.4 0 0 1-4.3 5.4", "M12 20.4a8.4 8.4 0 0 1-6.3-2.7", "M3.6 9.6A8.4 8.4 0 0 1 8 4.3"),
    "copy" to listOf("M11.6 3.7h5.7a3 3 0 0 1 3 3v5.7a3 3 0 0 1 -3 3h-5.7a3 3 0 0 1 -3 -3v-5.7a3 3 0 0 1 3 -3Z", "M15.9 15.6v2.6a2.6 2.6 0 0 1-2.6 2.6H5.5a2.6 2.6 0 0 1-2.6-2.6v-7.4a2.6 2.6 0 0 1 2.6-2.6h2.6"),
    "download" to listOf("M12 3.9v10.3", "M7.5 10 12 14.5 16.5 10", "M4.5 17.1v1.6a1.8 1.8 0 0 0 1.8 1.8h11.4a1.8 1.8 0 0 0 1.8-1.8v-1.6"),
    "external-link" to listOf("M13.7 4.4h5.9v5.9", "M19.5 4.5 11.8 12.2", "M17.4 14.1v3.5a2.6 2.6 0 0 1-2.6 2.6H6.5a2.6 2.6 0 0 1-2.6-2.6V9.3a2.6 2.6 0 0 1 2.6-2.6h3.6"),
    "file-text" to listOf("M6.4 3.8h7l4.6 4.6v10.8a1.8 1.8 0 0 1-1.8 1.8H6.4a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8Z", "M13.2 3.9v4.6h4.6", "M7.9 13h7", "M7.9 16.5h4.6"),
    "file-up" to listOf("M6.4 3.8h7l4.6 4.6v10.8a1.8 1.8 0 0 1-1.8 1.8H6.4a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8Z", "M13.2 3.9v4.6h4.6", "M11.9 16.6v-4.4", "M10 13.9l1.9-1.9 1.9 1.9"),
    "folder-input" to listOf("M3.6 8.6V6.6a1.8 1.8 0 0 1 1.8-1.8h3.5l2.3 2.4h6.3a1.8 1.8 0 0 1 1.8 1.8V17a1.8 1.8 0 0 1-1.8 1.8H5.4A1.8 1.8 0 0 1 3.6 17Z", "M8.4 13.6h6.4", "M12.6 11.1l2.5 2.5-2.5 2.5"),
    "folder-open" to listOf("M3.4 8.7V6.6a1.8 1.8 0 0 1 1.8-1.8h3.5l2.3 2.4h6.4a1.8 1.8 0 0 1 1.8 1.8v1.7", "M3.9 9.3h16.5a.9.9 0 0 1 .9 1l-1.3 6.6a1.8 1.8 0 0 1-1.8 1.5H5.2a1.8 1.8 0 0 1-1.8-1.5L2.8 10.3a.9.9 0 0 1 1.1-1Z"),
    "folder-search" to listOf("M3.6 8.6V6.6a1.8 1.8 0 0 1 1.8-1.8h3.4l2.2 2.4h6a1.8 1.8 0 0 1 1.8 1.8v1.9", "M3.6 8.6V17a1.8 1.8 0 0 0 1.8 1.8h5.2", "M11.5 14.6a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0", "M17.6 17.2l2.9 2.9"),
    "grip-vertical" to listOf("M9.3 7h.01", "M14.7 7h.01", "M9.3 12h.01", "M14.7 12h.01", "M9.3 17h.01", "M14.7 17h.01"),
    "image-plus" to listOf("M5.9 4.5h7.4a3.2 3.2 0 0 1 3.2 3.2v7.4a3.2 3.2 0 0 1 -3.2 3.2h-7.4a3.2 3.2 0 0 1 -3.2 -3.2v-7.4a3.2 3.2 0 0 1 3.2 -3.2Z", "M5.8 9.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0", "M4.3 16.4l4-4.2 3.3 3.5 2.4-2.4", "M19.3 15.2v5.2", "M16.7 17.8h5.2"),
    "list-plus" to listOf("M4 6.6h9.2", "M4 11.3h9.2", "M4 16h6", "M17.6 12.4v6.2", "M14.5 15.5h6.2"),
    "loader-2" to listOf("M12 3.9a8.1 8.1 0 1 0 8.1 8.1"),
    "locate-fixed" to listOf("M5.2 12a6.8 6.8 0 1 0 13.6 0a6.8 6.8 0 1 0 -13.6 0", "M9.7 12a2.3 2.3 0 1 0 4.6 0a2.3 2.3 0 1 0 -4.6 0", "M12 2.6v3", "M12 18.4v3", "M2.6 12h3", "M18.4 12h3"),
    "minus" to listOf("M5.4 12h13.2"),
    "qr-code" to listOf("M5.4 4.2h2.8a1.2 1.2 0 0 1 1.2 1.2v2.8a1.2 1.2 0 0 1 -1.2 1.2h-2.8a1.2 1.2 0 0 1 -1.2 -1.2v-2.8a1.2 1.2 0 0 1 1.2 -1.2Z", "M15.8 4.2h2.8a1.2 1.2 0 0 1 1.2 1.2v2.8a1.2 1.2 0 0 1 -1.2 1.2h-2.8a1.2 1.2 0 0 1 -1.2 -1.2v-2.8a1.2 1.2 0 0 1 1.2 -1.2Z", "M5.4 14.6h2.8a1.2 1.2 0 0 1 1.2 1.2v2.8a1.2 1.2 0 0 1 -1.2 1.2h-2.8a1.2 1.2 0 0 1 -1.2 -1.2v-2.8a1.2 1.2 0 0 1 1.2 -1.2Z", "M14.6 14.6h2.2v2.2h-2.2z", "M18.6 18.6h1.2v1.2h-1.2z", "M14.6 19.8v-1.2", "M19.8 14.6h-1.2"),
    "refresh-cw" to listOf("M20.3 12a8.3 8.3 0 1 1-2.6-6", "M20.7 4.4v4.7h-4.7"),
    "repeat-1" to listOf("M6.6 7.2h10.9a2.5 2.5 0 0 1 2.5 2.5v2.4", "M17.4 16.8H6.5A2.5 2.5 0 0 1 4 14.3v-2.4", "M8.4 4.7 6 7.2l2.4 2.5", "M15.6 19.3 18 16.8l-2.4-2.5", "M11.3 12.9l1.5-.9v3.8"),
    "rotate-ccw" to listOf("M3.7 12a8.3 8.3 0 1 0 2.6-6", "M3.3 4.4v4.7h4.7"),
    "save" to listOf("M5.4 3.8h9.6l4.6 4.6v10.8a1.8 1.8 0 0 1-1.8 1.8H5.4a1.8 1.8 0 0 1-1.8-1.8V5.6a1.8 1.8 0 0 1 1.8-1.8Z", "M7.9 3.9v4.3h6", "M7.9 19.9v-5.1h8.2v5.1"),
    "scissors" to listOf("M3.5 6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M3.5 18a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0", "M8 7.6 20 18", "M8 16.4 20 6"),
    "shield-check" to listOf("M12 3.6 5.1 6.2v5.5c0 4 2.9 7.2 6.9 8.7 4-1.5 6.9-4.7 6.9-8.7V6.2Z", "M9.2 11.9l2.1 2.2 3.7-3.9"),
    "smartphone" to listOf("M9.5 2.9h5a3 3 0 0 1 3 3v12.2a3 3 0 0 1 -3 3h-5a3 3 0 0 1 -3 -3v-12.2a3 3 0 0 1 3 -3Z", "M10.4 18.4h3.2"),
    "thumbs-up" to listOf("M7 10v10H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3Z", "M7 19c2 .2 3.1 1 5.1 1h4.2a2.4 2.4 0 0 0 2.3-1.8l1.5-5.5a2.2 2.2 0 0 0-2.1-2.8h-4.1l.5-3.3c.2-1.5-.5-2.6-1.5-2.6-.5 0-.8.4-1 1L10 8c-.7 1-1.6 1.7-3 2"),
    "trash2" to listOf("M4.6 6.7h14.8", "M9.4 6.5V4.8a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2v1.7", "M6.7 6.7l.8 11.9a1.8 1.8 0 0 0 1.8 1.6h5.4a1.8 1.8 0 0 0 1.8-1.6l.8-11.9", "M10.4 10.6v6", "M13.6 10.6v6"),
    "upload" to listOf("M12 15.5V5.2", "M7.9 9.3 12 5.2l4.1 4.1", "M4.6 17v1.5a1.8 1.8 0 0 0 1.8 1.8h11.2a1.8 1.8 0 0 0 1.8-1.8V17"),
    "video" to listOf("M5.9 6.4h6.6a3 3 0 0 1 3 3v5.2a3 3 0 0 1 -3 3h-6.6a3 3 0 0 1 -3 -3v-5.2a3 3 0 0 1 3 -3Z", "M15.5 10.7l4.2-2.7a.9.9 0 0 1 1.4.7v6.6a.9.9 0 0 1-1.4.7l-4.2-2.7"),
    "wifi-off" to listOf("M3.5 6.6a13.4 13.4 0 0 1 5.9-2.4", "M14.6 4.3a13.4 13.4 0 0 1 5.9 2.3", "M6.6 9.9a9.4 9.4 0 0 1 3.1-1.2", "M14.4 8.8a9.4 9.4 0 0 1 3 1.1", "M9.2 13.4a5.2 5.2 0 0 1 2.8-.9", "M12 17.6h.01", "M3.7 3.7l16.6 16.6"),
    "x" to listOf("M6.4 6.4l11.2 11.2", "M17.6 6.4 6.4 17.6"),
)


@Composable
fun WaveIcon(name: String, size: Dp = 22.dp, tint: Color = MaterialTheme.colorScheme.onSurface) {
    val paths = remember(name) {
        iconPaths[name].orEmpty().map { PathParser().parsePathString(it).toPath() }
    }


    val weight = if (name == "pause") 2.6f else 1.8f
    Canvas(Modifier.size(size)) {
        scale(this.size.width / 24f, this.size.height / 24f, pivot = Offset.Zero) {
            paths.forEach { drawPath(it, tint, style = Stroke(weight, cap = StrokeCap.Round, join = StrokeJoin.Round)) }
        }
    }
}





@Composable
fun WaveShuffleIcon(
    separation: Float,
    size: Dp = 21.dp,
    tint: Color = MaterialTheme.colorScheme.onSurface,
) {
    val s = separation.coerceIn(0f, 1f)
    Canvas(Modifier.size(size)) {
        scale(this.size.width / 24f, this.size.height / 24f, pivot = Offset.Zero) {
            val stroke = Stroke(1.8f, cap = StrokeCap.Round, join = StrokeJoin.Round)
            val endTopY = 17.1f - 10.2f * s
            val endBotY = 6.9f + 10.2f * s
            val tipShift = 1.1f * s
            val topRibbon = Path().apply {
                moveTo(4f, 6.9f)
                cubicTo(9.8f, 6.9f, 10.4f, endTopY, 16.4f, endTopY)
                lineTo(20f, endTopY)
            }
            val botRibbon = Path().apply {
                moveTo(4f, 17.1f)
                cubicTo(9.8f, 17.1f, 10.4f, endBotY, 16.4f, endBotY)
                lineTo(20f, endBotY)
            }
            val arrowTop = Path().apply {
                moveTo(17.7f + tipShift, 4.6f)
                lineTo(20.2f + tipShift, 6.9f)
                lineTo(17.7f + tipShift, 9.2f)
            }
            val arrowBot = Path().apply {
                moveTo(17.7f + tipShift, 14.8f)
                lineTo(20.2f + tipShift, 17.1f)
                lineTo(17.7f + tipShift, 19.4f)
            }
            drawPath(topRibbon, tint, style = stroke)
            drawPath(botRibbon, tint, style = stroke)
            drawPath(arrowTop, tint, style = stroke)
            drawPath(arrowBot, tint, style = stroke)
        }
    }
}
