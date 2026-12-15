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
 * Paint.NET's IncrementBrushSize / DecrementBrushSize tool hotkeys: [ and ]
 * change the active tool's brush size by 1, and by 5 while Ctrl is held.
 */
class BrushSizeAction extends Action {

    static DEFINITIONS = Object.freeze({
        "-1": ["decrementBrushSize", "["],
        "1": ["incrementBrushSize", "]"],
        "-5": ["decrementBrushSizeBy5", "Ctrl+["],
        "5": ["incrementBrushSizeBy5", "Ctrl+]"]
    });

    constructor(delta) {
        let definition = BrushSizeAction.DEFINITIONS[delta];
        if (definition === undefined) {
            throw new Error("Unsupported brush size delta: " + delta);
        }
        let [id, shortcutKeyCombo] = definition;
        super("tools." + id, "toolConfigStrip.hotKey." + id + ".text", null, shortcutKeyCombo);
        this.delta = delta;
    }

    runPerformAction() {
        if (this.runIsActionExecutable()) {
            this.getToolMenu().addToBrushSize(this.delta);
        }
    }

    runIsActionExecutable() {
        let toolMenu = this.getToolMenu();
        return toolMenu !== null && toolMenu.hasBrushSize();
    }

    getToolMenu() {
        return PanelRegistry.get("toolMenu");
    }

    getCategory() {
        return "Tools";
    }
}
