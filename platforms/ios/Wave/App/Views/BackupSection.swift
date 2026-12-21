import SwiftUI
import UniformTypeIdentifiers
import WaveCore

/**
 * Settings → Library backup: password-protected export and restore of the
 * library as a single .wavebk2 file, byte-compatible with the web, Windows
 * and Android backups. Restoring merges into the existing library, never
 * overwrites it, and rolls back if anything fails mid-restore.
 */
struct BackupSection: View {
    @EnvironmentObject private var state: WaveState
    @State private var phase: Phase = .idle
    @State private var progress: Double = 0
    @State private var showExportPassword = false
    @State private var showRestoreImporter = false
    @State private var showRestorePassword = false
    @State private var restoreCandidate: URL?
    @State private var prepared: PreparedBackup?
    @State private var skipDuplicates = true
    @State private var exported: ExportedBackup?
    @State private var result: String?
    @State private var failure: String?

    private enum Phase: Equatable {
        case idle, exporting, unlocking, restoring
    }

    struct ExportedBackup: Identifiable {
        let id = UUID()
        let url: URL
        let tracks: Int
        let skipped: Int
        let fingerprint: String
    }

    private var busy: Bool { phase != .idle }

    var body: some View {
        Section(WaveTheme.loc("Library backup")) {
            Text(WaveTheme.loc("Exports a single encrypted file with your songs, artwork, playlists and listening history. Settings, linked devices and folder locations are never part of a backup."))
                .font(.footnote)
                .foregroundStyle(WaveTheme.muted)

            if busy {
                let percent = Int((progress * 100).rounded())
                Text(
                    phase == .exporting
                        ? WaveTheme.loc("Saving the backup… {percent}%").replacingOccurrences(of: "{percent}", with: String(percent))
                        : phase == .unlocking
                        ? WaveTheme.loc("Unlocking and verifying the backup…")
                        : WaveTheme.loc("Restoring… {percent}%").replacingOccurrences(of: "{percent}", with: String(percent))
                )
                .font(.footnote)
                .foregroundStyle(WaveTheme.muted)
                ProgressView(value: progress)
            } else {
                Button(WaveTheme.loc("Export backup")) { showExportPassword = true }
                    .tint(WaveTheme.accent)
                Button(WaveTheme.loc("Restore backup")) { showRestoreImporter = true }
                    .tint(WaveTheme.accent)
            }

            Text(WaveTheme.loc("Wave cannot recover a forgotten backup password. Keep the password and the fingerprint somewhere safe."))
                .font(.footnote)
                .foregroundStyle(WaveTheme.muted)

            if let result {
                Text(result)
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.accent)
            }
            if let failure {
                Text(failure)
                    .font(.footnote)
                    .foregroundStyle(.red)
            }
        }
        .sheet(isPresented: $showExportPassword) {
            ExportPasswordSheet { password in
                showExportPassword = false
                startExport(password: password)
            }
        }
        .fileImporter(isPresented: $showRestoreImporter, allowedContentTypes: [.item], allowsMultipleSelection: false) { outcome in
            if let url = try? outcome.get().first {
                restoreCandidate = url
                showRestorePassword = true
            }
        }
        .sheet(isPresented: $showRestorePassword) {
            RestorePasswordSheet { password in
                showRestorePassword = false
                startUnlock(password: password)
            } onCancel: {
                showRestorePassword = false
                restoreCandidate = nil
            }
        }
        .sheet(item: $prepared) { prepared in
            RestoreReviewSheet(
                prepared: prepared,
                skipDuplicates: $skipDuplicates,
                onRestore: {
                    let captured = prepared
                    self.prepared = nil
                    startRestore(prepared: captured)
                },
                onCancel: {
                    prepared.dispose()
                    self.prepared = nil
                }
            )
        }
        .sheet(item: $exported) { exported in
            ExportResultSheet(exported: exported) {
                try? FileManager.default.removeItem(at: exported.url)
                self.exported = nil
            }
        }
    }

    private func makeProgressHandler() -> (Double) -> Void {
        { value in
            let clamped = min(max(value, 0), 1)
            Task { @MainActor in self.progress = clamped }
        }
    }

    private func startExport(password: String) {
        let stored = state.exportStorage()
        let dir = FileManager.default.temporaryDirectory
        let date = Date().formatted(.dateTime.year().month().day())
        let output = dir.appendingPathComponent("Wave-\(date).wavebk2")
        let staging = dir.appendingPathComponent("wave-export-\(UUID().uuidString).wbk1")
        phase = .exporting
        progress = 0
        result = nil
        failure = nil
        let progressHandler = makeProgressHandler()
        Task.detached(priority: .userInitiated) {
            do {
                let report = try BackupArchive.export(
                    songs: stored.songs,
                    playlists: stored.playlists,
                    history: stored.history,
                    audioURL: { song in stored.audioDirectory.appendingPathComponent(song.fileName) },
                    password: password,
                    identity: KeychainBackupIdentity.shared,
                    stagingURL: staging,
                    outputURL: output,
                    progress: progressHandler
                )
                try? FileManager.default.removeItem(at: staging)
                await MainActor.run {
                    phase = .idle
                    exported = ExportedBackup(url: output, tracks: report.tracks, skipped: report.skippedMissing, fingerprint: report.fingerprint)
                    result = WaveTheme.loc("Backup created with {tracks} songs. {skipped} songs without local files were skipped.")
                        .replacingOccurrences(of: "{tracks}", with: String(report.tracks))
                        .replacingOccurrences(of: "{skipped}", with: String(report.skippedMissing))
                }
            } catch {
                try? FileManager.default.removeItem(at: staging)
                await MainActor.run {
                    phase = .idle
                    failure = WaveTheme.loc("Could not create this backup. {message}")
                        .replacingOccurrences(of: "{message}", with: String(describing: error))
                }
            }
        }
    }

    private func startUnlock(password: String) {
        guard let source = restoreCandidate else { return }
        let staging = FileManager.default.temporaryDirectory
            .appendingPathComponent("wave-restore-\(UUID().uuidString).wbk1")
        let existingSongs = state.exportStorage().songs
        let accessed = source.startAccessingSecurityScopedResource()
        phase = .unlocking
        progress = 0
        result = nil
        failure = nil
        let progressHandler = makeProgressHandler()
        Task.detached(priority: .userInitiated) {
            do {
                let prepared = try BackupArchive.prepare(
                    sourceURL: source,
                    password: password,
                    stagingURL: staging,
                    existingSongs: existingSongs,
                    progress: progressHandler
                )
                if accessed { source.stopAccessingSecurityScopedResource() }
                await MainActor.run {
                    phase = .idle
                    skipDuplicates = true
                    self.prepared = prepared
                    restoreCandidate = nil
                }
            } catch {
                if accessed { source.stopAccessingSecurityScopedResource() }
                try? FileManager.default.removeItem(at: staging)
                await MainActor.run {
                    phase = .idle
                    restoreCandidate = nil
                    failure = WaveTheme.loc("Wrong password or damaged backup. Nothing was restored.")
                }
            }
        }
    }

    private func startRestore(prepared: PreparedBackup) {
        let stored = state.exportStorage()
        let persistent = WaveLibraryStorage(songs: stored.songs, playlists: stored.playlists, history: stored.history)
        phase = .restoring
        progress = 0
        result = nil
        failure = nil
        let progressHandler = makeProgressHandler()
        Task.detached(priority: .userInitiated) {
            do {
                let outcome = try prepared.apply(
                    skipDuplicates: skipDuplicates,
                    merge: true,
                    musicDirectory: stored.audioDirectory,
                    libraryURL: stored.libraryFileURL,
                    playlistsURL: stored.playlistFileURL,
                    historyURL: stored.historyFileURL,
                    existing: persistent,
                    progress: progressHandler
                )
                prepared.dispose()
                let report = outcome.0
                await MainActor.run {
                    phase = .idle
                    state.reloadAfterBackup()
                    result = WaveTheme.loc("Restore complete: {tracks} songs added, {duplicates} duplicates skipped, {youtube} streaming entries skipped.")
                        .replacingOccurrences(of: "{tracks}", with: String(report.tracks))
                        .replacingOccurrences(of: "{duplicates}", with: String(report.duplicates))
                        .replacingOccurrences(of: "{youtube}", with: String(report.youtubeSkipped))
                }
            } catch {
                prepared.dispose()
                await MainActor.run {
                    phase = .idle
                    failure = WaveTheme.loc("Could not restore this backup. {message}")
                        .replacingOccurrences(of: "{message}", with: String(describing: error))
                }
            }
        }
    }
}

