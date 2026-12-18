import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import VideoPlayer from "./components/VideoPlayer";
import EndGameModal from "./components/game/EndGameModal";
import GiftStageOverlay from "./components/gift/GiftStageOverlay";
import VietQrSupportModal from "./components/support/VietQrSupportModal";
import WelcomeAuthGate from "./components/player/WelcomeAuthGate";
import Modal from "./components/ui/Modal";
import { PlayerAuthProvider } from "./context/PlayerAuthContext";
import { MAX_USER_NAME_LENGTH } from "./constants/game";
import { supportService } from "./services/supportService";
import { playerAuthService } from "./services/playerAuthService";
import * as clipboardUtils from "./utils/clipboard";

vi.mock("./services/supportService", () => ({
    supportService: {
        getSummary: vi.fn().mockResolvedValue({
            monthlyRaisedVnd: 10000,
            monthlyGoalVnd: 300000,
            partyPassPriceVnd: 3000,
            partyPassDurationHours: 32,
            partyPassMaxPlayers: 8,
            recentSupporters: [],
            topSupporters: [],
            sepayConfigured: true,
            sleepCompensationNote: "",
        }),
        createOrder: vi.fn(),
        getOrderStatus: vi.fn(),
        verifyPassCode: vi.fn(),
    },
}));

vi.mock("./services/playerAuthService", () => ({
    playerAuthHeaders: () => ({}),
    playerAuthService: {
        getPublicConfig: vi.fn().mockResolvedValue({
            googleClientId: "test-google-client-id",
            avatarPresets: [],
            vipPackages: [],
        }),
        login: vi.fn(),
        register: vi.fn(),
        me: vi.fn().mockRejectedValue(new Error("unauth")),
        logout: vi.fn().mockResolvedValue(undefined),
    },
}));

