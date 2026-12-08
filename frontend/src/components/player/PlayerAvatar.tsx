import { useState } from "react";
import PixelAvatar from "../ui/PixelAvatar";
import { FALLBACK_AVATAR_PRESETS, useOptionalPlayerAuth } from "../../context/PlayerAuthContext";

interface PlayerAvatarProps {
    avatarUrl?: string | null;
    seed: string;
    size?: number;
    online?: boolean;
    ring?: "none" | "vip" | "premium";
    className?: string;
    label?: string;
}

export default function PlayerAvatar({
    avatarUrl,
    seed,
    size = 36,
    online,
    ring = "none",
    className = "",
    label,
}: PlayerAvatarProps) {
    const auth = useOptionalPlayerAuth();
    const presets = auth?.avatarPresets ?? FALLBACK_AVATAR_PRESETS;
    const [imgFailed, setImgFailed] = useState(false);

    const ringClass =
        ring === "premium"
            ? " kb-avatar--premium"
            : ring === "vip"
                ? " kb-avatar--vip"
                : "";

    const renderInner = () => {
        if (avatarUrl && avatarUrl.startsWith("preset:")) {
            const presetId = avatarUrl.slice("preset:".length);
            const preset = presets.find((p) => p.id === presetId) ?? presets[0];
            return (
                <span
                    className="kb-avatar__preset"
                    style={{
                        width: size,
                        height: size,
                        fontSize: Math.round(size * 0.54),
                        background: `linear-gradient(135deg, ${preset.bgFrom}, ${preset.bgTo})`,
                        color: preset.accent,
                    }}
                    role={label ? "img" : undefined}
                    aria-label={label ?? preset.label}
                >
                    {preset.emoji}
                </span>
            );
        }

        if (avatarUrl && !imgFailed && /^https?:\/\//i.test(avatarUrl)) {
            return (
                <img
                    src={avatarUrl}
                    alt={label || seed}
                    width={size}
                    height={size}
                    className="kb-avatar__img"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                />
            );
        }

        return <PixelAvatar seed={seed} size={size} label={label} />;
    };

    return (
        <span
            className={`kb-avatar${ringClass}${className ? ` ${className}` : ""}`}
            style={{ width: size, height: size }}
        >
            {renderInner()}
            {online !== undefined && (
                <span
                    className={`kb-avatar__dot ${online ? "is-online" : "is-offline"}`}
                    title={online ? "Đang trực tuyến" : "Ngoại tuyến"}
                />
            )}
        </span>
    );
}
