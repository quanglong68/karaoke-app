/* eslint-disable react-refresh/only-export-components */
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useState,
    type ReactNode,
} from "react";
import { playerAuthService } from "../services/playerAuthService";
import { friendService } from "../services/friendService";
import { playerSocketService } from "../services/playerSocketService";
import { isUnauthorizedError } from "../services/apiError";
import type {
    AvatarPreset,
    FriendsDashboard,
    PendingRoomInvite,
    PlayerNotificationEvent,
    PlayerProfile,
    VipPackage,
} from "../types/player";
import { PLAYER_TOKEN_STORAGE_KEY, storage } from "../utils/storage";

export const FALLBACK_AVATAR_PRESETS: AvatarPreset[] = [
    { id: "mic-star", label: "Sao Mic Vàng", emoji: "🎤", bgFrom: "#FF9A8B", bgTo: "#FF6A88", accent: "#FFF3D1" },
    { id: "neon-cat", label: "Mèo Lo-fi", emoji: "🐱", bgFrom: "#A18CD1", bgTo: "#FBC2EB", accent: "#2D1B4E" },
    { id: "vinyl-fox", label: "Cáo Đĩa Than", emoji: "🦊", bgFrom: "#F6D365", bgTo: "#FDA085", accent: "#4A2311" },
    { id: "disco-bear", label: "Gấu Disco", emoji: "🐻", bgFrom: "#84FAB0", bgTo: "#8FD3F4", accent: "#153E46" },
    { id: "synth-bunny", label: "Thỏ Synthwave", emoji: "🐰", bgFrom: "#FF9A9E", bgTo: "#FECFEF", accent: "#5E1E39" },
    { id: "crown-shiba", label: "Shiba Hoàng Gia", emoji: "🐶", bgFrom: "#FBD786", bgTo: "#F7797D", accent: "#4F1B1D" },
    { id: "lofi-panda", label: "Gấu Trúc Chill", emoji: "🐼", bgFrom: "#CFD9DF", bgTo: "#E2EBF0", accent: "#222E3A" },
    { id: "rock-duck", label: "Vịt Rock Star", emoji: "🦆", bgFrom: "#43E97B", bgTo: "#38F9D7", accent: "#0F3D2E" },
    { id: "melody-owl", label: "Cú Đêm Giai Điệu", emoji: "🦉", bgFrom: "#667EEA", bgTo: "#764BA2", accent: "#F5F3FF" },
    { id: "astro-frog", label: "Ếch Phi Hành Gia", emoji: "🐸", bgFrom: "#30CFD0", bgTo: "#330867", accent: "#E6FFFA" },
    { id: "cherry-dj", label: "DJ Cherry", emoji: "🍒", bgFrom: "#F093FB", bgTo: "#F5576C", accent: "#FFF0F6" },
    { id: "golden-dragon", label: "Rồng Sân Khấu", emoji: "🐉", bgFrom: "#F7971E", bgTo: "#FFD200", accent: "#4A2500" },
];

export const FALLBACK_VIP_PACKAGES: VipPackage[] = [
    { id: "DAY_1", name: "Vé Phòng 1 Ngày", subtitle: "1 ngày + 8h bù giờ nghỉ server · Mở phòng 8 người", coinPrice: 30, durationHours: 32, displayDays: 1, badgeTag: "Tiết kiệm" },
    { id: "WEEK_1", name: "Vé Phòng 7 Ngày", subtitle: "Tạo phòng VIP thả ga cả tuần (tiết kiệm 14%)", coinPrice: 180, durationHours: 168, displayDays: 7, badgeTag: "Phổ biến" },
    { id: "MONTH_1", name: "Vé Phòng 30 Ngày", subtitle: "Chủ phòng VIP trọn tháng (tiết kiệm 44%)", coinPrice: 500, durationHours: 720, displayDays: 30, badgeTag: "Siêu hời" },
];

export type AuthModalMode = "login" | "register";
export type FriendsDrawerTab = "friends" | "requests" | "search" | "blocked";

interface PlayerAuthContextValue {
    player: PlayerProfile | null;
    loading: boolean;
    googleClientId: string;
    avatarPresets: AvatarPreset[];
    vipPackages: VipPackage[];
    friendsDashboard: FriendsDashboard | null;
    pendingInvites: PendingRoomInvite[];
    liveBanner: string | null;
    clearLiveBanner: () => void;
    applyAuthSession: (token: string, profile: PlayerProfile) => void;
    updatePlayerState: (profile: PlayerProfile) => void;
    refreshProfile: () => Promise<PlayerProfile | null>;
    refreshFriends: () => Promise<void>;
    logout: () => Promise<void>;
    dismissInvite: (inviteId: string) => Promise<void>;
    authModalOpen: boolean;
    authModalMode: AuthModalMode;
    authModalReason: string | null;
    openAuthModal: (mode?: AuthModalMode, reason?: string) => void;
    closeAuthModal: () => void;
    profileModalOpen: boolean;
    openProfileModal: () => void;
    closeProfileModal: () => void;
    friendsOpen: boolean;
    friendsTab: FriendsDrawerTab;
    friendsRoomId: string | null;
    openFriendsDrawer: (tab?: FriendsDrawerTab, roomId?: string | null) => void;
    closeFriendsDrawer: () => void;
}

