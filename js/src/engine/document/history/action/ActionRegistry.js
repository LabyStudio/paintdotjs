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

class ActionRegistry {

    static {
        this.actions = new Map();
        this.storageKey = "paintdotjs.shortcuts.v1";
        this.shortcutOverrides = {};
        this.listeners = new Set();
        this.lastToolSwitchAt = 0;
    }

    static initialize() {
        this.loadOverrides();

        // File
        this.register(new NewFileAction());
        this.register(new OpenFileAction());
        this.register(new SaveFileAction());
        this.register(new SaveFileAction(true));
        this.register(new SaveAllFilesAction());
        this.register(new PrintFileAction());
        this.register(new CloseFileAction());

        // Edit
        this.register(new HistoryUndoAction());
        this.register(new HistoryRedoAction());
        this.register(new EraseSelectionAction());
        this.register(new FillSelectionAction());
        this.register(new FillSelectionAction(true));
        this.register(new InvertSelectionAction());
        this.register(new SelectAllAction());
        this.register(new DeselectAction());
        this.register(new CopyAction());
        this.register(new CutAction());
        this.register(new CopyAction(true));
        this.register(new PasteAction());
        this.register(new PasteInToNewLayerAction());
        this.register(new PasteInToNewImageAction());
        this.register(new CopySelectionOutlineAction());
        this.register(new PasteSelectionOutlineAction());

        // View. These match Paint.NET 5's command behavior and shortcuts.
        this.register(new ZoomInAction());
        this.register(new ZoomOutAction());
        this.register(new ZoomToWindowAction());
        this.register(new ZoomToSelectionAction());
        this.register(new ActualSizeAction());
        this.register(new ToggleGridAction());
        this.register(new ToggleRulersAction());
        for (const unit of MeasurementUnitAction.UNITS) {
            this.register(new MeasurementUnitAction(unit));
        }

        // Image
        this.register(new CropToSelectionAction());
        this.register(new ResizeImageAction());
        this.register(new CanvasSizeAction());
        for (const transformType of Object.keys(TransformImageAction.SHORTCUTS)) {
            this.register(new TransformImageAction(transformType));
        }
        this.register(new FlattenImageAction());

        const adjustmentShortcuts = {
            autoLevel: "Ctrl+Shift+L",
            desaturateEffect: "Ctrl+Shift+G",
            invertColorsEffect: "Ctrl+Shift+I"
        };
        for (const definition of Object.values(BitmapEffectEngine.DEFINITIONS)) {
            this.register(new BitmapEffectAction(definition, adjustmentShortcuts[definition.id] || null));
        }
        for (const definition of Object.values(BitmapEffectEngine.EFFECTS)) {
            definition.actionId = "menu.effects." + definition.id;
            this.register(new BitmapEffectAction(definition));
        }
        for (const definition of PluginManager.getEffectDefinitions()) {
            this.register(new BitmapEffectAction(definition));
        }
        this.register(new RepeatEffectAction());
        this.register(new BitmapEffectAction(BitmapEffectEngine.ROTATE_ZOOM));

        // Tools are actions too. Their order is significant because Paint.NET
        // cycles tools which share S, M, or O in this order.
        for (const toolType of ToolType.VALUES) {
            this.register(new ToolAction(toolType));
        }
        // Paint.NET's tool hotkeys (ToolConfigStripHotKey).
        for (const delta of [-1, 1, -5, 5]) {
            this.register(new BrushSizeAction(delta));
        }
        this.register(new SwapUserColorsAction());
        this.register(new ToggleWhichUserColorAction());
        for (const id of Object.keys(CycleToolOptionAction.DEFINITIONS)) {
            this.register(new CycleToolOptionAction(id));
        }

        // Layer
        this.register(new AddNewLayerAction());
        this.register(new DeleteLayerAction());
        this.register(new DuplicateLayerAction());
        this.register(new MergeLayerDownAction());
        this.register(new LayerPropertiesAction());
        this.register(new ToggleLayerVisibilityAction());

        this.register(new MoveLayerToTopAction());
        this.register(new MoveActiveLayerUpAction());
        this.register(new MoveActiveLayerDownAction());
        this.register(new MoveLayerToBottomAction());

        this.register(new ImportLayerFromFileAction());
        for (const id of Object.keys(GoToLayerAction.DEFINITIONS)) {
            this.register(new GoToLayerAction(id));
        }
        for (const transformType of TransformLayerAction.TYPES) {
            this.register(new TransformLayerAction(transformType));
        }

        this.initialized = true;
    }

    static register(action) {
        if (Object.prototype.hasOwnProperty.call(this.shortcutOverrides, action.getActionId())) {
            action.setShortcutKey(this.shortcutOverrides[action.getActionId()]);
        }
        this.actions.set(action.getActionId(), action);
        this.notifyChanged(action);
        return action;
    }

    static unregister(actionId) {
        const action = this.actions.get(actionId);
        if (action === undefined) {
            return false;
        }
        this.actions.delete(actionId);
        delete this.shortcutOverrides[actionId];
        this.saveOverrides();
        this.notifyChanged(action);
        return true;
    }

