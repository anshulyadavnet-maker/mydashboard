package `in`.co.mydashboard.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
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
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var root: FrameLayout
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var liveWebView: WebView
    private lateinit var offlineWebView: WebView
    private lateinit var lockOverlay: LinearLayout
    private lateinit var lockMessage: TextView

    private lateinit var appLockManager: AppLockManager
    private lateinit var cacheManager: OfflineCacheManager

    private var showingOffline = false
    private var lockVisible = false
    // Prevent SwipeRefreshLayout from hijacking upward scrolls inside notes/modals/inner containers
    @Volatile
    private var pullRefreshAllowed = false

    // 3-finger quick tap tracking to open Offline Snapshot & Lock settings while online
    private var gestureStartMs: Long = 0L
    private var maxPointersInGesture: Int = 0
    private var triggeredThreeFinger: Boolean = false

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Hide app preview in Recent Apps switcher & block screenshots of sensitive screens
        window.setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        )

        // Ensure crisp white icons on dark status & navigation bars
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        appLockManager = AppLockManager(this)
        cacheManager = OfflineCacheManager(this)

        root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0B"))
        }

        // Prevent Android 15 edge-to-edge status bar, gesture bar, and keyboard from overlapping content
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        // 1. Clean full-area Live WebView (NO top bar, NO floating button, NO JS bridge)
        liveWebView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#0A0A0B"))
            configureWebSettings(settings, isOfflineAsset = false)
            webChromeClient = WebChromeClient()
            webViewClient = buildLiveWebViewClient()
        }

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(Color.parseColor("#0D9488"))
            setOnChildScrollUpCallback { _, _ ->
                liveWebView.scrollY > 0 || !pullRefreshAllowed
            }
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
        root.addView(
            swipeRefresh,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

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
        root.addView(
            offlineWebView,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        // 3. Native App Lock Overlay
        lockOverlay = buildLockOverlay()
        root.addView(
            lockOverlay,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        setContentView(root)
        ViewCompat.requestApplyInsets(root)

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

        // One-time subtle tip for discovering 3-finger Offline Snapshot gesture
        val prefs = getSharedPreferences("mydashboard_ui_prefs", Context.MODE_PRIVATE)
        if (!prefs.getBoolean("three_finger_tip_shown", false)) {
            prefs.edit().putBoolean("three_finger_tip_shown", true).apply()
            Toast.makeText(
                this,
                "Tip: 3-finger tap anytime to open Offline Cache & Lock settings",
                Toast.LENGTH_LONG
            ).show()
        }

        // Initial load (offline snapshot immediately if no internet)
        if (isOnline()) {
            liveWebView.loadUrl(OfflineCacheManager.BASE_URL)
        } else {
            openOfflineView()
        }
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (!showingOffline && !lockVisible) {
            when (ev.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    gestureStartMs = SystemClock.elapsedRealtime()
                    maxPointersInGesture = 1
                    triggeredThreeFinger = false
                    // Default false until JS confirms page is at top & touch is not inside a modal/scrollable box
                    pullRefreshAllowed = false
                    checkPullToRefreshAllowed(ev.rawX, ev.rawY)
                }
                MotionEvent.ACTION_POINTER_DOWN -> {
                    if (ev.pointerCount > maxPointersInGesture) {
                        maxPointersInGesture = ev.pointerCount
                    }
                }
                MotionEvent.ACTION_UP -> {
                    val elapsed = SystemClock.elapsedRealtime() - gestureStartMs
                    val isThreeFingerTap = maxPointersInGesture == 3 && !triggeredThreeFinger && elapsed in 1L..550L
                    maxPointersInGesture = 0
                    if (isThreeFingerTap) {
                        triggeredThreeFinger = true
                        val cancelEvent = MotionEvent.obtain(ev).apply {
                            action = MotionEvent.ACTION_CANCEL
                        }
                        super.dispatchTouchEvent(cancelEvent)
                        cancelEvent.recycle()
                        openOfflineView()
                        return true
                    }
                }
                MotionEvent.ACTION_CANCEL -> {
                    maxPointersInGesture = 0
                    triggeredThreeFinger = false
                }
            }
        }
        return super.dispatchTouchEvent(ev)
    }

    private fun checkPullToRefreshAllowed(rawX: Float, rawY: Float) {
        if (liveWebView.scrollY > 0) {
            pullRefreshAllowed = false
            return
        }
        val loc = IntArray(2)
        liveWebView.getLocationOnScreen(loc)
        val density = resources.displayMetrics.density
        val cssX = (rawX - loc[0]) / density
        val cssY = (rawY - loc[1]) / density

        val js = """
            (function(){
              if (window.scrollY > 0 || (document.documentElement && document.documentElement.scrollTop > 0) || (document.body && document.body.scrollTop > 0)) return false;
              if (document.body && getComputedStyle(document.body).overflow === 'hidden') return false;
              var overlays = document.querySelectorAll('.modal-overlay, .history-drawer.is-open');
              for (var i = 0; i < overlays.length; i++) {
                var cs = getComputedStyle(overlays[i]);
                if (cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0') return false;
              }
              var el = document.elementFromPoint($cssX, $cssY);
              while (el && el !== document.body) {
                var s = getComputedStyle(el);
                if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollTop > 0) return false;
                if (el.tagName === 'TEXTAREA' && el.scrollHeight > el.clientHeight) return false;
                el = el.parentElement;
              }
              return true;
            })();
        """.trimIndent()

        liveWebView.evaluateJavascript(js) { result ->
            pullRefreshAllowed = (result == "true")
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
            setPadding(dp(24), dp(24), dp(24), dp(24))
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
            setPadding(0, dp(12), 0, dp(6))
        }
        lockMessage = TextView(this).apply {
            text = "Verify with fingerprint, face, or device PIN to continue."
            textSize = 13f
            setTextColor(Color.parseColor("#94A3B8"))
            gravity = Gravity.CENTER
            setPadding(0, 0, 0, dp(20))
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
        lockVisible = true
        lockOverlay.visibility = View.VISIBLE
    }

    private fun hideLockOverlay() {
        lockVisible = false
        lockOverlay.visibility = View.GONE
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
        offlineWebView.visibility = View.VISIBLE
        refreshOfflineUi()
    }

    private fun closeOfflineView() {
        showingOffline = false
        offlineWebView.visibility = View.GONE
        swipeRefresh.visibility = View.VISIBLE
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
