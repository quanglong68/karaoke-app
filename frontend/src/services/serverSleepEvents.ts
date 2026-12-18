import type { AxiosInstance } from "axios";
import { reportKaraokeApiServerError } from "./errorMonitor";

const SLEEP_EVENT = "karaoke:server-sleep";

export interface ServerSleepDetail {
    sleeping: boolean;
}

export function notifyServerSleep(sleeping: boolean): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent<ServerSleepDetail>(SLEEP_EVENT, { detail: { sleeping } }));
}

export function subscribeServerSleep(listener: (sleeping: boolean) => void): () => void {
    if (typeof window === "undefined") return () => undefined;
    const handler = (event: Event) => {
        const custom = event as CustomEvent<ServerSleepDetail>;
        listener(Boolean(custom.detail?.sleeping));
    };
    window.addEventListener(SLEEP_EVENT, handler);
    return () => window.removeEventListener(SLEEP_EVENT, handler);
}

export function attachSleepDetection(client: AxiosInstance): AxiosInstance {
    client.interceptors.response.use(
        (response) => {
            notifyServerSleep(false);
            return response;
        },
        (error: unknown) => {
            const axiosLike = error as {
                isAxiosError?: boolean;
                config?: { method?: string; url?: string };
                response?: { status?: number; data?: { errorId?: string; message?: string } };
            } | null;
            const status = axiosLike?.response?.status;
            if (typeof status === "number" && status >= 500) {
                reportKaraokeApiServerError(
                    status,
                    axiosLike?.config?.method,
                    axiosLike?.config?.url,
                    axiosLike?.response?.data?.errorId,
                    axiosLike?.response?.data?.message,
                );
            }
            const isSleeping =
                Boolean(axiosLike?.isAxiosError) &&
                (!axiosLike?.response || status === 502 || status === 503 || status === 504);
            if (isSleeping) {
                notifyServerSleep(true);
            }
            return Promise.reject(error);
        }
    );
    return client;
}
