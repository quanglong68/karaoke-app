import { useState } from "react";
import { useNavigate } from "react-router-dom";
import PlayerAvatar from "./PlayerAvatar";
import { roomService } from "../../services/roomService";
import { usePlayerAuth } from "../../context/PlayerAuthContext";
import { storage } from "../../utils/storage";
import AuthModal from "./AuthModal";
import ProfileModal from "./ProfileModal";
import FriendsModal from "./FriendsModal";

export default function PlayerGlobalOverlays() {
    const {
        player,
        pendingInvites,
        dismissInvite,
        liveBanner,
        clearLiveBanner,
    } = usePlayerAuth();
    const navigate = useNavigate();
    const [joiningId, setJoiningId] = useState<string | null>(null);

    const activeInvite = pendingInvites[0] ?? null;

    const handleAcceptInvite = async () => {
        if (!activeInvite || !player || joiningId) return;
        setJoiningId(activeInvite.inviteId);
        try {
            const joined = await roomService.joinRoom(activeInvite.roomId, player.displayName);
            storage.setUserId(joined.user.userId);
            storage.setUserName(joined.user.userName);
            storage.setRoomId(joined.room.roomId);
            storage.setRoomName(joined.room.roomName);
            storage.setSessionToken(joined.sessionToken);
            await dismissInvite(activeInvite.inviteId);
            navigate(`/room/${joined.room.roomId}`);
        } catch {
            await dismissInvite(activeInvite.inviteId);
        } finally {
            setJoiningId(null);
        }
    };

    return (
        <>
            <AuthModal />
            <ProfileModal />
            <FriendsModal />

            {liveBanner && !activeInvite && (
                <div className="kb-social-toast" role="status">
                    <span>{liveBanner}</span>
                    <button type="button" className="pbtn pbtn--ghost pbtn--sm" onClick={clearLiveBanner}>
                        Đóng
                    </button>
                </div>
            )}

            {activeInvite && (
                <div className="kb-invite-toast" role="alert">
                    <div className="kb-invite-toast__head">
                        <PlayerAvatar
                            avatarUrl={activeInvite.fromAvatarUrl}
                            seed={activeInvite.fromPlayerId}
                            size={38}
                            online
                        />
                        <div>
                            <strong>{activeInvite.fromDisplayName}</strong> mời bạn hát cùng!
                            <div className="p-tiny">🎤 Phòng: {activeInvite.roomName}</div>
                        </div>
                    </div>
                    <div className="kb-invite-toast__actions">
                        <button
                            type="button"
                            className="pbtn pbtn--primary pbtn--sm"
                            disabled={joiningId !== null}
                            onClick={() => void handleAcceptInvite()}
                        >
                            {joiningId ? "Đang vào..." : "Vào phòng ngay"}
                        </button>
                        <button
                            type="button"
                            className="pbtn pbtn--ghost pbtn--sm"
                            onClick={() => void dismissInvite(activeInvite.inviteId)}
                        >
                            Bỏ qua
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
