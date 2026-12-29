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

class CopyAction extends EditAction {

    constructor(flattened = false) {
        super(
            flattened ? "copyMerged" : "copy",
            flattened ? "copyMerged" : "copy",
            null,
            flattened ? "Ctrl+Shift+C" : "Ctrl+C"
        );
        this.flattened = flattened;
    }

    performAction(documentWorkspace) {
        DocumentIO.copySelection(this.flattened);
    }

    isActionExecutable(documentWorkspace) {
        return !documentWorkspace.getSelection().isEmpty();
    }
}
