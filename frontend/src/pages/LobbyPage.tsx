import { useEffect, useRef, useState } from "react";
import axios from "axios";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { MAX_USER_NAME_LENGTH } from "../constants/game";
import { getApiErrorCode, getApiErrorMessage, roomService } from "../services/roomService";
import type { RoomSummary, GiftCatalogResponse, WalletState } from "../types/room";
import { giftService } from "../services/giftService";
import { adminService } from "../services/adminService";
import Toast from "../components/ui/Toast";
import PixelIcon from "../components/ui/PixelIcon";
import PlayerAvatar from "../components/player/PlayerAvatar";
import WelcomeAuthGate from "../components/player/WelcomeAuthGate";
import Mascot from "../components/ui/Mascot";
import LobbyModal, { type PlayMode } from "../components/lobby/LobbyModal";
import { useToast } from "../hooks/useToast";
import { storage } from "../utils/storage";
import { normalizeRoomCode } from "../utils/roomCode";
import { preloadVideo } from "../utils/videoPreload";
import SoloChallengeModal from "../components/solo/SoloChallengeModal";
import SupporterTipBox from "../components/support/SupporterTipBox";
import GiftShopModal, { type GiftShopTab } from "../components/gift/GiftShopModal";
import { useOptionalPlayerAuth } from "../context/PlayerAuthContext";

