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
 * Flips or rotates the whole image.
 */
class TransformImageAction extends ImageAction {

    static SHORTCUTS = Object.freeze({
        flipHorizontal: null,
        flipVertical: null,
        rotate90CW: "Ctrl+H",
        rotate90CCW: "Ctrl+G",
        rotate180: null
    });

    constructor(transformType) {
        if (!Object.prototype.hasOwnProperty.call(TransformImageAction.SHORTCUTS, transformType)) {
            throw new Error("Unsupported image transform: " + transformType);
        }
        super(transformType, transformType, null, TransformImageAction.SHORTCUTS[transformType]);
        this.transformType = transformType;
    }

    performAction(documentWorkspace) {
        DocumentIO.transformDocument(this.transformType);
    }
}
