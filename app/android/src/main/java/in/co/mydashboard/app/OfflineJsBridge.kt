package `in`.co.mydashboard.app

import android.webkit.JavascriptInterface

/**
 * Attached ONLY to the bundled local offlineWebView (file:///android_asset/offline/index.html).
 * NEVER attach this interface to the remote liveWebView.
 */
class OfflineJsBridge(
    private val cacheManager: OfflineCacheManager,
    private val appLockManager: AppLockManager,
    private val onCloseOffline: () -> Unit,
    private val onSyncNow: () -> Unit,
    private val onCacheCleared: () -> Unit,
) {
    @JavascriptInterface
    fun getToolJson(tool: String): String = cacheManager.getToolJson(tool)

    @JavascriptInterface
    fun getCacheMeta(): String = cacheManager.getCacheMeta()

    @JavascriptInterface
    fun isAppLockEnabled(): Boolean = appLockManager.isEnabled()

    @JavascriptInterface
    fun setAppLockEnabled(enabled: Boolean) {
        appLockManager.setEnabled(enabled)
    }

    @JavascriptInterface
    fun closeOfflineView() = onCloseOffline()

    @JavascriptInterface
    fun triggerSyncNow() = onSyncNow()

    @JavascriptInterface
    fun clearCache() {
        cacheManager.clearCache()
        onCacheCleared()
    }
}
