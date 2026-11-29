import SwiftUI
import WebKit
import WaveCore

private struct OnlineVideo: Decodable, Identifiable {
    let videoId: String
    let title: String
    let author: String
    var id: String { videoId }
}

private struct OnlineSearchResponse: Decodable {
    let items: [OnlineVideo]
}

struct SearchView: View {
    @EnvironmentObject private var state: WaveState
    @State private var query = ""
    @AppStorage("wave.recentSearches") private var recentSearchData = "[]"
    @State private var onlineResults: [OnlineVideo] = []
    @State private var selectedVideo: OnlineVideo?
    @State private var showOnlineNotice = false
    @State private var searchingOnline = false
    @State private var onlineMessage: String?

    private var recentSearches: [String] {
        (try? JSONDecoder().decode([String].self, from: Data(recentSearchData.utf8))) ?? []
    }

    private func rememberSearch(_ value: String) {
        let searches = WaveLibrary.recentSearches(recentSearches, adding: value)
        if let data = try? JSONEncoder().encode(searches), let text = String(data: data, encoding: .utf8) {
            recentSearchData = text
        }
    }

    private var results: [Song] {
        WaveLibrary.search(WaveLibrary.sorted(state.songs, by: .title), query: query)
    }

    var body: some View {
        NavigationStack {
            List {
                if query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    if !recentSearches.isEmpty {
                        Section {
                            ForEach(recentSearches, id: \.self) { term in
                                Button { query = term; rememberSearch(term) } label: {
                                    Label(term, systemImage: "clock.arrow.circlepath")
                                }
                            }
                            Button(WaveTheme.loc("Clear")) { recentSearchData = "[]" }
                        } header: {
                            Text(WaveTheme.loc("Recent searches"))
                        } footer: {
                            Text(WaveTheme.loc("Recent searches stay on this device."))
                        }
                        .listRowBackground(WaveTheme.background)
                    }
                    Section(WaveTheme.loc("Recently added")) {
                        let recent = Array(WaveLibrary.sorted(state.songs, by: .added).prefix(8))
                        ForEach(recent) { song in
                            SongRow(song: song) { state.playSelection(recent, startingAt: song) }
                        }
                    }
                    .listRowBackground(WaveTheme.background)
                } else {
                    Section(WaveTheme.loc("Songs")) {
                        ForEach(results) { song in
                            SongRow(song: song) { state.playSelection(results, startingAt: song) }
                        }
                        if results.isEmpty {
                            Text(WaveTheme.loc("No songs yet")).foregroundStyle(WaveTheme.muted)
                        }
                    }
                    .listRowBackground(WaveTheme.background)
                    let matchingArtists = WaveLibrary.artists(in: state.songs).filter { $0.localizedStandardContains(query) }
                    if !matchingArtists.isEmpty {
                        Section(WaveTheme.loc("Artists")) {
                            ForEach(matchingArtists, id: \.self) { artist in
                                let songs = WaveLibrary.songs(by: artist, in: state.songs)
                                NavigationLink(artist) {
                                    List(songs) { song in
                                        SongRow(song: song) { state.playSelection(songs, startingAt: song) }
                                            .listRowBackground(WaveTheme.background)
                                    }
                                    .scrollContentBackground(.hidden)
                                    .background(WaveTheme.background.ignoresSafeArea())
                                    .navigationTitle(artist)
                                }
                            }
                        }.listRowBackground(WaveTheme.background)
                    }
                    let matchingAlbums = WaveLibrary.albumGroups(in: state.songs).filter {
                        $0.title.localizedStandardContains(query) || $0.artist.localizedStandardContains(query)
                    }
                    if !matchingAlbums.isEmpty {
                        Section(WaveTheme.loc("Albums")) {
                            ForEach(matchingAlbums) { album in
                                NavigationLink {
                                    List(album.songs) { song in
                                        SongRow(song: song) { state.playSelection(album.songs, startingAt: song) }
                                            .listRowBackground(WaveTheme.background)
                                    }
                                    .scrollContentBackground(.hidden)
                                    .background(WaveTheme.background.ignoresSafeArea())
                                    .navigationTitle(album.title)
                                } label: {
                                    VStack(alignment: .leading) {
                                        Text(album.title)
                                        Text(album.artist).font(.caption).foregroundStyle(WaveTheme.muted)
                                    }
                                }
                            }
                        }.listRowBackground(WaveTheme.background)
                    }
                    let matchingPlaylists = WaveLibrary.searchPlaylists(state.snapshot.playlists, query: query)
                    if !matchingPlaylists.isEmpty {
                        Section(WaveTheme.loc("Playlists")) {
                            ForEach(matchingPlaylists) { playlist in
                                NavigationLink(playlist.name) {
                                    PlaylistDetailView(playlistID: playlist.id)
                                }
                            }
                        }.listRowBackground(WaveTheme.background)
                    }
                    Section(WaveTheme.loc("YouTube")) {
                        if let videoID = WaveLibrary.youtubeVideoID(from: query) {
                            Button(WaveTheme.loc("Play")) {
                                if state.isPlaying { state.togglePlayPause() }
                                selectedVideo = OnlineVideo(videoId: videoID, title: WaveTheme.loc("YouTube"), author: "YouTube")
                            }
                        } else {
                            Button(WaveTheme.loc("Search online")) { showOnlineNotice = true }
                                .disabled(searchingOnline || query.trimmingCharacters(in: .whitespacesAndNewlines).count < 2)
                        }
                        if searchingOnline { ProgressView() }
                        if let onlineMessage { Text(onlineMessage).foregroundStyle(WaveTheme.muted) }
                        ForEach(onlineResults) { video in
                            Button {
                                if state.isPlaying { state.togglePlayPause() }
                                selectedVideo = video
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(video.title).foregroundStyle(WaveTheme.text)
                                    Text(video.author).font(.caption).foregroundStyle(WaveTheme.muted)
                                }
                            }
                        }
                    }
                    .listRowBackground(WaveTheme.background)
                }
            }
            .listStyle(.plain)
            .scrollContentBackground(.hidden)
            .background(WaveTheme.background.ignoresSafeArea())
            .searchable(text: $query, prompt: WaveTheme.loc("Search your music"))
            .onChange(of: query) { _, _ in onlineResults = []; onlineMessage = nil }
            .onSubmit(of: .search) { rememberSearch(query) }
            .navigationTitle(WaveTheme.loc("Search"))
            .alert(WaveTheme.loc("Search online"), isPresented: $showOnlineNotice) {
                Button(WaveTheme.loc("Cancel"), role: .cancel) {}
                Button(WaveTheme.loc("Search online")) { Task { await searchOnline(query) } }
            } message: {
                Text(WaveTheme.loc("Your search is sent to Wave and YouTube. Playing a video connects to YouTube."))
            }
            .sheet(item: $selectedVideo) { video in
                NavigationStack {
                    YouTubePlayer(videoID: video.videoId)
                        .navigationTitle(video.title)
                        .navigationBarTitleDisplayMode(.inline)
                        .toolbar { Button(WaveTheme.loc("Close")) { selectedVideo = nil } }
                }
            }
        }
    }

    @MainActor
    private func searchOnline(_ phrase: String) async {
        searchingOnline = true
        onlineMessage = nil
        defer { searchingOnline = false }
        do {
            var request = URLRequest(url: URL(string: "https://wave.jaime-gaming.com/api/youtube-search")!, timeoutInterval: 12)
            request.httpMethod = "POST"
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(["q": String(phrase.prefix(180))])
            let (bytes, response) = try await URLSession.shared.bytes(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw URLError(.badServerResponse) }
            var data = Data()
            for try await byte in bytes {
                guard data.count < 200_000 else { throw URLError(.dataLengthExceedsMaximum) }
                data.append(byte)
            }
            let decoded = try JSONDecoder().decode(OnlineSearchResponse.self, from: data)
            guard query == phrase else { return }
            onlineResults = Array(decoded.items.prefix(15)).filter { video in
                video.videoId.range(of: "^[A-Za-z0-9_-]{11}$", options: .regularExpression) != nil
            }
            if onlineResults.isEmpty { onlineMessage = WaveTheme.loc("No matching songs found. Try another search or paste a YouTube link.") }
        } catch {
            if query == phrase { onlineMessage = WaveTheme.loc("Search is unreachable right now.") }
        }
    }
}


