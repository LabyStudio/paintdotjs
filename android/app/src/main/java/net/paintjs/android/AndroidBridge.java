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

import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Native side of js/platform/android/android.js, exposed to the page as
 * window.paintjsAndroid. The page can only write to documents the user picked
 * in the system save dialog; it refers to them by opaque IDs.
 *
 * Writes go to a temporary file first and replace the document only after all
 * data has arrived, so a failed save does not leave a truncated image behind.
 */
public class AndroidBridge {
    static final String JS_NAME = "paintjsAndroid";
    private static final String JS_CALLBACKS = "window.paintjsAndroidCallbacks";

    private final MainActivity activity;
    private final Map<String, Uri> pickedFiles = new ConcurrentHashMap<>();
    private final Map<String, WriteSession> writeSessions = new ConcurrentHashMap<>();

    public AndroidBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void showSaveFilePicker(String requestId, String suggestedName, String mimeType) {
        this.activity.runOnUiThread(() -> this.activity.showSaveFilePicker(requestId, suggestedName, mimeType));
    }

    /**
     * Starts writing a picked document. Returns a session ID, or an empty string
     * if the file ID is unknown or the temporary file cannot be created.
     */
    @JavascriptInterface
    public String beginWrite(String fileId) {
        Uri uri = this.pickedFiles.get(fileId);
        if (uri == null) {
            return "";
        }
        try {
            File temp = File.createTempFile("save-", ".tmp", this.activity.getCacheDir());
            String sessionId = UUID.randomUUID().toString();
            this.writeSessions.put(sessionId, new WriteSession(uri, temp, new FileOutputStream(temp)));
            return sessionId;
        } catch (IOException exception) {
            Log.e(MainActivity.TAG, "Could not start saving", exception);
            return "";
        }
    }

    /**
     * Appends a base64-encoded chunk. Returns an empty string on success or an
     * error message.
     */
    @JavascriptInterface
    public String writeChunk(String sessionId, String base64) {
        WriteSession session = this.writeSessions.get(sessionId);
        if (session == null) {
            return "Unknown save session";
        }
        try {
            session.output.write(Base64.decode(base64, Base64.DEFAULT));
            return "";
        } catch (IOException | IllegalArgumentException exception) {
            this.abortWrite(sessionId);
            return "Could not write the file: " + exception.getMessage();
        }
    }

    /**
     * Replaces the picked document with the written data. Returns an empty
     * string on success or an error message.
     */
    @JavascriptInterface
    public String finishWrite(String sessionId) {
        WriteSession session = this.writeSessions.remove(sessionId);
        if (session == null) {
            return "Unknown save session";
        }
        try {
            session.output.close();
            try (InputStream input = new FileInputStream(session.temp);
                 OutputStream output = this.openForOverwrite(session.uri)) {
                input.transferTo(output);
            }
            return "";
        } catch (IOException | SecurityException exception) {
            Log.e(MainActivity.TAG, "Could not save " + session.uri, exception);
            return "Could not save the file: " + exception.getMessage();
        } finally {
            this.deleteTemp(session.temp);
        }
    }

    @JavascriptInterface
    public void abortWrite(String sessionId) {
        WriteSession session = this.writeSessions.remove(sessionId);
        if (session != null) {
            try {
                session.output.close();
            } catch (IOException ignored) {
                // The temporary file is deleted either way.
            }
            this.deleteTemp(session.temp);
        }
    }

    private OutputStream openForOverwrite(Uri uri) throws IOException {
        ContentResolver resolver = this.activity.getContentResolver();
        OutputStream output;
        try {
            // "wt" truncates; plain "w" does not on some older providers.
            output = resolver.openOutputStream(uri, "wt");
        } catch (FileNotFoundException | IllegalArgumentException | UnsupportedOperationException exception) {
            output = resolver.openOutputStream(uri, "w");
        }
        if (output == null) {
            throw new IOException("The document provider returned no output stream");
        }
        return output;
    }

    private void deleteTemp(File temp) {
        if (!temp.delete()) {
            Log.w(MainActivity.TAG, "Could not delete " + temp);
        }
    }

    /**
     * Completes a pending showSaveFilePicker() call. A null URI means the user
     * cancelled the picker.
     */
    void resolveSavePicker(String requestId, Uri uri) {
        JSONObject result = new JSONObject();
        try {
            if (uri == null) {
                result.put("cancelled", true);
            } else {
                String fileId = UUID.randomUUID().toString();
                this.pickedFiles.put(fileId, uri);
                result.put("id", fileId);
                result.put("name", this.queryDisplayName(uri));
            }
        } catch (JSONException exception) {
            throw new IllegalStateException(exception);
        }
        this.activity.evaluateJavascript(JS_CALLBACKS + ".resolve(" + JSONObject.quote(requestId) + ", " + result + ")");
    }

    void rejectSavePicker(String requestId, String message) {
        this.activity.evaluateJavascript(JS_CALLBACKS + ".reject(" + JSONObject.quote(requestId) + ", "
                + JSONObject.quote(message) + ")");
    }

    private String queryDisplayName(Uri uri) {
        String[] projection = {OpenableColumns.DISPLAY_NAME};
        try (Cursor cursor = this.activity.getContentResolver().query(uri, projection, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) {
                return cursor.getString(0);
            }
        } catch (RuntimeException exception) {
            Log.w(MainActivity.TAG, "Could not read the name of " + uri, exception);
        }
        String segment = uri.getLastPathSegment();
        return segment != null ? segment : "image";
    }

    void close() {
        for (String sessionId : this.writeSessions.keySet()) {
            this.abortWrite(sessionId);
        }
    }
}
