import { useEffect, useState } from "react";
import { giftService } from "../../services/giftService";
import { playerAuthService } from "../../services/playerAuthService";
import { getApiErrorCode, getApiErrorMessage } from "../../services/apiError";
import type {
    GiftCatalogResponse,
    GiftItem,
    WalletState,
} from "../../types/room";
import { storage } from "../../utils/storage";
import {
    FALLBACK_VIP_PACKAGES,
    useOptionalPlayerAuth,
} from "../../context/PlayerAuthContext";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import VietQrSupportModal from "../support/VietQrSupportModal";

export type GiftShopTab = "checkin" | "shop" | "vip";

interface GiftShopModalProps {
    open: boolean;
    initialTab?: GiftShopTab;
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
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const isGuestLocked = Boolean(auth && !player);
    const vipPackages = auth?.vipPackages ?? FALLBACK_VIP_PACKAGES;

    const [tab, setTab] = useState<GiftShopTab>(initialTab);
    const [localCatalog, setLocalCatalog] = useState<GiftCatalogResponse | null>(catalog);
    const [loading, setLoading] = useState(false);
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const [donateOpen, setDonateOpen] = useState(false);
    const [donateAmount, setDonateAmount] = useState(10000);

    useEffect(() => {
        setTab(initialTab);
    }, [initialTab, open]);

