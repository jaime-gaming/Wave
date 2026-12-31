package io.github.jaimegaming.wave

import kotlin.math.*

// Line-for-line port of src/audio/volumeAnalysis.ts (Fix Volume, version 3).
// Any change here must land in the TypeScript reference first; the unit tests
// compare this implementation against the same signals.

const val VOLUME_FIX_VERSION = 4
const val VOLUME_FIX_SECTION_ATTACK_SECONDS = 0.3
const val VOLUME_FIX_SECTION_RELEASE_SECONDS = 1.0
const val VOLUME_FIX_MAX_SECTIONS = 64
const val VOLUME_FIX_TARGET_LUFS = -11.0
const val VOLUME_FIX_BALANCED_MIN_LUFS = -13.0
const val VOLUME_FIX_BALANCED_MAX_LUFS = -7.5
const val VOLUME_FIX_HOT_CEILING_LUFS = -8.5
const val VOLUME_FIX_MAX_BOOST_LINEAR = 5.0
const val VOLUME_FIX_MIN_ATTENUATION_LINEAR = 0.55
const val VOLUME_FIX_MIN_GAIN_DELTA_DB = 0.6

data class VolumeFixSection(
    val start: Double,
    val end: Double,
    val gain: Double,
)

data class VolumeFix(
    val gain: Double,
    val rmsDb: Double,
    val peakDb: Double,
    val lufs: Double,
    val applied: Boolean,
    val limiterAssisted: Boolean,
    val action: String,
    val algorithmVersion: Int,
    val measuredAt: Long,
    val sections: List<VolumeFixSection>? = null,
)

private data class Biquad(
    val b0: Double,
    val b1: Double,
    val b2: Double,
    val a1: Double,
    val a2: Double,
)

private fun kWeightHighShelf(sampleRate: Double): Biquad {
    val fc = min(1681.974450955533, sampleRate * 0.42)
    val dbGain = 3.999843853973347
    val q = 0.7071752369554196
    val a = 10.0.pow(dbGain / 40.0)
    val w0 = 2 * Math.PI * fc / sampleRate
    val cos = cos(w0)
    val sin = sin(w0)
    val alpha = (sin / 2) * sqrt((a + 1 / a) * (1 / q - 1) + 2)
    val twoSqrtAAlpha = 2 * sqrt(a) * alpha

    val b0 = a * (a + 1 + (a - 1) * cos + twoSqrtAAlpha)
    val b1 = -2 * a * (a - 1 + (a + 1) * cos)
    val b2 = a * (a + 1 + (a - 1) * cos - twoSqrtAAlpha)
    val a0 = a + 1 - (a - 1) * cos + twoSqrtAAlpha
    val a1 = 2 * (a - 1 - (a + 1) * cos)
    val a2 = a + 1 - (a - 1) * cos - twoSqrtAAlpha

    return Biquad(b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0)
}

private fun kWeightHighPass(sampleRate: Double): Biquad {
    val fc = min(38.13547087602444, sampleRate * 0.25)
    val q = 0.5003270373238773
    val w0 = 2 * Math.PI * fc / sampleRate
    val cos = cos(w0)
    val sin = sin(w0)
    val alpha = sin / (2 * q)

    val b0 = (1 + cos) / 2
    val b1 = -(1 + cos)
    val b2 = (1 + cos) / 2
    val a0 = 1 + alpha
    val a1 = -2 * cos
    val a2 = 1 - alpha

    return Biquad(b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0)
}

private fun applyBiquad(input: FloatArray, frames: Int, f: Biquad, out: DoubleArray) {
    var x1 = 0.0
    var x2 = 0.0
    var y1 = 0.0
    var y2 = 0.0
    for (i in 0 until frames) {
        val x0 = input[i].toDouble()
        val y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
        out[i] = y0
        x2 = x1; x1 = x0; y2 = y1; y1 = y0
    }
}

private fun applyBiquad(input: DoubleArray, frames: Int, f: Biquad, out: DoubleArray) {
    var x1 = 0.0
    var x2 = 0.0
    var y1 = 0.0
    var y2 = 0.0
    for (i in 0 until frames) {
        val x0 = input[i]
        val y0 = f.b0 * x0 + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2
        out[i] = y0
        x2 = x1; x1 = x0; y2 = y1; y1 = y0
    }
}

