import { useEffect, useState } from "react";
import { giftService } from "../../services/giftService";
import { getApiErrorCode } from "../../services/apiError";
import type {
    GiftCatalogResponse,
    GiftItem,
    WalletState,
} from "../../types/room";
import { storage } from "../../utils/storage";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import VietQrSupportModal from "../support/VietQrSupportModal";

interface GiftShopModalProps {
    open: boolean;
    initialTab?: "checkin" | "shop";
    playerName: string;
    roomId?: string | null;
    wallet: WalletState | null;
    catalog: GiftCatalogResponse | null;
    onWalletChange: (wallet: WalletState) => void;
    onPassActivated?: (passCode: string, passType: string) => void;
    onClose: () => void;
}

export default function GiftShopModal({
    open,
    initialTab = "checkin",
    playerName,
    roomId,
    wallet,
    catalog,
    onWalletChange,
    onPassActivated,
    onClose,
}: GiftShopModalProps) {
    const [tab, setTab] = useState<"checkin" | "shop">(initialTab);
    const [localCatalog, setLocalCatalog] = useState<GiftCatalogResponse | null>(catalog);
    const [loading, setLoading] = useState(false);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [copiedCode, setCopiedCode] = useState(false);
    const [showSyncInput, setShowSyncInput] = useState(false);
    const [syncCode, setSyncCode] = useState("");
    const [donateOpen, setDonateOpen] = useState(false);
    const [donateAmount, setDonateAmount] = useState(10000);

    useEffect(() => {
        setTab(initialTab);
    }, [initialTab, open]);

    useEffect(() => {
        if (!open) return;
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            try {
                const [cat, wal] = await Promise.all([
                    localCatalog ? Promise.resolve(localCatalog) : giftService.getCatalog(),
                    wallet
                        ? giftService.lookupWallet(wallet.walletCode).catch(() =>
                              giftService.initWallet(storage.getWalletCode(), playerName)
                          )
                        : giftService.initWallet(storage.getWalletCode(), playerName),
                ]);
                if (cancelled) return;
                setLocalCatalog(cat);
                storage.setWalletCode(wal.walletCode);
                onWalletChange(wal);
            } catch {
                if (!cancelled) {
                    setFeedback({ type: "error", text: "Chưa tải được dữ liệu Ví Xu lúc này. Bạn thử mở lại nhé!" });
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        void load();
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    if (!open) return null;

    const totalOwned = wallet
        ? Object.values(wallet.inventory).reduce((sum, q) => sum + Math.max(0, q), 0)
        : 0;

    const handleCheckin = async () => {
        if (!wallet || busyAction) return;
        setBusyAction("checkin");
        setFeedback(null);
        try {
            const res = await giftService.checkin(wallet.walletCode, playerName);
            storage.setWalletCode(res.wallet.walletCode);
            onWalletChange(res.wallet);
            if (res.alreadyCheckedIn) {
                setFeedback({ type: "success", text: "Bạn đã điểm danh hôm nay rồi! Hẹn ngày mai nhận tiếp nhé." });
            } else {
                setFeedback({
                    type: "success",
                    text: `🎉 Điểm danh Ngày ${res.streakDay} thành công! Nhận +${res.reward.giftQuantity} ${res.reward.giftEmoji} ${res.reward.giftName} và +${res.reward.bonusCoins} MicXu!`,
                });
            }
        } catch {
            setFeedback({ type: "error", text: "Không thể điểm danh lúc này. Bạn thử bấm lại nhé!" });
        } finally {
            setBusyAction(null);
        }
    };

    const handleBuy = async (gift: GiftItem, quantity: number) => {
        if (!wallet || busyAction) return;
        const cost = gift.coinPrice * quantity;
        if (wallet.coinBalance < cost) {
            setDonateAmount(Math.max(3000, Math.ceil((cost - wallet.coinBalance) / 10) * 1000));
            setFeedback({
                type: "error",
                text: `Bạn cần thêm ${(cost - wallet.coinBalance).toLocaleString("vi-VN")} MicXu để mua ${quantity} ${gift.name}. Bấm "Nạp Xu" hoặc điểm danh mỗi ngày nhé!`,
            });
            return;
        }
        setBusyAction(`buy-${gift.id}-${quantity}`);
        setFeedback(null);
        try {
            const res = await giftService.buyGift(wallet.walletCode, gift.id, quantity);
            onWalletChange(res.wallet);
            setFeedback({
                type: "success",
                text: `Đã mua +${res.quantityBought} ${gift.emoji} ${gift.name} (-${res.coinsSpent} MicXu) vào túi quà!`,
            });
        } catch (err) {
            const code = getApiErrorCode(err);
            setFeedback({
                type: "error",
                text: code === "INSUFFICIENT_COINS"
                    ? "Số dư MicXu chưa đủ. Bạn hãy điểm danh hoặc nạp thêm Xu nhé!"
                    : "Chưa mua được quà lúc này. Bạn thử lại nhé!",
            });
        } finally {
            setBusyAction(null);
        }
    };

    const handleSyncWallet = async () => {
        const clean = syncCode.trim().toUpperCase();
        if (clean.length < 4 || busyAction) return;
        setBusyAction("sync");
        setFeedback(null);
        try {
            const found = await giftService.lookupWallet(clean);
            storage.setWalletCode(found.walletCode);
            onWalletChange(found);
            setSyncCode("");
            setShowSyncInput(false);
            setFeedback({
                type: "success",
                text: `Đã đồng bộ Ví ${found.walletCode} (${found.coinBalance.toLocaleString("vi-VN")} MicXu)!`,
            });
        } catch {
            setFeedback({ type: "error", text: "Không tìm thấy mã Ví này. Bạn kiểm tra lại 6 ký tự nhé!" });
        } finally {
            setBusyAction(null);
        }
    };

    const freeGifts = (localCatalog?.gifts ?? []).filter((g) => g.category === "FREE");
    const vipGifts = (localCatalog?.gifts ?? []).filter((g) => g.category !== "FREE");
    const schedule = localCatalog?.checkinSchedule ?? [];

    return (
        <>
            <Modal
                title="Ví MicXu · Điểm Danh Free & Cửa Hàng Quà"
                icon="gift"
                wide
                onClose={onClose}
            >
                <div className="kb-gift-modal-body">
                    <div className="kb-wallet-banner">
                        <div className="kb-wallet-stats">
                            <div className="kb-wallet-pill kb-wallet-pill--coins">
                                <PixelIcon name="coin" size={16} />
                                <div>
                                    <span className="kb-wallet-pill__label">Số dư MicXu</span>
                                    <strong className="kb-wallet-pill__val">
                                        {(wallet?.coinBalance ?? 0).toLocaleString("vi-VN")} Xu
                                    </strong>
                                </div>
                            </div>
                            <div className="kb-wallet-pill">
                                <PixelIcon name="gift" size={16} />
                                <div>
                                    <span className="kb-wallet-pill__label">Túi quà sẵn có</span>
                                    <strong className="kb-wallet-pill__val">{totalOwned} món</strong>
                                </div>
                            </div>
                            {wallet?.walletCode && (
                                <div className="kb-wallet-code-box">
                                    <span className="kb-wallet-pill__label">Mã Ví lưu điểm</span>
                                    <div className="kb-wallet-code-row">
                                        <code>{wallet.walletCode}</code>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--ghost pbtn--sm"
                                            onClick={() => {
                                                void navigator.clipboard?.writeText(wallet.walletCode).then(() => {
                                                    setCopiedCode(true);
                                                    window.setTimeout(() => setCopiedCode(false), 1800);
                                                });
                                            }}
                                        >
                                            {copiedCode ? "Đã chép" : "Copy"}
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--ghost pbtn--sm"
                                            onClick={() => setShowSyncInput((v) => !v)}
                                        >
                                            Đổi Ví
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--sm kb-wallet-topup-btn"
                            onClick={() => {
                                setDonateAmount(10000);
                                setDonateOpen(true);
                            }}
                        >
                            <PixelIcon name="sparkles" size={15} />
                            Nạp Xu &amp; VIP (từ 3k)
                        </button>
                    </div>

                    {showSyncInput && (
                        <div className="kb-wallet-sync-row">
                            <input
                                className="p-input"
                                type="text"
                                maxLength={12}
                                placeholder="Nhập mã Ví 6 ký tự từ máy khác (VD: A7K9M2)"
                                value={syncCode}
                                onChange={(e) => setSyncCode(e.target.value)}
                            />
                            <button
                                type="button"
                                className="pbtn pbtn--secondary pbtn--sm"
                                disabled={busyAction === "sync" || syncCode.trim().length < 4}
                                onClick={() => void handleSyncWallet()}
                            >
                                {busyAction === "sync" ? "Đang tải..." : "Nạp Ví"}
                            </button>
                        </div>
                    )}

                    <div className="kb-gift-tabs" role="tablist" aria-label="Điểm danh và Cửa hàng quà">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "checkin"}
                            className={`kb-gift-tab${tab === "checkin" ? " is-active" : ""}`}
                            onClick={() => setTab("checkin")}
                        >
                            <PixelIcon name="star" size={15} />
                            Điểm danh 7 ngày (Quà Free)
                            {wallet && !wallet.checkedInToday && <span className="kb-notif-dot" aria-label="Chưa điểm danh" />}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "shop"}
                            className={`kb-gift-tab${tab === "shop" ? " is-active" : ""}`}
                            onClick={() => setTab("shop")}
                        >
                            <PixelIcon name="gift" size={15} />
                            Cửa hàng Quà Sân Khấu ({localCatalog?.gifts.length ?? 8})
                        </button>
                    </div>

                    {feedback && (
                        <div
                            className={`admin-alert ${
                                feedback.type === "success" ? "admin-alert--success" : "admin-alert--error"
                            }`}
                            role={feedback.type === "error" ? "alert" : "status"}
                        >
                            {feedback.text}
                        </div>
                    )}

                    {loading && !localCatalog ? (
                        <div className="kb-progress-skeleton">Đang mở quầy quà tặng...</div>
                    ) : tab === "checkin" ? (
                        <div className="kb-checkin-panel">
                            <p className="p-tiny p-muted" style={{ margin: 0 }}>
                                Điểm danh mỗi ngày hoàn toàn <strong>MIỄN PHÍ</strong> để nhận quà thả sân khấu + tích lũy{" "}
                                <strong>MicXu</strong> mua quà VIP! Mốc ngày 7 tặng ngay <strong>🎆 Pháo Hoa + 100 Xu</strong>.
                            </p>

                            <div className="kb-checkin-grid">
                                {schedule.map((item) => {
                                    const streak = wallet?.checkinStreak ?? 0;
                                    const checkedToday = Boolean(wallet?.checkedInToday);
                                    const nextDay = wallet?.nextCheckinDay ?? 1;
                                    const claimed = checkedToday
                                        ? item.day <= streak
                                        : item.day < nextDay;
                                    const isToday = !checkedToday && item.day === nextDay;
                                    return (
                                        <div
                                            key={item.day}
                                            className={`kb-checkin-card${item.milestone ? " kb-checkin-card--milestone" : ""}${
                                                claimed ? " is-claimed" : ""
                                            }${isToday ? " is-today" : ""}`}
                                        >
                                            <div className="kb-checkin-card__top">
                                                <span className="kb-checkin-day">Ngày {item.day}</span>
                                                {claimed && <span className="kb-checkin-tag kb-checkin-tag--done">✓ Đã nhận</span>}
                                                {isToday && <span className="kb-checkin-tag kb-checkin-tag--today">HÔM NAY</span>}
                                            </div>
                                            <div className="kb-checkin-emoji" aria-hidden="true">
                                                {item.giftEmoji}
                                            </div>
                                            <strong className="kb-checkin-reward">
                                                +{item.giftQuantity} {item.giftName}
                                            </strong>
                                            <span className="kb-checkin-coins">+{item.bonusCoins} Xu</span>
                                        </div>
                                    );
                                })}
                            </div>

                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--block kb-checkin-cta"
                                disabled={Boolean(wallet?.checkedInToday) || busyAction === "checkin"}
                                onClick={() => void handleCheckin()}
                            >
                                <PixelIcon name={wallet?.checkedInToday ? "check" : "sparkles"} size={17} />
                                {busyAction === "checkin"
                                    ? "Đang nhận quà điểm danh..."
                                    : wallet?.checkedInToday
                                        ? `Đã điểm danh hôm nay (Chuỗi ${wallet.checkinStreak}/7 ngày) · Hẹn ngày mai!`
                                        : `Điểm danh Ngày ${wallet?.nextCheckinDay ?? 1} · Nhận Quà Free & Xu ngay!`}
                            </button>
                        </div>
                    ) : (
                        <div className="kb-shop-sections">
                            <div className="kb-shop-group">
                                <h3 className="kb-shop-group__title">
                                    <span>🌹 Quà Cổ Vũ (Có thể nhận FREE khi điểm danh)</span>
                                </h3>
                                <div className="kb-shop-grid">
                                    {freeGifts.map((gift) => {
                                        const owned = wallet?.inventory[gift.id] ?? 0;
                                        return (
                                            <div key={gift.id} className="kb-shop-card kb-shop-card--free">
                                                <div className="kb-shop-card__head">
                                                    <span className="kb-shop-emoji" aria-hidden="true">{gift.emoji}</span>
                                                    <span className="kb-shop-tier kb-shop-tier--free">FREE / XU</span>
                                                </div>
                                                <strong className="kb-shop-name">{gift.name}</strong>
                                                <p className="kb-shop-desc">{gift.description}</p>
                                                <div className="kb-shop-meta">
                                                    <span className="kb-shop-price">🪙 {gift.coinPrice} Xu</span>
                                                    <span className="kb-shop-owned">Đang có: <strong>x{owned}</strong></span>
                                                </div>
                                                <div className="kb-shop-actions">
                                                    <button
                                                        type="button"
                                                        className="pbtn pbtn--secondary pbtn--sm"
                                                        disabled={busyAction !== null}
                                                        onClick={() => void handleBuy(gift, 1)}
                                                    >
                                                        Mua x1
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="pbtn pbtn--ghost pbtn--sm"
                                                        disabled={busyAction !== null}
                                                        onClick={() => void handleBuy(gift, 5)}
                                                    >
                                                        Mua x5
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            <div className="kb-shop-group">
                                <h3 className="kb-shop-group__title">
                                    <span>👑 Quà VIP &amp; PREMIUM (Hiệu ứng sân khấu hoành tráng)</span>
                                </h3>
                                <div className="kb-shop-grid">
                                    {vipGifts.map((gift) => {
                                        const owned = wallet?.inventory[gift.id] ?? 0;
                                        const isPremium = gift.tier === "PREMIUM";
                                        return (
                                            <div
                                                key={gift.id}
                                                className={`kb-shop-card ${isPremium ? "kb-shop-card--premium" : "kb-shop-card--vip"}`}
                                            >
                                                <div className="kb-shop-card__head">
                                                    <span className="kb-shop-emoji" aria-hidden="true">{gift.emoji}</span>
                                                    <span className={`kb-shop-tier ${isPremium ? "kb-shop-tier--premium" : "kb-shop-tier--vip"}`}>
                                                        {isPremium ? "👑 PREMIUM" : "✨ VIP"}
                                                    </span>
                                                </div>
                                                <strong className="kb-shop-name">{gift.name}</strong>
                                                <p className="kb-shop-desc">{gift.description}</p>
                                                <div className="kb-shop-meta">
                                                    <span className="kb-shop-price">🪙 {gift.coinPrice} Xu</span>
                                                    <span className="kb-shop-owned">Đang có: <strong>x{owned}</strong></span>
                                                </div>
                                                <div className="kb-shop-actions">
                                                    <button
                                                        type="button"
                                                        className="pbtn pbtn--primary pbtn--sm"
                                                        disabled={busyAction !== null}
                                                        onClick={() => void handleBuy(gift, 1)}
                                                    >
                                                        Mua x1
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="pbtn pbtn--ghost pbtn--sm"
                                                        disabled={busyAction !== null}
                                                        onClick={() => void handleBuy(gift, 3)}
                                                    >
                                                        Mua x3
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </Modal>

            {donateOpen && (
                <VietQrSupportModal
                    open={donateOpen}
                    initialAmountVnd={donateAmount}
                    defaultPayerName={playerName}
                    roomId={roomId}
                    onClose={() => setDonateOpen(false)}
                    onPassActivated={(code, type) => {
                        onPassActivated?.(code, type);
                        const wCode = storage.getWalletCode();
                        if (wCode) {
                            void giftService.lookupWallet(wCode).then(onWalletChange).catch(() => undefined);
                        }
                    }}
                />
            )}
        </>
    );
}
