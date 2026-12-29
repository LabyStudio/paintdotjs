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

class SaveImageDialog {
    static FORMATS = [
        {id: "pdn", name: "Paint.NET image", extension: ".pdn", mime: "application/x-paintdotnet", supportsLayers: true},
        {id: "ora", name: "OpenRaster", extension: ".ora", mime: "image/openraster", supportsLayers: true},
        {id: "png", name: "PNG", extension: ".png", mime: "image/png"},
        {id: "jpeg", name: "JPEG", extension: ".jpg", extensions: [".jpg", ".jpeg", ".jpe"], mime: "image/jpeg", quality: 95},
        {id: "jxl", name: "JPEG XL", extension: ".jxl", mime: "image/jxl", quality: 90},
        {id: "avif", name: "AV1 (AVIF)", extension: ".avif", mime: "image/avif", quality: 90},
        {id: "heic", name: "HEIC", extension: ".heic", extensions: [".heic", ".heif"], mime: "image/heic", quality: 90},
        {id: "webp", name: "WebP", extension: ".webp", mime: "image/webp", quality: 90},
        {id: "dds", name: "DirectDraw Surface (DDS)", extension: ".dds", mime: "image/vnd-ms.dds", controls: DdsEncoder.CONTROLS},
        {id: "tiff", name: "TIFF", extension: ".tif", extensions: [".tif", ".tiff"], mime: "image/tiff"},
        {id: "gif", name: "GIF", extension: ".gif", mime: "image/gif"},
        {id: "bmp", name: "BMP", extension: ".bmp", mime: "image/bmp", controls: BmpEncoder.CONTROLS},
        {id: "tga", name: "TGA", extension: ".tga", mime: "image/x-tga"},
        {id: "jxr", name: "JPEG XR", extension: ".jxr", extensions: [".jxr", ".wdp", ".wmp"], mime: "image/vnd.ms-photo", quality: 90}
    ];

    static find(id) {
        return this.formats().find(format => format.id === id) || this.FORMATS[1];
    }

    static formats() {
        return [...this.FORMATS, ...PluginFileTypes.saveFormats()];
    }

    static fromFileName(name, fallback = "png") {
        const lower = String(name || "").toLowerCase();
        return this.formats().find(format => (format.extensions || [format.extension])
            .some(extension => lower.endsWith(extension))) || this.find(fallback);
    }

    static open(options) {
        if (this.activePromise !== null) {
            return this.activePromise;
        }
        this.activePromise = this.show(options).finally(() => {
            this.activePromise = null;
        });
        return this.activePromise;
    }

