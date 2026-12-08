import { useEffect, useRef, useState } from "react";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "./PlayerAvatar";
import { playerAuthService } from "../../services/playerAuthService";
import { getApiErrorMessage } from "../../services/apiError";
import { usePlayerAuth } from "../../context/PlayerAuthContext";
import { storage } from "../../utils/storage";

export default function ProfileModal() {
    const {
        player,
        avatarPresets,
        profileModalOpen,
        closeProfileModal,
        updatePlayerState,
        logout,
    } = usePlayerAuth();

    const [displayName, setDisplayName] = useState("");
    const [bio, setBio] = useState("");
    const [selectedPreset, setSelectedPreset] = useState<string>("");
    const [savingProfile, setSavingProfile] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [showPwdBox, setShowPwdBox] = useState(false);
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [showPwdText, setShowPwdText] = useState(false);
    const [savingPwd, setSavingPwd] = useState(false);
    const [copiedTag, setCopiedTag] = useState(false);
    const [feedback, setFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const playerId = player?.id ?? null;

    useEffect(() => {
        if (profileModalOpen && player) {
            setDisplayName(player.displayName);
            setBio(player.bio || "");
            setSelectedPreset(player.avatarUrl.startsWith("preset:") ? player.avatarUrl.slice(7) : "");
            setFeedback(null);
            setShowPwdBox(false);
            setCurrentPassword("");
            setNewPassword("");
        }
        // Only reset form + feedback when the modal opens or active account switches,
        // NOT on every profile/avatar save that updates the player object.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profileModalOpen, playerId]);

    if (!profileModalOpen || !player) return null;

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingProfile) return;
        const trimmedName = displayName.trim();
        if (!trimmedName || trimmedName.length > 32) {
            setFeedback({ type: "error", text: "Tên hiển thị phải từ 1 đến 32 ký tự." });
            return;
        }
        setSavingProfile(true);
        setFeedback(null);
        try {
            const updated = await playerAuthService.updateProfile({
                displayName: trimmedName,
                bio: bio.trim(),
                avatarPreset: selectedPreset || undefined,
            });
            updatePlayerState(updated);
            setFeedback({ type: "success", text: "Đã lưu hồ sơ của bạn!" });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Chưa lưu được hồ sơ.") });
        } finally {
            setSavingProfile(false);
        }
    };

    const handlePickPreset = async (presetId: string) => {
        setSelectedPreset(presetId);
        setSavingProfile(true);
        setFeedback(null);
        try {
            const updated = await playerAuthService.updateProfile({ avatarPreset: presetId });
            updatePlayerState(updated);
            setFeedback({ type: "success", text: "Đã đổi Avatar mới!" });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Chưa đổi được Avatar.") });
        } finally {
            setSavingProfile(false);
        }
    };

    const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            setFeedback({ type: "error", text: "Ảnh vượt quá 2MB. Bạn chọn ảnh nhẹ hơn nhé!" });
            return;
        }
        setUploadingAvatar(true);
        setFeedback(null);
        try {
            const updated = await playerAuthService.uploadAvatar(file);
            updatePlayerState(updated);
            setSelectedPreset("");
            setFeedback({ type: "success", text: "Đã tải lên ảnh đại diện mới (tự cắt vuông 256×256)!" });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Không thể tải ảnh lên lúc này.") });
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingPwd) return;
        if (newPassword.length < 6) {
            setFeedback({ type: "error", text: "Mật khẩu mới cần tối thiểu 6 ký tự." });
            return;
        }
        setSavingPwd(true);
        setFeedback(null);
        try {
            const res = await playerAuthService.changePassword({
                currentPassword: player.hasPassword ? currentPassword : undefined,
                newPassword,
            });
            storage.setPlayerToken(res.token);
            setCurrentPassword("");
            setNewPassword("");
            setShowPwdBox(false);
            setFeedback({ type: "success", text: "Đã cập nhật mật khẩu và làm mới phiên bảo mật!" });
        } catch (err) {
            setFeedback({ type: "error", text: getApiErrorMessage(err, "Đổi mật khẩu thất bại.") });
        } finally {
            setSavingPwd(false);
        }
    };

    const vipExpiryLabel = player.vipActive && player.vipExpiresAt
        ? new Date(player.vipExpiresAt).toLocaleString("vi-VN", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        })
        : null;

    return (
        <Modal title="Hồ sơ & Đổi Avatar" icon="sparkles" wide onClose={closeProfileModal}>
            <div className="kb-profile-modal">
                <div className="kb-profile-hero">
                    <PlayerAvatar
                        avatarUrl={player.avatarUrl}
                        seed={player.id}
                        size={72}
                        online
                        ring={player.isPremium ? "premium" : player.vipActive ? "vip" : "none"}
                    />
                    <div className="kb-profile-hero__meta">
                        <div className="kb-profile-hero__name-row">
                            <h3>{player.displayName}</h3>
                            {player.isPremium && <span className="kb-badge-chip kb-badge-chip--premium">👑 PREMIUM</span>}
                            {player.vipActive && <span className="p-chip p-chip--mustard">🎟️ VIP Chủ Phòng</span>}
                        </div>
                        <div className="kb-profile-hero__sub">
                            <span>@{player.username}</span>
                            <span>·</span>
                            <code>#{player.playerTag}</code>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                onClick={() => {
                                    void navigator.clipboard?.writeText(`#${player.playerTag}`).then(() => {
                                        setCopiedTag(true);
                                        window.setTimeout(() => setCopiedTag(false), 1800);
                                    });
                                }}
                            >
                                {copiedTag ? "Đã chép Tag" : "Copy Tag"}
                            </button>
                        </div>
                        <div className="kb-profile-hero__stats">
                            <span className="kb-coin-chip">
                                <PixelIcon name="coin" size={13} />
                                <strong>{player.coinBalance.toLocaleString("vi-VN")}</strong> MicXu
                            </span>
                            {vipExpiryLabel ? (
                                <span className="p-chip p-chip--sage">VIP đến {vipExpiryLabel}</span>
                            ) : (
                                <span className="p-chip">Chưa có Vé Phòng VIP</span>
                            )}
                        </div>
                    </div>
                </div>

                {feedback && (
                    <div
                        className={feedback.type === "error" ? "kb-inline-error" : "kb-inline-success"}
                        role="status"
                    >
                        {feedback.text}
                    </div>
                )}

                <section className="kb-profile-section">
                    <div className="kb-profile-section__head">
                        <h4>🖼️ Đổi ảnh đại diện</h4>
                        <div>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                hidden
                                onChange={handleUploadFile}
                            />
                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--sm"
                                disabled={uploadingAvatar}
                                onClick={() => fileInputRef.current?.click()}
                            >
                                <PixelIcon name="upload" size={14} />
                                {uploadingAvatar ? "Đang tải lên..." : "Tải ảnh từ máy (≤ 2MB)"}
                            </button>
                        </div>
                    </div>

                    <div className="kb-preset-grid" role="list" aria-label="Bộ Avatar có sẵn">
                        {avatarPresets.map((preset) => {
                            const active = player.avatarUrl === `preset:${preset.id}`;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    role="listitem"
                                    className={`kb-preset-btn${active ? " is-active" : ""}`}
                                    disabled={savingProfile || uploadingAvatar}
                                    onClick={() => void handlePickPreset(preset.id)}
                                    title={preset.label}
                                >
                                    <span
                                        className="kb-preset-btn__circle"
                                        style={{
                                            background: `linear-gradient(135deg, ${preset.bgFrom}, ${preset.bgTo})`,
                                            color: preset.accent,
                                        }}
                                    >
                                        {preset.emoji}
                                    </span>
                                    <span className="kb-preset-btn__label">{preset.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </section>

                <form className="kb-profile-section kb-auth-form" onSubmit={handleSaveProfile}>
                    <h4>✏️ Thông tin cá nhân</h4>
                    <div className="kb-auth-field">
                        <label className="p-label" htmlFor="kb-prof-name">Tên hiển thị</label>
                        <input
                            id="kb-prof-name"
                            className="p-input"
                            type="text"
                            maxLength={32}
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            disabled={savingProfile}
                        />
                    </div>
                    <div className="kb-auth-field">
                        <label className="p-label" htmlFor="kb-prof-bio">
                            Tiểu sử ngắn ({bio.length}/120)
                        </label>
                        <input
                            id="kb-prof-bio"
                            className="p-input"
                            type="text"
                            maxLength={120}
                            placeholder="VD: Chuyên trị nhạc Trịnh & Sơn Tùng 🎶"
                            value={bio}
                            onChange={(e) => setBio(e.target.value)}
                            disabled={savingProfile}
                        />
                    </div>
                    <button type="submit" className="pbtn pbtn--secondary" disabled={savingProfile}>
                        <PixelIcon name="check" size={15} />
                        {savingProfile ? "Đang lưu..." : "Lưu thay đổi hồ sơ"}
                    </button>
                </form>

                <section className="kb-profile-section">
                    <div className="kb-profile-footer-actions">
                        <button
                            type="button"
                            className="pbtn pbtn--ghost pbtn--sm"
                            onClick={() => setShowPwdBox((v) => !v)}
                        >
                            <PixelIcon name="key" size={14} />
                            {player.hasPassword ? "Đổi mật khẩu" : "Đặt thêm mật khẩu"}
                        </button>
                        <button
                            type="button"
                            className="pbtn pbtn--danger pbtn--sm"
                            onClick={() => void logout()}
                        >
                            <PixelIcon name="logout" size={14} />
                            Đăng xuất
                        </button>
                    </div>

                    {showPwdBox && (
                        <form className="kb-auth-form kb-pwd-box" onSubmit={handleChangePassword}>
                            {player.hasPassword && (
                                <div className="kb-auth-field">
                                    <label className="p-label" htmlFor="kb-cur-pwd">Mật khẩu hiện tại</label>
                                    <input
                                        id="kb-cur-pwd"
                                        className="p-input"
                                        type={showPwdText ? "text" : "password"}
                                        value={currentPassword}
                                        onChange={(e) => setCurrentPassword(e.target.value)}
                                        disabled={savingPwd}
                                    />
                                </div>
                            )}
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-new-pwd">Mật khẩu mới (≥ 6 ký tự)</label>
                                <div className="kb-password-input-wrap">
                                    <input
                                        id="kb-new-pwd"
                                        className="p-input"
                                        type={showPwdText ? "text" : "password"}
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        disabled={savingPwd}
                                    />
                                    <button
                                        type="button"
                                        className="kb-password-eye"
                                        aria-label={showPwdText ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                                        onClick={() => setShowPwdText((v) => !v)}
                                    >
                                        {showPwdText ? "🙈" : "👁️"}
                                    </button>
                                </div>
                            </div>
                            <button type="submit" className="pbtn pbtn--primary pbtn--sm" disabled={savingPwd}>
                                {savingPwd ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                            </button>
                        </form>
                    )}
                </section>
            </div>
        </Modal>
    );
}
