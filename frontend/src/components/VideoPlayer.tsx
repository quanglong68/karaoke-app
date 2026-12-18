import { useCallback, useEffect, useRef, useState } from "react";
import Mascot from "./ui/Mascot";
import PixelIcon from "./ui/PixelIcon";

interface VideoPlayerProps {
    videoUrl: string;
    nextVideoUrl?: string | null;
    startSeconds: number;
    isPlaying: boolean;
    serverStartTime: number;
    muted?: boolean;
}

const clampToDuration = (video: HTMLVideoElement, seconds: number) => {
    if (!Number.isFinite(seconds) || seconds < 0) {
        return 0;
    }
    if (Number.isFinite(video.duration) && video.duration > 0) {
        return Math.min(seconds, video.duration);
    }
    return seconds;
};

export default function VideoPlayer({ videoUrl, nextVideoUrl, startSeconds, isPlaying, serverStartTime, muted = false }: VideoPlayerProps) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const preloadRef = useRef<HTMLVideoElement>(null);
    const localAnchorRef = useRef<number>(Date.now());
    const baseStartSecondsRef = useRef<number>(0);
    const userUnlockedRef = useRef<boolean>(false);
    const [needsUserGesture, setNeedsUserGesture] = useState(false);
    const [isBuffering, setIsBuffering] = useState(false);
    const [segmentExpired, setSegmentExpired] = useState(false);
    const resolvedVideoUrl = videoUrl || "";
    const resolvedNextVideoUrl = nextVideoUrl || "";

    const computeRawExpectedTime = useCallback(() => {
        const elapsed = Math.max(0, (Date.now() - localAnchorRef.current) / 1000);
        return Math.max(0, baseStartSecondsRef.current) + elapsed;
    }, []);

    useEffect(() => {
        const preloadVideo = preloadRef.current;
        if (!preloadVideo) return;

        preloadVideo.pause();
        preloadVideo.removeAttribute("src");
        preloadVideo.load();

        if (resolvedNextVideoUrl) {
            preloadVideo.src = resolvedNextVideoUrl;
            // Phones share one WiFi link with the video that is actually playing, so
            // downloading the whole next song up front starves the current audio.
            preloadVideo.preload = "metadata";
            preloadVideo.load();
        }
    }, [resolvedNextVideoUrl]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        video.pause();
        if (resolvedVideoUrl) {
            video.load();
        }

        return () => {
            video.pause();
        };
    }, [resolvedVideoUrl]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;
        video.muted = muted;
    }, [muted]);

    useEffect(() => {
        const video = videoRef.current;
        if (!video) return;

        userUnlockedRef.current = false;
        setNeedsUserGesture(false);
        setIsBuffering(false);
        setSegmentExpired(false);

        if (!isPlaying || !resolvedVideoUrl) {
            video.pause();
            return;
        }

        // Align local anchor with server-provided startSeconds so rejoin elapsed time
        // advances monotonically without suffering from client/server clock skew.
        const safeStart = Number.isFinite(startSeconds) && startSeconds > 0 ? startSeconds : 0;
        localAnchorRef.current = Date.now();
        baseStartSecondsRef.current = safeStart;

        const expectedTime = () => clampToDuration(video, computeRawExpectedTime());

        let cancelled = false;
        const handlePlaying = () => {
            if (cancelled) return;
            userUnlockedRef.current = true;
            setNeedsUserGesture(false);
            setIsBuffering(false);
            setSegmentExpired(false);
        };
        const handleCanPlay = () => {
            if (cancelled) return;
            if (userUnlockedRef.current || !video.paused) {
                setIsBuffering(false);
            }
        };
        const handleWaiting = () => {
            if (cancelled) return;
            if (userUnlockedRef.current || !video.paused) {
                setIsBuffering(true);
            }
        };

        video.addEventListener("playing", handlePlaying);
        video.addEventListener("canplay", handleCanPlay);
        video.addEventListener("canplaythrough", handleCanPlay);
        video.addEventListener("waiting", handleWaiting);
        video.addEventListener("seeking", handleWaiting);

        const playWithGestureFallback = () => {
            if (cancelled) return;
            const rawTarget = computeRawExpectedTime();
            if (Number.isFinite(video.duration) && video.duration > 0 && rawTarget >= video.duration - 0.15) {
                video.pause();
                setNeedsUserGesture(false);
                setIsBuffering(false);
                setSegmentExpired(true);
                return;
            }
            video.play()
                .then(() => {
                    if (!cancelled) {
                        userUnlockedRef.current = true;
                        setNeedsUserGesture(false);
                        setSegmentExpired(false);
                        if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
                            setIsBuffering(false);
                        }
                    }
                })
                .catch(error => {
                    if (cancelled) return;
                    const errName = error instanceof Error ? error.name : "";
                    if (errName === "AbortError" && userUnlockedRef.current) {
                        return;
                    }
                    console.warn("Trình duyệt chặn autoplay, cần người dùng chạm để phát:", error);
                    setIsBuffering(false);
                    setNeedsUserGesture(true);
                });
        };
        const startPlayback = () => {
            if (cancelled) return;
            const rawTarget = computeRawExpectedTime();
            if (Number.isFinite(video.duration) && video.duration > 0 && rawTarget >= video.duration - 0.15) {
                video.pause();
                setNeedsUserGesture(false);
                setIsBuffering(false);
                setSegmentExpired(true);
                return;
            }
            video.currentTime = expectedTime();
            playWithGestureFallback();
        };

        let started = false;
        const triggerStart = () => {
            if (started || cancelled) return;
            started = true;
            startPlayback();
        };

        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            triggerStart();
        } else {
            video.addEventListener("loadeddata", triggerStart, { once: true });
            video.addEventListener("canplay", triggerStart, { once: true });
        }

        // Mobile reload watchdog: some mobile browsers ignore preload="auto" until user tap,
        // leaving canplay unfired and the video frozen while the room timer ticks.
        const autoplayWatchdog = setTimeout(() => {
            if (cancelled) return;
            const rawTarget = computeRawExpectedTime();
            if (Number.isFinite(video.duration) && video.duration > 0 && rawTarget >= video.duration - 0.15) {
                setIsBuffering(false);
                setSegmentExpired(true);
                return;
            }
            if (userUnlockedRef.current) {
                if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
                    setIsBuffering(true);
                }
                return;
            }
            if (video.paused || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
                setNeedsUserGesture(true);
            }
        }, 1600);

        const syncInterval = setInterval(() => {
            if (cancelled) return;
            const rawTarget = computeRawExpectedTime();
            if (Number.isFinite(video.duration) && video.duration > 0 && rawTarget >= video.duration - 0.15) {
                if (!video.paused) video.pause();
                setNeedsUserGesture(false);
                setIsBuffering(false);
                setSegmentExpired(true);
                return;
            }
            if (video.paused) {
                if (started && !userUnlockedRef.current) setNeedsUserGesture(true);
                return;
            }
            if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
                if (userUnlockedRef.current) {
                    setIsBuffering(true);
                }
            } else {
                setIsBuffering(false);
            }
            if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
            const drift = video.currentTime - expectedTime();
            if (Math.abs(drift) > 4) {
                // Large drift means a real stall, so one hard jump is unavoidable.
                video.currentTime = expectedTime();
                video.playbackRate = 1;
            } else if (drift < -0.5) {
                video.playbackRate = 1.05;
            } else if (drift > 0.5) {
                video.playbackRate = 0.95;
            } else if (video.playbackRate !== 1) {
                video.playbackRate = 1;
            }
        }, 1000);

        return () => {
            cancelled = true;
            clearTimeout(autoplayWatchdog);
            video.removeEventListener("playing", handlePlaying);
            video.removeEventListener("canplay", handleCanPlay);
            video.removeEventListener("canplaythrough", handleCanPlay);
            video.removeEventListener("waiting", handleWaiting);
            video.removeEventListener("seeking", handleWaiting);
            video.removeEventListener("loadeddata", triggerStart);
            video.removeEventListener("canplay", triggerStart);
            video.playbackRate = 1;
            clearInterval(syncInterval);
        };
    }, [isPlaying, serverStartTime, startSeconds, resolvedVideoUrl, computeRawExpectedTime]);

    const handleResumePlayback = () => {
        const video = videoRef.current;
        if (!video) return;
        // Record trusted user gesture immediately and dismiss the tap prompt;
        // if the seek needs range buffering (readyState < 3), show a non-blocking spinner instead.
        userUnlockedRef.current = true;
        setNeedsUserGesture(false);
        const seekAndPlay = () => {
            const rawTarget = computeRawExpectedTime();
            if (Number.isFinite(video.duration) && video.duration > 0 && rawTarget >= video.duration - 0.15) {
                video.pause();
                setNeedsUserGesture(false);
                setIsBuffering(false);
                setSegmentExpired(true);
                return;
            }
            try {
                video.currentTime = clampToDuration(video, rawTarget);
            } catch {
                // Seek will be reconciled on next sync tick once metadata settles.
            }
            if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
                setIsBuffering(true);
            }
            video.play()
                .then(() => {
                    setNeedsUserGesture(false);
                    setSegmentExpired(false);
                    if (video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
                        setIsBuffering(false);
                    }
                })
                .catch((error) => {
                    const errName = error instanceof Error ? error.name : "";
                    if (errName === "NotAllowedError") {
                        userUnlockedRef.current = false;
                        setIsBuffering(false);
                        setNeedsUserGesture(true);
                    }
                });
        };
        if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
            setIsBuffering(true);
            video.load();
            video.addEventListener("loadedmetadata", seekAndPlay, { once: true });
            return;
        }
        seekAndPlay();
    };

    if (!resolvedVideoUrl) {
        return (
            <div className="stage-placeholder">
                <div className="stage-placeholder-card">
                    <Mascot size={72} />
                    <h3 style={{ fontSize: "1.05rem" }}>Đang chờ bài hát...</h3>
                    <p className="p-muted p-tiny">Chủ phòng sẽ bắt đầu lượt chơi ngay thôi.</p>
                </div>
            </div>
        );
    }

    return (
        <div className="video-surface">
            <video
                ref={videoRef}
                src={resolvedVideoUrl}
                width="100%"
                height="100%"
                muted={muted}
                autoPlay={false}
                controls={false}
                playsInline
                preload="auto"
            />
            <video
                ref={preloadRef}
                aria-hidden="true"
                tabIndex={-1}
                style={{ display: "none" }}
                muted
                playsInline
                preload="auto"
            />
            {isPlaying && segmentExpired && (
                <div className="kb-video-gesture-overlay" role="status">
                    <div className="kb-video-gesture-card">
                        <PixelIcon name="clock" size={22} />
                        <strong>Đã qua lượt nghe đoạn này</strong>
                        <span className="p-tiny p-muted">Chuẩn bị sang bước tiếp theo nhé!</span>
                    </div>
                </div>
            )}
            {isPlaying && !segmentExpired && needsUserGesture && (
                <div className="kb-video-gesture-overlay">
                    <button
                        type="button"
                        className="pbtn pbtn--primary kb-video-gesture-btn"
                        onClick={handleResumePlayback}
                    >
                        <PixelIcon name="play" size={18} />
                        Chạm để nghe tiếp
                    </button>
                </div>
            )}
            {isPlaying && !segmentExpired && !needsUserGesture && isBuffering && (
                <div className="kb-video-buffering-overlay" role="status" aria-live="polite">
                    <div className="kb-video-buffering-pill">
                        <span className="kb-video-spinner" aria-hidden="true" />
                        <span>Đang tải đoạn nhạc...</span>
                    </div>
                </div>
            )}
        </div>
    );
}
