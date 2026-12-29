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

class ShortcutKey {

    constructor(key, shift, ctrl, alt, meta) {
        this.key = key;
        this.shift = shift;
        this.ctrl = ctrl;
        this.alt = alt;
        this.meta = meta;
    }

    isEvent(event) {
        const normalizedKey = ShortcutKey.keyFromEvent(event);
        // On most keyboard layouts "+" requires Shift. Paint.NET displays the
        // binding as Ctrl++ rather than Ctrl+Shift++, so accept that implicit
        // Shift modifier without weakening modifier matching for other keys.
        // While a command modifier is held, browsers report the unshifted "="
        // character, so accept it for plus bindings as well.
        const plusMatches = this.key === "+" && !this.shift
            && (normalizedKey === "+" || normalizedKey === "=");
        const shiftMatches = plusMatches ? true : this.shift === event.shiftKey;
        // On macOS the main delete key reports "Backspace". In command-modified
        // combinations it stands in for the Delete key (for example
        // Shift+Cmd+Delete), while unmodified Backspace keeps its own bindings.
        const macDeleteMatches = Platform.isMac()
            && (event.ctrlKey || event.metaKey)
            && this.key === "Delete" && normalizedKey === "Backspace";

        // Many layouts type symbols such as [ and ] with AltGr (Windows reports
        // it as Ctrl+Alt) or with Option on macOS. The typed character already
        // includes that modifier, so it must not count as Ctrl or Alt.
        const composed = ShortcutKey.isComposedSymbol(event, normalizedKey);
        const ctrlKey = composed ? false : event.ctrlKey;
        const altKey = composed ? false : event.altKey;

        return this.key !== null
            && (plusMatches || macDeleteMatches || normalizedKey === this.key)
            && shiftMatches
            && this.ctrl === ctrlKey
            && this.alt === altKey
            && this.meta === event.metaKey;
    }

    static isComposedSymbol(event, normalizedKey) {
        if (normalizedKey === null || normalizedKey.length !== 1 || /^[A-Z0-9]$/.test(normalizedKey)) {
            return false;
        }
        if (event.getModifierState?.("AltGraph") === true) {
            return true;
        }
        return Platform.isMac() && event.altKey && !event.ctrlKey;
    }

    isShift() {
        return this.shift;
    }

    isCtrl() {
        return this.ctrl;
    }

    isAlt() {
        return this.alt;
    }

    isMeta() {
        return this.meta;
    }

    getKey() {
        return this.key;
    }

    toString() {
        if (this.key === null) {
            return null;
        }
        let combo = "";
        if (this.ctrl) {
            combo += "Ctrl+";
        }
        if (this.alt) {
            combo += "Alt+";
        }
        if (this.shift) {
            combo += "Shift+";
        }
        if (this.meta) {
            combo += Platform.isMac() ? "Cmd+" : "Meta+";
        }
        combo += ShortcutKey.displayKey(this.key);
        return combo;
    }

    equals(other) {
        return other instanceof ShortcutKey
            && this.key === other.key
            && this.shift === other.shift
            && this.ctrl === other.ctrl
            && this.alt === other.alt
            && this.meta === other.meta;
    }

    isEmpty() {
        return this.key === null;
    }

    static fromCombo(combo) {
        if (combo === null) {
            return new ShortcutKey(null, false, false, false, false);
        }

        let normalizedCombo = String(combo).trim();
        if (normalizedCombo.length === 0) {
            return new ShortcutKey(null, false, false, false, false);
        }
        const plusKey = normalizedCombo.endsWith("+");
        if (plusKey) {
            normalizedCombo = normalizedCombo.slice(0, -1);
        }
        let segments = normalizedCombo.replace(/\s/g, "").split("+").filter(Boolean);
        let targetKey = null;
        let shift = false;
        let ctrl = false;
        let alt = false;
        let meta = false;
        for (let i = 0; i < segments.length; i++) {
            let key = segments[i];
            const modifier = key.toLowerCase();
            if (modifier === "shift") {
                shift = true;
            } else if (modifier === "ctrl" || modifier === "control") {
                ctrl = true;
            } else if (modifier === "alt") {
                alt = true;
            } else if (modifier === "meta" || modifier === "cmd" || modifier === "command") {
                meta = true;
            } else {
                targetKey = ShortcutKey.normalizeKey(key);
            }
        }
        if (plusKey) {
            targetKey = "+";
        }
        return new ShortcutKey(targetKey, shift, ctrl, alt, meta);
    }

