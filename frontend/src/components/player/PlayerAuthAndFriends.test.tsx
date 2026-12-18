import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PlayerAvatar from "./PlayerAvatar";
import GuestDonateGateModal from "../support/GuestDonateGateModal";
import Leaderboard from "../game/Leaderboard";
import WelcomeAuthGate from "./WelcomeAuthGate";
import ProfileModal from "./ProfileModal";
import { PlayerAuthProvider, usePlayerAuth } from "../../context/PlayerAuthContext";
import { playerAuthService } from "../../services/playerAuthService";

vi.mock("../../services/playerAuthService", () => ({
    playerAuthHeaders: () => ({}),
    playerAuthService: {
        getPublicConfig: vi.fn().mockResolvedValue({
            googleClientId: "",
            avatarPresets: [
                { id: "mic-star", label: "Sao Mic Vàng", emoji: "🎤", bgFrom: "#FF9A8B", bgTo: "#FF6A88", accent: "#FFF3D1" },
            ],
            vipPackages: [],
        }),
        login: vi.fn(),
        updateProfile: vi.fn(),
        changePassword: vi.fn(),
        me: vi.fn().mockRejectedValue(new Error("unauth")),
        logout: vi.fn().mockResolvedValue(undefined),
    },
}));

describe("Player Account, Avatar & 2-Way Guest Friend Lock UI", () => {
    beforeEach(() => {
        localStorage.clear();
        sessionStorage.clear();
        vi.clearAllMocks();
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
        vi.mocked(playerAuthService.getPublicConfig).mockResolvedValue({
            googleClientId: "",
            avatarPresets: [
                { id: "mic-star", label: "Sao Mic Vàng", emoji: "🎤", bgFrom: "#FF9A8B", bgTo: "#FF6A88", accent: "#FFF3D1" },
            ],
            vipPackages: [],
        });
        vi.mocked(playerAuthService.me).mockRejectedValue(new Error("unauth"));
    });

    it("renders preset avatar emoji cleanly and falls back to pixel avatar for guest", () => {
        const { container } = render(
            <div>
                <PlayerAvatar avatarUrl="preset:mic-star" seed="p1" size={40} online />
                <PlayerAvatar seed="guest-1" size={40} />
            </div>
        );
        expect(screen.getByText("🎤")).toBeInTheDocument();
        expect(container.querySelector("svg")).toBeTruthy();
        expect(container.querySelector(".kb-avatar__dot.is-online")).toBeTruthy();
    });

    it("shows both required choices in GuestDonateGateModal (Register vs Server Support)", () => {
        const onRegister = vi.fn();
        const onDonateDev = vi.fn();
        render(
            <GuestDonateGateModal
                open={true}
                onClose={vi.fn()}
                onRegisterNow={onRegister}
                onDonateDevAnyway={onDonateDev}
            />
        );

        const regBtn = screen.getByRole("button", { name: /Đăng ký \/ Đăng nhập ngay/i });
        const devBtn = screen.getByRole("button", { name: /Ủng hộ duy trì máy chủ/i });
        fireEvent.click(regBtn);
        fireEvent.click(devBtn);
        expect(onRegister).toHaveBeenCalledTimes(1);
        expect(onDonateDev).toHaveBeenCalledTimes(1);
    });

    it("hides Add Friend buttons completely for Guests and tags guest players in Leaderboard", () => {
        render(
            <MemoryRouter>
                <PlayerAuthProvider>
                    <Leaderboard
                        userId="u1"
                        masterVolume={100}
                        playerVolumes={{}}
                        onPlayerVolumeChange={vi.fn()}
                        rankedPlayers={[
                            { userId: "u1", userName: "Khách 1", score: 100, rank: 1, isGuest: true, accountId: null },
                            { userId: "u2", userName: "Tài Khoản A", score: 80, rank: 2, isGuest: false, accountId: "acc-2", avatarUrl: "preset:mic-star" },
                        ]}
                    />
                </PlayerAuthProvider>
            </MemoryRouter>
        );
        expect(screen.getByText("Khách")).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: /\+ KB/i })).not.toBeInTheDocument();
    });

    it("redirects directly to /admin when logging in with Admin credentials on WelcomeAuthGate", async () => {
        vi.mocked(playerAuthService.login).mockResolvedValueOnce({
            token: null,
            player: null,
            isNewAccount: false,
            role: "ADMIN",
            admin: { username: "admin", role: "ADMIN", expiresAt: "2026-12-15T00:00:00Z" },
        });

        render(
            <MemoryRouter initialEntries={["/"]}>
                <PlayerAuthProvider>
                    <Routes>
                        <Route path="/" element={<WelcomeAuthGate onEnterGuest={vi.fn()} />} />
                        <Route path="/admin" element={<div>Trang Quản Lý Nhạc</div>} />
                    </Routes>
                </PlayerAuthProvider>
            </MemoryRouter>
        );

        fireEvent.change(screen.getByLabelText(/Tài khoản hoặc Email/i), { target: { value: "admin" } });
        fireEvent.change(screen.getByLabelText(/^Mật khẩu/i), { target: { value: "SecretAdmin123!" } });
        fireEvent.click(screen.getByRole("button", { name: /^Đăng nhập$/i }));

        await waitFor(() => {
            expect(screen.getByText("Trang Quản Lý Nhạc")).toBeInTheDocument();
        });
        expect(sessionStorage.getItem("karaokeAdminActive")).toBe("1");
    });

    it("hides save button until profile changes, shows OK popup after saving, and uses clear Vietnamese for password updates", async () => {
        const baseProfile = {
            id: "p-1",
            username: "miu_test",
            email: null,
            displayName: "Miu Ban Đầu",
            avatarUrl: "preset:mic-star",
            bio: "",
            playerTag: "KRK1234",
            walletCode: "W12345",
            coinBalance: 50,
            totalCoinsEarned: 50,
            totalGiftsSent: 0,
            checkinStreak: 1,
            checkedInToday: true,
            nextCheckinDay: 2,
            inventory: { rose: 2 },
            hasPassword: true,
            hasGoogle: false,
            vipActive: false,
            vipExpiresAt: null,
            isPremium: false,
            createdAt: "2026-12-08T00:00:00Z",
        };
        localStorage.setItem("karaokePlayerToken", "a".repeat(43));
        vi.mocked(playerAuthService.me).mockResolvedValueOnce(baseProfile);
        vi.mocked(playerAuthService.updateProfile).mockResolvedValueOnce({
            ...baseProfile,
            displayName: "Miu Mới",
        });
        vi.mocked(playerAuthService.changePassword).mockResolvedValueOnce({
            ok: true,
            token: "b".repeat(43),
        });

        function OpenProfileButton() {
            const { openProfileModal, player } = usePlayerAuth();
            return (
                <>
                    {player && (
                        <button type="button" onClick={openProfileModal}>
                            Mở hồ sơ
                        </button>
                    )}
                    <ProfileModal />
                </>
            );
        }

        render(
            <MemoryRouter>
                <PlayerAuthProvider>
                    <OpenProfileButton />
                </PlayerAuthProvider>
            </MemoryRouter>
        );

        await waitFor(() => expect(screen.getByRole("button", { name: "Mở hồ sơ" })).toBeInTheDocument());
        fireEvent.click(screen.getByRole("button", { name: "Mở hồ sơ" }));

        // Save button is hidden when nothing has been edited
        expect(screen.queryByRole("button", { name: /Lưu thay đổi/i })).not.toBeInTheDocument();

        // Editing name reveals the Save button
        fireEvent.change(screen.getByLabelText("Tên hiển thị"), { target: { value: "Miu Mới" } });
        const saveBtn = screen.getByRole("button", { name: /Lưu thay đổi/i });
        fireEvent.click(saveBtn);

        // Confirmation popup with OK appears, and Save button hides again!
        await waitFor(() => expect(screen.getByText("Lưu hồ sơ thành công!")).toBeInTheDocument());
        expect(screen.queryByRole("button", { name: /Lưu thay đổi/i })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "OK" }));
        expect(screen.queryByText("Lưu hồ sơ thành công!")).not.toBeInTheDocument();

        // Avatar preset buttons must be exposed with accessible button role (not role="listitem", KA-07)
        const presetBtn = screen.getByRole("button", { name: /Sao Mic Vàng/i });
        expect(presetBtn).toHaveAttribute("aria-pressed", "true");

        // Password change inline validation marks invalid field & uses plain Vietnamese (KB-11, KB-P3-01)
        fireEvent.click(screen.getByRole("button", { name: /Đổi mật khẩu/i }));
        fireEvent.change(screen.getByLabelText("Mật khẩu hiện tại"), { target: { value: "oldpass1" } });
        fireEvent.change(screen.getByLabelText(/^Mật khẩu mới/i), { target: { value: "123" } });
        fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
        expect(screen.getByText(/tối thiểu 6 ký tự/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/^Mật khẩu mới/i)).toHaveAttribute("aria-invalid", "true");

        // Confirm password mismatch validation (KB-P3-01)
        fireEvent.change(screen.getByLabelText(/^Mật khẩu mới/i), { target: { value: "newpass123" } });
        fireEvent.change(screen.getByLabelText(/Nhập lại mật khẩu mới/i), { target: { value: "different123" } });
        fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));
        expect(screen.getByText(/không khớp/i)).toBeInTheDocument();
        expect(screen.getByLabelText(/Nhập lại mật khẩu mới/i)).toHaveAttribute("aria-invalid", "true");

        fireEvent.change(screen.getByLabelText(/Nhập lại mật khẩu mới/i), { target: { value: "newpass123" } });
        fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));

        await waitFor(() => expect(screen.getByText("Đổi mật khẩu thành công!")).toBeInTheDocument());
        expect(screen.queryByText(/phiên bảo mật/i)).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "OK" }));
    });
});
