import { useEffect, useRef } from "react";

const FOCUSABLE_SELECTOR = [
    "a[href]",
    "area[href]",
    "button:not([disabled]):not([tabindex='-1'])",
    "input:not([disabled]):not([type='hidden']):not([tabindex='-1'])",
    "select:not([disabled]):not([tabindex='-1'])",
    "textarea:not([disabled]):not([tabindex='-1'])",
    "[tabindex]:not([tabindex='-1'])",
].join(", ");

const modalStack: symbol[] = [];
let savedBodyOverflow: string | null = null;
let savedHtmlOverflow: string | null = null;
let bodyScrollLocked = false;

function syncRootInert(): void {
    if (typeof document === "undefined") return;
    const active = modalStack.length > 0;

    if (active && !bodyScrollLocked) {
        savedBodyOverflow = document.body.style.overflow;
        savedHtmlOverflow = document.documentElement.style.overflow;
        document.body.style.overflow = "hidden";
        document.documentElement.style.overflow = "hidden";
        bodyScrollLocked = true;
    } else if (!active && bodyScrollLocked) {
        document.body.style.overflow = savedBodyOverflow ?? "";
        document.documentElement.style.overflow = savedHtmlOverflow ?? "";
        savedBodyOverflow = null;
        savedHtmlOverflow = null;
        bodyScrollLocked = false;
    }

    const root = document.getElementById("root") as (HTMLElement & { inert?: boolean }) | null;
    if (!root) return;
    if ("inert" in root) {
        root.inert = active;
    }
    if (active) {
        root.setAttribute("inert", "");
        root.setAttribute("aria-hidden", "true");
    } else {
        root.removeAttribute("inert");
        root.removeAttribute("aria-hidden");
    }
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => !el.hasAttribute("disabled") && el.getAttribute("aria-hidden") !== "true",
    );
}

interface UseAccessibleModalOptions {
    open: boolean;
    onClose?: () => void;
}

/**
 * Provides WCAG-compliant modal focus management:
 * - Saves trigger focus on open and restores it on close
 * - Marks `#root` inert while any modal is open (nested-safe stack)
 * - Moves initial focus into the dialog (`[autofocus]` or first focusable)
 * - Traps `Tab` / `Shift+Tab` inside the topmost dialog
 * - Closes the topmost dialog on `Escape` when `onClose` is provided
 */
export function useAccessibleModal<T extends HTMLElement>({ open, onClose }: UseAccessibleModalOptions) {
    const containerRef = useRef<T | null>(null);
    const onCloseRef = useRef(onClose);
    useEffect(() => {
        onCloseRef.current = onClose;
    });

    useEffect(() => {
        if (!open || typeof document === "undefined") return;

        const token = Symbol("modal");
        const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        modalStack.push(token);
        syncRootInert();

        const focusInitial = () => {
            const container = containerRef.current;
            if (!container) return;
            // Respect already-focused child (e.g. React autoFocus)
            if (document.activeElement && container.contains(document.activeElement)) {
                return;
            }
            const autoFocusEl = container.querySelector<HTMLElement>("[autofocus]");
            if (autoFocusEl && !autoFocusEl.hasAttribute("disabled")) {
                autoFocusEl.focus();
                return;
            }
            const focusables = getFocusableElements(container);
            if (focusables.length > 0) {
                focusables[0].focus();
            } else {
                container.focus();
            }
        };

        const rafId = window.requestAnimationFrame(focusInitial);

        const handleKeyDown = (event: KeyboardEvent) => {
            if (modalStack[modalStack.length - 1] !== token) return;

            if (event.key === "Escape") {
                if (onCloseRef.current) {
                    event.preventDefault();
                    onCloseRef.current();
                }
                return;
            }

            if (event.key === "Tab") {
                const container = containerRef.current;
                if (!container) return;
                const focusables = getFocusableElements(container);
                if (focusables.length === 0) {
                    event.preventDefault();
                    container.focus();
                    return;
                }
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                const current = document.activeElement;

                if (event.shiftKey) {
                    if (current === first || !container.contains(current)) {
                        event.preventDefault();
                        last.focus();
                    }
                } else {
                    if (current === last || !container.contains(current)) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            }
        };

        window.addEventListener("keydown", handleKeyDown);

        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener("keydown", handleKeyDown);
            const idx = modalStack.lastIndexOf(token);
            if (idx !== -1) {
                modalStack.splice(idx, 1);
            }
            syncRootInert();
            if (previouslyFocused && previouslyFocused.isConnected) {
                window.requestAnimationFrame(() => {
                    try {
                        previouslyFocused.focus();
                    } catch {
                        // Ignore focus errors if element became unfocusable.
                    }
                });
            }
        };
    }, [open]);

    return containerRef;
}
