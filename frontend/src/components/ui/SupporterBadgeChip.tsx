import PixelIcon from "./PixelIcon";

interface SupporterBadgeChipProps {
    badge?: string | null;
}

export default function SupporterBadgeChip({ badge }: SupporterBadgeChipProps) {
    if (!badge || badge === "NONE") {
        return null;
    }

    if (badge === "PREMIUM") {
        return (
            <span
                className="kb-badge-chip kb-badge-chip--premium"
                title="Top Mạnh Thường Quân PREMIUM (Phòng 8 người VIP)"
            >
                <PixelIcon name="crown" size={11} />
                PREMIUM
            </span>
        );
    }

    if (badge === "VIP_HOST") {
        return (
            <span
                className="kb-badge-chip kb-badge-chip--vip"
                title="Chủ phòng Đại Tiệc VIP (Phòng 8 người)"
            >
                <PixelIcon name="crown" size={11} />
                VIP
            </span>
        );
    }

    return (
        <span
            className="kb-badge-chip kb-badge-chip--supporter"
            title="Người ủng hộ duy trì máy chủ Karaoke Battle"
        >
            <PixelIcon name="crown" size={11} />
            Supporter
        </span>
    );
}
