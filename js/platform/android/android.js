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

// Android platform adapter. The Android app injects this script before the
// page loads. It implements the parts of the File System Access API that
// paint.js uses for saving, backed by the system "save as" picker through the
// native window.paintjsAndroid bridge (android/.../AndroidBridge.java).
(() => {
    if (typeof window.paintjsAndroid === 'undefined') {
        return;
    }

    const bridge = window.paintjsAndroid;
    // Chunks keep each bridge call small; base64 grows them by a third.
    const chunkSize = 768 * 1024;
    const pendingRequests = new Map();
    let nextRequestId = 1;

    window.paintjsAndroidCallbacks = {
        resolve(requestId, result) {
            let request = pendingRequests.get(requestId);
            if (request !== undefined) {
                pendingRequests.delete(requestId);
                request.resolve(result);
            }
        },
        reject(requestId, message) {
            let request = pendingRequests.get(requestId);
            if (request !== undefined) {
                pendingRequests.delete(requestId);
                request.reject(new DOMException(message, 'NotAllowedError'));
            }
        }
    };

    const requestSaveTarget = (suggestedName, mimeType) => new Promise((resolve, reject) => {
        let requestId = String(nextRequestId++);
        pendingRequests.set(requestId, {resolve, reject});
        bridge.showSaveFilePicker(requestId, suggestedName, mimeType);
    });

    const readAsBase64 = (blob) => new Promise((resolve, reject) => {
        let reader = new FileReader();
        reader.onload = () => {
            let dataUrl = String(reader.result);
            resolve(dataUrl.substring(dataUrl.indexOf(',') + 1));
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });

    const writeBlob = async (fileId, blob) => {
        let sessionId = bridge.beginWrite(fileId);
        if (sessionId === '') {
            throw new DOMException('Could not start saving the file.', 'NotAllowedError');
        }

        try {
            for (let offset = 0; offset < blob.size; offset += chunkSize) {
                let base64 = await readAsBase64(blob.slice(offset, offset + chunkSize));
                let error = bridge.writeChunk(sessionId, base64);
                if (error !== '') {
                    // The native side has already discarded the session.
                    sessionId = null;
                    throw new Error(error);
                }
            }
        } catch (error) {
            if (sessionId !== null) {
                bridge.abortWrite(sessionId);
            }
            throw error;
        }

        let error = bridge.finishWrite(sessionId);
        if (error !== '') {
            throw new Error(error);
        }
    };

    const toBlob = (data) => {
        if (data instanceof Blob) {
            return data;
        }
        if (data !== null && typeof data === 'object' && data.type === 'write') {
            return toBlob(data.data);
        }
        return new Blob([data]);
    };

    const createWritable = (fileId) => {
        let parts = [];
        let finished = false;
        return {
            async write(data) {
                if (finished) {
                    throw new TypeError('The file stream is already closed.');
                }
                parts.push(toBlob(data));
            },
            async close() {
                if (finished) {
                    throw new TypeError('The file stream is already closed.');
                }
                finished = true;
                await writeBlob(fileId, new Blob(parts));
                parts = [];
            },
            async abort() {
                finished = true;
                parts = [];
            }
        };
    };

    const createFileHandle = (fileId, name) => {
        let handle = {
            kind: 'file',
            name: name,
            async createWritable() {
                return createWritable(fileId);
            },
            async getFile() {
                throw new DOMException('Saved files cannot be read back on Android.', 'NotSupportedError');
            },
            async queryPermission() {
                return 'granted';
            },
            async requestPermission() {
                return 'granted';
            },
            async isSameEntry(other) {
                return other === handle;
            }
        };
        return handle;
    };

    window.showSaveFilePicker = async (options = {}) => {
        let mimeType = '';
        let types = Array.isArray(options.types) ? options.types : [];
        if (types.length > 0 && types[0].accept !== undefined) {
            mimeType = Object.keys(types[0].accept)[0] || '';
        }

        let result = await requestSaveTarget(String(options.suggestedName || 'image'), mimeType);
        if (result.cancelled) {
            throw new DOMException('The user aborted a request.', 'AbortError');
        }
        return createFileHandle(result.id, result.name);
    };
})();