    // On macOS the command (Meta) modifier replaces Ctrl in default
    // shortcuts. Returns the shortcut unchanged when it has no Ctrl.
    static withMetaModifier(shortcut) {
        if (!shortcut.isCtrl()) {
            return shortcut;
        }
        return new ShortcutKey(shortcut.getKey(), shortcut.isShift(), false, shortcut.isAlt(), true);
    }

    // On macOS, holding Option composes the pressed key into another
    // character (for example Alt+V reports "ν"). Fall back to the physical
    // key for letter keys so Alt+letter bindings keep matching.
    //
    // Non-Latin layouts such as Russian or Greek type letters like "я" or
    // "х" on the keys of Z or [. Like Paint.NET on Windows, use the physical
    // key for those so Ctrl+Z or [ keep working. Latin layouts such as AZERTY
    // or QWERTZ still match by the typed character.
    static keyFromEvent(event) {
        if (Platform.isMac() && event.altKey && typeof event.code === "string"
            && event.code.startsWith("Key")) {
            return event.code.slice(3);
        }
        let key = ShortcutKey.normalizeKey(event.key);
        if (ShortcutKey.isNonLatinLetter(key)) {
            let physicalKey = ShortcutKey.keyFromCode(event.code);
            if (physicalKey !== null) {
                return physicalKey;
            }
        }
        return key;
    }

    static isNonLatinLetter(key) {
        return key !== null && key.length === 1
            && /\p{L}/u.test(key) && !/\p{Script=Latin}/u.test(key);
    }

    // Returns the US layout character of a physical key code, or null.
    static keyFromCode(code) {
        if (typeof code !== "string") {
            return null;
        }
        if (/^Key[A-Z]$/.test(code)) {
            return code.slice(3);
        }
        if (/^Digit[0-9]$/.test(code)) {
            return code.slice(5);
        }
        const symbols = {
            BracketLeft: "[",
            BracketRight: "]",
            Comma: ",",
            Period: ".",
            Slash: "/",
            Semicolon: ";",
            Quote: "'",
            Backquote: "`",
            Backslash: "\\",
            Minus: "-",
            Equal: "="
        };
        return symbols[code] || null;
    }

    static fromEvent(event) {
        let key = ShortcutKey.keyFromEvent(event);
        if (["Control", "Shift", "Alt", "Meta"].includes(key)) {
            return new ShortcutKey(null, false, false, false, false);
        }
        // On macOS the main delete key reports "Backspace"; in command-modified
        // combinations it stands in for the Delete key, matching isEvent().
        if (Platform.isMac() && key === "Backspace"
            && (event.ctrlKey || event.metaKey)) {
            key = "Delete";
        }
        return new ShortcutKey(key, event.shiftKey, event.ctrlKey, event.altKey, event.metaKey);
    }

    static normalizeKey(key) {
        if (key === null || key === undefined) {
            return null;
        }
        const aliases = {
            " ": "Space",
            Spacebar: "Space",
            Esc: "Escape",
            Del: "Delete",
            Left: "ArrowLeft",
            Right: "ArrowRight",
            Up: "ArrowUp",
            Down: "ArrowDown"
        };
        const normalized = aliases[key] || String(key);
        return normalized.length === 1 ? normalized.toUpperCase() : normalized;
    }

    static displayKey(key) {
        const displayNames = {
            ArrowLeft: "Left",
            ArrowRight: "Right",
            ArrowUp: "Up",
            ArrowDown: "Down",
            Escape: "Esc",
            Delete: "Del",
            " ": "Space"
        };
        return displayNames[key] || key;
    }

}
