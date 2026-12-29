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
 * Writes PNG files without canvas.toBlob(), whose pixels some privacy browsers
 * alter. See CanvasReader.
 */
class PngEncoder {

    static SIGNATURE = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10);

    static crcTable = null;

    static isSupported() {
        return typeof CompressionStream !== "undefined";
    }

    static async encode(image) {
        let header = new Uint8Array(13);
        let view = new DataView(header.buffer);
        view.setUint32(0, image.width, false);
        view.setUint32(4, image.height, false);
        header[8] = 8; // Bits per channel.
        header[9] = 6; // RGBA.
        return new Blob([
            this.SIGNATURE,
            this.createChunk("IHDR", header),
            this.createChunk("IDAT", await this.compress(this.filter(image))),
            this.createChunk("IEND", new Uint8Array(0))
        ], {type: "image/png"});
    }

    /** Stores every row as the difference to the row above, which compresses better. */
    static filter(image) {
        let stride = image.width * 4;
        let data = image.data;
        let result = new Uint8Array((stride + 1) * image.height);
        for (let y = 0; y < image.height; ++y) {
            let source = y * stride;
            let target = y * (stride + 1) + 1;
            if (y === 0) {
                result.set(data.subarray(0, stride), target);
                continue;
            }
            result[target - 1] = 2; // "Up" filter.
            for (let i = 0; i < stride; ++i) {
                result[target + i] = data[source + i] - data[source + i - stride];
            }
        }
        return result;
    }

    static async compress(bytes) {
        // The "deflate" format is a zlib stream, as PNG requires.
        let stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate"));
        return new Uint8Array(await new Response(stream).arrayBuffer());
    }

    static createChunk(type, data) {
        let chunk = new Uint8Array(12 + data.length);
        let view = new DataView(chunk.buffer);
        view.setUint32(0, data.length, false);
        for (let i = 0; i < 4; ++i) {
            chunk[4 + i] = type.charCodeAt(i);
        }
        chunk.set(data, 8);
        view.setUint32(8 + data.length, this.crc32(chunk.subarray(4, 8 + data.length)), false);
        return chunk;
    }

    static crc32(bytes) {
        if (this.crcTable === null) {
            this.crcTable = Uint32Array.from({length: 256}, (_, value) => {
                for (let bit = 0; bit < 8; ++bit) {
                    value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
                }
                return value;
            });
        }
        let crc = 0xffffffff;
        for (let i = 0; i < bytes.length; ++i) {
            crc = this.crcTable[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
        }
        return (crc ^ 0xffffffff) >>> 0;
    }
}
