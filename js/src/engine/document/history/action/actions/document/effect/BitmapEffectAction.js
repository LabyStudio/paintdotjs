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

class BitmapEffectAction extends DocumentWorkspaceAction {

    static rememberedValues = new Map();
    static lastEffect = null;

    constructor(definition, shortcut = null) {
        super(
            definition.actionId || "adjustment." + definition.id,
            definition.displayName ? null : (definition.translationKey || definition.id + ".name"),
            null,
            shortcut
        );
        this.definition = definition;
    }

    getDisplayName() {
        return this.definition.displayName || super.getDisplayName();
    }

    static cloneValues(values) {
        if (values === null || values === undefined) {
            return values;
        }
        if (typeof structuredClone === "function") {
            return structuredClone(values);
        }
        return JSON.parse(JSON.stringify(values));
    }

    static getRememberedValues(definition) {
        const values = this.rememberedValues.get(definition.id);
        return values === undefined ? null : this.cloneValues(values);
    }

    static getLastEffect() {
        if (this.lastEffect === null) {
            return null;
        }
        return {
            definition: this.lastEffect.definition,
            values: this.cloneValues(this.lastEffect.values)
        };
    }

    static repeatLast(documentWorkspace) {
        const last = this.getLastEffect();
        if (last === null) {
            return null;
        }
        return new BitmapEffectAction(last.definition)
            .performAction(documentWorkspace, last.values);
    }

    static forgetDefinition(definition) {
        this.rememberedValues.delete(definition.id);
        if (this.lastEffect?.definition === definition) {
            this.lastEffect = null;
        }
    }

    getEffectName() {
        return this.definition.displayName
            || i18n(this.definition.translationKey || this.definition.id + ".name");
    }

    getEffectIconPath() {
        return BitmapEffectAction.getIconSource(this.definition);
    }

    static getIconSource(definition) {
        return definition.icon.startsWith("data:image/png;base64,")
            ? definition.icon
            : "assets/icons/" + definition.icon;
    }

