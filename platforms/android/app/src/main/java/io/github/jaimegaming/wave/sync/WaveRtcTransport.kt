package io.github.jaimegaming.wave.sync

import android.content.Context
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import org.webrtc.DataChannel
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import java.nio.ByteBuffer
import java.util.concurrent.atomic.AtomicBoolean

/**
 * WebRTC data-channel transport for v2 pairing, mirroring src/sync/transport.ts:
 * non-trickle gathering (candidates land inside the SDP), STUN plus the relay's
 * ephemeral TURN grant when one is available, one ordered channel called `wave-sync`. All callbacks arrive on WebRTC's threads and are
 * funnelled into coroutines. Close is idempotent.
 */
internal class WaveRtcTransport(
    private val context: Context,
    private val polite: Boolean,
    private val turn: WaveRelayClient.TurnGrant? = null,
) : WaveLinkTransport {
    override var onMessage: ((String) -> Unit)? = null
    override var onState: ((LinkTransportState) -> Unit)? = null

    @Volatile override var state: LinkTransportState = LinkTransportState.Idle; private set

    private var factory: PeerConnectionFactory? = null
    private var peer: PeerConnection? = null
    private var channel: DataChannel? = null
    private var phase: String = "new" // new | preparing | waiting-answer | answered | complete
    private var acceptedAnswer: String? = null
    private val opened = CompletableDeferred<Unit>()
    private val gathering = CompletableDeferred<Unit>()
    private val closed = AtomicBoolean(false)

    private fun setState(next: LinkTransportState) {
        if (state == LinkTransportState.Closed || state == next) return
        state = next
        onState?.invoke(next)
        if (next == LinkTransportState.Closed && !opened.isCompleted) {
            opened.completeExceptionally(IllegalStateException("The connection closed."))
        }
    }

    private fun ensureFactory(): PeerConnectionFactory {
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(context.applicationContext)
                .setEnableInternalTracer(false)
                .createInitializationOptions(),
        )
        return factory ?: PeerConnectionFactory.builder().createPeerConnectionFactory().also { factory = it }
    }

    private fun createPeer(): PeerConnection {
        val servers = mutableListOf(
            PeerConnection.IceServer.builder(listOf(STUN_GOOGLE, STUN_CLOUDFLARE)).createIceServer(),
        )
        // Ephemeral coturn credentials from the relay; lets the link survive
        // symmetric NATs and two different networks. STUN-only otherwise.
        turn?.let { grant ->
            servers += PeerConnection.IceServer.builder(grant.urls)
                .setUsername(grant.username)
                .setPassword(grant.credential)
                .createIceServer()
        }
        val config = PeerConnection.RTCConfiguration(servers)
        val observer = object : PeerConnection.Observer {
            override fun onSignalingChange(signalingState: PeerConnection.SignalingState) {}
            override fun onIceConnectionChange(connectionState: PeerConnection.IceConnectionState) {
                when (connectionState) {
                    // No renegotiation path exists after pairing, so ICE cannot
                    // restart; a permanent failure closes the session and the
                    // devices pair again.
                    PeerConnection.IceConnectionState.FAILED,
                    PeerConnection.IceConnectionState.CLOSED -> shutdown()
                    PeerConnection.IceConnectionState.CHECKING -> setState(LinkTransportState.Connecting)
                    else -> Unit
                }
            }
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(iceGatheringState: PeerConnection.IceGatheringState) {
                if (iceGatheringState == PeerConnection.IceGatheringState.COMPLETE && !gathering.isCompleted) {
                    gathering.complete(Unit)
                }
            }
            override fun onIceCandidate(candidate: IceCandidate) {}
            override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) {}
            override fun onAddStream(stream: org.webrtc.MediaStream) {}
            override fun onRemoveStream(stream: org.webrtc.MediaStream) {}
            override fun onDataChannel(next: DataChannel) = attach(next)
            override fun onRenegotiationNeeded() {}
            override fun onAddTrack(receiver: org.webrtc.RtpReceiver, streams: Array<org.webrtc.MediaStream>) {}
            override fun onRemoveTrack(receiver: org.webrtc.RtpReceiver) {}
            override fun onConnectionChange(newState: PeerConnection.PeerConnectionState) {}
        }
        return checkNotNull(ensureFactory().createPeerConnection(config, observer)) { "Could not open a connection." }
    }

    private fun attach(next: DataChannel) {
        val existing = channel
        if (state == LinkTransportState.Closed || (existing != null && existing != next)) {
            runCatching { next.close() }
            return
        }
        channel = next
        next.registerObserver(object : DataChannel.Observer {
            override fun onBufferedAmountChange(previousAmount: Long) {}
            override fun onStateChange() {
                when (next.state()) {
                    DataChannel.State.OPEN -> {
                        setState(LinkTransportState.Open)
                        if (!opened.isCompleted) opened.complete(Unit)
                    }
                    DataChannel.State.CLOSED -> shutdown()
                    else -> Unit
                }
            }
            override fun onMessage(buffer: DataChannel.Buffer) {
                if (buffer.binary) return
                val text = Charsets.UTF_8.decode(buffer.data).toString()
                if (text.length > 140_512) return
                onMessage?.invoke(text)
            }
        })
    }

    private fun shutdown() {
        if (!closed.compareAndSet(false, true)) return
        setState(LinkTransportState.Closed)
        runCatching { channel?.close() }
        runCatching { peer?.close() }
        runCatching { peer?.dispose() }
        runCatching { factory?.dispose() }
        factory = null
        if (!opened.isCompleted) opened.completeExceptionally(IllegalStateException("The connection closed."))
    }

    override fun close() = shutdown()

    private fun wireFromLocal(mode: String): String {
        val description = checkNotNull(peer?.localDescription) { "The connection could not be prepared." }
        return wireJson(mode, description.type.canonicalForm(), description.description)
    }

    private suspend fun gatherOrTimeout() {
        val deadline = System.currentTimeMillis() + GATHER_TIMEOUT_MS
        while (System.currentTimeMillis() < deadline) {
            if (gathering.isCompleted) return
            delay(50)
        }
        if (!gathering.isCompleted) gathering.complete(Unit)
    }

    private fun constraints(): MediaConstraints =
        MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "false"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "false"))
        }

    private fun offer(peer: PeerConnection): CompletableDeferred<SessionDescription> {
        val created = CompletableDeferred<SessionDescription>()
        peer.createOffer(object : SdpObserver {
            override fun onCreateSuccess(result: SessionDescription) { created.complete(result) }
            override fun onSetSuccess() {}
            override fun onCreateFailure(error: String?) { created.completeExceptionally(IllegalStateException(error ?: "The connection could not be prepared.")) }
            override fun onSetFailure(error: String?) {}
        }, constraints())
        return created
    }

    private fun answer(peer: PeerConnection): CompletableDeferred<SessionDescription> {
        val created = CompletableDeferred<SessionDescription>()
        peer.createAnswer(object : SdpObserver {
            override fun onCreateSuccess(result: SessionDescription) { created.complete(result) }
            override fun onSetSuccess() {}
            override fun onCreateFailure(error: String?) { created.completeExceptionally(IllegalStateException(error ?: "The connection could not be prepared.")) }
            override fun onSetFailure(error: String?) {}
        }, constraints())
        return created
    }

    private fun setLocal(peer: PeerConnection, description: SessionDescription): CompletableDeferred<Unit> {
        val set = CompletableDeferred<Unit>()
        peer.setLocalDescription(SetObserver(set), description)
        return set
    }

    private fun setRemote(peer: PeerConnection, description: SessionDescription): CompletableDeferred<Unit> {
        val set = CompletableDeferred<Unit>()
        peer.setRemoteDescription(SetObserver(set), description)
        return set
    }

    override suspend fun localCode(): String = withContext(Dispatchers.IO) {
        if (state == LinkTransportState.Closed) throw IllegalStateException("The connection closed.")
        require(!polite) { "This connection has already started. Start again if needed." }
        require(phase == "new") { "This connection has already started. Start again if needed." }
        phase = "preparing"
        try {
            val created = createPeer()
            peer = created
            val init = DataChannel.Init().apply { ordered = true }
            attach(checkNotNull(created.createDataChannel("wave-sync", init)) { "The connection could not be prepared." })
            setState(LinkTransportState.Gathering)
            val offerDescription = offer(created).await()
            setLocal(created, offerDescription).await()
            gatherOrTimeout()
            val code = encodePairingSignal(wireFromLocal("offer")) ?: throw IllegalStateException("That signalling message is too large.")
            phase = "waiting-answer"
            setState(LinkTransportState.Waiting)
            code
        } catch (error: Throwable) {
            shutdown()
            throw error
        }
    }

    override suspend fun acceptCode(code: String): String? = withContext(Dispatchers.IO) {
        if (state == LinkTransportState.Closed) throw IllegalStateException("The connection closed.")
        val decoded = decodePairingSignal(code) ?: throw IllegalArgumentException("That code could not be read.")
        val parsed = runCatching { SyncJson.parse(decoded) }.getOrNull()
        val (mode, sdp) = try {
            readWire(parsed)
        } catch (error: IllegalArgumentException) {
            throw IllegalArgumentException(error.message ?: "Invalid connection code.")
        }
        val remote = SessionDescription(
            if (mode == "offer") SessionDescription.Type.OFFER else SessionDescription.Type.ANSWER,
            sdp,
        )
        when (mode) {
            "offer" -> {
                require(polite) { "This is the first link. Use the reply from the other device instead." }
                require(phase == "new") { "This connection has already started. Start again if needed." }
                phase = "answering"
                setState(LinkTransportState.Connecting)
                try {
                    val created = createPeer()
                    peer = created
                    setRemote(created, remote).await()
                    val answerDescription = answer(created).await()
                    setLocal(created, answerDescription).await()
                    gatherOrTimeout()
                    val reply = encodePairingSignal(wireFromLocal("answer"))
                        ?: throw IllegalStateException("That signalling message is too large.")
                    phase = "answered"
                    setState(LinkTransportState.Waiting)
                    reply
                } catch (error: Throwable) {
                    if (error is IllegalStateException && error.message == "That signalling message is too large.") {
                        shutdown()
                        throw error
                    }
                    shutdown()
                    throw IllegalStateException("The devices could not use this link. Start again on both devices.")
                }
            }
            else -> {
                if (!polite && phase == "complete" && acceptedAnswer == code) return@withContext null
                require(!polite) { "Open the first device where you started, then paste this reply there." }
                require(phase == "waiting-answer") { "Open the first device where you started, then paste this reply there." }
                setState(LinkTransportState.Connecting)
                try {
                    setRemote(checkNotNull(peer), remote).await()
                    acceptedAnswer = code
                    phase = "complete"
                    null
                } catch (error: Throwable) {
                    shutdown()
                    throw IllegalStateException("The devices could not use this link. Start again on both devices.")
                }
            }
        }
    }

    override suspend fun send(payload: String) {
        if (state == LinkTransportState.Closed) throw IllegalStateException("The connection closed.")
        val open = channel
        if (open == null || open.state() != DataChannel.State.OPEN) {
            if (opened.isCompleted) throw IllegalStateException("The connection closed.")
            // Do not suspend forever if the channel never opens and never errors.
            kotlinx.coroutines.withTimeoutOrNull(30_000) { opened.await() }
                ?: throw IllegalStateException("The connection closed.")
        }
        val active = channel ?: throw IllegalStateException("The connection closed.")
        val deadline = System.currentTimeMillis() + BUFFERED_LOW_WAIT_MS
        while (active.bufferedAmount() > BUFFERED_HIGH_BYTES) {
            if (state == LinkTransportState.Closed) throw IllegalStateException("The connection closed.")
            if (System.currentTimeMillis() > deadline)
                throw IllegalStateException("The song could not be sent in time.")
            delay(50)
        }
        if (state == LinkTransportState.Closed) throw IllegalStateException("The connection closed.")
        val bytes = payload.toByteArray(Charsets.UTF_8)
        if (bytes.size > MAX_SEALED_BYTES + 512) throw IllegalStateException("Frame exceeds the transport limit.")
        if (!active.send(DataChannel.Buffer(ByteBuffer.wrap(bytes), false)))
            throw IllegalStateException("The connection closed.")
    }

    private class SetObserver(private val deferred: CompletableDeferred<Unit>) : SdpObserver {
        override fun onSetSuccess() { deferred.complete(Unit) }
        override fun onSetFailure(error: String?) { deferred.completeExceptionally(IllegalStateException(error ?: "The connection could not be prepared.")) }
        override fun onCreateSuccess(result: SessionDescription) {}
        override fun onCreateFailure(error: String?) {}
    }
}
