import SwiftUI
import UniformTypeIdentifiers
import WaveCore


private struct PlayerBarInset: ViewModifier {
    @EnvironmentObject private var state: WaveState

    func body(content: Content) -> some View {
        content.safeAreaInset(edge: .bottom, spacing: 0) {
            if state.current != nil {
                PlayerBar()
                    .frame(maxWidth: 720)
                    .frame(maxWidth: .infinity)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 6)
                    .background(WaveTheme.background)
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var state: WaveState
    @State private var importing = false
    @State private var welcomeOpen = false
    @State private var importAfterWelcome = false
    @AppStorage("wave.welcomeDone") private var welcomeDone = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase

    private func tabButton(_ title: String, icon: String, tag: Int) -> some View {
        let selected = state.selectedTab == tag
        return Button {
            withAnimation(reduceMotion ? nil : .easeOut(duration: 0.2)) { state.selectedTab = tag }
        } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 19, weight: .semibold))
                Text(WaveTheme.loc(title)).font(.system(size: 10, weight: selected ? .bold : .medium))
                    .lineLimit(1).minimumScaleFactor(0.75)
            }
            .frame(maxWidth: .infinity, minHeight: 52)
            .foregroundStyle(selected ? WaveTheme.accent : WaveTheme.muted)
            .background(selected ? WaveTheme.accent.opacity(0.18) : .clear, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(WaveTheme.loc(title))
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var importBinding: Binding<Bool> {
        Binding(get: { importing }, set: { value in
            if !value || state.importProgress == nil { importing = value }
        })
    }

    var body: some View {
        GeometryReader { geometry in
            TabView(selection: $state.selectedTab) {
                HomeView(importing: importBinding)
                    .tabItem { Label(WaveTheme.loc("Home"), systemImage: "house.fill") }
                    .tag(0)
                LibraryView(importing: importBinding)
                    .id(state.libraryNavigationID)
                    .tabItem { Label(WaveTheme.loc("Library"), systemImage: "music.note.list") }
                    .tag(1)
                SearchView()
                    .tabItem { Label(WaveTheme.loc("Search"), systemImage: "magnifyingglass") }
                    .tag(2)
                RemixView()
                    .tabItem { Label(WaveTheme.loc("Remix"), systemImage: "chart.bar.fill") }
                    .tag(3)
                SettingsView(importing: importBinding)
                    .tabItem { Label(WaveTheme.loc("Settings"), systemImage: "gearshape") }
                    .tag(4)
            }
            .toolbar(.hidden, for: .tabBar)
            .modifier(PlayerBarInset())
            .safeAreaInset(edge: .top, spacing: 0) {
                if let progress = state.importProgress {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(WaveTheme.loc("Adding music"))
                            .font(.footnote.weight(.semibold))
                        ProgressView(value: Double(progress.done), total: Double(max(1, progress.total)))
                        Text("\(progress.done) / \(progress.total)").font(.caption)
                    }
                    .padding(.horizontal)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(WaveTheme.surface)
                    .accessibilityElement(children: .combine)
                }
            }
            .safeAreaInset(edge: .bottom, spacing: 0) {
                HStack(spacing: 4) {
                    tabButton("Home", icon: "house.fill", tag: 0)
                    tabButton("Search", icon: "magnifyingglass", tag: 2)
                    tabButton("Library", icon: "music.note.list", tag: 1)
                    tabButton("Remix", icon: "chart.bar.fill", tag: 3)
                    tabButton("Settings", icon: "gearshape", tag: 4)
                }
                .padding(6)
                .frame(maxWidth: 720)
                .background(WaveTheme.surface, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 12)
                .padding(.bottom, 6)
                .background(WaveTheme.background)
            }
            .environment(\.waveWindowSize, geometry.size)
            .tint(WaveTheme.accent)
            .background(WaveTheme.background.ignoresSafeArea())
            .fullScreenCover(
                isPresented: Binding(
                    get: { state.playerExpanded },
                    set: { state.playerExpanded = $0 }
                )
            ) {
                NowPlayingView()
                    .environmentObject(state)
            }
            .alert(WaveTheme.loc("Playback"), isPresented: Binding(
                get: { state.playbackError != nil && !state.playerExpanded },
                set: { if !$0 { state.playbackError = nil } }
            )) {
                Button(WaveTheme.loc("Close")) { state.playbackError = nil }
            } message: { Text(state.playbackError ?? "") }
            .alert(WaveTheme.loc("Adding music"), isPresented: Binding(
                get: { state.importMessage != nil },
                set: { if !$0 { state.importMessage = nil } }
            )) {
                Button(WaveTheme.loc("Close")) { state.importMessage = nil }
            } message: {
                Text(state.importMessage ?? "")
            }
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { state.checkSleepTimer() }
            }
            .task {
                await Task.yield()
                if !welcomeDone && state.songs.isEmpty && ProcessInfo.processInfo.environment["WAVE_CAPTURE_PAGE"] == nil {
                    welcomeOpen = true
                }
            }
            .sheet(isPresented: $welcomeOpen, onDismiss: {
                if importAfterWelcome { importAfterWelcome = false; importing = true }
            }) {
                NavigationStack {
                    ScrollView {
                        VStack(alignment: .leading, spacing: 22) {
                            Image(systemName: "waveform")
                                .font(.system(size: 48, weight: .medium))
                                .foregroundStyle(WaveTheme.accent)
                            Text(WaveTheme.loc("Welcome to Wave")).font(.largeTitle.bold())
                            Text(WaveTheme.loc("Your music, your space. Let’s set it up together."))
                                .foregroundStyle(WaveTheme.muted)
                            Button {
                                welcomeDone = true
                                importAfterWelcome = true
                                welcomeOpen = false
                            } label: {
                                Label(WaveTheme.loc("Add my music"), systemImage: "folder.badge.plus")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.borderedProminent)
                            .tint(WaveTheme.accent)
                            Toggle(WaveTheme.loc("Automatic lyrics"), isOn: Binding(get: { state.automaticLyricsEnabled }, set: { state.automaticLyricsEnabled = $0 }))
                                .tint(WaveTheme.accent)
                            Text(WaveTheme.loc("Look up missing lyrics for the song you play. Its title and artist are sent to LRCLIB; your audio stays here."))
                                .font(.footnote).foregroundStyle(WaveTheme.muted)
                            Button(WaveTheme.loc("Explore Wave")) { welcomeDone = true; welcomeOpen = false }
                                .frame(maxWidth: .infinity)
                        }
                        .padding(24)
                        .frame(maxWidth: 560, alignment: .leading)
                    }
                    .background(WaveTheme.background.ignoresSafeArea())
                }
                .interactiveDismissDisabled()
            }
            .fileImporter(
                isPresented: $importing,
                allowedContentTypes: [.audio, UTType(filenameExtension: "webm") ?? .audio, UTType(filenameExtension: "opus") ?? .audio],
                allowsMultipleSelection: true
            ) { result in
                if let urls = try? result.get() { state.importFiles(urls) }
            }
        }
    }
}
