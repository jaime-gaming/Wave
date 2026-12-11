package io.github.jaimegaming.wave.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Divider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/**
 * The Link devices settings page. Experimental, v2 only, SAS-verified; shows
 * the pairing code flow and the on-request loan flow. Audio moves only when a
 * person asks for it, directly between the two devices.
 */
@Composable
fun LinkDevicesSection(state: WaveState) {
    val engine = state.sync
    val ui = engine.ui
    val clipboard = LocalClipboardManager.current
    var entry by rememberSaveable { mutableStateOf("") }
    fun copy(text: String) = clipboard.setText(AnnotatedString(text))

    Column(Modifier.fillMaxWidth()) {
        when (ui.phase) {
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Idle,
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Failed -> {
                SectionTitle("Link devices")
                Body("Pair with another Wave device to lend songs to each other on request. Pairing uses a one-time safety code you both compare; your audio travels directly between the two devices, never to the service that helps them find each other.")
                Spacer(Modifier.height(10.dp))
                if (ui.error != null) {
                    Text_error(ui.error)
                    Spacer(Modifier.height(8.dp))
                }
                PairButton(Loc.t("Show a code to link")) { engine.startHost() }
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    WaveTextField(
                        value = entry,
                        onValueChange = { entry = it },
                        placeholder = "Code",
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(8.dp))
                    PairButton(Loc.t("Link"), enabled = entry.isNotBlank()) { engine.startGuest(entry) }
                }
                RememberedDevices(engine)
            }
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Connecting,
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Hosting,
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Joining -> {
                SectionTitle("Link devices")
                if (ui.role == "host") {
                    if (ui.waitingRelay || ui.shortCode.isEmpty() && ui.linkCode.isEmpty()) {
                        Body("Preparing a connection code…")
                    } else if (ui.shortCode.isNotEmpty()) {
                        Body("On the other device, choose Link devices and enter this code:")
                        Spacer(Modifier.height(12.dp))
                        CodeBlock(ui.shortCode)
                        Spacer(Modifier.height(10.dp))
                        PairButton(Loc.t("Copy")) { copy(ui.shortCode) }
                        Spacer(Modifier.height(8.dp))
                        Body("The code works once and expires after two minutes.")
                    } else if (ui.linkCode.isNotEmpty()) {
                        Body("This code is long because the devices could not reach the pairing service. Paste it on the other device, or QR/copy it now and paste it back there:")
                        Spacer(Modifier.height(12.dp))
                        CodeBlock(ui.linkCode, small = true)
                        Spacer(Modifier.height(10.dp))
                        PairButton(Loc.t("Copy")) { copy(ui.linkCode) }
                        Spacer(Modifier.height(12.dp))
                        Body("Then paste the reply from the other device here:")
                        WaveTextField(
                            value = entry,
                            onValueChange = { entry = it },
                            placeholder = "Reply code",
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = false,
                            minLines = 2,
                        )
                        Spacer(Modifier.height(8.dp))
                        PairButton(Loc.t("Connect"), enabled = entry.isNotBlank()) { engine.acceptHostReply(entry) }
                    }
                } else {
                    if (ui.waitingRelay) {
                        Body("Contacting the other device…")
                    } else if (ui.replyCode.isNotEmpty()) {
                        Body("Now paste this reply on the first device:")
                        Spacer(Modifier.height(12.dp))
                        CodeBlock(ui.replyCode, small = true)
                        Spacer(Modifier.height(10.dp))
                        PairButton(Loc.t("Copy")) { copy(ui.replyCode) }
                    } else {
                        Body("Waiting for the other device…")
                    }
                }
                Spacer(Modifier.height(12.dp))
                CancelButton { engine.backToIdle() }
            }
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Confirming -> {
                SectionTitle("Compare the safety code")
                Body("Both devices show a six-digit code. If they match, the connection is private between them. If they do not match, stop and nothing was linked.")
                Spacer(Modifier.height(12.dp))
                Text(
                    (ui.sas ?: "").chunked(3).joinToString("  "),
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 6.sp,
                    textAlign = TextAlign.Center,
                    fontFamily = FontFamily.Monospace,
                    modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp),
                )
                Body("Code for ${ui.peerName ?: "the other device"}${if (ui.peerPlatform != null) " (${ui.peerPlatform})" else ""}.")
                Spacer(Modifier.height(12.dp))
                PairButton(Loc.t("The numbers match")) { engine.confirmPair() }
                Spacer(Modifier.height(8.dp))
                CancelButton("They don't match — cancel") { engine.declinePair() }
            }
            io.github.jaimegaming.wave.sync.WaveSyncEngine.Phase.Paired -> {
                SectionTitle("Link devices")
                Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                    BoxCircle(primary = true, size = 12)
                    Spacer(Modifier.width(8.dp))
                    Text(
                        Loc.t("Linked with {name}").replace("{name}", ui.peerName ?: Loc.t("a device")),
                        style = MaterialTheme.typography.titleSmall,
                    )
                }
                ui.peerPlatform?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                Spacer(Modifier.height(12.dp))
                if (ui.receiving != null) {
                    Body(Loc.t("Receiving “{name}”… ({position})").replace("{name}", ui.receiving).replace("{position}", ui.receivingPosition))
                    Spacer(Modifier.height(8.dp))
                }
                if (ui.serving > 0) {
                    Body(Loc.t("Sending {count} song(s)…").replace("{count}", ui.serving.toString()))
                    Spacer(Modifier.height(8.dp))
                }
                if (!ui.remoteComplete) {
                    Body("Loading the song list from the other device…")
                } else {
                    SectionTitle("Songs on the other device")
                    if (ui.remoteTracks.isEmpty()) {
                        Body("The other device has no shareable songs.")
                    } else {
                        RemoteTrackList(state, engine)
                        Spacer(Modifier.height(8.dp))
                        PairButton(
                            Loc.t("Request {count} song(s)").replace("{count}", ui.selected.size.toString()),
                            enabled = ui.selected.isNotEmpty(),
                        ) { engine.requestSelected() }
                    }
                }
                Spacer(Modifier.height(14.dp))
                RememberedDevices(engine)
                Spacer(Modifier.height(6.dp))
                CancelButton("Unlink") { engine.unlink() }
            }
        }
    }
}