private fun estimateTruePeak(channel: FloatArray): Double {
    val frames = channel.size
    var peak = 0.0
    for (i in 0 until frames) {
        val s = channel[i].toDouble()
        if (!s.isFinite()) throw IllegalStateException("Audio could not be measured safely.")
        val abs = abs(s)
        if (abs > peak) peak = abs
        if (i >= 1 && i + 2 < frames && abs > 0.25) {
            // A cubic estimate at quarter-sample intervals catches inter-sample
            // peaks that a single midpoint misses. This is an estimate, not a
            // standards-certified true-peak measurement.
            val a = channel[i - 1].toDouble()
            val b = channel[i].toDouble()
            val c = channel[i + 1].toDouble()
            val d = channel[i + 2].toDouble()
            for (quarter in 1..3) {
                val t = quarter / 4.0
                val sample = 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
                if (abs(sample) > peak) peak = abs(sample)
            }
        }
    }
    return peak
}

// Mirrors JavaScript Math.round (half away from zero) for positive inputs.
private fun roundHalfUp(value: Double): Long = floor(value + 0.5).toLong()

fun volumeCorrection(channels: List<FloatArray>, sampleRate: Double): VolumeFix {
    if (channels.isEmpty() || !sampleRate.isFinite() || sampleRate <= 0) {
        throw IllegalStateException("No audio to measure.")
    }
    val frames = channels.minOf { it.size }
    if (frames <= 0) throw IllegalStateException("No audio to measure.")

    val shelf = kWeightHighShelf(sampleRate)
    val hp = kWeightHighPass(sampleRate)

    var peak = 0.0
    val weightedChannels = ArrayList<DoubleArray>(channels.size)
    val temp = DoubleArray(frames)

    for (channel in channels) {
        val chPeak = estimateTruePeak(channel)
        if (chPeak > peak) peak = chPeak
        applyBiquad(channel, frames, shelf, temp)
        val filtered = DoubleArray(frames)
        applyBiquad(temp, frames, hp, filtered)
        weightedChannels.add(filtered)
    }

    if (peak < 0.0001) throw IllegalStateException("This recording is silent or too quiet to measure safely.")

    val blockSize = max(1, min(frames, roundHalfUp(sampleRate * 0.4).toInt()))
    val hopSize = max(1, roundHalfUp(blockSize / 4.0).toInt())
    val blockEnergies = ArrayList<Double>()
    val rawEnergies = ArrayList<Double>()
    val blockPeaks = ArrayList<Double>()
    val blockStartFrames = ArrayList<Int>()

    var start = 0
    while (start < frames) {
        val end = min(frames, start + blockSize)
        val count = end - start
        if (count < blockSize / 2.0 && blockEnergies.isNotEmpty()) break
        var kSum = 0.0
        var rawSum = 0.0
        var blockPeak = 0.0
        for (c in channels.indices) {
            val kCh = weightedChannels[c]
            val rCh = channels[c]
            var chKSum = 0.0
            var chRawSum = 0.0
            for (i in start until end) {
                val kv = kCh[i]
                val rv = rCh[i].toDouble()
                chKSum += kv * kv
                chRawSum += rv * rv
                val magnitude = abs(rv)
                if (magnitude > blockPeak) blockPeak = magnitude
            }
            kSum += chKSum / count
            rawSum += chRawSum / count
        }
        blockEnergies.add(kSum / channels.size)
        rawEnergies.add(rawSum / channels.size)
        blockPeaks.add(blockPeak)
        blockStartFrames.add(start)
        if (end >= frames) break
        start += hopSize
    }

    val fineWindow = max(1, roundHalfUp(sampleRate * 0.05).toInt())
    val shortPeaks = ArrayList<Double>()
    var fineStart = 0
    while (fineStart < frames) {
        val end = min(frames, fineStart + fineWindow)
        var winPeak = 0.0
        for (ch in channels) {
            for (i in fineStart until end) {
                val abs = abs(ch[i].toDouble())
                if (abs > winPeak) winPeak = abs
            }
        }
        if (winPeak > 0.001) shortPeaks.add(winPeak)
        fineStart += fineWindow
    }

    val maxRaw = rawEnergies.maxOrNull() ?: 0.0
    val audibleRaw = rawEnergies.filter { it > max(1e-8, maxRaw * 0.01) }
    if (audibleRaw.isEmpty()) throw IllegalStateException("This recording is silent or too quiet to measure safely.")
    val rms = sqrt(audibleRaw.sumOf { it } / audibleRaw.size)
    val rmsDb = 20 * log10(max(1e-9, rms))
    val peakDb = 20 * log10(max(1e-9, peak))

    val absGateEnergy = 10.0.pow((-70 + 0.691) / 10.0)
    val afterAbs = blockEnergies.filter { it > absGateEnergy }
    if (afterAbs.isEmpty()) throw IllegalStateException("This recording is silent or too quiet to measure safely.")
    val ungatedMean = afterAbs.sumOf { it } / afterAbs.size

    val relGateEnergy = ungatedMean * 0.1
    val afterRel = afterAbs.filter { it > relGateEnergy }
    val gatedMean = if (afterRel.isNotEmpty()) afterRel.sumOf { it } / afterRel.size else ungatedMean
    val lufs = -0.691 + 10 * log10(max(1e-12, gatedMean))

    shortPeaks.sort()
    val sustainedPeak = if (shortPeaks.isNotEmpty()) {
        shortPeaks[min(shortPeaks.size - 1, floor(shortPeaks.size * 0.9).toInt())]
    } else {
        peak
    }

    val linearCeiling = 10.0.pow(-1.0 / 20) / peak
    var gain = 1.0
    var action = "balanced"
    var applied = false
    var limiterAssisted = false

    if (lufs < VOLUME_FIX_BALANCED_MIN_LUFS) {
        val desiredGain = min(VOLUME_FIX_MAX_BOOST_LINEAR, 10.0.pow((VOLUME_FIX_TARGET_LUFS - lufs) / 20.0))
        if (desiredGain <= linearCeiling) {
            gain = desiredGain
        } else if (sustainedPeak < peak * 0.72) {
            val sustainedCeiling = 10.0.pow(-1.5 / 20) / max(sustainedPeak, 0.001)
            gain = min(min(desiredGain, sustainedCeiling), max(1.0, linearCeiling * 2.0))
            limiterAssisted = gain > linearCeiling
        } else {
            gain = max(1.0, min(desiredGain, linearCeiling))
        }
        val deltaDb = 20 * log10(gain)
        if (deltaDb >= VOLUME_FIX_MIN_GAIN_DELTA_DB) {
            applied = true
            action = "boost"
        } else {
            gain = 1.0
            applied = false
            limiterAssisted = false
            action = "balanced"
        }
    } else if (lufs > VOLUME_FIX_BALANCED_MAX_LUFS) {
        val desiredGain = max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, 10.0.pow((VOLUME_FIX_HOT_CEILING_LUFS - lufs) / 20.0))
        val peakSafe = min(desiredGain, max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, linearCeiling))
        val deltaDb = abs(20 * log10(peakSafe))
        if (peakSafe < 1 && deltaDb >= VOLUME_FIX_MIN_GAIN_DELTA_DB) {
            gain = peakSafe
            applied = true
            action = "trim"
        }
    }

    val sections = buildLiftSections(
        blockEnergies,
        blockPeaks,
        blockStartFrames,
        hopSize,
        sampleRate,
        frames,
    )

    return VolumeFix(
        round(gain * 10000) / 10000,
        round(rmsDb * 100) / 100,
        round(peakDb * 100) / 100,
        round(lufs * 100) / 100,
        applied,
        limiterAssisted,
        action,
        VOLUME_FIX_VERSION,
        System.currentTimeMillis(),
        sections.ifEmpty { null },
    )
}


