import SwiftUI
import WaveCore

struct LibraryView: View {
    @EnvironmentObject private var state: WaveState
    @Binding var importing: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var creatingPlaylist = false
    @State private var playlistName = ""
    @State private var playlistToDelete: Playlist?

    private let sections: [(LibrarySection, String)] = [
        (.songs, "Songs"), (.albums, "Albums"), (.artists, "Artists"),
        (.playlists, "Playlists"), (.favorites, "Favorites")
    ]

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                PageHeader(title: WaveTheme.loc("Library"))
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) {
                        ForEach(sections, id: \.0) { section, title in
                            Button {
                                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { state.librarySection = section }
                            } label: {
                                Text(WaveTheme.loc(title))
                                    .font(.subheadline.weight(.semibold))
                                    .padding(.horizontal, 15)
                                    .frame(minHeight: 44)
                                    .background(state.librarySection == section ? WaveTheme.accent.opacity(0.22) : WaveTheme.surfaceRaised, in: Capsule())
                            }
                            .foregroundStyle(state.librarySection == section ? WaveTheme.accent : WaveTheme.text)
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(state.librarySection == section ? .isSelected : [])
                        }
                    }
                    .padding(.horizontal)
                }

                List {
                    switch state.librarySection {
                    case .songs: songRows
                    case .albums: albumRows
                    case .artists: artistRows
                    case .playlists: playlistRows
                    case .favorites: favoriteRows
                    }
                }
                .listStyle(.plain)
                .scrollContentBackground(.hidden)
            }
            .background(WaveTheme.background.ignoresSafeArea())
            .alert(WaveTheme.loc("Create playlist"), isPresented: $creatingPlaylist) {
                TextField(WaveTheme.loc("Playlist name"), text: $playlistName)
                Button(WaveTheme.loc("Cancel"), role: .cancel) { playlistName = "" }
                Button(WaveTheme.loc("Create playlist")) {
                    state.createPlaylist(name: playlistName)
                    playlistName = ""
                }
            }
            .confirmationDialog(
                WaveTheme.loc("Delete this playlist? Your songs will remain in your library."),
                isPresented: Binding(get: { playlistToDelete != nil }, set: { if !$0 { playlistToDelete = nil } }),
                titleVisibility: .visible
            ) {
                Button(WaveTheme.loc("Delete"), role: .destructive) {
                    if let playlistToDelete { state.deletePlaylist(playlistToDelete.id) }
                    playlistToDelete = nil
                }
                Button(WaveTheme.loc("Cancel"), role: .cancel) { playlistToDelete = nil }
            }
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button { importing = true } label: {
                        Label(WaveTheme.loc("Add music"), systemImage: "plus")
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var songRows: some View {
        let songs = WaveLibrary.sorted(state.songs, by: .title)
        if songs.isEmpty {
            EmptyStateView(
                title: WaveTheme.loc("No songs yet"),
                actionTitle: WaveTheme.loc("Import music"),
                action: { importing = true }
            )
        } else {
            ForEach(songs) { song in
                SongRow(song: song) { state.playSelection(songs, startingAt: song) }
                    .listRowBackground(WaveTheme.background)
                    .swipeActions {
                        Button { state.enqueue(song) } label: {
                            Label(WaveTheme.loc("Add to queue"), systemImage: "text.badge.plus")
                        }
                        .tint(WaveTheme.accent)
                        Button { state.toggleFavorite(song) } label: {
                            Label(WaveTheme.loc("Favorites"), systemImage: "heart")
                        }
                        .tint(.pink)
                    }
            }
        }
    }

    @ViewBuilder
    private var favoriteRows: some View {
        let favorites = WaveLibrary.sorted(state.songs.filter(\.isFavorite), by: .title)
        if favorites.isEmpty {
            Text(WaveTheme.loc("No favorites yet"))
                .foregroundStyle(WaveTheme.muted)
                .listRowBackground(WaveTheme.background)
        } else {
            ForEach(favorites) { song in
                SongRow(song: song) { state.playSelection(favorites, startingAt: song) }
                    .listRowBackground(WaveTheme.background)
                    .swipeActions {
                        Button { state.toggleFavorite(song) } label: {
                            Label(WaveTheme.loc("Favorites"), systemImage: "heart.slash")
                        }
                        .tint(.pink)
                    }
            }
        }
    }

    @ViewBuilder
    private var albumRows: some View {
        ForEach(WaveLibrary.albumGroups(in: state.songs)) { album in
            let title = album.title.isEmpty ? WaveTheme.loc("Unknown album") : album.title
            NavigationLink {
                songList(album.songs, title: title)
            } label: {
                VStack(alignment: .leading, spacing: 4) {
                    Text(title)
                    Text(album.artist).font(.caption).foregroundStyle(WaveTheme.muted)
                }
            }
            .foregroundStyle(WaveTheme.text)
            .listRowBackground(WaveTheme.background)
        }
    }

    @ViewBuilder
    private var artistRows: some View {
        ForEach(WaveLibrary.artists(in: state.songs), id: \.self) { artist in
            NavigationLink(artist) {
                songList(WaveLibrary.songs(by: artist, in: state.songs), title: artist)
            }
            .foregroundStyle(WaveTheme.text)
            .listRowBackground(WaveTheme.background)
        }
    }

    @ViewBuilder
    private var playlistRows: some View {
        ForEach(state.snapshot.playlists) { playlist in
            NavigationLink {
                PlaylistDetailView(playlistID: playlist.id)
            } label: {
                HStack(spacing: 12) {
                    PlaylistCoverView(playlist: playlist, size: 52, corner: 14)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(playlist.name).font(.headline).lineLimit(2)
                        Text("\(WaveLibrary.songs(in: playlist, from: state.songs).count) \(WaveTheme.loc("songs"))")
                            .font(.caption).foregroundStyle(WaveTheme.muted)
                    }
                }
                .padding(.vertical, 5)
            }
            .foregroundStyle(WaveTheme.text)
            .listRowBackground(WaveTheme.background)
            .swipeActions(allowsFullSwipe: false) {
                Button(role: .destructive) { playlistToDelete = playlist } label: {
                    Label(WaveTheme.loc("Delete"), systemImage: "trash")
                }
            }
        }
        Button(WaveTheme.loc("Create playlist")) {
            playlistName = ""
            creatingPlaylist = true
        }
        .listRowBackground(WaveTheme.background)
    }

    @ViewBuilder
    private func songList(_ songs: [Song], title: String) -> some View {
        List(songs) { song in
            SongRow(song: song) { state.playSelection(songs, startingAt: song) }
                .listRowBackground(WaveTheme.background)
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(WaveTheme.background)
        .navigationTitle(title)
    }
}


