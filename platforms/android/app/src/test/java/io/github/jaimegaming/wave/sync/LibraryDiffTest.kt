package io.github.jaimegaming.wave.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class LibraryDiffTest {
    private val song = LibraryRevision("song", "a".repeat(64), "b".repeat(64))

    @Test fun newSongsCanBeSentOrReceived() {
        assertEquals(listOf(SyncPlanItem("song", SyncAction.SEND, true, true)), planLibrarySync(emptyList(), listOf(song), emptyList()))
        assertEquals(listOf(SyncPlanItem("song", SyncAction.RECEIVE, true, true)), planLibrarySync(emptyList(), emptyList(), listOf(song)))
    }

    @Test fun changesAndConflictsDoNotLoseData() {
        val edited = song.copy(metadataHash = "c".repeat(64))
        assertEquals(listOf(SyncPlanItem("song", SyncAction.SEND, true, false)), planLibrarySync(listOf(song), listOf(edited), listOf(song)))
        assertEquals(listOf(SyncPlanItem("song", SyncAction.CONFLICT)), planLibrarySync(listOf(song), listOf(edited), listOf(song.copy(fileHash = "d".repeat(64)))))
        assertEquals(listOf(SyncPlanItem("song", SyncAction.CONFLICT)), planLibrarySync(listOf(song), emptyList(), listOf(song)))
        assertEquals(listOf(SyncPlanItem("song", SyncAction.CONFLICT)), planLibrarySync(listOf(song), listOf(song.copy(fileHash = null)), listOf(song)))
    }

    @Test fun rejectsAmbiguousInputs() {
        assertThrows(IllegalArgumentException::class.java) { planLibrarySync(emptyList(), listOf(song, song), emptyList()) }
        assertThrows(IllegalArgumentException::class.java) { planLibrarySync(emptyList(), listOf(song.copy(fileHash = "bad")), emptyList()) }
    }
}
