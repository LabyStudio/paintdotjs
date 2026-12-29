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
 * Reads canvas pixels without the noise some privacy browsers add.
 *
 * Brave and other Chromium-based browsers slightly change the pixels returned by
 * getImageData(), toBlob() and toDataURL() to prevent fingerprinting. The editor
 * writes such pixels back into the document, so the changes would add up with
 * every edit. Affected browsers read through WebGL, which returns exact pixels.
 * All other browsers keep using getImageData().
 */
class CanvasReader {

    static MODE_NATIVE = "native";
    static MODE_WEBGL = "webgl";
    static MODE_UNRELIABLE = "unreliable";

    static MAXIMUM_TILE_SIZE = 4096;

    static mode = null;
    static gl = null;
    static tileCanvas = null;

    static getMode() {
        if (this.mode === null) {
            this.mode = this.detectMode();
        }
        return this.mode;
    }

    /** True when native reads are altered and pixels are read through WebGL. */
    static usesWebGl() {
        return this.getMode() === this.MODE_WEBGL;
    }

    /** True when the browser alters pixels and no exact way to read them exists. */
    static isUnreliable() {
        return this.getMode() === this.MODE_UNRELIABLE;
    }

    static isWebGlAvailable() {
        return this.getGl() !== null;
    }

    static getImageData(context, x, y, width, height) {
        if (this.usesWebGl()) {
            let pixels = this.readWebGl(context.canvas, x, y, width, height);
            if (pixels !== null) {
                return pixels;
            }
        }
        return context.getImageData(x, y, width, height);
    }

    static detectMode() {
        let altered = false;
        let exact = true;
        // The noise depends on the canvas content and may miss a single image.
        for (let seed = 1; seed <= 3; ++seed) {
            let canvas = document.createElement("canvas");
            canvas.width = 64;
            canvas.height = 64;
            let context = canvas.getContext("2d", {willReadFrequently: true});
            let expected = context.createImageData(canvas.width, canvas.height);
            for (let i = 0; i < expected.data.length; ++i) {
                expected.data[i] = i % 4 === 3 ? 255 : (i * 37 * seed + (i >> 8) * 11) & 255;
            }
            context.putImageData(expected, 0, 0);

            let native = context.getImageData(0, 0, canvas.width, canvas.height);
            if (this.equalPixels(native.data, expected.data)) {
                continue;
            }
            altered = true;
            let pixels = this.readWebGl(canvas, 0, 0, canvas.width, canvas.height);
            exact = exact && pixels !== null && this.equalPixels(pixels.data, expected.data);
        }
        if (!altered) {
            return this.MODE_NATIVE;
        }
        return exact ? this.MODE_WEBGL : this.MODE_UNRELIABLE;
    }

    static equalPixels(left, right) {
        return left.length === right.length && left.every((value, index) => value === right[index]);
    }

    /** Returns null when WebGL cannot deliver the pixels. */
    static readWebGl(canvas, x, y, width, height) {
        x = Math.trunc(x);
        y = Math.trunc(y);
        width = Math.trunc(width);
        height = Math.trunc(height);

        // A lost context reads as transparent black, so retry once with a new one.
        for (let attempt = 0; attempt < 2; ++attempt) {
            let gl = this.getGl();
            if (gl === null) {
                return null;
            }
            let image = new ImageData(width, height);
            if (this.readTiles(gl, canvas, x, y, image)) {
                this.unpremultiply(image.data);
                return image;
            }
            this.gl = null;
        }
        return null;
    }

    static getGl() {
        if (this.gl !== null && !this.gl.isContextLost()) {
            return this.gl;
        }
        let canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        let gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
        if (gl === null) {
            return null;
        }
        gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
        // Canvas pixels are stored premultiplied. Read them as they are and
        // convert them here, because the result of a GPU conversion may differ.
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
        this.gl = gl;
        return gl;
    }

    static readTiles(gl, canvas, x, y, image) {
        let tileSize = Math.min(this.MAXIMUM_TILE_SIZE, gl.getParameter(gl.MAX_TEXTURE_SIZE));
        let {width, height} = image;
        for (let top = 0; top < height; top += tileSize) {
            for (let left = 0; left < width; left += tileSize) {
                let tileWidth = Math.min(tileSize, width - left);
                let tileHeight = Math.min(tileSize, height - top);
                let wholeCanvas = x === 0 && y === 0
                    && tileWidth === canvas.width && tileHeight === canvas.height;
                let source = wholeCanvas
                    ? canvas : this.copyTile(canvas, x + left, y + top, tileWidth, tileHeight);

                gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
                gl.framebufferTexture2D(
                    gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
                let target = tileWidth === width
                    ? new Uint8Array(image.data.buffer, top * width * 4, tileWidth * tileHeight * 4)
                    : new Uint8Array(tileWidth * tileHeight * 4);
                gl.readPixels(0, 0, tileWidth, tileHeight, gl.RGBA, gl.UNSIGNED_BYTE, target);
                if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) {
                    return false;
                }
                if (tileWidth !== width) {
                    for (let row = 0; row < tileHeight; ++row) {
                        image.data.set(
                            target.subarray(row * tileWidth * 4, (row + 1) * tileWidth * 4),
                            ((top + row) * width + left) * 4);
                    }
                }
            }
        }
        return true;
    }

    static copyTile(canvas, x, y, width, height) {
        if (this.tileCanvas === null) {
            this.tileCanvas = document.createElement("canvas");
        }
        // Setting the size also clears the canvas and resets its context.
        this.tileCanvas.width = width;
        this.tileCanvas.height = height;
        let context = this.tileCanvas.getContext("2d");
        context.imageSmoothingEnabled = false;
        context.drawImage(canvas, -x, -y);
        return this.tileCanvas;
    }

    static unpremultiply(data) {
        for (let i = 0; i < data.length; i += 4) {
            let alpha = data[i + 3];
            if (alpha === 255 || alpha === 0) {
                continue;
            }
            data[i] = Math.floor(data[i] * 255 / alpha + 0.5);
            data[i + 1] = Math.floor(data[i + 1] * 255 / alpha + 0.5);
            data[i + 2] = Math.floor(data[i + 2] * 255 / alpha + 0.5);
        }
    }
}
