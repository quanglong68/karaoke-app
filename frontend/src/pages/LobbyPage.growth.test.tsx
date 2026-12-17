import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LobbyPage from "./LobbyPage";
import SoloGamePage from "./SoloGamePage";
import { soloService } from "../services/soloService";
import { supportService } from "../services/supportService";

vi.mock("../services/soloService", () => ({
    soloService: {
        getDailyChallenge: vi.fn(),
        evaluateSong: vi.fn(),
        finishChallenge: vi.fn(),
    },
}));

vi.mock("../services/supportService", () => ({
    supportService: {
        getSummary: vi.fn(),
        createOrder: vi.fn(),
        getOrderStatus: vi.fn(),
        verifyPassCode: vi.fn(),
    },
}));

vi.mock("../services/giftService", () => ({
    giftService: {
        getCatalog: vi.fn().mockResolvedValue({ gifts: [], checkinSchedule: [], coinsPerThousandVnd: 10 }),
        initWallet: vi.fn().mockResolvedValue({
            walletCode: "TEST01",
            displayName: "Ca sĩ Test",
            coinBalance: 0,
            totalCoinsEarned: 0,
            totalGiftsSent: 0,
            checkinStreak: 0,
            checkedInToday: false,
            nextCheckinDay: 1,
            inventory: { rose: 2 },
        }),
        lookupWallet: vi.fn(),
        checkin: vi.fn(),
        buyGift: vi.fn(),
        sendGift: vi.fn(),
    },
}));

