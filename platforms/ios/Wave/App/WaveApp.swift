import SwiftUI
import WaveCore

@main
struct WaveApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate
    @StateObject private var state = WaveState()
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("wave.appearance") private var appearance = "system"

    private var colorScheme: ColorScheme? {
        #if targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["WAVE_CAPTURE_PAGE"] != nil { return .dark }
        #endif
        return appearance == "dark" ? .dark : appearance == "light" ? .light : nil
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(state)
                .preferredColorScheme(colorScheme)
                .onAppear { state.start() }
                .onChange(of: scenePhase) { _, phase in
                    if phase == .background { state.persist() }
                }
        }
    }
}
