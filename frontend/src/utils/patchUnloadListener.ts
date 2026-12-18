/**
 * Intercepts legacy `unload` event listeners (such as the one registered at module
 * import time by `sockjs-client/lib/utils/event.js`) and transparently maps them
 * to `pagehide` so Chromium does not emit `Permissions policy violation: unload`.
 */
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    const win = window as Window & { __kbUnloadPatched?: boolean };
    if (!win.__kbUnloadPatched) {
        win.__kbUnloadPatched = true;
        const originalAdd = window.addEventListener.bind(window);
        const originalRemove = window.removeEventListener.bind(window);

        window.addEventListener = function (
            type: string,
            listener: EventListenerOrEventListenerObject | null,
            options?: boolean | AddEventListenerOptions,
        ) {
            if (!listener) return;
            return originalAdd(type === "unload" ? "pagehide" : type, listener, options);
        } as typeof window.addEventListener;

        window.removeEventListener = function (
            type: string,
            listener: EventListenerOrEventListenerObject | null,
            options?: boolean | EventListenerOptions,
        ) {
            if (!listener) return;
            return originalRemove(type === "unload" ? "pagehide" : type, listener, options);
        } as typeof window.removeEventListener;
    }
}
