import SwiftUI
import UIKit
import WaveCore

/// The Link devices settings page. Experimental, v2 only, SAS-verified; shows
/// the pairing flow and the on-request loan flow. Audio moves only when a
/// person asks for it, directly between the two devices.
struct LinkDevicesSection: View {
    @EnvironmentObject private var state: WaveState

    var body: some View {
        Section(WaveTheme.loc("Link devices")) {
            LinkDevicesContent(controller: state.link)
        }
    }
}

/// Observes the controller so pairing state changes re-render the section.
private struct LinkDevicesContent: View {
    @ObservedObject var controller: WaveLinkController
    @State private var entry = ""

    var body: some View {
        let ui = controller.ui
        switch ui.phase {
        case .idle, .failed:
            idle(ui)
        case .hosting, .joining, .connecting:
            linking(ui)
        case .confirming:
            confirming(ui)
        case .paired:
            paired(ui)
        }
    }

    @ViewBuilder
    private func idle(_ ui: WaveLinkUI) -> some View {
        Text(WaveTheme.loc("Pair this device with another Wave device to lend songs to each other on request. Pairing uses a one-time safety code you both compare; your audio travels directly between the two devices, never to the service that helps them find each other."))
            .font(.footnote)
            .foregroundStyle(WaveTheme.muted)
        if let error = ui.error {
            Text(error).font(.footnote).foregroundStyle(.red)
        }
        Button(WaveTheme.loc("Show a code to link")) {
            controller.startHost()
        }
        .tint(WaveTheme.accent)
        HStack {
            TextField(WaveTheme.loc("Code"), text: $entry)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .textFieldStyle(.roundedBorder)
            Button(WaveTheme.loc("Link")) {
                controller.startGuest(code: entry)
            }
            .tint(WaveTheme.accent)
            .disabled(entry.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        remembered(ui)
    }

    @ViewBuilder
    private func linking(_ ui: WaveLinkUI) -> some View {
        if ui.role == "host" {
            if ui.waitingRelay || (ui.shortCode.isEmpty && ui.linkCode.isEmpty) {
                Text(WaveTheme.loc("Connecting…")).foregroundStyle(WaveTheme.muted)
            } else if !ui.shortCode.isEmpty {
                Text(WaveTheme.loc("On the other device, choose Link devices and enter this code:"))
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.muted)
                Text(ui.shortCode)
                    .font(.system(.title, design: .monospaced))
                    .fontWeight(.bold)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .textSelection(.enabled)
                Button(WaveTheme.loc("Copy")) { UIPasteboard.general.string = ui.shortCode }
                    .tint(WaveTheme.accent)
                Text(WaveTheme.loc("The code works once and expires after two minutes."))
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.muted)
            } else {
                Text(WaveTheme.loc("This code is long because the devices could not reach the pairing service. Paste it on the other device, or QR/copy it now and paste it back there:"))
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.muted)
                ScrollView {
                    Text(ui.linkCode)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                }
                .frame(maxHeight: 140)
                Button(WaveTheme.loc("Copy")) { UIPasteboard.general.string = ui.linkCode }
                    .tint(WaveTheme.accent)
                Text(WaveTheme.loc("Then paste the reply from the other device here:"))
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.muted)
                TextField(WaveTheme.loc("Reply code"), text: $entry, axis: .vertical)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textFieldStyle(.roundedBorder)
                    .lineLimit(2...4)
                Button(WaveTheme.loc("Connect")) { controller.acceptHostReply(entry) }
                    .tint(WaveTheme.accent)
                    .disabled(entry.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        } else {
            if ui.waitingRelay {
                Text(WaveTheme.loc("Contacting the other device…")).foregroundStyle(WaveTheme.muted)
            } else if !ui.replyCode.isEmpty {
                Text(WaveTheme.loc("Now paste this reply on the first device:"))
                    .font(.footnote)
                    .foregroundStyle(WaveTheme.muted)
                ScrollView {
                    Text(ui.replyCode)
                        .font(.system(.caption, design: .monospaced))
                        .textSelection(.enabled)
                }
                .frame(maxHeight: 140)
                Button(WaveTheme.loc("Copy")) { UIPasteboard.general.string = ui.replyCode }
                    .tint(WaveTheme.accent)
            } else {
                Text(WaveTheme.loc("Waiting for the other device…")).foregroundStyle(WaveTheme.muted)
            }
        }
        Button(WaveTheme.loc("Cancel"), role: .cancel) {
            controller.backToIdle()
        }
    }

