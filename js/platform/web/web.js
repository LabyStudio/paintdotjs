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

let indexedDBInstance = null;

const indexedDBName = 'paint.js';
const indexedDBStoreName = 'fileSystem';

const createIndexedDBInstance = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(indexedDBName, 1);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(indexedDBStoreName)) {
                db.createObjectStore(indexedDBStoreName, {keyPath: 'fileName'});
            }
        };

        request.onblocked = (event) => {
            reject(new Error('IndexedDB blocked'));
        };

        request.onsuccess = (event) => {
            resolve(event.target.result);
        };

        request.onerror = (event) => {
            reject(event.target.error);
        };
    });
}

const getObjectStore = async (mode) => {
    let instance = indexedDBInstance;
    if (instance === null || instance.closed) {
        instance = indexedDBInstance = await createIndexedDBInstance();
    }
    const transaction = instance.transaction([indexedDBStoreName], mode);
    return transaction.objectStore(indexedDBStoreName);
}

// Browsers may delete the offline files, fonts and plugins of a site when disk
// space runs low, unless the site asks to keep them. Only the installed app
// asks, because Firefox shows a permission prompt for it.
const requestPersistentStorage = async () => {
    if (typeof navigator.storage?.persist !== 'function') {
        return;
    }
    try {
        if (!await navigator.storage.persisted()) {
            await navigator.storage.persist();
        }
    } catch (error) {
        console.warn('Could not request persistent storage', error);
    }
}

if (!window.matchMedia('(display-mode: browser)').matches) {
    void requestPersistentStorage();
}
window.addEventListener('appinstalled', () => void requestPersistentStorage());
