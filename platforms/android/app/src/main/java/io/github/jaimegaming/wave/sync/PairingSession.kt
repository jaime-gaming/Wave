package io.github.jaimegaming.wave.sync

import java.security.SecureRandom
import java.util.Base64

/** Bounded, strict JSON codec for the flat frames used by the v2 pairing session. */
internal object SyncJson {
    const val MAX_INPUT_CHARS = 140_512
    const val MAX_DEPTH = 16

    fun parse(input: String): Any? {
        if (input.length > MAX_INPUT_CHARS) jsonError("JSON input exceeds the frame limit")
        return JsonReader(input).parse()
    }

    private fun escape(value: String): String = buildString(value.length + 16) {
        append('"')
        for (ch in value) {
            when (ch) {
                '"' -> append("\\\""); '\\' -> append("\\\\"); '\b' -> append("\\b")
                '\u000C' -> append("\\f"); '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
                else -> if (ch.code < 0x20) append(String.format("\\u%04x", ch.code)) else append(ch)
            }
        }
        append('"')
    }

    fun write(value: Any?): String = when (value) {
        null -> "null"
        is String -> escape(value)
        is Boolean -> value.toString()
        is Int, is Long, is Double -> value.toString()
        is Map<*, *> -> value.entries.joinToString(",", "{", "}") { (k, v) -> escape(k.toString()) + ":" + write(v) }
        is List<*> -> value.joinToString(",", "[", "]") { write(it) }
        else -> jsonError("Cannot encode ${value::class}")
    }
}

private fun jsonError(message: String): Nothing = throw IllegalArgumentException(message)

private class JsonReader(private val input: String) {
    private var index = 0

    fun parse(): Any? {
        val result = parseValue(0)
        skipWs()
        if (index != input.length) jsonError("Trailing data at $index")
        return result
    }

    private fun peek(): Char = if (index < input.length) input[index] else '\u0000'

    private fun skipWs() { while (index < input.length && input[index] in " \t\r\n") index++ }

    private fun expect(match: Char) { skipWs(); if (peek() != match) jsonError("Expected '$match' at $index"); index++ }

    private fun literal(word: String) { if (!input.startsWith(word, index)) jsonError("Invalid literal at $index"); index += word.length }

    private fun parseValue(depth: Int): Any? {
        if (depth > SyncJson.MAX_DEPTH) jsonError("JSON nesting too deep")
        skipWs()
        return when (peek()) {
            '{' -> parseObject(depth)
            '[' -> parseArray(depth)
            '"' -> parseString()
            't' -> { literal("true"); true }
            'f' -> { literal("false"); false }
            'n' -> { literal("null"); null }
            '-', in '0'..'9' -> parseNumber()
            else -> jsonError("Unexpected character '${peek()}' at $index")
        }
    }

    private fun parseString(): String {
        if (input[index] != '"') jsonError("Expected string at $index")
        index++
        val out = StringBuilder()
        while (true) {
            if (index >= input.length) jsonError("Unterminated string")
            val ch = input[index++]
            when (ch) {
                '"' -> return out.toString()
                '\\' -> {
                    if (index >= input.length) jsonError("Unterminated escape")
                    when (val esc = input[index++]) {
                        '"' -> out.append('"'); '\\' -> out.append('\\'); '/' -> out.append('/')
                        'b' -> out.append('\b'); 'f' -> out.append('\u000C'); 'n' -> out.append('\n')
                        'r' -> out.append('\r'); 't' -> out.append('\t')
                        'u' -> {
                            if (index + 4 > input.length) jsonError("Bad \\u escape")
                            val hex = input.substring(index, index + 4); index += 4
                            val code = hex.toIntOrNull(16) ?: jsonError("Bad \\u escape")
                            if (code in 0xD800..0xDBFF && index + 6 <= input.length && input[index] == '\\' && input[index + 1] == 'u') {
                                val low = input.substring(index + 2, index + 6).toIntOrNull(16) ?: jsonError("Bad low surrogate")
                                if (low !in 0xDC00..0xDFFF) jsonError("Lone surrogate")
                                out.append(Character.toChars(((code - 0xD800) shl 10) + (low - 0xDC00) + 0x10000))
                                index += 6
                            } else out.append(Character.toChars(code))
                        }
                        else -> jsonError("Unknown escape '\\$esc'")
                    }
                }
                else -> { if (ch.code < 0x20) jsonError("Unescaped control character in string"); out.append(ch) }
            }
        }
    }

