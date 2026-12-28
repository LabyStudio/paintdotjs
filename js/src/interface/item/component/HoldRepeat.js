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

// Repeats a step while a button is held, like the spin buttons of Paint.NET's
// number fields: one step on press, more steps after a short delay, and
// faster steps the longer the button stays pressed. Works with mouse, pen and
// touch; a long press does not scroll, select text or open the context menu.
class HoldRepeat {

    /**
     * @param {HTMLButtonElement} button
     * @param {function(): (boolean|void)} step Performs one step. Returning
     *     false (for example at the minimum or maximum) stops the repetition.
     * @param {function(PointerEvent): void} [onPress] Called when a press starts.
     */
    static attach(button, step, onPress = null) {
        let delayTimer = null;
        let repeatTimer = null;
        let repeats = 0;

        const stop = () => {
            if (delayTimer !== null) {
                clearTimeout(delayTimer);
            }
            if (repeatTimer !== null) {
                clearTimeout(repeatTimer);
            }
            delayTimer = null;
            repeatTimer = null;
            repeats = 0;
        };
        const scheduleRepeat = () => {
            const interval = repeats < HoldRepeat.ACCELERATE_AFTER
                ? HoldRepeat.INTERVAL : HoldRepeat.FAST_INTERVAL;
            repeatTimer = setTimeout(() => {
                repeatTimer = null;
                repeats++;
                // A button removed while held, for example by a tool switch,
                // never receives the release.
                if (!button.isConnected || step() === false) {
                    stop();
                } else {
                    scheduleRepeat();
                }
            }, interval);
        };

        button.classList.add("hold-repeat");
        button.addEventListener("pointerdown", event => {
            if (event.button !== 0 || button.disabled) {
                return;
            }
            event.preventDefault();
            stop();
            button.setPointerCapture(event.pointerId);
            if (onPress !== null) {
                onPress(event);
            }
            if (step() === false) {
                return;
            }
            delayTimer = setTimeout(() => {
                delayTimer = null;
                scheduleRepeat();
            }, HoldRepeat.DELAY);
        });
        button.addEventListener("pointerup", stop);
        button.addEventListener("pointercancel", stop);
        button.addEventListener("lostpointercapture", stop);
        button.addEventListener("click", event => {
            event.preventDefault();
            // Pointer presses already stepped; keyboard activation (Enter or
            // Space) reports detail 0 and steps once.
            if (event.detail === 0) {
                step();
            }
        });
        button.addEventListener("contextmenu", event => event.preventDefault());
    }
}

HoldRepeat.DELAY = 400;
HoldRepeat.INTERVAL = 65;
HoldRepeat.ACCELERATE_AFTER = 10;
HoldRepeat.FAST_INTERVAL = 30;
