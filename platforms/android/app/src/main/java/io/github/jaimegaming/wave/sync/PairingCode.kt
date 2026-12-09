package io.github.jaimegaming.wave.sync

import java.security.MessageDigest
import java.util.Locale

/** Offline v2 preparation only. A matching code is not proof of identity; both people must compare it. */
internal fun pairingSafetyCode(first: ByteArray, second: ByteArray): String {
    require(first.size == 65 && first[0] == 4.toByte())
    require(second.size == 65 && second[0] == 4.toByte())
    require(!first.contentEquals(second))
    val order = first.indices.firstOrNull { first[it] != second[it] }
    require(order != null)
    val firstIsLower = (first[order].toInt() and 255) < (second[order].toInt() and 255)
    val digest = MessageDigest.getInstance("SHA-256")
    digest.update("wave-sync-v2 sas".toByteArray(Charsets.UTF_8))
    digest.update(if (firstIsLower) first else second)
    digest.update(if (firstIsLower) second else first)
    val bytes = digest.digest()
    val number = (((bytes[0].toInt() and 255) shl 16) or ((bytes[1].toInt() and 255) shl 8) or (bytes[2].toInt() and 255)) % 1_000_000
    return String.format(Locale.ROOT, "%06d", number)
}

/** The rendezvous code identifies a short-lived room, not the safety check. */
internal fun readConnectionCode(input: String): String? {
    val value = input.trim()
    return when {
        value.matches(Regex("^[0-9]{6}$")) -> value
        value.matches(Regex("^[0-9]{3}[ -][0-9]{3}$")) -> value.replace(" ", "").replace("-", "")
        else -> null
    }
}
