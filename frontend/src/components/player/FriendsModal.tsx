import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "./PlayerAvatar";
import { friendService } from "../../services/friendService";
import { roomService } from "../../services/roomService";
import { getApiErrorMessage } from "../../services/apiError";
import { usePlayerAuth, type FriendsDrawerTab } from "../../context/PlayerAuthContext";
import type { PlayerSearchItem } from "../../types/player";
import { storage } from "../../utils/storage";

export default function FriendsModal() {
    const {
        player,
        friendsOpen,
        friendsTab,
        friendsRoomId,
        closeFriendsDrawer,
        friendsDashboard,
        refreshFriends,
        openAuthModal,
    } = usePlayerAuth();
    const navigate = useNavigate();

    const [tab, setTab] = useState<FriendsDrawerTab>(friendsTab);
    const [loading, setLoading] = useState(false);
    const [query, setQuery] = useState("");
    const [searching, setSearching] = useState(false);
    const [searchResults, setSearchResults] = useState<PlayerSearchItem[]>([]);
    const [hasSearched, setHasSearched] = useState(false);
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

    const playerId = player?.id ?? null;

    useEffect(() => {
        if (friendsOpen) {
            setTab(friendsTab);
            setFeedback(null);
            if (playerId) {
                setLoading(true);
                void refreshFriends().finally(() => setLoading(false));
            }
        }
    }, [friendsOpen, friendsTab, playerId, refreshFriends]);

    if (!friendsOpen) return null;

    if (!player) {
        return (
            <Modal title="Bạn bè Karaoke Battle" icon="users" onClose={closeFriendsDrawer}>
                <div className="kb-guest-lock-box">
                    <div className="kb-guest-lock-box__icon">🔒</div>
                    <h3>Tính năng Kết bạn dành riêng cho Tài khoản</h3>
                    <p>
                        Bạn đang chơi với tư cách <strong>Khách (Guest)</strong>. Khách không thể gửi lời mời kết bạn
                        và người khác cũng không thể kết bạn với tài khoản Khách.
                    </p>
                    <div className="kb-guest-lock-box__actions">
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--block"
                            onClick={() => {
                                closeFriendsDrawer();
                                openAuthModal(
                                    "register",
                                    "Tạo tài khoản trong 10 giây để kết bạn, đổi Avatar, điểm danh Free và mời bạn vào phòng!"
                                );
                            }}
                        >
                            <PixelIcon name="sparkles" size={16} />
                            Đăng ký / Đăng nhập ngay
                        </button>
                        <button
                            type="button"
                            className="pbtn pbtn--ghost pbtn--block pbtn--sm"
                            onClick={closeFriendsDrawer}
                        >
                            Tiếp tục chơi với tư cách Khách
                        </button>
                    </div>
                </div>
            </Modal>
        );
    }

    const friends = friendsDashboard?.friends ?? [];
    const incoming = friendsDashboard?.incomingRequests ?? [];
    const outgoing = friendsDashboard?.outgoingRequests ?? [];
    const blocked = friendsDashboard?.blocked ?? [];

    const runAction = async (key: string, fn: () => Promise<void>, successText?: string) => {
        if (busyKey) return;
        setBusyKey(key);
        setFeedback(null);
        try {
            await fn();
            await refreshFriends();
            if (successText) setFeedback({ type: "success", text: successText });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Thao tác thất bại, bạn thử lại nhé.") });
        } finally {
            setBusyKey(null);
        }
    };

    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = query.trim();
        if (trimmed.length < 2) {
            setFeedback({ type: "error", text: "Nhập ít nhất 2 ký tự (tên hiển thị, @username hoặc #KRK...)." });
            return;
        }
        setSearching(true);
        setFeedback(null);
        try {
            const list = await friendService.search(trimmed);
            setSearchResults(list);
            setHasSearched(true);
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Chưa tìm kiếm được lúc này.") });
        } finally {
            setSearching(false);
        }
    };

    const handleJoinFriendRoom = async (roomId: string) => {
        await runAction(`join-${roomId}`, async () => {
            const joined = await roomService.joinRoom(roomId, player.displayName);
            storage.setUserId(joined.user.userId);
            storage.setUserName(joined.user.userName);
            storage.setRoomId(joined.room.roomId);
            storage.setRoomName(joined.room.roomName);
            storage.setSessionToken(joined.sessionToken);
            closeFriendsDrawer();
            navigate(`/room/${joined.room.roomId}`);
        });
    };

    return (
        <Modal title="Bạn bè & Mời vào phòng" icon="users" wide onClose={closeFriendsDrawer}>
            <div className="kb-friends-modal">
                <div className="kb-friends-my-tag">
                    <span>Mã tìm bạn của bạn:</span>
                    <code>#{player.playerTag}</code>
                    <span className="p-muted">(@{player.username})</span>
                </div>

                <div className="kb-auth-tabs" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "friends"}
                        className={`kb-auth-tab${tab === "friends" ? " is-active" : ""}`}
                        onClick={() => setTab("friends")}
                    >
                        Bạn bè ({friends.length})
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "requests"}
                        className={`kb-auth-tab${tab === "requests" ? " is-active" : ""}`}
                        onClick={() => setTab("requests")}
                    >
                        Lời mời {incoming.length > 0 ? `(${incoming.length})` : ""}
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "search"}
                        className={`kb-auth-tab${tab === "search" ? " is-active" : ""}`}
                        onClick={() => setTab("search")}
                    >
                        Tìm bạn
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={tab === "blocked"}
                        className={`kb-auth-tab${tab === "blocked" ? " is-active" : ""}`}
                        onClick={() => setTab("blocked")}
                    >
                        Chặn ({blocked.length})
                    </button>
                </div>

                {feedback && (
                    <div
                        className={feedback.type === "error" ? "kb-inline-error" : "kb-inline-success"}
                        role="status"
                    >
                        {feedback.text}
                    </div>
                )}

                {loading && !friendsDashboard && (
                    <div className="kb-progress-skeleton">Đang tải danh sách bạn bè...</div>
                )}

                {tab === "friends" && (
                    <div className="kb-friends-list">
                        {friends.length === 0 ? (
                            <div className="kb-empty-state">
                                <p>Chưa có bạn bè nào. Chuyển sang tab <strong>Tìm bạn</strong> hoặc bấm kết bạn ngay trong phòng hát nhé!</p>
                                <button
                                    type="button"
                                    className="pbtn pbtn--secondary pbtn--sm"
                                    onClick={() => setTab("search")}
                                >
                                    Tìm bạn ngay
                                </button>
                            </div>
                        ) : (
                            friends.map((f) => (
                                <div key={f.playerId} className="kb-friend-row">
                                    <div className="kb-friend-row__left">
                                        <PlayerAvatar
                                            avatarUrl={f.avatarUrl}
                                            seed={f.playerId}
                                            size={40}
                                            online={f.online}
                                            ring={f.isPremium ? "premium" : f.vipActive ? "vip" : "none"}
                                        />
                                        <div className="kb-friend-row__info">
                                            <div className="kb-friend-row__name">
                                                <strong>{f.displayName}</strong>
                                                <span className="p-muted">#{f.playerTag}</span>
                                                {f.isPremium && <span className="kb-badge-chip kb-badge-chip--premium">👑</span>}
                                            </div>
                                            <div className="kb-friend-row__status">
                                                {f.currentRoomId ? (
                                                    <span className="kb-status-inroom">
                                                        🎤 Đang ở phòng: {f.currentRoomName || f.currentRoomId}
                                                    </span>
                                                ) : f.online ? (
                                                    <span className="kb-status-online">● Đang trực tuyến</span>
                                                ) : (
                                                    <span className="p-muted">Ngoại tuyến</span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                    <div className="kb-friend-row__actions">
                                        {friendsRoomId && (
                                            <button
                                                type="button"
                                                className="pbtn pbtn--primary pbtn--sm"
                                                disabled={busyKey !== null}
                                                onClick={() =>
                                                    void runAction(
                                                        `invite-${f.playerId}`,
                                                        async () => {
                                                            await friendService.inviteToRoom(f.playerId, friendsRoomId);
                                                        },
                                                        `Đã gửi lời mời vào phòng cho ${f.displayName}!`
                                                    )
                                                }
                                            >
                                                Mời phòng
                                            </button>
                                        )}
                                        {f.currentRoomId && f.currentRoomId !== friendsRoomId && (
                                            <button
                                                type="button"
                                                className="pbtn pbtn--secondary pbtn--sm"
                                                disabled={busyKey !== null}
                                                onClick={() => void handleJoinFriendRoom(f.currentRoomId!)}
                                            >
                                                Vào cùng
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="pbtn pbtn--ghost pbtn--sm"
                                            disabled={busyKey !== null}
                                            onClick={() =>
                                                void runAction(
                                                    `unfriend-${f.playerId}`,
                                                    () => friendService.removeFriend(f.playerId),
                                                    `Đã hủy kết bạn với ${f.displayName}.`
                                                )
                                            }
                                        >
                                            Hủy KB
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--danger pbtn--sm"
                                            disabled={busyKey !== null}
                                            onClick={() =>
                                                void runAction(
                                                    `block-${f.playerId}`,
                                                    () => friendService.blockPlayer(f.playerId),
                                                    `Đã chặn ${f.displayName}.`
                                                )
                                            }
                                        >
                                            Chặn
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                )}

                {tab === "requests" && (
                    <div className="kb-friends-list">
                        <h4 className="kb-subhead">Lời mời nhận được ({incoming.length})</h4>
                        {incoming.length === 0 ? (
                            <p className="p-muted">Chưa có lời mời kết bạn nào gửi tới bạn.</p>
                        ) : (
                            incoming.map((req) => (
                                <div key={req.friendshipId} className="kb-friend-row">
                                    <div className="kb-friend-row__left">
                                        <PlayerAvatar avatarUrl={req.player.avatarUrl} seed={req.player.playerId} size={38} />
                                        <div className="kb-friend-row__info">
                                            <strong>{req.player.displayName}</strong>
                                            <span className="p-muted">@{req.player.username} · #{req.player.playerTag}</span>
                                        </div>
                                    </div>
                                    <div className="kb-friend-row__actions">
                                        <button
                                            type="button"
                                            className="pbtn pbtn--primary pbtn--sm"
                                            disabled={busyKey !== null}
                                            onClick={() =>
                                                void runAction(
                                                    `accept-${req.friendshipId}`,
                                                    async () => {
                                                        await friendService.acceptRequest(req.friendshipId);
                                                    },
                                                    `Đã trở thành bạn bè với ${req.player.displayName}!`
                                                )
                                            }
                                        >
                                            Chấp nhận
                                        </button>
                                        <button
                                            type="button"
                                            className="pbtn pbtn--ghost pbtn--sm"
                                            disabled={busyKey !== null}
                                            onClick={() =>
                                                void runAction(
                                                    `decline-${req.friendshipId}`,
                                                    () => friendService.declineRequest(req.friendshipId),
                                                    "Đã từ chối lời mời."
                                                )
                                            }
                                        >
                                            Từ chối
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}

                        {outgoing.length > 0 && (
                            <>
                                <h4 className="kb-subhead">Đã gửi ({outgoing.length})</h4>
                                {outgoing.map((req) => (
                                    <div key={req.friendshipId} className="kb-friend-row">
                                        <div className="kb-friend-row__left">
                                            <PlayerAvatar avatarUrl={req.player.avatarUrl} seed={req.player.playerId} size={36} />
                                            <div className="kb-friend-row__info">
                                                <strong>{req.player.displayName}</strong>
                                                <span className="p-muted">Đang chờ chấp nhận...</span>
                                            </div>
                                        </div>
                                        <div className="kb-friend-row__actions">
                                            <button
                                                type="button"
                                                className="pbtn pbtn--ghost pbtn--sm"
                                                disabled={busyKey !== null}
                                                onClick={() =>
                                                    void runAction(
                                                        `cancel-${req.friendshipId}`,
                                                        () => friendService.declineRequest(req.friendshipId),
                                                        "Đã thu hồi lời mời."
                                                    )
                                                }
                                            >
                                                Thu hồi
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}
                    </div>
                )}

                {tab === "search" && (
                    <div className="kb-friends-search">
                        <form className="kb-search-row" onSubmit={handleSearch}>
                            <input
                                className="p-input"
                                type="text"
                                placeholder="Tìm theo tên, @username hoặc #KRK..."
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                            />
                            <button type="submit" className="pbtn pbtn--primary pbtn--sm" disabled={searching}>
                                {searching ? "Đang tìm..." : "Tìm"}
                            </button>
                        </form>
                        <p className="p-tiny p-muted">
                            Chỉ hiển thị người chơi đã tạo tài khoản (Khách không xuất hiện trong tìm kiếm).
                        </p>

                        <div className="kb-friends-list">
                            {hasSearched && searchResults.length === 0 && (
                                <div className="kb-empty-state">Không tìm thấy tài khoản nào khớp "{query}".</div>
                            )}
                            {searchResults.map((item) => (
                                <div key={item.playerId} className="kb-friend-row">
                                    <div className="kb-friend-row__left">
                                        <PlayerAvatar
                                            avatarUrl={item.avatarUrl}
                                            seed={item.playerId}
                                            size={38}
                                            online={item.online}
                                        />
                                        <div className="kb-friend-row__info">
                                            <strong>{item.displayName}</strong>
                                            <span className="p-muted">@{item.username} · #{item.playerTag}</span>
                                        </div>
                                    </div>
                                    <div className="kb-friend-row__actions">
                                        {item.relationStatus === "FRIEND" && (
                                            <span className="p-chip p-chip--sage">Bạn bè</span>
                                        )}
                                        {item.relationStatus === "PENDING_OUT" && (
                                            <span className="p-chip">Đã gửi lời mời</span>
                                        )}
                                        {item.relationStatus === "PENDING_IN" && item.friendshipId && (
                                            <button
                                                type="button"
                                                className="pbtn pbtn--primary pbtn--sm"
                                                disabled={busyKey !== null}
                                                onClick={() =>
                                                    void runAction(
                                                        `accept-s-${item.friendshipId}`,
                                                        async () => {
                                                            await friendService.acceptRequest(item.friendshipId!);
                                                            setSearchResults((prev) =>
                                                                prev.map((x) =>
                                                                    x.playerId === item.playerId
                                                                        ? { ...x, relationStatus: "FRIEND" }
                                                                        : x
                                                                )
                                                            );
                                                        },
                                                        `Đã kết bạn với ${item.displayName}!`
                                                    )
                                                }
                                            >
                                                Chấp nhận
                                            </button>
                                        )}
                                        {item.relationStatus === "NONE" && (
                                            <button
                                                type="button"
                                                className="pbtn pbtn--primary pbtn--sm"
                                                disabled={busyKey !== null}
                                                onClick={() =>
                                                    void runAction(
                                                        `add-${item.playerId}`,
                                                        async () => {
                                                            const res = await friendService.sendRequest(item.playerId);
                                                            setSearchResults((prev) =>
                                                                prev.map((x) =>
                                                                    x.playerId === item.playerId
                                                                        ? {
                                                                            ...x,
                                                                            relationStatus:
                                                                                res.direction === "ACCEPTED"
                                                                                    ? "FRIEND"
                                                                                    : "PENDING_OUT",
                                                                        }
                                                                        : x
                                                                )
                                                            );
                                                        },
                                                        `Đã gửi lời mời kết bạn cho ${item.displayName}!`
                                                    )
                                                }
                                            >
                                                + Kết bạn
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {tab === "blocked" && (
                    <div className="kb-friends-list">
                        {blocked.length === 0 ? (
                            <div className="kb-empty-state">Danh sách chặn đang trống.</div>
                        ) : (
                            blocked.map((b) => (
                                <div key={b.playerId} className="kb-friend-row">
                                    <div className="kb-friend-row__left">
                                        <PlayerAvatar avatarUrl={b.avatarUrl} seed={b.playerId} size={36} />
                                        <div className="kb-friend-row__info">
                                            <strong>{b.displayName}</strong>
                                            <span className="p-muted">@{b.username}</span>
                                        </div>
                                    </div>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--sm"
                                        disabled={busyKey !== null}
                                        onClick={() =>
                                            void runAction(
                                                `unblock-${b.playerId}`,
                                                () => friendService.unblockPlayer(b.playerId),
                                                `Đã bỏ chặn ${b.displayName}.`
                                            )
                                        }
                                    >
                                        Bỏ chặn
                                    </button>
                                </div>
                            ))
                        )}
                    </div>
                )}
            </div>
        </Modal>
    );
}
