using System;
using System.Collections.Generic;
using System.Windows.Threading;
using NAudio.CoreAudioApi;
using NAudio.Wave;
using NAudio.Wave.SampleProviders;

namespace Wave.Windows;

// NAudio-based playback engine replacing the WPF MediaPlayer. Owns the whole
// render path (decode -> per-deck gain -> limiter -> shared mixer -> safety
// limiter -> WASAPI) so Fix Volume can boost quiet recordings above unity,
// which no Windows volume API can do per track.
//
// One engine and one output device are shared by every deck. Decks are
// advanced only while playing; a paused deck emits silence without consuming
// the file, exactly like the WPF transport it replaces.

internal sealed class DeckTap : ISampleProvider
{
    private readonly ISampleProvider source;
    public DeckTap(ISampleProvider source)
    {
        this.source = source;
        WaveFormat = source.WaveFormat;
    }

    public WaveFormat WaveFormat { get; }
    public volatile bool Playing;
    private bool ended;
    public long Frames { get; private set; }
    public event Action? Ended;

    public int Read(Span<float> buffer)
    {
        try
        {
            if (!Playing || ended) { buffer.Clear(); return buffer.Length; }
            int n = source.Read(buffer);
            if (n <= 0)
            {
                ended = true;
                Playing = false;
                buffer.Clear();
                Ended?.Invoke();
                return buffer.Length;
            }
            Frames += n / WaveFormat.Channels;
            if (n < buffer.Length) buffer.Slice(n, buffer.Length - n).Clear();
            return buffer.Length;
        }
        catch
        {
            // A failing decoder must take down its deck, never the mixer thread.
            ended = true;
            Playing = false;
            buffer.Clear();
            Ended?.Invoke();
            return buffer.Length;
        }
    }

    // Re-arms the deck at a position in 48 kHz frames. The caller repositions
    // the underlying reader first.
    public void SeekFrames(long frames)
    {
        ended = false;
        Frames = Math.Max(0, frames);
    }
}

internal sealed class LimiterSampleProvider : ISampleProvider
{
    private readonly ISampleProvider source;
    private readonly SoftLimiter limiter;

    public LimiterSampleProvider(ISampleProvider source, double thresholdDb, double kneeDb, double sampleRate)
    {
        this.source = source;
        WaveFormat = source.WaveFormat;
        limiter = new SoftLimiter(sampleRate) { ThresholdDb = thresholdDb, KneeDb = kneeDb };
    }

    public WaveFormat WaveFormat { get; }
    public double ThresholdDb { get => limiter.ThresholdDb; set => limiter.ThresholdDb = value; }
    public double KneeDb { get => limiter.KneeDb; set => limiter.KneeDb = value; }

    public int Read(Span<float> buffer)
    {
        int n = source.Read(buffer);
        if (n > 0) limiter.Process(buffer.Slice(0, n), WaveFormat.Channels);
        if (n < buffer.Length) buffer.Slice(n, buffer.Length - n).Clear();
        return buffer.Length;
    }
}

internal sealed class WaveEngine : IDisposable
{
    public const int MixRate = 48000;
    public const int MixChannels = 2;
    public static readonly WaveFormat MixFormat = WaveFormat.CreateIeeeFloatWaveFormat(MixRate, MixChannels);

    private readonly MixingSampleProvider mixer;
    private readonly LimiterSampleProvider safety;
    private readonly IWavePlayer? output;

    private WaveEngine()
    {
        mixer = new MixingSampleProvider(MixFormat) { ReadFully = true };
        safety = new LimiterSampleProvider(mixer, -0.3, 0, MixRate);
        try
        {
            var player = new WasapiPlayerBuilder()
                .WithSharedMode()
                .WithEventSync()
                .WithLatency(100)
                .Build();
            player.Init(new SampleToWaveProvider(safety));
            player.Play();
            output = player;
            Available = true;
        }
        catch
        {
            try { output?.Dispose(); } catch { }
            output = null;
            Available = false;
        }
    }

