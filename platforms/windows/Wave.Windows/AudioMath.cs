using System;

namespace Wave.Windows;

// Pure DSP helpers shared by the playback engine and the contracts suite. No
// NAudio dependency so the math is testable without an audio device.
public static class AudioMath
{
    // Gain curve of a soft-knee compressor, in dB. Returns how much to
    // attenuate by (<= 0) for a signal level of levelDb.
    // Mirrors the DynamicsCompressorNode defaults the web relies on:
    // ratio 12, and a hard knee when kneeDb == 0.
    public static double CompressorGainDb(double levelDb, double thresholdDb, double kneeDb, double ratio)
    {
        if (kneeDb > 0)
        {
            double kneeStart = thresholdDb - kneeDb / 2;
            if (levelDb <= kneeStart) return 0;
            if (levelDb < thresholdDb + kneeDb / 2)
            {
                double x = levelDb - kneeStart;
                return (1 / ratio - 1) * x * x / (2 * kneeDb);
            }
        }
        else if (levelDb <= thresholdDb) return 0;
        return thresholdDb + (levelDb - thresholdDb) / ratio - levelDb;
    }

    // One-pole peak envelope follower with separate attack and release
    // coefficients, the same shape DynamicsCompressorNode uses.
    // Coefficients are per sample.
    public static double AttackCoefficient(double seconds, double sampleRate) =>
        seconds <= 0 ? 1 : 1 - Math.Exp(-1 / (seconds * sampleRate));

    public static double ReleaseCoefficient(double seconds, double sampleRate) =>
        seconds <= 0 ? 1 : 1 - Math.Exp(-1 / (seconds * sampleRate));
}

// Linked-stereo peak limiter modelled on the web's per-chain
// DynamicsCompressorNode: threshold and knee follow the boost state
// (0 dB hard knee while balanced, -1.5 dB with a 6 dB knee when boosting),
// ratio 12, attack 3 ms, release 250 ms.
public sealed class SoftLimiter
{
    private readonly double attack;
    private readonly double release;
    private double envelope;

    public SoftLimiter(double sampleRate, double attackSeconds = 0.003, double releaseSeconds = 0.25)
    {
        attack = AudioMath.AttackCoefficient(attackSeconds, sampleRate);
        release = AudioMath.ReleaseCoefficient(releaseSeconds, sampleRate);
    }

    public double ThresholdDb { get; set; }
    public double KneeDb { get; set; }
    public const double Ratio = 12.0;

    // Processes interleaved samples in place; channels are linked (the
    // envelope tracks the loudest channel, like the web compressor).
    public void Process(Span<float> interleaved, int channels)
    {
        if (channels <= 0) return;
        for (int i = 0; i < interleaved.Length; i += channels)
        {
            double framePeak = 0;
            for (int c = 0; c < channels && i + c < interleaved.Length; c++)
            {
                double a = Math.Abs(interleaved[i + c]);
                if (a > framePeak) framePeak = a;
            }
            envelope = framePeak > envelope
                ? envelope + attack * (framePeak - envelope)
                : envelope + release * (framePeak - envelope);
            double levelDb = 20 * Math.Log10(Math.Max(1e-6, envelope));
            double gainDb = AudioMath.CompressorGainDb(levelDb, ThresholdDb, KneeDb, Ratio);
            if (gainDb >= 0) continue;
            double gain = Math.Pow(10, gainDb / 20);
            for (int c = 0; c < channels && i + c < interleaved.Length; c++)
                interleaved[i + c] *= (float)gain;
        }
    }
}
