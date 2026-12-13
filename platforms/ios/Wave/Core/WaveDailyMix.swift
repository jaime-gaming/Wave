import Foundation

public enum WaveDailyMixBasis: String, Sendable, Equatable {
    case genre
    case artist
    case discovery
}

public struct WaveDailyMix: Sendable, Equatable {
    public let id: String
    public let label: String
    public let basis: WaveDailyMixBasis
    public let descriptor: String
    public let songs: [Song]

    public init(id: String, label: String, basis: WaveDailyMixBasis, descriptor: String, songs: [Song]) {
        self.id = id
        self.label = label
        self.basis = basis
        self.descriptor = descriptor
        self.songs = songs
    }
}

/// Daily mixes use the same rules as the other Wave apps: genre groups
/// first (canonical names, pseudo-genres rejected), an artist fallback for
/// libraries without genre tags, a catch-all group when everything else
/// is too small, a per-day seed, artist caps and a flow order sorted by
/// measured BPM when enough songs carry one.
public enum WaveDailyMixBuilder {
    public static let minTracks = 7
    public static let maxTracks = 20
    public static let maxMixes = 3

    /// FNV-1a over UTF-16 code units, the same hash the other apps use.
    public static func hash(_ value: String) -> UInt32 {
        var h: UInt32 = 2166136261
        for unit in value.utf16 {
            h = (h ^ UInt32(unit)) &* 16777619
        }
        return h
    }

    /// Fisher-Yates with the same LCG the other apps use for daily mixes.
    static func seededOrder<T>(_ items: [T], seed: UInt32) -> [T] {
        var order = items
        var state = seed == 0 ? 1 : seed
        var i = order.count - 1
        while i > 0 {
            state = state &* 1664525 &+ 1013904223
            let j = Int(state % UInt32(i + 1))
            order.swapAt(i, j)
            i -= 1
        }
        return order
    }

    private static let pseudoGenre = try! NSRegularExpression(
        pattern: "^(unknown(\\s+(artist|album|title|genre))?|untitled|n/a|null|undefined|other|misc(ellaneous)?|general|genre|daily\\s*mix(\\s*\\d+)?)$",
        options: [.caseInsensitive]
    )