    useEffect(() => {
        if (!open || isGuestLocked) return;
        let cancelled = false;
        const load = async () => {
            setLoading(true);
            try {
                const catPromise = localCatalog ? Promise.resolve(localCatalog) : giftService.getCatalog();
                if (player) {
                    const [cat, freshProfile] = await Promise.all([
                        catPromise,
                        auth?.refreshProfile ? auth.refreshProfile() : Promise.resolve(player),
                    ]);
                    if (cancelled) return;
                    setLocalCatalog(cat);
                    if (freshProfile) {
                        onWalletChange({
                            walletCode: freshProfile.walletCode,
                            displayName: freshProfile.displayName,
                            coinBalance: freshProfile.coinBalance,
                            totalCoinsEarned: freshProfile.totalCoinsEarned,
                            totalGiftsSent: freshProfile.totalGiftsSent,
                            checkinStreak: freshProfile.checkinStreak,
                            checkedInToday: freshProfile.checkedInToday,
                            nextCheckinDay: freshProfile.nextCheckinDay,
                            inventory: freshProfile.inventory,
                        });
                    }
                } else {
                    const [cat, wal] = await Promise.all([
                        catPromise,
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
                }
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
    }, [open, isGuestLocked]);

    if (!open) return null;

    if (isGuestLocked) {
        return (
            <Modal title="Điểm Danh, Quà Tặng & Vé Phòng VIP" icon="gift" onClose={onClose}>
                <div className="kb-guest-lock-box">
                    <div className="kb-guest-lock-box__icon">🎁🪙</div>
                    <h3>Tạo tài khoản 10 giây để nhận Quà Free &amp; tích MicXu!</h3>
                    <p>
                        Ví <strong>MicXu</strong>, chuỗi <strong>Điểm danh 7 ngày</strong> và{" "}
                        <strong>Vé Tạo Phòng VIP</strong> được gắn thẳng vào tài khoản cá nhân — giúp bạn lưu điểm vĩnh
                        viễn trên mọi thiết bị và không bao giờ lo lộ hay mất mã.
                    </p>
                    <div className="kb-guest-lock-box__actions">
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--block"
                            onClick={() => {
                                onClose();
                                auth?.openAuthModal(
                                    "register",
                                    "Đăng ký miễn phí ngay để nhận 2 Hoa Hồng Free, điểm danh 7 ngày và đổi Vé Phòng VIP bằng MicXu!"
                                );
                            }}
                        >
                            <PixelIcon name="sparkles" size={16} />
                            🚀 Đăng ký / Đăng nhập ngay
                        </button>
                        <button
                            type="button"
                            className="pbtn pbtn--ghost pbtn--block pbtn--sm"
                            onClick={onClose}
                        >
                            Để sau — Tiếp tục chơi Khách
                        </button>
                    </div>
                </div>
            </Modal>
        );
    }

    const effectiveWallet: WalletState | null = player
        ? {
            walletCode: player.walletCode,
            displayName: player.displayName,
            coinBalance: player.coinBalance,
            totalCoinsEarned: player.totalCoinsEarned,
            totalGiftsSent: player.totalGiftsSent,
            checkinStreak: player.checkinStreak,
            checkedInToday: player.checkedInToday,
            nextCheckinDay: player.nextCheckinDay,
            inventory: player.inventory,
        }
        : wallet;

    const totalOwned = effectiveWallet
        ? Object.values(effectiveWallet.inventory).reduce((sum, q) => sum + Math.max(0, q), 0)
        : 0;

    const syncWalletToAuth = (nextWallet: WalletState) => {
        onWalletChange(nextWallet);
        if (player && auth?.updatePlayerState) {
            auth.updatePlayerState({
                ...player,
                coinBalance: nextWallet.coinBalance,
                totalCoinsEarned: nextWallet.totalCoinsEarned,
                totalGiftsSent: nextWallet.totalGiftsSent,
                checkinStreak: nextWallet.checkinStreak,
                checkedInToday: nextWallet.checkedInToday,
                nextCheckinDay: nextWallet.nextCheckinDay,
                inventory: nextWallet.inventory,
            });
        }
    };

    const handleCheckin = async () => {
        if (!effectiveWallet || busyAction) return;
        setBusyAction("checkin");
        setFeedback(null);
        try {
            const res = await giftService.checkin(effectiveWallet.walletCode, player?.displayName || playerName);
            storage.setWalletCode(res.wallet.walletCode);
            syncWalletToAuth(res.wallet);
            if (res.alreadyCheckedIn) {
                setFeedback({ type: "success", text: "Bạn đã điểm danh hôm nay rồi! Hẹn ngày mai nhận tiếp nhé." });
            } else {
                setFeedback({
                    type: "success",
                    text: `🎉 Điểm danh Ngày ${res.streakDay} thành công! Nhận +${res.reward.giftQuantity} ${res.reward.giftEmoji} ${res.reward.giftName} và +${res.reward.bonusCoins} MicXu!`,
                });
            }
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Không thể điểm danh lúc này. Bạn thử bấm lại nhé!") });
        } finally {
            setBusyAction(null);
        }
    };

    const handleBuy = async (gift: GiftItem, quantity: number) => {
        if (!effectiveWallet || busyAction) return;
        const cost = gift.coinPrice * quantity;
        if (effectiveWallet.coinBalance < cost) {
            setDonateAmount(Math.max(3000, Math.ceil((cost - effectiveWallet.coinBalance) / 10) * 1000));
            setFeedback({
                type: "error",
                text: `Bạn cần thêm ${(cost - effectiveWallet.coinBalance).toLocaleString("vi-VN")} MicXu để mua ${quantity} ${gift.name}. Bấm "Nạp MicXu" hoặc điểm danh mỗi ngày nhé!`,
            });
            return;
        }
        setBusyAction(`buy-${gift.id}-${quantity}`);
        setFeedback(null);
        try {
            const res = await giftService.buyGift(effectiveWallet.walletCode, gift.id, quantity);
            syncWalletToAuth(res.wallet);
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

    const handleBuyVipPackage = async (packageId: string, coinPrice: number, pkgName: string) => {
        if (!player || busyAction) return;
        if (player.coinBalance < coinPrice) {
            setDonateAmount(Math.max(3000, Math.ceil((coinPrice - player.coinBalance) / 10) * 1000));
            setFeedback({
                type: "error",
                text: `Bạn cần thêm ${(coinPrice - player.coinBalance).toLocaleString("vi-VN")} MicXu để đổi ${pkgName}. Bấm "Nạp MicXu" ở góc trên nhé!`,
            });
            return;
        }
        setBusyAction(`vip-${packageId}`);
        setFeedback(null);
        try {
            const res = await playerAuthService.buyVipPass(packageId);
            auth?.updatePlayerState(res.player);
            onWalletChange({
                walletCode: res.player.walletCode,
                displayName: res.player.displayName,
                coinBalance: res.player.coinBalance,
                totalCoinsEarned: res.player.totalCoinsEarned,
                totalGiftsSent: res.player.totalGiftsSent,
                checkinStreak: res.player.checkinStreak,
                checkedInToday: res.player.checkedInToday,
                nextCheckinDay: res.player.nextCheckinDay,
                inventory: res.player.inventory,
            });
            setFeedback({
                type: "success",
                text: `🎉 Đã đổi ${pkgName} (-${res.coinsSpent} MicXu)! Quyền Chủ Phòng VIP 8 người đã gắn thẳng vào tài khoản của bạn!`,
            });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Chưa đổi được Vé Phòng VIP lúc này.") });
        } finally {
            setBusyAction(null);
        }
    };

    const freeGifts = (localCatalog?.gifts ?? []).filter((g) => g.category === "FREE");
    const vipGifts = (localCatalog?.gifts ?? []).filter((g) => g.category !== "FREE");
    const schedule = localCatalog?.checkinSchedule ?? [];
    const vipExpiryText = player?.vipActive && player.vipExpiresAt
        ? new Date(player.vipExpiresAt).toLocaleString("vi-VN", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        })
        : null;

    return (
        <>
            <Modal
                title="Ví MicXu · Điểm Danh, Cửa Hàng Quà & Vé Phòng VIP"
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
                                        {(effectiveWallet?.coinBalance ?? 0).toLocaleString("vi-VN")} Xu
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
                            {player && (
                                <div className="kb-wallet-pill">
                                    <PixelIcon name="crown" size={16} />
                                    <div>
                                        <span className="kb-wallet-pill__label">Vé Chủ Phòng VIP</span>
                                        <strong className="kb-wallet-pill__val">
                                            {vipExpiryText ? `Đến ${vipExpiryText}` : "Chưa kích hoạt"}
                                        </strong>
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
                            Nạp MicXu (từ 3k)
                        </button>
                    </div>

                    <div className="kb-gift-tabs" role="tablist" aria-label="Điểm danh, Cửa hàng quà và Vé Phòng">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "checkin"}
                            className={`kb-gift-tab${tab === "checkin" ? " is-active" : ""}`}
                            onClick={() => setTab("checkin")}
                        >
                            <PixelIcon name="star" size={15} />
                            Điểm danh 7 ngày
                            {effectiveWallet && !effectiveWallet.checkedInToday && (
                                <span className="kb-notif-dot" aria-label="Chưa điểm danh" />
                            )}
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab === "shop"}
                            className={`kb-gift-tab${tab === "shop" ? " is-active" : ""}`}
                            onClick={() => setTab("shop")}
                        >
                            <PixelIcon name="gift" size={15} />
                            Cửa hàng Quà ({localCatalog?.gifts.length ?? 8})
                        </button>
                        {player && (
                            <button
                                type="button"
                                role="tab"
                                aria-selected={tab === "vip"}
                                className={`kb-gift-tab${tab === "vip" ? " is-active" : ""}`}
                                onClick={() => setTab("vip")}
                            >
                                <PixelIcon name="crown" size={15} />
                                🎟️ Vé Phòng VIP (MicXu)
                            </button>
                        )}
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
                                <strong>MicXu</strong> mua quà VIP hoặc đổi <strong>Vé Phòng VIP</strong>! Mốc ngày 7 tặng ngay{" "}
                                <strong>🎆 Pháo Hoa + 100 Xu</strong>.
                            </p>

                            <div className="kb-checkin-grid">
                                {schedule.map((item) => {
                                    const streak = effectiveWallet?.checkinStreak ?? 0;
                                    const checkedToday = Boolean(effectiveWallet?.checkedInToday);
                                    const nextDay = effectiveWallet?.nextCheckinDay ?? 1;
                                    const claimed = checkedToday ? item.day <= streak : item.day < nextDay;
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
                                disabled={Boolean(effectiveWallet?.checkedInToday) || busyAction === "checkin"}
                                onClick={() => void handleCheckin()}
                            >
                                <PixelIcon name={effectiveWallet?.checkedInToday ? "check" : "sparkles"} size={17} />
                                {busyAction === "checkin"
                                    ? "Đang nhận quà điểm danh..."
                                    : effectiveWallet?.checkedInToday
                                        ? `Đã điểm danh hôm nay (Chuỗi ${effectiveWallet.checkinStreak}/7 ngày) · Hẹn ngày mai!`
                                        : `Điểm danh Ngày ${effectiveWallet?.nextCheckinDay ?? 1} · Nhận Quà Free & Xu ngay!`}
                            </button>
                        </div>
                    ) : tab === "vip" ? (
                        <div className="kb-vip-shop">
                            <p className="p-tiny p-muted" style={{ margin: 0 }}>
                                Dùng <strong>MicXu</strong> trong tài khoản (từ Nạp Xu hoặc Điểm danh 7 ngày) để kích hoạt{" "}
                                <strong>Vé Chủ Phòng VIP</strong>: mở phòng <strong>8 người</strong>, tự chỉnh số vòng &amp;
                                giây đập nút, cộng dồn thời hạn, gắn thẳng vào tài khoản (tối đa 1 phòng VIP mở cùng lúc để
                                chống xài ké).
                            </p>
                            <div className="kb-vip-pkg-grid">
                                {vipPackages.map((pkg) => {
                                    const canAfford = (effectiveWallet?.coinBalance ?? 0) >= pkg.coinPrice;
                                    return (
                                        <div
                                            key={pkg.id}
                                            className={`kb-vip-pkg-card${pkg.id === "MONTH_1" ? " kb-vip-pkg-card--best" : ""}`}
                                        >
                                            <div className="kb-vip-pkg-card__top">
                                                <strong>🎟️ {pkg.name}</strong>
                                                <span className="p-chip p-chip--mustard">{pkg.badgeTag}</span>
                                            </div>
                                            <p className="p-tiny">{pkg.subtitle}</p>
                                            <div className="kb-vip-pkg-card__price">
                                                🪙 <strong>{pkg.coinPrice.toLocaleString("vi-VN")}</strong> MicXu
                                            </div>
                                            <button
                                                type="button"
                                                className={`pbtn pbtn--block pbtn--sm ${canAfford ? "pbtn--primary" : "pbtn--secondary"}`}
                                                disabled={busyAction !== null}
                                                onClick={() => void handleBuyVipPackage(pkg.id, pkg.coinPrice, pkg.name)}
                                            >
                                                {busyAction === `vip-${pkg.id}`
                                                    ? "Đang kích hoạt..."
                                                    : canAfford
                                                        ? `Đổi ngay (${pkg.coinPrice} Xu)`
                                                        : `Thiếu ${(pkg.coinPrice - (effectiveWallet?.coinBalance ?? 0)).toLocaleString("vi-VN")} Xu · Nạp thêm`}
                                            </button>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    ) : (
                        <div className="kb-shop-sections">
                            <div className="kb-shop-group">
                                <h3 className="kb-shop-group__title">
                                    <span>🌹 Quà Cổ Vũ (Có thể nhận FREE khi điểm danh)</span>
                                </h3>
                                <div className="kb-shop-grid">
                                    {freeGifts.map((gift) => {
                                        const owned = effectiveWallet?.inventory[gift.id] ?? 0;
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
                                        const owned = effectiveWallet?.inventory[gift.id] ?? 0;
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
                    initialPurpose="TOPUP_MICXU"
                    defaultPayerName={player?.displayName || playerName}
                    roomId={roomId}
                    onClose={() => setDonateOpen(false)}
                    onPassActivated={(code, type) => {
                        onPassActivated?.(code, type);
                        if (auth?.refreshProfile) {
                            void auth.refreshProfile();
                        }
                    }}
                />
            )}
        </>
    );
}
