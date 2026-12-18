import { useCallback, useEffect, useRef, useState } from "react";
import { giftService } from "../../services/giftService";
import { getApiErrorCode } from "../../services/apiError";
import type {
    GiftCatalogResponse,
    GiftItem,
    WalletState,
} from "../../types/room";
import type { User } from "../../types/user";
import { useOptionalPlayerAuth } from "../../context/PlayerAuthContext";
import PixelIcon from "../ui/PixelIcon";
import type { GiftShopTab } from "./GiftShopModal";

interface GiftRoomBarProps {
    roomId: string;
    userId: string;
    userName: string;
    players: User[];
    activeSinger: User | null;
    wallet: WalletState | null;
    catalog: GiftCatalogResponse | null;
    onWalletChange: (wallet: WalletState) => void;
    onOpenShop: (tab: GiftShopTab) => void;
    onNotify: (type: "success" | "error", text: string) => void;
}

export default function GiftRoomBar({
    roomId,
    userId,
    userName,
    players,
    activeSinger,
    wallet,
    catalog,
    onWalletChange,
    onOpenShop,
    onNotify,
}: GiftRoomBarProps) {
    const auth = useOptionalPlayerAuth();
    const isGuestLocked = Boolean(auth && !auth.player);
    const [selectedTargetId, setSelectedTargetId] = useState<string>("AUTO");
    const [sendingGiftId, setSendingGiftId] = useState<string | null>(null);
    const stripRef = useRef<HTMLDivElement | null>(null);
    const [canScrollLeft, setCanScrollLeft] = useState(false);
    const [canScrollRight, setCanScrollRight] = useState(false);

    const updateStripScrollState = useCallback(() => {
        const el = stripRef.current;
        if (!el) return;
        setCanScrollLeft(el.scrollLeft > 4);
        setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
    }, []);

    const giftsCount = catalog?.gifts?.length ?? 0;

    useEffect(() => {
        if (isGuestLocked) return;
        updateStripScrollState();
        const el = stripRef.current;
        if (!el) return;
        const onResize = () => updateStripScrollState();
        window.addEventListener("resize", onResize);
        let observer: ResizeObserver | null = null;
        if (typeof ResizeObserver !== "undefined") {
            observer = new ResizeObserver(() => updateStripScrollState());
            observer.observe(el);
        }
        return () => {
            window.removeEventListener("resize", onResize);
            observer?.disconnect();
        };
    }, [isGuestLocked, giftsCount, updateStripScrollState]);

    const scrollGiftStrip = (direction: -1 | 1) => {
        const el = stripRef.current;
        if (!el) return;
        const step = Math.max(180, Math.round(el.clientWidth * 0.65));
        if (typeof el.scrollBy === "function") {
            el.scrollBy({ left: direction * step, behavior: "smooth" });
        } else {
            el.scrollLeft += direction * step;
        }
        window.setTimeout(updateStripScrollState, 180);
    };

    if (isGuestLocked) {
        return (
            <section className="kb-gift-bar kb-gift-bar--guest" aria-label="Tặng quà sân khấu dành cho tài khoản">
                <div className="kb-gift-guest-cta">
                    <span>
                        🎁 <strong>Khách chơi nhanh:</strong> Đăng ký tài khoản 10 giây để nhận 2 Hoa Hồng Free, điểm danh 7 ngày &amp; tặng quà sân khấu!
                    </span>
                    <button
                        type="button"
                        className="pbtn pbtn--primary pbtn--sm"
                        onClick={() =>
                            auth?.openAuthModal(
                                "register",
                                "Đăng ký ngay để nhận 2 Hoa Hồng Free, thả quà cổ vũ ca sĩ và kết bạn trong phòng!"
                            )
                        }
                    >
                        <PixelIcon name="sparkles" size={14} />
                        Đăng ký / Đăng nhập
                    </button>
                </div>
            </section>
        );
    }

    const resolveTarget = (): { targetUserId: string; targetName: string } => {
        if (selectedTargetId === "ALL") {
            return { targetUserId: "ALL", targetName: "Cả phòng" };
        }
        if (selectedTargetId !== "AUTO") {
            const explicit = players.find((p) => p.userId === selectedTargetId);
            if (explicit) {
                return { targetUserId: explicit.userId, targetName: explicit.userName };
            }
        }
        if (activeSinger) {
            return { targetUserId: activeSinger.userId, targetName: activeSinger.userName };
        }
        const other = players.find((p) => p.userId !== userId);
        if (other) {
            return { targetUserId: other.userId, targetName: other.userName };
        }
        return { targetUserId: "ALL", targetName: "Cả phòng" };
    };

    const handleSendGift = async (gift: GiftItem) => {
        if (!wallet || sendingGiftId) return;
        const owned = wallet.inventory[gift.id] ?? 0;
        if (owned <= 0 && wallet.coinBalance < gift.coinPrice) {
            onNotify(
                "error",
                `Cần ${gift.coinPrice} MicXu để tặng ${gift.emoji} ${gift.name}. Điểm danh Free hoặc nạp thêm Xu nhé!`
            );
            onOpenShop(wallet.checkedInToday ? "shop" : "checkin");
            return;
        }
        const target = resolveTarget();
        setSendingGiftId(gift.id);
        try {
            const res = await giftService.sendGift({
                walletCode: wallet.walletCode,
                roomId,
                senderUserId: userId,
                senderName: userName,
                targetUserId: target.targetUserId,
                targetName: target.targetName,
                giftId: gift.id,
                quantity: 1,
            });
            onWalletChange(res.wallet);
        } catch (err) {
            const code = getApiErrorCode(err);
            if (code === "INSUFFICIENT_COINS") {
                onNotify("error", "Không đủ MicXu! Hãy điểm danh hoặc nạp thêm Xu nhé.");
                onOpenShop("shop");
            } else {
                onNotify("error", "Chưa gửi được quà lúc này. Bạn thử lại nhé!");
            }
        } finally {
            setSendingGiftId(null);
        }
    };

    const gifts = catalog?.gifts ?? [];
    const autoLabel = activeSinger
        ? `🎤 Ca sĩ: ${activeSinger.userName}`
        : players.find((p) => p.userId !== userId)
            ? `Tự động: ${players.find((p) => p.userId !== userId)?.userName}`
            : "✨ Cả phòng";

    return (
        <section className="kb-gift-bar" aria-label="Thanh tặng quà sân khấu">
            <div className="kb-gift-bar__top">
                <div className="kb-gift-bar__wallet">
                    <span className="kb-coin-chip">
                        <PixelIcon name="coin" size={13} />
                        <strong>{(wallet?.coinBalance ?? 0).toLocaleString("vi-VN")}</strong> Xu
                    </span>
                    <label className="kb-gift-target-wrap">
                        <span className="kb-gift-target-label">Tặng cho:</span>
                        <select
                            className="kb-gift-target-select"
                            aria-label="Chọn người nhận quà"
                            value={selectedTargetId}
                            onChange={(e) => setSelectedTargetId(e.target.value)}
                        >
                            <option value="AUTO">{autoLabel}</option>
                            <option value="ALL">✨ Cả phòng</option>
                            {players.map((p) => (
                                <option key={p.userId} value={p.userId}>
                                    {p.userName}
                                    {p.userId === userId ? " (Bạn)" : ""}
                                </option>
                            ))}
                        </select>
                    </label>
                </div>

                <div className="kb-gift-bar__actions">
                    <button
                        type="button"
                        className="pbtn pbtn--sm kb-gift-checkin-btn"
                        onClick={() => onOpenShop("checkin")}
                    >
                        <PixelIcon name="star" size={13} />
                        Điểm danh Free
                        {wallet && !wallet.checkedInToday && <span className="kb-notif-dot" />}
                    </button>
                    <button
                        type="button"
                        className="pbtn pbtn--secondary pbtn--sm"
                        onClick={() => onOpenShop("shop")}
                    >
                        <PixelIcon name="gift" size={13} />
                        Cửa hàng · Nạp Xu
                    </button>
                </div>
            </div>

            <div
                className={`kb-gift-strip-shell${canScrollLeft ? " has-left-fade" : ""}${canScrollRight ? " has-right-fade" : ""}`}
            >
                {canScrollLeft && (
                    <button
                        type="button"
                        className="kb-gift-scroll-btn kb-gift-scroll-btn--left"
                        aria-label="Xem quà phía trước"
                        onClick={() => scrollGiftStrip(-1)}
                    >
                        ‹
                    </button>
                )}
                <div
                    ref={stripRef}
                    className="kb-gift-strip"
                    role="group"
                    aria-label="Danh sách quà tặng nhanh"
                    onScroll={updateStripScrollState}
                >
                    {gifts.map((gift) => {
                        const owned = wallet?.inventory[gift.id] ?? 0;
                        const isSending = sendingGiftId === gift.id;
                        const tierClass =
                            gift.tier === "PREMIUM"
                                ? " kb-gift-btn--premium"
                                : gift.tier === "VIP"
                                    ? " kb-gift-btn--vip"
                                    : "";
                        return (
                            <button
                                key={gift.id}
                                type="button"
                                className={`kb-gift-btn${tierClass}`}
                                disabled={!wallet || isSending}
                                title={`${gift.name} — ${gift.description}`}
                                onClick={() => void handleSendGift(gift)}
                            >
                                <span className="kb-gift-btn__emoji" aria-hidden="true">
                                    {gift.emoji}
                                </span>
                                <span className="kb-gift-btn__name">{gift.name}</span>
                                {owned > 0 ? (
                                    <span className="kb-gift-btn__badge kb-gift-btn__badge--free">
                                        x{owned} FREE
                                    </span>
                                ) : (
                                    <span className="kb-gift-btn__badge kb-gift-btn__badge--coin">
                                        🪙 {gift.coinPrice}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
                {canScrollRight && (
                    <button
                        type="button"
                        className="kb-gift-scroll-btn kb-gift-scroll-btn--right"
                        aria-label="Xem thêm quà tặng"
                        onClick={() => scrollGiftStrip(1)}
                    >
                        ›
                    </button>
                )}
            </div>
        </section>
    );
}
