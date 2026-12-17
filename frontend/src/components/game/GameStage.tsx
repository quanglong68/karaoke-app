import type { GameState, LyricsStatus } from "../../types/game";
import type { MusicInfo } from "../../types/game";
import type { User } from "../../types/user";
import type { RankedUser } from "./Leaderboard";
import GameOverlays from "./GameOverlays";
import StageContent from "./StageContent";
import StageFrame from "./StageFrame";
import GiftStageOverlay, { type ActiveGiftEvent } from "../gift/GiftStageOverlay";

interface GameStageProps {
    gameState: GameState;
    playerList: User[];
    isHost: boolean;
    onKick: (userId: string) => void;
    perfCountdown: number;
    performanceSeconds: number;
    minPerformanceSeconds: number;
    maxPlayers: number;
    lyrics: string;
    isSinger: boolean;
    onFinishPerformance: () => void;
    musicInfo: MusicInfo;
    clickCount: number;
    onBuzzer: () => void;
    winnerUser: User | null;
    userId: string;
    countdownNum: number;
    notification: string | null;
    noWinnerMessage: string | null;
    rankedPlayers: RankedUser[];
    muted?: boolean;
    lyricsStatus?: LyricsStatus;
    giftEvents?: ActiveGiftEvent[];
    roomId?: string;
    onNotify?: (type: "success" | "error" | "info", text: string) => void;
    volumeLevel?: number;
    currentPitchHz?: number;
    hasMicPermission?: boolean;
    hasCapturedAudio?: boolean;
    waitingHostAfterEndGame?: boolean;
}

export default function GameStage({
    gameState,
    playerList,
    isHost,
    onKick,
    perfCountdown,
    performanceSeconds,
    minPerformanceSeconds,
    maxPlayers,
    lyrics,
    isSinger,
    onFinishPerformance,
    musicInfo,
    clickCount,
    onBuzzer,
    winnerUser,
    userId,
    countdownNum,
    notification,
    noWinnerMessage,
    rankedPlayers,
    muted = false,
    lyricsStatus = "idle",
    giftEvents = [],
    roomId,
    onNotify,
    volumeLevel = 0,
    currentPitchHz = 0,
    hasMicPermission,
    hasCapturedAudio,
    waitingHostAfterEndGame = false,
}: GameStageProps) {
    return (
        <StageFrame>
            <StageContent
                gameState={gameState}
                playerList={playerList}
                isHost={isHost}
                onKick={onKick}
                perfCountdown={perfCountdown}
                performanceSeconds={performanceSeconds}
                minPerformanceSeconds={minPerformanceSeconds}
                maxPlayers={maxPlayers}
                lyrics={lyrics}
                isSinger={isSinger}
                singerName={winnerUser?.userName ?? null}
                onFinishPerformance={onFinishPerformance}
                musicInfo={musicInfo}
                muted={muted}
                lyricsStatus={lyricsStatus}
                roomId={roomId}
                onNotify={onNotify}
                volumeLevel={volumeLevel}
                currentPitchHz={currentPitchHz}
                hasMicPermission={hasMicPermission}
            />
            <GiftStageOverlay events={giftEvents} />
            <GameOverlays
                gameState={gameState}
                clickCount={clickCount}
                onBuzzer={onBuzzer}
                winnerUser={winnerUser}
                userId={userId}
                countdownNum={countdownNum}
                notification={notification}
                noWinnerMessage={noWinnerMessage}
                rankedPlayers={rankedPlayers}
                isSinger={isSinger}
                hasMicPermission={hasMicPermission}
                hasCapturedAudio={hasCapturedAudio}
                waitingHostAfterEndGame={waitingHostAfterEndGame}
            />
        </StageFrame>
    );
}
