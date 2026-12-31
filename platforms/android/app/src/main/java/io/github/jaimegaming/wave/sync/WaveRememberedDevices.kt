package io.github.jaimegaming.wave.sync

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** A device whose v2 pairing we confirmed once. Only a key fingerprint is stored. */
internal data class WaveRememberedDevice(
    val deviceId: String,
    val name: String,
    val platform: String,
    val fingerprint: String,
    val pairedAt: Long,
    val lastSeenAt: Long,
)

/** Remembers previously confirmed peers so later pairings can skip re-comparing the SAS. */
internal class WaveRememberedDevices(context: Context) {
    private val prefs = context.getSharedPreferences("wave-sync-devices", Context.MODE_PRIVATE)

    fun all(): List<WaveRememberedDevice> {
        val raw = prefs.getString("devices", null) ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull { index ->
                val item = array.optJSONObject(index) ?: return@mapNotNull null
                val deviceId = item.optString("deviceId").takeIf { it.isNotBlank() } ?: return@mapNotNull null
                val fingerprint = item.optString("fingerprint").takeIf { it.isNotBlank() } ?: return@mapNotNull null
                WaveRememberedDevice(
                    deviceId = deviceId,
                    name = item.optString("name").takeIf { it.isNotBlank() } ?: "Wave device",
                    platform = item.optString("platform").takeIf { it.isNotBlank() } ?: "web",
                    fingerprint = fingerprint,
                    pairedAt = item.optLong("pairedAt"),
                    lastSeenAt = item.optLong("lastSeenAt"),
                )
            }
        } catch (_: Exception) { emptyList() }
    }

    fun save(device: WaveRememberedDevice) {
        val current = all().filterNot { it.deviceId == device.deviceId } + device
        val array = JSONArray()
        for (item in current.takeLast(32)) {
            array.put(JSONObject()
                .put("deviceId", item.deviceId).put("name", item.name.take(64))
                .put("platform", item.platform).put("fingerprint", item.fingerprint)
                .put("pairedAt", item.pairedAt).put("lastSeenAt", item.lastSeenAt))
        }
        prefs.edit().putString("devices", array.toString()).apply()
    }

    fun remove(deviceId: String) {
        val current = all().filterNot { it.deviceId == deviceId }
        val array = JSONArray()
        for (item in current) {
            array.put(JSONObject()
                .put("deviceId", item.deviceId).put("name", item.name)
                .put("platform", item.platform).put("fingerprint", item.fingerprint)
                .put("pairedAt", item.pairedAt).put("lastSeenAt", item.lastSeenAt))
        }
        prefs.edit().putString("devices", array.toString()).apply()
    }

    /** True when this peer was confirmed before with exactly this key. */
    fun matches(deviceId: String, fingerprint: String): Boolean =
        all().any { it.deviceId == deviceId && it.fingerprint == fingerprint }

    fun touch(deviceId: String) {
        val current = all()
        save(current.firstOrNull { it.deviceId == deviceId }?.copy(lastSeenAt = System.currentTimeMillis()) ?: return)
    }
}
