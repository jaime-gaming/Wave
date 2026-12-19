#if canImport(Darwin)
import Darwin
#elseif canImport(Glibc)
import Glibc
#endif
import Foundation







// Line-for-line port of src/audio/volumeAnalysis.ts (Fix Volume, version 3).
// Any change here must land in the TypeScript reference first; the unit tests
// compare this implementation against the same signals.
public let VOLUME_FIX_VERSION = 4
public let VOLUME_FIX_SECTION_ATTACK_SECONDS = 0.3
public let VOLUME_FIX_SECTION_RELEASE_SECONDS = 1.0
public let VOLUME_FIX_MAX_SECTIONS = 64
public let VOLUME_FIX_TARGET_LUFS = -11.0
public let VOLUME_FIX_BALANCED_MIN_LUFS = -13.0
public let VOLUME_FIX_BALANCED_MAX_LUFS = -7.5
public let VOLUME_FIX_HOT_CEILING_LUFS = -8.5
public let VOLUME_FIX_MAX_BOOST_LINEAR = 5.0
public let VOLUME_FIX_MIN_ATTENUATION_LINEAR = 0.55
public let VOLUME_FIX_MIN_GAIN_DELTA_DB = 0.6

public struct VolumeFixSection: Codable, Equatable, Hashable, Sendable {
    public var start: Double
    public var end: Double
    public var gain: Double

    public init(start: Double, end: Double, gain: Double) {
        self.start = start
        self.end = end
        self.gain = gain
    }
}

public struct VolumeFix: Codable, Equatable, Hashable, Sendable {
    public var gain: Double
    public var sections: [VolumeFixSection]?
    public var rmsDb: Double
    public var peakDb: Double
    public var lufs: Double
    public var applied: Bool
    public var limiterAssisted: Bool
    public var action: String
    public var algorithmVersion: Int
    public var measuredAt: Int64

    public init(
        gain: Double,
        rmsDb: Double,
        peakDb: Double,
        lufs: Double,
        applied: Bool,
        limiterAssisted: Bool,
        action: String,
        algorithmVersion: Int,
        measuredAt: Int64,
        sections: [VolumeFixSection]? = nil
    ) {
        self.gain = gain
        self.sections = sections
        self.rmsDb = rmsDb
        self.peakDb = peakDb
        self.lufs = lufs
        self.applied = applied
        self.limiterAssisted = limiterAssisted
        self.action = action
        self.algorithmVersion = algorithmVersion
        self.measuredAt = measuredAt
    }
}

private struct Biquad {
    let b0: Double
    let b1: Double
    let b2: Double
    let a1: Double
    let a2: Double
}

public enum VolumeFixError: Error, Equatable {
    case noAudio
    case silent
    case invalidSample(String)
}

private func kWeightHighShelf(sampleRate: Double) -> Biquad {
    let fc = min(1681.974450955533, sampleRate * 0.42)
    let dbGain = 3.999843853973347
    let q = 0.7071752369554196
    let a = pow(10.0, dbGain / 40.0)
    let w0 = 2 * Double.pi * fc / sampleRate
    let cosW = cos(w0)
    let sinW = sin(w0)
    let alpha = (sinW / 2) * sqrt((a + 1 / a) * (1 / q - 1) + 2)
    let twoSqrtAAlpha = 2 * sqrt(a) * alpha

    let b0 = a * (a + 1 + (a - 1) * cosW + twoSqrtAAlpha)
    let b1 = -2 * a * (a - 1 + (a + 1) * cosW)
    let b2 = a * (a + 1 + (a - 1) * cosW - twoSqrtAAlpha)
    let a0 = a + 1 - (a - 1) * cosW + twoSqrtAAlpha
    let a1 = 2 * (a - 1 - (a + 1) * cosW)
    let a2 = a + 1 - (a - 1) * cosW - twoSqrtAAlpha

    return Biquad(b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0)
}

private func kWeightHighPass(sampleRate: Double) -> Biquad {
    let fc = min(38.13547087602444, sampleRate * 0.25)
    let q = 0.5003270373238773
    let w0 = 2 * Double.pi * fc / sampleRate
    let cosW = cos(w0)
    let sinW = sin(w0)
    let alpha = sinW / (2 * q)

    let b0 = (1 + cosW) / 2
    let b1 = -(1 + cosW)
    let b2 = (1 + cosW) / 2
    let a0 = 1 + alpha
    let a1 = -2 * cosW
    let a2 = 1 - alpha

    return Biquad(b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0)
}