/** Snapshot of the library storage needed by the backup flow, fetched from disk-facing state. */
struct ExportStorage: Sendable {
    let songs: [Song]
    let playlists: [Playlist]
    let history: [HistoryEntry]
    let audioDirectory: URL
    let libraryFileURL: URL
    let playlistFileURL: URL
    let historyFileURL: URL
}

extension WaveState {
    /** A consistent snapshot of the on-disk library for the backup flow. */
    @MainActor
    func exportStorage() -> ExportStorage {
        let persistence = LibraryPersistence()
        let loaded = persistence.load()
        return ExportStorage(
            songs: loaded.songs,
            playlists: loaded.playlists,
            history: loaded.history,
            audioDirectory: persistence.musicDirectory(),
            libraryFileURL: persistence.libraryFileURL,
            playlistFileURL: persistence.playlistFileURL,
            historyFileURL: persistence.historyFileURL
        )
    }
}

private struct ExportPasswordSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var confirmation = ""
    @State private var error: String?
    let onExport: (String) -> Void

    private var valid: Bool {
        password.count >= 10 && password == confirmation
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(WaveTheme.loc("Wave cannot recover a forgotten backup password. Keep the password and the fingerprint somewhere safe."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
                Section {
                    SecureField(WaveTheme.loc("Backup password"), text: $password)
                        .textContentType(.newPassword)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                    SecureField(WaveTheme.loc("Confirm password"), text: $confirmation)
                        .textContentType(.newPassword)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                }
                if let error {
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(.red)
                }
            }
            .navigationTitle(WaveTheme.loc("Export backup"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(WaveTheme.loc("Cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(WaveTheme.loc("Export backup")) {
                        if valid {
                            onExport(password)
                        } else {
                            error = WaveTheme.loc("Enter matching backup passwords of at least 10 characters.")
                        }
                    }
                    .disabled(!valid)
                }
            }
        }
    }
}

