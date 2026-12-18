import { useEffect, useRef, useState } from "react";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import PlayerAvatar from "./PlayerAvatar";
import { playerAuthService } from "../../services/playerAuthService";
import { getApiErrorMessage } from "../../services/apiError";
import { usePlayerAuth } from "../../context/PlayerAuthContext";
import { storage } from "../../utils/storage";
import { copyTextToClipboard } from "../../utils/clipboard";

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
    const [savingProfile, setSavingProfile] = useState(false);
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [showPwdBox, setShowPwdBox] = useState(false);
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmNewPassword, setConfirmNewPassword] = useState("");
    const [showPwdText, setShowPwdText] = useState(false);
    const [savingPwd, setSavingPwd] = useState(false);
    const [copiedTag, setCopiedTag] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [curPwdError, setCurPwdError] = useState<string | null>(null);
    const [newPwdError, setNewPwdError] = useState<string | null>(null);
    const [confirmPwdError, setConfirmPwdError] = useState<string | null>(null);
    const [pwdSubmitError, setPwdSubmitError] = useState<string | null>(null);
    const [successPopup, setSuccessPopup] = useState<{ title: string; message: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const curPwdInputRef = useRef<HTMLInputElement | null>(null);
    const newPwdInputRef = useRef<HTMLInputElement | null>(null);
    const confirmPwdInputRef = useRef<HTMLInputElement | null>(null);

    const playerId = player?.id ?? null;

    useEffect(() => {
        if (profileModalOpen && player) {
            setDisplayName(player.displayName);
            setBio(player.bio || "");
            setErrorMsg(null);
            setCurPwdError(null);
            setNewPwdError(null);
            setConfirmPwdError(null);
            setPwdSubmitError(null);
            setSuccessPopup(null);
            setShowPwdBox(false);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmNewPassword("");
        }
        // Only reset form + popups when the modal opens or active account switches,
        // NOT on every profile/avatar save that updates the player object.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [profileModalOpen, playerId]);

    if (!profileModalOpen || !player) return null;

    const hasProfileChanges =
        displayName.trim() !== player.displayName ||
        bio.trim() !== (player.bio || "");

    const handleSaveProfile = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingProfile || !hasProfileChanges) return;
        const trimmedName = displayName.trim();
        if (!trimmedName || trimmedName.length > 32) {
            setErrorMsg("Tên hiển thị phải từ 1 đến 32 ký tự.");
            return;
        }
        setSavingProfile(true);
        setErrorMsg(null);
        try {
            const updated = await playerAuthService.updateProfile({
                displayName: trimmedName,
                bio: bio.trim(),
            });
            updatePlayerState(updated);
            setDisplayName(updated.displayName);
            setBio(updated.bio || "");
            setSuccessPopup({
                title: "Lưu hồ sơ thành công!",
                message: "Tên hiển thị và tiểu sử mới của bạn đã được cập nhật.",
            });
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Chưa lưu được hồ sơ."));
        } finally {
            setSavingProfile(false);
        }
    };

    const handlePickPreset = async (presetId: string) => {
        setSavingProfile(true);
        setErrorMsg(null);
        try {
            const updated = await playerAuthService.updateProfile({ avatarPreset: presetId });
            updatePlayerState(updated);
            setSuccessPopup({
                title: "Đổi Avatar thành công!",
                message: "Ảnh đại diện mới đã được áp dụng.",
            });
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Chưa đổi được Avatar."));
        } finally {
            setSavingProfile(false);
        }
    };

    const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        if (file.size > 2 * 1024 * 1024) {
            setErrorMsg("Ảnh vượt quá 2MB. Vui lòng chọn ảnh nhẹ hơn.");
            return;
        }
        setUploadingAvatar(true);
        setErrorMsg(null);
        try {
            const updated = await playerAuthService.uploadAvatar(file);
            updatePlayerState(updated);
            setSuccessPopup({
                title: "Đổi ảnh đại diện thành công!",
                message: "Ảnh đại diện mới của bạn đã được tải lên và cập nhật.",
            });
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Không thể tải ảnh lên lúc này."));
        } finally {
            setUploadingAvatar(false);
        }
    };

    const focusInvalidField = (input: HTMLInputElement | null) => {
        if (!input) return;
        input.focus();
        if (typeof input.scrollIntoView === "function") {
            input.scrollIntoView({ block: "center", behavior: "smooth" });
        }
    };

    const handleChangePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (savingPwd) return;
        setErrorMsg(null);
        setCurPwdError(null);
        setNewPwdError(null);
        setConfirmPwdError(null);
        setPwdSubmitError(null);

        if (player.hasPassword && !currentPassword) {
            setCurPwdError("Vui lòng nhập mật khẩu hiện tại.");
            focusInvalidField(curPwdInputRef.current);
            return;
        }
        if (newPassword.length < 6) {
            setNewPwdError("Mật khẩu mới cần tối thiểu 6 ký tự.");
            focusInvalidField(newPwdInputRef.current);
            return;
        }
        if (newPassword !== confirmNewPassword) {
            setConfirmPwdError("Mật khẩu nhập lại không khớp.");
            focusInvalidField(confirmPwdInputRef.current);
            return;
        }
        setSavingPwd(true);
        try {
            const res = await playerAuthService.changePassword({
                currentPassword: player.hasPassword ? currentPassword : undefined,
                newPassword,
            });
            storage.setPlayerToken(res.token);
            setCurrentPassword("");
            setNewPassword("");
            setConfirmNewPassword("");
            setShowPwdBox(false);
            setSuccessPopup({
                title: "Đổi mật khẩu thành công!",
                message: "Mật khẩu mới đã được áp dụng cho tài khoản của bạn.",
            });
        } catch (err) {
            const msg = getApiErrorMessage(err, "Đổi mật khẩu thất bại.");
            setPwdSubmitError(msg);
            focusInvalidField(player.hasPassword ? curPwdInputRef.current : newPwdInputRef.current);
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
                                    void copyTextToClipboard(`#${player.playerTag}`).then((ok) => {
                                        if (ok) {
                                            setCopiedTag(true);
                                            window.setTimeout(() => setCopiedTag(false), 1800);
                                        }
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

                {errorMsg && (
                    <div className="kb-inline-error" role="alert">
                        {errorMsg}
                    </div>
                )}

                <section className="kb-profile-section">
                    <div className="kb-profile-section__head">
                        <h4>🖼️ Ảnh đại diện</h4>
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
                                {uploadingAvatar ? "Đang tải..." : "Tải ảnh (≤ 2MB)"}
                            </button>
                        </div>
                    </div>

                    <div className="kb-preset-grid" role="group" aria-label="Bộ Avatar có sẵn">
                        {avatarPresets.map((preset) => {
                            const active = player.avatarUrl === `preset:${preset.id}`;
                            return (
                                <button
                                    key={preset.id}
                                    type="button"
                                    aria-pressed={active}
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
                    {hasProfileChanges && (
                        <div className="kb-profile-save-bar">
                            <button
                                type="button"
                                className="pbtn pbtn--ghost pbtn--sm"
                                disabled={savingProfile}
                                onClick={() => {
                                    setDisplayName(player.displayName);
                                    setBio(player.bio || "");
                                    setErrorMsg(null);
                                }}
                            >
                                Hủy
                            </button>
                            <button type="submit" className="pbtn pbtn--primary pbtn--sm" disabled={savingProfile}>
                                <PixelIcon name="check" size={15} />
                                {savingProfile ? "Đang lưu..." : "Lưu thay đổi"}
                            </button>
                        </div>
                    )}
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
                            <PixelIcon name="door" size={14} />
                            Đăng xuất
                        </button>
                    </div>

                    {showPwdBox && (
                        <form className="kb-auth-form kb-pwd-box" onSubmit={handleChangePassword} noValidate>
                            {player.hasPassword && (
                                <div className="kb-auth-field">
                                    <label className="p-label" htmlFor="kb-cur-pwd">Mật khẩu hiện tại</label>
                                    <input
                                        ref={curPwdInputRef}
                                        id="kb-cur-pwd"
                                        className="p-input"
                                        type={showPwdText ? "text" : "password"}
                                        value={currentPassword}
                                        onChange={(e) => {
                                            setCurrentPassword(e.target.value);
                                            if (curPwdError) setCurPwdError(null);
                                            if (pwdSubmitError) setPwdSubmitError(null);
                                        }}
                                        aria-invalid={Boolean(curPwdError || pwdSubmitError)}
                                        aria-describedby={curPwdError ? "kb-cur-pwd-err" : pwdSubmitError ? "kb-pwd-submit-err" : undefined}
                                        disabled={savingPwd}
                                    />
                                    {curPwdError && (
                                        <p id="kb-cur-pwd-err" className="kb-inline-error" role="alert">
                                            {curPwdError}
                                        </p>
                                    )}
                                </div>
                            )}
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-new-pwd">Mật khẩu mới (≥ 6 ký tự)</label>
                                <div className="kb-password-input-wrap">
                                    <input
                                        ref={newPwdInputRef}
                                        id="kb-new-pwd"
                                        className="p-input"
                                        type={showPwdText ? "text" : "password"}
                                        value={newPassword}
                                        onChange={(e) => {
                                            setNewPassword(e.target.value);
                                            if (newPwdError) setNewPwdError(null);
                                            if (pwdSubmitError) setPwdSubmitError(null);
                                        }}
                                        aria-invalid={Boolean(newPwdError)}
                                        aria-describedby={newPwdError ? "kb-new-pwd-err" : undefined}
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
                                {newPwdError && (
                                    <p id="kb-new-pwd-err" className="kb-inline-error" role="alert">
                                        {newPwdError}
                                    </p>
                                )}
                            </div>
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-confirm-new-pwd">Nhập lại mật khẩu mới</label>
                                <input
                                    ref={confirmPwdInputRef}
                                    id="kb-confirm-new-pwd"
                                    className="p-input"
                                    type={showPwdText ? "text" : "password"}
                                    autoComplete="new-password"
                                    value={confirmNewPassword}
                                    onChange={(e) => {
                                        setConfirmNewPassword(e.target.value);
                                        if (confirmPwdError) setConfirmPwdError(null);
                                        if (pwdSubmitError) setPwdSubmitError(null);
                                    }}
                                    aria-invalid={Boolean(confirmPwdError)}
                                    aria-describedby={confirmPwdError ? "kb-confirm-new-pwd-err" : undefined}
                                    disabled={savingPwd}
                                />
                                {confirmPwdError && (
                                    <p id="kb-confirm-new-pwd-err" className="kb-inline-error" role="alert">
                                        {confirmPwdError}
                                    </p>
                                )}
                            </div>
                            {pwdSubmitError && (
                                <p id="kb-pwd-submit-err" className="kb-inline-error" role="alert">
                                    {pwdSubmitError}
                                </p>
                            )}
                            <button type="submit" className="pbtn pbtn--primary pbtn--sm" disabled={savingPwd}>
                                {savingPwd ? "Đang cập nhật..." : "Cập nhật mật khẩu"}
                            </button>
                        </form>
                    )}
                </section>
            </div>

            {successPopup && (
                <div className="kb-confirm-scrim" role="alertdialog" aria-modal="true" aria-labelledby="kb-confirm-title">
                    <div className="kb-confirm-dialog">
                        <div className="kb-confirm-dialog__icon" aria-hidden="true">✅</div>
                        <h3 id="kb-confirm-title" className="kb-confirm-dialog__title">{successPopup.title}</h3>
                        <p className="kb-confirm-dialog__msg">{successPopup.message}</p>
                        <button
                            type="button"
                            className="pbtn pbtn--primary kb-confirm-dialog__ok"
                            onClick={() => setSuccessPopup(null)}
                            autoFocus
                        >
                            OK
                        </button>
                    </div>
                </div>
            )}
        </Modal>
    );
}
