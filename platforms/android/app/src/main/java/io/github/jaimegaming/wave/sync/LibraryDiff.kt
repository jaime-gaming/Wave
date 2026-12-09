package io.github.jaimegaming.wave.sync

/** Planning only. No connection, persistence or file transfer is enabled here.
 * The baseline must have been acknowledged by both sides. Missing entries are
 * never treated as deletions, because an index may be incomplete. */
internal data class LibraryRevision(val id: String, val metadataHash: String, val fileHash: String?)

internal enum class SyncAction { SEND, RECEIVE, CONFLICT }

internal data class SyncPlanItem(
    val id: String,
    val action: SyncAction,
    val metadata: Boolean = false,
    val file: Boolean = false,
)

internal fun planLibrarySync(
    baseline: List<LibraryRevision>,
    local: List<LibraryRevision>,
    remote: List<LibraryRevision>,
): List<SyncPlanItem> {
    val hash = Regex("^[0-9a-f]{64}$")
    fun index(items: List<LibraryRevision>): Map<String, LibraryRevision> {
        val result = mutableMapOf<String, LibraryRevision>()
        items.forEach { item ->
            require(item.id.isNotEmpty() && hash.matches(item.metadataHash) &&
                (item.fileHash == null || hash.matches(item.fileHash)) && !result.containsKey(item.id)) {
                "Invalid or duplicate library revision"
            }
            result[item.id] = item
        }
        return result
    }
    val base = index(baseline)
    val left = index(local)
    val right = index(remote)
    return (left.keys + right.keys).sorted().mapNotNull { id ->
        val before = base[id]
        val a = left[id]
        val b = right[id]
        when {
            a != null && a == b -> null
            a == null || b == null -> {
                if (before != null) SyncPlanItem(id, SyncAction.CONFLICT)
                else {
                    val source = a ?: requireNotNull(b)
                    SyncPlanItem(id, if (a != null) SyncAction.SEND else SyncAction.RECEIVE,
                        metadata = true, file = source.fileHash != null)
                }
            }
            before != null && (a == before || b == before) -> {
                val send = b == before
                val source = if (send) a else b
                val target = if (send) b else a
                if (target.fileHash != null && source.fileHash == null) {
                    SyncPlanItem(id, SyncAction.CONFLICT)
                } else SyncPlanItem(id, if (send) SyncAction.SEND else SyncAction.RECEIVE,
                    metadata = source.metadataHash != target.metadataHash,
                    file = source.fileHash != null && source.fileHash != target.fileHash)
            }
            else -> SyncPlanItem(id, SyncAction.CONFLICT)
        }
    }
}