private struct RestorePasswordSheet: View {
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    let onUnlock: (String) -> Void
    let onCancel: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    SecureField(WaveTheme.loc("Backup password"), text: $password)
                        .textContentType(.password)
                        .autocorrectionDisabled()
                        .textInputAutocapitalization(.never)
                }
                Section {
                    Text(WaveTheme.loc("Your existing library will not be overwritten. Restored songs are added to it."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
            }
            .navigationTitle(WaveTheme.loc("Restore backup"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(WaveTheme.loc("Cancel")) { onCancel() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(WaveTheme.loc("Continue")) {
                        if !password.isEmpty { onUnlock(password) }
                    }
                    .disabled(password.isEmpty)
                }
            }
        }
    }
}

private struct RestoreReviewSheet: View {
    let prepared: PreparedBackup
    @Binding var skipDuplicates: Bool
    let onRestore: () -> Void
    let onCancel: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(WaveTheme.loc("This backup contains {tracks} songs and {playlists} playlists.")
                        .replacingOccurrences(of: "{tracks}", with: String(prepared.trackCount))
                        .replacingOccurrences(of: "{playlists}", with: String(prepared.playlistCount)))
                }
                Section(WaveTheme.loc("Fingerprint")) {
                    Text(prepared.fingerprint)
                        .font(.system(.footnote, design: .monospaced))
                        .textSelection(.enabled)
                    Text(WaveTheme.loc("Compare this fingerprint with the one saved from the original device. A valid signature alone does not identify its owner."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
                if prepared.duplicateCount > 0 {
                    Section {
                        Toggle(WaveTheme.loc("Skip exact duplicates"), isOn: $skipDuplicates)
                        Text(WaveTheme.loc("If you skip these songs, your playlists and history will use the first copy of each song."))
                            .font(.footnote)
                            .foregroundStyle(WaveTheme.muted)
                        Text(WaveTheme.loc("{duplicates} of these songs are already in your library.")
                            .replacingOccurrences(of: "{duplicates}", with: String(prepared.duplicateCount)))
                            .font(.footnote)
                            .foregroundStyle(WaveTheme.muted)
                    }
                }
                if prepared.youtubeCount > 0 {
                    Section {
                        Text(WaveTheme.loc("{youtube} streaming entries cannot be restored as files and will be skipped.")
                            .replacingOccurrences(of: "{youtube}", with: String(prepared.youtubeCount)))
                            .font(.footnote)
                            .foregroundStyle(WaveTheme.muted)
                    }
                }
                if prepared.unsupportedCount > 0 {
                    Section {
                        Text(WaveTheme.loc("{unsupported} records could not be read and were skipped.")
                            .replacingOccurrences(of: "{unsupported}", with: String(prepared.unsupportedCount)))
                            .font(.footnote)
                            .foregroundStyle(WaveTheme.muted)
                    }
                }
                Section {
                    Text(WaveTheme.loc("Your existing library will not be overwritten. Restored songs are added to it."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                    Text(WaveTheme.loc("Nothing has been written to your library yet."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
            }
            .navigationTitle(WaveTheme.loc("Review backup"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(WaveTheme.loc("Cancel")) { onCancel() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(skipDuplicates ? WaveTheme.loc("Restore, skipping duplicates") : WaveTheme.loc("Restore everything")) {
                        onRestore()
                    }
                }
            }
        }
    }
}

private struct ExportResultSheet: View {
    let exported: BackupSection.ExportedBackup
    let onDone: () -> Void

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Text(WaveTheme.loc("Your library backup is ready. Keep it somewhere safe."))
                    Text(WaveTheme.loc("Backup created with {tracks} songs. {skipped} songs without local files were skipped.")
                        .replacingOccurrences(of: "{tracks}", with: String(exported.tracks))
                        .replacingOccurrences(of: "{skipped}", with: String(exported.skipped)))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
                Section(WaveTheme.loc("Fingerprint")) {
                    Text(exported.fingerprint)
                        .font(.system(.footnote, design: .monospaced))
                        .textSelection(.enabled)
                    Text(WaveTheme.loc("Compare this fingerprint with the one saved from the original device. A valid signature alone does not identify its owner."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
                Section {
                    ShareLink(item: exported.url) {
                        Label(WaveTheme.loc("Share"), systemImage: "square.and.arrow.up")
                    }
                }
            }
            .navigationTitle(WaveTheme.loc("Export backup"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(WaveTheme.loc("Done")) { onDone() }
                }
            }
        }
    }
}
