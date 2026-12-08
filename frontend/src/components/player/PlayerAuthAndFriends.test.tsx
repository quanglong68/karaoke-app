import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PlayerAvatar from "./PlayerAvatar";
import GuestDonateGateModal from "../support/GuestDonateGateModal";
import Leaderboard from "../game/Leaderboard";
import { PlayerAuthProvider } from "../../context/PlayerAuthContext";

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
        me: vi.fn().mockRejectedValue(new Error("unauth")),
        logout: vi.fn().mockResolvedValue(undefined),
    },
}));

describe("Player Account, Avatar & 2-Way Guest Friend Lock UI", () => {
    beforeEach(() => {
        localStorage.clear();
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

    it("shows both required choices in GuestDonateGateModal (Register vs Dev Cute)", () => {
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
        const devBtn = screen.getByRole("button", { name: /Bố thí cho Dev cute/i });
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
});
