import type { LyricsStatus } from "../../types/game";
import PixelIcon from "../ui/PixelIcon";

interface PerformancePanelProps {
    perfCountdown: number;
    totalSeconds: number;
    minSeconds: number;
    lyrics: string;
    isSinger: boolean;
    singerName: string | null;
    onFinish: () => void;
    lyricsStatus?: LyricsStatus;
    volumeLevel?: number;
    currentPitchHz?: number;
    hasMicPermission?: boolean;
}

export default function PerformancePanel({
    perfCountdown,
    totalSeconds,
    minSeconds,
    lyrics,
    isSinger,
    singerName,
    onFinish,
    lyricsStatus = "idle",
    volumeLevel = 0,
    currentPitchHz = 0,
    hasMicPermission,
}: PerformancePanelProps) {
    const progress = Math.max(0, Math.min(100, (perfCountdown / totalSeconds) * 100));
    const secondsUntilFinish = Math.max(0, perfCountdown - (totalSeconds - minSeconds));
    const canFinish = secondsUntilFinish === 0;
    const micMissing = hasMicPermission === false;
    const meterPct = micMissing ? 0 : Math.min(100, Math.max(0, Math.round(volumeLevel * 100)));

    return (
        <div className="perf-panel">
            <div className="perf-head">
                <span className="perf-title">
                    <PixelIcon name="mic" size={18} />
                    Hát theo lời
                </span>
                <div className="perf-head-side">
                    <span className="live-badge">
                        <span className="live-dot" />
                        {isSinger ? "Bạn đang hát" : `${singerName ?? "Ai đó"} đang hát`}
                    </span>
                    <span className="perf-timer" aria-label={`Còn ${perfCountdown} giây`}>
                        {perfCountdown}s
                    </span>
                </div>
            </div>

            <div
                className="perf-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={totalSeconds}
                aria-valuenow={perfCountdown}
                aria-label="Thời gian biểu diễn còn lại"
            >
                <div className="perf-bar-fill" style={{ width: `${progress}%` }} />
            </div>

            {isSinger && (
                <div
                    className={`kb-pitch-meter${micMissing ? " is-muted" : ""}`}
                    aria-label={micMissing ? "Chưa có tín hiệu micro" : "Mức âm lượng và cao độ micro trực tiếp"}
                >
                    <span className="kb-pitch-meter__label">
                        <PixelIcon name={micMissing ? "warning" : "mic"} size={13} />
                        {micMissing ? "Thiếu micro" : "Tín hiệu Mic"}
                    </span>
                    <div className="kb-pitch-meter__track" aria-hidden="true">
                        <div className="kb-pitch-meter__fill" style={{ width: `${meterPct}%` }} />
                    </div>
                    <span className="kb-pitch-meter__hz">
                        {micMissing
                            ? "0đ (nghe thử)"
                            : currentPitchHz > 0
                                ? `${Math.round(currentPitchHz)} Hz`
                                : meterPct > 8
                                    ? "Đang thu..."
                                    : "Chờ giọng..."}
                    </span>
                </div>
            )}

            <div className="perf-lyrics">
                {lyrics || "Đang tải lời bài hát..."}
            </div>

            <div className="perf-actions">
                {isSinger ? (
                    <>
                        <button
                            type="button"
                            className="pbtn pbtn--primary"
                            onClick={onFinish}
                            disabled={!canFinish}
                        >
                            <PixelIcon name="check" size={18} />
                            Hát xong rồi!
                        </button>
                        {!canFinish && (
                            <p className="p-muted p-tiny perf-recognition">
                                Có thể kết thúc sau {secondsUntilFinish}s
                            </p>
                        )}
                        {micMissing ? (
                            <p className="p-muted p-tiny perf-recognition" role="status">
                                Chưa có bản ghi micro để chấm (0đ) — hãy cấp quyền micro cho trình duyệt để được tính điểm.
                            </p>
                        ) : (
                            <>
                                {lyricsStatus === "listening" && (
                                    <p className="p-muted p-tiny perf-recognition">Đang nhận diện lời bài hát...</p>
                                )}
                                {lyricsStatus === "unsupported" && (
                                    <p className="p-muted p-tiny perf-recognition">Trình duyệt không nhận diện lời — vẫn chấm theo nốt.</p>
                                )}
                                {lyricsStatus === "error" && (
                                    <p className="p-muted p-tiny perf-recognition">Không nhận diện được lời — vẫn chấm theo nốt.</p>
                                )}
                            </>
                        )}
                    </>
                ) : (
                    <span className="game-controls-note">
                        <PixelIcon name="music" size={16} />
                        Bạn đang lắng nghe ca sĩ biểu diễn...
                    </span>
                )}
            </div>
        </div>
    );
}
