import type { GiftBroadcast } from "../../types/room";

export interface ActiveGiftEvent {
    id: string;
    payload: GiftBroadcast;
    combo: number;
}

interface GiftStageOverlayProps {
    events: ActiveGiftEvent[];
}

// Keep floating gift particles strictly along the left (2%–15%) and right (85%–97%)
// perimeter lanes so they never cross over or obscure active singing lyrics in the center.
const PARTICLE_SLOTS = [
    { left: "3%", delay: "0ms", dur: "2400ms", drift: "6px" },
    { left: "93%", delay: "120ms", dur: "2700ms", drift: "-6px" },
    { left: "9%", delay: "60ms", dur: "2300ms", drift: "-4px" },
    { left: "87%", delay: "220ms", dur: "2600ms", drift: "5px" },
    { left: "14%", delay: "90ms", dur: "2200ms", drift: "-8px" },
    { left: "85%", delay: "180ms", dur: "2800ms", drift: "8px" },
    { left: "5%", delay: "40ms", dur: "2450ms", drift: "8px" },
    { left: "95%", delay: "260ms", dur: "2550ms", drift: "-8px" },
    { left: "11%", delay: "140ms", dur: "2350ms", drift: "-6px" },
    { left: "90%", delay: "200ms", dur: "2650ms", drift: "6px" },
    { left: "7%", delay: "320ms", dur: "2500ms", drift: "4px" },
    { left: "88%", delay: "360ms", dur: "2400ms", drift: "-4px" },
];

function particlesForEffect(effect: string, fallbackEmoji: string): string[] {
    switch (effect) {
        case "petals":
            return ["🌹", "🌸", "✨", "🌹"];
        case "sparks":
            return ["👏", "✨", "⭐", "👏"];
        case "noodles":
            return ["🍜", "🥢", "🔥", "🍜"];
        case "hearts":
            return ["💖", "💕", "💗", "✨"];
        case "silver":
            return ["🎤", "✨", "🌟", "💿"];
        case "fireworks":
            return ["🎆", "🎇", "✨", "🌟"];
        case "gold_crown":
            return ["👑", "✨", "⭐", "💛"];
        case "super_stage":
            return ["🚀", "🎆", "👑", "✨", "🌟"];
        default:
            return [fallbackEmoji, "✨"];
    }
}

export default function GiftStageOverlay({ events }: GiftStageOverlayProps) {
    if (events.length === 0) return null;

    const latest = events[events.length - 1];
    const isGrand = latest.payload.effect === "super_stage" || latest.payload.effect === "gold_crown";
    const icons = particlesForEffect(latest.payload.effect, latest.payload.emoji);
    const particleCount = isGrand ? 12 : latest.payload.tier === "VIP" ? 9 : 6;

    return (
        <div className="kb-gift-stage-layer" aria-live="polite" aria-atomic="false">
            <div className="kb-gift-banner-stack">
                {events.slice(-3).map((ev) => {
                    const tierClass =
                        ev.payload.tier === "PREMIUM"
                            ? "kb-gift-banner--premium"
                            : ev.payload.tier === "VIP"
                                ? "kb-gift-banner--vip"
                                : "kb-gift-banner--free";
                    return (
                        <div key={ev.id} className={`kb-gift-banner ${tierClass}`}>
                            <span className="kb-gift-banner__emoji" aria-hidden="true">
                                {ev.payload.emoji}
                            </span>
                            <div className="kb-gift-banner__text">
                                <div className="kb-gift-banner__who">
                                    <strong>{ev.payload.senderName}</strong>
                                    <span>tặng</span>
                                    <strong>{ev.payload.targetName}</strong>
                                </div>
                                <div className="kb-gift-banner__what">
                                    {ev.payload.giftName}
                                    {ev.payload.quantity > 1 && ` ×${ev.payload.quantity}`}
                                </div>
                            </div>
                            {ev.combo > 1 && (
                                <span className="kb-gift-combo">x{ev.combo}</span>
                            )}
                        </div>
                    );
                })}
            </div>

            {isGrand && (
                <div
                    key={`grand-${latest.id}`}
                    className={`kb-gift-spotlight ${
                        latest.payload.effect === "super_stage"
                            ? "kb-gift-spotlight--super"
                            : "kb-gift-spotlight--crown"
                    }`}
                >
                    <span className="kb-gift-spotlight__icon" aria-hidden="true">
                        {latest.payload.emoji}
                    </span>
                    <strong className="kb-gift-spotlight__title">
                        {latest.payload.giftName}
                    </strong>
                    <span className="kb-gift-spotlight__sub">
                        {latest.payload.senderName} ➔ {latest.payload.targetName}
                    </span>
                </div>
            )}

            <div className="kb-gift-particles" key={`fx-${latest.id}`} aria-hidden="true">
                {PARTICLE_SLOTS.slice(0, particleCount).map((slot, idx) => (
                    <span
                        key={idx}
                        className="kb-gift-particle"
                        style={{
                            left: slot.left,
                            animationDelay: slot.delay,
                            animationDuration: slot.dur,
                            ["--drift" as string]: slot.drift,
                        }}
                    >
                        {icons[idx % icons.length]}
                    </span>
                ))}
            </div>
        </div>
    );
}
