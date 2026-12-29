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

import android.net.Uri;
import android.os.Message;
import android.util.Log;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

/**
 * Connects browser features that a bare WebView does not provide: file inputs,
 * links opened in new windows, and console output for adb logcat.
 */
public class PaintChromeClient extends WebChromeClient {
    private final MainActivity activity;

    public PaintChromeClient(MainActivity activity) {
        this.activity = activity;
    }

    @Override
    public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> filePathCallback,
                                     FileChooserParams fileChooserParams) {
        boolean multiple = fileChooserParams.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE;
        return this.activity.showFileChooser(filePathCallback, multiple);
    }

    @Override
    public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {
        // Links with target="_blank" open in the browser. Other window.open()
        // calls (for example the print preview) get null, which paint.js
        // already reports as a blocked window, instead of replacing the editor.
        WebView.HitTestResult hit = view.getHitTestResult();
        int type = hit.getType();
        String url = hit.getExtra();
        boolean isLink = type == WebView.HitTestResult.SRC_ANCHOR_TYPE
                || type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE;
        if (isUserGesture && isLink && url != null) {
            Uri uri = Uri.parse(url);
            if ("http".equals(uri.getScheme()) || "https".equals(uri.getScheme())) {
                this.activity.openExternalLink(uri);
            }
        }
        return false;
    }

    @Override
    public boolean onConsoleMessage(ConsoleMessage message) {
        String text = message.message() + " (" + message.sourceId() + ":" + message.lineNumber() + ")";
        switch (message.messageLevel()) {
            case ERROR:
                Log.e(MainActivity.TAG, text);
                break;
            case WARNING:
                Log.w(MainActivity.TAG, text);
                break;
            default:
                Log.i(MainActivity.TAG, text);
                break;
        }
        return true;
    }
}
