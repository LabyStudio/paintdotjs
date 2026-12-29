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

class SaveAllFilesAction extends FileAction {

    constructor() {
        super("saveAll", "saveAll", null, "Ctrl+Alt+S");
    }

    performAction(app) {
        DocumentIO.saveAll();
    }

    isActionExecutable(app) {
        return app.getDocumentWorkspaces().some(workspace => workspace.isDirty());
    }
}
