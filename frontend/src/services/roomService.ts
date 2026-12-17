import axios from "axios";
import type { JoinRoomResponse, RoomSummary } from "../types/room";
import { API_BASE_URL } from "../constants/api";
import { attachSleepDetection } from "./serverSleepEvents";
import { playerAuthHeaders } from "./playerAuthService";
import { normalizeRoomCode } from "../utils/roomCode";
export { getApiErrorCode, getApiErrorMessage } from "./apiError";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 15000,
    })
);

export interface CreateRoomOptions {
    passCode?: string | null;
    customMaxRounds?: number | null;
    customBuzzerSeconds?: number | null;
}

export const roomService = {
    createRoom: async (
        roomName: string,
        userName: string,
        options?: CreateRoomOptions
    ): Promise<JoinRoomResponse> => {
        const response = await API.post(
            "/api/rooms/create",
            {
                roomName,
                userName,
                passCode: options?.passCode || undefined,
                customMaxRounds: options?.customMaxRounds ?? undefined,
                customBuzzerSeconds: options?.customBuzzerSeconds ?? undefined,
            },
            { headers: playerAuthHeaders() }
        );
        return response.data;
    },
    joinRoom: async (
        roomId: string,
        userName: string,
        passCode?: string | null
    ): Promise<JoinRoomResponse> => {
        const normalizedRoomId = normalizeRoomCode(roomId);
        const response = await API.post(
            "/api/rooms/join",
            {
                roomId: normalizedRoomId,
                userName,
                passCode: passCode || undefined,
            },
            { headers: playerAuthHeaders() }
        );
        return response.data;
    },
    rejoin: async (sessionToken: string): Promise<JoinRoomResponse> => {
        const response = await API.post("/api/rooms/rejoin", null, {
            headers: { "X-Session-Token": sessionToken },
        });
        return response.data;
    },
    syncIdentity: async (sessionToken: string): Promise<JoinRoomResponse> => {
        const response = await API.post("/api/rooms/sync-identity", null, {
            headers: {
                "X-Session-Token": sessionToken,
                ...playerAuthHeaders(),
            },
        });
        return response.data;
    },
    listRooms: async (): Promise<RoomSummary[]> => {
        const response = await API.get("/api/rooms/list");
        return response.data;
    },
    leaveRoom: async (sessionToken: string): Promise<void> => {
        await API.post("/api/rooms/leave", null, {
            headers: { "X-Session-Token": sessionToken },
        });
    },
};