    public bool Available { get; }

    public static WaveEngine Start() => new WaveEngine();

    public void Attach(ISampleProvider deck) => mixer.AddMixerInput(deck);
    public void Detach(ISampleProvider deck) => mixer.RemoveMixerInput(deck);

    public void Dispose()
    {
        try { output?.Stop(); } catch { }
        try { output?.Dispose(); } catch { }
    }
}

internal sealed class WaveDeckErrorEventArgs : EventArgs
{
    public WaveDeckErrorEventArgs(string message) { Message = message; }
    public string Message { get; }
}

internal sealed class WaveDeck : IDisposable
{
    private static WaveEngine? engine;
    private static readonly object EngineGate = new();

    private AudioFileReader? reader;
    private DeckTap? tap;
    private VolumeSampleProvider? userLevel;
    private VolumeSampleProvider? fixLevel;
    private EnvelopeGainProvider? envelope;
    private LimiterSampleProvider? limiter;
    private double durationSeconds;
    private double volume = 1;
    private double fixGain = 1;
    private bool disposed;

    public string? Tag { get; set; }

    public event EventHandler? MediaOpened;
    public event EventHandler<WaveDeckErrorEventArgs>? MediaFailed;
    public event EventHandler? MediaEnded;

    public readonly struct NaturalDurationKind
    {
        private readonly bool has;
        private readonly TimeSpan ts;
        public NaturalDurationKind(bool has, TimeSpan ts) { this.has = has; this.ts = ts; }
        public bool HasTimeSpan => has;
        public TimeSpan TimeSpan => ts;
    }

    public NaturalDurationKind NaturalDuration => new(HasDuration, TimeSpan.FromSeconds(HasDuration ? durationSeconds : 0));
    public bool HasDuration => durationSeconds > 0 && double.IsFinite(durationSeconds);
    public double DurationSeconds => HasDuration ? durationSeconds : 0;

    public TimeSpan Position
    {
        get => TimeSpan.FromSeconds(tap?.Frames / (double)WaveEngine.MixRate ?? 0);
        set => Seek(value.TotalSeconds);
    }

    public double Volume
    {
        get => volume;
        set { volume = double.IsFinite(value) ? Math.Clamp(value, 0, 1) : 0; ApplyLevels(); }
    }

    // Fix Volume playback gain (0.01..8). 1 leaves the recording alone.
    // Sections replace the whole-track scalar with a per-part envelope, the
    // same behaviour the web, Android and iOS fixes have.
    public double FixGain
    {
        get => fixGain;
        set => ApplyFixVolume(value, null);
    }

    public void ApplyFixVolume(double gain, IReadOnlyList<VolumeFixSection>? sections)
    {
        fixGain = double.IsFinite(gain) ? Math.Clamp(gain, 0.01, 8) : 1;
        envelope?.SetSections(sections);
        ApplyLevels();
    }

    private void ApplyLevels()
    {
        if (userLevel != null) userLevel.Volume = (float)volume;
        bool envelopeActive = envelope?.HasSections == true;
        double sectionPeak = envelopeActive ? envelope!.PeakGain : fixGain;
        if (fixLevel != null) fixLevel.Volume = envelopeActive ? 1f : (float)fixGain;
        if (limiter != null)
        {
            // Matches the web: the per-deck limiter engages only when the
            // track is boosted (threshold -1.5 dB with a 6 dB knee), otherwise
            // it is a transparent safety at full scale.
            bool boosting = sectionPeak > 1;
            limiter.ThresholdDb = boosting ? -1.5 : 0;
            limiter.KneeDb = boosting ? 6 : 0;
        }
    }

