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
 * Reads and writes OpenRaster (.ora) documents, the layered format used by
 * Pinta, MyPaint and Krita.
 *
 * An OpenRaster file is a zip archive. Its first entry is an uncompressed
 * "mimetype" file, stack.xml describes the layers (top-most first), and each
 * layer is a PNG that may be smaller than the canvas and placed at x/y.
 * Nested stacks are flattened because paint.js layers cannot be grouped.
 */
class OraDocumentCodec {

    static MIME_TYPE = "image/openraster";
    static THUMBNAIL_SIZE = 256;

    // OpenRaster composite-op values and the paint.js blend mode for each.
    // Reflect, Glow and Negation have no OpenRaster equivalent and are saved
    // as Normal; modes paint.js does not have (hard-light, hue, ...) open as
    // Normal too.
    static BLEND_MODES = Object.freeze({
        "svg:src-over": "normal",
        "svg:multiply": "multiply",
        "svg:plus": "additive",
        "svg:color-burn": "colorBurn",
        "svg:color-dodge": "colorDodge",
        "svg:overlay": "overlay",
        "svg:difference": "difference",
        "svg:lighten": "lighten",
        "svg:darken": "darken",
        "svg:screen": "screen",
        "svg:xor": "xor"
    });

    static isOraFile(file) {
        return String(file?.name || "").toLowerCase().endsWith(".ora");
    }

    static async decode(bytes) {
        let entries;
        try {
            entries = ZipArchive.unzipSync(bytes);
        } catch (_) {
            throw new Error("Unsupported .ora document format");
        }
        let stackBytes = entries["stack.xml"];
        if (stackBytes === undefined) {
            throw new Error("The .ora file has no stack.xml");
        }

        let xml = new DOMParser().parseFromString(new TextDecoder().decode(stackBytes), "application/xml");
        let image = xml.documentElement;
        if (image === null || image.nodeName !== "image" || xml.querySelector("parsererror") !== null) {
            throw new Error("The .ora file has an invalid stack.xml");
        }
        let width = Number(image.getAttribute("w"));
        let height = Number(image.getAttribute("h"));
        if (!Number.isInteger(width) || !Number.isInteger(height)
            || width < 1 || height < 1 || width > 32768 || height > 32768) {
            throw new Error("Invalid .ora canvas size");
        }
        let resolution = Number(image.getAttribute("xres")) || 72;

        let rootStack = Array.from(image.children).find(child => child.nodeName === "stack");
        if (rootStack === undefined) {
            throw new Error("The .ora file has no layer stack");
        }

        // stack.xml lists the top-most layer first, paint.js stores it last.
        let topDown = [];
        this.collectLayers(rootStack, 1, true, topDown);
        let layers = [];
        let activeLayer = -1;
        for (let index = topDown.length - 1; index >= 0; --index) {
            let saved = topDown[index];
            let pngBytes = entries[saved.src];
            if (pngBytes === undefined) {
                throw new Error("The .ora file is missing " + saved.src);
            }
            let canvas = document.createElement("canvas");
            canvas.width = width;
            canvas.height = height;
            let bitmap = await DocumentIO.loadImage(new Blob([pngBytes], {type: "image/png"}));
            canvas.getContext("2d").drawImage(bitmap, saved.x, saved.y);
            if (typeof bitmap.close === "function") {
                bitmap.close();
            }
            if (saved.selected) {
                activeLayer = layers.length;
            }
            layers.push({
                name: saved.name,
                visible: saved.visible,
                opacity: Math.round(saved.opacity * 255),
                blendMode: saved.blendMode,
                isBackground: false,
                canvas
            });
        }
        if (layers.length === 0) {
            throw new Error("The .ora file has no layers");
        }

        return {
            width,
            height,
            resolution,
            activeLayer: activeLayer === -1 ? layers.length - 1 : activeLayer,
            layers
        };
    }

