import { useEffect, useState } from "react";
import { supportService } from "../../services/supportService";
import type { SupportSummary, TopSupporterItem } from "../../types/room";
import { storage } from "../../utils/storage";
import PixelIcon from "../ui/PixelIcon";
import VietQrSupportModal from "./VietQrSupportModal";
import GuestDonateGateModal from "./GuestDonateGateModal";
import { useOptionalPlayerAuth } from "../../context/PlayerAuthContext";

interface SupporterTipBoxProps {
    playerName: string;
    roomId?: string | null;
    compact?: boolean;
    variant?: "lobby" | "endgame";
    onSkipDonate?: () => void;
    onPassChanged?: (passCode: string, passType: string) => void;
}

const QUICK_PICKS = [
    { amount: 3000, label: "3k · 1 ngày" },
    { amount: 10000, label: "10k · 3 ngày" },
    { amount: 20000, label: "20k · 6 ngày" },
    { amount: 50000, label: "50k · 👑 PREMIUM", premium: true },
];

function fallbackTopSupporters(summary: SupportSummary): TopSupporterItem[] {
    if (summary.topSupporters && summary.topSupporters.length > 0) {
        return summary.topSupporters;
    }
    return summary.recentSupporters.slice(0, 3).map((item, idx) => ({
        rank: idx + 1,
        ownerName: item.ownerName,
        totalAmountVnd: item.amountVnd,
        donationCount: 1,
        message: item.message,
        tier: idx === 0 ? "PREMIUM" : idx === 1 ? "SILVER" : "BRONZE",
        isPremium: idx === 0 || item.amountVnd >= 50000,
        latestAt: item.createdAt,
    }));
}

