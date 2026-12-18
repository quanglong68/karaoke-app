import { createPortal } from "react-dom";
import type { RankedUser } from "./Leaderboard";
import PixelIcon from "../ui/PixelIcon";
import SupporterBadgeChip from "../ui/SupporterBadgeChip";
import SupporterTipBox from "../support/SupporterTipBox";
import { useAccessibleModal } from "../../hooks/useAccessibleModal";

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
    const dialogRef = useAccessibleModal<HTMLDivElement>({
        open,
        onClose: onReturnToReady,
    });

    if (!open) return null;

    const entries: Array<{ user: RankedUser; rank: number }> = [];
    let currentRank = 1;
    rankedPlayers.forEach((player, index) => {
        if (index > 0 && player.score < rankedPlayers[index - 1].score) {
            currentRank = index + 1;
        }
        entries.push({ user: player, rank: currentRank });
    });

    const allZero = entries.length > 0 && entries.every(({ user }) => user.score === 0);
    const rankCounts = new Map<number, number>();
    entries.forEach(({ rank }) => {
        rankCounts.set(rank, (rankCounts.get(rank) ?? 0) + 1);
    });

    const selfName = rankedPlayers.find((p) => p.userId === userId)?.userName || "";

    const modalNode = (
        <div
            className="kb-endgame-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kb-endgame-title"
        >
            <div ref={dialogRef} tabIndex={-1} className="kb-endgame-modal">
                <div className="p-window-bar kb-endgame-bar">
                    <span className="p-window-dots" aria-hidden="true">
                        <i /><i /><i />
                    </span>
                    <span className="p-window-title pixel-label">hall-of-fame.exe</span>
                    <button
                        type="button"
                        className="pbtn pbtn--sm kb-endgame-return-btn"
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
                                        const isZeroScore = allZero || user.score === 0;
                                        const isTied = (rankCounts.get(rank) ?? 0) > 1;
                                        const meta = !isZeroScore ? RANK_TITLES[rank] : undefined;
                                        const tierClass = !isZeroScore && rank <= 3
                                            ? `kb-podium-row--${rank}`
                                            : "kb-podium-row--other";
                                        const isMe = user.userId === userId;

                                        let tierLabel: string | null = null;
                                        if (allZero || (isZeroScore && isTied)) {
                                            tierLabel = "ĐỒNG HẠNG · CHƯA GHI ĐIỂM";
                                        } else if (isZeroScore) {
                                            tierLabel = "CHƯA GHI ĐIỂM";
                                        } else if (isTied) {
                                            tierLabel = `ĐỒNG HẠNG ${rank}`;
                                        } else if (meta) {
                                            tierLabel = meta.label;
                                        }

                                        return (
                                            <div
                                                key={user.userId}
                                                className={`kb-podium-row ${tierClass}${isMe ? " kb-podium-row--me" : ""}`}
                                            >
                                                <div className={`kb-podium-medal kb-podium-medal--${isZeroScore ? 4 : Math.min(rank, 4)}`}>
                                                    <span className="kb-podium-medal__icon" aria-hidden="true">
                                                        {isZeroScore ? "🎤" : meta ? meta.icon : `#${rank}`}
                                                    </span>
                                                    <span className="kb-podium-medal__num">
                                                        {isZeroScore ? "0 Đ" : `TOP ${rank}`}
                                                    </span>
                                                </div>

                                                <div className="kb-podium-player">
                                                    <div className="kb-podium-name-row">
                                                        <span className="kb-podium-name" title={user.userName}>
                                                            {user.userName}
                                                        </span>
                                                        {isMe && <span className="kb-podium-you">(Bạn)</span>}
                                                        <SupporterBadgeChip badge={user.badge} />
                                                    </div>
                                                    {tierLabel && (
                                                        <span className="kb-podium-tier-label">{tierLabel}</span>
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

    if (typeof document !== "undefined" && document.body) {
        return createPortal(modalNode, document.body);
    }

    return modalNode;
}
