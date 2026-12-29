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

const {CustomTitlebar, TitlebarColor} = require('custom-electron-titlebar')
const {ipcRenderer, shell, webUtils} = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const localFilePaths = new WeakMap();

// File extensions the image loader can decode when a file is copied from the
// OS file manager and pasted into a document.
const clipboardImageFileMimeTypes = {
    'png': 'image/png',
    'jpg': 'image/jpeg',
    'jpeg': 'image/jpeg',
    'webp': 'image/webp',
    'gif': 'image/gif',
    'bmp': 'image/bmp',
    'avif': 'image/avif',
    'heic': 'image/heic',
    'heif': 'image/heif',
    'tif': 'image/tiff',
    'tiff': 'image/tiff',
    'jxl': 'image/jxl',
    'tga': 'image/x-tga',
    'dds': 'image/vnd-ms.dds',
    'jxr': 'image/vnd.ms-photo'
};

// Electron 44 moved the clipboard module to the main process, so the
// pasteboard is read through IPC. The main process resolves the text/uri-list
// payload (CF_HDROP on Windows, public.file-url on macOS) to local paths.
const readClipboardFilePaths = () => ipcRenderer.invoke('desktop:clipboard-read-file-paths');

window.desktopFileActions = {
    copyText: text => ipcRenderer.invoke('desktop:clipboard-write-text', text),
    readClipboardImage: async () => {
        try {
            const image = await ipcRenderer.invoke('desktop:clipboard-read-image');
            if (image === null) {
                return null;
            }
            return new Blob([image.data], {type: image.type});
        } catch (error) {
            console.error('Could not read the clipboard image', error);
            return null;
        }
    },
    readClipboardImageFile: async () => {
        try {
            const filePaths = await readClipboardFilePaths();
            if (filePaths === null) {
                return null;
            }
            for (const filePath of filePaths) {
                const extension = path.extname(filePath).slice(1).toLowerCase();
                const mimeType = clipboardImageFileMimeTypes[extension];
                if (mimeType === undefined) {
                    continue;
                }
                const data = await fs.promises.readFile(filePath);
                const file = new Blob([data], {type: mimeType});
                Object.defineProperties(file, {
                    name: {value: path.basename(filePath)},
                    lastModified: {value: (await fs.promises.stat(filePath)).mtimeMs}
                });
                return file;
            }
            return null;
        } catch (error) {
            console.error('Could not read the clipboard image file', error);
            return null;
        }
    },
    getPathForFile: file => localFilePaths.get(file) || webUtils.getPathForFile(file),
    writeFile: async (filePath, data) => {
        await fs.promises.writeFile(filePath, Buffer.from(data));
    },
    showItemInFolder: filePath => shell.showItemInFolder(filePath)
};

window.desktopAppActions = {
    quit: () => ipcRenderer.send('desktop:quit')
};

const waitForApplication = () => new Promise(resolve => {
    const poll = () => {
        if (window.app && typeof DocumentIO !== 'undefined') {
            resolve();
        }
        else {
            setTimeout(poll, 25);
        }
    };
    poll();
});

let developmentPluginId = null;
ipcRenderer.on('desktop:development-plugin', async (_event, message) => {
    if (message.error) {
        console.error('[plugin-dev] ' + message.error);
        return;
    }
    try {
        await waitForApplication();
        const metadata = await PluginManager.importDevelopmentPlugin(
            message.plugin,
            developmentPluginId
        );
        developmentPluginId = metadata.id;
        ipcRenderer.send('desktop:development-plugin-status', metadata);
    } catch (error) {
        const detail = error.stack || error.message;
        console.error('[plugin-dev] Could not load development plugin', error);
        ipcRenderer.send('desktop:development-plugin-status', {error: detail});
    }
});
ipcRenderer.send('desktop:development-plugin-ready');

let closeDialogOpen = false;
let closeQuestionOpen = false;
ipcRenderer.on('desktop:repeat-close', () => {
    // Leave the window alone while the images are being saved.
    if (closeQuestionOpen) {
        ipcRenderer.send('desktop:close-dialog-open');
    }
});
ipcRenderer.on('desktop:request-close', async () => {
    if (closeDialogOpen) {
        return;
    }
    closeDialogOpen = true;
    let shouldClose = false;
    try {
        await waitForApplication();
        const dirtyWorkspaces = app.getDocumentWorkspaces().filter(workspace => workspace.isDirty());
        if (dirtyWorkspaces.length === 0) {
            shouldClose = true;
        } else {
            ipcRenderer.send('desktop:close-dialog-open');
            closeQuestionOpen = true;
            const choice = await DocumentIO.showUnsavedChangesDialog(dirtyWorkspaces);
            closeQuestionOpen = false;
            shouldClose = choice === 'discard'
                || (choice === 'save' && await DocumentIO.saveAll());
        }
    } catch (error) {
        console.error('Could not finish the close request', error);
    } finally {
        closeDialogOpen = false;
        closeQuestionOpen = false;
        ipcRenderer.send('desktop:close-response', shouldClose);
    }
});

void waitForApplication().then(() => ipcRenderer.send('desktop:close-dialog-ready'));

const openLocalFiles = async filenames => {
    await waitForApplication();
    const files = [];
    for (const filename of filenames) {
        try {
            const data = await fs.promises.readFile(filename);
            const file = new Blob([data]);
            Object.defineProperties(file, {
                name: {value: path.basename(filename)},
                lastModified: {value: (await fs.promises.stat(filename)).mtimeMs}
            });
            localFilePaths.set(file, filename);
            files.push(file);
        } catch (error) {
            console.error(`Could not read ${filename}`, error);
        }
    }
    if (files.length) {
        await DocumentIO.openFiles(files);
    }
};