    public void Open(string path)
    {
        CloseDeck();
        try
        {
            var opened = new AudioFileReader(path);
            int channels = opened.WaveFormat.Channels;
            int sampleRate = opened.WaveFormat.SampleRate;
            double seconds = opened.Length / (4.0 * Math.Max(1, channels) * Math.Max(1, sampleRate));
            durationSeconds = double.IsFinite(seconds) ? seconds : 0;

            ISampleProvider chain = opened;
            if (channels == 1) chain = new MonoToStereoSampleProvider(chain);
            else if (channels > 2)
            {
                var matrix = new float[channels, 2];
                matrix[0, 0] = 1;
                if (channels > 1) matrix[1, 1] = 1;
                chain = new ChannelMixerSampleProvider(chain, matrix);
            }
            if (sampleRate != WaveEngine.MixRate) chain = new WdlResamplingSampleProvider(chain, WaveEngine.MixRate);

            userLevel = new VolumeSampleProvider(chain) { Volume = (float)volume };
            fixLevel = new VolumeSampleProvider(userLevel) { Volume = (float)fixGain };
            envelope = new EnvelopeGainProvider(fixLevel);
            limiter = new LimiterSampleProvider(envelope, fixGain > 1 ? -1.5 : 0, fixGain > 1 ? 6 : 0, WaveEngine.MixRate);
            tap = new DeckTap(limiter);
            envelope?.ResetTo(0);
            tap.Ended += OnTapEnded;

            var host = EnsureEngine();
            if (!host.Available)
            {
                CloseDeck();
                MediaFailed?.Invoke(this, new WaveDeckErrorEventArgs("Audio output is not available on this device."));
                return;
            }
            host.Attach(tap);
            reader = opened;
            ApplyLevels();
            MediaOpened?.Invoke(this, EventArgs.Empty);
        }
        catch (Exception error)
        {
            CloseDeck();
            MediaFailed?.Invoke(this, new WaveDeckErrorEventArgs(error.Message));
        }
    }

    private void OnTapEnded()
    {
        void Raise()
        {
            if (disposed) return;
            try { MediaEnded?.Invoke(this, EventArgs.Empty); } catch { }
        }
        try
        {
            var dispatcher = System.Windows.Application.Current?.Dispatcher;
            if (dispatcher != null && !dispatcher.CheckAccess())
                dispatcher.BeginInvoke(DispatcherPriority.Background, (Action)Raise);
            else
                Raise();
        }
        catch { /* shutting down */ }
    }

    private void Seek(double seconds)
    {
        if (reader == null || tap == null) return;
        if (!double.IsFinite(seconds)) seconds = 0;
        if (durationSeconds > 0) seconds = Math.Clamp(seconds, 0, Math.Max(0, durationSeconds - 0.001));
        else seconds = Math.Max(0, seconds);
        var wf = reader.WaveFormat;
        long destBytes = (long)(seconds * 4 * Math.Max(1, wf.Channels) * Math.Max(1, wf.SampleRate));
        try { reader.Position = Math.Min(destBytes, reader.Length); } catch { return; }
        tap.SeekFrames((long)(seconds * WaveEngine.MixRate));
        envelope?.ResetTo(seconds);
    }

    public void Play() { if (tap != null) tap.Playing = true; }
    public void Pause() { if (tap != null) tap.Playing = false; }
    public void Stop() { Pause(); Seek(0); }

    public void Close() => CloseDeck();

    private void CloseDeck()
    {
        try { if (engine != null && tap != null) engine.Detach(tap); } catch { }
        try { reader?.Dispose(); } catch { }
        if (tap != null) tap.Ended -= OnTapEnded;
        reader = null;
        tap = null;
        userLevel = null;
        fixLevel = null;
        limiter = null;
        durationSeconds = 0;
    }

    private static WaveEngine EnsureEngine()
    {
        lock (EngineGate)
        {
            if (engine == null) engine = WaveEngine.Start();
            return engine;
        }
    }

    public static void DisposeEngine()
    {
        lock (EngineGate)
        {
            try { engine?.Dispose(); } catch { }
            engine = null;
        }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        CloseDeck();
    }
}
