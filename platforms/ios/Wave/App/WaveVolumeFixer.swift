import Foundation
import AVFoundation
import WaveCore




// Analysis side of Fix Volume. Mirrors the web limits (10 minutes / 48 MB)
// and decodes through AVFoundation so the analysis hears what the player plays.
enum WaveVolumeFixer {
    static let maxDurationSeconds: Double = 600
    static let maxFileBytes: Int64 = 48 * 1024 * 1024

    static func eligible(song: Song, fileURL: URL) -> Bool {
        if !(song.duration > 0) || song.duration > maxDurationSeconds { return false }
        if let size = try? FileManager.default.attributesOfItem(atPath: fileURL.path)[.size] as? NSNumber {
            return size.int64Value <= maxFileBytes
        }
        return true
    }

    // Decodes the whole track and measures it. Returns nil when the track is
    // unreadable, too long or silent.
    static func analyze(song: Song, fileURL: URL) -> VolumeFix? {
        guard eligible(song: song, fileURL: fileURL) else { return nil }
        do {
            let file = try AVAudioFile(forReading: fileURL, commonFormat: .pcmFormatFloat32, interleaved: false)
            let format = file.processingFormat
            let sampleRate = format.sampleRate
            let channels = Int(format.channelCount)
            let frames = AVAudioFrameCount(file.length)
            let duration = Double(frames) / max(1, sampleRate)
            if channels <= 0 || sampleRate <= 0 || duration > maxDurationSeconds { return nil }
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames) else { return nil }
            try file.read(into: buffer)
            guard let floatData = buffer.floatChannelData else { return nil }
            var channelArrays: [[Float]] = []
            channelArrays.reserveCapacity(channels)
            for channel in 0..<channels {
                let pointer = floatData[channel]
                channelArrays.append(Array(UnsafeBufferPointer(start: pointer, count: Int(buffer.frameLength))))
            }
            if channelArrays.contains(where: { $0.isEmpty }) { return nil }
            return try VolumeFixAnalyzer.analyze(channels: channelArrays, sampleRate: sampleRate)
        } catch {
            return nil
        }
    }
}
