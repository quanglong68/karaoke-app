import { useCallback, useEffect, useState } from "react";
import PixelIcon from "./PixelIcon";
import Mascot from "./Mascot";
import { API_BASE_URL } from "../../constants/api";
import { notifyServerSleep, subscribeServerSleep } from "../../services/serverSleepEvents";

const HEALTH_PROBE_TIMEOUT_MS = 7000;
const HEALTH_POLL_INTERVAL_MS = 30_000;

function isSearchCrawler(): boolean {
    if (typeof navigator === "undefined") return false;
    return /Googlebot|Google-InspectionTool|AdsBot-Google|Bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot|Applebot|facebookexternalhit|LinkedInBot/i.test(
        navigator.userAgent || ""
    );
}

export default function ServerSleepBanner() {
    const [detectedSleep, setDetectedSleep] = useState(false);
    const [checking, setChecking] = useState(false);
    const [modalDismissed, setModalDismissed] = useState(false);

    const checkServerAwake = useCallback(async () => {
        if (import.meta.env.MODE === "test" || typeof fetch !== "function" || typeof window === "undefined" || isSearchCrawler()) {
            return;
        }
        const base = (API_BASE_URL || window.location.origin).replace(/\/+$/, "");
        if (!base.startsWith("http")) return;
        setChecking(true);
        const probeOnce = async (): Promise<boolean> => {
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
                return sleeping;
            } finally {
                window.clearTimeout(timeoutId);
            }
        };
        try {
            let sleeping = false;
            try {
                sleeping = await probeOnce();
            } catch {
                sleeping = true;
            }
            if (sleeping) {
                await new Promise((resolve) => window.setTimeout(resolve, 1200));
                try {
                    sleeping = await probeOnce();
                } catch {
                    sleeping = true;
                }
            }
            setDetectedSleep(sleeping);
            notifyServerSleep(sleeping);
            if (!sleeping) {
                setModalDismissed(false);
            }
        } finally {
            setChecking(false);
        }
    }, []);

    useEffect(() => {
        if (isSearchCrawler()) return;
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
        const probeTimer = window.setInterval(() => {
            void checkServerAwake();
        }, HEALTH_POLL_INTERVAL_MS);
        return () => {
            unsub();
            window.clearInterval(probeTimer);
        };
    }, [checkServerAwake]);

    if (isSearchCrawler()) {
        return null;
    }

    if (detectedSleep && !modalDismissed) {
        return (
            <div className="p-modal-scrim kb-sleep-modal-scrim" data-nosnippet="">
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
                data-nosnippet=""
                onClick={() => setModalDismissed(false)}
                aria-label="Mở lại thông báo bảo trì máy chủ Karaoke"
            >
                <PixelIcon name="clock" size={15} />
                <span>Máy chủ tạm gián đoạn · Nhấn để thử lại</span>
            </button>
        );
    }

    return null;
}
