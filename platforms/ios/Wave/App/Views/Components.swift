import SwiftUI
import UIKit
import WaveCore


private struct WaveWindowSizeKey: EnvironmentKey {
    static let defaultValue: CGSize = .zero
}
extension EnvironmentValues {
    var waveWindowSize: CGSize {
        get { self[WaveWindowSizeKey.self] }
        set { self[WaveWindowSizeKey.self] = newValue }
    }
}
private func waveScreenMetrics(_ windowSize: CGSize) -> RemixMetrics {
    let bounds = UIScreen.main.bounds
    let size = windowSize.width > 0 && windowSize.height > 0 ? windowSize : bounds.size
    let scale = UIFontMetrics.default.scaledValue(for: 17) / 17
    return WaveLayout.metrics(width: size.width, height: size.height, fontScale: scale)
}



struct ArtworkView: View {
    let image: UIImage?
    var size: CGFloat = 48
    var corner: CGFloat = 10

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
            } else {
                ZStack {
                    WaveTheme.surfaceRaised
                    Image(systemName: "waveform")
                        .foregroundStyle(WaveTheme.accent.opacity(0.8))
                        .font(.system(size: size * 0.4))
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
    }
}

struct SongRow: View {
    @Environment(\.waveWindowSize) private var windowSize
    @EnvironmentObject private var state: WaveState
    let song: Song
    let onPlay: () -> Void

