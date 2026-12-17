const USER_NAME_KEY = "userName";
const USER_ID_KEY = "userId";
const ROOM_NAME_KEY = "roomName";
const ROOM_ID_KEY = "roomId";
const SESSION_TOKEN_KEY = "sessionToken";
const LEGACY_ROOM_JOIN_TOKEN_KEY = "roomJoinToken";
const REMOTE_VOLUME_KEY = "karaokeRemoteVolume";
const PLAYER_VOLUMES_KEY = "karaokePlayerVolumes";
const REMOTE_VOLUME_DEFAULT = 150;
const SUPPORTER_PASS_CODE_KEY = "karaokePassCode";
const SUPPORTER_PASS_TYPE_KEY = "karaokePassType";
const SUPPORTER_PASS_EXPIRES_KEY = "karaokePassExpiresAt";
const PENDING_ORDER_CODE_KEY = "karaokePendingOrderCode";
const WALLET_CODE_KEY = "karaokeWalletCode";
const PENDING_ROOM_ID_KEY = "karaokePendingRoomId";
export const PLAYER_TOKEN_STORAGE_KEY = "karaokePlayerToken";
const PLAYER_TOKEN_KEY = PLAYER_TOKEN_STORAGE_KEY;
const GUEST_ENTERED_KEY = "karaokeGuestEntered";
const ADMIN_SESSION_HINT_KEY = "karaokeAdminActive";

// Private mode / storage quota can make localStorage throw; the app must keep
// working with in-memory defaults instead of crashing during render.
const read = (key: string): string | null => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};

const write = (key: string, value: string): void => {
    try {
        localStorage.setItem(key, value);
    } catch {
        // Best effort only.
    }
};

const remove = (key: string): void => {
    try {
        localStorage.removeItem(key);
    } catch {
        // Best effort only.
    }
};

const readSession = (key: string): string | null => {
    try {
        return sessionStorage.getItem(key);
    } catch {
        return null;
    }
};

const writeSession = (key: string, value: string): void => {
    try {
        sessionStorage.setItem(key, value);
    } catch {
        // Best effort only.
    }
};

const removeSession = (key: string): void => {
    try {
        sessionStorage.removeItem(key);
    } catch {
        // Best effort only.
    }
};

