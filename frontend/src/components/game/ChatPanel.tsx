import { memo, useEffect, useRef, useState } from "react";
import type { SocketMessage } from "../../types/socket";
import { MAX_CHAT_LENGTH } from "../../constants/game";
import PixelIcon from "../ui/PixelIcon";
import Mascot from "../ui/Mascot";

export interface ChatEntry {
    id: number | string;
    message: SocketMessage;
}

interface ChatPanelProps {
    messages: ChatEntry[];
    onSend: (content: string) => void;
    userId: string;
    rateLimitNotice?: string | null;
}

const BOTTOM_THRESHOLD_PX = 48;
const SEND_DEDUP_MS = 350;

function ChatPanel({ messages, onSend, userId, rateLimitNotice }: ChatPanelProps) {
    const [inputMessage, setInputMessage] = useState("");
    const [hasNewBelow, setHasNewBelow] = useState(false);
    const logRef = useRef<HTMLDivElement | null>(null);
    const isNearBottomRef = useRef(true);
    const sendLockRef = useRef(false);
    const recentSentTimesRef = useRef<number[]>([]);
    const [localRateNotice, setLocalRateNotice] = useState<string | null>(null);
    const lastSentRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
    const prevCountRef = useRef(messages.length);

    const scrollToBottom = (smooth = false) => {
        const el = logRef.current;
        if (!el) return;
        if (smooth && typeof el.scrollTo === "function") {
            el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        } else {
            el.scrollTop = el.scrollHeight;
        }
        isNearBottomRef.current = true;
        setHasNewBelow(false);
    };

    const handleScroll = () => {
        const el = logRef.current;
        if (!el) return;
        const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
        const nearBottom = distance <= BOTTOM_THRESHOLD_PX;
        isNearBottomRef.current = nearBottom;
        if (nearBottom) {
            setHasNewBelow(false);
        }
    };

    useEffect(() => {
        const prevCount = prevCountRef.current;
        prevCountRef.current = messages.length;
        if (messages.length === 0) {
            setHasNewBelow(false);
            return;
        }
        const latest = messages[messages.length - 1];
        const isFromMe = latest?.message?.sender === userId;
        if (isNearBottomRef.current || isFromMe || prevCount === 0) {
            scrollToBottom(false);
        } else if (messages.length > prevCount) {
            setHasNewBelow(true);
        }
    }, [messages, userId]);

    const handleSend = () => {
        if (sendLockRef.current) return;
        const trimmed = inputMessage.trim().slice(0, MAX_CHAT_LENGTH);
        if (!trimmed) return;
        const now = Date.now();
        recentSentTimesRef.current = recentSentTimesRef.current.filter((t) => now - t < 1500);
        if (recentSentTimesRef.current.length >= 3) {
            setLocalRateNotice("Bạn đang gửi quá nhanh — chờ 1 giây nhé!");
            window.setTimeout(() => setLocalRateNotice(null), 1600);
            return;
        }
        if (trimmed === lastSentRef.current.text && now - lastSentRef.current.at < SEND_DEDUP_MS) {
            return;
        }
        recentSentTimesRef.current.push(now);
        setLocalRateNotice(null);
        sendLockRef.current = true;
        lastSentRef.current = { text: trimmed, at: now };
        onSend(trimmed);
        setInputMessage("");
        scrollToBottom(false);
        window.setTimeout(() => {
            sendLockRef.current = false;
        }, 250);
    };

    return (
        <aside className="p-panel chat-panel" aria-label="Kênh chat phòng">
            <div className="p-panel-head">
                <PixelIcon name="chat" size={16} />
                Kênh chat phòng
            </div>
            <div className="chat-log-wrap">
                <div ref={logRef} className="chat-log" onScroll={handleScroll}>
                    {messages.length === 0 && (
                        <div className="chat-empty">
                            <Mascot size={64} className="chat-empty-mascot" />
                            Chưa có tin nhắn nào.
                            <br />
                            Gửi lời chào đầu tiên nhé!
                        </div>
                    )}
                    {messages.map(({ id, message: msg }) => {
                        const isMeChat = msg.sender === userId;
                        const displayName = msg.senderName || msg.sender;
                        return (
                            <div key={id} className={`chat-msg${isMeChat ? " is-me" : ""}`}>
                                <span className="chat-author">{isMeChat ? "Bạn" : displayName}</span>
                                <div className="chat-bubble">
                                    {typeof msg.content === "string" ? msg.content : JSON.stringify(msg.content)}
                                </div>
                            </div>
                        );
                    })}
                </div>
                {hasNewBelow && (
                    <button
                        type="button"
                        className="kb-chat-new-pill"
                        onClick={() => scrollToBottom(true)}
                    >
                        Có tin mới ↓
                    </button>
                )}
            </div>
            {(rateLimitNotice || localRateNotice) && (
                <div className="kb-chat-rate-notice" role="alert">
                    <PixelIcon name="warning" size={14} />
                    <span>{rateLimitNotice || localRateNotice}</span>
                </div>
            )}
            <div className="chat-form">
                <input
                    className="p-input"
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            handleSend();
                        }
                    }}
                    maxLength={MAX_CHAT_LENGTH}
                    placeholder="Nhập tin nhắn..."
                    aria-label="Tin nhắn"
                />
                <button
                    type="button"
                    className="pbtn pbtn--primary pbtn--icon"
                    onClick={handleSend}
                    aria-label="Gửi tin nhắn"
                >
                    <PixelIcon name="send" size={16} />
                </button>
            </div>
        </aside>
    );
}

export default memo(ChatPanel);
