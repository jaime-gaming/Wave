package io.github.jaimegaming.wave.sync

import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import java.nio.file.Files
import java.security.MessageDigest

/**
 * An isolated building block for future sync, not a transport or library importer.
 * Streams to a private temporary file and publishes only verified bytes. The destination
 * is never replaced; callers must choose a trusted path on the same filesystem.
 */
internal fun receiveVerifiedFile(
    input: InputStream,
    destination: File,
    expectedBytes: Long,
    expectedSha256: String,
    maxBytes: Long,
    checkCancelled: () -> Unit = {},
) {
    require(expectedBytes >= 0 && maxBytes >= 0 && expectedBytes <= maxBytes)
    require(Regex("^[0-9a-f]{64}$").matches(expectedSha256))
    val parent = requireNotNull(destination.absoluteFile.parentFile)
    require(parent.isDirectory)
    val temporary = Files.createTempFile(parent.toPath(), ".wave-receive-", ".tmp")
    try {
        val digest = MessageDigest.getInstance("SHA-256")
        var total = 0L
        FileOutputStream(temporary.toFile()).use { output ->
            val buffer = ByteArray(64 * 1024)
            while (true) {
                checkCancelled()
                val count = input.read(buffer)
                if (count < 0) break
                if (count == 0) throw IllegalStateException("Input made no progress")
                if (count.toLong() > expectedBytes - total) throw IllegalStateException("File is too large")
                output.write(buffer, 0, count)
                digest.update(buffer, 0, count)
                total += count
            }
            require(total == expectedBytes) { "File is incomplete" }
            val actual = digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) }
            require(constantTimeEquals(actual, expectedSha256)) { "File did not pass verification" }
            output.fd.sync()
        }
        checkCancelled()
        // An exclusive hard link is atomic and cannot overwrite an existing file.
        // Filesystems that do not support it fail closed rather than risking a replacement.
        Files.createLink(destination.toPath(), temporary)
    } finally {
        Files.deleteIfExists(temporary)
    }
}
