import Foundation
import XCTest
@testable import WaveCore

final class WaveVolumeFixTests: XCTestCase {
    private func sine(amplitude: Double, seconds: Double = 4, sampleRate: Double = 44_100) -> [[Float]] {
        let frames = Int(seconds * sampleRate)
        return [
            (0..<frames).map { index in
                Float(amplitude * sin(2.0 * Double.pi * 1_000.0 * Double(index) / sampleRate))
            },
        ]
    }

    func testQuietRecordingsAreBoostedTowardTheTarget() throws {
        let fix = try VolumeFixAnalyzer.analyze(channels: sine(amplitude: 0.01), sampleRate: 44_100)
        XCTAssertEqual(fix.action, "boost")
        XCTAssertTrue(fix.applied)
        XCTAssertGreaterThan(fix.gain, 1.0)
        XCTAssertEqual(fix.algorithmVersion, VOLUME_FIX_VERSION)
    }

    func testBalancedRecordingsAreLeftAlone() throws {
        let fix = try VolumeFixAnalyzer.analyze(channels: sine(amplitude: 0.43), sampleRate: 44_100)
        XCTAssertEqual(fix.action, "balanced")
        XCTAssertFalse(fix.applied)
        XCTAssertEqual(fix.gain, 1.0, accuracy: 0.0)
    }

    func testHotRecordingsAreTrimmed() throws {
        let fix = try VolumeFixAnalyzer.analyze(channels: sine(amplitude: 0.99), sampleRate: 44_100)
        XCTAssertEqual(fix.action, "trim")
        XCTAssertTrue(fix.applied)
        XCTAssertLessThan(fix.gain, 1.0)
    }

    func testSilenceIsRejected() {
        XCTAssertThrowsError(try VolumeFixAnalyzer.analyze(channels: sine(amplitude: 0), sampleRate: 44_100)) { error in
            XCTAssertEqual(error as? VolumeFixError, .silent)
        }
    }

    func testASongKeepsItsFixThroughJsonCoding() throws {
        let original = Song(
            id: "measured",
            title: "Measured",
            artist: "Artist",
            duration: 123,
            fileName: "measured.mp3",
            volumeFix: VolumeFix(
                gain: 2.5,
                rmsDb: -28.4,
                peakDb: -12.1,
                lufs: -22.6,
                applied: true,
                limiterAssisted: false,
                action: "boost",
                algorithmVersion: VOLUME_FIX_VERSION,
                measuredAt: 1_758_460_000_000
            )
        )
        let data = try JSONEncoder().encode([original])
        let restored = try JSONDecoder().decode([Song].self, from: data).first
        XCTAssertEqual(restored?.volumeFix, original.volumeFix)
    }

    func testASongWithAQuietPartGetsPerSectionGains() throws {
        let sampleRate = 44_100.0
        let frames = Int(sampleRate)
        let loud = (0..<frames).map { index in
            Float(0.42 * sin(2.0 * Double.pi * 1_000.0 * Double(index) / sampleRate))
        }
        let quiet = (0..<frames).map { index in
            Float(0.02 * sin(2.0 * Double.pi * 1_000.0 * Double(index) / sampleRate))
        }
        let fix = try VolumeFixAnalyzer.analyze(channels: [loud + quiet], sampleRate: sampleRate)
        let sections = try XCTUnwrap(fix.sections)
        let boosted = sections.filter { $0.gain > 1.2 }
        XCTAssertFalse(boosted.isEmpty)
        for section in boosted {
            XCTAssertGreaterThanOrEqual(section.start, 0.6)
        }
        for pair in zip(sections, sections.dropFirst()) {
            XCTAssertEqual(pair.0.end, pair.1.start, accuracy: 1e-9)
        }
    }

    func testAUniformRecordingCarriesNoSections() throws {
        let fix = try VolumeFixAnalyzer.analyze(channels: sine(amplitude: 0.43), sampleRate: 44_100)
        XCTAssertNil(fix.sections)
    }

    func testASongWithoutAFixDecodesFromALegacyLibrary() throws {
        let legacy = """
        [{"id":"legacy","title":"Legacy","artist":"Artist","album":"","duration":42,"fileName":"legacy.mp3","isFavorite":false,"addedAt":"2026-01-01T00:00:00Z"}]
        """.data(using: .utf8)!
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let songs = try decoder.decode([Song].self, from: legacy)
        XCTAssertEqual(songs.first?.volumeFix, nil)
    }
}