ipcRenderer.on('desktop:open-files', (_event, filenames) => void openLocalFiles(filenames));

let updatePromptOpen = false;
let manualUpdateCheck = false;
const managedUpdateDismissalKey = 'paintdotjs.managedUpdate.dismissedVersion';
const showDownloadedUpdate = async version => {
    if (updatePromptOpen) {
        return;
    }
    updatePromptOpen = true;
    try {
        await waitForApplication();
        const choice = await TaskDialog.show({
            title: 'paint.js update ready',
            icon: 'assets/icons/update_prompt_task_dialog_form_icon.png',
            message: `paint.js ${PdjInfo.formatVersion(version)} has been downloaded. Restart to install it?`,
            cancelValue: 'later',
            choices: [{
                value: 'restart',
                title: 'Save All and Restart',
                description: 'Save changed images, install the update, and reopen paint.js.',
                icon: 'assets/icons/update_prompt_task_dialog_install_now.png'
            }, {
                value: 'later',
                title: 'Install When I Exit',
                description: 'The update will be installed after paint.js closes.',
                icon: 'assets/icons/update_prompt_task_dialog_install_at_exit.png'
            }]
        });
        if (choice === 'restart' && (!app.hasUnsavedDocuments() || await DocumentIO.saveAll())) {
            ipcRenderer.send('desktop:install-update');
        }
    } finally {
        updatePromptOpen = false;
    }
};

const showManagedUpdate = async ({version, url}, force = false) => {
    if (updatePromptOpen || (!force && localStorage.getItem(managedUpdateDismissalKey) === version)) {
        return;
    }
    updatePromptOpen = true;
    try {
        await waitForApplication();
        const choice = await TaskDialog.show({
            title: 'paint.js update available',
            icon: 'assets/icons/update_prompt_task_dialog_form_icon.png',
            message: `paint.js ${PdjInfo.formatVersion(version)} is available. Download the latest package to update this installation.`,
            cancelValue: 'later',
            choices: [{
                value: 'download',
                title: 'Open Download Page',
                description: 'Download the latest paint.js package from GitHub.',
                icon: 'assets/icons/update_prompt_task_dialog_install_now.png'
            }, {
                value: 'later',
                title: 'Remind Me Later',
                description: 'Show this notification again the next time paint.js starts.',
                icon: 'assets/icons/update_prompt_task_dialog_install_at_exit.png'
            }, {
                value: 'dismiss',
                title: `Don't Show ${PdjInfo.formatVersion(version)} Again`,
                description: 'Notify me again when a newer version is released.',
                icon: 'assets/icons/cancel_icon.png'
            }]
        });
        if (choice === 'download') {
            await shell.openExternal(url);
        } else if (choice === 'dismiss') {
            localStorage.setItem(managedUpdateDismissalKey, version);
        }
    } finally {
        updatePromptOpen = false;
    }
};

window.desktopUpdater = {
    state: 'idle',
    detail: null,
    check: async () => {
        manualUpdateCheck = true;
        try {
            return await ipcRenderer.invoke('desktop:check-for-updates');
        } finally {
            manualUpdateCheck = false;
        }
    },
    onStateChanged: null
};
ipcRenderer.on('desktop:update-state', (_event, update) => {
    window.desktopUpdater.state = update.state;
    window.desktopUpdater.detail = update.detail;
    window.desktopUpdater.onStateChanged?.(update);
    if (update.state === 'downloaded') {
        void showDownloadedUpdate(update.detail);
    } else if (update.state === 'managed-available') {
        void showManagedUpdate(update.detail, manualUpdateCheck);
    }
});

const desktopTitlebar = new CustomTitlebar({
    backgroundColor: TitlebarColor.fromHex('#0D0D0D'),
    menuPosition: 'bottom'
});
window.updatePlatformTitle = title => desktopTitlebar.updateTitle(title);

/**
 * The Electron title bar lives outside paint.js' regular layout, so CSS
 * variables do not style it automatically. Mirror the resolved application
 * theme whenever Settings changes the root color-scheme attribute.
 */
const updateDesktopTitlebarTheme = () => {
    const styles = getComputedStyle(document.documentElement);
    const backgroundColor = styles.getPropertyValue('--color-title-bar').trim();

    if (backgroundColor !== '') {
        desktopTitlebar.updateBackground(TitlebarColor.fromHex(backgroundColor));
    }
};

const titlebarThemeObserver = new MutationObserver(updateDesktopTitlebarTheme);
titlebarThemeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-color-scheme']
});
updateDesktopTitlebarTheme();

document.documentElement.style.setProperty('--window-top', windowTop() + 'px');


const resizeHandle = document.getElementById('windowResize');
resizeHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();

    const startX = e.screenX;
    const startY = e.screenY;
    ipcRenderer.send('resize-window-start');

    // Mouse move event to resize the window
    const resizeMouseMove = (moveEvent) => {
        ipcRenderer.send('resize-window', {
            deltaX: moveEvent.screenX - startX,
            deltaY: moveEvent.screenY - startY
        });
    };

    // End resize when mouse is released
    const resizeMouseUp = () => {
        window.removeEventListener('mousemove', resizeMouseMove);
        window.removeEventListener('mouseup', resizeMouseUp);
        ipcRenderer.send('resize-window-end');
    };

    // Add event listeners for mouse movement
    window.addEventListener('mousemove', resizeMouseMove);
    window.addEventListener('mouseup', resizeMouseUp);
});