struct PlaylistDetailView: View {
    @EnvironmentObject private var state: WaveState
    @Environment(\.colorScheme) private var colorScheme
    let playlistID: String

    var body: some View {
        let playlist = state.snapshot.playlists.first { $0.id == playlistID }
        let songs = playlist.map { WaveLibrary.songs(in: $0, from: state.songs) } ?? []
        let accent = waveColor(
            hue: waveHashHue(playlist?.id ?? "wave") + 8,
            saturation: 0.7,
            brightness: colorScheme == .dark ? 0.78 : 0.42
        )
        List {
            if let playlist {
                HStack(spacing: 14) {
                    PlaylistCoverView(playlist: playlist, size: 96, corner: 20)
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(playlist.name)
                            .font(.title3.bold())
                            .foregroundStyle(WaveTheme.text)
                            .lineLimit(2)
                        Text("\(songs.count) \(WaveTheme.loc("songs"))")
                            .font(.subheadline)
                            .foregroundStyle(accent)
                    }
                    Spacer(minLength: 0)
                }
                .listRowSeparator(.hidden)
                .listRowBackground(WaveTheme.background)
            }
            if !songs.isEmpty {
                HStack(spacing: 10) {
                    Button {
                        state.playSelection(songs, shuffled: false)
                    } label: {
                        Label(WaveTheme.loc("Play"), systemImage: "play.fill")
                            .font(.headline)
                            .frame(maxWidth: .infinity, minHeight: 50)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(WaveTheme.background)
                    .background(accent, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                    Button {
                        state.playSelection(songs.shuffled(), shuffled: false)
                    } label: {
                        Image(systemName: "shuffle")
                            .frame(width: 48, height: 50)
                    }
                    .buttonStyle(.plain)
                    .foregroundStyle(WaveTheme.accent)
                    .background(WaveTheme.surfaceRaised, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                    .accessibilityLabel(WaveTheme.loc("Shuffle"))
                }
                .listRowSeparator(.hidden)
                .listRowBackground(WaveTheme.background)
            }
            if songs.isEmpty {
                Text(WaveTheme.loc("No songs yet"))
                    .foregroundStyle(WaveTheme.muted)
                    .listRowBackground(WaveTheme.background)
            } else {
                ForEach(Array(songs.enumerated()), id: \.offset) { _, song in
                    SongRow(song: song) { state.playSelection(songs, startingAt: song) }
                        .listRowBackground(WaveTheme.background)
                }
                .onDelete { state.removeFromPlaylist(playlistID, at: $0) }
                .onMove { state.moveInPlaylist(playlistID, from: $0, to: $1) }
            }
        }
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .background(WaveTheme.background.ignoresSafeArea())
        .navigationTitle(playlist?.name ?? WaveTheme.loc("Playlists"))
        .toolbar { EditButton() }
    }
}
