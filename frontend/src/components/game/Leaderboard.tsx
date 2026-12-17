import { memo, useState } from "react";
import type { User } from "../../types/user";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "../player/PlayerAvatar";
import SupporterBadgeChip from "../ui/SupporterBadgeChip";
import { useOptionalPlayerAuth } from "../../context/PlayerAuthContext";
import { friendService } from "../../services/friendService";
import { getApiErrorMessage } from "../../services/apiError";

export interface RankedUser extends User {
    rank: number;
}

interface LeaderboardProps {
    rankedPlayers: RankedUser[];
    userId: string;
    masterVolume: number;
    playerVolumes: Record<string, number>;
    onPlayerVolumeChange: (userId: string, value: number) => void;
    onNotify?: (type: "success" | "error", text: string) => void;
}

function Leaderboard({
    rankedPlayers,
    userId,
    masterVolume,
    playerVolumes,
    onPlayerVolumeChange,
    onNotify,
}: LeaderboardProps) {
    const auth = useOptionalPlayerAuth();
    const currentPlayer = auth?.player ?? null;
    const friendsDash = auth?.friendsDashboard ?? null;
    const [addingAccountId, setAddingAccountId] = useState<string | null>(null);

    const friendIdSet = new Set((friendsDash?.friends ?? []).map((f) => f.playerId));
    const outgoingIdSet = new Set((friendsDash?.outgoingRequests ?? []).map((r) => r.player.playerId));

    const handleQuickAddFriend = async (targetAccountId: string, targetName: string) => {
        if (!currentPlayer || addingAccountId) return;
        setAddingAccountId(targetAccountId);
        try {
            const res = await friendService.sendRequest(targetAccountId);
            await auth?.refreshFriends();
            onNotify?.(
                "success",
                res.direction === "ACCEPTED"
                    ? `🤝 Đã trở thành bạn bè với ${targetName}!`
                    : `💌 Đã gửi lời mời kết bạn cho ${targetName}!`
            );
        } catch (err) {
            onNotify?.("error", getApiErrorMessage(err, "Chưa gửi được lời mời kết bạn."));
        } finally {
            setAddingAccountId(null);
        }
    };

    return (
        <aside className="p-panel leaderboard" aria-label="Bảng xếp hạng">
            <div className="p-panel-head">
                <PixelIcon name="trophy" size={16} />
                Bảng xếp hạng
            </div>
            <div className="leaderboard-list">
                {rankedPlayers.length === 0 && (
                    <div className="lobby-empty">Chưa có người chơi nào.</div>
                )}
                {rankedPlayers.map((user) => {
                    const isMeUser = user.userId === userId;
                    const volume = playerVolumes[user.userId] ?? masterVolume;
                    const isGuestUser = user.isGuest === true || !user.accountId;
                    const canAddFriend = Boolean(
                        currentPlayer &&
                        !isMeUser &&
                        !isGuestUser &&
                        user.accountId &&
                        user.accountId !== currentPlayer.id
                    );
                    const alreadyFriend = Boolean(user.accountId && friendIdSet.has(user.accountId));
                    const alreadySent = Boolean(user.accountId && outgoingIdSet.has(user.accountId));

                    return (
                        <div key={user.userId} className={`rank-row${isMeUser ? " is-me" : ""}`}>
                            <div className="rank-main">
                                <div className="rank-left">
                                    <span className={`rank-badge${user.rank <= 3 ? ` rank-badge--${user.rank}` : ""}`}>
                                        {user.rank}
                                    </span>
                                    <PlayerAvatar
                                        avatarUrl={user.avatarUrl}
                                        seed={user.accountId || user.userId}
                                        size={24}
                                        ring={user.badge === "PREMIUM" ? "premium" : user.badge === "VIP_HOST" ? "vip" : "none"}
                                    />
                                    <div className="rank-identity">
                                        <span className="rank-name" title={user.userName}>
                                            {user.userName}
                                        </span>
                                        {(isMeUser || isGuestUser || user.badge) && (
                                            <div className="rank-tags">
                                                {isMeUser && (
                                                    <span className="kb-me-tag" title="Bạn">
                                                        Bạn
                                                    </span>
                                                )}
                                                {isGuestUser && (
                                                    <span className="kb-guest-tag" title="Người chơi Khách (không thể kết bạn)">
                                                        Khách
                                                    </span>
                                                )}
                                                <SupporterBadgeChip badge={user.badge} />
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="rank-right-col">
                                    {canAddFriend && user.accountId && (
                                        alreadyFriend ? (
                                            <span className="kb-mini-friend-chip" title="Đã là bạn bè">
                                                ✓ Bạn
                                            </span>
                                        ) : alreadySent ? (
                                            <span className="kb-mini-friend-chip is-pending" title="Đã gửi lời mời">
                                                Đã gửi
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                className="kb-mini-add-btn"
                                                disabled={addingAccountId === user.accountId}
                                                onClick={() => void handleQuickAddFriend(user.accountId!, user.userName)}
                                                title={`Kết bạn với ${user.userName}`}
                                            >
                                                {addingAccountId === user.accountId ? "..." : "+ KB"}
                                            </button>
                                        )
                                    )}
                                    <span className="rank-score">
                                        <PixelIcon name="star" size={13} />
                                        {user.score}
                                    </span>
                                </div>
                            </div>
                            {!isMeUser && (
                                <label
                                    className="rank-volume"
                                    title={`Âm lượng giọng ${user.userName}`}
                                >
                                    <PixelIcon name="volumeOn" size={12} />
                                    <input
                                        type="range"
                                        min={0}
                                        max={300}
                                        step={10}
                                        value={volume}
                                        onChange={(event) => onPlayerVolumeChange(user.userId, Number(event.target.value))}
                                        aria-label={`Âm lượng giọng ${user.userName}`}
                                    />
                                    <span className="rank-volume-value">{volume}%</span>
                                </label>
                            )}
                        </div>
                    );
                })}
            </div>
        </aside>
    );
}

export default memo(Leaderboard);
