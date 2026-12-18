import { useCallback, useEffect, useState, useRef } from "react";
import { useNavigate, useParams } from "react-router-dom";

import type { RtcSignalPayload, SocketMessage } from "../types/socket";
import type { GameState, MusicInfo } from "../types/game";
import type { MessageType } from "../types/message";
import { websocketService } from "../services/websocketService";
import type { User } from "../types/user";
import type {
    JoinRoomResponse,
    PerformanceResultPayload,
    GameSettings,
    GiftBroadcast,
    GiftCatalogResponse,
    WalletState,
} from "../types/room";
import { giftService } from "../services/giftService";
import { storage } from "../utils/storage";
import { pausePreloadVideo, preloadVideo, waitForPreloadReady } from "../utils/videoPreload";
import { roomService } from "../services/roomService";
import { DEFAULT_GAME_SETTINGS, MAX_CHAT_LENGTH, MAX_MESSAGES, MAX_USER_NAME_LENGTH } from "../constants/game";
import { usePitchCapture } from "../hooks/usePitchCapture";
import { useRoomEntry } from "../hooks/useRoomEntry";
import { useRoomVoice } from "../hooks/useRoomVoice";
import { useToast } from "../hooks/useToast";
import GameHeader from "../components/game/GameHeader";
import GameRoot from "../components/game/GameRoot";
import GameMain from "../components/game/GameMain";
import type { MobileGameTab } from "../components/game/GameMain";
import MobilePlayerStrip from "../components/game/MobilePlayerStrip";
import Leaderboard from "../components/game/Leaderboard";
import type { RankedUser } from "../components/game/Leaderboard";
import GameStage from "../components/game/GameStage";
import ChatPanel, { type ChatEntry } from "../components/game/ChatPanel";
import GameControls from "../components/game/GameControls";
import GameModals from "../components/game/GameModals";
import EndGameModal from "../components/game/EndGameModal";
import GiftRoomBar from "../components/gift/GiftRoomBar";
import GiftShopModal, { type GiftShopTab } from "../components/gift/GiftShopModal";
import type { ActiveGiftEvent } from "../components/gift/GiftStageOverlay";
import Toast from "../components/ui/Toast";
import { useOptionalPlayerAuth } from "../context/PlayerAuthContext";

function rankPlayers(players: User[]): RankedUser[] {
    const sorted = [...players].sort((a, b) => b.score - a.score);
    let currentRank = 1;
    return sorted.map((user, index) => {
        if (index > 0 && user.score < sorted[index - 1].score) {
            currentRank = index + 1;
        }
        return { ...user, rank: currentRank };
    });
}