    @ViewBuilder
    private func confirming(_ ui: WaveLinkUI) -> some View {
        Text(WaveTheme.loc("Both devices show a six-digit code. If they match, the connection is private between them. If they do not match, stop and nothing was linked."))
            .font(.footnote)
            .foregroundStyle(WaveTheme.muted)
        Text((ui.sas ?? "").chunked(into: 3).joined(separator: "  "))
            .font(.system(.largeTitle, design: .monospaced))
            .fontWeight(.bold)
            .frame(maxWidth: .infinity, alignment: .center)
        Text((WaveTheme.loc("Code for {name}")).replacingOccurrences(of: "{name}", with: ui.peerName ?? WaveTheme.loc("the other device")))
            .font(.footnote)
            .foregroundStyle(WaveTheme.muted)
        Button(WaveTheme.loc("The numbers match")) { controller.confirmPair() }
            .tint(WaveTheme.accent)
        Button(WaveTheme.loc("They don't match — cancel"), role: .destructive) { controller.declinePair() }
    }

    @ViewBuilder
    private func paired(_ ui: WaveLinkUI) -> some View {
        HStack {
            Circle().fill(WaveTheme.accent).frame(width: 10, height: 10)
            Text(WaveTheme.loc("Linked with {name}").replacingOccurrences(of: "{name}", with: ui.peerName ?? WaveTheme.loc("the other device")))
            Spacer()
        }
        if let platform = ui.peerPlatform {
            Text(platform).font(.footnote).foregroundStyle(WaveTheme.muted)
        }
        if let receiving = ui.receiving {
            Text(
                WaveTheme.loc("Receiving “{name}”… ({position})")
                    .replacingOccurrences(of: "{name}", with: receiving)
                    .replacingOccurrences(of: "{position}", with: ui.receivingPosition)
            )
            .font(.footnote)
        }
        if ui.serving > 0 {
            Text(WaveTheme.loc("Sending {count} song(s)…").replacingOccurrences(of: "{count}", with: String(ui.serving)))
                .font(.footnote)
        }
        if !ui.remoteComplete {
            Text(WaveTheme.loc("Loading the song list from the other device…")).foregroundStyle(WaveTheme.muted)
        } else if ui.remoteTracks.isEmpty {
            Text(WaveTheme.loc("The other device has no shareable songs.")).font(.footnote).foregroundStyle(WaveTheme.muted)
        } else {
            Text(WaveTheme.loc("Songs on the other device")).font(.headline)
            ForEach(ui.remoteTracks.prefix(150), id: \.trackId) { track in
                let selected = ui.selected.contains(track.trackId)
                Button {
                    controller.select(trackId: track.trackId)
                } label: {
                    HStack {
                        Image(systemName: selected ? "checkmark.circle.fill" : "circle")
                            .foregroundStyle(selected ? WaveTheme.accent : WaveTheme.muted)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(track.title).lineLimit(1)
                            Text("\(track.artist) · \(formatBytes(track.size))")
                                .font(.footnote)
                                .foregroundStyle(WaveTheme.muted)
                                .lineLimit(1)
                        }
                        Spacer()
                    }
                }
                .buttonStyle(.plain)
            }
            if ui.remoteTracks.count > 150 {
                Text(
                    WaveTheme.loc("Showing the first {count} of {total}.")
                        .replacingOccurrences(of: "{count}", with: "150")
                        .replacingOccurrences(of: "{total}", with: String(ui.remoteTracks.count))
                )
                .font(.footnote)
                .foregroundStyle(WaveTheme.muted)
            }
            Button(
                WaveTheme.loc("Request {count} song(s)").replacingOccurrences(of: "{count}", with: String(ui.selected.count))
            ) {
                controller.requestSelected()
            }
            .tint(WaveTheme.accent)
            .disabled(ui.selected.isEmpty)
        }
        remembered(ui)
        Button(WaveTheme.loc("Unlink"), role: .destructive) { controller.unlink() }
    }

    @ViewBuilder
    private func remembered(_ ui: WaveLinkUI) -> some View {
        if !ui.remembered.isEmpty {
            Text(WaveTheme.loc("Remembered devices")).font(.headline)
            ForEach(ui.remembered) { device in
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(device.name).lineLimit(1)
                        Text(device.platform).font(.footnote).foregroundStyle(WaveTheme.muted)
                    }
                    Spacer()
                    Button(WaveTheme.loc("Forget")) { controller.forget(deviceId: device.deviceId) }
                        .tint(WaveTheme.accent)
                }
            }
        }
    }

    private func formatBytes(_ bytes: UInt64) -> String {
        let kb = Double(bytes) / 1024
        if kb < 1024 { return String(format: "%.0f KB", kb) }
        let mb = kb / 1024
        if mb < 1024 { return String(format: "%.1f MB", mb) }
        return String(format: "%.1f GB", mb / 1024)
    }
}

private extension String {
    func chunked(into size: Int) -> [String] {
        guard size > 0 else { return [self] }
        var result: [String] = []
        var index = startIndex
        while index < endIndex {
            let next = self.index(index, offsetBy: size, limitedBy: endIndex) ?? endIndex
            result.append(String(self[index..<next]))
            index = next
        }
        return result
    }
}