export default function LobbyPage() {
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const incomingFriendCount = auth?.friendsDashboard?.incomingRequests?.length ?? 0;

    const [roomName, setRoomName] = useState(() => storage.getRoomName());
    const [userName, setUserName] = useState(() => player?.displayName || storage.getUserName() || "");
    const [pendingName, setPendingName] = useState(() => player?.displayName || storage.getUserName() || "");
    const [joinId, setJoinId] = useState("");
    const [rooms, setRooms] = useState<RoomSummary[]>([]);
    const { toast, showToast, clearToast } = useToast();
    const [showNameGate, setShowNameGate] = useState(() => !player && !storage.getUserName());
    const [guestEntered, setGuestEntered] = useState(() => storage.isGuestEntered());
    const [isVerifiedAdmin, setIsVerifiedAdmin] = useState(false);
    const [playMode, setPlayMode] = useState<PlayMode>(null);
    const [creatingRoom, setCreatingRoom] = useState(false);
    const [joiningRoom, setJoiningRoom] = useState(false);
    const [joinError, setJoinError] = useState<string | null>(null);
    const createLockRef = useRef(false);
    const joinLockRef = useRef(false);
    const [refreshTick, setRefreshTick] = useState(0);
    const [refreshing, setRefreshing] = useState(false);
    const [soloOpen, setSoloOpen] = useState(false);
    const [giftShopOpen, setGiftShopOpen] = useState(false);
    const [giftShopTab, setGiftShopTab] = useState<GiftShopTab>("checkin");
    const [wallet, setWallet] = useState<WalletState | null>(null);
    const [giftCatalog, setGiftCatalog] = useState<GiftCatalogResponse | null>(null);
    const [passCode, setPassCode] = useState(() => storage.getPassCode());
    const [passType, setPassType] = useState(() => storage.getPassType());
    const [customMaxRounds, setCustomMaxRounds] = useState(5);
    const [customBuzzerSeconds, setCustomBuzzerSeconds] = useState(5);
    const [activeVipConflict, setActiveVipConflict] = useState<{ roomId: string; roomName: string } | null>(null);
    const [searchParams] = useSearchParams();
    const joinQuery = searchParams.get("join")?.trim() || "";
    const [pendingJoinRoomId, setPendingJoinRoomId] = useState<string>(() => {
        const resolved = joinQuery || storage.getPendingRoomId().trim();
        if (resolved) {
            storage.setPendingRoomId(resolved);
        }
        return resolved;
    });
    const navigatingToInviteRef = useRef(false);
    const consumedRoomErrorRef = useRef<string | null>(null);
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        const state = location.state as { roomError?: string } | null;
        const roomError = state?.roomError?.trim();
        if (!roomError || consumedRoomErrorRef.current === roomError) return;
        consumedRoomErrorRef.current = roomError;
        showToast("error", roomError);
        navigate(location.pathname + location.search, { replace: true, state: null });
    }, [location.pathname, location.search, location.state, navigate, showToast]);

    useEffect(() => {
        if (!joinQuery || navigatingToInviteRef.current) return;
        storage.setPendingRoomId(joinQuery);
        setPendingJoinRoomId(joinQuery);
    }, [joinQuery]);

    useEffect(() => {
        if (player) {
            setUserName(player.displayName);
            setPendingName(player.displayName);
            setShowNameGate(false);
            setWallet({
                walletCode: player.walletCode,
                displayName: player.displayName,
                coinBalance: player.coinBalance,
                totalCoinsEarned: player.totalCoinsEarned,
                totalGiftsSent: player.totalGiftsSent,
                checkinStreak: player.checkinStreak,
                checkedInToday: player.checkedInToday,
                nextCheckinDay: player.nextCheckinDay,
                inventory: player.inventory,
            });
        } else {
            setWallet(null);
            setGuestEntered(storage.isGuestEntered());
        }
    }, [player]);

    useEffect(() => {
        if (!storage.isAdminSessionHint()) {
            setIsVerifiedAdmin(false);
            return;
        }
        let active = true;
        adminService
            .me()
            .then(() => {
                if (active) setIsVerifiedAdmin(true);
            })
            .catch(() => {
                storage.setAdminSessionHint(false);
                if (active) setIsVerifiedAdmin(false);
            });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        let active = true;
        giftService
            .getCatalog()
            .then((cat) => {
                if (active) setGiftCatalog(cat);
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (!pendingJoinRoomId || navigatingToInviteRef.current) return;
        const existingName = storage.getUserName().trim();
        if (existingName && !showNameGate) {
            navigatingToInviteRef.current = true;
            storage.clearPendingRoomId();
            navigate(`/room/${encodeURIComponent(pendingJoinRoomId)}`, { replace: true });
        }
    }, [navigate, pendingJoinRoomId, showNameGate]);

    useEffect(() => {
        if (playMode !== "public") return;
        let active = true;
        const fetchRooms = async () => {
            try {
                const data = await roomService.listRooms();
                if (active) setRooms(data);
            } catch (error) {
                console.error("Failed to fetch rooms", error);
                if (active) setRooms([]);
            } finally {
                if (active) setRefreshing(false);
            }
        };
        fetchRooms();
        // Poll only while the public-room list is on screen; an idle lobby tab
        // should not burn the per-IP rate limit.
        const intervalId = setInterval(fetchRooms, 4000);
        return () => {
            active = false;
            clearInterval(intervalId);
        };
    }, [playMode, refreshTick]);

    const handleRefreshRooms = () => {
        setRefreshing(true);
        setRefreshTick(tick => tick + 1);
    };

    const ensureName = () => {
        if (!userName.trim()) {
            setShowNameGate(true);
            return false;
        }
        return true;
    };

    const handleCreate = async () => {
        if (createLockRef.current || creatingRoom || !ensureName()) return;
        if (!roomName.trim()) {
            showToast("error", "Hãy nhập tên phòng.");
            return;
        }
        createLockRef.current = true;
        storage.setRoomName(roomName.trim());
        storage.setUserName(userName.trim());
        setCreatingRoom(true);
        setActiveVipConflict(null);
        try {
            const activePass = passCode || storage.getPassCode() || undefined;
            const activeType = passType || storage.getPassType();
            const isVipHost = Boolean(
                player?.vipActive || (activePass && (activeType === "PARTY_PASS" || activeType === "PREMIUM"))
            );
            const data = await roomService.createRoom(roomName.trim(), userName.trim(), {
                passCode: player?.vipActive ? undefined : activePass,
                customMaxRounds: isVipHost ? customMaxRounds : undefined,
                customBuzzerSeconds: isVipHost ? customBuzzerSeconds : undefined,
            });
            storage.setUserId(data.user.userId);
            storage.setRoomName(data.room.roomName);
            storage.setRoomId(data.room.roomId);
            storage.setSessionToken(data.sessionToken);
            if (data.room.upcomingVideoUrl) {
                preloadVideo(data.room.upcomingVideoUrl);
            }
            navigate(`/room/${data.room.roomId}`);
        } catch (error) {
            console.error("Failed to create room", error);
            if (getApiErrorCode(error) === "VIP_ROOM_ALREADY_ACTIVE" && axios.isAxiosError(error)) {
                const payload = error.response?.data as { existingRoomId?: string; existingRoomName?: string } | undefined;
                if (payload?.existingRoomId) {
                    setActiveVipConflict({
                        roomId: payload.existingRoomId,
                        roomName: payload.existingRoomName || payload.existingRoomId,
                    });
                }
            }
            showToast("error", getApiErrorMessage(error, "Không thể tạo phòng. Vui lòng thử lại."));
        } finally {
            createLockRef.current = false;
            setCreatingRoom(false);
        }
    };

    const handleJoinRoom = async (roomIdToJoin: string) => {
        if (joinLockRef.current || joiningRoom || !ensureName()) return;
        const targetRoomId = normalizeRoomCode(roomIdToJoin);
        if (!targetRoomId) {
            const msg = "Vui lòng nhập ID phòng (ví dụ: a1b2c3d4).";
            setJoinError(msg);
            showToast("error", msg);
            return;
        }
        joinLockRef.current = true;
        setJoinError(null);
        storage.setUserName(userName.trim());
        setJoiningRoom(true);
        try {
            const activePass = passCode || storage.getPassCode() || undefined;
            const data = await roomService.joinRoom(targetRoomId, userName.trim(), activePass);
            storage.setUserId(data.user.userId);
            storage.setRoomName(data.room.roomName);
            storage.setRoomId(data.room.roomId);
            storage.setSessionToken(data.sessionToken);
            if (data.room.upcomingVideoUrl) {
                preloadVideo(data.room.upcomingVideoUrl);
            }
            navigate(`/room/${data.room.roomId}`);
        } catch (error) {
            const code = getApiErrorCode(error);
            let errText = getApiErrorMessage(error, "Không thể tham gia phòng. Vui lòng thử lại.");
            if (code === "ROOM_NOT_FOUND") {
                errText = "Không tìm thấy phòng. Vui lòng kiểm tra lại ID.";
            } else if (code === "ROOM_FULL") {
                errText = "Phòng đã đầy. Vui lòng chọn phòng khác.";
            } else if (code === "ROOM_PLAYING") {
                errText = "Phòng đang chơi, vui lòng chọn phòng khác.";
            } else if (code === "RATE_LIMITED") {
                errText = "Bạn thao tác quá nhanh, vui lòng thử lại sau.";
            } else {
                console.error("Failed to join room", error);
            }
            setJoinError(errText);
            showToast("error", errText);
        } finally {
            joinLockRef.current = false;
            setJoiningRoom(false);
        }
    };

    const handleSaveName = () => {
        const trimmed = pendingName.trim();
        if (!trimmed) {
            showToast("error", "Tên không được để trống.");
            return;
        }
        if (trimmed.length > MAX_USER_NAME_LENGTH) {
            showToast("error", `Tên tối đa ${MAX_USER_NAME_LENGTH} ký tự.`);
            return;
        }
        storage.setUserName(trimmed);
        setUserName(trimmed);
        setPendingName(trimmed);
        setShowNameGate(false);

        const targetRoom = pendingJoinRoomId
            || joinQuery
            || storage.getPendingRoomId().trim();
        if (targetRoom) {
            navigatingToInviteRef.current = true;
            storage.clearPendingRoomId();
            navigate(`/room/${encodeURIComponent(targetRoom)}`, { replace: true });
            return;
        }
        showToast("success", "Đã lưu tên hiển thị.");
    };

    const storedName = storage.getUserName();
    const avatarSeed = storage.getUserId() || userName || "meo-sanh";

    const handleEnterGuestFromWelcome = (chosenName: string) => {
        const clean = chosenName.trim();
        storage.setUserName(clean);
        storage.setGuestEntered(true);
        setUserName(clean);
        setPendingName(clean);
        setGuestEntered(true);
        setShowNameGate(false);
    };

    if (auth?.loading) {
        return (
            <main className="lobby-page">
                <div className="kb-welcome-loading">
                    <Mascot size={72} pokeable={false} />
                    <p>Đang tải tài khoản...</p>
                </div>
            </main>
        );
    }

    if (auth && !player && !guestEntered && !pendingJoinRoomId) {
        return <WelcomeAuthGate onEnterGuest={handleEnterGuestFromWelcome} />;
    }

    return (
        <main className="lobby-page">
            <div className="lobby-stack">
                {isVerifiedAdmin && (
                    <div className="lobby-admin-bar">
                        <button
                            type="button"
                            className="pbtn pbtn--sm lobby-admin-btn"
                            onClick={() => navigate("/admin")}
                        >
                            <PixelIcon name="gear" size={16} />
                            Quản lý nhạc
                        </button>
                    </div>
                )}

                {toast && (
                    <Toast
                        message={toast.text}
                        type={toast.type}
                        onClose={clearToast}
                    />
                )}

                <section className="lobby-card" aria-label="Sảnh chờ Karaoke Battle">
                <div className="p-window-bar">
                    <span className="p-window-dots" aria-hidden="true">
                        <i /><i /><i />
                    </span>
                    <span className="p-window-title pixel-label">karaoke-battle.exe</span>
                    <span className="p-window-title pixel-label">cozy edition</span>
                </div>

                <div className="lobby-card-body lobby-card-body--centered">
                    <div className="lobby-topline lobby-topline--centered">
                        <div className="lobby-brand-center">
                            <div className="lobby-title-row lobby-title-row--centered">
                                <Mascot size={54} pokeable={false} className="lobby-hero-mascot" />
                                <h1 className="lobby-title">Karaoke Battle</h1>
                            </div>
                            <p className="lobby-subtitle lobby-subtitle--centered">
                                Hát cùng bạn bè · Chấm điểm bằng AI
                            </p>
                        </div>
                        <div className="lobby-name-zone lobby-name-zone--centered">
                            {player ? (
                                <>
                                    <button
                                        type="button"
                                        className="p-chip p-chip--sage kb-account-chip-btn"
                                        onClick={() => auth?.openProfileModal()}
                                        title="Mở hồ sơ & Đổi Avatar"
                                    >
                                        <PlayerAvatar
                                            avatarUrl={player.avatarUrl}
                                            seed={player.id}
                                            size={22}
                                            online
                                            ring={player.isPremium ? "premium" : player.vipActive ? "vip" : "none"}
                                        />
                                        <span>{player.displayName}</span>
                                        {player.isPremium && <span className="kb-badge-chip kb-badge-chip--premium">👑</span>}
                                    </button>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--sm"
                                        onClick={() => auth?.openProfileModal()}
                                    >
                                        <PixelIcon name="edit" size={14} />
                                        Hồ sơ · Avatar
                                    </button>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--sm kb-gift-checkin-btn"
                                        onClick={() => auth?.openFriendsDrawer("friends", null)}
                                    >
                                        <PixelIcon name="users" size={14} />
                                        Bạn bè
                                        {incomingFriendCount > 0 && <span className="kb-notif-dot" />}
                                    </button>
                                </>
                            ) : (
                                <>
                                    {userName && (
                                        <span className="p-chip p-chip--sage">
                                            <PlayerAvatar seed={avatarSeed} size={20} />
                                            {userName}
                                            <span className="kb-guest-tag">Khách</span>
                                        </span>
                                    )}
                                    <button
                                        type="button"
                                        className="pbtn pbtn--sm"
                                        onClick={() => {
                                            setPendingName(userName);
                                            setShowNameGate(true);
                                        }}
                                    >
                                        <PixelIcon name="edit" size={14} />
                                        Đổi tên
                                    </button>
                                    {auth && (
                                        <button
                                            type="button"
                                            className="pbtn pbtn--primary pbtn--sm"
                                            onClick={() => auth.openAuthModal("login")}
                                        >
                                            <PixelIcon name="sparkles" size={14} />
                                            Đăng nhập / Đăng ký
                                        </button>
                                    )}
                                </>
                            )}
                        </div>
                    </div>

                    <div className="lobby-play-deck">
                        <div className="lobby-form">
                            <div className="lobby-create-row">
                                <input
                                    id="lobby-room-name"
                                    aria-label="Tên phòng mới"
                                    className="p-input"
                                    type="text"
                                    placeholder="Nhập tên phòng mới (VD: Đêm nhạc mưa bay)"
                                    value={roomName}
                                    maxLength={32}
                                    onChange={(e) => setRoomName(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                                            e.preventDefault();
                                            void handleCreate();
                                        }
                                    }}
                                />
                                <button
                                    type="button"
                                    className="pbtn pbtn--primary"
                                    onClick={handleCreate}
                                    disabled={creatingRoom}
                                >
                                    <PixelIcon name="sparkles" size={16} />
                                    {creatingRoom ? "Đang mở..." : "Tạo phòng"}
                                </button>
                            </div>

                            {activeVipConflict && (
                                <div className="kb-inline-error kb-vip-conflict-banner" role="alert">
                                    <span>
                                        Phòng VIP <strong>{activeVipConflict.roomName}</strong> của bạn vẫn đang mở.
                                    </span>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--sm"
                                        onClick={() => void handleJoinRoom(activeVipConflict.roomId)}
                                    >
                                        Vào lại phòng cũ
                                    </button>
                                </div>
                            )}

                            {(player?.vipActive || (passCode && (passType === "PARTY_PASS" || passType === "PREMIUM"))) && (
                                <div className="kb-party-rules" aria-label="Tùy chỉnh luật Vé Chủ Phòng VIP">
                                    <div className="kb-party-rules__field">
                                        <label className="p-tiny" htmlFor="vip-max-rounds">
                                            Số vòng hát (VIP 3–10)
                                        </label>
                                        <input
                                            id="vip-max-rounds"
                                            className="p-input"
                                            type="number"
                                            min={3}
                                            max={10}
                                            value={customMaxRounds}
                                            onChange={(e) => setCustomMaxRounds(Number(e.target.value) || 5)}
                                        />
                                    </div>
                                    <div className="kb-party-rules__field">
                                        <label className="p-tiny" htmlFor="vip-buzzer-sec">
                                            Giây đập nút (VIP 3–10s)
                                        </label>
                                        <input
                                            id="vip-buzzer-sec"
                                            className="p-input"
                                            type="number"
                                            min={3}
                                            max={10}
                                            value={customBuzzerSeconds}
                                            onChange={(e) => setCustomBuzzerSeconds(Number(e.target.value) || 5)}
                                        />
                                    </div>
                                </div>
                            )}

                            <div className="p-divider">hoặc</div>

                            <div className="lobby-mode-grid">
                                <button
                                    type="button"
                                    className="pbtn pbtn--secondary pbtn--block"
                                    onClick={() => setPlayMode("menu")}
                                >
                                    <PixelIcon name="users" size={18} />
                                    Chơi với mọi người
                                </button>

                                <button
                                    type="button"
                                    className="pbtn pbtn--primary pbtn--block kb-solo-cta"
                                    onClick={() => setSoloOpen(true)}
                                >
                                    <PixelIcon name="mic" size={18} />
                                    Thử thách Solo
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
                </section>

                <div className="lobby-bento-grid">
                    <section className="p-panel kb-lobby-wallet-panel" aria-label="Ví MicXu, Điểm Danh Free và Cửa Hàng Quà">
                        <div className="p-panel-head">
                            <PixelIcon name="gift" size={16} />
                            <span>{player ? "Ví MicXu & Quà Tặng" : "Tài khoản & Quà Free"}</span>
                        </div>
                        <div className="p-panel-body kb-lobby-wallet-body">
                            {player ? (
                                <>
                                    <div className="kb-wallet-stat-grid">
                                        <div className="kb-wallet-stat-tile kb-wallet-stat-tile--gold">
                                            <span className="kb-wallet-stat-tile__val">
                                                🪙 {player.coinBalance.toLocaleString("vi-VN")}
                                            </span>
                                            <span className="kb-wallet-stat-tile__lbl">MicXu</span>
                                        </div>
                                        <div className="kb-wallet-stat-tile">
                                            <span className="kb-wallet-stat-tile__val">
                                                🎁 {Object.values(player.inventory).reduce((s, q) => s + Math.max(0, q), 0)}
                                            </span>
                                            <span className="kb-wallet-stat-tile__lbl">Quà trong túi</span>
                                        </div>
                                        <div className="kb-wallet-stat-tile">
                                            <span className="kb-wallet-stat-tile__val">
                                                {player.vipActive ? "🎟️ VIP" : `🔥 ${player.checkinStreak}/7`}
                                            </span>
                                            <span className="kb-wallet-stat-tile__lbl">
                                                {player.vipActive ? "Chủ phòng VIP" : "Chuỗi điểm danh"}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="kb-streak-dots" aria-label={`Chuỗi điểm danh ${player.checkinStreak} trên 7 ngày`}>
                                        {[1, 2, 3, 4, 5, 6, 7].map((day) => {
                                            const done = day <= player.checkinStreak;
                                            const isNext = !player.checkedInToday && day === player.nextCheckinDay;
                                            return (
                                                <span
                                                    key={day}
                                                    className={`kb-streak-dot${done ? " is-done" : ""}${isNext ? " is-next" : ""}`}
                                                >
                                                    {done ? "✓" : `N${day}`}
                                                </span>
                                            );
                                        })}
                                    </div>
                                    <div className="kb-lobby-wallet-card__actions kb-lobby-wallet-card__actions--grid">
                                        <button
                                            type="button"
                                            className="pbtn pbtn--primary pbtn--sm kb-gift-checkin-btn"
                                            onClick={() => {
                                                setGiftShopTab("checkin");
                                                setGiftShopOpen(true);
                                            }}
                                        >
                                            <PixelIcon name="star" size={14} />
                                            {player.checkedInToday ? "Điểm danh" : "Điểm danh"}
                                            {!player.checkedInToday && <span className="kb-notif-dot" />}
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--secondary pbtn--sm"
                                            onClick={() => {
                                                setGiftShopTab("shop");
                                                setGiftShopOpen(true);
                                            }}
                                        >
                                            <PixelIcon name="gift" size={14} />
                                            Cửa hàng Quà
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--sm"
                                            onClick={() => {
                                                setGiftShopTab("vip");
                                                setGiftShopOpen(true);
                                            }}
                                        >
                                            <PixelIcon name="crown" size={14} />
                                            Vé VIP
                                        </button>
                                    </div>
                                </>
                            ) : (
                                <>
                                    <div className="kb-wallet-stat-grid">
                                        <div className="kb-wallet-stat-tile kb-wallet-stat-tile--gold">
                                            <span className="kb-wallet-stat-tile__val">🎁</span>
                                            <span className="kb-wallet-stat-tile__lbl">2 Hoa Hồng Free</span>
                                        </div>
                                        <div className="kb-wallet-stat-tile">
                                            <span className="kb-wallet-stat-tile__val">🖼️</span>
                                            <span className="kb-wallet-stat-tile__lbl">Đổi Avatar</span>
                                        </div>
                                        <div className="kb-wallet-stat-tile">
                                            <span className="kb-wallet-stat-tile__val">👥</span>
                                            <span className="kb-wallet-stat-tile__lbl">Kết bạn · Mời phòng</span>
                                        </div>
                                    </div>
                                    <p className="kb-guest-promo-text">
                                        Điểm danh 7 ngày tích <strong>MicXu</strong> đổi Vé Phòng VIP miễn phí.
                                    </p>
                                    <div className="kb-lobby-wallet-card__actions kb-lobby-wallet-card__actions--centered">
                                        <button
                                            type="button"
                                            className="pbtn pbtn--primary pbtn--sm"
                                            onClick={() => auth?.openAuthModal("register")}
                                        >
                                            <PixelIcon name="sparkles" size={14} />
                                            Đăng ký ngay
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--secondary pbtn--sm"
                                            onClick={() => auth?.openAuthModal("login")}
                                        >
                                            Đăng nhập
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    </section>

                    <SupporterTipBox
                        playerName={userName}
                        onPassChanged={(code, type) => {
                            setPassCode(code);
                            setPassType(type);
                            if (auth?.refreshProfile) {
                                void auth.refreshProfile();
                            }
                        }}
                    />
                </div>
            </div>

            <GiftShopModal
                open={giftShopOpen}
                initialTab={giftShopTab}
                playerName={userName}
                wallet={wallet}
                catalog={giftCatalog}
                onWalletChange={setWallet}
                onPassActivated={(code, type) => {
                    setPassCode(code);
                    setPassType(type);
                }}
                onClose={() => setGiftShopOpen(false)}
            />

            <SoloChallengeModal
                open={soloOpen}
                onClose={() => setSoloOpen(false)}
                playerName={userName}
                avatarSeed={avatarSeed}
                onRequireName={() => setShowNameGate(true)}
            />

            <LobbyModal
                showNameGate={showNameGate}
                hasStoredName={Boolean(storedName)}
                pendingJoinRoomId={pendingJoinRoomId}
                pendingName={pendingName}
                onPendingNameChange={setPendingName}
                onSaveName={handleSaveName}
                onCloseNameGate={() => setShowNameGate(false)}
                playMode={playMode}
                onPlayModeChange={(mode) => {
                    setPlayMode(mode);
                    setJoinError(null);
                }}
                joinId={joinId}
                onJoinIdChange={(value) => {
                    setJoinId(value);
                    if (joinError) setJoinError(null);
                }}
                joinError={joinError}
                onJoinRoom={handleJoinRoom}
                rooms={rooms}
                submitting={joiningRoom}
                refreshing={refreshing}
                onRefreshRooms={handleRefreshRooms}
            />
        </main>
    );
}