export const storage = {
    getUserName(): string {
        return read(USER_NAME_KEY) || "";
    },
    setUserName(value: string): void {
        write(USER_NAME_KEY, value);
    },
    getUserId(): string {
        return readSession(USER_ID_KEY) || read(USER_ID_KEY) || "";
    },
    setUserId(value: string): void {
        if (value) {
            writeSession(USER_ID_KEY, value);
        } else {
            removeSession(USER_ID_KEY);
            remove(USER_ID_KEY);
        }
    },
    getRoomName(): string {
        return readSession(ROOM_NAME_KEY) || read(ROOM_NAME_KEY) || "";
    },
    setRoomName(value: string): void {
        if (value) {
            writeSession(ROOM_NAME_KEY, value);
        } else {
            removeSession(ROOM_NAME_KEY);
            remove(ROOM_NAME_KEY);
        }
    },
    getRoomId(): string {
        return readSession(ROOM_ID_KEY) || read(ROOM_ID_KEY) || "";
    },
    setRoomId(value: string): void {
        if (value) {
            writeSession(ROOM_ID_KEY, value);
        } else {
            removeSession(ROOM_ID_KEY);
            remove(ROOM_ID_KEY);
        }
    },
    getSessionToken(): string {
        return readSession(SESSION_TOKEN_KEY) || read(SESSION_TOKEN_KEY) || "";
    },
    setSessionToken(value: string): void {
        if (value) {
            writeSession(SESSION_TOKEN_KEY, value);
        } else {
            removeSession(SESSION_TOKEN_KEY);
            remove(SESSION_TOKEN_KEY);
        }
    },
    clearSessionToken(): void {
        removeSession(SESSION_TOKEN_KEY);
        remove(SESSION_TOKEN_KEY);
        removeSession(LEGACY_ROOM_JOIN_TOKEN_KEY);
        remove(LEGACY_ROOM_JOIN_TOKEN_KEY);
    },
    getRemoteVolume(): number {
        const raw = read(REMOTE_VOLUME_KEY);
        if (raw === null) return REMOTE_VOLUME_DEFAULT;
        const value = Number(raw);
        if (!Number.isFinite(value)) return REMOTE_VOLUME_DEFAULT;
        return Math.min(300, Math.max(0, Math.round(value)));
    },
    setRemoteVolume(value: number): void {
        write(REMOTE_VOLUME_KEY, String(Math.round(value)));
    },
    getPlayerVolumes(): Record<string, number> {
        try {
            const raw = read(PLAYER_VOLUMES_KEY);
            if (!raw) return {};
            const parsed: unknown = JSON.parse(raw);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
            const result: Record<string, number> = {};
            Object.entries(parsed as Record<string, unknown>).forEach(([userId, value]) => {
                const numeric = Number(value);
                if (userId && Number.isFinite(numeric)) {
                    result[userId] = Math.min(300, Math.max(0, Math.round(numeric)));
                }
            });
            return result;
        } catch {
            return {};
        }
    },
    setPlayerVolumes(values: Record<string, number>): void {
        const entries = Object.entries(values).slice(-50);
        write(PLAYER_VOLUMES_KEY, JSON.stringify(Object.fromEntries(entries)));
    },
    getPassCode(): string {
        return read(SUPPORTER_PASS_CODE_KEY) || "";
    },
    setPassCode(value: string): void {
        write(SUPPORTER_PASS_CODE_KEY, value.trim().toUpperCase());
    },
    getPassType(): string {
        return read(SUPPORTER_PASS_TYPE_KEY) || "";
    },
    setPassType(value: string): void {
        write(SUPPORTER_PASS_TYPE_KEY, value);
    },
    getPassExpiresAt(): string {
        return read(SUPPORTER_PASS_EXPIRES_KEY) || "";
    },
    setPassExpiresAt(value: string): void {
        write(SUPPORTER_PASS_EXPIRES_KEY, value);
    },
    clearSupporterPass(): void {
        remove(SUPPORTER_PASS_CODE_KEY);
        remove(SUPPORTER_PASS_TYPE_KEY);
        remove(SUPPORTER_PASS_EXPIRES_KEY);
    },
    getPendingOrderCode(): string {
        return read(PENDING_ORDER_CODE_KEY) || "";
    },
    setPendingOrderCode(value: string): void {
        const trimmed = value.trim().toUpperCase();
        if (trimmed) {
            write(PENDING_ORDER_CODE_KEY, trimmed);
        } else {
            remove(PENDING_ORDER_CODE_KEY);
        }
    },
    clearPendingOrderCode(): void {
        remove(PENDING_ORDER_CODE_KEY);
    },
    getWalletCode(): string {
        return read(WALLET_CODE_KEY) || "";
    },
    setWalletCode(value: string): void {
        const trimmed = value.trim().toUpperCase();
        if (trimmed) {
            write(WALLET_CODE_KEY, trimmed);
        } else {
            remove(WALLET_CODE_KEY);
        }
    },
    clearWalletCode(): void {
        remove(WALLET_CODE_KEY);
    },
    getPendingRoomId(): string {
        return readSession(PENDING_ROOM_ID_KEY) || "";
    },
    setPendingRoomId(value: string): void {
        const trimmed = value.trim();
        if (trimmed) {
            writeSession(PENDING_ROOM_ID_KEY, trimmed);
        } else {
            removeSession(PENDING_ROOM_ID_KEY);
        }
    },
    clearPendingRoomId(): void {
        removeSession(PENDING_ROOM_ID_KEY);
    },
    getPlayerToken(): string {
        return read(PLAYER_TOKEN_KEY) || "";
    },
    setPlayerToken(value: string): void {
        const trimmed = value.trim();
        if (trimmed) {
            write(PLAYER_TOKEN_KEY, trimmed);
        } else {
            remove(PLAYER_TOKEN_KEY);
        }
    },
    clearPlayerToken(): void {
        remove(PLAYER_TOKEN_KEY);
    },
    isGuestEntered(): boolean {
        return readSession(GUEST_ENTERED_KEY) === "1";
    },
    setGuestEntered(value: boolean): void {
        if (value) {
            writeSession(GUEST_ENTERED_KEY, "1");
        } else {
            removeSession(GUEST_ENTERED_KEY);
        }
    },
    isAdminSessionHint(): boolean {
        return readSession(ADMIN_SESSION_HINT_KEY) === "1";
    },
    setAdminSessionHint(value: boolean): void {
        if (value) {
            writeSession(ADMIN_SESSION_HINT_KEY, "1");
        } else {
            removeSession(ADMIN_SESSION_HINT_KEY);
        }
    },
};