    static show(options) {
        return new Promise(resolve => {
            const canvas = options.canvas;
            const backdrop = document.createElement("div");
            backdrop.className = "app-dialog-backdrop save-config-backdrop";
            if (isApp) {
                backdrop.classList.add("dialog-backdrop-app");
            }
            const dialog = document.createElement("form");
            dialog.className = "app-dialog save-config-dialog";
            const {element: titleBar, close} = this.createTitleBar();

            const content = document.createElement("div");
            content.className = "save-config-content";
            const settings = this.createSettings();
            const {
                formatSelect,
                qualityGroup,
                quality,
                qualityNumber,
                chromaGroup,
                chroma,
                defaults
            } = settings;
            const previewSection = this.createPreview();
            const {heading: previewHeading, frame: previewFrame, stage: previewStage, image: preview} = previewSection;
            content.append(settings, previewSection);

            const {element: footer, status, ok, cancel} = this.createFooter();

            const initialFormat = this.find(options.initialFormat || "png");
            const initialOptions = {...(options.initialOptions || {})};
            const savedOptions = typeof AppSettingsStore === "undefined"
                ? {} : AppSettingsStore.get("fileTypes.saveOptions", {});
            const persistedOptions = savedOptions !== null && typeof savedOptions === "object"
                ? savedOptions : {};
            let formatOptions = new Map();
            let formatControls = document.createElement("div");
            formatControls.className = "save-config-format-controls";
            settings.insertBefore(formatControls, defaults);
            for (let format of this.formats().filter(format => format.controls?.length)) {
                formatOptions.set(format.id, {...Object.fromEntries(format.controls.map(control =>
                    [control.key, control.defaultValue])), ...persistedOptions[format.id],
                    ...(format.id === initialFormat.id ? initialOptions : {})});
            }
            const qualities = new Map(this.FORMATS.filter(format => format.quality !== undefined)
                .map(format => [format.id, format.id === initialFormat.id
                    ? Number(initialOptions.quality ?? persistedOptions[format.id]?.quality
                        ?? format.quality)
                    : Number(persistedOptions[format.id]?.quality ?? format.quality)]));
            let mover = null;
            let closed = false;
            let focusOkWhenReady = true;
            let timer = null;
            let resizeFrame = null;
            let generation = 0;
            let previewUrl = null;
            let currentBlob = null;
            let renderPromise = Promise.resolve();
            let zoom = 1;
            let fitZoom = 1;
            let autoFit = true;
            let previewWidth = Math.max(1, canvas.width);
            let previewHeight = Math.max(1, canvas.height);
            const zoomMetrics = () => {
                const imageWidth = previewWidth * zoom;
                const imageHeight = previewHeight * zoom;
                const stageWidth = Math.max(previewFrame.clientWidth, imageWidth + 64);
                const stageHeight = Math.max(previewFrame.clientHeight, imageHeight + 64);
                return {
                    imageWidth, imageHeight, stageWidth, stageHeight,
                    imageLeft: (stageWidth - imageWidth) / 2,
                    imageTop: (stageHeight - imageHeight) / 2
                };
            };
            const layoutPreview = () => {
                const metrics = zoomMetrics();
                previewStage.style.width = metrics.stageWidth + "px";
                previewStage.style.height = metrics.stageHeight + "px";
                preview.style.width = metrics.imageWidth + "px";
                preview.style.height = metrics.imageHeight + "px";
                preview.style.left = metrics.imageLeft + "px";
                preview.style.top = metrics.imageTop + "px";
            };
            const calculateFitZoom = () => Math.max(0.01, Math.min(
                1,
                (previewFrame.clientWidth - 64) / previewWidth,
                (previewFrame.clientHeight - 64) / previewHeight
            ));
            const fitPreview = () => {
                fitZoom = calculateFitZoom();
                zoom = fitZoom;
                autoFit = true;
                layoutPreview();
                previewFrame.scrollLeft = (previewStage.offsetWidth - previewFrame.clientWidth) / 2;
                previewFrame.scrollTop = (previewStage.offsetHeight - previewFrame.clientHeight) / 2;
            };
            const setZoom = (value, clientX = null, clientY = null) => {
                const old = zoomMetrics();
                const bounds = previewFrame.getBoundingClientRect();
                const viewportX = clientX === null ? previewFrame.clientWidth / 2 : clientX - bounds.left;
                const viewportY = clientY === null ? previewFrame.clientHeight / 2 : clientY - bounds.top;
                const imageX = (previewFrame.scrollLeft + viewportX - old.imageLeft) / zoom;
                const imageY = (previewFrame.scrollTop + viewportY - old.imageTop) / zoom;
                zoom = Math.max(0.01, Math.min(16, value));
                autoFit = false;
                layoutPreview();
                const next = zoomMetrics();
                previewFrame.scrollLeft = next.imageLeft + imageX * zoom - viewportX;
                previewFrame.scrollTop = next.imageTop + imageY * zoom - viewportY;
            };
            preview.onload = () => {
                previewWidth = Math.max(1, preview.naturalWidth || canvas.width);
                previewHeight = Math.max(1, preview.naturalHeight || canvas.height);
                fitZoom = calculateFitZoom();
                if (autoFit) {
                    fitPreview();
                }
                else {
                    layoutPreview();
                }
            };
            previewFrame.addEventListener("wheel", event => {
                event.preventDefault();
                event.stopPropagation();
                const factor = Math.exp(-event.deltaY * 0.002);
                setZoom(zoom * factor, event.clientX, event.clientY);
            }, {passive: false});
            previewFrame.ondblclick = event => {
                event.preventDefault();
                if (Math.abs(zoom - fitZoom) < 0.01) {
                    setZoom(1, event.clientX, event.clientY);
                }
                else {
                    fitPreview();
                }
            };
            const resizeObserver = new ResizeObserver(() => {
                // Writing stage dimensions from inside ResizeObserver can resize
                // the observed viewport again in the same delivery cycle. Defer
                // and coalesce the layout write to avoid the browser's
                // "undelivered notifications" loop warning.
                if (resizeFrame !== null) {
                    return;
                }
                resizeFrame = requestAnimationFrame(() => {
                    resizeFrame = null;
                    if (closed) {
                        return;
                    }
                    if (autoFit) {
                        fitPreview();
                    }
                    else {
                        layoutPreview();
                    }
                });
            });
            resizeObserver.observe(previewFrame);
            const clampQuality = value => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
            const setQuality = value => {
                const result = clampQuality(value);
                quality.value = String(result);
                qualityNumber.value = String(result);
                qualities.set(formatSelect.value, result);
            };
            const formatSize = bytes => {
                if (bytes < 1024) {
                    return bytes.toLocaleString() + " bytes";
                }
                if (bytes < 1024 * 1024) {
                    return (bytes / 1024).toLocaleString(undefined, {
                    minimumFractionDigits: 1, maximumFractionDigits: 1
                }) + " KB";
                }
                return (bytes / 1024 / 1024).toLocaleString(undefined, {
                    minimumFractionDigits: 1, maximumFractionDigits: 1
                }) + " MB";
            };
            const selectedOptions = () => {
                const format = this.find(formatSelect.value);
                const result = {};
                if (formatOptions.has(format.id)) {
                    return {...formatOptions.get(format.id)};
                }
                if (format.quality !== undefined) {
                    result.quality = qualities.get(format.id) ?? format.quality;
                }
                if (format.id === "jpeg") {
                    result.subsampling = chroma.value;
                }
                return result;
            };
            const refreshControls = () => {
                const format = this.find(formatSelect.value);
                qualityGroup.hidden = format.quality === undefined;
                chromaGroup.hidden = format.id !== "jpeg";
                defaults.hidden = format.quality === undefined && !(format.controls?.length);
                formatControls.replaceChildren();
                if (formatOptions.has(format.id)) {
                    let values = formatOptions.get(format.id);
                    let inputs = new Map();
                    let refreshAvailability = () => {
                        for (let [control, element] of inputs) {
                            if (control.enabled) {
                                let enabled = control.enabled(values);
                                for (let input of element.querySelectorAll("input, select, button")) {
                                    input.disabled = !enabled;
                                }
                            }
                        }
                    };
                    for (let control of format.controls) {
                        let {element} = EffectConfigDialog.createGenericControl(control, values, () => {
                            refreshAvailability();
                            scheduleRender();
                        });
                        inputs.set(control, element);
                        formatControls.appendChild(element);
                    }
                    refreshAvailability();
                }
                if (format.quality !== undefined) {
                    setQuality(qualities.get(format.id) ?? format.quality);
                }
            };
            const render = async () => {
                const ownGeneration = ++generation;
                ok.disabled = true;
                status.textContent = "Updating preview…";
                previewHeading.label.textContent = "Preview, file size: calculating…";
                try {
                    const format = this.find(formatSelect.value);
                    const blob = await options.encode(format.id, selectedOptions());
                    if (closed || ownGeneration !== generation) {
                        return;
                    }
                    let displayBlob = blob;
                    let sourcePreview = Boolean(format.pluginId);
                    if (format.id === "dds") {
                        try {
                            let decoded = await DocumentIO.loadImage(blob);
                            displayBlob = await ImageEncoder.canvasToBlob(decoded, "image/png");
                        } catch (_) {
                            sourcePreview = true;
                            displayBlob = await ImageEncoder.canvasToBlob(canvas, "image/png");
                        }
                    } else if (!["png", "jpeg", "webp", "gif", "bmp", "avif"].includes(format.id)) {
                        displayBlob = await ImageEncoder.canvasToBlob(canvas, "image/png");
                    }
                    if (closed || ownGeneration !== generation) {
                        return;
                    }
                    if (previewUrl !== null) {
                        URL.revokeObjectURL(previewUrl);
                    }
                    previewUrl = URL.createObjectURL(displayBlob);
                    preview.src = previewUrl;
                    currentBlob = blob;
                    previewHeading.label.textContent = (sourcePreview ? "Source preview, file size: " : "Preview, file size: ") + formatSize(blob.size);
                    status.textContent = "";
                    ok.disabled = false;
                    // A disabled button cannot take focus, so OK only gets it once
                    // the first preview is ready and the dialog is still untouched.
                    if (focusOkWhenReady) {
                        focusOkWhenReady = false;
                        ok.focus({preventScroll: true});
                    }
                } catch (error) {
                    if (closed || ownGeneration !== generation) {
                        return;
                    }
                    currentBlob = null;
                    status.textContent = error.message;
                    previewHeading.label.textContent = "Preview unavailable";
                }
            };
            const scheduleRender = () => {
                if (timer !== null) {
                    clearTimeout(timer);
                }
                ++generation;
                ok.disabled = true;
                timer = setTimeout(() => {
                    timer = null;
                    renderPromise = render();
                }, 100);
            };
            const finish = value => {
                if (closed) {
                    return;
                }
                closed = true;
                ++generation;
                if (timer !== null) {
                    clearTimeout(timer);
                }
                if (resizeFrame !== null) {
                    cancelAnimationFrame(resizeFrame);
                }
                document.removeEventListener("keydown", onKeyDown, true);
                resizeObserver.disconnect();
                if (mover !== null) {
                    mover.destroy();
                }
                if (previewUrl !== null) {
                    URL.revokeObjectURL(previewUrl);
                }
                backdrop.remove();
                resolve(value);
            };
            const onKeyDown = event => {
                focusOkWhenReady = false;
                if (event.key === "Escape") {
                    event.preventDefault();
                    finish(null);
                } else if (event.key === "Enter" && event.target === formatSelect) {
                    // Lists do not submit their form on Enter. Submitting waits
                    // for a preview that is still being rendered.
                    event.preventDefault();
                    if (!event.repeat) {
                        dialog.requestSubmit();
                    }
                } else if ((event.ctrlKey || event.metaKey) && event.key === "0") {
                    event.preventDefault();
                    fitPreview();
                } else if ((event.ctrlKey || event.metaKey) && event.key === "1") {
                    event.preventDefault();
                    setZoom(1);
                }
            };
            const syncQuality = source => {
                setQuality(source.value);
                scheduleRender();
            };
            quality.oninput = () => syncQuality(quality);
            qualityNumber.oninput = () => syncQuality(qualityNumber);
            chroma.onchange = scheduleRender;
            formatSelect.onchange = () => {
                refreshControls();
                scheduleRender();
            };
            defaults.onclick = () => {
                const format = this.find(formatSelect.value);
                if (formatOptions.has(format.id)) {
                    formatOptions.set(format.id, Object.fromEntries(format.controls.map(control =>
                        [control.key, control.defaultValue])));
                    refreshControls();
                }
                if (format.quality !== undefined) {
                    setQuality(format.quality);
                }
                if (format.id === "jpeg") {
                    chroma.value = "4:2:0";
                }
                scheduleRender();
            };
            close.onclick = cancel.onclick = () => finish(null);
            backdrop.onclick = event => {
                if (event.target === backdrop) {
                    finish(null);
                }
            };
            dialog.addEventListener("pointerdown", () => {
                focusOkWhenReady = false;
            });
            dialog.onsubmit = async event => {
                event.preventDefault();
                if (timer !== null) {
                    clearTimeout(timer);
                    timer = null;
                    renderPromise = render();
                }
                let submitGeneration = generation;
                await renderPromise;
                if (currentBlob === null || closed || submitGeneration !== generation) {
                    return;
                }
                const selected = selectedOptions();
                if (typeof AppSettingsStore !== "undefined") {
                    const saved = AppSettingsStore.get("fileTypes.saveOptions", {});
                    AppSettingsStore.set("fileTypes.saveOptions", Object.assign({}, saved, {
                        [formatSelect.value]: selected
                    }));
                }
                finish({format: formatSelect.value, options: selected, blob: currentBlob});
            };

            dialog.append(titleBar, content, footer);
            backdrop.appendChild(dialog);
            document.body.appendChild(backdrop);
            mover = new DialogMover(dialog, titleBar, backdrop, "saveConfiguration");
            document.addEventListener("keydown", onKeyDown, true);
            formatSelect.value = initialFormat.id;
            chroma.value = initialOptions.subsampling
                || persistedOptions.jpeg?.subsampling || "4:2:0";
            refreshControls();
            renderPromise = render();
        });
    }

