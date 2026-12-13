import Foundation

public enum RemixPeriod: String, CaseIterable, Sendable {
    case weekly
    case monthly
    case yearly
}

public struct RemixSongRank: Sendable, Equatable {
    public let song: Song
    public let seconds: TimeInterval
    public let plays: Int

    public init(song: Song, seconds: TimeInterval, plays: Int) {
        self.song = song
        self.seconds = seconds
        self.plays = plays
    }
}

public struct RemixArtistRank: Sendable, Equatable {
    public let name: String
    public let seconds: TimeInterval
    public let plays: Int

    public init(name: String, seconds: TimeInterval, plays: Int) {
        self.name = name
        self.seconds = seconds
        self.plays = plays
    }
}

public struct RecapGenre: Sendable, Equatable {
    public let genre: String
    public let seconds: TimeInterval
    public let plays: Int

    public init(genre: String, seconds: TimeInterval, plays: Int) {
        self.genre = genre
        self.seconds = seconds
        self.plays = plays
    }
}

public struct RemixRecap: Sendable {
    public let period: RemixPeriod
    public let start: Date
    public let end: Date
    public let seconds: TimeInterval
    public let plays: Int
    public let tracks: Int
    public let artists: Int
    public let previousSeconds: TimeInterval
    public let days: [TimeInterval]
    public let hours: [Int]
    public let genres: [RecapGenre]
    public let topSongs: [RemixSongRank]
    public let topArtists: [RemixArtistRank]
    public let songs: [Song]

    public init(
        period: RemixPeriod,
        start: Date,
        end: Date,
        seconds: TimeInterval,
        plays: Int,
        tracks: Int,
        artists: Int,
        previousSeconds: TimeInterval,
        days: [TimeInterval],
        hours: [Int],
        genres: [RecapGenre],
        topSongs: [RemixSongRank],
        topArtists: [RemixArtistRank],
        songs: [Song]
    ) {
        self.period = period
        self.start = start
        self.end = end
        self.seconds = seconds
        self.plays = plays
        self.tracks = tracks
        self.artists = artists
        self.previousSeconds = previousSeconds
        self.days = days
        self.hours = hours
        self.genres = genres
        self.topSongs = topSongs
        self.topArtists = topArtists
        self.songs = songs
    }
}

/// Remix recaps use the same rules as the other Wave apps: weekly is a
/// rolling 7-day window ending today, months and years are calendar
/// periods, songs rank by plays then seconds then title, the mix is the
/// 12 most played songs padded from the all-time top when the period is
/// quiet, the same rolling rules the other Wave apps use.
public enum WaveRecap {
    public static let remixLength = 12

