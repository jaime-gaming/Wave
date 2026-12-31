package io.github.jaimegaming.wave.sync

import java.util.Base64
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PairingSessionTest {
    private fun identity(id: String) =
        PairingIdentity(id, PairingCrypto.generateIdentity())

    private fun b64u(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

    private inner class Loopback(ttlMs: Long = PAIRING_TTL_MS) {
        val queueH = ArrayDeque<String>()
        val queueG = ArrayDeque<String>()
        val host = PairingSession(
            "host", identity("host-device-1"), "Host phone", "android",
            send = { queueH.add(it) }, ttlMs = ttlMs,
        )
        val guest = PairingSession(
            "guest", identity("guest-device-2"), "Guest tv", "android",
            send = { queueG.add(it) }, ttlMs = ttlMs,
        )

        fun flush() {
            var guard = 0
            while (queueH.isNotEmpty() || queueG.isNotEmpty()) {
                if (++guard > 50) error("handshake did not settle")
                while (queueG.isNotEmpty()) host.receive(queueG.removeFirst())
                while (queueH.isNotEmpty()) guest.receive(queueH.removeFirst())
            }
        }

        fun pairBoth() {
            host.start(); guest.start(); flush()
            host.confirm(); guest.confirm(); flush()
        }
    }

    @Test fun completesV2HandshakeAndExchangesSealedFrames() {
        val loop = Loopback()
        var hostFrame: Map<String, Any?>? = null
        loop.host.onFrame = { hostFrame = it }
        loop.host.start(); loop.guest.start(); loop.flush()
        assertEquals(PairingState.AWAITING_CONFIRMATION, loop.host.state)
        assertEquals(PairingState.AWAITING_CONFIRMATION, loop.guest.state)
        assertNotEquals(null, loop.host.sas)
        assertEquals(loop.host.sas, loop.guest.sas)
        assertEquals(6, loop.host.sas!!.length)
        loop.host.confirm(); loop.guest.confirm(); loop.flush()
        assertEquals(PairingState.PAIRED, loop.host.state)
        assertEquals(PairingState.PAIRED, loop.guest.state)
        loop.guest.sendFrame("{\"type\":\"ping\",\"at\":42}")
        loop.flush()
        assertEquals("ping", hostFrame?.get("type"))
        assertEquals(42.0, hostFrame?.get("at"))
    }

    @Test fun pairingRequiresBothConfirmations() {
        val loop = Loopback()
        loop.host.start(); loop.guest.start(); loop.flush()
        loop.host.confirm(); loop.flush()
        assertEquals(PairingState.AWAITING_CONFIRMATION, loop.host.state)
        assertEquals(PairingState.AWAITING_CONFIRMATION, loop.guest.state)
        loop.guest.confirm(); loop.flush()
        assertEquals(PairingState.PAIRED, loop.host.state)
        assertEquals(PairingState.PAIRED, loop.guest.state)
    }

    @Test fun replayingASealedEnvelopeFailsWithReplay() {
        val loop = Loopback()
        loop.pairBoth()
        loop.guest.sendFrame("{\"type\":\"ping\",\"at\":1}")
        val envelope = loop.queueG.removeFirst()
        loop.host.receive(envelope)
        loop.host.receive(envelope)
        assertEquals(PairingState.FAILED, loop.host.state)
        assertEquals(PairingFailure.REPLAY, loop.host.failure)
    }

    @Test fun tamperedSealedEnvelopeFailsAuthentication() {
        val loop = Loopback()
        loop.pairBoth()
        loop.guest.sendFrame("{\"type\":\"ping\",\"at\":7}")
        val envelope = loop.queueG.removeFirst()
        // Flip the first ciphertext character so the AES-GCM tag no longer verifies.
        // (The ping envelope carries n=2, not n=1, so a fixed-string replace is unsafe.)
        val marker = "\"data\":\""
        val i = envelope.indexOf(marker) + marker.length
        val flipped = if (envelope[i] == 'A') 'B' else 'A'
        val tampered = envelope.substring(0, i) + flipped + envelope.substring(i + 1)
        assertNotEquals(envelope, tampered)
        loop.host.receive(tampered)
        assertEquals(PairingState.FAILED, loop.host.state)
        assertEquals(PairingFailure.AUTHENTICATION, loop.host.failure)
    }

    @Test fun helloFromSelfIsRejected() {
        val host = PairingSession("host", identity("host-device-1"), "Host phone", "android", send = {})
        host.start()
        val ownHello = "{\"v\":2,\"type\":\"hello\",\"deviceId\":\"host-device-1\",\"name\":\"Host phone\",\"platform\":\"android\",\"protocolVersion\":2,\"publicKey\":\"${b64u(PairingCrypto.publicBytes(PairingCrypto.generateIdentity()))}\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}"
        host.receive(ownHello)
        assertEquals(PairingState.FAILED, host.state)
        assertEquals(PairingFailure.SELF, host.failure)
    }

    @Test fun unsupportedVersionIsRejected() {
        val host = PairingSession("host", identity("host-device-1"), "Host phone", "android", send = {})
        host.start()
        host.receive("{\"v\":1,\"type\":\"hello\",\"deviceId\":\"foreign-device-9\",\"name\":\"Old\",\"platform\":\"web\",\"protocolVersion\":1,\"publicKey\":\"BQQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA\",\"nonce\":\"AAAAAAAAAAAAAAAAAAAAAA\"}")
        assertEquals(PairingState.FAILED, host.state)
        assertEquals(PairingFailure.UNSUPPORTED_VERSION, host.failure)
    }

    @Test fun helloFromWebWithValidPointIsAccepted() {
        var sas: String? = null
        val host = PairingSession(
            "host", identity("host-device-1"), "Host phone", "android",
            send = {}, onSas = { sas = it },
        )
        host.start()
        val foreign = PairingCrypto.generateIdentity()
        val hello = "{\"v\":2,\"type\":\"hello\",\"deviceId\":\"web-device-0001\",\"name\":\"Web browser\",\"platform\":\"web\",\"protocolVersion\":2,\"publicKey\":\"${b64u(PairingCrypto.publicBytes(foreign))}\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}"
        host.receive(hello)
        assertEquals(PairingState.AWAITING_CONFIRMATION, host.state)
        assertEquals(6, sas!!.length)
    }

    @Test fun helloWithPointNotOnCurveIsRejected() {
        val host = PairingSession("host", identity("host-device-1"), "Host phone", "android", send = {})
        host.start()
        val invalid = ByteArray(65).also { it[0] = 4 }
        val hello = "{\"v\":2,\"type\":\"hello\",\"deviceId\":\"web-device-0001\",\"name\":\"Web browser\",\"platform\":\"web\",\"protocolVersion\":2,\"publicKey\":\"${b64u(invalid)}\",\"nonce\":\"AQIDBAUGBwgJCgsMDQ4PEA\"}"
        host.receive(hello)
        assertEquals(PairingState.FAILED, host.state)
        assertEquals(PairingFailure.PROTOCOL, host.failure)
    }

    @Test fun expiredHandshakeTimesOut() {
        val loop = Loopback(ttlMs = 1_000)
        loop.host.start()
        loop.host.tick(System.currentTimeMillis() + 2_000)
        assertEquals(PairingState.FAILED, loop.host.state)
        assertEquals(PairingFailure.TIMEOUT, loop.host.failure)
    }

    @Test fun rejectNotifiesThePeer() {
        val loop = Loopback()
        loop.host.start(); loop.guest.start(); loop.flush()
        loop.guest.reject(); loop.flush()
        assertEquals(PairingState.FAILED, loop.host.state)
        assertEquals(PairingFailure.REJECTED, loop.host.failure)
    }

    @Test fun confirmBeforeHelloIsRemembered() {
        val loop = Loopback()
        // Confirm while INVITING (hello sent, peer's hello not yet processed): the
        // confirmation is remembered and applied once both sides reach SAS. A confirm
        // issued before start() arrives at IDLE and is deliberately dropped.
        loop.host.start()
        loop.host.confirm()
        loop.guest.start(); loop.flush()
        loop.guest.confirm(); loop.flush()
        assertEquals(PairingState.PAIRED, loop.host.state)
        assertEquals(PairingState.PAIRED, loop.guest.state)
    }
}
