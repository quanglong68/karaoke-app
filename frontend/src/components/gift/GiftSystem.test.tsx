import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GiftShopModal from "./GiftShopModal";
import GiftRoomBar from "./GiftRoomBar";
import GiftStageOverlay from "./GiftStageOverlay";
import { giftService } from "../../services/giftService";
import type { GiftCatalogResponse, WalletState } from "../../types/room";

vi.mock("../../services/giftService", () => ({
    giftService: {
        getCatalog: vi.fn(),
        initWallet: vi.fn(),
        lookupWallet: vi.fn(),
        checkin: vi.fn(),
        buyGift: vi.fn(),
        sendGift: vi.fn(),
    },
}));

const MOCK_CATALOG: GiftCatalogResponse = {
    coinsPerThousandVnd: 10,
    gifts: [
        { id: "rose", name: "Hoa Hồng", emoji: "🌹", category: "FREE", tier: "FREE", coinPrice: 5, effect: "petals", description: "Mưa hoa hồng", checkinReward: true },
        { id: "fireworks", name: "Pháo Hoa Rực Rỡ", emoji: "🎆", category: "VIP", tier: "VIP", coinPrice: 60, effect: "fireworks", description: "Pháo hoa bung nở", checkinReward: true },
        { id: "super_stage", name: "Siêu Sân Khấu PREMIUM", emoji: "🚀", category: "VIP", tier: "PREMIUM", coinPrice: 300, effect: "super_stage", description: "Full-screen show", checkinReward: false },
    ],
    checkinSchedule: [
        { day: 1, giftId: "rose", giftName: "Hoa Hồng", giftEmoji: "🌹", giftQuantity: 3, bonusCoins: 10, milestone: false },
        { day: 7, giftId: "fireworks", giftName: "Pháo Hoa Rực Rỡ", giftEmoji: "🎆", giftQuantity: 1, bonusCoins: 100, milestone: true },
    ],
};

const BASE_WALLET: WalletState = {
    walletCode: "A7K9M2",
    displayName: "Ca Sĩ A",
    coinBalance: 100,
    totalCoinsEarned: 100,
    totalGiftsSent: 0,
    checkinStreak: 0,
    checkedInToday: false,
    nextCheckinDay: 1,
    inventory: { rose: 2, fireworks: 0, super_stage: 0 },
};

describe("Hệ thống Quà Tặng, Điểm Danh 7 Ngày & Hiệu Ứng Sân Khấu", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
    });

    it("điểm danh nhận quà Free và mua quà VIP bằng MicXu trong GiftShopModal", async () => {
        const onWalletChange = vi.fn();
        vi.mocked(giftService.lookupWallet).mockResolvedValue(BASE_WALLET);
        vi.mocked(giftService.checkin).mockResolvedValueOnce({
            alreadyCheckedIn: false,
            streakDay: 1,
            reward: MOCK_CATALOG.checkinSchedule[0],
            wallet: { ...BASE_WALLET, coinBalance: 110, checkinStreak: 1, checkedInToday: true, nextCheckinDay: 2, inventory: { rose: 5, fireworks: 0, super_stage: 0 } },
        });
        vi.mocked(giftService.buyGift).mockResolvedValueOnce({
            giftId: "fireworks",
            quantityBought: 1,
            coinsSpent: 60,
            wallet: { ...BASE_WALLET, coinBalance: 40, inventory: { rose: 2, fireworks: 1, super_stage: 0 } },
        });

        render(
            <GiftShopModal
                open
                initialTab="checkin"
                playerName="Ca Sĩ A"
                wallet={BASE_WALLET}
                catalog={MOCK_CATALOG}
                onWalletChange={onWalletChange}
                onClose={vi.fn()}
            />
        );

        await waitFor(() => {
            expect(screen.getByText(/Điểm danh Ngày 1/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("button", { name: /Điểm danh Ngày 1/i }));
        await waitFor(() => {
            expect(screen.getByText(/Điểm danh Ngày 1 thành công/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("tab", { name: /Cửa hàng Quà Sân Khấu/i }));
        expect(screen.getByText("Pháo Hoa Rực Rỡ")).toBeInTheDocument();
        const buyButtons = screen.getAllByRole("button", { name: "Mua x1" });
        fireEvent.click(buyButtons[1]); // Fireworks
        await waitFor(() => {
            expect(giftService.buyGift).toHaveBeenCalledWith("A7K9M2", "fireworks", 1);
            expect(screen.getByText(/Đã mua \+1 🎆 Pháo Hoa Rực Rỡ/i)).toBeInTheDocument();
        });
    });

    it("gửi quà Free từ túi đồ trong GiftRoomBar và hiển thị banner + spotlight PREMIUM trên GiftStageOverlay", async () => {
        const onWalletChange = vi.fn();
        vi.mocked(giftService.sendGift).mockResolvedValueOnce({
            broadcast: {
                giftId: "rose",
                giftName: "Hoa Hồng",
                emoji: "🌹",
                effect: "petals",
                tier: "FREE",
                quantity: 1,
                senderUserId: "u1",
                senderName: "Ca Sĩ A",
                targetUserId: "u2",
                targetName: "Ca Sĩ B",
                usedFreeInventory: true,
                coinsSpent: 0,
                sentAtEpochMillis: Date.now(),
            },
            wallet: { ...BASE_WALLET, inventory: { rose: 1, fireworks: 0, super_stage: 0 } },
        });

        render(
            <>
                <GiftRoomBar
                    roomId="room1"
                    userId="u1"
                    userName="Ca Sĩ A"
                    players={[
                        { userId: "u1", userName: "Ca Sĩ A", score: 1, isHost: true, isReady: true },
                        { userId: "u2", userName: "Ca Sĩ B", score: 2, isHost: false, isReady: true },
                    ]}
                    activeSinger={{ userId: "u2", userName: "Ca Sĩ B", score: 2, isHost: false, isReady: true }}
                    wallet={BASE_WALLET}
                    catalog={MOCK_CATALOG}
                    onWalletChange={onWalletChange}
                    onOpenShop={vi.fn()}
                    onNotify={vi.fn()}
                />
                <GiftStageOverlay
                    events={[
                        {
                            id: "ev-1",
                            combo: 3,
                            payload: {
                                giftId: "super_stage",
                                giftName: "Siêu Sân Khấu PREMIUM",
                                emoji: "🚀",
                                effect: "super_stage",
                                tier: "PREMIUM",
                                quantity: 1,
                                senderUserId: "u1",
                                senderName: "Ca Sĩ A",
                                targetUserId: "u2",
                                targetName: "Ca Sĩ B",
                                usedFreeInventory: false,
                                coinsSpent: 300,
                                sentAtEpochMillis: Date.now(),
                            },
                        },
                    ]}
                />
            </>
        );

        expect(screen.getByText("x2 FREE")).toBeInTheDocument();
        fireEvent.click(screen.getByRole("listitem", { name: /Hoa Hồng/i }));

        await waitFor(() => {
            expect(giftService.sendGift).toHaveBeenCalledWith(
                expect.objectContaining({
                    walletCode: "A7K9M2",
                    roomId: "room1",
                    targetUserId: "u2",
                    giftId: "rose",
                })
            );
        });
        expect(screen.getByText("x3")).toBeInTheDocument();
        expect(screen.getAllByText("Siêu Sân Khấu PREMIUM").length).toBeGreaterThanOrEqual(2);
    });
});
