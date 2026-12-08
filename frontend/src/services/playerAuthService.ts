import axios from "axios";
import { API_BASE_URL } from "../constants/api";
import type {
    AuthResponse,
    BuyVipPassResponse,
    PlayerProfile,
    PlayerPublicConfig,
} from "../types/player";
import { storage } from "../utils/storage";
import { attachSleepDetection } from "./serverSleepEvents";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 20000,
    })
);

export function playerAuthHeaders(): Record<string, string> {
    const token = storage.getPlayerToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
}

export const playerAuthService = {
    getPublicConfig: async (): Promise<PlayerPublicConfig> => {
        const res = await API.get<PlayerPublicConfig>("/api/players/config");
        return res.data;
    },

    register: async (payload: {
        username: string;
        password: string;
        displayName?: string;
        email?: string;
    }): Promise<AuthResponse> => {
        const res = await API.post<AuthResponse>("/api/auth/register", {
            username: payload.username.trim(),
            password: payload.password,
            displayName: payload.displayName?.trim() || undefined,
            email: payload.email?.trim() || undefined,
        });
        return res.data;
    },

    login: async (identifier: string, password: string): Promise<AuthResponse> => {
        const res = await API.post<AuthResponse>(
            "/api/auth/login",
            {
                identifier: identifier.trim(),
                password,
            },
            { withCredentials: true }
        );
        return res.data;
    },

    loginWithGoogle: async (idToken: string): Promise<AuthResponse> => {
        const res = await API.post<AuthResponse>("/api/auth/google", { idToken });
        return res.data;
    },

    me: async (): Promise<PlayerProfile> => {
        const res = await API.get<PlayerProfile>("/api/auth/me", {
            headers: playerAuthHeaders(),
        });
        return res.data;
    },

    logout: async (): Promise<void> => {
        const headers = playerAuthHeaders();
        if (!headers.Authorization) return;
        try {
            await API.post("/api/auth/logout", null, { headers });
        } catch {
            // Always clear client token even if server session already expired.
        }
    },

    updateProfile: async (payload: {
        displayName?: string;
        bio?: string;
        avatarPreset?: string;
    }): Promise<PlayerProfile> => {
        const res = await API.put<PlayerProfile>("/api/auth/profile", payload, {
            headers: playerAuthHeaders(),
        });
        return res.data;
    },

    uploadAvatar: async (file: File): Promise<PlayerProfile> => {
        const formData = new FormData();
        formData.append("file", file);
        const res = await API.post<PlayerProfile>("/api/auth/avatar", formData, {
            headers: {
                ...playerAuthHeaders(),
            },
            timeout: 30000,
        });
        return res.data;
    },

    changePassword: async (payload: {
        currentPassword?: string;
        newPassword: string;
    }): Promise<{ ok: boolean; token: string }> => {
        const res = await API.put<{ ok: boolean; token: string }>("/api/auth/password", payload, {
            headers: playerAuthHeaders(),
        });
        return res.data;
    },

    buyVipPass: async (packageId: string): Promise<BuyVipPassResponse> => {
        const res = await API.post<BuyVipPassResponse>(
            "/api/auth/vip-pass/buy",
            { packageId },
            { headers: playerAuthHeaders() }
        );
        return res.data;
    },
};
