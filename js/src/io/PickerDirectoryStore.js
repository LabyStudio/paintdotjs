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
 * Remembers which folder the open and save pickers last used.
 *
 * Chromium browsers keep this between sessions on their own, but Electron only
 * holds it in memory, so after a relaunch every picker starts in Documents.
 * The last picked file handle is stored instead, because a picker accepts it as
 * its "startIn" option and then starts in the folder containing that file.
 */
class PickerDirectoryStore {

    static async getStartOptions() {
        if (!isApp) {
            return {};
        }
        if (this.handle === null) {
            try {
                this.handle = await this.runRequest("readonly", store => store.get(this.handleKey)) || null;
            } catch (error) {
                console.warn("Could not read the last used folder.", error);
            }
        }
        return this.handle === null ? {} : {startIn: this.handle};
    }

    static async remember(handle) {
        if (!isApp) {
            return;
        }
        this.handle = handle;
        try {
            await this.runRequest("readwrite", store => store.put(handle, this.handleKey));
        } catch (error) {
            console.warn("Could not remember the last used folder.", error);
        }
    }

    static openDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.databaseName, 1);
            request.onupgradeneeded = () => {
                request.result.createObjectStore(this.storeName);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error("Could not open folder storage."));
            request.onblocked = () => reject(new Error("Folder storage is blocked by another window."));
        });
    }

    static async runRequest(mode, callback) {
        const database = await this.openDatabase();
        try {
            return await new Promise((resolve, reject) => {
                const transaction = database.transaction(this.storeName, mode);
                const request = callback(transaction.objectStore(this.storeName));
                transaction.oncomplete = () => resolve(request.result);
                transaction.onerror = () => reject(transaction.error || new Error("Folder storage operation failed."));
                transaction.onabort = () => reject(transaction.error || new Error("Folder storage transaction failed."));
            });
        } finally {
            database.close();
        }
    }
}

PickerDirectoryStore.databaseName = "paintdotjs.pickerDirectory";
PickerDirectoryStore.storeName = "handles";
PickerDirectoryStore.handleKey = "lastPicked";
PickerDirectoryStore.handle = null;
