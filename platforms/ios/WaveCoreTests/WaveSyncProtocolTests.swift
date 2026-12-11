import XCTest
@testable import WaveCore

/// Roundtrip contracts for the v2 application-frame layer: every builder must
/// produce a frame its own strict parser accepts. These are the exact pairs the
/// pairing session seals and unseals, so a drift here breaks cross-device links.
final class WaveSyncProtocolTests: XCTestCase {
    // Values wrap with truncatingIfNeeded; a plain UInt8(Int) traps above 255.
    private let payload = Data((0..<10).map { UInt8(truncatingIfNeeded: $0 * 37 + 11) })

    private func makeMeta() -> WaveSyncProtocol.TransferMeta {
        // 10 bytes, 4 bytes per chunk -> three chunks (4 + 4 + 2).
        WaveSyncProtocol.TransferMeta(
            loanId: "loan-1",
            trackId: "track-1",
            size: UInt64(payload.count),
            sha256: WaveSyncProtocol.sha256Hex(payload),
            chunkSize: 4,
            chunkCount: 3,
            mime: "audio/mpeg"
        )
    }

    private func entry(_ id: Int) -> WaveSyncProtocol.LibraryEntry {
        WaveSyncProtocol.LibraryEntry(
            trackId: "track-\(id)",
            title: "Title \(id)",
            artist: "Artist \(id)",
            album: "Album \(id)",
            duration: 123,
            size: 10_000_000
        )
    }

    func testTransferStartFrameParsesBack() throws {
        let meta = makeMeta()
        let frame = WaveSyncProtocol.transferStartFrame(meta)
        guard case let .transferStart(parsed) = WaveSyncProtocol.parseApplicationFrame(frame) else {
            return XCTFail("transfer-start frame did not parse")
        }
        XCTAssertEqual(parsed, meta)
    }

    func testLibraryIndexFrameParsesBack() throws {
        let entries = [entry(1), entry(2)]
        let frame = WaveSyncProtocol.libraryIndexFrame(entries, complete: true)
        guard case let .libraryIndex(parsed, complete) = WaveSyncProtocol.parseApplicationFrame(frame) else {
            return XCTFail("library-index frame did not parse")
        }
        XCTAssertTrue(complete)
        XCTAssertEqual(parsed, entries)
    }

    func testLoanOfferFrameParsesBack() throws {
        let request = WaveSyncProtocol.LoanRequest(
            loanId: "loan-1",
            trackId: "track-1",
            deviceId: "device-1",
            size: 10_000_000,
            title: "Title 1",
            artist: "Artist 1"
        )
        let frame = WaveSyncProtocol.loanOfferFrame([request])
        guard case let .loanOffer(parsed) = WaveSyncProtocol.parseApplicationFrame(frame) else {
            return XCTFail("loan-offer frame did not parse")
        }
        XCTAssertEqual(parsed, [request])
    }

    func testTransferChunkFrameParsesBack() throws {
        let chunk = Data(payload.prefix(4))
        let frame = WaveSyncProtocol.transferChunkFrame(loanId: "loan-1", index: 0, data: chunk)
        guard case let .transferChunk(loanId, index, data) = WaveSyncProtocol.parseApplicationFrame(frame) else {
            return XCTFail("transfer-chunk frame did not parse")
        }
        XCTAssertEqual(loanId, "loan-1")
        XCTAssertEqual(index, 0)
        XCTAssertEqual(Data(base64Encoded: data), chunk)
    }

    func testTransferCompleteAndAbortFramesParseBack() throws {
        let digest = WaveSyncProtocol.sha256Hex(payload)
        let completeFrame = WaveSyncProtocol.transferCompleteFrame(loanId: "loan-1", sha256: digest)
        guard case let .transferComplete(completeLoan, completeDigest) = WaveSyncProtocol.parseApplicationFrame(completeFrame) else {
            return XCTFail("transfer-complete frame did not parse")
        }
        XCTAssertEqual(completeLoan, "loan-1")
        XCTAssertEqual(completeDigest, digest)

        let abortFrame = WaveSyncProtocol.transferAbortFrame(loanId: "loan-1", reason: "Nope")
        guard case let .transferAbort(abortLoan, reason) = WaveSyncProtocol.parseApplicationFrame(abortFrame) else {
            return XCTFail("transfer-abort frame did not parse")
        }
        XCTAssertEqual(abortLoan, "loan-1")
        XCTAssertEqual(reason, "Nope")
    }

