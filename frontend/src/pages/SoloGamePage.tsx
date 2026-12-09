import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import GameRoot from "../components/game/GameRoot";
import GameMain, { type MobileGameTab } from "../components/game/GameMain";
import StageFrame from "../components/game/StageFrame";
import VideoStage from "../components/game/VideoStage";
import PerformancePanel from "../components/game/PerformancePanel";
import PixelIcon from "../components/ui/PixelIcon";
import PixelAvatar from "../components/ui/PixelAvatar";
import Mascot from "../components/ui/Mascot";
import Toast from "../components/ui/Toast";
import { useToast } from "../hooks/useToast";
import { usePitchCapture } from "../hooks/usePitchCapture";
import { soloService } from "../services/soloService";
import type { MusicInfo } from "../types/game";
import type {
    SoloDailyChallenge,
    SoloEvaluateResponse,
    SoloFinishResponse,
    SoloSongItem,
} from "../types/room";
import { storage } from "../utils/storage";

interface SoloRouteState {
    songs?: SoloSongItem[];
    challenge?: SoloDailyChallenge;
    playerName?: string;
    avatarSeed?: string;
}

type LoadStatus = "loading" | "error" | "ready";
type SoloPhase = "listen" | "countdown" | "sing" | "evaluating" | "song_result" | "final_summary";

