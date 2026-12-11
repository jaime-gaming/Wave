package io.github.jaimegaming.wave.sync

/**
 * The transport contract the v2 pairing session runs on. `WaveRtcTransport` is
 * the production implementation (non-trickle ICE, STUN-only); unit tests use a
 * fake pair of ends. Nothing here trusts anything it receives, including STUN.
 */
internal sealed interface LinkTransportState {
    data object Idle : LinkTransportState
    data object Gathering : LinkTransportState
    data object Waiting : LinkTransportState
    data object Connecting : LinkTransportState
    data object Open : LinkTransportState
    data object Closed : LinkTransportState
}

internal interface WaveLinkTransport {
    val state: LinkTransportState

    /** Non-trickle: creates the data channel and offer, waits for gathering, returns the encoded code. */
    suspend fun localCode(): String

    /** Guest: apply a host code and return the reply to carry back. Host: accept the guest's reply (returns null). */
    suspend fun acceptCode(code: String): String?

    /** Blocks until the channel is open and the buffered amount drops below the low threshold. */
    suspend fun send(payload: String)

    var onMessage: ((String) -> Unit)?
    var onState: ((LinkTransportState) -> Unit)?

    fun close()
}

internal const val STUN_GOOGLE = "stun:stun.l.google.com:19302"
internal const val STUN_CLOUDFLARE = "stun:stun.cloudflare.com:3478"
internal const val GATHER_TIMEOUT_MS = 8_000L
internal const val GATHER_QUIET_MS = 1_200L
internal const val BUFFERED_LOW_BYTES = 256L * 1024
internal const val BUFFERED_HIGH_BYTES = 512L * 1024
internal const val BUFFERED_LOW_WAIT_MS = 30_000L

/** Builds the signal envelope both directions share with the web client. */
internal fun wireJson(mode: String, type: String, sdp: String): String =
    SyncJson.write(linkedMapOf(
        "description" to linkedMapOf("type" to type, "sdp" to sdp),
        "candidates" to emptyList<Any?>(),
        "mode" to mode,
    ))

/** Validates a decoded signal envelope. Returns (mode, sdp) or throws IllegalArgumentException. */
internal fun readWire(decoded: Any?): Pair<String, String> {
    val wire = decoded as? Map<*, *> ?: throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    val mode = wire["mode"] as? String ?: throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    if (mode != "offer" && mode != "answer") throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    val description = wire["description"] as? Map<*, *> ?: throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    if (description["type"] as? String != mode) throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    val sdp = description["sdp"] as? String ?: throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    val candidates = wire["candidates"]
    if (candidates !is List<*> || candidates.size > 256) throw IllegalArgumentException("Invalid connection code. Ask the other device for a new one.")
    return mode to sdp
}
