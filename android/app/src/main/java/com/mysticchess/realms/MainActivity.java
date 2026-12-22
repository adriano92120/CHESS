package com.mysticchess.realms;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class MainActivity extends Activity {
    // Adresse interne : le jeu embarqué dans l'APK est servi sous ce nom, sans passer par Internet.
    // (Charger directement file:///android_asset/ bloque les scripts « module » et les chemins /assets/.)
    private static final String HOTE = "appassets.androidplatform.net";
    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        webView = new WebView(this);
        webView.setLayoutParams(new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.rgb(8, 9, 20));
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!HOTE.equals(uri.getHost())) return null;
                return servir(uri.getPath());
            }
        });
        webView.setWebChromeClient(new WebChromeClient());
        // Android 15+ dessine l'appli sous la barre d'état : on décale le jeu pour qu'il reste entièrement visible.
        FrameLayout racine = new FrameLayout(this);
        racine.setBackgroundColor(Color.rgb(8, 9, 20));
        racine.addView(webView);
        racine.setOnApplyWindowInsetsListener((vue, marges) -> {
            vue.setPadding(marges.getSystemWindowInsetLeft(), marges.getSystemWindowInsetTop(), marges.getSystemWindowInsetRight(), marges.getSystemWindowInsetBottom());
            return marges;
        });
        setContentView(racine);
        if (state != null) webView.restoreState(state);
        else webView.loadUrl("https://" + HOTE + "/index.html");
    }

    private WebResourceResponse servir(String chemin) {
        String fichier = chemin == null ? "" : chemin.replaceFirst("^/+", "");
        if (fichier.isEmpty()) fichier = "index.html";
        if (fichier.contains("..")) return reponse404();
        try {
            InputStream flux = getAssets().open(fichier);
            Map<String, String> entetes = new HashMap<>();
            entetes.put("Cache-Control", "no-cache");
            return new WebResourceResponse(typeMime(fichier), fichier.matches(".*\\.(html|js|css|json|svg|txt)$") ? "UTF-8" : null, 200, "OK", entetes, flux);
        } catch (IOException e) {
            return reponse404();
        }
    }

    private static WebResourceResponse reponse404() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0]));
    }

    private static String typeMime(String f) {
        if (f.endsWith(".html")) return "text/html";
        if (f.endsWith(".js")) return "text/javascript";
        if (f.endsWith(".css")) return "text/css";
        if (f.endsWith(".json")) return "application/json";
        if (f.endsWith(".svg")) return "image/svg+xml";
        if (f.endsWith(".png")) return "image/png";
        if (f.endsWith(".jpg") || f.endsWith(".jpeg")) return "image/jpeg";
        if (f.endsWith(".webp")) return "image/webp";
        if (f.endsWith(".woff2")) return "font/woff2";
        if (f.endsWith(".mp3")) return "audio/mpeg";
        if (f.endsWith(".ogg")) return "audio/ogg";
        if (f.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (webView != null) webView.saveState(out);
    }
    @Override public void onBackPressed() {
        if (webView != null && webView.canGoBack()) webView.goBack(); else super.onBackPressed();
    }
    @Override protected void onDestroy() { if (webView != null) webView.destroy(); super.onDestroy(); }
}
