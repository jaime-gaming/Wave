using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace Wave.Windows;

// Line-for-line port of src/audio/volumeAnalysis.ts (Fix Volume, version 4).
// Any change here must land in the TypeScript reference first; the contracts
// suite compares this implementation's behaviour against the same signals.
public static class VolumeAnalysis
{
    public const int VolumeFixVersion = 4;
    public const double SectionAttackSeconds = 0.3;
    public const double SectionReleaseSeconds = 1.0;
    public const int MaxSections = 64;
    public const double TargetLufs = -11.0;
    public const double BalancedMinLufs = -13.0;
    public const double BalancedMaxLufs = -7.5;
    public const double HotCeilingLufs = -8.5;
    public const double MaxBoostLinear = 5.0;
    public const double MinAttenuationLinear = 0.55;
    public const double MinGainDeltaDb = 0.6;

    private sealed class Biquad
    {
        public double B0, B1, B2, A1, A2;
    }

    private static Biquad KWeightHighShelf(double sampleRate)
    {
        double fc = Math.Min(1681.974450955533, sampleRate * 0.42);
        const double dbGain = 3.999843853973347;
        const double q = 0.7071752369554196;
        double a = Math.Pow(10, dbGain / 40);
        double w0 = 2 * Math.PI * fc / sampleRate;
        double cos = Math.Cos(w0);
        double sin = Math.Sin(w0);
        double alpha = (sin / 2) * Math.Sqrt((a + 1 / a) * (1 / q - 1) + 2);
        double twoSqrtAAlpha = 2 * Math.Sqrt(a) * alpha;

        double b0 = a * (a + 1 + (a - 1) * cos + twoSqrtAAlpha);
        double b1 = -2 * a * (a - 1 + (a + 1) * cos);
        double b2 = a * (a + 1 + (a - 1) * cos - twoSqrtAAlpha);
        double a0 = a + 1 - (a - 1) * cos + twoSqrtAAlpha;
        double a1 = 2 * (a - 1 - (a + 1) * cos);
        double a2 = a + 1 - (a - 1) * cos - twoSqrtAAlpha;

        return new Biquad { B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0 };
    }

    private static Biquad KWeightHighPass(double sampleRate)
    {
        double fc = Math.Min(38.13547087602444, sampleRate * 0.25);
        const double q = 0.5003270373238773;
        double w0 = 2 * Math.PI * fc / sampleRate;
        double cos = Math.Cos(w0);
        double sin = Math.Sin(w0);
        double alpha = sin / (2 * q);

        double b0 = (1 + cos) / 2;
        double b1 = -(1 + cos);
        double b2 = (1 + cos) / 2;
        double a0 = 1 + alpha;
        double a1 = -2 * cos;
        double a2 = 1 - alpha;

        return new Biquad { B0 = b0 / a0, B1 = b1 / a0, B2 = b2 / a0, A1 = a1 / a0, A2 = a2 / a0 };
    }

    private static void ApplyBiquad(IReadOnlyList<float> input, int frames, Biquad f, double[] output)
    {
        double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (int i = 0; i < frames; i++)
        {
            double x0 = input[i];
            double y0 = f.B0 * x0 + f.B1 * x1 + f.B2 * x2 - f.A1 * y1 - f.A2 * y2;
            output[i] = y0;
            x2 = x1; x1 = x0; y2 = y1; y1 = y0;
        }
    }

    private static void ApplyBiquad(IReadOnlyList<double> input, int frames, Biquad f, double[] output)
    {
        double x1 = 0, x2 = 0, y1 = 0, y2 = 0;
        for (int i = 0; i < frames; i++)
        {
            double x0 = input[i];
            double y0 = f.B0 * x0 + f.B1 * x1 + f.B2 * x2 - f.A1 * y1 - f.A2 * y2;
            output[i] = y0;
            x2 = x1; x1 = x0; y2 = y1; y1 = y0;
        }
    }

    private static long RoundHalfUp(double value) => (long)Math.Round(value, MidpointRounding.AwayFromZero);