    static createTitleBar() {
        const titleBar = document.createElement("header");
        titleBar.className = "app-dialog-title-bar";
        let close = null;
        {
            // Title
            const titleGroup = document.createElement("div");
            titleGroup.className = "app-dialog-title";
            {
                const icon = document.createElement("img");
                icon.src = "assets/icons/menu_file_save_icon.png";
                icon.alt = "";

                const title = document.createElement("strong");
                title.textContent = "Save Options";
                titleGroup.append(icon, title);
            }

            // Close button
            close = document.createElement("button");
            close.type = "button";
            close.className = "app-dialog-close";
            close.textContent = "×";
            close.title = "Close";
            titleBar.append(titleGroup, close);
        }
        return {element: titleBar, close};
    }

    static createSettings() {
        const settings = document.createElement("aside");
        settings.className = "save-config-settings";
        let formatSelect = null;
        let qualityGroup = null;
        let quality = null;
        let qualityNumber = null;
        let chromaGroup = null;
        let chroma = null;
        let defaults = null;
        {
            settings.appendChild(this.heading("Settings"));

            // File type
            const typeLabel = document.createElement("label");
            typeLabel.className = "save-config-label";
            typeLabel.textContent = "File type";

            formatSelect = document.createElement("select");
            formatSelect.className = "save-config-format";
            formatSelect.autofocus = true;
            for (const format of this.formats()) {
                const option = document.createElement("option");
                option.value = format.id;
                option.textContent = format.name + " (" + (format.extensions || [format.extension]).join(", ") + ")";
                formatSelect.appendChild(option);
            }

            // Quality
            qualityGroup = document.createElement("section");
            qualityGroup.className = "save-config-quality";
            {
                qualityGroup.appendChild(this.heading("Quality"));

                const qualityControls = document.createElement("div");
                qualityControls.className = "save-config-quality-controls";
                quality = document.createElement("input");
                quality.type = "range";
                quality.min = "0";
                quality.max = "100";
                quality.step = "1";

                qualityNumber = document.createElement("input");
                qualityNumber.type = "number";
                qualityNumber.min = "0";
                qualityNumber.max = "100";
                qualityNumber.step = "1";
                qualityControls.append(quality, NumberInput.wrap(qualityNumber));
                qualityGroup.appendChild(qualityControls);
            }

            // Chroma subsampling
            chromaGroup = document.createElement("section");
            chromaGroup.className = "save-config-chroma-group";
            {
                chromaGroup.appendChild(this.heading("Chroma Subsampling"));
                chroma = document.createElement("select");
                chroma.className = "save-config-chroma";
                for (const value of ["4:4:4", "4:2:2", "4:4:0", "4:2:0"]) {
                    const option = document.createElement("option");
                    option.value = value;
                    option.textContent = value;
                    chroma.appendChild(option);
                }
                chromaGroup.appendChild(chroma);
            }

            // Defaults button
            defaults = document.createElement("button");
            defaults.type = "button";
            defaults.className = "save-config-defaults";
            defaults.textContent = "Defaults";
            settings.append(typeLabel, formatSelect, qualityGroup, chromaGroup, defaults);
        }
        Object.assign(settings, {
            formatSelect,
            qualityGroup,
            quality,
            qualityNumber,
            chromaGroup,
            chroma,
            defaults
        });
        return settings;
    }

