package io.github.jaimegaming.wave.sync

import java.io.ByteArrayInputStream
import java.nio.file.Files
import java.security.MessageDigest
import org.junit.Assert.*
import org.junit.Test

class VerifiedFileTest {
    private val data = "local music".toByteArray()
    private val hash = MessageDigest.getInstance("SHA-256").digest(data)
        .joinToString("") { "%02x".format(it.toInt() and 0xff) }

    @Test fun verifiesAndPublishesWithoutReplacingExistingFiles() {
        val dir = Files.createTempDirectory("wave-verified").toFile()
        try {
            val target = dir.resolve("audio")
            receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong(), hash, 100)
            assertArrayEquals(data, target.readBytes())
            runCatching { receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong(), hash, 100) }
                .onSuccess { fail("Existing file must not be replaced") }
            assertArrayEquals(data, target.readBytes())
            assertEquals(listOf("audio"), dir.list()!!.toList())
        } finally { dir.deleteRecursively() }
    }

    @Test fun rejectsBadHashLengthAndCancellationWithoutLeavingFiles() {
        val dir = Files.createTempDirectory("wave-verified").toFile()
        try {
            val target = dir.resolve("audio")
            listOf<() -> Unit>(
                { receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong(), "0".repeat(64), 100) },
                { receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong() - 1, hash, 100) },
                { receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong() + 1, hash, 100) },
                { receiveVerifiedFile(ByteArrayInputStream(data), target, data.size.toLong(), hash, 100) { throw IllegalStateException("cancelled") } },
            ).forEach { operation ->
                assertTrue(runCatching(operation).isFailure)
                assertFalse(target.exists())
                assertTrue(dir.list()!!.isEmpty())
            }
        } finally { dir.deleteRecursively() }
    }
}
