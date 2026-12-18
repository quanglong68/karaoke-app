import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Modal from "../ui/Modal";
import PixelIcon from "../ui/PixelIcon";
import { playerAuthService } from "../../services/playerAuthService";
import { getApiErrorMessage } from "../../services/apiError";
import { usePlayerAuth, type AuthModalMode } from "../../context/PlayerAuthContext";
import { storage } from "../../utils/storage";

declare global {
    interface Window {
        google?: {
            accounts?: {
                id?: {
                    initialize: (config: {
                        client_id: string;
                        callback: (response: { credential?: string }) => void;
                    }) => void;
                    renderButton: (
                        element: HTMLElement,
                        options: Record<string, string | number>
                    ) => void;
                };
            };
        };
    }
}

export default function AuthModal() {
    const {
        authModalOpen,
        authModalMode,
        authModalReason,
        closeAuthModal,
        googleClientId,
        applyAuthSession,
    } = usePlayerAuth();
    const navigate = useNavigate();

    const [mode, setMode] = useState<AuthModalMode>(authModalMode);
    const [identifier, setIdentifier] = useState("");
    const [username, setUsername] = useState("");
    const [displayName, setDisplayName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [errorMsg, setErrorMsg] = useState("");
    const googleBtnRef = useRef<HTMLDivElement | null>(null);
    const lastGoogleWidthRef = useRef<number>(0);

    useEffect(() => {
        if (authModalOpen) {
            setMode(authModalMode);
            setConfirmPassword("");
            setErrorMsg("");
        }
    }, [authModalOpen, authModalMode]);

    useEffect(() => {
        if (!authModalOpen || !googleClientId) return;
        let cancelled = false;
        let resizeTimer: number | null = null;
        let observer: ResizeObserver | null = null;
        lastGoogleWidthRef.current = 0;

        const computeSafeWidth = () => {
            const parentWidth = googleBtnRef.current?.parentElement?.clientWidth || 0;
            const fallbackWidth = typeof window !== "undefined" ? window.innerWidth - 64 : 280;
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
                text: mode === "register" ? "signup_with" : "signin_with",
                shape: "rectangular",
                width: safeWidth,
                locale: "vi",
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
            const existing = document.querySelector<HTMLScriptElement>('script[data-google-gsi="true"], script[data-google-gsi="1"]');
            if (existing) {
                attachedScript = existing;
                existing.addEventListener("load", onScriptLoad, { once: true });
            } else {
                const script = document.createElement("script");
                script.src = "https://accounts.google.com/gsi/client";
                script.async = true;
                script.defer = true;
                script.dataset.googleGsi = "true";
                script.addEventListener("load", onScriptLoad, { once: true });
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
    }, [authModalOpen, googleClientId, mode, applyAuthSession]);

    if (!authModalOpen) return null;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setErrorMsg("");

        if (mode === "login") {
            if (!identifier.trim() || !password) {
                setErrorMsg("Hãy nhập đầy đủ tên đăng nhập/email và mật khẩu.");
                return;
            }
            setSubmitting(true);
            try {
                const res = await playerAuthService.login(identifier, password);
                if (res.role === "ADMIN") {
                    storage.setAdminSessionHint(true);
                    setPassword("");
                    closeAuthModal();
                    navigate("/admin", { replace: true });
                    return;
                }
                if (res.token && res.player) {
                    applyAuthSession(res.token, res.player);
                }
                setPassword("");
            } catch (err) {
                setErrorMsg(getApiErrorMessage(err, "Sai tài khoản hoặc mật khẩu."));
            } finally {
                setSubmitting(false);
            }
            return;
        }

        const cleanUser = username.trim().toLowerCase();
        if (!/^[a-z0-9_.]{3,24}$/.test(cleanUser)) {
            setErrorMsg("Tên tài khoản cần 3–24 ký tự gồm chữ thường, số, dấu _ hoặc .");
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
            setPassword("");
            setConfirmPassword("");
        } catch (err) {
            setErrorMsg(getApiErrorMessage(err, "Đăng ký thất bại. Vui lòng kiểm tra lại thông tin."));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Modal
            title={mode === "login" ? "Đăng nhập tài khoản" : "Đăng ký tài khoản mới"}
            icon="sparkles"
            onClose={closeAuthModal}
        >
            <div className="kb-auth-modal">
                {authModalReason && (
                    <div className="kb-auth-reason" role="status">
                        <PixelIcon name="gift" size={16} />
                        <span>{authModalReason}</span>
                    </div>
                )}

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
                            <label className="p-label" htmlFor="kb-auth-identifier">
                                Tên tài khoản hoặc Email
                            </label>
                            <input
                                id="kb-auth-identifier"
                                className="p-input"
                                type="text"
                                autoComplete="username"
                                placeholder="VD: quanglong hoặc email@gmail.com"
                                value={identifier}
                                onChange={(e) => setIdentifier(e.target.value)}
                                disabled={submitting}
                            />
                        </div>
                    ) : (
                        <>
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-auth-username">
                                    Tên tài khoản *
                                </label>
                                <input
                                    id="kb-auth-username"
                                    className="p-input"
                                    type="text"
                                    autoComplete="username"
                                    maxLength={24}
                                    placeholder="chữ thường, số, _ hoặc . (VD: miu_singer)"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    disabled={submitting}
                                />
                            </div>
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-auth-display">
                                    Tên hiển thị khi hát
                                </label>
                                <input
                                    id="kb-auth-display"
                                    className="p-input"
                                    type="text"
                                    maxLength={32}
                                    placeholder="VD: Miu Giọng Khủng"
                                    value={displayName}
                                    onChange={(e) => setDisplayName(e.target.value)}
                                    disabled={submitting}
                                />
                            </div>
                            <div className="kb-auth-field">
                                <label className="p-label" htmlFor="kb-auth-email">
                                    Email (tùy chọn — để liên kết Google)
                                </label>
                                <input
                                    id="kb-auth-email"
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
                        <label className="p-label" htmlFor="kb-auth-password">
                            Mật khẩu {mode === "register" ? "(tối thiểu 6 ký tự) *" : "*"}
                        </label>
                        <div className="kb-password-input-wrap">
                            <input
                                id="kb-auth-password"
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
                            <label className="p-label" htmlFor="kb-auth-confirm-password">
                                Nhập lại mật khẩu *
                            </label>
                            <input
                                id="kb-auth-confirm-password"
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

                <button
                    type="button"
                    className="pbtn pbtn--ghost pbtn--block pbtn--sm"
                    onClick={closeAuthModal}
                >
                    Tiếp tục với tư cách Khách
                </button>
            </div>
        </Modal>
    );
}
