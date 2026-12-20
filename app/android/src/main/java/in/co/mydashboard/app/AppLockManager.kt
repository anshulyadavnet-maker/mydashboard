package `in`.co.mydashboard.app

import android.content.Context
import android.os.Build
import android.os.SystemClock
import androidx.appcompat.app.AppCompatActivity
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat

class AppLockManager(private val activity: AppCompatActivity) {

    private val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private var lastBackgroundMs: Long = 0L
    private var promptShowing: Boolean = false
    var isUnlocked: Boolean = false
        private set

    fun isEnabled(): Boolean = prefs.getBoolean(KEY_LOCK_ENABLED, true)

    fun setEnabled(enabled: Boolean) {
        prefs.edit().putBoolean(KEY_LOCK_ENABLED, enabled).apply()
        if (!enabled) isUnlocked = true
    }

    fun onEnterBackground() {
        lastBackgroundMs = SystemClock.elapsedRealtime()
    }

    fun needsUnlock(): Boolean {
        if (!isEnabled()) return false
        if (!canAuthenticate()) return false // Don't lock out users without screen lock
        if (!isUnlocked) return true
        return lastBackgroundMs > 0L && (SystemClock.elapsedRealtime() - lastBackgroundMs) >= LOCK_TIMEOUT_MS
    }

    private fun canAuthenticate(): Boolean {
        val manager = BiometricManager.from(activity)
        val authenticators = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            BIOMETRIC_STRONG or DEVICE_CREDENTIAL
        } else {
            @Suppress("DEPRECATION")
            BIOMETRIC_STRONG or BiometricManager.Authenticators.DEVICE_CREDENTIAL
        }
        return manager.canAuthenticate(authenticators) == BiometricManager.BIOMETRIC_SUCCESS
    }

    fun authenticate(onSuccess: () -> Unit, onBlocked: (String) -> Unit) {
        if (promptShowing) return
        if (!isEnabled() || !canAuthenticate()) {
            isUnlocked = true
            lastBackgroundMs = 0L
            onSuccess()
            return
        }

        val executor = ContextCompat.getMainExecutor(activity)
        val callback = object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                promptShowing = false
                isUnlocked = true
                lastBackgroundMs = 0L
                onSuccess()
            }

            override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                promptShowing = false
                isUnlocked = false
                onBlocked(errString.toString())
            }

            override fun onAuthenticationFailed() {
                // Keep prompt open so user can retry or switch to PIN/pattern
            }
        }

        val promptInfoBuilder = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock My Dashboard")
            .setSubtitle("Use fingerprint, face unlock, or your device PIN")

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            promptInfoBuilder.setAllowedAuthenticators(BIOMETRIC_STRONG or DEVICE_CREDENTIAL)
        } else {
            @Suppress("DEPRECATION")
            promptInfoBuilder.setDeviceCredentialAllowed(true)
        }

        promptShowing = true
        BiometricPrompt(activity, executor, callback).authenticate(promptInfoBuilder.build())
    }

    companion object {
        private const val PREFS_NAME = "mydashboard_lock_prefs"
        private const val KEY_LOCK_ENABLED = "app_lock_enabled"
        private const val LOCK_TIMEOUT_MS = 30_000L // Re-lock after 30s in background
    }
}