    static registerCallback(actionId, callback, displayName, executable = null, shortcutKeyCombo = null) {
        // Callback-backed UI entries may be registered while panels are being
        // built, after the core registry has finished initializing. Inspect the
        // map directly here; get() intentionally reports genuinely missing
        // actions to callers once initialization is complete.
        const existing = this.actions.get(actionId);
        if (existing !== undefined) {
            return existing;
        }
        const defaultShortcut = shortcutKeyCombo === null
            ? this.getBuiltInDefaultShortcut(actionId)
            : shortcutKeyCombo;
        return this.register(new CallbackAction(
            actionId,
            callback,
            displayName,
            executable,
            defaultShortcut
        ));
    }

    static get(actionId) {
        let action = this.actions.get(actionId);
        return action !== undefined ? action : null;
    }

    static getActions() {
        return this.actions;
    }

    static getActionList() {
        return Array.from(this.actions.values());
    }

    static dispatch(event) {
        const matches = Array.from(this.actions.values()).filter(action =>
            action.matchesShortcutEvent(event) && action.runIsActionExecutable()
        );
        const regularAction = matches.find(action => !(action instanceof ToolAction));
        if (regularAction !== undefined) {
            regularAction.runPerformAction();
            return true;
        }

        const toolActions = matches.filter(action => action instanceof ToolAction);
        if (toolActions.length > 0) {
            this.dispatchToolActions(toolActions, event.shiftKey);
            return true;
        }
        return false;
    }

    static dispatchToolActions(actions, reverse) {
        const activeIndex = actions.findIndex(action => action.isActive());
        const now = Date.now();
        // v5 starts a new chord at the first matching tool after two seconds.
        // Only quick repeated presses continue from the currently active tool.
        if (activeIndex === -1 || now - this.lastToolSwitchAt > 2000) {
            const ordered = reverse ? Array.from(actions).reverse() : actions;
            const action = ordered.find(candidate =>
                !candidate.isActive() || !candidate.shouldSkipIfActive()
            );
            if (action !== undefined) {
                action.runPerformAction();
                this.lastToolSwitchAt = now;
            }
            return;
        }
        for (let offset = 1; offset <= actions.length; ++offset) {
            const delta = reverse ? -offset : offset;
            const index = (activeIndex + delta + actions.length) % actions.length;
            const action = actions[index];
            if (!action.isActive() || !action.shouldSkipIfActive()) {
                action.runPerformAction();
                this.lastToolSwitchAt = now;
                return;
            }
        }
    }

    static setShortcut(actionId, shortcutKey) {
        const action = this.get(actionId);
        if (action === null) {
            return null;
        }
        const shortcut = shortcutKey instanceof ShortcutKey
            ? shortcutKey
            : ShortcutKey.fromCombo(shortcutKey);

        let replacedAction = null;
        if (!shortcut.isEmpty()) {
            for (const candidate of this.actions.values()) {
                if (candidate !== action && candidate.getShortcutKey().equals(shortcut)) {
                    // Paint.NET deliberately groups tools under the same key
                    // and cycles them. Preserve that behavior for custom tool
                    // bindings as well.
                    if (candidate instanceof ToolAction && action instanceof ToolAction) {
                        continue;
                    }
                    candidate.setShortcutKey(null);
                    this.shortcutOverrides[candidate.getActionId()] = null;
                    if (replacedAction === null) {
                        replacedAction = candidate;
                    }
                    this.notifyChanged(candidate);
                }
            }
        }

        action.setShortcutKey(shortcut);
        if (action.getShortcutKey().equals(action.getDefaultShortcutKey())) {
            delete this.shortcutOverrides[actionId];
        } else {
            this.shortcutOverrides[actionId] = action.getShortcutKey().toString();
        }
        this.saveOverrides();
        this.notifyChanged(action);
        return replacedAction;
    }

    static resetShortcut(actionId) {
        const action = this.get(actionId);
        if (action === null) {
            return;
        }
        this.setShortcut(actionId, action.getDefaultShortcutKey());
    }

    static resetAllShortcuts() {
        this.shortcutOverrides = {};
        for (const action of this.actions.values()) {
            action.resetShortcutKey();
        }
        this.saveOverrides();
        this.notifyChanged(null);
    }

    static addChangedListener(listener) {
        this.listeners.add(listener);
    }

    static removeChangedListener(listener) {
        this.listeners.delete(listener);
    }

    static notifyChanged(action) {
        for (const listener of this.listeners) {
            listener(action);
        }
        if (typeof window.app !== "undefined" && window.app !== null) {
            window.app.fire("app:shortcut_changed", action);
        }
    }

    static loadOverrides() {
        try {
            const saved = window.localStorage.getItem(this.storageKey);
            this.shortcutOverrides = saved === null ? {} : JSON.parse(saved);
        } catch (error) {
            this.shortcutOverrides = {};
        }
    }

    static saveOverrides() {
        try {
            window.localStorage.setItem(this.storageKey, JSON.stringify(this.shortcutOverrides));
        } catch (error) {
            // Keep the current session's bindings when storage is unavailable.
        }
    }

    static getBuiltInDefaultShortcut(actionId) {
        const defaults = {
            "menu.settings": "Alt+X",
            "menu.help.helpTopics": "F1",
            "menu.window.tools": "F5",
            "menu.window.history": "F6",
            "menu.window.layers": "F7",
            "menu.window.colors": "F8"
        };
        return defaults[actionId] || null;
    }
}