    private static double EstimateTruePeak(float[] channel)
    {
        int frames = channel.Length;
        double peak = 0;
        for (int i = 0; i < frames; i++)
        {
            double s = channel[i];
            if (!double.IsFinite(s)) throw new InvalidDataException("Audio could not be measured safely.");
            double abs = Math.Abs(s);
            if (abs > peak) peak = abs;
            if (i >= 1 && i + 2 < frames && abs > 0.25)
            {
                // A cubic estimate at quarter-sample intervals catches inter-sample
                // peaks that a single midpoint misses. This is an estimate, not a
                // standards-certified true-peak measurement.
                double a = channel[i - 1], b = channel[i], c = channel[i + 1], d = channel[i + 2];
                for (int quarter = 1; quarter <= 3; quarter++)
                {
                    double t = quarter / 4.0;
                    double sample =
                        0.5 *
                        (2 * b +
                            (-a + c) * t +
                            (2 * a - 5 * b + 4 * c - d) * t * t +
                            (-a + 3 * b - 3 * c + d) * t * t * t);
                    double inter = Math.Abs(sample);
                    if (inter > peak) peak = inter;
                }
            }
        }
        return peak;
    }

    public static VolumeFix Analyze(IReadOnlyList<float[]> channels, double sampleRate)
    {
        if (channels.Count == 0 || !double.IsFinite(sampleRate) || sampleRate <= 0)
            throw new InvalidDataException("No audio to measure.");
        int frames = channels.Min(channel => channel.Length);
        if (frames <= 0) throw new InvalidDataException("No audio to measure.");

        Biquad shelf = KWeightHighShelf(sampleRate);
        Biquad hp = KWeightHighPass(sampleRate);

        double peak = 0;
        var weightedChannels = new List<double[]>(channels.Count);
        var temp = new double[frames];

        foreach (var channel in channels)
        {
            double chPeak = EstimateTruePeak(channel);
            if (chPeak > peak) peak = chPeak;
            ApplyBiquad(channel, frames, shelf, temp);
            var filtered = new double[frames];
            ApplyBiquad(temp, frames, hp, filtered);
            weightedChannels.Add(filtered);
        }

        if (peak < 0.0001) throw new InvalidDataException("This recording is silent or too quiet to measure safely.");

        int blockSize = Math.Max(1, Math.Min(frames, (int)RoundHalfUp(sampleRate * 0.4)));
        int hopSize = Math.Max(1, (int)RoundHalfUp(blockSize / 4.0));
        var blockEnergies = new List<double>();
        var rawEnergies = new List<double>();
        var blockPeaks = new List<double>();
        var blockStartFrames = new List<int>();

        for (int start = 0; start < frames; start += hopSize)
        {
            int end = Math.Min(frames, start + blockSize);
            int count = end - start;
            if (count < blockSize / 2.0 && blockEnergies.Count > 0) break;
            double kSum = 0;
            double rawSum = 0;
            double blockPeak = 0;
            for (int c = 0; c < channels.Count; c++)
            {
                double[] kCh = weightedChannels[c];
                float[] rCh = channels[c];
                double chKSum = 0;
                double chRawSum = 0;
                for (int i = start; i < end; i++)
                {
                    double kv = kCh[i];
                    double rv = rCh[i];
                    chKSum += kv * kv;
                    chRawSum += rv * rv;
                    double magnitude = Math.Abs(rv);
                    if (magnitude > blockPeak) blockPeak = magnitude;
                }

                kSum += chKSum / count;
                rawSum += chRawSum / count;
            }
            blockEnergies.Add(kSum / channels.Count);
            rawEnergies.Add(rawSum / channels.Count);
            blockPeaks.Add(blockPeak);
            blockStartFrames.Add(start);
            if (end >= frames) break;
        }

        int fineWindow = Math.Max(1, (int)RoundHalfUp(sampleRate * 0.05));
        var shortPeaks = new List<double>();
        for (int start = 0; start < frames; start += fineWindow)
        {
            int end = Math.Min(frames, start + fineWindow);
            double winPeak = 0;
            foreach (var ch in channels)
            {
                for (int i = start; i < end; i++)
                {
                    double abs = Math.Abs((double)ch[i]);
                    if (abs > winPeak) winPeak = abs;
                }
            }
            if (winPeak > 0.001) shortPeaks.Add(winPeak);
        }

        double maxRaw = rawEnergies.Count > 0 ? rawEnergies.Max() : 0;
        var audibleRaw = rawEnergies.Where(v => v > Math.Max(1e-8, maxRaw * 0.01)).ToList();
        if (audibleRaw.Count == 0) throw new InvalidDataException("This recording is silent or too quiet to measure safely.");
        double rms = Math.Sqrt(audibleRaw.Average());
        double rmsDb = 20 * Math.Log10(Math.Max(1e-9, rms));
        double peakDb = 20 * Math.Log10(Math.Max(1e-9, peak));

        double absGateEnergy = Math.Pow(10, (-70 + 0.691) / 10);
        var afterAbs = blockEnergies.Where(e => e > absGateEnergy).ToList();
        if (afterAbs.Count == 0) throw new InvalidDataException("This recording is silent or too quiet to measure safely.");
        double ungatedMean = afterAbs.Average();

        double relGateEnergy = ungatedMean * 0.1;
        var afterRel = afterAbs.Where(e => e > relGateEnergy).ToList();
        double gatedMean = afterRel.Count > 0 ? afterRel.Average() : ungatedMean;
        double lufs = -0.691 + 10 * Math.Log10(Math.Max(1e-12, gatedMean));

        shortPeaks.Sort((x, y) => x.CompareTo(y));
        double sustainedPeak = shortPeaks.Count > 0
            ? shortPeaks[Math.Min(shortPeaks.Count - 1, (int)Math.Floor(shortPeaks.Count * 0.9))]
            : peak;

        double linearCeiling = Math.Pow(10, -1.0 / 20) / peak;
        double gain = 1;
        string action = "balanced";
        bool applied = false;
        bool limiterAssisted = false;

        if (lufs < BalancedMinLufs)
        {
            double desiredGain = Math.Min(MaxBoostLinear, Math.Pow(10, (TargetLufs - lufs) / 20));
            if (desiredGain <= linearCeiling)
            {
                gain = desiredGain;
            }
            else if (sustainedPeak < peak * 0.72)
            {
                double sustainedCeiling = Math.Pow(10, -1.5 / 20) / Math.Max(sustainedPeak, 0.001);
                gain = Math.Min(Math.Min(desiredGain, sustainedCeiling), Math.Max(1, linearCeiling * 2.0));
                limiterAssisted = gain > linearCeiling;
            }
            else
            {
                gain = Math.Max(1, Math.Min(desiredGain, linearCeiling));
            }
            double deltaDb = 20 * Math.Log10(gain);
            if (deltaDb >= MinGainDeltaDb)
            {
                applied = true;
                action = "boost";
            }
            else
            {
                gain = 1;
                applied = false;
                limiterAssisted = false;
                action = "balanced";
            }
        }
        else if (lufs > BalancedMaxLufs)
        {
            double desiredGain = Math.Max(MinAttenuationLinear, Math.Pow(10, (HotCeilingLufs - lufs) / 20));
            double peakSafe = Math.Min(desiredGain, Math.Max(MinAttenuationLinear, linearCeiling));
            double deltaDb = Math.Abs(20 * Math.Log10(peakSafe));
            if (peakSafe < 1 && deltaDb >= MinGainDeltaDb)
            {
                gain = peakSafe;
                applied = true;
                action = "trim";
            }
        }

        var sections = BuildLiftSections(blockEnergies, blockPeaks, blockStartFrames, hopSize, sampleRate, frames);

        return new VolumeFix(
            Math.Round(gain * 10000, MidpointRounding.AwayFromZero) / 10000,
            Math.Round(rmsDb * 100, MidpointRounding.AwayFromZero) / 100,
            Math.Round(peakDb * 100, MidpointRounding.AwayFromZero) / 100,
            Math.Round(lufs * 100, MidpointRounding.AwayFromZero) / 100,
            applied,
            limiterAssisted,
            action,
            VolumeFixVersion,
            DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            sections.Count > 0 ? sections : null);
    }

