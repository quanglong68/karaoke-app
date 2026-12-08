/* eslint-disable react-refresh/only-export-components */
import { useCallback, useEffect, useState } from "react";
import { supportService } from "../../services/supportService";
import type { SupportOrder } from "../../types/room";
import { storage } from "../../utils/storage";
import { useOptionalPlayerAuth } from "../../context/PlayerAuthContext";
import PixelIcon from "../ui/PixelIcon";
import Modal from "../ui/Modal";

interface VietQrSupportModalProps {
    open: boolean;
    initialAmountVnd?: number;
    initialPurpose?: "DONATE_DEV" | "TOPUP_MICXU";
    pricePerDayVnd?: number;
    maxPlayers?: number;
    topOneAmountVnd?: number;
    resumeOrderCode?: string | null;
    defaultPayerName: string;
    roomId?: string | null;
    onClose: () => void;
    onSkipPoor?: () => void;
    onPassActivated: (passCode: string, passType: string, expiresAt: string | null) => void;
}

const MIN_DONATE_VND = 3000;
const MAX_DONATE_VND = 5000000;
const PREMIUM_THRESHOLD_VND = 50000;
const SLEEP_BONUS_HOURS = 8;

const QUICK_AMOUNTS = [
    { value: 3000, label: "3k", tag: "1 ngày" },
    { value: 10000, label: "10k", tag: "3 ngày" },
    { value: 20000, label: "20k", tag: "6 ngày" },
    { value: 50000, label: "50k", tag: "PREMIUM", premium: true },
    { value: 100000, label: "100k", tag: "33 ngày", premium: true },
];

export function calculateDonateCoins(amountVnd: number): { coins: number; bonusPct: number } {
    const safeAmount = Math.max(0, Math.floor(amountVnd));
    if (safeAmount < MIN_DONATE_VND) {
        return { coins: 0, bonusPct: 0 };
    }
    const base = Math.floor((safeAmount * 10) / 1000);
    if (safeAmount >= 50000) {
        return { coins: Math.round(base * 1.2), bonusPct: 20 };
    }
    if (safeAmount >= 20000) {
        return { coins: Math.round(base * 1.1), bonusPct: 10 };
    }
    return { coins: Math.max(1, base), bonusPct: 0 };
}

export function calculateVipBenefit(amountVnd: number, pricePerDayVnd = 3000) {
    const safePrice = Math.max(MIN_DONATE_VND, pricePerDayVnd);
    const safeAmount = Math.max(0, Math.floor(amountVnd));
    if (safeAmount < MIN_DONATE_VND) {
        return { valid: false, baseDays: 0, totalHours: 0, displayDuration: "0 ngày" };
    }
    const baseHours = Math.max(24, Math.floor((safeAmount * 24) / safePrice));
    const totalHours = baseHours + SLEEP_BONUS_HOURS;
    const baseDays = Math.max(1, Math.floor(safeAmount / safePrice));
    const totalDays = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    const displayDuration = remHours > 0
        ? `${totalDays} ngày ${remHours} giờ`
        : `${totalDays} ngày tròn`;
    return { valid: true, baseDays, totalHours, displayDuration };
}

function parseVndInput(raw: string): number {
    const digitsOnly = raw.replace(/[^0-9]/g, "");
    if (!digitsOnly) return 0;
    return Number(digitsOnly);
}

