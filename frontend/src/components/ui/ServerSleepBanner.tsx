import { useEffect, useState } from "react";
import PixelIcon from "./PixelIcon";
import { subscribeServerSleep } from "../../services/serverSleepEvents";

function isWithinNightSleepHours(): boolean {
    const now = new Date();
    const utcMs = now.getTime() + now.getTimezoneOffset() * 60_000;
    const vnHour = new Date(utcMs + 7 * 3600_000).getHours();
    return vnHour >= 23 || vnHour < 7;
}

export default function ServerSleepBanner() {
    const [detectedSleep, setDetectedSleep] = useState(false);
    const [nightHour, setNightHour] = useState(() => isWithinNightSleepHours());
    const [dismissed, setDismissed] = useState(false);

    useEffect(() => {
        const unsub = subscribeServerSleep((sleeping) => {
            setDetectedSleep(sleeping);
        });
        const interval = window.setInterval(() => {
            setNightHour(isWithinNightSleepHours());
        }, 60_000);
        return () => {
            unsub();
            window.clearInterval(interval);
        };
    }, []);

    if (dismissed || (!detectedSleep && !nightHour)) {
        return null;
    }

    return (
        <aside
            className="kb-sleep-banner"
            role="status"
            aria-label="Thông báo giờ đi ngủ của server sinh viên"
        >
            <div className="kb-sleep-banner__text">
                <PixelIcon name="clock" size={16} />
                <div>
                    <strong>
                        {detectedSleep
                            ? "Server sinh viên đang nghỉ đêm (23:00–07:00)!"
                            : "Giờ mở quán Karaoke (07:00–23:00):"}
                    </strong>{" "}
                    <span>
                        {detectedSleep
                            ? "Máy chủ Azure gói sinh viên tự nghỉ đêm để tiết kiệm điện, sáng 07:00 dậy hát tiếp nha! Vé Chủ Phòng 3k đã cộng sẵn +8h (32h) để không thiệt giờ nào."
                            : "Quán hát mở từ 07:00 – 23:00 hằng ngày. Qua 23h server nghỉ nên Vé Chủ Phòng 3k tặng bù +8h thành 32 tiếng nhé!"}
                    </span>
                </div>
            </div>
            <button
                type="button"
                className="kb-sleep-banner__close"
                onClick={() => setDismissed(true)}
                aria-label="Ẩn thông báo giờ ngủ"
            >
                <PixelIcon name="close" size={14} />
            </button>
        </aside>
    );
}
