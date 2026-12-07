import type { GameState, MusicInfo } from "./game";
import type { User } from "./user";

export interface ActiveRoundState {
  musicInfo: MusicInfo | null;
  songName: string | null;
  listenDuration: number | null;
  elapsedSegmentSeconds: number | null;
  currentSongLyrics: string | null;
  currentPerformanceUser: User | null;
  remainingPerformanceSeconds: number | null;
  remainingCountdownSeconds: number | null;
  notification: string | null;
  noWinnerMessage: string | null;
}

export interface RoomSummary {
  roomId: string;
  roomName: string;
  gameState: GameState;
  playerCount: number;
  maxPlayers: number;
  upcomingVideoUrl: string | null;
  vipRoom?: boolean;
  players?: User[] | null;
  activeRound?: ActiveRoundState | null;
}

export interface SoloSongItem {
  id: string;
  songName: string;
  videoUrl: string;
  listenDuration: number;
  lyrics?: string;
}

export interface SoloLeaderboardEntry {
  rank: number;
  playerName: string;
  avatarSeed: string;
  totalScore: number;
  songsCompleted: number;
}

export interface SoloDailyChallenge {
  challengeDate: string;
  songs: SoloSongItem[];
  allSongs?: SoloSongItem[];
  countdownSeconds: number;
  performanceSeconds: number;
  minPerformanceSeconds: number;
  successThreshold: number;
  lyricsWeight: number;
  leaderboard: SoloLeaderboardEntry[];
}

export interface SoloEvaluateResponse {
  songId: string;
  toneScore: number;
  lyricsScore: number;
  finalScore: number;
  passed: boolean;
  successThreshold: number;
  referenceLyrics: string;
  proofToken: string;
  lyricsUnavailable?: boolean;
}

export interface SoloFinishResponse {
  rank: number;
  totalPlayersToday: number;
  totalScore: number;
  songsCompleted: number;
  leaderboard: SoloLeaderboardEntry[];
}

export interface SupportFeedItem {
  ownerName: string;
  passType: "PREMIUM" | "PARTY_PASS" | "SUPPORTER_CROWN" | string;
  amountVnd: number;
  message: string | null;
  createdAt: string;
}

export interface TopSupporterItem {
  rank: number;
  ownerName: string;
  totalAmountVnd: number;
  donationCount: number;
  message: string | null;
  tier: "PREMIUM" | "SILVER" | "BRONZE" | "SUPPORTER" | string;
  isPremium: boolean;
  latestAt: string | null;
}

export interface SupportSummary {
  monthlyRaisedVnd: number;
  monthlyGoalVnd: number;
  partyPassPriceVnd: number;
  partyPassDurationHours: number;
  partyPassMaxPlayers: number;
  recentSupporters: SupportFeedItem[];
  topSupporters?: TopSupporterItem[];
  sepayConfigured: boolean;
  sleepCompensationNote: string;
}

export interface SupportOrder {
  orderCode: string;
  orderType: "DONATE" | "PARTY_PASS" | "TIP" | string;
  amountVnd: number;
  payerName: string;
  status: "PENDING" | "PAID" | "EXPIRED" | string;
  qrUrl: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  passCode: string | null;
  passType: "PREMIUM" | "PARTY_PASS" | "SUPPORTER_CROWN" | string | null;
  grantedDays?: number;
  grantedHours?: number;
  expiresAt: string;
  passExpiresAt: string | null;
}

export interface SupporterPassInfo {
  valid: boolean;
  passCode: string;
  passType: "PREMIUM" | "PARTY_PASS" | "SUPPORTER_CROWN" | string;
  ownerName: string;
  maxPlayers: number;
  expiresAt: string | null;
}

export interface GameSettings {
  maxRounds: number;
  maxPlayers: number;
  buzzerSeconds: number;
  countdownSeconds: number;
  performanceSeconds: number;
  minPerformanceSeconds: number;
  evaluationSeconds: number;
  nextPhaseDelaySeconds: number;
  endGameDelaySeconds: number;
  successScore: number;
  lyricsWeight: number;
}

export interface JoinRoomResponse {
  room: RoomSummary;
  user: User;
  sessionToken: string;
  settings: GameSettings;
}

export interface PerformanceResultPayload {
    user: User;
    isSuccess: boolean;
}
