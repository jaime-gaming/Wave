import Foundation
import AVFoundation
import WaveCore







// AVAudioEngine-based transport. Two decks (current / arriving) run through
// per-deck EQ nodes so Fix Volume can boost a quiet recording above unity
// (AVAudioPlayer.volume caps at 1). Pause freezes a node; position is tracked
// with an anchor pair (position + wall clock) so seeking and pause/resume are
// frame-accurate without consuming the file.
@MainActor
final class AudioPlayer: ObservableObject {
    @Published private(set) var isPlaying = false
    @Published private(set) var time: TimeInterval = 0
    @Published private(set) var mixProgress: Double?
    @Published var volume: Float = 1 {
        didSet { applyVolumes() }
    }

    private final class Deck {
        let node = AVAudioPlayerNode()
        let eq = AVAudioUnitEQ(numberOfBands: 1)
        var file: AVAudioFile?
        var sampleRate: Double = 44_100
        var duration: TimeInterval = 0
        var fixGain: Float = 1
        var anchorPosition: TimeInterval = 0
        var anchorWall: Date = Date()
        var fade: Float = 1

        var position: TimeInterval {
            min(duration, anchorPosition + Date().timeIntervalSince(anchorWall))
        }

        func base(for seconds: TimeInterval) -> AVAudioFramePosition {
            let clamped = max(0, min(seconds, max(0, duration - 0.001)))
            return AVAudioFramePosition(clamped * sampleRate)
        }

        func load(file: AVAudioFile, anchor seconds: TimeInterval, fade: Float, fixGain: Float) {
            self.file = file
            sampleRate = file.processingFormat.sampleRate
            duration = Double(file.length) / max(1, sampleRate)
            anchorPosition = max(0, min(seconds, duration))
            anchorWall = Date()
            self.fade = fade
            self.fixGain = fixGain
            eq.globalGain = Self.fixDb(fixGain)
        }

        func schedule(from seconds: TimeInterval) {
            guard let file else { return }
            node.stop()
            let startFrame = base(for: seconds)
            let remaining = AVAudioFrameCount(max(0, Int64(file.length) - Int64(startFrame)))
            if remaining <= 0 { return }
            node.scheduleSegment(file, startingFrame: startFrame, frameCount: remaining, at: nil)
            anchorPosition = seconds
            anchorWall = Date()
        }

        func pauseAnchor() {
            anchorPosition = position
            anchorWall = Date()
        }

        func resumeAnchor() {
            anchorWall = Date()
        }

        static func fixDb(_ gain: Float) -> Float {
            let clamped = max(0.01, min(8, gain.isFinite ? gain : 1))
            return Float(20.0 * log10(Double(clamped)))
        }
    }

    private let engine = AVAudioEngine()
    private var deck: Deck?
    private var arriving: Deck?
    private var clock: Timer?
    private var mixStartedAt: Date?
    private var pausedAt: Date?
    private var activePlan: MixPlan?
    private var arrivingSongID: String?
    private var endReported = false

    var arrivingID: String? { arrivingSongID }

    var onFinished: (@MainActor () -> Void)?
    var onMixCompleted: (@MainActor (String) -> Void)?
    var onTick: (@MainActor (TimeInterval) -> Void)?

    @discardableResult
    func play(url: URL, from position: TimeInterval = 0, fixGain: Float = 1) -> Bool {
        do {
            let file = try AVAudioFile(forReading: url, commonFormat: .pcmFormatFloat32, interleaved: false)
            let framePosition = position.isFinite && position > 0 ? position : 0
            let next = makeDeck(file: file)
            next.load(file: file, anchor: framePosition, fade: 1, fixGain: fixGain)
            next.schedule(from: next.anchorPosition)
            stopDecks()
            deck = next
            time = next.anchorPosition
            isPlaying = true
            endReported = false
            do {
                try ensureEngine()
            } catch {
                stopDecks()
                isPlaying = false
                time = 0
                return false
            }
            try? AVAudioSession.sharedInstance().setActive(true)
            next.node.volume = volume
            next.node.play()
            startClock()
            return true
        } catch {
            return false
        }
    }



    @discardableResult
    func startMix(nextURL: URL, nextID: String, plan: MixPlan, fixGain: Float = 1) -> Bool {
        guard isPlaying, plan.mode != .cut, plan.overlap >= 0.5, let outgoing = deck else {
            guard play(url: nextURL, from: plan.cue, fixGain: fixGain) else { return false }
            onMixCompleted?(nextID)
            return true
        }
        do {
            let file = try AVAudioFile(forReading: nextURL, commonFormat: .pcmFormatFloat32, interleaved: false)
            let next = makeDeck(file: file)
            next.load(file: file, anchor: plan.cue, fade: 0, fixGain: fixGain)
            next.schedule(from: plan.cue)
            try? AVAudioSession.sharedInstance().setActive(true)
            if let stale = arriving {
                stale.node.stop()
                detach(stale)
                arriving = nil
                arrivingSongID = nil
            }
            arriving = next
            arrivingSongID = nextID
            activePlan = plan
            mixStartedAt = Date()
            pausedAt = nil
            mixProgress = 0
            next.node.volume = 0
            if outgoing.position < plan.startAt {
                outgoing.schedule(from: plan.startAt)
                outgoing.node.play()
            }
            do {
                try ensureEngine()
            } catch {
                detach(next)
                arriving = nil
                arrivingSongID = nil
                activePlan = nil
                mixStartedAt = nil
                mixProgress = nil
                return false
            }
            next.node.play()
            startClock()
            endReported = false
            return true
        } catch {
            return false
        }
    }