    func testPongFrameParsesBack() throws {
        let frame = WaveSyncProtocol.pongFrame(at: 42)
        guard case let .pong(at) = WaveSyncProtocol.parseApplicationFrame(frame) else {
            return XCTFail("pong frame did not parse")
        }
        XCTAssertEqual(at, 42)
    }

    func testPaginationCompletesOnLastPage() throws {
        // 250 entries at ~200 bytes each with a 4 KB page budget forces several pages.
        let pages = WaveSyncProtocol.paginateLibraryIndex((1...250).map(entry), budgetBytes: 4 * 1024)
        XCTAssertGreaterThan(pages.count, 1)
        for (index, page) in pages.enumerated() {
            XCTAssertEqual(page.complete, index == pages.count - 1)
            XCTAssertFalse(page.entries.isEmpty)
        }
        let all = pages.flatMap(\.entries)
        XCTAssertEqual(all, (1...250).map(entry))
    }

    func testPaginationOfEmptyIndexProducesOneCompletePage() throws {
        let pages = WaveSyncProtocol.paginateLibraryIndex([])
        XCTAssertEqual(pages.count, 1)
        XCTAssertTrue(pages[0].complete)
        XCTAssertTrue(pages[0].entries.isEmpty)
    }

    func testSignalRoundTrip() throws {
        let json = """
        {"candidates":[],"description":{"sdp":"v=0\\r\\no=- 1 2 IN IP4 127.0.0.1\\r\\n","type":"offer"},"mode":"offer"}
        """
        let signal = try XCTUnwrap(WaveSyncProtocol.encodeSignal(json))
        XCTAssertTrue(signal.hasPrefix("wave1."))
        let decoded = try WaveSyncProtocol.decodeSignal(signal)
        let (mode, sdp) = try WaveSyncProtocol.readWire(decoded)
        XCTAssertEqual(mode, "offer")
        XCTAssertEqual(sdp, "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n")
    }

    func testDecodeSignalRejectsGarbage() {
        XCTAssertThrowsError(try WaveSyncProtocol.decodeSignal("not-a-wave-code"))
        XCTAssertThrowsError(try WaveSyncProtocol.decodeSignal("wave1.x.AAAA"))
    }

    func testAssemblerReassemblesOutOfOrderChunks() throws {
        let meta = makeMeta()
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("wave-tests-\(UUID().uuidString)", isDirectory: true)
        let assembler = try WaveTransferAssembler(meta: meta, directory: directory)
        defer { assembler.abort() }
        let chunk = { (index: Int) in self.payload.subdata(in: (index * 4)..<min(self.payload.count, (index + 1) * 4)) }
        try assembler.push(index: 2, data: chunk(2))
        try assembler.push(index: 0, data: chunk(0))
        try assembler.push(index: 1, data: chunk(1))
        XCTAssertThrowsError(try assembler.push(index: 1, data: chunk(1))) { error in
            XCTAssertEqual(error as? WaveTransferAssembler.AssemblyError, .duplicate)
        }
        XCTAssertThrowsError(try assembler.push(index: 3, data: chunk(2))) { error in
            XCTAssertEqual(error as? WaveTransferAssembler.AssemblyError, .outOfRange)
        }
        let file = try assembler.finish()
        defer { try? FileManager.default.removeItem(at: file) }
        XCTAssertEqual(try Data(contentsOf: file), payload)
    }

    func testAssemblerRejectsCorruption() throws {
        var tampered = payload
        tampered[3] ^= 0xFF
        let meta = WaveSyncProtocol.TransferMeta(
            loanId: "loan-2",
            trackId: "track-2",
            size: UInt64(tampered.count),
            sha256: WaveSyncProtocol.sha256Hex(payload),
            chunkSize: 4,
            chunkCount: 3,
            mime: nil
        )
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("wave-tests-\(UUID().uuidString)", isDirectory: true)
        let assembler = try WaveTransferAssembler(meta: meta, directory: directory)
        defer { assembler.abort() }
        try assembler.push(index: 0, data: tampered.subdata(in: 0..<4))
        try assembler.push(index: 1, data: tampered.subdata(in: 4..<8))
        try assembler.push(index: 2, data: tampered.subdata(in: 8..<tampered.count))
        XCTAssertThrowsError(try assembler.finish()) { error in
            XCTAssertEqual(error as? WaveTransferAssembler.AssemblyError, .corrupted)
        }
    }
}