export default function SupporterTipBox({
    playerName,
    roomId,
    compact = false,
    variant,
    onSkipDonate,
    onPassChanged,
}: SupporterTipBoxProps) {
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const mode = variant ?? (compact ? "endgame" : "lobby");
    const isEndgame = mode === "endgame";

    const [status, setStatus] = useState<"loading" | "error" | "ready">("loading");
    const [summary, setSummary] = useState<SupportSummary | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [modalOpen, setModalOpen] = useState(false);
    const [modalPurpose, setModalPurpose] = useState<"DONATE_DEV" | "TOPUP_MICXU">("DONATE_DEV");
    const [guestGateOpen, setGuestGateOpen] = useState(false);
    const [selectedAmount, setSelectedAmount] = useState<number>(10000);
    const [resumeOrderCode, setResumeOrderCode] = useState<string | null>(null);
    const [pendingOrderCode, setPendingOrderCode] = useState(() => storage.getPendingOrderCode());

    const [activePassCode, setActivePassCode] = useState(() => storage.getPassCode());
    const [activePassType, setActivePassType] = useState(() => storage.getPassType());
    const [inputPass, setInputPass] = useState("");
    const [verifying, setVerifying] = useState(false);
    const [passStatusMsg, setPassStatusMsg] = useState("");

    useEffect(() => {
        let active = true;
        supportService
            .getSummary()
            .then((data) => {
                if (!active) return;
                setSummary(data);
                setStatus("ready");
            })
            .catch(() => {
                if (!active) return;
                setStatus("error");
            });
        return () => {
            active = false;
        };
    }, [reloadTick]);

    const handlePassActivated = (code: string, type: string) => {
        setActivePassCode(code);
        setActivePassType(type);
        setPendingOrderCode("");
        setResumeOrderCode(null);
        setPassStatusMsg(`Đã kích hoạt mã ${code}!`);
        onPassChanged?.(code, type);
        setReloadTick((t) => t + 1);
    };

    const handleRestorePass = async () => {
        const clean = inputPass.trim().toUpperCase();
        if (clean.length < 4 || verifying) return;
        setVerifying(true);
        setPassStatusMsg("");
        try {
            const info = await supportService.verifyPassCode(clean);
            if (!info.valid) {
                setPassStatusMsg("Mã không hợp lệ hoặc đã hết hạn.");
                return;
            }
            storage.setPassCode(info.passCode);
            storage.setPassType(info.passType);
            if (info.expiresAt) storage.setPassExpiresAt(info.expiresAt);
            if (info.walletCode) storage.setWalletCode(info.walletCode);
            setActivePassCode(info.passCode);
            setActivePassType(info.passType);
            setInputPass("");
            const label = info.passType === "PREMIUM"
                ? "Huy hiệu PREMIUM & Vé Chủ Phòng 8 người"
                : info.passType === "PARTY_PASS"
                    ? "Vé Chủ Phòng VIP 8 người"
                    : "Vương miện Mì Tôm";
            setPassStatusMsg(`Đã nạp ${label}!`);
            onPassChanged?.(info.passCode, info.passType);
        } catch {
            setPassStatusMsg("Không tìm thấy mã Pass này.");
        } finally {
            setVerifying(false);
        }
    };

    const openDonateWithAmount = (amount: number, targetPurpose: "DONATE_DEV" | "TOPUP_MICXU" = "DONATE_DEV") => {
        setResumeOrderCode(null);
        setSelectedAmount(amount);
        setModalPurpose(targetPurpose);
        if (!player) {
            setGuestGateOpen(true);
            return;
        }
        setModalOpen(true);
    };

    const openResumeOrder = () => {
        if (!pendingOrderCode) return;
        setResumeOrderCode(pendingOrderCode);
        setModalOpen(true);
    };

    const raised = summary?.monthlyRaisedVnd ?? 0;
    const goal = summary?.monthlyGoalVnd ?? 300000;
    const pricePerDay = summary?.partyPassPriceVnd ?? 3000;
    const maxPlayers = summary?.partyPassMaxPlayers ?? 8;
    const pct = Math.min(100, Math.round((raised / Math.max(1, goal)) * 100));
    const topDonors = summary ? fallbackTopSupporters(summary) : [];
    const topOneAmount = topDonors.length > 0 ? topDonors[0].totalAmountVnd : 50000;

    return (
        <>
            <section
                className={`p-panel kb-support-box${isEndgame ? " kb-support-box--endgame" : ""}`}
                aria-label="Quỹ duy trì máy chủ Karaoke Battle"
            >
                <div className="p-panel-head">
                    <PixelIcon name="crown" size={16} />
                    <span>Quỹ Duy Trì Server</span>
                    {activePassCode && (
                        <span
                            className={`p-chip kb-active-pass-chip ${
                                activePassType === "PREMIUM" ? "kb-chip--premium" : "p-chip--mustard"
                            }`}
                        >
                            <PixelIcon name="key" size={12} />
                            {activePassType === "PREMIUM"
                                ? "PREMIUM"
                                : activePassType === "PARTY_PASS"
                                    ? "VIP"
                                    : "Vương miện"}
                            : {activePassCode}
                        </span>
                    )}
                </div>

                <div className="p-panel-body kb-support-body">
                    <p className="kb-support-story">
                        <strong>Ủng hộ server</strong> (0 Xu) hoặc <strong>Nạp MicXu</strong> mua Quà &amp; Vé Phòng VIP (từ{" "}
                        <strong>{pricePerDay.toLocaleString("vi-VN")}đ</strong>).
                    </p>

                    {status === "loading" && (
                        <div className="kb-progress-skeleton" aria-live="polite">
                            Đang tải tiến độ quỹ duy trì tháng này...
                        </div>
                    )}

                    {status === "error" && (
                        <div className="kb-inline-error">
                            <span>Chưa tải được dữ liệu quỹ duy trì server lúc này.</span>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                onClick={() => {
                                    setStatus("loading");
                                    setReloadTick((t) => t + 1);
                                }}
                            >
                                <PixelIcon name="refresh" size={13} />
                                Tải lại
                            </button>
                        </div>
                    )}

                    {status === "ready" && summary && (
                        <div className="kb-jar-meter">
                            <div className="kb-jar-meter__labels">
                                <span>
                                    💝 Quỹ server tháng này:{" "}
                                    <strong>
                                        {raised.toLocaleString("vi-VN")}đ / {goal.toLocaleString("vi-VN")}đ
                                    </strong>
                                </span>
                                <span>{pct}%</span>
                            </div>
                            <div
                                className="kb-jar-bar"
                                role="progressbar"
                                aria-valuenow={pct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                            >
                                <div className="kb-jar-bar__fill" style={{ width: `${pct}%` }} />
                            </div>
                        </div>
                    )}

                    {status === "ready" && (
                        <div className="kb-donor-board" aria-label="Bảng xếp hạng Top Ủng Hộ">
                            <div className="kb-donor-board__head">
                                <PixelIcon name="trophy" size={14} />
                                <span>Top Mạnh Thường Quân</span>
                                <span className="kb-donor-board__hint">Top 1 nhận 👑 PREMIUM</span>
                            </div>
                            {topDonors.length > 0 ? (
                                <div className="kb-donor-list">
                                    {topDonors.slice(0, 3).map((donor) => {
                                        const rankClass = donor.rank <= 3 ? ` kb-donor-row--${donor.rank}` : "";
                                        return (
                                            <div key={`${donor.rank}-${donor.ownerName}`} className={`kb-donor-row${rankClass}`}>
                                                <span className={`kb-donor-rank kb-donor-rank--${Math.min(donor.rank, 3)}`}>
                                                    {donor.rank === 1 ? "👑" : `#${donor.rank}`}
                                                </span>
                                                <div className="kb-donor-info">
                                                    <div className="kb-donor-name-line">
                                                        <strong className="kb-donor-name">{donor.ownerName}</strong>
                                                        {donor.isPremium && (
                                                            <span className="kb-badge-chip kb-badge-chip--premium">
                                                                <PixelIcon name="crown" size={10} />
                                                                PREMIUM
                                                            </span>
                                                        )}
                                                    </div>
                                                    {donor.message && (
                                                        <span className="kb-donor-msg">“{donor.message}”</span>
                                                    )}
                                                </div>
                                                <span className="kb-donor-amount">
                                                    {donor.totalAmountVnd.toLocaleString("vi-VN")}đ
                                                </span>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="p-tiny p-muted" style={{ margin: 0, textAlign: "center", padding: "6px 4px" }}>
                                    Chưa có giao dịch ủng hộ nào tháng này — giao dịch thật đầu tiên sẽ hiển thị tự động sau khi xác nhận VietQR.
                                </p>
                            )}
                        </div>
                    )}

                    {pendingOrderCode && (
                        <div className="kb-pending-banner">
                            <span className="p-tiny">
                                <PixelIcon name="clock" size={13} /> Có đơn <strong>{pendingOrderCode}</strong> đang chờ xác nhận
                            </span>
                            <button
                                type="button"
                                className="pbtn pbtn--secondary pbtn--sm"
                                onClick={openResumeOrder}
                            >
                                Kiểm tra mã ngay
                            </button>
                        </div>
                    )}

                    {isEndgame && (
                        <div className="kb-quick-donate-row" role="group" aria-label="Chọn nhanh mức ủng hộ">
                            {QUICK_PICKS.map((pick) => (
                                <button
                                    key={pick.amount}
                                    type="button"
                                    className={`kb-quick-pick${pick.premium ? " kb-quick-pick--premium" : ""}`}
                                    onClick={() => openDonateWithAmount(pick.amount)}
                                >
                                    {pick.label}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="kb-support-actions">
                        <div className="kb-support-dual-btns">
                            <button
                                type="button"
                                className="pbtn pbtn--primary kb-donate-main-btn"
                                onClick={() => openDonateWithAmount(selectedAmount, "DONATE_DEV")}
                            >
                                <PixelIcon name="heart" size={15} />
                                💝 Ủng hộ server (0 Xu)
                            </button>
                            <button
                                type="button"
                                className="pbtn pbtn--secondary kb-donate-main-btn"
                                onClick={() => {
                                    if (!player) {
                                        setSelectedAmount(10000);
                                        setGuestGateOpen(true);
                                    } else {
                                        openDonateWithAmount(selectedAmount, "TOPUP_MICXU");
                                    }
                                }}
                            >
                                <PixelIcon name="coin" size={15} />
                                🪙 Nạp MicXu
                            </button>
                        </div>
                        {onSkipDonate && (
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--block kb-poor-btn"
                                onClick={onSkipDonate}
                            >
                                Để sau · Về màn hình sẵn sàng
                            </button>
                        )}
                    </div>

                    {!isEndgame && (
                        <details className="kb-restore-pass kb-restore-pass--legacy">
                            <summary className="p-tiny p-muted">
                                Nhập mã Pass cũ 6 ký tự
                            </summary>
                            <div className="kb-restore-pass__row" style={{ marginTop: 8 }}>
                                <input
                                    id="kb-pass-restore-input"
                                    className="p-input"
                                    type="text"
                                    maxLength={12}
                                    placeholder="Nhập mã cũ (VD: 2V7G7X)"
                                    value={inputPass}
                                    onChange={(e) => setInputPass(e.target.value)}
                                />
                                <button
                                    type="button"
                                    className="pbtn pbtn--ghost pbtn--sm"
                                    disabled={verifying || inputPass.trim().length < 4}
                                    onClick={() => void handleRestorePass()}
                                >
                                    {verifying ? "Đang check..." : "Áp dụng"}
                                </button>
                            </div>
                            {passStatusMsg && <p className="p-tiny kb-pass-feedback">{passStatusMsg}</p>}
                        </details>
                    )}
                </div>
            </section>

            <GuestDonateGateModal
                open={guestGateOpen}
                onClose={() => setGuestGateOpen(false)}
                onRegisterNow={() => {
                    setGuestGateOpen(false);
                    auth?.openAuthModal(
                        "register",
                        "Đăng ký tài khoản trong 10 giây để tích MicXu, đổi Vé Phòng VIP an toàn và nhận 2 Hoa Hồng Free!"
                    );
                }}
                onDonateDevAnyway={() => {
                    setGuestGateOpen(false);
                    setModalPurpose("DONATE_DEV");
                    setModalOpen(true);
                }}
            />

            {modalOpen && (
                <VietQrSupportModal
                    key={`${selectedAmount}-${modalPurpose}-${resumeOrderCode ?? "new"}-${playerName}`}
                    open={modalOpen}
                    initialAmountVnd={selectedAmount}
                    initialPurpose={modalPurpose}
                    pricePerDayVnd={pricePerDay}
                    maxPlayers={maxPlayers}
                    topOneAmountVnd={topOneAmount}
                    resumeOrderCode={resumeOrderCode}
                    defaultPayerName={player?.displayName || playerName}
                    roomId={roomId}
                    onClose={() => {
                        setModalOpen(false);
                        setResumeOrderCode(null);
                        setPendingOrderCode(storage.getPendingOrderCode());
                    }}
                    onSkipPoor={() => {
                        setModalOpen(false);
                        setResumeOrderCode(null);
                        onSkipDonate?.();
                    }}
                    onPassActivated={(code, type) => handlePassActivated(code, type)}
                />
            )}
        </>
    );
}
