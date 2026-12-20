package `in`.co.mydashboard.app

import android.content.Context
import android.webkit.CookieManager
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class OfflineCacheManager(private val context: Context) {

    private val cacheDir = File(context.filesDir, "offline_cache").apply { mkdirs() }
    private val metaFile = File(cacheDir, "_meta.json")
    private val executor = Executors.newSingleThreadExecutor()

    @Volatile
    private var syncing = false

    fun hasSessionCookie(): Boolean {
        val cookie = CookieManager.getInstance().getCookie(BASE_URL) ?: return false
        return cookie.split(';').any { it.trim().startsWith("milk_token=") && it.trim().length > 11 }
    }

    fun getToolJson(tool: String): String {
        if (!SYNC_TOOLS.contains(tool)) return """{"success":false,"items":[]}"""
        val f = File(cacheDir, "$tool.json")
        return if (f.exists()) f.readText(Charsets.UTF_8) else """{"success":true,"items":[]}"""
    }

    fun getCacheMeta(): String {
        return if (metaFile.exists()) {
            metaFile.readText(Charsets.UTF_8)
        } else {
            """{"lastSync":null,"totalToolsCached":0}"""
        }
    }

    fun shouldAutoSync(): Boolean {
        if (!hasSessionCookie() || syncing) return false
        if (!metaFile.exists()) return true
        return try {
            val last = JSONObject(metaFile.readText(Charsets.UTF_8)).optLong("lastSyncMs", 0L)
            System.currentTimeMillis() - last > AUTO_SYNC_INTERVAL_MS
        } catch (_: Exception) {
            true
        }
    }

    fun clearCache() {
        cacheDir.listFiles()?.forEach { it.delete() }
    }

    fun syncAllAsync(force: Boolean = false, onComplete: ((Boolean, String) -> Unit)? = null) {
        if (syncing) {
            onComplete?.invoke(false, "Sync already running")
            return
        }
        val cookie = CookieManager.getInstance().getCookie(BASE_URL)
        if (cookie.isNullOrBlank() || !hasSessionCookie()) {
            // Never retain another/logged-out user's offline snapshot
            clearCache()
            onComplete?.invoke(false, "Login required to sync offline cache")
            return
        }
        if (!force && !shouldAutoSync()) {
            onComplete?.invoke(true, "Cache is fresh")
            return
        }

        syncing = true
        executor.execute {
            var cachedCount = 0
            var unauthorized = false
            var failedCount = 0

            try {
                for (tool in SYNC_TOOLS) {
                    val conn = (URL("$BASE_URL/api/sync?tool=$tool").openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 10_000
                        readTimeout = 15_000
                        setRequestProperty("Cookie", cookie)
                        setRequestProperty("Accept", "application/json")
                    }

                    try {
                        val code = conn.responseCode
                        if (code == 401) {
                            unauthorized = true
                            break
                        }
                        if (code in 200..299) {
                            val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                            val json = JSONObject(body)
                            if (json.optBoolean("success", false)) {
                                // Atomic write via temp file
                                val tmp = File(cacheDir, "$tool.json.tmp")
                                val target = File(cacheDir, "$tool.json")
                                tmp.writeText(body, Charsets.UTF_8)
                                if (target.exists()) target.delete()
                                tmp.renameTo(target)
                                cachedCount += 1
                            } else {
                                failedCount += 1
                            }
                        } else {
                            failedCount += 1
                        }
                    } finally {
                        conn.disconnect()
                    }
                }

                if (unauthorized) {
                    clearCache()
                    onComplete?.invoke(false, "Session expired — please log in again")
                } else {
                    val existingCount = SYNC_TOOLS.count { File(cacheDir, "$it.json").exists() }
                    val now = System.currentTimeMillis()
                    val meta = JSONObject().apply {
                        put("lastSyncMs", now)
                        put("lastSync", now)
                        put("totalToolsCached", existingCount)
                        put("lastRunSynced", cachedCount)
                        put("lastRunFailed", failedCount)
                    }
                    metaFile.writeText(meta.toString(), Charsets.UTF_8)
                    val msg = if (failedCount == 0) {
                        "Synced $cachedCount/${SYNC_TOOLS.size} tools"
                    } else {
                        "Synced $cachedCount tools ($failedCount failed)"
                    }
                    onComplete?.invoke(cachedCount > 0, msg)
                }
            } catch (e: Exception) {
                onComplete?.invoke(false, "Offline or network error: ${e.message ?: "unknown"}")
            } finally {
                syncing = false
            }
        }
    }

    companion object {
        // Permanent Cloudflare Pages URL so the app keeps working even if custom domain expires
        const val BASE_URL = "https://mydashboard-713.pages.dev"
        private const val AUTO_SYNC_INTERVAL_MS = 10 * 60 * 1000L // 10 minutes

        // Strictly mirrors src/lib/sync.ts SUPPORTED_SYNC_TOOLS (passwords intentionally excluded!)
        val SYNC_TOOLS = listOf(
            "notes",
            "expenses",
            "habits",
            "cylinder",
            "milk",
            "newspaper",
            "tuition",
            "rent",
            "subscriptions",
            "vehicles",
            "udhar",
            "warranty",
        )
    }
}
