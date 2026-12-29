/*
 * paint.js, an unofficial JavaScript port of Paint.NET 3.36.7
 *
 * Original Paint.NET source:
 * Copyright (C) dotPDN LLC, Rick Brewster, and contributors.
 *
 * JavaScript port and port-specific changes:
 * Copyright (C) 2024-present LabyStudio.
 * https://github.com/LabyStudio
 *
 * The interface design and behavior target Paint.NET 5.2+.
 * Licensed under LICENSE.md. See NOTICE.md for full attribution.
 */

package net.paintjs.android;

import android.graphics.Bitmap;
import android.net.Uri;
import android.util.Log;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

/**
 * Serves the bundled web build and keeps the editor page in the WebView, while
 * links to other sites open in the user's browser.
 */
public class PaintWebViewClient extends WebViewClientCompat {
    private final MainActivity activity;
    private final WebViewAssetLoader assetLoader;

    public PaintWebViewClient(MainActivity activity, WebViewAssetLoader assetLoader) {
        this.activity = activity;
        this.assetLoader = assetLoader;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return this.assetLoader.shouldInterceptRequest(request.getUrl());
    }

    @Override
    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (MainActivity.APP_ORIGIN.equals(uri.getScheme() + "://" + uri.getAuthority())) {
            return false;
        }
        this.activity.openExternalLink(uri);
        return true;
    }

    @Override
    public void onPageStarted(WebView view, String url, Bitmap favicon) {
        super.onPageStarted(view, url, favicon);
        if (url != null && url.startsWith(MainActivity.APP_ORIGIN + "/")) {
            this.activity.onAppPageStarted(view);
        }
    }

    @Override
    public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        // The renderer can be killed under memory pressure with large images.
        // A WebView cannot be reused afterwards, so start a fresh editor
        // instead of letting the whole app crash.
        Log.e(MainActivity.TAG, "WebView renderer gone (crashed: " + detail.didCrash() + "); restarting");
        this.activity.recreate();
        return true;
    }
}
