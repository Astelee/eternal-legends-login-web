package com.astelee.eternallegends.loginweb;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/**
 * Tela de login do Eternal Legends (WebView).
 *
 * Serve a página de login (index.html + WASM) empacotada no APK na origem
 * https://appassets.androidplatform.net via WebViewAssetLoader, para que
 * o fetch de login (com credenciais) e o handoff de sessão por cookie
 * funcionem com a origem esperada pelo servidor.
 */
public class MainActivity extends Activity {

    private WebView webView;

    /** Interface JS chamada pela página: o botão Sair fecha o app. */
    public static class AndroidBridge {
        private final Activity activity;

        AndroidBridge(Activity activity) {
            this.activity = activity;
        }

        @JavascriptInterface
        public void sair() {
            activity.finish();
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        setContentView(webView);

        // O login é um fetch cross-site (origem appassets.androidplatform.net
        // -> eternal-legends-production.up.railway.app) e o cookie de sessão
        // (crossAccountSession) chega como cookie de terceiro. O WebView
        // bloqueia cookies de terceiro por padrão, então sem isto o cookie
        // nunca é guardado, a raiz do jogo não recebe a sessão e a página
        // cai na tela antiga de login. Aceitar cookies (primeiro e terceiro)
        // é o que faz o handoff de sessão funcionar.
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view,
                                                             WebResourceRequest request) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }
        });

        webView.addJavascriptInterface(new AndroidBridge(this), "Android");
        webView.loadUrl("https://appassets.androidplatform.net/index.html");
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
