package io.github.jaimegaming.wave.sync

import java.io.ByteArrayOutputStream
import java.util.Base64
import java.util.zip.Deflater

/**
 * The signalling envelope codec. `wave1.d.` is deflate-compressed (the zlib
 * wrapper, matching the web client's CompressionStream), `wave1.p.` is raw.
 * Decoding lives in `decodePairingSignal`.
 */
internal const val MAX_SIGNAL_CHARS = 24_000

internal fun encodePairingSignal(json: String): String? {
    val bytes = json.toByteArray(Charsets.UTF_8)
    if (bytes.size > MAX_SIGNAL_CHARS) return null
    // Prefer the compressed form; fall back to plain if it would not fit.
    val deflater = Deflater()
    return try {
        deflater.setInput(bytes, 0, bytes.size)
        deflater.finish()
        val out = ByteArrayOutputStream(bytes.size)
        val buffer = ByteArray(8192)
        while (!deflater.finished()) {
            val count = deflater.deflate(buffer)
            if (count <= 0) break
            out.write(buffer, 0, count)
        }
        val compressed = "wave1.d." + Base64.getUrlEncoder().withoutPadding().encodeToString(out.toByteArray())
        if (compressed.length <= MAX_SIGNAL_CHARS) compressed
        else "wave1.p." + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
    } finally {
        deflater.end()
    }.takeIf { it.length <= MAX_SIGNAL_CHARS }
}
