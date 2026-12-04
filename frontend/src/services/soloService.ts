import axios from "axios";
import type {
    SoloDailyChallenge,
    SoloEvaluateResponse,
    SoloFinishResponse,
} from "../types/room";
import { API_BASE_URL } from "../constants/api";
import { attachSleepDetection } from "./serverSleepEvents";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 20000,
    })
);

export const soloService = {
    getDailyChallenge: async (): Promise<SoloDailyChallenge> => {
        const response = await API.get("/api/solo/daily");
        return response.data;
    },
    evaluateSong: async (
        songId: string,
        userLyrics: string,
        pitchContour: number[]
    ): Promise<SoloEvaluateResponse> => {
        const response = await API.post(`/api/solo/evaluate/${encodeURIComponent(songId)}`, {
            userLyrics,
            pitchContour,
        });
        return response.data;
    },
    finishChallenge: async (
        playerName: string,
        avatarSeed: string,
        songScores: Array<{ songId: string; score: number; proofToken: string }>
    ): Promise<SoloFinishResponse> => {
        const response = await API.post("/api/solo/finish", {
            playerName,
            avatarSeed,
            songScores,
        });
        return response.data;
    },
};
