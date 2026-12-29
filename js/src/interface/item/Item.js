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

class Item extends UIElement {

    constructor(id, pressable = null) {
        super(id);
        this.pressable = pressable;
        this.enabled = this.isImplemented();
        this.active = false;
        this.element = null;
        this.classNames = [];
    }

    initialize(parent) {
        super.initialize(parent);
        this.element = this.buildElement();

        if (!this.isImplemented()) {
            this.element.setAttribute("title", "Not implemented");
        }

        // Set id
        if (this.id !== null) {
            this.element.id = this.id
        }

        // Update enabled state on element
        this.setEnabled(this.enabled);
        this.setEnabledFromActionExecutable(); // Optional if available

        // Add class names
        for (let className of this.classNames) {
            this.element.classList.add(className);
        }
        this.setActive(this.active);

        this.element.onclick = event => {
            this.onPress(event);

            if (!this.isClickable()) {
                event.stopPropagation();
            }
        }
    }

    postInitialize() {

    }

    reinitialize() {
        if (this.element === null || this.element.parentElement === null) {
            return;
        }

        let parent = this.element.parentElement;
        let previousElement = this.element;
        this.initialize(this.parent);
        parent.replaceChild(this.element, previousElement);
        this.postInitialize();
    }

    setEnabled(enabled) {
        this.enabled = enabled;

        if (this.isInitialized()) {
            if (enabled) {
                this.element.removeAttribute("disabled");
            } else {
                this.element.setAttribute("disabled", "")
            }
        }
    }

    setActive(active) {
        this.active = !!active;
        if (this.isInitialized()) {
            this.element.toggleAttribute("active", this.active);
        }
    }

    isActive() {
        return this.active;
    }

    appendTo(element, parent) {
        // Initialize
        this.initialize(parent);

        // Append and post initialize
        element.appendChild(this.element);
    }

    shouldPress(event) {
        return true;
    }

    onPress(event) {
        if (this.pressable !== null) {
            this.pressable();
        }
    }

    setPressable(pressable) {
        this.pressable = pressable;
    }

    isImplemented() {
        return !this.isClickable() || this.pressable !== null;
    }

    isEnabled() {
        return this.enabled;
    }

    getElement() {
        return this.element;
    }

    buildElement() {
        throw new Error("Building element is not implemented for " + this.constructor.name);
    }

    isClickable() {
        return true;
    }

    updateParent(parent) {
        this.parent = parent;
    }

    setClassName(className, enabled) {
        if (enabled) {
            this.addClassName(className);
        } else {
            this.removeClass(className);
        }
    }

    isInitialized() {
        return this.element !== null
    }

    addClassName(className) {
        if (!this.classNames.includes(className)) {
            this.classNames.push(className);
        }

        if (this.isInitialized()) {
            this.element.classList.add(className);
        }
    }

    removeClass(className) {
        this.classNames = this.classNames.filter(c => c !== className);

        if (this.isInitialized()) {
            this.element.classList.remove(className);
        }
    }

    setId(id) {
        this.id = id;

        if (this.isInitialized()) {
            this.element.id = id;
        }
    }

    setEnabledFromActionExecutable() {
        let command = this.getAsAction();
        if (command !== null) {
            this.setEnabled(command.runIsActionExecutable());
        }
    }

    registerMouseEventsCombined(element, onMouseEvent) {
        this.registerMouseEvents(element, onMouseEvent, onMouseEvent, onMouseEvent);
    }

    registerMouseEvents(element, onMouseDown, onMouseMove, onMouseUp) {
        let activePointerId = null;
        element.style.touchAction = "none";

        element.onpointerdown = event => {
            if (activePointerId !== null) {
                return;
            }
            activePointerId = event.pointerId;
            event.preventDefault();
            onMouseDown(event.clientX, event.clientY, event.button);

            element.setPointerCapture?.(event.pointerId);
        };
        element.onpointermove = event => {
            if (event.pointerId !== activePointerId) {
                return;
            }
            // The release can get lost, for example when macOS switches focus
            // or a window mid-drag. Without this check every later hover over
            // the element would keep dragging (a color wheel kept following
            // the mouse after it was released).
            if (event.buttons === 0) {
                activePointerId = null;
                return;
            }
            event.preventDefault();
            onMouseMove(event.clientX, event.clientY, event.button);
        };
        element.onpointerup = event => {
            if (event.pointerId !== activePointerId) {
                return;
            }
            event.preventDefault();
            activePointerId = null;
            element.releasePointerCapture?.(event.pointerId);
            onMouseUp(event.clientX, event.clientY, event.button);
        };
        element.onpointercancel = event => {
            if (event.pointerId === activePointerId) {
                activePointerId = null;
            }
        };
        element.onlostpointercapture = event => {
            if (event.pointerId === activePointerId) {
                activePointerId = null;
            }
        };
    }
}
