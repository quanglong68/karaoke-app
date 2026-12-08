import axios from "axios";
import { API_BASE_URL } from "../constants/api";
import type {
    FriendRequestItem,
    FriendsDashboard,
    FriendSummary,
    PendingRoomInvite,
    PlayerSearchItem,
} from "../types/player";
import { playerAuthHeaders } from "./playerAuthService";
import { attachSleepDetection } from "./serverSleepEvents";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 15000,
    })
);

export const friendService = {
    getDashboard: async (): Promise<FriendsDashboard> => {
        const res = await API.get<FriendsDashboard>("/api/friends", {
            headers: playerAuthHeaders(),
        });
        return res.data;
    },

    search: async (query: string): Promise<PlayerSearchItem[]> => {
        const res = await API.get<PlayerSearchItem[]>("/api/friends/search", {
            params: { q: query.trim() },
            headers: playerAuthHeaders(),
        });
        return res.data;
    },

    sendRequest: async (targetPlayerId: string): Promise<FriendRequestItem> => {
        const res = await API.post<FriendRequestItem>(
            "/api/friends/request",
            { targetPlayerId },
            { headers: playerAuthHeaders() }
        );
        return res.data;
    },

    acceptRequest: async (friendshipId: number): Promise<FriendSummary> => {
        const res = await API.post<FriendSummary>(
            `/api/friends/accept/${friendshipId}`,
            null,
            { headers: playerAuthHeaders() }
        );
        return res.data;
    },

    declineRequest: async (friendshipId: number): Promise<void> => {
        await API.post(`/api/friends/decline/${friendshipId}`, null, {
            headers: playerAuthHeaders(),
        });
    },

    removeFriend: async (targetPlayerId: string): Promise<void> => {
        await API.delete(`/api/friends/${encodeURIComponent(targetPlayerId)}`, {
            headers: playerAuthHeaders(),
        });
    },

    blockPlayer: async (targetPlayerId: string): Promise<void> => {
        await API.post(`/api/friends/block/${encodeURIComponent(targetPlayerId)}`, null, {
            headers: playerAuthHeaders(),
        });
    },

    unblockPlayer: async (targetPlayerId: string): Promise<void> => {
        await API.delete(`/api/friends/block/${encodeURIComponent(targetPlayerId)}`, {
            headers: playerAuthHeaders(),
        });
    },

    inviteToRoom: async (targetPlayerId: string, roomId: string): Promise<PendingRoomInvite> => {
        const res = await API.post<PendingRoomInvite>(
            "/api/friends/invite",
            { targetPlayerId, roomId },
            { headers: playerAuthHeaders() }
        );
        return res.data;
    },

    dismissInvite: async (inviteId: string): Promise<void> => {
        await API.delete(`/api/friends/invites/${encodeURIComponent(inviteId)}`, {
            headers: playerAuthHeaders(),
        });
    },
};
