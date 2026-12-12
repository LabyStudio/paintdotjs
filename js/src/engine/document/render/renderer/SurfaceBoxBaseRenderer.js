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

class SurfaceBoxBaseRenderer extends SurfaceBoxRenderer {

    constructor(surfaceBox) {
        super(surfaceBox);

        this.backdrop = null;
        this.backdropState = null;
    }

    render(destination, renderBounds) {
        let surface = this.surfaceBox.getSurface();
        if (surface === null) {
            return;
        }

        // Clear view
        destination.clear();

        const context = destination.getContext();
        this.renderBackdrop(destination, renderBounds);

        // Render the composition of the active document workspace
        const activeWorkspace = this.surfaceBox.getApp().getActiveDocumentWorkspace();
        const revision = activeWorkspace === null
            ? 0 : activeWorkspace.getCompositionRevision();
        ImageUtil.drawViewportImage(
            context,
            surface.getCanvas(),
            0,
            0,
            surface.getWidth(),
            surface.getHeight(),
            renderBounds.getX(),
            renderBounds.getY(),
            renderBounds.getWidth(),
            renderBounds.getHeight(),
            revision
        );

        // Paint.NET draws a one-device-pixel neutral hairline on the exact
        // canvas boundary. Without it, a reduced image exposes the outermost
        // checkerboard samples and looks like it has a transparent fringe.
        const customBorder = typeof AppSettingsStore !== "undefined"
            && AppSettingsStore.get("canvas.customBorder", false);
        const transform = context.getTransform();
        const displayScale = Math.max(1, Math.abs(transform.a), Math.abs(transform.d));
        const lineWidth = 1 / displayScale;
        context.save();
        context.strokeStyle = customBorder
            ? AppSettingsStore.get("canvas.borderColor", "#808080")
            : getComputedStyle(document.documentElement)
                .getPropertyValue("--canvas-outline-color").trim() || "#505050";
        context.lineWidth = lineWidth;
        context.strokeRect(
            renderBounds.getX(),
            renderBounds.getY(),
            renderBounds.getWidth(),
            renderBounds.getHeight()
        );
        context.restore();
    }

    // The checkerboard and its blurred shadow only change with the viewport
    // and the canvas settings. Blurring the shadow on every frame was the
    // most expensive part of a redraw, so keep the result in a cached surface
    // and copy it while painting or zooming within the same bounds.
    renderBackdrop(destination, renderBounds) {
        let context = destination.getContext();
        let transform = context.getTransform();
        let dropShadow = typeof AppSettingsStore === "undefined"
            || AppSettingsStore.get("canvas.dropShadow", true);
        let brightness = typeof AppSettingsStore === "undefined"
            ? 75
            : AppSettingsStore.get("canvas.checkerboardBrightness", 75);
        let state = [
            destination.getWidth(),
            destination.getHeight(),
            transform.a, transform.b, transform.c, transform.d, transform.e, transform.f,
            renderBounds.getX(),
            renderBounds.getY(),
            renderBounds.getWidth(),
            renderBounds.getHeight(),
            dropShadow,
            brightness
        ].join(",");

        if (state !== this.backdropState) {
            if (this.backdrop === null) {
                this.backdrop = Surface.create(destination.getWidth(), destination.getHeight());
            } else if (this.backdrop.getWidth() !== destination.getWidth()
                || this.backdrop.getHeight() !== destination.getHeight()) {
                this.backdrop.setWidth(destination.getWidth());
                this.backdrop.setHeight(destination.getHeight());
            }
            this.backdrop.clear();

            let backdropContext = this.backdrop.getContext();
            backdropContext.save();
            backdropContext.setTransform(transform);
            if (dropShadow) {
                // Paint.NET's BackgroundCanvasLayer uses a symmetric Gaussian
                // shadow with a 3 DIP outset and a 1.5 DIP inset. There is no
                // directional offset; the combined radius is only 4.5 DIPs.
                backdropContext.shadowColor = "rgba(0, 0, 0, .5)";
                backdropContext.shadowBlur = 4.5;
                backdropContext.shadowOffsetX = 0;
                backdropContext.shadowOffsetY = 0;
            }

            // Render transparent background pattern. Drawing the shadow with this
            // rectangle keeps it behind the image instead of tinting image pixels.
            this.backdrop.renderCheckerboard(
                renderBounds.getX(),
                renderBounds.getY(),
                renderBounds.getWidth(),
                renderBounds.getHeight()
            );
            backdropContext.restore();
            this.backdropState = state;
        }

        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.drawImage(this.backdrop.getCanvas(), 0, 0);
        context.restore();
    }
}
