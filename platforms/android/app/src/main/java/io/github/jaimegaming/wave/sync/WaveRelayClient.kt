package io.github.jaimegaming.wave.sync

import java.net.HttpURLConnection
import java.net.URL
import java.util.Base64

/**
 * The optional rendezvous service from docs/PAIRING.md: a six-digit locator
 * for the WebRTC offer and answer. It is not authentication; the SAS
 * comparison is. Rooms expire after two minutes. Fails closed and fast.
 */
internal class WaveRelayClient(private val base: String = "https://wave.jaime-gaming.com/api/pair") {
    data class Room(val code: String, val host: String)
    data class Joined(val offer: String, val guest: String)
    data class TurnGrant(val urls: List<String>, val username: String, val credential: String, val ttl: Long)

    /**
     * Ephemeral TURN credentials minted by the relay (coturn REST scheme). Null
     * when the deployment has no relay configured or the grant is malformed;
     * callers fall back to STUN-only and linking still works on friendly NATs.
     */
    fun turnGrant(): TurnGrant? {
        return try {
            val body = SyncJson.write(emptyMap<String, String>()).toByteArray(Charsets.UTF_8)
            val connection = URL("$base/turn").openConnection() as HttpURLConnection
            try {
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.connectTimeout = 4000
                connection.readTimeout = 4000
                connection.setRequestProperty("content-type", "application/json")
                connection.outputStream.use { it.write(body) }
                if (connection.responseCode !in 200..299) return null
                val text = connection.inputStream.use { it.readBytes().toString(Charsets.UTF_8) }
                val parsed = SyncJson.parse(text) as? Map<*, *> ?: return null
                if (parsed["configured"] != true) return null
                val urls = (parsed["urls"] as? List<*>)?.mapNotNull { it as? String } ?: return null
                val urlRegex = Regex("^turns?:[a-z0-9][a-z0-9.-]{0,252}[a-z0-9](:([0-9]{1,5}))?(\\?transport=(udp|tcp))?$")
                if (urls.isEmpty() || urls.size > 8) return null
                for (url in urls) {
                    val m = urlRegex.find(url) ?: return null
                    val port = m.groups[2]?.value?.toIntOrNull()
                    if (port != null && (port < 1 || port > 65535)) return null
                }
                val username = parsed["username"] as? String ?: return null
                // coturn REST usernames look like "<expiry>:wave"; Cloudflare Realtime TURN issues its own printable tokens.
                if (!Regex("^[!-~]{1,384}$").matches(username)) return null
                val credential = parsed["credential"] as? String ?: return null
                if (credential.isEmpty() || credential.length > 1024) return null
                val ttl = (parsed["ttl"] as? Number)?.toLong() ?: return null
                if (ttl < 60 || ttl > 86400) return null
                TurnGrant(urls, username, credential, ttl)
            } finally {
                connection.disconnect()
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun post(action: String, body: Map<String, String>, timeoutMs: Int = 5000): Map<*, *> {
        val payload = SyncJson.write(body).toByteArray(Charsets.UTF_8)
        val connection = URL("$base/$action").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.doOutput = true
            connection.connectTimeout = timeoutMs
            connection.readTimeout = timeoutMs
            connection.setRequestProperty("content-type", "application/json")
            connection.outputStream.use { it.write(payload) }
            if (connection.responseCode !in 200..299)
                throw IllegalStateException("That code is no longer available. Ask for a new one.")
            // The relay only ever answers with a tiny JSON document; read at
            // most 24_001 bytes so an unbounded body is never buffered fully.
            val max = 24_000
            val bytes = connection.inputStream.use { input ->
                val out = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(4096)
                var total = 0
                while (true) {
                    val read = input.read(buffer)
                    if (read == -1) break
                    total += read
                    if (total > max) throw IllegalStateException("That code is no longer available. Ask for a new one.")
                    out.write(buffer, 0, read)
                }
                out.toByteArray()
            }
            val text = bytes.toString(Charsets.UTF_8)
            val parsed = SyncJson.parse(text)
            if (parsed !is Map<*, *>) throw IllegalStateException("That code is no longer available. Ask for a new one.")
            return parsed
        } finally {
            connection.disconnect()
        }
    }

    fun createRoom(offer: String): Room {
        val result = post("create", mapOf("offer" to offer))
        val code = result["code"] as? String
        val host = result["host"] as? String
        if (code == null || !Regex("^\\d{6}$").matches(code)) throw IllegalStateException("unavailable")
        if (host == null || !Regex("^[0-9a-f]{48}$").matches(host)) throw IllegalStateException("unavailable")
        return Room(code, host)
    }

    fun joinRoom(code: String): Joined {
        val result = post("join", mapOf("code" to code))
        val offer = result["offer"] as? String
        val guest = result["guest"] as? String
        if (offer == null || !Regex("^wave1\\.[dp]\\.[A-Za-z0-9_-]{1,24000}$").matches(offer)) throw IllegalStateException("unavailable")
        if (guest == null || !Regex("^[0-9a-f]{48}$").matches(guest)) throw IllegalStateException("unavailable")
        return Joined(offer, guest)
    }

    fun answerRoom(code: String, guest: String, answer: String) {
        post("answer", mapOf("code" to code, "guest" to guest, "answer" to answer))
    }

    /** null while nobody has joined yet. */
    fun pollRoom(code: String, host: String): String? {
        val result = post("poll", mapOf("code" to code, "host" to host))
        if (result["waiting"] == true) return null
        val answer = result["answer"] as? String
        if (answer == null || !Regex("^wave1\\.[dp]\\.[A-Za-z0-9_-]{1,24000}$").matches(answer)) throw IllegalStateException("unavailable")
        return answer
    }

    fun cancelRoom(code: String, host: String) {
        try {
            post("cancel", mapOf("code" to code, "host" to host), timeoutMs = 3000)
        } catch (_: Exception) {
        }
    }
}
