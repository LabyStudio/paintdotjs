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

class SaveFileAction extends FileAction {

    constructor(saveAs = false) {
        super(
            saveAs ? "saveAs" : "save",
            saveAs ? "saveAs" : "save",
            null,
            saveAs ? "Ctrl+Shift+S" : "Ctrl+S"
        );
        this.saveAs = saveAs;
    }

    performAction(app) {
        DocumentIO.saveActive(this.saveAs);
    }

    isActionExecutable(app) {
        return app.getActiveDocumentWorkspace() !== null;
    }
}
