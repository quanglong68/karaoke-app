export interface AvatarPreset {
    id: string;
    label: string;
    emoji: string;
    bgFrom: string;
    bgTo: string;
    accent: string;
}

export interface VipPackage {
    id: string;
    name: string;
    subtitle: string;
    coinPrice: number;
    durationHours: number;
    displayDays: number;
    badgeTag: string;
}

export interface PlayerPublicConfig {
    googleClientId: string;
    avatarPresets: AvatarPreset[];
    vipPackages: VipPackage[];
}

export interface PlayerProfile {
    id: string;
    username: string;
    email: string | null;
    displayName: string;
    avatarUrl: string;
    bio: string;
    playerTag: string;
    walletCode: string;
    coinBalance: number;
    totalCoinsEarned: number;
    totalGiftsSent: number;
    checkinStreak: number;
    checkedInToday: boolean;
    nextCheckinDay: number;
    inventory: Record<string, number>;
    hasPassword: boolean;
    hasGoogle: boolean;
    vipActive: boolean;
    vipExpiresAt: string | null;
    isPremium: boolean;
    createdAt: string;
}

export interface AdminLoginInfo {
    username: string;
    role: string;
    expiresAt: string;
}

export interface AuthResponse {
    token: string | null;
    player: PlayerProfile | null;
    isNewAccount: boolean;
    role?: "PLAYER" | "ADMIN" | string;
    admin?: AdminLoginInfo | null;
}

export interface BuyVipPassResponse {
    packageId: string;
    coinsSpent: number;
    grantedHours: number;
    vipExpiresAt: string;
    player: PlayerProfile;
}

export interface FriendSummary {
    playerId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    bio: string;
    playerTag: string;
    vipActive: boolean;
    isPremium: boolean;
    online: boolean;
    currentRoomId: string | null;
    currentRoomName: string | null;
}

export interface FriendRequestItem {
    friendshipId: number;
    direction: "INCOMING" | "OUTGOING" | "ACCEPTED" | string;
    player: FriendSummary;
    createdAt: string;
}

export interface PlayerSearchItem {
    playerId: string;
    username: string;
    displayName: string;
    avatarUrl: string;
    bio: string;
    playerTag: string;
    vipActive: boolean;
    isPremium: boolean;
    online: boolean;
    relationStatus: "NONE" | "FRIEND" | "PENDING_OUT" | "PENDING_IN" | string;
    friendshipId: number | null;
}

export interface PendingRoomInvite {
    inviteId: string;
    fromPlayerId: string;
    fromDisplayName: string;
    fromAvatarUrl: string;
    toPlayerId: string;
    roomId: string;
    roomName: string;
    createdAtEpochMs: number;
    expiresAtEpochMs: number;
}

export interface FriendsDashboard {
    friends: FriendSummary[];
    incomingRequests: FriendRequestItem[];
    outgoingRequests: FriendRequestItem[];
    blocked: FriendSummary[];
    pendingInvites: PendingRoomInvite[];
}

export interface PlayerNotificationEvent {
    type: "FRIEND_REQUEST" | "FRIEND_ACCEPTED" | "ROOM_INVITE" | string;
    payload: unknown;
}