    private fun parseObject(depth: Int): Map<String, Any?> {
        expect('{')
        val map = LinkedHashMap<String, Any?>()
        skipWs(); if (peek() == '}') { index++; return map }
        while (true) {
            skipWs(); if (peek() != '"') jsonError("Expected object key at $index")
            val key = parseString()
            expect(':')
            map[key] = parseValue(depth + 1)
            skipWs()
            when (peek()) { ',' -> { index++; continue }; '}' -> { index++; return map }; else -> jsonError("Expected ',' or '}' at $index") }
        }
    }

    private fun parseArray(depth: Int): List<Any?> {
        expect('[')
        val list = ArrayList<Any?>()
        skipWs(); if (peek() == ']') { index++; return list }
        while (true) {
            list.add(parseValue(depth + 1))
            skipWs()
            when (peek()) { ',' -> { index++; continue }; ']' -> { index++; return list }; else -> jsonError("Expected ',' or ']' at $index") }
        }
    }

    private fun parseNumber(): Double {
        val start = index
        if (peek() == '-') index++
        while (index < input.length && input[index] in "0123456789") index++
        if (peek() == '.') { index++; while (index < input.length && input[index] in "0123456789") index++ }
        if (peek() == 'e' || peek() == 'E') { index++; if (peek() == '-' || peek() == '+') index++; while (index < input.length && input[index] in "0123456789") index++ }
        val raw = input.substring(start, index)
        return raw.toDoubleOrNull() ?: jsonError("Invalid number at $start")
    }
}

internal const val SYNC_PROTOCOL_VERSION = 2
internal const val MAX_SEALED_BYTES = 140_000
internal const val MAX_SEQUENCE_GAP = 10_000
internal const val PAIRING_TTL_MS = 120_000L

internal enum class PairingState { IDLE, INVITING, AWAITING_CONFIRMATION, PAIRED, FAILED, CLOSED }
internal enum class PairingFailure { TIMEOUT, REJECTED, UNSUPPORTED_VERSION, SELF, AUTHENTICATION, REPLAY, PROTOCOL }

internal data class WaveDeviceInfo(
    val deviceId: String,
    val name: String,
    val platform: String,
    val protocolVersion: Int,
)

internal data class PairingIdentity(val deviceId: String, val keyPair: java.security.KeyPair)

private val ID_PATTERN = Regex("^[A-Za-z0-9_-]{1,72}$")
private val NONCE_PATTERN = Regex("^[A-Za-z0-9_-]{22}$")
private val PLATFORMS = setOf("web", "android", "ios", "windows")

private fun base64UrlEncode(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)

/** Base64url of the raw key: the fingerprint used to recognise a remembered device. */
internal fun waveFingerprint(publicKey: ByteArray): String = base64UrlEncode(publicKey)
private fun base64UrlDecode(value: String): ByteArray? = try {
    Base64.getUrlDecoder().decode(value)
} catch (_: IllegalArgumentException) { null }

// Sealed envelopes carry standard (not URL-safe) base64, like the web client.
private fun base64Decode(value: String): ByteArray? = try {
    Base64.getDecoder().decode(value)
} catch (_: IllegalArgumentException) { null }
private fun base64Encode(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)