describe("LobbyPage Solo Challenge & Hũ Mì Tôm", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("userName", "Ca sĩ Test");
        Object.defineProperty(window, "matchMedia", {
            writable: true,
            configurable: true,
            value: vi.fn().mockImplementation((query: string) => ({
                matches: false,
                media: query,
                onchange: null,
                addListener: vi.fn(),
                removeListener: vi.fn(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
                dispatchEvent: vi.fn(),
            })),
        });
    });

    it("hiển thị Hũ Mì Tôm ngắn gọn, chọn nhạc Solo (ngẫu nhiên/tự chọn) và vào phòng Solo toàn màn hình", async () => {
        vi.mocked(supportService.getSummary).mockResolvedValue({
            monthlyRaisedVnd: 39000,
            monthlyGoalVnd: 300000,
            partyPassPriceVnd: 3000,
            partyPassDurationHours: 32,
            partyPassMaxPlayers: 8,
            recentSupporters: [
                {
                    ownerName: "Minh KTX",
                    passType: "PARTY_PASS",
                    amountVnd: 3000,
                    message: "Cứu chủ quán tô mì!",
                    createdAt: "2026-12-04T01:00:00Z",
                },
            ],
            sepayConfigured: true,
            sleepCompensationNote: "+8h bù giờ ngủ đêm",
        });

        vi.mocked(soloService.getDailyChallenge).mockResolvedValueOnce({
            challengeDate: "2026-12-04",
            songs: [
                { id: "s1", songName: "Cắt Đôi Nỗi Sầu", videoUrl: "/v1.mp4", listenDuration: 8, lyrics: "cắt đôi nỗi sầu" },
                { id: "s2", songName: "See Tình", videoUrl: "/v2.mp4", listenDuration: 8, lyrics: "tình tình tang" },
                { id: "s3", songName: "Bên Trên Tầng Lầu", videoUrl: "/v3.mp4", listenDuration: 8, lyrics: "em ơi đừng sầu" },
            ],
            allSongs: [
                { id: "s1", songName: "Cắt Đôi Nỗi Sầu", videoUrl: "/v1.mp4", listenDuration: 8, lyrics: "cắt đôi nỗi sầu" },
                { id: "s2", songName: "See Tình", videoUrl: "/v2.mp4", listenDuration: 8, lyrics: "tình tình tang" },
                { id: "s3", songName: "Bên Trên Tầng Lầu", videoUrl: "/v3.mp4", listenDuration: 8, lyrics: "em ơi đừng sầu" },
                { id: "s4", songName: "Nơi Này Có Anh", videoUrl: "/v4.mp4", listenDuration: 10, lyrics: "cầm tay anh dựa vai anh" },
            ],
            countdownSeconds: 3,
            performanceSeconds: 15,
            minPerformanceSeconds: 3,
            successThreshold: 55,
            lyricsWeight: 40,
            leaderboard: [
                {
                    rank: 1,
                    playerName: "Sơn Tùng Fake",
                    avatarSeed: "seed-1",
                    totalScore: 254.6,
                    songsCompleted: 3,
                },
            ],
        });

        render(
            <MemoryRouter initialEntries={["/"]}>
                <Routes>
                    <Route path="/" element={<LobbyPage />} />
                    <Route path="/solo" element={<SoloGamePage />} />
                </Routes>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/39\.000đ \/ 300\.000đ/i)).toBeInTheDocument();
        });
        expect(screen.getByText(/Minh KTX/i)).toBeInTheDocument();

        const soloButton = screen.getByRole("button", { name: /Thử thách Solo/i });
        fireEvent.click(soloButton);

        await waitFor(() => {
            expect(screen.getByText(/Sơn Tùng Fake/i)).toBeInTheDocument();
        });

        // Switch to Tự chọn bài tab and verify diacritic-free search + selected chip tray (KB-12 / KB-P2-04)
        fireEvent.click(screen.getByRole("tab", { name: /Tự chọn bài/i }));
        expect(screen.getByRole("button", { name: /Bỏ chọn hết/i })).toBeInTheDocument();
        const catalogGroup = screen.getByRole("group", { name: /Kho nhạc hệ thống/i });
        const searchBox = screen.getByLabelText(/Tìm tên bài hát/i);
        fireEvent.change(searchBox, { target: { value: "cat doi" } });
        expect(within(catalogGroup).getByRole("button", { name: /Cắt Đôi Nỗi Sầu/i })).toBeInTheDocument();
        expect(within(catalogGroup).queryByRole("button", { name: /Nơi Này Có Anh/i })).not.toBeInTheDocument();
        fireEvent.change(searchBox, { target: { value: "" } });
        expect(within(catalogGroup).getByRole("button", { name: /Nơi Này Có Anh/i })).toBeInTheDocument();

        // Enter full-screen Solo Room
        fireEvent.click(screen.getByRole("button", { name: /Vào phòng hát Solo ngay/i }));

        await waitFor(() => {
            expect(screen.getByRole("heading", { name: /Karaoke Battle · Solo/i })).toBeInTheDocument();
            expect(screen.getByRole("button", { name: /Thuộc giai điệu rồi · Vào hát luôn/i })).toBeInTheDocument();
        });
        expect(screen.queryByRole("button", { name: /Đập chuông/i })).not.toBeInTheDocument();
        expect(screen.queryByText(/Quỹ Duy Trì Server/i)).not.toBeInTheDocument();
    });

    it("ẩn hoàn toàn bảng Top Mạnh Thường Quân khi chưa có giao dịch ủng hộ nào tháng này", async () => {
        vi.mocked(supportService.getSummary).mockResolvedValueOnce({
            monthlyRaisedVnd: 0,
            monthlyGoalVnd: 300000,
            partyPassPriceVnd: 3000,
            partyPassDurationHours: 32,
            partyPassMaxPlayers: 8,
            recentSupporters: [],
            topSupporters: [],
            sepayConfigured: true,
            sleepCompensationNote: "",
        });

        render(
            <MemoryRouter>
                <LobbyPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/0đ \/ 300\.000đ/i)).toBeInTheDocument();
        });
        expect(screen.queryByText(/Top Mạnh Thường Quân/i)).not.toBeInTheDocument();
        expect(screen.queryByText(/\(0 Xu\)/i)).not.toBeInTheDocument();
    });

    it("hiển thị trạng thái lỗi và nút Tải lại khi Hũ Mì Tôm gặp lỗi mạng", async () => {
        vi.mocked(supportService.getSummary).mockRejectedValueOnce(new Error("Network error"));

        render(
            <MemoryRouter>
                <LobbyPage />
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(screen.getByText(/Chưa tải được dữ liệu quỹ duy trì server/i)).toBeInTheDocument();
        });
        expect(screen.getByRole("button", { name: /Tải lại/i })).toBeInTheDocument();
    });

    it("giữ roomId từ link mời /?join=... qua Name Gate và tự chuyển thẳng vào phòng sau khi lưu tên", async () => {
        localStorage.clear();
        sessionStorage.clear();
        vi.mocked(supportService.getSummary).mockResolvedValue({
            monthlyRaisedVnd: 39000,
            monthlyGoalVnd: 300000,
            partyPassPriceVnd: 3000,
            partyPassDurationHours: 32,
            partyPassMaxPlayers: 8,
            recentSupporters: [],
            sepayConfigured: true,
            sleepCompensationNote: "+8h bù giờ ngủ đêm",
        });

        render(
            <MemoryRouter initialEntries={["/?join=abc12345"]}>
                <Routes>
                    <Route path="/" element={<LobbyPage />} />
                    <Route path="/room/:roomId" element={<div data-testid="room-destination">Joined Room abc12345</div>} />
                </Routes>
            </MemoryRouter>
        );

        expect(screen.getByText(/#abc12345/i)).toBeInTheDocument();
        const input = screen.getByRole("textbox", { name: /Tên hiển thị/i });
        fireEvent.change(input, { target: { value: "Khách Mới" } });
        fireEvent.click(screen.getByRole("button", { name: /Lưu tên/i }));

        await waitFor(() => {
            expect(screen.getByTestId("room-destination")).toBeInTheDocument();
        });
        expect(localStorage.getItem("userName")).toBe("Khách Mới");
        expect(sessionStorage.getItem("karaokePendingRoomId")).toBeNull();
    });
});