private func applyBiquad(input: [Float], frames: Int, f: Biquad, out: inout [Double]) {
    var x1 = 0.0
    var x2 = 0.0
    var y1 = 0.0
    var y2 = 0.0
    for i in 0..<frames {
        let x0 = Double(input[i])
        let y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
        out[i] = y0
        x2 = x1; x1 = x0; y2 = y1; y1 = y0
    }
}

private func applyBiquad(input: [Double], frames: Int, f: Biquad, out: inout [Double]) {
    var x1 = 0.0
    var x2 = 0.0
    var y1 = 0.0
    var y2 = 0.0
    for i in 0..<frames {
        let x0 = input[i]
        let y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
        out[i] = y0
        x2 = x1; x1 = x0; y2 = y1; y1 = y0
    }
}

// Mirrors JavaScript Math.round (half away from zero) for positive inputs.
private func roundHalfUp(_ value: Double) -> Int64 {
    Int64(floor(value + 0.5))
}

private func estimateTruePeak(channel: [Float]) throws -> Double {
    let frames = channel.count
    var peak = 0.0
    for i in 0..<frames {
        let s = Double(channel[i])
        if !s.isFinite { throw VolumeFixError.invalidSample("Audio could not be measured safely.") }
        let magnitude = abs(s)
        if magnitude > peak { peak = magnitude }
        if i >= 1 && i + 2 < frames && magnitude > 0.25 {
            // A cubic estimate at quarter-sample intervals catches inter-sample
            // peaks that a single midpoint misses. This is an estimate, not a
            // standards-certified true-peak measurement.
            let a = Double(channel[i - 1]), b = Double(channel[i]), c = Double(channel[i + 1]), d = Double(channel[i + 2])
            for quarter in 1...3 {
                let t = Double(quarter) / 4.0
                let sample =
                    0.5
                    * (2 * b
                        + (-a + c) * t
                        + (2 * a - 5 * b + 4 * c - d) * t * t
                        + (-a + 3 * b - 3 * c + d) * t * t * t)
                let inter = abs(sample)
                if inter > peak { peak = inter }
            }
        }
    }
    return peak
}

