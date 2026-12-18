import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Mascot from "../ui/Mascot";
import PixelIcon from "../ui/PixelIcon";
import { playerAuthService } from "../../services/playerAuthService";
import { getApiErrorMessage } from "../../services/apiError";
import { usePlayerAuth, type AuthModalMode } from "../../context/PlayerAuthContext";
import { storage } from "../../utils/storage";
import { MAX_USER_NAME_LENGTH } from "../../constants/game";

interface WelcomeAuthGateProps {
    onEnterGuest: (guestName: string) => void;
}

export default function WelcomeAuthGate({ onEnterGuest }: WelcomeAuthGateProps) {
    const { googleClientId, applyAuthSession } = usePlayerAuth();
    const navigate = useNavigate();

    const [mode, setMode] = useState<AuthModalMode>("login");
    const [identifier, setIdentifier] = useState("");
    const [username, setUsername] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");

    const [guestInputOpen, setGuestInputOpen] = useState(false);
    const [guestName, setGuestName] = useState(() => storage.getUserName());
    const [guestError, setGuestError] = useState("");

    const googleBtnRef = useRef<HTMLDivElement | null>(null);
    const lastGoogleWidthRef = useRef<number>(0);

    useEffect(() => {
        if (!googleClientId) return;
        let cancelled = false;
        let resizeTimer: number | null = null;
        let observer: ResizeObserver | null = null;
        lastGoogleWidthRef.current = 0;

        const computeSafeWidth = () => {
            const parentWidth = googleBtnRef.current?.parentElement?.clientWidth || 0;
            const fallbackWidth = typeof window !== "undefined" ? window.innerWidth - 56 : 280;
            const containerWidth = parentWidth > 0 ? parentWidth : fallbackWidth;
            return Math.min(300, Math.max(220, Math.floor(containerWidth - 8)));
        };

        const renderGoogleButton = (force = false) => {
            if (cancelled || !googleBtnRef.current || !window.google?.accounts?.id) return;
            const safeWidth = computeSafeWidth();
            if (!force && lastGoogleWidthRef.current > 0 && Math.abs(safeWidth - lastGoogleWidthRef.current) < 4) {
                return;
            }
            lastGoogleWidthRef.current = safeWidth;
            googleBtnRef.current.innerHTML = "";
            window.google.accounts.id.initialize({
                client_id: googleClientId,
                callback: async (res: { credential?: string }) => {
                    if (!res.credential || cancelled) return;
                    setSubmitting(true);
                    setErrorMsg("");
                    try {
                        const auth = await playerAuthService.loginWithGoogle(res.credential);
                        if (auth.token && auth.player) {
                            applyAuthSession(auth.token, auth.player);
                        }
                    } catch (err) {
                        setErrorMsg(getApiErrorMessage(err, "Đăng nhập Google thất bại. Vui lòng thử lại."));
                    } finally {
                        if (!cancelled) setSubmitting(false);
                    }
                },
            });
            window.google.accounts.id.renderButton(googleBtnRef.current, {
                theme: "outline",
                size: "large",
                shape: "rectangular",
                text: mode === "register" ? "signup_with" : "signin_with",
                locale: "vi",
                width: safeWidth,
            });
        };

        const scheduleReRender = () => {
            if (cancelled) return;
            if (resizeTimer !== null) window.clearTimeout(resizeTimer);
            resizeTimer = window.setTimeout(() => {
                resizeTimer = null;
                renderGoogleButton(false);
            }, 120);
        };

        const parentEl = googleBtnRef.current?.parentElement;
        if (parentEl && typeof ResizeObserver !== "undefined") {
            observer = new ResizeObserver(scheduleReRender);
            observer.observe(parentEl);
        }
        window.addEventListener("resize", scheduleReRender);

        const onScriptLoad = () => renderGoogleButton(true);
        let attachedScript: HTMLScriptElement | null = null;

        if (window.google?.accounts?.id) {
            renderGoogleButton(true);
        } else {
            const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi="1"]');
            if (existing) {
                attachedScript = existing;
                existing.addEventListener("load", onScriptLoad);
            } else {
                const script = document.createElement("script");
                script.src = "https://accounts.google.com/gsi/client";
                script.async = true;
                script.defer = true;
                script.dataset.googleGsi = "1";
                script.addEventListener("load", onScriptLoad);
                document.head.appendChild(script);
                attachedScript = script;
            }
        }

        return () => {
            cancelled = true;
            if (resizeTimer !== null) window.clearTimeout(resizeTimer);
            observer?.disconnect();
            window.removeEventListener("resize", scheduleReRender);
            attachedScript?.removeEventListener("load", onScriptLoad);
        };
    }, [googleClientId, mode, applyAuthSession]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setErrorMsg("");

        if (mode === "login") {
            if (!identifier.trim() || !password) {
                setErrorMsg("Vui lòng nhập tài khoản và mật khẩu.");
                return;
            }
            setSubmitting(true);
            try {
                const res = await playerAuthService.login(identifier.trim(), password);
                if (res.role === "ADMIN") {
                    storage.setAdminSessionHint(true);
                    navigate("/admin", { replace: true });
                    return;
                }
                if (res.token && res.player) {
                    applyAuthSession(res.token, res.player);
                }
            } catch (err) {
                setErrorMsg(getApiErrorMessage(err, "Sai tài khoản hoặc mật khẩu."));
            } finally {
                setSubmitting(false);
            }
            return;
        }

        const cleanUser = username.trim().toLowerCase();
        if (!/^[a-z0-9_.]{3,24}$/.test(cleanUser)) {
            setErrorMsg("Tên tài khoản gồm 3–24 ký tự thường, số, _ hoặc .");
            return;
        }
        if (password.length < 6) {
            setErrorMsg("Mật khẩu cần tối thiểu 6 ký tự.");
            return;
        }
        if (password !== confirmPassword) {
            setErrorMsg("Mật khẩu nhập lại không khớp.");
            return;
        }
        setSubmitting(true);
        try {
            const res = await playerAuthService.register({
                username: cleanUser,
                password,
                displayName: displayName.trim() || cleanUser,
                email: email.trim() || undefined,
            });
            if (res.token && res.player) {
                applyAuthSession(res.token, res.player);
            }
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Đăng ký thất bại. Vui lòng thử lại."));
        } finally {
            setSubmitting(false);
        }
    };

    const handleQuickGuestClick = () => {
        const saved = guestName.trim();
        if (saved && !guestInputOpen) {
            onEnterGuest(saved);
            return;
        }
        setGuestInputOpen(true);
        setGuestError("");
    };

    const handleConfirmGuest = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = guestName.trim();
        if (!trimmed) {
            setGuestError("Hãy nhập tên hiển thị của bạn.");
            return;
        }
        if (trimmed.length > MAX_USER_NAME_LENGTH) {
            setGuestError(`Tên hiển thị tối đa ${MAX_USER_NAME_LENGTH} ký tự.`);
            return;
        }
        onEnterGuest(trimmed);
    };

    return (
        <main className="lobby-page">
            <div className="kb-welcome-shell">
                <section className="lobby-card kb-welcome-card" aria-label="Đăng nhập Karaoke Battle">
                    <div className="p-window-bar">
                        <span className="p-window-dots" aria-hidden="true">
                            <i /><i /><i />
                        </span>
                        <span className="p-window-title pixel-label">karaoke-battle.exe</span>
                        <span className="p-window-title pixel-label">cozy edition</span>
                    </div>

                    <div className="kb-welcome-grid">
                        <div className="kb-welcome-brand">
                            <div className="kb-welcome-mascot">
                                <Mascot size={118} pokeable={false} />
                            </div>
                            <h1 className="lobby-title kb-welcome-title">Karaoke Battle</h1>
                            <p className="kb-welcome-tagline">
                                Hát cùng bạn bè · Chấm điểm bằng AI
                            </p>
                            <div className="kb-welcome-chips">
                                <span className="p-chip p-chip--sage">🎤 Phòng hát vui</span>
                                <span className="p-chip p-chip--mustard">🎁 Quà &amp; Avatar</span>
                                <span className="p-chip">👥 Kết bạn</span>
                            </div>
                        </div>

                        <div className="kb-welcome-auth">
                            <div className="kb-auth-tabs" role="tablist">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={mode === "login"}
                                    className={`kb-auth-tab${mode === "login" ? " is-active" : ""}`}
                                    onClick={() => {
                                        setMode("login");
                                        setConfirmPassword("");
                                        setErrorMsg("");
                                    }}
                                >
                                    Đăng nhập
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={mode === "register"}
                                    className={`kb-auth-tab${mode === "register" ? " is-active" : ""}`}
                                    onClick={() => {
                                        setMode("register");
                                        setConfirmPassword("");
                                        setErrorMsg("");
                                    }}
                                >
                                    Đăng ký
                                </button>
                            </div>

                            {googleClientId && (
                                <div className="kb-auth-google-wrap">
                                    <div ref={googleBtnRef} className="kb-auth-google-slot" />
                                    <div className="p-divider">hoặc dùng mật khẩu</div>
                                </div>
                            )}

                            <form className="kb-auth-form" onSubmit={handleSubmit}>
                                {mode === "login" ? (
                                    <div className="kb-auth-field">
                                        <label className="p-label" htmlFor="kb-welcome-identifier">
                                            Tài khoản hoặc Email
                                        </label>
                                        <input
                                            id="kb-welcome-identifier"
                                            className="p-input"
                                            type="text"
                                            autoComplete="username"
                                            placeholder="Nhập tên tài khoản hoặc email"
                                            value={identifier}
                                            onChange={(e) => setIdentifier(e.target.value)}
                                            disabled={submitting}
                                        />
                                    </div>
                                ) : (
                                    <>
                                        <div className="kb-welcome-form-pair">
                                            <div className="kb-auth-field">
                                                <label className="p-label" htmlFor="kb-welcome-username">
                                                    Tên tài khoản *
                                                </label>
                                                <input
                                                    id="kb-welcome-username"
                                                    className="p-input"
                                                    type="text"
                                                    autoComplete="username"
                                                    maxLength={24}
                                                    placeholder="VD: miu_singer"
                                                    value={username}
                                                    onChange={(e) => setUsername(e.target.value)}
                                                    disabled={submitting}
                                                />
                                            </div>
                                            <div className="kb-auth-field">
                                                <label className="p-label" htmlFor="kb-welcome-display">
                                                    Tên hiển thị
                                                </label>
                                                <input
                                                    id="kb-welcome-display"
                                                    className="p-input"
                                                    type="text"
                                                    maxLength={32}
                                                    placeholder="VD: Miu Giọng Khủng"
                                                    value={displayName}
                                                    onChange={(e) => setDisplayName(e.target.value)}
                                                    disabled={submitting}
                                                />
                                            </div>
                                        </div>
                                        <div className="kb-auth-field">
                                            <label className="p-label" htmlFor="kb-welcome-email">
                                                Email (không bắt buộc)
                                            </label>
                                            <input
                                                id="kb-welcome-email"
                                                className="p-input"
                                                type="email"
                                                autoComplete="email"
                                                placeholder="ban@gmail.com"
                                                value={email}
                                                onChange={(e) => setEmail(e.target.value)}
                                                disabled={submitting}
                                            />
                                        </div>
                                    </>
                                )}

                                <div className="kb-auth-field">
                                    <label className="p-label" htmlFor="kb-welcome-password">
                                        Mật khẩu {mode === "register" ? "(≥ 6 ký tự) *" : ""}
                                    </label>
                                    <div className="kb-password-input-wrap">
                                        <input
                                            id="kb-welcome-password"
                                            className="p-input"
                                            type={showPassword ? "text" : "password"}
                                            autoComplete={mode === "register" ? "new-password" : "current-password"}
                                            maxLength={72}
                                            placeholder="Nhập mật khẩu..."
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            disabled={submitting}
                                        />
                                        <button
                                            type="button"
                                            className="kb-password-eye"
                                            aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                                            onClick={() => setShowPassword((v) => !v)}
                                        >
                                            {showPassword ? "🙈" : "👁️"}
                                        </button>
                                    </div>
                                </div>

                                {mode === "register" && (
                                    <div className="kb-auth-field">
                                        <label className="p-label" htmlFor="kb-welcome-confirm-password">
                                            Nhập lại mật khẩu *
                                        </label>
                                        <input
                                            id="kb-welcome-confirm-password"
                                            className="p-input"
                                            type={showPassword ? "text" : "password"}
                                            autoComplete="new-password"
                                            maxLength={72}
                                            placeholder="Nhập lại mật khẩu để xác nhận..."
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            disabled={submitting}
                                        />
                                    </div>
                                )}

                                {errorMsg && (
                                    <div className="kb-inline-error" role="alert">
                                        {errorMsg}
                                    </div>
                                )}

                                <button
                                    type="submit"
                                    className="pbtn pbtn--primary pbtn--block"
                                    disabled={submitting}
                                >
                                    <PixelIcon name="check" size={16} />
                                    {submitting
                                        ? "Đang xử lý..."
                                        : mode === "login"
                                            ? "Đăng nhập"
                                            : "Tạo tài khoản"}
                                </button>
                            </form>

                            <div className="p-divider">hoặc</div>

                            {!guestInputOpen ? (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--secondary pbtn--block"
                                        onClick={() => {
                                            const demoName = guestName.trim() || "Khách trải nghiệm";
                                            storage.setUserName(demoName);
                                            storage.setGuestEntered(true);
                                            navigate("/solo", {
                                                state: {
                                                    playerName: demoName,
                                                    avatarSeed: demoName,
                                                },
                                            });
                                        }}
                                    >
                                        <PixelIcon name="mic" size={16} />
                                        Hát thử Solo AI ngay (không cần đăng nhập)
                                    </button>
                                    <button
                                        type="button"
                                        className="pbtn pbtn--ghost pbtn--block"
                                        onClick={handleQuickGuestClick}
                                    >
                                        <PixelIcon name="users" size={16} />
                                        Chơi nhanh không cần đăng nhập
                                    </button>
                                </div>
                            ) : (
                                <form className="kb-welcome-guest-box" onSubmit={handleConfirmGuest}>
                                    <div className="kb-welcome-guest-row">
                                        <input
                                            id="kb-welcome-guest-name"
                                            className="p-input"
                                            type="text"
                                            maxLength={MAX_USER_NAME_LENGTH}
                                            placeholder="Nhập tên hiển thị (VD: Linh, Nam...)"
                                            value={guestName}
                                            onChange={(e) => {
                                                setGuestName(e.target.value);
                                                setGuestError("");
                                            }}
                                            autoFocus
                                        />
                                        <button type="submit" className="pbtn pbtn--secondary">
                                            Vào sảnh
                                        </button>
                                    </div>
                                    {guestError && (
                                        <div className="kb-inline-error" role="alert">
                                            {guestError}
                                        </div>
                                    )}
                                </form>
                            )}
                        </div>
                    </div>
                </section>
            </div>
        </main>
    );
}
