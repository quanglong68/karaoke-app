import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import EndGameModal from "./EndGameModal";
import { supportService } from "../../services/supportService";

vi.mock("../../services/supportService", () => ({
    supportService: {
        getSummary: vi.fn(),
        createOrder: vi.fn(),
        getOrderStatus: vi.fn(),
        verifyPassCode: vi.fn(),
    },
}));

describe("EndGameModal & Custom VietQR Donate Flow", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        vi.mocked(supportService.getSummary).mockResolvedValue({
            monthlyRaisedVnd: 80000,
            monthlyGoalVnd: 300000,
            partyPassPriceVnd: 3000,
            partyPassDurationHours: 32,
            partyPassMaxPlayers: 8,
            recentSupporters: [],
            topSupporters: [
                {
                    rank: 1,
                    ownerName: "Minh Khôi",
                    totalAmountVnd: 50000,
                    donationCount: 1,
                    message: "Quẩy hết đêm, giữ server thật mượt nhé!",
                    tier: "PREMIUM",
                    isPremium: true,
                    latestAt: "2026-12-07T10:00:00Z",
                },
                {
                    rank: 2,
                    ownerName: "Hội Bách Khoa",
                    totalAmountVnd: 20000,
                    donationCount: 1,
                    message: "Gồng server nha bro!",
                    tier: "SILVER",
                    isPremium: false,
                    latestAt: "2026-12-07T09:00:00Z",
                },
                {
                    rank: 3,
                    ownerName: "Thảo Nhi",
                    totalAmountVnd: 10000,
                    donationCount: 1,
                    message: "Cứu chủ quán tô mì!",
                    tier: "BRONZE",
                    isPremium: false,
                    latestAt: "2026-12-07T08:00:00Z",
                },
            ],
            sepayConfigured: true,
            sleepCompensationNote: "3.000đ = 1 ngày + 8h bù nghỉ đêm",
        });
    });

    it("hiển thị Bảng Vinh Danh Top 1/2/3 khác màu, Top Donate PREMIUM 50k và nút Để sau về phòng chờ", async () => {
        const onReturnToReady = vi.fn();
        render(
            <EndGameModal
                open
                userId="u1"
                roomId="room1"
                onReturnToReady={onReturnToReady}
                rankedPlayers={[
                    { userId: "u1", userName: "Ca Sĩ Một", score: 3, isHost: true, isReady: false, badge: "PREMIUM", rank: 1 },
                    { userId: "u2", userName: "Ca Sĩ Hai", score: 2, isHost: false, isReady: false, badge: "VIP_HOST", rank: 2 },
                    { userId: "u3", userName: "Ca Sĩ Ba", score: 1, isHost: false, isReady: false, badge: "NONE", rank: 3 },
                ]}
            />
        );

        expect(screen.getByText("QUÁN QUÂN")).toBeInTheDocument();
        expect(screen.getByText("Á QUÂN")).toBeInTheDocument();
        expect(screen.getByText("QUÝ QUÂN")).toBeInTheDocument();

        await waitFor(() => {
            expect(screen.getByText("Minh Khôi")).toBeInTheDocument();
            expect(screen.getByText("50.000đ")).toBeInTheDocument();
        });
        expect(screen.getAllByText("PREMIUM").length).toBeGreaterThanOrEqual(2);

        fireEvent.click(screen.getByRole("button", { name: /Để sau · Về màn hình sẵn sàng/i }));
        expect(onReturnToReady).toHaveBeenCalledTimes(1);
    });

    it("cho phép tự nhập số tiền >= 3k, tính ngày VIP tương ứng, tạo QR và kích hoạt mã Pass khi bấm kiểm tra", async () => {
        const onPassChanged = vi.fn();
        vi.mocked(supportService.createOrder).mockResolvedValueOnce({
            orderCode: "KRKDONAB12CD",
            orderType: "DONATE",
            amountVnd: 15000,
            payerName: "Ca Sĩ Một",
            status: "PENDING",
            qrUrl: "https://img.vietqr.io/image/MB-0336470825-compact2.png?amount=15000&addInfo=KRKDONAB12CD",
            bankName: "MBBank",
            accountNumber: "0336470825",
            accountName: "DUONG QUANG LONG",
            passCode: null,
            passType: null,
            grantedDays: 5,
            grantedHours: 128,
            expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
            passExpiresAt: null,
        });
        vi.mocked(supportService.getOrderStatus).mockResolvedValueOnce({
            orderCode: "KRKDONAB12CD",
            orderType: "DONATE",
            amountVnd: 15000,
            payerName: "Ca Sĩ Một",
            status: "PAID",
            qrUrl: "https://img.vietqr.io/image/MB-0336470825-compact2.png?amount=15000&addInfo=KRKDONAB12CD",
            bankName: "MBBank",
            accountNumber: "0336470825",
            accountName: "DUONG QUANG LONG",
            passCode: "VIP999",
            passType: "PARTY_PASS",
            grantedDays: 5,
            grantedHours: 128,
            expiresAt: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
            passExpiresAt: new Date(Date.now() + 128 * 3600 * 1000).toISOString(),
        });

        render(
            <EndGameModal
                open
                userId="u1"
                roomId="room1"
                onReturnToReady={vi.fn()}
                onPassChanged={onPassChanged}
                rankedPlayers={[
                    { userId: "u1", userName: "Ca Sĩ Một", score: 2, isHost: true, isReady: false, badge: "NONE", rank: 1 },
                ]}
            />
        );

        await waitFor(() => {
            expect(screen.getByText("Minh Khôi")).toBeInTheDocument();
        });

        fireEvent.click(screen.getByRole("button", { name: /Ủng hộ duy trì máy chủ/i }));
        fireEvent.click(screen.getByRole("button", { name: /Ủng hộ duy trì máy chủ \(không cần tài khoản\)/i }));

        const amountInput = screen.getByLabelText(/Số tiền ủng hộ/i);
        fireEvent.change(amountInput, { target: { value: "2000" } });
        expect(screen.getByRole("button", { name: /Nhập tối thiểu 3\.000đ/i })).toBeDisabled();

        fireEvent.change(amountInput, { target: { value: "15000" } });
        expect(screen.getByText(/ủng hộ 15\.000đ duy trì máy chủ/i)).toBeInTheDocument();

        fireEvent.click(screen.getByRole("button", { name: /Lấy mã VietQR/i }));

        await waitFor(() => {
            expect(screen.getByText("KRKDONAB12CD")).toBeInTheDocument();
        });
        expect(supportService.createOrder).toHaveBeenCalledWith(
            expect.objectContaining({ amountVnd: 15000, payerName: "Ca Sĩ Một", roomId: "room1" })
        );

        fireEvent.click(screen.getByRole("button", { name: /Tôi đã chuyển khoản/i }));

        await waitFor(() => {
            expect(screen.getByText("VIP999")).toBeInTheDocument();
        });
        expect(onPassChanged).toHaveBeenCalledWith("VIP999", "PARTY_PASS");
    });

    it("không phong QUÁN QUÂN khi hòa 0–0 mà hiện ĐỒNG HẠNG · CHƯA GHI ĐIỂM, và hiện ĐỒNG HẠNG 1 khi cùng > 0 điểm", () => {
        const { rerender } = render(
            <EndGameModal
                open
                userId="u1"
                roomId="room1"
                onReturnToReady={vi.fn()}
                rankedPlayers={[
                    { userId: "u1", userName: "Người A", score: 0, isHost: true, isReady: false, badge: "NONE", rank: 1 },
                    { userId: "u2", userName: "Người B", score: 0, isHost: false, isReady: false, badge: "NONE", rank: 1 },
                ]}
            />
        );

        expect(screen.queryByText("QUÁN QUÂN")).not.toBeInTheDocument();
        expect(screen.getAllByText("ĐỒNG HẠNG · CHƯA GHI ĐIỂM")).toHaveLength(2);

        rerender(
            <EndGameModal
                open
                userId="u1"
                roomId="room1"
                onReturnToReady={vi.fn()}
                rankedPlayers={[
                    { userId: "u1", userName: "Người A", score: 2, isHost: true, isReady: false, badge: "NONE", rank: 1 },
                    { userId: "u2", userName: "Người B", score: 2, isHost: false, isReady: false, badge: "NONE", rank: 1 },
                ]}
            />
        );

        expect(screen.queryByText("QUÁN QUÂN")).not.toBeInTheDocument();
        expect(screen.getAllByText("ĐỒNG HẠNG 1")).toHaveLength(2);
    });
});
