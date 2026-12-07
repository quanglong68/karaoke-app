import type { RankedUser } from "./Leaderboard";
import PixelIcon from "../ui/PixelIcon";
import SupporterBadgeChip from "../ui/SupporterBadgeChip";
import SupporterTipBox from "../support/SupporterTipBox";

interface EndGameModalProps {
    open: boolean;
    rankedPlayers: RankedUser[];
    userId: string;
    roomId?: string | null;
    onReturnToReady: () => void;
    onPassChanged?: (passCode: string, passType: string) => void;
}

const RANK_TITLES: Record<number, { label: string; icon: string }> = {
    1: { label: "QUÁN QUÂN", icon: "👑" },
    2: { label: "Á QUÂN", icon: "🥈" },
    3: { label: "QUÝ QUÂN", icon: "🥉" },
};

export default function EndGameModal({
    open,
    rankedPlayers,
    userId,
    roomId,
    onReturnToReady,
    onPassChanged,
}: EndGameModalProps) {
    if (!open) return null;

    const entries: Array<{ user: RankedUser; rank: number }> = [];
    let currentRank = 1;
    rankedPlayers.forEach((player, index) => {
        if (index > 0 && player.score < rankedPlayers[index - 1].score) {
            currentRank = index + 1;
        }
        entries.push({ user: player, rank: currentRank });
    });

    const selfName = rankedPlayers.find((p) => p.userId === userId)?.userName || "";

    return (
        <div
            className="kb-endgame-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kb-endgame-title"
        >
            <div className="kb-endgame-modal">
                <div className="p-window-bar kb-endgame-bar">
                    <span className="p-window-dots" aria-hidden="true">
                        <i /><i /><i />
                    </span>
                    <span className="p-window-title pixel-label">hall-of-fame.exe</span>
                    <button
                        type="button"
                        className="pbtn pbtn--sm"
                        onClick={onReturnToReady}
                    >
                        <PixelIcon name="arrowLeft" size={14} />
                        Về phòng chờ
                    </button>
                </div>

                <div className="kb-endgame-body">
                    <header className="kb-endgame-header">
                        <span className="overlay-kicker">✨ Tổng kết trận đấu ✨</span>
                        <h2 id="kb-endgame-title" className="kb-endgame-title">
                            <PixelIcon name="trophy" size={26} />
                            Bảng Vinh Danh Giọng Ca
                        </h2>
                    </header>

                    <div className="kb-endgame-grid">
                        <div className="kb-endgame-podium-col">
                            {entries.length > 0 ? (
                                <div className="kb-podium-list">
                                    {entries.map(({ user, rank }) => {
                                        const meta = RANK_TITLES[rank];
                                        const tierClass = rank <= 3 ? `kb-podium-row--${rank}` : "kb-podium-row--other";
                                        const isMe = user.userId === userId;
                                        return (
                                            <div
                                                key={user.userId}
                                                className={`kb-podium-row ${tierClass}${isMe ? " kb-podium-row--me" : ""}`}
                                            >
                                                <div className={`kb-podium-medal kb-podium-medal--${Math.min(rank, 4)}`}>
                                                    <span className="kb-podium-medal__icon" aria-hidden="true">
                                                        {meta ? meta.icon : `#${rank}`}
                                                    </span>
                                                    <span className="kb-podium-medal__num">TOP {rank}</span>
                                                </div>

                                                <div className="kb-podium-player">
                                                    <div className="kb-podium-name-row">
                                                        <span className="kb-podium-name">
                                                            {user.userName}
                                                            {isMe && <span className="kb-podium-you"> (Bạn)</span>}
                                                        </span>
                                                        <SupporterBadgeChip badge={user.badge} />
                                                    </div>
                                                    {meta && (
                                                        <span className="kb-podium-tier-label">{meta.label}</span>
                                                    )}
                                                </div>

                                                <div className="kb-podium-score">
                                                    <PixelIcon name="star" size={14} />
                                                    <strong>{user.score}</strong>
                                                    <span>điểm</span>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            ) : (
                                <p className="overlay-text">Chưa có ai ghi điểm trong trận này.</p>
                            )}
                        </div>

                        <div className="kb-endgame-donate-col">
                            <SupporterTipBox
                                playerName={selfName}
                                roomId={roomId}
                                variant="endgame"
                                onSkipDonate={onReturnToReady}
                                onPassChanged={onPassChanged}
                            />
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
