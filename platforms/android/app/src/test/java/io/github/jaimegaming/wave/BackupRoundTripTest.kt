package io.github.jaimegaming.wave

import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class BackupRoundTripTest {
    private val app = ApplicationProvider.getApplicationContext<WaveApplication>()
    private val library = Library(app)
    private val password = "backup-test-password"
    private lateinit var audioOne: File
    private lateinit var audioTwo: File
    private val songOneId = "backupTestOne"
    private val songTwoId = "backupTestTwo"

    @Before
    fun setUp() {
        audioOne = File(app.cacheDir, "backup-test-one.mp3").apply { writeBytes(byteArrayOf(0x49, 0x44, 0x33) + ByteArray(1500) { (it % 251).toByte() }) }
        audioTwo = File(app.cacheDir, "backup-test-two.mp3").apply { writeBytes(byteArrayOf(0x49, 0x44, 0x33) + ByteArray(2200) { (it % 173).toByte() }) }
        library.save(
            listOf(
                Song(songOneId, "Backup Song One", "Backup Artist", "Backup Album", "one.mp3", audioOne.absolutePath, 181.0, favorite = true, genre = "Rock", addedAt = 1700000000000L),
                Song(songTwoId, "Backup Song Two", "Backup Artist", "Backup Album", "two.mp3", audioTwo.absolutePath, 214.5, addedAt = 1700000100000L),
            ),
        )
        library.savePlaylists(listOf(Playlist("pl-backup-test", "Backup mix", listOf(songOneId, songTwoId), 1700000200000L)))
        library.savePlays(listOf(Play(songOneId, 1700000300000L, 181, true)))
    }

    private fun exportBackup(): File {
        val backup = File(app.cacheDir, "backup-test.wavebk2")
        FileOutputStream(backup).use { out ->
            BackupArchive.export(app, out, password.toCharArray()) { }
        }
        assertTrue(backup.length() > 0)
        return backup
    }

    private fun prepare(backup: File, password: String = this.password) =
        BackupArchive.prepare(
            app,
            open = { FileInputStream(backup).buffered() },
            size = backup.length(),
            password = password.toCharArray(),
        ) { }

    @Test
    fun exportPrepareApplyRestoresByteForByteAndKeepsPlaylists() {
        val backup = exportBackup()
        // Wipe the library, then restore into the empty state.
        library.save(emptyList())
        library.savePlaylists(emptyList())
        library.savePlays(emptyList())
        assertTrue(library.load().isEmpty())

        val prepared = prepare(backup)
        assertEquals(2, prepared.trackCount)
        assertEquals(1, prepared.playlistCount)
        assertEquals(1, prepared.playCount)
        assertEquals(WaveBackup.deviceFingerprint(app.filesDir), prepared.fingerprint)

        val report = prepared.apply(skipDuplicates = true, merge = true) { }
        assertEquals(2, report.tracks)
        prepared.dispose()

        val restored = library.load()
        assertEquals(2, restored.size)
        val one = restored.first { it.title == "Backup Song One" }
        val two = restored.first { it.title == "Backup Song Two" }
        assertArrayEquals(audioOne.readBytes(), File(one.path).readBytes())
        assertArrayEquals(audioTwo.readBytes(), File(two.path).readBytes())
        assertTrue(one.favorite)
        assertEquals("Rock", one.genre)
        assertEquals(1700000000000L, one.addedAt)

        val playlists = library.loadPlaylists()
        assertEquals(1, playlists.size)
        assertEquals("Backup mix", playlists[0].name)
        assertEquals(listOf(one.id, two.id), playlists[0].trackIds)

        val plays = library.loadPlays()
        assertEquals(1, plays.size)
        assertEquals(one.id, plays[0].songId)
        assertEquals(181, plays[0].seconds)
        assertTrue(plays[0].completed)
    }

    @Test
    fun restoreSkipsDuplicatesWhenAsked() {
        val backup = exportBackup() // library still holds both songs
        val prepared = prepare(backup)
        assertEquals(2, prepared.duplicateCount)
        val report = prepared.apply(skipDuplicates = true, merge = true) { }
        assertEquals(0, report.tracks)
        assertEquals(2, report.duplicates)
        prepared.dispose()
        assertEquals(2, library.load().size)
    }

    @Test
    fun restoreIntoNonEmptyLibraryIsRefusedWithoutMerge() {
        val backup = exportBackup()
        val prepared = prepare(backup)
        assertThrows(IOException::class.java) {
            prepared.apply(skipDuplicates = true, merge = false) { }
        }
        prepared.dispose()
        assertEquals(2, library.load().size)
    }

    @Test
    fun wrongPasswordRestoresNothing() {
        val backup = exportBackup()
        assertThrows(IOException::class.java) {
            prepare(backup, "not-the-password")
        }
        assertEquals(2, library.load().size)
    }

    @Test
    fun tamperedHeaderIsRejected() {
        val backup = exportBackup()
        val bytes = backup.readBytes()
        // Flip the first hex digit of the public key inside the signed header.
        val needle = "\"publicKey\":\"".toByteArray()
        var index = -1
        var i = 0
        while (i <= bytes.size - needle.size) {
            var matched = true
            for (j in needle.indices) if (bytes[i + j] != needle[j]) { matched = false; break }
            if (matched) { index = i + needle.size; break }
            i++
        }
        assertTrue(index > 0)
        bytes[index] = if (bytes[index] == 'a'.code.toByte()) 'b'.code.toByte() else 'a'.code.toByte()
        val tampered = File(app.cacheDir, "backup-test-tampered.wavebk2").apply { writeBytes(bytes) }
        assertThrows(Exception::class.java) { prepare(tampered) }
    }
}