private val SECTION_TOLERANCE_DB = listOf(0.5, 1.5, 3.0)

private fun roundTo(value: Double, places: Int): Double {
    val factor = 10.0.pow(places)
    return round(value * factor) / factor
}

private fun decibels(gain: Double): Double = 20 * log10(max(1e-9, gain))

// Per-section lift: the quiet parts of a song are boosted towards the same
// target the whole-track correction uses, instead of leaving the average gain
// to carry them. Silent blocks are left alone so dead air is never raised,
// and every edge is smoothed with attack/release constants so the lift never
// arrives with a click. Line-for-line port of the TypeScript reference.
internal fun buildLiftSections(
    blockEnergies: List<Double>,
    blockPeaks: List<Double>,
    blockStartFrames: List<Int>,
    hopSize: Int,
    sampleRate: Double,
    totalFrames: Int,
): List<VolumeFixSection> {
    if (blockEnergies.isEmpty()) return emptyList()
    val absGateEnergy = 10.0.pow((-70 + 0.691) / 10.0)
    val dt = hopSize / sampleRate
    val attack = 1 - exp(-dt / VOLUME_FIX_SECTION_ATTACK_SECONDS)
    val release = 1 - exp(-dt / VOLUME_FIX_SECTION_RELEASE_SECONDS)

    val desired = blockEnergies.mapIndexed { index, energy ->
        if (energy <= absGateEnergy) return@mapIndexed 1.0 // dead air stays dead air
        val stLufs = -0.691 + 10 * log10(max(1e-12, energy))
        if (stLufs < VOLUME_FIX_BALANCED_MIN_LUFS) {
            var want = min(VOLUME_FIX_MAX_BOOST_LINEAR, 10.0.pow((VOLUME_FIX_TARGET_LUFS - stLufs) / 20.0))
            val headroom = 10.0.pow(-1.5 / 20.0) / max(blockPeaks[index], 0.001)
            want = min(want, max(1.0, min(VOLUME_FIX_MAX_BOOST_LINEAR, headroom)))
            want
        } else if (stLufs > VOLUME_FIX_BALANCED_MAX_LUFS) {
            min(1.0, max(VOLUME_FIX_MIN_ATTENUATION_LINEAR, 10.0.pow((VOLUME_FIX_HOT_CEILING_LUFS - stLufs) / 20.0)))
        } else {
            1.0
        }
    }

    val smoothed = ArrayList<Double>(desired.size)
    var prev = desired[0]
    for (want in desired) {
        val coefficient = if (want > prev) attack else release
        prev += (want - prev) * coefficient
        smoothed.add(prev)
    }

    val hopSeconds = hopSize / sampleRate
    val totalSeconds = totalFrames / sampleRate

    for (toleranceDb in SECTION_TOLERANCE_DB) {
        val sections = ArrayList<VolumeFixSection>()
        var current: VolumeFixSection? = null
        var weighted = 0.0
        var weight = 0.0
        for (index in smoothed.indices) {
            val gain = roundTo(smoothed[index], 4)
            val start = blockStartFrames[index] / sampleRate
            val isLast = index == smoothed.size - 1
            val end = if (isLast) totalSeconds else min(totalSeconds, start + hopSeconds)
            val open = current
            if (open != null && abs(decibels(gain / open.gain)) <= toleranceDb) {
                weighted += gain * hopSeconds
                weight += hopSeconds
                current = VolumeFixSection(open.start, roundTo(end, 2), roundTo(weighted / weight, 4))
                continue
            }
            if (open != null && abs(decibels(open.gain)) >= VOLUME_FIX_MIN_GAIN_DELTA_DB) {
                sections.add(open)
            }
            current = VolumeFixSection(roundTo(start, 2), roundTo(end, 2), gain)
            weighted = gain * hopSeconds
            weight = hopSeconds
        }
        val open = current
        if (open != null && abs(decibels(open.gain)) >= VOLUME_FIX_MIN_GAIN_DELTA_DB) {
            sections.add(open)
        }
        if (sections.size <= VOLUME_FIX_MAX_SECTIONS) return sections
    }
    return emptyList()
}

fun sectionGainAt(sections: List<VolumeFixSection>, time: Double): Double {
    for (section in sections) {
        if (time >= section.start && time < section.end) return section.gain
    }
    return 1.0
}
