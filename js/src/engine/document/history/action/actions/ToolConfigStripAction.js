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
 * Base class for Paint.NET's tool hotkeys (ToolConfigStripHotKey): single
 * keys such as [ ] X C , . / A that change tool options or colors.
 */
class ToolConfigStripAction extends Action {

    constructor(id, shortcutKeyCombo) {
        super("tools." + id, "toolConfigStrip.hotKey." + id + ".text", null, shortcutKeyCombo);
    }

    getToolMenu() {
        return PanelRegistry.get("toolMenu");
    }

    getColorsForm() {
        return FormRegistry.get("colorsForm");
    }

    getCategory() {
        return "Tools";
    }
}
