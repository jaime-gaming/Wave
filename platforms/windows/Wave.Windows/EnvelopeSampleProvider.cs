using System;
using System.Collections.Generic;
using System.Linq;
using NAudio.Wave;

namespace Wave.Windows;

// Per-section loudness lift: multiplies each sample by the envelope for its
// position. Sections come from the Fix Volume analysis (seconds, absolute
// gains) and replace the whole-track scalar gain, matching the web, Android
// and iOS behaviour. A short one-pole filter smooths section edges so the
// lift never reaches the speakers as a click.
public sealed class EnvelopeGainProvider : ISampleProvider
{
    private readonly ISampleProvider source;
    private volatile List<VolumeFixSection> sections = new();
    private long frames;
    private float smoothed = 1f;

    public WaveFormat WaveFormat => source.WaveFormat;

    public EnvelopeGainProvider(ISampleProvider source)
    {
        this.source = source;
    }

    public bool HasSections => sections.Count > 0;

    public double PeakGain => sections.Count == 0 ? 1.0 : sections.Max(section => section.Gain);

    public void SetSections(IReadOnlyList<VolumeFixSection>? next)
    {
        sections = next == null ? new List<VolumeFixSection>() : new List<VolumeFixSection>(next);
    }

    public void ResetTo(double seconds)
    {
        frames = Math.Max(0, (long)(seconds * WaveFormat.SampleRate));
        smoothed = 1f;
    }

    public int Read(Span<float> buffer)
    {
        int n = source.Read(buffer);
        if (n <= 0) return n;
        int channels = WaveFormat.Channels;
        int rate = WaveFormat.SampleRate;
        var active = sections;
        if (active.Count == 0)
        {
            frames += n / channels;
            return n;
        }
        // ~20 ms one-pole smoothing, per sample
        float coefficient = (float)(1 - Math.Exp(-1.0 / (0.02 * rate)));
        for (int offset = 0; offset < n; offset += channels)
        {
            double time = (frames + offset / channels) / (double)rate;
            float target = (float)VolumeAnalysis.SectionGainAt(active, time);
            smoothed += (target - smoothed) * coefficient;
            for (int channel = 0; channel < channels; channel++)
                buffer[offset + channel] *= smoothed;
        }
        frames += n / channels;
        return n;
    }
}
