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

class SelectionRenderer extends SurfaceBoxRenderer {

    constructor(surfaceBox, selection) {
        super(surfaceBox);

        this.selection = selection;
        this.selection.changed.add(this.onSelectionChanged.bind(this));

        this.selectedPath = null;
        this.timeInitialized = Date.now();

        this.selectionTinting = true;
        this.selectionOutline = true;
        this.outlineAnimation = true;
        this.renderingQuality = "high";

        this.whiteOpacity = 255;
    }

    render(destination, renderBounds) {
        let selectedPath = this.selectedPath;
        if (selectedPath === null || selectedPath.isEmpty()) {
            return;
        }

        this.renderSelection(destination, renderBounds, selectedPath);
    }

    renderSelection(destination, renderBounds, selectedPath) {
        let context = destination.getContext();
        context.save();

        // Draw tint fill
        if (this.selectionTinting) {
            this.renderPath(context, renderBounds, selectedPath, {
                color: 'rgba(34, 97, 196, 0.3)',
                fill: true
            });
        }

        // Draw black outline
        if (this.selectionOutline) {
            this.renderPath(context, renderBounds, selectedPath, {
                color: "rgba(0, 0, 0, 0.6)",
                lineWidth: 1
            });

            // Draw marching ants (white dashed outline)
            this.renderPath(context, renderBounds, selectedPath, {
                color: "white",
                dashPattern: [4, 4],
                antsOffset: this.outlineAnimation ? -this.getAnimationStep() : 0,
                lineWidth: 1
            });
        }

        context.restore();
    }

    renderPath(context, renderBounds, selectedPath, options) {
        let surface = this.surfaceBox.getSurface();
        let scaleX = renderBounds.getWidth() / surface.getWidth();
        let scaleY = renderBounds.getHeight() / surface.getHeight();

        context.strokeStyle = options.color || "black";
        context.fillStyle = options.color || "black";
        context.lineWidth = options.lineWidth || 1;
        const aliased = this.renderingQuality === "aliased";
        context.imageSmoothingEnabled = !aliased;
        context.lineJoin = aliased ? "miter" : "round";

        if (options.dashPattern) {
            context.setLineDash(options.dashPattern);
            context.lineDashOffset = options.antsOffset || 0;
        } else {
            context.setLineDash([]);
        }

        context.beginPath();
        for (let vertexList of selectedPath.getVertexLists()) {
            let vertices = vertexList.getVertices();
            if (vertices.length === 0) {
                continue;
            }

            for (let i = 0; i < vertices.length; i++) {
                let point = vertices[i];
                let x = point.x * scaleX + renderBounds.getX();
                let y = point.y * scaleY + renderBounds.getY();

                // Selection quality controls the displayed selection edge.
                // Pixel-center snapping gives the aliased mode a stable,
                // one-pixel contour; high quality retains fractional coverage.
                if (aliased && !options.fill) {
                    x = Math.floor(x) + 0.5;
                    y = Math.floor(y) + 0.5;
                }

                if (i === 0) {
                    context.moveTo(x, y);
                } else {
                    context.lineTo(x, y);
                }
            }
            context.closePath();
        }

        if (options.fill) {
            // Paint.NET's GeometryList uses alternate filling. The even-odd
            // rule must be applied to every figure at once so nested figures
            // remain holes in the selection.
            context.fill("evenodd");
        } else {
            context.stroke();
        }
    };

    onSelectionChanged() {
        let path = this.selection.createPath();

        if (this.selectedPath !== null) {
            this.selectedPath.dispose();
        }

        this.selectedPath = path;
    }

    setSelectionTinting(selectionTinting) {
        this.selectionTinting = selectionTinting;
    }

    setSelectionOutline(selectionOutline) {
        this.selectionOutline = selectionOutline;
    }

    setOutlineAnimation(outlineAnimation) {
        this.outlineAnimation = outlineAnimation;
    }

    setRenderingQuality(renderingQuality) {
        this.renderingQuality = renderingQuality === "aliased" ? "aliased" : "high";
    }

    // The dash pattern advances one pixel every 30 ms and repeats every 8.
    getAnimationStep() {
        return Math.floor((Date.now() - this.timeInitialized) / 30) % 8;
    }

    isAnimationActive() {
        return this.isVisible()
            && this.selectionOutline
            && this.outlineAnimation
            && this.selectedPath !== null
            && !this.selectedPath.isEmpty();
    }

    resetOutlineWhiteOpacity() {
        this.whiteOpacity = 0; // TODO use it
    }
}
