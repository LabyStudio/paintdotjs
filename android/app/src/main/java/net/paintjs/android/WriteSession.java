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

import java.io.File;
import java.io.FileOutputStream;

/**
 * A save in progress: data is collected in a temporary file before it
 * replaces the picked document.
 */
public class WriteSession {
    final Uri uri;
    final File temp;
    final FileOutputStream output;

    WriteSession(Uri uri, File temp, FileOutputStream output) {
        this.uri = uri;
        this.temp = temp;
        this.output = output;
    }
}
