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

/** Tells the user once when the browser alters pixels and paint.js cannot avoid it. */
function showCanvasNoiseWarning() {
    const storageKey = "paintdotjs.canvasNoiseWarningShown";
    if (!CanvasReader.isUnreliable() || window.localStorage.getItem(storageKey) !== null) {
        return;
    }
    void TaskDialog.show({
        title: "paint.js",
        icon: "assets/icons/warning_icon.png",
        className: "plugin-alert-dialog",
        message: "Your browser changes the pixels that paint.js reads from an image. This can damage your image "
            + "while you edit or save it.\n\nTo prevent this, allow canvas access for this website in your "
            + "browser, or turn off its fingerprinting protection for this website. Then reload the page.",
        cancelValue: true,
        choices: [{value: true, title: "OK"}]
    }).then(() => window.localStorage.setItem(storageKey, "true"));
}

async function startPaintDotJs() {
    try {
        await AssetPackManager.initialize();
        await ShapeManager.initialize();
        await PluginManager.initialize();
        FontManager.initialize();
        window.app = new AppWorkspace();
        ErrorForm.install();
        app.initialize();
        DocumentIO.initialize(app);

        const startupParameters = new URLSearchParams(window.location.search);
        const skipWelcome = startupParameters.has("skipWelcome");
        const createBlankDocument = startupParameters.has("createBlankDocument");
        if (!(isApp && skipWelcome) || createBlankDocument) {
            app.createBlankDocumentInNewWorkspace(800, 600, 96, true);
        }
        if (!skipWelcome) {
            WelcomeDialog.open();
        }
        // The welcome dialog would cover the warning.
        if (AboutDialog.instance !== null) {
            AboutDialog.instance.onClosed = showCanvasNoiseWarning;
        } else {
            showCanvasNoiseWarning();
        }
    } catch (error) {
        console.error("Could not start paint.js", error);
    } finally {
        document.body.classList.remove("asset-pack-loading");
    }
}

if (window.paintDotJsAssetsReady !== false) {
    void startPaintDotJs();
}