    static func isPseudoGenre(_ genre: String) -> Bool {
        let trimmed = genre.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return true }
        let range = NSRange(trimmed.startIndex..., in: trimmed)
        return pseudoGenre.firstMatch(in: trimmed, options: [], range: range) != nil
    }

    static func missingTag(_ value: String) -> Bool {
        let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return true }
        let lower = trimmed.lowercased()
        let pattern = "^(unknown(\\s(artist|album|title))?|untitled|n/a|null|undefined)$"
        return lower.range(of: pattern, options: .regularExpression) != nil
    }

    /// Canonical key: compatibility-folded, case- and accent-insensitive,
    /// apostrophes removed and runs of non-alphanumerics collapsed.
    static func canonicalKey(_ value: String) -> String {
        let folded = WaveLibrary.normalized(value)
        var output = ""
        output.reserveCapacity(folded.count)
        for scalar in folded.unicodeScalars {
            if CharacterSet.letters.contains(scalar) || CharacterSet.decimalDigits.contains(scalar) {
                output.unicodeScalars.append(scalar)
            } else if output.last != " " {
                output.append(" ")
            }
        }
        return output.trimmingCharacters(in: .whitespaces)
    }

    /// The first credited artist, with bracketed and inline feature tags removed.
    public static func mainArtist(_ value: String) -> String {
        let withoutBracketed = value.replacingOccurrences(
            of: "\\s*[(\\[](feat(uring)?\\.?|ft\\.?)\\s[^)\\]]+[)\\]]",
            with: "",
            options: [.regularExpression, .caseInsensitive]
        )
        for separator in [" feat. ", " feat ", " ft. ", " ft ", " featuring "] {
            if let range = withoutBracketed.range(of: separator, options: .caseInsensitive) {
                return String(withoutBracketed[..<range.lowerBound]).trimmingCharacters(in: .whitespaces)
            }
        }
        return withoutBracketed.trimmingCharacters(in: .whitespaces)
    }

    static func artistKey(_ artist: String) -> String {
        let main = mainArtist(artist)
        let key = canonicalKey(main)
        return key.isEmpty ? canonicalKey(artist) : key
    }

    private static func artistKeyOf(_ song: Song) -> String {
        artistKey(song.artist)
    }

    private static func balanceArtists(_ items: [Song], maxTracks limit: Int) -> [Song] {
        let keys = items.map(artistKeyOf)
        let distinct = Set(keys).filter { !$0.isEmpty }
        if distinct.count <= 1 { return Array(items.prefix(limit)) }
        let softCap: Int
        if distinct.count >= 7 {
            softCap = 3
        } else {
            softCap = max(2, Int(ceil(Double(limit) / Double(distinct.count))) + 1)
        }
        var counts: [String: Int] = [:]
        var primary: [Song] = []
        var overflow: [Song] = []
        for (index, song) in items.enumerated() {
            let key = keys[index]
            let seen = counts[key] ?? 0
            if key.isEmpty || seen < softCap {
                counts[key] = seen + 1
                primary.append(song)
            } else {
                overflow.append(song)
            }
        }
        if primary.count >= limit { return Array(primary.prefix(limit)) }
        let needed = min(limit, items.count) - primary.count
        return primary + overflow.prefix(max(0, needed))
    }

    private static func shapeDailyFlow(_ items: [Song], seed: UInt32) -> [Song] {
        func bpmOf(_ song: Song) -> Double {
            if let bpm = song.bpm, bpm.isFinite, bpm > 0 { return bpm }
            return 0
        }
        let byIntensity = items.sorted { lhs, rhs in
            if bpmOf(lhs) != bpmOf(rhs) { return bpmOf(lhs) < bpmOf(rhs) }
            return false
        }
        let mode = Int(seed % 4)
        switch mode {
        case 0:
            return byIntensity
        case 1:
            return byIntensity.reversed()
        case 2:
            var left: [Song] = []
            var right: [Song] = []
            for (index, track) in byIntensity.enumerated() {
                if index % 2 == 0 { left.append(track) } else { right.insert(track, at: 0) }
            }
            return left + right
        default:
            let low = Array(byIntensity.prefix((byIntensity.count + 1) / 2))
            let high = Array(byIntensity.dropFirst((byIntensity.count + 1) / 2))
            let mixedLow = seededOrder(low, seed: seed ^ 0x9e3779b9)
            let mixedHigh = seededOrder(high, seed: seed ^ 0x85ebca6b)
            var waveOut: [Song] = []
            for index in 0..<max(mixedLow.count, mixedHigh.count) {
                if index < mixedHigh.count { waveOut.append(mixedHigh[index]) }
                if index < mixedLow.count { waveOut.append(mixedLow[index]) }
            }
            return waveOut
        }
    }

    private static func spreadArtistsWide(_ items: [Song]) -> [Song] {
        var remaining = items
        var result: [Song] = []
        while !remaining.isEmpty {
            let recent = result.suffix(4).map(artistKeyOf)
            var bestIndex = 0
            var bestScore = -Double.infinity
            for index in remaining.indices {
                let key = artistKeyOf(remaining[index])
                let lastPos = key.isEmpty ? -1 : recent.lastIndex(of: key) ?? -1
                let spacing = lastPos < 0 ? 5 : recent.count - 1 - lastPos
                let score = Double(spacing) - Double(index) * 0.015
                if score > bestScore {
                    bestScore = score
                    bestIndex = index
                }
            }
            result.append(remaining.remove(at: bestIndex))
        }
        return result
    }

    private static func descriptor(for ordered: [Song]) -> String {
        var parts: [String] = []
        let measured = ordered.compactMap { song -> Double? in
            if let bpm = song.bpm, bpm.isFinite, bpm >= 60, bpm <= 200 { return bpm }
            return nil
        }
        if measured.count >= 2 {
            parts.append("about \(Int((measured.reduce(0, +) / Double(measured.count)).rounded())) BPM")
        }
        parts.append("\(ordered.count) songs")
        return parts.joined(separator: " · ")
    }

    public static func dailyMixes(_ songs: [Song], day: Date = Date(), calendar: Calendar = .current) -> [WaveDailyMix] {
        let unique = songs.reduce(into: [String: Song]()) { accumulator, song in
            if accumulator[song.id] == nil { accumulator[song.id] = song }
        }.values.sorted { $0.id < $1.id }
        guard unique.count >= minTracks else { return [] }
        let components = calendar.dateComponents([.year, .month, .day], from: day)
        let dayKey = String(format: "%04d-%02d-%02d", components.year ?? 0, components.month ?? 0, components.day ?? 0)

        struct Group {
            let id: String
            var label: String
            let basis: WaveDailyMixBasis
            var tracks: [Song] = []
        }
        var genreGroups: [String: Group] = [:]
        var ungrouped: [Song] = []
        for song in unique {
            let genre = song.genre?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if !genre.isEmpty, !isPseudoGenre(genre) {
                let key = canonicalKey(genre)
                if !key.isEmpty {
                    var group = genreGroups[key] ?? Group(id: "genre:\(key)", label: genre, basis: .genre)
                    if genre.localizedCaseInsensitiveCompare(group.label) == .orderedAscending {
                        group.label = genre
                    }
                    group.tracks.append(song)
                    genreGroups[key] = group
                    continue
                }
            }
            ungrouped.append(song)
        }

        var groups: [Group] = genreGroups.values.filter { $0.tracks.count >= minTracks }

        if groups.isEmpty {
            var artistGroups: [String: Group] = [:]
            for song in ungrouped {
                let artist = mainArtist(song.artist).trimmingCharacters(in: .whitespaces)
                guard !artist.isEmpty, !missingTag(artist), !canonicalKey(artist).isEmpty else { continue }
                let key = canonicalKey(artist)
                var group = artistGroups[key] ?? Group(id: "artist:\(key)", label: artist, basis: .artist)
                if artist.localizedCaseInsensitiveCompare(group.label) == .orderedAscending {
                    group.label = artist
                }
                group.tracks.append(song)
                artistGroups[key] = group
            }
            groups = artistGroups.values.filter { $0.tracks.count >= minTracks }
        }

        if groups.isEmpty {
            groups = [Group(id: "daily:everything", label: "Daily Mix", basis: .discovery, tracks: ungrouped)]
                .filter { $0.tracks.count >= minTracks }
        }

        func hasFavorite(_ group: Group) -> Bool {
            group.tracks.contains(where: \.isFavorite)
        }
        func diversity(_ group: Group) -> Int {
            Set(group.tracks.map(artistKeyOf).filter { !$0.isEmpty }).count
        }
        func basisRank(_ basis: WaveDailyMixBasis) -> Int {
            switch basis {
            case .genre: return 2
            case .artist: return 1
            case .discovery: return 0
            }
        }
        let ranked = groups.sorted { lhs, rhs in
            let fav = (hasFavorite(lhs) ? 1 : 0) - (hasFavorite(rhs) ? 1 : 0)
            if fav != 0 { return fav > 0 }
            if basisRank(lhs.basis) != basisRank(rhs.basis) { return basisRank(lhs.basis) > basisRank(rhs.basis) }
            if diversity(lhs) != diversity(rhs) { return diversity(lhs) > diversity(rhs) }
            if lhs.tracks.count != rhs.tracks.count { return lhs.tracks.count > rhs.tracks.count }
            return lhs.id < rhs.id
        }
        guard !ranked.isEmpty else { return [] }
        let selected: [Group]
        if ranked.count > maxMixes {
            selected = [ranked[0]] + Array(seededOrder(Array(ranked.dropFirst()), seed: hash("picks:\(dayKey)")).prefix(maxMixes - 1))
        } else {
            selected = Array(ranked.prefix(maxMixes))
        }

        return selected.map { group in
            let sorted = group.tracks.sorted { $0.id < $1.id }
            let seed = hash("\(dayKey):\(group.id)")
            let shuffled = seededOrder(sorted, seed: seed)
            let target = min(group.tracks.count, 14 + Int(hash("size:\(dayKey):\(group.id)") % 7))
            var ordered = balanceArtists(shuffled, maxTracks: target)
            let measured = group.tracks.filter { song in
                if let bpm = song.bpm, bpm.isFinite, bpm >= 60, bpm <= 200 { return true }
                return false
            }.count
            if measured >= (group.tracks.count + 1) / 2 {
                ordered = shapeDailyFlow(ordered, seed: seed)
            }
            ordered = Array(spreadArtistsWide(ordered).prefix(maxTracks))
            return WaveDailyMix(
                id: group.id,
                label: group.label,
                basis: group.basis,
                descriptor: descriptor(for: ordered),
                songs: ordered
            )
        }
    }
}