    static collectLayers(stack, parentOpacity, parentVisible, result) {
        for (let child of Array.from(stack.children)) {
            let opacity = parentOpacity * this.readOpacity(child);
            let visible = parentVisible && child.getAttribute("visibility") !== "hidden";
            if (child.nodeName === "stack") {
                this.collectLayers(child, opacity, visible, result);
                continue;
            }
            if (child.nodeName !== "layer") {
                continue;
            }
            let src = child.getAttribute("src");
            if (src === null || src === "") {
                continue;
            }
            result.push({
                src,
                name: child.getAttribute("name") || "Layer",
                x: Math.round(Number(child.getAttribute("x")) || 0),
                y: Math.round(Number(child.getAttribute("y")) || 0),
                opacity,
                visible,
                selected: child.getAttribute("selected") === "true",
                blendMode: this.BLEND_MODES[child.getAttribute("composite-op")] || "normal"
            });
        }
    }

    static readOpacity(element) {
        let value = element.getAttribute("opacity");
        if (value === null) {
            return 1;
        }
        let opacity = Number(value);
        return Number.isFinite(opacity) ? Math.min(1, Math.max(0, opacity)) : 1;
    }

    static async encode(workspace) {
        let documentModel = workspace.getDocument();
        let width = documentModel.getWidth();
        let height = documentModel.getHeight();
        let resolution = Math.round(DocumentIO.getDocumentResolution(documentModel));
        let layerCollection = documentModel.getLayers();
        let activeIndex = workspace.getActiveLayerIndex();

        let files = {};
        // The spec requires "mimetype" to be the first entry and stored
        // without compression so the format can be detected by magic bytes.
        files["mimetype"] = [new TextEncoder().encode(this.MIME_TYPE), {level: 0}];

        let layerElements = [];
        for (let index = layerCollection.getLayerCount() - 1; index >= 0; --index) {
            let layer = layerCollection.getAt(index);
            let properties = layer.properties;
            let src = "data/layer" + index + ".png";
            files[src] = [await this.encodePng(layer.getSurface().getCanvas()), {level: 0}];
            layerElements.push("    <layer"
                + " name=\"" + this.escapeXml(properties.name) + "\""
                + " src=\"" + src + "\""
                + " x=\"0\" y=\"0\""
                + " opacity=\"" + (properties.opacity / 255).toFixed(3) + "\""
                + " visibility=\"" + (properties.visible ? "visible" : "hidden") + "\""
                + " composite-op=\"" + this.getCompositeOp(properties.blendMode) + "\""
                + (index === activeIndex ? " selected=\"true\"" : "")
                + "/>");
        }

        files["stack.xml"] = new TextEncoder().encode(
            "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n"
            + "<image version=\"0.0.5\" w=\"" + width + "\" h=\"" + height + "\""
            + " xres=\"" + resolution + "\" yres=\"" + resolution + "\">\n"
            + "  <stack>\n"
            + layerElements.join("\n") + "\n"
            + "  </stack>\n"
            + "</image>\n"
        );

        workspace.updateComposition();
        let merged = workspace.getCompositionSurface().getCanvas();
        files["mergedimage.png"] = [await this.encodePng(merged), {level: 0}];
        files["Thumbnails/thumbnail.png"] = [await this.encodePng(this.createThumbnail(merged)), {level: 0}];

        return new Blob([ZipArchive.zipSync(files)], {type: this.MIME_TYPE});
    }

    static getCompositeOp(blendMode) {
        for (let [compositeOp, value] of Object.entries(this.BLEND_MODES)) {
            if (value === blendMode) {
                return compositeOp;
            }
        }
        return "svg:src-over";
    }

    static createThumbnail(canvas) {
        let scale = Math.min(1, this.THUMBNAIL_SIZE / Math.max(canvas.width, canvas.height));
        let thumbnail = document.createElement("canvas");
        thumbnail.width = Math.max(1, Math.round(canvas.width * scale));
        thumbnail.height = Math.max(1, Math.round(canvas.height * scale));
        let context = thumbnail.getContext("2d");
        context.imageSmoothingQuality = "high";
        context.drawImage(canvas, 0, 0, thumbnail.width, thumbnail.height);
        return thumbnail;
    }

    static async encodePng(canvas) {
        let blob = await DocumentIO.canvasToBlob(canvas, "image/png");
        return new Uint8Array(await blob.arrayBuffer());
    }

    static escapeXml(text) {
        return String(text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
}
