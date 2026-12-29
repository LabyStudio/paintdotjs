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

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

/**
 * Hosts the bundled paint.js web build in a WebView. The files are served from
 * the reserved https://appassets.androidplatform.net origin so the editor runs
 * offline in a secure context, with IndexedDB and other web storage available.
 */
public class MainActivity extends Activity {
    static final String TAG = "paintjs";
    static final String APP_ORIGIN = "https://appassets.androidplatform.net";
    static final String APP_URL = APP_ORIGIN + "/index.html";

    private static final String PLATFORM_ADAPTER_ASSET = "paintjs-android.js";
    private static final int REQUEST_OPEN_FILES = 1;
    private static final int REQUEST_SAVE_FILE = 2;

    private WebView webView;
    private AndroidBridge bridge;
    private ValueCallback<Uri[]> pendingFileChooser = null;
    private String pendingSaveRequestId = null;
    private OnBackInvokedCallback backCallback = null;
    private String platformAdapterSource = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);

        // The WebView sits in a container that receives the system bar padding;
        // WebView content does not reliably respect its own padding.
        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(0xff000000);
        this.setContentView(container);
        this.applySystemBarInsets(container);
        {
            // Editor
            this.webView = new WebView(this);
            this.webView.setBackgroundColor(0xff000000);
            container.addView(this.webView, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        }

        WebSettings settings = this.webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        // window.open() goes through PaintChromeClient instead of replacing the editor page.
        settings.setSupportMultipleWindows(true);
        // paint.js handles pinch zoom on the canvas itself.
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        // The editor layout uses fixed pixel sizes; the system font scale would break it.
        settings.setTextZoom(100);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        this.bridge = new AndroidBridge(this);
        this.webView.addJavascriptInterface(this.bridge, AndroidBridge.JS_NAME);
        this.webView.setWebViewClient(new PaintWebViewClient(this, assetLoader));
        this.webView.setWebChromeClient(new PaintChromeClient(this));
        this.installPlatformAdapter();
        this.registerBackHandler();

        this.webView.loadUrl(APP_URL);
    }

    private void applySystemBarInsets(View view) {
        // Android 15+ draws apps edge to edge, so keep the editor clear of the
        // status bar, navigation bar, taskbars (such as the Samsung DeX
        // taskbar), display cutout and on-screen keyboard.
        view.setOnApplyWindowInsetsListener((target, insets) -> {
            int left;
            int top;
            int right;
            int bottom;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.tappableElement() | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
                left = bars.left;
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
            } else {
                left = insets.getSystemWindowInsetLeft();
                top = insets.getSystemWindowInsetTop();
                right = insets.getSystemWindowInsetRight();
                bottom = insets.getSystemWindowInsetBottom();
            }
            target.setPadding(left, top, right, bottom);
            return insets;
        });
    }

    private void installPlatformAdapter() {
        this.platformAdapterSource = this.readAsset(PLATFORM_ADAPTER_ASSET);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) {
            WebViewCompat.addDocumentStartJavaScript(this.webView, this.platformAdapterSource,
                    Collections.singleton(APP_ORIGIN));
            this.platformAdapterSource = null;
        }
    }

    /**
     * Fallback for WebView versions without document-start scripts: inject the
     * adapter as soon as a page starts loading.
     */
    void onAppPageStarted(WebView view) {
        if (this.platformAdapterSource != null) {
            view.evaluateJavascript(this.platformAdapterSource, null);
        }
    }

    private String readAsset(String name) {
        try (InputStream input = this.getAssets().open(name)) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException exception) {
            throw new IllegalStateException("Missing bundled asset " + name, exception);
        }
    }

    private void registerBackHandler() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            this.backCallback = this::confirmExit;
            this.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, this.backCallback);
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // Only used before Android 13; newer versions use the OnBackInvokedCallback.
        this.confirmExit();
    }

    private void confirmExit() {
        new AlertDialog.Builder(this)
                .setTitle(R.string.exit_title)
                .setMessage(R.string.exit_message)
                .setPositiveButton(R.string.exit_confirm, (dialog, which) -> this.finish())
                .setNegativeButton(R.string.exit_cancel, null)
                .show();
    }

    void openExternalLink(Uri uri) {
        try {
            this.startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException exception) {
            Toast.makeText(this, R.string.no_app_for_link, Toast.LENGTH_SHORT).show();
        }
    }

    /**
     * Opens the system document picker for an HTML file input.
     */
    boolean showFileChooser(ValueCallback<Uri[]> callback, boolean multiple) {
        if (this.pendingFileChooser != null) {
            this.pendingFileChooser.onReceiveValue(null);
        }
        this.pendingFileChooser = callback;

        // Many paint.js formats (.pdn, .ora, .jxr, ...) have no registered MIME
        // type, so filtering by type would hide them.
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple);
        try {
            this.startActivityForResult(intent, REQUEST_OPEN_FILES);
            return true;
        } catch (ActivityNotFoundException exception) {
            this.pendingFileChooser = null;
            Toast.makeText(this, R.string.no_file_picker, Toast.LENGTH_SHORT).show();
            return false;
        }
    }

    /**
     * Opens the system "save as" picker for the web showSaveFilePicker() adapter.
     */
    void showSaveFilePicker(String requestId, String suggestedName, String mimeType) {
        if (this.pendingSaveRequestId != null) {
            this.bridge.resolveSavePicker(this.pendingSaveRequestId, null);
        }
        this.pendingSaveRequestId = requestId;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, suggestedName);
        try {
            this.startActivityForResult(intent, REQUEST_SAVE_FILE);
        } catch (ActivityNotFoundException exception) {
            this.pendingSaveRequestId = null;
            this.bridge.rejectSavePicker(requestId, "No file picker is available on this device.");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == REQUEST_OPEN_FILES) {
            ValueCallback<Uri[]> callback = this.pendingFileChooser;
            this.pendingFileChooser = null;
            if (callback != null) {
                callback.onReceiveValue(resultCode == RESULT_OK ? this.collectUris(data) : null);
            }
        } else if (requestCode == REQUEST_SAVE_FILE) {
            String requestId = this.pendingSaveRequestId;
            this.pendingSaveRequestId = null;
            if (requestId != null) {
                Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
                this.bridge.resolveSavePicker(requestId, uri);
            }
        }
    }

    private Uri[] collectUris(Intent data) {
        if (data == null) {
            return null;
        }
        ClipData clipData = data.getClipData();
        if (clipData != null) {
            Uri[] uris = new Uri[clipData.getItemCount()];
            for (int i = 0; i < uris.length; i++) {
                uris[i] = clipData.getItemAt(i).getUri();
            }
            return uris;
        }
        if (data.getData() != null) {
            return new Uri[]{data.getData()};
        }
        return null;
    }

    /**
     * Runs a JavaScript snippet in the editor page from any thread.
     */
    void evaluateJavascript(String script) {
        this.runOnUiThread(() -> {
            if (this.webView != null) {
                this.webView.evaluateJavascript(script, null);
            }
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        this.webView.onResume();
    }

    @Override
    protected void onPause() {
        this.webView.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (this.backCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            this.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(this.backCallback);
        }
        this.bridge.close();
        this.webView.destroy();
        this.webView = null;
        super.onDestroy();
        Log.i(TAG, "Editor closed");
    }
}
