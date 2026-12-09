package io.github.jaimegaming.wave.sync

import java.security.KeyFactory
import java.security.KeyPair
import java.security.spec.PKCS8EncodedKeySpec
import java.util.Base64
import org.junit.Assert.*
import org.junit.Test

class PairingCryptoTest {
    private fun bytes(s: String) = Base64.getDecoder().decode(s)
    @Test fun opensWebCryptoVectorAndRejectsChanges() {
        val privateKey = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(bytes("MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgu4/PO2wvxdlnF2p3wMU5Y7BpW39BOLtlaAvu0tDZwGKhRANCAASzUw64Ksny/GT05ABPpvfKEyLqiMrwnkG0SMDb3nej4VKYpqVDk45wvsQgTXAwj+TwDPAaeAoA0uh+M3KPgGY5")))
        // The peer key in this test is derived by the second end through its own identity.
        val second = KeyFactory.getInstance("EC").generatePrivate(PKCS8EncodedKeySpec(bytes("MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgPh7XY+qYBCM7sZxHckK/She/lZD/rRgNGZ86EFbAqy6hRANCAASDbaGQFJGDOpQ0jhRdK4I18piQ5+a7oJ6y3jgvQQzMvxT95Go7J52iWHTr/dX0pwIaamw8LFs2II7teOxeiBpO")))
        val generator = PairingCrypto.generateIdentity()
        // Reconstruct the public keys using X.509 SubjectPublicKeyInfo for the P-256 curve.
        val prefix = bytes("MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgA=")
        val factory = KeyFactory.getInstance("EC")
        val publicA = factory.generatePublic(java.security.spec.X509EncodedKeySpec(prefix + bytes("BLNTDrgqyfL8ZPTkAE+m98oTIuqIyvCeQbRIwNved6PhUpimpUOTjnC+xCBNcDCP5PAM8Bp4CgDS6H4zco+AZjk=")))
        val publicB = factory.generatePublic(java.security.spec.X509EncodedKeySpec(prefix + bytes("BINtoZAUkYM6lDSOFF0rgjXymJDn5rugnrLeOC9BDMy/FP3kajsnnaJYdOv91fSnAhpqbDwsWzYgju147F6IGk4=")))
        val a = KeyPair(publicA, privateKey); val b = KeyPair(publicB, second)
        val ka = PairingCrypto.derive(a, bytes("BINtoZAUkYM6lDSOFF0rgjXymJDn5rugnrLeOC9BDMy/FP3kajsnnaJYdOv91fSnAhpqbDwsWzYgju147F6IGk4="), ByteArray(16) { 1 }, ByteArray(16) { 2 })
        val kb = PairingCrypto.derive(b, bytes("BLNTDrgqyfL8ZPTkAE+m98oTIuqIyvCeQbRIwNved6PhUpimpUOTjnC+xCBNcDCP5PAM8Bp4CgDS6H4zco+AZjk="), ByteArray(16) { 2 }, ByteArray(16) { 1 })
        val vector = PairingCrypto.Sealed(bytes("AwMDAwMDAwMDAwMD"), bytes("oZpKXKf9xqAMW30trLRsj88VeKk680aiPl0UoNrJ"))
        assertEquals("hello from web", PairingCrypto.open(ka, vector, "host:1")?.toString(Charsets.UTF_8))
        assertEquals("hello from web", PairingCrypto.open(kb, vector, "host:1")?.toString(Charsets.UTF_8))
        assertNull(PairingCrypto.open(kb, vector, "guest:1"))
        val damaged = vector.data.clone(); damaged[0] = (damaged[0].toInt() xor 1).toByte()
        assertNull(PairingCrypto.open(kb, vector.copy(data = damaged), "host:1"))
        val message = PairingCrypto.seal(ka, "hello android".toByteArray(), "guest:1")
        assertEquals("hello android", PairingCrypto.open(kb, message, "guest:1")?.toString(Charsets.UTF_8))
        assertNotEquals(0, PairingCrypto.publicBytes(generator).size)
    }
    @Test fun rejectsInvalidPeerPointsAndNonces() {
        val a = PairingCrypto.generateIdentity(); val b = PairingCrypto.generateIdentity()
        assertThrows(IllegalArgumentException::class.java) { PairingCrypto.derive(a, byteArrayOf(4) + ByteArray(64), ByteArray(16), ByteArray(16)) }
        assertThrows(IllegalArgumentException::class.java) { PairingCrypto.derive(a, PairingCrypto.publicBytes(b), ByteArray(15), ByteArray(16)) }
        assertThrows(IllegalArgumentException::class.java) { PairingCrypto.derive(a, PairingCrypto.publicBytes(a), ByteArray(16), ByteArray(16)) }
    }
}