    public static func summarize(
        songs: [Song],
        history: [HistoryEntry],
        period: RemixPeriod,
        now: Date = Date(),
        calendar: Calendar = .current
    ) -> RemixRecap {
        let today = calendar.startOfDay(for: now)
        let monthlyDays = calendar.range(of: .day, in: .month, for: today)?.count ?? 30
        var bucketCount = 7
        let component: Calendar.Component
        switch period {
        case .weekly: component = .day
        case .monthly:
            component = .day
            bucketCount = monthlyDays
        case .yearly:
            component = .month
            bucketCount = 12
        }
        let (start, end): (Date, Date) = {
            switch period {
            case .weekly:
                let end = today
                let start = calendar.date(byAdding: .day, value: -6, to: end) ?? end
                let finish = calendar.date(byAdding: .day, value: 1, to: end) ?? now
                return (start, finish)
            case .monthly:
                let start = calendar.date(from: calendar.dateComponents([.year, .month], from: today)) ?? today
                let finish = calendar.date(byAdding: .month, value: 1, to: start) ?? now
                return (start, finish)
            case .yearly:
                let start = calendar.date(from: calendar.dateComponents([.year], from: today)) ?? today
                let finish = calendar.date(byAdding: .year, value: 1, to: start) ?? now
                return (start, finish)
            }
        }()
        let prevStart: Date
        let prevFinish: Date
        switch period {
        case .weekly:
            prevFinish = start
            prevStart = calendar.date(byAdding: .day, value: -7, to: start) ?? start
        case .monthly:
            prevFinish = start
            prevStart = calendar.date(byAdding: .month, value: -1, to: start) ?? start
        case .yearly:
            prevFinish = start
            prevStart = calendar.date(byAdding: .year, value: -1, to: start) ?? start
        }

        let byID = Dictionary(songs.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var days = Array(repeating: 0.0, count: bucketCount)
        var hours = Array(repeating: 0, count: 24)
        var secondsBySong: [String: TimeInterval] = [:]
        var playsBySong: [String: Int] = [:]
        var lastPlayedBySong: [String: Date] = [:]
        var secondsByArtist: [String: TimeInterval] = [:]
        var playsByArtist: [String: Int] = [:]
        var artistNames: [String: String] = [:]
        var genreTotals: [String: (label: String, seconds: TimeInterval, plays: Int)] = [:]
        var totalSeconds: TimeInterval = 0
        var totalPlays = 0
        var previousSeconds: TimeInterval = 0

        for entry in history {
            guard let song = byID[entry.songID] else { continue }
            let seconds = entry.seconds.map { $0.isFinite ? max(0, $0) : 0 }
                ?? max(0, song.duration) * (entry.completed ? 1 : 0.5)
            if entry.playedAt >= prevStart, entry.playedAt < prevFinish { previousSeconds += seconds }
            guard entry.playedAt >= start, entry.playedAt < end else { continue }
            let offset: Int
            switch component {
            case .month:
                offset = calendar.dateComponents([.month], from: start, to: entry.playedAt).month ?? 0
            default:
                offset = calendar.dateComponents([.day], from: start, to: entry.playedAt).day ?? 0
            }
            if offset >= 0, offset < bucketCount { days[offset] += seconds }
            let hour = calendar.component(.hour, from: entry.playedAt)
            if hour >= 0, hour < 24 { hours[hour] += 1 }
            totalSeconds += seconds
            totalPlays += 1
            secondsBySong[song.id, default: 0] += seconds
            playsBySong[song.id, default: 0] += 1
            lastPlayedBySong[song.id] = max(lastPlayedBySong[song.id] ?? .distantPast, entry.playedAt)
            for artist in WaveLibrary.artistCredits(song.artist.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "Unknown artist" : song.artist) {
                let key = artist.lowercased()
                if artistNames[key] == nil { artistNames[key] = artist }
                secondsByArtist[key, default: 0] += seconds
                playsByArtist[key, default: 0] += 1
            }
            if let genre = song.genre?.trimmingCharacters(in: .whitespacesAndNewlines), !genre.isEmpty,
               !Self.isPseudoGenre(genre) {
                var key = Self.canonicalKey(genre)
                if key.isEmpty { key = genre.lowercased() }
                var entryTotals = genreTotals[key] ?? (genre, 0, 0)
                entryTotals.seconds += seconds
                entryTotals.plays += 1
                genreTotals[key] = entryTotals
            }
        }

        var rankedSongs: [RemixSongRank] = []
        for (id, seconds) in secondsBySong {
            guard let song = byID[id] else { continue }
            rankedSongs.append(RemixSongRank(song: song, seconds: seconds, plays: playsBySong[id] ?? 0))
        }
        rankedSongs.sort { lhs, rhs in
            if lhs.plays != rhs.plays { return lhs.plays > rhs.plays }
            if lhs.seconds != rhs.seconds { return lhs.seconds > rhs.seconds }
            return (lastPlayedBySong[lhs.song.id] ?? .distantPast) > (lastPlayedBySong[rhs.song.id] ?? .distantPast)
        }
        var rankedArtists: [RemixArtistRank] = []
        for (name, seconds) in secondsByArtist {
            rankedArtists.append(RemixArtistRank(name: artistNames[name] ?? name, seconds: seconds, plays: playsByArtist[name] ?? 0))
        }
        rankedArtists.sort { lhs, rhs in
            if lhs.plays != rhs.plays { return lhs.plays > rhs.plays }
            return lhs.seconds > rhs.seconds
        }

        var mix = rankedSongs.prefix(remixLength).map(\.song)
        if mix.count < remixLength {
            var allPlays: [String: Int] = [:]
            var allSeconds: [String: TimeInterval] = [:]
            var allLastPlayed: [String: Date] = [:]
            for entry in history {
                allPlays[entry.songID, default: 0] += 1
                let seconds = entry.seconds.map { $0.isFinite ? max(0, $0) : 0 }
                    ?? max(0, byID[entry.songID]?.duration ?? 0) * (entry.completed ? 1 : 0.5)
                allSeconds[entry.songID, default: 0] += seconds
                allLastPlayed[entry.songID] = max(allLastPlayed[entry.songID] ?? .distantPast, entry.playedAt)
            }
            var seen = Set(mix.map(\.id))
            let fill = allPlays.keys
                .compactMap { byID[$0] }
                .sorted { lhs, rhs in
                    let lp = allPlays[lhs.id] ?? 0, rp = allPlays[rhs.id] ?? 0
                    if lp != rp { return lp > rp }
                    let ls = allSeconds[lhs.id] ?? 0, rs = allSeconds[rhs.id] ?? 0
                    if ls != rs { return ls > rs }
                    return (allLastPlayed[lhs.id] ?? .distantPast) > (allLastPlayed[rhs.id] ?? .distantPast)
                }
            for song in fill {
                if mix.count >= remixLength { break }
                guard seen.insert(song.id).inserted else { continue }
                mix.append(song)
            }
        }

        let genres = genreTotals.values
            .map { RecapGenre(genre: $0.label, seconds: $0.seconds, plays: $0.plays) }
            .sorted { $0.seconds == $1.seconds ? $0.plays > $1.plays : $0.seconds > $1.seconds }

        return RemixRecap(
            period: period,
            start: start,
            end: end,
            seconds: totalSeconds,
            plays: totalPlays,
            tracks: secondsBySong.count,
            artists: secondsByArtist.count,
            previousSeconds: previousSeconds,
            days: days,
            hours: hours,
            genres: genres,
            topSongs: Array(rankedSongs.prefix(period == .weekly ? 8 : 12)),
            topArtists: Array(rankedArtists.prefix(period == .weekly ? 3 : 5)),
            songs: mix
        )
    }

    private static func isPseudoGenre(_ genre: String) -> Bool {
        let trimmed = genre.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        if trimmed.isEmpty { return true }
        if trimmed.range(of: "^(unknown(\\s+artist|\\s+genre)?|other|misc|miscellaneous|general|genre|daily\\s*mix(\\s*\\d+)?)$", options: .regularExpression) != nil {
            return true
        }
        return false
    }

    private static func canonicalKey(_ value: String) -> String {
        let folded = WaveLibrary.normalized(value)
        var output = ""
        output.reserveCapacity(folded.count)
        for scalar in folded.unicodeScalars {
            if CharacterSet.letters.contains(scalar) || CharacterSet.decimalDigits.contains(scalar) {
                output.unicodeScalars.append(scalar)
            } else {
                output.append(" ")
            }
        }
        return output.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }
}
