import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { soloService } from "../../services/soloService";
import type { SoloDailyChallenge, SoloSongItem } from "../../types/room";
import PixelIcon from "../ui/PixelIcon";
import PixelAvatar from "../ui/PixelAvatar";
import Modal from "../ui/Modal";

interface SoloChallengeModalProps {
    open: boolean;
    onClose: () => void;
    playerName: string;
    avatarSeed: string;
    onRequireName: () => void;
}

type LoadStatus = "loading" | "error" | "ready";
type SongPickMode = "random" | "custom";

function pickRandomSubset(pool: SoloSongItem[], count: number, excludeIds: Set<string>): SoloSongItem[] {
    const byName = new Map<string, SoloSongItem>();
    for (const s of pool) {
        const key = s.songName.trim().toLowerCase();
        if (!byName.has(key) || !excludeIds.has(s.id)) {
            if (!byName.has(key)) byName.set(key, s);
        }
    }
    const uniquePool = Array.from(byName.values());
    const source = uniquePool.length >= count ? uniquePool : pool;
    const freshFirst = source.filter((s) => !excludeIds.has(s.id));
    const candidates = freshFirst.length >= count ? freshFirst : source;
    const copy = [...candidates];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, count);
}

export default function SoloChallengeModal({
    open,
    onClose,
    playerName,
    avatarSeed,
    onRequireName,
}: SoloChallengeModalProps) {
    const navigate = useNavigate();
    const [loadStatus, setLoadStatus] = useState<LoadStatus>("loading");
    const [loadError, setLoadError] = useState("");
    const [challenge, setChallenge] = useState<SoloDailyChallenge | null>(null);
    const [reloadTick, setReloadTick] = useState(0);

    const [pickMode, setPickMode] = useState<SongPickMode>("random");
    const [randomSongs, setRandomSongs] = useState<SoloSongItem[]>([]);
    const [customSelectedIds, setCustomSelectedIds] = useState<string[]>([]);
    const [searchQuery, setSearchQuery] = useState("");

    useEffect(() => {
        if (!open) return;
        let active = true;
        soloService
            .getDailyChallenge()
            .then((data) => {
                if (!active) return;
                setChallenge(data);
                const fullPool = data.allSongs && data.allSongs.length > 0 ? data.allSongs : data.songs;
                const initialSongs = pickRandomSubset(fullPool, Math.min(3, fullPool.length), new Set());
                setRandomSongs(initialSongs);
                setCustomSelectedIds((prev) => (prev.length > 0 ? prev : initialSongs.map((s) => s.id)));
                setLoadStatus("ready");
                setLoadError("");
            })
            .catch(() => {
                if (!active) return;
                setLoadError("Không tải được thử thách hôm nay (server có thể đang ngủ hoặc nghẽn).");
                setLoadStatus("error");
            });
        return () => {
            active = false;
        };
    }, [open, reloadTick]);

    const catalog = useMemo(() => {
        if (!challenge) return [];
        if (challenge.allSongs && challenge.allSongs.length > 0) return challenge.allSongs;
        return challenge.songs;
    }, [challenge]);

    const filteredCatalog = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        if (!q) return catalog;
        return catalog.filter((s) => s.songName.toLowerCase().includes(q));
    }, [catalog, searchQuery]);

    const activePlaylist = useMemo(() => {
        if (pickMode === "random") return randomSongs;
        const map = new Map(catalog.map((s) => [s.id, s]));
        return customSelectedIds.map((id) => map.get(id)).filter((s): s is SoloSongItem => Boolean(s));
    }, [pickMode, randomSongs, catalog, customSelectedIds]);

    const handleRetryLoad = () => {
        setLoadStatus("loading");
        setLoadError("");
        setReloadTick((t) => t + 1);
    };

    const handleShuffleRandom = () => {
        if (catalog.length === 0) return;
        const exclude = new Set(randomSongs.map((s) => s.id));
        setRandomSongs(pickRandomSubset(catalog, Math.min(3, catalog.length), exclude));
    };

    const handleToggleCustomSong = (songId: string) => {
        setCustomSelectedIds((prev) => {
            if (prev.includes(songId)) {
                return prev.filter((id) => id !== songId);
            }
            if (prev.length >= 3) {
                return prev;
            }
            return [...prev, songId];
        });
    };

    const handleEnterSoloRoom = () => {
        if (!challenge || activePlaylist.length === 0) return;
        const resolvedName = playerName.trim() || "Khách trải nghiệm";
        if (!playerName.trim()) {
            void onRequireName;
        }
        onClose();
        navigate("/solo", {
            state: {
                songs: activePlaylist,
                challenge,
                playerName: resolvedName,
                avatarSeed: avatarSeed || resolvedName,
            },
        });
    };

    if (!open) return null;

    return (
        <Modal title="Thử thách Solo Hôm Nay" icon="mic" wide onClose={onClose}>
            <div className="kb-solo-body">
                <div className="kb-solo-head">
                    <h2 id="solo-challenge-title" className="modal-title">
                        Chọn nhạc · Vào phòng hát Solo đua Top ngày
                    </h2>
                    <span className="p-chip p-chip--mustard">
                        <PixelIcon name="trophy" size={13} />
                        {challenge?.challengeDate || "Hôm nay"}
                    </span>
                </div>

                {loadStatus === "loading" && (
                    <div className="kb-state-box" aria-live="polite">
                        <PixelIcon name="clock" size={24} />
                        <p>Đang dọn sân khấu và nạp kho nhạc hệ thống...</p>
                    </div>
                )}

                {loadStatus === "error" && (
                    <div className="kb-state-box kb-state-box--error" role="alert">
                        <PixelIcon name="warning" size={24} />
                        <p>{loadError}</p>
                        <button type="button" className="pbtn pbtn--secondary pbtn--sm" onClick={handleRetryLoad}>
                            <PixelIcon name="refresh" size={14} />
                            Thử lại
                        </button>
                    </div>
                )}

                {loadStatus === "ready" && challenge && catalog.length === 0 && (
                    <div className="kb-state-box">
                        <PixelIcon name="music" size={24} />
                        <p>Hôm nay quán đang soạn đĩa nhạc mới, quay lại sau một chút nhé!</p>
                    </div>
                )}

                {loadStatus === "ready" && challenge && catalog.length > 0 && (
                    <div className="kb-solo-setup-grid">
                        {/* Left Column: Song Selection (Random 3 vs Pick from System Catalog) */}
                        <div className="kb-solo-panel">
                            <div className="kb-mode-tabs" role="tablist" aria-label="Chế độ chọn nhạc Solo">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={pickMode === "random"}
                                    className={`pbtn pbtn--sm ${pickMode === "random" ? "pbtn--primary" : "pbtn--ghost"}`}
                                    onClick={() => setPickMode("random")}
                                >
                                    <PixelIcon name="sparkles" size={14} />
                                    Ngẫu nhiên 3 bài
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={pickMode === "custom"}
                                    className={`pbtn pbtn--sm ${pickMode === "custom" ? "pbtn--primary" : "pbtn--ghost"}`}
                                    onClick={() => setPickMode("custom")}
                                >
                                    <PixelIcon name="music" size={14} />
                                    Tự chọn bài ({customSelectedIds.length}/3)
                                </button>
                            </div>

                            {pickMode === "random" ? (
                                <div className="kb-solo-picker-box">
                                    <div className="kb-solo-picker-head">
                                        <span className="p-tiny p-muted">3 bài ngẫu nhiên lên sân khấu:</span>
                                        {catalog.length > 3 && (
                                            <button
                                                type="button"
                                                className="pbtn pbtn--ghost pbtn--sm"
                                                onClick={handleShuffleRandom}
                                            >
                                                <PixelIcon name="refresh" size={13} />
                                                Đổi 3 bài khác
                                            </button>
                                        )}
                                    </div>
                                    <ul className="kb-song-list">
                                        {randomSongs.map((song, idx) => (
                                            <li key={song.id} className="kb-song-item">
                                                <span className="p-chip p-chip--mustard">#{idx + 1}</span>
                                                <span className="kb-song-name">{song.songName}</span>
                                                <span className="p-tiny p-muted">
                                                    Nghe {Math.round(song.listenDuration)}s
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            ) : (
                                <div className="kb-solo-picker-box">
                                    <input
                                        type="search"
                                        className="p-input"
                                        placeholder="Tìm tên bài trong kho..."
                                        aria-label="Tìm tên bài hát"
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                    />
                                    <div className="kb-song-picker-list" role="group" aria-label="Kho nhạc hệ thống">
                                        {filteredCatalog.length === 0 ? (
                                            <p className="p-tiny p-muted" style={{ padding: "10px", textAlign: "center" }}>
                                                Không tìm thấy bài hát phù hợp.
                                            </p>
                                        ) : (
                                            filteredCatalog.map((song) => {
                                                const orderIdx = customSelectedIds.indexOf(song.id);
                                                const checked = orderIdx !== -1;
                                                const limitReached = !checked && customSelectedIds.length >= 3;
                                                return (
                                                    <button
                                                        key={song.id}
                                                        type="button"
                                                        disabled={limitReached}
                                                        onClick={() => handleToggleCustomSong(song.id)}
                                                        className={`kb-song-picker-item${checked ? " is-selected" : ""}`}
                                                        aria-pressed={checked}
                                                    >
                                                        <span className={`p-chip ${checked ? "p-chip--sage" : ""}`}>
                                                            {checked ? `#${orderIdx + 1}` : "+"}
                                                        </span>
                                                        <span className="kb-song-name">{song.songName}</span>
                                                        <span className="p-tiny p-muted">
                                                            {Math.round(song.listenDuration)}s
                                                        </span>
                                                    </button>
                                                );
                                            })
                                        )}
                                    </div>
                                </div>
                            )}

                            <button
                                type="button"
                                className="pbtn pbtn--primary pbtn--block"
                                disabled={activePlaylist.length === 0}
                                onClick={handleEnterSoloRoom}
                            >
                                <PixelIcon name="play" size={16} />
                                Vào phòng hát Solo ngay ({activePlaylist.length} bài)
                            </button>
                        </div>

                        {/* Right Column: Top 10 Virtual + Real Solo Leaderboard */}
                        <div className="kb-solo-panel">
                            <h3 className="kb-section-title">
                                <PixelIcon name="trophy" size={15} />
                                Top 10 Solo Hôm Nay
                            </h3>
                            <div className="kb-mini-lb kb-mini-lb--scroll">
                                {challenge.leaderboard.map((entry) => (
                                    <div key={`${entry.rank}-${entry.playerName}`} className="kb-mini-lb__row">
                                        <span
                                            className={`rank-badge ${
                                                entry.rank <= 3 ? `rank-badge--${entry.rank}` : ""
                                            }`}
                                        >
                                            {entry.rank}
                                        </span>
                                        <PixelAvatar seed={entry.avatarSeed || entry.playerName} size={22} />
                                        <span className="kb-mini-lb__name">{entry.playerName}</span>
                                        <span className="kb-mini-lb__score">{entry.totalScore}đ</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </Modal>
    );
}