export default function VietQrSupportModal({
    open,
    initialAmountVnd = 10000,
    initialPurpose = "DONATE_DEV",
    pricePerDayVnd = 3000,
    maxPlayers = 8,
    topOneAmountVnd = 50000,
    resumeOrderCode = null,
    defaultPayerName,
    roomId,
    onClose,
    onSkipPoor,
    onPassActivated,
}: VietQrSupportModalProps) {
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const [purpose, setPurpose] = useState<"DONATE_DEV" | "TOPUP_MICXU">(
        player ? initialPurpose : "DONATE_DEV"
    );
    const [amountText, setAmountText] = useState<string>(() =>
        String(Math.max(MIN_DONATE_VND, initialAmountVnd))
    );
    const [payerName, setPayerName] = useState(player?.displayName || defaultPayerName || "");
    const [message, setMessage] = useState("");
    const [creating, setCreating] = useState(false);
    const [checkingNow, setCheckingNow] = useState(false);
    const [checkFeedback, setCheckFeedback] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [order, setOrder] = useState<SupportOrder | null>(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [copiedOrderCode, setCopiedOrderCode] = useState(false);
    const [remainingSec, setRemainingSec] = useState<number | null>(null);

    const parsedAmount = parseVndInput(amountText);
    const benefit = calculateVipBenefit(parsedAmount, pricePerDayVnd);
    const coinBenefit = calculateDonateCoins(parsedAmount);
    const qualifiesPremium = parsedAmount >= Math.max(PREMIUM_THRESHOLD_VND, topOneAmountVnd);
    const isGuestDevOnly = !player && purpose === "DONATE_DEV";

    const applyPaidOrder = useCallback(
        (updated: SupportOrder) => {
            if (updated.status === "PAID") {
                storage.clearPendingOrderCode();
                if (updated.passCode && updated.passType) {
                    storage.setPassCode(updated.passCode);
                    storage.setPassType(updated.passType);
                    if (updated.passExpiresAt) {
                        storage.setPassExpiresAt(updated.passExpiresAt);
                    }
                }
                if (updated.walletCode) {
                    storage.setWalletCode(updated.walletCode);
                }
                if (auth?.refreshProfile) {
                    void auth.refreshProfile();
                }
                onPassActivated(updated.passCode || "", updated.passType || "SUPPORTER", updated.passExpiresAt);
            } else if (updated.status === "EXPIRED") {
                storage.clearPendingOrderCode();
            }
        },
        [auth, onPassActivated]
    );

    useEffect(() => {
        if (!open || !resumeOrderCode || order) return;
        let cancelled = false;
        supportService
            .getOrderStatus(resumeOrderCode)
            .then((existing) => {
                if (cancelled) return;
                setOrder(existing);
                applyPaidOrder(existing);
            })
            .catch(() => {
                if (!cancelled) {
                    storage.clearPendingOrderCode();
                }
            });
        return () => {
            cancelled = true;
        };
    }, [open, resumeOrderCode, order, applyPaidOrder]);

    useEffect(() => {
        if (!open || !order || order.status !== "PENDING" || !order.expiresAt) {
            setRemainingSec(null);
            return;
        }
        const updateRemaining = () => {
            const diffMs = new Date(order.expiresAt).getTime() - Date.now();
            setRemainingSec(Math.max(0, Math.ceil(diffMs / 1000)));
        };
        updateRemaining();
        const timer = window.setInterval(updateRemaining, 1000);
        return () => window.clearInterval(timer);
    }, [open, order]);

    useEffect(() => {
        if (!open || !order || order.status !== "PENDING") return;
        const interval = window.setInterval(() => {
            supportService
                .getOrderStatus(order.orderCode)
                .then((updated) => {
                    setOrder(updated);
                    applyPaidOrder(updated);
                })
                .catch(() => undefined);
        }, 2500);
        return () => window.clearInterval(interval);
    }, [open, order, applyPaidOrder]);

    if (!open) return null;

    const handleCreateOrder = async () => {
        if (creating) return;
        if (parsedAmount < MIN_DONATE_VND) {
            setErrorMsg("Số tiền ủng hộ tối thiểu là 3.000đ (1 gói mì tôm) nha bạn ơi!");
            return;
        }
        if (parsedAmount > MAX_DONATE_VND) {
            setErrorMsg("Số tiền mỗi lần tối đa 5.000.000đ nhé!");
            return;
        }
        const safeName = payerName.trim() || defaultPayerName.trim();
        if (!safeName) {
            setErrorMsg("Bạn nhập tên để tụi mình vinh danh trên Bảng Vàng nha!");
            return;
        }
        setCreating(true);
        setErrorMsg("");
        setCheckFeedback("");
        try {
            const created = await supportService.createOrder({
                orderType: "DONATE",
                purpose: player ? purpose : "DONATE_DEV",
                amountVnd: parsedAmount,
                payerName: safeName,
                message: message.trim() || null,
                roomId: roomId || null,
                walletCode: player ? player.walletCode : null,
            });
            storage.setPendingOrderCode(created.orderCode);
            setOrder(created);
        } catch {
            setErrorMsg("Chưa tạo được mã VietQR lúc này. Bạn thử bấm lại nhé!");
        } finally {
            setCreating(false);
        }
    };

    const handleManualCheck = async () => {
        if (!order || checkingNow) return;
        setCheckingNow(true);
        setCheckFeedback("");
        try {
            const updated = await supportService.getOrderStatus(order.orderCode);
            setOrder(updated);
            applyPaidOrder(updated);
            if (updated.status === "PENDING") {
                setCheckFeedback("Chưa nhận được tín hiệu ngân hàng. Nếu bạn vừa chuyển xong, đợi 5–15 giây rồi bấm kiểm tra lại nhé!");
            }
        } catch {
            setCheckFeedback("Không kết nối được server lúc này, bạn thử lại sau vài giây nhé.");
        } finally {
            setCheckingNow(false);
        }
    };

    const handleCopyPass = async () => {
        if (!order?.passCode) return;
        try {
            await navigator.clipboard.writeText(order.passCode);
            setCopiedCode(true);
            window.setTimeout(() => setCopiedCode(false), 2000);
        } catch {
            setCopiedCode(false);
        }
    };

    const handleResetAndClose = () => {
        setOrder(null);
        setErrorMsg("");
        setCheckFeedback("");
        onClose();
    };

    const orderBenefit = order
        ? calculateVipBenefit(order.amountVnd, pricePerDayVnd)
        : benefit;

    return (
        <Modal
            title="Quầy tiếp tế sinh viên đỗ nghèo khỉ"
            icon="crown"
            onClose={handleResetAndClose}
        >
            <div className="kb-qr-body">
                <h2 id="vietqr-support-title" className="modal-title">
                    {order?.status === "PAID"
                        ? "🎉 Tinh tinh! Chủ quán nhận được mì tôm rồi!"
                        : "Nhập số tiền tùy tâm · Quét VietQR mở VIP tự động"}
                </h2>

                {!order && (
                    <div className="kb-qr-form">
                        {player ? (
                            <div className="kb-auth-tabs" role="tablist" aria-label="Chọn mục đích nạp">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={purpose === "TOPUP_MICXU"}
                                    className={`kb-auth-tab${purpose === "TOPUP_MICXU" ? " is-active" : ""}`}
                                    onClick={() => setPurpose("TOPUP_MICXU")}
                                >
                                    🪙 Nạp MicXu · Đổi Vé Phòng
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={purpose === "DONATE_DEV"}
                                    className={`kb-auth-tab${purpose === "DONATE_DEV" ? " is-active" : ""}`}
                                    onClick={() => setPurpose("DONATE_DEV")}
                                >
                                    💝 Donate cho Dev cute
                                </button>
                            </div>
                        ) : (
                            <div className="kb-guest-donate-note">
                                <span>
                                    🥹 Bạn đang ở chế độ <strong>Bố thí cho Dev cute</strong> (không cần tài khoản, không cấp vé phòng).
                                </span>
                                {auth && (
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--sm"
                                        onClick={() => {
                                            handleResetAndClose();
                                            auth.openAuthModal(
                                                "register",
                                                "Đăng ký 10 giây để nạp MicXu tự cộng vào tài khoản & đổi Vé Phòng VIP!"
                                            );
                                        }}
                                    >
                                        Đăng ký nhận MicXu &amp; Vé Phòng
                                    </button>
                                )}
                            </div>
                        )}

                        <div className="p-field">
                            <label className="p-label" htmlFor="qr-custom-amount">
                                <PixelIcon name="star" size={14} />
                                Số tiền muốn donate (tối thiểu 3.000đ)
                            </label>
                            <div className="kb-amount-input-wrap">
                                <input
                                    id="qr-custom-amount"
                                    className="p-input kb-amount-input"
                                    type="text"
                                    inputMode="numeric"
                                    placeholder="Nhập số tiền (VD: 10000)"
                                    value={amountText}
                                    onChange={(e) => {
                                        const cleaned = e.target.value.replace(/[^0-9.,\s]/g, "");
                                        setAmountText(cleaned);
                                        if (errorMsg) setErrorMsg("");
                                    }}
                                />
                                <span className="kb-amount-unit">VNĐ</span>
                            </div>

                            <div className="kb-amount-presets" role="group" aria-label="Chọn nhanh số tiền ủng hộ">
                                {QUICK_AMOUNTS.map((item) => {
                                    const active = parsedAmount === item.value;
                                    return (
                                        <button
                                            key={item.value}
                                            type="button"
                                            className={`kb-preset-chip${active ? " kb-preset-chip--active" : ""}${item.premium ? " kb-preset-chip--premium" : ""}`}
                                            onClick={() => {
                                                setAmountText(String(item.value));
                                                setErrorMsg("");
                                            }}
                                        >
                                            <strong>{item.label}</strong>
                                            <span>{item.tag}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        <div className={`kb-perk-card${qualifiesPremium ? " kb-perk-card--premium" : ""}`}>
                            {benefit.valid ? (
                                isGuestDevOnly ? (
                                    <>
                                        <div className="kb-perk-card__headline">
                                            <PixelIcon name="heart" size={16} />
                                            <strong>
                                                💝 Cảm ơn bạn đã tiếp sức {parsedAmount.toLocaleString("vi-VN")}đ cho Dev cute!
                                            </strong>
                                        </div>
                                        <p className="p-tiny">
                                            Khoản ủng hộ này sẽ được <strong>vinh danh trên Bảng Vàng Top Donate</strong>.
                                            Chế độ Khách không tích MicXu / không cấp mã phòng để tránh thất lạc.
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <div className="kb-perk-card__headline">
                                            <PixelIcon name="crown" size={16} />
                                            <strong>
                                                Nhận ngay: 🪙 +{coinBenefit.coins.toLocaleString("vi-VN")} MicXu
                                                {coinBenefit.bonusPct > 0 && ` (+${coinBenefit.bonusPct}%)`}
                                                {" · "}Đổi được {benefit.displayDuration} VIP
                                            </strong>
                                        </div>
                                        <p className="p-tiny">
                                            Xu tự động cộng thẳng vào tài khoản <strong>@{player?.username}</strong> — dùng để mua{" "}
                                            <strong>Vé Phòng VIP ({maxPlayers} người, từ 30 Xu/ngày)</strong> hoặc{" "}
                                            <strong>quà tặng sân khấu</strong>, tuyệt đối không sợ mất mã!
                                        </p>
                                        {qualifiesPremium && (
                                            <div className="kb-perk-premium-callout">
                                                <PixelIcon name="sparkles" size={14} />
                                                <span>
                                                    Mức <strong>👑 PREMIUM</strong>: Vinh danh Top 1 Bảng Vàng &amp; gắn huy hiệu PREMIUM vàng kim cực sang!
                                                </span>
                                            </div>
                                        )}
                                    </>
                                )
                            ) : (
                                <p className="p-tiny">
                                    Nhập từ <strong>3.000đ</strong> trở lên để ủng hộ hoặc nhận tối thiểu <strong>30 MicXu</strong> đổi Vé Phòng VIP!
                                </p>
                            )}
                        </div>

                        <label className="p-label" htmlFor="qr-payer-name">
                            Tên hiển thị trên Bảng Vàng Top Donate
                        </label>
                        <input
                            id="qr-payer-name"
                            className="p-input"
                            type="text"
                            maxLength={32}
                            placeholder="Ví dụ: Mạnh Thường Quân KTX"
                            value={payerName}
                            onChange={(e) => setPayerName(e.target.value)}
                        />

                        <label className="p-label" htmlFor="qr-payer-msg">
                            Lời nhắn vinh danh (tuỳ chọn)
                        </label>
                        <input
                            id="qr-payer-msg"
                            className="p-input"
                            type="text"
                            maxLength={120}
                            placeholder="Ví dụ: Chúc chủ server qua môn không rớt!"
                            value={message}
                            onChange={(e) => setMessage(e.target.value)}
                        />

                        {errorMsg && (
                            <p className="kb-inline-error" role="alert">
                                <PixelIcon name="warning" size={14} /> {errorMsg}
                            </p>
                        )}

                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--block"
                            disabled={creating || !benefit.valid}
                            onClick={() => void handleCreateOrder()}
                        >
                            <PixelIcon name="sparkles" size={16} />
                            {creating
                                ? "Đang tạo mã VietQR..."
                                : benefit.valid
                                    ? `Lấy mã VietQR (${parsedAmount.toLocaleString("vi-VN")}đ · ${benefit.displayDuration})`
                                    : "Nhập tối thiểu 3.000đ"}
                        </button>

                        <button
                            type="button"
                            className="pbtn pbtn--ghost pbtn--block kb-poor-btn"
                            onClick={onSkipPoor ?? handleResetAndClose}
                        >
                            😅 Thôi, tớ còn nghèo hơn
                        </button>
                    </div>
                )}

                {order && order.status === "PENDING" && (
                    <div className="kb-qr-scan">
                        <img
                            src={order.qrUrl}
                            alt={`Mã VietQR thanh toán ${order.amountVnd.toLocaleString("vi-VN")}đ`}
                            width={240}
                            height={240}
                            className="kb-qr-img"
                        />
                        <div className="kb-qr-meta">
                            <p>
                                <strong>Ngân hàng:</strong> {order.bankName} · {order.accountNumber}
                            </p>
                            <p>
                                <strong>Chủ TK:</strong> {order.accountName}
                            </p>
                            <p>
                                <strong>Số tiền:</strong>{" "}
                                <strong className="kb-qr-amount-highlight">
                                    {order.amountVnd.toLocaleString("vi-VN")}đ
                                </strong>{" "}
                                ({orderBenefit.displayDuration} VIP)
                            </p>
                            <p>
                                <strong>Nội dung CK (bắt buộc giữ nguyên):</strong>{" "}
                                <code className="kb-code-pill">{order.orderCode}</code>{" "}
                                <button
                                    type="button"
                                    className="pbtn pbtn--ghost pbtn--sm"
                                    onClick={() => {
                                        void navigator.clipboard?.writeText(order.orderCode).then(() => {
                                            setCopiedOrderCode(true);
                                            window.setTimeout(() => setCopiedOrderCode(false), 1800);
                                        });
                                    }}
                                >
                                    {copiedOrderCode ? "Đã chép" : "Sao chép"}
                                </button>
                            </p>
                            <p>
                                <strong>Thời hạn QR:</strong> Hiệu lực 20 phút
                                {remainingSec !== null && (
                                    <>
                                        {" "}
                                        (còn {String(Math.floor(remainingSec / 60)).padStart(2, "0")}:
                                        {String(remainingSec % 60).padStart(2, "0")})
                                    </>
                                )}
                            </p>
                        </div>

                        <div className="kb-qr-check-actions">
                            <button
                                type="button"
                                className="pbtn pbtn--secondary pbtn--sm"
                                disabled={checkingNow}
                                onClick={() => void handleManualCheck()}
                            >
                                <PixelIcon name="refresh" size={14} />
                                {checkingNow ? "Đang kiểm tra..." : "Tôi đã chuyển khoản · Kiểm tra ngay"}
                            </button>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                onClick={() => {
                                    storage.clearPendingOrderCode();
                                    setOrder(null);
                                    setCheckFeedback("");
                                }}
                            >
                                Đổi số tiền khác
                            </button>
                        </div>

                        {checkFeedback && (
                            <p className="p-tiny kb-pass-feedback" role="status">
                                {checkFeedback}
                            </p>
                        )}

                        <p className="p-tiny p-muted" aria-live="polite">
                            <PixelIcon name="clock" size={13} />{" "}
                            {order.guestDonation
                                ? "Hệ thống tự kiểm tra mỗi 2,5 giây và vinh danh bạn ngay khi tiền vào..."
                                : "Hệ thống tự kiểm tra mỗi 2,5 giây và cộng MicXu thẳng vào tài khoản của bạn khi tiền vào..."}
                        </p>
                    </div>
                )}

                {order && order.status === "PAID" && (
                    <div className="kb-qr-celebrate">
                        <div className="kb-pixel-confetti" aria-hidden="true">
                            ★ 👑 ✨ 🍜 ★
                        </div>
                        <p>
                            Cảm ơn <strong>{order.payerName}</strong> đã ủng hộ{" "}
                            <strong>{order.amountVnd.toLocaleString("vi-VN")}đ</strong>!
                            {order.guestDonation ? (
                                <>
                                    {" "}Tên bạn đã được <strong>vinh danh trên Bảng Vàng Top Donate</strong> — Dev cute biết ơn bạn vô cùng! 🥹
                                </>
                            ) : (
                                <>
                                    {typeof order.grantedCoins === "number" && order.grantedCoins > 0 && (
                                        <>
                                            {" "}Tài khoản của bạn đã nhận ngay{" "}
                                            <strong>🪙 +{order.grantedCoins.toLocaleString("vi-VN")} MicXu</strong> — mở mục{" "}
                                            <strong>Vé Phòng VIP</strong> hoặc <strong>Cửa hàng Quà</strong> để xài ngay nhé
                                        </>
                                    )}
                                    {order.passType === "PREMIUM" && " cùng danh hiệu 👑 PREMIUM cực sang"}!
                                </>
                            )}
                        </p>
                        {order.passCode && (
                            <div className="kb-pass-reveal">
                                <span>Mã Pass 6 ký tự của bạn (đã tự lưu trên máy này):</span>
                                <strong className="kb-pass-code">{order.passCode}</strong>
                                <button
                                    type="button"
                                    className="pbtn pbtn--secondary pbtn--sm"
                                    onClick={() => void handleCopyPass()}
                                >
                                    <PixelIcon name="link" size={13} />
                                    {copiedCode ? "Đã copy mã!" : "Copy mã dùng trên máy khác"}
                                </button>
                            </div>
                        )}
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--block"
                            onClick={handleResetAndClose}
                        >
                            <PixelIcon name="check" size={15} />
                            Quay lại bung lụa thôi!
                        </button>
                    </div>
                )}

                {order && order.status === "EXPIRED" && (
                    <div className="kb-state-box kb-state-box--error">
                        <PixelIcon name="clock" size={24} />
                        <p>Mã QR này đã hết hạn chờ 20 phút.</p>
                        <button
                            type="button"
                            className="pbtn pbtn--secondary pbtn--sm"
                            onClick={() => {
                                storage.clearPendingOrderCode();
                                setOrder(null);
                            }}
                        >
                            Tạo mã QR mới
                        </button>
                    </div>
                )}
            </div>
        </Modal>
    );
}
