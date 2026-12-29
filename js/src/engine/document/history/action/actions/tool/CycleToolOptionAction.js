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
 * Paint.NET's tool hotkeys that step through the choices of one toolbar
 * option, like clicking its split button: , . / for the line start cap, dash
 * style and end cap, and A / Shift+A for the next and previous shape.
 */
class CycleToolOptionAction extends ToolConfigStripAction {

    static DEFINITIONS = Object.freeze({
        togglePenStartCap: ["startCap", 1, ","],
        togglePenDashStyle: ["dash", 1, "."],
        togglePenEndCap: ["endCap", 1, "/"],
        nextShape: ["shape", 1, "A"],
        previousShape: ["shape", -1, "Shift+A"]
    });

    constructor(id) {
        let definition = CycleToolOptionAction.DEFINITIONS[id];
        if (definition === undefined) {
            throw new Error("Unsupported tool option hotkey: " + id);
        }
        super(id, definition[2]);
        this.optionKey = definition[0];
        this.step = definition[1];
    }

    runPerformAction() {
        if (this.runIsActionExecutable()) {
            this.getToolMenu().cycleOption(this.optionKey, this.step);
        }
    }

    runIsActionExecutable() {
        // Paint.NET ignores the shape hotkeys while a shape is being dragged.
        if (this.optionKey === "shape" && window.app.isPointerDown()) {
            return false;
        }
        let toolMenu = this.getToolMenu();
        return toolMenu !== null && toolMenu.hasOption(this.optionKey);
    }
}
