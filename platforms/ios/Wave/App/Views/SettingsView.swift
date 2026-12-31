import SwiftUI
import WaveCore

struct SettingsView: View {
    @EnvironmentObject private var state: WaveState
    @Binding var importing: Bool
    @AppStorage("wave.appearance") private var appearance = "system"

    var body: some View {
        NavigationStack {
            List {
                Section(WaveTheme.loc("Library")) {
                    Button(WaveTheme.loc("Import music")) { importing = true }
                    NavigationLink(WaveTheme.loc("Queue")) { QueueView() }
                }
                Section(WaveTheme.loc("Appearance")) {
                    Picker(WaveTheme.loc("Theme"), selection: $appearance) {
                        Text(WaveTheme.loc("System")).tag("system")
                        Text(WaveTheme.loc("Light")).tag("light")
                        Text(WaveTheme.loc("Dark")).tag("dark")
                    }
                }
                Section(WaveTheme.loc("Playback")) {
                    Toggle(
                        WaveTheme.loc("Mix"),
                        isOn: Binding(get: { state.mixEnabled }, set: { state.mixEnabled = $0 })
                    )
                    .tint(WaveTheme.accent)
                    Toggle(isOn: Binding(get: { state.fixVolumeEnabled }, set: { state.fixVolumeEnabled = $0 })) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(WaveTheme.loc("Fix volume"))
                            Text(WaveTheme.loc("Boosts quiet recordings using local loudness analysis while leaving balanced songs untouched. Original files never change."))
                                .font(.footnote)
                                .foregroundStyle(WaveTheme.muted)
                            if state.fixVolumeBusy {
                                Text(WaveTheme.loc("Measuring volume…"))
                                    .font(.footnote)
                                    .foregroundStyle(WaveTheme.muted)
                            }
                        }
                    }
                    .tint(WaveTheme.accent)
                    Toggle(isOn: Binding(get: { state.autoplayEnabled }, set: { state.autoplayEnabled = $0 })) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(WaveTheme.loc("Autoplay"))
                            Text(WaveTheme.loc("Continue with another song from your local library when the queue ends."))
                                .font(.footnote)
                                .foregroundStyle(WaveTheme.muted)
                        }
                    }
                    .tint(WaveTheme.accent)
                    Picker(
                        WaveTheme.loc("Sleep timer"),
                        selection: Binding(get: { state.sleepTimerMinutes }, set: { state.setSleepTimer(minutes: $0) })
                    ) {
                        Text(WaveTheme.loc("Off")).tag(0)
                        Text(WaveTheme.loc("15 minutes")).tag(15)
                        Text(WaveTheme.loc("30 minutes")).tag(30)
                        Text(WaveTheme.loc("1 hour")).tag(60)
                    }
                    Text(WaveTheme.loc("Wave will pause your music after the chosen time. The timer ends when you close the app."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                    Toggle(
                        WaveTheme.loc("Shuffle"),
                        isOn: Binding(get: { state.shuffle }, set: { state.shuffle = $0 })
                    )
                    .tint(WaveTheme.accent)
                    Picker(
                        WaveTheme.loc("Repeat"),
                        selection: Binding(get: { state.repeatMode }, set: { state.repeatMode = $0 })
                    ) {
                        Text(WaveTheme.loc("Off")).tag(RepeatMode.off)
                        Text(WaveTheme.loc("All")).tag(RepeatMode.all)
                        Text(WaveTheme.loc("One")).tag(RepeatMode.one)
                    }
                }
                Section(WaveTheme.loc("Lyrics")) {
                    Toggle(isOn: Binding(get: { state.automaticLyricsEnabled }, set: { state.automaticLyricsEnabled = $0 })) {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(WaveTheme.loc("Automatic lyrics"))
                            Text(WaveTheme.loc("Look up missing lyrics for the song you play. Its title and artist are sent to LRCLIB; your audio stays here."))
                                .font(.footnote)
                                .foregroundStyle(WaveTheme.muted)
                        }
                    }
                    .tint(WaveTheme.accent)
                }
                LinkDevicesSection()
                BackupSection()
                Section(WaveTheme.loc("Privacy")) {
                    Text(WaveTheme.loc("The automatic lyrics switch lives in the Lyrics section and controls the same setting."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                    Text(WaveTheme.loc("Manual searches and YouTube still connect when you choose them."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                    Link(WaveTheme.loc("Documentation"), destination: URL(string: "https://wave.jaime-gaming.com/docs/")!)
                        .tint(WaveTheme.accent)
                }
                Section(WaveTheme.loc("About")) {
                    HStack {
                        Text(WaveTheme.loc("Version"))
                        Spacer()
                        Text(WaveTheme.version)
                            .foregroundStyle(WaveTheme.muted)
                    }
                    if let platform = Bundle.main.object(forInfoDictionaryKey: "WaveTechnicalVersion") as? String,
                       let native = Bundle.main.object(forInfoDictionaryKey: "WaveNativeVersion") as? String {
                        Text("\(platform) · \(native)")
                            .font(.footnote)
                            .foregroundStyle(WaveTheme.muted)
                    }
                    Link(WaveTheme.loc("Documentation"), destination: URL(string: "https://wave.jaime-gaming.com/docs/")!)
                        .tint(WaveTheme.accent)
                    Text(WaveTheme.loc("Your local music stays on this device unless you choose to share it."))
                        .font(.footnote)
                        .foregroundStyle(WaveTheme.muted)
                }
            }
            .listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(WaveTheme.background.ignoresSafeArea())
            .navigationTitle(WaveTheme.loc("Settings"))
        }
    }
}

struct QueueView: View {
    @EnvironmentObject private var state: WaveState

    var body: some View {
        List {
            ForEach(Array(state.queue.enumerated()), id: \.offset) { _, id in
                if let song = state.song(with: id) {
                    SongRow(song: song) { state.play(song) }
                        .deleteDisabled(song.id == state.currentID || state.player.mixProgress != nil)
                        .moveDisabled(state.player.mixProgress != nil)
                }
            }
            .onDelete { offsets in
                state.removeFromQueue(at: offsets)
            }
            .onMove { offsets, destination in
                state.moveInQueue(from: offsets, to: destination)
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(WaveTheme.background)
        .navigationTitle(WaveTheme.loc("Queue"))
        .toolbar { EditButton() }
    }
}
