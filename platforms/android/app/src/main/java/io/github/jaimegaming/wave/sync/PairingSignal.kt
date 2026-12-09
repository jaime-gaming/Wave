package io.github.jaimegaming.wave.sync

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.Base64
import java.util.zip.DataFormatException
import java.util.zip.Inflater

/** Bounded signal decoding only. This does not establish or trust a connection. */
internal fun decodePairingSignal(input: String): String? {
    val value = input.filterNot { it.isWhitespace() }
    if (value.length > 24_000) return null
    val match = Regex("^wave1\\.([dp])\\.([A-Za-z0-9_-]+)$").matchEntire(value) ?: return null
    val encoded = match.groupValues[2]
    val bytes = try { Base64.getUrlDecoder().decode(encoded) } catch (_: IllegalArgumentException) { return null }
    val payload = if (match.groupValues[1] == "p") bytes else {
        val inflater = Inflater()
        try {
            inflater.setInput(bytes)
            val output = ByteArrayOutputStream()
            val buffer = ByteArray(4096)
            while (!inflater.finished()) {
                val count = inflater.inflate(buffer)
                if (count == 0 && (inflater.needsInput() || inflater.needsDictionary())) return null
                if (count == 0 || output.size() + count > 24_000) return null
                output.write(buffer, 0, count)
            }
            if (inflater.remaining != 0) return null
            output.toByteArray()
        } catch (_: DataFormatException) { return null } finally { inflater.end() }
    }
    if (payload.size > 24_000) return null
    return try {
        Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(payload)).toString()
    } catch (_: Exception) { null }
}