    var body: some View {
        let metrics = waveScreenMetrics(windowSize)
        HStack(spacing: metrics.gap * 0.6) {
            if state.currentID == song.id && state.isPlaying {
                Image(systemName: "waveform")
                    .foregroundStyle(WaveTheme.accent)
                    .accessibilityHidden(true)
            }
            ArtworkView(
                image: state.artwork(for: song),
                size: min(64, max(40, metrics.coverSize * 0.28)),
                corner: metrics.corner * 0.4
            )
            VStack(alignment: .leading, spacing: 3) {
                Text(song.title)
                    .font(.system(size: metrics.titleSize * 0.78, weight: .semibold))
                    .foregroundStyle(WaveTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(song.artist)
                    .font(.system(size: metrics.bodySize * 0.8))
                    .foregroundStyle(WaveTheme.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            Spacer(minLength: 8)
            if song.isFavorite {
                Image(systemName: "heart.fill")
                    .foregroundStyle(WaveTheme.accent)
                    .font(.system(size: metrics.bodySize * 0.8))
            }
            Button(action: onPlay) {
                Image(systemName: "play.fill")
                    .font(.system(size: metrics.bodySize * 0.8))
                    .frame(minWidth: 44, minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.borderless)
            .accessibilityLabel(WaveTheme.loc("Play {title} by {artist}")
                .replacingOccurrences(of: "{title}", with: song.title)
                .replacingOccurrences(of: "{artist}", with: song.artist))
        }
        .padding(.vertical, metrics.gap * 0.35)
        .contentShape(Rectangle())
        .onTapGesture(perform: onPlay)
        .contextMenu {
            Button { state.enqueue(song) } label: {
                Label(WaveTheme.loc("Add to queue"), systemImage: "text.badge.plus")
            }
            Button { state.toggleFavorite(song) } label: {
                Label(WaveTheme.loc("Favorites"), systemImage: song.isFavorite ? "heart.slash" : "heart")
            }
            Button { state.balanceSong(song) } label: {
                if song.volumeFix == nil {
                    Label(WaveTheme.loc("Balance this song"), systemImage: "waveform")
                } else {
                    Label(WaveTheme.loc("Reanalyze this song"), systemImage: "arrow.clockwise")
                }
            }
            if !state.snapshot.playlists.isEmpty {
                Menu(WaveTheme.loc("Add to playlist")) {
                    ForEach(state.snapshot.playlists) { playlist in
                        Button(playlist.name) { state.addToPlaylist(playlist.id, songID: song.id) }
                            .disabled(playlist.songIDs.contains(song.id))
                    }
                }
            }
        }
    }
}

struct EmptyStateView: View {
    @Environment(\.waveWindowSize) private var windowSize
    let title: String
    let actionTitle: String
    let action: () -> Void

    var body: some View {
        let metrics = waveScreenMetrics(windowSize)
        VStack(spacing: metrics.gap) {
            Image(systemName: "music.note.list")
                .font(.system(size: metrics.heroSize))
                .foregroundStyle(WaveTheme.accent.opacity(0.7))
            Text(title)
                .font(.system(size: metrics.titleSize * 0.9, weight: .semibold))
                .foregroundStyle(WaveTheme.muted)
                .multilineTextAlignment(.center)
            Button(actionTitle, action: action)
                .font(.system(size: metrics.bodySize, weight: .semibold))
                .buttonStyle(.borderedProminent)
                .tint(WaveTheme.accent)
        }
        .frame(maxWidth: .infinity, minHeight: 220)
        .padding(metrics.padding)
    }
}

struct PageHeader: View {
    @Environment(\.waveWindowSize) private var windowSize
    let title: String
    var body: some View {
        let metrics = waveScreenMetrics(windowSize)
        Text(title)
            .font(.system(size: metrics.heroSize * 0.8, weight: .bold))
            .minimumScaleFactor(0.7)
            .lineLimit(2)
            .foregroundStyle(WaveTheme.text)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, metrics.padding)
            .padding(.top, metrics.padding * 0.6)
    }
}

func waveHashHue(_ id: String) -> Double {
    var hash: UInt32 = 2166136261
    for scalar in id.unicodeScalars {
        hash = (hash ^ (UInt32(scalar.value) & 0xff)) &* 16777619
    }
    return Double((hash >> 8) % 360)
}

func waveHue(_ value: Double) -> Double {
    ((value.truncatingRemainder(dividingBy: 360)) + 360).truncatingRemainder(dividingBy: 360)
}

func waveColor(hue: Double, saturation: Double, brightness: Double, opacity: Double = 1) -> Color {
    Color(hue: waveHue(hue) / 360, saturation: saturation, brightness: brightness, opacity: opacity)
}

private func playlistInitials(_ name: String) -> String {
    let kept = name
        .trimmingCharacters(in: .whitespacesAndNewlines)
        .unicodeScalars
        .filter { CharacterSet.letters.contains($0) || CharacterSet.decimalDigits.contains($0) }
    let initials = kept.prefix(2).map { String($0) }.joined().uppercased()
    return initials.isEmpty ? "W" : initials
}

private func sleeveTitle(_ name: String) -> String {
    let cleaned = name.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    return cleaned.rangeOfCharacter(from: CharacterSet.alphanumerics) != nil ? cleaned : playlistInitials(name)
}

private func sleeveFit(_ title: String) -> CGFloat {
    switch title.count {
    case ...10: return 0.104
    case ...16: return 0.078
    case ...24: return 0.062
    case ...40: return 0.050
    default: return 0.042
    }
}

/// The generated Wave sleeve for playlists without artwork: a deep hue derived
/// from the playlist id, a small equalizer motif and the fitted title.
struct PlaylistSleeveView: View {
    let name: String
    let hue: Double
    var size: CGFloat = 52
    var corner: CGFloat = 12

    var body: some View {
        let deep = waveColor(hue: hue, saturation: 0.46, brightness: 0.22)
        let darker = waveColor(hue: hue - 22, saturation: 0.34, brightness: 0.08)
        let accent = waveColor(hue: hue + 8, saturation: 0.82, brightness: 0.78)
        let soft = waveColor(hue: hue - 24, saturation: 0.55, brightness: 0.62)
        let ink = waveColor(hue: hue, saturation: 0.26, brightness: 0.93)
        let heights: [CGFloat] = [0.36, 0.62, 0.92, 0.54, 0.78]
        return ZStack {
            RoundedRectangle(cornerRadius: corner, style: .continuous)
                .fill(LinearGradient(colors: [deep, darker], startPoint: .topLeading, endPoint: .bottomTrailing))
            RoundedRectangle(cornerRadius: corner, style: .continuous)
                .fill(
                    RadialGradient(
                        colors: [accent.opacity(0.5), accent.opacity(0.08), Color.clear],
                        center: UnitPoint(x: 0.78, y: 0.18),
                        startRadius: 2,
                        endRadius: size * 0.75
                    )
                )
            HStack(alignment: .bottom, spacing: size * 0.056) {
                ForEach(0..<5, id: \.self) { index in
                    RoundedRectangle(cornerRadius: size * 0.02, style: .continuous)
                        .fill(LinearGradient(colors: [soft, accent], startPoint: .bottom, endPoint: .top))
                        .opacity(0.72 + Double(index) * 0.07)
                        .frame(width: size * 0.058, height: size * heights[index] * 0.32)
                }
            }
            .offset(y: -size * 0.09)
            VStack {
                Spacer()
                Text(sleeveTitle(name))
                    .font(.system(size: size * sleeveFit(sleeveTitle(name)), weight: .heavy, design: .rounded))
                    .foregroundStyle(ink.opacity(0.96))
                    .lineLimit(2)
                    .minimumScaleFactor(0.55)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(size * 0.062)
            }
        }
        .frame(width: size, height: size)
    }
}

/// A playlist's artwork: the songs' covers divide the square in equal shares
/// (one tile per song, so covers are never padded or repeated below four
/// tiles); playlists whose songs have no artwork fall back to the generated
/// Wave sleeve, tinted with a stable per-playlist hue.
struct PlaylistCoverView: View {
    @EnvironmentObject private var state: WaveState
    let playlist: Playlist
    var size: CGFloat = 52
    var corner: CGFloat = 12

    var body: some View {
        let songs = WaveLibrary.songs(in: playlist, from: state.songs)
        var perSong: [UIImage] = []
        for song in songs.prefix(24) {
            if perSong.count > 4 { break }
            if let image = state.artwork(for: song) { perSong.append(image) }
        }
        var tiles = perSong
        if perSong.count > 4 {
            var distinct: [UIImage] = []
            var seen = Set<String>()
            for song in songs.prefix(24) {
                if distinct.count >= 4 { break }
                guard let image = state.artwork(for: song) else { continue }
                let key = song.artworkName ?? song.id
                if seen.insert(key).inserted { distinct.append(image) }
            }
            if !distinct.isEmpty {
                tiles = (0..<4).map { distinct[$0 % distinct.count] }
            }
        }
        return content(tiles: tiles)
    }

    @ViewBuilder private func content(tiles: [UIImage]) -> some View {
        if tiles.isEmpty {
            PlaylistSleeveView(name: playlist.name, hue: waveHashHue(playlist.id), size: size, corner: corner)
        } else if tiles.count == 1 {
            tile(tiles[0], width: size, height: size)
                .frame(width: size, height: size)
                .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        } else if tiles.count <= 3 {
            HStack(spacing: 0) {
                ForEach(Array(tiles.enumerated()), id: \.offset) { _, image in
                    tile(image, width: size / CGFloat(tiles.count), height: size)
                }
            }
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        } else {
            VStack(spacing: 0) {
                HStack(spacing: 0) {
                    tile(tiles[0], width: size / 2, height: size / 2)
                    tile(tiles[1], width: size / 2, height: size / 2)
                }
                HStack(spacing: 0) {
                    tile(tiles[2], width: size / 2, height: size / 2)
                    tile(tiles[3], width: size / 2, height: size / 2)
                }
            }
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: corner, style: .continuous))
        }
    }

    private func tile(_ image: UIImage, width: CGFloat, height: CGFloat) -> some View {
        Image(uiImage: image)
            .resizable()
            .scaledToFill()
            .frame(width: width, height: height)
            .clipped()
    }
}
