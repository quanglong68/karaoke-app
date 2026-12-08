export type UserBadge = "NONE" | "VIP_HOST" | "SUPPORTER" | "PREMIUM";

export interface User {
  userId: string;
  userName: string;
  score: number;
  isHost?: boolean;
  isReady?: boolean;
  badge?: UserBadge | string;
  accountId?: string | null;
  avatarUrl?: string | null;
  isGuest?: boolean;
}