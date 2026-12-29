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

class RecolorTool extends DrawingTool {
    constructor(type) {
        super(type, 20, false);
        this.strokeTarget = null;
        this.strokePixels = null;
    }

    onActivate() {
        super.onActivate();
        this.app.setCursorImg("recolor_tool_cursor");
    }

    onMouseDown(x, y, button) {
        this.strokePixels = null;
        if (this.getSetting("recolorSampling", "once") === "once") {
            const surface = this.getActiveLayer().getSurface();
            const px = Math.floor(x), py = Math.floor(y);
            if (px >= 0 && py >= 0 && px < surface.width && py < surface.height) {
                this.strokeTarget = surface.getColorAt(px, py);
            }
        } else {
            this.strokeTarget = null;
        }
        return super.onMouseDown(x, y, button);
    }

    commitStroke() {
        super.commitStroke();
        this.strokePixels = null;
    }

    readPixels(surface, bounds) {
        if (!CanvasReader.usesWebGl()) {
            return surface.context.getImageData(bounds.x, bounds.y, bounds.width, bounds.height);
        }
        // A WebGL read per segment is too slow for large images. Read the layer
        // once per stroke and keep that copy up to date in writePixels().
        if (this.strokePixels === null) {
            this.strokePixels = CanvasReader.getImageData(
                surface.context, 0, 0, surface.width, surface.height);
        }
        const pixels = new ImageData(bounds.width, bounds.height);
        for (let row = 0; row < bounds.height; ++row) {
            const start = ((bounds.y + row) * surface.width + bounds.x) * 4;
            pixels.data.set(
                this.strokePixels.data.subarray(start, start + bounds.width * 4), row * bounds.width * 4);
        }
        return pixels;
    }

    writePixels(surface, pixels, bounds) {
        surface.context.putImageData(pixels, bounds.x, bounds.y);
        if (this.strokePixels === null) {
            return;
        }
        for (let row = 0; row < bounds.height; ++row) {
            this.strokePixels.data.set(
                pixels.data.subarray(row * bounds.width * 4, (row + 1) * bounds.width * 4),
                ((bounds.y + row) * surface.width + bounds.x) * 4);
        }
    }

    drawSegment(from, to, fromPressure = 1, toPressure = fromPressure) {
        const surface = this.getActiveLayer().getSurface();
        const pressure = Math.max(fromPressure, toPressure);
        const radius = this.getWidth() * pressure / 2;
        const antialiased = this.getSetting("antialias", true);
        const hardness = antialiased
            ? Utility.clamp(Number(this.getSetting("hardness", 100)), 0, 100) / 100
            : 1;
        const profile = antialiased ? this.getBrushStampProfile(radius, hardness) : null;
        const extent = profile === null ? radius : profile.extentRadius;
        const tolerance = this.getToleranceThreshold();
        const bounds = Rectangle.absolute(
            Math.floor(Math.min(from.x, to.x) - extent), Math.floor(Math.min(from.y, to.y) - extent),
            Math.ceil(Math.max(from.x, to.x) + extent + 1), Math.ceil(Math.max(from.y, to.y) + extent + 1)
        );
        const clipped = Rectangle.intersect(bounds, surface.getBounds());
        if (clipped.isEmpty()) {
            return;
        }
        this.saveRegion(null, clipped);
        const pixels = this.readPixels(surface, clipped);
        const targetColor = this.strokeTarget
            || this.getColor(this.button === MouseButton.LEFT ? MouseButton.RIGHT : MouseButton.LEFT);
        const target = [targetColor.red, targetColor.green, targetColor.blue, targetColor.alpha];
        const replacement = this.getColor(this.button);
        const premultiplied = this.getSetting("alphaMode", "premultiplied") === "premultiplied";
        const segmentLength = Utility.distance(from, to);
        const spacing = Math.max(0.5, this.getWidth() * Number(this.getSetting("spacing", 15)) / 100);
        const stampCount = Math.max(1, Math.ceil(segmentLength / spacing));
        for (let py = 0; py < clipped.height; ++py) {
            for (let px = 0; px < clipped.width; ++px) {
                const docX = clipped.x + px + 0.5, docY = clipped.y + py + 0.5;
                const strength = this.getRecolorBrushCoverage(
                    docX, docY, from, to, segmentLength, spacing, stampCount,
                    radius, profile, antialiased
                );
                if (strength <= 0) {
                    continue;
                }
                const i = (py * clipped.width + px) * 4;
                if (this.matchesColorTolerance(pixels.data, i, target, tolerance, premultiplied)) {
                    const shiftedRed = Utility.clamp(pixels.data[i] + replacement.red - target[0], 0, 255);
                    const shiftedGreen = Utility.clamp(pixels.data[i + 1] + replacement.green - target[1], 0, 255);
                    const shiftedBlue = Utility.clamp(pixels.data[i + 2] + replacement.blue - target[2], 0, 255);
                    const shiftedAlpha = Utility.clamp(pixels.data[i + 3] + replacement.alpha - target[3], 0, 255);
                    pixels.data[i] += (shiftedRed - pixels.data[i]) * strength;
                    pixels.data[i + 1] += (shiftedGreen - pixels.data[i + 1]) * strength;
                    pixels.data[i + 2] += (shiftedBlue - pixels.data[i + 2]) * strength;
                    pixels.data[i + 3] += (shiftedAlpha - pixels.data[i + 3]) * strength;
                }
            }
        }
        this.writePixels(surface, pixels, clipped);
        this.changedBounds = Rectangle.union(this.changedBounds, clipped);
        this.markBitmapTransactionDirty(this.changedBounds);
        this.getActiveLayer().invalidate(clipped);
    }

    getRecolorBrushCoverage(x, y, from, to, segmentLength, spacing,
                            stampCount, radius, profile, antialiased) {
        const distanceAt = (sampleX, sampleY) => {
            if (spacing <= this.getWidth() * 0.25 || segmentLength <= 0) {
                return this.distanceToSegment(sampleX, sampleY, from, to);
            }
            const projection = Utility.clamp(
                ((sampleX - from.x) * (to.x - from.x)
                    + (sampleY - from.y) * (to.y - from.y))
                / (segmentLength * segmentLength), 0, 1
            );
            const stamp = Math.round(projection * stampCount) / stampCount;
            return Math.hypot(
                sampleX - (from.x + (to.x - from.x) * stamp),
                sampleY - (from.y + (to.y - from.y) * stamp)
            );
        };

        if (!antialiased) {
            return distanceAt(x, y) <= radius ? 1 : 0;
        }

        // Recolor writes pixels directly instead of compositing a Canvas
        // bitmap. Average a 4x4 pixel footprint so it receives the same
        // supersampled hardness edge as the other sampled-brush tools.
        let coverage = 0;
        const samplesPerAxis = 4;
        for (let sampleY = 0; sampleY < samplesPerAxis; ++sampleY) {
            for (let sampleX = 0; sampleX < samplesPerAxis; ++sampleX) {
                const offsetX = (sampleX + 0.5) / samplesPerAxis - 0.5;
                const offsetY = (sampleY + 0.5) / samplesPerAxis - 0.5;
                const distance = distanceAt(x + offsetX, y + offsetY);
                coverage += distance >= profile.extentRadius
                    ? 0 : this.getBrushProfileAlpha(distance, profile);
            }
        }
        return coverage / (samplesPerAxis * samplesPerAxis);
    }

    distanceToSegment(x, y, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx === 0 && dy === 0) {
            return Math.hypot(x - a.x, y - a.y);
        }
        const t = Utility.clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy), 0, 1);
        return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy));
    }
}
