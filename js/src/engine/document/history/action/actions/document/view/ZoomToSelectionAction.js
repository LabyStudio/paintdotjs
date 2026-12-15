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

class ZoomToSelectionAction extends ViewAction {

    constructor() {
        super("zoomToSelection", "zoomToSelection", null, "Ctrl+Shift+B");
    }

    performAction(documentWorkspace) {
        documentWorkspace.zoomToRectangle(documentWorkspace.getSelection().getBounds());
    }

    isActionExecutable(documentWorkspace) {
        return !documentWorkspace.getSelection().isEmpty();
    }
}
