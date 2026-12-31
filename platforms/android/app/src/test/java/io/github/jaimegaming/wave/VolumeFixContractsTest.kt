package io.github.jaimegaming.wave

import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.math.PI
import kotlin.math.sin

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VolumeFixContractsTest {
    private fun song(id: String, path: String) =
        Song(id, "Song $id", "Artist", "Album", "$id.mp3", path)

    private fun sine(amplitude: Double, seconds: Double = 4.0, sampleRate: Double = 44100.0): List<FloatArray> {
        val frames = (seconds * sampleRate).toInt()
        return listOf(
            FloatArray(frames) { i -> (amplitude * sin(2.0 * PI * 1000.0 * i / sampleRate)).toFloat() }
        )
    }

    @Test
    fun measuredFixSurvivesTheLibraryRoundTrip() {
        val app = ApplicationProvider.getApplicationContext<WaveApplication>()
        val library = Library(app)
        library.save(emptyList())
        val fix = VolumeFix(
            gain = 2.5,
            rmsDb = -28.4,
            peakDb = -12.1,
            lufs = -22.6,
            applied = true,
            limiterAssisted = true,
            action = "boost",
            algorithmVersion = VOLUME_FIX_VERSION,
            measuredAt = 1_758_460_000_000L,
        )
        try {
            library.save(listOf(song("measured", "/tmp/measured.mp3").copy(volumeFix = fix)))
            val restored = library.load().single()
            assertEquals(fix, restored.volumeFix)
        } finally {
            library.save(emptyList())
        }
    }

    @Test
    fun aSongWithoutAFixKeepsNone() {
        val app = ApplicationProvider.getApplicationContext<WaveApplication>()
        val library = Library(app)
        try {
            library.save(listOf(song("plain", "/tmp/plain.mp3")))
            assertNull(library.load().single().volumeFix)
        } finally {
            library.save(emptyList())
        }
    }

    @Test
    fun quietRecordingsAreBoostedTowardTheTarget() {
        val fix = volumeCorrection(sine(amplitude = 0.01), 44100.0)
        assertEquals("boost", fix.action)
        assertTrue(fix.applied)
        assertTrue(fix.gain > 1.0)
        assertEquals(VOLUME_FIX_VERSION, fix.algorithmVersion)
    }

    @Test
    fun balancedRecordingsAreLeftAlone() {
        val fix = volumeCorrection(sine(amplitude = 0.43), 44100.0)
        assertEquals("balanced", fix.action)
        assertTrue(!fix.applied)
        assertEquals(1.0, fix.gain, 0.0)
    }

    @Test
    fun hotRecordingsAreTrimmed() {
        val fix = volumeCorrection(sine(amplitude = 0.99), 44100.0)
        assertEquals("trim", fix.action)
        assertTrue(fix.applied)
        assertTrue(fix.gain < 1.0)
    }

    @Test(expected = IllegalStateException::class)
    fun silenceIsRejected() {
        volumeCorrection(sine(amplitude = 0.0), 44100.0)
    }

    private fun joined(amplitudeFirst: Double, amplitudeSecond: Double, seconds: Double = 4.0, sampleRate: Double = 44100.0): List<FloatArray> {
        val frames = (seconds * sampleRate / 2).toInt()
        val first = FloatArray(frames) { i -> (amplitudeFirst * sin(2.0 * PI * 1000.0 * i / sampleRate)).toFloat() }
        val second = FloatArray(frames) { i -> (amplitudeSecond * sin(2.0 * PI * 1000.0 * i / sampleRate)).toFloat() }
        return listOf(first + second)
    }

    @Test
    fun aSongWithAQuietPartGetsPerSectionGains() {
        val fix = volumeCorrection(joined(0.42, 0.02), 44100.0)
        val sections = fix.sections
        assertNotNull(sections)
        val boosted = sections!!.filter { it.gain > 1.2 }
        assertTrue(boosted.isNotEmpty())
        assertTrue(boosted.all { it.start >= 0.6 })
        val tiles = sections.zipWithNext().all { (a, b) -> kotlin.math.abs(a.end - b.start) < 1e-9 }
        assertTrue(tiles)
    }

    @Test
    fun aUniformRecordingCarriesNoSections() {
        val fix = volumeCorrection(sine(amplitude = 0.42), 44100.0)
        assertTrue(fix.sections == null || fix.sections.isEmpty())
    }

    @Test
    fun measuredFixWithSectionsSurvivesTheLibraryRoundTrip() {
        val app = ApplicationProvider.getApplicationContext<WaveApplication>()
        val library = Library(app)
        library.save(emptyList())
        val fix = VolumeFix(
            gain = 2.5,
            rmsDb = -28.4,
            peakDb = -12.1,
            lufs = -22.6,
            applied = true,
            limiterAssisted = true,
            action = "boost",
            algorithmVersion = VOLUME_FIX_VERSION,
            measuredAt = 1_758_460_000_000L,
            sections = listOf(VolumeFixSection(0.0, 2.0, 2.5), VolumeFixSection(2.0, 4.0, 1.0)),
        )
        try {
            library.save(listOf(song("measured-sections", "/tmp/measured-sections.mp3").copy(volumeFix = fix)))
            val restored = library.load().single()
            assertEquals(fix, restored.volumeFix)
        } finally {
            library.save(emptyList())
        }
    }
}
