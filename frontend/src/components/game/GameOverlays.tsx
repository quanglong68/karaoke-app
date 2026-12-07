import type { GameState } from "../../types/game";
import type { User } from "../../types/user";
import type { RankedUser } from "./Leaderboard";
import PixelIcon from "../ui/PixelIcon";

interface GameOverlaysProps {
    gameState: GameState;
    clickCount: number;
    onBuzzer: () => void;
    winnerUser: User | null;
    userId: string;
    countdownNum: number;
    notification: string | null;
    noWinnerMessage: string | null;
    rankedPlayers: RankedUser[];
}

export default function GameOverlays({
    gameState,
    clickCount,
    onBuzzer,
    winnerUser,
    userId,
    countdownNum,
    notification,
    noWinnerMessage,
}: GameOverlaysProps) {
    const isSuccess = Boolean(notification?.includes("Chúc mừng"));

    return (
        <>
            {noWinnerMessage && (
                <div className="stage-overlay">
                    <div className="overlay-card">
                        <PixelIcon name="clock" size={30} />
                        <span className="overlay-kicker">Hết thời gian</span>
                        <h2 className="overlay-title">{noWinnerMessage}</h2>
                    </div>
                </div>
            )}

            {gameState === "BATTLE" && !noWinnerMessage && (
                <div className="stage-overlay">
                    <div className="overlay-card">
                        <span className="overlay-kicker">Ai cầm mic đây?</span>
                        <h2 className="overlay-title">Đập nút thật nhanh!</h2>
                        <button
                            type="button"
                            className="buzzer-btn"
                            onClick={onBuzzer}
                        >
                            {clickCount > 0 ? `ĐẬP NÚT! (${clickCount})` : "ĐẬP NÚT!"}
                        </button>
                        <p className="overlay-text">Bấm liên tục! Ai bấm nhiều nhất sẽ giành mic.</p>
                    </div>
                </div>
            )}

            {gameState === "WINNER_SHOW" && (
                <div className="stage-overlay">
                    <div className="overlay-card">
                        <span className="overlay-kicker">Mic thuộc về</span>
                        <PixelIcon name="mic" size={34} />
                        <div className="winner-name">
                            {winnerUser && winnerUser.userId === userId ? "Bạn!" : winnerUser?.userName}
                        </div>
                        <p className="overlay-text">Chuẩn bị tinh thần nào...</p>
                    </div>
                </div>
            )}

            {gameState === "COUNTDOWN" && (
                <div className="stage-overlay">
                    <div className="countdown-digit">{countdownNum > 0 ? countdownNum : "HÁT!"}</div>
                </div>
            )}

            {gameState === "PERFORMANCE_EVALUATION" && (
                <div className="stage-overlay">
                    <div className="overlay-card">
                        <PixelIcon name="sparkles" size={32} />
                        <span className="overlay-kicker">Đang chấm điểm</span>
                        <h2 className="overlay-title">Đã biểu diễn xong!</h2>
                        <p className="overlay-text">AI đang phân tích và chấm điểm giọng hát...</p>
                    </div>
                </div>
            )}

            {gameState === "SCORE_SHOW" && (
                <div className="stage-overlay">
                    <div className="overlay-card">
                        <PixelIcon name={isSuccess ? "trophy" : "heart"} size={32} />
                        <span className="overlay-kicker">Kết quả lượt hát</span>
                        <h2 className={`overlay-title ${isSuccess ? "overlay-score--success" : "overlay-score--fail"}`}>
                            {notification}
                        </h2>
                    </div>
                </div>
            )}
        </>
    );
}
