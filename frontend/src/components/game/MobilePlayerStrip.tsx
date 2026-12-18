import { memo } from "react";
import type { RankedUser } from "./Leaderboard";
import PlayerAvatar from "../player/PlayerAvatar";
import PixelIcon from "../ui/PixelIcon";
import SupporterBadgeChip from "../ui/SupporterBadgeChip";

interface MobilePlayerStripProps {
    rankedPlayers: RankedUser[];
    userId: string;
}

function MobilePlayerStrip({ rankedPlayers, userId }: MobilePlayerStripProps) {
    if (rankedPlayers.length === 0) {
        return null;
    }

    return (
        <div className="mobile-players" aria-label="Người chơi trong phòng">
            {rankedPlayers.map((user) => (
                <span
                    key={user.userId}
                    className={`mobile-player${user.userId === userId ? " is-me" : ""}${user.isHost ? " is-host" : ""}`}
                >
                    <PlayerAvatar avatarUrl={user.avatarUrl} seed={user.accountId || user.userId} size={20} />
                    <span className="mobile-player-name">
                        {user.userName}
                        {user.userId === userId ? " (Bạn)" : ""}
                    </span>
                    <SupporterBadgeChip badge={user.badge} />
                    <span className="mobile-player-score">
                        <PixelIcon name="star" size={11} />
                        {user.score}
                    </span>
                </span>
            ))}
        </div>
    );
}

export default memo(MobilePlayerStrip);