describe("QA v3 Master Defect Fixes Verification", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        sessionStorage.clear();
        document.body.style.overflow = "";
        document.documentElement.style.overflow = "";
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

    afterEach(() => {
        vi.useRealTimers();
    });

    it("KB-P1-01: supports 32-char display names consistently", () => {
        expect(MAX_USER_NAME_LENGTH).toBe(32);
    });

    it("KB-P1-04: VideoPlayer dismisses gesture overlay immediately on tap and shows buffering spinner until playing fires", async () => {
        vi.useFakeTimers();
        const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
            // Simulate pending range-seek play promise
            return new Promise(() => undefined);
        });
        const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => undefined);
        const loadSpy = vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => undefined);

        const { container } = render(
            <VideoPlayer
                videoUrl="https://res.cloudinary.com/demo/video/upload/v1/song.mp4"
                startSeconds={9.5}
                isPlaying={true}
                serverStartTime={Date.now()}
            />
        );

        const video = container.querySelector("video") as HTMLVideoElement;
        Object.defineProperty(video, "readyState", { configurable: true, value: 1 });
        Object.defineProperty(video, "duration", { configurable: true, value: 30 });
        Object.defineProperty(video, "paused", { configurable: true, value: true });

        // Watchdog triggers "Chạm để nghe tiếp"
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1700);
        });
        const resumeBtn = screen.getByRole("button", { name: /Chạm để nghe tiếp/i });
        expect(resumeBtn).toBeInTheDocument();

        // Trusted click immediately dismisses "Chạm để nghe tiếp" and displays non-blocking buffering indicator
        fireEvent.click(resumeBtn);
        expect(screen.queryByRole("button", { name: /Chạm để nghe tiếp/i })).not.toBeInTheDocument();
        expect(screen.getByText(/Đang tải đoạn nhạc/i)).toBeInTheDocument();

        // Once media buffers and fires playing, spinner disappears
        Object.defineProperty(video, "readyState", { configurable: true, value: 4 });
        Object.defineProperty(video, "paused", { configurable: true, value: false });
        fireEvent(video, new Event("playing"));
        expect(screen.queryByText(/Đang tải đoạn nhạc/i)).not.toBeInTheDocument();

        playSpy.mockRestore();
        pauseSpy.mockRestore();
        loadSpy.mockRestore();
    });

    it("KB-P2-04: GiftStageOverlay constrains all floating particles strictly to left/right edge lanes", () => {
        const { container } = render(
            <GiftStageOverlay
                events={[
                    {
                        id: "g-1",
                        combo: 1,
                        payload: {
                            giftId: "super_stage",
                            giftName: "Siêu Sân Khấu PREMIUM",
                            emoji: "🚀",
                            effect: "super_stage",
                            tier: "PREMIUM",
                            quantity: 1,
                            senderUserId: "u1",
                            senderName: "Người Tặng A",
                            targetUserId: "u2",
                            targetName: "Host QA 255462",
                            usedFreeInventory: false,
                            coinsSpent: 300,
                            sentAtEpochMillis: Date.now(),
                        },
                    },
                ]}
            />
        );
        const particles = Array.from(container.querySelectorAll<HTMLElement>(".kb-gift-particle"));
        expect(particles.length).toBeGreaterThan(0);
        for (const el of particles) {
            const leftPct = parseFloat(el.style.left);
            expect(leftPct <= 16 || leftPct >= 84).toBe(true);
        }
    });

    it("KB-P2-05: EndGameModal places (Bạn) outside .kb-podium-name so 32-char names never clip it", () => {
        const longName = "Nguyễn Hoàng Minh Quân Ca Sĩ VIP";
        render(
            <EndGameModal
                open={true}
                userId="u2"
                roomId="r1"
                rankedPlayers={[
                    { userId: "u1", userName: "Host", score: 1, rank: 1 },
                    { userId: "u2", userName: longName, score: 0, rank: 2 },
                ]}
                onReturnToReady={vi.fn()}
            />
        );
        const youBadge = document.body.querySelector(".kb-podium-you");
        expect(youBadge).toBeTruthy();
        expect(youBadge?.textContent?.trim()).toBe("(Bạn)");
        expect(youBadge?.closest(".kb-podium-name")).toBeNull();
    });

    it("KB-P2-06: Modal locks document.body overflow while open and restores on unmount", () => {
        const { unmount } = render(
            <Modal title="Test Modal" onClose={vi.fn()}>
                <p>Nội dung</p>
            </Modal>
        );
        expect(document.body.style.overflow).toBe("hidden");
        expect(document.documentElement.style.overflow).toBe("hidden");
        unmount();
        expect(document.body.style.overflow).toBe("");
        expect(document.documentElement.style.overflow).toBe("");
    });

    it("KB-P2-07 & KB-P3-01: WelcomeAuthGate clamps GSI width for 320px viewports and validates Confirm Password", async () => {
        const renderButtonMock = vi.fn();
        const initializeMock = vi.fn();
        window.google = {
            accounts: {
                id: {
                    initialize: initializeMock,
                    renderButton: renderButtonMock,
                },
            },
        };
        Object.defineProperty(window, "innerWidth", { configurable: true, value: 320 });

        render(
            <MemoryRouter>
                <PlayerAuthProvider>
                    <WelcomeAuthGate onEnterGuest={vi.fn()} />
                </PlayerAuthProvider>
            </MemoryRouter>
        );

        await waitFor(() => {
            expect(renderButtonMock).toHaveBeenCalled();
        });
        const gsiOptions = renderButtonMock.mock.calls[0][1] as { width: number };
        expect(gsiOptions.width).toBeGreaterThanOrEqual(220);
        expect(gsiOptions.width).toBeLessThanOrEqual(264);

        // Switch to Register tab and test Confirm Password validation
        fireEvent.click(screen.getByRole("tab", { name: "Đăng ký" }));
        fireEvent.change(screen.getByLabelText(/Tên tài khoản/i), { target: { value: "singer_qa" } });
        fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "secret123" } });
        fireEvent.change(screen.getByLabelText(/Nhập lại mật khẩu/i), { target: { value: "wrong456" } });
        fireEvent.click(screen.getByRole("button", { name: /Tạo tài khoản/i }));

        expect(screen.getByText(/Mật khẩu nhập lại không khớp/i)).toBeInTheDocument();
        expect(playerAuthService.register).not.toHaveBeenCalled();

        delete window.google;
    });

    it("KB-P3-02: VietQrSupportModal shows manual copy fallback notice when clipboard write fails", async () => {
        vi.mocked(supportService.createOrder).mockResolvedValueOnce({
            orderCode: "KRK999111",
            orderType: "DONATE",
            purpose: "DONATE_DEV",
            amountVnd: 10000,
            payerName: "Tester",
            status: "PENDING",
            qrUrl: "https://img.vietqr.io/image/test.png",
            bankName: "MBBank",
            accountNumber: "0123456789",
            accountName: "KARAOKE",
            passCode: null,
            passType: null,
            passExpiresAt: null,
            expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
            remainingSeconds: 900,
        });
        const copySpy = vi.spyOn(clipboardUtils, "copyTextToClipboard").mockResolvedValueOnce(false);

        render(
            <VietQrSupportModal
                open={true}
                defaultPayerName="Tester"
                onClose={vi.fn()}
                onPassActivated={vi.fn()}
            />
        );

        fireEvent.click(screen.getByRole("button", { name: /Lấy mã VietQR/i }));
        await waitFor(() => {
            expect(screen.getByText("KRK999111")).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("button", { name: /Sao chép/i }));
        await waitFor(() => {
            expect(screen.getByText(/Không sao chép tự động được.*KRK999111/i)).toBeInTheDocument();
        });
        copySpy.mockRestore();
    });
});
