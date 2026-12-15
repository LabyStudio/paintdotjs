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
 * Flips or rotates the active layer.
 */
class TransformLayerAction extends LayerAction {

    static TYPES = Object.freeze(["flipHorizontal", "flipVertical", "rotate180"]);

    constructor(transformType) {
        if (!TransformLayerAction.TYPES.includes(transformType)) {
            throw new Error("Unsupported layer transform: " + transformType);
        }
        super(transformType, transformType, null, null);
        this.transformType = transformType;
    }

    performAction(documentWorkspace) {
        DocumentIO.transformActiveLayer(this.transformType);
    }

    isLayerActionExecutable(documentWorkspace, index, size) {
        return true;
    }
}