@Composable
private fun RemoteTrackList(state: WaveState, engine: io.github.jaimegaming.wave.sync.WaveSyncEngine) {
    val ui = engine.ui
    val tracks = ui.remoteTracks.take(150)
    Column(Modifier.fillMaxWidth()) {
        for (track in tracks) {
            val selected = track.trackId in ui.selected
            Row(
                modifier = Modifier.fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .clickable { engine.select(track.trackId) }
                    .padding(vertical = 8.dp, horizontal = 6.dp),
                verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
            ) {
                BoxCircle(primary = selected, size = 18)
                Spacer(Modifier.width(10.dp))
                Column(Modifier.weight(1f)) {
                    Text(track.title, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                    Text(
                        "${track.artist} · ${formatBytes(track.size)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                    )
                }
            }
        }
        if (ui.remoteTracks.size > tracks.size) {
            Text(
                Loc.t("Showing the first {count} of {total}.").replace("{count}", tracks.size.toString()).replace("{total}", ui.remoteTracks.size.toString()),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(vertical = 6.dp),
            )
        }
    }
}

@Composable
private fun RememberedDevices(engine: io.github.jaimegaming.wave.sync.WaveSyncEngine) {
    val remembered = engine.ui.remembered
    if (remembered.isEmpty()) return
    Spacer(Modifier.height(14.dp))
    SectionTitle("Remembered devices")
    for (device in remembered) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(device.name, style = MaterialTheme.typography.bodyMedium)
                Text(device.platform, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Text(
                Loc.t("Forget"),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.clip(RoundedCornerShape(10.dp)).clickable { engine.forget(device.deviceId) }.padding(horizontal = 10.dp, vertical = 8.dp),
            )
        }
    }
}

@Composable
private fun CodeBlock(code: String, small: Boolean = false) {
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            code,
            fontFamily = FontFamily.Monospace,
            fontSize = if (small) 10.sp else 28.sp,
            softWrap = true,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(12.dp),
        )
    }
}

@Composable
private fun PairButton(label: String, enabled: Boolean = true, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge,
        color = if (enabled) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.5f),
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .background(if (enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
            .then(if (enabled) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(vertical = 12.dp),
        textAlign = TextAlign.Center,
    )
}

@Composable
private fun CancelButton(label: String = "Cancel", onClick: () -> Unit) {
    Text(
        Loc.t(label),
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp))
            .clickable(onClick = onClick).padding(vertical = 12.dp),
        textAlign = TextAlign.Center,
    )
}

@Composable
private fun BoxCircle(primary: Boolean, size: Int) {
    androidx.compose.foundation.layout.Box(
        modifier = Modifier.padding(2.dp).width(size.dp).height(size.dp)
            .clip(CircleShape)
            .background(if (primary) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, CircleShape),
    )
}

@Composable
private fun Text_error(message: String) {
    Text(message, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
}

private fun formatBytes(bytes: Long): String {
    if (bytes < 1024) return "$bytes B"
    val kb = bytes / 1024.0
    if (kb < 1024) return String.format(java.util.Locale.ROOT, "%.0f KB", kb)
    val mb = kb / 1024.0
    if (mb < 1024) return String.format(java.util.Locale.ROOT, "%.1f MB", mb)
    return String.format(java.util.Locale.ROOT, "%.1f GB", mb / 1024.0)
}
