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
 * Unlike the other Edit actions this one also works without an open image,
 * so it is an app action rather than an EditAction.
 */
class PasteInToNewImageAction extends AppWorkspaceAction {

    constructor() {
        super(
            "menu.edit.pasteInToNewImage",
            "menu.edit.pasteInToNewImage.text",
            null,
            "Ctrl+Alt+V"
        );
    }

    performAction(app) {
        DocumentIO.pasteIntoNewImage();
    }
}