    func pause() {
        deck?.pauseAnchor()
        deck?.node.pause()
        arriving?.pauseAnchor()
        arriving?.node.pause()

        if activePlan != nil { pausedAt = Date() }
        clock?.invalidate()
        clock = nil
        isPlaying = false
        if engine.isRunning && deck?.node.isPlaying == false && arriving?.node.isPlaying == false {
            engine.pause()
        }
    }

    func resume() {
        guard let deck else { isPlaying = false; return }
        try? AVAudioSession.sharedInstance().setActive(true)
        do {
            try ensureEngine()
        } catch {
            isPlaying = false
            return
        }
        deck.resumeAnchor()
        deck.node.play()
        if let arriving {
            arriving.resumeAnchor()
            arriving.node.play()
        }
        if let pausedAt, let mixStartedAt, activePlan != nil {
            self.mixStartedAt = mixStartedAt.addingTimeInterval(Date().timeIntervalSince(pausedAt))
        }
        self.pausedAt = nil
        isPlaying = true
        startClock()
    }

    func stop() {
        clock?.invalidate()
        clock = nil
        stopDecks()
        isPlaying = false
        time = 0
        endReported = false
        mixProgress = nil
    }


    func cancelMix() {
        if let next = arriving {
            next.node.stop()
            detach(next)
        }
        arriving = nil
        arrivingSongID = nil
        activePlan = nil
        mixStartedAt = nil
        pausedAt = nil
        mixProgress = nil
        if let deck {
            deck.fade = 1
            deck.node.volume = volume
        }
    }

    func seek(_ seconds: TimeInterval) {
        guard seconds.isFinite, let deck else { return }
        cancelMix()
        deck.schedule(from: seconds)
        if isPlaying { deck.node.play() }
        time = deck.position
        endReported = false
    }

    // Re-registers the Fix Volume gains on the live decks (the track can be
    // boosted after it started playing, when the background scan finishes).
    func refreshFixGains(currentGain: Float, arrivingGain: Float? = nil) {
        deck?.fixGain = currentGain
        deck?.eq.globalGain = Deck.fixDb(currentGain)
        if let arrivingGain, let arriving {
            arriving.fixGain = arrivingGain
            arriving.eq.globalGain = Deck.fixDb(arrivingGain)
        }
    }

    private func makeDeck(file: AVAudioFile) -> Deck {
        let value = Deck()
        let format = file.processingFormat
        engine.attach(value.node)
        engine.attach(value.eq)
        engine.connect(value.node, to: value.eq, format: format)
        engine.connect(value.eq, to: engine.mainMixerNode, format: format)
        return value
    }

    private func detach(_ value: Deck) {
        engine.detach(value.node)
        engine.detach(value.eq)
    }

    private func stopDecks() {
        if let deck {
            deck.node.stop()
            detach(deck)
        }
        if let arriving {
            arriving.node.stop()
            detach(arriving)
        }
        deck = nil
        arriving = nil
        activePlan = nil
        mixStartedAt = nil
        pausedAt = nil
        arrivingSongID = nil
        mixProgress = nil
        if engine.isRunning { engine.pause() }
    }

    private func applyVolumes() {
        if let deck { deck.node.volume = volume * deck.fade }
        if let arriving { arriving.node.volume = volume * arriving.fade }
    }

    private func ensureEngine() throws {
        if !engine.isRunning { try engine.start() }
    }

    private func startClock() {
        clock?.invalidate()
        clock = Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { [weak self] _ in
            Task { @MainActor in self?.tick() }
        }
    }

    private func tick() {
        if let plan = activePlan, let started = mixStartedAt, let next = arriving {
            let progress = min(1, max(0, Date().timeIntervalSince(started) / plan.overlap))
            let cut = WaveEnding.cut(plan.ending)
            let gains = WaveEnding.gains(
                progress,
                plan.ending,
                crossfade: plan.mode == .crossfade
            )
            deck?.fade = gains.outgoing
            deck?.node.volume = gains.outgoing * volume
            next.fade = gains.incoming
            next.node.volume = gains.incoming * volume
            mixProgress = min(1, progress / cut)
            if progress >= cut {
                if let outgoing = deck {
                    outgoing.node.stop()
                    detach(outgoing)
                }
                next.fade = 1
                next.node.volume = volume
                deck = next
                arriving = nil
                activePlan = nil
                mixStartedAt = nil
                mixProgress = nil
                let id = arrivingSongID ?? ""
                arrivingSongID = nil
                onMixCompleted?(id)
            }
        }

        guard let deck else { return }
        time = deck.position
        onTick?(time)
        if isPlaying, activePlan == nil, !endReported, deck.duration > 0, time >= deck.duration - 0.12 {
            endReported = true
            onFinished?()
        }
    }
}
