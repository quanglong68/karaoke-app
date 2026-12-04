import { useCallback, useEffect, useState } from "react";
import PixelIcon from "./PixelIcon";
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
    const [dismissed, setDismissed] = useState(false);

    const nightHour = clock.hour >= 1 && clock.hour < 7;
    const preSleepWarning = clock.hour === 0 && clock.minute >= 40;

    const checkServerAwake = useCallback(async () => {
        if (import.meta.env.MODE === "test" || typeof fetch !== "function" || typeof window === "undefined") {
            return;
        }
        const base = (API_BASE_URL || window.location.origin).replace(/\/+$/, "");
        if (!base.startsWith("http")) return;
        setChecking(true);
        try {
            const response = await fetch(`${base}/api/rooms/ice-servers`, {
                method: "GET",
                cache: "no-store",
                signal: AbortSignal.timeout(HEALTH_PROBE_TIMEOUT_MS),
            });
            const sleeping = response.status === 502 || response.status === 503 || response.status === 504;
            setDetectedSleep(sleeping);
            notifyServerSleep(sleeping);
            if (!sleeping) {
                setDismissed(false);
            }
        } catch {
            setDetectedSleep(true);
            notifyServerSleep(true);
        } finally {
            setChecking(false);
        }
    }, []);

    useEffect(() => {
        const unsub = subscribeServerSleep((sleeping) => {
            setDetectedSleep(sleeping);
            if (sleeping) {
                setDismissed(false);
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

    if (dismissed || (!detectedSleep && !nightHour && !preSleepWarning)) {
        return null;
    }

    const titleText = detectedSleep
        ? nightHour
            ? "Quán Karaoke đang tạm nghỉ bảo trì đêm (01:00 – 07:00 sáng)!"
            : "Máy chủ Karaoke đang tạm dừng bảo trì nâng cấp!"
        : preSleepWarning
            ? `Sắp đến giờ bảo trì đêm (${clock.label} – nghỉ lúc 01:00):`
            : "Quán Karaoke tạm nghỉ đêm (01:00 – 07:00 sáng):";

    const bodyText = detectedSleep
        ? nightHour
            ? "Máy chủ gói sinh viên tự nghỉ tiết kiệm chi phí từ 01:00 đến 07:00 sáng hằng ngày. Hẹn bạn 07:00 sáng quay lại hát tiếp nha! Vé Chủ Phòng 3k tự động cộng bù +8h (32h) để không thiệt giờ nào."
            : "Mong bạn thông cảm chờ ít phút hoặc bấm Thử lại để kiểm tra kết nối máy chủ."
        : preSleepWarning
            ? "Hệ thống sẽ tự nghỉ bảo trì lúc 01:00 – 07:00 sáng để sao lưu dữ liệu. Vé Chủ Phòng 3k đã cộng bù sẵn +8h (32h) nhé!"
            : "Giờ mở quán hằng ngày là 07:00 sáng – 01:00 đêm. Hẹn gặp lại bạn lúc 07:00 sáng!";

    return (
        <aside
            className={`kb-sleep-banner${detectedSleep ? " kb-sleep-banner--offline" : ""}`}
            role="status"
            aria-label="Thông báo trạng thái máy chủ Karaoke"
        >
            <div className="kb-sleep-banner__text">
                <PixelIcon name="clock" size={18} />
                <div>
                    <strong>{titleText}</strong> <span>{bodyText}</span>
                </div>
            </div>
            <div className="kb-sleep-banner__actions">
                <button
                    type="button"
                    className="pbtn pbtn--sm"
                    onClick={() => void checkServerAwake()}
                    disabled={checking}
                >
                    <PixelIcon name="refresh" size={14} />
                    {checking ? "Đang thử..." : "Thử lại"}
                </button>
                <button
                    type="button"
                    className="kb-sleep-banner__close"
                    onClick={() => setDismissed(true)}
                    aria-label="Ẩn thông báo bảo trì"
                >
                    <PixelIcon name="close" size={14} />
                </button>
            </div>
        </aside>
    );
}
