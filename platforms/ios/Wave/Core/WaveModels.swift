import Foundation






public struct Song: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var title: String
    public var artist: String
    public var album: String
    public var duration: TimeInterval

    public var fileName: String
    public var artworkName: String?
    public var lyrics: String?
    public var isFavorite: Bool

    public var bpm: Double?
    public var barOffset: TimeInterval?
    public var genre: String?
    public var addedAt: Date
    public var volumeFix: VolumeFix?

    public init(
        id: String = UUID().uuidString,
        title: String,
        artist: String = "Unknown artist",
        album: String = "",
        duration: TimeInterval = 0,
        fileName: String,
        artworkName: String? = nil,
        lyrics: String? = nil,
        isFavorite: Bool = false,
        bpm: Double? = nil,
        barOffset: TimeInterval? = nil,
        genre: String? = nil,
        addedAt: Date = Date(),
        volumeFix: VolumeFix? = nil
    ) {
        self.id = id
        self.title = title
        self.artist = artist
        self.album = album
        self.duration = duration
        self.fileName = fileName
        self.artworkName = artworkName
        self.lyrics = lyrics
        self.isFavorite = isFavorite
        self.bpm = bpm
        self.barOffset = barOffset
        self.genre = genre
        self.addedAt = addedAt
        self.volumeFix = volumeFix
    }
}

public struct Playlist: Codable, Identifiable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var songIDs: [String]
    public var createdAt: Date

    public init(id: String = UUID().uuidString, name: String, songIDs: [String] = [], createdAt: Date = Date()) {
        self.id = id
        self.name = name
        self.songIDs = songIDs
        self.createdAt = createdAt
    }
}

public struct HistoryEntry: Codable, Hashable, Sendable {
    public var songID: String
    public var playedAt: Date
    public var completed: Bool
    // Older history entries did not store the actual listening duration.
    public var seconds: TimeInterval?

    public init(songID: String, playedAt: Date = Date(), completed: Bool = false, seconds: TimeInterval? = nil) {
        self.songID = songID
        self.playedAt = playedAt
        self.completed = completed
        self.seconds = seconds
    }
}


public struct LibrarySnapshot: Codable, Sendable {
    public var songs: [Song]
    public var playlists: [Playlist]
    public var history: [HistoryEntry]

    public init(songs: [Song] = [], playlists: [Playlist] = [], history: [HistoryEntry] = []) {
        self.songs = songs
        self.playlists = playlists
        self.history = history
    }

    public static let empty = LibrarySnapshot()
}