public enum VolumeFixAnalyzer {
    public static func analyze(channels: [[Float]], sampleRate: Double) throws -> VolumeFix {
        if channels.isEmpty || !sampleRate.isFinite || sampleRate <= 0 {
            throw VolumeFixError.noAudio
        }
        let frames = channels.map(\.count).min() ?? 0
        if frames <= 0 { throw VolumeFixError.noAudio }

        let shelf = kWeightHighShelf(sampleRate: sampleRate)
        let hp = kWeightHighPass(sampleRate: sampleRate)

        var peak = 0.0
        var weightedChannels: [[Double]] = []
        var temp = [Double](repeating: 0, count: frames)

        for channel in channels {
            let chPeak = try estimateTruePeak(channel: channel)
            if chPeak > peak { peak = chPeak }
            applyBiquad(input: channel, frames: frames, f: shelf, out: &temp)
            var filtered = [Double](repeating: 0, count: frames)
            applyBiquad(input: temp, frames: frames, f: hp, out: &filtered)
            weightedChannels.append(filtered)
        }

        if peak < 0.0001 { throw VolumeFixError.silent }

        let blockSize = max(1, min(frames, Int(roundHalfUp(sampleRate * 0.4))))
        let hopSize = max(1, Int(roundHalfUp(Double(blockSize) / 4.0)))
        var blockEnergies: [Double] = []
        var rawEnergies: [Double] = []
        var blockPeaks: [Double] = []
        var blockStartFrames: [Int] = []

        var start = 0
        while start < frames {
            let end = min(frames, start + blockSize)
            let count = end - start
            if Double(count) < Double(blockSize) / 2.0 && !blockEnergies.isEmpty { break }
            var kSum = 0.0
            var rawSum = 0.0
            var blockPeak = 0.0
            for c in channels.indices {
                let kCh = weightedChannels[c]
                let rCh = channels[c]
                var chKSum = 0.0
                var chRawSum = 0.0
                for i in start..<end {
                    let kv = kCh[i]
                    let rv = Double(rCh[i])
                    chKSum += kv * kv
                    chRawSum += rv * rv
                    let magnitude = abs(rv)
                    if magnitude > blockPeak { blockPeak = magnitude }
                }
                kSum += chKSum / Double(count)
                rawSum += chRawSum / Double(count)
            }
            blockEnergies.append(kSum / Double(channels.count))
            rawEnergies.append(rawSum / Double(channels.count))
            blockPeaks.append(blockPeak)
            blockStartFrames.append(start)
            if end >= frames { break }
            start += hopSize
        }

        let fineWindow = max(1, Int(roundHalfUp(sampleRate * 0.05)))
        var shortPeaks: [Double] = []
        var fineStart = 0
        while fineStart < frames {
            let end = min(frames, fineStart + fineWindow)
            var winPeak = 0.0
            for ch in channels {
                for i in fineStart..<end {
                    let sampleMagnitude = abs(Double(ch[i]))
                    if sampleMagnitude > winPeak { winPeak = sampleMagnitude }
                }
            }
            if winPeak > 0.001 { shortPeaks.append(winPeak) }
            fineStart += fineWindow
        }

        let maxRaw = rawEnergies.max() ?? 0
        let audibleRaw = rawEnergies.filter { $0 > max(1e-8, maxRaw * 0.01) }
        if audibleRaw.isEmpty { throw VolumeFixError.silent }
        let rms = sqrt(audibleRaw.reduce(0, +) / Double(audibleRaw.count))
        let rmsDb = 20 * log10(max(1e-9, rms))
        let peakDb = 20 * log10(max(1e-9, peak))

        let absGateEnergy = pow(10.0, (-70 + 0.691) / 10.0)
        let afterAbs = blockEnergies.filter { $0 > absGateEnergy }
        if afterAbs.isEmpty { throw VolumeFixError.silent }
        let ungatedMean = afterAbs.reduce(0, +) / Double(afterAbs.count)

        let relGateEnergy = ungatedMean * 0.1
        let afterRel = afterAbs.filter { $0 > relGateEnergy }
        let gatedMean = afterRel.isEmpty ? ungatedMean : afterRel.reduce(0, +) / Double(afterRel.count)
        let lufs = -0.691 + 10 * log10(max(1e-12, gatedMean))

        shortPeaks.sort()
        let sustainedPeak: Double
        if !shortPeaks.isEmpty {
            let index = min(shortPeaks.count - 1, Int(floor(Double(shortPeaks.count) * 0.9)))
            sustainedPeak = shortPeaks[index]
        } else {
            sustainedPeak = peak
        }

        let linearCeiling = pow(10.0, -1.0 / 20.0) / peak
        var gain = 1.0
        var action = "balanced"
        var applied = false
        var limiterAssisted = false

        if lufs < VOLUME_FIX_BALANCED_MIN_LUFS {
            let desiredGain = min(VOLUME_FIX_MAX_BOOST_LINEAR, pow(10.0, (VOLUME_FIX_TARGET_LUFS - lufs) / 20.0))
            if desiredGain <= linearCeiling {
                gain = desiredGain
            } else if sustainedPeak < peak * 0.72 {
                let sustainedCeiling = pow(10.0, -1.5 / 20) / max(sustainedPeak, 0.001)
                gain = min(min(desiredGain, sustainedCeiling), max(1.0, linearCeiling * 2.0))
                limiterAssisted = gain > linearCeiling
            } else {
                gain = max(1.0, min(desiredGain, linearCeiling))
            }
            let deltaDb = 20 * log10(gain)
            if deltaDb >= VOLUME_FIX_MIN_GAIN_DELTA_DB {
                applied = true
                action = "boost"
            } else {
                gain = 1.0
                applied = false
                limiterAssisted = false
                action = "balanced"
            }
        } else if lufs > VOLUME_FIX_BALANCED_MAX_LUFS {
            let desiredGain = max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, pow(10.0, (VOLUME_FIX_HOT_CEILING_LUFS - lufs) / 20.0))
            let peakSafe = min(desiredGain, max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, linearCeiling))
            let deltaDb = abs(20 * log10(peakSafe))
            if peakSafe < 1 && deltaDb >= VOLUME_FIX_MIN_GAIN_DELTA_DB {
                gain = peakSafe
                applied = true
                action = "trim"
            }
        }

        let sections = buildLiftSections(
            blockEnergies: blockEnergies,
            blockPeaks: blockPeaks,
            blockStartFrames: blockStartFrames,
            hopSize: hopSize,
            sampleRate: sampleRate,
            totalFrames: frames
        )

        return VolumeFix(
            gain: (gain * 10000).rounded(.toNearestOrAwayFromZero) / 10000,
            rmsDb: (rmsDb * 100).rounded(.toNearestOrAwayFromZero) / 100,
            peakDb: (peakDb * 100).rounded(.toNearestOrAwayFromZero) / 100,
            lufs: (lufs * 100).rounded(.toNearestOrAwayFromZero) / 100,
            applied: applied,
            limiterAssisted: limiterAssisted,
            action: action,
            algorithmVersion: VOLUME_FIX_VERSION,
            measuredAt: Int64(Date().timeIntervalSince1970 * 1000),
            sections: sections.isEmpty ? nil : sections
        )
    }
}


