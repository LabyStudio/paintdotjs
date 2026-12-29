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
                label: i18n("canvasNoiseDialog.dontShowAgain.text"),
                onChange: checked => {
                    dontShowAgain = checked;
                }
            },
            cancelValue: true,
            choices: [{value: true, title: i18n("form.okButton.text")}]
        }).then(() => {
            if (dontShowAgain) {
                AppSettingsStore.set(this.SETTING, false);
            }
        });
    }

    static getMessage() {
        let solution = CanvasReader.isWebGlAvailable() ? "changeBrowserSetting" : "enableWebGl";
        return i18n("canvasNoiseDialog.message.problem") + "\n\n" + i18n("canvasNoiseDialog.message." + solution);
    }
}