private struct YouTubePlayer: UIViewRepresentable {
    let videoID: String

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        let web = WKWebView(frame: .zero, configuration: configuration)
        web.loadHTMLString("""
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>html,body{margin:0;background:#0f121c;height:100%}iframe{width:100%;height:100%;border:0}</style>
        <iframe src="https://www.youtube-nocookie.com/embed/\(videoID)?playsinline=1" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>
        """, baseURL: URL(string: "https://wave.jaime-gaming.com/"))
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

private struct CatalogueItem: Decodable, Identifiable {
    let trackId: Int
    let trackName: String
    let artistName: String
    let collectionName: String?
    var id: Int { trackId }
}

private struct CatalogueResponse: Decodable {
    let results: [CatalogueItem]
}


struct CatalogueView: View {
    @EnvironmentObject private var state: WaveState
    @Environment(\.dismiss) private var dismiss
    let song: Song
    @State private var query = ""
    @State private var results: [CatalogueItem] = []
    @State private var selected: CatalogueItem?
    @State private var confirmSearch = false
    @State private var searching = false
    @State private var message: String?

    var body: some View {
        NavigationStack {
            List {
                TextField(WaveTheme.loc("Search your music"), text: $query)
                Button(WaveTheme.loc("Search online")) { confirmSearch = true }
                    .disabled(searching || query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if searching { ProgressView() }
                if let message { Text(message).foregroundStyle(WaveTheme.muted) }
                ForEach(results) { result in
                    Button {
                        selected = result
                    } label: {
                        VStack(alignment: .leading) {
                            Text(result.trackName).foregroundStyle(WaveTheme.text)
                            Text("\(result.artistName) · \(result.collectionName ?? "")")
                                .font(.caption).foregroundStyle(WaveTheme.muted)
                        }
                    }
                }
            }
            .navigationTitle(WaveTheme.loc("Find song metadata"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(WaveTheme.loc("Close")) { dismiss() } }
            .onAppear { query = "\(song.artist) \(song.title)" }
            .onChange(of: query) { _, _ in results = []; message = nil }
            .alert(WaveTheme.loc("Search online"), isPresented: $confirmSearch) {
                Button(WaveTheme.loc("Cancel"), role: .cancel) {}
                Button(WaveTheme.loc("Search online")) { Task { await searchCatalogue(query) } }
            } message: {
                Text(WaveTheme.loc("Your search is sent to the iTunes catalogue. Your audio is never sent."))
            }
            .alert(WaveTheme.loc("Apply metadata?"), isPresented: Binding(
                get: { selected != nil }, set: { if !$0 { selected = nil } }
            )) {
                Button(WaveTheme.loc("Cancel"), role: .cancel) { selected = nil }
                Button(WaveTheme.loc("Apply")) {
                    if let selected {
                        state.applyCatalogue(songID: song.id, title: selected.trackName, artist: selected.artistName, album: selected.collectionName ?? "")
                    }
                    selected = nil
                    dismiss()
                }
            } message: {
                Text(selected.map { "\($0.trackName) — \($0.artistName)" } ?? "")
            }
        }
    }

    @MainActor
    private func searchCatalogue(_ phrase: String) async {
        searching = true
        message = nil
        defer { searching = false }
        do {
            var components = URLComponents(string: "https://itunes.apple.com/search")!
            components.queryItems = [URLQueryItem(name: "term", value: String(phrase.prefix(180))), URLQueryItem(name: "entity", value: "song"), URLQueryItem(name: "limit", value: "20")]
            guard let url = components.url else { throw URLError(.badURL) }
            let (bytes, response) = try await URLSession.shared.bytes(for: URLRequest(url: url, timeoutInterval: 12))
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw URLError(.badServerResponse) }
            var data = Data()
            for try await byte in bytes {
                guard data.count < 300_000 else { throw URLError(.dataLengthExceedsMaximum) }
                data.append(byte)
            }
            let answer = try JSONDecoder().decode(CatalogueResponse.self, from: data)
            guard query == phrase else { return }
            results = Array(answer.results.prefix(20))
            if results.isEmpty { message = WaveTheme.loc("No results") }
        } catch {
            if query == phrase { message = WaveTheme.loc("Search is unreachable right now.") }
        }
    }
}
