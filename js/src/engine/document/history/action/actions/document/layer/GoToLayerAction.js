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
 * Selects another layer: the top, bottom, or the one above or below.
 */
class GoToLayerAction extends LayerAction {

    static DEFINITIONS = Object.freeze({
        goToTopLayer: ["Ctrl+Alt+PageUp", (index, size) => size - 1],
        goToLayerAbove: ["Alt+PageUp", (index, size) => index + 1],
        goToLayerBelow: ["Alt+PageDown", (index, size) => index - 1],
        goToBottomLayer: ["Ctrl+Alt+PageDown", (index, size) => 0]
    });

    constructor(id) {
        let definition = GoToLayerAction.DEFINITIONS[id];
        if (definition === undefined) {
            throw new Error("Unsupported layer navigation: " + id);
        }
        super(id, id, null, definition[0]);
        this.targetIndex = definition[1];
    }

    performAction(documentWorkspace) {
        let size = documentWorkspace.getDocument().getLayers().size();
        documentWorkspace.setActiveLayerIndex(this.targetIndex(documentWorkspace.getActiveLayerIndex(), size));
    }

    isLayerActionExecutable(documentWorkspace, index, size) {
        let target = this.targetIndex(index, size);
        return target !== index && target >= 0 && target < size;
    }
}