const PlayerAuthContext = createContext<PlayerAuthContextValue | null>(null);

export function PlayerAuthProvider({ children }: { children: ReactNode }) {
    const [player, setPlayer] = useState<PlayerProfile | null>(null);
    const [loading, setLoading] = useState<boolean>(() => Boolean(storage.getPlayerToken()));
    const [googleClientId, setGoogleClientId] = useState<string>(
        () => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || ""
    );
    const [avatarPresets, setAvatarPresets] = useState<AvatarPreset[]>(FALLBACK_AVATAR_PRESETS);
    const [vipPackages, setVipPackages] = useState<VipPackage[]>(FALLBACK_VIP_PACKAGES);
    const [friendsDashboard, setFriendsDashboard] = useState<FriendsDashboard | null>(null);
    const [pendingInvites, setPendingInvites] = useState<PendingRoomInvite[]>([]);
    const [liveBanner, setLiveBanner] = useState<string | null>(null);

    const [authModalOpen, setAuthModalOpen] = useState(false);
    const [authModalMode, setAuthModalMode] = useState<AuthModalMode>("login");
    const [authModalReason, setAuthModalReason] = useState<string | null>(null);
    const [profileModalOpen, setProfileModalOpen] = useState(false);
    const [friendsOpen, setFriendsOpen] = useState(false);
    const [friendsTab, setFriendsTab] = useState<FriendsDrawerTab>("friends");
    const [friendsRoomId, setFriendsRoomId] = useState<string | null>(null);

    useEffect(() => {
        let active = true;
        playerAuthService
            .getPublicConfig()
            .then((cfg) => {
                if (!active) return;
                if (cfg.googleClientId) setGoogleClientId(cfg.googleClientId);
                if (cfg.avatarPresets?.length) setAvatarPresets(cfg.avatarPresets);
                if (cfg.vipPackages?.length) setVipPackages(cfg.vipPackages);
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, []);

    const refreshFriends = useCallback(async () => {
        if (!storage.getPlayerToken()) {
            setFriendsDashboard(null);
            setPendingInvites([]);
            return;
        }
        try {
            const dash = await friendService.getDashboard();
            setFriendsDashboard(dash);
            setPendingInvites(dash.pendingInvites ?? []);
        } catch {
            // Keep existing dashboard state if transient network hiccup occurs.
        }
    }, []);

    const refreshProfile = useCallback(async (): Promise<PlayerProfile | null> => {
        if (!storage.getPlayerToken()) {
            setPlayer(null);
            setLoading(false);
            return null;
        }
        try {
            const profile = await playerAuthService.me();
            setPlayer(profile);
            storage.setUserName(profile.displayName);
            storage.setWalletCode(profile.walletCode);
            return profile;
        } catch (err) {
            if (isUnauthorizedError(err)) {
                storage.clearPlayerToken();
                setPlayer(null);
                setFriendsDashboard(null);
                setPendingInvites([]);
            }
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void refreshProfile();
    }, [refreshProfile]);

    // KB-14 / B03: Cross-tab auth synchronization when player logs in/out or switches accounts in another tab.
    useEffect(() => {
        const handleStorage = (event: StorageEvent) => {
            if (event.key !== null && event.key !== PLAYER_TOKEN_STORAGE_KEY) {
                return;
            }
            const nextToken = storage.getPlayerToken();
            if (!nextToken) {
                playerSocketService.disconnect();
                setPlayer(null);
                setFriendsDashboard(null);
                setPendingInvites([]);
                setProfileModalOpen(false);
                setFriendsOpen(false);
                setLoading(false);
                return;
            }
            void refreshProfile().then((prof) => {
                if (prof) {
                    void refreshFriends();
                }
            });
        };
        window.addEventListener("storage", handleStorage);
        return () => window.removeEventListener("storage", handleStorage);
    }, [refreshProfile, refreshFriends]);

    useEffect(() => {
        if (!player) {
            playerSocketService.disconnect();
            setFriendsDashboard(null);
            setPendingInvites([]);
            return;
        }
        const token = storage.getPlayerToken();
        void refreshFriends();
        if (!token) return;

        const handleSocketEvent = (event: PlayerNotificationEvent) => {
            if (event.type === "ROOM_INVITE" && event.payload) {
                const inv = event.payload as PendingRoomInvite;
                setPendingInvites((prev) => [
                    inv,
                    ...prev.filter((item) => item.inviteId !== inv.inviteId),
                ]);
                setLiveBanner(`🎤 ${inv.fromDisplayName} mời bạn vào phòng "${inv.roomName}"!`);
                void refreshFriends();
            } else if (event.type === "FRIEND_REQUEST") {
                setLiveBanner("💌 Bạn vừa nhận được một lời mời kết bạn mới!");
                void refreshFriends();
            } else if (event.type === "FRIEND_ACCEPTED") {
                setLiveBanner("🤝 Lời mời kết bạn của bạn đã được chấp nhận!");
                void refreshFriends();
            }
        };

        playerSocketService.connect(player.id, token, handleSocketEvent);
        return () => {
            playerSocketService.disconnect();
        };
    }, [player, refreshFriends]);

    const applyAuthSession = useCallback((token: string, profile: PlayerProfile) => {
        storage.setPlayerToken(token);
        storage.setUserName(profile.displayName);
        storage.setWalletCode(profile.walletCode);
        setPlayer(profile);
        setLoading(false);
        setAuthModalOpen(false);
        setAuthModalReason(null);
    }, []);

    const updatePlayerState = useCallback((profile: PlayerProfile) => {
        setPlayer(profile);
        storage.setUserName(profile.displayName);
        storage.setWalletCode(profile.walletCode);
    }, []);

    const logout = useCallback(async () => {
        await playerAuthService.logout();
        storage.clearPlayerToken();
        storage.clearWalletCode();
        storage.setGuestEntered(false);
        playerSocketService.disconnect();
        setPlayer(null);
        setFriendsDashboard(null);
        setPendingInvites([]);
        setProfileModalOpen(false);
        setFriendsOpen(false);
    }, []);

    const dismissInvite = useCallback(async (inviteId: string) => {
        setPendingInvites((prev) => prev.filter((item) => item.inviteId !== inviteId));
        try {
            await friendService.dismissInvite(inviteId);
        } catch {
            // ignore
        }
    }, []);

    const openAuthModal = useCallback((mode: AuthModalMode = "login", reason?: string) => {
        setAuthModalMode(mode);
        setAuthModalReason(reason ?? null);
        setAuthModalOpen(true);
    }, []);

    const closeAuthModal = useCallback(() => {
        setAuthModalOpen(false);
        setAuthModalReason(null);
    }, []);

    const openProfileModal = useCallback(() => setProfileModalOpen(true), []);
    const closeProfileModal = useCallback(() => setProfileModalOpen(false), []);

    const openFriendsDrawer = useCallback((tab: FriendsDrawerTab = "friends", roomId: string | null = null) => {
        setFriendsTab(tab);
        setFriendsRoomId(roomId);
        setFriendsOpen(true);
    }, []);

    const closeFriendsDrawer = useCallback(() => setFriendsOpen(false), []);
    const clearLiveBanner = useCallback(() => setLiveBanner(null), []);

    const value = useMemo<PlayerAuthContextValue>(
        () => ({
            player,
            loading,
            googleClientId,
            avatarPresets,
            vipPackages,
            friendsDashboard,
            pendingInvites,
            liveBanner,
            clearLiveBanner,
            applyAuthSession,
            updatePlayerState,
            refreshProfile,
            refreshFriends,
            logout,
            dismissInvite,
            authModalOpen,
            authModalMode,
            authModalReason,
            openAuthModal,
            closeAuthModal,
            profileModalOpen,
            openProfileModal,
            closeProfileModal,
            friendsOpen,
            friendsTab,
            friendsRoomId,
            openFriendsDrawer,
            closeFriendsDrawer,
        }),
        [
            player,
            loading,
            googleClientId,
            avatarPresets,
            vipPackages,
            friendsDashboard,
            pendingInvites,
            liveBanner,
            clearLiveBanner,
            applyAuthSession,
            updatePlayerState,
            refreshProfile,
            refreshFriends,
            logout,
            dismissInvite,
            authModalOpen,
            authModalMode,
            authModalReason,
            openAuthModal,
            closeAuthModal,
            profileModalOpen,
            openProfileModal,
            closeProfileModal,
            friendsOpen,
            friendsTab,
            friendsRoomId,
            openFriendsDrawer,
            closeFriendsDrawer,
        ]
    );

    return <PlayerAuthContext.Provider value={value}>{children}</PlayerAuthContext.Provider>;
}

export function usePlayerAuth(): PlayerAuthContextValue {
    const ctx = useContext(PlayerAuthContext);
    if (!ctx) {
        throw new Error("usePlayerAuth must be used inside PlayerAuthProvider");
    }
    return ctx;
}

export function useOptionalPlayerAuth(): PlayerAuthContextValue | null {
    return useContext(PlayerAuthContext);
}
