import { API_BASE_URL } from "../constants/api";
import { storage } from "../utils/storage";

export type KaraokeErrorSource =
    | "FRONTEND_JS"
    | "FRONTEND_PROMISE"
    | "FRONTEND_BOUNDARY"
    | "FRONTEND_API_5XX";

export interface KaraokeClientErrorPayload {
    source: KaraokeErrorSource;
    errorType: string;
    message: string;
    stackTrace?: string;
    path?: string;
    httpStatus?: number;
    errorId?: string;
    userLabel?: string;
}

const MAX_REPORTS_PER_SESSION = 10;
const DEDUPE_WINDOW_MS = 60_000;
const SENSITIVE_PARAMS = new Set(["token", "session", "sessiontoken", "password", "secret", "key", "auth"]);

let initialized = false;
let sessionReportCount = 0;
const recentFingerprints = new Map<string, number>();

export function _resetKaraokeErrorMonitorForTests(): void {
    initialized = false;
    sessionReportCount = 0;
    recentFingerprints.clear();
}

export function sanitizeKaraokePath(rawPath?: string): string {
    try {
        const base =
            rawPath ||
            (typeof window !== "undefined" ? `${window.location.pathname}${window.location.search}` : "/");
        const url = new URL(base, "https://karaoke.adapt.id.vn");
        const kept = new URLSearchParams();
        url.searchParams.forEach((value, key) => {
            if (!SENSITIVE_PARAMS.has(key.toLowerCase())) {
                kept.append(key, value);
            }
        });
        const qs = kept.toString();
        return (qs ? `${url.pathname}?${qs}` : url.pathname).slice(0, 500);
    } catch {
        return (rawPath || "/").split("?")[0].slice(0, 500);
    }
}

export function sanitizeKaraokeMessage(raw: unknown, maxLen = 1500): string {
    const str = String(raw ?? "")
        .replace(/Bearer\s+[A-Za-z0-9._\-~+/=]+/gi, "Bearer [REDACTED]")
        .trim();
    return str.length <= maxLen ? str : str.slice(0, maxLen);
}

export function isBenignKaraokeNoise(message: string, stack = ""): boolean {
    const m = (message || "").toLowerCase().trim();
    const s = (stack || "").toLowerCase();
    if (!m && !s) return true;
    if (m.includes("resizeobserver loop")) return true;
    if (s.includes("chrome-extension://") || s.includes("moz-extension://") || s.includes("safari-extension://")) {
        return true;
    }
    if (m === "script error." && !s) return true;
    if (m.includes("aborterror") || m.includes("err_canceled")) return true;
    return false;
}

export function reportKaraokeClientError(payload: KaraokeClientErrorPayload): boolean {
    try {
        if (typeof window === "undefined" || typeof fetch !== "function") return false;
        const message = sanitizeKaraokeMessage(payload.message, 1800);
        const stackTrace = payload.stackTrace ? sanitizeKaraokeMessage(payload.stackTrace, 7500) : "";
        const path = sanitizeKaraokePath(payload.path);

        if (path.includes("/api/telemetry/")) return false;
        if (isBenignKaraokeNoise(message, stackTrace)) return false;

        const now = Date.now();
        const fp = `${payload.source}|${payload.errorType}|${path}|${message.slice(0, 120)}`;
        const prevAt = recentFingerprints.get(fp);
        if (prevAt && now - prevAt < DEDUPE_WINDOW_MS) return false;
        if (sessionReportCount >= MAX_REPORTS_PER_SESSION) return false;

        recentFingerprints.set(fp, now);
        sessionReportCount += 1;

        const userLabel = payload.userLabel || storage.getUserName() || undefined;
        const body = JSON.stringify({
            source: payload.source,
            errorType: sanitizeKaraokeMessage(payload.errorType || "ClientError", 180),
            message,
            stackTrace: stackTrace || undefined,
            path,
            httpStatus: payload.httpStatus,
            errorId: payload.errorId ? sanitizeKaraokeMessage(payload.errorId, 32) : undefined,
            userLabel: userLabel ? sanitizeKaraokeMessage(userLabel, 120) : undefined,
        });

        void fetch(`${API_BASE_URL}/api/telemetry/client-errors`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            keepalive: true,
        }).catch(() => undefined);

        return true;
    } catch {
        return false;
    }
}

export function reportKaraokeApiServerError(
    status: number,
    method?: string,
    requestUrl?: string,
    errorId?: string,
    message?: string,
): boolean {
    if (status < 500 || status > 599) return false;
    const cleanUrl = sanitizeKaraokePath(requestUrl || "/");
    if (cleanUrl.includes("/api/telemetry/")) return false;
    const verb = (method || "GET").toUpperCase();
    return reportKaraokeClientError({
        source: "FRONTEND_API_5XX",
        errorType: `HTTP_${status}`,
        message: sanitizeKaraokeMessage(message || `${verb} ${cleanUrl} trả về HTTP ${status}`, 1200),
        path: `${verb} ${cleanUrl}`.slice(0, 500),
        httpStatus: status,
        errorId,
    });
}

export function initKaraokeErrorMonitor(): void {
    if (initialized || typeof window === "undefined") return;
    initialized = true;

    window.addEventListener("error", (event: ErrorEvent) => {
        const err = event.error as Error | undefined;
        const msg = err?.message || event.message || "Unhandled window error";
        const loc = event.filename ? `\n@ ${event.filename}:${event.lineno}:${event.colno}` : "";
        reportKaraokeClientError({
            source: "FRONTEND_JS",
            errorType: err?.name || "WindowError",
            message: msg,
            stackTrace: `${err?.stack || ""}${loc}`,
        });
    });

    window.addEventListener("unhandledrejection", (event: PromiseRejectionEvent) => {
        const reason = event.reason as {
            name?: string;
            message?: string;
            stack?: string;
            code?: string;
            response?: { status?: number };
        } | string | undefined;

        if (reason && typeof reason === "object") {
            if (reason.code === "ERR_CANCELED") return;
            if (typeof reason.response?.status === "number") return;
        }

        const errorType =
            reason && typeof reason === "object" && reason.name ? reason.name : "UnhandledPromiseRejection";
        const message =
            reason && typeof reason === "object"
                ? reason.message || String(reason)
                : String(reason ?? "Unhandled Promise Rejection");
        const stackTrace = reason && typeof reason === "object" ? reason.stack || "" : "";

        reportKaraokeClientError({
            source: "FRONTEND_PROMISE",
            errorType,
            message,
            stackTrace,
        });
    });
}
