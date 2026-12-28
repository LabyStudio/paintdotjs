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
        this.shadowSprite = null;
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
            if (dropShadow) {
                this.renderDropShadow(backdropContext, transform, renderBounds);
            }

            // Render the transparent background pattern over the inner part
            // of the shadow, so the shadow never tints image pixels.
            backdropContext.save();
            backdropContext.setTransform(transform);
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

    // Paint.NET's BackgroundCanvasLayer uses a symmetric Gaussian shadow with
    // a 3 DIP outset and a 1.5 DIP inset. There is no directional offset; the
    // combined radius is only 4.5 DIPs.
    //
    // The backdrop is rebuilt whenever the image moves or is zoomed, which is
    // every frame of a pinch or wheel zoom. Blurring a viewport-sized shadow
    // each time is expensive, especially where canvas drawing runs on the CPU
    // (such as Android WebView). The blur has a fixed size, so blur one small
    // rectangle once and draw the shadow from its corners and stretched edges.
    renderDropShadow(context, transform, renderBounds) {
        const blur = SurfaceBoxBaseRenderer.SHADOW_BLUR;
        const pad = SurfaceBoxBaseRenderer.SHADOW_PADDING;
        const corner = pad * 2;

        // Canvas shadows ignore the transform, so work in device pixels.
        const left = transform.a * renderBounds.getX() + transform.e;
        const top = transform.d * renderBounds.getY() + transform.f;
        const width = transform.a * renderBounds.getWidth();
        const height = transform.d * renderBounds.getHeight();
        const rotated = transform.b !== 0 || transform.c !== 0;
        if (rotated || width < corner || height < corner) {
            // Small images are cheap to blur directly.
            context.save();
            context.setTransform(transform);
            context.shadowColor = SurfaceBoxBaseRenderer.SHADOW_COLOR;
            context.shadowBlur = blur;
            context.shadowOffsetX = 0;
            context.shadowOffsetY = 0;
            context.fillStyle = "#000";
            context.fillRect(renderBounds.getX(), renderBounds.getY(),
                renderBounds.getWidth(), renderBounds.getHeight());
            context.restore();
            return;
        }

        const sprite = this.getShadowSprite();
        const x = left - pad;
        const y = top - pad;
        const outerWidth = width + pad * 2;
        const outerHeight = height + pad * 2;
        const right = x + outerWidth - corner;
        const bottom = y + outerHeight - corner;
        const edgeWidth = outerWidth - corner * 2;
        const edgeHeight = outerHeight - corner * 2;

        context.save();
        context.setTransform(1, 0, 0, 1, 0, 0);
        // Interpolate so fractional image edges keep the exact shadow position.
        context.imageSmoothingEnabled = true;
        // Corners
        context.drawImage(sprite, 0, 0, corner, corner, x, y, corner, corner);
        context.drawImage(sprite, corner, 0, corner, corner, right, y, corner, corner);
        context.drawImage(sprite, 0, corner, corner, corner, x, bottom, corner, corner);
        context.drawImage(sprite, corner, corner, corner, corner, right, bottom, corner, corner);
        // Edges, stretched from the middle of the sprite where the shadow
        // profile no longer changes along the edge
        if (edgeWidth > 0) {
            context.drawImage(sprite, corner - 1, 0, 2, corner, x + corner, y, edgeWidth, corner);
            context.drawImage(sprite, corner - 1, corner, 2, corner, x + corner, bottom, edgeWidth, corner);
        }
        if (edgeHeight > 0) {
            context.drawImage(sprite, 0, corner - 1, corner, 2, x, y + corner, corner, edgeHeight);
            context.drawImage(sprite, corner, corner - 1, corner, 2, right, y + corner, corner, edgeHeight);
        }
        context.restore();
    }

    // The shadow of a 2 * pad square, with pad pixels of room on each side.
    getShadowSprite() {
        if (this.shadowSprite !== null) {
            return this.shadowSprite;
        }
        const pad = SurfaceBoxBaseRenderer.SHADOW_PADDING;
        const size = pad * 4;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d");
        // Draw the square outside the canvas and offset only its shadow into
        // view, so the sprite contains the shadow without the square.
        const offset = size * 4;
        context.shadowColor = SurfaceBoxBaseRenderer.SHADOW_COLOR;
        context.shadowBlur = SurfaceBoxBaseRenderer.SHADOW_BLUR;
        context.shadowOffsetX = offset;
        context.shadowOffsetY = 0;
        context.fillStyle = "#000";
        context.fillRect(pad - offset, pad, pad * 2, pad * 2);
        this.shadowSprite = canvas;
        return canvas;
    }
}

SurfaceBoxBaseRenderer.SHADOW_COLOR = "rgba(0, 0, 0, .5)";
SurfaceBoxBaseRenderer.SHADOW_BLUR = 4.5;
// Larger than the visible extent of the blur (about three standard
// deviations, 3 * 4.5 / 2 pixels).
SurfaceBoxBaseRenderer.SHADOW_PADDING = 12;
