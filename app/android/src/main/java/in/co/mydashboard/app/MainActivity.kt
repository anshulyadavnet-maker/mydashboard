package `in`.co.mydashboard.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var root: FrameLayout
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var liveWebView: WebView
    private lateinit var offlineWebView: WebView
    private lateinit var lockOverlay: LinearLayout
    private lateinit var lockMessage: TextView
    private lateinit var floatingChip: Button

    private lateinit var appLockManager: AppLockManager
    private lateinit var cacheManager: OfflineCacheManager

    private var showingOffline = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Hide app preview in Recent Apps switcher & block screenshots of sensitive screens
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )

        appLockManager = AppLockManager(this)
        cacheManager = OfflineCacheManager(this)

        root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0B"))
        }

        // 1. Live WebView (NO JavaScriptInterface attached to remote web content)
        liveWebView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0B"))
            configureWebSettings(settings, isOfflineAsset = false)
            webChromeClient = WebChromeClient()
            webViewClient = buildLiveWebViewClient()
        }

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(Color.parseColor("#0D9488"))
            setOnRefreshListener {
                if (isOnline()) {
                    liveWebView.reload()
                } else {
                    isRefreshing = false
                    openOfflineView()
                }
            }
            addView(
                liveWebView,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
                )
            )
        }
        root.addView(swipeRefresh)

        // 2. Dedicated local Offline Snapshot Viewer WebView (strictly isolated bridge)
        offlineWebView = WebView(this).apply {
            visibility = View.GONE
            setBackgroundColor(Color.parseColor("#0A0A0B"))
            configureWebSettings(settings, isOfflineAsset = true)
            webChromeClient = WebChromeClient()
            addJavascriptInterface(
                OfflineJsBridge(
                    cacheManager = cacheManager,
                    appLockManager = appLockManager,
                    onCloseOffline = { runOnUiThread { closeOfflineView() } },
                    onSyncNow = { runOnUiThread { triggerManualSync() } },
                    onCacheCleared = { runOnUiThread { refreshOfflineUi() } },
                ),
                "OfflineBridge"
            )
            loadUrl("file:///android_asset/offline/index.html")
        }
        root.addView(offlineWebView)

        // 3. Subtle floating Offline Cache chip (bottom-right, above nav)
        floatingChip = Button(this).apply {
            text = "📦 Offline"
            textSize = 11f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#CC13151A"))
            setPadding(24, 10, 24, 10)
            alpha = 0.88f
            setOnClickListener { openOfflineView() }
        }
        val chipParams = FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM or Gravity.END
        ).apply {
            bottomMargin = 165
            rightMargin = 28
        }
        root.addView(floatingChip, chipParams)

        // 4. Native App Lock Overlay
        lockOverlay = buildLockOverlay()
        root.addView(lockOverlay)

        setContentView(root)

        // Persist cookies across app restarts
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(liveWebView, false)
        }

        // Handle back button inside WebView / Offline viewer
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (showingOffline) {
                    if (isOnline()) closeOfflineView() else finish()
                } else if (liveWebView.canGoBack()) {
                    liveWebView.goBack()
                } else {
                    finish()
                }
            }
        })

        // Initial load (offline snapshot immediately if no internet)
        if (isOnline()) {
            liveWebView.loadUrl(OfflineCacheManager.BASE_URL)
        } else {
            openOfflineView()
        }
    }

    override fun onStart() {
        super.onStart()
        if (appLockManager.needsUnlock()) {
            showLockOverlay()
            promptUnlock()
        } else {
            hideLockOverlay()
        }
    }

    override fun onStop() {
        super.onStop()
        CookieManager.getInstance().flush()
        appLockManager.onEnterBackground()
    }

    private fun buildLockOverlay(): LinearLayout {
        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#0A0A0B"))
            setPadding(48, 48, 48, 48)
            visibility = View.GONE
            isClickable = true
            isFocusable = true
        }
        val icon = TextView(this).apply {
            text = "🔐"
            textSize = 48f
            gravity = Gravity.CENTER
        }
        val title = TextView(this).apply {
            text = "My Dashboard Locked"
            textSize = 20f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            setPadding(0, 20, 0, 8)
        }
        lockMessage = TextView(this).apply {
            text = "Verify with fingerprint, face, or device PIN to continue."
            textSize = 13f
            setTextColor(Color.parseColor("#94A3B8"))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, 32)
        }
        val unlockBtn = Button(this).apply {
            text = "Unlock"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#0D9488"))
            setOnClickListener { promptUnlock() }
        }
        layout.addView(icon)
        layout.addView(title)
        layout.addView(lockMessage)
        layout.addView(unlockBtn)
        return layout
    }

    private fun showLockOverlay() {
        lockOverlay.visibility = View.VISIBLE
        floatingChip.visibility = View.GONE
    }

    private fun hideLockOverlay() {
        lockOverlay.visibility = View.GONE
        floatingChip.visibility = if (showingOffline) View.GONE else View.VISIBLE
    }

    private fun promptUnlock() {
        appLockManager.authenticate(
            onSuccess = {
                hideLockOverlay()
                if (isOnline()) cacheManager.syncAllAsync(force = false)
            },
            onBlocked = { msg ->
                lockMessage.text = msg.ifBlank { "Authentication required to open My Dashboard." }
            }
        )
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebSettings(settings: WebSettings, isOfflineAsset: Boolean) {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = false
        settings.allowFileAccess = isOfflineAsset
        settings.allowContentAccess = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        settings.cacheMode = if (isOfflineAsset) WebSettings.LOAD_NO_CACHE else WebSettings.LOAD_DEFAULT
    }

    private fun buildLiveWebViewClient(): WebViewClient {
        return object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url ?: return false
                val scheme = url.scheme?.lowercase() ?: ""
                val host = url.host?.lowercase() ?: ""

                // Open phone, email, WhatsApp, and external domains in native apps
                if (scheme == "tel" || scheme == "mailto" || scheme == "sms" || scheme == "whatsapp") {
                    openExternal(url)
                    return true
                }
                if (host == "mydashboard-713.pages.dev" || host == "mydashboard.co.in" || host == "www.mydashboard.co.in") {
                    return false
                }
                if (scheme == "http" || scheme == "https") {
                    openExternal(url)
                    return true
                }
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                swipeRefresh.isRefreshing = false
                CookieManager.getInstance().flush()

                // Wipe cached JSON if logged out; otherwise keep offline snapshot fresh
                if (url != null && url.contains("/login") && !cacheManager.hasSessionCookie()) {
                    cacheManager.clearCache()
                } else if (isOnline() && cacheManager.shouldAutoSync()) {
                    cacheManager.syncAllAsync(force = false)
                }
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    swipeRefresh.isRefreshing = false
                    openOfflineView()
                }
            }
        }
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            Toast.makeText(this, "No app found to open link", Toast.LENGTH_SHORT).show()
        }
    }

    private fun openOfflineView() {
        showingOffline = true
        swipeRefresh.visibility = View.GONE
        floatingChip.visibility = View.GONE
        offlineWebView.visibility = View.VISIBLE
        refreshOfflineUi()
    }

    private fun closeOfflineView() {
        showingOffline = false
        offlineWebView.visibility = View.GONE
        swipeRefresh.visibility = View.VISIBLE
        floatingChip.visibility = View.VISIBLE
        if (isOnline() && (liveWebView.url.isNullOrBlank() || liveWebView.url == "about:blank")) {
            liveWebView.loadUrl(OfflineCacheManager.BASE_URL)
        }
    }

    private fun triggerManualSync() {
        if (!isOnline()) {
            Toast.makeText(this, "No internet connection", Toast.LENGTH_SHORT).show()
            refreshOfflineUi()
            return
        }
        cacheManager.syncAllAsync(force = true) { _, message ->
            runOnUiThread {
                Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
                refreshOfflineUi()
            }
        }
    }

    private fun refreshOfflineUi() {
        offlineWebView.evaluateJavascript("window.__onCacheUpdated && window.__onCacheUpdated();", null)
    }

    private fun isOnline(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }
}
