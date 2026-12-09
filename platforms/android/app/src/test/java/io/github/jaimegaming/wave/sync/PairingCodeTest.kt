package io.github.jaimegaming.wave.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test

class PairingCodeTest {
    @Test fun webCompatibleSafetyCodeIsSymmetric() {
        val first = byteArrayOf(4) + ByteArray(64) { 1 }
        val second = byteArrayOf(4) + ByteArray(64) { 2 }
        assertEquals("156048", pairingSafetyCode(first, second))
        assertEquals("156048", pairingSafetyCode(second, first))
        assertThrows(IllegalArgumentException::class.java) { pairingSafetyCode(first, first) }
        assertThrows(IllegalArgumentException::class.java) { pairingSafetyCode(byteArrayOf(4), second) }
    }
    @Test fun connectionCodesAreStrictAndPreserveLeadingZero() {
        assertEquals("012345", readConnectionCode(" 012 345 "))
        assertEquals("012345", readConnectionCode("012-345"))
        assertNull(readConnectionCode("01234"))
        assertNull(readConnectionCode("https://example.test/#wave-pair-code=012345"))
    }
}
