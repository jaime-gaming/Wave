using System;
using System.Collections.Generic;
using System.IO;
using NAudio.Wave;

namespace Wave.Windows;

// Analysis side of Fix Volume. Mirrors the web limits (10 minutes / 48 MB)
// and shares the playback decoder so the analysis hears exactly what the
// engine plays.
internal static class VolumeFixer
{
    public const long MaxFileBytes = 48L * 1024 * 1024;
    public const double MaxDurationSeconds = 600;

    public static bool Eligible(Song song)
    {
        if (song.Duration <= 0 || song.Duration > MaxDurationSeconds) return false;
        try
        {
            var file = new FileInfo(song.Path);
            return file.Exists && file.Length <= MaxFileBytes;
        }
        catch { return false; }
    }

    // Decodes the whole file and measures it. Returns null when the file is
    // unreadable, too long or silent.
    public static VolumeFix? AnalyzeFile(string path)
    {
        AudioFileReader? reader = null;
        try
        {
            reader = new AudioFileReader(path);
            int channels = reader.WaveFormat.Channels;
            int sampleRate = reader.WaveFormat.SampleRate;
            long frames = reader.Length / 4 / Math.Max(1, channels);
            if (frames <= 0 || sampleRate <= 0 || (double)frames / sampleRate > MaxDurationSeconds)
                return null;
            var data = new float[channels][];
            for (int c = 0; c < channels; c++) data[c] = new float[frames];
            var buffer = new float[sampleRate * channels];
            long frame = 0;
            while (frame < frames)
            {
                int n = reader.Read(buffer.AsSpan());
                if (n <= 0) break;
                int count = n / channels;
                for (int i = 0; i < count && frame < frames; i++, frame++)
                    for (int c = 0; c < channels; c++)
                        data[c][frame] = buffer[i * channels + c];
            }
            if (frame <= 0) return null;
            // Cut the channels back to the decoded frame count; VBR containers
            // often promise more frames than the decoder produces, and the
            // padding would otherwise be measured as silence.
            var filled = new float[channels][];
            int decoded = (int)frame;
            for (int c = 0; c < channels; c++) filled[c] = data[c][..decoded];
            return VolumeAnalysis.Analyze(filled, sampleRate);
        }
        catch { return null; }
        finally { try { reader?.Dispose(); } catch { } }
    }
}
