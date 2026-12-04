import type { AxiosInstance } from "axios";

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
            const axiosLike = error as { isAxiosError?: boolean; response?: { status?: number } } | null;
            const status = axiosLike?.response?.status;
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
