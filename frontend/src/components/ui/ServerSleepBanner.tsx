import { useCallback, useEffect, useState } from "react";
import PixelIcon from "./PixelIcon";
import Mascot from "./Mascot";
import { API_BASE_URL } from "../../constants/api";
import { notifyServerSleep, subscribeServerSleep } from "../../services/serverSleepEvents";

const HEALTH_PROBE_TIMEOUT_MS = 3500;
const HEALTH_POLL_INTERVAL_MS = 30_000;

function getVietnamClock(): { hour: number; minute: number; label: string } {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
    const vn = new Date(utcMs + 7 * 3600_000);
    const hour = vn.getHours();
    const minute = vn.getMinutes();
    return {
        hour,
        minute,
        label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    };
}

export default function ServerSleepBanner() {
    const [detectedSleep, setDetectedSleep] = useState(false);
    const [clock, setClock] = useState(() => getVietnamClock());
    const [checking, setChecking] = useState(false);
    const [preSleepDismissed, setPreSleepDismissed] = useState(false);
    const [modalDismissed, setModalDismissed] = useState(false);

    // Nightly 01:00–07:00 auto-shutdown is paused (24/7 uptime); only surface maintenance modal when API is actually unreachable.
    const preSleepWarning = false;

    const checkServerAwake = useCallback(async () => {
        if (import.meta.env.MODE === "test" || typeof fetch !== "function" || typeof window === "undefined") {
            return;
        }
        const base = (API_BASE_URL || window.location.origin).replace(/\/+$/, "");
        if (!base.startsWith("http")) return;
        setChecking(true);
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), HEALTH_PROBE_TIMEOUT_MS);
        try {
            const response = await fetch(`${base}/api/rooms/ice-servers`, {
                method: "GET",
                cache: "no-store",
                signal: controller.signal,
            });
            const sleeping = response.status === 502 || response.status === 503 || response.status === 504;
            if (typeof response.text === "function") {
                await response.text().catch(() => undefined);
            } else {
                await response.body?.cancel?.().catch(() => undefined);
            }
            window.clearTimeout(timeoutId);
            setDetectedSleep(sleeping);
            notifyServerSleep(sleeping);
            if (!sleeping) {
                setPreSleepDismissed(false);
                setModalDismissed(false);
            }
        } catch {
            setDetectedSleep(true);
            notifyServerSleep(true);
        } finally {
            window.clearTimeout(timeoutId);
            setChecking(false);
        }
    }, []);

    useEffect(() => {
        const unsub = subscribeServerSleep((sleeping) => {
            setDetectedSleep((prev) => {
                if (sleeping && !prev) {
                    setModalDismissed(false);
                }
                return sleeping;
            });
            if (!sleeping) {
                setModalDismissed(false);
            }
        });
        void checkServerAwake();
        const clockTimer = window.setInterval(() => {
            setClock(getVietnamClock());
        }, 30_000);
        const probeTimer = window.setInterval(() => {
            void checkServerAwake();
        }, HEALTH_POLL_INTERVAL_MS);
        return () => {
            unsub();
            window.clearInterval(clockTimer);
            window.clearInterval(probeTimer);
        };
    }, [checkServerAwake]);

    if (detectedSleep && !modalDismissed) {
        return (
            <div className="p-modal-scrim kb-sleep-modal-scrim">
                <div
                    className="p-modal kb-sleep-modal"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="karaoke-maintenance-title"
                >
                    <div className="p-window-bar">
                        <span className="p-window-dots" aria-hidden="true">
                            <i /><i /><i />
                        </span>
                        <span className="p-window-title pixel-label">KARAOKE-SLEEP.EXE</span>
                        <button
                            type="button"
                            className="pbtn pbtn--sm pbtn--icon kb-sleep-modal__x"
                            onClick={() => setModalDismissed(true)}
                            aria-label="Đóng thông báo bảo trì"
                        >
                            <PixelIcon name="close" size={16} />
                        </button>
                    </div>

                    <div className="kb-sleep-modal__body">
                        <div className="kb-sleep-mascot-box">
                            <Mascot
                                size={92}
                                sleeping
                                pokeable={false}
                                label="Miu đang ngủ giữ giọng"
                            />
                            <span className="p-chip p-chip--mustard">
                                <PixelIcon name="clock" size={14} />
                                Tạm gián đoạn kết nối máy chủ
                            </span>
                        </div>

                        <h2 id="karaoke-maintenance-title" className="kb-sleep-modal__title">
                            Máy chủ đang tạm bảo trì hoặc khởi động lại
                        </h2>

                        <p className="kb-sleep-modal__desc">
                            Hệ thống đang cập nhật hoặc kết nối tạm gián đoạn. Vui lòng chờ vài giây rồi bấm kiểm tra kết nối lại nhé!
                        </p>

                        <p className="kb-sleep-modal__note">
                            <PixelIcon name="sparkles" size={14} />
                            <span>
                                Toàn bộ tài khoản, MicXu và Vé Chủ Phòng VIP (32 tiếng/ngày) của bạn đều được lưu an toàn trên máy chủ.
                            </span>
                        </p>

                        <div className="kb-sleep-modal__actions">
                            <button
                                type="button"
                                className="pbtn pbtn--primary"
                                onClick={() => void checkServerAwake()}
                                disabled={checking}
                            >
                                <PixelIcon name="refresh" size={15} />
                                {checking ? "Đang kiểm tra kết nối..." : "Kiểm tra kết nối lại"}
                            </button>
                            <button
                                type="button"
                                className="pbtn pbtn--ghost"
                                onClick={() => setModalDismissed(true)}
                            >
                                Đóng tạm xem sảnh
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    if (detectedSleep && modalDismissed) {
        return (
            <button
                type="button"
                className="kb-sleep-pill"
                onClick={() => setModalDismissed(false)}
                aria-label="Mở lại thông báo bảo trì máy chủ Karaoke"
            >
                <PixelIcon name="clock" size={15} />
                <span>Máy chủ tạm gián đoạn · Nhấn để thử lại</span>
            </button>
        );
    }

    if (!detectedSleep && preSleepWarning && !preSleepDismissed) {
        return (
            <aside
                className="kb-sleep-banner"
                role="status"
                aria-label="Thông báo sắp đến giờ bảo trì máy chủ Karaoke"
            >
                <div className="kb-sleep-banner__text">
                    <PixelIcon name="clock" size={18} />
                    <div>
                        <strong>Sắp đến giờ bảo trì đêm ({clock.label} – nghỉ lúc 01:00):</strong>{" "}
                        <span>
                            Hệ thống sẽ tạm nghỉ bảo trì lúc 01:00 – 07:00 sáng để sao lưu dữ liệu. Vé Chủ Phòng 3k đã cộng bù sẵn +8h (32h) nhé!
                        </span>
                    </div>
                </div>
                <div className="kb-sleep-banner__actions">
                    <button
                        type="button"
                        className="kb-sleep-banner__close"
                        onClick={() => setPreSleepDismissed(true)}
                        aria-label="Ẩn thông báo bảo trì"
                    >
                        <PixelIcon name="close" size={14} />
                    </button>
                </div>
            </aside>
        );
    }

    return null;
}