    static createPreview() {
        const section = document.createElement("section");
        section.className = "save-config-preview-section";
        {
            // Heading
            section.heading = this.heading("Preview, file size: calculating…");
            section.heading.classList.add("save-config-preview-heading");

            // Preview frame
            section.frame = document.createElement("div");
            section.frame.className = "save-config-preview-frame";
            section.frame.tabIndex = 0;
            section.frame.title = "Mouse wheel to zoom. Double-click to toggle Fit and 100%.";
            {
                section.stage = document.createElement("div");
                section.stage.className = "save-config-preview-stage";
                {
                    section.image = document.createElement("img");
                    section.image.alt = "Saved image preview";
                    section.image.draggable = false;
                    section.stage.appendChild(section.image);
                }
                section.frame.appendChild(section.stage);
            }
            section.append(section.heading, section.frame);
        }
        return section;
    }

    static createFooter() {
        const footer = document.createElement("footer");
        footer.className = "app-dialog-footer save-config-footer";
        let status = null;
        let ok = null;
        let cancel = null;
        {
            // Status
            status = document.createElement("span");
            status.className = "save-config-status";

            // Dialog buttons
            const buttons = document.createElement("div");
            {
                ok = document.createElement("button");
                ok.type = "submit";
                ok.textContent = "OK";

                cancel = document.createElement("button");
                cancel.type = "button";
                cancel.textContent = "Cancel";
                buttons.append(ok, cancel);
            }
            footer.append(status, buttons);
        }
        return {element: footer, status, ok, cancel};
    }

    static heading(text) {
        const heading = document.createElement("div");
        heading.className = "save-config-section-heading";
        {
            const label = document.createElement("strong");
            label.textContent = text;

            const line = document.createElement("span");
            heading.append(label, line);
            heading.label = label;
        }
        return heading;
    }
}

SaveImageDialog.activePromise = null;
