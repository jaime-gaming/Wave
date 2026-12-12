package io.github.jaimegaming.wave.sync

import java.math.BigInteger
import java.security.AlgorithmParameters
import java.security.KeyFactory
import java.security.KeyPair
import java.security.spec.ECFieldFp
import java.security.spec.ECGenParameterSpec
import java.security.spec.ECParameterSpec
import java.security.spec.ECPoint
import java.security.spec.ECPrivateKeySpec
import java.security.spec.ECPublicKeySpec
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Fixed cross-platform conformance vector for wave-sync-v2.
 *
 * The scalars, nonces, expected shared secret, safety code, session key and
 * ciphertext were produced once with WebCrypto and are pinned here unchanged.
 * The web suite pins them in `src/sync/conformance.test.ts`; the iOS suite in
 * `WaveConformanceTests.swift`. If this test fails after a protocol change,
 * the change is not wire-compatible — do not "fix" the vector.
 */
class WaveConformanceTest {
    private val scalarA = "51c140993a112b92ac9ea713d835be335ac0ac8fdc02bf8376a3a2b56cd175dc"
    private val scalarB = "5a245a7b653c36c547de74fc60d97eefa7e47201aa96e36d9d95d273305c7c44"
    private val pubA = "04d233196310fbec0353260cb313a78a5aaea3a0141b6902350a9d965824bf5b85f4b8464289f81f486baf0ebe0aff46cc446c2fa79a78fc42452d9dfbe27fb641"
    private val pubB = "048177a84dbb11c965f018d4246998f93c22e4a2d805dd594bb99297e2d5a0973e5ef1b39ff7eb8a4c4a4a7dd2dd5c6be158d76a5f264fd639c7d89e0405b9a014"
    private val expectedSas = "349675"
    private val expectedSessionKey = "dfe0096e3384367ac748bb6a8630be8b569e42986e30fd6120cc2cf08c89d0c0"
    private val ivHex = "a0a1a2a3a4a5a6a7a8a9aaab"
    private val ciphertextBase64 = "ROrXp0Bq6TJ/GxTVaGDyqY6CBfyMXeYewzGxiN81Mw=="
    private val plaintext = "hello from wave"
    private val context = "host:1"

    private fun hexToBytes(hex: String) = ByteArray(hex.length / 2) { index ->
        hex.substring(index * 2, index * 2 + 2).toInt(16).toByte()
    }

    private fun bytesToHex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

    private fun params(): ECParameterSpec {
        val parameters = AlgorithmParameters.getInstance("EC")
        parameters.init(ECGenParameterSpec("secp256r1"))
        return parameters.getParameterSpec(ECParameterSpec::class.java)
    }

    private fun pointOf(pub: String): ECPoint {
        val bytes = hexToBytes(pub)
        require(bytes.size == 65 && bytes[0].toInt() == 4)
        return ECPoint(BigInteger(1, bytes.copyOfRange(1, 33)), BigInteger(1, bytes.copyOfRange(33, 65)))
    }

    private fun identityFromScalar(scalarHex: String, pubHex: String): KeyPair {
        val spec = params()
        val factory = KeyFactory.getInstance("EC")
        val publicKey = factory.generatePublic(ECPublicKeySpec(pointOf(pubHex), spec))
        val privateKey = factory.generatePrivate(ECPrivateKeySpec(BigInteger(scalarHex, 16), spec))
        return KeyPair(publicKey, privateKey)
    }

    @Test fun publicKeysRoundTripFromFixedScalars() {
        assertArrayEquals(hexToBytes(pubA), PairingCrypto.publicBytes(identityFromScalar(scalarA, pubA)))
        assertArrayEquals(hexToBytes(pubB), PairingCrypto.publicBytes(identityFromScalar(scalarB, pubB)))
    }

    @Test fun derivesTheExpectedSessionKey() {
        val nonceA = ByteArray(16) { 1 }
        val nonceB = ByteArray(16) { 2 }
        val keyA = PairingCrypto.derive(identityFromScalar(scalarA, pubA), hexToBytes(pubB), nonceA, nonceB)
        val keyB = PairingCrypto.derive(identityFromScalar(scalarB, pubB), hexToBytes(pubA), nonceB, nonceA)
        assertEquals(expectedSessionKey, bytesToHex(keyA.encoded))
        assertEquals(expectedSessionKey, bytesToHex(keyB.encoded))
    }

    @Test fun computesTheWebSafetyCode() {
        assertEquals(expectedSas, pairingSafetyCode(hexToBytes(pubA), hexToBytes(pubB)))
        assertEquals(expectedSas, pairingSafetyCode(hexToBytes(pubB), hexToBytes(pubA)))
    }

    @Test fun opensTheReferenceCiphertext() {
        val nonceA = ByteArray(16) { 1 }
        val nonceB = ByteArray(16) { 2 }
        val frameData = java.util.Base64.getDecoder().decode(ciphertextBase64)
        val frame = PairingCrypto.Sealed(hexToBytes(ivHex), frameData)
        val keyA = PairingCrypto.derive(identityFromScalar(scalarA, pubA), hexToBytes(pubB), nonceA, nonceB)
        val keyB = PairingCrypto.derive(identityFromScalar(scalarB, pubB), hexToBytes(pubA), nonceB, nonceA)
        assertEquals(plaintext, PairingCrypto.open(keyA, frame, context)?.toString(Charsets.UTF_8))
        assertEquals(plaintext, PairingCrypto.open(keyB, frame, context)?.toString(Charsets.UTF_8))
        assertNull(PairingCrypto.open(keyA, frame, "guest:1"))
    }
}