/**
 * States of one v2 pairing handshake. Transport-agnostic: the caller delivers
 * incoming frames to [receive] and transmits outgoing frames through [send].
 * Mirrors src/sync/session.ts; the cryptography comes from [PairingCrypto].
 */
internal class PairingSession(
    val role: String,
    private val identity: PairingIdentity,
    private val deviceName: String,
    private val platform: String,
    private val send: (String) -> Unit,
    private val onState: (PairingState, PairingFailure?) -> Unit = { _, _ -> },
    private val onSas: (String) -> Unit = {},
    private val now: () -> Long = { System.currentTimeMillis() },
    private val ttlMs: Long = PAIRING_TTL_MS,
) {
    var state: PairingState = PairingState.IDLE; private set
    var failure: PairingFailure? = null; private set
    var sas: String? = null; private set
    var peer: WaveDeviceInfo? = null; private set
    /** Raw 65-byte peer key after a hello was verified; cleared on failure/close. */
    var peerPublicKey: ByteArray? = null; private set

    private val random = SecureRandom()
    private val nonce = ByteArray(16).also(random::nextBytes)
    private var sessionKey: javax.crypto.spec.SecretKeySpec? = null
    private var startedAt: Long = 0
    private var localConfirmed = false
    private var peerConfirmed = false
    private var sendSequence = 0L
    private var receiveSequence = 0L
    private var wantsConfirm = false

    val device: WaveDeviceInfo
        get() = WaveDeviceInfo(identity.deviceId, deviceName.trim().take(64).ifEmpty { "Wave device" }, platform, SYNC_PROTOCOL_VERSION)

    fun start() {
        if (state != PairingState.IDLE) return
        startedAt = now()
        setState(PairingState.INVITING, null)
        sendRaw(SyncJson.write(linkedMapOf(
            "v" to SYNC_PROTOCOL_VERSION,
            "type" to "hello",
            "deviceId" to device.deviceId,
            "name" to device.name,
            "platform" to device.platform,
            "protocolVersion" to device.protocolVersion,
            "publicKey" to base64UrlEncode(PairingCrypto.publicBytes(identity.keyPair)),
            "nonce" to base64UrlEncode(nonce),
        )))
    }

    fun confirm() {
        if (state == PairingState.INVITING) { wantsConfirm = true; return }
        if (state != PairingState.AWAITING_CONFIRMATION || sas == null || localConfirmed) return
        val code = sas
        localConfirmed = true
        sendSecure(SyncJson.write(mapOf("type" to "pair-confirm", "sas" to code)))
        maybeFinishPairing()
    }

    fun reject(reason: String = "User declined the pairing") {
        if (state == PairingState.PAIRED || state == PairingState.FAILED || state == PairingState.CLOSED) return
        sendRaw(SyncJson.write(mapOf("v" to SYNC_PROTOCOL_VERSION, "type" to "pair-reject", "reason" to reason.take(200))))
        fail(PairingFailure.REJECTED)
    }

    fun tick(time: Long = now()) {
        if (state != PairingState.INVITING && state != PairingState.AWAITING_CONFIRMATION) return
        if (time - startedAt > ttlMs) fail(PairingFailure.TIMEOUT)
    }

    fun close() {
        if (state == PairingState.CLOSED) return
        sessionKey = null
        peerPublicKey = null
        setState(PairingState.CLOSED, null)
    }

    /** Send a sealed application frame. Only valid once paired. */
    fun sendFrame(frameJson: String) {
        check(state == PairingState.PAIRED && sessionKey != null) { "Devices are not paired." }
        sendSecure(frameJson)
    }

    /** Deliver one incoming frame (plaintext or sealed envelope). */
    fun receive(raw: String) {
        if (state == PairingState.IDLE) start()
        if (raw.length > MAX_SEALED_BYTES + 512) { fail(PairingFailure.PROTOCOL); return }
        val parsed = try { SyncJson.parse(raw) } catch (_: IllegalArgumentException) { fail(PairingFailure.PROTOCOL); return }
        if (parsed !is Map<*, *>) { fail(PairingFailure.PROTOCOL); return }
        @Suppress("UNCHECKED_CAST")
        val envelope = parsed as Map<String, Any?>
        if (envelope["type"] == "sealed") { receiveSealed(envelope); return }
        when (envelope["type"]) {
            "hello" -> receiveHello(envelope)
            "pair-reject" -> { if (state == PairingState.PAIRED || state == PairingState.FAILED) return; fail(PairingFailure.REJECTED) }
            "error" -> if (envelope["code"] == "unsupported-version") fail(PairingFailure.UNSUPPORTED_VERSION)
            else -> fail(PairingFailure.PROTOCOL)
        }
    }

    private fun receiveHello(frame: Map<String, Any?>) {
        if (state != PairingState.INVITING) { fail(PairingFailure.PROTOCOL); return }
        if (frame["v"] != SYNC_PROTOCOL_VERSION.toDouble() && frame["v"] != SYNC_PROTOCOL_VERSION.toLong() && frame["v"] != SYNC_PROTOCOL_VERSION) { fail(PairingFailure.UNSUPPORTED_VERSION); return }
        val deviceId = frame["deviceId"] as? String
        val name = frame["name"] as? String
        val platformValue = frame["platform"] as? String
        val versionNumber = (frame["protocolVersion"] as? Number)?.toLong()
        if (deviceId == null || !ID_PATTERN.matches(deviceId)) { fail(PairingFailure.PROTOCOL); return }
        if (name == null || name.length > 64) { fail(PairingFailure.PROTOCOL); return }
        if (platformValue == null || platformValue !in PLATFORMS) { fail(PairingFailure.PROTOCOL); return }
        if (versionNumber == null || versionNumber < 0 || versionNumber > 1000) { fail(PairingFailure.PROTOCOL); return }
        if (deviceId == identity.deviceId) { fail(PairingFailure.SELF); return }
        if (versionNumber != SYNC_PROTOCOL_VERSION.toLong()) { fail(PairingFailure.UNSUPPORTED_VERSION); return }
        val publicKey = (frame["publicKey"] as? String)?.let(::base64UrlDecode)
        if (publicKey == null || publicKey.size != 65 || publicKey[0] != 4.toByte()) { fail(PairingFailure.PROTOCOL); return }
        val peerNonce = (frame["nonce"] as? String)?.let { if (NONCE_PATTERN.matches(it)) base64UrlDecode(it) else null }
        if (peerNonce == null || peerNonce.size != 16) { fail(PairingFailure.PROTOCOL); return }
        val key = try {
            PairingCrypto.derive(identity.keyPair, publicKey, nonce, peerNonce)
        } catch (_: IllegalArgumentException) { fail(PairingFailure.PROTOCOL); return }
        if (state != PairingState.INVITING) return
        sessionKey = key
        peer = WaveDeviceInfo(deviceId, name.trim().ifEmpty { "Wave device" }, platformValue, versionNumber.toInt())
        peerPublicKey = publicKey.copyOf()
        val code = pairingSafetyCode(PairingCrypto.publicBytes(identity.keyPair), publicKey)
        sas = code
        setState(PairingState.AWAITING_CONFIRMATION, null)
        onSas(code)
        if (wantsConfirm) { wantsConfirm = false; confirm() }
    }

    private fun receiveConfirm(code: String) {
        val expected = sas ?: run { fail(PairingFailure.PROTOCOL); return }
        if (state != PairingState.AWAITING_CONFIRMATION) { fail(PairingFailure.PROTOCOL); return }
        if (!constantTimeEquals(code, expected)) { fail(PairingFailure.AUTHENTICATION); return }
        peerConfirmed = true
        maybeFinishPairing()
    }

    private fun maybeFinishPairing() {
        if (state != PairingState.AWAITING_CONFIRMATION || !localConfirmed || !peerConfirmed) return
        setState(PairingState.PAIRED, null)
    }

    private fun receiveSealed(envelope: Map<String, Any?>) {
        if (state != PairingState.AWAITING_CONFIRMATION && state != PairingState.PAIRED) { fail(PairingFailure.PROTOCOL); return }
        val key = sessionKey ?: run { fail(PairingFailure.AUTHENTICATION); return }
        val version = envelope["v"]
        if (version != SYNC_PROTOCOL_VERSION.toDouble() && version != SYNC_PROTOCOL_VERSION && version != SYNC_PROTOCOL_VERSION.toLong()) { fail(PairingFailure.PROTOCOL); return }
        val iv = envelope["iv"] as? String
        val data = envelope["data"] as? String
        if (iv == null || iv.length > 64 || data == null || data.length > MAX_SEALED_BYTES) { fail(PairingFailure.PROTOCOL); return }
        val sequence = (envelope["n"] as? Number)?.toLong()
        if (sequence == null || sequence <= receiveSequence || sequence > receiveSequence + MAX_SEQUENCE_GAP) { fail(PairingFailure.REPLAY); return }
        val peerRole = if (role == "host") "guest" else "host"
        val ivBytes = base64Decode(iv)
        val dataBytes = base64Decode(data)
        if (ivBytes == null || ivBytes.size != 12 || dataBytes == null || dataBytes.size < 16) { fail(PairingFailure.PROTOCOL); return }
        val plaintext = PairingCrypto.open(key, PairingCrypto.Sealed(ivBytes, dataBytes), "$peerRole:$sequence")
        if (plaintext == null) { fail(PairingFailure.AUTHENTICATION); return }
        val decoded = try { SyncJson.parse(String(plaintext, Charsets.UTF_8)) } catch (_: IllegalArgumentException) { fail(PairingFailure.PROTOCOL); return }
        if (decoded !is Map<*, *>) { fail(PairingFailure.PROTOCOL); return }
        @Suppress("UNCHECKED_CAST")
        val frame = decoded as Map<String, Any?>
        receiveSequence = sequence
        if (frame["type"] == "pair-confirm") {
            val code = frame["sas"] as? String
            if (code == null || code.length > 16) { fail(PairingFailure.PROTOCOL); return }
            receiveConfirm(code); return
        }
        if (state != PairingState.PAIRED) { fail(PairingFailure.PROTOCOL); return }
        onFrame(frame)
    }

    /** Application frames arrive here after pairing is complete. */
    var onFrame: (Map<String, Any?>) -> Unit = {}

    private fun sendSecure(plaintextJson: String): Boolean {
        val key = sessionKey ?: run { fail(PairingFailure.PROTOCOL); return false }
        if (state == PairingState.CLOSED || state == PairingState.FAILED) { fail(PairingFailure.PROTOCOL); return false }
        sendSequence += 1
        val sequence = sendSequence
        val sealed = PairingCrypto.seal(key, plaintextJson.toByteArray(Charsets.UTF_8), "$role:$sequence")
        sendRaw(SyncJson.write(linkedMapOf(
            "v" to SYNC_PROTOCOL_VERSION,
            "type" to "sealed",
            "n" to sequence,
            "iv" to base64Encode(sealed.iv),
            "data" to base64Encode(sealed.data),
        )))
        return true
    }

    private fun sendRaw(payload: String): Boolean = try {
        send(payload); true
    } catch (_: Exception) { fail(PairingFailure.PROTOCOL); false }

    private fun fail(reason: PairingFailure) {
        if (state == PairingState.FAILED || state == PairingState.CLOSED) return
        failure = reason
        sessionKey = null
        peerPublicKey = null
        setState(PairingState.FAILED, reason)
    }

    private fun setState(newState: PairingState, reason: PairingFailure?) {
        state = newState
        onState(newState, reason)
    }
}
