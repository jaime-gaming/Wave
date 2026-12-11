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
            val text = connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
            if (text.length > 24_000) throw IllegalStateException("That code is no longer available. Ask for a new one.")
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
