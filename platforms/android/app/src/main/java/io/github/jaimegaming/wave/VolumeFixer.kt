package io.github.jaimegaming.wave

import android.content.Context
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

// Analysis side of Fix Volume. Mirrors the web limits (10 minutes / 48 MB)
// and decodes through the same platform decoder that plays the song.
object VolumeFixer {
    const val MAX_FILE_BYTES: Long = 48L * 1024 * 1024
    const val MAX_DURATION_SECONDS = 600.0

    fun eligible(context: Context, song: Song): Boolean {
        if (!(song.duration > 0) || song.duration > MAX_DURATION_SECONDS) return false
        return sizeOf(context, song.path)?.let { it <= MAX_FILE_BYTES } ?: true
    }

    private fun sizeOf(context: Context, path: String): Long? {
        return try {
            if (path.startsWith("content://")) {
                context.contentResolver.query(Uri.parse(path), arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val size = cursor.getLong(0)
                        if (size >= 0) size else null
                    } else null
                }
            } else {
                File(path).length()
            }
        } catch (_: Exception) {
            null
        }
    }

    // Decodes the whole track and measures it. Returns null when the track is
    // unreadable, too long or silent.
    fun analyzeFile(context: Context, song: Song): VolumeFix? {
        if (!eligible(context, song)) return null
        val sampleRate: Int
        val channels: Int
        val pcm: FloatArray
        try {
            val decoded = decode(context, song) ?: return null
            sampleRate = decoded.sampleRate
            channels = decoded.channels
            pcm = decoded.samples
        } catch (_: Throwable) {
            return null
        }
        val frames = pcm.size / channels
        if (frames <= 0) return null
        val channelArrays = Array(channels) { c ->
            FloatArray(frames) { f -> pcm[f * channels + c] }
        }
        return try {
            volumeCorrection(channelArrays.toList(), sampleRate.toDouble())
        } catch (_: Exception) {
            null
        }
    }

    private class Decoded(val sampleRate: Int, val channels: Int, val samples: FloatArray)

    private fun decode(context: Context, song: Song): Decoded? {
        val extractor = MediaExtractor()
        var decoder: MediaCodec? = null
        try {
            if (song.path.startsWith("content://")) {
                extractor.setDataSource(context, Uri.parse(song.path), null)
            } else {
                extractor.setDataSource(song.path)
            }
            var audioTrack = -1
            for (i in 0 until extractor.trackCount) {
                val mime = extractor.getTrackFormat(i).getString(MediaFormat.KEY_MIME) ?: continue
                if (mime.startsWith("audio/")) { audioTrack = i; break }
            }
            if (audioTrack < 0) return null
            val format = extractor.getTrackFormat(audioTrack)
            val mime = format.getString(MediaFormat.KEY_MIME) ?: return null
            extractor.selectTrack(audioTrack)
            val sampleRate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            val channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
            if (sampleRate <= 0 || channels <= 0) return null
            val durationUs = if (format.containsKey(MediaFormat.KEY_DURATION)) format.getLong(MediaFormat.KEY_DURATION) else 0L
            val estimatedFrames = if (durationUs > 0) ((durationUs / 1_000_000.0) * sampleRate).toLong() + 4096 else sampleRate.toLong() * MAX_DURATION_SECONDS.toLong()
            if (estimatedFrames > sampleRate.toLong() * 600L + sampleRate) return null
            decoder = MediaCodec.createDecoderByType(mime)
            decoder.configure(format, null, null, 0)
            decoder.start()

            val capacity = (estimatedFrames * channels).coerceAtMost(Int.MAX_VALUE.toLong()).toInt()
            val pcm = FloatArray(capacity)
            var writtenSamples = 0L

            val bufferInfo = MediaCodec.BufferInfo()
            var inputDone = false
            var outputDone = false
            var idleIterations = 0
            val deadline = System.currentTimeMillis() + 90_000

            while (!outputDone && idleIterations < 400 && System.currentTimeMillis() < deadline) {
                if (!inputDone) {
                    val inputIndex = decoder.dequeueInputBuffer(10_000)
                    if (inputIndex >= 0) {
                        val inputBuffer = decoder.getInputBuffer(inputIndex)
                        if (inputBuffer == null) {
                            inputDone = true
                        } else {
                            val sampleSize = extractor.sampleSize
                            if (sampleSize < 0) {
                                decoder.queueInputBuffer(inputIndex, 0, 0, 0L, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                inputDone = true
                            } else {
                                val presentationTime = extractor.sampleTime
                                inputBuffer.clear()
                                val read = extractor.readSampleData(inputBuffer, 0)
                                if (read < 0) {
                                    decoder.queueInputBuffer(inputIndex, 0, 0, presentationTime, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                                    inputDone = true
                                } else {
                                    decoder.queueInputBuffer(inputIndex, 0, read, presentationTime, 0)
                                    extractor.advance()
                                    idleIterations = 0
                                }
                            }
                        }
                    }
                }
                val outputIndex = decoder.dequeueOutputBuffer(bufferInfo, 10_000)
                when {
                    outputIndex >= 0 -> {
                        idleIterations = 0
                        val outputBuffer = decoder.getOutputBuffer(outputIndex)
                        if (outputBuffer != null && bufferInfo.size > 0) {
                            outputBuffer.position(bufferInfo.offset)
                            outputBuffer.limit(bufferInfo.offset + bufferInfo.size)
                            outputBuffer.order(ByteOrder.LITTLE_ENDIAN)
                            val shorts = bufferInfo.size / 2
                            var i = 0
                            while (i < shorts && writtenSamples < capacity) {
                                pcm[writtenSamples.toInt()] = outputBuffer.getShort() / 32768.0f
                                writtenSamples++
                                i++
                            }
                        }
                        decoder.releaseOutputBuffer(outputIndex, false)
                        if (bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
                    }
                    outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED || outputIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> {
                        idleIterations++
                    }
                    else -> idleIterations++
                }
            }

            if (!outputDone) return null // a truncated decode would measure the wrong loudness
            if (writtenSamples >= capacity) return null // more audio than the size cap; skip rather than measure a prefix
            val finalSamples = pcm.copyOf(writtenSamples.toInt())
            if (finalSamples.isEmpty()) return null
            return Decoded(sampleRate, channels, finalSamples)
        } finally {
            try { decoder?.stop() } catch (_: Exception) { }
            try { decoder?.release() } catch (_: Exception) { }
            try { extractor.release() } catch (_: Exception) { }
        }
    }
}