private let kSectionToleranceDb = [0.5, 1.5, 3.0]

private func roundTo(_ value: Double, places: Int) -> Double {
    let factor = pow(10.0, Double(places))
    return (value * factor).rounded(.toNearestOrAwayFromZero) / factor
}

private func decibels(_ gain: Double) -> Double {
    20 * log10(max(1e-9, gain))
}

// Per-section lift: the quiet parts of a song are boosted towards the same
// target the whole-track correction uses, instead of leaving the average gain
// to carry them. Silent blocks are left alone so dead air is never raised,
// and every edge is smoothed with attack/release constants so the lift never
// arrives with a click. Line-for-line port of the TypeScript reference.
func buildLiftSections(
    blockEnergies: [Double],
    blockPeaks: [Double],
    blockStartFrames: [Int],
    hopSize: Int,
    sampleRate: Double,
    totalFrames: Int
) -> [VolumeFixSection] {
    if blockEnergies.isEmpty { return [] }
    let absGateEnergy = pow(10.0, (-70 + 0.691) / 10.0)
    let dt = Double(hopSize) / sampleRate
    let attack = 1 - exp(-dt / VOLUME_FIX_SECTION_ATTACK_SECONDS)
    let release = 1 - exp(-dt / VOLUME_FIX_SECTION_RELEASE_SECONDS)

    let desired = blockEnergies.enumerated().map { index, energy -> Double in
        if energy <= absGateEnergy { return 1 } // dead air stays dead air
        let stLufs = -0.691 + 10 * log10(max(1e-12, energy))
        if stLufs < VOLUME_FIX_BALANCED_MIN_LUFS {
            var want = min(VOLUME_FIX_MAX_BOOST_LINEAR, pow(10.0, (VOLUME_FIX_TARGET_LUFS - stLufs) / 20.0))
            let headroom = pow(10.0, -1.5 / 20.0) / max(blockPeaks[index], 0.001)
            want = min(want, max(1.0, min(VOLUME_FIX_MAX_BOOST_LINEAR, headroom)))
            return want
        }
        if stLufs > VOLUME_FIX_BALANCED_MAX_LUFS {
            return min(1.0, max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, pow(10.0, (VOLUME_FIX_HOT_CEILING_LUFS - stLufs) / 20.0)))
        }
        return 1
    }

    var smoothed: [Double] = []
    var prev = desired[0]
    for want in desired {
        let coefficient = want > prev ? attack : release
        prev += (want - prev) * coefficient
        smoothed.append(prev)
    }

    let hopSeconds = Double(hopSize) / sampleRate
    let totalSeconds = Double(totalFrames) / sampleRate

    for toleranceDb in kSectionToleranceDb {
        var sections: [VolumeFixSection] = []
        var current: VolumeFixSection? = nil
        var weighted = 0.0
        var weight = 0.0
        for index in smoothed.indices {
            let gain = roundTo(smoothed[index], places: 4)
            let start = Double(blockStartFrames[index]) / sampleRate
            let isLast = index == smoothed.count - 1
            let end = isLast ? totalSeconds : min(totalSeconds, start + hopSeconds)
            if var open = current, abs(decibels(gain / open.gain)) <= toleranceDb {
                weighted += gain * hopSeconds
                weight += hopSeconds
                open.gain = roundTo(weighted / weight, places: 4)
                open.end = roundTo(end, places: 2)
                current = open
                continue
            }
            if let open = current, abs(decibels(open.gain)) >= VOLUME_FIX_MIN_GAIN_DELTA_DB {
                sections.append(open)
            }
            current = VolumeFixSection(start: roundTo(start, places: 2), end: roundTo(end, places: 2), gain: gain)
            weighted = gain * hopSeconds
            weight = hopSeconds
        }
        if let open = current, abs(decibels(open.gain)) >= VOLUME_FIX_MIN_GAIN_DELTA_DB {
            sections.append(open)
        }
        if sections.count <= VOLUME_FIX_MAX_SECTIONS { return sections }
    }
    return []
}

public func sectionGainAt(_ sections: [VolumeFixSection], time: Double) -> Double {
    for section in sections {
        if time >= section.start && time < section.end { return section.gain }
    }
    return 1
}
