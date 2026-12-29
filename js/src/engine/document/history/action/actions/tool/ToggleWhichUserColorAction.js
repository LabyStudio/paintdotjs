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
 * Paint.NET's ToggleWhichUserColor tool hotkey: C switches the color that
 * the Colors window edits between primary and secondary.
 */
class ToggleWhichUserColorAction extends ToolConfigStripAction {

    constructor() {
        super("toggleWhichUserColor", "C");
    }

    runPerformAction() {
        if (this.runIsActionExecutable()) {
            this.getColorsForm().toggleWhichUserColor();
        }
    }

    runIsActionExecutable() {
        return this.getColorsForm() !== null;
    }
}
