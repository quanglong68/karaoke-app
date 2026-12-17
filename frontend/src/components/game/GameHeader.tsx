import { memo, useState } from "react";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "../player/PlayerAvatar";
import Mascot from "../ui/Mascot";
import { useOptionalPlayerAuth } from "../../context/PlayerAuthContext";
import { copyTextToClipboard } from "../../utils/clipboard";

interface GameHeaderProps {
    myScore: number;
    roomId?: string;
    userName: string;
    playerCount: number;
    maxPlayers: number;
    roomName: string;
    isForcedVoice: boolean;
    isMusicPlaying: boolean;
    isOtherPerformance: boolean;
    hasMicPermission: boolean;
    micPermissionAsked: boolean;
    shouldStreamVoice: boolean;
    onToggleVoice: () => void;
    mutedAll: boolean;
    onToggleMute: () => void;
    remoteVolume: number;
    onRemoteVolumeChange: (value: number) => void;
    onLeaveRoom: () => void;
    onRename: () => void;
    wsConnected?: boolean;
    onNotify?: (type: "success" | "error" | "info", text: string) => void;
}

function GameHeader({
    myScore,
    roomId,
    userName,
    playerCount,
    maxPlayers,
    roomName,
    isForcedVoice,
    isMusicPlaying,
    isOtherPerformance,
    hasMicPermission,
    micPermissionAsked,
    shouldStreamVoice,
    onToggleVoice,
    mutedAll,
    onToggleMute,
    remoteVolume,
    onRemoteVolumeChange,
    onLeaveRoom,
    onRename,
    wsConnected = true,
    onNotify,
}: GameHeaderProps) {
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const incomingCount = auth?.friendsDashboard?.incomingRequests?.length ?? 0;
    const [menuOpen, setMenuOpen] = useState(false);
    const [copiedCode, setCopiedCode] = useState(false);

    const forcedButNoMic = isForcedVoice && !hasMicPermission;

    let voiceTitle: string | undefined = undefined;
    if (forcedButNoMic) {
        voiceTitle = "Trình duyệt chưa cấp quyền Micro — không thể thu giọng hát";
    } else if (isMusicPlaying) {
        voiceTitle = "Đang phát nhạc, không thể mở mic";
    } else if (isOtherPerformance) {
        voiceTitle = "Đang có người khác hát";
    } else if (!hasMicPermission && micPermissionAsked) {
        voiceTitle = "Bạn cần cấp quyền truy cập Micro";
    }

    const handleCopyRoomCode = async () => {
        if (!roomId) return;
        const ok = await copyTextToClipboard(roomId);
        if (ok) {
            setCopiedCode(true);
            onNotify?.("success", `Đã sao chép mã phòng #${roomId}`);
            window.setTimeout(() => setCopiedCode(false), 1800);
        } else {
            onNotify?.("error", "Không sao chép tự động được.");
        }
    };

    return (
        <header className="game-header">
            <div className="game-brand">
                <Mascot size={28} headOnly pokeable={false} />
                <h1 className="game-brand-title">Karaoke Battle</h1>
                {!wsConnected && (
                    <span className="p-chip p-chip--rose kb-ws-chip" role="status">
                        Đang kết nối lại...
                    </span>
                )}
            </div>

            <div className="game-header-compact">
                <span className="p-chip game-score">
                    <PixelIcon name="star" size={13} />
                    {myScore}
                </span>
                <button
                    type="button"
                    className={`pbtn pbtn--sm pbtn--icon game-menu-toggle${menuOpen ? " is-open" : ""}`}
                    onClick={() => setMenuOpen((prev) => !prev)}
                    aria-label="Tùy chọn phòng"
                    aria-expanded={menuOpen}
                >
                    <PixelIcon name={menuOpen ? "close" : "menu"} size={16} />
                </button>
            </div>

            <div className={`game-header-meta${menuOpen ? " is-open" : ""}`}>
                <span className="p-chip game-score">
                    <PixelIcon name="star" size={14} />
                    {myScore} điểm
                </span>

                <button
                    type="button"
                    className={`pbtn pbtn--sm${forcedButNoMic ? " pbtn--danger" : ""}`}
                    onClick={() => {
                        onToggleVoice();
                        setMenuOpen(false);
                    }}
                    disabled={isForcedVoice || isMusicPlaying || isOtherPerformance}
                    title={voiceTitle}
                    aria-pressed={forcedButNoMic ? false : isForcedVoice ? true : shouldStreamVoice}
                >
                    <PixelIcon
                        name={
                            forcedButNoMic
                                ? "warning"
                                : isForcedVoice
                                    ? "mic"
                                    : shouldStreamVoice
                                        ? "volumeOn"
                                        : "volumeOff"
                        }
                        size={14}
                    />
                    {forcedButNoMic
                        ? "Thiếu quyền Mic"
                        : isForcedVoice
                            ? "Mic bắt buộc"
                            : shouldStreamVoice
                                ? "Voice bật"
                                : "Voice tắt"}
                    {!forcedButNoMic && !hasMicPermission && micPermissionAsked && <PixelIcon name="warning" size={12} />}
                </button>

                <button
                    type="button"
                    className="pbtn pbtn--sm"
                    onClick={() => {
                        onToggleMute();
                        setMenuOpen(false);
                    }}
                    aria-pressed={!mutedAll}
                    title={mutedAll ? "Bật tiếng toàn phòng" : "Tắt tiếng toàn phòng"}
                >
                    <PixelIcon name={mutedAll ? "volumeOff" : "volumeOn"} size={14} />
                    {mutedAll ? "Tắt tiếng" : "Mở tiếng"}
                </button>

                <label className="game-volume" title="Âm lượng chung cho người chơi khác">
                    <PixelIcon name="volumeOn" size={13} />
                    <span className="game-volume-label">Chung</span>
                    <input
                        type="range"
                        min={0}
                        max={300}
                        step={10}
                        value={remoteVolume}
                        onChange={(event) => onRemoteVolumeChange(Number(event.target.value))}
                        aria-label="Âm lượng chung cho người chơi khác"
                    />
                    <span className="game-volume-value">{remoteVolume}%</span>
                </label>

                <button
                    type="button"
                    className="p-chip p-chip--mustard kb-room-chip-btn"
                    title={`${roomName || "Phòng"} #${roomId ?? ""} — Bấm để sao chép mã phòng`}
                    onClick={() => void handleCopyRoomCode()}
                    aria-label={`Sao chép mã phòng ${roomId ?? ""}`}
                >
                    <PixelIcon name={copiedCode ? "check" : "copy"} size={12} />
                    <span className="kb-room-chip-name">{roomName || "Phòng"}</span>
                    <span className="p-muted">{copiedCode ? "Đã chép" : `#${roomId}`}</span>
                </button>

                <span className="p-chip" title="Số người trong phòng">
                    <PixelIcon name="users" size={13} />
                    {playerCount}/{maxPlayers}
                </span>

                {player && roomId && (
                    <button
                        type="button"
                        className="pbtn pbtn--sm pbtn--secondary kb-gift-checkin-btn"
                        onClick={() => {
                            auth?.openFriendsDrawer("friends", roomId);
                            setMenuOpen(false);
                        }}
                    >
                        <PixelIcon name="users" size={13} />
                        Mời bạn
                        {incomingCount > 0 && <span className="kb-notif-dot" />}
                    </button>
                )}

                <span className="p-chip p-chip--sage kb-user-chip" title={userName}>
                    <PlayerAvatar
                        avatarUrl={player?.avatarUrl}
                        seed={player?.id || userName}
                        size={18}
                    />
                    <span className="kb-user-chip-name">{userName}</span>
                </span>

                <button
                    type="button"
                    className="pbtn pbtn--sm"
                    onClick={() => {
                        onRename();
                        setMenuOpen(false);
                    }}
                >
                    <PixelIcon name="edit" size={13} />
                    Đổi tên
                </button>

                <button
                    type="button"
                    className="pbtn pbtn--sm pbtn--danger"
                    onClick={() => {
                        onLeaveRoom();
                        setMenuOpen(false);
                    }}
                >
                    <PixelIcon name="door" size={13} />
                    Rời phòng
                </button>
            </div>
        </header>
    );
}

export default memo(GameHeader);
