package io.github.jaimegaming.wave.sync

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import io.github.jaimegaming.wave.Library
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.RandomAccessFile
import java.util.Base64
import java.util.UUID

/**
 * Orchestrates v2 pairing and on-request transfers with a Wave peer. Mirrors
 * src/sync/link.ts: both sides exchange a paginated library index, transfers
 * only happen for explicitly requested tracks, chunks stream from disk, and a
 * received file is stored only after its size and SHA-256 verify.
 *
 * The UI observes [ui]; everything runs on coroutines in the given scope.
 */
internal class WaveSyncEngine(
    private val context: Context,
    private val repository: Library,
    deviceName: String,
    private val scope: CoroutineScope,
    private val onLibraryChanged: () -> Unit = {},
) {
    enum class Phase { Idle, Hosting, Joining, Confirming, Connecting, Paired, Failed }

    data class SyncUi(
        val phase: Phase = Phase.Idle,
        val role: String? = null,
        val linkCode: String = "",
        val shortCode: String = "",
        val replyCode: String = "",
        val awaitingReply: Boolean = false,
        val waitingRelay: Boolean = false,
        val sas: String? = null,
        val sasKnown: Boolean = false,
        val peerName: String? = null,
        val peerPlatform: String? = null,
        val remoteTracks: List<WaveLibraryEntry> = emptyList(),
        val remoteComplete: Boolean = false,
        val selected: Set<String> = emptySet(),
        val requestedAt: Long = 0L,
        val receiving: String? = null,
        val receivingPosition: String = "0 of 0",
        val serving: Int = 0,
        val error: String? = null,
        val remembered: List<WaveRememberedDevice> = emptyList(),
        val rememberedFingerprints: Map<String, String> = emptyMap(),
    )

    var ui by mutableStateOf(SyncUi())
        private set

    private val identityStore = WaveIdentityStore(context)
    private val remembered = WaveRememberedDevices(context)
    private val relay = WaveRelayClient()

    private val sendMutex = Mutex()
    private val frameMutex = Mutex()
    private val serveMutex = Mutex()

    private var transport: WaveRtcTransport? = null
    private var session: PairingSession? = null
    private var relayPoll: Job? = null
    private var tickJob: Job? = null
    private var roomCode: String? = null
    private var roomHost: String? = null

    private var pendingIndex = mutableListOf<WaveLibraryEntry>()
    private val requested = java.util.concurrent.ConcurrentHashMap<String, WaveLoanRequest>()
    private val assemblers = java.util.concurrent.ConcurrentHashMap<String, WaveTransferAssembler>()
    private val serving = java.util.concurrent.ConcurrentHashMap.newKeySet<String>()

    private val deviceName = deviceName.trim().take(64).ifEmpty { "Wave on this device" }

    init {
        ui = ui.copy(remembered = remembered.all())
    }

    fun refreshRemembered() {
        ui = ui.copy(remembered = remembered.all(), rememberedFingerprints = remembered.all().associate { it.deviceId to it.fingerprint })
    }

    fun forget(deviceId: String) {
        remembered.remove(deviceId)
        refreshRemembered()
    }

    fun startHost() {
        if (ui.phase != Phase.Idle && ui.phase != Phase.Failed) return
        launchPairing(polite = false) { t ->
            val code = t.localCode()
            ui = ui.copy(linkCode = code, waitingRelay = true, role = "host")
            try {
                val room = withContext(Dispatchers.IO) { relay.createRoom(code) }
                roomCode = room.code; roomHost = room.host
                ui = ui.copy(shortCode = room.code, waitingRelay = false, linkCode = code)
                relayPoll = scope.launch {
                    while (ui.phase == Phase.Hosting || ui.phase == Phase.Connecting) {
                        kotlinx.coroutines.delay(1500)
                        val answer = try {
                            withContext(Dispatchers.IO) { relay.pollRoom(room.code, room.host) }
                        } catch (_: Exception) { break }
                        if (answer != null) {
                            try {
                                t.acceptCode(answer)
                                if (transport === t) ui = ui.copy(phase = Phase.Connecting)
                            } catch (_: Exception) {
                                if (transport === t) fail("The devices could not use this link. Start again on both devices.")
                            }
                            break
                        }
                    }
                }
            } catch (_: Exception) {
                ui = ui.copy(waitingRelay = false) // Manual fallback: the long code is shown instead.
            }
        }
    }

    fun startGuest(code: String) {
        if (ui.phase != Phase.Idle && ui.phase != Phase.Failed) return
        val trimmed = code.trim()
        val short = readConnectionCode(trimmed)
        if (short != null) {
            launchPairing(polite = true) { t ->
                ui = ui.copy(role = "guest", waitingRelay = true)
                try {
                    val joined = withContext(Dispatchers.IO) { relay.joinRoom(short) }
                    val reply = t.acceptCode(joined.offer) ?: return@launchPairing
                    withContext(Dispatchers.IO) { relay.answerRoom(short, joined.guest, reply) }
                    ui = ui.copy(waitingRelay = false, phase = Phase.Connecting)
                } catch (_: Exception) {
                    // The room expires on its own; there is nothing useful to cancel without tokens.
                    if (transport === t) fail("That code is no longer available. Ask for a new one.")
                }
            }
        } else {
            if (!trimmed.startsWith("wave1.")) {
                ui = ui.copy(error = "That does not look like a Wave code.")
                return
            }
            launchPairing(polite = true) { t ->
                ui = ui.copy(role = "guest", waitingRelay = true)
                try {
                    val reply = t.acceptCode(trimmed)
                    ui = ui.copy(replyCode = reply ?: "", waitingRelay = false, phase = Phase.Hosting)
                } catch (error: Exception) {
                    if (transport === t) fail(error.message ?: "That code could not be read.")
                }
            }
        }
    }

    fun acceptHostReply(reply: String) {
        val t = transport ?: return
        if (ui.phase != Phase.Hosting) return
        scope.launch {
            try {
                t.acceptCode(reply.trim())
                ui = ui.copy(phase = Phase.Connecting, linkCode = "", shortCode = "", awaitingReply = false)
            } catch (error: Exception) {
                fail(error.message ?: "The devices could not use this link. Start again on both devices.")
            }
        }
    }

    fun confirmPair() {
        session?.confirm()
    }

    fun declinePair() {
        session?.reject()
        teardown()
    }

    fun select(trackId: String) {
        if (trackId.length > 72) return
        val next = if (trackId in ui.selected) ui.selected - trackId else ui.selected + trackId
        ui = ui.copy(selected = next)
    }

    fun requestSelected() {
        val s = session ?: return
        if (s.state != PairingState.PAIRED) return
        val entries = ui.remoteTracks.filter { it.trackId in ui.selected }
        if (entries.isEmpty()) return
        ui = ui.copy(selected = emptySet())
        scope.launch {
            val requests = entries.map { entry ->
                WaveLoanRequest(
                    loanId = UUID.randomUUID().toString(),
                    trackId = entry.trackId,
                    deviceId = identityStore.identity().deviceId,
                    size = entry.size,
                    pinned = false,
                    title = entry.title,
                    artist = entry.artist,
                )
            }
            requests.forEach { requested[it.loanId] = it }
            for (chunk in requests.chunked(40)) {
                sendFrame { encodeLoanOffer(chunk) }
            }
            ui = ui.copy(requestedAt = System.currentTimeMillis())
        }
    }

    fun unlink() = teardown()

    fun dismissError() { ui = ui.copy(error = null) }

    /** Back to the idle screen after a failure; clears any half-open session. */
    fun backToIdle() = teardown()

    // ---- internals ----

    private fun launchPairing(polite: Boolean, work: suspend (WaveRtcTransport) -> Unit) {
        teardown()
        ui = ui.copy(phase = Phase.Connecting, role = if (polite) "guest" else "host", error = null, sas = null, sasKnown = false, remoteTracks = emptyList(), remoteComplete = false, selected = emptySet(), replyCode = "", linkCode = "", shortCode = "", awaitingReply = false)
        // Ask the relay for ephemeral TURN credentials before opening the peer.
        // Fails to null on any problem; STUN-only linking still works.
        scope.launch(Dispatchers.IO) {
            val grant = runCatching { relay.turnGrant() }.getOrNull()
            withContext(Dispatchers.Main) { beginPairing(polite, grant, work) }
        }
    }

    private fun beginPairing(polite: Boolean, turn: WaveRelayClient.TurnGrant?, work: suspend (WaveRtcTransport) -> Unit) {
        // The user may have cancelled while the grant was being fetched.
        if (ui.phase != Phase.Connecting) return
        val t = WaveRtcTransport(context, polite, turn)
        transport = t
        // The session is built before any frame can arrive.
        t.onMessage = { payload -> session?.receive(payload) }
        val identity = identityStore.identity()
        val s = PairingSession(
            role = if (polite) "guest" else "host",
            identity = identity,
            deviceName = deviceName,
            platform = "android",
            send = { payload ->
                scope.launch(Dispatchers.IO) {
                    sendMutex.withLock { runCatching { transport?.send(payload) } }
                }
            },
            onState = { state, failure -> onSessionState(state, failure) },
            onSas = { code -> onSas(code) },
        )
        s.onFrame = { frame -> onApplicationFrame(frame) }
        session = s
        s.start()
        tickJob = scope.launch {
            while (true) {
                kotlinx.coroutines.delay(1000)
                val current = session ?: break
                if (current.state != PairingState.INVITING && current.state != PairingState.AWAITING_CONFIRMATION) break
                current.tick()
            }
        }
        scope.launch {
            try {
                ui = ui.copy(phase = Phase.Hosting)
                work(t)
            } catch (error: Exception) {
                if (transport === t) fail(error.message ?: "The connection could not be opened.")
            }
        }
    }

    private fun onSessionState(state: PairingState, failure: PairingFailure?) {
        when (state) {
            PairingState.PAIRED -> {
                val peer = session?.peer
                val fingerprint = session?.peerPublicKey?.let(::waveFingerprint)
                if (peer != null) {
                    remembered.save(
                        WaveRememberedDevice(
                            deviceId = peer.deviceId,
                            name = peer.name,
                            platform = peer.platform,
                            fingerprint = fingerprint ?: "",
                            pairedAt = remembered.all().firstOrNull { it.deviceId == peer.deviceId }?.pairedAt ?: System.currentTimeMillis(),
                            lastSeenAt = System.currentTimeMillis(),
                        ),
                    )
                }
                refreshRemembered()
                relayPoll?.cancel(); relayPoll = null
                ui = ui.copy(
                    phase = Phase.Paired,
                    sas = null,
                    sasKnown = false,
                    shortCode = "",
                    linkCode = "",
                    replyCode = "",
                    waitingRelay = false,
                    peerName = peer?.name,
                    peerPlatform = peer?.platform,
                )
                scope.launch { sendLibraryIndex() }
            }
            PairingState.FAILED -> {
                tickJob?.cancel(); tickJob = null
                relayPoll?.cancel(); relayPoll = null
                ui = ui.copy(phase = Phase.Failed, error = failureMessage(failure), waitingRelay = false)
            }
            PairingState.CLOSED -> {
                tickJob?.cancel(); tickJob = null
            }
            else -> Unit
        }
    }

    private fun onSas(code: String) {
        val peer = session?.peer
        val fingerprint = session?.peerPublicKey?.let(::waveFingerprint)
        if (peer != null && fingerprint != null && remembered.matches(peer.deviceId, fingerprint)) {
            session?.confirm()
            ui = ui.copy(sasKnown = true, peerName = peer.name, peerPlatform = peer.platform)
            return
        }
        ui = ui.copy(phase = Phase.Confirming, sas = code, sasKnown = false, peerName = peer?.name, peerPlatform = peer?.platform)
    }

    private fun failureMessage(failure: PairingFailure?): String = when (failure) {
        PairingFailure.TIMEOUT -> "Pairing timed out. Try again."
        PairingFailure.REJECTED -> "The other device declined."
        PairingFailure.UNSUPPORTED_VERSION -> "Update Wave on both devices."
        PairingFailure.SELF -> "That is this device."
        PairingFailure.AUTHENTICATION -> "The safety code did not match. Nothing was connected."
        PairingFailure.REPLAY, PairingFailure.PROTOCOL -> "The other device sent an invalid message."
        null -> "The connection failed."
    }

    private fun fail(message: String) {
        ui = ui.copy(phase = Phase.Failed, error = message, waitingRelay = false)
        tickJob?.cancel(); tickJob = null
        relayPoll?.cancel(); relayPoll = null
        transport?.close()
    }

    private fun teardown() {
        tickJob?.cancel(); tickJob = null
        relayPoll?.cancel(); relayPoll = null
        val code = roomCode; val host = roomHost
        if (code != null && host != null) scope.launch(Dispatchers.IO) { relay.cancelRoom(code, host) }
        roomCode = null; roomHost = null
        session?.close(); session = null
        transport?.close(); transport = null
        pendingIndex.clear()
        requested.clear()
        assemblers.values.forEach { it.abort() }
        assemblers.clear()
        serving.clear()
        ui = SyncUi(remembered = remembered.all(), rememberedFingerprints = remembered.all().associate { it.deviceId to it.fingerprint })
    }

    private suspend fun sendFrame(frame: () -> String) {
        val s = session ?: return
        if (s.state != PairingState.PAIRED) return
        sendMutex.withLock {
            withContext(Dispatchers.IO) {
                runCatching { s.sendFrame(frame()) }
            }
        }
    }

    private suspend fun sendLibraryIndex() {
        val entries = withContext(Dispatchers.IO) {
            repository.load()
                .mapNotNull { song ->
                    val file = File(song.path)
                    val size = file.takeIf { it.isFile && it.length() > 0 }?.length() ?: return@mapNotNull null
                    if (size > MAX_LOAN_TRACK_BYTES) return@mapNotNull null
                    WaveLibraryEntry(
                        trackId = song.id,
                        title = song.title.take(200),
                        artist = song.artist.take(200),
                        album = song.album.take(200),
                        duration = song.duration.takeIf { it.isFinite() && it >= 0 } ?: 0.0,
                        size = size,
                    )
                }
                .take(MAX_LIBRARY_ENTRIES)
        }
        for ((entriesPage, complete) in paginateLibraryIndex(entries)) {
            sendFrame { encodeLibraryIndex(entriesPage, complete) }
        }
    }

    private fun onApplicationFrame(frame: Map<String, Any?>) {
        // Keep ordering deterministic: process frames one at a time.
        scope.launch(Dispatchers.IO) {
            frameMutex.withLock { dispatchFrame(frame) }
        }
    }

    private suspend fun dispatchFrame(frame: Map<String, Any?>) {
        when (val parsed = parseApplicationFrame(frame)) {
            is WaveAppFrame.LibraryIndex -> {
                if (pendingIndex.size + parsed.entries.size > MAX_LIBRARY_ENTRIES) return
                pendingIndex.addAll(parsed.entries)
                if (parsed.complete) {
                    val all = pendingIndex.toList()
                    pendingIndex.clear()
                    if (all.size <= MAX_LIBRARY_ENTRIES) {
                        ui = ui.copy(remoteTracks = all, remoteComplete = true)
                    }
                }
            }
            is WaveAppFrame.LoanOffer -> {
                serveMutex.withLock {
                    for (request in parsed.requests) serve(request)
                }
            }
            is WaveAppFrame.TransferStart -> {
                val request = requested[parsed.meta.loanId]
                if (request == null || request.trackId != parsed.meta.trackId || request.size != parsed.meta.size) {
                    sendFrame { encodeTransferAbort(parsed.meta.loanId, "Unrequested transfer.") }
                    return
                }
                try {
                    assemblers[parsed.meta.loanId] = WaveTransferAssembler(parsed.meta, repository.audioDirectory())
                    ui = ui.copy(receiving = request.title ?: parsed.meta.trackId, receivingPosition = "0 of ${parsed.meta.chunkCount}")
                } catch (error: Exception) {
                    requested.remove(parsed.meta.loanId)
                    sendFrame { encodeTransferAbort(parsed.meta.loanId, "Not enough storage.") }
                }
            }
            is WaveAppFrame.TransferChunk -> {
                val assembler = assemblers[parsed.loanId] ?: return
                try {
                    assembler.push(parsed.index, Base64.getDecoder().decode(parsed.data))
                    ui = ui.copy(receivingPosition = "${assembler.receivedChunks} of ${assembler.meta.chunkCount}")
                } catch (_: Exception) {
                    assemblers.remove(parsed.loanId)?.abort()
                    requested.remove(parsed.loanId)
                    sendFrame { encodeTransferAbort(parsed.loanId, "Chunk rejected.") }
                    ui = ui.copy(receiving = null, error = "A song could not be received.")
                }
            }
            is WaveAppFrame.TransferComplete -> {
                val assembler = assemblers.remove(parsed.loanId) ?: return
                val request = requested.remove(parsed.loanId)
                try {
                    val file = assembler.finish()
                    val mime = assembler.meta.mime
                    repository.importReceivedAudio(
                        file,
                        assembler.meta.sha256,
                        request?.title,
                        request?.artist,
                        null,
                        extensionForMime(mime),
                    )
                    onLibraryChanged()
                } catch (_: Exception) {
                    assembler.abort()
                    ui = ui.copy(error = "A song could not be received.")
                } finally {
                    ui = ui.copy(receiving = null, receivingPosition = "0 of 0")
                }
            }
            is WaveAppFrame.TransferAbort -> {
                assemblers.remove(parsed.loanId)?.abort()
                requested.remove(parsed.loanId)
                ui = ui.copy(receiving = null, receivingPosition = "0 of 0")
            }
            is WaveAppFrame.Error -> {
                ui = ui.copy(error = "The other device reported: ${parsed.message.take(120)}")
            }
            is WaveAppFrame.Ping -> {
                sendFrame { encodeFrame(linkedMapOf("type" to "pong", "at" to parsed.at)) }
            }
            is WaveAppFrame.Pong, null -> Unit
        }
    }

    private suspend fun serve(request: WaveLoanRequest) {
        val s = session ?: return
        if (s.state != PairingState.PAIRED) return
        if (!serving.add(request.loanId)) return
        ui = ui.copy(serving = serving.size)
        try {
            val song = withContext(Dispatchers.IO) { repository.load().firstOrNull { it.id == request.trackId } }
            val file = song?.let { File(it.path) }?.takeIf { it.isFile }
            if (song == null || file == null) {
                sendFrame { encodeTransferAbort(request.loanId, "Track unavailable.") }
                return
            }
            if (file.length() != request.size) {
                sendFrame { encodeTransferAbort(request.loanId, "File changed size.") }
                return
            }
            val sha256 = withContext(Dispatchers.IO) { repository.sha256Of(file) }
            val chunkCount = ((file.length() + DEFAULT_CHUNK_BYTES - 1) / DEFAULT_CHUNK_BYTES).toInt()
            sendFrame {
                encodeTransferStart(
                    WaveTransferMeta(
                        loanId = request.loanId,
                        trackId = request.trackId,
                        size = file.length(),
                        sha256 = sha256,
                        chunkSize = DEFAULT_CHUNK_BYTES,
                        chunkCount = chunkCount,
                        mime = mimeForExtension(file.extension),
                    ),
                )
            }
            RandomAccessFile(file, "r").use { handle ->
                val buffer = ByteArray(DEFAULT_CHUNK_BYTES)
                var index = 0
                var position = 0L
                while (position < file.length()) {
                    handle.seek(position)
                    var filled = 0
                    while (filled < buffer.size) {
                        val read = handle.read(buffer, filled, buffer.size - filled)
                        if (read < 0) break
                        filled += read
                    }
                    val chunk = if (filled == buffer.size) buffer else buffer.copyOf(filled)
                    sendFrame { encodeTransferChunk(request.loanId, index, chunk) }
                    index += 1
                    position += filled
                }
            }
            sendFrame { encodeTransferComplete(request.loanId, sha256) }
        } catch (_: Exception) {
            sendFrame { encodeTransferAbort(request.loanId, "The song could not be sent.") }
        } finally {
            serving.remove(request.loanId)
            ui = ui.copy(serving = serving.size)
        }
    }

    private fun extensionForMime(mime: String?): String = when (mime?.lowercase()) {
        "audio/mpeg" -> "mp3"
        "audio/wav", "audio/x-wav" -> "wav"
        "audio/mp4", "audio/x-m4a", "audio/m4a" -> "m4a"
        "audio/ogg" -> "ogg"
        "audio/flac" -> "flac"
        "audio/opus" -> "opus"
        "audio/aac" -> "aac"
        "audio/webm" -> "webm"
        else -> "audio"
    }

    private fun mimeForExtension(extension: String): String = when (extension.lowercase()) {
        "mp3" -> "audio/mpeg"
        "wav" -> "audio/wav"
        "m4a" -> "audio/mp4"
        "ogg" -> "audio/ogg"
        "flac" -> "audio/flac"
        "opus" -> "audio/opus"
        "aac" -> "audio/aac"
        "webm" -> "audio/webm"
        else -> "application/octet-stream"
    }
}
