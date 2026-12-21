package io.github.jaimegaming.wave.ui

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.rememberScrollState
import androidx.compose.foundation.layout.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import io.github.jaimegaming.wave.BackupArchive
import io.github.jaimegaming.wave.PreparedBackup
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.IOException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class BackupPhase { Idle, Exporting, Unlocking, Restoring }

@Composable
fun BackupSection(state: WaveState) {
    val context = LocalContext.current
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    var phase by remember { mutableStateOf(BackupPhase.Idle) }
    var progress by remember { mutableFloatStateOf(0f) }
    var showExportPassword by remember { mutableStateOf(false) }
    var pendingExportPassword by remember { mutableStateOf<String?>(null) }
    var exportedFingerprint by remember { mutableStateOf<String?>(null) }
    var restoreUri by remember { mutableStateOf<Uri?>(null) }
    var preparedRestore by remember { mutableStateOf<PreparedBackup?>(null) }
    var skipDuplicates by remember { mutableStateOf(true) }
    val busy = phase != BackupPhase.Idle

    val exportPicker = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri ->
        val password = pendingExportPassword
        pendingExportPassword = null
        if (uri == null || password == null) return@rememberLauncherForActivityResult
        phase = BackupPhase.Exporting
        progress = 0f
        scope.launch {
            val report = withContext(Dispatchers.IO) {
                runCatching {
                    context.contentResolver.openOutputStream(uri)?.use { output ->
                        BackupArchive.export(context, output, password.toCharArray()) { value -> progress = value }
                    } ?: throw IOException("Could not open the destination")
                }
            }
            phase = BackupPhase.Idle
            report.fold(
                onSuccess = { result ->
                    exportedFingerprint = result.fingerprint
                    state.notice = Loc.t("Backup created with {tracks} songs. {skipped} songs without local files were skipped.", mapOf(
                        "tracks" to result.tracks.toString(),
                        "skipped" to result.skippedMissing.toString(),
                    ))
                },
                onFailure = { error ->
                    state.notice = Loc.t("Could not create this backup. {message}", mapOf("message" to (error.message ?: "")))
                },
            )
        }
    }

    val restorePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) restoreUri = uri
    }

    Body("Exports a single encrypted file with your songs, artwork, playlists and listening history. Settings, linked devices and folder locations are never part of a backup.")
    Spacer(Modifier.height(4.dp))

    if (busy) {
        Spacer(Modifier.height(8.dp))
        val percent = (progress * 100).toInt().coerceIn(0, 100).toString()
        Text(
            when (phase) {
                BackupPhase.Exporting -> Loc.t("Saving the backup… {percent}%", mapOf("percent" to percent))
                BackupPhase.Unlocking -> Loc.t("Unlocking and verifying the backup…")
                BackupPhase.Restoring -> Loc.t("Restoring… {percent}%", mapOf("percent" to percent))
                BackupPhase.Idle -> ""
            },
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(8.dp))
        LinearProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxWidth())
        Spacer(Modifier.height(8.dp))
    } else {
        Text(
            Loc.t("Export backup"),
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.clickable { showExportPassword = true }.padding(vertical = 14.dp),
        )
        Text(
            Loc.t("Restore backup"),
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.clickable { restorePicker.launch(arrayOf("*/*")) }.padding(vertical = 14.dp),
        )
    }
    Text(
        Loc.t("Wave cannot recover a forgotten backup password. Keep the password and the fingerprint somewhere safe."),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )

    if (showExportPassword) {
        BackupPasswordDialog(
            title = Loc.t("Export backup"),
            confirm = true,
            onDismiss = { showExportPassword = false },
            onSubmit = { password ->
                showExportPassword = false
                pendingExportPassword = password
                val name = "Wave-" + SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date()) + ".wavebk2"
                exportPicker.launch(name)
            },
        )
    }

    restoreUri?.let { uri ->
        BackupPasswordDialog(
            title = Loc.t("Restore backup"),
            confirm = false,
            onDismiss = { restoreUri = null },
            onSubmit = { password ->
                restoreUri = null
                phase = BackupPhase.Unlocking
                progress = 0f
                scope.launch {
                    val result = withContext(Dispatchers.IO) {
                        runCatching {
                            val size = querySize(context, uri)
                            BackupArchive.prepare(
                                context,
                                open = {
                                    context.contentResolver.openInputStream(uri)?.buffered()
                                        ?: throw IOException("Could not open the backup")
                                },
                                size = size,
                                password = password.toCharArray(),
                            ) { value -> progress = value }
                        }
                    }
                    phase = BackupPhase.Idle
                    result.fold(
                        onSuccess = { prepared ->
                            skipDuplicates = true
                            preparedRestore = prepared
                        },
                        onFailure = {
                            state.notice = Loc.t("Wrong password or damaged backup. Nothing was restored.")
                        },
                    )
                }
            },
        )
    }

    preparedRestore?.let { prepared ->
        AlertDialog(
            onDismissRequest = {
                prepared.dispose()
                preparedRestore = null
            },
            title = { Text(Loc.t("Review backup")) },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState())) {
                    Text(Loc.t("This backup contains {tracks} songs and {playlists} playlists.", mapOf(
                        "tracks" to prepared.trackCount.toString(),
                        "playlists" to prepared.playlistCount.toString(),
                    )))
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = Loc.t("Fingerprint: {fingerprint}", mapOf("fingerprint" to prepared.fingerprint)),
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                    )
                    Text(
                        Loc.t("Compare this fingerprint with the one saved from the original device. A valid signature alone does not identify its owner."),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(12.dp))
                    if (prepared.duplicateCount > 0) {
                        Row {
                            Column(Modifier.weight(1f)) {
                                Text(
                                    Loc.t("Skip exact duplicates"),
                                    style = MaterialTheme.typography.titleMedium,
                                )
                                Text(
                                    Loc.t("If you skip these songs, your playlists and history will use the first copy of each song."),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Spacer(Modifier.height(12.dp))
                            Switch(
                                checked = skipDuplicates,
                                onCheckedChange = { skipDuplicates = it },
                                modifier = Modifier.padding(top = 8.dp),
                            )
                        }
                        Spacer(Modifier.height(8.dp))
                    }
                    if (prepared.youtubeCount > 0) {
                        Text(
                            Loc.t("{youtube} streaming entries cannot be restored as files and will be skipped.", mapOf("youtube" to prepared.youtubeCount.toString())),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(8.dp))
                    }
                    if (prepared.unsupportedCount > 0) {
                        Text(
                            Loc.t("{unsupported} records could not be read and were skipped.", mapOf("unsupported" to prepared.unsupportedCount.toString())),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(8.dp))
                    }
                    Text(
                        Loc.t("Your existing library will not be overwritten. Restored songs are added to it."),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    // Close the review dialog at once so a second tap cannot start a duplicate restore.
                    preparedRestore = null
                    phase = BackupPhase.Restoring
                    progress = 0f
                    scope.launch {
                        val result = withContext(Dispatchers.IO) {
                            runCatching { prepared.apply(skipDuplicates, merge = true) { value -> progress = value } }
                        }
                        phase = BackupPhase.Idle
                        prepared.dispose()
                        result.fold(
                            onSuccess = { report ->
                                state.reloadAfterBackup()
                                state.notice = Loc.t("Restore complete: {tracks} songs added, {duplicates} duplicates skipped, {youtube} streaming entries skipped.", mapOf(
                                    "tracks" to report.tracks.toString(),
                                    "duplicates" to report.duplicates.toString(),
                                    "youtube" to report.youtubeSkipped.toString(),
                                ))
                            },
                            onFailure = { error ->
                                state.notice = Loc.t("Could not restore this backup. {message}", mapOf("message" to (error.message ?: "")))
                            },
                        )
                    }
                }) { Text(Loc.t("Restore backup")) }
            },
            dismissButton = {
                TextButton(onClick = {
                    prepared.dispose()
                    preparedRestore = null
                }) { Text(Loc.t("Cancel")) }
            },
        )
    }

    exportedFingerprint?.let { fingerprint ->
        AlertDialog(
            onDismissRequest = { exportedFingerprint = null },
            title = { Text(Loc.t("Your library backup is ready. Keep it somewhere safe.")) },
            text = {
                Column {
                    Text(
                        text = Loc.t("Fingerprint: {fingerprint}", mapOf("fingerprint" to fingerprint)),
                        fontFamily = FontFamily.Monospace,
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        Loc.t("Compare this fingerprint with the one saved from the original device. A valid signature alone does not identify its owner."),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            confirmButton = { TextButton(onClick = { exportedFingerprint = null }) { Text(Loc.t("Done")) } },
        )
    }
}

@Composable
private fun BackupPasswordDialog(
    title: String,
    confirm: Boolean,
    onDismiss: () -> Unit,
    onSubmit: (String) -> Unit,
) {
    var password by remember { mutableStateOf("") }
    var second by remember { mutableStateOf("") }
    var error by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                Text(
                    Loc.t("Wave cannot recover a forgotten backup password. Keep the password and the fingerprint somewhere safe."),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(12.dp))
                OutlinedTextField(
                    value = password,
                    onValueChange = { password = it; error = null },
                    label = { Text(Loc.t("Backup password")) },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (confirm) {
                    Spacer(Modifier.height(8.dp))
                    OutlinedTextField(
                        value = second,
                        onValueChange = { second = it; error = null },
                        label = { Text(Loc.t("Confirm password")) },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                error?.let {
                    Spacer(Modifier.height(8.dp))
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }
            }
        },
        confirmButton = {
            TextButton(onClick = {
                val tooShort = password.length < 10
                val mismatch = confirm && password != second
                if (tooShort || mismatch) {
                    error = Loc.t("Enter matching backup passwords of at least 10 characters.")
                    return@TextButton
                }
                onSubmit(password)
            }) { Text(Loc.t("Continue")) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(Loc.t("Cancel")) } },
    )
}

private fun querySize(context: android.content.Context, uri: Uri): Long {
    return try {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)
            ?.use { cursor -> if (cursor.moveToFirst() && !cursor.isNull(0)) cursor.getLong(0) else -1L }
            ?: -1L
    } catch (_: Exception) {
        -1L
    }
}
