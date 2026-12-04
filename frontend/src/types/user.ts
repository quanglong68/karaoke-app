export type UserBadge = "NONE" | "VIP_HOST" | "SUPPORTER";

export interface User {
  userId: string;
  userName: string;
  score: number;
  isHost?: boolean;
  isReady?: boolean;
  badge?: UserBadge | string;
}