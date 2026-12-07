import axios from "axios";
import type {
    BuyGiftResponse,
    CheckinResponse,
    GiftCatalogResponse,
    SendGiftResponse,
    WalletState,
} from "../types/room";
import { API_BASE_URL } from "../constants/api";
import { attachSleepDetection } from "./serverSleepEvents";

const API = attachSleepDetection(
    axios.create({
        baseURL: API_BASE_URL,
        timeout: 15000,
    })
);

export const giftService = {
    getCatalog: async (): Promise<GiftCatalogResponse> => {
        const response = await API.get<GiftCatalogResponse>("/api/gifts/catalog");
        return response.data;
    },
    initWallet: async (walletCode?: string | null, displayName?: string | null): Promise<WalletState> => {
        const response = await API.post<WalletState>("/api/gifts/wallet/init", {
            walletCode: walletCode || null,
            displayName: displayName || null,
        });
        return response.data;
    },
    lookupWallet: async (walletCode: string): Promise<WalletState> => {
        const response = await API.get<WalletState>(
            `/api/gifts/wallet/${encodeURIComponent(walletCode.trim().toUpperCase())}`
        );
        return response.data;
    },
    checkin: async (walletCode: string, displayName?: string | null): Promise<CheckinResponse> => {
        const response = await API.post<CheckinResponse>("/api/gifts/checkin", {
            walletCode,
            displayName: displayName || null,
        });
        return response.data;
    },
    buyGift: async (walletCode: string, giftId: string, quantity = 1): Promise<BuyGiftResponse> => {
        const response = await API.post<BuyGiftResponse>("/api/gifts/buy", {
            walletCode,
            giftId,
            quantity,
        });
        return response.data;
    },
    sendGift: async (payload: {
        walletCode: string;
        roomId: string;
        senderUserId?: string | null;
        senderName: string;
        targetUserId?: string | null;
        targetName: string;
        giftId: string;
        quantity?: number;
    }): Promise<SendGiftResponse> => {
        const response = await API.post<SendGiftResponse>("/api/gifts/send", {
            ...payload,
            quantity: payload.quantity ?? 1,
        });
        return response.data;
    },
};
