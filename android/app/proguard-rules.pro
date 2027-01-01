# Capacitor
-keep class com.getcapacitor.** { *; }

# App
-keep class pro.blasto.game.MainActivity { *; }

# Keep all Capacitor plugin annotations
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepattributes *Annotation*

# WebView JS interface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
