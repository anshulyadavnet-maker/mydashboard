# Keep JavaScript interface methods used only by local offline assets
-keepclassmembers class in.co.mydashboard.app.OfflineJsBridge {
    @android.webkit.JavascriptInterface <methods>;
}
