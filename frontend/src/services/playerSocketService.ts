import SockJS from "sockjs-client";
import Stomp from "stompjs";
import { WS_ENDPOINT } from "../constants/api";
import type { PlayerNotificationEvent } from "../types/player";

interface StompFrame {
    body: string;
    headers?: Record<string, string>;
}

let client: Stomp.Client | null = null;
let sub: Stomp.Subscription | null = null;
let reconnectTimer: number | null = null;
let manualClose = false;
let activePlayerId = "";
let activeToken = "";
let onEventCallback: ((event: PlayerNotificationEvent) => void) | null = null;

function clearTimer() {
    if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }
}

function open() {
    if (!activePlayerId || !activeToken || manualClose) return;
    try {
        const socket = new SockJS(WS_ENDPOINT);
        const stomp = Stomp.over(socket);
        stomp.debug = () => {};
        client = stomp;
        stomp.connect(
            { playerToken: activeToken },
            () => {
                if (client !== stomp) return;
                sub = stomp.subscribe(`/topic/player/${activePlayerId}`, (frame: StompFrame) => {
                    try {
                        const evt = JSON.parse(frame.body) as PlayerNotificationEvent;
                        if (evt && typeof evt.type === "string") {
                            onEventCallback?.(evt);
                        }
                    } catch {
                        // Ignore malformed notification frame.
                    }
                });
            },
            (err: string | StompFrame) => {
                if (client !== stomp) return;
                sub = null;
                const reason = typeof err === "string" ? err : err?.headers?.message || err?.body || "";
                if (reason.includes("SESSION_INVALID")) {
                    playerSocketService.disconnect();
                    return;
                }
                if (!manualClose && reconnectTimer === null) {
                    reconnectTimer = window.setTimeout(() => {
                        reconnectTimer = null;
                        open();
                    }, 5000);
                }
            }
        );
    } catch {
        // Ignore socket bootstrap failures in test/offline environments.
    }
}

export const playerSocketService = {
    connect: (playerId: string, token: string, onEvent: (event: PlayerNotificationEvent) => void) => {
        if (activePlayerId === playerId && activeToken === token && client?.connected) {
            onEventCallback = onEvent;
            return;
        }
        playerSocketService.disconnect();
        manualClose = false;
        activePlayerId = playerId;
        activeToken = token;
        onEventCallback = onEvent;
        open();
    },

    disconnect: () => {
        manualClose = true;
        clearTimer();
        activePlayerId = "";
        activeToken = "";
        onEventCallback = null;
        const oldSub = sub;
        const oldClient = client;
        sub = null;
        client = null;
        if (oldSub) {
            try {
                oldSub.unsubscribe();
            } catch {
                // ignore
            }
        }
        if (oldClient) {
            try {
                oldClient.disconnect(() => {});
            } catch {
                // ignore
            }
        }
    },
};