    private static double RoundTo(double value, int places)
    {
        double factor = Math.Pow(10, places);
        return Math.Round(value * factor, MidpointRounding.AwayFromZero) / factor;
    }

    private static double Decibels(double gain) => 20 * Math.Log10(Math.Max(1e-9, gain));

    // Gain for a position in seconds; 1 outside every section.
    public static double SectionGainAt(IReadOnlyList<VolumeFixSection> sections, double time)
    {
        foreach (var section in sections)
            if (time >= section.Start && time < section.End) return section.Gain;
        return 1.0;
    }

    private static readonly double[] SectionToleranceDb = { 0.5, 1.5, 3.0 };

    // Per-section lift: the quiet parts of a song are boosted towards the same
    // target the whole-track correction uses, instead of leaving the average gain
    // to carry them. Silent blocks are left alone so dead air is never raised,
    // and every edge is smoothed with attack/release constants so the lift never
    // arrives with a click. Line-for-line port of the TypeScript reference.
    private static List<VolumeFixSection> BuildLiftSections(
        List<double> blockEnergies,
        List<double> blockPeaks,
        List<int> blockStartFrames,
        int hopSize,
        double sampleRate,
        int totalFrames)
    {
        if (blockEnergies.Count == 0) return new List<VolumeFixSection>();
        double absGateEnergy = Math.Pow(10.0, (-70 + 0.691) / 10.0);
        double dt = hopSize / sampleRate;
        double attack = 1 - Math.Exp(-dt / SectionAttackSeconds);
        double release = 1 - Math.Exp(-dt / SectionReleaseSeconds);

        var desired = new List<double>(blockEnergies.Count);
        for (int index = 0; index < blockEnergies.Count; index++)
        {
            double energy = blockEnergies[index];
            if (energy <= absGateEnergy) { desired.Add(1.0); continue; } // dead air stays dead air
            double stLufs = -0.691 + 10 * Math.Log10(Math.Max(1e-12, energy));
            if (stLufs < BalancedMinLufs)
            {
                double want = Math.Min(MaxBoostLinear, Math.Pow(10.0, (TargetLufs - stLufs) / 20.0));
                double headroom = Math.Pow(10.0, -1.5 / 20.0) / Math.Max(blockPeaks[index], 0.001);
                want = Math.Min(want, Math.Max(1.0, Math.Min(MaxBoostLinear, headroom)));
                desired.Add(want);
            }
            else if (stLufs > BalancedMaxLufs)
            {
                desired.Add(Math.Min(1.0, Math.Max(MinAttenuationLinear, Math.Pow(10.0, (HotCeilingLufs - stLufs) / 20.0))));
            }
            else
            {
                desired.Add(1.0);
            }
        }

        var smoothed = new List<double>(desired.Count);
        double prev = desired[0];
        foreach (double want in desired)
        {
            double coefficient = want > prev ? attack : release;
            prev += (want - prev) * coefficient;
            smoothed.Add(prev);
        }

        double hopSeconds = hopSize / sampleRate;
        double totalSeconds = totalFrames / sampleRate;

        foreach (double toleranceDb in SectionToleranceDb)
        {
            var sections = new List<VolumeFixSection>();
            VolumeFixSection? current = null;
            double weighted = 0, weight = 0;
            for (int index = 0; index < smoothed.Count; index++)
            {
                double gain = RoundTo(smoothed[index], 4);
                double start = blockStartFrames[index] / sampleRate;
                bool isLast = index == smoothed.Count - 1;
                double end = isLast ? totalSeconds : Math.Min(totalSeconds, start + hopSeconds);
                if (current is { } open && Math.Abs(Decibels(gain / open.Gain)) <= toleranceDb)
                {
                    weighted += gain * hopSeconds;
                    weight += hopSeconds;
                    current = open with { Gain = RoundTo(weighted / weight, 4), End = RoundTo(end, 2) };
                    continue;
                }
                if (current is { } done && Math.Abs(Decibels(done.Gain)) >= MinGainDeltaDb) sections.Add(done);
                current = new VolumeFixSection(RoundTo(start, 2), RoundTo(end, 2), gain);
                weighted = gain * hopSeconds;
                weight = hopSeconds;
            }
            if (current is { } last && Math.Abs(Decibels(last.Gain)) >= MinGainDeltaDb) sections.Add(last);
            if (sections.Count <= MaxSections) return sections;
        }
        return new List<VolumeFixSection>();
    }
}

// One lifted (or trimmed) stretch of the song, in seconds and absolute gain.
// Mirrors the web VolumeFixSection (src/audio/volumeAnalysis.ts).
public sealed record VolumeFixSection(
    double Start,
    double End,
    double Gain);

// Mirrors the web VolumeFix (src/audio/volumeFix.ts) stored on a track.
public sealed record VolumeFix(
    double Gain,
    double RmsDb,
    double PeakDb,
    double Lufs,
    bool Applied,
    bool LimiterAssisted,
    string Action,
    int AlgorithmVersion,
    long MeasuredAt,
    IReadOnlyList<VolumeFixSection>? Sections = null);
