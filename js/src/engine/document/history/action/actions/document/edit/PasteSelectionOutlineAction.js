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
 * Applies a selection outline copied with Copy Selection.
 */
class PasteSelectionOutlineAction extends EditAction {

    constructor() {
        super("pasteSelection", "pasteSelection", null, "Ctrl+Alt+Shift+V");
    }

    performAction(documentWorkspace) {
        DocumentIO.pasteSelectionOutline();
    }

    isActionExecutable(documentWorkspace) {
        return DocumentIO.internalSelectionPath !== null;
    }
}
