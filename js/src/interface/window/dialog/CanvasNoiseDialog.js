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
 * Warns that the browser alters pixels and that CanvasReader cannot avoid it.
 */
class CanvasNoiseDialog {

    static SETTING = "graphics.canvasNoiseWarning";

    /** Shows the warning if it applies and the user has not turned it off. */
    static open() {
        if (!AppSettingsStore.get(this.SETTING, true) || !CanvasReader.isUnreliable()) {
            return;
        }
        let dontShowAgain = false;
        void TaskDialog.show({
            title: "paint.js",
            icon: "assets/icons/warning_icon.png",
            className: "plugin-alert-dialog",
            message: this.getMessage(),
            checkbox: {
                label: "Don't show this again",
                onChange: checked => {
                    dontShowAgain = checked;
                }
            },
            cancelValue: true,
            choices: [{value: true, title: "OK"}]
        }).then(() => {
            if (dontShowAgain) {
                AppSettingsStore.set(this.SETTING, false);
            }
        });
    }

    static getMessage() {
        let problem = "To prevent fingerprinting, your browser slightly changes the pixels that paint.js reads "
            + "from an image. This can leave stray dots in your image while you edit or save it.\n\n";
        if (!CanvasReader.isWebGlAvailable()) {
            return problem + "paint.js can avoid this with WebGL, but WebGL is turned off or not available. "
                + "Turn on WebGL or hardware acceleration in your browser, then reload the page.";
        }
        return problem + "To fix this, change the setting for your browser, then reload the page:\n"
            + "• Brave: turn off \"Block fingerprinting\" in Shields\n"
            + "• Chromium: disable \"fingerprinting-canvas-image-data-noise\" in chrome://flags\n"
            + "• Firefox: allow canvas access for this website, or turn off "
            + "\"privacy.resistFingerprinting\" in about:config";
    }
}
