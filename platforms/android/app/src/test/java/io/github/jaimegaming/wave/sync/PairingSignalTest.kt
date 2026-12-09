package io.github.jaimegaming.wave.sync

import java.util.Base64
import java.util.zip.Deflater
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PairingSignalTest {
    @Test fun readsPlainAndCompressedSignals() {
        val json = "{\"mode\":\"offer\"}"
        val source = json.toByteArray()
        val encoder = Base64.getUrlEncoder().withoutPadding()
        assertEquals(json, decodePairingSignal("wave1.p." + encoder.encodeToString(source)))
        val deflater = Deflater()
        deflater.setInput(source); deflater.finish()
        val buffer = ByteArray(512)
        val count = deflater.deflate(buffer); deflater.end()
        assertEquals(json, decodePairingSignal("wave1.d." + encoder.encodeToString(buffer.copyOf(count))))
    }
    @Test fun rejectsInvalidAndExcessiveSignals() {
        assertNull(decodePairingSignal("wave1.p.@@@"))
        assertNull(decodePairingSignal("wave1.x.YQ"))
        assertNull(decodePairingSignal("wave1.d.YQ"))
        assertNull(decodePairingSignal("wave1.p." + "A".repeat(24000)))
    }
}
