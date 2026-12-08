import axios from "axios";
import type {
    SupportOrder,
    SupportSummary,
    SupporterPassInfo,
} from "../types/room";
import { API_BASE_URL } from "../constants/api";
import { attachSleepDetection } from "./serverSleepEvents";
import { playerAuthHeaders } from "./playerAuthService";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 15000,
    })
);

export const supportService = {
    getSummary: async (): Promise<SupportSummary> => {
        const response = await API.get("/api/support/summary");
        return response.data;
    },
    createOrder: async (payload: {
        orderType?: "DONATE" | "PARTY_PASS" | "TIP";
        purpose?: "DONATE_DEV" | "TOPUP_MICXU";
        amountVnd: number;
        payerName: string;
        message?: string | null;
        roomId?: string | null;
        walletCode?: string | null;
    }): Promise<SupportOrder> => {
        const response = await API.post(
            "/api/support/orders",
            {
                orderType: payload.orderType ?? "DONATE",
                purpose: payload.purpose ?? "DONATE_DEV",
                ...payload,
            },
            { headers: playerAuthHeaders() }
        );
        return response.data;
    },
    getOrderStatus: async (orderCode: string): Promise<SupportOrder> => {
        const response = await API.get(`/api/support/orders/${encodeURIComponent(orderCode)}`);
        return response.data;
    },
    verifyPassCode: async (passCode: string): Promise<SupporterPassInfo> => {
        const response = await API.get(`/api/support/passes/${encodeURIComponent(passCode.trim().toUpperCase())}`);
        return response.data;
    },
};