export default function SoloGamePage() {
    const location = useLocation();
    const navigate = useNavigate();
    const { toast, showToast, clearToast } = useToast();

    const routeState = (location.state as SoloRouteState | null) ?? null;
    const initialChallenge = routeState?.challenge ?? null;
    const initialSongs =
        routeState?.songs && routeState.songs.length > 0
            ? routeState.songs.slice(0, 3)
            : initialChallenge?.songs.slice(0, 3) ?? [];

    const userName = routeState?.playerName?.trim() || storage.getUserName() || "Ca sĩ Solo";
    const avatarSeed = routeState?.avatarSeed || storage.getUserId() || userName;

    const [loadStatus, setLoadStatus] = useState<LoadStatus>(() =>
        initialChallenge && initialSongs.length > 0 ? "ready" : "loading"
    );
    const [loadError, setLoadError] = useState("");
    const [reloadTick, setReloadTick] = useState(0);

    const [challenge, setChallenge] = useState<SoloDailyChallenge | null>(() => initialChallenge);
    const [songs, setSongs] = useState<SoloSongItem[]>(() => initialSongs);

    const [phase, setPhase] = useState<SoloPhase>("listen");
    const [songIndex, setSongIndex] = useState(0);
    const [secondsLeft, setSecondsLeft] = useState(() =>
        initialSongs.length > 0 ? Math.max(1, Math.round(initialSongs[0].listenDuration)) : 8
    );
    const [elapsedSingSeconds, setElapsedSingSeconds] = useState(0);
    const [segmentStartedAt, setSegmentStartedAt] = useState(() => Date.now());
    const [muted, setMuted] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [mobileTab, setMobileTab] = useState<MobileGameTab>("stage");
    const [micNotice, setMicNotice] = useState("");

    const [songResults, setSongResults] = useState<
        Array<{ songId: string; songName: string; evalRes: SoloEvaluateResponse }>
    >([]);
    const [finalRes, setFinalRes] = useState<SoloFinishResponse | null>(null);
    const [finishing, setFinishing] = useState(false);
    const [copiedShare, setCopiedShare] = useState(false);

    const streamRef = useRef<MediaStream | null>(null);

    const releaseMic = useCallback(() => {
        if (streamRef.current) {
            streamRef.current.getTracks().forEach((track) => track.stop());
            streamRef.current = null;
        }
    }, []);

    const getStream = useCallback(() => streamRef.current, []);

    const ensureStream = useCallback(async (): Promise<MediaStream | null> => {
        if (streamRef.current) return streamRef.current;
        if (!navigator.mediaDevices?.getUserMedia) {
            setMicNotice("Trình duyệt không hỗ trợ micro — vẫn nghe & trải nghiệm sân khấu bình thường.");
            return null;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            streamRef.current = stream;
            setMicNotice("");
            return stream;
        } catch {
            setMicNotice("Chưa bật quyền Micro — vẫn hát & trải nghiệm sân khấu bình thường (thu âm = 0đ).");
            return null;
        }
    }, []);

    useEffect(() => () => releaseMic(), [releaseMic]);

    // If user lands directly on /solo or reloads browser, load daily challenge from backend
    useEffect(() => {
        if (initialChallenge && initialSongs.length > 0 && reloadTick === 0) return;
        let active = true;
        soloService
            .getDailyChallenge()
            .then((data) => {
                if (!active) return;
                const picked = data.songs.slice(0, 3);
                setChallenge(data);
                setSongs(picked);
                setSongIndex(0);
                setSongResults([]);
                setFinalRes(null);
                setPhase("listen");
                setSegmentStartedAt(Date.now());
                setSecondsLeft(picked.length > 0 ? Math.max(1, Math.round(picked[0].listenDuration)) : 8);
                setLoadStatus("ready");
                setLoadError("");
            })
            .catch(() => {
                if (!active) return;
                setLoadError("Không tải được phòng hát Solo lúc này (máy chủ đang tạm bận hoặc kết nối gián đoạn).");
                setLoadStatus("error");
            });
        return () => {
            active = false;
        };
    }, [initialChallenge, initialSongs.length, reloadTick]);

    const currentSong = songs[songIndex] ?? null;
    const nextSong = songs[songIndex + 1] ?? null;

    const handleSubmitPerformance = useCallback(
        async (lyrics: string, pitchContour: number[]) => {
            if (!currentSong) return;
            try {
                const evalRes = await soloService.evaluateSong(currentSong.id, lyrics, pitchContour);
                setSongResults((prev) => [
                    ...prev.filter((item) => item.songId !== currentSong.id),
                    { songId: currentSong.id, songName: currentSong.songName, evalRes },
                ]);
                setPhase("song_result");
            } catch {
                showToast("error", "Không chấm điểm được lượt này. Bạn thử hát lại bài nhé!");
                setSegmentStartedAt(Date.now());
                setSecondsLeft(Math.max(1, Math.round(currentSong.listenDuration)));
                setPhase("listen");
            }
        },
        [currentSong, showToast]
    );

    const { lyricsStatus } = usePitchCapture({
        enabled: loadStatus === "ready" && phase === "sing",
        sendLyricsOnFinish: loadStatus === "ready" && phase === "evaluating",
        getStream,
        ensureStream,
        onSubmit: handleSubmitPerformance,
    });

    useEffect(() => {
        if (loadStatus !== "ready" || !challenge || !currentSong) return;
        if (phase !== "listen" && phase !== "countdown" && phase !== "sing") return;

        const timer = window.setInterval(() => {
            setSecondsLeft((prev) => {
                if (prev > 1) {
                    if (phase === "sing") {
                        setElapsedSingSeconds((e) => e + 1);
                    }
                    return prev - 1;
                }
                if (phase === "listen") {
                    setPhase("countdown");
                    return challenge.countdownSeconds;
                }
                if (phase === "countdown") {
                    setElapsedSingSeconds(0);
                    setPhase("sing");
                    return challenge.performanceSeconds;
                }
                if (phase === "sing") {
                    setPhase("evaluating");
                    return 0;
                }
                return 0;
            });
        }, 1000);

        return () => window.clearInterval(timer);
    }, [loadStatus, challenge, currentSong, phase]);

    const runningTotal = useMemo(() => {
        const sum = songResults.reduce((acc, r) => acc + r.evalRes.finalScore, 0);
        return Math.round(sum * 10) / 10;
    }, [songResults]);

    const liveLeaderboard = useMemo(() => {
        if (!challenge) return [];
        if (finalRes) {
            return finalRes.leaderboard.map((entry) => ({
                ...entry,
                isMe: entry.playerName === userName && Math.abs(entry.totalScore - finalRes.totalScore) < 0.05,
            }));
        }
        const entries = challenge.leaderboard.map((e) => ({ ...e, isMe: false }));
        if (songResults.length > 0) {
            entries.push({
                rank: 0,
                playerName: userName,
                avatarSeed,
                totalScore: runningTotal,
                songsCompleted: songResults.length,
                isMe: true,
            });
            entries.sort((a, b) => b.totalScore - a.totalScore || (a.isMe ? -1 : 1));
        }
        return entries.slice(0, 10).map((item, idx) => ({ ...item, rank: idx + 1 }));
    }, [challenge, finalRes, songResults.length, userName, avatarSeed, runningTotal]);

    const handleSkipToSing = () => {
        if (!challenge) return;
        void ensureStream();
        setPhase("countdown");
        setSecondsLeft(challenge.countdownSeconds);
    };

    const handleFinishAndSubmit = async () => {
        if (finishing) return;
        setFinishing(true);
        try {
            const payload = songResults.map((r) => ({
                songId: r.songId,
                score: r.evalRes.finalScore,
                proofToken: r.evalRes.proofToken,
            }));
            const finished = await soloService.finishChallenge(userName, avatarSeed, payload);
            setFinalRes(finished);
            setChallenge((prev) => (prev ? { ...prev, leaderboard: finished.leaderboard } : prev));
            setPhase("final_summary");
            releaseMic();
        } catch {
            showToast("error", "Chưa lưu được điểm lên Bảng Vàng, bạn bấm thử lại nhé.");
        } finally {
            setFinishing(false);
        }
    };

    const handleNextSong = () => {
        if (!challenge) return;
        const nextIdx = songIndex + 1;
        if (nextIdx >= songs.length) {
            void handleFinishAndSubmit();
            return;
        }
        setSongIndex(nextIdx);
        setElapsedSingSeconds(0);
        setSegmentStartedAt(Date.now());
        setSecondsLeft(Math.max(1, Math.round(songs[nextIdx].listenDuration)));
        setPhase("listen");
    };

    const handleReplaySameSet = () => {
        if (songs.length === 0) return;
        setSongResults([]);
        setFinalRes(null);
        setSongIndex(0);
        setElapsedSingSeconds(0);
        setCopiedShare(false);
        setSegmentStartedAt(Date.now());
        setSecondsLeft(Math.max(1, Math.round(songs[0].listenDuration)));
        setPhase("listen");
    };

    const handleShareScore = async () => {
        if (!finalRes) return;
        const text = `🎤 Tôi vừa hát Solo trên Karaoke Battle đạt ${finalRes.totalScore} điểm (Hạng #${finalRes.rank}/${finalRes.totalPlayersToday} hôm nay)! Vào hát vượt điểm tôi không? 👉 ${window.location.origin}`;
        try {
            await navigator.clipboard.writeText(text);
            setCopiedShare(true);
            showToast("success", "Đã copy thành tích! Dán khoe hội bạn ngay nào.");
            window.setTimeout(() => setCopiedShare(false), 2500);
        } catch {
            showToast("error", "Không copy tự động được — bạn chụp màn hình khoe điểm nhé!");
        }
    };

    const handleLeaveSolo = () => {
        releaseMic();
        navigate("/");
    };

    const activeSongResult = currentSong
        ? songResults.find((item) => item.songId === currentSong.id)?.evalRes ?? null
        : null;

    const effectiveMinSeconds = challenge
        ? Math.max(0, challenge.minPerformanceSeconds - Math.max(0, challenge.performanceSeconds - elapsedSingSeconds))
        : 0;
    void effectiveMinSeconds;

    const musicInfo: MusicInfo = useMemo(
        () => ({
            videoUrl: currentSong?.videoUrl ?? "",
            nextVideoUrl: nextSong?.videoUrl ?? null,
            startSeconds: 0,
            serverStartTime: segmentStartedAt,
            isPlaying: phase === "listen" && Boolean(currentSong?.videoUrl),
        }),
        [currentSong?.videoUrl, nextSong?.videoUrl, segmentStartedAt, phase]
    );

    const headerNode = (
        <header className="game-header">
            <div className="game-brand">
                <Mascot size={30} headOnly pokeable={false} />
                <h1 className="game-brand-title">Karaoke Battle · Solo</h1>
            </div>

            <div className="game-header-compact">
                <span className="p-chip game-score">
                    <PixelIcon name="star" size={13} />
                    {runningTotal}đ
                </span>
                <button
                    type="button"
                    className={`pbtn pbtn--sm pbtn--icon game-menu-toggle${menuOpen ? " is-open" : ""}`}
                    onClick={() => setMenuOpen((prev) => !prev)}
                    aria-label="Tùy chọn phòng Solo"
                    aria-expanded={menuOpen}
                >
                    <PixelIcon name={menuOpen ? "close" : "menu"} size={16} />
                </button>
            </div>

            <div className={`game-header-meta${menuOpen ? " is-open" : ""}`}>
                <span className="p-chip game-score">
                    <PixelIcon name="star" size={14} />
                    {runningTotal} điểm
                </span>

                <span className="p-chip p-chip--mustard">
                    <PixelIcon name="mic" size={13} />
                    Phòng Hát Solo · {currentSong ? `Bài ${songIndex + 1}/${songs.length}` : "Đang tải"}
                </span>

                <button
                    type="button"
                    className="pbtn pbtn--sm"
                    onClick={() => setMuted((m) => !m)}
                    aria-pressed={!muted}
                >
                    <PixelIcon name={muted ? "volumeOff" : "volumeOn"} size={15} />
                    {muted ? "Đang tắt tiếng" : "Đang mở tiếng"}
                </button>

                <span className="p-chip p-chip--sage">
                    <PixelAvatar seed={avatarSeed} size={18} />
                    {userName}
                </span>

                <button type="button" className="pbtn pbtn--danger pbtn--sm" onClick={handleLeaveSolo}>
                    <PixelIcon name="door" size={14} />
                    Rời phòng
                </button>
            </div>
        </header>
    );

    const leftPanel = (
        <aside className="p-panel leaderboard" aria-label="Bảng xếp hạng Solo hôm nay">
            <div className="p-panel-head">
                <PixelIcon name="trophy" size={16} />
                <span>Top 10 Solo Hôm Nay</span>
            </div>
            <div className="leaderboard-list">
                {liveLeaderboard.length === 0 ? (
                    <p className="p-tiny p-muted" style={{ padding: "8px" }}>
                        Chưa có bảng xếp hạng hôm nay.
                    </p>
                ) : (
                    liveLeaderboard.map((entry) => (
                        <div
                            key={`${entry.rank}-${entry.playerName}-${entry.isMe ? "me" : "bot"}`}
                            className={`rank-row${entry.isMe ? " is-me" : ""}`}
                        >
                            <div className="rank-main">
                                <div className="rank-left">
                                    <span
                                        className={`rank-badge ${
                                            entry.rank <= 3 ? `rank-badge--${entry.rank}` : ""
                                        }`}
                                    >
                                        {entry.rank}
                                    </span>
                                    <PixelAvatar seed={entry.avatarSeed || entry.playerName} size={22} />
                                    <span className="rank-name">
                                        {entry.playerName}
                                        {entry.isMe ? " (Bạn)" : ""}
                                    </span>
                                </div>
                                <span className="rank-score">{entry.totalScore}đ</span>
                            </div>
                        </div>
                    ))
                )}
            </div>
        </aside>
    );

    const centerStage = (
        <StageFrame>
            {loadStatus === "loading" && (
                <div className="stage-placeholder">
                    <div className="stage-placeholder-card">
                        <PixelIcon name="clock" size={28} />
                        <strong>Đang mở phòng Solo của bạn...</strong>
                        <p className="p-tiny p-muted">Sẵn sàng bật TV &amp; micro trong giây lát</p>
                    </div>
                </div>
            )}

            {loadStatus === "error" && (
                <div className="stage-placeholder">
                    <div className="stage-placeholder-card">
                        <PixelIcon name="warning" size={28} />
                        <strong>Không mở được phòng Solo</strong>
                        <p className="p-tiny p-muted">{loadError}</p>
                        <div className="kb-solo-actions">
                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--sm"
                                onClick={() => {
                                    setLoadStatus("loading");
                                    setReloadTick((t) => t + 1);
                                }}
                            >
                                <PixelIcon name="refresh" size={14} />
                                Thử lại
                            </button>
                            <button type="button" className="pbtn pbtn--ghost pbtn--sm" onClick={handleLeaveSolo}>
                                Về sảnh chính
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {loadStatus === "ready" && challenge && currentSong && (
                <>
                    {phase === "listen" && <VideoStage musicInfo={musicInfo} muted={muted} />}

                    {phase === "countdown" && (
                        <div className="stage-overlay">
                            <div className="overlay-card countdown-card">
                                <span className="overlay-kicker">Sẵn sàng cầm mic</span>
                                <h2 className="overlay-title">{currentSong.songName}</h2>
                                <span key={secondsLeft} className="countdown-digit">
                                    {secondsLeft}
                                </span>
                                <p className="overlay-text">Hít hơi sâu — chuẩn bị hát nối tiếp đoạn vừa nghe!</p>
                            </div>
                        </div>
                    )}

                    {phase === "sing" && (
                        <PerformancePanel
                            perfCountdown={secondsLeft}
                            totalSeconds={challenge.performanceSeconds}
                            minSeconds={challenge.minPerformanceSeconds}
                            lyrics={currentSong.lyrics || ""}
                            isSinger={true}
                            singerName={userName}
                            onFinish={() => setPhase("evaluating")}
                            lyricsStatus={lyricsStatus}
                        />
                    )}

                    {phase === "evaluating" && (
                        <div className="stage-placeholder">
                            <div className="stage-placeholder-card">
                                <PixelIcon name="sparkles" size={32} />
                                <strong>AI đang chấm cao độ DTW &amp; thuộc lời...</strong>
                                <p className="p-tiny p-muted">Đang đối chiếu với bản gốc bài {currentSong.songName}</p>
                            </div>
                        </div>
                    )}

                    {phase === "song_result" && activeSongResult && (
                        <div className="kb-solo-stage-card">
                            <span className="p-chip p-chip--mustard">
                                Hoàn thành bài {songIndex + 1}/{songs.length}: {currentSong.songName}
                            </span>
                            <div className="kb-solo-score-big">{activeSongResult.finalScore} / 100 điểm</div>
                            <div className="kb-solo-breakdown">
                                <span className="p-chip p-chip--mustard">
                                    Cao độ DTW: {activeSongResult.toneScore}
                                </span>
                                <span className="p-chip p-chip--sage">
                                    Thuộc lời:{" "}
                                    {activeSongResult.lyricsUnavailable
                                        ? "Bỏ qua (100% cao độ)"
                                        : activeSongResult.lyricsScore}
                                </span>
                            </div>
                            {activeSongResult.referenceLyrics && (
                                <p className="kb-ref-lyrics">
                                    <strong>Lời chuẩn:</strong> {activeSongResult.referenceLyrics}
                                </p>
                            )}
                            <button
                                type="button"
                                className="pbtn pbtn--primary"
                                onClick={handleNextSong}
                                disabled={finishing}
                            >
                                <PixelIcon name="play" size={16} />
                                {songIndex + 1 >= songs.length
                                    ? finishing
                                        ? "Đang ghi danh Bảng Vàng..."
                                        : "Xem Bảng Vinh Danh Chung Cuộc"
                                    : `Qua bài tiếp theo (${songIndex + 2}/${songs.length})`}
                            </button>
                        </div>
                    )}

                    {phase === "final_summary" && finalRes && (
                        <div className="kb-solo-stage-card">
                            <span className="p-chip p-chip--mustard">
                                <PixelIcon name="trophy" size={14} />
                                Hạng #{finalRes.rank} / {finalRes.totalPlayersToday} ca sĩ hôm nay
                            </span>
                            <div className="kb-solo-score-big">{finalRes.totalScore} điểm</div>
                            <p className="overlay-text">
                                Hoàn thành {finalRes.songsCompleted}/{songs.length} bài xuất sắc!
                            </p>
                            <div className="kb-solo-actions">
                                <button type="button" className="pbtn pbtn--primary" onClick={() => void handleShareScore()}>
                                    <PixelIcon name="sparkles" size={15} />
                                    {copiedShare ? "Đã copy thành tích!" : "Khoe điểm thách đấu hội bạn"}
                                </button>
                                <button type="button" className="pbtn pbtn--secondary" onClick={handleReplaySameSet}>
                                    <PixelIcon name="refresh" size={15} />
                                    Hát lại bộ bài này
                                </button>
                                <button type="button" className="pbtn pbtn--ghost" onClick={handleLeaveSolo}>
                                    Đổi bài / Về sảnh
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </StageFrame>
    );

    const soloControls = (
        <section className="game-controls" aria-label="Điều khiển phòng Solo">
            {loadStatus === "ready" && challenge && currentSong && phase === "listen" && (
                <>
                    <span className="p-chip p-chip--rose">
                        <PixelIcon name="clock" size={14} />
                        Đang nghe mồi · còn {secondsLeft}s
                    </span>
                    <button type="button" className="pbtn pbtn--primary pbtn--sm" onClick={handleSkipToSing}>
                        <PixelIcon name="mic" size={15} />
                        Thuộc giai điệu rồi · Vào hát luôn!
                    </button>
                </>
            )}
            {loadStatus === "ready" && phase === "sing" && (
                <span className="p-chip p-chip--sage">
                    <PixelIcon name="mic" size={14} />
                    Phòng Solo · Tự động mở mic
                </span>
            )}
            {micNotice && (
                <span className="p-tiny p-muted" role="status">
                    {micNotice}
                </span>
            )}
        </section>
    );

    const rightPanel = (
        <aside className="p-panel chat-panel kb-solo-right" aria-label="Danh sách bài hát Solo và tiêu chí chấm điểm AI">
            <div className="p-panel-head">
                <PixelIcon name="music" size={16} />
                <span>Danh sách bài đang thi ({songs.length})</span>
            </div>
            <div className="kb-solo-queue">
                {songs.map((song, idx) => {
                    const done = songResults.find((r) => r.songId === song.id);
                    const isCurrent = idx === songIndex && phase !== "final_summary";
                    return (
                        <div
                            key={song.id}
                            className={`kb-song-item${isCurrent ? " is-active-song" : ""}`}
                        >
                            <span className={`p-chip ${isCurrent ? "p-chip--mustard" : done ? "p-chip--sage" : ""}`}>
                                #{idx + 1}
                            </span>
                            <span className="kb-song-name">{song.songName}</span>
                            <span className="p-tiny p-muted">
                                {done ? `${done.evalRes.finalScore}đ` : isCurrent ? "Đang hát" : "Chờ"}
                            </span>
                        </div>
                    );
                })}
            </div>
            <div className="kb-solo-tip-wrap">
                <div className="p-panel" style={{ padding: "12px 14px" }}>
                    <p className="p-tiny" style={{ margin: "0 0 6px", fontWeight: 800 }}>
                        <PixelIcon name="sparkles" size={13} /> Tiêu chí chấm điểm AI
                    </p>
                    <p className="p-tiny p-muted" style={{ margin: 0, lineHeight: 1.5 }}>
                        • <strong>Cao độ giai điệu (Pitch DTW):</strong> Đối chiếu biến thiên cao độ giọng hát (bất biến tông nam/nữ) theo đường vocal mẫu.
                        <br />• <strong>Độ khớp lời:</strong> So khớp ca từ tiếng Việt theo thời gian thực khi bật micro.
                    </p>
                </div>
            </div>
        </aside>
    );

    return (
        <>
            {toast && <Toast message={toast.text} type={toast.type} onClose={clearToast} />}
            <GameRoot
                header={headerNode}
                main={
                    <GameMain
                        left={leftPanel}
                        center={centerStage}
                        controls={soloControls}
                        right={rightPanel}
                        mobileTab={mobileTab}
                        onMobileTabChange={setMobileTab}
                        unreadChat={0}
                        rightTabLabel="Bài hát"
                        rightTabIcon="music"
                    />
                }
            />
        </>
    );
}
