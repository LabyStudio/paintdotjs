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

class CloseFileAction extends FileAction {

    constructor() {
        super("close", "close", null, "Ctrl+W");
    }

    performAction(app) {
        DocumentIO.closeDocumentWorkspace(app.getActiveDocumentWorkspace());
    }

    isActionExecutable(app) {
        return app.getActiveDocumentWorkspace() !== null;
    }
}
