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

/**
 * Copies the selection outline (not its pixels), for Paste Selection.
 */
class CopySelectionOutlineAction extends EditAction {

    constructor() {
        super("copySelection", "copySelection", null, "Ctrl+Alt+Shift+C");
    }

    performAction(documentWorkspace) {
        DocumentIO.copySelectionOutline();
    }

    isActionExecutable(documentWorkspace) {
        return !documentWorkspace.getSelection().isEmpty();
    }
}