    async performAction(documentWorkspace, repeatedValues = undefined) {
        const layer = documentWorkspace.getActiveLayer();
        if (!(layer instanceof BitmapLayer)) {
            return null;
        }

        const app = documentWorkspace.getApp();
        const layerIndex = documentWorkspace.getActiveLayerIndex();
        const surface = layer.getSurface();
        const source = CanvasReader.getImageData(
            surface.context, 0, 0, surface.getWidth(), surface.getHeight());
        // The selection cannot change while the modal effect dialog is open.
        // Rasterize it once instead of rebuilding a full-size canvas mask for
        // every slider preview. A full-canvas selection collapses to null.
        const selectionMask = BitmapEffectEngine.createSelectionMask(
            surface.getWidth(), surface.getHeight(), documentWorkspace.getSelection());
        const memento = new BitmapHistoryMemento(
            this.getEffectName(),
            this.getEffectIconPath(),
            documentWorkspace,
            layerIndex
        );
        const present = pixels => {
            surface.context.putImageData(pixels, 0, 0);
            layer.invalidate();
        };
        const render = values => BitmapEffectEngine.apply(
                source, surface.getWidth(), surface.getHeight(), this.definition, values,
                selectionMask
            );

        // Some neighborhood effects remain expensive on large images even after
        // their CPU algorithms are optimized. Run them outside the main thread
        // so window movement, cancellation, and slider input remain responsive.
        // Each new preview terminates stale work.
        const useWorker = (["oilPaintingEffect", "bokehEffect"].includes(this.definition.id)
                || this.definition.workerPlugin !== undefined)
            && typeof Worker !== "undefined" && typeof Blob !== "undefined";
        let workerUrl = null;
        let workerJob = null;
        const setWorkerBusy = busy => {
            document.documentElement.classList.toggle("effect-rendering", busy);
        };
        const getWorkerUrl = () => {
            if (workerUrl !== null) {
                return workerUrl;
            }
            const workerSource = `
                self.Utility = {
                    clamp: (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))
                };
                const BitmapEffectEngine = ${BitmapEffectEngine.toString()};
                ${this.definition.workerPlugin ? `
                self.window = self;
                const PluginPixels = ${PluginPixels.toString()};
                const PluginFileTypes = ${PluginFileTypes.toString()};
                const PluginManager = ${PluginManager.toString()};
                PluginManager.installPublicApi();
                PluginManager.registrationTarget = [];
                PluginManager.registrationMetadata = ${JSON.stringify(this.definition.workerPlugin?.manifest || null)};
                (function() { ${this.definition.workerPlugin.source}\n })();
                if (PluginManager.registrationTarget.length !== 1) {
                    throw new Error('Worker plugins must register exactly once.');
                }
                const plugin = PluginManager.normalizePlugin(PluginManager.registrationTarget[0]);
                const pluginDefinition = plugin.effects.find(effect => effect.id ===
                    ${JSON.stringify(this.definition.workerPlugin.effectId)}).definition;
                ` : ""}
                self.onmessage = event => {
                    const message = event.data;
                    const input = new ImageData(
                        new Uint8ClampedArray(message.sourceBuffer), message.width, message.height);
                    let definition = BitmapEffectEngine.EFFECTS[message.effectId]
                        || BitmapEffectEngine.DEFINITIONS[message.effectId];
                    const selection = message.selectionBuffer === null
                        ? null : new Uint8Array(message.selectionBuffer);
                    if (typeof pluginDefinition !== 'undefined') {
                        definition = pluginDefinition;
                    }
                    const result = BitmapEffectEngine.apply(
                        input, message.width, message.height, definition, message.values, selection);
                    self.postMessage(result.data.buffer, [result.data.buffer]);
                };
            `;
            workerUrl = URL.createObjectURL(new Blob([workerSource], {type: "text/javascript"}));
            return workerUrl;
        };
        const cancelWorker = () => {
            setWorkerBusy(false);
            if (workerJob === null) {
                return;
            }
            const job = workerJob;
            workerJob = null;
            job.worker.terminate();
            job.resolve(null);
        };
        const renderInWorker = values => {
            cancelWorker();
            return new Promise((resolve, reject) => {
                const worker = new Worker(getWorkerUrl());
                const job = {worker, resolve, reject};
                workerJob = job;
                setWorkerBusy(true);
                worker.onmessage = event => {
                    if (workerJob !== job) {
                        return;
                    }
                    workerJob = null;
                    worker.terminate();
                    setWorkerBusy(false);
                    resolve(new ImageData(
                        new Uint8ClampedArray(event.data), surface.getWidth(), surface.getHeight()));
                };
                worker.onerror = event => {
                    if (workerJob !== job) {
                        return;
                    }
                    workerJob = null;
                    worker.terminate();
                    setWorkerBusy(false);
                    reject(event.error || new Error(event.message || "Effect worker failed"));
                };
                const sourceData = new Uint8ClampedArray(source.data);
                const selectionData = selectionMask === null ? null : new Uint8Array(selectionMask);
                const transfers = [sourceData.buffer];
                if (selectionData !== null) {
                    transfers.push(selectionData.buffer);
                }
                try {
                    worker.postMessage({
                        sourceBuffer: sourceData.buffer,
                        selectionBuffer: selectionData === null ? null : selectionData.buffer,
                        width: surface.getWidth(),
                        height: surface.getHeight(),
                        effectId: this.definition.id,
                        values
                    }, transfers);
                } catch (error) {
                    workerJob = null;
                    worker.terminate();
                    setWorkerBusy(false);
                    reject(error);
                }
            });
        };
        const preview = values => {
            if (values === null) {
                cancelWorker();
                present(source);
                return null;
            }
            if (!useWorker) {
                present(render(values));
                return null;
            }
            return renderInWorker(values).then(pixels => {
                if (pixels !== null) {
                    present(pixels);
                }
            });
        };

        const remembered = BitmapEffectAction.getRememberedValues(this.definition);
        const defaultValues = remembered || BitmapEffectEngine.defaults(this.definition);
        let values;
        if (repeatedValues !== undefined) {
            values = BitmapEffectAction.cloneValues(repeatedValues);
        } else if (typeof this.definition.configure === "function") {
            try {
                values = await this.definition.configure({
                    title: this.definition.dialogTitle || this.getEffectName(),
                    icon: this.getEffectIconPath(),
                    source: new Uint8ClampedArray(source.data),
                    width: surface.getWidth(),
                    height: surface.getHeight(),
                    selection: selectionMask === null ? null : new Uint8Array(selectionMask),
                    selectionBounds: PluginPixels.selectionBounds(
                        selectionMask, surface.getWidth(), surface.getHeight()),
                    values: BitmapEffectAction.cloneValues(defaultValues),
                    preview: previewValues => preview(BitmapEffectAction.cloneValues(previewValues)),
                    showOriginal: () => preview(null)
                });
            } catch (error) {
                cancelWorker();
                present(source);
                throw error;
            }
        } else if (this.definition.controls.length === 0) {
            values = {};
        } else {
            values = await EffectConfigDialog.open({
                title: this.definition.dialogTitle || this.getEffectName(),
                icon: this.getEffectIconPath(),
                layout: this.definition.dialog,
                controls: this.definition.controls,
                values: defaultValues,
                source,
                onPreview: preview
            });
        }
        if (values === null) {
            cancelWorker();
            present(source);
            if (workerUrl !== null) {
                URL.revokeObjectURL(workerUrl);
            }
            return null;
        }
        if (repeatedValues === undefined) {
            BitmapEffectAction.rememberedValues.set(
                this.definition.id, BitmapEffectAction.cloneValues(values));
        }
        cancelWorker();
        if (useWorker) {
            try {
                const pixels = await renderInWorker(values);
                if (pixels !== null) {
                    present(pixels);
                }
            } catch (error) {
                // Worker creation can be blocked by an unusually strict host
                // policy. Preserve functionality with the optimized sync path.
                console.error("Effect worker failed; using the main thread", error);
                present(render(values));
            }
        } else {
            present(render(values));
        }
        cancelWorker();
        if (workerUrl !== null) {
            URL.revokeObjectURL(workerUrl);
        }
        this.rememberSuccessfulEffect(app, values);
        return memento;
    }

    rememberSuccessfulEffect(app, values) {
        if (BitmapEffectEngine.EFFECTS[this.definition.id] === this.definition
            || (this.definition.pluginId !== undefined && this.definition.menu !== "Adjustments")) {
            BitmapEffectAction.lastEffect = {
                definition: this.definition,
                values: BitmapEffectAction.cloneValues(values)
            };
        }
        app.fire("document:effect_applied", this.definition.id);
    }

    isActionExecutable(documentWorkspace) {
        return documentWorkspace.getActiveLayer() instanceof BitmapLayer;
    }
}