export default function GamePage() {
    const auth = useOptionalPlayerAuth();
    const player = auth?.player ?? null;
    const { roomId } = useParams();
    const navigate = useNavigate();
    const [messages, setMessages] = useState<ChatEntry[]>([]);
    const nextChatIdRef = useRef(1);
    const seenMessageIdsRef = useRef<Set<string>>(new Set());
    const [wsConnected, setWsConnected] = useState(false);
    const hasConnectedOnceRef = useRef(false);
    const syncedPlayerIdRef = useRef<string | null>(null);
    const [userName, setUserName] = useState(() => storage.getUserName() || "Người chơi ẩn danh");
    const [userId, setUserId] = useState(() => storage.getUserId());
    const [sessionToken, setSessionToken] = useState(() => storage.getSessionToken());
    const [roomName, setRoomName] = useState(() => storage.getRoomName());
    const [gameSettings, setGameSettings] = useState<GameSettings>(DEFAULT_GAME_SETTINGS);
    const [perfCountdown, setPerfCountdown] = useState(DEFAULT_GAME_SETTINGS.performanceSeconds);

    const [gameState, setGameState] = useState<GameState>("LOBBY");
    const [clickCount, setClickCount] = useState(0);
    const [winnerUser, setWinnerUser] = useState<User | null>(null);
    const [notification, setNotification] = useState<string | null>(null);
    const [noWinnerMessage, setNoWinnerMessage] = useState<string | null>(null);
    const [countdownNum, setCountdownNum] = useState(3);
    const { toast, showToast, clearToast } = useToast();
    const [showRename, setShowRename] = useState(false);
    const [renameValue, setRenameValue] = useState(userName);
    const [kickTarget, setKickTarget] = useState<User | null>(null);
    const [removalNotice, setRemovalNotice] = useState<string | null>(null);
    const [canConnect, setCanConnect] = useState(false);
    const [mobileTab, setMobileTab] = useState<MobileGameTab>("stage");
    const [unreadChat, setUnreadChat] = useState(0);
    const mobileTabRef = useRef<MobileGameTab>("stage");

    const [myScore, setMyScore] = useState(0);
    const [playerList, setPlayerList] = useState<User[]>([]);
    const [rosterHydrated, setRosterHydrated] = useState(false);
    const playerListRef = useRef<User[]>([]);
    const [chatRateLimitNotice, setChatRateLimitNotice] = useState<string | null>(null);
    const chatRateLimitTimerRef = useRef<number | null>(null);
    const [endGameRanked, setEndGameRanked] = useState<RankedUser[] | null>(null);
    const [wallet, setWallet] = useState<WalletState | null>(null);
    const [giftCatalog, setGiftCatalog] = useState<GiftCatalogResponse | null>(null);
    const [giftShopOpen, setGiftShopOpen] = useState(false);
    const [giftShopTab, setGiftShopTab] = useState<GiftShopTab>("checkin");
    const [giftEvents, setGiftEvents] = useState<ActiveGiftEvent[]>([]);
    const giftTimersRef = useRef<Map<string, number>>(new Map());

    useEffect(() => {
        playerListRef.current = playerList;
    }, [playerList]);

    useEffect(() => {
        if (player) {
            setWallet({
                walletCode: player.walletCode,
                displayName: player.displayName,
                coinBalance: player.coinBalance,
                totalCoinsEarned: player.totalCoinsEarned,
                totalGiftsSent: player.totalGiftsSent,
                checkinStreak: player.checkinStreak,
                checkedInToday: player.checkedInToday,
                nextCheckinDay: player.nextCheckinDay,
                inventory: player.inventory,
            });
        } else {
            setWallet(null);
        }
    }, [player]);

    useEffect(() => {
        let active = true;
        giftService
            .getCatalog()
            .then((cat) => {
                if (active) setGiftCatalog(cat);
            })
            .catch(() => undefined);
        const timers = giftTimersRef.current;
        return () => {
            active = false;
            timers.forEach((id) => window.clearTimeout(id));
            timers.clear();
            if (chatRateLimitTimerRef.current !== null) {
                window.clearTimeout(chatRateLimitTimerRef.current);
                chatRateLimitTimerRef.current = null;
            }
        };
    }, []);

    const [currentSongLyrics, setCurrentSongLyrics] = useState("");
    const pendingPerfCountdownRef = useRef<number | null>(null);
    const pendingCountdownNumRef = useRef<number | null>(null);
    const removedRef = useRef(false);

    const sendRoomMessage = useCallback((type: MessageType, content: SocketMessage["content"]) => {
        if (!roomId) return;
        websocketService.sendMessage(roomId, {
            type,
            content,
            sender: userId,
            roomId: roomId,
        });
    }, [roomId, userId]);

    const sendRtcSignal = useCallback((payload: RtcSignalPayload) => {
        sendRoomMessage("RTC_SIGNAL", payload);
    }, [sendRoomMessage]);

    useEffect(() => {
        if (gameState === "PERFORMANCE") {
            const initial = pendingPerfCountdownRef.current ?? gameSettings.performanceSeconds;
            pendingPerfCountdownRef.current = null;
            setPerfCountdown(initial);
            const timer = setInterval(() => {
                setPerfCountdown((prev) => (prev > 0 ? prev - 1 : 0));
            }, 1000);
            return () => clearInterval(timer);
        }
    }, [gameState, gameSettings.performanceSeconds]);

    const [musicInfo, setMusicInfo] = useState<MusicInfo>({
        videoUrl: "",
        startSeconds: 0,
        isPlaying: false,
        serverStartTime: 0,
    });

    const {
        mutedAll,
        remoteVolume,
        playerVolumes,
        hasMicPermission,
        micPermissionAsked,
        isForcedVoice,
        isMusicPlaying,
        isOtherPerformance,
        shouldStreamVoice,
        isMutedAll,
        getLocalStream,
        ensureLocalStream,
        requestMicPermission,
        handleToggleVoice,
        handleToggleMute,
        setRemoteVolume,
        handlePlayerVolumeChange,
        handleRtcSignal,
        cleanupVoice,
    } = useRoomVoice({
        userId,
        playerList,
        gameState,
        winnerUser,
        sendRtcSignal,
        showToast,
    });

    const playSound = useCallback((fileName: string) => {
        const audio = new Audio(`/sounds/${fileName}`);
        audio.muted = isMutedAll();
        audio.play().catch(() => undefined);
    }, [isMutedAll]);

    useEffect(() => {
        if (gameState === "COUNTDOWN") {
            const initial = pendingCountdownNumRef.current ?? gameSettings.countdownSeconds;
            pendingCountdownNumRef.current = null;
            setCountdownNum(initial);
            const timer = setInterval(() => {
                setCountdownNum((prev) => (prev > 0 ? prev - 1 : 0));
            }, 1000);
            return () => clearInterval(timer);
        }
    }, [gameState, gameSettings.countdownSeconds]);

    const isSinger = winnerUser?.userId === userId;
    const {
        lyricsStatus,
        stopCapture,
        volumeLevel,
        currentPitchHz,
        hasMicAudio,
    } = usePitchCapture({
        enabled: gameState === "PERFORMANCE" && isSinger,
        sendLyricsOnFinish: gameState === "PERFORMANCE_EVALUATION" && isSinger,
        getStream: getLocalStream,
        ensureStream: ensureLocalStream,
        onSubmit: (lyrics, pitchContour) => {
            sendRoomMessage("USER_LYRICS", {
                lyrics,
                pitchContour,
                songId: musicInfo.songId || null,
            });
        },
    });

    const appendChatMessages = useCallback((incoming: SocketMessage[], notifySound: boolean) => {
        if (!incoming || incoming.length === 0) return;
        const freshEntries: ChatEntry[] = [];
        let hasOtherMessage = false;
        for (const msg of incoming) {
            if (!msg || msg.type !== "CHAT") continue;
            if (msg.messageId) {
                if (seenMessageIdsRef.current.has(msg.messageId)) {
                    continue;
                }
                seenMessageIdsRef.current.add(msg.messageId);
                // Bound the dedup set size cleanly
                if (seenMessageIdsRef.current.size > MAX_MESSAGES * 4) {
                    const first = seenMessageIdsRef.current.values().next().value;
                    if (first) seenMessageIdsRef.current.delete(first);
                }
            }
            const id = msg.messageId || nextChatIdRef.current++;
            freshEntries.push({ id, message: msg });
            if (msg.sender !== userId) {
                hasOtherMessage = true;
            }
        }
        if (freshEntries.length === 0) return;
        setMessages((prev) => [...prev, ...freshEntries].slice(-MAX_MESSAGES));
        if (notifySound && hasOtherMessage) {
            playSound("ting.mp3");
            if (mobileTabRef.current !== "chat") {
                setUnreadChat((count) => count + freshEntries.filter((e) => e.message.sender !== userId).length);
            }
        }
    }, [playSound, userId]);

    const clearStoredSession = useCallback(() => {
        storage.clearSessionToken();
        setSessionToken("");
    }, []);

    const navigateHome = useCallback((pendingRoomId?: string, errorMessage?: string) => {
        const cleanRoomId = typeof pendingRoomId === "string" ? pendingRoomId.trim() : "";
        const target = cleanRoomId
            ? `/?join=${encodeURIComponent(cleanRoomId)}`
            : "/";
        navigate(target, {
            replace: true,
            state: errorMessage ? { roomError: errorMessage } : undefined,
        });
    }, [navigate]);

    const applySession = useCallback((data: JoinRoomResponse) => {
        if (removedRef.current) return;
        const settings = data.settings ?? DEFAULT_GAME_SETTINGS;
        setGameSettings(settings);
        storage.setUserId(data.user.userId);
        storage.setRoomName(data.room.roomName);
        storage.setRoomId(data.room.roomId);
        storage.setSessionToken(data.sessionToken);
        setRoomName(data.room.roomName);
        setGameState(data.room.gameState);
        setMyScore(data.user.score);
        setUserId(data.user.userId);
        setSessionToken(data.sessionToken);
        setUserName(data.user.userName);

        if (Array.isArray(data.room.players) && data.room.players.length > 0) {
            setPlayerList(data.room.players);
            playerListRef.current = data.room.players;
            setRosterHydrated(true);
            if (data.room.gameState === "END_GAME") {
                setEndGameRanked(rankPlayers(data.room.players));
            } else if (data.room.gameState === "LOBBY") {
                setEndGameRanked(null);
            }
        }

        if (Array.isArray(data.room.recentMessages) && data.room.recentMessages.length > 0) {
            appendChatMessages(data.room.recentMessages, false);
        }

        const round = data.room.activeRound;
        if (round) {
            if (round.musicInfo) {
                setMusicInfo(round.musicInfo);
                if (round.musicInfo.nextVideoUrl) {
                    preloadVideo(round.musicInfo.nextVideoUrl);
                }
            }
            setWinnerUser(round.currentPerformanceUser ?? null);
            setCurrentSongLyrics(round.currentSongLyrics ?? "");
            setNotification(round.notification ?? null);
            setNoWinnerMessage(round.noWinnerMessage ?? null);
            if (typeof round.remainingPerformanceSeconds === "number") {
                pendingPerfCountdownRef.current = round.remainingPerformanceSeconds;
                setPerfCountdown(round.remainingPerformanceSeconds);
            }
            if (typeof round.remainingCountdownSeconds === "number") {
                pendingCountdownNumRef.current = round.remainingCountdownSeconds;
                setCountdownNum(round.remainingCountdownSeconds);
            }
        } else {
            setWinnerUser(null);
            setCurrentSongLyrics("");
            setNotification(null);
            setNoWinnerMessage(null);
        }

        if (data.room.upcomingVideoUrl) {
            preloadVideo(data.room.upcomingVideoUrl);
        }
        setCanConnect(true);
    }, [appendChatMessages]);

    useRoomEntry({
        roomId,
        onSessionReady: applySession,
        onSessionCleared: clearStoredSession,
        onCanConnectChange: setCanConnect,
        showToast,
        onRedirectHome: navigateHome,
    });

    // Kicked or invalid session: stop every media path immediately and keep a
    // blocking notice on screen. There is deliberately no auto-redirect, so a
    // backgrounded tab still shows the reason when the player comes back.
    const handleRemovedFromRoom = useCallback((reason: string) => {
        if (removedRef.current) return;
        removedRef.current = true;
        websocketService.disconnect();
        setRemovalNotice(reason);
        setKickTarget(null);
        cleanupVoice();
        stopCapture();
        pausePreloadVideo();
        setMusicInfo(prev => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
        storage.setRoomId("");
        clearStoredSession();
    }, [cleanupVoice, clearStoredSession, stopCapture]);

    const handleScoreShowMessage = useCallback((content: SocketMessage["content"]) => {
        if (!content || typeof content !== "object") return;
        const payload = content as PerformanceResultPayload;
        if (!payload.user) return;

        setGameState("SCORE_SHOW");
        const { user: performanceUser, isSuccess } = payload;
        if (performanceUser.userId === userId) {
            setMyScore(performanceUser.score);
        }
        setPlayerList(prevList =>
            prevList.map(user =>
                user.userId === performanceUser.userId ? { ...user, score: performanceUser.score } : user,
            ),
        );
        if (isSuccess) {
            playSound("success.mp3");
            setNotification(`Chúc mừng ${performanceUser.userName} đã được cộng 1 điểm!`);
        } else {
            playSound("failure.mp3");
            setNotification(`Rất tiếc ${performanceUser.userName} chưa được cộng điểm.`);
        }
    }, [playSound, userId]);

    const handleLobbyMessage = useCallback((content: SocketMessage["content"]) => {
        if (Array.isArray(content)) {
            setPlayerList(content as User[]);
        } else if (typeof content === "string") {
            setNotification(content);
            showToast("error", content);
        }
        setEndGameRanked(null);
        setMyScore(0);
        setWinnerUser(null);
        setCurrentSongLyrics("");
        setNoWinnerMessage(null);
        setClickCount(0);
        setMusicInfo(prev => (prev.isPlaying ? { ...prev, isPlaying: false } : prev));
        setGameState("LOBBY");
    }, [showToast]);

    const handleSocketMessage = useCallback((message: SocketMessage) => {
        switch (message.type) {
            case "JOIN":
                if (Array.isArray(message.content)) {
                    const users = message.content as User[];
                    setPlayerList(users);
                    playerListRef.current = users;
                    setRosterHydrated(true);
                    const self = users.find(u => u.userId === userId);
                    if (self) {
                        setMyScore(self.score);
                    }
                }
                break;
            case "CHAT": {
                appendChatMessages([message], true);
                break;
            }
            case "PLAY_SEGMENT":
                if (typeof message.content === "string") return;
                setEndGameRanked(null);
                setMusicInfo(message.content as MusicInfo);
                setWinnerUser(null);
                setCurrentSongLyrics("");
                setNotification(null);
                setGameState("PLAY_SEGMENT");
                setClickCount(0);
                setNoWinnerMessage(null);
                break;
            case "PRELOAD": {
                if (typeof message.content === "string") return;
                const state = message.content as MusicInfo;
                if (state?.videoUrl) {
                    setMusicInfo(state);
                    preloadVideo(state.videoUrl);
                }
                break;
            }
            case "BATTLE":
                setGameState("BATTLE");
                setClickCount(0);
                setMusicInfo(prev => ({ ...prev, isPlaying: false }));
                break;
            case "WINNER_SHOW":
                setGameState("WINNER_SHOW");
                if (message.content && typeof message.content === "object" && "userName" in message.content) {
                    setWinnerUser(message.content as User);
                }
                break;
            case "COUNTDOWN":
                setNoWinnerMessage(null);
                setGameState("COUNTDOWN");
                break;
            case "PERFORMANCE":
                setCurrentSongLyrics((message.content as string) || "");
                setGameState("PERFORMANCE");
                break;
            case "PERFORMANCE_EVALUATION":
                setGameState("PERFORMANCE_EVALUATION");
                break;
            case "SCORE_SHOW":
                handleScoreShowMessage(message.content);
                break;
            case "NO_WINNER":
                if (typeof message.content === "string") {
                    setNoWinnerMessage(message.content);
                }
                break;
            case "END_GAME":
                setEndGameRanked(rankPlayers(playerListRef.current));
                setGameState("END_GAME");
                playSound("applause.mp3");
                break;
            case "LOBBY":
                handleLobbyMessage(message.content);
                break;
            case "KICK_PLAYER":
                if (typeof message.content === "string" && message.content === userId) {
                    handleRemovedFromRoom("Bạn đã bị chủ phòng mời ra khỏi phòng.");
                }
                break;
            case "RTC_SIGNAL":
                if (message.content && typeof message.content === "object") {
                    handleRtcSignal(message.content as RtcSignalPayload);
                }
                break;
            case "GIFT":
                if (message.content && typeof message.content === "object") {
                    const payload = message.content as unknown as GiftBroadcast;
                    playSound(payload.tier === "PREMIUM" ? "success.mp3" : "ting.mp3");
                    const comboKey = `${payload.senderName}|${payload.giftId}|${payload.targetName}`;
                    const durationMs = payload.effect === "super_stage" ? 4800 : 3400;
                    const eventId = `${comboKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

                    setGiftEvents((prev) => {
                        const existingIdx = prev.findIndex(
                            (ev) =>
                                ev.payload.senderName === payload.senderName &&
                                ev.payload.giftId === payload.giftId &&
                                ev.payload.targetName === payload.targetName
                        );
                        if (existingIdx >= 0) {
                            const existing = prev[existingIdx];
                            const oldTimer = giftTimersRef.current.get(existing.id);
                            if (oldTimer) {
                                window.clearTimeout(oldTimer);
                                giftTimersRef.current.delete(existing.id);
                            }
                            const next = [...prev];
                            next.splice(existingIdx, 1);
                            next.push({ id: eventId, payload, combo: existing.combo + payload.quantity });
                            return next.slice(-4);
                        }
                        return [...prev, { id: eventId, payload, combo: payload.quantity }].slice(-4);
                    });

                    const timerId = window.setTimeout(() => {
                        setGiftEvents((prev) => prev.filter((ev) => ev.id !== eventId));
                        giftTimersRef.current.delete(eventId);
                    }, durationMs);
                    giftTimersRef.current.set(eventId, timerId);
                }
                break;
            case "ERROR": {
                const payload = message.content;
                const code =
                    payload && typeof payload === "object" && "code" in payload
                        ? String((payload as { code?: unknown }).code || "")
                        : "";
                const errText =
                    payload && typeof payload === "object" && "message" in payload
                        ? String((payload as { message?: unknown }).message || "").trim()
                        : typeof payload === "string"
                            ? payload.trim()
                            : "";
                const resolvedText =
                    errText ||
                    (code === "CHAT_RATE_LIMITED"
                        ? "Bạn gửi tin hơi nhanh, chờ vài giây nhé!"
                        : "Không thể thực hiện thao tác lúc này.");
                showToast("error", resolvedText);
                if (code === "CHAT_RATE_LIMITED") {
                    setChatRateLimitNotice(resolvedText);
                    if (chatRateLimitTimerRef.current !== null) {
                        window.clearTimeout(chatRateLimitTimerRef.current);
                    }
                    chatRateLimitTimerRef.current = window.setTimeout(() => {
                        setChatRateLimitNotice(null);
                        chatRateLimitTimerRef.current = null;
                    }, 3500);
                }
                break;
            }
        }
    }, [appendChatMessages, handleLobbyMessage, handleRemovedFromRoom, handleRtcSignal, handleScoreShowMessage, playSound, showToast, userId]);

    const socketHandlersRef = useRef({
        handleSocketMessage,
        handleRemovedFromRoom,
        sendRoomMessage,
        showToast,
        applySession,
    });

    useEffect(() => {
        socketHandlersRef.current = {
            handleSocketMessage,
            handleRemovedFromRoom,
            sendRoomMessage,
            showToast,
            applySession,
        };
    });

    useEffect(() => {
        if (!roomId || !userId || !sessionToken || !canConnect) return;
        hasConnectedOnceRef.current = false;
        setWsConnected(false);

        websocketService.connect(roomId, sessionToken, {
            onMessage: (message) => socketHandlersRef.current.handleSocketMessage(message),
            onConnected: () => {
                setWsConnected(true);
                socketHandlersRef.current.sendRoomMessage("JOIN", "");
                // On reconnect (or initial late socket attach), pull authoritative roster + recent chat buffer
                // so neither players (1/4 vs 2/4) nor early chat messages can ever be missed.
                const isReconnect = hasConnectedOnceRef.current;
                hasConnectedOnceRef.current = true;
                if (sessionToken && !removedRef.current) {
                    void roomService
                        .rejoin(sessionToken)
                        .then((data) => {
                            if (removedRef.current) return;
                            if (Array.isArray(data.room.players) && data.room.players.length > 0) {
                                setPlayerList(data.room.players);
                            }
                            if (Array.isArray(data.room.recentMessages) && data.room.recentMessages.length > 0) {
                                appendChatMessages(data.room.recentMessages, false);
                            }
                            if (isReconnect) {
                                socketHandlersRef.current.applySession(data);
                            }
                        })
                        .catch(() => undefined);
                }
            },
            onDisconnected: () => {
                setWsConnected(false);
            },
            onError: (text) => {
                socketHandlersRef.current.showToast("error", text);
            },
            onSessionInvalid: () => {
                setWsConnected(false);
                socketHandlersRef.current.handleRemovedFromRoom(
                    "Phiên của bạn đã hết hiệu lực hoặc bạn đã được mời ra khỏi phòng.",
                );
            },
        });

        return () => {
            setWsConnected(false);
            websocketService.disconnect();
        };
    }, [roomId, userId, sessionToken, canConnect, appendChatMessages]);

    // L11 fallback: if socket is temporarily disconnected while sitting in LOBBY,
    // gently sync room roster + chat every 3s so Host/Guest never stay stuck at 1/4.
    useEffect(() => {
        if (!canConnect || removedRef.current || gameState !== "LOBBY" || wsConnected || !sessionToken) {
            return;
        }
        let active = true;
        const syncOnce = () => {
            void roomService
                .rejoin(sessionToken)
                .then((data) => {
                    if (!active || removedRef.current) return;
                    if (Array.isArray(data.room.players) && data.room.players.length > 0) {
                        setPlayerList(data.room.players);
                    }
                    if (Array.isArray(data.room.recentMessages) && data.room.recentMessages.length > 0) {
                        appendChatMessages(data.room.recentMessages, false);
                    }
                })
                .catch(() => undefined);
        };
        const timerId = window.setInterval(syncOnce, 3000);
        return () => {
            active = false;
            window.clearInterval(timerId);
        };
    }, [canConnect, gameState, wsConnected, sessionToken, appendChatMessages]);

    // KB-10 / A07 / KB-P2-01: wait until the room snapshot has hydrated playerList before
    // checking whether an identity upgrade is actually needed (only when a Guest upgrades
    // to a logged-in account mid-room — never on normal logged-in room entry).
    useEffect(() => {
        if (!rosterHydrated || !player || !sessionToken || !userId || removedRef.current) {
            return;
        }
        const currentSeat = playerList.find((u) => u.userId === userId);
        if (!currentSeat) {
            return;
        }
        const alreadySynced =
            currentSeat.isGuest === false && currentSeat.accountId === player.id;
        if (alreadySynced) {
            syncedPlayerIdRef.current = player.id;
            return;
        }
        if (syncedPlayerIdRef.current === player.id) {
            return;
        }
        syncedPlayerIdRef.current = player.id;
        let active = true;
        void roomService
            .syncIdentity(sessionToken)
            .then((res) => {
                if (!active || removedRef.current) return;
                storage.setUserName(res.user.userName);
                setUserName(res.user.userName);
                if (Array.isArray(res.room.players) && res.room.players.length > 0) {
                    setPlayerList(res.room.players);
                    playerListRef.current = res.room.players;
                }
                showToast("success", `Đã đồng bộ tài khoản ${res.user.userName} vào phòng!`);
            })
            .catch(() => {
                if (active) {
                    syncedPlayerIdRef.current = null;
                }
            });
        return () => {
            active = false;
        };
    }, [rosterHydrated, playerList, player, sessionToken, userId, showToast]);

    const handleLeaveRoom = useCallback(async () => {
        removedRef.current = true;
        websocketService.disconnect();
        cleanupVoice();
        stopCapture();
        pausePreloadVideo();
        try {
            if (sessionToken) {
                await roomService.leaveRoom(sessionToken);
            }
        } catch (error) {
            console.error("Failed to leave room", error);
        } finally {
            storage.setRoomId("");
            storage.clearPendingRoomId();
            clearStoredSession();
            navigateHome();
        }
    }, [cleanupVoice, clearStoredSession, navigateHome, sessionToken, stopCapture]);

    const handleOpenRename = useCallback(() => {
        setRenameValue(userName);
        setShowRename(true);
    }, [userName]);

    const handleStartGame = () => {
        if (!isHost || gameState !== "LOBBY") return;
        waitForPreloadReady(() => {
            if (!removedRef.current) {
                sendRoomMessage("PLAY_SEGMENT", "");
            }
        });
    };

    const handleBuzzerClick = () => {
        playSound("buzzer.mp3");
        setClickCount(prev => prev + 1);
        sendRoomMessage("BATTLE", "");
    };

    const handleFinishPerformance = () => {
        // The server drops an early PERFORMANCE_EVALUATION, so do not send one.
        if (perfCountdown > gameSettings.performanceSeconds - gameSettings.minPerformanceSeconds) return;
        sendRoomMessage("PERFORMANCE_EVALUATION", "");
    };

    const handleSendMessage = useCallback((rawContent: string) => {
        const content = rawContent.trim().slice(0, MAX_CHAT_LENGTH);
        if (!roomId || !content) return;
        sendRoomMessage("CHAT", content);
    }, [roomId, sendRoomMessage]);

    const me = playerList.find(u => u.userId === userId);
    const isHost = me?.isHost || false;
    const isReady = me?.isReady || false;

    const allReady = playerList.length > 1 && playerList.every(u => u.isHost || u.isReady);

    const handleToggleReady = () => {
        if (!isReady && !hasMicPermission) {
            // KB-P1-02: never block TOGGLE_READY behind browser mic permission prompt.
            void requestMicPermission(false);
        }
        sendRoomMessage("TOGGLE_READY", "");
    };

    const handleKickPlayer = (kickedId: string) => {
        const target = playerList.find(user => user.userId === kickedId);
        if (!roomId || !target) return;
        setKickTarget(target);
    };

    const confirmKick = () => {
        if (!kickTarget) return;
        sendRoomMessage("KICK_PLAYER", kickTarget.userId);
        setKickTarget(null);
        showToast("success", `Đã mời ${kickTarget.userName} ra khỏi phòng.`);
    };

    const handleRename = () => {
        const trimmed = renameValue.trim();
        if (!trimmed) {
            showToast("error", "Tên không được để trống.");
            return;
        }
        if (trimmed.length > MAX_USER_NAME_LENGTH) {
            showToast("error", `Tên tối đa ${MAX_USER_NAME_LENGTH} ký tự.`);
            return;
        }
        storage.setUserName(trimmed);
        setUserName(trimmed);
        sendRoomMessage("RENAME", { userName: trimmed });
        setShowRename(false);
        showToast("success", "Đã cập nhật tên hiển thị.");
    };

    const handleMobileTabChange = (tab: MobileGameTab) => {
        mobileTabRef.current = tab;
        setMobileTab(tab);
        if (tab === "chat") {
            setUnreadChat(0);
        }
    };

    const handleReturnFromEndGame = useCallback(() => {
        setEndGameRanked(null);
        if (gameState === "END_GAME" && isHost) {
            sendRoomMessage("RETURN_TO_LOBBY", "");
        }
    }, [gameState, isHost, sendRoomMessage]);

    const rankedPlayers = rankPlayers(playerList);

    return (
        <GameRoot
            header={
                <GameHeader
                    myScore={myScore}
                    roomId={roomId}
                    userName={userName}
                    playerCount={playerList.length}
                    maxPlayers={gameSettings.maxPlayers}
                    roomName={roomName}
                    isForcedVoice={isForcedVoice}
                    isMusicPlaying={isMusicPlaying}
                    isOtherPerformance={isOtherPerformance}
                    hasMicPermission={hasMicPermission}
                    micPermissionAsked={micPermissionAsked}
                    shouldStreamVoice={shouldStreamVoice}
                    onToggleVoice={handleToggleVoice}
                    mutedAll={mutedAll}
                    onToggleMute={handleToggleMute}
                    remoteVolume={remoteVolume}
                    onRemoteVolumeChange={setRemoteVolume}
                    onLeaveRoom={handleLeaveRoom}
                    onRename={handleOpenRename}
                    wsConnected={wsConnected}
                    onNotify={showToast}
                />
            }
            main={
                <GameMain
                    left={
                        <Leaderboard
                            rankedPlayers={rankedPlayers}
                            userId={userId}
                            masterVolume={remoteVolume}
                            playerVolumes={playerVolumes}
                            onPlayerVolumeChange={handlePlayerVolumeChange}
                            onNotify={showToast}
                        />
                    }
                    mobileTab={mobileTab}
                    onMobileTabChange={handleMobileTabChange}
                    unreadChat={unreadChat}
                    strip={
                        gameState !== "LOBBY" && rankedPlayers.length > 0 ? (
                            <MobilePlayerStrip rankedPlayers={rankedPlayers} userId={userId} />
                        ) : undefined
                    }
                    center={
                        <GameStage
                            gameState={gameState}
                            playerList={playerList}
                            isHost={isHost}
                            onKick={handleKickPlayer}
                            perfCountdown={perfCountdown}
                            performanceSeconds={gameSettings.performanceSeconds}
                            minPerformanceSeconds={gameSettings.minPerformanceSeconds}
                            maxPlayers={gameSettings.maxPlayers}
                            lyrics={currentSongLyrics}
                            isSinger={winnerUser?.userId === userId}
                            onFinishPerformance={handleFinishPerformance}
                            musicInfo={musicInfo}
                            muted={mutedAll}
                            clickCount={clickCount}
                            onBuzzer={handleBuzzerClick}
                            winnerUser={winnerUser}
                            userId={userId}
                            countdownNum={countdownNum}
                            notification={notification}
                            noWinnerMessage={noWinnerMessage}
                            rankedPlayers={rankedPlayers}
                            lyricsStatus={lyricsStatus}
                            giftEvents={giftEvents}
                            roomId={roomId}
                            onNotify={showToast}
                            volumeLevel={volumeLevel}
                            currentPitchHz={currentPitchHz}
                            hasMicPermission={hasMicPermission}
                            hasCapturedAudio={hasMicAudio}
                            waitingHostAfterEndGame={gameState === "END_GAME" && endGameRanked === null && !isHost}
                        />
                    }
                    controls={
                        <>
                            <GameControls
                                gameState={gameState}
                                isHost={isHost}
                                isReady={isReady}
                                allReady={allReady}
                                onStart={handleStartGame}
                                onToggleReady={handleToggleReady}
                            />
                            {roomId && (
                                <GiftRoomBar
                                    roomId={roomId}
                                    userId={userId}
                                    userName={userName}
                                    players={playerList}
                                    activeSinger={winnerUser}
                                    wallet={wallet}
                                    catalog={giftCatalog}
                                    onWalletChange={(nextWallet) => {
                                        setWallet(nextWallet);
                                        if (player && auth?.updatePlayerState) {
                                            auth.updatePlayerState({
                                                ...player,
                                                coinBalance: nextWallet.coinBalance,
                                                totalCoinsEarned: nextWallet.totalCoinsEarned,
                                                totalGiftsSent: nextWallet.totalGiftsSent,
                                                checkinStreak: nextWallet.checkinStreak,
                                                checkedInToday: nextWallet.checkedInToday,
                                                nextCheckinDay: nextWallet.nextCheckinDay,
                                                inventory: nextWallet.inventory,
                                            });
                                        }
                                    }}
                                    onOpenShop={(nextTab) => {
                                        setGiftShopTab(nextTab);
                                        setGiftShopOpen(true);
                                    }}
                                    onNotify={showToast}
                                />
                            )}
                        </>
                    }
                    right={
                        <ChatPanel
                            messages={messages}
                            onSend={handleSendMessage}
                            userId={userId}
                            rateLimitNotice={chatRateLimitNotice}
                        />
                    }
                />
            }
            overlay={
                <>
                    {toast && (
                        <Toast
                            message={toast.text}
                            type={toast.type}
                            onClose={clearToast}
                        />
                    )}
                    <GameModals
                        showRename={showRename}
                        renameValue={renameValue}
                        onRenameValueChange={setRenameValue}
                        onCloseRename={() => setShowRename(false)}
                        onSaveRename={handleRename}
                        kickTarget={kickTarget}
                        onCancelKick={() => setKickTarget(null)}
                        onConfirmKick={confirmKick}
                        removalNotice={removalNotice}
                        onReturnHome={() => navigateHome()}
                    />
                    <EndGameModal
                        open={endGameRanked !== null}
                        rankedPlayers={endGameRanked ?? rankedPlayers}
                        userId={userId}
                        roomId={roomId}
                        onReturnToReady={handleReturnFromEndGame}
                        onPassChanged={(code, type) => {
                            if (auth?.refreshProfile) {
                                void auth.refreshProfile();
                            }
                            showToast(
                                "success",
                                type === "PREMIUM"
                                    ? `Cảm ơn bạn đã ủng hộ! Danh hiệu 👑 PREMIUM & MicXu đã cập nhật!`
                                    : code
                                        ? `Đã mở khóa VIP Chủ Phòng (${code})!`
                                        : `Cảm ơn bạn đã ủng hộ! MicXu đã cập nhật vào tài khoản!`,
                            );
                        }}
                    />
                    <GiftShopModal
                        open={giftShopOpen}
                        initialTab={giftShopTab}
                        playerName={userName}
                        roomId={roomId}
                        wallet={wallet}
                        catalog={giftCatalog}
                        onWalletChange={setWallet}
                        onPassActivated={(code, type) => {
                            showToast(
                                "success",
                                type === "PREMIUM"
                                    ? `Đã mở khóa 👑 PREMIUM (${code}) & cộng MicXu!`
                                    : `Đã nạp MicXu & mở khóa VIP (${code})!`,
                            );
                        }}
                        onClose={() => setGiftShopOpen(false)}
                    />
                </>
            }
        />
    );
}
