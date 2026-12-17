import { useState } from "react";
import type { User } from "../../types/user";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "../player/PlayerAvatar";
import SupporterBadgeChip from "../ui/SupporterBadgeChip";
import { copyTextToClipboard } from "../../utils/clipboard";

interface LobbyPanelProps {
    playerList: User[];
    isHost: boolean;
    onKick: (userId: string) => void;
    maxPlayers: number;
    roomId?: string;
    onNotify?: (type: "success" | "error" | "info", text: string) => void;
}

export default function LobbyPanel({
    playerList,
    isHost,
    onKick,
    maxPlayers,
    roomId,
    onNotify,
}: LobbyPanelProps) {
    const [copiedKind, setCopiedKind] = useState<"code" | "link" | null>(null);

    const handleCopy = async (kind: "code" | "link") => {
        if (!roomId) return;
        const text =
            kind === "code"
                ? roomId
                : `${window.location.origin}/room/${encodeURIComponent(roomId)}`;
        const ok = await copyTextToClipboard(text);
        if (ok) {
            setCopiedKind(kind);
            onNotify?.(
                "success",
                kind === "code" ? `Đã sao chép mã phòng #${roomId}` : "Đã sao chép link mời phòng!",
            );
            window.setTimeout(() => setCopiedKind((prev) => (prev === kind ? null : prev)), 1800);
        } else {
            onNotify?.("error", "Không sao chép tự động được — bạn hãy copy mã phòng thủ công nhé.");
        }
    };

    return (
        <div className="lobby-panel">
            <div className="lobby-panel-head">
                <h2 className="lobby-panel-title">Sảnh chờ khởi động</h2>
                <div className="lobby-panel-head-right">
                    {roomId && (
                        <>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                onClick={() => void handleCopy("code")}
                                title={`Sao chép mã phòng ${roomId}`}
                            >
                                <PixelIcon name={copiedKind === "code" ? "check" : "copy"} size={13} />
                                {copiedKind === "code" ? "Đã chép mã" : `Copy mã #${roomId}`}
                            </button>
                            <button
                                type="button"
                                className="pbtn pbtn--secondary pbtn--sm"
                                onClick={() => void handleCopy("link")}
                                title="Sao chép link mời bạn bè vào phòng"
                            >
                                <PixelIcon name={copiedKind === "link" ? "check" : "link"} size={13} />
                                {copiedKind === "link" ? "Đã chép link" : "Copy link mời"}
                            </button>
                        </>
                    )}
                    <span className="p-chip p-chip--mustard">
                        <PixelIcon name="users" size={13} />
                        {playerList.length}/{maxPlayers}
                    </span>
                </div>
            </div>

            <p className="p-muted p-tiny">
                {playerList.length < 2
                    ? "Cần ít nhất 2 người để bắt đầu trận karaoke."
                    : "Mọi người bấm Sẵn sàng, chủ phòng sẽ bắt đầu trận đấu."}
            </p>

            <div className="player-grid">
                {playerList.map((user) => (
                    <div
                        key={user.userId}
                        className={`player-card${user.isHost ? " is-host" : ""}${user.isReady ? " is-ready" : ""}`}
                    >
                        {isHost && !user.isHost && (
                            <button
                                type="button"
                                className="kick-btn"
                                onClick={() => onKick(user.userId)}
                                aria-label={`Mời ${user.userName} rời phòng`}
                            >
                                <PixelIcon name="close" size={13} />
                            </button>
                        )}
                        <PlayerAvatar
                            avatarUrl={user.avatarUrl}
                            seed={user.accountId || user.userId}
                            size={46}
                            ring={user.badge === "PREMIUM" ? "premium" : user.badge === "VIP_HOST" ? "vip" : "none"}
                        />
                        <div className="player-name" title={user.userName}>
                            {user.userName}
                            <SupporterBadgeChip badge={user.badge} />
                        </div>
                        {user.isHost ? (
                            <span className="player-state">
                                <PixelIcon name="crown" size={12} />
                                Chủ phòng
                            </span>
                        ) : (
                            <span className={`player-state${user.isReady ? " is-ready" : ""}`}>
                                <PixelIcon name={user.isReady ? "check" : "clock"} size={12} />
                                {user.isReady ? "Sẵn sàng" : "Đang chờ"}
                            </span>
                        )}
                    </div>
                ))}
            </div>
        </div>
    );
}
